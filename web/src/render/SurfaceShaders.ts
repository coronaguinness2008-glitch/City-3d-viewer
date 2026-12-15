import * as T from 'three'
import { commonGLSL, shadowGLSL, type Shared } from './Common'
import { shGLSL } from './Probes'

const vertexShader = /* glsl */ `
attribute float matId, buildingAO;
uniform bool capture;
varying vec3 P, N;
varying vec2 UV;
varying float ao, variation;
flat out int material;
void main() {
  vec4 p = vec4(position,1.);
  vec3 n = normal;
  variation = 0.;
  #ifdef PROP_MESH
    p = instanceMatrix*p;
    n = mat3(instanceMatrix)*n;
    variation = fract(dot(instanceMatrix[3].xz, vec2(.3789,.7351)));
  #endif
  P = (modelMatrix*p).xyz;
  N = normalize(mat3(modelMatrix)*n);
  UV=uv;
  ao=buildingAO;
  material=int(matId+.5);
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  if (capture && (matId<4.5 || matId==17.)) gl_Position=vec4(2.,2.,2.,1.);
}
`

const windows = /* glsl */ `
// The ray starts on the front of the unit room. The first positive exit
// through any of its five other faces determines the parallax and shading.
vec3 interior(vec2 grid, vec3 dir, bool shop, float seed) {
  vec2 cell=floor(grid);
  vec2 u=fract(grid);
  float key=hash(cell+seed);
  vec3 ray=dir/max(vec3(.001),vec3(shop?5.:2.,shop?5.4:3.9,shop?7.:5.5));
  vec3 p=vec3(u,0.);
  vec3 hit=(step(vec3(0.),ray)-p)/(ray+vec3(.00001));
  float t=min(hit.x,min(hit.y,hit.z));
  vec3 q=p+ray*t;
  bool ceiling=t==hit.y && ray.y>0.;
  bool side=t==hit.x;
  vec2 wallUV=vec2(side?q.z:q.x,q.y);
  float on=step(key,shop?.97:.16+.59*electric);
  vec3 warm=mix(vec3(1.,.497,.19),vec3(1.,.84,.62),hash(cell+seed+27.));
  if (!shop && hash(cell+seed+33.)>.77) warm=vec3(.73,.88,1.);
  vec3 amb=mix(.018*skyColor, warm*(.13+electric*(.27+.73*key)),on);
  if (shop) amb=warm*(.48+.45*electric);
  float panel=step(.084,fract(wallUV.x*3.));
  float wall=.26+.54*panel;
  wall*=.31+.69*q.y;
  if (side) wall*=.57;
  if (q.y<.29 && t!=hit.y) wall*=.26;
  if (t==hit.y) wall=ceiling?.81:.15;
  float fixture=0.;
  if (ceiling) {
    vec2 light=abs(fract(q.xz*vec2(1.,3.))-.5);
    fixture=(1.-smoothstep(.26,.29,light.x))*(1.-smoothstep(.035,.069,light.y));
    wall*=step(.04,fract(q.z*6.))*.42+.58;
  }
  // Back wall showcases and thin structural columns.
  if (t==hit.z && shop) {
    float frame=step(.09,fract(q.x*4.))*step(.1,fract(q.y*3.));
    wall+=frame*.64;
    fixture+=.64*step(.92,fract(q.y*3.));
  }
  float blinds=step(.5,fract(grid.y*23.))*(1.-smoothstep(.018,.085,fwidth(grid.y)));
  float closed=shop?0.:step(1.-.75*hash(cell+14.+seed),u.y)*step(.41,key);
  vec3 room=mix(amb*wall+warm*fixture*on*(2.1+4.*electric),amb*(.51+.36*blinds),closed*.89);
  if(shop) {
    // Displays, shelves, pendant fixtures and backlit merchandise live on
    // different planes inside the room. Clipping by exit distance stops
    // displays bleeding into the adjacent bay at grazing angles.
    float back=.55/ray.z;
    if (back<t) {
      vec2 a=(p+ray*back).xy;
      vec2 book=fract(a*vec2(21.,5.));
      vec2 id=floor(a*vec2(21.,5.));
      float h=hash(id+cell);
      float item=step(.14,book.x)*step(book.y,.21+.46*h);
      vec3 shelf=mix(warm*.67,mix(vec3(.17,.08,.046),vec3(.051,.122,.15),h),item);
      if (a.y<.8) room=shelf*(.29+1.39*book.y)*(.46+.72*electric);
      if (book.y<.07) room=vec3(.076,.041,.018);
    }
    float front=.185/ray.z;
    if(front<t) {
      vec2 a=(p+ray*front).xy;
      float dx=abs(fract(3.*a.x)-.5);
      if (a.y<.165 && dx<.36) room=warm*(.21+.18*a.y);
      if (a.y<.185 && a.y>.165 && dx<.36) room=warm*1.8;
      float dy=a.y-.282;
      if (dx<.18+dy*.61 && dy<.095 && dy>-.1) room=vec3(.125,.057,.021);
      if (a.y>.62 && dx<.008) room=vec3(.048,.039,.033);
      if (length(vec2(dx*.3,a.y-.62))<.031) room=warm*5.;
    }
    if (u.y>.09 && u.y<.106) room*=.33;
  }
  return room;
}

// Analytic parallax for a neighbouring block in front of the glazing.
// PMREM provides the sky on unoccluded rays between and above the roofs.
vec3 cityReflection(vec3 r,vec3 normal,vec3 env) {
  float dist=34./max(dot(r,normal),.08);
  vec3 hit=P+r*dist;
  vec2 h=vec2(dot(hit,cross(vec3(0,1,0),normal)),hit.y);
  float seed=hash(vec2(floor((h.x+12.)/58.),floor(dot(P.xz,normal.xz)/8.)));
  float height=42.+seed*122.;
  float vis=step(.135,fract((h.x+12.)/58.))*(1.-smoothstep(height-1.,height,hit.y));
  vec2 cell=h/vec2(2.21,3.87);
  float room=hash(floor(cell));
  vec2 w=fract(cell);
  float grid=smoothstep(.01,.12,w.x)*smoothstep(.04,.28,w.y);
  vec3 facade=(skyColor*.093+env*.13)*(.45+grid*(.43+room*.14));
  facade+=vec3(1.,.66,.29)*grid*step(.76,room)*electric*.51;
  return mix(env,facade,vis*sat(1.3-dist*.006));
}
`

const fragmentShader = /* glsl */ `
varying vec3 P,N;
varying vec2 UV;
varying float ao,variation;
flat in int material;
uniform float wetness;
uniform bool capture;
uniform sampler2D skyMap, atlas, reflected, contactMap;
uniform mat4 reflectedVP;
uniform vec3 lamps[8];
${commonGLSL}
${shadowGLSL}
${shGLSL}
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_TEXEL_WIDTH (1.0/384.0)
#define CUBEUV_TEXEL_HEIGHT (1.0/512.0)
#define CUBEUV_MAX_MIP 7.0
#include <cube_uv_reflection_fragment>
${windows}

float ggx(float nh,float rough) {
  float a2=rough*rough;
  a2*=a2;
  float d=nh*nh*(a2-1.)+1.;
  return a2/max(.0000002,3.141593*d*d);
}
float edge(vec2 uv,float width) {
  vec2 q=abs(fract(uv-.5)-.5);
  vec2 aa=clamp(fwidth(uv)*.58,.0001,.24);
  vec2 f=1.-smoothstep(vec2(width)-aa,vec2(width)+aa,q);
  return max(f.x,f.y);
}

void main() {
  int m=material;
  vec3 n=normalize(N);
  vec3 v=normalize(cameraPosition-P);
  float dist=length(cameraPosition-P);
  bool leaf=m==26 || m==21;
  float tint=1.;
  #ifdef PROP_MESH
  if (m==26) {
    vec4 mask=texture2D(atlas,(UV*768.+vec2(6.,1268.))/2048.);
    if(mask.a<.39) discard;
    tint=.32+mask.r;
    n=normalize(vec3(n.x*.5,.64+n.y*.45,n.z*.5));
  }
  #endif
  bool ground=m<=3;
  bool glass=(m>=10&&m<=13)||m==27;
  bool shop=m==13;
  bool water=m==17;
  bool metal=m>=6&&m<=8;
  vec3 albedo=vec3(.32,.31,.29), emission=vec3(0.);
  float rough=.62, reflectance=.042, cavity=ao;
  float puddle=0., grain=0.;
  vec2 plane=abs(n.y)>.6?P.xz:vec2(dot(P.xz,vec2(n.z,-n.x)),P.y);
  vec2 disturbance=vec2(0.);
  if (ground||water) {
    float wave=water?time:0.;
    vec2 coord=P.xz;
    float wet=fbm(coord*vec2(.5,.71));
    float grit=noise(coord*86.);
    float detail=fbm(coord*13.+wave*.4);
    grain=(grit-.5)*.4+detail-.5;
    float closeup=1.-smoothstep(7.,75.,dist);
    disturbance=mix(vec2(wet-.5,noise(coord*2.5)-.5)*.54,
      vec2(detail-.5,noise(coord*vec2(16.,28.)+wave*.67)-.5),closeup);
    grain*=mix(.24,1.,closeup);
    if (m==0) {
      float aggregate=.67+.68*grit+.8*grain;
      albedo=vec3(.073,.077,.086)*aggregate*(.73+wet*.58);
      albedo*=1.-.22*step(.955,noise(vec2(P.x*2.,P.z*.046)));
      // Expansion seams and recessed cast-iron access covers.
      vec2 path=abs(mod(coord+40.,80.)-40.);
      vec2 street=path.x<path.y?coord:coord.yx;
      vec2 q=mod(street+vec2(42.4,9.),vec2(80.,18.))-vec2(40.,9.);
      float radius=length(q);
      if(radius<.395) {
        float studs=step(.5,fract((q.x+q.y)*21.))*step(.5,fract((q.x-q.y)*21.));
        albedo=vec3(.042+.056*studs+.022*grain);
        cavity*=radius>.34&&radius<.37?.19:.74;
        wet*=.76;
      }
      float line=abs(fract(street.y*.079)-.5);
      albedo*=.7+.3*smoothstep(.0001,.0019,line);
    } else if (m==1) {
      vec2 uv=plane/vec2(1.15,.57);
      uv.x+=.5*mod(floor(uv.y),2.);
      float seam=edge(uv,.009);
      albedo=vec3(.32,.31,.295)*(.75+.31*hash(floor(uv))+.59*grain);
      cavity*=1.-.73*seam;
      disturbance.y+=.75*seam;
    } else if (m==2) albedo=vec3(.76,.75,.68)*(.76+.53*grain);
    else if (m==3) {
      vec2 q=fract(coord*16.)-.5;
      albedo=vec3(.83,.458,.046)*(.62+.38*step(length(q),.31));
    } else albedo=vec3(.04,.17,.19);
    puddle=water?1.:smoothstep(.74-wetness*.44,.98-wetness*.44,wet)*wetness;
    rough=mix(.61-.23*wetness,.04+.04*grit,puddle);
    albedo*=1.-puddle*.52;
    n=normalize(n+vec3(disturbance.x,0.,disturbance.y)*(water?.17:mix(.16,.025,puddle)));
  } else if (glass) {
    rough=.105;
    reflectance=.082;
    albedo=vec3(.019,.026,.04);
    if (m==12) albedo=vec3(.054,.033,.016);
  } else if (m==15||m==16||m==22||m==23) {
    albedo=vec3(.41);
    if (m==15) emission=vec3(1.,.705,.39)*(1.8+electric*6.);
    if (m==16) emission=vec3(4.,.036,.012)*(.36+electric);
    if (m==22) emission=vec3(1.,.49,.16)*(.92+electric*29.);
    if (m==23) emission=vec3(.019,3.2,1.34);
  } else if (m==29) {
    emission=vec3(1.,.63,.27)*(.26+2.35*electric);
    albedo=vec3(.25);
  } else if (m==30 || m==31) {
    vec2 size=m==30?vec2(233.,727.):vec2(729.,240.);
    vec2 start=m==30?vec2(809.+242.*step(.55,variation),1281.):vec2(1303.,1283.);
    vec3 printColor=texture2D(atlas,(start+size*vec2(UV.x,1.-UV.y))/2048.).rgb;
    albedo=printColor*printColor;
    emission=albedo*(m==31?.53:.16)*electric;
  } else if (m==19) {
    float i=floor(UV.x-.00001);
    vec2 uv=(vec2(mod(i,2.)*1024.,floor(i*.5)*208.)+vec2(fract(UV.x),1.-UV.y)*vec2(1024.,208.))/2048.;
    vec3 label=texture2D(atlas,uv).rgb;
    albedo=label*.14;
    emission=label*label*(1.+electric*3.);
  } else if (leaf) {
    albedo=mix(vec3(.064,.114,.027),vec3(.47,.293,.035),smoothstep(.36,.98,variation));
    albedo*=tint*(.62+.59*noise(P.xz*4.+P.y));
    rough=.84;
  } else {
    float detail=fbm(plane*4.);
    float micro=noise(plane*81.);
    grain=.37*(detail-.5)+.39*(micro-.5);
    n=normalize(n+vec3(grain,micro-.5,detail-.5)*(metal?.029:.093));
    rough+=grain*.31;
    if(m==4) albedo=vec3(.43,.41,.37);
    if(m==5||m==9) {
      vec2 grid=plane/(m==5?vec2(1.16,.64):vec2(2.6,1.21));
      albedo=(m==5?vec3(.56,.47,.37):vec3(.39,.394,.397))*(.83+.22*hash(floor(grid)));
      cavity*=1.-.54*edge(grid,.005);
      if(m==9) cavity*=.79+.22*noise(plane*vec2(12.,.39));
    }
    if(metal) {
      albedo=m==6?vec3(.044,.056,.07):m==7?vec3(.37,.39,.415):vec3(.49,.261,.097);
      rough=.24+grain*.13;
      reflectance=m==6?.11:.35;
    }
    if(m==14) albedo=vec3(.029,.048,.063);
    if(m==18||m==24) albedo=vec3(.027,.021,.015);
    if(m==20||m==32) {
      bool trunk=m==32;
      vec2 bark=vec2((P.x+.42*P.z)*31.,P.y*2.41);
      float grooves=noise(bark+2.*fbm(bark*.15));
      albedo=trunk?vec3(.095,.068,.049)*(.57+.98*grooves)
                  :vec3(.245,.121,.048)*(.5+.69*noise(plane*vec2(5.,47.)));
      n=normalize(n+vec3(grooves-.5,0.,.5-grooves)*.24);
    }
    if(m==25) { albedo=variation>.72?vec3(.49,.48,.45):vec3(.029,.042,.056); rough=.186; reflectance=.27; }
    if(m==28) albedo=mix(vec3(.032),vec3(.92,.45,.041),step(.5,fract((plane.x+plane.y)*1.95)));
    albedo*=max(.2,1.+grain);
  }

  float nv=max(.001,dot(n,v));
  float nl=sat(dot(n,sun));
  float lit=nl>0.?visibility(P,n):0.;
  vec3 h=normalize(v+sun);
  float nh=sat(dot(n,h));
  float fresnel=reflectance+(1.-reflectance)*pow(1.-sat(nv),5.);
  vec3 r=reflect(-v,n);
  vec3 bounce=indirect(P+n*2.4,n);
  vec3 irradiance=skyColor*(.075+.054*n.y) + bounce*1.19;
  if (leaf) irradiance+=skyColor*.22+direct*max(0.,-dot(n,sun))*.12;
  vec3 color=albedo*(irradiance*cavity+direct*lit*nl);
  vec3 gloss=direct*lit*nl*min(21.,ggx(nh,max(.07,rough))*reflectance/(.31+nv*2.));
  if (glass) {
    vec3 tangent=normalize(vec3(n.z,0.,-n.x)+vec3(.00001,0.,0.));
    vec2 grid=UV;
    float id=dot(P,n);
    float seed=floor(id*2.+.024)*.237;
    vec3 env=textureCubeUV(skyMap,r,.15).rgb;
    vec3 reflection=cityReflection(r,n,env);
    vec3 glazing=m==12?vec3(1.04,.82,.61):m==11?vec3(.6,.81,.98):vec3(.79,.91,.92);
    vec3 room=interior(grid,vec3(-dot(v,tangent),-v.y,nv),shop,seed);
    float panel=.76+.37*hash(floor(grid)+seed);
    float f=mix(shop?.105:.39,shop?.64:.96,fresnel);
    if (m==27) { room=vec3(.025,.05,.057); f=.54; }
    float mullion=edge(grid,shop?.009:.021);
    color+=mix(room*cavity,reflection*panel*glazing,f)*(1.-.71*mullion);
    color+=gloss*2.;
  } else if ((ground||water)&&!capture) {
    vec4 proj=reflectedVP*vec4(P,1.);
    vec2 uv=proj.xy/max(.001,proj.w)*.5+.5;
    float blur=rough*.074;
    uv+=disturbance*vec2(.011,.106)*(water?1.4:.58+rough)+vec2(grain*.002,grain*.024);
    vec2 dy=vec2(blur*.11,blur);
    vec3 planar=(texture2D(reflected,uv).rgb*2.+texture2D(reflected,uv+dy).rgb+texture2D(reflected,uv-dy).rgb)*.25;
    vec3 env=textureCubeUV(skyMap,r,rough).rgb;
    float coverage=smoothstep(0.,.073,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
    vec3 refl=mix(env,planar,coverage);
    float power=water?.84:wetness*(.22+.78*puddle);
    float factor=power*(.15+.81*fresnel);
    color=mix(color,refl,factor)+gloss*power;
    color+=bounce*power*.082;
  } else {
    if(metal||m==25) {
      vec3 env=textureCubeUV(skyMap,r,rough).rgb;
      color+=env*mix(.08,.33,sat(n.y+.4))*fresnel*cavity;
    }
    color+=gloss;
  }
  if(P.y<10. && !capture) {
    for(int i=0;i<8;i++) {
      vec3 delta=lamps[i]-P;
      float d2=dot(delta,delta);
      vec3 l=delta*inversesqrt(max(.001,d2));
      vec3 radiance=vec3(1.,.48,.16)*electric*12./(1.+d2);
      color+=albedo*radiance*sat(dot(l,n))*cavity;
      if (ground||water) {
        vec3 wh=normalize(l+v);
        float spec=pow(sat(dot(wh,n)),mix(54.,460.,puddle));
        color+=radiance*spec*wetness*(.81+puddle*10.);
      }
    }
  }
  if (ground) {
    color*=1.-texture2D(contactMap,P.xz/900.+.5).r;
    // Downward pools below the viaduct fluorescent strips.
    vec2 d=vec2(mod(P.x+4.,8.)-4.,abs(P.z+160.)-3.36);
    color+=vec3(1.,.67,.39)*albedo*electric*.86*exp(-.14*dot(d,d));
  }
  color+=emission;
  float haze=1.-exp(-dist*(.00165+.00072*(1.-noon)));
  float mu=max(dot(-v,sun),0.);
  vec3 air=skyColor*vec3(.39,.52,.64)+direct*(.005+.073*pow(mu,16.));
  gl_FragColor=vec4(mix(color,air,haze),1.);
}
`

export function surfaceMaterial(shared: Shared, props = false) {
  return new T.ShaderMaterial({
    defines: props ? { PROP_MESH: 1 } : {},
    uniforms: shared,
    vertexShader,
    fragmentShader,
    side: props ? T.DoubleSide : T.FrontSide,
    shadowSide: T.DoubleSide,
  })
}

// A cheap Z-only pass prevents the heavy glass, SH and wet-surface code
// running for the many facades hidden down a long street.
export function cityDepth(shared: Shared) {
  return new T.ShaderMaterial({
    uniforms: shared,
    vertexShader,
    colorWrite: false,
    fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
  })
}
