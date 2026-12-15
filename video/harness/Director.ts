import { CatmullRomCurve3, MathUtils, Vector3 } from 'three'

type Point = [number, number, number]
export const fade = (time: number, a: number, b: number) => MathUtils.smoothstep(time, a, b)
const spline = (points: Point[]) =>
  new CatmullRomCurve3(
    points.map((p) => new Vector3(...p)),
    false,
    'centripetal',
  )
function rail(start: number, end: number, fov: number, path: Point[], gaze: Point[]) {
  return { start, end, fov, eye: spline(path), focus: spline(gaze) }
}

// The second chapter cuts from the avenue to the viaduct. Never interpolate
// between those distant locations through the intervening buildings.
const shots = [
  rail(
    0,
    8,
    60,
    [
      [-4.1, 1.15, 39],
      [-6.3, 0.94, 53],
      [-5.5, 1.25, 72],
      [-4.2, 1.98, 90],
      [-3.9, 3.1, 108],
    ],
    [
      [-10, 5.3, 67],
      [-12, 5.4, 84],
      [-11, 7, 102],
      [-7.4, 10, 120],
      [-5, 18, 142],
    ],
  ),
  rail(
    8,
    15,
    59,
    [
      [-2.7, 15.5, 161],
      [-3.6, 10.3, 148],
      [-3.9, 6.5, 138],
      [-3.2, 3.4, 122],
      [-1.8, 2.6, 112],
    ],
    [
      [0.4, 3, 108],
      [0.3, 4.8, 99],
      [0.6, 6, 91],
      [0.9, 8.2, 78],
      [0.9, 10, 66],
    ],
  ),
  rail(
    15,
    20,
    62,
    [
      [-65, 1.15, -161.65],
      [-57, 1.42, -160.4],
      [-48.5, 1.7, -159.2],
      [-36, 2.02, -158.9],
    ],
    [
      [-34, 3, -157.6],
      [-23, 3.5, -158.7],
      [-14, 4, -160.8],
      [-2, 4.3, -163.2],
    ],
  ),
  rail(
    20,
    32,
    60,
    [
      [-1.7, 4.4, 147],
      [-4.3, 2.4, 134],
      [-5.9, 1.21, 119],
      [-4.8, 1.12, 104],
      [-2, 1.65, 91],
      [1.8, 2.7, 78],
    ],
    [
      [17, 21, 123],
      [12, 11, 109],
      [6.3, 5.1, 89],
      [4.2, 4.2, 75],
      [5.6, 6.5, 64],
      [9, 13, 51],
    ],
  ),
  rail(
    32,
    44,
    63,
    [
      [-5.6, 2.5, 145],
      [-6.7, 2, 135],
      [-6.65, 1.72, 123],
      [-5.8, 1.37, 110],
      [-4.6, 1.23, 99],
    ],
    [
      [-3, 42, 113],
      [-3.7, 39, 103],
      [-4.5, 7.1, 91],
      [-4, 5.2, 78],
      [-3.4, 3.6, 67],
    ],
  ),
  rail(
    44,
    52,
    57,
    [
      [-5.1, 1.05, 131],
      [-6.85, 1.16, 122],
      [-7.8, 1.5, 111],
      [-7.15, 1.8, 100],
      [-5.3, 2.1, 91],
    ],
    [
      [-13, 4.3, 106],
      [-11, 5.6, 97],
      [-9, 6.7, 86],
      [-6.4, 7.2, 75],
      [-3.1, 8.2, 66],
    ],
  ),
  rail(
    52,
    60,
    57,
    [
      [-5.8, 1.5, 99],
      [-4.6, 1.91, 80],
      [-3.1, 2.6, 59],
      [-2.55, 3.05, 40],
      [-3.3, 3.7, 27],
      [-1.9, 4.8, 16.5],
    ],
    [
      [1.5, 18, 0],
      [1, 12.6, 0],
      [0.6, 8.6, 0],
      [0.3, 5.4, 0],
      [0.15, 4.45, 0],
      [0, 3.95, 0],
    ],
  ),
]

export const titles = [
  ['PROCEDURAL METROPOLIS', 'C++17 WASM', 'WIREFRAME', 'VERTEX AO  /  CLAY'],
  ['MULTI-BOUNCE GI', 'C++ BVH  +  3-BOUNCE SH', 'DIRECT ONLY', 'INDIRECT  +  DIRECT'],
  ['SURFACE SHADERS', 'PARALLAX INTERIOR  &  WET ASPHALT', 'CLAY', 'PBR MATERIALS'],
  ['CUSTOM HDR SKY', 'VOLUMETRIC GOD RAYS', 'SCATTERING', 'HDR COMPOSITE'],
  ['HDR POST-PROCESSING', 'KAWASE BLOOM  +  AGX', 'LINEAR HDR', 'KAWASE BLOOM'],
  ['REAL-TIME FINAL RENDER', 'MAGIC HOUR', '', ''],
] as const

export const cuts = [0, 8, 20, 32, 44, 52, 60]

export function direct(time: number, portrait: boolean) {
  const t = MathUtils.clamp(time, 0, 60)
  const index = shots.findIndex((s) => t < s.end)
  const take = index < 0 ? shots.length - 1 : index
  const shot = shots[take]
  const chapter = take < 2 ? take : take - 1
  // Distance rather than spline knot index controls speed. Ease into each
  // dolly without stopping at every edit.
  const linear = (t - shot.start) / (shot.end - shot.start)
  const travel = MathUtils.lerp(linear, fade(linear, 0, 1), take === 6 ? 0.64 : 0.32)
  const eye = shot.eye.getPointAt(travel)
  const focus = shot.focus.getPointAt(travel)
  const fov = shot.fov + (portrait ? 20 : 0)
  let altitude = 11,
    azimuth = 1.4
  let wipe = 1
  let second = false
  let probes = 0

  if (chapter === 0) wipe = fade(t, 1.15, 6.85)
  if (chapter === 1) {
    probes = fade(t, 8.1, 9.65) * (1 - fade(t, 13.02, 14.15))
    wipe = take === 1 ? fade(t, 11.05, 14.95) : fade(t, 15.38, 18.94)
    // A transverse sun leaves both street floors in shade for the GI study.
    azimuth = 49
    altitude = 15
  }
  if (chapter === 2) wipe = fade(t, 22.35, 29.65)
  if (chapter === 3) {
    const day = 1 - fade(t, 33.05, 38)
    const night = fade(t, 38.35, 43.65)
    altitude = 11 + day * 42 - night * 25
    azimuth = 1.4 - 3.5 * day + 2.8 * night
    // Follow the sun down through the canyon, then hold on the night street.
    focus.y =
      eye.y +
      Math.hypot(focus.x - eye.x, focus.z - eye.z) *
        Math.tan(MathUtils.degToRad(9.6 + 39.5 * day - 5.7 * night))
    wipe = fade(t, 34.45, 35.95)
  }
  if (chapter === 4) {
    altitude = -12
    second = t >= 46.9
    wipe = second ? fade(t, 46.9, 49.1) : fade(t, 44.5, 46.85)
  }
  return { t, chapter, take, eye, focus, fov, altitude, azimuth, probes, wipe, second }
}
export type Frame = ReturnType<typeof direct>
