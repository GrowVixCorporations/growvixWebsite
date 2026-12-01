// Growvix — "Companies sell you hopes": real bills fall, flutter and burn (WebGL).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const host = document.getElementById('hopes');
const canvas = document.getElementById('billsGL');
const glowEl = document.getElementById('fireGlow');
const mobile = matchMedia('(max-width: 760px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const FOV = 40, CAMZ = 8;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { canvas.style.display = 'none'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75));
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setClearColor(0x0f241a, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
camera.position.set(0, 0, CAMZ);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), mobile ? 0.9 : 1.15, 0.6, 1.0);
composer.addPass(bloom);

/* ---------- tileable fbm noise (shared by GPU + CPU so flames sit on the burn line) ---------- */
let seed = 1337;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const NS = 256, noise = new Float32Array(NS * NS);
(() => {
  const oct = [[8, .5], [16, .27], [32, .15], [64, .08]];
  const lat = oct.map(([p]) => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; });
  let mn = 9, mx = -9;
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
    let v = 0;
    oct.forEach(([p, w], o) => {
      const fx = x / NS * p, fy = y / NS * p, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), L = lat[o];
      const g = (i, j) => L[(j % p) * p + (i % p)];
      v += w * ((g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy);
    });
    noise[y * NS + x] = v; if (v < mn) mn = v; if (v > mx) mx = v;
  }
  for (let i = 0; i < noise.length; i++) noise[i] = (noise[i] - mn) / (mx - mn);
})();
const nData = new Uint8Array(NS * NS * 4);
for (let i = 0; i < noise.length; i++) { const v = noise[i] * 255; nData[i * 4] = nData[i * 4 + 1] = nData[i * 4 + 2] = v; nData[i * 4 + 3] = 255; }
const noiseTex = new THREE.DataTexture(nData, NS, NS, THREE.RGBAFormat);
noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
noiseTex.magFilter = noiseTex.minFilter = THREE.LinearFilter;
noiseTex.needsUpdate = true;
function nz(u, v) {
  const x = u * NS - .5, y = v * NS - .5, ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy;
  const g = (i, j) => noise[(((j % NS) + NS) % NS) * NS + (((i % NS) + NS) % NS)];
  return (g(ix, iy) * (1 - tx) + g(ix + 1, iy) * tx) * (1 - ty) + (g(ix, iy + 1) * (1 - tx) + g(ix + 1, iy + 1) * tx) * ty;
}

/* ---------- bill shaders ---------- */
const FIELD = /* glsl */`
  uniform sampler2D uNoise; uniform float uAspect; uniform vec2 uIgn, uOff;
  float field(vec2 uv){
    return length((uv-uIgn)*vec2(uAspect,1.))/(uAspect*1.05)*.8 + texture2D(uNoise, uv*vec2(1.6,.7)+uOff).r*.5;
  }`;
const VS = /* glsl */`
  ${FIELD}
  uniform float uBurn, uTime, uSeed, uFlutter, uFlat;
  varying vec2 vUv; varying vec3 vPos;
  void main(){
    vUv = uv; vec3 p = position;
    float th = uBurn*1.6 - .3;
    float f = field(uv);
    float w = sin(p.x*2.1 + uTime*2.2 + uSeed*6.)*.07*uFlutter + sin(p.y*3.1 + uTime*1.7 + uSeed*3.)*.04*uFlutter;
    float curl = (.16 + .08*sin(uTime*.6 + uSeed*5.)) * p.x*p.x*.5 * uFlutter;
    float lift = smoothstep(th+.24, th, f) * .3;          // burnt edges curl toward you
    p.z += w + curl + lift;
    vec4 wp = modelMatrix*vec4(p,1.);
    vPos = wp.xyz;
    gl_Position = projectionMatrix*viewMatrix*wp;
  }`;
const FS = /* glsl */`
  ${FIELD}
  uniform sampler2D uMap; uniform float uBurn, uTime, uFlat;
  varying vec2 vUv; varying vec3 vPos;
  void main(){
    float th = uBurn*1.6 - .3;
    float flick = texture2D(uNoise, vUv*3. + vec2(uTime*.35, -uTime*.5)).r;
    float d = field(vUv) - th + (flick-.5)*.014;
    if(d < 0.) discard;
    vec3 col = texture2D(uMap, vUv).rgb;
    if(!gl_FrontFacing) col = vec3(dot(col, vec3(.3,.59,.11)))*vec3(.78,.9,.8)*.8;
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    if(dot(n, normalize(cameraPosition - vPos)) < 0.) n = -n;
    float diff = max(dot(n, normalize(vec3(-.35,.55,.75))), 0.);
    vec2 e = min(vUv, 1.-vUv)*vec2(uAspect,1.);
    float edge = smoothstep(0., .035, min(e.x, e.y));
    col *= mix((.4 + .56*diff) * mix(.72, 1., edge), 1., uFlat);
    col *= mix(vec3(.6,.4,.2), vec3(1.), smoothstep(.05, .22, d));        // scorch
    col = mix(vec3(.025,.018,.012), col, smoothstep(.012, .065, d));       // char
    float g = 1. - smoothstep(0., .032, d);                                // burning edge
    vec3 fire = mix(vec3(1.,.32,.04), vec3(1.,.92,.6), g) * g * (2.2 + flick*2.4);
    gl_FragColor = vec4(col + fire, 1.);
  }`;

/* ---------- bills ---------- */
const loader = new THREE.TextureLoader();
const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const TEX = [
  { url: 'assets/bill-100.jpg', a: 1200 / 505 },
  { url: 'assets/bill-1.jpg', a: 1216 / 519 },
].map(o => { const t = loader.load(o.url); t.anisotropy = aniso; return { ...o, t }; });

const COUNT = mobile ? 9 : 15;
const order = [...Array(COUNT).keys()].sort(() => rnd() - .5);
const bills = [];
for (let i = 0; i < COUNT; i++) {
  const T = TEX[i % 3 === 2 ? 1 : 0];
  const u = {
    uMap: { value: T.t }, uNoise: { value: noiseTex }, uBurn: { value: 0 }, uTime: { value: 0 },
    uSeed: { value: rnd() }, uFlutter: { value: 1 }, uFlat: { value: 0 }, uAspect: { value: T.a },
    uIgn: { value: new THREE.Vector2(.12 + rnd() * .76, .1 + rnd() * .8) }, uOff: { value: new THREE.Vector2(rnd(), rnd()) },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(T.a, 1, 48, 18),
    new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  const z = -5.5 + (i / (COUNT - 1)) * 7.2 + (rnd() - .5) * .5;
  const sx = (rnd() - .5) * (z > 0 ? 1.15 : 1), sy = rnd() - .5;
  bills.push({
    mesh, u, a: T.a, z, sx, sy,
    rx: (rnd() - .5) * .9, ry: (rnd() - .5) * .9, rz: (rnd() - .5) * 1.4,
    fallD: rnd() * .16, startH: .9 + rnd() * .8, spinX: 2 + rnd() * 3.5, spinY: (rnd() - .5) * 3, seedT: rnd() * 10,
    bStart: .38 + order[i] / COUNT * .22,
  });
}
// the hero: the banknote the red slide ended on (captured pixel-for-pixel), which tumbles in and burns too
const GV = (window.GV = window.GV || {});
const HERO_A = 1216 / 519;
const BG0 = new THREE.Color(0x1f392c), BG1 = new THREE.Color(0x0f241a), _bg = new THREE.Color();
const heroU = {
  uMap: { value: TEX[1].t }, uNoise: { value: noiseTex }, uBurn: { value: 0 }, uTime: { value: 0 },
  uSeed: { value: .37 }, uFlutter: { value: 0 }, uFlat: { value: 1 }, uAspect: { value: HERO_A },
  uIgn: { value: new THREE.Vector2(.78, .3) }, uOff: { value: new THREE.Vector2(.21, .64) },
};
const heroMesh = new THREE.Mesh(new THREE.PlaneGeometry(HERO_A, 1, 48, 18), new THREE.ShaderMaterial({ uniforms: heroU, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide }));
heroMesh.frustumCulled = false; scene.add(heroMesh);
const hero = { mesh: heroMesh, u: heroU, a: HERO_A, hero: true, bStart: .45, z: 1.1, seedT: 2.3 };
let heroSrc = null;
function syncHeroTexture() {
  if (!GV.hero || GV.hero.canvas === heroSrc) return;
  heroSrc = GV.hero.canvas; if (heroU.uMap.value !== TEX[1].t) heroU.uMap.value.dispose();
  const t = new THREE.CanvasTexture(heroSrc); t.anisotropy = aniso; heroU.uMap.value = t;
}
function field(b, u, v) {
  const ig = b.u.uIgn.value, off = b.u.uOff.value;
  return Math.hypot((u - ig.x) * b.a, v - ig.y) / (b.a * 1.05) * .8 + nz(u * 1.6 + off.x, v * .7 + off.y) * .5;
}

/* ---------- particles: flames + embers (additive), smoke (normal) ---------- */
const PVS = /* glsl */`
  attribute float aSize; attribute float aLife; attribute float aKind;
  uniform float uScale; varying float vLife; varying float vKind;
  void main(){
    vLife = aLife; vKind = aKind;
    vec4 mv = modelViewMatrix*vec4(position,1.);
    float s = aKind < .5 ? aSize*(.35 + aLife*.9) : (aKind < 1.5 ? aSize : aSize*(1.9 - aLife));
    gl_PointSize = aLife > 0. ? s*uScale/(-mv.z) : 0.;
    gl_Position = projectionMatrix*mv;
  }`;
const FIRE_FS = /* glsl */`
  varying float vLife; varying float vKind;
  void main(){
    vec2 c = gl_PointCoord - .5; vec3 col; float r, a;
    if(vKind > .5){ r = length(c)*2.; if(r > 1.) discard; a = pow(1.-r,1.8)*vLife; col = vec3(1.,.62,.25)*3.2; }
    else {
      float up = clamp(.5 - c.y, 0., 1.);                       // 0 at base, 1 at tip
      r = length(vec2(c.x*(1.5 + up*2.4), (c.y - .08)*1.15))*2.; if(r > 1.) discard;
      a = pow(1.-r, 1.5);
    }
    if(vKind < .5){
      col = vLife > .55 ? mix(vec3(1.,.45,.08), vec3(1.,.93,.62), (vLife-.55)/.45) : mix(vec3(.5,.05,.01), vec3(1.,.45,.08), vLife/.55);
      col *= 1.85; a *= smoothstep(0., .25, vLife);
    }
    gl_FragColor = vec4(col*a, 1.);
  }`;
const SMOKE_FS = /* glsl */`
  varying float vLife; varying float vKind;
  void main(){
    vec2 c = gl_PointCoord - .5; float r = length(c)*2.; if(r > 1.) discard;
    float a = pow(1. - r, 2.) * .2 * vLife * smoothstep(1., .82, vLife);
    gl_FragColor = vec4(vec3(.15,.14,.13), a);
  }`;
function makeSystem(max, frag, blending, depthTest) {
  const g = new THREE.BufferGeometry();
  const s = {
    max, i: 0, pos: new Float32Array(max * 3), vel: new Float32Array(max * 3), size: new Float32Array(max),
    life: new Float32Array(max), kind: new Float32Array(max), rate: new Float32Array(max), seed: new Float32Array(max),
  };
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(s.size, 1));
  g.setAttribute('aLife', new THREE.BufferAttribute(s.life, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(s.kind, 1));
  s.m = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 1 } }, vertexShader: PVS, fragmentShader: frag, transparent: true, depthWrite: false, depthTest, blending });
  s.g = g; const pts = new THREE.Points(g, s.m); pts.frustumCulled = false; scene.add(pts);
  return s;
}
const fire = makeSystem(mobile ? 1400 : 2800, FIRE_FS, THREE.AdditiveBlending, false);
const smoke = makeSystem(mobile ? 300 : 600, SMOKE_FS, THREE.NormalBlending, true);
function emit(s, p, kind) {
  const i = s.i; s.i = (s.i + 1) % s.max; const R = Math.random;
  s.pos[i * 3] = p.x; s.pos[i * 3 + 1] = p.y; s.pos[i * 3 + 2] = p.z; s.kind[i] = kind; s.life[i] = 1; s.seed[i] = R() * 10;
  if (kind === 1) { s.vel.set([(R() - .5) * .9, 1 + R() * 1.5, (R() - .5) * .6], i * 3); s.rate[i] = 1 / (1.3 + R() * 1.2); s.size[i] = .05 + R() * .05; }
  else if (kind === 0) { s.vel.set([(R() - .5) * .15, .35 + R() * .55, (R() - .5) * .1], i * 3); s.rate[i] = 1 / (.3 + R() * .45); s.size[i] = .16 + R() * .26; }
  else { s.vel.set([(R() - .5) * .12, .3 + R() * .35, (R() - .5) * .1], i * 3); s.rate[i] = 1 / (1.5 + R() * 1.2); s.size[i] = .5 + R() * .6; }
}
function step(s, dt, t) {
  for (let i = 0; i < s.max; i++) {
    if (s.life[i] <= 0) continue;
    s.life[i] -= s.rate[i] * dt; if (s.life[i] <= 0) { s.life[i] = 0; continue; }
    const k = s.kind[i], j = i * 3;
    s.vel[j] += Math.sin(s.pos[j + 1] * 2.5 + t * 3 + s.seed[i]) * dt * (k === 1 ? 1.4 : .5);
    if (k === 0) s.vel[j + 1] += .7 * dt;
    s.pos[j] += s.vel[j] * dt; s.pos[j + 1] += s.vel[j + 1] * dt; s.pos[j + 2] += s.vel[j + 2] * dt;
  }
  ['position', 'aSize', 'aLife', 'aKind'].forEach(n => s.g.attributes[n].needsUpdate = true);
}
const tmp = new THREE.Vector3();
function spawn(b, burn, dt) {
  const th = burn * 1.6 - .3, want = Math.max(1, Math.round((mobile ? 90 : 170) * dt));
  b.mesh.updateMatrixWorld();
  for (let tries = 0, made = 0; tries < want * 10 && made < want; tries++) {
    const u = Math.random(), v = Math.random();
    if (Math.abs(field(b, u, v) - th) > .03) continue;
    const lx = (u - .5) * b.a;
    tmp.set(lx, v - .5, .08 * lx * lx + .14).applyMatrix4(b.mesh.matrixWorld);
    emit(fire, tmp, Math.random() < .13 ? 1 : 0);
    if (Math.random() < .2) emit(smoke, tmp, 2);
    made++;
  }
}

/* ---------- sizing ---------- */
let cw = 0, chh = 0; const dbs = new THREE.Vector2();
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h || (w === cw && h === chh)) return;
  cw = w; chh = h;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(dbs);
  const sc = dbs.y / (2 * Math.tan(FOV * Math.PI / 360));
  fire.m.uniforms.uScale.value = sc; smoke.m.uniforms.uScale.value = sc;
}
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

/* ---------- loop ---------- */
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  const r = host.getBoundingClientRect();
  if (r.bottom <= 0 || r.top >= innerHeight) return;
  resize();
  const t = now / 1000, p = clamp(-r.top / (r.height - innerHeight));
  mouse.sx += (mouse.x - mouse.sx) * (1 - Math.pow(.95, dt * 60)); mouse.sy += (mouse.y - mouse.sy) * (1 - Math.pow(.95, dt * 60));
  camera.position.set(mouse.sx * .35, -mouse.sy * .22, CAMZ - ss(0, 1, p) * 1.3); camera.lookAt(0, 0, 0);
  const tanH = Math.tan(FOV * Math.PI / 360);
  let heat = 0;
  renderer.setClearColor(_bg.lerpColors(BG0, BG1, ss(0, .22, p)), 1);
  // hero: starts exactly where the red slide left the banknote, flat; then tumbles into the pile
  syncHeroTexture();
  {
    const hk = reduce ? 1 : ss(0, .3, p), e = 1 - Math.pow(1 - hk, 3);
    const hH0 = camera.position.z * tanH, asp = camera.aspect;
    const vw = innerWidth, vh = innerHeight;
    const R = (GV.hero && GV.hero.rect) || { x: vw * .08, y: vh / 2 - vw * .84 / HERO_A / 2, w: vw * .84, h: vw * .84 / HERO_A };
    const s0 = (R.w / vw * 2 * hH0 * asp) / HERO_A;
    const x0 = ((R.x + R.w / 2) / vw - .5) * 2 * hH0 * asp, y0 = -((R.y + R.h / 2) / vh - .5) * 2 * hH0;
    const halfH = (CAMZ - hero.z) * tanH, xr = mobile ? 0 : halfH * asp * .15, yr = mobile ? halfH * .45 : halfH * .12;
    hero.mesh.position.set(lerp(x0, xr, e) + Math.sin(t * .4 + hero.seedT) * .1 * e, lerp(y0, yr, e) + Math.sin(t * .7 + hero.seedT) * .07 * e + ss(.45, 1, p) * .5, lerp(0, hero.z, e));
    hero.mesh.scale.setScalar(lerp(s0, mobile ? 1 : 1.25, e));
    hero.mesh.rotation.set(Math.sin(hk * Math.PI) * .9 + e * (-.25 + Math.sin(t * .9 + hero.seedT) * .16), Math.sin(hk * Math.PI) * -.5 + e * (.3 + Math.cos(t * .6) * .2), e * (-.18 + Math.sin(t * .5) * .08));
    heroU.uFlat.value = 1 - e; heroU.uFlutter.value = e;
    const burn = reduce ? (p > .6 ? 1 : 0) : ss(hero.bStart, hero.bStart + .36, p);
    heroU.uBurn.value = burn; heroU.uTime.value = t; hero.mesh.visible = burn < .999;
    if (burn > 0 && burn < .995) { heat++; if (!reduce) spawn(hero, burn, dt); }
  }
  for (const b of bills) {
    const fallT = reduce ? 1 : ss(b.fallD, b.fallD + .34, p), e = 1 - Math.pow(1 - fallT, 3);
    const halfH = (CAMZ - b.z) * tanH, halfW = halfH * camera.aspect;
    const yRest = mobile ? b.sy * halfH * 1.05 + halfH * .3 : b.sy * halfH * 1.35, yStart = halfH * (1 + b.startH) + .8;
    const rise = ss(.45, 1, p) * .5;
    b.mesh.position.set(b.sx * halfW * 1.7 + Math.sin(t * .4 + b.seedT) * .12,
      yStart + (yRest - yStart) * e + rise + Math.sin(t * .7 + b.seedT) * .08, b.z);
    b.mesh.rotation.set(b.rx + (1 - e) * b.spinX + Math.sin(t * .9 + b.seedT) * .16,
      b.ry + (1 - e) * b.spinY + Math.cos(t * .6 + b.seedT) * .2, b.rz + Math.sin(t * .5 + b.seedT) * .08);
    const burn = reduce ? (p > .6 ? 1 : 0) : ss(b.bStart, b.bStart + .36, p);
    b.u.uBurn.value = burn; b.u.uTime.value = t; b.mesh.visible = burn < .999;
    if (burn > 0 && burn < .995) { heat++; if (!reduce) spawn(b, burn, dt); }
  }
  step(fire, dt, t); step(smoke, dt, t);
  if (glowEl) glowEl.style.opacity = (Math.min(1, heat / 4) * (.78 + Math.sin(t * 13) * .08 + Math.sin(t * 7.3) * .07)).toFixed(3);
  composer.render();
}
requestAnimationFrame(frame);
