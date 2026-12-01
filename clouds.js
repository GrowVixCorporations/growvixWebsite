// Growvix — cloud transitions for the white moments. Exposes window.GVClouds.
(function () {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.getElementById('clouds'), cx = cv.getContext('2d');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const eOut = x => 1 - Math.pow(1 - x, 3), eIn = x => x * x * x;
  let W = 0, H = 0; const DPR = Math.min(devicePixelRatio || 1, 1.5);

  /* --- procedural puff textures --- */
  function lattice(p, seed) { let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }
  function makePuff(seed) {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x2 = c.getContext('2d'), img = x2.createImageData(S, S), d = img.data;
    const oct = [[4, .5], [8, .28], [16, .14], [32, .08]].map(([p, w], i) => [p, w, lattice(p, seed * 31 + i * 7 + 1)]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let n = 0;
      for (const [p, w, L] of oct) {
        const fx = x / S * p, fy = y / S * p, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), g = (i, j) => L[(j % p) * p + (i % p)];
        n += w * ((g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy);
      }
      const nx = (x / S - .5) * 2, ny = (y / S - .5) * 2;
      let r = Math.hypot(nx, ny * 1.18); if (ny > .3) r += (ny - .3) * 1.1;          // flatter base
      const dens = (1 - r) + (n - .5) * 1.05;
      const a = ss(0, .32, dens) * (1 - ss(.72, .97, Math.max(Math.abs(nx), Math.abs(ny))));
      if (a <= 0) continue;
      const light = clamp(1 - (ny * .5 + .5) * .16 - (1 - n) * .07 + ss(.1, .6, dens) * .05);
      const o = (y * S + x) * 4;
      d[o] = 212 + 43 * light; d[o + 1] = 220 + 35 * light; d[o + 2] = 232 + 23 * light; d[o + 3] = a * 255;
    }
    x2.putImageData(img, 0, 0); return c;
  }
  const tex = []; let ready = false;
  function build() { for (let i = 0; i < 7; i++) tex.push(makePuff(i + 3)); ready = true; layout(); }

  /* --- puff layout --- */
  let puffs = [];
  function layout() {
    W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR;
    if (!ready) return;
    const M = Math.max(W, H), cols = W > H ? 7 : 4, rows = W > H ? 5 : 7; puffs = [];
    let s = 99; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) for (let k = 0; k < 2; k++) {
      const tx = (i + .5 + (r() - .5) * .9) / cols * W * 1.2 - W * .1, ty = (j + .5 + (r() - .5) * .9) / rows * H * 1.2 - H * .1;
      let dx = tx - W / 2, dy = ty - H / 2 + H * .08; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const dn = clamp(dl / (Math.hypot(W, H) / 2));
      puffs.push({ tx, ty, dx, dy, dn, size: M * (.3 + r() * .24) * (k ? .7 : 1), t: tex[(r() * tex.length) | 0], rot: (r() - .5) * .5, ph: r() * 6, delay: (1 - dn) * .38 + r() * .08 });
    }
    puffs.sort((a, b) => b.dn - a.dn);                        // centre puffs drawn last (on top)
  }
  addEventListener('resize', layout);

  /* --- state + render --- */
  let kIn = 0, kOut = 0, tease = 0, active = false, raf = 0;
  function draw(now) {
    raf = 0; const t = now / 1000;
    cx.setTransform(DPR, 0, 0, DPR, 0, 0); cx.clearRect(0, 0, W, H);
    const fill = ss(.62, .98, kIn) * (1 - ss(0, .3, kOut));
    if (fill > 0) { cx.globalAlpha = fill; cx.fillStyle = '#fbfaf5'; cx.fillRect(0, 0, W, H); }
    const D = Math.max(W, H) * .95;
    for (const p of puffs) {
      let pin = kIn > 0 ? eOut(clamp((kIn - p.delay) / .6)) : tease * .72 * Math.pow(p.dn, 1.5);
      if (pin <= 0) continue;
      const pout = eIn(clamp((kOut - (p.dn * .3)) / .7));
      const off = D * (1 - pin) + D * 1.15 * pout;
      const x = p.tx + p.dx * off + Math.sin(t * .5 + p.ph) * 10, y = p.ty + p.dy * off + Math.cos(t * .4 + p.ph) * 6;
      const sc = p.size * (.75 + .25 * pin) * (1 + pout * .7);
      cx.globalAlpha = clamp(pin * 1.6) * (1 - pout * pout);
      cx.save(); cx.translate(x, y); cx.rotate(p.rot); cx.drawImage(p.t, -sc / 2, -sc / 2, sc, sc); cx.restore();
    }
    cx.globalAlpha = 1;
    if (active || tease > 0) raf = requestAnimationFrame(draw);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  function tween(set, ms) {
    return new Promise(res => { const t0 = performance.now(); active = true; kick();
      (function tick(now) { const x = clamp((now - t0) / ms); set(x); if (x < 1) requestAnimationFrame(tick); else res(); })(t0); });
  }
  build();
  window.GVClouds = {
    cover() { if (reduce || !ready) { kIn = 1; kOut = 0; active = true; kick(); return Promise.resolve(); } kOut = 0; return tween(x => kIn = x, 1150); },
    reveal() { const ms = reduce || !ready ? 300 : 1600; return tween(x => kOut = x, ms).then(() => { kIn = 0; kOut = 0; active = false; cx.clearRect(0, 0, cv.width, cv.height); }); },
    tease(v) { const was = tease; tease = active ? 0 : clamp(v); if (tease > 0 || was > 0) kick(); },
    sky(n) { return ready ? tex.slice(0, n).map(c => c.toDataURL()) : []; },
    get ready() { return ready; },
    get textures() { return tex; },
  };
})();
