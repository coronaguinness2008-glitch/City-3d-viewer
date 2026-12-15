import * as T from 'three'

export function target(depth = false) {
  const rt = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    format: T.RGBAFormat,
    depthBuffer: depth,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    generateMipmaps: false,
  })
  if (depth) rt.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType)
  return rt
}

const triangle = new T.BufferGeometry()
triangle.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
const camera = new T.Camera()
export class Pass {
  private readonly mesh: T.Mesh
  constructor(uniforms: Record<string, T.IUniform>, fragmentShader: string) {
    const mat = new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: /* glsl */ `
        varying vec2 tex;
        void main() {
          tex = position.xy*.5+.5;
          gl_Position = vec4(position,1.);
        }
      `,
      fragmentShader: 'varying vec2 tex;\n' + fragmentShader,
    })
    this.mesh = new T.Mesh(triangle, mat)
    this.mesh.frustumCulled = false
  }
  draw(renderer: T.WebGLRenderer, output: T.WebGLRenderTarget | null) {
    renderer.setRenderTarget(output)
    renderer.render(this.mesh, camera)
  }
}
