import * as T from 'three'

// Conservative horizontal frustum common to the main and mirror cameras.
// Margin covers the full motion before the lists are refreshed, plus the
// width of the largest street prop. At steep pitch all azimuths are kept.
export class Sector {
  private fx = 0
  private fz = 0
  private cos = 0
  private sin = 0
  private yaw = Infinity
  private pitch = Infinity
  private aspect = 0
  readonly origin = new T.Vector3(Infinity, 0, 0)

  update(c: T.PerspectiveCamera) {
    if (
      c.position.distanceToSquared(this.origin) < 100 &&
      this.aspect === c.aspect &&
      Math.abs(this.yaw - c.rotation.y) < 0.16 &&
      Math.abs(this.pitch - c.rotation.x) < 0.12
    )
      return false
    this.origin.copy(c.position)
    this.yaw = c.rotation.y
    this.pitch = c.rotation.x
    this.aspect = c.aspect
    this.fx = -Math.sin(this.yaw)
    this.fz = -Math.cos(this.yaw)
    const slope = Math.tan(((c.fov + 9) * Math.PI) / 360)
    const tilt = Math.abs(this.pitch) + 0.12
    const minForward = Math.cos(tilt) - slope * Math.sin(tilt)
    const half = Math.atan2(c.aspect * slope, minForward) + 0.17
    this.cos = half >= Math.PI / 2 ? -1 : Math.cos(half)
    this.sin = Math.sin(half)
    return true
  }
  contains(dx: number, dz: number, radius = 4) {
    if (this.cos < 0) return true
    const along = dx * this.fx + dz * this.fz
    const across = Math.abs(dx * this.fz - dz * this.fx)
    return across * this.cos - along * this.sin < radius + 10.5
  }
}
