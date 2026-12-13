// 用 Chrome DevTools 协议驱动无头浏览器，自动走查游戏并截图（从正篇 tools/cdp.mjs 拷来，加了假摄像头）。
// 用法: node tools/cdp.mjs <url> <步骤脚本.mjs> <截图输出目录>
// 步骤脚本导出 async function run({ ev, shot, sleep, click }) {...}
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const CH = homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const [url, stepsFile, outDir = '/tmp/bz'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
// REC=<目录>：边走查边录屏。画面帧写进 <目录>/frames，声音事件（配音/音效/配乐的起止和音量）记进 audio.json，
// 之后用 tools/rec_mix.py 按时间把声音混回去、合成带声音的 mp4（无头浏览器本身是静音的）
const REC = process.env.REC;
const AUDIO_LOG_JS = `(()=>{
  const L = window.__alog = { src: [], el: [] };
  const abUrl = new WeakMap(), bufUrl = new WeakMap();
  const oAB = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = function () { const u = this.url; return oAB.call(this).then(ab => { abUrl.set(ab, u); return ab; }); };
  const oDec = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (ab, ...r) { const u = abUrl.get(ab); return oDec.call(this, ab, ...r).then(b => { if (u) bufUrl.set(b, u); return b; }); };
  let sid = 0;
  const oStart = AudioBufferSourceNode.prototype.start, oStop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (when = 0, off = 0) {
    const u = bufUrl.get(this.buffer);
    if (u) { this.__id = ++sid; L.src.push({ id: this.__id, u, t: Date.now() / 1000 + Math.max(0, when - this.context.currentTime), off }); }
    return oStart.apply(this, arguments);
  };
  AudioBufferSourceNode.prototype.stop = function (when = 0) {
    if (this.__id) L.src.push({ id: this.__id, stop: Date.now() / 1000 + Math.max(0, when - this.context.currentTime) });
    return oStop.apply(this, arguments);
  };
  const els = new Set(), oPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { els.add(this); return oPlay.apply(this, arguments); };
  setInterval(() => { const t = Date.now() / 1000; els.forEach(e => { if (!e.paused && !e.muted && e.src && !e.src.startsWith('data:')) L.el.push([t, e.src, +e.currentTime.toFixed(3), +e.volume.toFixed(3)]); }); }, 100);
})();`;
const frames = [], marks = [];

const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(CH, ['--headless', ...(REC || process.env.GPU ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []), `--remote-debugging-port=${port}`, '--window-size=1600,900', '--hide-scrollbars',
  ...(process.env.BZ_PROXY ? ['--proxy-server=' + process.env.BZ_PROXY] : []), '--allow-file-access-from-files', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=/tmp/bz-profile-' + port, 'about:blank'], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
const logs = [];

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch (e) { /* 浏览器还没起来 */ }
    await sleep(200);
  }
  throw new Error('无法连接浏览器');
}
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}

try {
  ws = new WebSocket(await connect());
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', m => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
    } else if (msg.method === 'Page.screencastFrame') {
      const f = `${REC}/frames/${String(frames.length).padStart(6, '0')}.jpg`;
      writeFileSync(f, Buffer.from(msg.params.data, 'base64'));
      frames.push([msg.params.metadata.timestamp, f]);
      send('Page.screencastFrameAck', { sessionId: msg.params.sessionId }).catch(() => { });
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      logs.push(`[console.${msg.params.type}] ` + msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push('[EXCEPTION] ' + (d.exception?.description || d.text) + ` @${d.lineNumber}:${d.columnNumber}`);
    } else if (msg.method === 'Log.entryAdded') {
      logs.push(`[log.${msg.params.entry.level}] ${msg.params.entry.text} ${msg.params.entry.url || ''}`);
    }
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  // MOBILE=844x390 模拟手机（触屏、移动端视口）
  if (process.env.MOBILE) {
    const [w, h] = process.env.MOBILE.split('x').map(Number);
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true, screenWidth: w, screenHeight: h });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
  } else await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  if (REC) { mkdirSync(REC + '/frames', { recursive: true }); await send('Page.addScriptToEvaluateOnNewDocument', { source: AUDIO_LOG_JS }); }
  // INJECT=<文件>：页面脚本之前先跑它（比如 tools/test/mock-xr.js）
  if (process.env.INJECT) await send('Page.addScriptToEvaluateOnNewDocument', { source: (await import('node:fs')).readFileSync(process.env.INJECT, 'utf8') });
  await send('Page.navigate', { url });
  await sleep(1500);
  if (REC) { await send('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 3 }); marks.push([Date.now() / 1000, '开始']); }

  // 看门狗：一次求值超过 EVTIMEOUT（默认 120 秒）还没回来，就报出是哪一句卡住了（页面冻住时也能看出来）
  const EVT = +(process.env.EVTIMEOUT || 120000);
  const ev = async expr => {
    let tm;
    const r = await Promise.race([
      send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }),
      new Promise((_, rej) => { tm = setTimeout(() => rej(new Error('求值超时（页面可能卡死）：' + expr.replace(/\s+/g, ' ').slice(0, 160))), EVT); }),
    ]).finally(() => clearTimeout(tm));
    if (r.exceptionDetails) throw new Error('evaluate 出错: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  let n = 0;
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const f = `${outDir}/${String(++n).padStart(2, '0')}_${name}.png`;
    writeFileSync(f, Buffer.from(r.data, 'base64'));
    console.log('截图', f);
  };
  const click = async sel => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'NOTFOUND ${sel}'; e.click(); return 'ok'})()`);
  const steps = await import(stepsFile);
  const mark = label => { marks.push([Date.now() / 1000, label]); console.log('▶', label); };
  await steps.run({ ev, shot, sleep, click, mark, log: (...a) => console.log(...a) });
  if (REC) {
    await send('Page.stopScreencast');
    const al = await ev('JSON.stringify(window.__alog||{})');
    writeFileSync(REC + '/audio.json', al);
    writeFileSync(REC + '/frames.json', JSON.stringify(frames));
    writeFileSync(REC + '/marks.json', JSON.stringify(marks));
    console.log('录到帧数', frames.length, '时长', frames.length ? (frames.at(-1)[0] - frames[0][0]).toFixed(1) + 's' : '-', '首帧时间差', frames.length ? (frames[0][0] - marks[0][0]).toFixed(2) : '-');
  }
} catch (e) {
  console.log('走查失败:', e.message);
} finally {
  console.log('---- 浏览器日志 ----');
  logs.forEach(l => console.log(l));
  ws && ws.close();
  proc.kill();
}
