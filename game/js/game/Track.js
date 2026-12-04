import * as THREE from '../lib/three.module.js';
import { buildStreetscape } from './City.js';
import { clamp } from '../utils/math.js';

function catmullRom(p0,p1,p2,p3,t){
  const t2=t*t,t3=t2*t;
  return 0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3);
}

export function buildTrack(def, quality = 'medium') {
  const pts = def.points;
  const closed = true;
  const samples = [];
  const stepsPerSeg = 18;
  const totalSegs = pts.length;
  for (let i=0;i<totalSegs;i++){
    const p0 = pts[(i-1+totalSegs)%totalSegs];
    const p1 = pts[i];
    const p2 = pts[(i+1)%totalSegs];
    const p3 = pts[(i+2)%totalSegs];
    for (let s=0;s<stepsPerSeg;s++){
      const t=s/stepsPerSeg;
      samples.push({ x: catmullRom(p0[0],p1[0],p2[0],p3[0],t), z: catmullRom(p0[1],p1[1],p2[1],p3[1],t) });
    }
  }
  // compute cumulative lengths and tangents
  let totalLen=0;
  for (let i=0;i<samples.length;i++){
    const a=samples[i], b=samples[(i+1)%samples.length];
    const dx=b.x-a.x, dz=b.z-a.z;
    const len=Math.sqrt(dx*dx+dz*dz)||0.0001;
    a.len=len; a.tx=dx/len; a.tz=dz/len; a.nx=-a.tz; a.nz=a.tx; // normal right
    a.s=totalLen; totalLen+=len;
  }
  // smooth normals a bit
  for (let i=0;i<samples.length;i++){
    const a=samples[(i-1+samples.length)%samples.length];
    const b=samples[i];
    const c=samples[(i+1)%samples.length];
    let nx=a.nx+b.nx+c.nx, nz=a.nz+b.nz+c.nz;
    const nl=Math.sqrt(nx*nx+nz*nz)||1; b.nx=nx/nl; b.nz=nz/nl;
  }
  const width = def.width || 18;
  const half = width/2;
  const group = new THREE.Group();
  group.name = 'track';

  // Ground plane
  const groundSize = 1200;
  const groundMat = new THREE.MeshStandardMaterial({ color: def.ground, roughness:1, metalness:0.02 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundSize, groundSize), groundMat);
  ground.rotation.x = -Math.PI/2;
  ground.receiveShadow = true;
  group.add(ground);

  // Road mesh
  const roadVerts=[]; const roadIdx=[]; const roadUvs=[];
  for (let i=0;i<samples.length;i++){
    const p=samples[i];
    const l={x:p.x-p.nx*half, z:p.z-p.nz*half};
    const r={x:p.x+p.nx*half, z:p.z+p.nz*half};
    roadVerts.push(l.x,0.02,l.z, r.x,0.02,r.z);
    const v=p.s/20;
    roadUvs.push(0,v, 1,v);
  }
  // close
  {
    const p=samples[0];
    const l={x:p.x-p.nx*half, z:p.z-p.nz*half};
    const r={x:p.x+p.nx*half, z:p.z+p.nz*half};
    roadVerts.push(l.x,0.02,l.z, r.x,0.02,r.z);
    const v=totalLen/20; roadUvs.push(0,v,1,v);
  }
  for (let i=0;i<samples.length;i++){
    const a=i*2;
    roadIdx.push(a,a+1,a+2, a+1,a+3,a+2);
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts,3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs,2));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();
  // road texture via canvas
  const roadTex = makeRoadTexture(def);
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness:0.92, metalness:0.04 });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  group.add(road);

  // Barriers (left/right)
  addBarriers(group, samples, half, def);

  // Start/finish line
  addStartLine(group, samples[0], half, def);

  // Decorations
  addDecorations(group, def);
  const grid = samples.filter((_, i) => i % 2 === 0);
  const clear = (x, z) => { let m = Infinity; for (const p of grid) { const d = (p.x-x)**2 + (p.z-z)**2; if (d < m) m = d; } return Math.sqrt(m); };
  const animate = buildStreetscape(group, samples, half, clear, mulberry32(hashStr(def.id)), def.theme, quality);

  // Checkpoints
  const checkpoints = buildCheckpoints(samples, totalLen, def);

  return {
    def, group, samples, totalLen, animate, width, half, checkpoints, closed: true,
  };
}

function makeRoadTexture(def) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#' + new THREE.Color(def.road).getHexString();
  ctx.fillRect(0,0,128,256);
  // subtle noise
  for(let i=0;i<1200;i++){
    const a=Math.random()*0.08;
    ctx.fillStyle=`rgba(${Math.random()>0.5?255:0},${Math.random()>0.5?255:0},${Math.random()>0.5?255:0},${a})`;
    ctx.fillRect(Math.random()*128, Math.random()*256, 2, 2);
  }
  // edges
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(6,0,4,256);
  ctx.fillRect(118,0,4,256);
  // dashed center
  ctx.fillStyle = 'rgba(255,220,90,0.85)';
  for(let y=0;y<256;y+=40){ ctx.fillRect(61,y,6,22); }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1,1);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addBarriers(group, samples, half, def) {
  const railMat = new THREE.MeshStandardMaterial({ color: def.rail, roughness:0.5, metalness:0.3 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness:0.6, metalness:0.2 });
  const railGeo = new THREE.BoxGeometry(0.4, 0.6, 2.2);
  const postGeo = new THREE.BoxGeometry(0.25, 0.9, 0.25);
  // place every N samples
  const step = 3;
  const railCount = Math.ceil(samples.length/step)*2;
  const rails = new THREE.InstancedMesh(railGeo, railMat, railCount);
  const posts = new THREE.InstancedMesh(postGeo, postMat, railCount);
  const dummy = new THREE.Object3D();
  let idx=0;
  for (let i=0;i<samples.length;i+=step){
    const p=samples[i];
    const ang = Math.atan2(p.tx, p.tz);
    for (const side of [-1,1]){
      const x=p.x+p.nx*(half+0.7)*side;
      const z=p.z+p.nz*(half+0.7)*side;
      dummy.position.set(x,0.55,z);
      dummy.rotation.set(0,ang,0);
      dummy.updateMatrix();
      rails.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(x,0.45,z);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  rails.instanceMatrix.needsUpdate = true;
  posts.instanceMatrix.needsUpdate = true;
  rails.receiveShadow = true; rails.castShadow = true;
  posts.receiveShadow = true; posts.castShadow = true;
  group.add(rails); group.add(posts);
}

function addStartLine(group, s0, half, def) {
  const geo = new THREE.PlaneGeometry(half*2, 3);
  const c=document.createElement('canvas'); c.width=128; c.height=32;
  const ctx=c.getContext('2d');
  for(let x=0;x<8;x++) for(let y=0;y<2;y++){ ctx.fillStyle=(x+y)%2===0?'#ffffff':'#1a1a1a'; ctx.fillRect(x*16,y*16,16,16); }
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshBasicMaterial({map:tex, transparent:true, opacity:0.95});
  const mesh=new THREE.Mesh(geo,mat);
  mesh.rotation.x=-Math.PI/2;
  mesh.rotation.z=Math.atan2(s0.tx,s0.tz) * -1 + Math.PI/2;
  // position using normal/tangent
  const ang=Math.atan2(s0.tx,s0.tz);
  mesh.position.set(s0.x,0.04,s0.z);
  mesh.rotation.set(-Math.PI/2,0,ang);
  group.add(mesh);

  // Arch
  const archMat=new THREE.MeshStandardMaterial({color:0xffffff, roughness:0.4, metalness:0.2});
  const poleGeo=new THREE.BoxGeometry(0.6,5,0.6);
  const topGeo=new THREE.BoxGeometry((half+1.5)*2,0.8,1.2);
  const left=new THREE.Mesh(poleGeo,archMat); const right=new THREE.Mesh(poleGeo,archMat);
  const top=new THREE.Mesh(topGeo,archMat);
  const lx=s0.x-s0.nx*(half+1.2), lz=s0.z-s0.nz*(half+1.2);
  const rx=s0.x+s0.nx*(half+1.2), rz=s0.z+s0.nz*(half+1.2);
  left.position.set(lx,2.5,lz); right.position.set(rx,2.5,rz);
  top.position.set(s0.x,5.2,s0.z); top.rotation.y=ang;
  [left,right,top].forEach(m=>{m.castShadow=true;m.receiveShadow=true;group.add(m);});
  // banner
  const bannerGeo=new THREE.PlaneGeometry((half+1)*2,1.2);
  const bc=document.createElement('canvas'); bc.width=512; bc.height=96;
  const bctx=bc.getContext('2d');
  bctx.fillStyle='#ff4d2e'; bctx.fillRect(0,0,512,96);
  bctx.fillStyle='#ffffff'; bctx.font='bold 52px Arial'; bctx.textAlign='center'; bctx.textBaseline='middle';
  bctx.fillText('DEAHTEYES',256,50);
  const btex=new THREE.CanvasTexture(bc); btex.colorSpace=THREE.SRGBColorSpace;
  const banner=new THREE.Mesh(bannerGeo,new THREE.MeshBasicMaterial({map:btex}));
  // iki yüzü de düz okunsun diye sırt sırta iki afiş
  banner.position.set(s0.x-s0.tx*0.65,4.7,s0.z-s0.tz*0.65); banner.rotation.y=ang+Math.PI;
  const bannerBack=banner.clone();
  bannerBack.position.set(s0.x+s0.tx*0.65,4.7,s0.z+s0.tz*0.65); bannerBack.rotation.y=ang;
  group.add(banner, bannerBack);
}

function addDecorations(group, def) {
  const rand = mulberry32(hashStr(def.id || 'x'));
  if (def.theme==='mountain') addMountains(group, rand);
  if (def.theme==='desert') addDunes(group, rand);
  if (def.theme==='coast') addWater(group);
}

function addMountains(group, rand) {
  const mat=new THREE.MeshStandardMaterial({color:0x7b8794, roughness:1, metalness:0});
  const snow=new THREE.MeshStandardMaterial({color:0xeaf2fb, roughness:1});
  for(let i=0;i<18;i++){
    const h=40+rand()*90; const r=30+rand()*50;
    const m=new THREE.Mesh(new THREE.ConeGeometry(r,h,6), mat);
    const a=rand()*Math.PI*2; const dist=260+rand()*220;
    m.position.set(Math.cos(a)*dist, h/2-2, Math.sin(a)*dist);
    m.castShadow=false; m.receiveShadow=true; group.add(m);
    const cap=new THREE.Mesh(new THREE.ConeGeometry(r*0.35,h*0.28,6), snow);
    cap.position.set(m.position.x, h*0.86, m.position.z); group.add(cap);
  }
}

function addDunes(group, rand) {
  const mat=new THREE.MeshStandardMaterial({color:0xe3c07a, roughness:1});
  for(let i=0;i<16;i++){
    const r=25+rand()*35; const h=6+rand()*10;
    const d=new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10, 0, Math.PI*2, 0, Math.PI/2), mat);
    const a=rand()*Math.PI*2; const dist=220+rand()*200;
    d.position.set(Math.cos(a)*dist, -1, Math.sin(a)*dist);
    d.scale.y=h/r; d.receiveShadow=true; group.add(d);
  }
}

function addWater(group) {
  const water=new THREE.Mesh(new THREE.PlaneGeometry(900,1600), new THREE.MeshStandardMaterial({color:0x1f86b8, roughness:0.08, metalness:0.6}));
  water.rotation.x=-Math.PI/2; water.position.set(780,0.01,0);
  group.add(water);
  // asma köprü
  const red=new THREE.MeshStandardMaterial({color:0xc2452d, roughness:0.5, metalness:0.4});
  const box=(w,h,d,x,y,z,rx=0)=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),red); m.position.set(x,y,z); m.rotation.x=rx; group.add(m); };
  box(10,2,520,420,14,120);
  for (const z of [-20,260]) { box(3,70,3,415,35,z); box(3,70,3,425,35,z); box(13,3,3,420,62,z); }
  for (const [z,a] of [[-95,-0.34],[55,0.34],[185,-0.34],[335,0.34]]) box(0.6,0.6,160,415,41,z,a);
}

function buildCheckpoints(samples, totalLen, def) {
  const count = Math.max(6, Math.floor(totalLen / 180));
  const cps=[];
  for(let i=0;i<count;i++){
    const sTarget = (totalLen * i)/count;
    // find sample
    let best=samples[0], bestD=Infinity;
    for(const p of samples){ const d=Math.abs(p.s-sTarget); if(d<bestD){bestD=d; best=p;} }
    cps.push({ x:best.x, z:best.z, tx:best.tx, tz:best.tz, nx:best.nx, nz:best.nz, s:best.s, radius: (def.width||18)*0.75 });
  }
  return cps;
}

export function trackProgress(track, pos) {
  // find nearest sample
  let bestI=0, bestD=Infinity;
  const samples=track.samples;
  for (let i=0;i<samples.length;i+=2){ // step for perf
    const p=samples[i];
    const dx=pos.x-p.x, dz=pos.z-p.z;
    const d=dx*dx+dz*dz;
    if(d<bestD){bestD=d; bestI=i;}
  }
  // refine around best
  let best=bestI, bestDist=bestD;
  for (let o=-6;o<=6;o++){
    const i=(bestI+o+samples.length)%samples.length;
    const p=samples[i]; const dx=pos.x-p.x, dz=pos.z-p.z; const d=dx*dx+dz*dz;
    if(d<bestDist){bestDist=d; best=i;}
  }
  const p=samples[best];
  // signed lateral offset
  const dx=pos.x-p.x, dz=pos.z-p.z;
  const lateral = dx*p.nx + dz*p.nz;
  return { index: best, s: p.s, t: p.s/track.totalLen, lateral, dist: Math.sqrt(bestDist), sample:p };
}

export function nearestTrackInfo(track, pos) {
  return trackProgress(track, pos);
}

function hashStr(str){ let h=2166136261; for(let i=0;i<str.length;i++){h^=str.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; }
function mulberry32(a){ return function(){ let t=a+=0x6D2B79F5; t=Math.imul(t^t>>>15, t|1); t^=t+Math.imul(t^t>>>7, t|61); return ((t^t>>>14)>>>0)/4294967296; }; }
