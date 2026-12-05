// Toplanabilir nitro balonları (yarış ve keşif).
import * as THREE from '../lib/three.module.js';

export function createBalloons(group, spots) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.strokeStyle = '#05445e'; x.lineWidth = 4;
  x.beginPath(); [[37, 3], [13, 36], [29, 36], [25, 61], [51, 25], [35, 25]].forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.stroke(); x.fill();
  const bolt = new THREE.CanvasTexture(c); bolt.colorSpace = THREE.SRGBColorSpace;
  const skin = new THREE.MeshStandardMaterial({ color: 0x14d9ff, emissive: 0x0aa6e0, emissiveIntensity: 0.75, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.82 });
  const ballGeo = new THREE.SphereGeometry(0.85, 18, 14).scale(1, 1.15, 1);
  const knotGeo = new THREE.ConeGeometry(0.2, 0.3, 8).translate(0, -1.08, 0);
  const ringGeo = new THREE.RingGeometry(1, 1.4, 24).rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.55, depthWrite: false });
  const iconMat = new THREE.SpriteMaterial({ map: bolt, transparent: true, depthTest: false });
  const list = spots.map((s, i) => {
    const node = new THREE.Group();
    const ball = new THREE.Group();
    const icon = new THREE.Sprite(iconMat); icon.scale.set(1.15, 1.15, 1);
    ball.add(new THREE.Mesh(ballGeo, skin), new THREE.Mesh(knotGeo, skin), icon);
    ball.position.y = 1.7;
    const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.y = 0.08;
    node.add(ball, ring); node.position.set(s.x, 0, s.z); group.add(node);
    return { x: s.x, z: s.z, node, ball, wait: 0, phase: i * 1.7 };
  });
  // uzaktaki balonların simgesi binaların arkasından görünmesin
  return {
    list,
    update(dt, t, cars, onPick) {
      const eye = cars[0]?.pos;
      for (const b of list) {
        if (b.wait > 0) { b.wait -= dt; if (b.wait > 0) continue; }
        const d = eye ? (b.x - eye.x) ** 2 + (b.z - eye.z) ** 2 : 0;
        b.node.visible = d < 120 * 120;
        b.ball.position.y = 1.7 + Math.sin(t * 2.4 + b.phase) * 0.22;
        for (const car of cars) {
          const dx = car.pos.x - b.x, dz = car.pos.z - b.z;
          if (dx * dx + dz * dz > 7 || car.pos.y > 2.5 || car.finished) continue;
          b.wait = car.isPlayer ? 8 : 4; b.node.visible = false;
          car.nitro = Math.min(1, car.nitro + 0.45);
          car.boost = car.isPlayer ? 1.3 : 0.5;
          onPick?.(car, b);
          break;
        }
      }
    },
  };
}

/** Pist boyunca sırayla sağ, orta ve sol şeritte balonlar. */
export function trackBalloonSpots(track) {
  const spots = [];
  let next = 55, k = 0;
  for (const p of track.samples) {
    if (p.s < next || p.s > track.totalLen - 25) continue;
    next += 75;
    const lanes = [[-0.5, 0], [0, 0.5], [0.5, -0.5], [0]][k++ % 4];
    for (const l of lanes) spots.push({ x: p.x + p.nx * l * track.half, z: p.z + p.nz * l * track.half });
  }
  return spots;
}
