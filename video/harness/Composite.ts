import * as T from 'three'
import { Pass, target } from '../../web/src/render/Pass'
import { kawase, postOutput } from '../../web/src/render/PostProcessPass'
import type { Frame } from './Director'

// Both the irradiance shader and final composite use the same edge in pixels.
// Outside the active interval the scan line lies completely off the film.
export const scan = /* glsl */ `
uniform vec2 resolution;
uniform float wipe;
float edgeDistance(vec2 uv) {
  float skew = resolution.x < resolution.y ? .33 : .23;
  float x = mix(1.04 + skew*.5, -.04-skew*.5, wipe);
  return (uv.x - x - (uv.y-.5)*skew) * resolution.x;
}
`

const compare = /* glsl */ `
#define main gradedScene
${postOutput}
#undef main
${scan}
uniform sampler2D study;
uniform int chapter;
uniform bool second;
uniform float blackout;
void main() {
  float d = edgeDistance(tex);
  float right = smoothstep(-.8,.8,d);
  vec3 screen;
  if (chapter == 0) {
    vec4 model = texture2D(study,tex);
    vec3 blue = vec3(.021,.058,.093) + .044*model.rgb;
    vec3 wire = blue + vec3(.43,.84,.98)*model.a;
    screen = mix(wire,model.rgb,right);
  } else if (chapter == 1 || (chapter == 2 && wipe == 0.)) {
    screen = texture2D(study,tex).rgb;
  } else {
    gradedScene();
    screen = gl_FragColor.rgb;
    if (chapter == 2) {
      screen = mix(texture2D(study,tex).rgb, screen, right);
    }
    if (chapter == 3 && wipe < 1.) {
      // The difference is exactly the additively resolved, depth-aware
      // volumetric buffer, not an approximation based on solar position.
      vec3 rays = max(vec3(0.),texture2D(image,tex).rgb-texture2D(study,tex).rgb);
      vec3 light = 1.-exp(-rays*4.1);
      screen = mix(pow(light,vec3(.52)), screen, right);
    }
    if (chapter == 4) {
      vec3 raw = filtered();
      vec3 glow = raw + texture2D(bloom,tex).rgb*.081;
      screen = second ? mix(clamp(glow,0.,1.),screen,right)
                      : mix(clamp(raw,0.,1.),clamp(glow,0.,1.),right);
    }
  }
  if(wipe > 0. && wipe < 1.) {
    float unit = max(.8, min(resolution.x,resolution.y)/720.);
    float x = abs(d)/unit;
    screen += vec3(.06,.57,.72)*exp(-x*.16);
    screen = mix(screen,vec3(.92,1.,1.),1.-smoothstep(.36,1.58,x));
  }
  gl_FragColor = vec4(screen*(1.-blackout),1.);
}
`

export class Composite {
  readonly scan = { resolution: { value: new T.Vector2() }, wipe: { value: 1 } }
  private down = Array.from({ length: 5 }, () => target())
  private up = Array.from({ length: 4 }, () => target())
  private inputs = {
    ...this.scan,
    study: { value: null as T.Texture | null },
    image: { value: null as T.Texture | null },
    detail: { value: null as T.Texture | null },
    delta: { value: new T.Vector2() },
    extractBright: { value: false },
    up: { value: false },
    exposure: { value: 1 },
    antialias: { value: true },
    bloom: { value: this.up[0].texture },
    chapter: { value: 0 },
    second: { value: false },
    blackout: { value: 0 },
  }
  private blur = new Pass(this.inputs, kawase)
  private finish = new Pass(this.inputs, compare)
  resize(w: number, h: number) {
    this.scan.resolution.value.set(w, h)
    this.down.forEach((rt, i) => {
      w = Math.max(1, w >> 1)
      h = Math.max(1, h >> 1)
      rt.setSize(w, h)
      this.up[i]?.setSize(w, h)
    })
  }
  draw(r: T.WebGLRenderer, f: Frame, study: T.Texture, image: T.Texture, exposure: number, blackout: number) {
    const u = this.inputs
    u.chapter.value = f.chapter
    u.second.value = f.second
    u.blackout.value = blackout
    u.study.value = study
    u.image.value = image
    u.detail.value = null
    u.exposure.value = exposure
    if (f.chapter >= 2 && !(f.chapter === 2 && f.wipe === 0)) {
      u.up.value = false
      this.down.forEach((rt, i) => {
        u.extractBright.value = i === 0
        u.delta.value.set(0.42 / rt.width, 0.42 / rt.height)
        this.blur.draw(r, rt)
        u.image.value = rt.texture
      })
      u.up.value = true
      for (let i = this.up.length - 1; i >= 0; i--) {
        const rt = this.up[i]
        u.detail.value = this.down[i].texture
        u.delta.value.set(1.36 / rt.width, 1.36 / rt.height)
        this.blur.draw(r, rt)
        u.image.value = rt.texture
      }
    }
    u.image.value = image
    this.finish.draw(r, null)
  }
}
