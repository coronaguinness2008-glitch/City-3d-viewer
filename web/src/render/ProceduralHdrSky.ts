import * as T from 'three'
import { commonGLSL, type Shared } from './Common'

const fragmentShader = /* glsl */ `
varying vec3 ray;
${commonGLSL}
void main() {
  vec3 v=normalize(ray);
  float mu=clamp(dot(v,sun),-1.,1.);
  float h=max(v.y,0.);
  float airMass=1./(h+.15*pow(3.885+degrees(asin(h)),-1.253));
  vec3 betaR=vec3(.045,.105,.24);
  vec3 optical=exp(-airMass*(betaR+.056));
  float rayleigh=.75*(1.+mu*mu);
  float g=.844;
  float mie=(1.-g*g)/pow(max(.0001,1.+g*g-2.*g*mu),1.5);
  float horizon=exp(-h*5.1);
  vec3 blue=mix(vec3(.085,.21,.52),vec3(.1,.31,.81),noon);
  vec3 day=blue*(.64+rayleigh*.46) + (1.-optical)*vec3(.51,.46,.41)*rayleigh;
  vec3 haze=mix(vec3(2.21,.584,.128),vec3(1.55,1.9,2.4),noon);
  day=mix(day,haze,horizon*.87);
  vec3 aerosol=direct*(.0014*mie + .025*pow(max(mu,0.),6.));
  vec3 night=vec3(.007,.014,.05)+vec3(.115,.079,.085)*horizon;
  vec3 color=mix(night,day,daylight)+aerosol;
  vec2 uv=v.xz/(h+.075);
  float wisps=fbm(uv*vec2(.64,1.63)+vec2(25.,17.));
  float cloud=smoothstep(.45,.79,wisps+.08*fbm(uv*6.))*smoothstep(.01,.23,h);
  color=mix(color,(skyColor*.94+direct*(.12+.0022*mie)),cloud*.61);
  float r=length(v-sun);
  float disk=1.-smoothstep(.009,.011,r);
  color+=direct*(disk*12.+.0012/(r*r*85.+.014));
  color+=vec3(.8,.91,1.)*(1.-daylight)*step(.9987,hash(floor(uv*670.)))*smoothstep(.18,.86,h);
  gl_FragColor=vec4(color,1.);
}
`

export class ProceduralHdrSky {
  private readonly pmrem: T.PMREMGenerator
  private readonly environment = new T.Scene()
  private map?: T.WebGLRenderTarget
  constructor(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    private shared: Shared,
  ) {
    this.pmrem = new T.PMREMGenerator(renderer)
    const dome = new T.Mesh(
      new T.SphereGeometry(1, 32, 16),
      new T.ShaderMaterial({
        uniforms: shared,
        side: T.BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `
        varying vec3 ray;
        void main() {
          ray=position;
          gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
        }
      `,
        fragmentShader,
      }),
    )
    dome.frustumCulled = false
    dome.renderOrder = 100
    scene.add(dome)
    this.environment.add(dome.clone())
  }
  update() {
    const old = this.map
    this.map = this.pmrem.fromScene(this.environment, 0, 0.1, 10, { size: 128 })
    this.shared.skyMap.value = this.map.texture
    old?.dispose()
  }
}
