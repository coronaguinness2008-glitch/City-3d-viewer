import * as T from 'three'
import { copy, createCore, type CityCore, type CityData } from '../../web/src/core/wasm'
import { defaults, lighting } from '../../web/src/core/lighting'
import { uploadProbes } from '../../web/src/render/Probes'
import type { Shared } from '../../web/src/render/Common'

export async function loadCity() {
  const core = await createCore(new URL('./', location.href).href)
  const start = performance.now()
  core._generate(2026)
  const city: CityData = {
    type: 'city',
    buildings: core._buildings(),
    generationMs: performance.now() - start,
    vertices: copy(core, core._vertices(), core._vertex_count() * 10),
    ranges: copy(core, core._ranges(), core._range_count() * 6),
    shapes: copy(core, core._shapes(), core._shape_count() * 27),
    props: Array.from({ length: 8 }, (_, i) => copy(core, core._matrices(i), core._prop_count(i) * 16)),
  }
  core._prepare_gi()
  return { city, core }
}

export class Sun {
  private key = ''
  private last: number[] = []
  constructor(
    private core: CityCore,
    private shared: Shared,
  ) {}
  get energy() {
    return this.last
  }
  update(altitude: number, azimuth: number) {
    const key = altitude + ',' + azimuth
    if (key === this.key) return false
    const l = lighting({ ...defaults(), altitude, azimuth })
    const s = this.shared
    s.sun.value.fromArray(l.sun)
    s.direct.value.fromArray(l.direct)
    s.skyColor.value.fromArray(l.sky)
    s.noon.value = l.noon
    s.daylight.value = l.daylight
    s.electric.value = l.electric
    // No debouncing, request races or interpolated stale lighting. The
    // projection and direct lighting always refer to this frame's sun.
    const core = this.core
    core._solve_gi(...l.sun, ...l.direct, ...l.sky, l.electric)
    const ptr = core._probes() >>> 2
    uploadProbes(s.probes.value, core.HEAPF32.subarray(ptr, ptr + 48 * 16 * 48 * 28))
    this.last = [...copy(core, core._stats(), 5).slice(1)]
    if (!this.last.every((e) => Number.isFinite(e) && e > 0)) throw new Error('Missing indirect irradiance')
    this.key = key
    return true
  }
}

export function lampPositions(city: CityData) {
  const a = city.props[1]
  const points: T.Vector3[] = []
  for (let i = 0; i < a.length; i += 16) points.push(new T.Vector3(a[i + 12], a[i + 13] + 4.34, a[i + 14]))
  return points
}
