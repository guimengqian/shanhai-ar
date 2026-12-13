// 流程：开卷 → 循声 → 烛照 → 辨名 → 现身（WebXR 或陀螺仪）→ 收妖 → 辨妖录一页
(function () {
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const D2R = Math.PI / 180;
  const degPx = deg => 2 * LOOK.focal() * Math.tan(deg / 2 * D2R);
  const show = (el, on = true) => el.classList.toggle('hidden', !on);
  const G = window.GAME = { phase: 'title', target: 0, found: [] };

  // ───── 白泽说话 ─────
  function say(lines) {
    const dlg = $('#dialog'), text = dlg.querySelector('.text');
    return new Promise(res => {
      let i = 0;
      const next = () => {
        if (i >= lines.length) { show(dlg, false); dlg.onclick = null; return res(); }
        text.textContent = lines[i++];
        text.classList.remove('in'); void text.offsetWidth; text.classList.add('in');
      };
      dlg.onclick = next;
      show(dlg); next();
    });
  }
  function hud(title, tip) {
    show($('#hud'), !!title);
    $('#hud-title').textContent = title || '';
    $('#hud-tip').textContent = tip || '';
  }
  let toastT = 0;
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg; show(t);
    clearTimeout(toastT); toastT = setTimeout(() => show(t, false), ms);
  }

  // ───── 摄像头 ─────
  let stream = null;
  async function camOn() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      $('#cam').srcObject = stream;
      await $('#cam').play().catch(() => { });
      show($('#nocam'), false);
      return true;
    } catch (e) {
      console.warn('摄像头没打开', e);
      show($('#nocam'));
      return false;
    }
  }
  function camOff() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; }

  // ───── 每帧 ─────
  let tick = null;
  (function loop() {
    LOOK.update();
    tick && tick();
    requestAnimationFrame(loop);
  })();

  // 把东西挂到某个方向上；返回它在屏幕上的位置
  function hang(el, yaw, pitch, sizeDeg) {
    const p = LOOK.project(yaw, pitch);
    if (!p) { el.style.visibility = 'hidden'; return null; }
    const w = degPx(sizeDeg);
    el.style.visibility = 'visible';
    el.style.width = w + 'px';
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) rotate(${LOOK.roll()}deg)`;
    return p;
  }

  // ───── 开卷 ─────
  $('#btn-start').onclick = async () => {
    const b = $('#btn-start');
    b.disabled = true; b.textContent = '展卷中…';
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch (e) { }
    try { await screen.orientation?.lock?.('portrait'); } catch (e) { }
    if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
      try { await DeviceOrientationEvent.requestPermission(); } catch (e) { }
    }
    const [cam] = await Promise.all([camOn(), SND.init()]);
    const mode = await LOOK.start();
    show($('#title'), false);
    if (!cam) toast('没打开摄像头，先在纸上玩。允许摄像头后刷新，就能在你的房间里找', 4200);
    else if (mode === 'drag') toast('没检测到陀螺仪：用手指拖动画面来转身', 4200);
    SND.bgm('bgm_tense', 0.18);
    await say([
      '执笔的，醒醒。',
      '《山海辨妖录》又洇开了一页——有只兽从纸里钻了出来，就藏在你这间屋里。',
      '它不肯现形。你先别看，听——',
    ]);
    listen();
  };

  // ───── 循声 ─────
  function listen() {
    G.phase = 'listen';
    // 哭声在身后偏左或偏右，非得转过身去
    G.target = (100 + Math.random() * 60) * (Math.random() < 0.5 ? 1 : -1);
    if (LOOK.mode === 'drag') G.target = (Math.random() < 0.5 ? 1 : -1) * (60 + Math.random() * 40);
    hud('循声', '慢慢转身，找到哭声最响、最清楚的方向');
    SND.cryOn();
    const aim = $('#aim'), prog = aim.querySelector('.prog');
    const L = $('#ripple-l'), R = $('#ripple-r'), B = $('#ripple-b');
    let hold = 0, last = performance.now(), born = last;
    show(aim);
    tick = () => {
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      const s = LOOK.side(G.target);
      SND.cryAt(s.pan, s.front);
      const a = Math.abs(s.rel);
      // 没戴耳机也能玩：屏幕边上的声纹
      L.style.opacity = s.rel > 20 && a < 135 ? Math.min(1, (a - 20) / 60) : 0;
      R.style.opacity = s.rel < -20 && a < 135 ? Math.min(1, (a - 20) / 60) : 0;
      B.style.opacity = a >= 135 ? 1 : 0;
      if (now - born > 9000 && a > 60) $('#hud-tip').textContent = a >= 135 ? '声音在你身后，转过身去' : (s.rel > 0 ? '声音在左边' : '声音在右边');
      hold = a < 18 ? hold + dt : Math.max(0, hold - dt * 2);
      prog.style.strokeDashoffset = 276.5 * (1 - Math.min(1, hold / 1.4));
      aim.classList.toggle('near', a < 18);
      if (hold >= 1.4) {
        tick = null;
        [L, R, B].forEach(e => { e.style.opacity = 0; });
        show(aim, false);
        SND.cryAt(0, 1, 0.5);
        SND.sfx('sfx_gong_small', 0.6);
        listened();
      }
    };
  }
  async function listened() {
    hud('', '');
    await say([
      '哭声像个婴孩……可《山海经》里，叫声如婴儿的兽，不止一只。',
      '点上灯，往那边照照。它总会留下些什么。',
    ]);
    lamp();
  }

  // ───── 烛照 ─────
  const CLUES = [
    { id: 'hair', key: '白毛', note: '卷曲，像羊毛', dy: 28, dp: -30, size: 20, html: '<img src="assets/obj/whitehair.svg" alt="">' },
    { id: 'claw', key: '爪印', note: '五指分明，像人手', dy: -32, dp: -8, size: 17, html: '<img src="assets/obj/rubbing.svg" alt="">' },
    { id: 'eyes', key: '一双眼', note: '不在脸上，长得很低', dy: 4, dp: 10, size: 24, html: '<div class="crop"><img src="assets/beast/paoxiao.png" alt=""></div>' },
  ];
  function lamp() {
    G.phase = 'lamp';
    hud('烛照', '移动手机，用灯光照亮四周，找出它留下的三样东西');
    const world = $('#world'), dark = $('#dark'), dc = dark.getContext('2d');
    world.innerHTML = '';
    CLUES.forEach(c => {
      c.el = document.createElement('div');
      c.el.className = 'clue ' + c.id;
      c.el.innerHTML = c.html;
      world.appendChild(c.el);
      c.hold = 0; c.got = false;
    });
    show(dark);
    let last = performance.now(), idle = last;
    tick = () => {
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      const s = LOOK.side(G.target);
      SND.cryAt(s.pan, s.front, 0.35);
      const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (dark.width !== W * dpr) { dark.width = W * dpr; dark.height = H * dpr; }
      const R = Math.min(W, H) * 0.3 * (0.97 + 0.03 * Math.sin(now / 90) * Math.sin(now / 37));
      dc.setTransform(dpr, 0, 0, dpr, 0, 0);
      dc.globalCompositeOperation = 'source-over';
      dc.clearRect(0, 0, W, H);
      dc.fillStyle = 'rgba(6,4,3,0.95)';
      dc.fillRect(0, 0, W, H);
      dc.globalCompositeOperation = 'destination-out';
      const g = dc.createRadialGradient(W / 2, H / 2, R * 0.15, W / 2, H / 2, R);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.65, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      dc.fillStyle = g; dc.beginPath(); dc.arc(W / 2, H / 2, R, 0, Math.PI * 2); dc.fill();
      dc.globalCompositeOperation = 'source-over';
      const w = dc.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R);
      w.addColorStop(0, 'rgba(255,190,110,.16)'); w.addColorStop(1, 'rgba(255,150,60,0)');
      dc.fillStyle = w; dc.beginPath(); dc.arc(W / 2, H / 2, R, 0, Math.PI * 2); dc.fill();

      CLUES.forEach(c => {
        const p = hang(c.el, G.target + c.dy, c.dp, c.size);
        if (c.got || !p) return;
        const d = Math.hypot(p.x - W / 2, p.y - H / 2);
        c.hold = d < R * 0.45 ? c.hold + dt : Math.max(0, c.hold - dt);
        c.el.classList.toggle('lit', d < R * 0.45);
        if (c.hold > 0.6) { c.got = true; idle = now; collect(c); }
      });
      // 半天找不到，提示方向
      const left = CLUES.filter(c => !c.got);
      if (left.length && now - idle > 11000) {
        const c = left[0], rel = ((G.target + c.dy - LOOK.yaw()) % 360 + 540) % 360 - 180, dp = c.dp - LOOK.pitch();
        const h = Math.abs(rel) < 15 ? '' : rel > 0 ? '往左' : '往右';
        const v = Math.abs(dp) < 12 ? '' : dp > 0 ? '往上' : (c.dp < -20 ? '低头看看地上' : '往下');
        $('#hud-tip').textContent = (h || v) ? `试试${h}${h && v ? '、' : ''}${v}照照` : '就在灯下附近，稳住手机';
      }
    };
  }
  function collect(c) {
    SND.tick();
    c.el.classList.add('got');
    G.found.push(c.id);
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<b>${c.key}</b><span>${c.note}</span>`;
    $('#cards').appendChild(card);
    toast(`收下字卡「${c.key}」`);
    const left = CLUES.filter(x => !x.got).length;
    $('#hud-tip').textContent = left ? `还差 ${left} 样` : '都找到了';
    if (!left) { tick = null; setTimeout(lamped, 900); }
  }
  async function lamped() {
    show($('#dark'), false);
    $('#world').innerHTML = '';
    hud('', '');
    await say([
      '卷曲的白毛，像人手的爪印，还有一双……不长在脸上的眼睛。',
      '翻开残卷，对一对经文。它叫什么？',
    ]);
    judge();
  }

  // ───── 辨名 ─────
  const BEASTS = [
    { id: 'jiuweihu', name: '九尾狐', from: '南山经', jing: '其状如狐而九尾，其音如婴儿，能食人。', why: '经上说它「其状如狐」。你捡到的是卷曲的羊毛，不是狐毛。' },
    { id: 'paoxiao', name: '狍鸮', from: '北山经', jing: '其状如羊身人面，其目在腋下，虎齿人爪，其音如婴儿，是食人。', right: true },
    { id: 'gudiao', name: '蛊雕', from: '南山经', jing: '其状如雕而有角，其音如婴儿之音，是食人。', why: '蛊雕「其状如雕」，是鸟。鸟留不下人手一样的爪印。' },
    { id: 'yayu', name: '窫窳', from: '北山经', jing: '其状如牛，而赤身、人面、马足，其音如婴儿，是食人。', why: '窫窳「赤身、马足」：身上是红的，不会掉白毛；马蹄也留不下爪印。' },
  ];
  function judge() {
    G.phase = 'judge';
    show($('#toast'), false);
    const page = $('#judge');
    page.querySelector('.got').innerHTML = $('#cards').innerHTML;
    show($('#cards'), false);
    let ink = 3;
    const inkEl = page.querySelector('.ink b');
    const drawInk = () => { inkEl.textContent = '●'.repeat(ink) + '○'.repeat(3 - ink); };
    drawInk();
    const list = page.querySelector('.list');
    list.innerHTML = '';
    BEASTS.forEach(b => {
      const el = document.createElement('button');
      el.className = 'beast';
      el.dataset.id = b.id;
      el.innerHTML = `<img src="assets/beast/${b.id}.png" alt=""><div><b>${b.name}</b><p>${b.jing}<small>《山海经·${b.from}》</small></p><em></em></div>`;
      el.onclick = async () => {
        if (G.phase !== 'judge' || el.classList.contains('no')) return;
        if (!b.right) {
          el.classList.add('no');
          el.querySelector('em').textContent = b.why;
          ink = Math.max(0, ink - 1); drawInk();
          if (!ink) list.querySelector('[data-id=paoxiao]').classList.add('hint');
          return;
        }
        G.phase = 'named';
        el.classList.add('yes');
        SND.sfx('sfx_gong_small', 0.8);
        await sleep(1100);
        show(page, false);
        await say([
          '「其状如羊身人面，其目在腋下，虎齿人爪。」——是狍鸮。',
          '叫对了名字，它就藏不住了。用白泽笔绕着它画一个圈，把它收回书里。',
        ]);
        reveal();
      };
      list.appendChild(el);
    });
    show(page);
  }

  // ───── 现身 ─────
  let xrOK = false;
  XR.supported().then(v => {
    xrOK = v;
    $('#env-note').textContent = v ? '这台手机支持 AR：最后它会站到你家地上' : '';
  });
  const beastImg = new Image();
  beastImg.src = 'assets/beast/paoxiao.png';

  function reveal() {
    G.phase = 'reveal';
    $('#reveal-how').textContent = xrOK
      ? '把手机对着地面慢慢晃一晃，等地上出现金色圆圈，点一下屏幕，它就会站在那里。'
      : '你的手机暂时不支持网页 AR，它会出现在你刚才听到哭声的方向。';
    $('#btn-xr').textContent = xrOK ? '让它现身（AR）' : '让它现身';
    show($('#btn-flat'), xrOK);
    show($('#reveal'));
  }
  $('#btn-xr').onclick = () => { show($('#reveal'), false); xrOK ? revealXR() : revealFlat(); };
  $('#btn-flat').onclick = () => { show($('#reveal'), false); revealFlat(); };

  async function revealXR() {
    G.phase = 'xr';
    const ui = $('#xr-ui'), tip = ui.querySelector('.tip');
    SND.cryOff();
    camOff();
    show(ui);
    tip.textContent = '对着地面慢慢晃动手机，出现金色圆圈后点一下屏幕';
    let ctl;
    try {
      ctl = await XR.start({
        img: beastImg, height: 0.95, overlay: ui,
        onPlaced() {
          SND.cryOn(); SND.cryAt(0, 1, 0.8);
          tip.textContent = '用手指绕着它画一个圈';
          circle($('#xr-ink'), () => ctl.beastScreen(), () => {
            tip.textContent = '收！';
            SND.cryOff(0.8); SND.sfx('sfx_gong_big', 0.9);
            ctl.capture();
          }, t => { tip.textContent = t; });
        },
        onEnd(captured) {
          show(ui, false); circleOff();
          if (captured) return finish();
          SND.cryOff();
          camOn(); reveal();
        },
      });
    } catch (e) {
      console.warn('AR 没打开', e);
      show(ui, false);
      await camOn();
      toast('AR 没能打开，改用普通模式');
      return revealFlat();
    }
    G.xr = ctl;
    // 点屏幕放置（dom-overlay 下点击不一定触发 select）
    ui.onpointerup = () => { if (!ctl.placed()) ctl.place(); };
    $('#xr-exit').onclick = e => { e.stopPropagation(); ctl.end(); };
  }

  function revealFlat() {
    G.phase = 'flat';
    hud('现身', '用手指绕着它画一个圈');
    LOOK.dragOn = false;
    const yaw = LOOK.mode === 'drag' ? LOOK.yaw() : G.target, pitch = -6;
    const el = document.createElement('div');
    el.className = 'beast-flat';
    el.innerHTML = '<img src="assets/beast/paoxiao.png" alt="狍鸮"><i></i>';
    $('#world').appendChild(el);
    SND.cryOn();
    let pos = null;
    tick = () => {
      const s = LOOK.side(yaw);
      SND.cryAt(s.pan, s.front, 0.8);
      pos = hang(el, yaw, pitch, 24);
      if (!pos && Math.abs(s.rel) > 30) $('#hud-tip').textContent = s.rel > 0 ? '它在你左边' : '它在你右边';
    };
    circle($('#ink'), () => pos && { x: pos.x, y: pos.y, r: el.offsetHeight / 2 }, () => {
      tick = null; circleOff();
      SND.cryOff(0.8); SND.sfx('sfx_gong_big', 0.9);
      hud('', '');
      el.classList.add('cap');
      setTimeout(finish, 1900);
    }, t => { $('#hud-tip').textContent = t; });
  }

  // ───── 画圈（白泽笔）─────
  let circleCleanup = null;
  function circleOff() { circleCleanup && circleCleanup(); circleCleanup = null; }
  function circle(cv, getTarget, onDone, onTip) {
    circleOff();
    const c = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    cv.style.pointerEvents = 'auto';
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    let pts = null, fade = 0;
    const paint = (alpha = 1) => {
      c.clearRect(0, 0, innerWidth, innerHeight);
      if (!pts || pts.length < 2) return;
      c.lineCap = c.lineJoin = 'round';
      c.shadowColor = 'rgba(244,215,122,.9)'; c.shadowBlur = 16;
      c.strokeStyle = `rgba(250,240,215,${alpha})`;
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) { c.lineWidth = 4 + 5 * Math.sin(Math.min(1, i / 20) * Math.PI / 2); c.lineTo(pts[i][0], pts[i][1]); }
      c.stroke();
    };
    const down = e => { e.preventDefault(); cancelAnimationFrame(fade); pts = [[e.clientX, e.clientY]]; paint(); };
    const move = e => { if (!pts) return; pts.push([e.clientX, e.clientY]); paint(); };
    const up = () => {
      if (!pts) return;
      const p = pts, t = getTarget();
      let ok = false;
      if (t && p.length > 8) {
        // 绕着兽身中心转过的角度
        let sum = 0;
        for (let i = 1; i < p.length; i++) {
          const a0 = Math.atan2(p[i - 1][1] - t.y, p[i - 1][0] - t.x), a1 = Math.atan2(p[i][1] - t.y, p[i][0] - t.x);
          let d = a1 - a0; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
          sum += d;
        }
        const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
        const big = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
        ok = Math.abs(sum) > Math.PI * 1.6 && big > t.r * 0.7;
        if (!ok) onTip(Math.abs(sum) > Math.PI * 1.6 ? '圈得再大一点，把它整个圈住' : '要绕着它画一整圈');
      }
      let a = 1;
      const f = () => { a -= 0.04; paint(a); if (a > 0) fade = requestAnimationFrame(f); else pts = null; };
      if (ok) { onDone(); setTimeout(() => { fade = requestAnimationFrame(f); }, 300); } else fade = requestAnimationFrame(f);
    };
    // AR 里别让画圈的手指触发"放置"
    const noSelect = e => e.preventDefault();
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('beforexrselect', noSelect);
    circleCleanup = () => {
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      cv.removeEventListener('beforexrselect', noSelect);
      cv.style.pointerEvents = 'none';
    };
  }

  // ───── 收进书里 ─────
  function finish() {
    G.phase = 'end';
    hud('', '');
    LOOK.dragOn = true;
    const now = new Date();
    const zhi = '子丑寅卯辰巳午未申酉戌亥'[Math.floor(((now.getHours() + 1) % 24) / 2)];
    $('#end .leaf-where').textContent = `收于：你的房间 · ${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${zhi}时`;
    SND.bgm('bgm_end', 0.35);
    show($('#end'));
  }
  $('#btn-again').onclick = () => location.reload();
})();
