// 声音：婴啼（随朝向左右声道、身后发闷）、配乐、音效。都用原作 assets/audio 里的文件。
(function () {
  let ctx = null, master = null;
  const buf = {};
  const FILES = ['sfx_cry', 'sfx_gong_big', 'sfx_gong_small', 'bgm_tense', 'bgm_end'];
  let cry = null, bgm = null;

  async function load(name) {
    try {
      const r = await fetch('assets/audio/' + name + '.mp3');
      buf[name] = await ctx.decodeAudioData(await r.arrayBuffer());
    } catch (e) { console.warn('音频没加载上', name, e); }
  }

  const SND = window.SND = {
    // 必须在点击里调用（浏览器要求有手势才能出声）
    init() {
      if (ctx) return Promise.resolve();
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.connect(ctx.destination);
      ctx.resume();
      return Promise.all(FILES.map(load));
    },
    sfx(name, vol = 1) {
      if (!ctx || !buf[name]) return;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buf[name]; g.gain.value = vol;
      s.connect(g).connect(master); s.start();
    },
    // 收字卡时的一声轻响
    tick() {
      if (!ctx) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = 'triangle'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.55);
    },
    bgm(name, vol = 0.35) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (bgm) { const old = bgm; old.g.gain.setTargetAtTime(0, t, 0.6); setTimeout(() => old.s.stop(), 3000); bgm = null; }
      if (!name || !buf[name]) return;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buf[name]; s.loop = true;
      g.gain.value = 0; g.gain.setTargetAtTime(vol, t, 0.8);
      s.connect(g).connect(master); s.start();
      bgm = { s, g };
    },
    // 婴啼：开始循环
    cryOn() {
      if (!ctx || !buf.sfx_cry || cry) return;
      const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner(), g = ctx.createGain();
      s.buffer = buf.sfx_cry; s.loop = true;
      lp.type = 'lowpass'; lp.frequency.value = 4000;
      g.gain.value = 0;
      s.connect(lp).connect(pan).connect(g).connect(master); s.start();
      cry = { s, lp, pan, g };
    },
    // panV、front 直接用 LOOK.side 给的
    cryAt(panV, front, vol = 1) {
      if (!cry) return;
      const t = ctx.currentTime, f = Math.max(0, front);
      cry.pan.pan.setTargetAtTime(panV * 0.9, t, 0.05);
      cry.lp.frequency.setTargetAtTime(front > 0 ? 1500 + 14000 * f * f : 700 + 800 * (1 + front), t, 0.08);
      cry.g.gain.setTargetAtTime(vol * (0.25 + 0.75 * f * f), t, 0.08);
    },
    cryOff(fade = 0.4) {
      if (!cry) return;
      const c = cry; cry = null;
      c.g.gain.setTargetAtTime(0, ctx.currentTime, fade);
      setTimeout(() => c.s.stop(), fade * 5000);
    },
  };
})();
