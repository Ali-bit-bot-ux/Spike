// Phase 1.8 smoke suite: boots `vite preview` + headless Chrome/Edge over CDP and
// checks match, controls, save, ads and i18n. Run after `npm run build`:
//   node tools/smoke.mjs            (exit code 1 on any FAIL)
// Env: SMOKE_BROWSER=<path to chrome/edge>, SMOKE_PORT (default 5299), SMOKE_CDP (9333).
//   node tools/smoke.mjs perf   (visible window, default WebGL renderer: FPS at 1280x720 and 844x390)
const PERF = process.argv.includes('perf');
// SMOKE_SHOTS=<dir> saves PNG screenshots of key screens for visual review.
const SHOTS = process.env.SMOKE_SHOTS;
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SMOKE_PORT ?? 5299);
const CDP = Number(process.env.SMOKE_CDP ?? 9333);
const BASE = `http://127.0.0.1:${PORT}/`;
const BROWSERS = [
  process.env.SMOKE_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}\n`);
};

const waitHttp = async (url, timeout) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // Server not up yet.
    }
    await sleep(250);
  }
  return false;
};

const startProcesses = async () => {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('dist missing: run npm run build first');
  const browserPath = BROWSERS.find((path) => existsSync(path));
  if (!browserPath) throw new Error('no Chrome/Edge found; set SMOKE_BROWSER');
  const vite = spawn(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview',
    '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const profile = mkdtempSync(join(tmpdir(), 'spike-smoke-'));
  const browser = spawn(browserPath, [...(PERF ? [] : ['--headless=new']), `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
  if (!(await waitHttp(BASE, 20000))) throw new Error('vite preview did not start');
  if (!(await waitHttp(`http://127.0.0.1:${CDP}/json/version`, 20000))) throw new Error('browser CDP did not start');
  const stop = () => {
    vite.kill();
    browser.kill();
    setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* profile still locked */ } }, 500);
  };
  return { stop };
};

const connect = async () => {
  const pages = await fetch(`http://127.0.0.1:${CDP}/json`).then((r) => r.json());
  const page = pages.find((p) => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push('console.error');
    if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
      errors.push(`${message.params.response.status} ${message.params.response.url}`);
    }
    if (message.method === 'Network.requestWillBeSent') {
      const url = message.params.request.url;
      if (!url.startsWith(BASE) && !url.startsWith('data:') && !url.startsWith('blob:')) errors.push(`external ${url}`);
    }
  };
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    ws.send(JSON.stringify({ id: requestId, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  return { ws, send, errors };
};

const run = async ({ send, errors }) => {
  const evalJs = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) return undefined;
    return result.result?.value;
  };
  const viewport = (width, height, touch = false) => send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: touch,
  });
  const active = () => evalJs('window.__spike?.game?.scene?.getScenes(true).map((s) => s.scene.key).join(",") ?? ""');
  const waitFor = async (expression, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await evalJs(expression)) return true;
      await sleep(150);
    }
    return false;
  };
  const open = async (query, scene) => {
    await send('Page.navigate', { url: `${BASE}?renderer=canvas&qa=1${query ? `&${query}` : ''}` });
    await sleep(300);
    return waitFor(`window.__spike?.game?.scene?.isActive(${JSON.stringify(scene)}) === true`, 20000);
  };
  // Clicks the centre of a visible text label (buttons are labelled Text over a Zone).
  const clickLabel = async (sceneKey, label) => {
    const point = await evalJs(`(() => {
      const scene = window.__spike.game.scene.getScene(${JSON.stringify(sceneKey)});
      const texts = scene.children.list.filter((o) => (o.type === 'Text' || o.type === 'BitmapText') && o.visible && o.text === ${JSON.stringify(label)});
      const top = texts.sort((a, b) => b.depth - a.depth)[0];
      if (!top) return null;
      const r = scene.game.canvas.getBoundingClientRect();
      const cam = scene.cameras.main;
      return { x: r.x + (top.x - cam.scrollX) * r.width / scene.scale.width, y: r.y + (top.y - cam.scrollY) * r.height / scene.scale.height };
    })()`);
    if (!point) return false;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    }
    await sleep(250);
    return true;
  };
  const key = async (code, keyName, vk, holdMs = 80) => {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: keyName, windowsVirtualKeyCode: vk });
    await sleep(holdMs);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk });
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const match = (expr) => evalJs(`(() => { const m = window.__spike.game.scene.getScene('Match'); return ${expr}; })()`);
  const waitRally = () => waitFor(`window.__spike.game.scene.getScene('Match').sim.state.phase === 'rally'`, 8000);

  // --- boot / title ---
  await viewport(1280, 720);
  await open('', 'Title');
  await evalJs('localStorage.clear()');
  const t0 = Date.now();
  check('boot: title interactive', await open('', 'Title'), `${Date.now() - t0} ms`);
  check('save: fresh save created', await evalJs(`JSON.parse(localStorage.getItem('spike_save_v1')).schemaVersion === 1`));
  check('title: PLAY -> Match in 1 click', (await clickLabel('Title', 'PLAY')) && (await waitFor(`window.__spike.game.scene.isActive('Match')`, 5000)));

  // --- controls: keyboard ---
  // A rally can end mid-test (the serve reset moves players): retry a few times.
  let x0; let x1; let x2;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await waitRally();
    x0 = await match('m.sim.state.teams.left[m.sim.state.active.left].x');
    await key('KeyD', 'd', 68, 400);
    x1 = await match('m.sim.state.teams.left[m.sim.state.active.left].x');
    await key('KeyA', 'a', 65, 400);
    x2 = await match('m.sim.state.teams.left[m.sim.state.active.left].x');
    if (x1 > x0 + 20 && x2 < x1 - 20) break;
  }
  check('controls: keyboard D/A moves player', x1 > x0 + 20 && x2 < x1 - 20, `x ${x0?.toFixed(0)} -> ${x1?.toFixed(0)} -> ${x2?.toFixed(0)}`);
  await waitRally();
  await key('KeyW', 'w', 87, 60);
  await sleep(120);
  check('controls: keyboard W jumps', await match('m.sim.state.teams.left.some((p) => !p.onGround)'));
  await key('Escape', 'Escape', 27);
  check('pause: Esc pauses', await match('m.paused === true && !!m.pauseModal'));
  await key('Escape', 'Escape', 27);
  check('pause: Esc resumes', await match('m.paused === false && !m.pauseModal'));

  // --- abilities (Phase 2.1, sim only since the pivot) ---
  const ability = await evalJs('window.__spike.selfTest()');
  check('content: heroes/abilities valid', ability?.content.length === 0, ability?.content.slice(0, 3).join('; '));
  for (const item of ability?.checks ?? []) check(`ability ${item.ability}${item.hero !== '-' ? ` (${item.hero})` : ''}`, item.ok, item.detail);
  check('sim: 240 s AI self-test finite, max 2 touches', ability?.selfTest.ok, JSON.stringify(ability?.selfTest.score));

  // --- R1 pixel core ---
  check('pixel: match canvas 480x270, pixelated', await match(`m.scale.width === 480 && m.scale.height === 270 && m.game.canvas.style.imageRendering === 'pixelated'`));
  const bot = await evalJs(`(() => { const r = window.__spike.botRun(240, 7); const r2 = window.__spike.botRun(400, 8, 10); return { r, r2 }; })()`);
  const perfect = bot?.r.timing.spike.PERFECT ?? 0;
  check('R1 core: timing bot receive -> partner set -> PERFECT spike', perfect >= 5 && bot.r.sets >= 5 && bot.r.score.left === 11, JSON.stringify(bot?.r));
  check('R1 core: sloppy bot gets mixed grades, AI scores', Object.keys(bot?.r2.timing.spike ?? {}).length >= 2 && bot.r2.score.right >= 1, JSON.stringify(bot?.r2));
  const passer = await evalJs(`window.__spike.botRun(400, 9, 0, true)`);
  check('R1 pass: PASS sets the AI partner, partner spikes', (passer?.timing.pass.PERFECT ?? 0) >= 5 && Object.values(passer?.timing.partner ?? {}).reduce((a, b) => a + b, 0) >= 5, JSON.stringify(passer?.timing));
  const blockCamp = await evalJs(`window.__spike.blockRun('kaito')`);
  check('R2 Kaito: endless block loses (Kaito tips over it)', blockCamp && blockCamp.score.right === 11 && blockCamp.tips >= 5, JSON.stringify(blockCamp?.score));
  const tipper = await evalJs(`window.__spike.botRun(400, 7, 0, false, true)`);
  check('R2 tip: PASS in the air at the net tips once unlocked', (tipper?.timing.tip.PERFECT ?? 0) + (tipper?.timing.tip.GOOD ?? 0) >= 5, JSON.stringify(tipper?.timing.tip));
  const floats = await evalJs(`(() => { let max = 0; let shank = 0; for (let seed = 1; seed <= 6; seed++) { const r = window.__spike.botRun(900, seed, 0, false, false, 'ren', true); max = Math.max(max, r.floats.left); shank += r.shanks.right; } return { max, shank }; })()`);
  check('R2 float: at most 3 per match, sometimes shanks the receive', floats && floats.max === 3 && floats.shank >= 1, JSON.stringify(floats));
  check('tutorial: prompt + SKIP on first match', await match(`m.tutorial.active && !!m.skipButton`));
  await waitRally();
  await match(`(m.sim.abilities.sides.left.meter = 100, true)`);
  await sleep(100);
  check('special: HUD shows READY', await match(`m.special.label.text.includes('READY')`));
  await key('KeyL', 'l', 76);
  await sleep(100);
  // Armed, or already spent on a spike in the same instant: either way the meter was used.
  check('special: L activates (kira -> armed)', await match(`(m.sim.abilities.sides.left.armed || m.sim.abilities.sides.left.cooldown > 0)`));
  await shot('match-1280');

  // --- controls: touch (stick + JUMP button) at phone landscape ---
  await viewport(844, 390, true);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await open('scene=match&touch=1', 'Match');
  await waitRally();
  const stick = await match(`(() => { const r = m.game.canvas.getBoundingClientRect(); const k = r.width / m.scale.width;
    const j = m.touch.buttons.find((b) => b.action === 'jump'); const ox = m.cameras.main.scrollX; return { sx: r.x + (m.touch.origin.x - ox) * k, sy: r.y + m.touch.origin.y * k, jx: r.x + (j.x - ox) * k, jy: r.y + j.y * k, d: j.r * 2 * k }; })()`);
  const tx0 = await match('m.sim.state.teams.left[m.sim.state.active.left].x');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stick.sx, y: stick.sy, id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: stick.sx + 40, y: stick.sy, id: 1 }] });
  await sleep(450);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const tx1 = await match('m.sim.state.teams.left[m.sim.state.active.left].x');
  check('controls: touch stick moves player', tx1 > tx0 + 20, `x ${tx0?.toFixed(0)} -> ${tx1?.toFixed(0)}`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stick.jx, y: stick.jy, id: 2 }] });
  await sleep(120);
  const jumped = await match('m.sim.state.teams.left.some((p) => !p.onGround)');
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check('controls: touch JUMP jumps', jumped);
  check('touch: JUMP button >= 44 CSS px', stick.d >= 44, `${stick.d.toFixed(1)} px`);
  await open('scene=match&touch=1', 'Match');
  await sleep(300);
  const hitBtn = await match(`(() => { const r = m.game.canvas.getBoundingClientRect(); const k = r.width / m.scale.width; const c = m.touch.buttons.find((b) => b.action === 'hit'); return { x: r.x + (c.x - m.cameras.main.scrollX) * k, y: r.y + c.y * k }; })()`);
  await shot('touch-serve-844');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hitBtn.x, y: hitBtn.y, id: 3 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
  const serveState = await match(`({ phase: m.sim.state.phase, toss: m.sim.tossT, server: m.sim.state.server })`);
  check('touch: HIT starts the serve toss', serveState?.phase === 'rally' || serveState?.toss > 0, JSON.stringify(serveState));
  await waitRally();
  await match(`(m.sim.abilities.sides.left.meter = 100, true)`);
  await sleep(100);
  const sup = await match(`(() => { const r = m.game.canvas.getBoundingClientRect(); const k = r.width / m.scale.width; const c = m.touch.buttons.find((b) => b.action === 'special'); return { x: r.x + (c.x - m.cameras.main.scrollX) * k, y: r.y + c.y * k, d: c.r * 2 * k }; })()`);
  await shot('touch-ready-844');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sup.x, y: sup.y, id: 4 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(100);
  check('touch: SUPER activates special', await match(`m.sim.abilities.sides.left.armed || m.sim.abilities.sides.left.cooldown > 0`), JSON.stringify(sup));
  check('mobile: canvas fills a wide phone screen (no side bars)', await match(`(() => { const r = m.game.canvas.getBoundingClientRect(); return r.width >= innerWidth * 0.97 || r.height >= innerHeight * 0.99 && m.scale.width > 480; })()`));
  check('mobile: no page scroll', await evalJs('document.scrollingElement.scrollTop === 0 && getComputedStyle(document.body).touchAction === "none"'));
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // --- full match to result + stats ---
  await viewport(1280, 720);
  await open('scene=match&simsteps=20000', 'Match');
  const resultShown = await waitFor(`!!window.__spike.game.scene.getScene('Match').resultModal`, 10000);
  const score = await match('m.sim.state.score');
  check('match: plays to result screen', resultShown, score ? `${score.left}:${score.right}` : '');
  check('match: finite set score', score && Math.max(score.left, score.right) >= 11 && Math.max(score.left, score.right) <= 15);
  check('save: match recorded in stats', await evalJs(`JSON.parse(localStorage.getItem('spike_save_v1')).stats.matches >= 1`));
  check('result: RETRY restarts match', (await clickLabel('Match', 'RETRY')) && (await match('!m.resultModal && m.sim.state.score.left + m.sim.state.score.right === 0')));

  // --- career (Phase 2.2) ---
  const career = await evalJs('window.__spike.careerCheck(6)');
  check('career: save flow c1..c10 unlocks courts, star heroes, bosses', career?.flow.ok, career?.flow.detail);
  for (const node of career?.nodes ?? []) {
    check(`career ${node.node}: passable (proxy wins >= 1)`, node.wins >= 1, `${node.wins}/${node.runs}, best ${node.bestStars} stars, avg ${node.avgScore}`);
  }
  await evalJs('localStorage.clear()');
  await open('scene=hub', 'Hub');
  await shot('hub-1280');
  check('hub: 10 career cards', await evalJs(`window.__spike.game.scene.getScene('Hub').children.list.filter((o) => o.getData && o.getData('node')).length === 10`));
  await clickLabel('Hub', 'TARO');
  check('hub: locked node shows reason, no picker', await evalJs(`window.__spike.game.scene.getScene('Hub').picker.length === 0`));
  await clickLabel('Hub', 'REN');
  check('hub: available node opens hero picker', await evalJs(`window.__spike.game.scene.getScene('Hub').picker.length > 0`));
  await shot('picker-1280');
  check('hub: START -> career match c1', (await clickLabel('Hub', 'START')) && (await waitFor(`window.__spike.game.scene.isActive('Match') && window.__spike.game.scene.getScene('Match').node.id === 'c1'`, 5000)));
  const win = async () => match(`(() => { const st = m.sim.state; st.score.left = 11; st.score.right = 2; st.phase = 'match'; st.matchWinner = 'left'; return true; })()`);
  await win();
  await waitFor(`!!window.__spike.game.scene.getScene('Match').resultModal`, 3000);
  await shot('result-c1-1280');
  check('career: win saves stars, clear, coins', await evalJs(`(() => { const s = JSON.parse(localStorage.getItem('spike_save_v1')); return s.progress.cleared.includes('c1') && s.progress.stars.c1 >= 1 && s.economy.coins >= 110; })()`));
  check('career: NEXT goes to c2', (await clickLabel('Match', 'NEXT')) && (await waitFor(`window.__spike.game.scene.getScene('Match')?.node?.id === 'c2' && !window.__spike.game.scene.getScene('Match').resultModal`, 5000)));
  await open('scene=match&debug=1&ads=blocked&node=c5', 'Match');
  await win();
  await waitFor(`!!window.__spike.game.scene.getScene('Match').resultModal`, 3000);
  await shot('new-hero-1280');
  check('career: boss c5 win unlocks mika + NEW HERO panel', await evalJs(`JSON.parse(localStorage.getItem('spike_save_v1')).unlocks.heroes.includes('mika')`)
    && (await clickLabel('Match', 'CONTINUE')));
  await open('scene=match&debug=1&ads=blocked&node=c3', 'Match');
  await match(`(() => { const st = m.sim.state; st.score.left = 4; st.score.right = 11; st.phase = 'match'; st.matchWinner = 'right'; return true; })()`);
  await waitFor(`!!window.__spike.game.scene.getScene('Match').resultModal`, 3000);
  check('career: loss gives 0 stars/coins, no ad on defeat', await evalJs(`(() => { const s = JSON.parse(localStorage.getItem('spike_save_v1')); const m = window.__spike.game.scene.getScene('Match'); return !s.progress.cleared.includes('c3') && !m.offer && !m.special.adButton.bg.visible; })()`));
  await open('scene=match&node=c10', 'Match');
  check('career: ?node= ignored without debug (no locked bypass)', await match(`m.node.id !== 'c10'`));
  await viewport(844, 390, true);
  await open('scene=hub&lang=ru', 'Hub');
  await shot('hub-ru-844');
  await open('scene=match&debug=1&ads=blocked&node=c1&lang=ru', 'Match');
  await win();
  await waitFor(`!!window.__spike.game.scene.getScene('Match').resultModal`, 3000);
  await shot('result-ru-844');
  await viewport(1280, 720);

  // --- training (Phase 2.3) ---
  await evalJs('localStorage.clear()');
  await viewport(1280, 720);
  await open('', 'Title');
  check('title: TRAINING opens drill picker', (await clickLabel('Title', 'TRAINING')) && (await waitFor(`window.__spike.game.scene.isActive('Training') && !!window.__spike.game.scene.getScene('Training').modal`, 5000)));
  const drills = await evalJs('window.__spike.selfTest()');
  for (const d of drills ?? []) {
    check(`training ${d.drill} (${d.bot} bot)`, d.bot === 'idle' ? d.stars === 0 : d.stars === 3, `hits ${d.hits}, spikes ${d.strong}, ${d.stars} stars`);
  }
  const train = (expr) => evalJs(`(() => { const m = window.__spike.game.scene.getScene('Training'); return ${expr}; })()`);
  check('training: picker -> SERVE drill', (await clickLabel('Training', 'SERVE')) && (await waitFor(`window.__spike.game.scene.getScene('Training')?.runner?.def.id === 'serve'`, 5000)));
  await sleep(600);
  await shot('training-serve-1280');
  await key('KeyJ', 'j', 74);
  await sleep(200);
  check('training: HIT starts the serve toss', await train(`m.sim.tossT > 0 || m.sim.state.phase === 'rally' || m.runner.shot > 0`));
  await train(`(m.runner.shot = m.runner.def.shots, m.runner.hits = 8, m.runner.live = false, m.runner.wait = 0, true)`);
  await waitFor(`!!window.__spike.game.scene.getScene('Training').modal`, 4000);
  await shot('training-result-1280');
  check('training: 8/10 -> 3 stars + 30 coins first time', await evalJs(`(() => { const s = JSON.parse(localStorage.getItem('spike_save_v1')); return s.training.serve === 3 && s.economy.coins === 30; })()`));
  check('training: AGAIN restarts drill', (await clickLabel('Training', 'AGAIN')) && (await waitFor(`window.__spike.game.scene.getScene('Training')?.runner?.shot === 0 && !window.__spike.game.scene.getScene('Training').modal`, 5000)));
  await train(`(m.runner.shot = m.runner.def.shots, m.runner.hits = 9, m.runner.live = false, m.runner.wait = 0, true)`);
  await waitFor(`!!window.__spike.game.scene.getScene('Training').modal`, 4000);
  check('training: replay pays no coins', await evalJs(`JSON.parse(localStorage.getItem('spike_save_v1')).economy.coins === 30`));
  check('training: HUB exits to hub', (await clickLabel('Training', 'HUB')) && (await waitFor(`window.__spike.game.scene.isActive('Hub')`, 5000)));
  await viewport(844, 390, true);
  await open('scene=training&drill=spike&touch=1&lang=ru', 'Training');
  await sleep(700);
  await shot('training-spike-ru-844');
  await viewport(1280, 720);

  // --- settings (pixel) ---
  await open('scene=settings', 'Settings');
  await clickLabel('Settings', 'CONTROLS');
  await clickLabel('Settings', 'PASS');
  await key('KeyU', 'u', 85);
  await sleep(150);
  check('settings: CONTROLS tab rebinds PASS', await evalJs(`window.__spike.save.settings.bindings.p1.pass === 'U'`));
  check('settings: BACK returns to title', (await clickLabel('Settings', 'BACK')) && (await waitFor(`window.__spike.game.scene.isActive('Title')`, 3000)));

  // --- save: reload + corrupt JSON ---
  await evalJs(`(() => { const s = JSON.parse(localStorage.getItem('spike_save_v1')); s.settings.music = 30; s.settings.lang = 'ru'; localStorage.setItem('spike_save_v1', JSON.stringify(s)); })()`);
  await open('', 'Title');
  check('save: settings survive reload', await evalJs(`window.__spike.save.settings.music === 30 && window.__spike.services.i18n.lang === 'ru'`));
  await evalJs(`localStorage.setItem('spike_save_v1', '{broken')`);
  await open('', 'Title');
  check('save: corrupt JSON -> default + backup', await evalJs(`window.__spike.save.settings.music === 70 && localStorage.getItem('spike_save_corrupt') === '{broken'`));
  await evalJs(`localStorage.setItem('spike_save_v1', JSON.stringify({ settings: { lang: 'ru' }, progress: { cleared: ['c5'] } }))`);
  await open('', 'Title');
  check('save: v0 migration keeps data, restores boss unlock', await evalJs(`(() => { const s = window.__spike.save; return s.schemaVersion === 1 && s.settings.lang === 'ru' && s.unlocks.heroes.includes('mika'); })()`));

  // --- i18n ---
  const en = JSON.parse(readFileSync(join(ROOT, 'src/data/i18n/en.json'), 'utf8'));
  const ru = JSON.parse(readFileSync(join(ROOT, 'src/data/i18n/ru.json'), 'utf8'));
  const missing = [...Object.keys(en).filter((k) => !(k in ru)), ...Object.keys(ru).filter((k) => !(k in en))];
  const empty = Object.entries({ ...en, ...ru }).filter(([, v]) => typeof v !== 'string' || !v.trim()).map(([k]) => k);
  check('i18n: EN/RU key parity', missing.length === 0, `${Object.keys(en).length}/${Object.keys(ru).length}${missing.length ? ` missing ${missing.join(',')}` : ''}`);
  check('i18n: no empty strings', empty.length === 0, empty.join(','));
  const emoji = /\p{Extended_Pictographic}/u;
  check('i18n: no emoji', ![...Object.values(en), ...Object.values(ru)].some((v) => emoji.test(v)));
  await open('lang=en', 'Title');
  const enPlay = await evalJs(`window.__spike.services.i18n.t('title.play')`);
  await open('lang=ru', 'Title');
  const ruPlay = await evalJs(`window.__spike.services.i18n.t('title.play')`);
  check('i18n: both locales render', enPlay === 'PLAY' && ruPlay !== enPlay, `${enPlay} / ${ruPlay}`);

  // --- ads (mock) ---
  const adCase = async (outcome, gate, click) => {
    await open(`scene=match&debug=1&ads=${outcome}${gate ? '' : '&adsgate=0'}&score=3-10`, 'Match');
    const offered = await waitFor(`!!window.__spike.game.scene.getScene('Match').offer`, 4000);
    if (!offered || !click) return { offered };
    await clickLabel('Match', click);
    await waitFor(`!window.__spike.game.scene.getScene('Match').offer`, 3000);
    return { offered, second: await match(`m.sim.hasSecondChance('left')`), toast: await match('m.toastText.text') };
  };
  await evalJs(`localStorage.clear()`);
  const success = await adCase('success', false, 'WATCH AD');
  check('ads: success grants second chance', success.offered && success.second === true, success.toast);
  const closed = await adCase('closed', false, 'WATCH AD');
  check('ads: closed -> no reward', closed.offered && closed.second === false, closed.toast);
  const error = await adCase('error', false, 'WATCH AD');
  check('ads: error -> no reward', error.offered && error.second === false, error.toast);
  check('ads: blocked -> offer hidden', !(await adCase('blocked', false)).offered);
  check('ads: hidden in first 2 matches', !(await adCase('success', true)).offered);
  const declined = await adCase('success', false, 'NO THANKS');
  check('ads: NO THANKS resumes play', declined.offered && (await waitRally()));
  await open('scene=match&debug=1&ads=success&adsgate=0', 'Match');
  await waitFor(`window.__spike.game.scene.getScene('Match').special.adButton.bg.visible`, 4000);
  await shot('refill-offer-1280');
  const refilled = (await clickLabel('Match', 'FILL (AD)')) && (await waitFor(`window.__spike.game.scene.getScene('Match').sim.abilities.sides.left.meter === 100`, 3000));
  check('ads: SUPER refill fills meter once', refilled && (await match(`!m.special.adButton.bg.visible && m.sim.abilities.sides.left.refilled`)));
  await open('scene=match&debug=1&ads=closed&adsgate=0', 'Match');
  await waitFor(`window.__spike.game.scene.getScene('Match').special.adButton.bg.visible`, 4000);
  await clickLabel('Match', 'FILL (AD)');
  await sleep(600);
  check('ads: SUPER refill closed -> no reward', await match(`m.sim.abilities.sides.left.meter < 100 && m.adBusy === false`));
  await evalJs('localStorage.clear()');
  await open('scene=match&debug=1&ads=success', 'Match');
  await sleep(500);
  check('ads: SUPER refill hidden in first 2 matches', await match(`!m.special.adButton.bg.visible`));
  check('ads: off without ?debug=1', await (async () => {
    await open('scene=match&ads=success&adsgate=0&score=3-10', 'Match');
    return !(await waitFor(`!!window.__spike.game.scene.getScene('Match').offer`, 3000));
  })());

  await viewport(844, 390, true);
  await open('scene=match&touch=1&lang=ru', 'Match');
  await sleep(400);
  await shot('match-touch-ru-844');
  // --- viewports ---
  for (const [w, h] of [[1280, 720], [800, 600], [844, 390]]) {
    await viewport(w, h, w < 1000);
    await open('scene=match&pause=1', 'Match');
    await sleep(300);
    const fit = await match(`(() => { const r = m.game.canvas.getBoundingClientRect(); const k = r.width / m.scale.width;
      const hits = m.pauseModal.buttons.map((b) => Math.min(b.hit.width, b.hit.height) * k);
      return { inside: r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, minHit: Math.min(...hits) }; })()`);
    check(`viewport ${w}x${h}: canvas fits, pause buttons >= 44 CSS`, fit?.inside && fit.minHit >= 43.5, `min ${fit?.minHit?.toFixed(1)} px`);
  }
  await viewport(390, 844, true);
  await open('', 'Title');
  check('portrait: rotate gate shown', await evalJs(`!document.getElementById('rotate-gate').hidden`));
  await evalJs(`document.querySelector('#rotate-gate button').click()`);
  check('portrait: PLAY ANYWAY dismisses gate', await evalJs(`document.getElementById('rotate-gate').hidden && window.__spike.game.input.enabled`));

  // --- fps (headless numbers are indicative only) ---
  await viewport(1280, 720);
  await open('scene=match', 'Match');
  await sleep(3000);
  const fps = await evalJs('window.__spike.game.loop.actualFps');
  check('perf: headless fps >= 30 at 1280x720 (canvas)', fps >= 30, `${fps?.toFixed(1)} fps`);

  // --- release: no QA hooks or flags for normal players ---
  await send('Page.navigate', { url: `${BASE}?scene=match&freeze=1` });
  await sleep(2500);
  check('release: no window.__spike and QA flags ignored without ?qa/?debug', await evalJs(`window.__spike === undefined && document.title === 'Spike — Volleyball'`));
  check('console: no errors, 4xx/5xx or external requests', errors.length === 0, errors.slice(0, 5).join(' | '));
};

const runPerf = async ({ send, errors }) => {
  const evalJs = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return result.exceptionDetails ? undefined : result.result?.value;
  };
  for (const [w, h, min] of [[1280, 720, 55], [844, 390, 30]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 1000 ? 2 : 1, mobile: w < 1000 });
    await send('Page.navigate', { url: `${BASE}?qa=1&scene=match&touch=1` });
    const started = Date.now();
    while (Date.now() - started < 20000 && !(await evalJs(`window.__spike?.game?.scene?.isActive('Match') === true`))) await sleep(200);
    await sleep(2000);
    // Sample the loop for 5 s; the worst 1 s window catches hitches.
    const stats = await evalJs(`new Promise((resolve) => { const g = window.__spike.game; const samples = [];
      const id = setInterval(() => samples.push(g.loop.actualFps), 1000);
      setTimeout(() => { clearInterval(id); resolve({ avg: samples.reduce((a, b) => a + b, 0) / samples.length, min: Math.min(...samples),
        renderer: g.renderer.type === 2 ? 'WebGL' : 'Canvas' }); }, 5200); })`);
    check(`perf ${w}x${h} ${stats?.renderer}: fps >= ${min}`, stats && stats.min >= min, `avg ${stats?.avg?.toFixed(1)}, worst ${stats?.min?.toFixed(1)}`);
  }
  check('console: no errors', errors.length === 0, errors.slice(0, 5).join(' | '));
};

const main = async () => {
  const started = Date.now();
  const { stop } = await startProcesses();
  let cdp;
  try {
    cdp = await connect();
    await (PERF ? runPerf(cdp) : run(cdp));
  } catch (error) {
    check('suite crashed', false, String(error?.message ?? error));
  } finally {
    cdp?.ws.close();
    stop();
  }
  const failed = results.filter((r) => !r.ok);
  process.stdout.write(`\n${results.length - failed.length}/${results.length} passed in ${((Date.now() - started) / 1000).toFixed(0)} s\n`);
  process.exitCode = failed.length ? 1 : 0;
};

main();
