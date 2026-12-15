import type { Sector } from './Sector'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Keep the numeric values aligned with Mat in CityGenerator.h.
const steel = 6,
  silver = 7,
  brass = 8,
  stone = 5,
  light = 15,
  red = 16,
  wood = 20
const globe = 22,
  green = 23,
  rubber = 24,
  paint = 25,
  card = 26,
  screen = 27,
  bark = 32
const axisY = new T.Vector3(0, 1, 0)
type Point = [number, number, number]

class Model {
  parts: T.BufferGeometry[] = []
  add(g: T.BufferGeometry, mat: number, p: Point, ao = 1) {
    const count = g.attributes.position.count
    g.setAttribute('matId', new T.BufferAttribute(new Float32Array(count).fill(mat), 1))
    g.setAttribute('buildingAO', new T.BufferAttribute(new Float32Array(count).fill(ao), 1))
    this.parts.push(g.translate(...p))
  }
  box(mat: number, size: Point, p: Point, ao = 1) {
    this.add(new T.BoxGeometry(...size), mat, p, ao)
  }
  ellipsoid(mat: number, size: Point, p: Point, ao = 1) {
    this.add(new T.SphereGeometry(1, 8, 5).scale(...size), mat, p, ao)
  }
  cylinder(mat: number, r: number, top: number, bottom: number, h: number, x = 0, z = 0) {
    this.add(new T.CylinderGeometry(top, r, h, 10), mat, [x, bottom + h / 2, z])
  }
  branch(a: Point, b: Point, width: number) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a))
    const g = new T.CylinderGeometry(0.013, width, v.length(), 6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(axisY, v.normalize()))
    this.add(g, bark, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], 0.52)
  }
  foliage(p: Point, r: number, a: number) {
    for (let i = 0; i < 7; i++) {
      const plane = new T.PlaneGeometry(r * 2.56, r * 2.53)
      plane
        .rotateX((i - 3) * 0.53)
        .rotateY(a + i * 2.39)
        .translate(0.26 * r * Math.sin(i), 0.19 * r * Math.cos(i), 0.29 * r * Math.cos(i))
      this.add(plane, card, p)
    }
  }
  finish() {
    return mergeGeometries(this.parts)
  }
}

function tree() {
  const m = new Model()
  m.cylinder(bark, 0.25, 0.113, 0, 3.9)
  for (let i = 0; i < 10; i++) {
    const a = i * 2.399,
      r = 1.48 - i * 0.105
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      y = 4.1 + 0.34 * i
    const fork: Point = [x * 0.76, y - 1.19, z * 0.76]
    m.branch([0, 1.94 + i * 0.18, 0], fork, 0.12)
    m.branch(fork, [x, y, z], 0.062)
    m.branch(fork, [x - 0.57 * z, y - 0.31, z + 0.57 * x], 0.041)
    m.foliage([x, y, z], 1.31 + 0.16 * Math.sin(a), a)
  }
  return m.finish()
}
function shrub() {
  const m = new Model()
  m.foliage([0, 0.37, 0], 0.63, 1.3)
  return m.finish()
}
function lamp() {
  const m = new Model()
  m.cylinder(steel, 0.22, 0.22, 0, 0.12)
  m.cylinder(steel, 0.186, 0.13, 0.12, 0.73)
  m.cylinder(steel, 0.127, 0.064, 0.85, 0.26)
  m.cylinder(steel, 0.079, 0.055, 1.1, 2.71)
  for (const y of [0.17, 0.81, 1.04, 3.32, 3.45, 3.77]) {
    const r = y < 1 ? 0.19 : 0.105
    m.cylinder(brass, r, r, y, 0.047)
  }
  m.cylinder(steel, 0.094, 0.233, 3.75, 0.25)
  m.cylinder(brass, 0.258, 0.246, 4, 0.063)
  m.ellipsoid(globe, [0.289, 0.417, 0.289], [0, 4.34, 0])
  m.cylinder(steel, 0.345, 0.155, 4.59, 0.2)
  m.cylinder(brass, 0.36, 0.36, 4.59, 0.031)
  m.ellipsoid(steel, [0.151, 0.094, 0.151], [0, 4.79, 0])
  m.cylinder(steel, 0.05, 0.008, 4.86, 0.23)
  m.box(steel, [0.037, 0.04, 0.72], [0, 3.63, 0.338])
  m.box(steel, [0.037, 0.04, 0.72], [0, 2.22, 0.338])
  m.box(30, [0.018, 1.37, 0.48], [0, 2.923, 0.41])
  for (let k = 0; k < 4; k++) {
    m.cylinder(steel, 0.014, 0.019, 4.05, 0.55, 0.25 * Math.cos(k * 1.571), 0.25 * Math.sin(k * 1.571))
  }
  return m.finish()
}
function trafficSignal() {
  const m = new Model()
  m.cylinder(steel, 0.132, 0.073, 0, 5.43)
  m.box(steel, [0.14, 0.14, 3.04], [0, 5.18, 1.48])
  m.box(steel, [0.3, 0.54, 1.58], [0, 4.87, 2.71])
  for (let i = 0; i < 3; i++) {
    m.ellipsoid(i === 0 ? green : rubber, [0.062, 0.158, 0.158], [0.15, 4.88, 2.19 + i * 0.52])
    m.ellipsoid(i === 2 ? red : rubber, [0.062, 0.158, 0.158], [-0.15, 4.88, 2.19 + i * 0.52])
    m.box(steel, [0.65, 0.05, 0.39], [0, 5.06, 2.19 + i * 0.52])
  }
  m.box(31, [0.055, 0.527, 1.58], [0, 4.78, 1.053])
  m.box(steel, [0.32, 0.61, 0.3], [0, 2.62, 0.17])
  m.box(green, [0.17, 0.17, 0.01], [0, 2.49, 0.323])
  return m.finish()
}
function bollard() {
  const m = new Model()
  m.cylinder(steel, 0.105, 0.089, 0, 0.77)
  m.cylinder(brass, 0.094, 0.094, 0.64, 0.061)
  m.ellipsoid(silver, [0.088, 0.044, 0.088], [0, 0.77, 0])
  return m.finish()
}
function bench() {
  const m = new Model()
  for (const x of [-0.79, 0.79]) {
    m.box(steel, [0.098, 0.86, 0.086], [x, 0.43, -0.245])
    m.box(steel, [0.087, 0.61, 0.074], [x, 0.305, 0.231])
    m.box(steel, [0.098, 0.059, 0.58], [x, 0.617, 0])
  }
  for (let i = 0; i < 6; i++) m.box(wood, [2.03, 0.064, 0.078], [0, 0.442, 0.261 - i * 0.092])
  for (let i = 0; i < 4; i++) m.box(wood, [2.03, 0.08, 0.047], [0, 0.562 + i * 0.094, -0.19])
  return m.finish()
}
function shelter() {
  const m = new Model()
  for (const x of [-2.26, 0, 2.26]) m.box(steel, [0.108, 2.79, 0.12], [x, 1.4, -0.72])
  m.box(screen, [4.49, 2.55, 0.04], [0, 1.43, -0.716])
  m.box(steel, [4.93, 0.139, 1.96], [0, 2.76, 0.055])
  m.box(light, [4.46, 0.038, 0.083], [0, 2.68, 0.89])
  m.box(steel, [0.19, 2.35, 1.11], [-2.26, 1.3, 0])
  m.box(light, [0.195, 2.05, 1.01], [-2.26, 1.3, 0])
  m.box(wood, [3.24, 0.078, 0.47], [0, 0.478, -0.289])
  for (const x of [-1.33, 1.33]) m.box(steel, [0.149, 0.44, 0.29], [x, 0.22, -0.289])
  return m.finish()
}
function car() {
  const m = new Model()
  // Loft a rounded body through longitudinal sections (z, half-width,
  // sill, shoulder, crown). Separate glazing, paint and light lenses.
  function shell(id: number, sections: number[][]) {
    const points: number[] = [],
      uv: number[] = [],
      indices: number[] = []
    sections.forEach(([z, w, y, h, t], row) => {
      const contour = [
        [0, t],
        [-w * 0.7, t - 0.014],
        [-w * 0.94, h + 0.034],
        [-w, h],
        [-w, y + 0.086],
        [-w * 0.91, y],
        [w * 0.91, y],
        [w, y + 0.086],
        [w, h],
        [w * 0.94, h + 0.034],
        [w * 0.7, t - 0.014],
        [0, t],
      ]
      contour.forEach(([x, height], i) => {
        points.push(x, height, z)
        uv.push(i / 11, row / (sections.length - 1))
        if (row && i) {
          const j = row * 12 + i
          indices.push(j - 13, j - 12, j, j - 13, j, j - 1)
        }
      })
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    m.add(g, id, [0, 0, 0])
  }
  shell(paint, [
    [-2.37, 0.72, 0.51, 0.61, 0.65],
    [-2.29, 0.88, 0.315, 0.88, 0.96],
    [-1.72, 0.91, 0.3, 0.943, 1.032],
    [-0.81, 0.9, 0.28, 0.93, 0.99],
    [0.45, 0.913, 0.28, 0.9, 0.97],
    [1.54, 0.928, 0.3, 0.873, 0.94],
    [2.12, 0.875, 0.33, 0.708, 0.829],
    [2.31, 0.773, 0.365, 0.62, 0.693],
    [2.35, 0.72, 0.514, 0.55, 0.553],
  ])
  shell(screen, [
    [-1.79, 0.806, 0.91, 0.96, 0.99],
    [-1.15, 0.792, 0.93, 1.14, 1.35],
    [-0.77, 0.766, 0.932, 1.27, 1.451],
    [0.198, 0.78, 0.91, 1.23, 1.395],
    [1.075, 0.833, 0.89, 0.945, 1.01],
  ])
  shell(paint, [
    [-1.09, 0.613, 1.32, 1.345, 1.359],
    [-0.76, 0.675, 1.415, 1.436, 1.492],
    [-0.06, 0.678, 1.412, 1.438, 1.503],
    [0.31, 0.644, 1.337, 1.384, 1.416],
  ])
  for (const s of [-1, 1]) {
    const x = 0.88 * s
    for (const z of [-1.51, 1.49]) {
      const hub: Point = [x, 0.353, z]
      for (const [r, w, id] of [
        [0.35, 0.176, rubber],
        [0.238, 0.185, silver],
        [0.21, 0.188, steel],
        [0.063, 0.2, silver],
      ])
        m.add(new T.CylinderGeometry(r, r, w, 22).rotateZ(Math.PI / 2), id, hub)
      for (let i = 0; i < 5; i++)
        m.add(new T.BoxGeometry(0.027, 0.421, 0.027).rotateX((i * Math.PI) / 5), silver, [s * 0.98, 0.353, z])
    }
    m.box(silver, [0.016, 0.024, 2.65], [s * 0.888, 0.95, -0.238])
    m.box(steel, [0.038, 0.38, 0.089], [s * 0.76, 1.134, -0.328])
    m.box(steel, [0.027, 0.036, 3], [s * 0.913, 0.313, 0.04])
    for (const z of [-1.045, -0.161]) m.box(silver, [0.022, 0.036, 0.23], [s * 0.916, 0.791, z])
    m.add(new T.BoxGeometry(0.52, 0.099, 0.13).rotateY(-s * 0.2), red, [s * 0.59, 0.781, -2.28])
    m.add(new T.BoxGeometry(0.52, 0.071, 0.15).rotateY(s * 0.37), light, [s * 0.57, 0.682, 2.2])
    m.add(new T.BoxGeometry(0.52, 0.082, 0.166).rotateY(s * 0.37), steel, [s * 0.57, 0.592, 2.2])
    m.ellipsoid(paint, [0.159, 0.079, 0.101], [x, 1.03, 0.671])
  }
  m.box(steel, [1.47, 0.31, 0.14], [0, 0.506, 2.275])
  m.box(steel, [1.39, 0.18, 0.13], [0, 0.395, -2.247])
  for (let i = 0; i < 5; i++) m.box(silver, [0.88, 0.012, 0.018], [0, 0.423 + i * 0.05, 2.35])
  for (const z of [-2.376, 2.367]) m.box(stone, [0.39, 0.202, 0.023], [0, 0.554, z])
  return m.finish()
}
export function createProps(data: Float32Array[], material: T.ShaderMaterial, scene: T.Scene) {
  const factories = [tree, lamp, trafficSignal, bollard, bench, shelter, shrub, car]
  const distances = [98, 108, 101, 47, 59, 86, 52, 133]
  const canopyDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  canopyDepth.onBeforeCompile = (shader) => {
    shader.uniforms.atlas = material.uniforms.atlas
    shader.vertexShader =
      'attribute float matId; varying vec3 leafUV;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n leafUV=vec3(uv,matId);',
      )
    shader.fragmentShader =
      'uniform sampler2D atlas; varying vec3 leafUV;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        'if(leafUV.z==26. && texture2D(atlas,(leafUV.xy*768.+vec2(6.,1268.))/2048.).a<.41) discard;',
      )
  }
  const meshes = factories.map((factory, k) => {
    const mesh = new T.InstancedMesh(factory(), material, data[k].length / 16)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.castShadow = k !== 6
    if (k === 0) mesh.customDepthMaterial = canopyDepth
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  })
  const matrix = new T.Matrix4()
  const hidden: number[] = []
  function update(eye: T.Vector3, sector: Sector) {
    meshes.forEach((mesh, i) => {
      const src = data[i]
      mesh.count = 0
      hidden.length = 0
      for (let j = 0; j < src.length; j += 16) {
        const dx = src[j + 12] - eye.x,
          dz = src[j + 14] - eye.z
        if (dx * dx + dz * dz >= distances[i] ** 2) continue
        if (!sector.contains(dx, dz)) hidden.push(j)
        else mesh.setMatrixAt(mesh.count++, matrix.fromArray(src, j))
      }
      const visible = mesh.count,
        total = visible + hidden.length
      for (let k = 0; k < hidden.length; k++) mesh.setMatrixAt(visible + k, matrix.fromArray(src, hidden[k]))
      mesh.onBeforeShadow = () => {
        mesh.count = total
      }
      mesh.onAfterShadow = () => {
        mesh.count = visible
      }
      mesh.instanceMatrix.clearUpdateRanges()
      if (total) mesh.instanceMatrix.addUpdateRange(0, total * 16)
      mesh.instanceMatrix.needsUpdate = true
    })
  }
  return { meshes, update }
}
