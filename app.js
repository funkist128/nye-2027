(() => {
  const $ = id => document.getElementById(id);
  const MIDNIGHT = Date.UTC(2026, 11, 31, 16, 0, 0); // 台灣時間 2027-01-01 00:00
  const DAY_START = -390, DAY_END = 60;              // 17:30 到 01:00，以午夜為 0 的分鐘數

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in n ? n[k] = v : n.setAttribute(k, v);
    n.append(...kids.filter(k => k != null));
    return n;
  };
  const minutes = text => { const [h, m] = text.split(':').map(Number); return (h < 12 ? h : h - 24) * 60 + m; };
  const hhmm = min => { const m = ((Math.floor(min) % 1440) + 1440) % 1440; return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  /* ---- 資料整理 ---- */
  const kindOf = a => a.seen ? 'seen' : a.guess ? 'guess' : a.about ? 'about' : 'fixed';
  const TAGS = { fixed: ['官方時間', ''], about: ['時間推估', 'est'], guess: ['順序未證實', 'rum'], seen: ['現場確認', 'ok'] };
  let venues = [], live = null;
  const load = () => window.VENUES.map(base => {
    const v = { ...base, ...live?.venues?.[base.id] };
    const acts = v.acts.map(([t, name, kind]) => ({ about: /^[~?]/.test(t), guess: t[0] === '?', seen: kind === 's', at: minutes(t.replace(/^[~?]/, '')), name, fire: kind === 'f' }));
    acts.forEach((a, i) => a.end = acts[i + 1] ? acts[i + 1].at : minutes(v.end));
    return { ...v, acts, from: acts[0].at, to: minutes(v.end) };
  });
  const when = a => (a.guess ? '可能 ' : a.about ? '約 ' : '') + hhmm(a.at);

  /* ---- 時間：?t=23:59:50 可模擬任一時刻 ---- */
  let shift = 0;
  const fake = new URLSearchParams(location.search).get('t');
  if (/^\d\d:\d\d(:\d\d)?$/.test(fake || '')) shift = MIDNIGHT + minutes(fake.slice(0, 5)) * 6e4 + (+fake.slice(6) || 0) * 1e3 - Date.now();
  const real = () => (Date.now() + shift - MIDNIGHT) / 6e4;
  let preview = null;
  const now = () => preview ?? real();

  /* ---- 動畫開關 ---- */
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const saved = localStorage.getItem('motion');
  let moving = saved ? saved === 'on' : !calm.matches;
  function setMotion(on) {
    moving = on;
    document.documentElement.classList.toggle('still', !on);
    $('motion').textContent = on ? '暫停動畫' : '播放動畫';
    Sky.setMoving(on);
  }
  $('motion').onclick = () => { setMotion(!moving); localStorage.setItem('motion', moving ? 'on' : 'off'); };
  calm.addEventListener('change', () => { if (!localStorage.getItem('motion')) setMotion(!calm.matches); });

  /* ---- 現在台上 ---- */
  function buildStage(v, open) {
    const more = el('div', { className: 'more', id: 'more-' + v.id, hidden: !open });
    v.items = v.acts.map(a => el('li', {}, el('time', {}, when(a)), a.name));
    more.append(
      el('ol', {}, ...v.items),
      v.tv ? el('p', {}, '電視：' + v.tv) : null,
      el('p', { className: 'links' }, ...v.links.map(([n, u]) => el('a', { href: u, target: '_blank', rel: 'noopener' }, n))),
      el('p', {}, v.note + ' ', el('a', { href: v.source[1], target: '_blank', rel: 'noopener' }, '來源：' + v.source[0]))
    );
    const toggle = el('button', { type: 'button', 'aria-expanded': String(open), 'aria-controls': more.id }, '節目表');
    toggle.setAttribute('aria-label', v.name + '節目表');
    toggle.onclick = () => { more.hidden = !more.hidden; toggle.setAttribute('aria-expanded', String(!more.hidden)); };
    v.more = more; v.tagEl = el('i'); v.maybe = el('small', { className: 'maybe' }, '可能是'); v.nameEl = el('strong'); v.nextEl = el('p', { className: 'next' }); v.bar = el('i');
    const watch = el('a', { href: v.links[0][1], target: '_blank', rel: 'noopener' }, '看直播');
    watch.setAttribute('aria-label', '看' + v.name + '直播');
    v.box = el('article', { className: 'stage', id: v.id },
      el('header', {}, el('h3', {}, v.name), el('span', { className: 'where' }, v.place), v.tagEl),
      el('div', { className: 'act' }, el('span', { className: 'eq', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')), v.maybe, v.nameEl),
      el('div', { className: 'prog' }, v.bar), v.nextEl,
      el('div', { className: 'go' }, watch, toggle), more);
    return v.box;
  }

  const until = m => m >= 1440 ? Math.floor(m / 1440) + ' 天後' : m >= 60 ? Math.floor(m / 60) + ' 小時' + (Math.floor(m % 60) ? ' ' + Math.floor(m % 60) + ' 分' : '') + '後' : Math.max(1, Math.ceil(m)) + ' 分鐘後';

  function drawStage(v, t, quiet) {
    const i = t >= v.to ? -2 : v.acts.findLastIndex(a => a.at <= t);
    const cur = v.acts[i], next = v.acts[i + 1];
    if (v.state !== i) {
      const first = v.state === undefined;
      v.state = i;
      v.box.classList.toggle('off', !cur);
      v.box.classList.toggle('over', i === -2);
      v.box.classList.toggle('fire', !!cur?.fire);
      const [label, cls] = TAGS[kindOf(cur || v.acts[0])];
      v.tagEl.textContent = label; v.tagEl.className = 'tag ' + cls; v.tagEl.hidden = i === -2;
      v.maybe.hidden = !cur?.guess;
      v.nameEl.textContent = cur ? cur.name : i === -2 ? (t >= 0 ? '已結束，新年快樂' : '已結束') : '尚未開始';
      v.nextEl.replaceChildren();
      if (i === -1) v.nextEl.append((t < -1440 ? '12/31 ' : '') + hhmm(v.from) + ' 開場 ', el('b', {}, v.acts[0].name));
      else if (next) v.nextEl.append('接著 ' + when(next) + ' ', el('b', {}, next.name));
      else if (cur) v.nextEl.append('最後一組，' + hhmm(v.to) + ' 結束');
      v.items.forEach((li, n) => { li.className = n === i ? 'on' : i === -2 || n < i ? 'past' : ''; });
      v.blocks.forEach((b, n) => b.classList.toggle('on', n === i));
      if (!first && moving && cur) {
        v.nameEl.animate([{ opacity: 0, transform: 'translateY(16px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,1.3,.4,1)' });
        if (!quiet) { const r = v.nameEl.getBoundingClientRect(); Sky.pop(r.left + r.width / 2, r.top + r.height / 2); }
      }
    }
    if (cur) v.bar.style.transform = `scaleX(${Math.min(1, (t - cur.at) / (cur.end - cur.at)).toFixed(3)})`;
  }

  /* ---- 馬上登場 ---- */
  let soonKey = '';
  function drawSoon(t) {
    let list = venues.flatMap(v => v.acts.filter(a => a.at > t).map(a => ({ v, a }))).sort((x, y) => x.a.at - y.a.at);
    list = list.slice(0, 8);
    $('soonBox').hidden = !list.length;
    $('soonTitle').textContent = list[0]?.a.at - t > 60 ? '最先登場' : '馬上登場';
    const key = Math.floor(t) + '|' + list.map(x => x.v.id + x.a.at).join();
    if (key === soonKey) return;
    soonKey = key;
    $('soon').replaceChildren(...list.map(({ v, a }) => {
      const b = el('button', { type: 'button' }, el('b', {}, a.name), el('span', {}, v.name + ' ' + when(a) + '，', el('em', {}, until(a.at - t))));
      b.onclick = () => v.box.scrollIntoView({ behavior: moving ? 'smooth' : 'auto', block: 'start' });
      return el('li', {}, b);
    }));
  }

  /* ---- 整晚節目 ---- */
  const PX = 4, COL = 82, line = el('div', { className: 'epg-now' });
  function buildEpg() {
    const inner = el('div', { className: 'epg-in' }), hours = el('div', { className: 'epg-hours' });
    inner.style.width = COL + (DAY_END - DAY_START) * PX + 'px';
    for (let m = -360; m < DAY_END; m += 30) { const s = el('span', {}, hhmm(m)); s.style.left = (m - DAY_START) * PX + 'px'; hours.append(s); }
    inner.append(hours);
    for (const v of venues) {
      const row = el('div', { className: 'epg-row' }, el('b', {}, v.name));
      v.blocks = v.acts.map(a => {
        const from = Math.max(a.at, DAY_START), to = Math.min(a.end, DAY_END);
        const b = el('span', { className: a.fire ? 'f' : '', title: when(a) + ' ' + a.name }, el('u', {}, a.fire ? '煙火' : a.name));
        if (a.fire && /^跨年倒數$/.test(a.name)) b.firstChild.textContent = '倒數';
        b.style.left = (from - DAY_START) * PX + 'px';
        b.style.width = Math.max(0, (to - from) * PX - 2) + 'px';
        if (to <= from) b.hidden = true;
        if (a.fire && to - from < 5) b.firstChild.textContent = '';
        if (!a.fire && (to - from) * PX < 56) b.classList.add('slim');
        return b;
      });
      row.append(...v.blocks); inner.append(row);
    }
    hours.style.marginLeft = '0'; inner.append(line); $('epg').replaceChildren(inner);
  }
  function drawLine(t) {
    line.hidden = t < DAY_START || t > DAY_END;
    line.style.left = COL + (t - DAY_START) * PX + 'px';
  }
  const centre = t => { $('epg').scrollLeft = Math.max(0, (Math.min(Math.max(t, DAY_START), DAY_END) - DAY_START) * PX - ($('epg').clientWidth - COL) * .35); };

  /* ---- 找歌手 ---- */
  const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s·]/g, '');
  let all = [];
  const index = () => venues.flatMap(v => v.acts.filter(a => !a.fire).map(a => ({ v, a, key: norm(a.name) })));
  const DOUBLE = ['八三夭', '5566', '理想混蛋', '孫淑媚', 'TRASH', '蕭煌奇', '鼓鼓', '蕭秉治', 'U:NUS', 'Ozone', '彭佳慧', '陳華', 'ARKis', '冰球樂團', '公館青少年', 'Saturnday', '香蕉哥哥', 'BK'];
  function find(q) {
    const k = norm(q);
    for (const c of $('chips').children) c.setAttribute('aria-pressed', String(!!k && norm(c.textContent) === k));
    if (!k) return $('found').replaceChildren();
    const hits = all.filter(x => x.key.includes(k)).sort((a, b) => a.a.at - b.a.at);
    $('found').replaceChildren(...(hits.length ? hits.map(({ v, a }) =>
      el('li', {}, el('time', {}, when(a)), el('div', {}, a.name, el('small', {}, v.name + (a.guess ? '，順序未證實' : ''))),
        el('a', { href: v.links[0][1], target: '_blank', rel: 'noopener' }, '看直播'))) : [el('li', {}, '這 12 場節目表裡沒有「' + q + '」')]));
  }
  $('chips').append(...DOUBLE.map(d => { const b = el('button', { type: 'button', 'aria-pressed': 'false' }, d); b.onclick = () => { const off = b.getAttribute('aria-pressed') === 'true'; $('q').value = off ? '' : d; find($('q').value); }; return b; }));
  $('q').oninput = () => find($('q').value.trim());

  /* ---- 每秒更新 ---- */
  function tick(quiet) {
    const r = real(), t = now(), left = Math.ceil(-r * 60);
    let big, label;
    if (left > 10) {
      const h = Math.floor(left / 3600), p = n => String(n).padStart(2, '0');
      big = [p(h), p(Math.floor(left / 60) % 60), p(left % 60)].join(':'); label = '距離 2027 年';
    } else if (left > 0) { big = String(left); label = '一起倒數'; }
    else { big = '2027'; label = '新年快樂'; }
    Sky.show(big); Sky.setFinale(r >= 0 && r < 10);
    if ($('count').textContent !== big) $('count').textContent = big;
    if ($('countLabel').textContent !== label) $('countLabel').textContent = label;
    $('clock').textContent = hhmm(t);
    $('clockLabel').textContent = preview == null ? '現在' : '預覽時間';
    if (preview == null) $('scrub').value = t;
    $('scrub').setAttribute('aria-valuetext', hhmm(t));
    const title = preview != null ? hhmm(preview) + ' 的台上' : t < venues.reduce((m, v) => Math.min(m, v.from), 0) ? '12 場跨年演唱會' : '現在台上';
    if ($('nowTitle').textContent !== title) $('nowTitle').textContent = title;
    for (const v of venues) drawStage(v, t, quiet);
    drawSoon(t); drawLine(t);
  }
  $('scrub').oninput = e => { preview = +e.target.value; $('back').hidden = false; $('bar').classList.add('preview'); tick(true); centre(preview); };
  $('back').onclick = () => { preview = null; $('back').hidden = true; $('bar').classList.remove('preview'); tick(true); centre(real()); $('scrub').focus({ preventScroll: true }); };

  $('share').onclick = async () => {
    const data = { title: document.title, url: location.origin + location.pathname };
    try { if (navigator.share) return await navigator.share(data); await navigator.clipboard.writeText(data.url); $('share').textContent = '已複製連結'; }
    catch (e) { if (e.name !== 'AbortError') $('share').textContent = data.url; }
  };

  /* ---- 現場更正：live.json 有新版就重畫，開著的頁面不用重新整理 ---- */
  function build() {
    const open = new Set(venues.filter(v => !v.more.hidden).map(v => v.id));
    venues = load();
    $('board').replaceChildren(...venues.map(v => buildStage(v, open.has(v.id))));
    buildEpg(); all = index(); soonKey = '';
    if ($('q').value.trim()) find($('q').value.trim());
    $('checked').textContent = live?.at || window.CHECKED_AT;
    $('liveAt').hidden = !live?.at;
    $('liveAt').textContent = live?.at ? '最近一次核對直播畫面：' + live.at : '';
  }
  async function pull() {
    try {
      const r = await fetch('live.json?' + Math.floor(Date.now() / 6e4), { cache: 'no-store' });
      if (!r.ok) return;
      const next = await r.json();
      if (!next.at || next.at === live?.at) return;
      const old = live;
      live = next;
      try { build(); tick(true); } catch (e) { live = old; build(); tick(true); }
    } catch { /* 抓不到就沿用目前的節目表 */ }
  }
  build();

  Sky.init().then(() => { setMotion(moving); tick(true); });
  tick(true); centre(real()); pull();
  setInterval(() => { if (!document.hidden) pull(); }, 6e4);
  setInterval(() => { if (!document.hidden) tick(false); }, 250);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(true); pull(); } });
})();
