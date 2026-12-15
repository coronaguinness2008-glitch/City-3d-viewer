import { direct } from './Director'
import { loadCity } from './City'
import { Renderer } from './Renderer'
import { titleFilm } from './Overlay'

const film = document.querySelector('canvas')!
const ctx = film.getContext('2d', { alpha: false, willReadFrequently: true })!
const ready = loadCity().then((data) => new Renderer(data))

async function renderFrame(frameIndex: number, fps: number, width: number, height: number) {
  if (
    ![frameIndex, fps, width, height].every(Number.isSafeInteger) ||
    fps < 1 ||
    frameIndex < 0 ||
    frameIndex > 60 * fps ||
    width < 2 ||
    height < 2
  )
    throw new RangeError('Invalid film time or size')
  const stage = await ready
  if (film.width !== width || film.height !== height) {
    film.width = width
    film.height = height
  }
  const f = direct(frameIndex / fps, width < height)
  const { canvas, energy } = stage.render(f, width, height)
  ctx.drawImage(canvas, 0, 0)
  titleFilm(ctx, f, frameIndex, fps)
  return {
    frameIndex,
    width,
    height,
    time: f.t,
    chapter: f.chapter + 1,
    eye: f.eye.toArray(),
    sun: f.altitude,
    energy,
    wipe: f.wipe,
    probes: f.probes,
  }
}

declare global {
  interface Window {
    __RENDER_FRAME__: typeof renderFrame
  }
}
window.__RENDER_FRAME__ = renderFrame
