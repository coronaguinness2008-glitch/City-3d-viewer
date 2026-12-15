import { copy, createCore, type CityCore, type CityData, type GIResult, type RequestGI } from './wasm'

let core: CityCore
self.onmessage = async ({ data: { base, id, light } }: MessageEvent<RequestGI>) => {
  try {
    if (base) {
      core = await createCore(base)
      const start = performance.now()
      core._generate(2026)
      const city: CityData = {
        type: 'city',
        generationMs: performance.now() - start,
        buildings: core._buildings(),
        vertices: copy(core, core._vertices(), core._vertex_count() * 10),
        ranges: copy(core, core._ranges(), core._range_count() * 6),
        props: Array.from({ length: 8 }, (_, i) => copy(core, core._matrices(i), core._prop_count(i) * 16)),
        shapes: copy(core, core._shapes(), core._shape_count() * 27),
      }
      self.postMessage(city, {
        transfer: [city.vertices, city.ranges, city.shapes, ...city.props].map((a) => a.buffer),
      })
      core._prepare_gi()
    }
    core._solve_gi(...light.sun, ...light.direct, ...light.sky, light.electric)
    const stats = copy(core, core._stats(), 9)
    const result: GIResult = {
      type: 'gi',
      id,
      probes: copy(core, core._probes(), 48 * 16 * 48 * 28),
      stats: {
        mean: stats[0],
        energy: [...stats.slice(1, 5)],
        buildMs: stats[5],
        solveMs: stats[6],
        patches: stats[7],
        nodes: stats[8],
      },
    }
    self.postMessage(result, { transfer: [result.probes.buffer] })
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e) })
  }
}
