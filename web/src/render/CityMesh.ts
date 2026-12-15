import type { Sector } from './Sector'
import * as T from 'three'
import type { CityData } from '../core/wasm'

// Both lists refer to the same vertex buffer. The shadow camera must still
// see the backs of blocks which have been culled from the player's view.
export class CityMesh extends T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  private readonly indices: T.BufferAttribute
  private readonly vertices: Float32Array
  private readonly ranges: Float32Array
  private visibleIndices = 0
  private shadows = 0
  constructor(data: CityData, material: T.ShaderMaterial) {
    const g = new T.BufferGeometry()
    const buf = new T.InterleavedBuffer(data.vertices, 10)
    const attrs: [string, number, number][] = [
      ['position', 3, 0],
      ['normal', 3, 3],
      ['uv', 2, 6],
      ['matId', 1, 8],
      ['buildingAO', 1, 9],
    ]
    for (const [name, size, start] of attrs)
      g.setAttribute(name, new T.InterleavedBufferAttribute(buf, size, start))
    super(g, material)
    this.ranges = data.ranges
    this.vertices = data.vertices
    this.indices = new T.BufferAttribute(new Uint32Array((data.vertices.length / 10) * 1.5), 1).setUsage(
      T.DynamicDrawUsage,
    )
    g.setIndex(this.indices)
    this.castShadow = true
    this.frustumCulled = false
    this.renderOrder = -1
    this.onBeforeShadow = () => g.setDrawRange(this.visibleIndices, this.shadows)
    this.onAfterShadow = () => g.setDrawRange(0, this.visibleIndices)
  }
  update(eye: T.Vector3, sector: Sector) {
    const r = this.ranges,
      vertices = this.vertices,
      indices = this.indices.array
    let count = 0
    const quad = (j: number) => {
      indices[count++] = j
      indices[count++] = j + 1
      indices[count++] = j + 2
      indices[count++] = j
      indices[count++] = j + 2
      indices[count++] = j + 3
    }
    for (let i = 0; i < r.length; i += 6) {
      const dist = Math.hypot(r[i + 2] - eye.x, r[i + 3] - eye.z)
      const limit = r[i + 5]
      if (dist > r[i + 4] + limit || !sector.contains(r[i + 2] - eye.x, r[i + 3] - eye.z, r[i + 4])) continue
      for (let j = r[i], end = j + r[i + 1]; j < end; j += 4) {
        const k = j * 10
        const dx = eye.x - vertices[k],
          dy = eye.y - vertices[k + 1],
          dz = eye.z - vertices[k + 2]
        // Conservative by at least the whole distance to the next update.
        if (dx * vertices[k + 3] + dy * vertices[k + 4] + dz * vertices[k + 5] < -12.5) continue
        if (limit < 2000) {
          const x = (vertices[k] + vertices[k + 20]) * 0.5 - eye.x
          const z = (vertices[k + 2] + vertices[k + 22]) * 0.5 - eye.z
          if (x * x + z * z > limit * limit) continue
          const radius =
            (Math.abs(vertices[k] - vertices[k + 20]) + Math.abs(vertices[k + 2] - vertices[k + 22])) * 0.5
          if (!sector.contains(x, z, radius)) continue
        }
        quad(j)
      }
    }
    this.visibleIndices = count
    for (let i = 0; i < r.length; i += 6) {
      const dist = Math.hypot(r[i + 2] - eye.x, r[i + 3] - eye.z)
      if (r[i + 5] < 500 && dist > 86) continue
      for (let j = r[i], end = j + r[i + 1]; j < end; j += 4) quad(j)
    }
    this.shadows = count - this.visibleIndices
    this.geometry.setDrawRange(0, this.visibleIndices)
    this.indices.clearUpdateRanges()
    this.indices.addUpdateRange(0, count)
    this.indices.needsUpdate = true
  }
}
