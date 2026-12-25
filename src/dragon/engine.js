// A dragon made of real mahjong tiles. The processor only works out about 80 points along its spine;
// the graphics chip places, ruffles and lights every tile, hair and spark.
import * as T from "three";
import { mountSky } from "./sky.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
const LINKS = 84, AROUND = 9, COLS = 8, ROWS = 5, TAU = Math.PI * 2;
const seeded = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export function mount(canvas, back, faces, night) {
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "high-performance" });
  gl.setClearColor(0, 0); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.info.autoReset = false;
  const scene = new T.Scene(), eye = new T.PerspectiveCamera(34, 1, 1, 60);
  const U = { time: { value: 0 }, glow: { value: new T.Color() }, jade: { value: new T.Color() }, rimA: { value: new T.Color() }, rimB: { value: new T.Color() }, mist: { value: new T.Color() }, flash: { value: 0 }, roar: { value: 0 }, pulse: { value: -9 }, spine: { value: null }, atlas: { value: null }, clay: { value: new T.Color(1, 1, 1) }, breath: { value: -9 }, mouth: { value: V() }, aim: { value: V(0, 0, 1) }, px: { value: 1 }, wire: { value: 0 }, rich: { value: 0 }, chunk: { value: new T.Vector2(1, 1) }, moonAt: { value: V(0.3, 0.42, -0.86).normalize() }, moonlight: { value: new T.Color() }, poke: { value: V(0, -99, 6) }, wind: { value: V() }, burst: { value: new T.Vector4(0, 0, 0, -99) } }; let kind = "real";

  /** Every material made here. Each look compiles only the parts it needs. */
  const made = [], keep = (m) => (made.push(m), m);
  // All 34 faces on one picture, already upside down, the way the graphics chip wants it.
  const atlas = new T.Texture(faces); atlas.flipY = false; atlas.colorSpace = T.SRGBColorSpace; atlas.anisotropy = 4; atlas.needsUpdate = true; U.atlas.value = atlas;
  const redress = (next, clay) => { if (next !== atlas.image) { atlas.dispose(); atlas.image = next; atlas.needsUpdate = true; } U.clay.value.set(clay); };

  // ---- Light. A painted room of soft lamps, baked once: realistic reflections that cost next to nothing.
  const lamps = () => { const room = new T.Scene(); const lamp = (color, power, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.add(new T.Mesh(new T.SphereGeometry(20, 16, 12), new T.MeshBasicMaterial({ color: 0x05070d, side: T.BackSide })));
    lamp(0xfff0d8, 8, 5, 9, 5, 7, 3); lamp(0xffffff, 3, -7, 6, 6, 1.2, 8); lamp(U.rimA.value, 2.6, -9, 1, -5, 2.4, 12); lamp(U.rimB.value, 2.6, 9, 0, -5, 2.4, 12); lamp(U.glow.value, 0.8, 0, -9, 3, 10, 6);
    const p = new T.PMREMGenerator(gl), e = p.fromScene(room, 0.02); p.dispose(); scene.environment?.dispose(); scene.environment = e.texture; };
  scene.environmentIntensity = 0.42;
  const sun = new T.DirectionalLight(0xffe2bd, 2.5); sun.position.set(5, 10, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.035; sun.shadow.intensity = 0.9;
  Object.assign(sun.shadow.camera, { left: -4.6, right: 4.6, top: 5, bottom: -5, near: 2, far: 26 });
  const fire = new T.PointLight(0xff7a20, 0, 14, 1.8); scene.add(sun, fire);

  // ---- Shared bits of shader
  const HEAD = `#define wire WIRE
#define rich RICH
uniform float time,flash,roar,pulse;uniform vec2 chunk;uniform vec3 moonAt,moonlight,poke,wind;uniform vec3 glow,jade,rimA,rimB,mist;
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float wave(float k){float a=fract(k*1.6+time*.23);float idle=smoothstep(.0,.12,a)*smoothstep(.34,.12,a);float d=k-(time-pulse)*1.15;return idle*.55+exp(-d*d*90.)*2.2;}`;
  const LIT = `{
#ifndef EDGE
#define EDGE 1.
#endif
vec3 V=normalize(vViewPosition);float f=pow(1.-saturate(dot(normal,V)),4.);
    outgoingLight+=(rimA*smoothstep(-.1,.9,-normal.x)+rimB*smoothstep(-.1,.9,normal.x))*f*(.42+flash*2.2)*shade*EDGE+vec3(.55,.65,1.)*flash*shade*.16*max(normal.y,0.);
    if(soft>0.){vec3 flesh=diffuseColor.rgb*mix(vec3(1.,.55,.28),vec3(1.),.35);float thru=pow(saturate(dot(V,-normalize(moonAt+normal*.45))),2.5)*(.35+.9*thin);float wrap=saturate((dot(normal,moonAt)+.6)/1.6);wrap*=wrap;
      outgoingLight+=flesh*soft*shade*moonlight*(thru*1.3+wrap*.2)*(.45+.65*rich);outgoingLight+=flesh*glow*soft*thin*(.05+.03*rich+roar*.12+heat*.6);}
    outgoingLight+=moonlight*rich*pow(1.-saturate(dot(normal,V)),2.2)*saturate(dot(normal,moonAt)+.35)*shade*.6*EDGE;
    outgoingLight=mix(outgoingLight,mist,smoothstep(-2.2,-5.4,vAt.y)*.85);}
    #include <opaque_fragment>`;
  /** three's own realistic material, with our placing and coloring put in. */
  const dress = (m, { vert = "", place, color = "", shade = "1.", glowing = "vec3(0.)", line = "smoothstep(.5,.8,1.-abs(dot(normalize(vNormal),normalize(vViewPosition))))*.8+.1", ink = "glow*.6" }) => {
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${HEAD}\nuniform sampler2D spine;varying vec3 vAt;${vert}\n${place ? `void put(out vec3 p,out vec3 n){${place}}` : ""}`)
        .replace("#include <beginnormal_vertex>", place ? "vec3 P0,objectNormal;put(P0,objectNormal);" : "#include <beginnormal_vertex>")
        .replace("#include <begin_vertex>", place ? "vec3 P1,N1;put(P1,N1);vec3 transformed=P1;" : "#include <begin_vertex>")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 at4=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nat4=instanceMatrix*at4;\n#endif\nvAt=(modelMatrix*at4).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${HEAD}\nuniform sampler2D atlas;uniform vec3 clay;varying vec3 vAt;${vert.replace(/attribute[^;]*;/g, "")}`)
        .replace("#include <map_fragment>", `float soft=0.,thin=0.,heat=0.;float shade=${shade};${color}if(wire>.5){float ln=${line};vec3 ik=${ink};float far=mix(1.15,.22,smoothstep(14.,19.5,vViewPosition.z))*smoothstep(-5.6,-1.5,vAt.y);gl_FragColor=vec4(ik*(ln*(.85+flash*1.2+roar*.35)+.012)*far,1.);return;}`)
        .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance+=${glowing};`)
        .replace("#include <aomap_fragment>", "reflectedLight.directDiffuse*=mix(1.,shade,.6);reflectedLight.indirectDiffuse*=shade;reflectedLight.indirectSpecular*=shade;reflectedLight.directSpecular*=shade;")
        .replace("#include <opaque_fragment>", LIT); };
    m.customProgramCacheKey = () => String(place) + color + shade + glowing + line + ink; return keep(m); };
  /** The same placing for the shadow. */
  const shadowOf = (vert, place) => { const m = new T.MeshDepthMaterial(); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${HEAD}\nuniform sampler2D spine;varying vec3 vAt;${vert}\nvoid put(out vec3 p,out vec3 n){${place}}`).replace("#include <begin_vertex>", "vec3 P1,N1;put(P1,N1);vec3 transformed=P1;"); }; m.customProgramCacheKey = () => "shadow" + place; return keep(m); };

  // ---- The body
  const rows = new T.DataTexture(new Float32Array(LINKS * 4 * 4), LINKS, 4, T.RGBAFormat, T.FloatType); U.spine.value = rows;
  const block = new RoundedBoxGeometry(0.76, 1, 0.56, 1, 0.09);
  const TILE = "varying vec3 vIn;varying vec3 vInN;varying vec4 vTile;varying float vHeight;";
  const TILE_IN = `attribute vec4 slot;attribute vec4 mark;${TILE}`; // slot: ring, angle, flip, lean. mark: face, wear, belly, side
  const RING = `ivec2 q=ivec2(int(slot.x),0),q1=ivec2(min(q.x+1,${LINKS - 1}),0);float qf=fract(slot.x);
#define AT(n) mix(texelFetch(spine,q+ivec2(0,n),0),texelFetch(spine,q1+ivec2(0,n),0),qf)
vec4 A=AT(0),B=AT(1),C=AT(2),D=AT(3);`;
  const PLACE = `${RING}float k=slot.x/${LINKS}.,r=A.w,w=wave(k),lift=w*.1+roar*.07*sin(slot.y*3.+slot.x+time*30.);
    vec3 N=B.xyz*cos(slot.y)+C.xyz*sin(slot.y),F=D.xyz,S=cross(F,N);
    float hv=hash(slot.xy+1.7),late=time-poke.y-abs(k-poke.x)*.9-hv*.12,pop=late>0.&&late<1.5?sin(min(late/.32,1.)*1.57)*pow(1.-late/1.5,1.6)*exp(-abs(k-poke.x)*poke.z):0.,tip=slot.z+pop*(hv-.5)*14.;float c=cos(tip),s=sin(tip);vec3 l=vec3(position.x*c+position.z*s,position.y,position.z*c-position.x*s),m=vec3(normal.x*c+normal.z*s,normal.y,normal.z*c-normal.x*s);
    l*=vec3(r*.79*chunk.x,D.w*1.12*chunk.y,r*.5);float a=.13+slot.w+lift*1.5;c=cos(a);s=sin(a);l.yz=vec2(l.y*c-l.z*s,l.y*s+l.z*c);l.z+=pop*r*(.7+hv*3.4);l.x+=pop*r*(fract(hv*7.)-.5)*2.;l.y+=pop*r*(fract(hv*13.)-.5)*2.;m.yz=vec2(m.y*c-m.z*s,m.y*s+m.z*c);
    p=A.xyz+N*(r*(.9+lift)+l.z)+S*l.x+F*l.y;n=normalize(S*m.x+F*m.y+N*m.z);vIn=position;vInN=normal;vTile=vec4(mark.xyz,w);vHeight=l.z/(r*.28);`;
  const LINES = { line: "tileLine", ink: "mix(rimB,rimA,iv)*(.8+vTile.w*1.1)+glow*vTile.w*.5" };
  const TILE_COLOR = `float tileLine;{vec3 e=abs(vIn)/vec3(.38,.5,.28);float mid=max(min(e.x,e.y),min(max(e.x,e.y),e.z)),w=fwidth(mid)*1.3+.012;tileLine=(1.-smoothstep(w,w*2.2,1.-mid))*(1.+1.5*smoothstep(.8,1.,min(e.x,min(e.y,e.z))));}float iv=smoothstep(-.09,-.05,vIn.z);vec3 ivory=mix(vec3(1.,.93,.78),vec3(.9,.77,.55),vTile.y*.55);vec3 bare=ivory;ivory*=clay;
    if(vInN.z>.6&&vTile.x>=0.){vec2 g=vec2(vIn.x/.72+.5,.5+vIn.y/.95);vec2 cell=vec2(mod(vTile.x,8.),4.-floor(vTile.x/8.));vec3 ink=texture2D(atlas,(cell+clamp(g,.01,.99))/vec2(8.,5.)).rgb;ivory=bare*ink;vec3 off=abs(ink-clay);tileLine=max(tileLine,smoothstep(.25,.75,max(off.r,max(off.g,off.b)))*.8);}
    if(vTile.z>.5){ivory=vec3(.8,.5,.2)*(.8+.35*vTile.y)*(.72+.28*smoothstep(-.6,.6,sin(vIn.y*26.)));}diffuseColor.rgb=mix(jade*(.8+.4*vTile.y),ivory,iv);soft=mix(.8,1.,iv);{vec3 e=abs(vIn)/vec3(.38,.5,.28);thin=smoothstep(.45,1.,max(e.x,e.y));}heat=vTile.w;`;
  const GLOW = "glow*(smoothstep(.2,-1.05,vHeight)*(.12+vTile.w*2.6)+iv*vTile.w*.035)";
  const lacquer = () => new T.MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.16 });
  const body = new T.InstancedBufferGeometry().copy(block); body.instanceCount = LINKS * AROUND;
  const slot = new T.InstancedBufferAttribute(new Float32Array(LINKS * AROUND * 4), 4), mark = new T.InstancedBufferAttribute(new Float32Array(LINKS * AROUND * 4), 4); body.setAttribute("slot", slot); body.setAttribute("mark", mark);
  const scales = new T.Mesh(body, dress(lacquer(), { vert: TILE_IN, place: PLACE, color: TILE_COLOR, shade: "mix(.12,1.,smoothstep(-1.1,.75,vHeight))", glowing: GLOW, ...LINES }));
  scales.customDepthMaterial = shadowOf(TILE_IN, PLACE); scales.receiveShadow = true; scales.frustumCulled = false; const plain = new T.InstancedBufferGeometry().copy(new T.BoxGeometry(0.74, 0.98, 0.54)); plain.instanceCount = LINKS * AROUND; plain.setAttribute("slot", slot); plain.setAttribute("mark", mark); const caster = new T.Mesh(plain, new T.ShaderMaterial({ colorWrite: false, depthWrite: false, depthTest: false, vertexShader: "void main(){gl_Position=vec4(2.,2.,2.,1.);}", fragmentShader: "void main(){discard;}" })); caster.customDepthMaterial = scales.customDepthMaterial; caster.castShadow = true; caster.frustumCulled = false; scene.add(caster);
  // Fire inside, seen through the gaps.
  const core = new T.Mesh(new T.PlaneGeometry(1, 1, 10, LINKS - 1), keep(new T.ShaderMaterial({ uniforms: U, vertexShader: `${HEAD}uniform sampler2D spine;varying vec2 v;void main(){v=uv;ivec2 q=ivec2(int(uv.y*${LINKS - 1}.+.5),0);vec4 A=texelFetch(spine,q,0),B=texelFetch(spine,q+ivec2(0,1),0),C=texelFetch(spine,q+ivec2(0,2),0);float a=uv.x*${TAU};gl_Position=projectionMatrix*viewMatrix*vec4(A.xyz+(B.xyz*cos(a)+C.xyz*sin(a))*A.w*.72,1.);}`,
    fragmentShader: `${HEAD}varying vec2 v;void main(){float n=sin(v.x*25.+sin(v.y*60.+time*3.)*2.)*sin(v.y*90.+time*6.);gl_FragColor=vec4(glow*mix(.25+.3*n*n+wave(v.y)*3.4,wave(v.y)*.12,wire),1.);}` }))); core.frustumCulled = false; core.material.side = T.DoubleSide;
  scene.add(scales, core);

  // ---- Hair: flat tapering strands that stream in the wind
  const strand = new T.PlaneGeometry(1, 1, 1, 9); strand.translate(0, 0.5, 0);
  const HAIR_IN = "attribute vec4 root;attribute vec4 grow;varying float vAlong;varying float vKind;varying float vX;"; // root: place, thickness. grow: direction x length, phase
  const FLOW = `vAlong=y;vX=position.x*2.;float L=length(D0),ph=grow.w;vec3 d=D0/L,si=normalize(cross(d,vec3(.3,.9,.2)+vec3(0.,0.,sin(ph))));vec3 o2=cross(d,si);
    float g=y*y*L;vec3 bend=(si*sin(time*3.1-y*4.2+ph)*.24+o2*cos(time*2.3-y*3.6+ph*1.7)*.2)*g*(1.+roar*1.2+length(wind)*.6);p=O+d*y*L+bend+(WIND+wind*.5)*g;p+=si*position.x*TH*pow(1.-y,.65)*(.4+1.6*min(y*4.,1.));n=normalize(o2+si*position.x*1.4);`;
  const hairLook = { color: "diffuseColor.rgb=mix(mix(jade*.3,jade*1.5+vec3(.03),vAlong),mix(vec3(.5,.22,.04),vec3(1.,.7,.28),vAlong),vKind);", shade: "mix(.3,1.,smoothstep(0.,.4,vAlong))", glowing: "glow*smoothstep(.55,1.,vAlong)*(.12+roar*.8)", line: "smoothstep(.55,.9,abs(vX))*.75", ink: "mix(rimB,glow*.7,vKind)*(.35+vAlong)" };
  const hair = (count, vert) => { const g = new T.InstancedBufferGeometry().copy(strand); g.instanceCount = count; for (const n of ["root", "grow"]) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)); const m = new T.Mesh(g, dress(Object.assign(new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1, side: T.DoubleSide }), { defines: { STANDARD: "", EDGE: ".16" } }), { vert: HAIR_IN, place: vert, ...hairLook })); m.frustumCulled = false; return m; };
  const mane = hair(86, `float y=uv.y;vec3 O=root.xyz,D0=grow.xyz,WIND=vec3(0.,-.1,-.18);float TH=root.w;vKind=step(.62,fract(ph0()));${FLOW}`.replace("ph0()", "grow.w*7.13"));
  const crest = hair(LINKS, `float y=uv.y;vec4 slot=vec4(root.x,0.,0.,0.);${RING}vec3 O=A.xyz+C.xyz*A.w*.95,D0=normalize(C.xyz+D.xyz*.95+B.xyz*grow.x)*A.w*grow.y,WIND=D.xyz*.25;float TH=A.w*.4;vKind=step(.6,fract(root.x*.5));${FLOW}`);
  scene.add(crest);

  // ---- The head looks along +z, with +y as its crown
  const head = new T.Group(), jaw = new T.Group(); scene.add(head);
  const gold = dress(new T.MeshStandardMaterial({ color: 0xffbd55, metalness: 0.85, roughness: 0.36 }), {}), bone = dress(new T.MeshStandardMaterial({ color: 0xfff0d2, roughness: 0.28 }), {});
  const hide = dress(lacquer(), { vert: "varying vec2 vGrid;", color: "", shade: "1.", line: "1.-smoothstep(.02,.02+fwidth(gr.x)+fwidth(gr.y),.5-ed)", ink: "mix(rimA,rimB,step(rn,.46))*1.1+glow*roar*.4" });
  // Tiles drawn on the skull by the shader: a staggered grid with raised edges.
  hide.onBeforeCompile = ((was) => (s) => { was(s); s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrid=uv;");
    s.fragmentShader = s.fragmentShader.replace("float shade=1.;", `vec2 gr=vGrid*vec2(12.,9.);gr.x+=.5*mod(floor(gr.y),2.);vec2 id=floor(gr),fr=fract(gr)-.5;float ed=max(abs(fr.x),abs(fr.y)),sk=smoothstep(.5,.4,ed);float rn=hash(id+3.);float shade=mix(.18,1.,sk);
      diffuseColor.rgb=mix(jade*(.75+.5*rn),vec3(1.,.92,.76)*(.86+.14*rn),step(.46,rn));soft=.7;thin=1.-sk;vec2 bev=sign(fr)*smoothstep(.3,.48,abs(fr));`)
      .replace("#include <normal_fragment_maps>", "{vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec2 gx=dFdx(vGrid),gy=dFdy(vGrid);float de=gx.x*gy.y-gx.y*gy.x;de=abs(de)<1e-9?1e-9:de;vec3 tu=normalize((dx*gy.y-dy*gx.y)/de),tv=normalize((dy*gx.x-dx*gy.x)/de);normal=normalize(normal+(tu*bev.x+tv*bev.y)*.75);}")
      .replace("totalEmissiveRadiance+=vec3(0.);", "totalEmissiveRadiance+=glow*(1.-sk)*(.2+roar*.6+.25*sin(time*2.));"); })(hide.onBeforeCompile); hide.customProgramCacheKey = () => "hide";
  const maw = new T.MeshBasicMaterial({ color: 0xff5a10 });
  const eyes = keep(new T.ShaderMaterial({ uniforms: { ...U, look: { value: new T.Vector2() }, lid: { value: 0 } }, vertexShader: "varying vec3 v;varying vec3 n;varying float side;void main(){side=sign(modelMatrix[3].x-viewMatrix[3].x);v=position;n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `${HEAD}uniform vec2 look;uniform float lid;varying vec3 v;varying vec3 n;varying float side;void main(){vec2 p=vec2(v.z-.05,v.y)*vec2(4.6,5.4)-vec2(look.x*.2*side,look.y*.2);float r=length(p*vec2(1.,.92)),slit=smoothstep(.09,.19,abs(p.x)+p.y*p.y*.2);vec3 c=mix(glow*1.3+vec3(.25,.2,0.),glow*.35,smoothstep(.15,.95,r))*(1.25+roar*3.)*slit;c*=smoothstep(.98,.72,r)*.98+.02;c*=1.25;c*=smoothstep(lid*2.4-1.25,lid*2.4-1.15,-v.y*5.+.0)*1.;c+=pow(max(dot(n,normalize(vec3(.35,.7,.6))),0.),60.)*2.;gl_FragColor=vec4(c,1.);}` }));
  const loft = (list, n = 28) => { const c = new T.CatmullRomCurve3(list.map(([z, y, w]) => V(z, y, w))), h = new T.CatmullRomCurve3(list.map(([, , , u, d]) => V(u, d, 0))), m = 30, p = [], uv = [], ix = [];
    for (let i = 0; i <= m; i++) { const a = c.getPoint(i / m), b = h.getPoint(i / m); for (let j = 0; j <= n; j++) { const t = (j / n) * TAU, x = Math.sin(t), y = Math.cos(t), q = (v, e) => Math.sign(v) * Math.abs(v) ** e; p.push(q(x, 0.8) * a.z, a.y + q(y, 0.85) * (y > 0 ? b.x : b.y), a.x); uv.push(j / n, i / m); if (i < m && j < n) { const e = i * (n + 1) + j; ix.push(e, e + n + 1, e + 1, e + 1, e + n + 1, e + n + 2); } } }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const horn = (list, w, side, tip = 0.1) => { const c = new T.CatmullRomCurve3(list.map(([x, y, z]) => V(x * side, y, z))), n = 26, g = new T.TubeGeometry(c, n, w, 8), p = g.attributes.position; for (let i = 0; i <= n; i++) { const o = c.getPointAt(i / n), k = (1 - (1 - tip) * (i / n)) * (1 + 0.07 * Math.sin(i * 2.6)); for (let j = 0; j <= 8; j++) { const a = i * 9 + j; p.setXYZ(a, o.x + (p.getX(a) - o.x) * k, o.y + (p.getY(a) - o.y) * k, o.z + (p.getZ(a) - o.z) * k); } } g.computeVertexNormals(); return g; };
  const shape = (g, p, s = [1, 1, 1], q = [0, 0, 0]) => g.clone().applyMatrix4(new T.Matrix4().compose(V(...p), new T.Quaternion().setFromEuler(new T.Euler(...q)), V(...s)));
  const cone = new T.ConeGeometry(1, 1, 8), ball = new T.SphereGeometry(1, 16, 12);
  const whiskerMat = dress(new T.MeshStandardMaterial({ color: 0xffc860, metalness: 0.8, roughness: 0.3 }), { place: "float y=uv.x;vec3 o=vec3(sin(time*2.6-y*6.),cos(time*2.1-y*5.),sin(time*1.7-y*4.))*y*y*.5;p=position+o;n=normal;" });
  let r = seeded(1), pose, tidy = [];
  function makeHead() {
    tidy.forEach((g) => g.dispose()); tidy = []; head.clear(); jaw.clear(); head.add(jaw); const G = [], B = [], JB = [];
    const wide = 0.94 + r() * 0.14, up = 0.62 + r() * 0.3, out = 0.75 + r() * 0.6, fork = r() < 0.75;
    const put = (to, list, m, shadow = true) => { const g = Array.isArray(list) ? mergeGeometries(list) : list; tidy.push(g); const o = new T.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = shadow; to.add(o); return o; };
    put(head, loft([[-1.15, 0.05, 0.4 * wide, 0.45, 0.45], [-0.55, 0.16, 0.86 * wide, 0.66, 0.52], [0.1, 0.22, 0.98 * wide, 0.72, 0.42], [0.62, 0.2, 0.84 * wide, 0.6, 0.32], [1.05, 0.1, 0.6 * wide, 0.42, 0.24], [1.6, 0.03, 0.5 * wide, 0.34, 0.2], [2.2, 0.05, 0.53 * wide, 0.37, 0.18], [2.65, 0.06, 0.48 * wide, 0.37, 0.17], [2.92, 0.04, 0.28, 0.2, 0.12], [3, 0.02, 0.02, 0.02, 0.02]]), hide);
    put(jaw, loft([[-0.2, 0.02, 0.5, 0.1, 0.2], [0.4, -0.02, 0.56 * wide, 0.08, 0.27], [1.2, -0.03, 0.44 * wide, 0.06, 0.22], [2, 0.02, 0.42 * wide, 0.07, 0.2], [2.4, 0.06, 0.26, 0.06, 0.14], [2.5, 0.06, 0.02, 0.02, 0.02]]), hide); jaw.position.set(0, -0.24, 0.1);
    put(head, shape(ball, [0, -0.13, 1.25], [0.44, 0.1, 1.35]), maw, false); put(jaw, shape(ball, [0, 0.03, 1.1], [0.4, 0.07, 1.15]), maw, false);
    G.push(shape(cone, [0, 0.62, 2.55], [0.1, 0.5, 0.13], [-0.5, 0, 0]));
    for (const s of [-1, 1]) {
      G.push(shape(cone, [s * 0.68 * wide, 0.68, 0.62], [0.2, 1.25, 0.13], [-1.2, 0, s * -0.32]), shape(new T.TorusGeometry(0.1, 0.045, 6, 14), [s * 0.24, 0.3, 2.74], [1, 0.8, 1], [-0.5, s * 0.5, 0]));
      G.push(horn([[0.4, 0.72, -0.2], [0.62 * out, 1.5 * up, -0.8], [1.05 * out, 2.1 * up, -1.8], [0.95 * out, 3.2 * up, -2.6], [1.3 * out, 3.9 * up, -2.5]], 0.17, s));
      if (fork) G.push(horn([[0.78 * out, 1.75 * up, -1.2], [1.4 * out, 2.3 * up, -1.1], [1.65 * out, 3 * up, -1.5]], 0.1, s));
      for (let i = 0; i < 4; i++) G.push(shape(cone, [s * (0.86 - i * 0.03) * wide, -0.12 - i * 0.03, 0.35 - i * 0.34], [0.09, 0.62 + i * 0.12, 0.07], [-1.75, 0, s * -0.75]));
      for (let i = 0; i < 9; i++) { const z = 2.62 - i * 0.24; B.push(shape(cone, [s * (0.37 + 0.02 * i), -0.2, z], [0.06, i === 0 ? 0.6 : 0.22 + 0.1 * (i % 2), 0.06], [Math.PI + 0.12, 0, 0])); if (i < 8) JB.push(shape(cone, [s * (0.3 + 0.022 * i), 0.13, 2.2 - i * 0.24], [0.05, i === 0 ? 0.5 : 0.18 + 0.08 * (i % 2), 0.05], [0.1, 0, 0])); }
      put(head, horn([[0.4, 0.1, 2.6], [1.3, 0.35, 3], [2, -0.1, 2.3], [2.7, 0.35, 1.2], [3.4, 0, 0.2], [3.9, 0.5, -0.8]], 0.055, s, 0.3), whiskerMat, false);
      put(head, horn([[0.3, -0.1, 2.5], [0.8, -0.7, 2.5], [1.1, -1.2, 1.9], [1.7, -1.3, 1.1]], 0.04, s, 0.3), whiskerMat, false);
      const e = put(head, shape(ball, [0, 0, 0], [0.15, 0.24, 0.3]), eyes, false); e.position.set(s * 0.8 * wide, 0.44, 0.72); e.rotation.y = s * 0.12;
    }
    put(head, G, gold); put(head, B, bone, false); put(jaw, JB, bone, false); head.add(mane);
    const { root, grow } = mane.geometry.attributes; for (let i = 0; i < 86; i++) { const beard = i > 71, a = beard ? 0 : (r() - 0.5) * 4.3, l = beard ? 0.7 + r() * 0.6 : 1.3 + r() * 1.7; if (beard) { root.setXYZW(i, (r() - 0.5) * 0.7, -0.5, 1.9 - r() * 1.9, 0.09); grow.setXYZW(i, (r() - 0.5) * 0.4, -0.8 * l, -0.7 * l, r() * TAU); } else { root.setXYZW(i, Math.sin(a) * 0.8, 0.12 + Math.cos(a) * 0.62, -0.35 - r() * 0.75, 0.17 + r() * 0.12); const v = V(Math.sin(a) * 0.75, Math.cos(a) * 0.62, -1.05).normalize().multiplyScalar(l); grow.setXYZW(i, v.x, v.y, v.z, r() * TAU); } } root.needsUpdate = grow.needsUpdate = true;
  }

  // ---- Legs
  const legs = [[13, 1], [15, -1], [40, 1], [42, -1]].map(([link, side], i) => { const g = new T.Group(), shin = new T.Group(); const grid = (a) => { const u = a.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 0.6, u.getY(k) * 0.4); return a; };
    const a = new T.Mesh(grid(new T.CapsuleGeometry(0.2, 0.75, 3, 10)), hide), b = new T.Mesh(grid(new T.CapsuleGeometry(0.13, 0.65, 3, 10)), hide); a.position.y = -0.4; shin.position.y = -0.85; b.position.y = -0.38; g.add(a, shin); shin.add(b);
    const n = []; for (let c = 0; c < 4; c++) { const w = (c - 1.5) * 0.4; n.push(horn([[w * 0.3, -0.75, 0], [w * 0.75, -0.88, c === 3 ? -0.2 : 0.3], [w * 0.95, -1.18, c === 3 ? -0.28 : 0.46]], 0.075, 1, 0.12)); } const claw = new T.Mesh(mergeGeometries(n), gold); shin.add(claw); for (const o of [a, b, claw]) o.castShadow = o.receiveShadow = true; g.scale.setScalar(i < 2 ? 1 : 0.85); scene.add(g); return { g, shin, link, side, i }; });

  // ---- Loose tiles
  /** Burning: patches glow, turn to charcoal and fall away. How far it has got comes in vHeight, above 1. */
  const BURN = `float burnt=0.;{float by=vHeight-1.;if(by>0.){vec3 q=vIn*4.+vTile.y*19.;float n=.5+.27*sin(q.x*2.1+sin(q.y*1.7+q.z)*1.3)+.23*sin(q.y*2.9+sin(q.z*2.3+q.x)*1.7);
    float e=by*1.7-.45-n;if(e>.12)discard;float ch=smoothstep(-.42,-.1,e);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.018,.014),ch);tileLine*=1.-ch*.6;soft*=1.-ch;burnt=smoothstep(-.18,.1,e)+.2*smoothstep(-.55,-.35,e)*(1.-ch);}}`;
  const LOOSE = 16, looseGeo = block.clone(), looseMark = new T.InstancedBufferAttribute(new Float32Array(LOOSE * 4), 4); looseGeo.setAttribute("mark", looseMark);
  const loose = new T.InstancedMesh(looseGeo, dress(lacquer(), { vert: `attribute vec4 mark;${TILE}`, place: "p=position;n=normal;vIn=position;vInN=normal;vTile=vec4(mark.xyz,0.);vHeight=1.+mark.w;", color: TILE_COLOR + BURN, glowing: "(glow+vec3(.25,.1,0.))*burnt*3.5", ...LINES }), LOOSE); loose.castShadow = true; loose.frustumCulled = false; scene.add(loose); let drift = [];

  // ---- Sparks and fire. Each one's whole flight is worked out in the shader.
  const add = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor };
  const dots = (n, vert, frag) => { const g = new T.BufferGeometry(), q = new Float32Array(n * 3), rr = seeded(5); for (let i = 0; i < n * 3; i++) q[i] = rr(); g.setAttribute("position", new T.BufferAttribute(q, 3)); const p = new T.Points(g, keep(new T.ShaderMaterial({ uniforms: U, ...add, vertexShader: `${HEAD}uniform float px,breath;uniform vec3 mouth,aim;uniform vec4 burst;varying float a;varying float b;void main(){vec3 q=position,p;float size;${vert}vec4 e=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*e;gl_PointSize=min(size*px/-e.z,px*.28)*mix(1.,.3,wire);}`, fragmentShader: `${HEAD}varying float a;varying float b;void main(){vec2 c=gl_PointCoord-.5;float d=length(c)*2.;if(d>1.)discard;${frag}}` }))); p.frustumCulled = false; scene.add(p); return p; };
  dots(90, "float s=.5+q.z;float h=fract(q.y+time*.055*s);p=vec3((q.x-.5)*8.+sin(time*.9+q.z*40.)*.4,h*12.-6.5,(q.z-.5)*9.);a=sin(h*3.14)*(.5+.5*sin(time*7.*s+q.x*50.));b=q.z;size=.07+.12*q.z*q.z;", "gl_FragColor=vec4(glow*pow(1.-d,2.)*a*1.8,0.);");
  dots(70, "float age=(time-burst.w)/(.45+q.y*.5);a=age>0.&&age<1.?1.-age:0.;b=q.z;float an=q.x*6.283,f=q.z*2.-1.;p=burst.xyz+vec3(cos(an)*sqrt(1.-f*f),f+.4,sin(an)*sqrt(1.-f*f))*age*(.6+q.y*2.2)-vec3(0.,age*age*1.1,0.);size=a>0.?.07+.1*q.y:0.;", "gl_FragColor=vec4((glow+.4)*pow(1.-d,1.5)*a*3.,0.);");
  const flames = dots(260, "float age=(time-breath-q.x*.85)/(.32+q.y*.34);a=age>0.&&age<1.?1.-age:0.;b=q.z;float g=clamp(age,0.,1.);vec3 side=normalize(cross(aim,vec3(0.,1.,0.)));float an=q.z*6.283+age*3.;p=mouth+aim*(1.-(1.-g)*(1.-g))*(2.9+q.y*1.9)+(side*cos(an)+cross(side,aim)*sin(an))*(.04+g*.8*q.y)+vec3(0.,g*g*.9,0.);size=a>0.?.2+g*1.05:0.;", "float n=sin(c.x*14.+b*40.+time*9.)*sin(c.y*13.-time*11.+b*20.);float k=pow(max(1.-d*(1.+.4*n),0.),1.6)*a;gl_FragColor=vec4(mix(glow*vec3(1.1,.55,.4),mix(glow,vec3(1.,.9,.6),.6)*2.2,a*a*(1.-d))*k*.17,0.);");

  // ---- Glow around bright things, at a sixteenth of the pixels, and the final color
  const plate = new T.Mesh(new T.PlaneGeometry(2, 2)), flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); plate.frustumCulled = false;
  const target = (o) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false, ...o });
  const full = target({ depthBuffer: true, samples: 4 }), small = [target(), target()], tiny = [target(), target()];
  const pass = (f, u) => new T.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, blending: T.NoBlending, vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "varying vec2 v;" + f });
  const bright = pass("uniform sampler2D t;uniform vec2 d;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=vec2(float(i%2)*2.-1.,float(i/2)*2.-1.);vec3 s=min(texture2D(t,v+o*d).rgb,vec3(12.));c+=s*smoothstep(1.15,3.2,max(s.r,max(s.g,s.b)));}gl_FragColor=vec4(c*.25,1.);}", { t: { value: null }, d: { value: new T.Vector2() } });
  const blur = pass("uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316;c+=(texture2D(t,v+d*3.23).rgb+texture2D(t,v-d*3.23).rgb)*.0703;gl_FragColor=vec4(c,1.);}", { t: { value: null }, d: { value: new T.Vector2() } });
  const last = pass(`uniform sampler2D t,b1,b2,after;uniform vec2 moon;uniform vec3 shaft;uniform float wide;uniform float ghost;uniform float glitch,time,glass,tube;uniform vec2 cells;uniform float show;float dith(vec2 a){vec2 p=floor(a*.5),q=floor(a);return fract(p.x*.5+p.y*p.y*.75)*.25+fract(q.x*.5+q.y*q.y*.75);}
    vec3 tone(vec3 c){c*=.9;return clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);}
    void main(){vec2 u=v;float row=floor(v.y*34.),n=fract(sin(row*91.7+floor(time*24.)*7.3)*43758.5);u.x+=step(.72,n)*(n-.86)*.13*glitch;
    vec4 c=texture2D(t,u);if(glitch>.01){float k=.007*glitch;vec4 l=texture2D(t,u+vec2(k,0.)),r=texture2D(t,u-vec2(k,0.));c=vec4(l.r,c.g,r.b,max(c.a,max(l.a,r.a)*.8));}
    if(glass>0.&&u.y<glass){vec2 m=vec2(u.x+sin(u.y*220.+time*2.)*.0025,2.*glass-u.y);vec4 r=texture2D(t,m);c=vec4(r.rgb*.34*smoothstep(0.,glass,u.y),0.);}
    c.rgb+=texture2D(after,u).rgb*ghost*mix(1.,.12,c.a);
    float a=c.a,k=a>.003?a:1.;vec3 bloom=texture2D(b1,u).rgb*.34+texture2D(b2,u).rgb*.36;vec3 beam=vec3(0.);if(shaft.g>0.){vec2 s=(moon-u)/18.,q=u;float sum=0.;for(int i=0;i<18;i++){q+=s;vec2 e=(q-moon)*vec2(wide,1.);sum+=(1.-texture2D(t,q).a)*smoothstep(.34,.04,length(e));}float far=length((u-moon)*vec2(wide,1.));beam=shaft*sum/18.*smoothstep(.75,.08,far);bloom+=beam*(a>.5?.5:.4*smoothstep(.85,.76,u.y)*smoothstep(.2,.3,length((u-moon)*vec2(wide,1.))));}
    vec3 o=tone(c.rgb/k+bloom)*k+(a>.003?tone(bloom)*(1.-k):vec3(0.));
    o=mix(o*12.92,1.055*pow(max(o,vec3(0.)),vec3(1./2.4))-.055,step(.0031,o));
    gl_FragColor=vec4(o,a);if(dith(gl_FragCoord.xy/4.)*.5+.5*(1.-v.y)>=show)gl_FragColor=vec4(0.);}`, { t: { value: null }, b1: { value: null }, b2: { value: null }, glitch: { value: 0 }, time: U.time, moon: { value: new T.Vector2() }, shaft: { value: V() }, wide: { value: 1 }, after: { value: null }, ghost: { value: 0 }, glass: { value: 0 }, tube: { value: 0 }, cells: { value: new T.Vector2(1, 1) }, show: { value: 1 } }), veil = { value: 0 };
  const trail = [target(), target()];
  const linger = pass("uniform sampler2D t,was;uniform vec3 keep;void main(){vec4 c=texture2D(t,v);vec3 w=texture2D(was,v).rgb*keep;gl_FragColor=vec4(max(min(c.rgb,vec3(1.5))*.42,w-.002),1.);}", { t: { value: null }, was: { value: null }, keep: { value: V() } });
  // Bounced light. Each pixel looks around itself for lit neighbors and takes on some of their color. Last frame's bounce is a light too, so it keeps bouncing.
  full.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
  const gi = [target(), target()], litUp = target(), WHERE = `uniform sampler2D t,deep;uniform vec2 cells,lens;vec3 where(vec2 u){float d=texture2D(deep,u).r;float z=60./(60.-d*59.);return vec3((u*2.-1.)*lens*z,-z);}`;
  const giU = { t: { value: null }, was: { value: null }, deep: { value: full.depthTexture }, cells: { value: new T.Vector2() }, lens: { value: new T.Vector2() }, turn: { value: 0 } };
  const bounce = pass(`${WHERE}uniform sampler2D was;uniform float turn;float b2(vec2 a){a=floor(a);return fract(a.x*.5+a.y*a.y*.75);}
    void main(){vec3 p=where(v);if(p.z<-40.){gl_FragColor=vec4(0.,0.,0.,1.);return;}vec2 d=1./cells;
      vec3 r=where(v+vec2(d.x,0.))-p,l=p-where(v-vec2(d.x,0.)),u=where(v+vec2(0.,d.y))-p,o=p-where(v-vec2(0.,d.y));vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(o.z)?u:o));
      vec2 g=v*cells;float spin=(b2(g*.5)*.25+b2(g))*6.283;vec3 sum=vec3(0.);float dark=0.;
      for(int i=0;i<12;i++){float k=(float(i)+.5)/12.,a=spin+float(i)*2.4;vec2 at=v+vec2(cos(a),sin(a))*d*(1.5+k*k*34.);vec3 q=where(at)-p;float len=length(q);if(len>4.)continue;float c=max(dot(n,q/len)-.08,0.);
        vec4 hit=texture2D(t,at);sum+=min(hit.rgb+texture2D(was,at).rgb*.3,vec3(2.5))*c/(.35+len*len);dark+=c/(1.+len*len*3.);}
      gl_FragColor=vec4(min(sum*.125,vec3(1.2)),1.-min(dark*.217,.75));}`, giU);
  const settle = pass(`${WHERE}uniform sampler2D was;void main(){float z=where(v).z;vec4 s=vec4(0.);float w=0.;for(int i=0;i<16;i++){vec2 u=v+(vec2(float(i%4),float(i/4))-1.5)/cells;float k=abs(where(u).z-z)<.35?1.:.02;s+=texture2D(t,u)*k;w+=k;}s/=w;gl_FragColor=mix(s,texture2D(was,v),.25);}`, giU);
  const relight = pass(`${WHERE}uniform sampler2D was;void main(){vec4 c=texture2D(t,v),b=texture2D(was,v);float m=max(c.r,max(c.g,c.b));vec3 skin=c.rgb/max(m,.12);float hot=smoothstep(1.2,2.5,m);gl_FragColor=vec4(c.rgb*mix(b.a*b.a,1.,hot)+skin*b.rgb*c.a*1.15,c.a);}`, giU);
  // Pixel art: at the sprite's own size, find each pixel's nearest color from a short list, dithered between two, and ink the outline.
  const dots1 = target({ type: T.UnsignedByteType }), dots2 = target({ type: T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }), SIDE = 40;
  // Which color of the short list is nearest, worked out once for a grid of colors instead of for every pixel.
  const nearest = new Uint8Array(SIDE ** 3 * 4), table = new T.Data3DTexture(nearest, SIDE, SIDE, SIDE);
  const paint = pass(`uniform sampler2D t,deep;uniform vec2 cells;uniform vec3 ink;uniform mediump sampler3D table;float b2(vec2 a){a=floor(a);return fract(a.x*.5+a.y*a.y*.75);}
    void main(){vec2 p=floor(v*cells),d=1./cells;float b=b2(p*.5)*.25+b2(p)-.47;vec4 c=texture2D(t,v);float z0=texture2D(deep,v).r,zf=60./(60.-z0*59.);
#define ZZ(o) (60./(60.-texture2D(deep,v+o).r*59.))
float nearer=min(min(ZZ(vec2(d.x,0.)),ZZ(-vec2(d.x,0.))),min(ZZ(vec2(0.,d.y)),ZZ(-vec2(0.,d.y))));float inner=step(.75,zf-nearer);float around=max(max(texture2D(t,v+vec2(d.x,0.)).a,texture2D(t,v-vec2(d.x,0.)).a),max(texture2D(t,v+vec2(0.,d.y)).a,texture2D(t,v-vec2(0.,d.y)).a));
      if(c.a<.5){float g=max(c.r,max(c.g,c.b));if(around>.5){gl_FragColor=vec4(ink,1.);return;}if(g<.2+b*.36){gl_FragColor=vec4(0.);return;}c.rgb/=max(g,.01);c.rgb*=min(1.,.6+g*.6);}else c.rgb/=max(c.a,.01);
      if(c.a>=.5&&max(c.r,max(c.g,c.b))<.93)c.rgb*=1.-.62*inner;vec3 w=clamp(c.rgb*1.05+b*.115,0.,1.);gl_FragColor=vec4(texture(table,w*(${SIDE - 1}./${SIDE}.)+.5/${SIDE}.).rgb,1.);}`, { t: { value: null }, deep: { value: full.depthTexture }, cells: last.uniforms.cells, ink: { value: V() }, table: { value: table } });
  const blow = pass("uniform sampler2D t;uniform vec2 cells;uniform float tube,show;float dith(vec2 a){vec2 p=floor(a*.5),q=floor(a);return fract(p.x*.5+p.y*p.y*.75)*.25+fract(q.x*.5+q.y*q.y*.75);}void main(){vec4 c=texture2D(t,v);if(dith(v*cells)*.5+.5*(1.-v.y)>=show)c=vec4(0.);if(tube>.5){vec2 f=fract(v*cells)-.5;vec3 far=(texture2D(t,v+vec2(1.6,0.)/cells).rgb+texture2D(t,v-vec2(1.6,0.)/cells).rgb)*.12;float spot=smoothstep(.72,.28,length(f*vec2(.8,1.15)));vec3 rgb=vec3(smoothstep(.75,.0,abs(f.x+.28)),smoothstep(.75,.0,abs(f.x)),smoothstep(.75,.0,abs(f.x-.28)));c.rgb=(c.rgb*1.5+far)*(.3+.9*spot)*mix(vec3(1.),rgb*1.35,.55);}gl_FragColor=c;}", { t: { value: null }, cells: last.uniforms.cells, tube: last.uniforms.tube, show: veil });
  const run = (m, to) => { plate.material = m; gl.setRenderTarget(to); gl.render(plate, flat); };

  const sky = mountSky(back, night), deep = new T.Color(), bolt = [0.2, 3];

  // ---- Growing one
  let grown = 7;
  function grow(seed) {
    grown = seed; r = seeded(seed); pose = { turn: r() * TAU, way: r() < 0.5 ? -1 : 1, wide: 1.55 + r() * 0.35, turns: 1.5 + r() * 0.45, green: 0.22 + r() * 0.3, band: r() < 0.35 ? 3 + Math.floor(r() * 4) : 0 };
    const big = kind === "sprite" || kind === "crt", rings = big ? 60 : LINKS, about = big ? 7 : AROUND, step = LINKS / rings; U.chunk.value.set(AROUND / about, step); body.instanceCount = plain.instanceCount = rings * about;
    for (let i = 0; i < rings; i++) for (let j = 0; j < about; j++) { const n = i * about + j, b = ((j + (i % 2) / 2) / about) * TAU, belly = Math.sin(b) < -0.55; const over = belly ? false : pose.band ? Math.floor(i / (big ? 1 : 2)) % pose.band === 0 : r() < pose.green;
      slot.setXYZW(n, i * step, b, (over ? Math.PI : 0) + (r() - 0.5) * 0.1, (r() - 0.5) * 0.07); mark.setXYZW(n, belly ? -1 : Math.floor(r() * 34), r(), belly ? 1 : 0, 0); }
    slot.needsUpdate = mark.needsUpdate = true; const { root, grow: g } = crest.geometry.attributes; for (let i = 0; i < LINKS; i++) { root.setXYZW(i, i, 0, 0, 0); g.setXYZW(i, (r() - 0.5) * 0.5, 1.3 + r() * 0.8, 0, i * 0.35); } root.needsUpdate = g.needsUpdate = true;
    drift = Array.from({ length: LOOSE }, (_, i) => { looseMark.setXYZW(i, i % 5 === 4 ? 33 : Math.floor(r() * 34), r(), 0, 0); const front = i % 5 === 0; return { x: front ? (r() < 0.5 ? -1 : 1) * (2.15 + r() * 0.4) : (r() < 0.5 ? -1 : 1) * (1.5 + r() * 2.6), y: r() * 13, z: front ? 5 + r() * 1.5 : -6 + r() * 4, v: 0.35 + r() * 0.6, s: 0.4 + r() * 0.35, q: [r() * 6, r() * 6, r() * 6] }; }); looseMark.needsUpdate = true; makeHead(); }
  function dye(p) { U.jade.value.set(p.jade); U.glow.value.set(p.glow).multiplyScalar(1.6); U.rimA.value.set(p.rimA); U.rimB.value.set(p.rimB); U.moonlight.value.set(p.moon).multiplyScalar(0.8); U.mist.value.set(p.deep).multiplyScalar(0.12); deep.set(p.deep); maw.color.set(p.glow).multiplyScalar(U.wire.value ? 0.2 : 1.5); fire.color.set(p.glow); lamps();
    const mix = (...stops) => (n) => Array.from({ length: n }, (_, i) => { const x = (i / (n - 1)) * (stops.length - 1), j = Math.min(stops.length - 2, Math.floor(x)); return new T.Color().setStyle(stops[j], T.LinearSRGBColorSpace).lerp(new T.Color().setStyle(stops[j + 1], T.LinearSRGBColorSpace), x - j); });
    const list = [...mix("#07060f", "#1b1630", "#38305a")(4), ...mix("#0b1424", p.jade, "#e4ffd0")(10), ...mix("#33233f", "#7d5a62", "#d3a98a", "#fff8e6")(11), ...mix("#3a1020", p.glow, "#fff6c0")(9), ...mix("#141c3c", p.moon, "#ffffff")(6), ...mix("#1b2350", p.rimA)(2), ...mix("#3a1240", p.rimB)(2)];
    paint.uniforms.ink.value.set(list[0].r, list[0].g, list[0].b);
    const flat3 = new Float32Array(list.flatMap((c) => [c.r, c.g, c.b])), top = SIDE - 1;
    for (let z = 0, o = 0; z < SIDE; z++) for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, o += 4) { let far = 9, best = 0; for (let i = 0; i < flat3.length; i += 3) { const dr = x / top - flat3[i], dg = y / top - flat3[i + 1], db = z / top - flat3[i + 2], q = dr * dr * 0.64 + dg * dg + db * db * 0.42; if (q < far) { far = q; best = i; } }
      nearest[o] = flat3[best] * 255 + 0.5; nearest[o + 1] = flat3[best + 1] * 255 + 0.5; nearest[o + 2] = flat3[best + 2] * 255 + 0.5; nearest[o + 3] = 255; } table.needsUpdate = true; }

  // ---- Every frame
  const fine = Array.from({ length: LINKS * 3 + 1 }, () => V()), at = Array.from({ length: LINKS }, () => V()), f = V(), up = V(), side = V(), a = V(), b = V(), m4 = new T.Matrix4(), dummy = new T.Object3D(), shoot = V();
  function raw(k, t, enter, out) { // It climbs a spiral for ever, and the view climbs with it.
    const near = 1 - ease(0, 0.3, k), th = pose.turn + pose.way * (t * 0.62 + act.phase) - pose.way * k * TAU * pose.turns, R = pose.wide * (0.28 + 0.72 * ease(0, 0.26, k)) * (1 + 0.12 * Math.sin(t * 0.7 + k * 5));
    out.set(Math.cos(th) * R + near * Math.sin(t * 0.53) * 0.42 + Math.sin(t * 2.1 - k * 17) * 0.13 * Math.min(1, k * 5) - near * near * mood * face * 1.25, 1.05 + near * mood * 0.25 + Math.sin(t * 0.9) * 0.16 - 1.15 * ease(0, 0.17, k) - 4.3 * k + Math.sin(t * 1.7 - k * 13) * 0.15 * Math.min(1, k * 5), Math.sin(th) * R * 0.95 + near * 1.25);
    { const n2 = near * near; out.x += n2 * act.x * 0.75; out.y -= n2 * act.y * 0.5; out.y -= act.sleep * n2 * 0.75; out.z += n2 * act.lunge * 0.6; if (act.loop > 0) { const q = ease(0, 1, act.loop * 1.9 - k * 2.2) * TAU, w = 1 - ease(0.2, 0.75, k); out.x += Math.sin(q) * 1.15 * w * pose.way; out.y += (Math.cos(q) - 1) * 0.62 * w; out.z += (1 - Math.cos(q)) * 0.5 * w; } }
    if (enter < 1) { const e = (1 - enter) ** 2, h = Math.max(0, 1 - enter * 1.6 + k * 0.9); out.x += Math.sin(h * 5) * 3 * h * e * pose.way; out.y -= 9 * e * (0.4 + h); out.z -= 7 * e; } return out; }
  const held = { i: -1, x: 0, y: 0 };
  const pre = V(); const moonXY = new T.Vector2(), act = { phase: 0, x: 0, y: 0, sleep: 0, lunge: 0, loop: 0, jaw: 0, pet: 0, charge: 0 }, prey = { i: -1, t: 0, pace: 0.75, from: V(), done: null }; let clock = 0, odd = false, thrifty = false, before = 0, mood = 0, face = 1, lured = -9;
  function frame(t, look, { move = {}, roar = 0, glitch = 0, flash = 0, enter = 1, show = 1 } = {}) {
    if (roar < 0.03) face = Math.cos(pose.turn + pose.way * t * 0.62) > 0 ? -1 : 1; mood = roar; const step = Math.min(0.06, Math.max(0, t - clock)); clock = t; Object.assign(act, move); U.time.value = t; U.roar.value = Math.max(roar, act.charge * 0.45); U.wind.value.set(act.wx || 0, act.wy || 0, 0); U.flash.value = flash; gl.info.reset();
    fine.forEach((p, i) => raw(i / (fine.length - 1), t, enter, p)); let total = 0; for (let i = 1; i < fine.length; i++) total += fine[i].distanceTo(fine[i - 1]); const gap = total / LINKS;
    { let i = 1, gone = 0, seg = fine[1].distanceTo(fine[0]); for (let n = 0; n < LINKS; n++) { const want = n * gap; while (gone + seg < want && i < fine.length - 1) { gone += seg; i++; seg = fine[i].distanceTo(fine[i - 1]); } at[n].lerpVectors(fine[i - 1], fine[i], Math.min(1, (want - gone) / seg)); } }
    up.set(0, 0.25, -1); const d = rows.image.data; for (let i = 0; i < LINKS; i++) { f.subVectors(at[Math.min(LINKS - 1, i + 1)], at[Math.max(0, i - 1)]).normalize(); up.addScaledVector(a.set(0, 1, 0), 0.09); up.addScaledVector(f, -up.dot(f)).normalize(); side.crossVectors(up, f); const k = i / LINKS, w = 0.55 * (0.78 + 0.22 * ease(0, 0.12, k) + 0.1 * Math.sin(k * 9)) * (1 - ease(0.45, 1.02, k) * 0.86);
      d.set([at[i].x, at[i].y, at[i].z, w], i * 4); d.set([side.x, side.y, side.z, 0], (LINKS + i) * 4); d.set([up.x, up.y, up.z, 0], (LINKS * 2 + i) * 4); d.set([f.x, f.y, f.z, gap], (LINKS * 3 + i) * 4);
      for (const l of legs) if (l.link === i) { l.g.position.copy(at[i]).addScaledVector(side, l.side * w * 0.8).addScaledVector(up, -w * 0.35); m4.makeBasis(a.copy(side), b.copy(up), pre.copy(f).negate()); l.g.quaternion.setFromRotationMatrix(m4); const s = Math.sin(t * 2.2 + l.i * 1.9); l.g.rotateZ(l.side * 0.75); l.g.rotateX(0.5 + s * 0.4 - roar * 0.5); l.shin.rotation.x = -0.95 + Math.sin(t * 2.2 + l.i * 1.9 - 1) * 0.4 + roar * 0.4; } }
    rows.needsUpdate = true;
    // The head keeps an eye on you.
    head.position.copy(at[0]).add(a.set(0, 0.22, 0.28)); const sway = Math.sin(t * 0.43 + 0.8) * 0.62 + Math.sin(t * 1.1) * 0.07, yaw = sway + (face * 0.82 - sway) * roar; a.set(head.position.x + Math.sin(yaw + look.x * 0.5) * 10, head.position.y - 1.3 - look.y * 3.6 + Math.sin(t * 0.8) * 0.8 + roar * 0.6, head.position.z + Math.cos(yaw) * 10); head.up.set(Math.sin(t * 0.7) * 0.16, 1, 0); head.lookAt(a); head.scale.setScalar(0.7);
    const talk = Math.max(0, Math.sin(t * 0.8)) ** 6; const bite = prey.i >= 0 ? ease(0.15, 0.7, prey.t) * (1 - ease(0.9, 1, prey.t)) * 0.75 : 0; head.rotateZ(act.pet * Math.sin(t * 5) * 0.12 - act.sleep * 0.15); head.rotateX(act.sleep * 0.35 - bite * 0.25); jaw.rotation.x = (0.13 - act.sleep * 0.1) + bite + act.charge * 0.22 + Math.sin(t * 1.6) * 0.04 + talk * 0.2 * (1 - act.sleep) + roar * 0.5; eyes.uniforms.look.value.set(look.x, -look.y); eyes.uniforms.lid.value = Math.max(act.sleep, act.pet * 0.8, 0, 1 - Math.abs(((t + 1) % 4.3) - 0.12) * 9);
    head.updateMatrixWorld(true); U.mouth.value.set(0, -0.25, 2.2).applyMatrix4(head.matrixWorld); shoot.set(0, -0.12, 1).transformDirection(head.matrixWorld); if (t - U.breath.value < 0.05) U.aim.value.copy(shoot); U.aim.value.lerp(shoot, 0.2); fire.position.copy(U.mouth.value).addScaledVector(shoot, 0.8 + roar * 1.4); fire.intensity = (2.2 + Math.sin(t * 13) + Math.sin(t * 7.7)) * (1 + roar * (U.rich.value ? 6 : 14));
    if (held.i >= 0) {
      // Under the finger, brought forward so it passes in front.
      const l = drift[held.i];
      l.oz = (l.oz ?? 0) + (3.5 - l.z - (l.oz ?? 0)) * Math.min(1, step * 9);
      spot(held.x, held.y, l.z + l.oz);
      l.ox = a.x - l.x - Math.sin(t * 0.4 + held.i) * 0.3;
      l.oy = a.y - 6.5 + ((l.y + t * l.v) % 13);
      l.vx = l.vy = 0;
    }
    // Its breath sets fire to whatever it passes over, and draws a few nearby tiles in.
    const lit = { count: 0 }, blazing = roar > 0.35 && t - U.breath.value > 0.12; let caught = null;
    if (blazing) {
      const [mu, mv] = onScreen(U.mouth.value), [eu, ev] = onScreen(a.copy(U.mouth.value).addScaledVector(U.aim.value, 4.2));
      const du = (eu - mu) * eye.aspect, dv = ev - mv, reach = Math.max(0.02, Math.hypot(du, dv));
      caught = (p) => { const [u, v] = onScreen(p), x = (u - mu) * eye.aspect, y = v - mv, along = (x * du + y * dv) / reach; return along > 0 && along < reach * 1.15 && Math.abs(x * dv - y * du) / reach < 0.035 + along * 0.28; };
      if (lured !== U.breath.value) {
        lured = U.breath.value;
        drift.map((l, i) => { loose.getMatrixAt(i, m4); const [u, v] = onScreen(a.setFromMatrixPosition(m4)); return { l, i, off: Math.hypot((u - mu) * eye.aspect - du * 0.6, v - mv - dv * 0.6) }; })
          .filter(({ l, i }) => i !== prey.i && i !== held.i && !l.burn).sort((x, y) => x.off - y.off).slice(0, 3).forEach(({ l }, k) => { l.lure = 0.4 + k * 0.2; });
      }
      drift.forEach((l, i) => {
        if (!l.lure || l.burn) return;
        const inside = (x) => Math.min(0.92, Math.max(0.08, x));
        spot(inside(mu + (eu - mu) * l.lure), inside(mv + dv * l.lure), l.z + (l.oz ?? 0));
        l.vx = (l.vx ?? 0) + ((a.x - l.x - Math.sin(t * 0.4 + i) * 0.3 - (l.ox ?? 0)) * 60 - (l.vx ?? 0) * 11) * step;
        l.vy = (l.vy ?? 0) + ((a.y - 6.5 + ((l.y + t * l.v) % 13) - (l.oy ?? 0)) * 60 - (l.vy ?? 0) * 11) * step;
      });
    } else for (const l of drift) l.lure = 0;
    drift.forEach((l, i) => { l.oz ??= 0; if (i !== held.i) l.oz *= Math.exp(-step * 1.5); l.ox ??= 0; l.oy ??= 0; l.vx ??= 0; l.vy ??= 0; l.sp ??= 0; l.vx += ((act.wx || 0) * 7 - l.ox * 2.2 - l.vx * 1.6) * step; l.vy += ((act.wy || 0) * 7 - l.oy * 2.2 - l.vy * 1.6) * step; l.ox += l.vx * step; l.oy += l.vy * step; l.sp += Math.hypot(l.vx, l.vy) * step * 1.6;
      dummy.position.set(l.x + l.ox + Math.sin(t * 0.4 + i) * 0.3, 6.5 - ((l.y + t * l.v) % 13) + l.oy, l.z + l.oz); dummy.rotation.set(l.q[0] + t * 0.7 * l.v + l.sp, l.q[1] + t * l.v + l.sp * 0.7, l.q[2]); let sz = l.s;
      if (prey.i === i) { prey.t += step / prey.pace; const e = Math.min(1, prey.t), g = e * e * (3 - 2 * e); a.set(0, -0.1, 1.9).applyMatrix4(head.matrixWorld); dummy.position.lerpVectors(prey.from, a, g); dummy.position.y += Math.sin(g * Math.PI) * 2.3 * prey.pace ** 2; dummy.rotation.x += e * 9; sz = 0.62 * (1 - ease(0.93, 1, e)); if (prey.t >= 1) { prey.i = -1; l.y = -t * l.v + 13 * 50; l.y = ((l.y % 13) + 13) % 13; l.ox = l.oy = l.oz = l.vx = l.vy = 0; U.burst.value.set(a.x, a.y, a.z, t); U.pulse.value = t; prey.done?.(); } }
      if (i !== prey.i && !l.burn && caught?.(dummy.position)) {
        l.burn = 0.001; lit.count++;
        if (held.i === i) held.i = -1;
        U.burst.value.set(dummy.position.x, dummy.position.y, dummy.position.z, t);
      }
      if (l.burn) {
        l.burn += step / 1.8; l.sp += step * 5; l.vy -= step * 5;
        // Burnt up. Another one drifts in from the top.
        if (l.burn >= 1) { l.burn = l.lure = 0; sz = 0; l.y = (((-t * l.v) % 13) + 13) % 13; l.ox = l.oy = l.oz = l.vx = l.vy = 0; }
        looseMark.setW(i, l.burn); looseMark.needsUpdate = true;
      }
      dummy.scale.setScalar(sz); dummy.updateMatrix(); loose.setMatrixAt(i, dummy.matrix); }); loose.instanceMatrix.needsUpdate = true;
    eye.position.set(look.x * 4.6 + Math.sin(t * 0.3) * 0.7, 0.5 - look.y * 2.4, 16.6 + roar * 0.5 + (Math.random() - 0.5) * roar * 0.1); eye.lookAt((Math.random() - 0.5) * roar * 0.2, -0.45 + (Math.random() - 0.5) * roar * 0.2, 0);
    last.uniforms.show.value = kind === "sprite" || kind === "crt" ? 1 : show; veil.value = show; gl.setRenderTarget(full); gl.clear(); gl.render(scene, eye); const tris = gl.info.render.triangles, calls = gl.info.render.calls;
    const lingering = kind !== "real" && kind !== "sprite"; if (lingering) { const n = Math.min(4, Math.max(0.2, (t - before) * 60)); linger.uniforms.t.value = full.texture; linger.uniforms.was.value = trail[0].texture; if (kind === "crt") linger.uniforms.keep.value.set(0.62 ** n, 0.5 ** n, 0.7 ** n); else linger.uniforms.keep.value.set(0.86 ** n, 0.9 ** n, 0.93 ** n); run(linger, trail[1]); trail.reverse(); } before = t;
    const rich = U.rich.value > 0; odd = !odd; if (rich && (!thrifty || odd)) { giU.lens.value.set(Math.tan((eye.fov * Math.PI) / 360) * eye.aspect, Math.tan((eye.fov * Math.PI) / 360)); giU.cells.value.set(full.width, full.height);
      giU.t.value = full.texture; giU.was.value = gi[1].texture; run(bounce, gi[0]); giU.t.value = gi[0].texture; giU.was.value = gi[1].texture; run(settle, litUp); giU.t.value = litUp.texture; run(settle, gi[0]); gi.reverse(); } if (rich) { giU.t.value = full.texture; giU.was.value = gi[1].texture; run(relight, litUp); }
    const scenery = rich ? litUp.texture : full.texture; moonXY.set(0.665 - look.x * 0.05, 0.725 + look.y * 0.025); last.uniforms.moon.value.copy(moonXY); last.uniforms.wide.value = eye.aspect; const m0 = U.moonlight.value; last.uniforms.shaft.value.set(m0.r, m0.g, m0.b).multiplyScalar(rich ? 0.1 : 0);
    bright.uniforms.t.value = scenery; bright.uniforms.d.value.set(1 / full.width, 1 / full.height); run(bright, small[0]);
    const soften = (p) => { blur.uniforms.t.value = p[0].texture; blur.uniforms.d.value.set(1 / p[0].width, 0); run(blur, p[1]); blur.uniforms.t.value = p[1].texture; blur.uniforms.d.value.set(0, 1 / p[0].height); run(blur, p[0]); };
    soften(small); blur.uniforms.t.value = small[0].texture; blur.uniforms.d.value.set(0, 0); run(blur, tiny[0]); soften(tiny); soften(tiny);
    last.uniforms.t.value = scenery; last.uniforms.after.value = trail[0].texture; last.uniforms.ghost.value = lingering ? 1 : 0; last.uniforms.b1.value = small[0].texture; last.uniforms.b2.value = tiny[0].texture; last.uniforms.glitch.value = glitch;
    if (kind === "sprite" || kind === "crt") { run(last, dots1); paint.uniforms.t.value = dots1.texture; run(paint, dots2); blow.uniforms.t.value = dots2.texture; run(blow, null); } else run(last, null);
    a.copy(head.position).project(eye); const seen = { x: a.x / 2 + 0.5, y: 0.5 - a.y / 2 }; sky.draw({ time: t, flash, roar, ratio: eye.aspect, show: Math.min(1, show * 1.6), look: [look.x, -look.y], head: [(a.x / 2) * eye.aspect, a.y / 2], moon: [moonXY.x, moonXY.y], bolt, deep, glow: U.glow.value, rimA: U.rimA.value, rimB: U.rimB.value, moonlight: U.moonlight.value });
    return { tris, calls, seen, lit: lit.count };
  }
  function size(w, h, sharp, shadows = true, thrift = false, aside = 0, down = 0) { thrifty = thrift; const tube = kind === "crt" || kind === "sprite", dot = Math.max(1.5, Math.min(w, h * 0.62) / (kind === "crt" ? 156 : 195)); gl.setPixelRatio(1); const W0 = kind === "sprite" ? Math.round(w / dot) : Math.round(w * sharp), H0 = kind === "sprite" ? Math.round(h / dot) : Math.round(h * sharp); gl.setSize(W0, H0, false); if (tube) sharp = 1 / dot; const W = Math.round(w * sharp), H = Math.round(h * sharp); last.uniforms.cells.value.set(W, H); last.uniforms.tube.value = kind === "crt" ? 1 : 0; dots1.setSize(W, H); dots2.setSize(W, H); last.uniforms.glass.value = kind === "cockpit" ? 0.365 : 0; full.texture.magFilter = trail[0].texture.magFilter = trail[1].texture.magFilter = tube ? T.NearestFilter : T.LinearFilter; for (const x of [full, ...trail]) x.dispose(); trail.forEach((s) => s.setSize(W, H)); for (const s of [...gi, litUp]) tube ? s.setSize(W, H) : s.setSize(4, 4); full.setSize(W, H); small.forEach((s) => s.setSize(W >> 2, H >> 2)); tiny.forEach((s) => s.setSize(W >> 3, H >> 3)); U.px.value = H * 1.63; back.width = Math.round(w / (tube ? dot : 2.4)); back.height = Math.round(h / (tube ? dot : 2.4));  eye.aspect = w / h; eye.fov = (2 * Math.atan(Math.tan((34 * Math.PI) / 360) * Math.max(1, 0.557 / eye.aspect)) * 180) / Math.PI; if (aside || down) eye.setViewOffset(w, h, w * aside, -h * down, w, h); else eye.clearViewOffset(); eye.updateProjectionMatrix(); sun.castShadow = shadows && !U.wire.value; core.visible = true; }
  function look(k) { const small = (x) => x === "sprite" || x === "crt", again = small(k) !== small(kind); kind = k; U.rich.value = small(k) ? 1 : 0; if (again) grow(grown); U.wire.value = k === "vector" || k === "cockpit" ? 1 : 0; maw.color.copy(U.glow.value).multiplyScalar(U.wire.value ? 0.12 : 0.9);
    sky.wear(U.wire.value ? "none" : small(k) ? "pixel" : "real");
    for (const m of made) { m.defines = { ...m.defines, WIRE: U.wire.value ? "1." : "0.", RICH: U.rich.value ? "1." : "0." }; if ("clearcoat" in m) m.clearcoat = k === "real" ? 0.6 : 0; m.needsUpdate = true; } }
  const ndc = V(), onScreen = (p) => { ndc.copy(p).project(eye); return [ndc.x / 2 + 0.5, 0.5 - ndc.y / 2]; };
  /** What is under a finger at x, y (0 to 1)? */
  function pick(x, y) { const wide = eye.aspect, off = (p) => { const [u, v] = onScreen(p); return Math.hypot((u - x) * wide, v - y); };
    for (let i = 0; i < LOOSE; i++) { loose.getMatrixAt(i, m4); a.setFromMatrixPosition(m4); if (i !== prey.i && !drift[i].burn && off(a) < 0.045 * (16 / (16.6 - a.z)) * (drift[i].s / 0.5)) return { what: "tile", i }; }
    if (off(a.copy(head.position).addScaledVector(shoot, 0.7)) < 0.1) return { what: "head" };
    let best = 0.065, k = -1; at.forEach((p, i) => { const d = off(p); if (d < best && p.z > -1.2) { best = d; k = i; } }); return k >= 0 ? { what: "body", k: k / LINKS } : { what: "sky" }; }
  const spot = (x, y, z) => { a.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(eye).sub(eye.position); return a.multiplyScalar((z - eye.position.z) / a.z).add(eye.position); };
  const feed = (from, i, done, pace = 0.75) => { if (prey.i >= 0 || (i != null && drift[i].burn)) return false; prey.pace = pace; prey.i = i ?? drift.findIndex((l) => !l.burn && Math.random() < 0.3); if (prey.i < 0) prey.i = Math.floor(Math.random() * LOOSE); prey.t = 0; prey.done = done; if (i != null) { loose.getMatrixAt(i, m4); prey.from.setFromMatrixPosition(m4); } else prey.from.copy(from); return true; };
  /** Carry loose tile i at x, y, or let go with -1. */
  const hold = (i, x, y) => { held.i = i >= 0 && drift[i].burn ? -1 : i; held.x = x; held.y = y; };
  /** How far x, y is from the mouth, as a part of the height. */
  const fromMouth = (x, y) => { const [mx, my] = onScreen(U.mouth.value); return Math.hypot((x - mx) * eye.aspect, y - my); };
  /** Snap at whichever loose tile is near the mouth, as seen from here. */
  const snap = (done) => {
    if (prey.i >= 0) return false;
    let best = 0.13, found = -1;
    for (let i = 0; i < LOOSE; i++) {
      if (drift[i].burn) continue;
      loose.getMatrixAt(i, m4);
      const d = fromMouth(...onScreen(a.setFromMatrixPosition(m4)));
      if (d < best) { best = d; found = i; }
    }
    return found >= 0 && feed(null, found, done, 0.42);
  };
  /** Compile what this look needs without holding anything up, as far as the browser can. */
  async function warm() { const tube = kind === "sprite" || kind === "crt"; gl.setRenderTarget(full); await gl.compileAsync(scene, eye);
    const one = new T.Scene(), passes = [bright, blur, ...(kind === "real" || kind === "sprite" ? [] : [linger]), ...(tube ? [bounce, settle, relight, last, paint] : [])]; for (const m of passes) one.add(new T.Mesh(plate.geometry, m));
    gl.setRenderTarget(small[0]); await gl.compileAsync(one, flat); gl.setRenderTarget(null); one.clear(); one.add(new T.Mesh(plate.geometry, tube ? blow : last)); await gl.compileAsync(one, flat); await sky.ready(); }
  return { warm, dress: redress, pick, spot, feed, snap, hold, fromMouth, poke: (k, t, wide = 9) => U.poke.value.set(k, t, wide), spark: (x, y, t) => { const p = spot(x, y, 2.2); U.burst.value.set(p.x, p.y, p.z, t); }, pulse: (t) => { U.pulse.value = t; }, close: () => { gl.dispose(); gl.forceContextLoss(); sky.close(); }, grow, dye, frame, size, look, breathe: (t) => { U.breath.value = U.pulse.value = t; }, strike: () => { bolt[0] = (Math.random() - 0.5) * 0.42; bolt[1] = Math.random() * 40; } };
}
