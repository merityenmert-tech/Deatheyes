import * as THREE from '../lib/three.module.js';
import { Renderer } from './Renderer.js';
import { Car, createCarMesh } from './Car.js';
import { buildTrack, nearestTrackInfo } from './Track.js';
import { constrainToTrack, resolveCarCollisions, nearestSample } from './Physics.js';
import { AIDriver } from './AI.js';
import { CameraRig } from './Camera.js';
import { Particles } from './Particles.js';
import { GameAudio } from '../audio/Audio.js';
import { UIManager } from '../ui/UI.js';
import { HUD } from '../ui/HUD.js';
import { TouchControls } from '../ui/TouchControls.js';
import { CARS, AI_DRIVERS, getCarById } from '../data/cars.js';
import { TRACKS, EXPLORE_CONFIG, getTrackById } from '../data/tracks.js';
import { loadSave, persistSave, resetSave, getCarStats, getUpgradeCost } from '../data/save.js';
import { clamp, formatMoney, formatTime } from '../utils/math.js';

function disposeObject(root) {
  if (!root) return;
  root.traverse?.((o) => {
    if (o.geometry) o.geometry.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      for (const v of Object.values(m)) {
        if (v && v.isTexture) v.dispose?.();
      }
      m.dispose?.();
    }
  });
}

export class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new Renderer(this.canvas);
    this.cameraRig = new CameraRig(this.renderer);
    this.particles = new Particles(this.renderer.scene);
    this.audio = new GameAudio();
    this.ui = new UIManager(this);
    this.hud = new HUD();
    this.touch = new TouchControls();

    this.save = loadSave();
    this.state = 'loading'; // loading, menu, countdown, racing, explore, paused, results
    this.mode = 'quick'; // quick, career, explore
    this.track = null;
    this.trackDef = null;
    this.cars = [];
    this.player = null;
    this.aiDrivers = [];
    this.keys = {};
    this.debug = new URLSearchParams(location.search).get('debug') === '1';
    this.countdownTimer = 0;
    this.countdownValue = 0;
    this.raceTime = 0;
    this.lastFrame = 0;
    this.accumulator = 0;
    this.fixedDt = 1/60;
    this.raceLaps = 2;
    this.rewardsGiven = false;
    this.pendingNextTrack = null;
    this.exploreZones = [];
    this.exploreCollected = {};
    this.cameraMode = 'chase';
    this.menuCarPreview = null;
    this.menuCamAngle = 0;
    this.isMobile = matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    this.ghostData = null; this.ghostMesh = null; this.ghostPlaybackIndex = 0; this.ghostRecording = null;

    this.touch.onFirstInteraction = () => this.onFirstInteraction();
    this.bindGlobal();
  }

  bindGlobal() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Escape') {
        if (this.state === 'racing' || this.state === 'explore') this.pause();
        else if (this.state === 'paused') this.resume();
      }
      if (e.code === 'KeyR' && (this.state==='racing' || this.state==='explore' || this.state==='results')) this.restartRace();
      if (e.code === 'KeyN' && this.debug && this.state==='racing') this.debugFinish();
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.touch.reset(); });
    window.addEventListener('resize', () => this.handleResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state==='racing' || this.state==='explore')) this.pause();
    });
    window.addEventListener('error', (e) => {
      console.error(e.error || e.message);
      this.ui.showError('Bir hata oluştu. Sayfayı yenileyip tekrar deneyin.');
    });
    window.addEventListener('unhandledrejection', (e) => {
      console.error(e.reason);
      this.ui.showError('Beklenmeyen bir hata oluştu.');
    });
  }

  async init() {
    this.ui.showScreen('loading');
    this.ui.setLoading(0.1, 'Motor hazırlanıyor...');
    this.renderer.setQuality(this.save.settings.quality || 'medium');
    this.audio.setEnabled(!!this.save.settings.sound);
    this.audio.setMusicEnabled(this.save.settings.music !== false);
    this.ui.updateMoney();
    this.ui.syncSettings();
    this.handleResize();
    try {
      await this.buildMenuScene();
    } catch (err) {
      console.error('Menü sahnesi kurulamadı', err);
      this.ui.showError('3D sahne başlatılamadı. Tarayıcınız WebGL desteklemiyor olabilir.');
    }
    if (!this.renderer.webglOk) {
      this.ui.showError('WebGL başlatılamadı. Oyun 3D görüntü için WebGL destekli bir tarayıcı gerektirir.');
    }
    this.ui.setLoading(1, 'Hazır!');
    setTimeout(() => {
      this.showMainMenu();
      this.startLoop();
      this.registerSW();
    }, 350);
  }

  async buildMenuScene() {
    // Simple preview scene for menu background
    this.menuSceneGroup = new THREE.Group();
    this.renderer.scene.add(this.menuSceneGroup);
    // ground
    const g = new THREE.Mesh(new THREE.PlaneGeometry(400,400), new THREE.MeshStandardMaterial({color:0x3a3f47, roughness:1, metalness:0.05}));
    g.rotation.x=-Math.PI/2; g.receiveShadow=true; this.menuSceneGroup.add(g);
    // road strip
    const road = new THREE.Mesh(new THREE.PlaneGeometry(24,220), new THREE.MeshStandardMaterial({color:0x2f343b, roughness:0.9}));
    road.rotation.x=-Math.PI/2; road.position.y=0.02; road.receiveShadow=true; this.menuSceneGroup.add(road);
    // dashed lines
    for(let z=-100; z<=100; z+=12){
      const line=new THREE.Mesh(new THREE.PlaneGeometry(0.6,5), new THREE.MeshBasicMaterial({color:0xffd166}));
      line.rotation.x=-Math.PI/2; line.position.set(0,0.03,z); this.menuSceneGroup.add(line);
    }
    // some buildings
    const rand = (a,b)=>a+Math.random()*(b-a);
    for(let i=0;i<24;i++){
      const side = i%2===0?-1:1;
      const w=rand(6,14), h=rand(10,45), d=rand(6,14);
      const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), new THREE.MeshStandardMaterial({color:new THREE.Color().setHSL(0.6,0.1,0.25+Math.random()*0.2), roughness:0.7, metalness:0.15}));
      b.position.set(side*rand(20,45), h/2, rand(-100,100));
      b.castShadow=true; b.receiveShadow=true; this.menuSceneGroup.add(b);
    }
    // neon accents
    for(let i=0;i<10;i++){
      const p=new THREE.PointLight(0xff6a3d, 0.8, 60, 2);
      p.position.set((i%2? -1:1)*16, 8, -80 + i*18);
      this.menuSceneGroup.add(p);
    }
    this.spawnMenuCar();
  }

  spawnMenuCar() {
    if (this.menuCarPreview) {
      this.menuSceneGroup.remove(this.menuCarPreview.group);
      disposeObject(this.menuCarPreview.group);
    }
    const def = getCarById(this.save.selectedCar);
    const mesh = createCarMesh(def);
    mesh.group.position.set(0,0,0);
    this.menuSceneGroup.add(mesh.group);
    this.menuCarPreview = { def, ...mesh };
  }

  registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err)=>console.warn('SW kaydı başarısız', err));
    }
  }

  handleResize() {
    this.renderer.resize();
    // orientation hint
    const rotate = document.getElementById('rotate-overlay');
    const isPortrait = window.innerHeight > window.innerWidth;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    rotate.classList.toggle('hidden', !(isPortrait && small));
  }

  onFirstInteraction() {
    this.audio.resume();
    this.syncMusic();
  }

  startLoop() {
    const loop = (t) => {
      requestAnimationFrame(loop);
      if (!this.lastFrame) { this.lastFrame = t; return; }
      const dt = Math.min(0.05, (t - this.lastFrame) / 1000);
      this.lastFrame = t;
      this.update(dt, t/1000);
      this.render();
    };
    requestAnimationFrame(loop);
  }

  showMainMenu() {
    this.clearWorld();
    this.state = 'menu';
    this.hud.hide();
    this.touch.hide();
    this.ui.showResults(false);
    this.ui.showPause(false);
    this.ui.showPanel('main');
    this.ui.showScreen('menu');
    this.ui.updateMoney();
    this.audio.stopEngine();
    if (this.menuSceneGroup) this.menuSceneGroup.visible = true;
    this.spawnMenuCar();
    this.renderer.applyEnvironment({ sky:0x87a9d8, fog:0x9eb7db, fogD:0.0018, amb:0.75, sun:{color:0xfff2d8,intensity:1.2,pos:[80,120,40]}, ground:0x3a3f47 });
    this.syncMusic();
  }

  clearWorld() {
    if (this.track?.group) { this.renderer.scene.remove(this.track.group); disposeObject(this.track.group); }
    for (const car of this.cars) { this.renderer.scene.remove(car.group); disposeObject(car.group); }
    if (this.ghostMesh) { this.renderer.scene.remove(this.ghostMesh); disposeObject(this.ghostMesh); this.ghostMesh = null; }
    this.cars = []; this.player = null; this.aiDrivers = [];
    this.track = null; this.trackDef = null;
    this.particles.clear();
    this.exploreZones = [];
    if (this.exploreGroup) { this.renderer.scene.remove(this.exploreGroup); disposeObject(this.exploreGroup); this.exploreGroup = null; }
    this.ghostData = null; this.ghostPlaybackIndex = 0; this.ghostRecording = null;
  }

  setSound(on) {
    this.save.settings.sound = !!on;
    this.audio.setEnabled(!!on);
    this.persist();
    this.syncMusic();
  }

  setMusic(on) {
    this.save.settings.music = !!on;
    this.audio.setMusicEnabled(!!on);
    this.persist();
    this.syncMusic();
  }

  setGhostEnabled(on) {
    this.save.settings.ghost = !!on;
    if (this.ghostMesh) this.ghostMesh.visible = !!on;
    this.persist();
  }

  syncMusic() {
    if (!this.audio.started) return;
    const mode = (this.state === 'racing' || this.state === 'countdown') ? 'race' : 'menu';
    if (this.save.settings.music === false) this.audio.stopMusic();
    else this.audio.startMusic(mode);
  }
  setQuality(q) {
    this.save.settings.quality = q;
    this.renderer.setQuality(q);
    this.persist();
  }
  setSensitivity(v) {
    this.save.settings.sensitivity = clamp(v,0.6,1.6);
    document.getElementById('set-sensitivity-val').textContent = Number(this.save.settings.sensitivity).toFixed(2);
    this.persist();
  }
  persist() { persistSave(this.save); }

  selectCar(id) {
    if (!this.save.ownedCars[id]?.owned) return;
    this.save.selectedCar = id;
    this.persist();
    this.ui.updateMoney();
  }

  buyCar(id) {
    const car = getCarById(id);
    const own = this.save.ownedCars[id];
    if (!car || !own) return;
    if (own.owned) { this.ui.showToast('Bu araba zaten sende.'); return; }
    if (this.save.money < car.price) { this.ui.showToast('Yeterli paran yok.'); return; }
    this.save.money -= car.price;
    own.owned = true;
    this.save.selectedCar = id;
    this.persist();
    this.ui.updateMoney();
    this.ui.showMarket();
    this.ui.showToast(`${car.name} garajına eklendi!`);
    this.audio.playReward();
  }

  buyUpgrade(carId, type) {
    const own = this.save.ownedCars[carId];
    if (!own?.owned) return;
    const lv = own.upgrades[type] || 0;
    const cost = getUpgradeCost(lv);
    if (cost == null) { this.ui.showToast('Bu yükseltme zaten maksimum.'); return; }
    if (this.save.money < cost) { this.ui.showToast('Yeterli paran yok.'); return; }
    this.save.money -= cost;
    own.upgrades[type] = lv + 1;
    this.persist();
    this.ui.updateMoney();
    this.ui.renderGarage();
    this.ui.showToast('Yükseltme satın alındı.');
    this.audio.playReward();
  }

  confirmResetSave() {
    const ok = window.confirm('Kayıt sıfırlansın mı? Tüm para, arabalar ve ilerleme silinir.');
    if (!ok) return;
    this.save = resetSave();
    this.persist();
    this.renderer.setQuality(this.save.settings.quality);
    this.audio.setEnabled(this.save.settings.sound);
    this.audio.setMusicEnabled(this.save.settings.music);
    this.ui.syncSettings();
    this.ui.updateMoney();
    this.ui.showPanel('settings');
    this.syncMusic();
    this.ui.showToast('Kayıt sıfırlandı.');
  }

  getPlayerCarDef() { return getCarById(this.save.selectedCar); }
  getPlayerStats() {
    const def = this.getPlayerCarDef();
    return getCarStats(def, this.save.ownedCars[def.id]?.upgrades || {});
  }

  // --- Ghost (hayalet) ---
  setupGhostForTrack(trackId) {
    this.ghostData = null; this.ghostPlaybackIndex = 0; this.ghostRecording = null; this.ghostMesh = null;
    const rec = this.save.ghosts?.[trackId];
    if (this.save.settings.ghost !== false && rec && Array.isArray(rec.frames) && rec.frames.length >= 2 && Number.isFinite(rec.bestLapTime)) {
      this.ghostData = rec;
      const geo = new THREE.BoxGeometry(1.7, 0.6, 3.8);
      const mat = new THREE.MeshStandardMaterial({ color: 0x7af7ff, transparent: true, opacity: 0.28, roughness: 0.4, metalness: 0.1, depthWrite: false });
      this.ghostMesh = new THREE.Mesh(geo, mat);
      this.ghostMesh.position.set(rec.frames[0].x, 0.45, rec.frames[0].z);
      this.ghostMesh.rotation.y = -(rec.frames[0].yaw || 0);
      this.ghostMesh.castShadow = false; this.ghostMesh.receiveShadow = false;
      this.renderer.scene.add(this.ghostMesh);
    }
    this.startGhostLapRecording();
  }

  startGhostLapRecording() {
    this.ghostRecording = { t: 0, sampleEvery: 1/10, acc: 0, frames: [] };
    this.captureGhostFrame(0, true);
  }

  captureGhostFrame(dt, force=false) {
    if (!this.ghostRecording || !this.player || this.state !== 'racing') return;
    this.ghostRecording.t += dt;
    this.ghostRecording.acc += dt;
    if (!force && this.ghostRecording.acc < this.ghostRecording.sampleEvery) return;
    this.ghostRecording.acc = 0;
    const f = { x: +this.player.pos.x.toFixed(3), z: +this.player.pos.z.toFixed(3), yaw: +this.player.yaw.toFixed(4) };
    const frames = this.ghostRecording.frames;
    const last = frames[frames.length-1];
    if (!last || Math.abs(last.x-f.x)>0.01 || Math.abs(last.z-f.z)>0.01 || Math.abs(last.yaw-f.yaw)>0.002) frames.push(f);
    if (frames.length > 3600) frames.length = 3600;
  }

  finishGhostLap(lapTime) {
    if (!this.ghostRecording || !this.trackDef || !Number.isFinite(lapTime) || lapTime <= 1) return null;
    const rec = { bestLapTime: +lapTime.toFixed(3), sampleHz: 10, frames: this.ghostRecording.frames.slice() };
    const prev = this.save.ghosts?.[this.trackDef.id];
    const isNew = !prev || !Number.isFinite(prev.bestLapTime) || rec.bestLapTime < prev.bestLapTime - 0.01;
    if (isNew && rec.frames.length >= 2) {
      if (!this.save.ghosts) this.save.ghosts = {};
      this.save.ghosts[this.trackDef.id] = rec;
      this.persist();
      return { newRecord: true, time: rec.bestLapTime };
    }
    return { newRecord: false, time: rec.bestLapTime, best: prev?.bestLapTime };
  }

  updateGhostPlayback(dt) {
    if (!this.ghostMesh || !this.ghostData || this.save.settings.ghost === false) return;
    if (this.ghostMesh) this.ghostMesh.visible = this.save.settings.ghost !== false;
    this.ghostPlaybackIndex += dt * (this.ghostData.sampleHz || 10);
    const frames = this.ghostData.frames;
    const max = frames.length - 1;
    if (max < 1) return;
    const i = Math.floor(this.ghostPlaybackIndex) % frames.length;
    const j = (i + 1) % frames.length;
    const t = this.ghostPlaybackIndex % 1;
    const a = frames[i], b = frames[j];
    this.ghostMesh.position.set(a.x + (b.x-a.x)*t, 0.45, a.z + (b.z-a.z)*t);
    // interpolate yaw
    let dy = b.yaw - a.yaw; dy = ((dy + Math.PI) % (Math.PI*2)) - Math.PI; if (dy < -Math.PI) dy += Math.PI*2;
    this.ghostMesh.rotation.y = -(a.yaw + dy*t);
  }

  startSelectedRace() {
    const trackId = this.ui.selectedTrackId || TRACKS[0].id;
    this.startRace(trackId, this.ui.mode === 'career' ? 'career' : 'quick');
  }

  startRace(trackId, mode='quick') {
    try {
      this.clearWorld();
      if (this.menuSceneGroup) this.menuSceneGroup.visible = false;
      this.mode = mode;
      this.trackDef = getTrackById(trackId);
      this.track = buildTrack(this.trackDef);
      this.renderer.scene.add(this.track.group);
      this.renderer.applyEnvironment(this.trackDef);
      this.raceLaps = this.trackDef.laps || 2;
      this.raceTime = 0;
      this.countdownTimer = 0;
      this.countdownValue = 3;
      this.rewardsGiven = false;
      this.pendingNextTrack = null;
      this.raceGhostNewRecord = false;

      // spawn cars
      const playerDef = this.getPlayerCarDef();
      const playerStats = this.getPlayerStats();
      this.player = new Car(playerDef, playerStats, { isPlayer: true, name: 'Sen' });
      this.cars = [this.player];

      // AI opponents
      const aiCount = 7;
      const availableCars = CARS.filter(c => c.id !== playerDef.id);
      for (let i=0;i<aiCount;i++) {
        const driver = AI_DRIVERS[i % AI_DRIVERS.length];
        const carDef = availableCars[(i*2 + 1) % availableCars.length];
        const stats = getCarStats(carDef, {engine: Math.min(2, Math.floor(i/3)), tires: Math.min(2, Math.floor(i/4)), nitro: Math.min(1, Math.floor(i/4)) });
        const aiCar = new Car(carDef, stats, { isPlayer:false, name: driver.name, ai: driver });
        const ai = new AIDriver(driver, aiCar, this.track);
        aiCar.aiController = ai;
        this.cars.push(aiCar);
        this.aiDrivers.push(ai);
      }

      this.placeCarsOnGrid();
      for (const car of this.cars) this.renderer.scene.add(car.group);

      this.state = 'countdown';
      this.hud.show();
      this.hud.setRaceName(this.trackDef.name);
      this.hud.setLap(1, this.raceLaps);
      this.hud.setPos(1, this.cars.length);
      this.hud.setCheck(0, this.track.checkpoints.length);
      this.touch.show();
      this.ui.hideAllScreens();
      this.ui.showPause(false);
      this.ui.showResults(false);
      this.countdownValue = 3;
      this.countdownTimer = 1.0;
      this.hud.showCountdown('3');
      this.audio.stopEngine();
      this.setupGhostForTrack(this.trackDef.id);
      this.syncMusic();
      this.cameraRig.update(this.player, 0.016);
    } catch (err) {
      console.error(err);
      this.ui.showError('Yarış başlatılamadı. Lütfen tekrar deneyin.');
      this.showMainMenu();
    }
  }

  placeCarsOnGrid() {
    const s0 = this.track.samples[0];
    const back = { x: -s0.tx, z: -s0.tz };
    const right = { x: s0.nx, z: s0.nz };
    for (let i=0;i<this.cars.length;i++) {
      const row = Math.floor(i/2);
      const col = i%2 === 0 ? -1 : 1;
      const x = s0.x + right.x * (col * 3.2) + back.x * (row * 7 + 6);
      const z = s0.z + right.z * (col * 3.2) + back.z * (row * 7 + 6);
      const yaw = Math.atan2(s0.tx, s0.tz);
      this.cars[i].reset({x, z}, yaw);
      if (this.cars[i].aiController) this.cars[i].aiController.reset(this.track);
    }
  }

  startExplore() {
    try {
      this.clearWorld();
      if (this.menuSceneGroup) this.menuSceneGroup.visible = false;
      this.mode = 'explore';
      this.raceTime = 0;
      this.rewardsGiven = false;
      this.exploreCollected = { ...(this.save.explore.discovered || {}) };

      // build open world
      this.exploreGroup = new THREE.Group();
      this.renderer.scene.add(this.exploreGroup);
      const def = EXPLORE_CONFIG;
      this.renderer.applyEnvironment(def);
      // ground
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(900,900), new THREE.MeshStandardMaterial({color:def.ground, roughness:1}));
      ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; this.exploreGroup.add(ground);
      // roads grid-ish
      const roadMat = new THREE.MeshStandardMaterial({color:def.road, roughness:0.9, metalness:0.05});
      const road1 = new THREE.Mesh(new THREE.PlaneGeometry(26,700), roadMat); road1.rotation.x=-Math.PI/2; road1.position.y=0.02; road1.receiveShadow=true; this.exploreGroup.add(road1);
      const road2 = new THREE.Mesh(new THREE.PlaneGeometry(700,26), roadMat); road2.rotation.x=-Math.PI/2; road2.position.y=0.02; road2.receiveShadow=true; this.exploreGroup.add(road2);
      const loop = new THREE.Mesh(new THREE.RingGeometry(150,176,64), roadMat); loop.rotation.x=-Math.PI/2; loop.position.y=0.02; loop.receiveShadow=true; this.exploreGroup.add(loop);
      // markings
      for(let z=-340;z<=340;z+=14){ const m=new THREE.Mesh(new THREE.PlaneGeometry(0.7,5), new THREE.MeshBasicMaterial({color:0xffd166})); m.rotation.x=-Math.PI/2; m.position.set(0,0.03,z); this.exploreGroup.add(m); }
      for(let x=-340;x<=340;x+=14){ const m=new THREE.Mesh(new THREE.PlaneGeometry(5,0.7), new THREE.MeshBasicMaterial({color:0xffd166})); m.rotation.x=-Math.PI/2; m.position.set(x,0.03,0); this.exploreGroup.add(m); }

      // props
      const rand=(a,b)=>a+Math.random()*(b-a);
      for(let i=0;i<120;i++){
        const tree=new THREE.Group();
        const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.25,0.35,1.8,7), new THREE.MeshStandardMaterial({color:0x7a5230, roughness:1}));
        trunk.position.y=0.9; trunk.castShadow=true; tree.add(trunk);
        const leaves=new THREE.Mesh(new THREE.ConeGeometry(1.2,2.8,7), new THREE.MeshStandardMaterial({color:0x3f8f4f, roughness:1}));
        leaves.position.y=2.8; leaves.castShadow=true; tree.add(leaves);
        const a=Math.random()*Math.PI*2; const d=40+Math.random()*300;
        tree.position.set(Math.cos(a)*d,0,Math.sin(a)*d);
        // avoid roads
        if (Math.abs(tree.position.x)<20 || Math.abs(tree.position.z)<20) { tree.position.x += 40; }
        this.exploreGroup.add(tree);
      }
      // simple buildings / landmarks
      for(let i=0;i<20;i++){
        const w=rand(8,18), h=rand(8,28), d=rand(8,18);
        const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), new THREE.MeshStandardMaterial({color:new THREE.Color().setHSL(0.55,0.08,0.25+Math.random()*0.2), roughness:0.75}));
        const side=i%2===0?-1:1;
        b.position.set(side*rand(35,120), h/2, rand(-260,260));
        if (Math.abs(b.position.z) < 25) b.position.z += 50*side;
        b.castShadow=true; b.receiveShadow=true; this.exploreGroup.add(b);
      }

      // zones
      this.exploreZones = [];
      for (const z of def.zones) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(z.radius-1.2, z.radius, 48), new THREE.MeshBasicMaterial({color:new THREE.Color(z.color), side:THREE.DoubleSide, transparent:true, opacity:0.85}));
        ring.rotation.x=-Math.PI/2; ring.position.set(z.x,0.06,z.z); this.exploreGroup.add(ring);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6,0.6,6,12), new THREE.MeshStandardMaterial({color:z.color, emissive:new THREE.Color(z.color), emissiveIntensity:0.4, roughness:0.4}));
        pillar.position.set(z.x,3,z.z); this.exploreGroup.add(pillar);
        const beacon = new THREE.PointLight(new THREE.Color(z.color), 1.2, 50, 2); beacon.position.set(z.x,6,z.z); this.exploreGroup.add(beacon);
        // label sprite
        const label = this.makeLabelSprite(z.name);
        label.position.set(z.x,8,z.z); this.exploreGroup.add(label);
        this.exploreZones.push({ ...z, ring, pillar, beacon, label, discovered: !!this.save.explore.discovered[z.id] });
      }

      // boundaries markers
      const wallMat=new THREE.MeshStandardMaterial({color:0x8892a0, roughness:0.8});
      for(let i=0;i<36;i++){
        const a=(i/36)*Math.PI*2; const r=360;
        const post=new THREE.Mesh(new THREE.BoxGeometry(1,2.5,1), wallMat);
        post.position.set(Math.cos(a)*r,1.25,Math.sin(a)*r); this.exploreGroup.add(post);
      }

      // player car
      const playerDef = this.getPlayerCarDef();
      const playerStats = this.getPlayerStats();
      this.player = new Car(playerDef, playerStats, { isPlayer:true, name:'Sen' });
      this.player.reset({x:0,z:-40}, 0);
      this.cars = [this.player];
      this.renderer.scene.add(this.player.group);

      // make a fake track for minimap bounds (sample circle)
      this.track = { samples: Array.from({length:80}, (_,i)=>{ const a=(i/80)*Math.PI*2; return {x:Math.cos(a)*260,z:Math.sin(a)*260,s:0,tx:0,tz:1,nx:1,nz:0}; }), totalLen:1, checkpoints:[], width:30, half:15, closed:true };

      this.state = 'explore';
      this.hud.show();
      this.hud.setRaceName('Keşif Modu');
      this.hud.setLap(1,1);
      this.hud.setPos(1,1);
      this.hud.setCheck(Object.values(this.save.explore.discovered||{}).filter(Boolean).length, this.exploreZones.length);
      this.hud.showMessage('Keşif alanına hoş geldin! İşaretleri bul.', 2600);
      this.touch.show();
      this.ui.hideAllScreens();
      this.ui.showPause(false);
      this.ui.showResults(false);
      this.syncMusic();
      this.cameraRig.update(this.player, 0.016);
    } catch (err) {
      console.error(err);
      this.ui.showError('Keşif modu başlatılamadı.');
      this.showMainMenu();
    }
  }

  makeLabelSprite(text) {
    const c=document.createElement('canvas'); c.width=256; c.height=64;
    const ctx=c.getContext('2d');
    ctx.fillStyle='rgba(10,16,30,0.7)'; ctx.fillRect(0,0,256,64);
    ctx.strokeStyle='rgba(255,255,255,0.25)'; ctx.strokeRect(2,2,252,60);
    ctx.fillStyle='#ffffff'; ctx.font='bold 28px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(text,128,34);
    const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.SpriteMaterial({map:tex, transparent:true});
    const sp=new THREE.Sprite(mat);
    sp.scale.set(10,2.5,1);
    return sp;
  }

  pause() {
    if (this.state !== 'racing' && this.state !== 'explore' && this.state !== 'countdown') return;
    this.prevState = this.state;
    this.state = 'paused';
    this.ui.showPause(true);
    this.touch.hide();
    this.audio.stopEngine();
    this.audio.stopMusic();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.ui.showPause(false);
    this.state = this.prevState || 'racing';
    this.touch.show();
    this.syncMusic();
  }

  restartRace() {
    this.ui.showResults(false);
    this.ui.showPause(false);
    if (this.mode === 'explore') this.startExplore();
    else if (this.trackDef) this.startRace(this.trackDef.id, this.mode);
    else this.showMainMenu();
  }

  quitToMenu() {
    this.ui.showResults(false);
    this.ui.showPause(false);
    this.showMainMenu();
  }

  nextAfterResults() {
    this.ui.showResults(false);
    if (this.mode === 'career' && this.pendingNextTrack) {
      this.startRace(this.pendingNextTrack, 'career');
    } else {
      this.showMainMenu();
    }
  }

  debugFinish() {
    if (!this.player || this.mode === 'explore') return;
    this.player.finished = true;
    this.player.finishTime = this.raceTime + 0.1;
    this.player.lap = this.raceLaps + 1;
    // mark others behind
    this.cars.forEach((c,i)=>{ if(c!==this.player && !c.finished){ c.finished=true; c.finishTime=this.raceTime + 1 + i*0.3; } });
    this.endRace();
  }

  // Debug: advance simulation without waiting real time (no-op in production unless debug=1)
  tick(seconds = 1/60) {
    if (!this.debug) return;
    const steps = Math.max(1, Math.round(seconds / (1/60)));
    for (let i=0;i<steps;i++) {
      this.update(1/60, (this._debugTime = (this._debugTime||0) + 1/60));
    }
    // Render once: rendering every simulated step made automated QA very slow.
    this.render();
  }

  update(dt, timeSec) {
    this.menuCamAngle += dt * 0.15;
    if (this.state === 'menu') {
      // orbit camera around menu car
      const r = 12;
      const x = Math.cos(this.menuCamAngle) * r;
      const z = Math.sin(this.menuCamAngle) * r;
      this.renderer.camera.position.set(x, 5.5, z);
      this.renderer.camera.lookAt(0, 1.0, 0);
      if (this.menuCarPreview) this.menuCarPreview.group.rotation.y += dt * 0.4;
      return;
    }

    if (this.state === 'paused' || this.state === 'results') {
      return;
    }

    if (this.state === 'countdown') {
      this.countdownTimer -= dt;
      if (this.countdownTimer <= 0) {
        this.countdownValue -= 1;
        if (this.countdownValue > 0) {
          this.hud.showCountdown(String(this.countdownValue));
          this.countdownTimer = 1.0;
          this.audio.playUi();
        } else if (this.countdownValue === 0) {
          this.hud.showCountdown('BAŞLA!');
          this.countdownTimer = 0.7;
          this.audio.playReward();
        } else {
          this.hud.hideCountdown();
          this.state = 'racing';
          if (this.player) this.player.lapStartTime = this.raceTime;
          this.syncMusic();
        }
      }
      // keep camera on player
      if (this.player) this.cameraRig.update(this.player, dt);
      return;
    }

    if (this.state === 'racing') this.updateRace(dt);
    if (this.state === 'explore') this.updateExplore(dt);
  }

  getInput() {
    const kb = this.keys;
    const touch = this.touch.getState();
    const left = kb['ArrowLeft'] || kb['KeyA'] || touch.steer < -0.2;
    const right = kb['ArrowRight'] || kb['KeyD'] || touch.steer > 0.2;
    const throttle = (kb['ArrowUp'] || kb['KeyW'] || touch.throttle > 0.2) ? 1 : 0;
    const brake = (kb['ArrowDown'] || kb['KeyS'] || touch.brake > 0.2) ? 1 : 0;
    const drift = !!(kb['ShiftLeft'] || kb['ShiftRight'] || touch.drift);
    const nitro = !!(kb['Space'] || (kb['KeyN'] && !this.debug) || touch.nitro);
    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;
    if (touch.steer) steer = touch.steer;
    const sens = this.save.settings.sensitivity || 1;
    steer = clamp(steer * sens, -1, 1);
    return { throttle, brake, steer, drift, nitro };
  }

  updateRace(dt) {
    this.raceTime += dt;
    const playerInput = this.getInput();

    // update AI
    for (const car of this.cars) {
      let ctrl;
      if (car.isPlayer) ctrl = playerInput;
      else ctrl = car.aiController ? car.aiController.update(dt) : {throttle:0.5,brake:0,steer:0,drift:false,nitro:false};
      const info = nearestTrackInfo(this.track, car.pos);
      const offRoad = Math.abs(info.lateral) > this.track.half * 0.9;
      car.applyControl(ctrl, dt, offRoad ? 0.72 : 1);
      const constraint = constrainToTrack(car, this.track);
      if (constraint.collided && car.collisionCooldown <= 0) {
        car.collisionCooldown = 0.4;
        if (car.isPlayer) {
          this.audio.playCollision(0.8);
          this.cameraRig.hit(0.35);
          this.particles.burst({x:car.pos.x, y:0.8, z:car.pos.z}, 0xffcc66, 6, 2.5);
        }
      }
      car.collisionCooldown = Math.max(0, car.collisionCooldown - dt);
      this.updateRaceProgress(car, info);
    }

    // collisions between cars
    const hits = resolveCarCollisions(this.cars);
    for (const hit of hits) {
      if ((hit.a.isPlayer || hit.b.isPlayer) && this.player.collisionCooldown <= 0) {
        this.audio.playCollision(hit.strength);
        this.cameraRig.hit(0.25 * hit.strength);
        this.particles.burst({x:hit.x,y:0.8,z:hit.z}, 0xffffff, 8, 3);
        this.player.collisionCooldown = 0.25;
      }
    }

    this.updateStandings();
    this.particles.update(dt);
    this.cameraRig.update(this.player, dt);
    this.captureGhostFrame(dt);
    this.updateGhostPlayback(dt);

    // HUD
    this.hud.setSpeed(this.player.getSpeedKmh());
    this.hud.setNitro(this.player.nitro);
    this.hud.setPos(this.player.place, this.cars.length);
    this.hud.setLap(Math.min(this.player.lap, this.raceLaps), this.raceLaps);
    const cpCount = this.track.checkpoints.length;
    // Show the checkpoint we are heading to (1..N), not the raw ever-growing counter.
    this.hud.setCheck(cpCount ? ((this.player.nextCheckpoint % cpCount) + 1) : 0, cpCount);
    this.hud.drawMinimap(this.track, this.cars, this.player, this.track.checkpoints);

    // audio
    const speedRatio = Math.min(1, Math.abs(this.player.speed) / this.player.maxSpeedMs());
    this.audio.updateEngine(speedRatio, this.getInput().throttle, this.player.drift, this.player.nitroActive);
    if (this.player.drift && Math.abs(this.player.speed) > 10) {
      if (Math.random() < 0.3) this.audio.playSkid(clamp(Math.abs(this.player.speed)/40, 0.2, 1));
    }

    // finish check
    if (this.player.finished && !this.rewardsGiven) {
      // wait a bit so AI can finish / or end after delay
      this.finishDelay = (this.finishDelay || 0) + dt;
      if (this.finishDelay > 1.2 || this.cars.every(c=>c.finished)) this.endRace();
    } else {
      this.finishDelay = 0;
    }
  }

  updateRaceProgress(car, info) {
    const track = this.track;
    const total = track.totalLen;
    // lap detection using s wrap
    const prevS = car.lastS;
    const curS = info.s;
    // forward wrap
    if (prevS > total * 0.7 && curS < total * 0.3 && car._armedLap) {
      const lapTime = this.raceTime - (car.lapStartTime || 0);
      if (car.isPlayer) {
        const res = this.finishGhostLap(lapTime);
        if (res?.newRecord) {
          this.raceGhostNewRecord = true;
          this.hud.showMessage(`Yeni rekor tur! ${formatTime(lapTime)}`, 2400);
        } else this.hud.showMessage(`Tur ${Math.min(car.lap + 1, this.raceLaps)}/${this.raceLaps} · ${formatTime(lapTime)}`, 1800);
        this.startGhostLapRecording();
        car.bestLap = (!car.bestLap || lapTime < car.bestLap) ? lapTime : car.bestLap;
      }
      car.lap += 1;
      car.lapStartTime = this.raceTime;
      car._armedLap = false;
      if (car.lap > this.raceLaps && !car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
        if (car.isPlayer) this.hud.showMessage('Bitiş! Yarış tamamlandı.', 2200);
      }
    }
    // arm lap after passing mid track
    if (curS > total * 0.3 && curS < total * 0.7) car._armedLap = true;
    car.lastS = curS;

    // checkpoint
    const cp = track.checkpoints[car.nextCheckpoint % track.checkpoints.length];
    if (cp) {
      const dx = car.pos.x - cp.x, dz = car.pos.z - cp.z;
      const d = Math.sqrt(dx*dx+dz*dz);
      if (d < cp.radius) {
        car.nextCheckpoint += 1;
        if (car.isPlayer && this.state==='racing') this.audio.playUi();
      }
    }

    car.totalProgress = (Math.min(car.lap, this.raceLaps+1)-1) * total + curS - (car.finished ? 0 : 0);
    // small penalty for being off-road
    if (Math.abs(info.lateral) > track.half - 0.5) car.totalProgress -= 0.5;
  }

  updateStandings() {
    const sorted = [...this.cars].sort((a,b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((c,i)=>{ c.place = i+1; });
  }

  endRace() {
    if (this.rewardsGiven) return;
    this.rewardsGiven = true;
    this.state = 'results';
    this.audio.stopEngine();
    this.audio.stopMusic();
    this.touch.hide();
    this.hud.hide();

    this.updateStandings();
    const playerPos = this.player.place;
    const base = this.trackDef.reward || 1500;
    const posMult = [1.0, 0.72, 0.55, 0.42, 0.34, 0.28, 0.24, 0.2][playerPos-1] || 0.15;
    const reward = Math.round(base * posMult + 200);
    this.save.money += reward;
    this.save.stats.races = (this.save.stats.races||0) + 1;
    if (playerPos === 1) this.save.stats.wins = (this.save.stats.wins||0) + 1;
    // best lap info
    const bestLap = this.player.bestLap || null;
    const ghostBest = this.save.ghosts?.[this.trackDef.id]?.bestLapTime || null;
    const newRecord = !!bestLap && this.raceGhostNewRecord;

    // career unlock/progress
    let nextLabel = 'Devam';
    this.pendingNextTrack = null;
    if (this.mode === 'career') {
      const curId = this.trackDef.id;
      const st = this.save.career[curId] || (this.save.career[curId] = {});
      st.completed = st.completed || playerPos <= 3;
      if (!st.bestPos || playerPos < st.bestPos) st.bestPos = playerPos;
      if (this.player.finishTime && (!st.bestTime || this.player.finishTime < st.bestTime)) st.bestTime = this.player.finishTime;
      // unlock next if podium
      const idx = TRACKS.findIndex(t=>t.id===curId);
      const next = TRACKS[idx+1];
      if (playerPos <= 3 && next) {
        const ns = this.save.career[next.id] || (this.save.career[next.id] = {});
        if (!ns.unlocked) { ns.unlocked = true; this.ui.showToast(`${next.name} kariyerde açıldı!`, 2600); }
        this.pendingNextTrack = next.id;
        nextLabel = 'Sonraki Yarış';
      } else if (next && this.save.career[next.id]?.unlocked) {
        this.pendingNextTrack = next.id;
        nextLabel = 'Sonraki Yarış';
      }
    }

    this.persist();
    this.ui.updateMoney();

    const rows = [...this.cars]
      .sort((a,b)=>a.place-b.place)
      .map((c)=>({
        pos: c.place,
        name: c.isPlayer ? 'Sen' : c.name,
        time: c.finishTime ? formatTime(c.finishTime) : 'Yarışı tamamlamadı',
        me: c.isPlayer,
      }));

    const bestLapText = bestLap ? `En iyi tur: ${formatTime(bestLap)}${newRecord ? ' (YENİ REKOR!)' : ''}` : 'En iyi tur: -';
    const ghostText = (!newRecord && ghostBest) ? ` · Hayalet rekor: ${formatTime(ghostBest)}` : '';
    this.ui.showResultsData({
      title: playerPos === 1 ? 'Kazandın!' : (playerPos <= 3 ? 'Podyum!' : 'Yarış Bitti'),
      subtitle: `${this.trackDef.name} · Süre: ${formatTime(this.player.finishTime || this.raceTime)} · ${bestLapText}${ghostText}`,
      rows,
      rewardText: `Kazanç: ${formatMoney(reward)}`,
      nextLabel,
    });
    if (playerPos <= 3) this.audio.playReward();
  }

  updateExplore(dt) {
    const ctrl = this.getInput();
    this.player.applyControl(ctrl, dt, 1);
    // keep in bounds
    const maxR = 360;
    const d = Math.sqrt(this.player.pos.x*this.player.pos.x + this.player.pos.z*this.player.pos.z);
    if (d > maxR) {
      const nx = this.player.pos.x/d, nz=this.player.pos.z/d;
      this.player.pos.x = nx*maxR; this.player.pos.z = nz*maxR;
      this.player.speed *= 0.8;
      this.player.vel.x *= 0.8; this.player.vel.z *= 0.8;
    }
    // simple prop collision (buildings/posts approximated by none for perf; boundary handled)
    this.player.syncMesh();
    this.particles.update(dt);
    this.cameraRig.update(this.player, dt);

    // zone detection
    for (const z of this.exploreZones) {
      const dx=this.player.pos.x-z.x, dz=this.player.pos.z-z.z;
      const dist=Math.sqrt(dx*dx+dz*dz);
      const near = dist < z.radius + 2;
      z.pillar.material.emissiveIntensity = near ? 1.2 : 0.4;
      z.ring.material.opacity = near ? 1 : 0.7;
      if (dist < z.radius && !this.save.explore.discovered[z.id]) {
        this.save.explore.discovered[z.id] = true;
        const reward = z.reward || 500;
        let unlockedName = '';
        let gotReward = false;
        if (!this.save.explore.rewards[z.id]) {
          this.save.explore.rewards[z.id] = true;
          this.save.money += reward;
          gotReward = true;
          this.audio.playReward();
        }
        // unlock track
        const ts = this.save.career[z.unlockTrack];
        if (ts && !ts.unlocked) {
          ts.unlocked = true;
          unlockedName = getTrackById(z.unlockTrack).name;
        }
        const rewardText = gotReward ? ` +${formatMoney(reward)}` : '';
        this.ui.showToast(`${z.name} keşfedildi!${rewardText}${unlockedName ? ` · ${unlockedName} açıldı!` : ''}`, 3200);
        this.persist();
        this.ui.updateMoney();
        this.hud.setCheck(Object.values(this.save.explore.discovered).filter(Boolean).length, this.exploreZones.length);
      }
    }

    // HUD
    this.hud.setSpeed(this.player.getSpeedKmh());
    this.hud.setNitro(this.player.nitro);
    this.hud.setPos(1,1);
    this.hud.setLap(1,1);
    this.hud.setCheck(Object.values(this.save.explore.discovered).filter(Boolean).length, this.exploreZones.length);
    // minimap for explore: show zones as checkpoints
    const fakeTrack = { samples: Array.from({length:120}, (_,i)=>{ const a=(i/120)*Math.PI*2; return {x:Math.cos(a)*360,z:Math.sin(a)*360}; }), closed:true };
    this.hud.drawMinimap(fakeTrack, [this.player], this.player, this.exploreZones.map(z=>({x:z.x,z:z.z})));

    const speedRatio = Math.min(1, Math.abs(this.player.speed) / this.player.maxSpeedMs());
    this.audio.updateEngine(speedRatio, ctrl.throttle, this.player.drift, this.player.nitroActive);
  }

  render() {
    try { this.renderer.render(); } catch (e) { /* ignore */ }
  }
}
