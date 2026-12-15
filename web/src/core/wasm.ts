import type { Lighting } from './lighting'

export interface CityCore {
  HEAPF32: Float32Array
  HEAPU32: Uint32Array
  HEAPU8: Uint8Array
  _generate(seed: number): void
  _buildings(): number
  _vertex_count(): number
  _vertices(): number
  _range_count(): number
  _ranges(): number
  _prop_count(kind: number): number
  _matrices(kind: number): number
  _shape_count(): number
  _shapes(): number
  _allocate_shapes(count: number): number
  _index_shapes(): void
  _move_player(x: number, z: number, dx: number, dz: number): number
  _prepare_gi(): void
  _solve_gi(...args: number[]): void
  _stats(): number
  _probes(): number
}

export async function createCore(base: string): Promise<CityCore> {
  const url = new URL('./wasm/city_core.js', base).href
  const factory = (await import(/* @vite-ignore */ url)).default
  return factory({ locateFile: (file: string) => new URL('./wasm/' + file, base).href })
}

// Never hold a view across calls that could grow the Emscripten heap.
export function copy(core: CityCore, ptr: number, length: number) {
  return core.HEAPF32.slice(ptr >>> 2, (ptr >>> 2) + length)
}

export interface CityData {
  type: 'city'
  vertices: Float32Array
  ranges: Float32Array
  props: Float32Array[]
  shapes: Float32Array
  buildings: number
  generationMs: number
}
export interface GIResult {
  type: 'gi'
  id: number
  probes: Float32Array
  stats: {
    mean: number
    energy: number[]
    buildMs: number
    solveMs: number
    patches: number
    nodes: number
  }
}
export interface RequestGI {
  base?: string
  id: number
  light: Lighting
}
export type Reply = CityData | GIResult | { type: 'error'; message: string }
