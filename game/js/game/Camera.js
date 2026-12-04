export class CameraRig {
  constructor(renderer) {
    this.renderer = renderer;
    this.shake = 0;
  }
  update(target, dt, mode='follow') {
    if (!target) return;
    this.renderer.follow(target.pos, target.yaw, Math.min(1, Math.abs(target.speed) / (target.maxSpeedMs() || 50)), dt);
    if (this.shake > 0) {
      this.renderer.camera.position.x += (Math.random()-0.5)*this.shake;
      this.renderer.camera.position.y += (Math.random()-0.5)*this.shake*0.5;
      this.shake = Math.max(0, this.shake - dt*2.5);
    }
  }
  hit(amount=0.4){ this.shake = Math.min(1.2, this.shake + amount); }
}
