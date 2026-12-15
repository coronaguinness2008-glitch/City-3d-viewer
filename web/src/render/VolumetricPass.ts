import * as T from 'three'
import { commonGLSL, shadowGLSL, type Shared } from './Common'
import { Pass, target } from './Pass'

const marching = /* glsl */ `
${commonGLSL}
${shadowGLSL}
uniform sampler2D depthMap;
uniform mat4 invVP;
uniform vec3 eye;
uniform int steps;
uniform float strength;
void main() {
  float depth=texture2D(depthMap,tex).x;
  vec4 point=invVP*vec4(tex*2.-1.,depth*2.-1.,1.);
  vec3 segment=point.xyz/point.w-eye;
  float distanceToHit=length(segment);
  vec3 dir=segment/distanceToHit;
  float mu=clamp(dot(dir,sun),-1.,1.);
  float g=.68;
  float phase=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
  float dt=min(distanceToHit,220.)/float(steps);
  float ign=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 start=(sunMatrix*vec4(eye,1.)).xyz;
  vec3 delta=(sunMatrix*vec4(dir,0.)).xyz;
  // A thin, broken layer of high cloud modulates the solar beam. Evaluate
  // its optical thickness on planes perpendicular to the solar direction.
  vec3 right=normalize(cross(sun,vec3(0.,1.,0.)));
  vec3 above=cross(right,sun);
  vec2 startPlane=vec2(dot(eye,right),dot(eye,above));
  vec2 slope=vec2(dot(dir,right),dot(dir,above));
  float scatter=0.;
  for(int i=0;i<24;i++) {
    if(i>=steps) break;
    float s=(float(i)+ign)*dt;
    float density=exp(-max(eye.y+dir.y*s,0.)*.032 - .0065*s);
    vec2 coord=startPlane+slope*s;
    vec2 veil=vec2(coord.x*.52+coord.y,coord.x*.13-coord.y*.17);
    float holes=smoothstep(.42,.69,noise(veil*.34));
    scatter+=tap(start+delta*s)*density*dt*(.21+holes*1.96);
  }
  gl_FragColor=vec4(direct*vec3(1.23,.84,.55)*scatter*phase*.00016*strength, min(distanceToHit,1400.));
}
`

// Alpha holds ray length in metres. A separable tent alone leaks sky radiance
// across silhouettes, so each bilinear weight is also gated by this distance.
const resolve = /* glsl */ `
uniform sampler2D depthMap, rays, hdr;
uniform mat4 invVP;
uniform vec3 eye;
uniform vec2 size;
void main() {
  float d=texture2D(depthMap,tex).x;
  vec4 p=invVP*vec4(tex*2.-1.,d*2.-1.,1.);
  float dist=min(length(p.xyz/p.w-eye),1400.);
  vec2 xy=tex*size-.5;
  vec2 part=fract(xy);
  vec3 sum=vec3(0.);
  float weight=0.;
  for(int i=0;i<4;i++) {
    vec2 corner=vec2(i%2,i/2);
    vec4 sampleRay=texture2D(rays,(floor(xy)+corner+.5)/size);
    vec2 w=mix(1.-part,part,corner);
    float diff=abs(sampleRay.a-dist)/(.4+dist*.058);
    float k=w.x*w.y/(1.+diff*diff);
    sum+=sampleRay.rgb*k;
    weight+=k;
  }
  gl_FragColor=vec4(texture2D(hdr,tex).rgb+sum/max(.02,weight),1.);
}
`
export class VolumetricPass {
  private half = target()
  private output = target()
  private march: Pass
  private combine: Pass
  private uniforms = {
    steps: { value: 16 },
    eye: { value: new T.Vector3() },
    invVP: { value: new T.Matrix4() },
    size: { value: new T.Vector2() },
  }
  constructor(
    shared: Shared,
    private scene: T.WebGLRenderTarget,
  ) {
    const values = { ...this.uniforms, depthMap: { value: scene.depthTexture } }
    this.march = new Pass({ ...shared, ...values }, marching)
    this.combine = new Pass(
      { ...values, hdr: { value: scene.texture }, rays: { value: this.half.texture } },
      resolve,
    )
  }
  resize(w: number, h: number) {
    this.half.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
    this.output.setSize(w, h)
    this.uniforms.size.value.set(this.half.width, this.half.height)
  }
  run(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, steps: number) {
    if (!steps) return this.scene.texture
    const u = this.uniforms
    u.steps.value = steps
    u.eye.value.copy(camera.position)
    u.invVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    this.march.draw(renderer, this.half)
    this.combine.draw(renderer, this.output)
    return this.output.texture
  }
}
