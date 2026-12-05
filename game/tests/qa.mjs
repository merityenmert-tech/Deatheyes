import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PROOF = path.join(ROOT, 'proof', 'qa');
fs.mkdirSync(PROOF, { recursive: true });

function loadPlaywright() {
  const candidates = ['playwright', 'playwright-core'];
  const globalRoot = path.resolve(path.dirname(process.execPath), '..', 'lib', 'node_modules');
  for (const name of candidates) {
    try { return require(name); } catch {}
  }
  for (const name of candidates) {
    try { return require(path.join(globalRoot, name)); } catch {}
  }
  throw new Error(`Playwright bulunamadı (denenen: ${candidates.join(', ')}, ${globalRoot})`);
}
const { chromium } = loadPlaywright();

const BASE = process.env.QA_BASE || 'http://127.0.0.1:8765/index.html?debug=1';
const CACHE_VERSION = 'deahteyes-v5';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let failures = 0;

function check(ok, name, detail = '') {
  results.push({ ok: !!ok, name, detail: String(detail) });
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  ' + detail : ''}`);
}
function log(...a) { console.log(...a); }
async function shot(page, name) {
  const file = path.join(PROOF, name);
  await page.screenshot({ path: file, timeout: 120000 });
  log('SHOT', path.relative(ROOT, file));
}
function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env && fs.existsSync(env)) return env;
  try { const p = chromium.executablePath(); if (p && fs.existsSync(p)) return p; } catch {}
  const cache = '/root/.cache/ms-playwright';
  try {
    for (const dir of fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().reverse()) {
      for (const rel of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-linux/headless_shell']) {
        const p = path.join(cache, dir, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  } catch {}
  return undefined;
}

const consoleErrors = [];
const pageErrors = [];
function wire(page, tag) {
  page.on('pageerror', (e) => pageErrors.push(`${tag}: ${String(e?.message || e)}`));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`${tag}: ${msg.text()}`); });
}

async function waitDebug(page) {
  await page.waitForFunction(() => !!window.__deahteyes?.game, null, { timeout: 60000 });
}
async function waitState(page, state) {
  await page.waitForFunction((s) => window.__deahteyes?.game?.state === s, state, { timeout: 60000 });
}
async function state(page) {
  return page.evaluate(() => window.__deahteyes.getState());
}
async function gotoMenu(page) {
  await page.evaluate(() => window.__deahteyes.game.quitToMenu());
  await waitState(page, 'menu');
  await sleep(300);
}
async function skipCountdown(page) {
  await page.evaluate(() => window.__deahteyes.game.tick(4.3));
  await waitState(page, 'racing');
}
async function startRace(page, id, mode = 'quick') {
  await page.evaluate(({ id, mode }) => window.__deahteyes.game.startRace(id, mode), { id, mode });
  await waitState(page, 'countdown');
  await skipCountdown(page);
  await sleep(120);
}
async function drive(page, seconds = 0.9) {
  return page.evaluate((seconds) => {
    const g = window.__deahteyes.game;
    g.keys['ArrowUp'] = true;
    g.tick(seconds);
    g.keys['ArrowUp'] = false;
    return { speed: g.player.getSpeedKmh(), hud: document.getElementById('hud-speed').textContent };
  }, seconds);
}
async function touchBoxes(page) {
  return page.evaluate(() => {
    const ids = ['joystick', 'btn-gas', 'btn-brake', 'btn-drift', 'btn-nitro'];
    return ids.map((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { id, x: r.x, y: r.y, w: r.width, h: r.height };
    });
  });
}
function overlaps(a, b) {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ix * iy > 4;
}

const vulkanArgs = [
  '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu-sandbox',
  '--use-gl=angle', '--use-angle=vulkan', '--use-vulkan=native',
  '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-webgl',
];
const softwareArgs = [
  '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu-sandbox',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist', '--enable-webgl',
];

let browser = null;
let context = null;
let page = null;
let webglOk = false;

async function bootWith(args, label) {
  browser = await chromium.launch({
    headless: false,
    executablePath: findChrome(),
    args,
    env: { ...process.env },
  });
  context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  page = await context.newPage();
  wire(page, label);
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(60000);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitDebug(page);
  await waitState(page, 'menu');
  return page.evaluate(() => !!window.__deahteyes.game.renderer.webglOk);
}

try {
  try {
    webglOk = await bootWith(vulkanArgs, 'vulkan');
    log('BOOT vulkan webglOk=' + webglOk);
  } catch (err) {
    log('BOOT vulkan failed:', String(err).slice(0, 300));
  }
  if (!webglOk) {
    await browser?.close().catch(() => {});
    webglOk = await bootWith(softwareArgs, 'swiftshader');
    log('BOOT swiftshader webglOk=' + webglOk);
  }

  // Fresh save for the main flow.
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(page);
  await waitState(page, 'menu');
  await sleep(500);

  const gl = await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    return { gl2: !!c.getContext('webgl2'), ok: !!window.__deahteyes.game.renderer.webglOk };
  });
  check(webglOk && gl.gl2 && gl.ok, 'WebGL2 + Three renderer initialized', JSON.stringify(gl));

  // Menu music starts after the first pointer interaction.
  await page.click('.menu-title');
  await sleep(450);
  const audio = await page.evaluate(() => {
    const a = window.__deahteyes.game.audio;
    return {
      started: a.started,
      ctxState: a.ctx?.state,
      mode: a.musicMode,
      timer: !!a.musicTimer,
      musicGain: a.musicGain ? Number(a.musicGain.gain.value) : null,
    };
  });
  check(audio.started, 'AudioContext started after first interaction', JSON.stringify(audio));
  check(audio.ctxState === 'running' || audio.ctxState === 'suspended', 'AudioContext usable', audio.ctxState);
  check(audio.mode === 'menu' && audio.timer, 'Menu music scheduler running', JSON.stringify(audio));

  await page.evaluate(() => window.__deahteyes.game.setQuality('low'));
  const pr = await page.evaluate(() => window.__deahteyes.game.renderer.renderer.getPixelRatio());
  check(pr <= 0.86, 'Low quality pixel ratio <= 0.85', String(pr));
  await shot(page, 'qa-menu-phone.png');

  // All five tracks.
  const tracks = ['sehir', 'dag', 'col', 'sahil', 'gece'];
  let firstTrack = true;
  for (const id of tracks) {
    const before = await page.evaluate(() => window.__deahteyes.game.save.money);
    await startRace(page, id, 'quick');
    const info = await page.evaluate(() => ({
      cars: window.__deahteyes.game.cars.length,
      checkpoints: window.__deahteyes.game.track.checkpoints.length,
      track: window.__deahteyes.game.trackDef.id,
      music: window.__deahteyes.game.audio.musicMode,
      musicTimer: !!window.__deahteyes.game.audio.musicTimer,
    }));
    check(info.track === id && info.cars === 8, `${id}: 8 cars on track`, JSON.stringify(info));
    check(info.checkpoints >= 6, `${id}: checkpoints built`, String(info.checkpoints));
    if (firstTrack) {
      check(info.music === 'race' && info.musicTimer, 'Race music mode + scheduler running', JSON.stringify(info));
      firstTrack = false;
    }
    const driven = await drive(page, 0.9);
    check(driven.speed > 5 && Number(driven.hud) > 0, `${id}: throttle drives, HUD speed visible`, `${Math.round(driven.speed)} km/h / HUD ${driven.hud}`);
    await shot(page, `qa-track-${id}.png`);
    await page.evaluate(() => window.__deahteyes.game.debugFinish());
    await waitState(page, 'results');
    const after = await page.evaluate(() => window.__deahteyes.game.save.money);
    check(after > before, `${id}: race reward paid`, `${before} -> ${after}`);
    const rewardText = await page.evaluate(() => document.getElementById('results-reward').textContent);
    check(/Kazanç/.test(rewardText), `${id}: results show reward`, rewardText);
    await shot(page, `qa-results-${id}.png`);
    await gotoMenu(page);
  }

  // Phone touch: visibility, no overlap, multitouch gas + steer, drift, nitro, brake, pause.
  await startRace(page, 'sehir', 'quick');
  const boxes = await touchBoxes(page);
  const inView = boxes.every((b) => b.x >= -1 && b.y >= -1 && b.x + b.w <= 845 && b.y + b.h <= 391 && b.w > 10 && b.h > 10);
  check(inView, 'Phone: touch controls inside 844x390', JSON.stringify(boxes.map((b) => [b.id, Math.round(b.x), Math.round(b.y)])));
  let overlap = null;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (overlaps(boxes[i], boxes[j])) overlap = [boxes[i].id, boxes[j].id];
  check(!overlap, 'Phone: touch controls do not overlap', overlap ? JSON.stringify(overlap) : '');

  const cdp = await context.newCDPSession(page);
  const gas = boxes.find((b) => b.id === 'btn-gas');
  const left = boxes.find((b) => b.id === 'joystick');
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: gas.x + gas.w / 2, y: gas.y + gas.h / 2, id: 1, radiusX: 8, radiusY: 8, force: 1 },
      { x: left.x + 3, y: left.y + left.h / 2, id: 2, radiusX: 8, radiusY: 8, force: 1 },
    ],
  });
  await sleep(140);
  const tstate = await page.evaluate(() => window.__deahteyes.game.touch.getState());
  check(tstate.throttle === 1 && tstate.steer === -1, 'Multitouch: gas + left steer together', JSON.stringify(tstate));
  const tspeed = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    g.tick(1.0);
    return g.player.getSpeedKmh();
  });
  check(tspeed > 5, 'Multitouch input accelerates', String(Math.round(tspeed)));
  await shot(page, 'qa-touch-phone.png');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  const dyn = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    // pistin ortasından başla: önceki dokunmatik adımı arabayı bariyere yaklaştırmış olabilir
    const s0 = g.track.samples[0];
    g.player.reset({ x: s0.x, z: s0.z }, Math.atan2(s0.tx, s0.tz));
    g.keys['ArrowUp'] = true;
    g.tick(1.2);
    g.keys['ShiftLeft'] = true;
    g.keys['ArrowLeft'] = true;
    g.tick(0.45);
    const drifting = !!g.player.drift;
    g.keys['ShiftLeft'] = false;
    g.keys['ArrowLeft'] = false;
    g.keys['Space'] = true;
    const nitroBefore = g.player.nitro;
    g.tick(0.45);
    const nitroActive = !!g.player.nitroActive;
    const nitroAfter = g.player.nitro;
    g.keys['Space'] = false;
    g.keys['ArrowUp'] = false;
    g.keys['ArrowDown'] = true;
    const beforeBrake = g.player.speed;
    g.tick(0.45);
    const afterBrake = g.player.speed;
    g.keys['ArrowDown'] = false;
    return { drifting, nitroActive, nitroBefore, nitroAfter, beforeBrake, afterBrake };
  });
  check(dyn.drifting, 'Drift activates while steering at speed', JSON.stringify(dyn));
  check(dyn.nitroActive && dyn.nitroAfter < dyn.nitroBefore, 'Nitro activates and drains', JSON.stringify(dyn));
  check(dyn.afterBrake < dyn.beforeBrake, 'Brake reduces speed', `${dyn.beforeBrake.toFixed(2)} -> ${dyn.afterBrake.toFixed(2)}`);

  await page.click('#btn-pause');
  await waitState(page, 'paused');
  check(await page.evaluate(() => !document.getElementById('pause-screen').classList.contains('hidden')), 'Pause overlay opens');
  await shot(page, 'qa-pause-phone.png');
  await page.click('#btn-resume');
  await waitState(page, 'racing');
  check(true, 'Resume returns to racing');

  const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight }));
  check(overflow.sw <= overflow.iw + 1, 'Phone: no horizontal overflow', JSON.stringify(overflow));
  await page.evaluate(() => window.__deahteyes.game.debugFinish());
  await waitState(page, 'results');
  await shot(page, 'qa-results-phone.png');
  await gotoMenu(page);

  // Settings.
  await page.evaluate(() => { const g = window.__deahteyes.game; g.ui.showPanel('settings'); g.ui.syncSettings(); });
  await sleep(300);
  await shot(page, 'qa-settings-phone.png');

  // Market, buy, upgrade, persistence.
  await page.evaluate(() => { const g = window.__deahteyes.game; window.__deahteyes.addMoney(30000); g.ui.showMarket(); });
  await sleep(300);
  await shot(page, 'qa-market-phone.png');
  const target = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return Object.entries(g.save.ownedCars).find(([, v]) => !v.owned)?.[0] || null;
  });
  check(!!target, 'Market has an unowned car', String(target));
  const moneyBeforeBuy = await page.evaluate(() => window.__deahteyes.game.save.money);
  if (target) await page.click(`[data-buy="${target}"]`);
  const bought = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return { money: g.save.money, owned: !!g.save.ownedCars[g.save.selectedCar]?.owned, selected: g.save.selectedCar };
  });
  check(bought.owned && bought.selected === target, 'Market purchase owns + selects car', JSON.stringify(bought));
  check(bought.money < moneyBeforeBuy, 'Market purchase deducts money', `${moneyBeforeBuy} -> ${bought.money}`);
  await shot(page, 'qa-market-bought.png');

  await page.evaluate(() => window.__deahteyes.game.ui.showGarage());
  await sleep(150);
  await page.click('[data-up="engine"]');
  const upgrade = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    const own = g.save.ownedCars[g.save.selectedCar];
    return { level: own.upgrades.engine, money: g.save.money, car: g.save.selectedCar };
  });
  check(upgrade.level === 1, 'Upgrade raises level', JSON.stringify(upgrade));
  await shot(page, 'qa-garage-upgrade.png');

  const persistedBefore = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return {
      money: g.save.money, car: g.save.selectedCar,
      owned: !!g.save.ownedCars[g.save.selectedCar].owned,
      engine: g.save.ownedCars[g.save.selectedCar].upgrades.engine,
      music: g.save.settings.music, ghost: g.save.settings.ghost, quality: g.save.settings.quality,
    };
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(page);
  await waitState(page, 'menu');
  const persistedAfter = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return {
      money: g.save.money, car: g.save.selectedCar,
      owned: !!g.save.ownedCars[g.save.selectedCar].owned,
      engine: g.save.ownedCars[g.save.selectedCar].upgrades.engine,
      music: g.save.settings.music, ghost: g.save.settings.ghost, quality: g.save.settings.quality,
    };
  });
  check(JSON.stringify(persistedBefore) === JSON.stringify(persistedAfter), 'Save persists across reload', JSON.stringify({ persistedBefore, persistedAfter }));
  await page.evaluate(() => window.__deahteyes.game.ui.showGarage());
  await sleep(150);
  await shot(page, 'qa-garage-reload.png');

  // Broken localStorage must not crash and must reset to defaults.
  await page.evaluate(() => localStorage.setItem('deahteyes_save_v1', '{bad-json'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(page);
  await waitState(page, 'menu');
  const corrupted = await page.evaluate(() => ({ money: window.__deahteyes.game.save.money, car: window.__deahteyes.game.save.selectedCar, raw: localStorage.getItem('deahteyes_save_v1') }));
  check(corrupted.money === 3500 && corrupted.car === 'kartal', 'Broken save falls back to defaults', JSON.stringify(corrupted));
  check(corrupted.raw === null, 'Broken save is removed', String(corrupted.raw));

  // Reset save.
  await page.evaluate(() => { const g = window.__deahteyes.game; window.__deahteyes.addMoney(1000); g.ui.showPanel('settings'); g.ui.syncSettings(); });
  page.once('dialog', (d) => d.accept());
  await page.click('#btn-reset-save');
  await sleep(350);
  const reset = await page.evaluate(() => ({ money: window.__deahteyes.game.save.money, car: window.__deahteyes.game.save.selectedCar, music: window.__deahteyes.game.save.settings.music }));
  check(reset.money === 3500 && reset.car === 'kartal' && reset.music === true, 'Reset restores defaults', JSON.stringify(reset));

  // Explore: 3 zones, rewards, track unlocks.
  await page.evaluate(() => window.__deahteyes.game.startExplore());
  await waitState(page, 'explore');
  await page.evaluate(() => window.__deahteyes.game.tick(0.4));
  await shot(page, 'qa-explore-phone.png');
  const explored = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    const before = g.save.money;
    for (const z of g.exploreZones) {
      g.player.pos.x = z.x; g.player.pos.z = z.z; g.player.syncMesh();
      g.tick(1 / 60);
    }
    return {
      zones: g.exploreZones.length,
      discovered: Object.values(g.save.explore.discovered).filter(Boolean).length,
      reward: g.save.money - before,
      dag: !!g.save.career.dag.unlocked,
      sahil: !!g.save.career.sahil.unlocked,
    };
  });
  check(explored.zones === 3 && explored.discovered === 3, 'Explore discovers all 3 points', JSON.stringify(explored));
  check(explored.reward === 1800, 'Explore pays zone rewards', String(explored.reward));
  check(explored.dag && explored.sahil, 'Explore unlocks tracks', JSON.stringify(explored));
  await shot(page, 'qa-explore-rewards.png');
  await gotoMenu(page);
  await page.evaluate(() => { const g = window.__deahteyes.game; g.ui.showPanel('main'); });
  await shot(page, 'qa-menu-after-explore.png');

  // Career: complete first event, unlock/start next.
  await page.evaluate(() => window.__deahteyes.game.startRace('sehir', 'career'));
  await waitState(page, 'countdown');
  await skipCountdown(page);
  await page.evaluate(() => window.__deahteyes.game.debugFinish());
  await waitState(page, 'results');
  const career = await page.evaluate(() => ({
    completed: !!window.__deahteyes.game.save.career.sehir.completed,
    nextUnlocked: !!window.__deahteyes.game.save.career.dag.unlocked,
    nextLabel: document.getElementById('btn-results-next').textContent,
    subtitle: document.getElementById('results-sub').textContent,
  }));
  check(career.completed, 'Career event completes', JSON.stringify(career));
  check(career.nextUnlocked && /Sonraki/.test(career.nextLabel), 'Career unlocks next event', JSON.stringify(career));
  await shot(page, 'qa-career-results.png');
  await page.click('#btn-results-next');
  await waitState(page, 'countdown');
  const careerNext = await page.evaluate(() => window.__deahteyes.game.trackDef.id);
  check(careerNext === 'dag', 'Career next race starts', careerNext);
  await gotoMenu(page);

  // Ghost: record lap, results record, replay, toggle, persistence.
  await page.evaluate(() => {
    const g = window.__deahteyes.game;
    g.save.ghosts = {};
    g.setGhostEnabled(true);
    g.persist();
  });
  await startRace(page, 'sehir', 'quick');
  const lap = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    const t = g.track;
    const drop = (pos) => { g.player.pos.x = pos.x; g.player.pos.z = pos.z; g.player.syncMesh(); };
    drop(t.samples[Math.floor(t.samples.length / 2)]); g.tick(2.25);
    drop(t.samples[t.samples.length - 3]); g.tick(0.12);
    drop(t.samples[0]); g.tick(0.12);
    return {
      lap: g.player.lap,
      best: g.player.bestLap,
      ghostTime: g.save.ghosts.sehir?.bestLapTime ?? null,
      frames: g.save.ghosts.sehir?.frames?.length ?? 0,
      newRecord: g.raceGhostNewRecord,
    };
  });
  check(lap.lap === 2, 'Lap counter increments', JSON.stringify(lap));
  check(lap.best > 0, 'Best lap is recorded', String(lap.best));
  check(lap.ghostTime > 0 && lap.frames >= 2, 'Ghost lap saved with frames', JSON.stringify(lap));
  check(lap.newRecord === true, 'New ghost record flagged', String(lap.newRecord));
  await page.evaluate(() => window.__deahteyes.game.debugFinish());
  await waitState(page, 'results');
  const ghostResultText = await page.evaluate(() => document.getElementById('results-sub').textContent);
  check(/En iyi tur/.test(ghostResultText), 'Results show best lap', ghostResultText);
  check(/YENİ REKOR/.test(ghostResultText), 'Results show new record', ghostResultText);
  await shot(page, 'qa-results-ghost-record.png');
  await gotoMenu(page);

  await startRace(page, 'sehir', 'quick');
  const ghostPlay = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    const m = g.ghostMesh;
    let mat = m?.material;
    m?.traverse((o) => { mat = mat || o.material; });
    const before = m ? { x: m.position.x, z: m.position.z } : null;
    g.tick(0.2);
    const after = m ? { x: m.position.x, z: m.position.z } : null;
    return {
      exists: !!m,
      visible: !!m?.visible,
      transparent: !!mat?.transparent,
      opacity: mat?.opacity ?? null,
      before, after,
    };
  });
  check(ghostPlay.exists && ghostPlay.visible, 'Ghost mesh exists + visible', JSON.stringify(ghostPlay));
  check(ghostPlay.transparent && ghostPlay.opacity <= 0.5, 'Ghost is transparent', `opacity ${ghostPlay.opacity}`);
  const ghostMoved = ghostPlay.before && ghostPlay.after && Math.abs(ghostPlay.before.x - ghostPlay.after.x) + Math.abs(ghostPlay.before.z - ghostPlay.after.z) > 0.05;
  check(!!ghostMoved, 'Ghost moves along recorded lap', JSON.stringify({ before: ghostPlay.before, after: ghostPlay.after }));
  await page.evaluate(() => {
    const g = window.__deahteyes.game;
    const m = g.ghostMesh;
    if (m) {
      g.player.pos.x = m.position.x; g.player.pos.z = m.position.z; g.player.syncMesh();
      g.cameraRig.update(g.player, 0.5);
    }
    g.tick(0.1);
  });
  await shot(page, 'qa-ghost-phone.png');
  await page.evaluate(() => window.__deahteyes.game.setGhostEnabled(false));
  const ghostOff = await page.evaluate(() => ({ visible: !!window.__deahteyes.game.ghostMesh?.visible, setting: window.__deahteyes.game.save.settings.ghost }));
  check(ghostOff.visible === false && ghostOff.setting === false, 'Ghost toggle hides ghost', JSON.stringify(ghostOff));
  await page.evaluate(() => window.__deahteyes.game.debugFinish());
  await waitState(page, 'results');
  await gotoMenu(page);
  const ghostPersist = await page.evaluate(() => window.__deahteyes.game.save.ghosts.sehir);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(page);
  await waitState(page, 'menu');
  const ghostReload = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return { time: g.save.ghosts.sehir?.bestLapTime ?? null, frames: g.save.ghosts.sehir?.frames?.length ?? 0, ghostSetting: g.save.settings.ghost };
  });
  check(!!ghostPersist && ghostReload.time > 0 && ghostReload.frames >= 2, 'Ghost survives reload', JSON.stringify(ghostReload));
  check(ghostReload.ghostSetting === false, 'Ghost-off setting persists', JSON.stringify(ghostReload));

  // Music toggle + persistence.
  await page.evaluate(() => window.__deahteyes.game.setMusic(false));
  const musicOff = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return { timer: !!g.audio.musicTimer, setting: g.save.settings.music, enabled: g.audio.musicEnabled };
  });
  check(musicOff.setting === false && musicOff.enabled === false && musicOff.timer === false, 'Music toggle off stops music', JSON.stringify(musicOff));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(page);
  await waitState(page, 'menu');
  const musicPersist = await page.evaluate(() => {
    const g = window.__deahteyes.game;
    return { setting: g.save.settings.music, enabled: g.audio.musicEnabled, checkbox: document.getElementById('set-music').checked };
  });
  check(musicPersist.setting === false && musicPersist.enabled === false && musicPersist.checkbox === false, 'Music-off persists after reload', JSON.stringify(musicPersist));
  await page.evaluate(() => window.__deahteyes.game.setMusic(true));

  // Software-render FPS on this host (real-device expectation goes in the report).
  await page.evaluate(() => window.__deahteyes.game.setQuality('low'));
  await startRace(page, 'sehir', 'quick');
  const fps = await page.evaluate(async () => {
    let n = 0;
    const start = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        n++;
        if (performance.now() - start < 2000) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    return n / ((performance.now() - start) / 1000);
  });
  log(`SOFTWARE_FPS ${fps.toFixed(1)} (844x390, low quality)`);
  await gotoMenu(page);

  // Tablet layout.
  const tabletCtx = await browser.newContext({
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const tablet = await tabletCtx.newPage();
  wire(tablet, 'tablet');
  tablet.setDefaultTimeout(60000);
  await tablet.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitDebug(tablet);
  await waitState(tablet, 'menu');
  await sleep(400);
  await tablet.evaluate(() => window.__deahteyes.game.setQuality('low'));
  await shot(tablet, 'qa-menu-tablet.png');
  await startRace(tablet, 'sahil', 'quick');
  const tdrive = await drive(tablet, 1.0);
  check(tdrive.speed > 5, 'Tablet race drives', `${Math.round(tdrive.speed)} km/h`);
  const tover = await tablet.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  check(tover.sw <= tover.iw + 1, 'Tablet: no horizontal overflow', JSON.stringify(tover));
  await shot(tablet, 'qa-race-tablet.png');
  await tablet.evaluate(() => window.__deahteyes.game.debugFinish());
  await waitState(tablet, 'results');
  await shot(tablet, 'qa-results-tablet.png');
  await tabletCtx.close();

  // PWA: SW control, cache version, basic offline launch.
  const swCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'allow' });
  const swPage = await swCtx.newPage();
  wire(swPage, 'sw');
  swPage.setDefaultTimeout(60000);
  await swPage.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitDebug(swPage);
  await swPage.evaluate(async () => { await navigator.serviceWorker.ready; });
  await swPage.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(swPage);
  await waitState(swPage, 'menu');
  const swState = await swPage.evaluate(async () => ({ controller: !!navigator.serviceWorker.controller, caches: await caches.keys() }));
  check(swState.controller, 'Service worker controls page after reload', JSON.stringify(swState));
  check(swState.caches.length > 0 && swState.caches.every((k) => k === CACHE_VERSION), 'SW cache version is ' + CACHE_VERSION, JSON.stringify(swState.caches));
  await swCtx.setOffline(true);
  await swPage.reload({ waitUntil: 'domcontentloaded' });
  await waitDebug(swPage);
  await waitState(swPage, 'menu');
  check(true, 'Offline launch reaches menu from cache');
  await shot(swPage, 'qa-offline.png');
  await swCtx.setOffline(false);
  await swCtx.close();

  // Console/page errors, ignoring environment GPU/offline noise only.
  const ignore = /WebGL|GPU|Vulkan|SwiftShader|ANGLE|fallback|GroupMarkerNotSet|Failed to create|Automatic fallback|software rendering|Context lost|ERR_INTERNET_DISCONNECTED|net::ERR|favicon/i;
  const realConsole = consoleErrors.filter((e) => !ignore.test(e));
  const realPage = pageErrors.filter((e) => !ignore.test(e));
  check(realConsole.length === 0, 'No console errors', JSON.stringify(realConsole.slice(0, 8)));
  check(realPage.length === 0, 'No page errors', JSON.stringify(realPage.slice(0, 8)));

  const summary = {
    date: new Date().toISOString(),
    base: BASE,
    webglOk,
    webglBackend: webglOk ? 'vulkan-or-swiftshader' : 'none',
    softwareFps: Number(fps.toFixed(1)),
    pass: results.filter((r) => r.ok).length,
    fail: failures,
    results,
    consoleErrors: realConsole,
    pageErrors: realPage,
  };
  fs.writeFileSync(path.join(PROOF, 'summary.json'), JSON.stringify(summary, null, 2));
  log('\nSUMMARY', JSON.stringify({ pass: summary.pass, fail: summary.fail, softwareFps: summary.softwareFps }, null, 2));
  if (failures) process.exitCode = 1;
} catch (err) {
  console.error('QA CRASH', err);
  try { fs.writeFileSync(path.join(PROOF, 'summary.json'), JSON.stringify({ crash: String(err?.stack || err), results }, null, 2)); } catch {}
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
}
