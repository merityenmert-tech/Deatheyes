import * as THREE from '../lib/three.module.js';
import { mergeGeos } from '../utils/geo.js';
import { clamp, wrapAngle } from '../utils/math.js';

// Yan profil parametreleri: kaput/bagaj yüksekliği, kabin başlangıç-bitiş (boyun oranı), tavan yüksekliği
const STYLES = {
  'Hatchback':  { hood:.80, deck:.92, c0:-.47, r0:-.38, r1:.02, c1:.22, roof:.60, wing:0 },
  'Sedan':      { hood:.82, deck:.90, c0:-.34, r0:-.20, r1:.06, c1:.23, roof:.55, wing:0 },
  'Coupe':      { hood:.76, deck:.86, c0:-.38, r0:-.18, r1:.02, c1:.20, roof:.50, wing:1 },
  'Sport':      { hood:.68, deck:.86, c0:-.36, r0:-.17, r1:.01, c1:.22, roof:.46, wing:1 },
  'Muscle':     { hood:.86, deck:.92, c0:-.34, r0:-.22, r1:-.02, c1:.12, roof:.50, wing:1 },
  'Super Sport':{ hood:.60, deck:.84, c0:-.34, r0:-.12, r1:.06, c1:.28, roof:.43, wing:2 },
  'SUV':        { hood:1.0, deck:1.08, c0:-.48, r0:-.44, r1:.08, c1:.22, roof:.70, wing:0 },
  'Off-Road':   { hood:1.04, deck:1.08, c0:-.46, r0:-.43, r1:.07, c1:.17, roof:.72, wing:0 },
  'Elektrik':   { hood:.70, deck:.90, c0:-.45, r0:-.20, r1:.06, c1:.31, roof:.52, wing:0 },
  'Hyper':      { hood:.56, deck:.82, c0:-.32, r0:-.10, r1:.08, c1:.30, roof:.41, wing:2 },
  'Gece Yarış': { hood:.64, deck:.86, c0:-.36, r0:-.15, r1:.04, c1:.26, roof:.44, wing:2 },
  'Ralli':      { hood:.82, deck:.96, c0:-.45, r0:-.37, r1:.04, c1:.21, roof:.58, wing:2 },
};

function sideExtrude(shape, width, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel*2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 });
  geo.rotateY(-Math.PI/2);
  geo.translate((width - bevel*2)/2, 0, 0);
  return geo;
}

function pinch(geo, fn) {
  const p = geo.attributes.position;
  for (let i=0;i<p.count;i++) p.setX(i, p.getX(i) * fn(p.getY(i), p.getZ(i)));
  geo.computeVertexNormals();
  return geo;
}

export function createCarMesh(def) {
  const group = new THREE.Group();
  const b = def.body, st = STYLES[def.type] || STYLES.Sedan;
  const W = b.w, L = b.l, R = b.wheel * 1.06;
  const sill = R * 0.62, hood = sill + st.hood * 0.62, deck = sill + st.deck * 0.62, roof = deck + st.roof;
  const zf = L*0.32, zr = -L*0.31, arch = R + 0.07;

  const bins = new Map();
  const add = (mat, geo, x=0, y=0, z=0, rx=0, ry=0, rz=0) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x,y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)), new THREE.Vector3(1,1,1));
    geo.applyMatrix4(m);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(geo);
  };
  const paint = new THREE.MeshPhysicalMaterial({ color: def.color, metalness: 0.65, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.6, metalness: 0.4 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1520, metalness: 0.9, roughness: 0.06, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.18, metalness: 1 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 1.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2d2d, emissive: 0xff1a1a, emissiveIntensity: 0.6 });
  const plate = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.5 });

  // alt gövde (tekerlek boşluklu)
  const s = new THREE.Shape();
  s.moveTo(-L/2+0.08, sill);
  s.lineTo(zr-arch, sill); s.absarc(zr, sill, arch, Math.PI, 0, true);
  s.lineTo(zf-arch, sill); s.absarc(zf, sill, arch, Math.PI, 0, true);
  s.lineTo(L/2-0.14, sill);
  s.quadraticCurveTo(L/2+0.02, sill+0.04, L/2, sill+0.26);
  s.quadraticCurveTo(L/2-0.02, hood-0.08, L/2-0.3, hood-0.04);
  s.quadraticCurveTo(L*0.32, hood+0.08, L*st.c1, deck);
  s.lineTo(L*st.c0, deck+0.02);
  s.quadraticCurveTo(-L/2+0.04, deck+0.03, -L/2, deck-0.16);
  s.lineTo(-L/2, sill+0.18);
  s.quadraticCurveTo(-L/2, sill, -L/2+0.08, sill);
  add(paint, pinch(sideExtrude(s, W, 0.13), (y,z) => 1 - 0.14*Math.pow(Math.abs(z)/(L/2), 4)));

  // cam kabini ve tavan
  const taper = (y) => 1 - 0.24*Math.max(0, (y-deck)/st.roof);
  const g = new THREE.Shape();
  g.moveTo(L*st.c0, deck-0.04);
  g.quadraticCurveTo(L*(st.r0-0.03), roof-0.04, L*st.r0, roof-0.03);
  g.quadraticCurveTo(L*(st.r0+st.r1)/2, roof+0.04, L*st.r1, roof-0.03);
  g.lineTo(L*st.c1, deck-0.04);
  add(glass, pinch(sideExtrude(g, W*0.86, 0.07), taper));
  const t = new THREE.Shape();
  t.moveTo(L*st.r0, roof-0.05);
  t.quadraticCurveTo(L*(st.r0+st.r1)/2, roof+0.04, L*st.r1, roof-0.05);
  t.quadraticCurveTo(L*(st.r0+st.r1)/2, roof+0.11, L*st.r0, roof-0.05);
  add(paint, pinch(sideExtrude(t, W*0.7, 0.03), () => 0.96));
  const bz = L*(st.r0+st.r1)/2;
  for (const side of [-1,1]) {
    add(paint, new THREE.BoxGeometry(0.05, st.roof, 0.12), side*W*0.375, deck+st.roof*0.46, bz, 0, 0, side*0.24);
    // aynalar, kapı kolu, marşpiyel, çamurluk kenarı
    add(paint, new THREE.BoxGeometry(0.24, 0.13, 0.15), side*(W/2+0.07), deck+0.12, L*st.c1-0.12);
    add(chrome, new THREE.BoxGeometry(0.03, 0.04, 0.2), side*(W/2-0.005), deck-0.14, bz-0.12);
    add(dark, new THREE.BoxGeometry(0.1, 0.14, zf-zr-arch*2), side*(W/2-0.06), sill+0.04, (zf+zr)/2);
    for (const z of [zf,zr]) add(dark, new THREE.TorusGeometry(arch, 0.035, 5, 14, Math.PI), side*(W/2*0.95), sill, z, 0, Math.PI/2);
    add(lightMat, new THREE.BoxGeometry(W*0.22, 0.09, 0.1), side*W*0.27, hood-0.17, L/2-0.06, 0, side*0.2);
    add(tailMat, new THREE.BoxGeometry(W*0.28, 0.09, 0.07), side*W*0.25, deck-0.2, -L/2-0.005);
    add(chrome, new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), side*W*0.28, sill+0.07, -L/2+0.02, Math.PI/2);
  }
  add(dark, new THREE.BoxGeometry(W*0.46, 0.17, 0.08), 0, sill+0.2, L/2-0.02);
  add(chrome, new THREE.BoxGeometry(W*0.48, 0.025, 0.09), 0, sill+0.3, L/2-0.02);
  add(dark, new THREE.BoxGeometry(W*0.9, 0.09, 0.3), 0, sill, L/2-0.14);
  add(dark, new THREE.BoxGeometry(W*0.82, 0.16, 0.2), 0, sill+0.05, -L/2+0.08);
  add(plate, new THREE.BoxGeometry(0.46, 0.12, 0.02), 0, sill+0.25, -L/2-0.02);
  add(plate, new THREE.BoxGeometry(0.46, 0.11, 0.02), 0, sill+0.08, L/2+0.02);
  if (st.wing) {
    const h = st.wing === 2 ? 0.3 : 0.1;
    add(st.wing === 2 ? dark : paint, new THREE.BoxGeometry(W*0.92, 0.05, 0.32), 0, deck+h, -L/2+0.2, -0.08);
    for (const x of [-W*0.28, W*0.28]) add(dark, new THREE.BoxGeometry(0.06, h, 0.14), x, deck+h/2, -L/2+0.22);
  }
  if (def.type === 'Off-Road' || def.type === 'SUV') for (const x of [-W*0.3, W*0.3]) add(dark, new THREE.BoxGeometry(0.07, 0.07, L*0.4), x, roof+0.1, bz);
  if (def.type === 'Muscle') add(dark, new THREE.BoxGeometry(0.55, 0.12, 0.7), 0, hood+0.1, L*0.28);

  for (const [mat, geos] of bins) group.add(new THREE.Mesh(mergeGeos(geos), mat));

  // tekerlekler: lastik + çok kollu jant
  const tire = new THREE.LatheGeometry([[R*0.64,-0.15],[R*0.9,-0.16],[R,-0.1],[R,0.1],[R*0.9,0.16],[R*0.64,0.15]].map(p=>new THREE.Vector2(p[0],p[1])), 24);
  tire.rotateZ(Math.PI/2);
  const rimParts = [];
  const part = (geo) => { rimParts.push(geo); return geo; };
  for (const x of [-0.13, 0.13]) {
    part(new THREE.TorusGeometry(R*0.62, 0.028, 6, 24)).rotateY(Math.PI/2).translate(x,0,0);
    part(new THREE.CylinderGeometry(R*0.16, R*0.16, 0.06, 10)).rotateZ(Math.PI/2).translate(x,0,0);
    for (let k=0;k<7;k++) part(new THREE.BoxGeometry(0.03, R*0.56, 0.055)).translate(0, R*0.34, 0).rotateX(k/7*Math.PI*2).translate(x,0,0);
  }
  const rimGeo = mergeGeos(rimParts);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.92, side: THREE.DoubleSide });
  const wheels = [];
  for (const [sx, z] of [[-1,zf],[1,zf],[-1,zr],[1,zr]]) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(tire, tireMat), new THREE.Mesh(rimGeo, chrome));
    w.position.set(sx*(W/2-0.1), R, z);
    group.add(w);
    wheels.push(w);
  }

  // nitro alevi
  const glow = new THREE.Group();
  const flame = new THREE.MeshBasicMaterial({ color: 0x55ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const x of [-W*0.28, W*0.28]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.9, 10), flame); f.rotation.x = -Math.PI/2; f.position.set(x, sill+0.07, -L/2-0.5); glow.add(f); }
  glow.visible = false;
  group.add(glow);

  group.traverse((o)=>{ if(o.isMesh && o.material !== flame){ o.castShadow = true; o.receiveShadow = true; } });
  return { group, wheels, glow, tailMat };
}

export class Car {
  constructor(def, stats, options = {}) {
    this.def = def;
    this.stats = stats;
    this.isPlayer = !!options.isPlayer;
    this.name = options.name || def.name;
    this.mesh = createCarMesh(def);
    this.group = this.mesh.group;
    this.pos = { x: 0, y: 0, z: 0 };
    this.yaw = 0; // radians, 0 faces +Z
    this.vel = { x: 0, z: 0 };
    this.speed = 0; // m/s
    this.steerAngle = 0;
    this.nitro = 1;
    this.nitroActive = false;
    this.drift = false;
    this.driftAmount = 0;
    this.radius = Math.max(def.body.w, def.body.l) * 0.45;
    this.finished = false;
    this.finishTime = null;
    this.lap = 1;
    this.nextCheckpoint = 0;
    this.lastS = 0;
    this.totalProgress = 0;
    this.bestLap = null;
    this.lapStartTime = 0;
    this.place = 1;
    this.ai = options.ai || null;
    this.color = def.color;
    this.collisionCooldown = 0;
  }

  reset(pos, yaw) {
    this.pos.x = pos.x; this.pos.y = 0; this.pos.z = pos.z;
    this.yaw = yaw;
    this.vel.x = 0; this.vel.z = 0;
    this.speed = 0; this.steerAngle = 0;
    this.nitro = 1; this.nitroActive = false; this.drift = false; this.driftAmount = 0;
    this.finished = false; this.finishTime = null;
    this.lap = 1; this.nextCheckpoint = 0; this.lastS = 0; this.totalProgress = 0;
    this.bestLap = null; this.lapStartTime = 0;
    this.collisionCooldown = 0;
    this.syncMesh();
  }

  syncMesh() {
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
  }

  getSpeedKmh() { return this.speed * 3.6; }

  applyControl(ctrl, dt, surface = 1) {
    if (this.finished) { ctrl = { throttle:0, brake:0, steer:0, drift:false, nitro:false }; }
    const stats = this.stats;
    // Steering
    const speedFactor = clamp(1 - (Math.abs(this.speed) / (this.maxSpeedMs() * 1.1)) * 0.55, 0.35, 1);
    const steerTarget = (ctrl.steer || 0) * 0.55 * speedFactor * (0.85 + stats.handling/20);
    this.steerAngle += (steerTarget - this.steerAngle) * Math.min(1, dt * 8);

    const drifting = !!ctrl.drift && Math.abs(this.speed) > 8 && Math.abs(ctrl.steer) > 0.15;
    this.drift = drifting;
    if (drifting) this.driftAmount = clamp(this.driftAmount + dt * 1.8, 0, 1);
    else this.driftAmount = clamp(this.driftAmount - dt * 2.5, 0, 1);

    // Nitro
    const wantsNitro = !!ctrl.nitro && this.nitro > 0.02 && (ctrl.throttle > 0.1) && Math.abs(this.speed) > 3;
    this.nitroActive = wantsNitro;
    if (wantsNitro) this.nitro -= dt * (0.18 / (stats.nitroCapacity / 5));
    else this.nitro = clamp(this.nitro + dt * 0.035 * (drifting ? 1.6 : 1), 0, 1);

    const maxSpeed = this.maxSpeedMs() * (this.nitroActive ? (1 + (stats.nitroPower - 5) * 0.012) : 1) * surface;
    const accel = (4.5 + stats.accel * 1.25) * (this.nitroActive ? 1.35 : 1);

    // throttle / brake
    if ((ctrl.throttle || 0) > 0) {
      const t = clamp(ctrl.throttle, 0, 1);
      const target = maxSpeed * t;
      if (this.speed < target) this.speed += accel * dt * (1 - (this.speed / Math.max(20, maxSpeed)) * 0.35);
      else this.speed -= dt * 2.5;
    } else {
      this.speed -= dt * 2.2; // natural drag
    }
    if ((ctrl.brake || 0) > 0) {
      const b = clamp(ctrl.brake, 0, 1);
      if (this.speed > 0.5) this.speed -= b * 18 * dt;
      else {
        // reverse
        this.speed -= b * 8 * dt;
      }
    }
    // clamp reverse and forward
    this.speed = clamp(this.speed, -18, maxSpeed * 1.05);
    if (Math.abs(this.speed) < 0.15 && !(ctrl.throttle > 0) && !(ctrl.brake > 0)) this.speed = 0;

    // integrate yaw
    if (Math.abs(this.speed) > 0.2) {
      const turn = this.steerAngle * (this.speed / Math.max(10, maxSpeed)) * (drifting ? 1.35 : 1.0);
      this.yaw = wrapAngle(this.yaw + turn * dt * 2.0 * (this.speed >= 0 ? 1 : -1));
      // lateral slip when drifting
      const slip = drifting ? 0.92 : 0.985;
      const forwardX = Math.sin(this.yaw);
      const forwardZ = Math.cos(this.yaw);
      const targetVx = forwardX * this.speed;
      const targetVz = forwardZ * this.speed;
      this.vel.x = this.vel.x * slip + targetVx * (1 - slip);
      this.vel.z = this.vel.z * slip + targetVz * (1 - slip);
      // drift slide
      if (drifting) {
        this.vel.x += Math.cos(this.yaw) * this.steerAngle * this.speed * 0.0025;
        this.vel.z -= Math.sin(this.yaw) * this.steerAngle * this.speed * 0.0025;
      }
    } else {
      this.vel.x *= 0.8; this.vel.z *= 0.8;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // wheel animation
    const spin = this.speed * dt * 1.8;
    for (let i=0;i<this.mesh.wheels.length;i++) {
      const w=this.mesh.wheels[i];
      w.children[0].rotation.x -= spin; // tire
      w.children[1].rotation.x -= spin;
      // front steer
      if (i < 2) w.rotation.y = this.steerAngle * 0.8;
    }
    // tail light glow when braking
    this.mesh.tailMat.emissiveIntensity = (ctrl.brake > 0.1) ? 1.4 : 0.5;
    this.mesh.glow.visible = this.nitroActive;

    this.syncMesh();
  }

  maxSpeedMs() { return this.stats.maxSpeed / 3.6; }

  boundingRadius() { return this.radius; }
}
