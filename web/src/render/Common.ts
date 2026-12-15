import * as T from 'three'
import { probeTexture } from './Probes'

export function uniforms(atlas: T.Texture) {
  return {
    sun: { value: new T.Vector3() },
    direct: { value: new T.Vector3() },
    skyColor: { value: new T.Vector3() },
    daylight: { value: 0 },
    noon: { value: 0 },
    electric: { value: 1 },
    time: { value: 0 },
    contactMap: { value: null as T.Texture | null },
    probes: { value: probeTexture() },
    giStrength: { value: 1 },
    wetness: { value: 0.85 },
    strength: { value: 1 },
    atlas: { value: atlas },
    skyMap: { value: null as T.Texture | null },
    shadowTex: { value: null as T.Texture | null },
    sunMatrix: { value: new T.Matrix4() },
    shadowPixel: { value: 1 / 2048 },
    reflected: { value: null as T.Texture | null },
    reflectedVP: { value: new T.Matrix4() },
    capture: { value: false },
    lamps: { value: Array.from({ length: 8 }, () => new T.Vector3()) },
  }
}
export type Shared = ReturnType<typeof uniforms>

export const commonGLSL = /* glsl */ `
uniform vec3 sun, direct, skyColor;
uniform float daylight, noon, electric, time;
float sat(float x) { return clamp(x,0.,1.); }
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3 += dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p) {
  mat2 m = mat2(1.72,1.19,-1.19,1.72);
  return noise(p)*.53 + noise(m*p)*.27 + noise(m*m*p)*.135 + noise(m*m*m*p)*.065;
}
`
export const shadowGLSL = /* glsl */ `
uniform mat4 sunMatrix;
uniform sampler2D shadowTex;
uniform float shadowPixel;
float tap(vec3 s) {
  if (any(greaterThan(abs(s-.5),vec3(.4999)))) return 1.;
  float depth = dot(texture2D(shadowTex,s.xy),vec4(.99609375,.00389099121,.00001519918,.0000000596046));
  return step(s.z-.000019,depth);
}
float visibility(vec3 p,vec3 n) {
  if (sun.y<=0.) return 0.;
  vec3 sc=(sunMatrix*vec4(p+n*(.047+.063*(1.-sat(dot(n,sun)))),1.)).xyz;
  vec2 d=shadowPixel*vec2(.37,.91);
  vec3 offset=vec3(d,0.);
  vec3 side=vec3(d.y,-d.x,0.);
  return (tap(sc)+tap(sc+offset)+tap(sc-offset)+tap(sc+side)+tap(sc-side))*.2;
}
`
