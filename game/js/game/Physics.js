import { clamp } from '../utils/math.js';

export function constrainToTrack(car, track) {
  // keep car near road; push back toward centerline if outside width
  const p = nearestSample(track, car.pos);
  const dx = car.pos.x - p.x;
  const dz = car.pos.z - p.z;
  const lateral = dx * p.nx + dz * p.nz;
  const limit = track.half - 1.2;
  let collided = false;
  if (Math.abs(lateral) > limit) {
    const push = (Math.abs(lateral) - limit) * Math.sign(lateral);
    car.pos.x -= p.nx * push;
    car.pos.z -= p.nz * push;
    // damp velocity into track direction
    const forwardX = Math.sin(car.yaw);
    const forwardZ = Math.cos(car.yaw);
    // reflect lateral component
    car.vel.x -= p.nx * (car.vel.x * p.nx + car.vel.z * p.nz) * 1.2;
    car.vel.z -= p.nz * (car.vel.x * p.nx + car.vel.z * p.nz) * 1.2;
    car.speed *= 0.86;
    collided = true;
  }
  // soft ground outside
  const off = Math.max(0, Math.abs(lateral) - (track.half - 2.5));
  return { collided, offRoad: off > 0.1, lateral, sample: p };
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
      const minDist = (a.radius + b.radius) * 0.85;
      if (dist < 0.0001) { dist=0.0001; }
      if (dist < minDist) {
        const nx=dx/dist, nz=dz/dist;
        const overlap = (minDist - dist);
        const push = overlap * 0.5;
        a.pos.x -= nx*push; a.pos.z -= nz*push;
        b.pos.x += nx*push; b.pos.z += nz*push;
        // velocity exchange along normal
        const va = a.vel.x*nx + a.vel.z*nz;
        const vb = b.vel.x*nx + b.vel.z*nz;
        const impulse = (vb - va) * 0.7;
        a.vel.x += impulse*nx; a.vel.z += impulse*nz;
        b.vel.x -= impulse*nx; b.vel.z -= impulse*nz;
        a.speed *= 0.92; b.speed *= 0.92;
        events.push({ a,b, strength: clamp(overlap*0.6, 0.2, 1.2), x:(a.pos.x+b.pos.x)/2, z:(a.pos.z+b.pos.z)/2 });
      }
    }
  }
  return events;
}
