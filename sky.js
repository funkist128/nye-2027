/* 夜空：無人機排字的倒數、煙火、天際線。平時每秒重排一次，午夜排成 2027。 */
(() => {
  const TAU = Math.PI * 2;
  const COLORS = ['#ffc857', '#ff7a66', '#ff9ccb', '#86f0c5', '#fff1c9', '#8fd8ff'];
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.random() * list.length | 0];

  function fit(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  /* 一組煙火，可畫在任一張畫布上 */
  class Fireworks {
    constructor(limit) { this.limit = limit; this.rockets = []; this.sparks = []; }
    get busy() { return this.rockets.length + this.sparks.length > 0; }
    launch(x, fromY, toY, color = pick(COLORS)) {
      this.rockets.push({ x, y: fromY, fromY, toY, t: 0, life: rand(.75, 1.1), drift: rand(-14, 14), color });
    }
    burst(x, y, size, color = pick(COLORS), count = 60) {
      const kind = Math.random();
      const second = pick(COLORS);
      count = Math.min(count, this.limit - this.sparks.length);
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU + rand(-.05, .05);
        const v = kind < .35 ? size * rand(.9, 1.02) : size * Math.sqrt(Math.random());
        this.sparks.push({
          x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          t: 0, life: rand(1.1, kind > .75 ? 2.8 : 2.1), color: i % 3 ? color : second, w: rand(1.5, 2.8)
        });
      }
    }
    step(dt) {
      this.rockets = this.rockets.filter(r => {
        r.t += dt / r.life;
        const e = 1 - (1 - Math.min(r.t, 1)) ** 2;
        r.py = r.y; r.y = r.fromY + (r.toY - r.fromY) * e; r.x += r.drift * dt;
        if (r.t < 1) return true;
        this.burst(r.x, r.y, rand(150, 270), r.color, 90);
        return false;
      });
      const drag = Math.exp(-1.7 * dt);
      this.sparks = this.sparks.filter(s => {
        s.t += dt; s.px = s.x; s.py = s.y;
        s.vx *= drag; s.vy = s.vy * drag + 42 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        return s.t < s.life;
      });
    }
    draw(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const r of this.rockets) {
        ctx.globalAlpha = .9; ctx.strokeStyle = r.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(r.x, r.y + Math.min(26, (r.fromY - r.y) * .3)); ctx.lineTo(r.x, r.y); ctx.stroke();
      }
      for (const s of this.sparks) {
        const k = 1 - s.t / s.life;
        ctx.globalAlpha = Math.min(1, k * 1.5, .08 + s.t * 3.2); ctx.strokeStyle = s.color; ctx.lineWidth = s.w * (.5 + k * .5);
        ctx.beginPath(); ctx.moveTo(s.x - s.vx * .06, s.y - s.vy * .06); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
      ctx.restore();
    }
  }

  const sky = document.getElementById('sky'), fxCanvas = document.getElementById('fx');
  let S, F, land, sprites, drones = [], glyphs = new Map(), shown = '', shownOnce = false, wheel = 0;
  const near = new Fireworks(700), over = new Fireworks(900);
  let moving = false, visible = true, finale = false, raf = 0, last = 0, nextLaunch = 1.2, nextOver = 0, dirtyOver = false;

  function sprite(color, r) {
    const c = document.createElement('canvas'); c.width = c.height = r * 2;
    const g = c.getContext('2d'), grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, '#fff'); grad.addColorStop(.22, color); grad.addColorStop(.4, color + '66'); grad.addColorStop(1, color + '00');
    g.fillStyle = grad; g.fillRect(0, 0, r * 2, r * 2);
    return c;
  }

  /* 把一個字取樣成點 */
  function points(ch) {
    if (glyphs.has(ch)) return glyphs.get(ch);
    const size = 100, c = document.createElement('canvas'); c.width = 130; c.height = 120;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = `600 ${size}px Unbounded, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const narrow = ch === ':' ? 1 : Math.min(1, 92 / g.measureText(ch).width);
    g.setTransform(narrow, 0, 0, 1, 65, 0); g.fillText(ch, 0, 96);
    const px = g.getImageData(0, 0, 130, 120).data, out = [], gap = 8.6;
    for (let y = 18; y < 104; y += gap) for (let x = 65 - gap * 7; x < 128; x += gap)
      if (px[((y | 0) * 130 + (x | 0)) * 4 + 3] > 120) out.push([(x - 65) / size, (y - 60) / size]);
    glyphs.set(ch, out);
    return out;
  }

  function targets(text) {
    const compact = text.length > 4;
    const wide = [...text].reduce((n, c) => n + (c === ':' ? .42 : 1), 0);
    const cell = Math.min((S.w - 28) / wide, compact ? 128 : 170, S.h * (compact ? .26 : .36));
    let x = S.w / 2 - wide * cell / 2;
    const y = S.h * .43, list = [];
    for (const ch of text) {
      const w = (ch === ':' ? .42 : 1) * cell;
      for (const [px, py] of points(ch)) list.push([x + w / 2 + px * cell, y + py * cell, cell]);
      x += w;
    }
    return list;
  }

  /* 字變了：每台無人機飛到新的位置，同一個字的點不動 */
  function show(text, jump) {
    if (text === shown && !jump) return;
    shown = text;
    const goal = targets(text);
    while (drones.length < goal.length) {
      const from = shownOnce && drones.length ? pick(drones) : { x: rand(0, S.w), y: S.h * rand(.8, 1) };
      drones.push({ x: from.x, y: from.y, c: Math.random() < .16 ? 1 : 0, p: rand(0, TAU) });
    }
    shownOnce = true;
    const free = new Set(goal.keys()), idle = [];
    for (const d of drones) {
      let hit = -1;
      if (d.goal != null) for (const i of [d.goal]) if (free.has(i) && goal[i] && Math.abs(goal[i][0] - d.tx) + Math.abs(goal[i][1] - d.ty) < 2) hit = i;
      if (hit < 0) idle.push(d); else free.delete(hit);
    }
    const rest = [...free];
    /* 先就近配對，移動才會短而好看 */
    for (const i of rest) {
      let best = -1, dist = 1e9;
      for (let k = 0; k < idle.length; k++) {
        const dx = idle[k].x - goal[i][0], dy = idle[k].y - goal[i][1], q = dx * dx + dy * dy;
        if (q < dist) { dist = q; best = k; }
      }
      const d = idle.splice(best, 1)[0];
      d.goal = i; d.tx = goal[i][0]; d.ty = goal[i][1]; d.on = 1; d.off = 0; d.s = goal[i][2];
    }
    for (const d of idle) { d.goal = null; d.on = 0; }
    for (const d of drones) if (d.goal != null) { d.tx = goal[d.goal][0]; d.ty = goal[d.goal][1]; d.s = goal[d.goal][2]; }
    if (jump) for (const d of drones) if (d.on) { d.x = d.tx; d.y = d.ty; }
    drones = drones.filter(d => d.on || drones.length < 700);
  }

  function buildLand() {
    const c = document.createElement('canvas'), dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = S.w * dpr; c.height = S.h * dpr;
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const base = S.h, u = Math.min(S.w, 900) / 375;
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    /* 遠山 */
    for (const [amp, lift, color] of [[34, 104, '#154049'], [24, 74, '#0f313b']]) {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, base);
      for (let x = 0; x <= S.w + 6; x += 6) g.lineTo(x, base - lift - amp * (Math.sin(x / 61 + lift) * .6 + Math.sin(x / 23 + lift * 2) * .25));
      g.lineTo(S.w, base); g.fill();
    }
    const windows = (x, y, w, h, chance) => {
      for (let yy = y + 5; yy < base - 4; yy += 7) for (let xx = x + 4; xx < x + w - 4; xx += 6)
        if (rnd() < chance) { g.fillStyle = rnd() < .8 ? '#ffd98a' : '#ff9f7a'; g.globalAlpha = .35 + rnd() * .6; g.fillRect(xx, yy, 2.2, 3); }
      g.globalAlpha = 1;
    };
    const tower = S.w * .77, wheelX = S.w * .17;
    for (let x = -6; x < S.w;) {
      const w = 16 + rnd() * 24; let h = 24 + rnd() * 48;
      if (Math.abs(x + w / 2 - wheelX) < 48) h = 14 + rnd() * 8;
      if (Math.abs(x + w / 2 - tower) < 26) h = 26;
      g.fillStyle = '#071c26'; g.fillRect(x, base - h, w + .6, h); windows(x, base - h, w, h, .34);
      x += w;
    }
    /* 台北 101 */
    const th = Math.min(S.h * .36, 205), seg = th * .068, tw = 26 * Math.min(1.3, u);
    g.fillStyle = '#051720';
    g.beginPath(); g.moveTo(tower - tw * .78, base); g.lineTo(tower - tw * .52, base - th * .25); g.lineTo(tower + tw * .52, base - th * .25); g.lineTo(tower + tw * .78, base); g.fill();
    for (let i = 0; i < 8; i++) {
      const y = base - th * .25 - seg * i;
      g.fillStyle = '#051720'; g.beginPath(); g.moveTo(tower - tw * .4, y); g.lineTo(tower - tw * .56, y - seg); g.lineTo(tower + tw * .56, y - seg); g.lineTo(tower + tw * .4, y); g.fill();
      g.fillStyle = i % 2 ? '#86f0c5' : '#ffc857'; g.globalAlpha = .85; g.fillRect(tower - tw * .5, y - seg + 1, tw, 1.5); g.globalAlpha = 1;
    }
    const top = base - th * .25 - seg * 8;
    g.fillStyle = '#051720'; g.fillRect(tower - tw * .3, top - th * .06, tw * .6, th * .06); g.fillRect(tower - tw * .15, top - th * .1, tw * .3, th * .05);
    g.fillRect(tower - 1.2, top - th * .22, 2.4, th * .14);
    land = { c, wheelX, wheelY: base - 60, wheelR: 40, towerTop: top - th * .22, towerX: tower };
  }

  function drawWheel(ctx) {
    const { wheelX: x, wheelY: y, wheelR: r } = land;
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = '#051720'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-17, 60); ctx.lineTo(0, 0); ctx.lineTo(17, 60); ctx.stroke();
    ctx.rotate(wheel); ctx.lineWidth = 1; ctx.strokeStyle = '#4f7f86';
    ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.stroke();
    ctx.strokeStyle = '#ffc857'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ctx.fillStyle = COLORS[i % 4]; ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 3, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  function paint(time) {
    const { ctx, w, h } = S;
    ctx.clearRect(0, 0, w, h);
    near.draw(ctx);
    ctx.drawImage(land.c, 0, 0, w, h);
    drawWheel(ctx);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const d of drones) {
      const r = Math.max(3.4, (d.s || 40) * .085) * (d.on ? 1 : .8);
      const bob = moving ? Math.sin(time * 1.6 + d.p) * .5 : 0;
      ctx.globalAlpha = d.on ? 1 : Math.max(0, .45 * (1 - (d.off || 0) / 1.1));
      ctx.drawImage(sprites[finale ? (d.p * 3 | 0) % 4 : d.c], d.x - r, d.y - r + bob, r * 2, r * 2);
    }
    ctx.restore();
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
    if (visible) {
      wheel += dt * .12;
      nextLaunch -= dt;
      if (nextLaunch < 0) {
        near.launch(rand(S.w * .06, S.w * .94), S.h - 40, rand(S.h * .1, S.h * .46));
        nextLaunch = finale ? rand(.25, .6) : rand(1.6, 3.6);
      }
      near.step(dt);
      const pull = 1 - Math.exp(-dt * 9);
      drones = drones.filter(d => {
        if (d.on) { d.x += (d.tx - d.x) * pull; d.y += (d.ty - d.y) * pull; return true; }
        d.y -= dt * 70; d.x += Math.cos(d.p) * dt * 60; d.off = (d.off || 0) + dt; return d.off < 1.2;
      });
      paint(now / 1000);
    }
    if (finale) {
      nextOver -= dt;
      if (nextOver < 0) { over.launch(rand(F.w * .05, F.w * .95), F.h, rand(F.h * .12, F.h * .6)); nextOver = rand(.5, 1.1); }
    }
    if (over.busy || dirtyOver) {
      over.step(dt); F.ctx.clearRect(0, 0, F.w, F.h); over.draw(F.ctx); dirtyOver = over.busy;
    }
    schedule();
  }
  function schedule() {
    if (!raf && moving && !document.hidden && (visible || finale || over.busy || dirtyOver)) raf = requestAnimationFrame(frame);
  }

  function layout() {
    S = fit(sky); F = fit(fxCanvas); buildLand();
    const t = shown; shown = ''; if (t) show(t, true);
    paint(0);
  }

  window.Sky = {
    async init() {
      sprites = ['#ffe2a0', '#86f0c5', '#ff9ccb', '#8fd8ff'].map(c => sprite(c, 24));
      try { await document.fonts.load('600 100px Unbounded', '0123456789:'); } catch { /* 沒有字型就用系統字 */ }
      layout();
      let w = innerWidth, timer;
      addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (innerWidth !== w || sky.clientHeight !== S.h || innerHeight !== F.h) { w = innerWidth; layout(); } }, 150); });
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }).observe(sky);
      document.addEventListener('visibilitychange', () => { last = performance.now(); schedule(); });
      sky.addEventListener('pointerdown', e => {
        if (!moving) return;
        const r = sky.getBoundingClientRect();
        near.launch(e.clientX - r.left, S.h - 40, e.clientY - r.top);
      });
    },
    show(text) { if (S) { show(text, !moving); if (!moving) { drones = drones.filter(d => d.on); paint(0); } } },
    setMoving(on) {
      moving = on; last = performance.now();
      if (!on && S) { near.rockets = []; near.sparks = []; over.rockets = []; over.sparks = []; dirtyOver = false; F.ctx.clearRect(0, 0, F.w, F.h); const t = shown; shown = ''; if (t) { show(t, true); drones = drones.filter(d => d.on); } paint(0); }
      schedule();
    },
    setFinale(on) { if (finale !== on) { finale = on; nextLaunch = 0; if (!moving && S) paint(0); schedule(); } },
    pop(x, y) { if (moving && F && y > 0 && y < F.h) { over.burst(x, y, 90, undefined, 34); dirtyOver = true; schedule(); } }
  };
})();
