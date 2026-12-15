import * as T from 'three'
import { MobileFpsController } from './controls/MobileFpsController'
import { defaults, lighting, type Period } from './core/lighting'
import { createCore, type CityData, type GIResult, type Reply } from './core/wasm'
import { HdrPipeline } from './render/HdrPipeline'
import { Hud } from './ui/Hud'

const canvas = document.querySelector('canvas')!
const loading = document.getElementById('loading')!
function fail(message: string) {
  console.error(message)
  loading.hidden = false
  loading.querySelector('span')!.textContent = message
}
async function start() {
  const base = new URL('./', window.location.href).href
  const settings = defaults()
  const worker = new Worker(new URL('./core/city.worker.ts', import.meta.url), { type: 'module' })
  const core = createCore(base)
  let receiveCity!: (data: CityData) => void
  const city = new Promise<CityData>((resolve) => {
    receiveCity = resolve
  })
  let generation = 0,
    pending = 0,
    busy = true,
    timer = 0
  let result: GIResult | undefined
  let pipeline: HdrPipeline | undefined
  const send = () => {
    if (busy || document.hidden || pending === generation) return
    busy = true
    generation = pending
    worker.postMessage({ id: generation, light: lighting(settings) })
  }
  worker.onerror = (e) => fail('都市生成エラー ' + e.message)
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.type === 'error') return fail(data.message)
    if (data.type === 'city') {
      receiveCity(data)
      return
    }
    busy = false
    if (data.id === pending) {
      result = data
      pipeline?.setGI(data)
    }
    send()
  }
  worker.postMessage({ base, id: 0, light: lighting(settings) })
  const [module, data] = await Promise.all([core, city])
  const camera = new T.PerspectiveCamera(69, 1, 0.11, 1250)
  const stage = (pipeline = new HdrPipeline(canvas, camera, settings, data))
  if (result) stage.setGI(result)
  let controller: MobileFpsController
  let deferredLight = false
  function updateLight() {
    stage.setLight(false)
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      if (document.hidden) deferredLight = true
      else stage.setLight(true)
      pending++
      send()
      timer = 0
    }, 135)
  }
  const hud = new Hud(settings, {
    light: updateLight,
    quality: () => stage.resize(),
    warp: (i) => controller.warp(i),
  })
  controller = new MobileFpsController(module, data.shapes, camera, canvas, hud.pad)
  let frame = 0,
    calls = 0,
    fps = 0,
    counter = 0,
    previous = 0,
    last = 0,
    handle = 0,
    elapsed = 0
  function draw(now: number) {
    if (document.hidden) return
    if (!result) {
      handle = requestAnimationFrame(draw)
      return
    }
    const dt = previous ? Math.min(0.09, (now - previous) / 1000) : 0
    previous = now
    elapsed += dt
    controller.update(dt)
    const count = stage.draw(elapsed)
    if (count) {
      calls = count
      counter++
    }
    frame++
    if (!last) last = now
    if (now - last >= 700) {
      fps = (counter * 1000) / (now - last)
      hud.stats(fps, calls, result?.stats.solveMs ?? 0)
      counter = 0
      last = now
    }
    if (result && !loading.hidden) {
      loading.hidden = true
      document.getElementById('hud')!.hidden = false
    }
    handle = requestAnimationFrame(draw)
  }
  window.addEventListener('resize', () => stage.resize())
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(handle)
    controller.stop()
    previous = last = counter = 0
    if (!document.hidden) {
      if (deferredLight) {
        stage.setLight(true)
        deferredLight = false
      }
      send()
      handle = requestAnimationFrame(draw)
    }
  })
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    cancelAnimationFrame(handle)
    fail('描画を中断しました。復帰を待っています。')
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  const debug = {
    vertexCount: data.vertices.length / 10,
    buildings: data.buildings,
    generationMs: data.generationMs,
    instancedMeshCount: stage.props.meshes.length,
    instances: data.props.map((p) => p.length / 16),
    get ready() {
      return !!result && !busy && !timer && loading.hidden
    },
    get gi() {
      return result?.stats
    },
    get frame() {
      return frame
    },
    get renderedFrames() {
      return stage.frames
    },
    get triangles() {
      return stage.renderer.info.render.triangles
    },
    get fps() {
      return fps
    },
    get drawCalls() {
      return calls
    },
    get player() {
      return {
        ...camera.position,
        ground: controller.ground,
        eyeHeight: camera.position.y - controller.ground,
        pitch: camera.rotation.x,
        yaw: camera.rotation.y,
      }
    },
    get settings() {
      return { ...settings }
    },
    get dpr() {
      return stage.renderer.getPixelRatio()
    },
    warp: (i: number) => controller.warp(i),
    period: (p: Period) => hud.period(p),
    giEnabled: (enabled: boolean) => hud.gi(enabled),
    menu: (open: boolean) => hud.open(open),
  }
  Object.assign(window, { __CITY_DEBUG__: debug })
  handle = requestAnimationFrame(draw)
}
start().catch((e) => fail(String(e)))
if ('serviceWorker' in navigator && import.meta.env.PROD)
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn(e))
