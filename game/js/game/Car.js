import * as THREE from '../lib/three.module.js';
import { clamp, wrapAngle } from '../utils/math.js';

export function createCarMesh(def) {
  const group = new THREE.Group();
  const b = def.body;
  const mainColor = new THREE.Color(def.color);
  const paint = new THREE.MeshPhysicalMaterial({ color: mainColor, metalness: 0.55, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f28, roughness: 0.7, metalness: 0.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fd7ff, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.45, transmission: 0.1 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xffffcc, emissiveIntensity: 0.5 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2d2d, emissive: 0xff1a1a, emissiveIntensity: 0.6 });

  const baseH = b.h;
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(b.w, baseH, b.l), paint);
  chassis.position.y = b.wheel + baseH*0.55;
  chassis.castShadow = true; chassis.receiveShadow = true;
  group.add(chassis);

  // cabin
  const cabinW = b.w * 0.78;
  const cabinH = b.h * 0.75;
  const cabinL = b.l * 0.42;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), paint);
  cabin.position.set(0, b.wheel + baseH + cabinH*0.5 - 0.02, -b.l*0.06);
  cabin.castShadow = true; cabin.receiveShadow = true;
  group.add(cabin);

  const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(cabinW*0.92, cabinH*0.72, cabinL*0.96), glass);
  glassMesh.position.set(0, cabin.position.y + 0.05, cabin.position.z + 0.02);
  group.add(glassMesh);

  // bumpers
  const bumperGeo = new THREE.BoxGeometry(b.w*1.02, b.h*0.35, 0.28);
  const frontB = new THREE.Mesh(bumperGeo, dark); frontB.position.set(0, b.wheel + b.h*0.35, b.l/2-0.08); frontB.castShadow=true; group.add(frontB);
  const rearB = new THREE.Mesh(bumperGeo, dark); rearB.position.set(0, b.wheel + b.h*0.35, -b.l/2+0.08); rearB.castShadow=true; group.add(rearB);

  // headlights / tails
  const hlGeo = new THREE.BoxGeometry(b.w*0.28, 0.12, 0.06);
  const hlL = new THREE.Mesh(hlGeo, lightMat); hlL.position.set(-b.w*0.28, b.wheel+b.h*0.55, b.l/2+0.02); group.add(hlL);
  const hlR = hlL.clone(); hlR.position.x = b.w*0.28; group.add(hlR);
  const tlL = new THREE.Mesh(hlGeo, tailMat); tlL.position.set(-b.w*0.28, b.wheel+b.h*0.55, -b.l/2-0.02); group.add(tlL);
  const tlR = tlL.clone(); tlR.position.x = b.w*0.28; group.add(tlR);

  // spoiler for sporty cars
  if (['Sport','Super Sport','Hyper','Gece Yarış','Coupe'].includes(def.type)) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(b.w*0.9, 0.08, 0.35), dark);
    wing.position.set(0, b.wheel + baseH + cabinH + 0.1, -b.l*0.42);
    wing.castShadow = true; group.add(wing);
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.08,0.35,0.2), dark); p1.position.set(-b.w*0.28, b.wheel+baseH+cabinH*0.55, -b.l*0.42); group.add(p1);
    const p2 = p1.clone(); p2.position.x=b.w*0.28; group.add(p2);
  }

  // wheels
  const wheelGeo = new THREE.CylinderGeometry(b.wheel, b.wheel, 0.34, 14);
  wheelGeo.rotateZ(Math.PI/2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd7dbe2, roughness: 0.35, metalness: 0.7 });
  const rimGeo = new THREE.CylinderGeometry(b.wheel*0.55, b.wheel*0.55, 0.36, 10);
  rimGeo.rotateZ(Math.PI/2);
  const wheelPos = [
    [-b.w/2-0.02, b.wheel,  b.l*0.34],
    [ b.w/2+0.02, b.wheel,  b.l*0.34],
    [-b.w/2-0.02, b.wheel, -b.l*0.34],
    [ b.w/2+0.02, b.wheel, -b.l*0.34],
  ];
  const wheels = [];
  for (const [x,y,z] of wheelPos) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, wheelMat); tire.castShadow=true; tire.receiveShadow=true; w.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat); w.add(rim);
    w.position.set(x,y,z);
    group.add(w);
    wheels.push(w);
  }

  // underglow subtle for night cars
  const glow = new THREE.PointLight(mainColor, 0, 8, 2);
  glow.position.set(0, 0.8, 0);
  group.add(glow);

  group.traverse((o)=>{ if(o.isMesh){ o.castShadow = true; o.receiveShadow = true; } });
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
    this.group.rotation.y = -this.yaw;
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
      if (i < 2) w.rotation.y = -this.steerAngle * 0.8;
    }
    // tail light glow when braking
    this.mesh.tailMat.emissiveIntensity = (ctrl.brake > 0.1) ? 1.4 : 0.5;
    this.mesh.glow.intensity = this.nitroActive ? 2.2 : 0;

    this.syncMesh();
  }

  maxSpeedMs() { return this.stats.maxSpeed / 3.6; }

  boundingRadius() { return this.radius; }
}
