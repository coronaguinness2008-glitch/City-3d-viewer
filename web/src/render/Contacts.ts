import * as T from 'three'

// Distance falloff from the same footprints used by the collision solver.
// This adds the missing high-frequency occlusion below a probe cell's scale.
export function contacts(shapes: Float32Array) {
  const size = 2048,
    scale = size / 900
  const field = new Uint8Array(size * size)
  function spot(x: number, z: number, r: number, spread: number, amount: number) {
    const u = (x + 450) * scale - 0.5,
      v = (z + 450) * scale - 0.5,
      d = (r + spread) * scale
    for (let y = Math.max(0, Math.floor(v - d)); y <= Math.min(size - 1, v + d); y++) {
      for (let i = Math.max(0, Math.floor(u - d)); i <= Math.min(size - 1, u + d); i++) {
        const dist = Math.sqrt((y - v) ** 2 + (i - u) ** 2) / scale
        const value = amount * Math.min(1, Math.max(0, 1 - (dist - r) / spread) ** 2)
        field[y * size + i] = Math.max(field[y * size + i], Math.round(value * 255))
      }
    }
  }
  for (let i = 0; i < shapes.length; i += 27) {
    const height = shapes[i],
      r = shapes[i + 1],
      n = shapes[i + 2]
    if (height < 0.3) continue
    if (n === 0) {
      spot(shapes[i + 3], shapes[i + 5], r, r > 0.15 ? 2.75 : 1.09, 0.87)
      continue
    }
    for (let k = 0; k < n; k++) {
      const a = i + 3 + 3 * k,
        b = i + 3 + 3 * ((k + 1) % n)
      const dx = shapes[b] - shapes[a],
        dz = shapes[b + 2] - shapes[a + 2]
      const count = Math.ceil(Math.hypot(dx, dz) * 1.8)
      for (let j = 0; j < count; j++) {
        spot(
          shapes[a] + (dx * j) / count,
          shapes[a + 2] + (dz * j) / count,
          0.3,
          height > 3 ? 4.5 : 1.9,
          0.86,
        )
      }
    }
  }
  const texture = new T.DataTexture(field, size, size, T.RedFormat)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}
