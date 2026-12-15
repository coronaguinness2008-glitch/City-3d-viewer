export const periods = {
  morning: { label: '朝', clock: '07:30', altitude: 22, azimuth: 64 },
  day: { label: '昼', clock: '14:00', altitude: 57, azimuth: 350 },
  dusk: { label: '夕暮れ', clock: '17:30', altitude: 11, azimuth: 1.4 },
  night: { label: '夜', clock: '21:00', altitude: -14, azimuth: 298 },
}
export type Period = keyof typeof periods
export type Quality = 'high' | 'balanced' | 'eco'
export const qualities = {
  high: { label: '最高画質', dpr: 1.5, steps: 24 },
  balanced: { label: 'バランス', dpr: 1.25, steps: 16 },
  eco: { label: '省電力', dpr: 1, steps: 0 },
}
export interface Settings {
  period: Period
  altitude: number
  azimuth: number
  mist: number
  wet: number
  gi: boolean
  quality: Quality
}
export function defaults(): Settings {
  return { period: 'dusk', altitude: 11, azimuth: 1.4, mist: 1, wet: 0.88, gi: true, quality: 'balanced' }
}

export type RGB = [number, number, number]
const saturate = (x: number) => Math.min(1, Math.max(0, x))
export function lighting({ altitude, azimuth }: Settings) {
  const theta = (altitude * Math.PI) / 180,
    phi = (azimuth * Math.PI) / 180
  const sun: RGB = [Math.cos(theta) * Math.sin(phi), Math.sin(theta), -Math.cos(theta) * Math.cos(phi)]
  const power = saturate(sun[1] * 10) * (4.8 + 3.8 * sun[1])
  const noon = saturate((altitude - 3) / 35)
  const daylight = saturate((altitude + 9) / 21)
  const direct: RGB = [power, power * (0.254 + noon * 0.69), power * (0.044 + noon * 0.81)]
  const sky: RGB = [
    0.022 + daylight * (0.38 + 0.26 * noon),
    0.04 + daylight * (0.48 + 0.39 * noon),
    0.105 + daylight * (0.78 + 0.58 * noon),
  ]
  const electric = 0.055 + 0.945 * saturate((26 - altitude) / 24)
  return { sun, direct, sky, electric, daylight, noon }
}
export type Lighting = ReturnType<typeof lighting>
