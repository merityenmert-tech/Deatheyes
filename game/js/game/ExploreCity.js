// Keşif şehri: sokak ızgarası, binalar, vitrinler, parklar, meydanlar, rampalar ve trafik.
import * as THREE from '../lib/three.module.js';
import { mergeGeos } from '../utils/geo.js';
import { facade, Batch, createCrowd } from './City.js';
import { createCarMesh } from './Car.js';
import { CARS } from '../data/cars.js';

export const ROADS = [-270, -180, -90, 0, 90, 180, 270];
export const ROAD_HALF = 10;
export const BOUND = 284;
const CENTERS = [-225, -135, -45, 45, 135, 225];
const PLAZAS = ['135,-45', '-135,-135', '45,135']; // keşif noktaları
const PARKS = ['-45,45', '225,225', '-225,135', '135,135', '45,-225', '-135,45'];
const STUNTS = ['45,-45', '-225,-45', '225,-135', '-45,225', '-45,-135'];

export const BREAK_REWARD = { lamp: 60, bench: 40, glass: 75, hydrant: 50, bin: 20, cone: 10, crate: 25, stall: 90 };

const std = (o) => () => new THREE.MeshStandardMaterial(o);
const basic = (o) => () => new THREE.MeshBasicMaterial(o);

function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

function towerGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0.01, 0.99);
    else uv.setX(i, uv.getX(i) * 2);
  }
  return g;
}

/** Kırılabilir eşyaların örneklenmiş görselleri: kırılınca gizlenir, sonra geri gelir. */
class Props {
  constructor() { this.types = new Map(); this.items = []; }
  define(type, parts) { this.types.set(type, { parts, list: [] }); }
  add(type, x, z, ry, col, extra = {}) {
    const t = this.types.get(type);
    const item = { type, x, z, ry, col, idx: t.list.length, broken: 0, ...extra };
    t.list.push(item); this.items.push(item);
    return item;
  }
  flush(group, shadows) {
    for (const t of this.types.values()) {
      if (!t.list.length) continue;
      t.meshes = t.parts.map((p) => {
        const m = new THREE.InstancedMesh(p.geo, p.mat, t.list.length);
        m.castShadow = shadows && !p.noShadow; m.receiveShadow = true; m.frustumCulled = false;
        group.add(m); return m;
      });
      t.list.forEach((it) => this.show(it, true));
    }
  }
  show(item, visible) {
    const t = this.types.get(item.type);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(item.x, item.y || 0, item.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.ry), new THREE.Vector3(1, 1, 1));
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    t.meshes.forEach((mesh, i) => {
      const hole = t.parts[i].whenBroken;
      mesh.setMatrixAt(item.idx, visible !== !!hole ? m : zero);
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

function defineProps(props, night) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.8, roughness: 0.35 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.85 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.4, metalness: 0.4 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.6 });
  const green = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.6, metalness: 0.3 });
  const lampHead = new THREE.MeshBasicMaterial({ color: night ? 0xfff1b8 : 0xfdf6d8 });
  props.define('lamp', [
    { geo: mergeGeos([new THREE.CylinderGeometry(0.09, 0.14, 5.6, 8).translate(0, 2.8, 0), new THREE.CylinderGeometry(0.22, 0.26, 0.35, 10).translate(0, 0.18, 0), new THREE.BoxGeometry(0.12, 0.12, 1.3).translate(0, 5.55, 0.6)]), mat: metal },
    { geo: new THREE.BoxGeometry(0.5, 0.24, 0.75).translate(0, 5.48, 1.25), mat: lampHead, noShadow: true },
  ]);
  props.define('bench', [
    { geo: mergeGeos([new THREE.BoxGeometry(2.2, 0.12, 0.62).translate(0, 0.55, 0), new THREE.BoxGeometry(2.2, 0.45, 0.1).translate(0, 0.98, -0.3)]), mat: wood },
    { geo: mergeGeos([-0.9, 0.9].map((x) => new THREE.BoxGeometry(0.1, 0.55, 0.56).translate(x, 0.28, 0))), mat: metal },
  ]);
  props.define('hydrant', [{ geo: mergeGeos([new THREE.CylinderGeometry(0.2, 0.25, 0.75, 10).translate(0, 0.38, 0), new THREE.SphereGeometry(0.21, 10, 8).translate(0, 0.78, 0), new THREE.CylinderGeometry(0.09, 0.09, 0.62, 8).rotateZ(Math.PI / 2).translate(0, 0.46, 0)]), mat: red }]);
  props.define('bin', [{ geo: mergeGeos([new THREE.CylinderGeometry(0.36, 0.3, 0.95, 12).translate(0, 0.48, 0), new THREE.CylinderGeometry(0.4, 0.4, 0.1, 12).translate(0, 1, 0)]), mat: green }]);
  props.define('cone', [
    { geo: mergeGeos([new THREE.ConeGeometry(0.28, 0.85, 10).translate(0, 0.46, 0), new THREE.BoxGeometry(0.6, 0.08, 0.6).translate(0, 0.04, 0)]), mat: orange },
    { geo: new THREE.CylinderGeometry(0.14, 0.18, 0.14, 10).translate(0, 0.46, 0), mat: new THREE.MeshStandardMaterial({ color: 0xffffff }) },
  ]);
  const crateTex = tex(64, 64, (x) => { x.fillStyle = '#b98247'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#5e3d1d'; x.lineWidth = 7; x.strokeRect(3, 3, 58, 58); x.beginPath(); x.moveTo(5, 5); x.lineTo(59, 59); x.moveTo(59, 5); x.lineTo(5, 59); x.stroke(); });
  props.define('crate', [{ geo: new THREE.BoxGeometry(1.1, 1.1, 1.1).translate(0, 0.55, 0), mat: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.9 }) }]);
  const awning = tex(128, 32, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#e63946'; x.fillRect(i * 16, 0, 16, 32); } });
  props.define('stall', [
    { geo: new THREE.BoxGeometry(2.8, 0.95, 1.4).translate(0, 0.48, 0), mat: wood },
    { geo: new THREE.BoxGeometry(3.2, 0.18, 1.9).translate(0, 2.35, 0), mat: new THREE.MeshStandardMaterial({ map: awning }) },
    { geo: mergeGeos([-1.35, 1.35].map((x) => new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6).translate(x, 1.6, 0))), mat: metal },
    { geo: mergeGeos([-0.9, -0.3, 0.3, 0.9].map((x) => new THREE.SphereGeometry(0.22, 8, 6).translate(x, 1.12, 0.2))), mat: orange },
  ]);
  const pane = tex(256, 112, (x) => {
    const g = x.createLinearGradient(0, 0, 256, 112); g.addColorStop(0, '#d8f3ff'); g.addColorStop(0.45, '#5fa8d3'); g.addColorStop(1, '#1d4e6f');
    x.fillStyle = g; x.fillRect(0, 0, 256, 112);
    x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.moveTo(40, 112); x.lineTo(110, 0); x.lineTo(140, 0); x.lineTo(70, 112); x.fill();
    x.strokeStyle = '#eef2f7'; x.lineWidth = 9; x.strokeRect(4, 4, 248, 104); x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 112); x.stroke();
  });
  const hole = tex(256, 112, (x) => {
    x.fillStyle = '#0b0d12'; x.fillRect(0, 0, 256, 112);
    x.fillStyle = '#a9d8ee';
    for (let i = 0; i < 26; i++) { const px = i * 10, top = i % 2 === 0; x.beginPath(); x.moveTo(px, top ? 0 : 112); x.lineTo(px + 12, top ? 0 : 112); x.lineTo(px + 6, top ? 8 + (i * 7) % 26 : 104 - (i * 11) % 24); x.fill(); }
    x.strokeStyle = '#eef2f7'; x.lineWidth = 8; x.strokeRect(4, 4, 248, 104);
  });
  // vitrin: yerel eksende x boyunca geniş, z yönüne bakar
  const paneGeo = new THREE.BoxGeometry(7, 3, 0.1).translate(0, 1.75, 0);
  props.define('glass', [
    { geo: paneGeo, mat: new THREE.MeshStandardMaterial({ map: pane, metalness: 0.5, roughness: 0.12, emissive: 0x16384c }), noShadow: true },
    { geo: paneGeo, mat: new THREE.MeshStandardMaterial({ map: hole, roughness: 0.9 }), noShadow: true, whenBroken: true },
  ]);
}

/** Trafik arabası: malzemeye göre birleştirilir, az çizim çağrısı harcar. */
function bakeCar(def) {
  const src = createCarMesh(def).group;
  src.updateMatrixWorld(true);
  const bins = new Map(), extra = [];
  src.traverse((o) => {
    if (!o.isMesh) return;
    let p = o; while (p) { if (!p.visible) return; p = p.parent; }
    if (o.material.map) { extra.push(o); return; }
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (!bins.has(o.material)) bins.set(o.material, []);
    bins.get(o.material).push(g);
  });
  const group = new THREE.Group();
  for (const [mat, geos] of bins) group.add(new THREE.Mesh(mergeGeos(geos), mat));
  for (const o of extra) group.add(o.clone());
  return group;
}

function makeTraffic(group, r, quality) {
  const count = quality === 'low' ? 6 : quality === 'high' ? 16 : 11;
  const pool = CARS.filter((c) => !['Formula', 'Buggy', 'Hyper'].includes(c.type));
  const lanes = [];
  for (const road of ROADS.slice(1, -1)) for (const axis of ['x', 'z']) for (const dir of [-1, 1]) lanes.push({ road, axis, dir });
  lanes.sort(() => r() - 0.5);
  return lanes.slice(0, count).map((lane, i) => {
    const mesh = bakeCar(pool[(i * 3 + 1) % pool.length]);
    group.add(mesh);
    const car = { ...lane, s: r() * 540 - 270, cruise: 8 + r() * 5, speed: 9, mesh, x: 0, z: 0, yaw: 0, hit: 0 };
    placeTraffic(car);
    return car;
  });
}

function placeTraffic(c) {
  const off = ROAD_HALF * 0.5 * c.dir;
  if (c.axis === 'x') { c.x = c.s; c.z = c.road + off; c.yaw = c.dir * Math.PI / 2; }
  else { c.z = c.s; c.x = c.road - off; c.yaw = c.dir > 0 ? 0 : Math.PI; }
  c.mesh.position.set(c.x, 0, c.z); c.mesh.rotation.y = c.yaw;
}

export function updateTraffic(list, dt, player) {
  for (const c of list) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    const dx = player.pos.x - c.x, dz = player.pos.z - c.z;
    const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    c.hit = Math.max(0, c.hit - dt);
    const want = c.hit > 0 || (ahead > 0 && ahead < 13 && side < 3) ? 0 : c.cruise;
    c.speed += Math.max(-20 * dt, Math.min(6 * dt, want - c.speed));
    c.s += c.dir * c.speed * dt;
    if (c.s > 280) c.s = -280; else if (c.s < -280) c.s = 280;
    placeTraffic(c);
  }
}

export function buildExploreCity(group, def, r, quality) {
  const night = false, low = quality === 'low';
  const batch = new Batch(), flat = new Batch();
  const props = new Props(); defineProps(props, night);
  const colliders = [], ramps = [], crowd = [], balloonSpots = [];

  const groundMat = new THREE.MeshStandardMaterial({ color: def.ground, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);

  // yollar
  const asphalt = new THREE.MeshStandardMaterial({ color: def.road, roughness: 0.92 });
  const span = ROADS[ROADS.length - 1] + ROAD_HALF;
  ROADS.forEach((v) => {
    for (const vertical of [true, false]) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? ROAD_HALF * 2 : span * 2, vertical ? span * 2 : ROAD_HALF * 2), asphalt);
      road.rotation.x = -Math.PI / 2; road.position.set(vertical ? v : 0, vertical ? 0.025 : 0.02, vertical ? 0 : v); road.receiveShadow = true; group.add(road);
    }
    for (let s = -span; s < span; s += 9) {
      if (ROADS.some((o) => Math.abs(s - o) < ROAD_HALF + 2)) continue;
      flat.add('dashZ', () => new THREE.PlaneGeometry(0.35, 4).rotateX(-Math.PI / 2), basic({ color: 0xffd166 }), v, 0.045, s);
      flat.add('dashX', () => new THREE.PlaneGeometry(4, 0.35).rotateX(-Math.PI / 2), basic({ color: 0xffd166 }), s, 0.045, v);
    }
  });
  // yaya geçitleri
  for (const x of ROADS) for (const z of ROADS) for (const side of [-1, 1]) for (let k = -4; k <= 4; k++) {
    flat.add('zebraZ', () => new THREE.PlaneGeometry(1.1, 2.6).rotateX(-Math.PI / 2), basic({ color: 0xdfe3e8 }), x + k * 2.1, 0.05, z + side * (ROAD_HALF + 2.2));
    flat.add('zebraX', () => new THREE.PlaneGeometry(2.6, 1.1).rotateX(-Math.PI / 2), basic({ color: 0xdfe3e8 }), x + side * (ROAD_HALF + 2.2), 0.048, z + k * 2.1);
  }

  const walls = ['#a8adb5', '#8d6f64', '#d6c9ac', '#5f6f82', '#b9695a', '#7f9a8f'];
  const shops = ['#ff4d2e', '#0077ff', '#f59e0b', '#0f9d8a', '#d6006e', '#7c3aed'];
  const heights = [26, 17, 13, 40, 21, 33];
  const mats = walls.map((w, i) => { const m = facade(r, w, night, shops[i]); m.map.wrapS = THREE.RepeatWrapping; return m; });

  const bench = (x, z, ry) => props.add('bench', x, z, ry, { x, z, a: ry, hw: 1.15, hd: 0.4 });
  const post = (type, x, z, rad, ry = 0) => props.add(type, x, z, ry, { x, z, r: rad });
  const tree = (x, z) => {
    colliders.push({ x, z, r: 0.35 });
    batch.add('trunk', () => new THREE.CylinderGeometry(0.16, 0.26, 3, 7).translate(0, 1.5, 0), std({ color: 0x7a5636, roughness: 1 }), x, 0, z);
    batch.add('crown', () => mergeGeos([new THREE.IcosahedronGeometry(1.5, 1), new THREE.IcosahedronGeometry(1.1, 1).translate(0.8, 0.6, 0.2), new THREE.IcosahedronGeometry(1, 1).translate(-0.75, 0.5, -0.35)]), std({ color: 0x3f8f46, roughness: 1, flatShading: true }), x, 3.7, z, r() * 6);
  };
  const pave = (cx, cz, size, color, y) => flat.add('pave' + color, () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), std({ color, roughness: 0.95 }), cx, y, cz, 0, size, 1, size);

  for (const cx of CENTERS) for (const cz of CENTERS) {
    const key = `${cx},${cz}`;
    const kind = PLAZAS.includes(key) ? 'plaza' : PARKS.includes(key) ? 'park' : STUNTS.includes(key) ? 'stunt' : 'build';
    pave(cx, cz, 70, 0xaeb2b8, 0.012);
    // kaldırım kenarı: lambalar, banklar, küçük eşyalar
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const at = (along, d) => [cx + nx * d + nz * along, cz + nz * d + nx * along];
      const face = Math.atan2(nx, nz);
      for (const a of [-24, 0, 24]) { const [x, z] = at(a, 33.9); post('lamp', x, z, 0.28, face); }
      if (r() < 0.75) { const [x, z] = at(-11, 33); bench(x, z, face); }
      if (r() < 0.5) { const [x, z] = at(12, 33); bench(x, z, face); }
      if (r() < 0.55) { const [x, z] = at(r() < 0.5 ? 6 : -18, 33.6); post(r() < 0.5 ? 'bin' : 'hydrant', x, z, 0.35); }
      if (r() < 0.6) { const [x, z] = at(r() * 56 - 28, 32.4); const walk = r() < 0.5; crowd.push({ x, z, y: 0.02, ry: walk ? face + Math.PI / 2 : face, walk, cheer: !walk && r() < 0.5 }); }
    }
    if (kind === 'build') {
      pave(cx, cz, 62, 0x83888f, 0.016);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const vi = Math.floor(r() * 6), sy = 0.85 + r() * 0.35;
        const x = cx + sx * 20, z = cz + sz * 20;
        batch.add('t' + vi, () => towerGeo(22, heights[vi], 22), () => mats[vi], x, 0, z, 0, 1, sy, 1);
        batch.add('roof', () => new THREE.BoxGeometry(1, 1, 1), std({ color: 0x555b66 }), x, heights[vi] * sy + 0.7, z, 0, 7, 1.4, 5);
        colliders.push({ x, z, a: 0, hw: 11, hd: 11 });
        for (const off of [-5, 5]) {
          props.add('glass', cx + sx * 31.08, z + off, sx * Math.PI / 2, { x: cx + sx * 31.1, z: z + off, a: 0, hw: 0.12, hd: 3.5 });
          props.add('glass', x + off, cz + sz * 31.08, sz > 0 ? 0 : Math.PI, { x: x + off, z: cz + sz * 31.1, a: 0, hw: 3.5, hd: 0.12 });
        }
      }
      // ara sokak
      if (r() < 0.7) { post('stall', cx + 6.5, cz + 18, 1.3, -Math.PI / 2); post('bin', cx - 7.8, cz - 16, 0.35); }
      if (r() < 0.6) for (let k = 0; k < 3; k++) post('crate', cx + 17 + k * 1.3, cz + 7.6, 0.65, r());
      if (r() < 0.45) balloonSpots.push({ x: cx, z: cz });
    } else if (kind === 'park') {
      pave(cx, cz, 62, 0x5f8f4a, 0.018);
      flat.add('path', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), std({ color: 0xcdb892, roughness: 1 }), cx, 0.026, cz, 0, 62, 1, 8);
      flat.add('path', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), std({ color: 0xcdb892, roughness: 1 }), cx, 0.03, cz, 0, 8, 1, 62);
      colliders.push({ x: cx, z: cz, r: 3.4 });
      batch.add('basin', () => new THREE.CylinderGeometry(3.4, 3.6, 0.8, 24).translate(0, 0.4, 0), std({ color: 0xd7d2c8 }), cx, 0, cz);
      batch.add('water', () => new THREE.CylinderGeometry(3, 3, 0.1, 24), std({ color: 0x3aa7d8, metalness: 0.4, roughness: 0.1 }), cx, 0.82, cz);
      batch.add('jet', () => new THREE.ConeGeometry(0.5, 2.6, 10).translate(0, 1.3, 0), basic({ color: 0xbfeaff, transparent: true, opacity: 0.7 }), cx, 0.8, cz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        tree(cx + sx * 14, cz + sz * 14); tree(cx + sx * 25, cz + sz * 18); tree(cx + sx * 17, cz + sz * 26);
        bench(cx + sx * 12, cz + sz * 5.2, sz > 0 ? Math.PI : 0); bench(cx + sx * 5.2, cz + sz * 20, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
        post('lamp', cx + sx * 6.5, cz + sz * 6.5, 0.28, Math.atan2(-sx, -sz));
      }
      crowd.push({ x: cx + 9, z: cz - 9, y: 0.05, ry: 0.8, cheer: true }, { x: cx - 10, z: cz + 9, y: 0.05, ry: 2.4, walk: true });
      balloonSpots.push({ x: cx + 18, z: cz }, { x: cx - 18, z: cz });
    } else if (kind === 'plaza') {
      pave(cx, cz, 62, 0xc9b9a0, 0.018);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        post('stall', cx + sx * 25, cz + sz * 23, 1.4, sz > 0 ? Math.PI : 0);
        tree(cx + sx * 27, cz + sz * 28);
        for (let k = 0; k < 3; k++) post('cone', cx + sx * (21 + k * 2.4), cz + sz * 14, 0.35);
        crowd.push({ x: cx + sx * 22, z: cz + sz * 26, y: 0.05, ry: Math.atan2(-sx, -sz), cheer: true });
      }
    } else {
      pave(cx, cz, 62, 0x4a4f57, 0.018);
      ramps.push({ x: cx - 11, z: cz - 4, a: 0, len: 11, w: 7, h: 3 }, { x: cx + 11, z: cz + 4, a: Math.PI, len: 11, w: 7, h: 3 });
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { post('crate', cx + sx * 25, cz - 3 + k * 1.25, 0.65); post('crate', cx + sx * 26.3, cz - 2.4 + k * 1.25, 0.65); }
      for (let k = -4; k <= 4; k++) post('cone', cx + k * 5.5, cz + 27, 0.35);
      balloonSpots.push({ x: cx - 11, z: cz + 16 }, { x: cx + 11, z: cz - 16 }, { x: cx, z: cz });
    }
  }
  // yol üstü balonları
  for (const road of ROADS.slice(1, -1)) for (const s of [-225, -45, 135]) balloonSpots.push({ x: road, z: s }, { x: s + 90, z: road });

  // rampalar
  const rampTex = tex(64, 128, (x) => { x.fillStyle = '#2b2f38'; x.fillRect(0, 0, 64, 128); x.strokeStyle = '#ffd166'; x.lineWidth = 9; for (let y = 10; y < 140; y += 30) { x.beginPath(); x.moveTo(6, y + 14); x.lineTo(32, y - 6); x.lineTo(58, y + 14); x.stroke(); } });
  const rampMat = new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.7, side: THREE.DoubleSide });
  for (const q of ramps) {
    const hw = q.w / 2, hl = q.len / 2;
    const v = [[-hw, 0.05, -hl], [hw, 0.05, -hl], [hw, q.h, hl], [-hw, q.h, hl], [-hw, 0, hl], [hw, 0, hl]];
    const tri = [[0, 2, 1, [0, 0], [1, 1], [1, 0]], [0, 3, 2, [0, 0], [0, 1], [1, 1]], [3, 4, 5, [0, 0], [0, 0], [1, 0]], [3, 5, 2, [0, 0], [1, 0], [1, 0]], [0, 4, 3, [0, 0], [0, 0], [0, 0]], [1, 2, 5, [0, 0], [0, 0], [0, 0]]];
    const pos = [], uv = [];
    for (const t of tri) for (let k = 0; k < 3; k++) { pos.push(...v[t[k]]); uv.push(...t[3 + k]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rampMat); m.position.set(q.x, 0, q.z); m.rotation.y = q.a; m.castShadow = true; group.add(m);
  }

  // şehir sınırı ve uzak siluet
  for (let s = -BOUND; s <= BOUND; s += 4) for (const side of [-1, 1]) {
    batch.add('edge', () => new THREE.BoxGeometry(1, 1.1, 3.9), std({ color: 0xd9dde3 }), side * (BOUND + 1.6), 0.55, s);
    batch.add('edge', () => new THREE.BoxGeometry(1, 1.1, 3.9), std({ color: 0xd9dde3 }), s, 0.55, side * (BOUND + 1.6), Math.PI / 2);
  }
  for (let s = -330; s <= 330; s += 38) for (const side of [-1, 1]) for (const vert of [true, false]) {
    const vi = Math.floor(r() * 6), d = side * (318 + r() * 55);
    batch.add('t' + vi, () => towerGeo(22, heights[vi], 22), () => mats[vi], vert ? d : s, 0, vert ? s : d, 0, 1, 0.7 + r() * 0.9, 1);
  }

  props.flush(group, !low);
  batch.flush(group, !low);
  flat.flush(group, false);
  const traffic = makeTraffic(group, r, quality);
  crowd.sort(() => r() - 0.5);
  const people = crowd.slice(0, low ? 30 : quality === 'high' ? 120 : 60);
  for (const p of people) if (!p.walk) colliders.push({ x: p.x, z: p.z, r: 0.3 });
  const animate = createCrowd(group, people, r);
  return { colliders, props, ramps, balloonSpots, traffic, animate };
}
