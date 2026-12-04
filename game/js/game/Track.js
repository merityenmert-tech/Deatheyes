import * as THREE from '../lib/three.module.js';
import { clamp } from '../utils/math.js';

function catmullRom(p0,p1,p2,p3,t){
  const t2=t*t,t3=t2*t;
  return 0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3);
}

export function buildTrack(def) {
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
  addDecorations(group, samples, def, totalLen);

  // Checkpoints
  const checkpoints = buildCheckpoints(samples, totalLen, def);

  return {
    def, group, samples, totalLen, width, half, checkpoints, closed: true,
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
  mesh.rotation.set(-Math.PI/2,0,-ang+Math.PI/2);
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
  top.position.set(s0.x,5.2,s0.z); top.rotation.y=-ang+Math.PI/2;
  [left,right,top].forEach(m=>{m.castShadow=true;m.receiveShadow=true;group.add(m);});
  // banner
  const bannerGeo=new THREE.PlaneGeometry((half+1)*2,1.2);
  const bc=document.createElement('canvas'); bc.width=512; bc.height=96;
  const bctx=bc.getContext('2d');
  bctx.fillStyle='#ff4d2e'; bctx.fillRect(0,0,512,96);
  bctx.fillStyle='#ffffff'; bctx.font='bold 52px Arial'; bctx.textAlign='center'; bctx.textBaseline='middle';
  bctx.fillText('DEAHTEYES',256,50);
  const btex=new THREE.CanvasTexture(bc); btex.colorSpace=THREE.SRGBColorSpace;
  const banner=new THREE.Mesh(bannerGeo,new THREE.MeshBasicMaterial({map:btex, side:THREE.DoubleSide}));
  banner.position.set(s0.x,4.2,s0.z); banner.rotation.y=-ang+Math.PI/2;
  group.add(banner);
}

function addDecorations(group, samples, def, totalLen) {
  const theme = def.theme;
  const rand = mulberry32(hashStr(def.id || 'x'));
  // Trees / props
  const propCount = theme==='desert'? 70 : theme==='coast'? 90 : 110;
  for (let i=0;i<propCount;i++){
    const s = samples[Math.floor(rand()*samples.length)];
    const side = rand()>0.5?1:-1;
    const dist = def.half ? def.half+6+rand()*40 : (def.width/2)+6+rand()*40;
    const x=s.x+s.nx*dist*side;
    const z=s.z+s.nz*dist*side;
    // keep away from very center
    const obj = makeProp(theme, rand);
    obj.position.set(x,0,z);
    obj.rotation.y = rand()*Math.PI*2;
    const sc = 0.8+rand()*0.8;
    obj.scale.setScalar(sc);
    group.add(obj);
  }

  if (theme==='city' || theme==='night') addBuildings(group, samples, def, rand);
  if (theme==='mountain') addMountains(group, rand);
  if (theme==='desert') addDunes(group, rand);
  if (theme==='coast') addWater(group, samples, rand);
  if (theme==='night') addStreetLights(group, samples, def);
}

function makeProp(theme, rand) {
  const g = new THREE.Group();
  if (theme==='desert') {
    // cactus or rock
    if (rand()>0.4) {
      const mat=new THREE.MeshStandardMaterial({color:0x6b8f4a, roughness:1});
      const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.25,0.35,2.2,7), mat);
      trunk.position.y=1.1; trunk.castShadow=true; trunk.receiveShadow=true; g.add(trunk);
      if (rand()>0.5){
        const arm=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.2,1.2,6), mat);
        arm.position.set(0.35,1.3,0); arm.rotation.z=Math.PI/2.8; arm.castShadow=true; g.add(arm);
      }
    } else {
      const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(0.9,0), new THREE.MeshStandardMaterial({color:0xb08968, roughness:1}));
      rock.position.y=0.5; rock.scale.y=0.6; rock.castShadow=true; rock.receiveShadow=true; g.add(rock);
    }
    return g;
  }
  if (theme==='coast') {
    if (rand()>0.35) {
      // palm
      const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.28,3.2,7), new THREE.MeshStandardMaterial({color:0x9c6b3f, roughness:1}));
      trunk.position.y=1.6; trunk.castShadow=true; g.add(trunk);
      const leafMat=new THREE.MeshStandardMaterial({color:0x3aa655, roughness:1});
      for(let i=0;i<6;i++){
        const leaf=new THREE.Mesh(new THREE.ConeGeometry(0.25,1.8,4), leafMat);
        const a=(i/6)*Math.PI*2;
        leaf.position.set(Math.cos(a)*0.6,3.3,Math.sin(a)*0.6);
        leaf.rotation.z=Math.PI/2.2; leaf.rotation.y=a;
        leaf.castShadow=true; g.add(leaf);
      }
      return g;
    }
  }
  // default tree / pine
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.32,1.6,7), new THREE.MeshStandardMaterial({color:0x7a5230, roughness:1}));
  trunk.position.y=0.8; trunk.castShadow=true; trunk.receiveShadow=true; g.add(trunk);
  const leafColor = theme==='mountain'?0x2f6b3a: theme==='night'?0x1f5f45:0x3a8f4a;
  const leaves=new THREE.Mesh(new THREE.ConeGeometry(1.1,2.6,7), new THREE.MeshStandardMaterial({color:leafColor, roughness:1}));
  leaves.position.y=2.5; leaves.castShadow=true; leaves.receiveShadow=true; g.add(leaves);
  if (theme==='mountain'){
    const leaves2=new THREE.Mesh(new THREE.ConeGeometry(0.8,1.8,7), new THREE.MeshStandardMaterial({color:0x2a5f35, roughness:1}));
    leaves2.position.y=3.5; leaves2.castShadow=true; g.add(leaves2);
  }
  return g;
}

function addBuildings(group, samples, def, rand) {
  const count = 60;
  const windowSpots = [];
  for (let i=0;i<count;i++){
    const s=samples[Math.floor(rand()*samples.length)];
    const side=rand()>0.5?1:-1;
    const dist=(def.width/2)+18+rand()*70;
    const x=s.x+s.nx*dist*side;
    const z=s.z+s.nz*dist*side;
    const w=6+rand()*10, d=6+rand()*10, h=10+rand()*35;
    const color = new THREE.Color().setHSL(0.58+rand()*0.1, 0.08, 0.25+rand()*0.2);
    const mat=new THREE.MeshStandardMaterial({color, roughness:0.7, metalness:0.15});
    const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
    b.position.set(x,h/2,z);
    b.castShadow=true; b.receiveShadow=true;
    group.add(b);
    if (def.theme==='night') {
      // Collect window spots; one InstancedMesh is much cheaper than thousands of meshes.
      for (let wy=3; wy<h-2; wy+=4){
        for (let wx=-w/2+1.2; wx<w/2-1; wx+=2.2){
          if (rand()>0.35) continue;
          windowSpots.push({x:x+wx, y:wy, z:z+d/2+0.01, ry:0});
          windowSpots.push({x:x+wx, y:wy, z:z-d/2-0.01, ry:Math.PI});
        }
      }
    }
  }
  if (windowSpots.length) {
    const winMat=new THREE.MeshBasicMaterial({color:0xfff2a8});
    const winGeo=new THREE.PlaneGeometry(1,1.4);
    const inst=new THREE.InstancedMesh(winGeo, winMat, windowSpots.length);
    const dummy=new THREE.Object3D();
    windowSpots.forEach((p, i)=>{
      dummy.position.set(p.x,p.y,p.z);
      dummy.rotation.set(0,p.ry,0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }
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

function addWater(group, samples, rand) {
  // water plane on one side
  const water=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600), new THREE.MeshStandardMaterial({color:0x3da9d6, roughness:0.2, metalness:0.1, transparent:true, opacity:0.9}));
  water.rotation.x=-Math.PI/2; water.position.set(260,-0.3,0);
  group.add(water);
}

function addStreetLights(group, samples, def) {
  const step = 10;
  const poleMat=new THREE.MeshStandardMaterial({color:0x9aa6b2, roughness:0.4, metalness:0.6});
  const lightMat=new THREE.MeshBasicMaterial({color:0xfff2b0});
  for(let i=0;i<samples.length;i+=step){
    const p=samples[i]; const side = (i/step)%2===0?1:-1;
    const x=p.x+p.nx*(def.width/2+1.6)*side;
    const z=p.z+p.nz*(def.width/2+1.6)*side;
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.1,4.5,8), poleMat);
    pole.position.set(x,2.25,z); group.add(pole);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.2,0.1,0.1), poleMat);
    arm.position.set(x - side*0.5,4.4,z); group.add(arm);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.22,8,8), lightMat);
    lamp.position.set(x - side*1.0,4.2,z); group.add(lamp);
    if (i % 30 === 0) {
      const pl=new THREE.PointLight(0xffe6a0, 0.8, 40, 2);
      pl.position.set(x - side*1.0,4.0,z); group.add(pl);
    }
  }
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
