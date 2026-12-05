// Şehir dekoru: binalar, kaldırımlar, sokak lambaları, tabelalar, ağaçlar ve insanlar.
import * as THREE from '../lib/three.module.js';
import { mergeGeos } from '../utils/geo.js';
import { createPeople, peopleReady } from './People.js';

const UP = new THREE.Vector3(0, 1, 0);
const pickR = (r, a) => a[Math.floor(r() * a.length)];

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function facade(r, wall, night, shop) {
  const lit = [];
  const map = canvasTex(128, 256, (x) => {
    x.fillStyle = wall; x.fillRect(0, 0, 128, 256);
    for (let row = 0; row < 12; row++) for (let col = 0; col < 5; col++) {
      const px = 7 + col * 24, py = 8 + row * 19;
      const grd = x.createLinearGradient(px, py, px + 16, py + 13);
      grd.addColorStop(0, '#9fc4e4'); grd.addColorStop(1, '#2b3f58');
      x.fillStyle = night ? '#101828' : grd; x.fillRect(px, py, 17, 13);
      if (night && r() < 0.45) { x.fillStyle = pickR(r, ['#ffe9a8', '#fff6d8', '#a8d8ff']); x.fillRect(px, py, 17, 13); lit.push([px, py, x.fillStyle]); }
      x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px - 1, py + 13, 19, 2);
    }
    x.fillStyle = '#20242c'; x.fillRect(0, 234, 128, 22);
    x.fillStyle = shop; x.fillRect(4, 234, 120, 6);
    x.fillStyle = night ? '#ffe2a0' : '#6f8aa3';
    for (let i = 0; i < 4; i++) x.fillRect(8 + i * 30, 242, 22, 14);
  });
  const glow = night ? canvasTex(128, 256, (x) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, 128, 256);
    for (const [px, py, c] of lit) { x.fillStyle = c; x.fillRect(px, py, 17, 13); }
    x.fillStyle = '#ffd27a'; for (let i = 0; i < 4; i++) x.fillRect(8 + i * 30, 242, 22, 14);
  }) : null;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.2, emissive: night ? 0xffffff : 0x000000, emissiveMap: glow, emissiveIntensity: night ? 0.9 : 0 });
}

// Aynı geometriyi çok kez çizmek için toplayıcı
export class Batch {
  constructor() { this.map = new Map(); }
  add(key, geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, color = null) {
    let e = this.map.get(key);
    if (!e) { e = { geo: geo(), mat: mat(), list: [] }; this.map.set(key, e); }
    e.list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), new THREE.Vector3(sx, sy, sz)), color });
  }
  flush(group, shadows = true) {
    for (const e of this.map.values()) {
      const inst = new THREE.InstancedMesh(e.geo, e.mat, e.list.length);
      e.list.forEach((it, i) => { inst.setMatrixAt(i, it.m); if (it.color !== null) inst.setColorAt(i, new THREE.Color(it.color)); });
      inst.castShadow = shadows; inst.receiveShadow = true;
      group.add(inst);
    }
  }
}

function buildingGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.99);
  return g;
}

const SKIN = [0xf1c9a5, 0xd9a47c, 0xb77b53, 0x8d5a3b, 0xf5d6bd];
const SHIRT = [0xe63946, 0x1d4ed8, 0xf4a261, 0x2a9d8f, 0xffffff, 0x222222, 0x9d4edd, 0xffd166, 0x43aa8b];
const PANTS = [0x23304a, 0x1b1b1f, 0x4a5568, 0x6b4f3a, 0x2f5d8a];
const HAIR = [0x1a120c, 0x3b2415, 0x0d0d0d, 0xa8742f, 0x6d6d6d];

function limb(radius, len) { const g = new THREE.CapsuleGeometry(radius, len, 3, 7); g.translate(0, -(len / 2 + radius * 0.5), 0); return g; }

// İnsanlar: gövde parçaları örneklenmiş (instanced) olarak çizilir ve canlandırılır.
export function createCrowd(group, spots, r) {
  if (peopleReady() && spots.length) return createPeople(group, spots, r);
  const n = spots.length;
  if (!n) return () => {};
  const mat = () => new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const make = (geo, count) => { const m = new THREE.InstancedMesh(geo, mat(), count); m.frustumCulled = false; group.add(m); return m; };
  const torsoG = new THREE.CapsuleGeometry(0.19, 0.38, 4, 10); torsoG.scale(1.1, 1, 0.7);
  const headG = new THREE.SphereGeometry(0.135, 12, 10); headG.scale(0.92, 1.1, 0.98);
  const hairG = new THREE.SphereGeometry(0.147, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55); hairG.rotateX(-0.35);
  const torso = make(torsoG, n), head = make(headG, n), hair = make(hairG, n), neck = make(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 8), n);
  const legs = make(limb(0.085, 0.68), n * 2), shoes = make(new THREE.BoxGeometry(0.13, 0.09, 0.27), n * 2), arms = make(limb(0.058, 0.5), n * 2);
  const people = spots.map((p, i) => {
    const skin = pickR(r, SKIN), shirt = pickR(r, SHIRT), pants = pickR(r, PANTS);
    const c = new THREE.Color();
    torso.setColorAt(i, c.set(shirt)); head.setColorAt(i, c.set(skin)); neck.setColorAt(i, c.set(skin)); hair.setColorAt(i, c.set(pickR(r, HAIR)));
    for (let k = 0; k < 2; k++) { legs.setColorAt(i * 2 + k, c.set(pants)); shoes.setColorAt(i * 2 + k, c.set(0x15151a)); arms.setColorAt(i * 2 + k, c.set(r() < 0.4 ? skin : shirt)); }
    return { ...p, h: 0.92 + r() * 0.16, ph: r() * 6.28 };
  });
  const base = new THREE.Matrix4(), local = new THREE.Matrix4(), out = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), scl = new THREE.Vector3();
  const set = (mesh, i, x, y, z, rx = 0, rz = 0) => { local.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, 0, rz)), one); mesh.setMatrixAt(i, out.multiplyMatrices(base, local)); };
  const pose = (p, i, t) => {
    let { x, z, ry } = p, swing = 0, bob = 0;
    if (p.walk) {
      const a = t * 0.35 + p.ph, off = Math.sin(a) * 4, dir = Math.cos(a) >= 0 ? 1 : -1;
      x += Math.sin(p.ry) * off; z += Math.cos(p.ry) * off; ry = dir > 0 ? p.ry : p.ry + Math.PI;
      swing = Math.sin(t * 6 + p.ph) * 0.55;
    } else if (p.cheer) bob = Math.max(0, Math.sin(t * 5 + p.ph)) * 0.09;
    base.compose(new THREE.Vector3(x, (p.y || 0) + bob, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), scl.setScalar(p.h));
    set(torso, i, 0, 1.17, 0); set(neck, i, 0, 1.52, 0); set(head, i, 0, 1.68, 0); set(hair, i, 0, 1.7, -0.005);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1, sw = swing * s;
      set(legs, i * 2 + k, s * 0.11, 0.9, 0, sw);
      set(shoes, i * 2 + k, s * 0.11, 0.9 - Math.cos(sw) * 0.85, -Math.sin(sw) * 0.85 + 0.05);
      const wave = p.cheer ? s * (2.55 + Math.sin(t * 8 + p.ph + k) * 0.35) : s * 0.1;
      set(arms, i * 2 + k, s * 0.27, 1.42, 0, p.cheer ? 0 : -sw, wave);
    }
  };
  const all = [torso, head, hair, neck, legs, shoes, arms];
  people.forEach((p, i) => pose(p, i, 0));
  let acc = 0;
  return (dt, t, focus) => {
    acc += dt; if (acc < 1 / 30) return; acc = 0;
    people.forEach((p, i) => { if ((p.walk || p.cheer) && (!focus || (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 < 8100)) pose(p, i, t); });
    for (const m of all) m.instanceMatrix.needsUpdate = true;
  };
}

const ADS = [['DEAHTEYES', '#ff4d2e'], ['NİTRO ENERJİ', '#0077ff'], ['ŞEHİR GP', '#111827'], ['HIZ LASTİK', '#f59e0b'], ['KOBRA MOTOR', '#d6006e'], ['VOLT ŞARJ', '#0f9d8a']];

/**
 * points: yol örnekleri; half: yol yarı genişliği; clear(x,z): en yakın yola uzaklık
 */
export function buildStreetscape(group, points, half, clear, r, theme, quality) {
  const night = theme === 'night';
  const low = quality === 'low';
  const batch = new Batch(), flat = new Batch();
  const std = (o) => () => new THREE.MeshStandardMaterial(o);
  const walls = { desert: ['#c9a27a', '#d9bd93', '#a8795c', '#e3d2b5'], coast: ['#f1ece0', '#e8c7b0', '#bcd6dc', '#f4ddb0'], night: ['#1b2233', '#26202f', '#14252c', '#2a2a36'] }[theme] || ['#a8adb5', '#8d6f64', '#c8bda9', '#5f6f82'];
  const variants = walls.map((w, i) => ({ mat: facade(r, w, night, ADS[i][1]), h: [30, 17, 11, 44][i] }));
  const scenic = theme === 'mountain' ? 0.35 : theme === 'coast' ? 0.7 : 1;
  const crowd = [];
  const buildings = [];
  const colliders = [];
  const free = (x, z, rad) => buildings.every((b) => (b.x - x) ** 2 + (b.z - z) ** 2 > (b.r + rad) ** 2);
  const ads = ADS.map(([text, bg]) => new THREE.MeshBasicMaterial({ map: canvasTex(512, 160, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 512, 160); x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(10, 10, 492, 140); x.fillStyle = '#fff'; x.font = 'bold 60px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 84, 460); }), side: THREE.DoubleSide }));

  let travelled = 0, nextB = 0, nextL = 0, nextT = 7, nextP = 0, nextA = 40;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    travelled += p.len || 6;
    const ang = Math.atan2(p.tx, p.tz);
    const at = (side, d) => [p.x + p.nx * side * d, p.z + p.nz * side * d];
    // kaldırım
    for (const side of [-1, 1]) {
      const [x, z] = at(side, half + 3.2);
      if (clear(x, z) > half + 2.6) flat.add('walk', () => new THREE.BoxGeometry(3.6, 0.16, 1), std({ color: night ? 0x3a414d : 0xaeb2b8, roughness: 0.95 }), x, 0.07, z, ang, 1, 1, (p.len || 6) * 1.25);
    }
    if (travelled >= nextB) {
      nextB += 13;
      for (const side of [-1, 1]) {
        if (r() > scenic) continue;
        const vi = Math.floor(r() * 4), v = variants[vi], w = 10, d = 9;
        const [x, z] = at(side, half + 10.5 + r() * 2);
        if (clear(x, z) > half + 9.5 && free(x, z, 5.6)) {
          const sy = 0.8 + r() * 0.45;
          buildings.push({ x, z, r: 5.6 });
          colliders.push({ x, z, a: ang, hw: 5, hd: 4.5 });
          batch.add('b' + vi, () => buildingGeo(w, v.h, d), () => v.mat, x, 0, z, ang, 1, sy, 1);
          batch.add('roof', () => new THREE.BoxGeometry(1, 1, 1), std({ color: 0x555b66 }), x, v.h * sy + 0.5, z, ang, 3, 1, 2.4);
        }
        // arka sıra gökdelenler
        const [bx, bz] = at(side, half + 30 + r() * 28);
        if (!low && clear(bx, bz) > half + 24 && free(bx, bz, 8)) {
          const k = r() < 0.5 ? 3 : 0;
          buildings.push({ x: bx, z: bz, r: 8 });
          colliders.push({ x: bx, z: bz, a: ang, hw: 6.5, hd: 5.85 });
          batch.add('b' + k, () => buildingGeo(10, variants[k].h, 9), () => variants[k].mat, bx, 0, bz, ang, 1.3, 1 + r() * 0.8, 1.3);
        }
      }
    }
    if (travelled >= nextL) {
      nextL += 26;
      for (const side of [-1, 1]) {
        const [x, z] = at(side, half + 1.8);
        if (clear(x, z) < half + 1.4) continue;
        colliders.push({ x, z, r: 0.2 });
        batch.add('pole', () => new THREE.CylinderGeometry(0.07, 0.11, 6, 8).translate(0, 3, 0), std({ color: 0x4b5563, metalness: 0.8, roughness: 0.35 }), x, 0, z);
        const [lx, lz] = at(side, half + 0.9);
        flat.add('lamp', () => new THREE.BoxGeometry(0.55, 0.16, 0.9), () => new THREE.MeshBasicMaterial({ color: night ? 0xfff1b8 : 0xe9eef5 }), lx, 6, lz, ang);
        if (night) flat.add('pool', () => new THREE.CircleGeometry(3.6, 20).rotateX(-Math.PI / 2), () => new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }), ...[at(side, half - 1.5)].map(([a, c]) => [a, 0.06, c])[0]);
      }
    }
    if (travelled >= nextT) {
      nextT += 19;
      const side = r() < 0.5 ? -1 : 1;
      const [x, z] = at(side, half + 4.4);
      if (clear(x, z) > half + 3.8) {
        const palm = theme === 'coast' || theme === 'desert';
        colliders.push({ x, z, r: 0.3 });
        batch.add('trunk', () => new THREE.CylinderGeometry(0.13, 0.22, 3, 7).translate(0, 1.5, 0), std({ color: 0x7a5636, roughness: 1 }), x, 0, z, 0, 1, palm ? 1.5 : 1, 1);
        if (palm) batch.add('palm', () => mergeGeos(Array.from({ length: 7 }, (_, k) => new THREE.ConeGeometry(0.32, 2.4, 4).scale(1, 1, 0.18).translate(0, 1.2, 0).rotateZ(1.75).rotateY(k * 0.9))), std({ color: 0x2f9e50, roughness: 0.9 }), x, 4.5, z, r() * 6);
        else batch.add('crown', () => mergeGeos([new THREE.IcosahedronGeometry(1.3, 1), new THREE.IcosahedronGeometry(0.95, 1).translate(0.7, 0.55, 0.2), new THREE.IcosahedronGeometry(0.9, 1).translate(-0.65, 0.45, -0.3)]), std({ color: 0x3f8f46, roughness: 1, flatShading: true }), x, 3.6, z, r() * 6);
      }
    }
    if (travelled >= nextP) {
      nextP += low ? 22 : 9;
      const side = r() < 0.5 ? -1 : 1;
      const [x, z] = at(side, half + 2.3 + r() * 1.8);
      if (clear(x, z) > half + 1.9) {
        const walk = r() < 0.45;
        crowd.push({ x, z, y: 0.15, ry: walk ? ang : Math.atan2(-p.nx * side, -p.nz * side), walk, cheer: !walk && r() < 0.7 });
      }
    }
    if (travelled >= nextA) {
      nextA += 120;
      const side = r() < 0.5 ? -1 : 1;
      const [x, z] = at(side, half + 5.2);
      if (clear(x, z) > half + 4.5) {
        const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.2), pickR(r, ads));
        board.position.set(x, 5.2, z); board.rotation.y = Math.atan2(-p.nx * side - p.tx * 1.2, -p.nz * side - p.tz * 1.2);
        group.add(board);
        colliders.push({ x, z, r: 0.25 });
        batch.add('post', () => new THREE.CylinderGeometry(0.14, 0.14, 4.4, 8).translate(0, 2.2, 0), std({ color: 0x333a46, metalness: 0.7 }), x, 0, z);
      }
    }
  }
  // başlangıç çizgisi tribünü (listenin başına)
  const s0 = points[0];
  const stand = [];
  for (let k = 0; k < (low ? 20 : 70); k++) {
    const side = k % 2 ? 1 : -1, row = Math.floor(r() * 3), along = r() * 30 - 22;
    const x = s0.x + s0.tx * along + s0.nx * side * (half + 1.7 + row * 1.0), z = s0.z + s0.tz * along + s0.nz * side * (half + 1.7 + row * 1.0);
    if (clear(x, z) > half + 1.4) stand.push({ x, z, y: 0.15 + row * 0.4, ry: Math.atan2(-s0.nx * side, -s0.nz * side), cheer: true });
  }
  const walkers = crowd.splice(0);
  walkers.sort(() => r() - 0.5);
  crowd.push(...stand, ...walkers);
  // uzak şehir silueti
  for (let k = 0; k < 60; k++) {
    const a = k / 60 * Math.PI * 2, d = 430 + r() * 120;
    if (theme === 'mountain' || (theme === 'coast' && Math.cos(a) > 0.3)) continue;
    const v = k % 2 ? 3 : 0, x = Math.cos(a) * d, z = 120 + Math.sin(a) * d;
    if (clear(x, z) > 60) batch.add('b' + v, () => buildingGeo(10, variants[v].h, 9), () => variants[v].mat, x, 0, z, -a, 1.8, 0.9 + r() * 1.4, 1.8);
  }
  batch.flush(group, !low);
  flat.flush(group, false);
  const people = crowd.slice(0, low ? 36 : quality === 'high' ? 150 : 90);
  for (const p of people) if (!p.walk) colliders.push({ x: p.x, z: p.z, r: 0.3 });
  const animate = createCrowd(group, people, r);
  animate.colliders = colliders;
  return animate;
}
