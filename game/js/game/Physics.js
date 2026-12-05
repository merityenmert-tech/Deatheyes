import { clamp, wrapAngle } from '../utils/math.js';

export function constrainToTrack(car, track, dt = 1 / 60) {
  const p = nearestSample(track, car.pos);
  const lateral = (car.pos.x - p.x) * p.nx + (car.pos.z - p.z) * p.nz;
  const limit = track.half - 1.2;
  let collided = false;
  if (Math.abs(lateral) > limit) {
    const side = Math.sign(lateral);
    const push = (Math.abs(lateral) - limit) * side;
    car.pos.x -= p.nx * push;
    car.pos.z -= p.nz * push;
    const out = (car.vel.x * p.nx + car.vel.z * p.nz) * side;
    if (out > 0) { car.vel.x -= p.nx * side * out * 1.15; car.vel.z -= p.nz * side * out * 1.15; }
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const into = (fx * p.nx + fz * p.nz) * side * (car.speed < 0 ? -1 : 1);
    // bariyer boyunca kaydır: burun yol yönüne döner, araba sıkışmaz
    const dir = fx * p.tx + fz * p.tz < -0.7 ? -1 : 1;
    const tx = p.tx * dir - p.nx * side * 0.2, tz = p.tz * dir - p.nz * side * 0.2;
    car.yaw = wrapAngle(car.yaw + wrapAngle(Math.atan2(tx, tz) - car.yaw) * Math.min(1, dt * 5));
    if (into > 0) {
      car.speed *= car.touchingWall ? 1 - (0.35 + into * 1.4) * dt : 1 - into * 0.4;
      collided = !car.touchingWall && into > 0.12;
    }
    car.touchingWall = true;
    car.syncMesh();
  } else if (Math.abs(lateral) < limit - 0.4) car.touchingWall = false;
  const off = Math.max(0, Math.abs(lateral) - (track.half - 2.5));
  return { collided, offRoad: off > 0.1, lateral, sample: p };
}

/** Şehirde bina, direk ve ağaçlara çarpma. colliders: {x,z,r} veya {x,z,a,hw,hd} */
export function collideWorld(car, colliders, dt = 1 / 60) {
  let impact = 0, wall = null;
  for (const off of [1.25, 0, -1.25]) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const px = car.pos.x + fx * off, pz = car.pos.z + fz * off;
    const rad = 0.95;
    for (const c of colliders) {
      const dx = px - c.x, dz = pz - c.z;
      const reach = (c.r ?? Math.hypot(c.hw, c.hd)) + rad;
      if (dx * dx + dz * dz > reach * reach) continue;
      let nx, nz, depth;
      if (c.r !== undefined) {
        const d = Math.hypot(dx, dz) || 0.001;
        depth = c.r + rad - d; nx = dx / d; nz = dz / d;
      } else {
        const cos = Math.cos(c.a), sin = Math.sin(c.a);
        const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
        const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd);
        let ux = lx - qx, uz = lz - qz;
        const d = Math.hypot(ux, uz);
        if (d > 0.001) { depth = rad - d; ux /= d; uz /= d; }
        else if (c.hw - Math.abs(lx) < c.hd - Math.abs(lz)) { depth = c.hw - Math.abs(lx) + rad; ux = Math.sign(lx) || 1; uz = 0; }
        else { depth = c.hd - Math.abs(lz) + rad; ux = 0; uz = Math.sign(lz) || 1; }
        nx = ux * cos + uz * sin; nz = -ux * sin + uz * cos;
      }
      if (depth <= 0) continue;
      car.pos.x += nx * depth; car.pos.z += nz * depth;
      wall = { nx, nz };
      const into = car.vel.x * nx + car.vel.z * nz;
      if (into < 0) {
        car.vel.x -= nx * into * 1.2; car.vel.z -= nz * into * 1.2;
        const head = Math.abs(fx * nx + fz * nz);
        impact = Math.max(impact, -into);
        car.speed *= Math.max(0, 1 - head * head * Math.min(1, -into / 6));
      }
    }
  }
  // duvara dayanınca burun duvar boyunca döner: araba olduğu yerde kalmaz
  if (wall && car.speed > -0.5) {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    if (fx * wall.nx + fz * wall.nz < -0.05) {
      const side = (fx * -wall.nz + fz * wall.nx) >= 0 ? 1 : -1;
      const target = Math.atan2(-wall.nz * side + wall.nx * 0.25, wall.nx * side + wall.nz * 0.25);
      car.yaw = wrapAngle(car.yaw + wrapAngle(target - car.yaw) * Math.min(1, dt * 3.2));
    }
  }
  car.syncMesh();
  return impact;
}

export function nearestSample(track, pos) {
  const samples = track.samples;
  // coarse search
  let bestI = 0, bestD = Infinity;
  const step = 3;
  for (let i=0;i<samples.length;i+=step){
    const p=samples[i]; const dx=pos.x-p.x, dz=pos.z-p.z; const d=dx*dx+dz*dz;
    if (d<bestD){bestD=d; bestI=i;}
  }
  // refine
  let best=bestI, bd=bestD;
  for(let o=-8;o<=8;o++){
    const i=(bestI+o+samples.length)%samples.length;
    const p=samples[i]; const dx=pos.x-p.x, dz=pos.z-p.z; const d=dx*dx+dz*dz;
    if(d<bd){bd=d; best=i;}
  }
  return samples[best];
}

export function resolveCarCollisions(cars) {
  const events = [];
  for (let i=0;i<cars.length;i++){
    for (let j=i+1;j<cars.length;j++){
      const a=cars[i], b=cars[j];
      const dx=b.pos.x-a.pos.x, dz=b.pos.z-a.pos.z;
      let dist=Math.sqrt(dx*dx+dz*dz);
      const minDist = (a.radius + b.radius) * 0.68;
      if (dist < 0.0001) { dist=0.0001; }
      if (dist < minDist) {
        const nx=dx/dist, nz=dz/dist;
        const push = (minDist - dist) * 0.5;
        a.pos.x -= nx*push; a.pos.z -= nz*push;
        b.pos.x += nx*push; b.pos.z += nz*push;
        const closing = (a.vel.x - b.vel.x)*nx + (a.vel.z - b.vel.z)*nz;
        if (closing > 0) {
          const imp = closing * 0.55;
          a.vel.x -= imp*nx; a.vel.z -= imp*nz;
          b.vel.x += imp*nx; b.vel.z += imp*nz;
          a.speed -= imp * (Math.sin(a.yaw)*nx + Math.cos(a.yaw)*nz) * 0.4;
          b.speed += imp * (Math.sin(b.yaw)*nx + Math.cos(b.yaw)*nz) * 0.4;
          if (closing > 2.5) events.push({ a,b, strength: clamp(closing*0.12, 0.2, 1.2), x:(a.pos.x+b.pos.x)/2, z:(a.pos.z+b.pos.z)/2 });
        }
      }
    }
  }
  return events;
}
