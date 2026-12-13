// 全流程走查：MOBILE=390x844 node tools/cdp.mjs http://localhost:8765/ $PWD/tools/test/flow.mjs /tmp/ar
export async function run({ ev, shot, sleep, click, log }) {
  const tapDialog = async n => { for (let i = 0; i < n; i++) { await click('#dialog'); await sleep(350); } };
  await sleep(800);
  await shot('title');
  await click('#btn-start');
  await sleep(2800);
  await shot('intro');
  await tapDialog(3);
  log('phase', await ev('GAME.phase'), 'target', await ev('GAME.target'));
  await ev('LOOK.set(GAME.target - 80, 0)'); await sleep(600);
  await shot('listen_off');
  await ev('LOOK.set(GAME.target + 3, 0)'); await sleep(2200);
  await shot('listen_locked');
  await tapDialog(2);
  log('phase', await ev('GAME.phase'));
  await ev('LOOK.set(GAME.target + 15, -15)'); await sleep(500);
  await shot('lamp_dark');
  const clues = [[28, -30], [-32, -8], [4, 10]];
  for (const [dy, dp] of clues) {
    await ev(`LOOK.set(GAME.target + ${dy}, ${dp})`); await sleep(1100);
    await shot('lamp_' + dy);
  }
  log('found', await ev('JSON.stringify(GAME.found)'));
  await sleep(1200);
  await tapDialog(2);
  await shot('judge');
  await click('.beast[data-id=jiuweihu]'); await sleep(500);
  await shot('judge_wrong');
  await click('.beast[data-id=paoxiao]'); await sleep(1500);
  await tapDialog(2);
  await shot('reveal');
  await click('#btn-xr'); await sleep(1400);
  await shot('flat');
  // 绕着兽画一个圈
  const r = await ev(`(()=>{const b=document.querySelector('.beast-flat').getBoundingClientRect();
    const cx=b.left+b.width/2, cy=b.top+b.height/2, R=Math.max(b.width,b.height)*0.6, cv=document.querySelector('#ink');
    const fire=(t,a)=>cv.dispatchEvent(new PointerEvent(t,{clientX:cx+Math.cos(a)*R,clientY:cy+Math.sin(a)*R,bubbles:true}));
    fire('pointerdown',0); for(let i=1;i<=40;i++) fire('pointermove',i/40*Math.PI*2*1.05); fire('pointerup',Math.PI*2*1.05);
    return [cx,cy,R].map(Math.round).join(',')})()`);
  log('circle', r);
  await sleep(700); await shot('capture');
  await sleep(2200);
  log('phase', await ev('GAME.phase'));
  await shot('end');
}
