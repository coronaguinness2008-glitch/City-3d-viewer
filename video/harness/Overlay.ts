import { cuts, fade, titles, type Frame } from './Director'

const cyan = '#83f5ec'
const white = '#fcfdfc'
const sans = 'Arial, "Liberation Sans", sans-serif'
const mono = '"Liberation Mono", monospace'
const pad = (v: number) => String(v).padStart(2, '0')
function timecode(frame: number, fps: number) {
  return [Math.floor(frame / (fps * 60)), Math.floor(frame / fps) % 60, frame % fps].map(pad).join(':')
}

// All dimensions are in 720-unit short-edge film space. No DOM or browser
// chrome is captured, including when the page has a different viewport.
export function titleFilm(ctx: CanvasRenderingContext2D, f: Frame, frame: number, fps: number) {
  const { width, height } = ctx.canvas
  const scale = Math.min(width, height) / 720
  const w = width / scale,
    h = height / scale
  const portrait = h > w,
    inset = portrait ? 40 : 58
  const t = f.t
  const out = 1 - fade(t, 59.03, 59.95)
  const card = fade(t, 57, 57.47)
  const [title, detail, before, after] = titles[f.chapter]
  ctx.save()
  ctx.scale(scale, scale)
  function band(top: number, bottom: number, color: string) {
    const g = ctx.createLinearGradient(0, top, 0, bottom)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(3,9,18,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, Math.min(top, bottom), w, Math.abs(bottom - top))
  }
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'left',
    track = 0,
    face = sans,
    weight = 500,
    max = w - 2 * inset,
  ) {
    ctx.font = `${weight} ${size}px ${face}`
    ctx.textAlign = align
    ctx.letterSpacing = track + 'px'
    ctx.fillStyle = color
    ctx.fillText(value, x, y, max)
  }
  function rule(x: number, y: number, length: number, thickness: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, length, thickness)
  }
  const appear = fade(t, cuts[f.chapter], cuts[f.chapter] + 0.46)
  const vanish = 1 - fade(t, cuts[f.chapter + 1] - 0.35, cuts[f.chapter + 1])
  const slide = 10 * (1 - appear)
  ctx.globalAlpha = (1 - card) * out
  band(h, h - (portrait ? 332 : 236), 'rgba(2,8,16,.95)')
  const base = h - (portrait ? 105 : 72) + slide
  ctx.globalAlpha = appear * vanish * (1 - card) * out
  const kicker = pad(f.chapter + 1) + '  //  ' + detail
  rule(inset, base - 62, 30, 2, cyan)
  text(kicker, inset + 42, base - 56, portrait ? 19 : 16, cyan, 'left', 1.25, mono, 600, w - 2 * inset - 42)
  text(
    title,
    inset,
    base,
    portrait ? 39 : 40,
    white,
    'left',
    1.4,
    sans,
    600,
    w - 2 * inset - (portrait ? 0 : 208),
  )
  ctx.globalAlpha = (1 - card) * out
  text(
    timecode(frame, fps),
    w - inset,
    h - (portrait ? 51 : 74),
    portrait ? 20 : 18,
    white,
    'right',
    1.4,
    mono,
  )
  const line = h - (portrait ? 28 : 38)
  rule(inset, line, w - 2 * inset, 1.25, '#ffffff55')
  rule(inset, line, ((w - 2 * inset) * t) / 60, 2, cyan)
  for (const cut of cuts.slice(1, -1)) rule(inset + ((w - 2 * inset) * cut) / 60, line - 3, 1, 7, '#ffffffad')

  if (f.chapter < 5) {
    ctx.globalAlpha = appear * vanish
    band(0, 128, 'rgba(0,8,16,.69)')
    const small = portrait ? 16 : 15
    const tags = f.second ? ['KAWASE BLOOM', 'BLOOM  +  AGX'] : [before, after]
    if (f.chapter === 3 && f.wipe === 1) tags[1] = 'SUN   ' + f.altitude.toFixed(1) + '°'
    if (f.probes > 0.2) tags[0] = 'L2 PROBES   /   48 × 16 × 48'
    const left = 1 - fade(f.wipe, 0.73, 1)
    const right = fade(f.wipe, 0, 0.27)
    const y = portrait ? 63 : 47
    const room = w * 0.5 - inset - 6
    if (left > 0) {
      ctx.globalAlpha = left * appear * vanish
      rule(inset, y - 12, 2, 13, white)
      text(tags[0], inset + 13, y, small, white, 'left', 1.2, mono, 600, room - 14)
    }
    if (right > 0) {
      ctx.globalAlpha = right * appear * vanish
      rule(w - inset - 2, y - 12, 2, 13, cyan)
      text(tags[1], w - inset - 12, y, small, cyan, 'right', 1.2, mono, 600, room - 14)
    }
  }
  if (card > 0) {
    ctx.globalAlpha = card * out
    rule(0, 0, w, h, 'rgba(2,8,17,.45)')
    const cy = h * (portrait ? 0.4 : 0.347) + 10 * (1 - card)
    ctx.shadowColor = 'rgba(0,0,0,.6)'
    ctx.shadowBlur = 12 * scale
    const a = 'C++17 Wasm SIMD  ·  3-Bounce SH GI'
    const b = 'Custom GLSL HDR & Volumetrics  ·  Three.js WebGL2'
    rule(w / 2 - 32, cy - (portrait ? 128 : 79), 64, 2, cyan)
    if (portrait) {
      text('PROCEDURAL', w / 2, cy - 44, 60, white, 'center', 5, sans, 600)
      text('METROPOLIS', w / 2, cy + 28, 60, white, 'center', 5, sans, 600)
      text('//', w / 2, cy + 84, 23, cyan, 'center', 1, mono)
      text(a, w / 2, cy + 128, 21, white, 'center', 0.4)
      text(b, w / 2, cy + 164, 21, white, 'center', 0.4)
    } else {
      text('PROCEDURAL METROPOLIS', w / 2, cy, 55, white, 'center', 5.5, sans, 600)
      text('//   ' + a + '  ·  ' + b, w / 2, cy + 56, 20, white, 'center', 0.6)
    }
  }
  ctx.restore()
}
