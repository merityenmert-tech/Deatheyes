import * as THREE from '../lib/three.module.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.webglOk = true;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
      this.webglOk = false;
      this.renderer = null;
      this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 1400);
      this.camera.position.set(0, 20, 30);
      this.ambient = { intensity: 0.7 };
      this.sun = { position: {set(){}}, target:{position:{set(){}}, updateMatrixWorld(){}}, castShadow:false, shadow:{mapSize:{set(){}},camera:{left:0,right:0,top:0,bottom:0,near:0,far:0}} , color:{setHex(){}}, intensity:1 };
      this.hemi = { color:{setHex(){}}, groundColor:{setHex(){}}, intensity:0.35 };
      this.env = { sky: 0x87ceeb, fogD: 0.002 };
      this.quality = 'medium';
      this._look = null;
      console.warn('WebGL kullanılamadı:', e);
      return;
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 1400);
    this.camera.position.set(0, 20, 30);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.7);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.2);
    this.sun.position.set(80, 120, 40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -120;
    this.sun.shadow.camera.right = 120;
    this.sun.shadow.camera.top = 120;
    this.sun.shadow.camera.bottom = -120;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 350;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x445522, 0.35);
    this.scene.add(this.hemi);

    // boya ve camlarda yansıma için basit stüdyo ortamı
    const studio = new THREE.Scene();
    studio.background = new THREE.Color(0x5a6a85);
    const panel = (c, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
    panel(0xffffff, 14, 14, 0, 10, 0); panel(0xffffff, 3, 8, 10, 2, 3); panel(0xbfd9ff, 3, 8, -10, 2, -3); panel(0xffb27a, 10, 2, 0, 1, -10); panel(0x20242c, 40, 40, 0, -6, 0);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(studio, 0.04).texture;
    pmrem.dispose();

    this.env = { sky: 0x87ceeb, fogD: 0.002 };
    this.scene.background = new THREE.Color(this.env.sky);
    this.scene.fog = new THREE.FogExp2(this.env.sky, this.env.fogD);

    this.quality = 'medium';
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.quality = q;
    const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 1.5 : q === 'medium' ? 1.1 : 0.85);
    if(this.renderer) this.renderer.setPixelRatio(dpr);
    if(this.renderer) this.renderer.shadowMap.enabled = q !== 'low';
    if(this.sun) this.sun.castShadow = q !== 'low';
    const map = q === 'high' ? 2048 : 1024;
    if(this.sun.shadow?.mapSize?.set) this.sun.shadow.mapSize.set(map, map);
    if(this.renderer) this.renderer.toneMappingExposure = q === 'high' ? 1.1 : q === 'medium' ? 1.05 : 0.95;
    this.resize();
  }

  applyEnvironment(def) {
    const sky = def.sky ?? 0x87ceeb;
    const hex = (n) => '#' + new THREE.Color(n).getHexString();
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, hex(sky)); g.addColorStop(0.55, hex(def.horizon ?? def.fog ?? sky)); g.addColorStop(1, hex(def.fog ?? sky));
    x.fillStyle = g; x.fillRect(0, 0, 4, 256);
    if (this.scene.background?.isTexture) this.scene.background.dispose();
    this.scene.background = new THREE.CanvasTexture(c);
    this.scene.background.colorSpace = THREE.SRGBColorSpace;
    this.scene.environmentIntensity = def.theme === 'night' ? 0.45 : 0.7;
    this.scene.fog = new THREE.FogExp2(def.fog ?? sky, def.fogD ?? 0.002);
    if (this.ambient) this.ambient.intensity = (def.amb ?? 0.7) * 0.7;
    if (this.sun?.color?.setHex) this.sun.color.setHex(def.sun?.color ?? 0xffffff);
    if (this.sun) this.sun.intensity = def.sun?.intensity ?? 1.2;
    const p = def.sun?.pos || [80,120,40];
    if (this.sun?.position?.set) this.sun.position.set(p[0],p[1],p[2]);
    if (this.hemi?.color?.setHex) this.hemi.color.setHex(sky);
    if (this.hemi?.groundColor?.setHex) this.hemi.groundColor.setHex(def.ground ?? 0x445522);
    if (this.hemi) this.hemi.intensity = def.theme === 'night' ? 0.15 : 0.35;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if(this.renderer) this.renderer.setSize(w, h, false);
  }

  follow(targetPos, targetYaw, speedRatio, dt) {
    // targetPos: {x,y,z}, targetYaw in radians
    const dist = 8.5 + speedRatio * 4.5;
    const height = 3.8 + speedRatio * 1.2;
    const behindX = targetPos.x - Math.sin(targetYaw) * dist;
    const behindZ = targetPos.z - Math.cos(targetYaw) * dist;
    const desired = new THREE.Vector3(behindX, targetPos.y + height, behindZ);
    const lerp = 1 - Math.exp(-4.5 * dt);
    this.camera.position.lerp(desired, lerp);
    const look = new THREE.Vector3(targetPos.x + Math.sin(targetYaw) * 6, targetPos.y + 1.2, targetPos.z + Math.cos(targetYaw) * 6);
    if (!this._look) this._look = look.clone();
    this._look.lerp(look, 1 - Math.exp(-6 * dt));
    this.camera.lookAt(this._look);

    const baseFov = 58;
    const targetFov = baseFov + speedRatio * 14;
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-3 * dt));
    this.camera.updateProjectionMatrix();

    // move shadow camera with player
    this.sun.target.position.set(targetPos.x, 0, targetPos.z);
    this.sun.target.updateMatrixWorld();
    this.sun.position.set(targetPos.x + 80, 120, targetPos.z + 40);
  }

  render() { if (this.renderer) this.renderer.render(this.scene, this.camera); }
}
