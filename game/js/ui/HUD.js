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
  }

  show() { this.el.classList.remove('hidden'); }
  hide() { this.el.classList.add('hidden'); this.hideMessage(); this.hideCountdown(); }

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
