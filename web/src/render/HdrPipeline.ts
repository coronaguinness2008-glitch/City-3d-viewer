import { Sector } from './Sector'
import { fountain } from './Fountain'
import { contacts } from './Contacts'
import * as T from 'three'
import type { CityData, GIResult } from '../core/wasm'
import { lighting, qualities, type Settings } from '../core/lighting'
import { uniforms } from './Common'
import { CityMesh } from './CityMesh'
import { makeAtlas } from './Atlas'
import { surfaceMaterial, cityDepth } from './SurfaceShaders'
import { createProps } from './Props'
import { ProceduralHdrSky } from './ProceduralHdrSky'
import { uploadProbes } from './Probes'
import { VolumetricPass } from './VolumetricPass'
import { PostProcessPass } from './PostProcessPass'
import { target } from './Pass'

export class HdrPipeline {
  readonly renderer: T.WebGLRenderer
  private readonly scene = new T.Scene()
  private readonly shared = uniforms(makeAtlas())
  private readonly sun = new T.DirectionalLight()
  private readonly main = target(true)
  private readonly reflection = target(true)
  private readonly mirror = new T.PerspectiveCamera()
  private readonly fog = new VolumetricPass(this.shared, this.main)
  private readonly post = new PostProcessPass()
  private readonly sky: ProceduralHdrSky
  private readonly city: CityMesh
  readonly props: ReturnType<typeof createProps>
  private readonly lamps: T.Vector3[] = []
  private readonly region = new T.Vector3(Infinity, 0, 0)
  private readonly lampOrigin = new T.Vector3(Infinity, 0, 0)
  private readonly sector = new Sector()
  private readonly lastView = new T.Matrix4()
  private dirty = true
  constructor(
    canvas: HTMLCanvasElement,
    private camera: T.PerspectiveCamera,
    private settings: Settings,
    data: CityData,
  ) {
    const context = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    })
    if (
      !context ||
      !(context.getExtension('EXT_color_buffer_float') || context.getExtension('EXT_color_buffer_half_float'))
    )
      throw new Error('WebGL 2 と浮動小数点カラー出力に対応したブラウザが必要です。')
    const renderer = (this.renderer = new T.WebGLRenderer({ canvas, context }))
    renderer.info.autoReset = false
    renderer.shadowMap.enabled = true
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.setRenderTarget(this.main)
    if (context.checkFramebufferStatus(context.FRAMEBUFFER) !== context.FRAMEBUFFER_COMPLETE)
      throw new Error('HDR バッファを作成できませんでした。')
    renderer.setRenderTarget(null)

    const light = this.sun
    light.castShadow = true
    light.shadow.mapSize.set(2048, 2048)
    Object.assign(light.shadow.camera, { left: -146, right: 146, bottom: -146, top: 146, near: 1, far: 1460 })
    light.shadow.camera.updateProjectionMatrix()
    this.shared.sunMatrix.value = light.shadow.matrix
    this.scene.add(light, light.target)
    this.shared.contactMap.value = contacts(data.shapes)
    this.scene.add(fountain(this.shared))
    this.city = new CityMesh(data, surfaceMaterial(this.shared))
    this.city.onBeforeRender = () => {
      this.shared.shadowTex.value = light.shadow.map?.texture ?? null
    }
    const zPass = new T.Mesh(this.city.geometry, cityDepth(this.shared))
    zPass.renderOrder = -2
    zPass.frustumCulled = false
    this.scene.add(zPass, this.city)
    this.props = createProps(data.props, surfaceMaterial(this.shared, true), this.scene)
    for (let k = 0; k < data.props[1].length; k += 16) {
      const m = data.props[1]
      this.lamps.push(new T.Vector3(m[k + 12], m[k + 13] + 4.34, m[k + 14]))
    }
    this.sky = new ProceduralHdrSky(renderer, this.scene, this.shared)
    this.resize()
    this.setLight(false)
  }
  resize() {
    const w = window.innerWidth,
      h = window.innerHeight
    const presetMaxDpr = qualities[this.settings.quality].dpr
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, presetMaxDpr))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.fov = this.camera.aspect < 1 ? 82 : 69
    this.camera.updateProjectionMatrix()
    const size = this.renderer.getDrawingBufferSize(new T.Vector2())
    this.main.setSize(size.x, size.y)
    const factor = this.settings.quality === 'high' ? 0.65 : this.settings.quality === 'eco' ? 0.28 : 0.45
    this.reflection.setSize(Math.ceil(size.x * factor), Math.ceil(size.y * factor))
    this.fog.resize(size.x, size.y)
    this.post.resize(size.x, size.y)
    this.dirty = true
  }
  setLight(updateMap: boolean) {
    const l = lighting(this.settings),
      s = this.shared
    s.sun.value.fromArray(l.sun)
    s.direct.value.fromArray(l.direct)
    s.skyColor.value.fromArray(l.sky)
    s.noon.value = l.noon
    s.daylight.value = l.daylight
    s.electric.value = l.electric
    if (updateMap) this.sky.update()
    this.renderer.shadowMap.needsUpdate = true
    this.dirty = true
  }
  setGI(data: GIResult) {
    uploadProbes(this.shared.probes.value, data.probes)
    this.dirty = true
  }
  private reflect() {
    const c = this.camera,
      m = this.mirror,
      s = this.shared
    m.copy(c)
    // A border allows reflection reuse for small changes in viewing angle.
    m.fov = Math.min(110, c.fov + 9)
    m.updateProjectionMatrix()
    m.position.y = 0.11 - c.position.y
    m.rotation.set(-c.rotation.x, c.rotation.y, 0, 'YXZ')
    m.updateMatrixWorld()
    s.reflectedVP.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse)
    s.capture.value = true
    s.reflected.value = null
    this.renderer.setRenderTarget(this.reflection)
    this.renderer.render(this.scene, m)
    s.reflected.value = this.reflection.texture
    s.capture.value = false
  }
  private lastMirrorTime = -1
  private lastMist = -1
  private lastWet = -1
  frames = 0
  draw(t: number) {
    const renderer = this.renderer,
      c = this.camera,
      s = this.shared,
      settings = this.settings
    c.updateMatrixWorld()
    if (!s.skyMap.value) this.sky.update()
    const changed =
      this.dirty || !this.lastView.equals(c.matrixWorld) || s.giStrength.value !== Number(settings.gi)
    // The only animated surface is fountain water. Outside the plaza the
    // browser can hold the last frame with the GPU idle until input changes.
    if (
      !changed &&
      this.lastMist === settings.mist &&
      this.lastWet === settings.wet &&
      c.position.x ** 2 + c.position.z ** 2 > 44 * 44
    )
      return 0
    this.frames++
    renderer.info.reset()
    this.lastMist = settings.mist
    this.lastWet = settings.wet
    if (c.position.distanceToSquared(this.region) > 12 * 12) {
      this.region.copy(c.position)
      renderer.shadowMap.needsUpdate = true
    }
    if (this.sector.update(c)) {
      this.city.update(c.position, this.sector)
      this.props.update(c.position, this.sector)
    }
    if (c.position.distanceToSquared(this.lampOrigin) > 16) {
      this.lampOrigin.copy(c.position)
      this.lamps.sort((a, b) => a.distanceToSquared(c.position) - b.distanceToSquared(c.position))
      for (let i = 0; i < 8; i++) s.lamps.value[i].copy(this.lamps[i])
    }
    if (renderer.shadowMap.needsUpdate) {
      this.sun.target.position.copy(this.region).setY(56)
      this.sun.position.copy(this.sun.target.position).addScaledVector(s.sun.value, 720)
    }
    s.time.value = t
    s.strength.value = settings.mist
    s.wetness.value = settings.wet
    if (s.giStrength.value !== Number(settings.gi)) this.dirty = true
    s.giStrength.value = Number(settings.gi)
    const eco = settings.quality === 'eco'
    const high = settings.quality === 'high'
    const m = this.mirror
    const moved = (m.position.x - c.position.x) ** 2 + (m.position.z - c.position.z) ** 2
    const turn = Math.abs(c.rotation.x + m.rotation.x) + Math.abs(c.rotation.y - m.rotation.y)
    const animation =
      c.position.x ** 2 + c.position.z ** 2 < 44 * 44 && t - this.lastMirrorTime > (eco ? 0.18 : 0.08)
    if (this.dirty || animation || high || moved > (eco ? 0.09 : 0.0056) || turn > 0.068) {
      this.reflect()
      this.lastMirrorTime = t
      this.dirty = false
    }
    this.lastView.copy(c.matrixWorld)
    renderer.setRenderTarget(this.main)
    renderer.render(this.scene, c)
    const steps = settings.mist > 0 && s.sun.value.y > 0 ? qualities[settings.quality].steps : 0
    const color = this.fog.run(renderer, c, steps)
    this.post.run(renderer, color, 0.87 + 0.53 * (1 - s.daylight.value), eco)
    return renderer.info.render.calls
  }
}
