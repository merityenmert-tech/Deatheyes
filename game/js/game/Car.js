import * as THREE from '../lib/three.module.js';
import { mergeGeos } from '../utils/geo.js';
import { clamp, wrapAngle } from '../utils/math.js';

// Yan profil parametreleri: kaput/bagaj yüksekliği, kabin başlangıç-bitiş (boyun oranı), tavan yüksekliği
const STYLES = {
  'Hatchback':  { hood:.80, deck:.92, c0:-.47, r0:-.38, r1:.02, c1:.22, roof:.60, wing:0 },
  'Sedan':      { hood:.82, deck:.90, c0:-.34, r0:-.20, r1:.06, c1:.23, roof:.55, wing:0 },
  'Coupe':      { hood:.76, deck:.86, c0:-.38, r0:-.18, r1:.02, c1:.20, roof:.50, wing:1 },
  'Sport':      { hood:.68, deck:.86, c0:-.36, r0:-.17, r1:.01, c1:.22, roof:.46, wing:1 },
  'Muscle':     { hood:.86, deck:.92, c0:-.34, r0:-.22, r1:-.02, c1:.12, roof:.50, wing:1 },
  'Super Sport':{ hood:.60, deck:.84, c0:-.34, r0:-.12, r1:.06, c1:.28, roof:.43, wing:2 },
  'SUV':        { hood:1.0, deck:1.08, c0:-.48, r0:-.44, r1:.08, c1:.22, roof:.70, wing:0 },
  'Off-Road':   { hood:1.04, deck:1.08, c0:-.46, r0:-.43, r1:.07, c1:.17, roof:.72, wing:0 },
  'Elektrik':   { hood:.70, deck:.90, c0:-.45, r0:-.20, r1:.06, c1:.31, roof:.52, wing:0 },
  'Hyper':      { hood:.56, deck:.82, c0:-.32, r0:-.10, r1:.08, c1:.30, roof:.41, wing:2 },
  'Gece Yarış': { hood:.64, deck:.86, c0:-.36, r0:-.15, r1:.04, c1:.26, roof:.44, wing:2 },
  'Ralli':      { hood:.82, deck:.96, c0:-.45, r0:-.37, r1:.04, c1:.21, roof:.58, wing:2 },
  'Pikap':      { hood:1.0, deck:1.04, c0:-.10, r0:-.08, r1:.12, c1:.24, roof:.68, wing:0 },
  'Klasik':     { hood:.90, deck:.90, c0:-.30, r0:-.22, r1:.04, c1:.15, roof:.60, wing:0 },
  'Roadster':   { hood:.72, deck:.84, c0:-.20, r0:-.12, r1:.02, c1:.13, roof:.30, wing:0, open:true },
  'Limuzin':    { hood:.82, deck:.90, c0:-.37, r0:-.29, r1:.15, c1:.25, roof:.52, wing:0 },
  'Minivan':    { hood:.92, deck:1.05, c0:-.49, r0:-.47, r1:.17, c1:.34, roof:.76, wing:0 },
  'Buggy':      { hood:.66, deck:.80, c0:-.28, r0:-.22, r1:.06, c1:.18, roof:.66, wing:1, open:true, cage:true },
  'Gran Turismo': { hood:.74, deck:.86, c0:-.38, r0:-.20, r1:-.02, c1:.13, roof:.46, wing:1 },
};

function sideExtrude(shape, width, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel*2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 });
  geo.rotateY(-Math.PI/2);
  geo.translate((width - bevel*2)/2, 0, 0);
  return geo;
}

function pinch(geo, fn) {
  const p = geo.attributes.position;
  for (let i=0;i<p.count;i++) p.setX(i, p.getX(i) * fn(p.getY(i), p.getZ(i)));
  geo.computeVertexNormals();
  return geo;
}

let blob = null;
function blobTexture() {
  if (blob) return blob;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 6, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,.62)'); g.addColorStop(0.65, 'rgba(0,0,0,.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  blob = new THREE.CanvasTexture(c); blob.userData.shared = true;
  return blob;
}

function createFormula(def) {
  const group = new THREE.Group(), L = def.body.l, W = def.body.w, R = def.body.wheel;
  const paint = new THREE.MeshPhysicalMaterial({ color: def.color, metalness: 0.65, roughness: 0.28, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.55, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.2, metalness: 1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2d2d, emissive: 0xff1a1a, emissiveIntensity: 0.6 });
  const add = (mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; group.add(m); return m; };
  add(paint, new THREE.CylinderGeometry(0.13, 0.36, L*0.42, 12), 0, 0.45, L*0.27, Math.PI/2);
  add(paint, new THREE.CapsuleGeometry(0.36, L*0.34, 6, 14), 0, 0.46, -L*0.12, Math.PI/2);
  for (const s of [-1, 1]) { add(paint, new THREE.CapsuleGeometry(0.2, L*0.24, 5, 10), s*0.52, 0.38, -L*0.1, Math.PI/2); add(dark, new THREE.CircleGeometry(0.15, 12), s*0.52, 0.38, L*0.12+0.2); }
  add(paint, new THREE.ConeGeometry(0.26, L*0.34, 10), 0, 0.82, -L*0.24, -Math.PI/2);
  add(dark, new THREE.BoxGeometry(W*0.7, 0.07, L*0.7), 0, 0.2, 0);
  add(chrome, new THREE.TorusGeometry(0.3, 0.04, 6, 18, Math.PI), 0, 0.78, L*0.02);
  add(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }), new THREE.SphereGeometry(0.19, 16, 12), 0, 0.82, -L*0.05);
  add(dark, new THREE.BoxGeometry(W, 0.05, 0.36), 0, 0.2, L*0.5);
  add(paint, new THREE.BoxGeometry(W, 0.04, 0.18), 0, 0.29, L*0.49, -0.25);
  add(dark, new THREE.BoxGeometry(W*0.8, 0.06, 0.4), 0, 1.0, -L*0.47, 0.18);
  for (const s of [-1, 1]) { add(paint, new THREE.BoxGeometry(0.05, 0.5, 0.5), s*W*0.4, 0.86, -L*0.47); add(dark, new THREE.BoxGeometry(0.06, 0.5, 0.1), s*0.18, 0.7, -L*0.46); }
  add(tailMat, new THREE.BoxGeometry(0.2, 0.12, 0.05), 0, 0.42, -L*0.47);
  const tire = new THREE.CylinderGeometry(R, R, 0.36, 24).rotateZ(Math.PI/2);
  const rim = mergeGeos([new THREE.TorusGeometry(R*0.55, 0.03, 6, 20).rotateY(Math.PI/2).translate(0.19,0,0), new THREE.TorusGeometry(R*0.55, 0.03, 6, 20).rotateY(Math.PI/2).translate(-0.19,0,0), new THREE.BoxGeometry(0.39, R*1.05, 0.07), new THREE.BoxGeometry(0.39, 0.07, R*1.05)]);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.9 });
  const wheels = [];
  for (const [sx, z] of [[-1, L*0.32], [1, L*0.32], [-1, -L*0.3], [1, -L*0.3]]) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(tire, tireMat), new THREE.Mesh(rim, chrome));
    w.children.forEach((m) => { m.castShadow = true; });
    w.position.set(sx*(W/2+0.02), R, z); group.add(w); wheels.push(w);
    add(dark, new THREE.CylinderGeometry(0.03, 0.03, W/2, 6), sx*W/4, R, z, 0, 0, Math.PI/2);
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W*1.45, L*1.2).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }));
  shadow.position.y = 0.05; group.add(shadow);
  const glow = new THREE.Group();
  const flame = new THREE.MeshBasicMaterial({ color: 0x55ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 10), flame); f.rotation.x = -Math.PI/2; f.position.set(0, 0.42, -L/2-0.55); glow.add(f);
  glow.visible = false; group.add(glow);
  return { group, wheels, glow, tailMat };
}

export function createCarMesh(def) {
  if (def.type === 'Formula') return createFormula(def);
  const group = new THREE.Group();
  const b = def.body, st = STYLES[def.type] || STYLES.Sedan;
  const W = b.w, L = b.l, R = b.wheel * 1.06;
  const sill = R * 0.62, hood = sill + st.hood * 0.62, deck = sill + st.deck * 0.62, roof = deck + st.roof;
  const zf = L*0.32, zr = -L*0.31, arch = R + 0.07;

  const bins = new Map();
  const add = (mat, geo, x=0, y=0, z=0, rx=0, ry=0, rz=0) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x,y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)), new THREE.Vector3(1,1,1));
    geo.applyMatrix4(m);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(geo);
  };
  const paint = new THREE.MeshPhysicalMaterial({ color: def.color, metalness: 0.65, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.6, metalness: 0.4 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1520, metalness: 0.9, roughness: 0.06, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.18, metalness: 1 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 1.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2d2d, emissive: 0xff1a1a, emissiveIntensity: 0.6 });
  const plate = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.5 });

  // alt gövde (tekerlek boşluklu)
  const s = new THREE.Shape();
  s.moveTo(-L/2+0.08, sill);
  s.lineTo(zr-arch, sill); s.absarc(zr, sill, arch, Math.PI, 0, true);
  s.lineTo(zf-arch, sill); s.absarc(zf, sill, arch, Math.PI, 0, true);
  s.lineTo(L/2-0.14, sill);
  s.quadraticCurveTo(L/2+0.02, sill+0.04, L/2, sill+0.26);
  s.quadraticCurveTo(L/2-0.02, hood-0.08, L/2-0.3, hood-0.04);
  s.quadraticCurveTo(L*0.32, hood+0.08, L*st.c1, deck);
  s.lineTo(L*st.c0, deck+0.02);
  s.quadraticCurveTo(-L/2+0.04, deck+0.03, -L/2, deck-0.16);
  s.lineTo(-L/2, sill+0.18);
  s.quadraticCurveTo(-L/2, sill, -L/2+0.08, sill);
  add(paint, pinch(sideExtrude(s, W, 0.13), (y,z) => 1 - 0.14*Math.pow(Math.abs(z)/(L/2), 4)));
  const caliper = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.4, metalness: 0.3 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xffa200, emissive: 0xff8800, emissiveIntensity: 0.5 });

  // cam kabini ve tavan
  const taper = (y) => 1 - 0.24*Math.max(0, (y-deck)/st.roof);
  const g = new THREE.Shape();
  g.moveTo(L*st.c0, deck-0.04);
  g.quadraticCurveTo(L*(st.r0-0.03), roof-0.04, L*st.r0, roof-0.03);
  g.quadraticCurveTo(L*(st.r0+st.r1)/2, roof+0.04, L*st.r1, roof-0.03);
  g.lineTo(L*st.c1, deck-0.04);
  if (st.open) {
    // ön cam, koltuklar, sürücü kaskı
    add(glass, new THREE.BoxGeometry(W*0.72, 0.42, 0.04), 0, deck+0.2, L*st.c1-0.12, -0.55);
    for (const x of [-W*0.2, W*0.2]) { add(dark, new THREE.BoxGeometry(0.42, 0.5, 0.14), x, deck+0.16, L*st.r0, -0.2); add(chrome, new THREE.TorusGeometry(0.17, 0.035, 6, 12, Math.PI), x, deck+0.34, L*st.r0-0.14); }
    add(paint, new THREE.SphereGeometry(0.17, 14, 12), -W*0.2, deck+0.5, L*st.r0+0.2);
    add(dark, new THREE.TorusGeometry(0.15, 0.025, 6, 16), -W*0.2, deck+0.18, L*st.r0+0.55, -0.4);
    if (st.cage) for (const x of [-W*0.4, W*0.4]) {
      for (const z of [L*st.r0-0.3, L*st.r1+0.1]) add(dark, new THREE.CylinderGeometry(0.045, 0.045, st.roof+0.1, 8), x, deck+st.roof/2, z);
      add(dark, new THREE.CylinderGeometry(0.045, 0.045, L*(st.r1-st.r0)+0.5, 8), x, deck+st.roof+0.03, L*(st.r0+st.r1)/2-0.1, Math.PI/2);
    }
    if (st.cage) for (let i=-2;i<=2;i++) add(lightMat, new THREE.SphereGeometry(0.075, 8, 6), i*0.22, deck+st.roof+0.11, L*st.r1+0.1);
  } else add(glass, pinch(sideExtrude(g, W*0.86, 0.07), taper));
  const t = new THREE.Shape();
  t.moveTo(L*st.r0, roof-0.05);
  t.quadraticCurveTo(L*(st.r0+st.r1)/2, roof+0.04, L*st.r1, roof-0.05);
  t.quadraticCurveTo(L*(st.r0+st.r1)/2, roof+0.11, L*st.r0, roof-0.05);
  if (!st.open) add(paint, pinch(sideExtrude(t, W*0.7, 0.03), () => 0.96));
  const bz = L*(st.r0+st.r1)/2;
  for (const side of [-1,1]) {
    if (!st.open) add(paint, new THREE.BoxGeometry(0.05, st.roof, 0.12), side*W*0.375, deck+st.roof*0.46, bz, 0, 0, side*0.24);
    add(amber, new THREE.BoxGeometry(0.07, 0.05, 0.1), side*(W/2-0.02), hood-0.2, L/2-0.32);
    add(dark, new THREE.BoxGeometry(0.012, deck-sill-0.12, 0.018), side*(W/2+0.001), (deck+sill)/2, bz+0.42);
    add(chrome, new THREE.SphereGeometry(0.06, 10, 8), side*W*0.32, hood-0.17, L/2-0.035);
    // aynalar, kapı kolu, marşpiyel, çamurluk kenarı
    add(paint, new THREE.BoxGeometry(0.24, 0.13, 0.15), side*(W/2+0.07), deck+0.12, L*st.c1-0.12);
    add(chrome, new THREE.BoxGeometry(0.03, 0.04, 0.2), side*(W/2-0.005), deck-0.14, bz-0.12);
    add(dark, new THREE.BoxGeometry(0.1, 0.14, zf-zr-arch*2), side*(W/2-0.06), sill+0.04, (zf+zr)/2);
    for (const z of [zf,zr]) add(dark, new THREE.TorusGeometry(arch, 0.035, 5, 14, Math.PI), side*(W/2*0.95), sill, z, 0, Math.PI/2);
    add(lightMat, new THREE.BoxGeometry(W*0.22, 0.09, 0.1), side*W*0.27, hood-0.17, L/2-0.06, 0, side*0.2);
    add(tailMat, new THREE.BoxGeometry(W*0.28, 0.09, 0.07), side*W*0.25, deck-0.2, -L/2-0.005);
    add(chrome, new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), side*W*0.28, sill+0.07, -L/2+0.02, Math.PI/2);
  }
  add(dark, new THREE.BoxGeometry(W*0.46, 0.17, 0.08), 0, sill+0.2, L/2-0.02);
  add(chrome, new THREE.BoxGeometry(W*0.48, 0.025, 0.09), 0, sill+0.3, L/2-0.02);
  add(dark, new THREE.BoxGeometry(W*0.9, 0.09, 0.3), 0, sill, L/2-0.14);
  add(dark, new THREE.BoxGeometry(W*0.82, 0.16, 0.2), 0, sill+0.05, -L/2+0.08);
  add(plate, new THREE.BoxGeometry(0.46, 0.12, 0.02), 0, sill+0.25, -L/2-0.02);
  add(plate, new THREE.BoxGeometry(0.46, 0.11, 0.02), 0, sill+0.08, L/2+0.02);
  if (st.wing) {
    const h = st.wing === 2 ? 0.3 : 0.1;
    add(st.wing === 2 ? dark : paint, new THREE.BoxGeometry(W*0.92, 0.05, 0.32), 0, deck+h, -L/2+0.2, -0.08);
    for (const x of [-W*0.28, W*0.28]) add(dark, new THREE.BoxGeometry(0.06, h, 0.14), x, deck+h/2, -L/2+0.22);
  }
  if (def.type === 'Off-Road' || def.type === 'SUV') for (const x of [-W*0.3, W*0.3]) add(dark, new THREE.BoxGeometry(0.07, 0.07, L*0.4), x, roof+0.1, bz);
  if (def.type === 'Pikap') {
    for (const x of [-W*0.43, W*0.43]) add(paint, new THREE.BoxGeometry(0.14, 0.34, L*0.36), x, deck+0.14, -L*0.3);
    add(paint, new THREE.BoxGeometry(W*0.92, 0.34, 0.12), 0, deck+0.14, -L*0.485);
    add(dark, new THREE.BoxGeometry(W*0.72, 0.04, L*0.36), 0, deck+0.03, -L*0.3);
    add(chrome, new THREE.TorusGeometry(W*0.34, 0.05, 6, 16, Math.PI), 0, deck+0.3, -L*0.13);
  }
  if (def.type === 'Klasik') {
    for (const y of [sill+0.2]) { add(chrome, new THREE.BoxGeometry(W*0.96, 0.09, 0.12), 0, y, L/2+0.02); add(chrome, new THREE.BoxGeometry(W*0.96, 0.09, 0.12), 0, y, -L/2-0.03); }
    for (const x of [-W*0.32, W*0.32]) add(lightMat, new THREE.SphereGeometry(0.12, 14, 10), x, hood-0.15, L/2-0.07);
    for (const x of [-W/2, W/2]) add(chrome, new THREE.BoxGeometry(0.025, 0.035, L*0.8), x, deck-0.2, 0);
  }
  if (def.type === 'Muscle') add(dark, new THREE.BoxGeometry(0.55, 0.12, 0.7), 0, hood+0.1, L*0.28);

  for (const [mat, geos] of bins) group.add(new THREE.Mesh(mergeGeos(geos), mat));
  // yere temas gölgesi: araba yolda otursun, havada gibi durmasın
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W*1.45, L*1.2).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }));
  shadow.position.y = 0.05; shadow.userData.noShadow = true;
  group.add(shadow);

  // tekerlekler: lastik + çok kollu jant
  const tire = new THREE.LatheGeometry([[R*0.64,-0.15],[R*0.9,-0.16],[R,-0.1],[R,0.1],[R*0.9,0.16],[R*0.64,0.15]].map(p=>new THREE.Vector2(p[0],p[1])), 24);
  tire.rotateZ(Math.PI/2);
  const rimParts = [];
  const part = (geo) => { rimParts.push(geo); return geo; };
  for (const x of [-0.13, 0.13]) {
    part(new THREE.TorusGeometry(R*0.62, 0.028, 6, 24)).rotateY(Math.PI/2).translate(x,0,0);
    part(new THREE.CylinderGeometry(R*0.16, R*0.16, 0.06, 10)).rotateZ(Math.PI/2).translate(x,0,0);
    for (let k=0;k<7;k++) part(new THREE.BoxGeometry(0.03, R*0.56, 0.055)).translate(0, R*0.34, 0).rotateX(k/7*Math.PI*2).translate(x,0,0);
  }
  const rimGeo = mergeGeos(rimParts);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.92, side: THREE.DoubleSide });
  const wheels = [];
  for (const [sx, z] of [[-1,zf],[1,zf],[-1,zr],[1,zr]]) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(tire, tireMat), new THREE.Mesh(rimGeo, chrome));
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, R*0.24, R*0.5), caliper);
    cal.position.set(sx*0.08, R*0.34, 0);
    w.add(cal);
    w.position.set(sx*(W/2-0.1), R, z);
    group.add(w);
    wheels.push(w);
  }

  // nitro alevi
  const glow = new THREE.Group();
  const flame = new THREE.MeshBasicMaterial({ color: 0x55ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const x of [-W*0.28, W*0.28]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.9, 10), flame); f.rotation.x = -Math.PI/2; f.position.set(x, sill+0.07, -L/2-0.5); glow.add(f); }
  glow.visible = false;
  group.add(glow);

  group.traverse((o)=>{ if(o.isMesh && o.material !== flame && !o.userData.noShadow){ o.castShadow = true; o.receiveShadow = true; } });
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
    this.slip = 0; this.boost = 0; this.touchingWall = false; this.stuckTime = 0; this.wrongTime = 0; this.estimated = false;
    this.syncMesh();
  }

  syncMesh() {
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.yaw;
  }

  getSpeedKmh() { return this.speed * 3.6; }

  applyControl(ctrl, dt, surface = 1) {
    if (this.finished) { ctrl = { throttle:0, brake:0, steer:0, drift:false, nitro:false }; }
    const stats = this.stats;
    // Direksiyon
    const v = this.speed;
    this.steerAngle += ((ctrl.steer || 0) * 0.55 - this.steerAngle) * Math.min(1, dt * 11);

    const drifting = !!ctrl.drift && Math.abs(v) > 8 && Math.abs(ctrl.steer) > 0.15;
    this.drift = drifting;
    if (drifting) this.driftAmount = clamp(this.driftAmount + dt * 1.8, 0, 1);
    else this.driftAmount = clamp(this.driftAmount - dt * 2.5, 0, 1);

    // Nitro
    const wantsNitro = !!ctrl.nitro && this.nitro > 0.02 && (ctrl.throttle > 0.1) && Math.abs(this.speed) > 3;
    this.boost = Math.max(0, (this.boost || 0) - dt);
    this.nitroActive = wantsNitro || (this.boost > 0 && ctrl.throttle > 0.1);
    if (wantsNitro && !this.boost) this.nitro -= dt * (0.18 / (stats.nitroCapacity / 5));
    else this.nitro = clamp(this.nitro + dt * 0.022 * (drifting ? 1.6 : 1), 0, 1);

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
    // geri vitesteyken gaza basınca çabuk toparlan
    if ((ctrl.throttle || 0) > 0 && this.speed < 0) this.speed += 16 * dt;
    this.speed = clamp(this.speed, -12, Math.max(maxSpeed * 1.05, this.speed - 12 * dt));
    if (Math.abs(this.speed) < 0.15 && !(ctrl.throttle > 0) && !(ctrl.brake > 0)) this.speed = 0;

    // dönüş: düşük hızda da döner, yüksek hızda yumuşar
    const abs = Math.abs(this.speed);
    // düşük hızda olduğu yerde fırıl fırıl dönmesin
    const response = clamp(abs / 13, 0, 1) * (1 - 0.42 * clamp(abs / 55, 0, 1));
    const yawRate = (this.steerAngle / 0.55) * (1.7 + stats.handling * 0.09) * response * (drifting ? 1.35 : 1);
    this.yaw = wrapAngle(this.yaw + yawRate * dt * (this.speed >= 0 ? 1 : -1));
    // lastik tutuşu: hız vektörü burnun baktığı yöne hızla oturur, driftte kayar
    const grip = drifting ? 2.8 : 10 + stats.handling * 0.8;
    const k = 1 - Math.exp(-grip * dt);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.vel.x += (fx * this.speed - this.vel.x) * k;
    this.vel.z += (fz * this.speed - this.vel.z) * k;
    this.slip = Math.abs(this.vel.x * fz - this.vel.z * fx);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // wheel animation
    const spin = this.speed * dt * 1.8;
    for (let i=0;i<this.mesh.wheels.length;i++) {
      const w=this.mesh.wheels[i];
      w.children[0].rotation.x -= spin; // tire
      w.children[1].rotation.x -= spin;
      // front steer
      if (i < 2) w.rotation.y = this.steerAngle * 0.8;
    }
    // tail light glow when braking
    this.mesh.tailMat.emissiveIntensity = (ctrl.brake > 0.1) ? 1.4 : 0.5;
    this.mesh.glow.visible = this.nitroActive;

    this.syncMesh();
  }

  maxSpeedMs() { return this.stats.maxSpeed / 3.6; }

  boundingRadius() { return this.radius; }
}
