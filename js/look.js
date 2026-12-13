// 手机朝向 → 视线方向，以及把"挂在某个方向上"的东西投到屏幕上。
// 方向用 yaw/pitch（度）表示：yaw 向左转为正，pitch 抬头为正；开卷那一刻手机朝的方向是 yaw 0。
// 没有陀螺仪（电脑上）时退回拖动看四周。
(function () {
  const D2R = Math.PI / 180;
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qAxis = (x, y, z, ang) => { const s = Math.sin(ang / 2); return [x * s, y * s, z * s, Math.cos(ang / 2)]; };
  const qConj = q => [-q[0], -q[1], -q[2], q[3]];
  const qRot = (q, v) => {
    const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), qConj(q));
    return [p[0], p[1], p[2]];
  };
  const qNorm = q => { const l = Math.hypot(...q) || 1; return q.map(c => c / l); };
  // 和 three.js DeviceOrientationControls 一样的换算
  function fromDevice(alpha, beta, gamma, orient) {
    const x = beta * D2R / 2, y = alpha * D2R / 2, z = -gamma * D2R / 2;
    const c1 = Math.cos(x), c2 = Math.cos(y), c3 = Math.cos(z), s1 = Math.sin(x), s2 = Math.sin(y), s3 = Math.sin(z);
    let q = [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
    q = qMul(q, [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    return qMul(q, qAxis(0, 0, 1, -orient * D2R));
  }
  const fromYawPitch = (yaw, pitch) => qMul(qAxis(0, 1, 0, yaw * D2R), qAxis(1, 0, 0, pitch * D2R));
  const dirOf = (yaw, pitch) => {
    const t = yaw * D2R, p = pitch * D2R;
    return [-Math.sin(t) * Math.cos(p), Math.sin(p), -Math.cos(t) * Math.cos(p)];
  };

  let raw = null;            // 传感器给的朝向
  let cur = [0, 0, 0, 1];    // 平滑后的朝向
  let offset = 0;            // 开卷时朝向的 yaw，扣掉它让正前方是 0
  let mode = 'none';         // sensor | drag
  let dragYaw = 0, dragPitch = 0;
  const VFOV = 64;

  function onOrient(e) {
    if (e.alpha == null) return;
    const orient = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    raw = fromDevice(e.alpha, e.beta, e.gamma, orient);
    if (mode !== 'sensor') mode = 'sensor';
  }
  window.addEventListener('deviceorientation', onOrient);

  // 拖动看四周（电脑、或者手机没有陀螺仪）
  let drag = null;
  window.addEventListener('pointerdown', e => { if (mode === 'drag' && LOOK.dragOn) drag = [e.clientX, e.clientY, dragYaw, dragPitch]; });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    const k = VFOV / innerHeight;
    dragYaw = drag[2] + (e.clientX - drag[0]) * k;
    dragPitch = Math.max(-80, Math.min(80, drag[3] + (e.clientY - drag[1]) * k));
  });
  window.addEventListener('pointerup', () => { drag = null; });

  function target() {
    if (mode === 'sensor' && raw) return qMul(qAxis(0, 1, 0, -offset * D2R), raw);
    return fromYawPitch(dragYaw, dragPitch);
  }
  function rawYaw(q) { const f = qRot(q, [0, 0, -1]); return Math.atan2(-f[0], -f[2]) / D2R; }

  const LOOK = window.LOOK = {
    dragOn: true,
    get mode() { return mode; },
    // 等一会儿陀螺仪；没有就改成拖动
    start() {
      return new Promise(res => {
        const t0 = performance.now();
        const wait = () => {
          if (raw) { mode = 'sensor'; LOOK.recenter(); return res('sensor'); }
          if (performance.now() - t0 > 1200) { mode = 'drag'; return res('drag'); }
          setTimeout(wait, 60);
        };
        wait();
      });
    },
    recenter() { if (raw) offset = rawYaw(raw); dragYaw = 0; cur = target(); },
    // 每帧调一次
    update() {
      const t = target();
      if (cur[0] * t[0] + cur[1] * t[1] + cur[2] * t[2] + cur[3] * t[3] < 0) t.forEach((c, i) => { t[i] = -c; });
      const k = mode === 'sensor' ? 0.4 : 1;
      cur = qNorm(cur.map((c, i) => c + (t[i] - c) * k));
    },
    yaw() { return rawYaw(cur); },
    pitch() { const f = qRot(cur, [0, 0, -1]); return Math.asin(Math.max(-1, Math.min(1, f[1]))) / D2R; },
    // 某个方向和视线的夹角（度）
    angleTo(yaw, pitch) {
      const f = qRot(cur, [0, 0, -1]), d = dirOf(yaw, pitch);
      return Math.acos(Math.max(-1, Math.min(1, f[0] * d[0] + f[1] * d[1] + f[2] * d[2]))) / D2R;
    },
    // 某个方向在视线哪一边：rel 向左为正（度）；pan -1 在左 … 1 在右（和立体声一样）；front 1 正前 … -1 正后
    side(yaw) {
      let a = ((yaw - LOOK.yaw()) % 360 + 540) % 360 - 180;
      return { rel: a, pan: -Math.sin(a * D2R), front: Math.cos(a * D2R) };
    },
    focal() { return (innerHeight / 2) / Math.tan(VFOV / 2 * D2R); },
    // 投到屏幕上：返回 {x, y, s}，s 是近大远小的系数；在身后返回 null
    project(yaw, pitch, dist = 1) {
      const v = qRot(qConj(cur), dirOf(yaw, pitch));
      if (v[2] > -0.15) return null;
      const f = LOOK.focal();
      return { x: innerWidth / 2 + f * v[0] / -v[2], y: innerHeight / 2 - f * v[1] / -v[2], s: f / dist / 1000 };
    },
    // 手机歪着拿时（roll）挂在空中的东西要转多少度才是正的
    roll() { const u = qRot(qConj(cur), [0, 1, 0]); return Math.atan2(u[0], u[1]) / D2R; },
    // 走查用
    set(yaw, pitch) { mode = 'drag'; dragYaw = yaw; dragPitch = pitch; cur = target(); },
  };
})();
