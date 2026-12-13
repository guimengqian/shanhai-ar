// 走到现身，用假 WebXR 跑 AR 那条路：
// INJECT=$PWD/tools/test/mock-xr.js MOBILE=390x844 node tools/cdp.mjs http://localhost:8765/ $PWD/tools/test/xr.mjs /tmp/arx
export async function run({ ev, shot, sleep, click, log }) {
  const tap = async n => { for (let i = 0; i < n; i++) { await click('#dialog'); await sleep(300); } };
  await sleep(800);
  log('标题页提示：', await ev(`document.querySelector('#env-note').textContent`));
  await click('#btn-start'); await sleep(2600); await tap(3);
  await ev('LOOK.set(GAME.target, 0)'); await sleep(2000); await tap(2);
  for (const [dy, dp] of [[28, -30], [-32, -8], [4, 10]]) { await ev(`LOOK.set(GAME.target + ${dy}, ${dp})`); await sleep(1000); }
  await sleep(1200); await tap(2);
  await click('.beast[data-id=paoxiao]'); await sleep(1500); await tap(2);
  await shot('reveal');
  await click('#btn-xr'); await sleep(800);
  log('phase', await ev('GAME.phase'));
  await shot('xr_scan');
  await ev(`document.querySelector('#xr-ui').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}))`);
  await sleep(1200);
  log('tip', await ev(`document.querySelector('#xr-ui .tip').textContent`));
  const b = await ev('JSON.stringify(GAME.xr.beastScreen())');
  log('兽身在屏幕上', b);
  await shot('xr_placed');
  // 先画一个没圈住的小圈，再画一个圈住的
  const draw = (cx, cy, R) => ev(`(()=>{const cv=document.querySelector('#xr-ink');
    const fire=(t,a)=>cv.dispatchEvent(new PointerEvent(t,{clientX:${cx}+Math.cos(a)*${R},clientY:${cy}+Math.sin(a)*${R}*1.3,bubbles:true}));
    fire('pointerdown',0); for(let i=1;i<=40;i++) fire('pointermove',i/40*Math.PI*2.1); fire('pointerup',Math.PI*2.1); return 'ok'})()`);
  const t = JSON.parse(b);
  await draw(t.x + t.r * 2.2, t.y, t.r * 0.5); await sleep(200);
  log('画偏了 →', await ev(`document.querySelector('#xr-ui .tip').textContent`));
  await draw(t.x, t.y, t.r * 0.9); await sleep(150);
  await shot('xr_circle');
  await sleep(800);
  await shot('xr_dissolve');
  await sleep(2000);
  log('phase', await ev('GAME.phase'));
  await shot('end');
}
