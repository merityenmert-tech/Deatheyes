// Keşif modu mantığı: kırılabilir eşyalar, rampalar, trafik, balonlar ve anlık görevler.
import * as THREE from '../lib/three.module.js';
import { buildExploreCity, updateTraffic, BREAK_REWARD, ROADS, BOUND } from './ExploreCity.js';
import { createBalloons } from './Pickups.js';
import { collideWorld } from './Physics.js';
import { formatMoney, wrapAngle, clamp } from '../utils/math.js';

const DEBRIS = { lamp: 0xfff1b8, bench: 0x9a6a3a, glass: 0xbfeaff, hydrant: 0x6ec8ff, bin: 0x2d6a4f, cone: 0xff6b1a, crate: 0xb98247, stall: 0xe63946 };
const NAMES = { lamp: 'Sokak lambası', bench: 'Bank', glass: 'Vitrin camı', hydrant: 'Yangın musluğu', bin: 'Çöp kutusu', cone: 'Duba', crate: 'Sandık', stall: 'Tezgâh' };
const CONTRACTS = ['kurye', 'yikim', 'balon', 'radar', 'cam', 'atlayis'];

export class ExploreSession {
  constructor(game, group, def) {
    this.game = game; this.group = group;
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.city = buildExploreCity(group, def, rnd, game.save.settings.quality);
    this.balloons = createBalloons(group, this.city.balloonSpots);
    this.colliders = this.city.colliders;
    this.earned = 0; this.combo = 0; this.comboTimer = 0;
    this.falling = []; this.shards = []; this.broken = [];
    this.air = 0; this.vy = 0; this.pitch = 0;
    this.saveTimer = 0; this.dirty = false;
    this.contractIndex = 0; this.contract = null; this.pause = 2.5;
    this.shardGeo = new THREE.TetrahedronGeometry(0.22);
    this.shardMats = {};
    // hızlı arama için eşyalar ızgaraya dağıtılır
    this.grid = new Map();
    for (const it of this.city.props.items) {
      const k = `${Math.floor(it.col.x / 20)},${Math.floor(it.col.z / 20)}`;
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(it);
    }
    // görev hedefi işareti
    this.marker = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 40, 20, 1, true).translate(0, 20, 0), new THREE.MeshBasicMaterial({ color: 0x5dff8f, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(4, 5.2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5dff8f }));
    ring.position.y = 0.1;
    this.marker.add(beam, ring); this.marker.visible = false; group.add(this.marker);
  }

  stat(key, n = 1) { const s = this.game.save.stats; s[key] = (s[key] || 0) + n; this.dirty = true; }

  pay(amount, label) {
    this.game.save.money += amount; this.earned += amount; this.dirty = true;
    this.game.hud.pop(`+${formatMoney(amount)}${label ? ' · ' + label : ''}`);
  }

  flush() { if (this.dirty) { this.dirty = false; this.game.persist(); this.game.ui.updateMoney(); } }

  near(x, z) {
    const gx = Math.floor(x / 20), gz = Math.floor(z / 20), out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.grid.get(`${gx + i},${gz + j}`); if (l) out.push(...l); }
    return out;
  }

  smashCheck() {
    const p = this.game.player;
    if (Math.abs(p.speed) < 4 || p.pos.y > 1.2) return;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    for (const it of this.near(p.pos.x, p.pos.z)) {
      if (it.broken > 0) continue;
      const c = it.col;
      for (const off of [1.4, 0, -1.4]) {
        const dx = p.pos.x + fx * off - c.x, dz = p.pos.z + fz * off - c.z;
        const d = c.r !== undefined ? Math.hypot(dx, dz) - c.r : Math.hypot(Math.max(0, Math.abs(dx) - c.hw), Math.max(0, Math.abs(dz) - c.hd));
        const rot = c.r === undefined && c.a ? Math.hypot(Math.max(0, Math.abs(dx * Math.cos(c.a) - dz * Math.sin(c.a)) - c.hw), Math.max(0, Math.abs(dx * Math.sin(c.a) + dz * Math.cos(c.a)) - c.hd)) : d;
        if (rot < 1.15) { this.smash(it); break; }
      }
    }
  }

  smash(it) {
    const g = this.game, p = g.player;
    it.broken = 40;
    this.city.props.show(it, false);
    this.broken.push(it);
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = 3;
    const mult = 1 + Math.min(4, this.combo - 1) * 0.25;
    this.pay(Math.round(BREAK_REWARD[it.type] * mult), `${NAMES[it.type]}${this.combo > 1 ? ' x' + mult.toFixed(2).replace(/0$/, '') : ''}`);
    this.stat('broken');
    if (it.type === 'glass') this.stat('glass');
    if (it.type === 'lamp') this.stat('lamps');
    if (this.contract?.id === 'yikim' || (this.contract?.id === 'cam' && it.type === 'glass')) this.contract.count++;
    if (it.type !== 'glass') {
      const slow = { lamp: 0.86, stall: 0.88, bench: 0.93, hydrant: 0.92 }[it.type] || 0.97;
      p.speed *= slow; p.vel.x *= slow; p.vel.z *= slow;
    }
    g.audio.playSmash(it.type);
    g.cameraRig.hit(it.type === 'lamp' || it.type === 'stall' ? 0.3 : 0.14);
    // parçalar savrulur
    const mat = this.shardMats[it.type] || (this.shardMats[it.type] = new THREE.MeshStandardMaterial({ color: DEBRIS[it.type], emissive: DEBRIS[it.type], emissiveIntensity: 0.25, roughness: 0.4 }));
    const n = it.type === 'glass' ? 22 : 11;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.shardGeo, mat);
      m.position.set(it.x + (Math.random() - 0.5) * (it.type === 'glass' ? 3 : 1), 0.6 + Math.random() * 2, it.z + (Math.random() - 0.5) * (it.type === 'glass' ? 3 : 1));
      m.scale.setScalar(0.5 + Math.random());
      this.group.add(m);
      this.shards.push({ m, vx: p.vel.x * 0.45 + (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 5, vz: p.vel.z * 0.45 + (Math.random() - 0.5) * 7, life: 1.8 + Math.random() });
    }
    // lamba, bank ve tezgâh devrilir
    if (['lamp', 'bench', 'stall', 'bin', 'cone', 'crate', 'hydrant'].includes(it.type)) {
      const t = this.city.props.types.get(it.type);
      const node = new THREE.Group(), body = new THREE.Group();
      for (const part of t.parts) if (!part.whenBroken) body.add(new THREE.Mesh(part.geo, part.mat));
      body.rotation.y = it.ry;
      node.add(body); node.position.set(it.x, 0, it.z); this.group.add(node);
      const speed = Math.hypot(p.vel.x, p.vel.z) || 1;
      const heavy = it.type === 'lamp';
      this.falling.push({ node, dx: p.vel.x / speed, dz: p.vel.z / speed, v: heavy ? 0 : Math.min(18, speed * 0.8), up: heavy ? 0 : 5, tilt: 0, y: 0, life: 7 });
    }
  }

  updateDebris(dt) {
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt; s.vy -= 14 * dt;
      s.m.position.x += s.vx * dt; s.m.position.y += s.vy * dt; s.m.position.z += s.vz * dt;
      if (s.m.position.y < 0.12) { s.m.position.y = 0.12; s.vy *= -0.25; s.vx *= 0.7; s.vz *= 0.7; }
      s.m.rotation.x += dt * 7; s.m.rotation.z += dt * 5;
      if (s.life <= 0) { this.group.remove(s.m); this.shards.splice(i, 1); }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.life -= dt;
      f.tilt = Math.min(Math.PI / 2, f.tilt + dt * (1.2 + f.tilt * 4));
      f.up -= 14 * dt; f.y = Math.max(0, f.y + f.up * dt); f.v *= Math.exp(-1.6 * dt);
      f.node.position.x += f.dx * f.v * dt; f.node.position.z += f.dz * f.v * dt; f.node.position.y = f.y + 0.12;
      f.node.quaternion.setFromAxisAngle(new THREE.Vector3(f.dz, 0, -f.dx), f.tilt);
      if (f.life <= 0) { this.group.remove(f.node); this.falling.splice(i, 1); }
    }
    const p = this.game.player.pos;
    for (let i = this.broken.length - 1; i >= 0; i--) {
      const it = this.broken[i];
      it.broken -= dt;
      if (it.broken <= 0 && (it.x - p.x) ** 2 + (it.z - p.z) ** 2 > 3600) { it.broken = 0; this.city.props.show(it, true); this.broken.splice(i, 1); }
      else if (it.broken <= 0) it.broken = 0.5;
    }
  }

  /** Rampalar ve havada uçuş. */
  vertical(dt) {
    const p = this.game.player;
    let ground = 0, slope = 0;
    for (const q of this.city.ramps) {
      const fx = Math.sin(q.a), fz = Math.cos(q.a);
      const dx = p.pos.x - q.x, dz = p.pos.z - q.z;
      const u = dx * fx + dz * fz, v = dx * fz - dz * fx;
      if (Math.abs(u) > q.len / 2 || Math.abs(v) > q.w / 2 + 0.3) continue;
      const h = (u / q.len + 0.5) * q.h;
      if (p.pos.y < h - 1) { // yandan ya da arkadan: duvar
        const side = q.w / 2 + 0.35 - Math.abs(v), end = q.len / 2 + 0.05 - Math.abs(u);
        if (side < end) { p.pos.x += fz * Math.sign(v) * side; p.pos.z -= fx * Math.sign(v) * side; }
        else { p.pos.x += fx * Math.sign(u) * end; p.pos.z += fz * Math.sign(u) * end; }
        p.speed *= 0.9;
        continue;
      }
      ground = h; slope = (Math.sin(p.yaw) * fx + Math.cos(p.yaw) * fz) * q.h / q.len;
    }
    if (p.pos.y <= ground + 0.12 && this.vy <= Math.max(0, p.speed * slope) + 0.5) {
      if (this.air > 0.45) {
        this.stat('jumps');
        this.pay(Math.round(80 + this.air * 120), 'Atlayış');
        if (this.contract?.id === 'atlayis') this.contract.count++;
        this.game.cameraRig.hit(0.35); this.game.audio.playCollision(0.35);
      }
      this.air = 0;
      this.vy = ground > 0 ? p.speed * slope : 0;
      p.pos.y = ground;
      this.pitch += (-Math.atan(slope) - this.pitch) * Math.min(1, dt * 12);
    } else {
      this.air += dt; this.vy -= 17 * dt; p.pos.y += this.vy * dt;
      if (p.pos.y < ground) p.pos.y = ground;
      this.pitch += (-this.vy * 0.025 - this.pitch) * Math.min(1, dt * 4);
    }
    p.syncMesh();
    p.group.rotation.order = 'YXZ';
    p.group.rotation.x = this.pitch;
  }

  // --- anlık görevler ---
  randomPoint(min) {
    const p = this.game.player.pos;
    for (let i = 0; i < 40; i++) {
      const x = ROADS[1 + Math.floor(Math.random() * 5)], z = ROADS[1 + Math.floor(Math.random() * 5)];
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > min && d < min + 170) return { x, z };
    }
    return { x: p.x > 0 ? -90 : 90, z: p.z > 0 ? -90 : 90 };
  }

  startContract() {
    const id = CONTRACTS[this.contractIndex++ % CONTRACTS.length];
    const p = this.game.player.pos;
    const c = { id, count: 0, goal: 1, target: null };
    if (id === 'kurye') {
      c.target = this.randomPoint(110);
      const d = Math.abs(c.target.x - p.x) + Math.abs(c.target.z - p.z);
      Object.assign(c, { title: 'Kurye: paketi yeşil ışığa götür', time: Math.round(d / 11) + 12, reward: 250 + Math.round(d) });
    } else if (id === 'yikim') Object.assign(c, { title: 'Yıkım: 8 eşya kır', goal: 8, time: 45, reward: 450 });
    else if (id === 'cam') Object.assign(c, { title: 'Vitrin: 4 cam indir', goal: 4, time: 55, reward: 500 });
    else if (id === 'balon') Object.assign(c, { title: 'Balon avı: 4 nitro balonu topla', goal: 4, time: 55, reward: 400 });
    else if (id === 'radar') {
      c.kmh = Math.round(this.game.player.stats.maxSpeed * 0.7 / 5) * 5;
      c.target = this.randomPoint(90);
      Object.assign(c, { title: `Radar: yeşil ışıktan ${c.kmh} km/h üstünde geç`, time: 55, reward: 550 });
    } else {
      const ramp = [...this.city.ramps].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      c.target = { x: ramp.x, z: ramp.z };
      Object.assign(c, { title: 'Uçuş: rampadan atla', time: 60, reward: 500 });
    }
    c.left = c.time;
    this.contract = c;
    this.marker.visible = !!c.target;
    if (c.target) this.marker.position.set(c.target.x, 0, c.target.z);
  }

  endContract(won) {
    const c = this.contract;
    if (won) {
      this.stat('contracts');
      if (c.id === 'kurye') this.stat('deliveries');
      this.pay(c.reward, 'Görev tamam');
      this.game.audio.playReward();
      this.game.hud.showMessage(`Görev tamamlandı! +${formatMoney(c.reward)}`, 2000);
    } else this.game.hud.showMessage('Süre doldu, yeni görev geliyor', 1600);
    this.contract = null; this.marker.visible = false; this.pause = 3;
    this.flush();
  }

  skipContract() { if (this.contract) { this.contract = null; this.marker.visible = false; this.pause = 0.3; } }

  updateContract(dt) {
    const p = this.game.player;
    if (!this.contract) {
      this.pause -= dt;
      if (this.pause <= 0) this.startContract();
      else this.game.hud.mission(null);
      return;
    }
    const c = this.contract;
    c.left -= dt;
    let dist = null, bearing = null;
    if (c.target) {
      const dx = c.target.x - p.pos.x, dz = c.target.z - p.pos.z;
      dist = Math.hypot(dx, dz);
      bearing = -wrapAngle(Math.atan2(dx, dz) - p.yaw);
      if (c.id === 'kurye' && dist < 7) c.count = 1;
      if (c.id === 'radar' && dist < 12 && Math.abs(p.getSpeedKmh()) >= c.kmh) c.count = 1;
    }
    if (c.count >= c.goal) return this.endContract(true);
    if (c.left <= 0) return this.endContract(false);
    const info = [c.goal > 1 ? `${c.count}/${c.goal}` : null, `${Math.ceil(c.left)} sn`, dist !== null ? `${Math.round(dist)} m` : null, `₺${c.reward}`].filter(Boolean).join(' · ');
    this.game.hud.mission(c.title, info, bearing);
  }

  update(dt, ctrl) {
    const g = this.game, p = g.player;
    updateTraffic(this.city.traffic, dt, p);
    this.smashCheck();
    // bina, ağaç, trafik çarpışması
    const moving = [];
    for (const c of this.city.traffic) {
      if (Math.abs(c.x - p.pos.x) > 9 || Math.abs(c.z - p.pos.z) > 9 || p.pos.y > 1.3) continue;
      for (const off of [-1.2, 1.2]) moving.push({ x: c.x + Math.sin(c.yaw) * off, z: c.z + Math.cos(c.yaw) * off, r: 1, car: c });
    }
    let impact = collideWorld(p, this.colliders, dt);
    const bump = moving.length ? collideWorld(p, moving, dt) : 0;
    if (bump > 1) for (const m of moving) m.car.hit = 1.5;
    impact = Math.max(impact, bump);
    if (impact > 4 && p.collisionCooldown <= 0) {
      g.audio.playCollision(Math.min(1.2, impact / 18));
      g.cameraRig.hit(Math.min(0.6, impact / 40));
      p.collisionCooldown = 0.35;
    }
    p.collisionCooldown = Math.max(0, p.collisionCooldown - dt);
    // şehir sınırı
    for (const [axis, other] of [['x', 'z'], ['z', 'x']]) {
      if (Math.abs(p.pos[axis]) <= BOUND) continue;
      const side = Math.sign(p.pos[axis]);
      p.pos[axis] = side * BOUND;
      if (p.vel[axis] * side > 0) p.vel[axis] *= -0.2;
      // burun sınır boyunca döner
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const along = (other === 'x' ? fx : fz) >= 0 ? 1 : -1;
      const tx = axis === 'x' ? -side * 0.35 : along, tz = axis === 'x' ? along : -side * 0.35;
      p.yaw = wrapAngle(p.yaw + wrapAngle(Math.atan2(tx, tz) - p.yaw) * clamp(dt * 4, 0, 1));
      p.speed *= 1 - dt;
    }
    this.vertical(dt);
    this.balloons.update(dt, g.worldTime, [p], () => {
      this.stat('balloons');
      if (this.contract?.id === 'balon') this.contract.count++;
      g.audio.playBalloon();
      g.hud.pop('NİTRO!');
    });
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    this.updateDebris(dt);
    this.updateContract(dt);
    this.marker.rotation.y += dt;
    this.saveTimer += dt;
    if (this.saveTimer > 2) { this.saveTimer = 0; this.flush(); }
  }
}
