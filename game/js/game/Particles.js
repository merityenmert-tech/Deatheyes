import * as THREE from '../lib/three.module.js';

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.geo = new THREE.SphereGeometry(0.25, 6, 6);
  }
  burst(pos, color=0xffffff, count=8, spread=1.5) {
    for(let i=0;i<count;i++){
      const mat = new THREE.MeshBasicMaterial({ color, transparent:true, opacity:0.9 });
      const m = new THREE.Mesh(this.geo, mat);
      m.position.set(pos.x + (Math.random()-0.5)*0.5, (pos.y||0.8) + Math.random()*0.5, pos.z + (Math.random()-0.5)*0.5);
      m.userData.vel = { x:(Math.random()-0.5)*spread, y:Math.random()*1.2, z:(Math.random()-0.5)*spread };
      m.userData.life = 0.6 + Math.random()*0.4;
      this.scene.add(m);
      this.items.push(m);
    }
  }
  update(dt) {
    for (let i=this.items.length-1;i>=0;i--){
      const m=this.items[i];
      m.userData.life -= dt;
      m.position.x += m.userData.vel.x*dt;
      m.position.y += m.userData.vel.y*dt;
      m.position.z += m.userData.vel.z*dt;
      m.userData.vel.y -= dt*2.5;
      m.material.opacity = Math.max(0, m.userData.life);
      if (m.userData.life <= 0) { this.scene.remove(m); m.material.dispose(); this.items.splice(i,1); }
    }
  }
  clear() {
    for (const m of this.items) { this.scene.remove(m); m.material.dispose(); }
    this.items.length = 0;
  }
}
