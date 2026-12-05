// Ana menü: şehir merkezindeki 3D garaj / showroom
import * as THREE from '../lib/three.module.js';
import { createCarMesh } from './Car.js';
import { buildStreetscape, createCrowd } from './City.js';

export function buildShowroom() {
  const group = new THREE.Group();
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; group.add(m); return m; };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), std({ color: 0x262b36, roughness: 0.9 }), 0, -0.02, 0);
  mesh(new THREE.CircleGeometry(15, 64).rotateX(-Math.PI / 2), std({ color: 0x151a24, roughness: 0.18, metalness: 0.75 }), 0, 0.01, 0);
  mesh(new THREE.CylinderGeometry(3.7, 3.9, 0.22, 64), std({ color: 0x2b3242, roughness: 0.25, metalness: 0.8 }), 0, 0.11, 0);
  const neon = (c) => new THREE.MeshBasicMaterial({ color: c });
  mesh(new THREE.TorusGeometry(3.75, 0.04, 8, 90).rotateX(Math.PI / 2), neon(0xff4d2e), 0, 0.23, 0);
  mesh(new THREE.TorusGeometry(15, 0.07, 8, 120).rotateX(Math.PI / 2), neon(0x22d3ee), 0, 0.06, 0);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, x = Math.cos(a) * 15, z = Math.sin(a) * 15;
    mesh(new THREE.BoxGeometry(0.4, 5.4, 0.4), std({ color: 0x39425a, metalness: 0.8, roughness: 0.3 }), x, 2.7, z);
    mesh(new THREE.BoxGeometry(0.09, 4.8, 0.09), neon(i % 2 ? 0x22d3ee : 0xff4d2e), x * 0.975, 2.7, z * 0.975);
  }
  mesh(new THREE.TorusGeometry(15, 0.22, 6, 80).rotateX(Math.PI / 2), std({ color: 0x39425a, metalness: 0.8, roughness: 0.3 }), 0, 5.4, 0);
  // garajın çevresinde dönen bulvar ve şehir
  const R = 36, N = 72;
  const ring = Array.from({ length: N }, (_, i) => { const a = i / N * Math.PI * 2; return { x: Math.cos(a) * R, z: Math.sin(a) * R, tx: -Math.sin(a), tz: Math.cos(a), nx: -Math.cos(a), nz: -Math.sin(a), len: Math.PI * 2 * R / N }; });
  mesh(new THREE.RingGeometry(R - 6, R + 6, 96).rotateX(-Math.PI / 2), std({ color: 0x2f343c, roughness: 0.85 }), 0, 0.02, 0);
  const outer = ring.map((p) => ({ ...p }));
  const city = buildStreetscape(group, outer, 6, (x, z) => { const d = Math.hypot(x, z); return d < R ? (d > 22 && d < R - 8 ? R - d : 0) : d - R; }, r, 'night', 'medium');
  const staff = createCrowd(group, [[-5.6, -2.6], [-6.2, -0.9], [-3.4, -6.2], [-1.2, -6.8], [-8, 3], [6.5, -7], [8, 5.5], [-5, 6.5], [10, -1], [2, -8.5]].map(([x, z], i) => ({ x, z, y: 0, ry: Math.atan2(-x, -z), cheer: i % 3 === 0 })), r);
  let car = null;
  return {
    group,
    setCar(def) {
      const yaw = car ? car.rotation.y : 0.6;
      if (car) { group.remove(car); car.traverse((o) => { if (!o.geometry?.userData.shared) o.geometry?.dispose(); o.material?.dispose?.(); }); }
      car = createCarMesh(def).group;
      car.position.y = 0.22; car.rotation.y = yaw;
      group.add(car);
    },
    update(dt, t) { if (car) car.rotation.y += dt * 0.25; city(dt, t, null); staff(dt, t, null); },
  };
}
