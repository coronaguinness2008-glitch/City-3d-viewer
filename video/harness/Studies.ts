import * as T from 'three'
import { commonGLSL, shadowGLSL, type Shared } from '../../web/src/render/Common'
import { shGLSL } from '../../web/src/render/Probes'
import { scan, type Composite } from './Composite'

const modelVertex = /* glsl */ `
attribute float matId, buildingAO;
varying vec3 P,N,bary;
varying vec2 UV;
varying float ao;
flat out int material;
void main(){
  vec4 p=vec4(position,1.);
  vec3 n=normal;
  int corner;
  #ifdef USE_INSTANCING
    p=instanceMatrix*p;
    n=mat3(instanceMatrix)*normal;
    corner=gl_VertexID%3;
  #else
    // CityGenerator stores each architectural quad as four independent
    // vertices. Its two triangles share the 0-2 diagonal.
    corner=gl_VertexID%4;
    if(corner==3) corner=1;
  #endif
  vec4 world=modelMatrix*p;
  vec4 projected=projectionMatrix*viewMatrix*world;
  // Keep smooth barycentrics when a road triangle straddles the near plane.
  bary=vec3(corner==0,corner==1,corner==2);
  P=world.xyz;
  N=normalize(mat3(modelMatrix)*n);
  UV=uv;
  material=int(matId+.5);
  ao=buildingAO;
  gl_Position=projected;
}
`

const modelFragment = /* glsl */ `
varying vec3 P,N,bary;
varying vec2 UV;
varying float ao;
flat in int material;
uniform sampler2D atlas,contactMap;
uniform bool irradiance;
${commonGLSL}
${shadowGLSL}
${shGLSL}
${scan}
void main() {
  float dist = distance(P,cameraPosition);
  int m = material;
  vec3 n = normalize(N);
  float cavity = ao;
  bool glazing = (m>=10 && m<=13) || m==27;
  float contact = 1.-texture2D(contactMap,P.xz/900.+.5).r;
  if(m<=3) cavity*=contact;
  if(m==26){
    vec4 leaves=texture2D(atlas,(UV*768.+vec2(6.,1268.))/2048.);
    if(leaves.a<.39) discard;
    n=normalize(n*.49+vec3(0.,.77,0.));
    cavity*=.42+.47*leaves.r;
  }
  float facing=max(0.,dot(n,sun));
  float light=facing>0.?facing*visibility(P,n):0.;
  vec3 col;
  float wire=0.;
  if(irradiance){
    // Remove Fresnel, specular reflections and local emitters from BOTH
    // sides. Only the actual C++ L2 projection changes across this line.
    vec3 albedo = glazing ? vec3(.38,.48,.58) : vec3(.67,.63,.56);
    if(m==0) albedo=vec3(.345,.36,.39);
    if(m==6 || m==14 || m==18 || m==32) albedo=vec3(.16,.18,.21);
    if(m==26) albedo=vec3(.22,.39,.21);
    float gi=smoothstep(-.8,.8,edgeDistance(gl_FragCoord.xy/resolution));
    vec3 bounced=indirect(P+n*2.4,n);
    vec3 energy=direct*light + cavity*(skyColor*(.059+.044*n.y)+gi*bounced*1.75);
    vec3 hdr=albedo*energy;
    if(m==15 || m==22) hdr+=vec3(1.,.73,.42);
    col=pow(hdr/(hdr+.68),vec3(.45455));
    col=mix(col,vec3(.31,.43,.55),1.-exp(-dist*.0027));
  } else {
    float fill=.52+.17*n.y+.16*dot(n,normalize(vec3(.84,.51,-.35)));
    float shade=(.34+.66*cavity)*fill+.32*light;
    if(glazing) shade*=.64;
    if(m==0) shade*=.72;
    if(m==2 || m==15) shade+=.23;
    vec3 cool=vec3(.42,.54,.64);
    col=mix(cool*shade,vec3(1.09,1.04,.97)*shade,.55+.4*light);
    col=pow(max(col,vec3(0.)),vec3(.69));
    col=mix(col,vec3(.88,.91,.95),1.-exp(-.004*dist));

    vec3 b=bary;
    vec3 spacing=1./max(fwidth(b),vec3(.00001));
    vec3 edge=b*spacing;
    float line=min(edge.x,min(edge.y,edge.z));
    float width=clamp(min(resolution.x,resolution.y)/850.,.68,1.42);
    wire=(1.-smoothstep(.05*width,1.24*width,line));
    wire*=mix(.18,1.,smoothstep(.25,3.4,min(spacing.x,min(spacing.y,spacing.z))));
    if(m==0 || m==1) {
      vec2 floorGrid=P.xz*.5;
      vec2 g=abs(fract(floorGrid-.5)-.5)/max(fwidth(floorGrid),vec2(.00001));
      wire=max(wire*.65,.54*(1.-smoothstep(.17,1.25,min(g.x,g.y)))*(1.-smoothstep(10.,45.,dist)));
    }
    if(m==26) wire=wire*.65+.18;
    wire*=exp(-dist*.009);
  }
  gl_FragColor=vec4(col,wire);
}
`

export function studyMaterial(shared: Shared, composite: Composite) {
  return new T.ShaderMaterial({
    uniforms: { ...shared, ...composite.scan, irradiance: { value: false } },
    vertexShader: modelVertex,
    fragmentShader: modelFragment,
    side: T.DoubleSide,
    shadowSide: T.DoubleSide,
  })
}

// The locations and nonuniform vertical distribution are the very same
// sample centres as LightTransport::project. Directional shading on each
// sphere is evaluated from all nine RGB coefficients of its own probe.
export function probeField(shared: Shared) {
  const rows = 16
  const material = new T.ShaderMaterial({
    uniforms: { ...shared, opacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 dir,center;
      varying float nearFade;
      void main(){
        center=instanceMatrix[3].xyz;
        dir=normal;
        float d=distance(center,cameraPosition);
        float radius=clamp(d*.012,.26,.91);
        nearFade=smoothstep(2.,6.,d)*(1.-smoothstep(74.,154.,d));
        gl_Position=projectionMatrix*viewMatrix*vec4(center+normal*radius,1.);
        if(nearFade<=0.) gl_Position=vec4(2.,2.,2.,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 dir,center;
      varying float nearFade;
      uniform float opacity;
      ${shGLSL}
      void main(){
        vec3 n=normalize(dir);
        vec3 v=normalize(cameraPosition-center);
        vec3 rgb=indirect(center,n);
        float rim=pow(1.-max(0.,dot(v,n)),2.5);
        float spec=pow(max(0.,dot(n,normalize(v+vec3(-.6,.78,.03)))),30.);
        vec3 c=pow(1.-exp(-5.5*rgb),vec3(.51));
        float grey=dot(c,vec3(.21,.72,.07));
        c=mix(vec3(grey),c,2.05);
        c+=rim*vec3(.5,.94,1.)+.27*spec;
        gl_FragColor=vec4(c,opacity*nearFade);
      }
    `,
    transparent: true,
    depthWrite: false,
  })
  const dots = new T.InstancedMesh(new T.SphereGeometry(1, 18, 12), material, 48 * 48 * rows)
  // Cull before drawing. With all 36,864 instances submitted, a software
  // rasterizer would still need to transform 14 million triangles per frame.
  const matrix = new T.Matrix4()
  const frustum = new T.Frustum()
  const cell = new T.Sphere(new T.Vector3(), 1)
  const span = 900 / 47
  const points: number[] = []
  for (let z = 0; z < 48; z++)
    for (let x = 0; x < 48; x++)
      for (let y = 0; y < rows; y++) {
        const px = x * span - 450,
          py = 0.85 + y * y,
          pz = z * span - 450
        if (x < 47) points.push(px, py, pz, px + span, py, pz)
        if (z < 47) points.push(px, py, pz, px, py, pz + span)
        if (y + 1 < rows) points.push(px, py, pz, px, py + 2 * y + 1, pz)
      }
  const grid = new T.BufferGeometry()
  grid.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const lattice = new T.LineSegments(
    grid,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { opacity: material.uniforms.opacity },
      vertexShader: /* glsl */ `
      varying vec3 point;
      void main(){
        point=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      uniform float opacity;
      varying vec3 point;
      void main(){
        float d=distance(point,cameraPosition);
        float a=smoothstep(5.,16.,d)*(1.-smoothstep(42.,86.,d));
        gl_FragColor=vec4(.57,.91,1.,a*.23*opacity);
      }
    `,
    }),
  )
  lattice.renderOrder = 19
  dots.add(lattice)
  dots.frustumCulled = false
  dots.renderOrder = 20
  function show(camera: T.PerspectiveCamera, alpha: number) {
    dots.visible = alpha > 0
    if (!dots.visible) return
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    dots.count = 0
    for (let z = 0; z < 48; z++)
      for (let x = 0; x < 48; x++)
        for (let y = 0; y < rows; y++) {
          const center = cell.center.set(x * span - 450, 0.85 + y * y, z * span - 450)
          if (center.distanceToSquared(camera.position) > 154 * 154 || !frustum.intersectsSphere(cell))
            continue
          dots.setMatrixAt(dots.count++, matrix.makeTranslation(center.x, center.y, center.z))
        }
    dots.instanceMatrix.clearUpdateRanges()
    if (dots.count) dots.instanceMatrix.addUpdateRange(0, dots.count * 16)
    dots.instanceMatrix.needsUpdate = true
    material.uniforms.opacity.value = alpha
  }
  return { dots, show }
}
