import { clamp, wrapAngle } from '../utils/math.js';

export class AIDriver {
  constructor(profile, car, track) {
    this.profile = profile;
    this.car = car;
    this.track = track;
    this.targetIndex = 0;
    this.stuckTime = 0;
    this.recoverTime = 0;
    this.skill = profile.skill ?? 0.9;
    this.aggression = profile.aggression ?? 0.6;
    this.lookAhead = 3;
    this.lane = (Math.random() - 0.5) * 0.7; // her sürücünün şeridi farklı, yığılma olmasın
  }

  reset(track) {
    this.track = track;
    this.targetIndex = 0;
    this.stuckTime = 0;
    this.recoverTime = 0;
  }

  update(dt) {
    const car = this.car;
    const track = this.track;
    if (!track || !track.samples?.length) return { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    if (car.finished) return { throttle: 0, brake: 0.2, steer: 0, drift: false, nitro: false };

    // find nearest sample index
    const samples = track.samples;
    let nearest = 0, bestD = Infinity;
    const step = 4;
    for (let i=0;i<samples.length;i+=step){
      const p=samples[i]; const dx=car.pos.x-p.x, dz=car.pos.z-p.z; const d=dx*dx+dz*dz;
      if(d<bestD){bestD=d; nearest=i;}
    }
    // refine
    for(let o=-8;o<=8;o++){
      const i=(nearest+o+samples.length)%samples.length;
      const p=samples[i]; const dx=car.pos.x-p.x, dz=car.pos.z-p.z; const d=dx*dx+dz*dz;
      if(d<bestD){bestD=d; nearest=i;}
    }
    const look = this.lookAhead + Math.floor(car.speed * 0.05);
    const ahead = samples[(nearest + look) % samples.length];
    const off = this.lane * track.half;
    const target = { x: ahead.x + ahead.nx * off, z: ahead.z + ahead.nz * off };

    // steering toward target
    const dx = target.x - car.pos.x;
    const dz = target.z - car.pos.z;
    const desiredYaw = Math.atan2(dx, dz);
    let yawErr = wrapAngle(desiredYaw - car.yaw);
    // add slight centerline bias
    const near = samples[nearest];
    const lateral = (car.pos.x-near.x)*near.nx + (car.pos.z-near.z)*near.nz;
    yawErr += clamp(-(lateral - this.lane * track.half) * 0.015, -0.2, 0.2);

    const steer = clamp(yawErr * (1.6 + this.skill * 0.6), -1, 1);

    // virajın keskinliğine göre hız
    let curve = 0;
    for (let k=1;k<9;k+=2){
      const a=samples[(nearest+k)%samples.length];
      const b=samples[(nearest+k+2)%samples.length];
      curve += Math.abs(wrapAngle(Math.atan2(b.tx,b.tz)-Math.atan2(a.tx,a.tz)));
    }
    const maxSpeed = car.maxSpeedMs() * (0.74 + this.skill * 0.2);
    const desiredSpeed = maxSpeed * clamp(1 - curve * 0.22, 0.55, 1);

    let throttle = 0, brake = 0;
    if (car.speed < desiredSpeed) throttle = 1;
    else if (car.speed > desiredSpeed + 5) brake = 0.6;
    else throttle = 0.3;

    const drift = false;
    const nitro = car.nitro > 0.25 && curve < 0.2 && Math.abs(steer) < 0.2 && car.speed > 12 && this.aggression > 0.4;

    // small imperfection
    const wobble = (1 - this.skill) * 0.05 * Math.sin(performance.now()*0.002 + this.profile.name.length);

    return { throttle, brake, steer: clamp(steer + wobble, -1, 1), drift, nitro };
  }
}
