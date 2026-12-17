// Renders CrazyGames covers + preview videos with headless Chrome (CDP) and ffmpeg.
// Needs the game served at http://127.0.0.1:8765 (python -m http.server 8765 --directory glowmix).
// Usage: node tools/capture.mjs <outDir> <framesTmpDir>
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] || 'promo');
const TMP = path.resolve(process.argv[3] || 'promo_frames');
const BASE = 'http://127.0.0.1:8765/';
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9333;
const profile = path.join(TMP, 'profile');
fs.mkdirSync(profile, { recursive: true });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });

let ws, id = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
}
async function connect() {
  for (let k = 0; k < 50; k++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
    } catch {}
    await sleep(200);
  }
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
}
async function evaluate(expr) { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result.value; }
async function open(mode, w, h) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${BASE}?promo=${mode}&r=${Date.now()}` });
  for (let k = 0; k < 100; k++) { await sleep(100); if (await evaluate('!!(window.__promo && window.__promo.ready)').catch(() => false)) return; }
  throw new Error('promo page did not load');
}
async function shot(file, format = 'png') {
  const r = await send('Page.captureScreenshot', { format, quality: format === 'jpeg' ? 92 : undefined, captureBeyondViewport: false });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
}

await connect();
await send('Page.enable'); await send('Runtime.enable');

for (const [w, h] of [[1920, 1080], [800, 1200], [800, 800]]) {
  await open('cover', w, h);
  await evaluate('for(let i=0;i<40;i++) __promo.step(1/30)');
  await shot(path.join(OUT, `cover_${w}x${h}.png`));
  console.log('cover', w, h);
}

const FPS = 30, SECS = 18;
for (const [name, w, h] of [['landscape_1920x1080', 1920, 1080], ['portrait_1080x1620', 1080, 1620]]) {
  const dir = path.join(TMP, name);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await open('video', w, h);
  for (let f = 0; f < FPS * SECS; f++) {
    await evaluate(`__promo.step(${1 / FPS})`);
    await shot(path.join(dir, `f${String(f).padStart(4, '0')}.jpg`), 'jpeg');
  }
  const out = path.join(OUT, `video_${name}.mp4`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'slow', '-an', out]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('video', name, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB');
}

ws.close(); chrome.kill();
process.exit(0);
