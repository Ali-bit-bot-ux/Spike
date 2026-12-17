const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const pages = await fetch('http://127.0.0.1:9222/json').then((r) => r.json());
  const page = pages.find((p) => p.type === 'page' && p.url.includes('127.0.0.1:5299'));
  if (!page) throw new Error('game page not found');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const requestId = ++id;
      pending.set(requestId, { resolve, reject });
      ws.send(JSON.stringify({ id: requestId, method, params }));
    });

  await send('Runtime.enable');
  await send('Page.enable');

  const evalJs = async (expression) => {
    try {
      const result = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (result.exceptionDetails) return undefined;
      return result.result?.value;
    } catch {
      return undefined;
    }
  };

  const active = () =>
    evalJs(
      'window.__spike?.game?.scene?.getScenes(true).map((s) => s.scene.key).join(",") || ""',
    );

  const waitFor = async (predicate, timeout = 20000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await predicate()) return true;
      await sleep(250);
    }
    return false;
  };

  const rect = async () =>
    evalJs(
      `(() => { const c = document.querySelector('canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );

  let canvas = await rect();
  const click = async (gameX, gameY) => {
    canvas = (await rect()) ?? canvas;
    if (!canvas) throw new Error('canvas not found');
    const x = canvas.x + (gameX / 1280) * canvas.w;
    const y = canvas.y + (gameY / 720) * canvas.h;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    await sleep(500);
  };

  const navigate = async (url) => {
    await send('Page.navigate', { url });
    await sleep(1500);
    await waitFor(async () => (await active()) !== '', 25000);
  };

  await navigate('http://127.0.0.1:5299/?renderer=canvas');
  console.log('title', await active());
  await click(925, 325);
  console.log('settingsFromTitle', await active());
  await click(800, 615);
  console.log('backToTitle', await active());

  await click(640, 245);
  console.log('playToMatch', await active());

  await click(1224, 82);
  console.log('paused', await evalJs('window.__spike?.game?.scene?.getScene("Match")?.paused'));
  await click(640, 400);
  console.log('settingsFromPause', await active());
  await click(800, 615);
  console.log('backToMatch', await active());
  console.log(
    'matchStillPaused',
    await evalJs('window.__spike?.game?.scene?.getScene("Match")?.paused'),
  );

  await navigate('http://127.0.0.1:5299/?scene=match&renderer=canvas&simsteps=15000');
  const resultReady = await waitFor(
    async () =>
      (await evalJs('window.__spike?.game?.scene?.getScene("Match")?.resultShown')) === true,
    30000,
  );
  console.log('resultReady', resultReady, await active());
  await click(520, 425);
  console.log(
    'resultClosed',
    (await evalJs('window.__spike?.game?.scene?.getScene("Match")?.resultShown')) === false,
  );

  await navigate('http://127.0.0.1:5299/?renderer=canvas');
  await click(925, 325);

  const langBefore = await evalJs('window.__spike?.services?.i18n?.lang');
  await click(640, 235);
  const langAfter = await evalJs('window.__spike?.services?.i18n?.lang');
  await click(640, 235);
  const langBack = await evalJs('window.__spike?.services?.i18n?.lang');

  await click(640, 295);
  const music = await evalJs('window.__spike?.save?.settings?.music');
  await click(640, 355);
  const sfx = await evalJs('window.__spike?.save?.settings?.sfx');
  await click(640, 415);
  const hints = await evalJs('window.__spike?.save?.settings?.hints');

  await evalJs(
    `(() => { const s = window.__spike.save; s.progress.cleared = ['c1']; s.progress.stars = { c1: 3 }; window.__spike.services.save.save(s); return true; })()`,
  );
  const progressBefore = await evalJs('window.__spike?.save?.progress?.cleared?.length');

  await click(480, 615);
  await click(520, 430);
  const progressAfterCancel = await evalJs('window.__spike?.save?.progress?.cleared?.length');

  await click(480, 615);
  await click(760, 430);
  const progressAfterReset = await evalJs('window.__spike?.save?.progress?.cleared?.length');
  const musicAfterReset = await evalJs('window.__spike?.save?.settings?.music');
  const hintsAfterReset = await evalJs('window.__spike?.save?.settings?.hints');

  await click(800, 175);
  await click(640, 300);
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'q',
    code: 'KeyQ',
    windowsVirtualKeyCode: 81,
    nativeVirtualKeyCode: 81,
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'q',
    code: 'KeyQ',
    windowsVirtualKeyCode: 81,
    nativeVirtualKeyCode: 81,
  });
  await sleep(500);
  const rebound = await evalJs('window.__spike?.save?.settings?.bindings?.p1?.left');
  await click(480, 615);
  const resetBinding = await evalJs('window.__spike?.save?.settings?.bindings?.p1?.left');

  await click(480, 175);
  await click(800, 615);
  const backAfterSettings = await active();

  console.log(
    'settingsChecks',
    JSON.stringify({
      langBefore,
      langAfter,
      langBack,
      music,
      sfx,
      hints,
      progressBefore,
      progressAfterCancel,
      progressAfterReset,
      musicAfterReset,
      hintsAfterReset,
      rebound,
      resetBinding,
      backAfterSettings,
    }),
  );

  ws.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
