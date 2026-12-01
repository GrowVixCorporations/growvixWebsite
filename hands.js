// Growvix — hands.
// Scene A: two hands reach through clouds, finger by finger, and touch.
// Scene B: a red room. White clouds part; one long arm rises, index finger up, and turns from palm to back
//          while three thick chunks of glass printed with agency promises crack and fall.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const GV = (window.GV = window.GV || {});
// MIT-licensed hand meshes from the WebXR input profiles project.
const HAND_URL = 'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/';
const mobile = matchMedia('(max-width: 760px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const eOut = x => 1 - Math.pow(1 - x, 3);
const eBack = x => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const FOV = 35, CAMZ = 10, tanH = Math.tan(FOV * Math.PI / 360);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------------- stage ---------------- */
function makeStage(canvas, { bloom = .7, radius = .8, threshold = .92, a = '#21412f', b = '#0a1712', c = '#fff1d6' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, .1, 80);
  camera.position.set(0, 0, CAMZ);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), bloom, radius, threshold));
  composer.addPass(new OutputPass());
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(60, 34), new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uC: { value: new THREE.Color(c) }, uGlow: { value: .15 }, uCen: { value: new THREE.Vector2(.5, .52) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uA,uB,uC; uniform float uGlow; uniform vec2 uCen;
      void main(){ vec2 d=(vUv-uCen)*vec2(1.76,1.); float r=length(d);
        vec3 col=mix(uA,uB,smoothstep(.0,.62,r)); col+=uC*uGlow*exp(-r*r*38.); gl_FragColor=vec4(col,1.); }`,
  }));
  bg.position.z = -20; scene.add(bg);
  const hemi = new THREE.HemisphereLight(0xfdf3e3, 0x14281e, 1.15); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0dc, 2.1); key.position.set(3, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xc8ffe4, 1.5); rim.position.set(-5, 2, -6); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, .45); fill.position.set(0, -4, 6); scene.add(fill);
  const st = { canvas, renderer, scene, camera, composer, bg, w: 0, h: 0, lights: { hemi, key, rim, fill } };
  st.resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === st.w && h === st.h)) return;
    st.w = w; st.h = h; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  return st;
}

/* ---------------- clouds as soft sprites ---------------- */
const cloudTex = (window.GVClouds && GVClouds.textures || []).map(cv => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; });
function cloud(parent, x, y, z, s, op = .85, tint = 0xe6ece6) {
  if (!cloudTex.length) return null;
  const m = new THREE.SpriteMaterial({ map: cloudTex[(Math.random() * cloudTex.length) | 0], color: tint, transparent: true, opacity: op, depthWrite: false });
  const sp = new THREE.Sprite(m); sp.position.set(x, y, z); sp.scale.set(s, s, 1); sp.material.rotation = (Math.random() - .5) * .6;
  sp.userData = { base: sp.position.clone(), op, ph: Math.random() * 6, s }; parent.add(sp); return sp;
}
function driftClouds(list, t, k = 1) {
  for (const c of list) if (c) { const u = c.userData; c.position.x = u.base.x + Math.sin(t * .18 + u.ph) * .25 * k; c.position.y = u.base.y + Math.cos(t * .14 + u.ph) * .12 * k; }
}
const glowTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,246,225,.65)'); g.addColorStop(1, 'rgba(255,240,210,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
function glowSprite(parent) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false })); parent.add(s); return s; }

/* ---------------- skin ----------------
   Procedural, no texture files: mottled colour, pores, fine skin lines, uneven oiliness, light bleeding
   through thin edges, and — driven by the skeleton every frame — fingernails, palm-side joint creases
   and knuckle wrinkles. All distances are in the hand model's own units (metres). */
const SKIN_GLSL = `
  varying vec3 vSkin;
  uniform vec3 uSSS; uniform float uSSSK, uBump, uDetail, uEngrave;
  uniform vec3 uTip[5]; uniform vec3 uTipD[5]; uniform vec3 uTipN[5]; uniform float uTipK[5];
  uniform vec3 uJ[13]; uniform vec3 uJD[13]; uniform vec3 uJN[13]; uniform float uJK[13];
  float gvH(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float gvN(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(gvH(i),gvH(i+vec3(1,0,0)),f.x),mix(gvH(i+vec3(0,1,0)),gvH(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(gvH(i+vec3(0,0,1)),gvH(i+vec3(1,0,1)),f.x),mix(gvH(i+vec3(0,1,1)),gvH(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
const N5 = () => Array.from({ length: 5 }, () => new THREE.Vector3());
const N13 = () => Array.from({ length: 13 }, () => new THREE.Vector3());
function handMat({ tone = 0xe8bda6, sss = 0xff6a4a, sssK = .35, bump = 1, detail = 1, env = .35 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: tone, roughness: .5, metalness: 0, sheen: .45, sheenRoughness: .4, sheenColor: new THREE.Color(0xffd6c6), clearcoat: .1, clearcoatRoughness: .5, envMapIntensity: env });
  const u = m.userData.u = {
    uSSS: { value: new THREE.Color(sss) }, uSSSK: { value: sssK }, uBump: { value: bump }, uDetail: { value: detail }, uEngrave: { value: 0 },
    uTip: { value: N5() }, uTipD: { value: N5() }, uTipN: { value: N5() }, uTipK: { value: [1.18, 1, 1.05, .98, .84] },
    uJ: { value: N13() }, uJD: { value: N13() }, uJN: { value: N13() }, uJK: { value: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0] },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vSkin;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  vSkin = transformed;');
    sh.fragmentShader = SKIN_GLSL + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gvNail = 0., gvCrease = 0., gvWr = 0., gvTipRed = 0., gvFree = 0.;
        if (uDetail > .5) {
          for (int i = 0; i < 5; i++) {
            vec3 d = vSkin - uTip[i]; float a = dot(d, uTipD[i]); vec3 l = d - a*uTipD[i];
            float up = dot(l, uTipN[i]); float sd = length(l - up*uTipN[i]); float s = uTipK[i];
            float m = smoothstep(-.0135*s, -.0112*s, a) * (1. - smoothstep(-.0024*s, -.0006*s, a))
                    * (1. - smoothstep(.0048*s, .0064*s, sd)) * smoothstep(.0006, .0032, up);
            gvNail = max(gvNail, m);
            gvFree = max(gvFree, m * smoothstep(-.0042*s, -.0018*s, a));
            gvTipRed = max(gvTipRed, exp(-dot(d,d)/(.0002*s*s)));
          }
          for (int j = 0; j < 13; j++) {
            vec3 d = vSkin - uJ[j]; float a = dot(d, uJD[j]); vec3 l = d - a*uJD[j];
            float up = dot(l, uJN[j]); float sd = length(l - up*uJN[j]);
            float w = mix(.0042, .0068, uJK[j]);
            float g = exp(-(a*a)/(w*w)) * (1. - smoothstep(.0065, .0105, sd));
            gvWr += g * smoothstep(-.0005, .0035, up) * (.5 + .5*sin(a*3400. + gvN(vSkin*420.)*6.)) * (.35 + .65*gvN(vSkin*180.));
            gvCrease += exp(-(a*a)/(.0011*.0011)) * (1. - smoothstep(.006, .0095, sd)) * smoothstep(.0008, -.0032, up);
          }
        }
        float mott = gvN(vSkin*34.)*.6 + gvN(vSkin*85.)*.4;
        diffuseColor.rgb *= mix(vec3(.9,.8,.78), vec3(1.05,1.01,.99), mott);
        diffuseColor.rgb *= 1. - smoothstep(.64,.92,gvN(vSkin*900.))*.08;
        diffuseColor.rgb *= mix(vec3(1.), vec3(1.03,.86,.84), clamp(gvTipRed,0.,1.)*.8);
        diffuseColor.rgb *= 1. - clamp(gvCrease,0.,1.)*.28 - clamp(gvWr,0.,1.)*.035;
        vec3 nailCol = diffuseColor.rgb*mix(vec3(1.06,.93,.93), vec3(1.14,1.08,1.04), gvFree*.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, nailCol*(.95 + .05*gvN(vSkin*vec3(200.,1400.,200.))), gvNail*.75);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor*(.8 + .4*gvN(vSkin*110.)), .16, gvNail);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float hgt = gvN(vSkin*900.)*.35 + gvN(vSkin*240.)*.9 + gvN(vSkin*vec3(70.,380.,70.))*.7
                    + clamp(gvWr,0.,1.)*.55 - clamp(gvCrease,0.,1.)*2.2 + gvNail*1.1 - gvNail*gvN(vSkin*900.)*.35;
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          float hx = dFdx(hgt)*.006*uBump, hy = dFdy(hgt)*.006*uBump;
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          normal = normalize(abs(det)*normal - sign(det)*(hx*r1 + hy*r2));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fr = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.4); totalEmissiveRadiance += uSSS*fr*uSSSK*(1. - gvNail*.6); }`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        if (uEngrave > .001) {
          // intaglio print: luminance pushed through fine diagonal hatching, inked in banknote green
          float lum = dot(gl_FragColor.rgb, vec3(.3,.59,.11));
          vec2 fc = gl_FragCoord.xy;
          float h1 = .5 + .5*sin((fc.x + fc.y)*1.15), h2 = .5 + .5*sin((fc.x - fc.y)*1.15);
          float hatch = mix(h1, min(h1, h2), smoothstep(.45, .15, lum));
          float ink = smoothstep(hatch - .32, hatch + .32, lum*1.55 + .05);
          vec3 eng = mix(vec3(.07,.13,.1), vec3(.84,.89,.82), ink);
          eng = mix(eng, vec3(.84,.89,.82)*lum*1.6, .25);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, eng, uEngrave);
        }`);
  };
  return m;
}

/* ---------------- hand rig ---------------- */
const FING = ['thumb', 'index', 'middle', 'ring', 'pinky'];
function prepHand(src, mat, armMat) {
  const root = skClone(src); root.updateMatrixWorld(true);
  const G = n => root.getObjectByName(n);
  const chains = [['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']];
  for (const f of ['index', 'middle', 'ring', 'pinky']) chains.push(['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => `${f}-finger-${j}`));
  const wrist = G('wrist');
  for (const c of chains) { wrist.attach(G(c[0])); for (let i = 1; i < c.length; i++) G(c[i - 1]).attach(G(c[i])); }   // model ships with a flat skeleton
  let mesh = null;
  root.traverse(o => { if (o.isSkinnedMesh) { o.material = mat; o.frustumCulled = false; mesh = o; } });
  root.updateMatrixWorld(true);
  const W = n => G(n).getWorldPosition(new THREE.Vector3());
  const w = W('wrist'), mp = W('middle-finger-phalanx-proximal'), ip = W('index-finger-phalanx-proximal'), pp = W('pinky-finger-phalanx-proximal'), th = W('thumb-tip');
  const fwd = mp.clone().sub(w).normalize();
  const nrm = fwd.clone().cross(pp.clone().sub(ip)).normalize(); if (th.clone().sub(w).dot(nrm) < 0) nrm.negate();
  const lat = nrm.clone().cross(fwd).normalize();
  const MB = new THREE.Matrix4().makeBasis(lat, fwd, nrm);
  const q0 = {}; root.traverse(b => { if (b.isBone) q0[b.name] = b.quaternion.clone(); });

  // skin-detail anchors: fingertips (nails) and joints (creases), with which side is the palm
  const xW = (n, out = new THREE.Vector3()) => out.set(1, 0, 0).applyQuaternion(G(n).getWorldQuaternion(new THREE.Quaternion()));
  const palmSign = (a, b) => { const d = W(b).sub(W(a)).normalize(); return Math.sign(d.cross(xW(a)).dot(nrm)) || 1; };
  const tips = FING.map(f => { const a = f === 'thumb' ? 'thumb-phalanx-distal' : `${f}-finger-phalanx-distal`, b = f === 'thumb' ? 'thumb-tip' : `${f}-finger-tip`; return { a, b, s: palmSign(a, b) }; });
  const joints = [];
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const n = j => `${f}-finger-${j}`;
    joints.push({ a: n('phalanx-proximal'), b: n('phalanx-intermediate') }, { a: n('phalanx-intermediate'), b: n('phalanx-distal') }, { a: n('phalanx-distal'), b: n('tip') });
  }
  joints.push({ a: 'thumb-phalanx-distal', b: 'thumb-tip' });
  joints.forEach(j => j.s = palmSign(j.a, j.b));

  // forearm: an open, gently tapering tube fitted to the cut end of the wrist, so no edge is ever visible
  let arm = null;
  if (armMat && mesh) {
    const pos = mesh.geometry.attributes.position, mw = mesh.matrixWorld, v = new THREE.Vector3(); const pts = []; let minA = 1e9;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); const a = v.clone().sub(w).dot(fwd); pts.push([v.clone(), a]); if (a < minA) minA = a; }
    let lo = [1e9, 1e9], hi = [-1e9, -1e9];
    for (const [p, a] of pts) if (a < minA + .012) { const d = p.clone().sub(w), x = d.dot(lat), z = d.dot(nrm); lo = [Math.min(lo[0], x), Math.min(lo[1], z)]; hi = [Math.max(hi[0], x), Math.max(hi[1], z)]; }
    const rL = (hi[0] - lo[0]) / 2 * .97, rN = (hi[1] - lo[1]) / 2 * .97, L = .36;
    const centre = lat.clone().multiplyScalar((lo[0] + hi[0]) / 2).add(nrm.clone().multiplyScalar((lo[1] + hi[1]) / 2)).add(fwd.clone().multiplyScalar(minA + .012));
    const geo = new THREE.CylinderGeometry(1, 1, 1, 48, 16, true), gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const t = .5 - gp.getY(i), sc = 1 + .26 * ss(0, .55, t) - .05 * ss(.75, 1, t);
      gp.setXYZ(i, gp.getX(i) * rL * sc, -t * L, gp.getZ(i) * rN * sc * (1 + .12 * t));
    }
    geo.computeVertexNormals();
    geo.applyMatrix4(new THREE.Matrix4().makeBasis(lat, fwd, nrm).setPosition(centre));
    arm = new THREE.Mesh(geo, armMat); arm.frustumCulled = false;
  }
  root.position.copy(w).negate();
  const pivot = new THREE.Group(); pivot.add(root); if (arm) pivot.add(arm);
  const holder = new THREE.Group(); holder.add(pivot);
  return { holder, pivot, root, G, q0, MB, mesh, mat, arm, tips, joints, len: W('middle-finger-tip').distanceTo(w) };
}
function orient(h, fwdD, nrmD) {
  const f = fwdD.clone().normalize(), n = nrmD.clone().sub(f.clone().multiplyScalar(nrmD.dot(f))).normalize(), l = n.clone().cross(f);
  h.pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(l, f, n).multiply(h.MB.clone().transpose()));
}
const QX = new THREE.Quaternion(), AX = V3(1, 0, 0), QY = new THREE.Quaternion(), AY = V3(0, 1, 0);
const J = { index: [1.3, 1.5, 1], middle: [1.4, 1.6, 1.05], ring: [1.4, 1.6, 1.05], pinky: [1.35, 1.5, 1] };
const SPREAD = { index: -1, middle: -.25, ring: .6, pinky: 1.25 };
function pose(h, c) {
  for (const f of ['index', 'middle', 'ring', 'pinky']) ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal'].forEach((j, i) => {
    const n = `${f}-finger-${j}`, b = h.G(n); b.quaternion.copy(h.q0[n]);
    if (i === 0 && c.spread) b.quaternion.multiply(QY.setFromAxisAngle(AY, c.spread * SPREAD[f] * -.26));
    b.quaternion.multiply(QX.setFromAxisAngle(AX, -c[f] * J[f][i]));
  });
  [['thumb-metacarpal', .4], ['thumb-phalanx-proximal', .7], ['thumb-phalanx-distal', .85]].forEach(([n, k]) => h.G(n).quaternion.copy(h.q0[n]).multiply(QX.setFromAxisAngle(AX, -c.thumb * k)));
}
const tv = new THREE.Vector3();
function pinTip(h, target, f = 'index') { h.holder.updateMatrixWorld(true); h.G(`${f}-finger-tip`).getWorldPosition(tv); h.holder.position.add(target.clone().sub(tv)); h.holder.updateMatrixWorld(true); }
const wristPos = (h, out = new THREE.Vector3()) => h.G('wrist').getWorldPosition(out);
// feed the skeleton into the skin shader (mesh-local space, i.e. what the shader sees as vSkin)
const _inv = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _x = new THREE.Vector3(), _q = new THREE.Quaternion();
function anchor(h, spec, P, D, N, i) {
  const A = h.G(spec.a), Bn = h.G(spec.b);
  A.getWorldPosition(_a); Bn.getWorldPosition(_b);
  const dir = _b.clone().sub(_a).normalize();
  _x.set(1, 0, 0).applyQuaternion(A.getWorldQuaternion(_q));
  const dorsal = dir.clone().cross(_x).multiplyScalar(-spec.s).normalize();
  P[i].copy(spec.b.endsWith('tip') && spec.useTip !== false && P.length === 5 ? _b : _a).applyMatrix4(_inv);
  D[i].copy(dir).transformDirection(_inv); N[i].copy(dorsal).transformDirection(_inv);
}
function updateSkin(h) {
  if (!h.mesh) return;
  h.mesh.updateMatrixWorld(true); _inv.copy(h.mesh.matrixWorld).invert();
  const u = h.mat.userData.u;
  h.tips.forEach((s, i) => anchor(h, s, u.uTip.value, u.uTipD.value, u.uTipN.value, i));
  h.joints.forEach((s, i) => anchor(h, s, u.uJ.value, u.uJD.value, u.uJN.value, i));
}

/* ---------------- section progress ---------------- */
const progress = el => { const r = el.getBoundingClientRect(); const len = r.height - innerHeight; return { p: len > 0 ? clamp(-r.top / len) : (r.top <= 0 ? 1 : 0), vis: r.bottom > 0 && r.top < innerHeight && !el.classList.contains('locked0') }; };
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener('pointermove', e => { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

/* ================= Scene A — the touch ================= */
const secA = document.getElementById('intro');
const A = makeStage(document.getElementById('introGL'), { bloom: .75, radius: .85, threshold: .9 });
const skinA = { tone: 0xeec6b0, sss: 0xff8a66, sssK: .3 };
const matAL = handMat(skinA), matAR = handMat(skinA), armA = handMat({ ...skinA, detail: 0 });
const bgCloudsA = [], wristClouds = { L: [], R: [] };
for (let i = 0; i < (mobile ? 6 : 10); i++) bgCloudsA.push(cloud(A.scene, (Math.random() - .5) * (mobile ? 9 : 22), (Math.random() - .5) * 9, -5 - Math.random() * 6, 5 + Math.random() * 6, .06 + Math.random() * .08, 0xa9c2b3));
for (let i = 0; i < (mobile ? 0 : 4); i++) bgCloudsA.push(cloud(A.scene, (Math.random() - .5) * 16, -4 - Math.random() * .8, 1.5 + Math.random(), 4 + Math.random() * 3, .3, 0xd3e0d7));
// a bank of cloud along each arm, from the wrist outwards, so only hand and fingers ever show
const ARM_N = mobile ? 10 : 13;
for (const side of ['L', 'R']) for (let i = 0; i < ARM_N; i++) {
  const c = cloud(A.scene, 0, 0, 0, 1, .97, 0xeef3ee); if (!c) continue;
  Object.assign(c.userData, { d: i / (ARM_N - 1), o: (Math.random() - .5), zz: .35 + Math.random() * .9, sk: .75 + Math.random() * .5 });
  c.renderOrder = 2; wristClouds[side].push(c);
}
const SA = mobile ? 2.7 : 3.6;
function placeArmClouds(list, h, f, t) {
  const w = wristPos(h), fn = f.clone().normalize(), perp = V3(-fn.y, fn.x, 0);
  for (const c of list) {
    const u = c.userData, along = (.16 + u.d * 1.45) * SA;
    c.position.copy(w).addScaledVector(fn, -along).addScaledVector(perp, u.o * SA * .3).add(V3(Math.sin(t * .2 + u.ph) * .06, Math.cos(t * .17 + u.ph) * .05, u.zz));
    const sc = SA * (.48 + .3 * u.sk) * (1 + u.d * .45); c.scale.set(sc, sc, 1);
  }
}
const sparkA = glowSprite(A.scene);
const lightA = new THREE.PointLight(0xfff2da, 0, 7, 2); A.scene.add(lightA);
let HL = null, HR = null;

const FIST = { thumb: .7, index: .95, middle: .97, ring: .97, pinky: .97 };
const FIN_R = { thumb: .22, index: .02, middle: .3, ring: .42, pinky: .52 };      // the reaching hand: index straight
const FIN_L = { thumb: .3, index: .28, middle: .5, ring: .6, pinky: .68 };        // the receiving hand: soft, limp
const ORDER = ['pinky', 'ring', 'middle', 'thumb', 'index'];
function fingerCurls(p, fin, delay, t, side) {
  const c = {};
  ORDER.forEach((f, i) => {
    const a = .12 + delay + i * .085, k = reduce ? 1 : clamp((p - a) / .14);
    c[f] = lerp(FIST[f], fin[f], k <= 0 ? 0 : eBack(k)) + Math.sin(t * 1.2 + i * 1.7 + side) * .025 * k;
  });
  return c;
}
function updateA(p, t) {
  const touch = GV.touched ? 1 : clamp(GV.touch || 0);
  const ap = ss(.04, .8, p), e = Math.pow(ss(.06, .8, p), 1.35);
  const C = V3(0, mobile ? .55 : .3, 0);
  const dir = mobile ? V3(.52, .85, 0).normalize() : V3(1, -.035, 0).normalize();
  const halfW = (CAMZ - .8 * ap) * tanH * A.camera.aspect;
  let gap = lerp(mobile ? 2.1 : Math.min(4.6, halfW * .78), mobile ? .14 : .17, e); gap = lerp(gap, .012, eOut(touch));
  const breathe = Math.sin(t * .8) * .03 * (1 - touch);
  const tipR = C.clone().add(dir.clone().multiplyScalar(gap + breathe)).add(V3(0, Math.sin(t * .6) * .04, 0));
  const tipL = C.clone().sub(dir.clone().multiplyScalar(gap + breathe)).add(V3(0, Math.sin(t * .6 + 1) * .04 - .02, 0));
  if (HR && HL) {
    const fR = mobile ? V3(-.5, -.86, .06) : V3(-1, .07, .05), fL = mobile ? V3(.5, .86, .06) : V3(1, -.1, .06);
    if (mobile) { orient(HR, fR, V3(.15, -.2, 1)); orient(HL, fL, V3(-.1, .25, 1)); }
    else { orient(HR, fR, V3(0, -.78, .62)); orient(HL, fL, V3(0, -.6, .8)); }
    pose(HR, fingerCurls(p, FIN_R, 0, t, 0)); pose(HL, fingerCurls(p, FIN_L, .05, t, 2));
    pinTip(HR, tipR); pinTip(HL, tipL); updateSkin(HR); updateSkin(HL);
    placeArmClouds(wristClouds.R, HR, fR, t); placeArmClouds(wristClouds.L, HL, fL, t);
  }
  driftClouds(bgCloudsA, t);
  const glow = .12 + ap * .25 + touch * .7;
  sparkA.position.copy(C).add(V3(0, 0, .2)); sparkA.scale.setScalar(.35 + ap * .45 + Math.pow(touch, 2) * 1.3 + Math.sin(t * 9) * .03 * touch);
  sparkA.material.opacity = clamp(.15 + ap * .3 + touch * .45);
  lightA.position.copy(C).add(V3(0, .3, 1)); lightA.intensity = ap * 2 + touch * 10;
  A.bg.material.uniforms.uGlow.value = glow * .35;
  A.camera.position.set(mouse.sx * .3, -mouse.sy * .18 + .1, CAMZ - ap * .8 - touch * .6); A.camera.lookAt(0, .2, 0);
  const pr = C.clone().project(A.camera);
  GV.touchScreen = { x: (pr.x + 1) / 2 * A.w, y: (1 - pr.y) / 2 * A.h };
}

/* ================= Scene B — red room ================= */
const secB = document.getElementById('glass');
const B = makeStage(document.getElementById('glassGL'), { bloom: .5, radius: .75, threshold: .92, a: '#b8101a', b: '#2a0205', c: '#ff5a48' });
B.bg.material.uniforms.uCen.value.set(.58, .6);
B.lights.hemi.color.set(0xff8a78); B.lights.hemi.groundColor.set(0x2a0204); B.lights.hemi.intensity = .7;
B.lights.key.color.set(0xffc8b8); B.lights.key.intensity = 1.25; B.lights.key.position.set(-2.5, 5, 7);
B.lights.rim.color.set(0xff3a2a); B.lights.rim.intensity = 3.4; B.lights.rim.position.set(1.5, 6, -6);
B.lights.fill.color.set(0xff3a2a); B.lights.fill.intensity = 1.1;
// reflections for the glass (and a whisper of them on the skin)
{ const pm = new THREE.PMREMGenerator(B.renderer); B.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); }
const skinB = { tone: 0xe9b29c, sss: 0xff2414, sssK: .7, env: .18 };
const matB = handMat(skinB), armB = handMat({ ...skinB, detail: 0 });
B.bg.scale.set(2.2, 2.2, 1);
const COL = {
  bgA: [new THREE.Color('#b8101a'), new THREE.Color('#2c4a3b')], bgB: [new THREE.Color('#2a0205'), new THREE.Color('#0b1611')], bgC: [new THREE.Color('#ff5a48'), new THREE.Color('#8fb89a')],
  hemi: [new THREE.Color(0xff8a78), new THREE.Color(0xe6efe8)], hemiG: [new THREE.Color(0x2a0204), new THREE.Color(0x13221a)],
  key: [new THREE.Color(0xffc8b8), new THREE.Color(0xffffff)], rim: [new THREE.Color(0xff3a2a), new THREE.Color(0xd8ffe6)], fill: [new THREE.Color(0xff3a2a), new THREE.Color(0xb9d6c3)],
};
// the $1 bill the hand turns out to be printed on — its portrait oval cut out
const BILL_H = mobile ? 8.6 : 10.5, BILL_W = BILL_H * 1216 / 519, OVAL_C = new THREE.Vector2(.5025, .437), OVAL_R = new THREE.Vector2(.1036, .293);
const billTex = new THREE.TextureLoader().load('assets/bill-1.jpg'); billTex.colorSpace = THREE.SRGBColorSpace; billTex.anisotropy = 8;
const billMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uMap: { value: billTex }, uOp: { value: 0 }, uOC: { value: OVAL_C }, uOR: { value: OVAL_R } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D uMap; uniform float uOp; uniform vec2 uOC, uOR;
    void main(){ float r = length((vUv-uOC)/uOR); float hole = smoothstep(.965, 1.0, r); if (hole < .01) discard;
      vec3 c = texture2D(uMap, vUv).rgb; float l = dot(c, vec3(.3,.59,.11));
      c = mix(vec3(l), c, .7) * vec3(.88,.95,.88) * .92;
      c *= 1. - .5*(1. - smoothstep(1., 1.1, r));
      vec2 e = min(vUv, 1.-vUv); c *= .82 + .18*smoothstep(0., .04, min(e.x*2.34, e.y));
      gl_FragColor = vec4(c, uOp*hole); }`,
});
const bill = new THREE.Mesh(new THREE.PlaneGeometry(BILL_W, BILL_H), billMat); bill.renderOrder = 5; bill.visible = false; B.scene.add(bill);
const handCentre = new THREE.Vector3(), camLook = new THREE.Vector3();
// hand-off: grab the finished banknote, pixel for pixel, so the money scene can start from it
function captureHero() {
  bill.updateMatrixWorld();
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => bill.localToWorld(V3(sx * BILL_W / 2, sy * BILL_H / 2, 0)).project(B.camera));
  const xs = pts.map(v => (v.x + 1) / 2 * B.w), ys = pts.map(v => (1 - v.y) / 2 * B.h);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, dpr = B.canvas.width / B.w;
  const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(w * dpr)); cv.height = Math.max(2, Math.round(h * dpr));
  cv.getContext('2d').drawImage(B.canvas, x * dpr, y * dpr, w * dpr, h * dpr, 0, 0, cv.width, cv.height);
  GV.hero = { canvas: cv, rect: { x, y, w, h }, vw: B.w, vh: B.h, stamp: performance.now() };
}
let HB = null;

// white clouds that open the scene
const veilB = [];
for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
  const s = cloud(B.scene, 0, 0, 0, 1, 1, 0xffffff); if (!s) continue;
  s.renderOrder = 10; s.material.depthTest = false;
  s.userData.n = [(i + .5) / 6 * 2 - 1 + (Math.random() - .5) * .2, (j + .5) / 4 * 2 - 1 + (Math.random() - .5) * .2]; s.userData.z = 5.4 + Math.random() * 1.4; s.userData.k = .9 + Math.random() * .5;
  veilB.push(s);
}

// jagged convex outlines and cutting
function hull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
function jagged(w, h, seed) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const pts = [];
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + (r() - .5) * .75, rr = .72 + r() * .4; pts.push([Math.cos(a) * w / 2 * rr, Math.sin(a) * h / 2 * rr]); }
  return hull(pts);
}
function splitPoly(pl, o, d) {
  const A_ = [], B_ = [], side = q => (q[0] - o[0]) * d[1] - (q[1] - o[1]) * d[0];
  for (let i = 0; i < pl.length; i++) { const p = pl[i], q = pl[(i + 1) % pl.length], sp = side(p), sq = side(q);
    if (sp >= 0) A_.push(p); if (sp <= 0) B_.push(p);
    if (sp * sq < 0) { const k = sp / (sp - sq), x = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; A_.push(x); B_.push(x); } }
  return [A_, B_];
}
const area = pl => Math.abs(pl.reduce((s, p, i) => { const q = pl[(i + 1) % pl.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const cen = pl => pl.reduce((s, p) => [s[0] + p[0] / pl.length, s[1] + p[1] / pl.length], [0, 0]);

// real glass: thick, bevelled, refracting what is behind it
const DEPTH = .11, BEV = .035;
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .03, transmission: 1, thickness: .3, ior: 1.45,
  attenuationColor: new THREE.Color(0xfff2ee), attenuationDistance: 6, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.4 });
function chunkText(lines, tag, bw, bh, poly) {
  const W = 1024, H = Math.round(1024 * bh / bw), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const c = cen(poly), minX = Math.min(...poly.map(p => p[0])), minY = Math.min(...poly.map(p => p[1]));
  const cx = (c[0] - minX) / bw * W, cy = H - (c[1] - minY) / bh * H;
  const paint = () => {
    const x = cv.getContext('2d'); x.clearRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = 'rgba(255,255,255,.65)'; x.shadowBlur = 18; x.fillStyle = '#fffaf6';
    const big = W * .1; x.font = `700 ${big * .3}px Nunito, sans-serif`; if ('letterSpacing' in x) x.letterSpacing = '8px';
    x.fillText(tag, cx, cy - big * 1.15);
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    lines.forEach((l, i) => { x.font = `${i ? 'italic ' : ''}500 ${big}px Fraunces, Georgia, serif`; x.fillText(l, cx, cy - big * .2 + i * big * 1.08); });
    tex.needsUpdate = true;
  };
  paint(); document.fonts && Promise.all([document.fonts.load('500 80px Fraunces'), document.fonts.load('700 30px Nunito')]).then(paint).catch(() => {});
  return tex;
}
const CHUNKS = mobile ? [
  { lines: ['Go viral', 'overnight.'], tag: 'PROMISE Nº 01', pos: [-.6, 2.0, 1.4], rot: .2, from: [-5.5, 3.6], w: 2.2, h: 1.45, seed: 11 },
  { lines: ['10× sales,', 'guaranteed.'], tag: 'PROMISE Nº 02', pos: [.65, .05, 1.9], rot: -.16, from: [5.5, .4], w: 2.1, h: 1.4, seed: 23 },
  { lines: ['#1 on Google', 'in 7 days.'], tag: 'PROMISE Nº 03', pos: [-.55, -1.85, 1.3], rot: .12, from: [-5.5, -2.6], w: 2.1, h: 1.4, seed: 37 },
] : [
  { lines: ['Go viral', 'overnight.'], tag: 'PROMISE Nº 01', pos: [-3.0, 1.55, 1.3], rot: .2, from: [-11, 2.8], w: 2.4, h: 1.55, seed: 11 },
  { lines: ['10× sales,', 'guaranteed.'], tag: 'PROMISE Nº 02', pos: [3.15, 1.25, .9], rot: -.16, from: [11, 2.2], w: 2.3, h: 1.5, seed: 23 },
  { lines: ['#1 on Google', 'in 7 days.'], tag: 'PROMISE Nº 03', pos: [-2.6, -1.85, 2.0], rot: -.1, from: [-11, -3], w: 2.2, h: 1.45, seed: 37 },
];
const extrude = shape => { const g = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 3, curveSegments: 1 }); g.translate(0, 0, -DEPTH / 2); return g; };
const chunks = CHUNKS.map((C, ci) => {
  const poly = jagged(C.w, C.h, C.seed);
  const minX = Math.min(...poly.map(p => p[0])), maxX = Math.max(...poly.map(p => p[0])), minY = Math.min(...poly.map(p => p[1])), maxY = Math.max(...poly.map(p => p[1]));
  const bw = maxX - minX, bh = maxY - minY;
  const textMat = new THREE.MeshBasicMaterial({ map: chunkText(C.lines, C.tag, bw, bh, poly), transparent: true, depthWrite: false, opacity: 0 });
  const uvFrom = (geo, ox, oy) => { const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + ox - minX) / bw, (p.getY(i) + oy - minY) / bh); };
  const group = new THREE.Group(); B.scene.add(group);
  // intact chunk
  const whole = new THREE.Group();
  const wShape = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], p[1])));
  const wText = new THREE.ShapeGeometry(wShape); uvFrom(wText, 0, 0);
  const wTextMesh = new THREE.Mesh(wText, textMat); wTextMesh.position.z = DEPTH / 2 + BEV + .004;
  whole.add(new THREE.Mesh(extrude(wShape), glassMat), wTextMesh); group.add(whole);
  // the same chunk pre-cut into pieces radiating from a point of impact
  const imp = [(Math.random() - .5) * bw * .3, (Math.random() - .5) * bh * .3];
  let polys = [poly];
  for (let g = 0; polys.length < (mobile ? 5 : 7) && g < 200; g++) {
    let bi = 0, bs = -1; polys.forEach((pl, i) => { const s = area(pl); if (s > bs) { bs = s; bi = i; } });
    const pl = polys[bi], c = cen(pl), ang = Math.atan2(c[1] - imp[1], c[0] - imp[0]) + (Math.random() < .6 ? 0 : Math.PI / 2) + (Math.random() - .5) * .6;
    const [a, b] = splitPoly(pl, [c[0] + (Math.random() - .5) * .1, c[1] + (Math.random() - .5) * .1], [Math.cos(ang), Math.sin(ang)]);
    if (a.length >= 3 && b.length >= 3 && area(a) > .03 && area(b) > .03) polys.splice(bi, 1, a, b);
  }
  const broken = new THREE.Group(); broken.visible = false; group.add(broken);
  const pieces = polys.map(pl => {
    const c = cen(pl), shape = new THREE.Shape(pl.map(p => new THREE.Vector2(p[0] - c[0], p[1] - c[1])));
    const tg = new THREE.ShapeGeometry(shape); uvFrom(tg, c[0], c[1]);
    const tm = new THREE.Mesh(tg, textMat); tm.position.z = DEPTH / 2 + BEV + .004;
    const g = new THREE.Group(); g.position.set(c[0], c[1], 0); g.add(new THREE.Mesh(extrude(shape), glassMat), tm); broken.add(g);
    const dx = c[0] - imp[0], dy = c[1] - imp[1], dl = Math.hypot(dx, dy) || 1, R = Math.random;
    return { g, base: g.position.clone(), v: V3(dx / dl * (1 + R() * 1.8), dy / dl * (1 + R() * 1.8) + .4, 1 + R() * 3), axis: V3(R() - .5, R() - .5, R() - .5).normalize(), spin: 2 + R() * 5 };
  });
  const flash = glowSprite(B.scene); flash.material.color.set(0xfff0ea);
  return { C, ci, group, whole, broken, textMat, pieces, imp, flash };
});
const qtmp = new THREE.Quaternion();

function updateB(p, t) {
  const k = mobile ? 1 : Math.min(1, Math.max(.85, B.camera.aspect / 1.6));
  const eng = ss(.64, .78, p), toGreen = ss(.66, .8, p), zoomIn = ss(.58, .72, p), pullBack = ss(.76, .97, p);
  // clouds part from the centre outwards
  const part = ss(0, .2, p), hz = z => (CAMZ - z) * tanH;
  for (const s of veilB) {
    const u = s.userData, h = hz(u.z), w = h * B.camera.aspect, push = 1 + part * 1.6;
    s.position.set(u.n[0] * w * push + Math.sin(t * .2 + u.ph) * .05, u.n[1] * h * push + Math.cos(t * .17 + u.ph) * .04, u.z);
    const sc = Math.max(w, h) * .95 * u.k * (1 + part * .4); s.scale.set(sc, sc, 1);
    s.material.opacity = 1 - ss(.08, .22, p); s.visible = s.material.opacity > .01;
  }
  if (HB) {
    // rises, loose fist, one finger up — turns to show the back, then settles three-quarter for its portrait
    const rise = eOut(ss(.04, .3, p));
    const turn = ss(.26, .5, p) * Math.PI - ss(.52, .7, p) * Math.PI * .85;
    const settle = 1 - zoomIn;
    const target = V3((mobile ? .2 : .55) * k + Math.sin(t * .4) * .04 * settle, lerp(-7, mobile ? 2.3 : 2.45, rise) + Math.sin(t * .7) * .04 * settle, -.9);
    const lift = reduce ? 1 : ss(.14, .3, p), loosen = ss(.18, .36, p);
    const c = {
      index: lerp(FIST.index, .03, eBack(lift)),
      middle: lerp(FIST.middle, .66, loosen), ring: lerp(FIST.ring, .74, loosen), pinky: lerp(FIST.pinky, .78, loosen),
      thumb: lerp(FIST.thumb, .3, ss(.22, .38, p)), spread: 0,
    };
    for (const f of ['middle', 'ring', 'pinky']) c[f] += Math.sin(t * 1.1 + f.length) * .015 * settle;
    orient(HB, V3((mobile ? .08 : .14), 1, -.08), V3(-Math.sin(turn) - .2 * Math.cos(turn), .05, Math.cos(turn)));
    pose(HB, c); pinTip(HB, target); updateSkin(HB);
    handCentre.copy(wristPos(HB)).lerp(HB.G('index-finger-tip').getWorldPosition(tv), .5);
  }
  // red room → banknote green; skin → engraving
  for (const m of [matB, armB]) { m.userData.u.uEngrave.value = eng; m.userData.u.uSSSK.value = .7 * (1 - eng); }
  const U = B.bg.material.uniforms; U.uA.value.lerpColors(COL.bgA[0], COL.bgA[1], toGreen); U.uB.value.lerpColors(COL.bgB[0], COL.bgB[1], toGreen); U.uC.value.lerpColors(COL.bgC[0], COL.bgC[1], toGreen);
  const L = B.lights; L.hemi.color.lerpColors(COL.hemi[0], COL.hemi[1], toGreen); L.hemi.groundColor.lerpColors(COL.hemiG[0], COL.hemiG[1], toGreen);
  L.key.color.lerpColors(COL.key[0], COL.key[1], toGreen); L.rim.color.lerpColors(COL.rim[0], COL.rim[1], toGreen); L.fill.color.lerpColors(COL.fill[0], COL.fill[1], toGreen);
  L.rim.intensity = lerp(3.4, 1.6, toGreen); L.fill.intensity = lerp(1.1, .6, toGreen);
  // glass: in from the sides, crack, gone before the zoom
  for (const ch of chunks) {
    const C = ch.C, i = ch.ci;
    const enter = eOut(ss(.12 + i * .04, .36 + i * .04, p)), crack = ss(.44 + i * .02, .5 + i * .02, p), shat = ss(.5 + i * .02, .68, p);
    ch.group.position.set(lerp(C.from[0], C.pos[0] * k, enter) + Math.sin(t * .45 + i) * .06, lerp(C.from[1], C.pos[1], enter) + Math.sin(t * .6 + i * 2) * .08, C.pos[2]);
    ch.group.rotation.set(Math.sin(t * .3 + i) * .14 + .1, Math.sin(t * .4 + i) * .28 + (1 - enter) * (i % 2 ? -.9 : .9) + (i % 2 ? -.25 : .25), C.rot + (1 - enter) * (i % 2 ? 1.3 : -1.3) + Math.sin(t * .5 + i) * .03);
    ch.group.visible = enter > .002 && p < .7;
    const broken = crack > .5; ch.whole.visible = !broken; ch.broken.visible = broken;
    ch.textMat.opacity = enter * (1 - ss(.56, .66, p));
    for (const pc of ch.pieces) {
      const kk = shat * shat;
      pc.g.position.set(pc.base.x + pc.v.x * (kk * 2.2 + crack * .02), pc.base.y + pc.v.y * (kk * 2.2 + crack * .02) - kk * 3.4, pc.v.z * kk * 2);
      pc.g.quaternion.copy(qtmp.setFromAxisAngle(pc.axis, pc.spin * shat));
    }
    const hit = crack * (1 - ss(.52 + i * .02, .6 + i * .02, p));
    ch.group.updateMatrixWorld(); ch.flash.position.copy(ch.group.localToWorld(V3(ch.imp[0], ch.imp[1], .15)));
    ch.flash.scale.setScalar(.3 + hit * 2.2); ch.flash.material.opacity = hit;
  }
  // the reveal: the hand was a banknote portrait all along
  bill.visible = p > .7;
  if (HB && HB.arm) HB.arm.visible = p < .74;
  billMat.uniforms.uOp.value = ss(.7, .76, p);
  bill.position.set(handCentre.x - (OVAL_C.x - .5) * BILL_W, handCentre.y - (OVAL_C.y - .5) * BILL_H, 1);
  const fitW = (BILL_W / 2 * 1.06) / (tanH * B.camera.aspect), fitH = (BILL_H / 2 * 1.12) / tanH;
  const farZ = 1 + Math.max(fitH, Math.min(fitW, fitH * 2.1));
  const baseZ = CAMZ - ss(0, .58, p) * .9, nearZ = 6.6;
  const camZ = lerp(lerp(baseZ, nearZ, eOut(zoomIn)), farZ, pullBack * pullBack * (3 - 2 * pullBack));
  const free = 1 - zoomIn;
  camLook.set(0, .3, 0).lerp(handCentre, zoomIn).lerp(V3(bill.position.x, bill.position.y, 0), ss(.8, .97, p));
  B.camera.position.set(camLook.x * (1 - free) + mouse.sx * .3 * free, camLook.y * (1 - free) + (-mouse.sy * .18 + .1) * free, camZ);
  B.camera.lookAt(camLook);
  U.uCen.value.set(.58 - zoomIn * .08, .6 - zoomIn * .08);
  U.uGlow.value = lerp(.3 + Math.sin(t * .8) * .04 + ss(.44, .52, p) * (1 - ss(.56, .66, p)) * .5, .18, toGreen);
}

/* ---------------- load hands ---------------- */
const loader = new GLTFLoader();
Promise.all(['left', 'right'].map(s => loader.loadAsync(HAND_URL + s + '.glb'))).then(([L, R]) => {
  HL = prepHand(L.scene, matAL, armA); HR = prepHand(R.scene, matAR, armA); HB = prepHand(R.scene, matB, armB);
  const sA = SA, sB = mobile ? 4.0 : 5.3;
  HL.holder.scale.setScalar(sA / HL.len); HR.holder.scale.setScalar(sA / HR.len); HB.holder.scale.setScalar(sB / HB.len);
  A.scene.add(HL.holder, HR.holder); B.scene.add(HB.holder);
  GV.handsReady = true; document.dispatchEvent(new Event('gv:hands'));
}).catch(err => { console.warn('Hand model failed to load', err); GV.handsReady = false; });

/* ---------------- loop ---------------- */
function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000;
  mouse.sx += (mouse.x - mouse.sx) * .06; mouse.sy += (mouse.y - mouse.sy) * .06;
  const a = progress(secA), b = progress(secB);
  GV.introP = a.p;
  if (a.vis) { A.resize(); updateA(a.p, t); A.composer.render(); }
  if (b.vis) { B.resize(); updateB(b.p, t); B.composer.render();
    if (b.p > .985 && (!GV.hero || GV.hero.vw !== B.w || GV.hero.vh !== B.h || now - GV.hero.stamp > 1500)) captureHero(); }
}
requestAnimationFrame(frame);
