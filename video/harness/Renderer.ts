import * as T from 'three'
import { uniforms } from '../../web/src/render/Common'
import { CityMesh } from '../../web/src/render/CityMesh'
import { contacts } from '../../web/src/render/Contacts'
import { makeAtlas } from '../../web/src/render/Atlas'
import { createProps } from '../../web/src/render/Props'
import { Sector } from '../../web/src/render/Sector'
import { fountain } from '../../web/src/render/Fountain'
import { surfaceMaterial, cityDepth } from '../../web/src/render/SurfaceShaders'
import { target } from '../../web/src/render/Pass'
import { ProceduralHdrSky } from '../../web/src/render/ProceduralHdrSky'
import { VolumetricPass } from '../../web/src/render/VolumetricPass'
import { Composite } from './Composite'
import { studyMaterial, probeField } from './Studies'
import { Sun, loadCity, lampPositions } from './City'
import { fade, type Frame } from './Director'

// The on-screen HdrPipeline intentionally caches the previous camera, mirror
// and input state. This offline graph shares its components but has no history.
export class Renderer {
  readonly gl: WebGL2RenderingContext
  private readonly r: T.WebGLRenderer
  private scene = new T.Scene()
  private background = new T.Scene()
  private camera = new T.PerspectiveCamera(60, 1, 0.11, 1250)
  private mirror = new T.PerspectiveCamera()
  private key = new T.DirectionalLight()
  private s = uniforms(makeAtlas())
  private sky: ProceduralHdrSky
  private sun: Sun
  private lamps: T.Vector3[]
  private city: CityMesh
  private props: ReturnType<typeof createProps>
  private surface = surfaceMaterial(this.s)
  private propSurface = surfaceMaterial(this.s, true)
  private spray = fountain(this.s)
  private field = probeField(this.s)
  private hdr = target(true)
  private mirrorTarget = target(true)
  private study = target(true)
  private fog = new VolumetricPass(this.s, this.hdr)
  private composite = new Composite()
  private model = studyMaterial(this.s, this.composite)
  private zPass: T.Mesh
  private cell = ''
  private width = 0
  private height = 0
  private error = ''

  constructor({ core, city }: Awaited<ReturnType<typeof loadCity>>) {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    })
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL 2 / RGBA16F required')
    this.gl = gl
    const r = (this.r = new T.WebGLRenderer({ canvas, context: gl, premultipliedAlpha: false }))
    r.debug.onShaderError = (ctx, p, v, f) => {
      this.error = [ctx.getProgramInfoLog(p), ctx.getShaderInfoLog(v), ctx.getShaderInfoLog(f)].join(' ')
      throw new Error('GLSL compilation failed ' + this.error)
    }
    this.camera.rotation.order = 'YXZ'
    this.mirror.rotation.order = 'YXZ'
    r.shadowMap.enabled = true
    r.shadowMap.autoUpdate = false
    r.shadowMap.type = T.PCFSoftShadowMap
    const key = this.key
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { left: -146, right: 146, bottom: -146, top: 146, near: 1, far: 1460 })
    key.shadow.camera.updateProjectionMatrix()
    this.s.sunMatrix.value = key.shadow.matrix
    this.scene.add(key, key.target, this.background, this.spray, this.field.dots)
    this.s.contactMap.value = contacts(city.shapes)
    this.lamps = lampPositions(city)
    this.city = new CityMesh(city, this.surface)
    this.city.onBeforeRender = () => {
      this.s.shadowTex.value = key.shadow.map?.texture ?? null
    }
    this.zPass = new T.Mesh(this.city.geometry, cityDepth(this.s))
    this.zPass.frustumCulled = false
    this.zPass.renderOrder = -2
    this.scene.add(this.zPass, this.city)
    this.props = createProps(city.props, this.propSurface, this.scene)
    this.sky = new ProceduralHdrSky(r, this.background, this.s)
    this.sun = new Sun(core, this.s)
    // Only the offline meshes need a local triangle corner per vertex.
    for (const mesh of this.props.meshes)
      if (mesh.geometry.index) mesh.geometry = mesh.geometry.toNonIndexed()
  }

  private size(w: number, h: number) {
    if (this.width === w && this.height === h) return
    this.width = w
    this.height = h
    this.r.setSize(w, h, false)
    this.camera.aspect = w / h
    this.hdr.setSize(w, h)
    this.mirrorTarget.setSize(Math.ceil(w * 0.65), Math.ceil(h * 0.65))
    this.study.setSize(w, h)
    this.fog.resize(w, h)
    this.composite.resize(w, h)
  }

  private configure(f: Frame) {
    const { camera: c, r, s } = this
    c.position.copy(f.eye)
    c.fov = f.fov
    c.lookAt(f.focus)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    this.composite.scan.wipe.value = f.wipe
    const movedSun = this.sun.update(f.altitude, f.azimuth)
    if (movedSun || !s.skyMap.value) this.sky.update()
    s.giStrength.value = 1
    s.time.value = f.t
    s.wetness.value = 0.93
    s.strength.value = f.chapter === 3 ? 1.22 : 1.02
    const sector = new Sector()
    sector.update(c)
    // Round from the current pose, never from the previous rendered frame.
    // Max displacement is 5.66 m, inside Sector's 10.5 m visibility margin.
    const anchor = c.position.clone().setY(0).divideScalar(8).round().multiplyScalar(8)
    this.city.update(anchor, sector)
    this.props.update(anchor, sector)
    const cell = anchor.x + '/' + anchor.z + '/' + f.take
    if (movedSun || cell !== this.cell) {
      this.cell = cell
      const target = this.key.target.position
      target.set(f.take === 2 ? -48 : 0, 56, f.take === 2 ? -160 : f.take === 6 ? 50 : 106)
      this.key.position.copy(target).addScaledVector(s.sun.value, 720)
      r.shadowMap.needsUpdate = true
    }
    const near = this.lamps
      .slice()
      .sort((a, b) => a.distanceToSquared(c.position) - b.distanceToSquared(c.position))
    s.lamps.value.forEach((v, i) => v.copy(near[i]))
  }

  private surfaces(study: boolean) {
    this.background.visible = this.spray.visible = !study
    this.field.dots.visible = false
    this.city.material = study ? this.model : this.surface
    for (const mesh of this.props.meshes) mesh.material = study ? this.model : this.propSurface
  }

  private reflect() {
    const { camera: c, mirror: m, s, r } = this
    m.copy(c)
    m.fov = c.fov + 9
    m.updateProjectionMatrix()
    m.position.y = 0.11 - c.position.y
    m.rotation.set(-c.rotation.x, c.rotation.y, 0, 'YXZ')
    m.updateMatrixWorld()
    s.reflectedVP.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse)
    s.capture.value = true
    s.reflected.value = null
    r.setRenderTarget(this.mirrorTarget)
    r.render(this.scene, m)
    s.reflected.value = this.mirrorTarget.texture
    s.capture.value = false
  }

  render(f: Frame, w: number, h: number) {
    this.size(w, h)
    this.configure(f)
    const { r, s, camera: c } = this
    let reference = this.study.texture
    let image = this.hdr.texture
    if (f.chapter < 2 || (f.chapter === 2 && f.wipe < 1)) {
      this.surfaces(true)
      this.model.uniforms.irradiance.value = f.chapter === 1
      this.field.show(c, f.probes)
      r.setClearColor(f.chapter === 1 ? 0xa4b7ce : 0xd2e1ef, 0)
      r.setRenderTarget(this.study)
      r.render(this.scene, c)
    }
    if (f.chapter > 2 || (f.chapter === 2 && f.wipe > 0)) {
      this.surfaces(false)
      r.setClearColor(0, 1)
      this.reflect()
      r.setRenderTarget(this.hdr)
      r.render(this.scene, c)
      image = this.fog.run(r, c, f.altitude > 0 ? 24 : 0)
      if (f.chapter === 3) reference = this.hdr.texture
    }
    this.composite.draw(r, f, reference, image, 0.87 + 0.53 * (1 - s.daylight.value), fade(f.t, 59.03, 59.95))
    this.gl.finish()
    const error = this.gl.getError()
    if (error || this.error || this.gl.isContextLost()) throw new Error('WebGL ' + error + ' ' + this.error)
    return { canvas: r.domElement, energy: this.sun.energy }
  }
}
