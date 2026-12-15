import * as T from 'three'
import type { CityCore } from '../core/wasm'

export const locations = [
  { label: '中央ロータリー広場', x: -8, z: 17, yaw: 25, pitch: 12 },
  { label: '超高層ビル街の谷間', x: -6.7, z: 123, yaw: 3.8, pitch: 10 },
  { label: '並木通りプロムナード', x: 89.8, z: 143, yaw: 1, pitch: 6 },
  { label: '高架下ストリート', x: -56, z: -158.9, yaw: 82, pitch: 3 },
]
const rad = Math.PI / 180
const clamp = T.MathUtils.clamp

export class MobileFpsController {
  private yaw = 0
  private pitch = 0
  private targetYaw = 0
  private targetPitch = 0
  private stick = new T.Vector2()
  private look = new T.Vector2()
  private keys = new Set<string>()
  private joystickId: number | null = null
  private lookId: number | null = null
  private thumb: HTMLElement
  private foot = 0
  private phase = 0
  private bob = 0
  location = 1
  ground = 0

  constructor(
    private core: CityCore,
    shapes: Float32Array,
    private camera: T.PerspectiveCamera,
    canvas: HTMLCanvasElement,
    pad: HTMLElement,
  ) {
    const ptr = core._allocate_shapes(shapes.length / 27)
    core.HEAPF32.set(shapes, ptr >>> 2)
    core._index_shapes()
    this.thumb = pad.querySelector('span')!
    this.warp(1)
    const stickMove = (e: PointerEvent) => {
      if (e.pointerId !== this.joystickId) return
      const box = pad.getBoundingClientRect()
      const r = box.width * 0.345
      this.stick.set((e.clientX - box.left - box.width / 2) / r, (e.clientY - box.top - box.height / 2) / r)
      this.stick.clampLength(0, 1)
      this.thumb.style.transform = 'translate(' + this.stick.x * r + 'px,' + this.stick.y * r + 'px)'
    }
    pad.onpointerdown = (e) => {
      if (this.joystickId !== null) return
      this.joystickId = e.pointerId
      pad.setPointerCapture(e.pointerId)
      stickMove(e)
    }
    pad.onpointermove = stickMove
    pad.onlostpointercapture =
      pad.onpointerup =
      pad.onpointercancel =
        (e) => {
          if (e.pointerId === this.joystickId) this.center()
        }
    canvas.onpointerdown = (e) => {
      if (this.lookId !== null || e.button !== 0) return
      this.lookId = e.pointerId
      canvas.setPointerCapture(e.pointerId)
      this.look.set(e.clientX, e.clientY)
    }
    canvas.onpointermove = (e) => {
      if (e.pointerId !== this.lookId) return
      const speed = e.pointerType === 'mouse' ? 0.0035 : 0.0051
      this.targetYaw += (e.clientX - this.look.x) * speed
      this.targetPitch = clamp(this.targetPitch - (e.clientY - this.look.y) * speed, -75 * rad, 80 * rad)
      this.look.set(e.clientX, e.clientY)
    }
    canvas.onlostpointercapture =
      canvas.onpointerup =
      canvas.onpointercancel =
        (e) => {
          if (e.pointerId === this.lookId) this.lookId = null
        }
    window.addEventListener('keydown', (e) => {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) this.keys.add(e.code)
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.stop())
    window.addEventListener('contextmenu', (e) => e.preventDefault())
  }
  private center() {
    this.joystickId = null
    this.stick.set(0, 0)
    this.thumb.style.transform = ''
  }
  stop() {
    this.keys.clear()
    this.center()
    this.lookId = null
    this.targetPitch = this.pitch
    this.targetYaw = this.yaw
  }
  warp(index: number) {
    const loc = locations[index]
    if (!loc) return
    this.stop()
    this.location = index
    this.bob = this.phase = 0
    this.targetYaw = this.yaw = loc.yaw * rad
    this.targetPitch = this.pitch = loc.pitch * rad
    this.camera.position.set(loc.x, 0, loc.z)
    this.move(0, 0)
    this.foot = this.ground
    this.update(0)
  }
  private move(dx: number, dz: number) {
    const pos = this.camera.position
    const idx = this.core._move_player(pos.x, pos.z, dx, dz) >>> 2
    const heap = this.core.HEAPF32
    pos.x = heap[idx]
    this.ground = heap[idx + 1]
    pos.z = heap[idx + 2]
  }
  update(dt: number) {
    const key = (name: string) => Number(this.keys.has(name))
    let x = key('KeyD') - key('KeyA') + this.stick.x,
      z = key('KeyW') - key('KeyS') - this.stick.y
    const mag = Math.hypot(x, z)
    const smooth = 1 - Math.exp(-dt * 17)
    const damp = (a: number, b: number) => (Math.abs(a - b) < 1e-5 ? b : a + (b - a) * smooth)
    this.yaw = damp(this.yaw, this.targetYaw)
    this.pitch = damp(this.pitch, this.targetPitch)
    if (mag > 0.065) {
      const run = key('ShiftLeft') || key('ShiftRight') || this.stick.length() >= 0.8
      const step = (dt * (run ? 5.6 : 2.36)) / Math.max(1, mag)
      x *= step
      z *= step
      const s = Math.sin(this.yaw),
        c = Math.cos(this.yaw)
      this.move(c * x + s * z, s * x - c * z)
      this.phase += mag * step * 4.3
    }
    this.bob = damp(this.bob, mag > 0.065 ? 0.018 * Math.sin(this.phase) : 0)
    this.foot = damp(this.foot, this.ground)
    this.camera.position.y = this.foot + 1.65 + this.bob
    this.camera.rotation.set(this.pitch, -this.yaw, 0, 'YXZ')
  }
}
