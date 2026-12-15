import * as T from 'three'
import type { Shared } from './Common'

// Launch state for each drop. Ballistic time is evaluated in the vertex
// shader, including the return to the receiving bowl's water level.
export function fountain(shared: Shared) {
  const positions: number[] = [],
    speeds: number[] = [],
    params: number[] = []
  let state = 157
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  function jet(
    count: number,
    from: number,
    y: number,
    to: number,
    endY: number,
    rise: number,
    angle: number,
    spread: number,
  ) {
    for (let j = 0; j < count; j++) {
      const a = angle + (random() - 0.5) * spread
      const v = Math.sqrt(2 * 9.81 * rise) * (0.94 + 0.12 * random())
      const life = (v + Math.sqrt(v * v + 2 * 9.81 * (y - endY))) / 9.81
      const speed = (to - from + (0.5 - random()) * 0.3) / life
      positions.push(Math.cos(a) * from, y, Math.sin(a) * from)
      speeds.push(Math.cos(a) * speed, v, Math.sin(a) * speed)
      params.push(life, random(), random())
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12
    jet(120, 0.035, 4.76, 1.23, 4.76, 1.64 + 0.32 * Math.cos(a * 8), a, 0.2)
    jet(110, 5.3, 0.93, 3.58, 0.93, 1.38 + 0.39 * Math.cos(a * 4), a, 0.018)
    jet(116, 1.76, 4.76, 2.21, 3.21, 0.026, a, 0.28)
    jet(186, 3.35, 3.21, 3.89, 0.92, 0.038, a, 0.31)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('speed', new T.Float32BufferAttribute(speeds, 3))
  g.setAttribute('params', new T.Float32BufferAttribute(params, 3))
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 3, 0), 7)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: shared,
    vertexShader: /* glsl */ `
      attribute vec3 speed,params;
      uniform float time;
      uniform vec3 skyColor,direct;
      uniform float electric;
      varying vec3 tint;
      void main() {
        float t=fract(time/params.x+params.y)*params.x;
        vec3 p=position+speed*t-vec3(0.,4.905*t*t,0.);
        vec4 point=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*point;
        gl_PointSize=clamp((21.+params.z*29.)/max(.1,-point.z),1.,9.);
        tint=(.23+params.z*.65)*(skyColor+direct*.095+vec3(.12,.74,1.26)*electric);
        tint+=step(.97,params.z)*vec3(2.7);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 tint;
      void main() {
        float alpha=1.-smoothstep(.19,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(tint,alpha*.51);
      }
    `,
  })
  return new T.Points(g, mat)
}
