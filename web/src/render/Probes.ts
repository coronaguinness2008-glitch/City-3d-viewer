import { Data3DTexture, HalfFloatType, RGBAFormat, LinearFilter, DataUtils } from 'three'

export function probeTexture() {
  const map = new Data3DTexture(new Uint16Array(48 * 16 * 48 * 28), 48, 16, 48 * 7)
  map.type = HalfFloatType
  map.format = RGBAFormat
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return map
}

export function uploadProbes(texture: Data3DTexture, floats: Float32Array) {
  const dst = texture.image.data as Uint16Array
  for (let i = 0; i < floats.length; i++) dst[i] = DataUtils.toHalfFloat(floats[i])
  texture.needsUpdate = true
}

export const shGLSL = /* glsl */ `
uniform highp sampler3D probes;
uniform float giStrength;
vec3 indirect(vec3 p, vec3 n) {
  if (giStrength == 0.) return vec3(0.);
  vec3 index = vec3((p.x + 450.) * 47. / 900., sqrt(max(0., p.y - .85)), (p.z + 450.) * 47. / 900.);
  // Clamp BEFORE scaling to sub-volume so filtering never crosses a slab.
  vec3 uvw = (clamp(index, vec3(0), vec3(47,15,47)) + .5) / vec3(48,16,336);
  vec3 dz = vec3(0.,0.,1./7.);
  vec4 a = texture(probes, uvw);
  vec4 b = texture(probes, uvw + dz);
  vec4 c = texture(probes, uvw + 2.*dz);
  vec4 d = texture(probes, uvw + 3.*dz);
  vec4 e = texture(probes, uvw + 4.*dz);
  vec4 f = texture(probes, uvw + 5.*dz);
  vec4 g = texture(probes, uvw + 6.*dz);
  vec3 L = a.rgb + vec3(a.w,b.xy)*n.x + vec3(b.zw,c.x)*n.y + c.yzw*n.z;
  L += d.rgb*n.x*n.y + vec3(d.w,e.xy)*n.y*n.z + vec3(e.zw,f.x)*n.z*n.x;
  L += f.yzw*(n.x*n.x-n.y*n.y) + g.rgb*(3.*n.z*n.z-1.);
  return max(L, .12*a.rgb) * giStrength;
}
`
