// Quick headless probe for iteration (not part of smoke): opens a URL of the running dev
// server in headless Chrome, runs a script of steps from a JSON file and prints results.
//   node tools/probe.mjs <steps.json>
// steps: [{ "open": "?scene=match", "w": 1280, "h": 720 }, { "eval": "expr" }, { "wait": 500 },
//         { "key": "KeyJ", "hold": 80 }, { "shot": "out.png" }]
// Env: PROBE_BASE (default http://127.0.0.1:5199/), SMOKE_BROWSER.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.PROBE_BASE ?? 'http://127.0.0.1:5199/';
const CDP = 9444;
const browserPath = [process.env.SMOKE_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find((p) => existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const profile = mkdtempSync(join(tmpdir(), 'spike-probe-'));
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--mute-audio', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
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
    if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('CONSOLE.ERROR', m.params.args.map((a) => a.value ?? a.description).join(' '));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await new Promise((r) => { ws.onopen = r; });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.exceptionDetails ? `ERR ${r.result.exceptionDetails.exception?.description}` : r.result?.result?.value;
  };
  for (const step of steps) {
    if (step.open !== undefined) {
      await send('Emulation.setDeviceMetricsOverride', { width: step.w ?? 1280, height: step.h ?? 720, deviceScaleFactor: step.dpr ?? 1, mobile: !!step.mobile });
      await send('Page.navigate', { url: BASE + step.open });
      for (let i = 0; i < 60; i += 1) {
        if (await evalJs(`!!window.__spike?.game?.scene?.getScenes(true).some((s) => s.scene.key === ${JSON.stringify(step.scene ?? 'Match')})`)) break;
        await sleep(250);
      }
    }
    if (step.wait) await sleep(step.wait);
    if (step.eval) console.log(JSON.stringify(await evalJs(step.eval)));
    if (step.key) {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: step.key, key: step.key.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: step.key.charCodeAt(3) });
      await sleep(step.hold ?? 80);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code: step.key, key: step.key.replace('Key', '').toLowerCase(), windowsVirtualKeyCode: step.key.charCodeAt(3) });
    }
    if (step.click) {
      const pt = await evalJs(step.click);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
      }
      await sleep(200);
    }
    if (step.tap) {
      const pt = await evalJs(step.tap);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] });
      await sleep(80);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(200);
    }
    if (step.shot) {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(step.shot, Buffer.from(r.result.data, 'base64'));
      console.log('shot', step.shot);
    }
  }
} finally {
  ws?.close();
  browser.kill();
  setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* locked */ } }, 500);
}
