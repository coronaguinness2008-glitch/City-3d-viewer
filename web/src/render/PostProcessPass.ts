import * as T from 'three'
import { Pass, target } from './Pass'

const kawase = /* glsl */ `
uniform sampler2D image, detail;
uniform vec2 delta;
uniform bool extractBright, up;
vec3 readHDR(vec2 uv) { return texture2D(image,uv).rgb; }
void main() {
  vec2 p=delta;
  vec2 q=vec2(-p.x,p.y);
  vec3 a=(readHDR(tex+p)+readHDR(tex-p)+readHDR(tex+q)+readHDR(tex-q))*.25;
  if (extractBright) {
    float l=dot(a,vec3(.2126,.7152,.0722));
    float knee=.5, threshold=1.06;
    float s=clamp(l-threshold+knee,0.,2.*knee);
    float soft=s*s/(4.*knee);
    a*=max(l-threshold,soft)/max(.0001,l);
  }
  if (up) a=texture2D(detail,tex).rgb+a*.81;
  gl_FragColor=vec4(a,1.);
}
`

const output = /* glsl */ `
uniform sampler2D image, bloom;
uniform float exposure;
uniform bool antialias;
// Small HDR-aware edge filter. Use compressed luminance for the edge
// decision so a single bright emitter does not darken the whole footprint.
float edgeLuminance(vec3 x) {
  float l=dot(x,vec3(.2126,.7152,.0722));
  return l/(l+.25);
}
vec3 filtered() {
  vec3 m=texture2D(image,tex).rgb;
  if (!antialias) return m;
  vec2 d=1./vec2(textureSize(image,0));
  float a=edgeLuminance(texture2D(image,tex-d).rgb);
  float b=edgeLuminance(texture2D(image,tex+vec2(d.x,-d.y)).rgb);
  float c=edgeLuminance(texture2D(image,tex+vec2(-d.x,d.y)).rgb);
  float e=edgeLuminance(texture2D(image,tex+d).rgb);
  float lm=edgeLuminance(m);
  float lo=min(lm,min(min(a,b),min(c,e)));
  float hi=max(lm,max(max(a,b),max(c,e)));
  if(hi-lo<.054) return m;
  vec2 tangent=vec2(c+e-a-b,a+c-b-e);
  float gradient=max(abs(tangent.x),abs(tangent.y));
  vec2 stepUV=tangent*d*.69/(gradient+.021);
  vec3 along=(texture2D(image,tex-stepUV).rgb+texture2D(image,tex+stepUV).rgb)*.5;
  float isolated=smoothstep(.08,.31,abs(lm-(a+b+c+e)*.25));
  vec3 subpixel=(texture2D(image,tex+.42*d).rgb+texture2D(image,tex-.42*d).rgb)*.5;
  return mix(m,mix(along,subpixel,isolated*.59),.6*smoothstep(.05,.24,hi-lo));
}
// AgX in linear sRGB via Rec.2020, with the fitted default sigmoid.
// Matrices and polynomial follow the Filament / three.js AgX implementation.
vec3 agx(vec3 c) {
  const mat3 to2020=mat3(.6274,.0691,.0164, .3293,.9195,.088, .0433,.0113,.8956);
  const mat3 toSRGB=mat3(1.6605,-.1246,-.0182, -.5876,1.1329,-.1006, -.0728,-.0083,1.1187);
  const mat3 inset=mat3(.856627,.137319,.111898, .095121,.761242,.076799, .048252,.101439,.811302);
  const mat3 outset=mat3(1.1271,-.14133,-.14133, -.110607,1.157824,-.110607, -.016494,-.016494,1.251936);
  vec3 x=clamp((log2(max(inset*to2020*c,vec3(1.e-10)))+12.47393)/16.5,0.,1.);
  vec3 x2=x*x,x4=x2*x2;
  x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
  float grey=dot(x,vec3(.2126,.7152,.0722));
  x=mix(vec3(grey),x,1.36);
  x=(x-.42)*1.16+.4;
  return clamp(toSRGB*pow(max(outset*x,vec3(0)),vec3(2.2)),0.,1.);
}
void main() {
  vec3 hdr=filtered()+texture2D(bloom,tex).rgb*.081;
  vec2 offset=tex-.5;
  vec3 color=agx(hdr*exposure*(1.-.46*dot(offset,offset)));
  color=mix(12.92*color,1.055*pow(color,vec3(1./2.4))-.055,step(vec3(.0031308),color));
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(color+.009*(grain-.5),1.);
}
`
export class PostProcessPass {
  private levels = Array.from({ length: 5 }, () => target())
  private up = Array.from({ length: 4 }, () => target())
  private uniforms = {
    image: { value: null as T.Texture | null },
    detail: { value: null as T.Texture | null },
    delta: { value: new T.Vector2() },
    extractBright: { value: false },
    up: { value: false },
    antialias: { value: true },
    bloom: { value: this.up[0].texture },
    exposure: { value: 1 },
  }
  private blur = new Pass(this.uniforms, kawase)
  private display = new Pass(this.uniforms, output)
  resize(w: number, h: number) {
    this.levels.forEach((rt, i) => {
      w = Math.max(1, w >> 1)
      h = Math.max(1, h >> 1)
      rt.setSize(w, h)
      this.up[i]?.setSize(w, h)
    })
  }
  run(renderer: T.WebGLRenderer, image: T.Texture, exposure: number, eco: boolean) {
    const u = this.uniforms
    const count = eco ? 3 : this.levels.length
    u.up.value = false
    u.detail.value = null
    u.image.value = image
    for (let i = 0; i < count; i++) {
      const rt = this.levels[i]
      u.extractBright.value = i === 0
      u.delta.value.set(0.42 / rt.width, 0.42 / rt.height)
      this.blur.draw(renderer, rt)
      u.image.value = rt.texture
    }
    u.up.value = true
    for (let i = count - 2; i >= 0; i--) {
      const rt = this.up[i]
      u.detail.value = this.levels[i].texture
      u.delta.value.set(1.36 / rt.width, 1.36 / rt.height)
      this.blur.draw(renderer, rt)
      u.image.value = rt.texture
    }
    u.image.value = image
    u.antialias.value = !eco
    u.exposure.value = exposure
    this.display.draw(renderer, null)
  }
}

export { kawase, output as postOutput }
