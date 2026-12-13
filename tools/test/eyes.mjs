// 只看「一双眼」线索没被照到、刚照到时的样子
export async function run({ ev, shot, sleep, click }) {
  await sleep(600); await click('#btn-start'); await sleep(2600);
  for (let i = 0; i < 3; i++) { await click('#dialog'); await sleep(300); }
  await ev('LOOK.set(GAME.target, 0)'); await sleep(2000);
  for (let i = 0; i < 2; i++) { await click('#dialog'); await sleep(300); }
  await ev('LOOK.set(GAME.target + 4, 22)'); await sleep(300); await shot('eyes_edge');
  await ev('LOOK.set(GAME.target + 4, 10)'); await sleep(250); await shot('eyes_lit');
}
