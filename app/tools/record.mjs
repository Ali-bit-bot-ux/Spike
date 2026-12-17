// Store preview video recorder (dev tool, not part of the game): drives the running dev
// server in headless Chrome, steps the Phaser loop by hand at 30 fps with the timing bot
// playing, and saves every canvas frame (native pixel size) plus the ball x for a follow-crop.
//   node tools/record.mjs <outDir> <seconds> [query]
// Env: PROBE_BASE (default http://127.0.0.1:5199/), SMOKE_BROWSER.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [outDir, secondsArg, query = 'scene=match&debug=1&bot=1&renderer=canvas&node=c5'] = process.argv.slice(2);
const SECONDS = Number(secondsArg ?? 20);
const FPS = 30;
const BASE = process.env.PROBE_BASE ?? 'http://127.0.0.1:5199/';
const CDP = 9555;
const browserPath = [process.env.SMOKE_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find((p) => existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(outDir, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'spike-rec-'));
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--mute-audio', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
let ws;
try {
  let pages;
  for (let i = 0; i < 80 && !pages; i += 1) {
    try { pages = await fetch(`http://127.0.0.1:${CDP}/json`).then((r) => r.json()); } catch { await sleep(250); }
  }
  ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', m.params.exceptionDetails.exception?.description);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await new Promise((r) => { ws.onopen = r; });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  // A returning player: no tutorial banners in the footage.
  await send('Page.navigate', { url: BASE });
  await sleep(1500);
  await evalJs(`(() => { const s = JSON.parse(localStorage.getItem('spike_save_v1') || '{}'); s.stats = { matches: 5, wins: 3, rallies: 40 }; s.settings = { ...(s.settings || {}), hints: false }; localStorage.setItem('spike_save_v1', JSON.stringify(s)); return 1; })()`);
  await send('Page.navigate', { url: `${BASE}?${query}` });
  for (let i = 0; i < 60; i += 1) {
    if (await evalJs(`window.__spike?.game?.scene?.isActive('Match') === true`)) break;
    await sleep(250);
  }
  // Take the loop over: fixed 1/30 s steps, nothing depends on wall-clock time.
  await evalJs(`(() => { const g = window.__spike.game; g.loop.sleep(); window.__t = performance.now(); const m = g.scene.getScene('Match'); m.hud.hint.setVisible(false); m.bubble.clear(); if (${process.env.REC_NOHUD === '1'}) { window.__hideHud = () => m.cameras.main.ignore(m.children.list.filter((o) => (o.depth >= 40 && o.depth < 62) || o.depth >= 70)); } return 1; })()`);
  const total = SECONDS * FPS;
  const balls = [];
  const BATCH = 15;
  for (let f = 0; f < total; f += BATCH) {
    const batch = await evalJs(`(() => { const g = window.__spike.game; const m = g.scene.getScene('Match'); const out = [];
      for (let i = 0; i < ${BATCH}; i += 1) { window.__t += 1000 / ${FPS}; window.__hideHud?.(); g.step(window.__t, 1000 / ${FPS});
        const cam = m.cameras.main; const b = m.sim.state.ball;
        out.push({ png: g.canvas.toDataURL('image/png'), bx: b.x * 480 / 1280 - cam.scrollX, w: g.scale.width }); }
      return out; })()`);
    batch.forEach((fr, i) => {
      writeFileSync(join(outDir, `f${String(f + i).padStart(5, '0')}.png`), Buffer.from(fr.png.split(',')[1], 'base64'));
      balls.push({ bx: fr.bx, w: fr.w });
    });
    process.stdout.write(`\r${Math.min(f + BATCH, total)}/${total}`);
  }
  writeFileSync(join(outDir, 'balls.json'), JSON.stringify(balls));
  process.stdout.write('\n');
} finally {
  ws?.close();
  browser.kill();
  setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* locked */ } }, 500);
}
