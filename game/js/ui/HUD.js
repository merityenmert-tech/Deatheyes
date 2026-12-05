import { formatTime } from '../utils/math.js';

export class HUD {
  constructor() {
    this.el = document.getElementById('hud');
    this.raceName = document.getElementById('hud-race-name');
    this.lap = document.getElementById('hud-lap');
    this.pos = document.getElementById('hud-pos');
    this.check = document.getElementById('hud-check');
    this.speed = document.getElementById('hud-speed');
    this.nitroFill = document.getElementById('nitro-fill');
    this.countdown = document.getElementById('countdown');
    this.raceMsg = document.getElementById('race-msg');
    this.minimap = document.getElementById('minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this.msgTimer = 0;
    this.missionEl = document.getElementById('mission-banner');
    this.popEl = document.getElementById('cash-pop');
    this.popTimer = 0;
  }

  show() { this.el.classList.remove('hidden'); }
  hide() { this.el.classList.add('hidden'); this.hideMessage(); this.hideCountdown(); this.mission(null); this.popEl.classList.add('hidden'); }

  setInfo(top, mid, bottom) { this.lap.textContent = top; this.pos.textContent = mid; this.check.textContent = bottom; }

  mission(title, info = '', bearing = null) {
    const el = this.missionEl;
    el.classList.toggle('hidden', !title);
    if (!title) return;
    const [arrow, t, i] = [el.querySelector('.mb-arrow'), el.querySelector('.mb-title'), el.querySelector('.mb-info')];
    if (t.textContent !== title) t.textContent = title;
    if (i.textContent !== info) i.textContent = info;
    arrow.style.visibility = bearing === null ? 'hidden' : 'visible';
    if (bearing !== null) arrow.style.transform = `rotate(${bearing}rad)`;
  }

  pop(text) {
    const el = this.popEl;
    el.textContent = text;
    el.classList.remove('hidden', 'run'); void el.offsetWidth; el.classList.add('run');
    clearTimeout(this.popTimer);
    this.popTimer = setTimeout(() => el.classList.add('hidden'), 1100);
  }

  /** Keşif haritası: oyuncu ortada, sokaklar ve hedefler çevresinde. */
  drawCityMap(roads, player, zones, target, balloons) {
    const ctx = this.mmCtx, w = this.minimap.width, h = this.minimap.height;
    const scale = w / 260;
    // ekrandaki yönle aynı olsun: kuzey (+z) yukarıda, +x solda
    const tx = (x) => w / 2 - (x - player.pos.x) * scale, ty = (z) => h / 2 - (z - player.pos.z) * scale;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10,18,30,0.65)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(190,200,215,0.55)'; ctx.lineWidth = 20 * scale;
    const end = roads[roads.length - 1];
    ctx.beginPath();
    for (const v of roads) { ctx.moveTo(tx(v), ty(-end)); ctx.lineTo(tx(v), ty(end)); ctx.moveTo(tx(-end), ty(v)); ctx.lineTo(tx(end), ty(v)); }
    ctx.stroke();
    const dot = (x, z, color, r, clampEdge) => {
      let a = tx(x), b = ty(z);
      if (clampEdge) { a = Math.max(8, Math.min(w - 8, a)); b = Math.max(8, Math.min(h - 8, b)); }
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(a, b, r, 0, Math.PI * 2); ctx.fill();
    };
    for (const q of balloons) if (q.wait <= 0) dot(q.x, q.z, '#5ee7ff', 2.5);
    for (const q of zones) dot(q.x, q.z, q.discovered ? 'rgba(255,255,255,.55)' : q.color, 6, true);
    if (target) dot(target.x, target.z, '#5dff8f', 8, true);
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(-player.yaw);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff4d2e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  setRaceName(name) { this.raceName.textContent = name; }
  setLap(lap, total) { this.lap.textContent = `Tur ${lap}/${total}`; }
  setPos(pos, total) { this.pos.textContent = `${pos}/${total}`; }
  setCheck(cur, total) { this.check.textContent = total > 0 ? `Kontrol ${cur}/${total}` : 'Keşif'; }
  setSpeed(kmh) { this.speed.textContent = String(Math.max(0, Math.round(kmh))); }
  setNitro(ratio) { this.nitroFill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`; }

  showCountdown(text) { this.countdown.textContent = text; this.countdown.classList.remove('hidden'); }
  hideCountdown() { this.countdown.classList.add('hidden'); }

  showMessage(text, ms = 1800) {
    this.raceMsg.textContent = text;
    this.raceMsg.classList.remove('hidden');
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => this.hideMessage(), ms);
  }
  hideMessage() { this.raceMsg.classList.add('hidden'); }

  drawMinimap(track, cars, player, checkpoints = []) {
    const ctx = this.mmCtx;
    const w = this.minimap.width, h = this.minimap.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10,18,30,0.55)';
    ctx.fillRect(0, 0, w, h);
    if (!track?.samples?.length) return;
    let minX=Infinity, maxX=-Infinity, minZ=Infinity, maxZ=-Infinity;
    for (const p of track.samples) { if(p.x<minX)minX=p.x; if(p.x>maxX)maxX=p.x; if(p.z<minZ)minZ=p.z; if(p.z>maxZ)maxZ=p.z; }
    const pad = 14;
    const scale = Math.min((w-pad*2)/(maxX-minX||1), (h-pad*2)/(maxZ-minZ||1));
    const ox = w/2 - ((minX+maxX)/2)*scale;
    const oy = h/2 - ((minZ+maxZ)/2)*scale;
    const tx = (x)=>x*scale+ox, ty=(z)=>z*scale+oy;

    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.samples.forEach((p,i)=>{ const x=tx(p.x), y=ty(p.z); i?ctx.lineTo(x,y):ctx.moveTo(x,y); });
    if (track.closed) ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    for (const cp of checkpoints) {
      ctx.beginPath(); ctx.arc(tx(cp.x), ty(cp.z), 3, 0, Math.PI*2); ctx.fill();
    }

    for (const car of cars) {
      if (car === player) continue;
      ctx.fillStyle = '#ff5f6d';
      ctx.beginPath(); ctx.arc(tx(car.pos.x), ty(car.pos.z), 3, 0, Math.PI*2); ctx.fill();
    }
    if (player) {
      ctx.fillStyle = '#7af7ff';
      ctx.beginPath(); ctx.arc(tx(player.pos.x), ty(player.pos.z), 4.5, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }

  formatTime(sec) { return formatTime(sec); }
}
