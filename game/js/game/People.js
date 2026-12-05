// Seyirci ve yayalar: Efsane Diyarları'ndaki KayKit (CC0) karakterlerinin silahsız, sivil kıyafetli çeşitleri.
// Animasyon kareleri önceden "pişirilir" ve örneklenerek çizilir; yüzlerce kişi telefonda da akar.
import * as THREE from '../lib/three.module.js';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { clone } from '../lib/SkeletonUtils.js';
import { mergeGeos } from '../utils/geo.js';

const UP = new THREE.Vector3(0, 1, 0);
const HIDE = /Sword|Shield|Axe|Mug|Spellbook|Wand|Staff|Knife|Crossbow|Throwable|Helmet|_Hat|Cape/;
const MODELS = ['Rogue', 'Rogue_Hooded', 'Barbarian', 'Mage', 'Knight'];
// her model için iki kıyafet rengi (ten ve saç tonları korunur)
const OUTFITS = { Rogue: [0, 0.57], Rogue_Hooded: [0.97, 0.33], Barbarian: [0.6, 0], Mage: [0.12, 0.48], Knight: [0.58, 0.01] };
const FRAMES = { Idle: 2, Walking_A: 6, Cheer: 6 };
const HEIGHT = 1.82;
let library = null;

function recolor(texture, hue) {
  const img = texture.image;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 256, 256);
  if (hue) {
    const data = x.getImageData(0, 0, 256, 256), d = data.data, col = new THREE.Color(), hsl = {};
    for (let i = 0; i < d.length; i += 4) {
      col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace).getHSL(hsl, THREE.SRGBColorSpace);
      const skinOrHair = hsl.h > 0.02 && hsl.h < 0.13;
      if (skinOrHair) continue;
      if (hsl.s < 0.18) col.setHSL(hue, 0.45, hsl.l, THREE.SRGBColorSpace);
      else col.setHSL((hsl.h + hue) % 1, Math.min(1, hsl.s * 1.05), hsl.l, THREE.SRGBColorSpace);
      const out = col.getRGB({}, THREE.SRGBColorSpace);
      d[i] = out.r * 255; d[i + 1] = out.g * 255; d[i + 2] = out.b * 255;
    }
    x.putImageData(data, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
  return t;
}

function bake(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    for (let n = m; n; n = n.parent) if (HIDE.test(n.name)) return;
    const src = m.geometry, count = src.attributes.position.count, pos = new Float32Array(count * 3), v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(src.attributes.position, i);
      if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
      v.applyMatrix4(m.matrixWorld).toArray(pos, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', src.attributes.uv.clone());
    g.setIndex(src.index);
    g.computeVertexNormals();
    parts.push(g);
  });
  return mergeGeos(parts);
}

export async function loadPeople() {
  if (library) return true;
  try {
    const loader = new GLTFLoader();
    const out = [];
    for (const name of MODELS) {
      const gltf = await loader.loadAsync(`./assets/models/${name}.glb`);
      const body = clone(gltf.scene);
      const mixer = new THREE.AnimationMixer(body);
      const frames = {};
      let scale = 0, map = null;
      body.traverse((m) => { if (m.isMesh && !map) map = m.material.map; });
      for (const [clipName, n] of Object.entries(FRAMES)) {
        const clip = gltf.animations.find((a) => a.name === clipName);
        const action = mixer.clipAction(clip);
        mixer.stopAllAction(); action.reset().play();
        frames[clipName] = [];
        for (let k = 0; k < n; k++) {
          mixer.setTime(clip.duration * k / n);
          const geo = bake(body);
          if (!scale) { geo.computeBoundingBox(); scale = HEIGHT / geo.boundingBox.max.y; }
          geo.scale(scale, scale, scale);
          frames[clipName].push(geo);
        }
      }
      for (const hue of OUTFITS[name]) out.push({ frames, mat: new THREE.MeshStandardMaterial({ map: recolor(map, hue), roughness: 0.85 }) });
    }
    // paylaşılan kaynaklar sahne temizlenirken silinmesin
    for (const t of out) { t.mat.userData.shared = t.mat.map.userData.shared = true; for (const list of Object.values(t.frames)) for (const g of list) g.userData.shared = true; }
    library = out;
    return true;
  } catch (e) {
    console.warn('Karakterler yüklenemedi', e);
    return false;
  }
}

export const peopleReady = () => !!library;

/** spots: {x,z,y,ry,walk,cheer} */
export function createPeople(group, spots, r) {
  const people = spots.map((p, i) => ({ ...p, type: (i * 3 + Math.floor(r() * 3)) % library.length, h: 0.9 + r() * 0.18, ph: r() * 10 }));
  const batches = new Map();
  library.forEach((t, ti) => {
    const mine = people.filter((p) => p.type === ti).length;
    if (!mine) return;
    for (const [clip, list] of Object.entries(t.frames)) list.forEach((geo, k) => {
      const m = new THREE.InstancedMesh(geo, t.mat, mine);
      m.frustumCulled = false; m.count = 0;
      group.add(m); batches.set(`${ti}/${clip}/${k}`, m);
    });
  });
  // seyircilerin elinde bayraklar
  const fans = people.filter((p, i) => p.cheer && i % 3 === 0);
  const flagGeo = mergeGeos([new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5).translate(0, 0.55, 0), new THREE.BoxGeometry(0.55, 0.34, 0.02).translate(0.29, 0.93, 0)]);
  const flags = fans.length ? new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), fans.length) : null;
  if (flags) { const c = new THREE.Color(); fans.forEach((p, i) => flags.setColorAt(i, c.setHSL(r(), 0.8, 0.55))); flags.frustumCulled = false; group.add(flags); }

  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const update = (t) => {
    for (const m of batches.values()) m.count = 0;
    for (const p of people) {
      let { x, z, ry } = p, clip = p.cheer ? 'Cheer' : 'Idle', rate = p.cheer ? 6 : 1.2;
      if (p.walk) {
        const a = t * 0.3 + p.ph, off = Math.sin(a) * 4;
        x += Math.sin(p.ry) * off; z += Math.cos(p.ry) * off;
        if (Math.cos(a) < 0) ry += Math.PI;
        clip = 'Walking_A'; rate = 6.5;
      }
      const k = Math.floor(t * rate + p.ph) % FRAMES[clip];
      const m = batches.get(`${p.type}/${clip}/${k}`);
      mtx.compose(v.set(x, p.y || 0, z), q.setFromAxisAngle(UP, ry), s.setScalar(p.h));
      m.setMatrixAt(m.count++, mtx);
    }
    for (const m of batches.values()) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; }
    if (flags) {
      fans.forEach((p, i) => {
        mtx.compose(v.set(p.x + Math.cos(p.ry) * 0.5, (p.y || 0) + 1.15, p.z - Math.sin(p.ry) * 0.5), q.setFromEuler(e.set(0, p.ry, Math.sin(t * 4 + p.ph) * 0.4)), s.setScalar(1));
        flags.setMatrixAt(i, mtx);
      });
      flags.instanceMatrix.needsUpdate = true;
    }
  };
  update(0);
  let acc = 0;
  return (dt, t) => { acc += dt; if (acc < 1 / 14) return; acc = 0; update(t); };
}
