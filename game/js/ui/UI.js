import { CARS, getCarById } from '../data/cars.js';
import { TRACKS, EXPLORE_CONFIG } from '../data/tracks.js';
import { getCarStats, getUpgradeCost } from '../data/save.js';
import { formatMoney } from '../utils/math.js';
import { PAINTS, PAINT_PRICE, MISSIONS, stars } from '../data/extras.js';

export class UIManager {
  constructor(game) {
    this.game = game;
    this.screens = {
      loading: document.getElementById('loading-screen'),
      menu: document.getElementById('menu-screen'),
      pause: document.getElementById('pause-screen'),
      results: document.getElementById('results-screen'),
    };
    this.panels = {
      main: document.getElementById('menu-main'),
      tracks: document.getElementById('menu-tracks'),
      career: document.getElementById('menu-career'),
      carSelect: document.getElementById('menu-car-select'),
      garage: document.getElementById('menu-garage'),
      market: document.getElementById('menu-market'),
      settings: document.getElementById('menu-settings'),
      missions: document.getElementById('menu-missions'),
    };
    this.trackList = document.getElementById('track-list');
    this.careerList = document.getElementById('career-list');
    this.carSelectList = document.getElementById('car-select-list');
    this.garageList = document.getElementById('garage-list');
    this.garageDetail = document.getElementById('garage-detail');
    this.marketList = document.getElementById('market-list');
    this.toastEl = document.getElementById('toast');
    this.errorEl = document.getElementById('error-banner');
    this.mode = 'quick'; // quick | career | explore
    this.selectedTrackId = TRACKS[0].id;
    this.toastTimer = 0;
    this.bind();
  }

  bind() {
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => this.onAction(btn.dataset.action));
    });
    document.getElementById('btn-start-race').addEventListener('click', () => this.game.startSelectedRace());
    document.getElementById('btn-resume').addEventListener('click', () => this.game.resume());
    document.getElementById('btn-restart').addEventListener('click', () => this.game.restartRace());
    document.getElementById('btn-quit').addEventListener('click', () => this.game.quitToMenu());
    document.getElementById('btn-results-menu').addEventListener('click', () => this.game.quitToMenu());
    document.getElementById('btn-results-retry').addEventListener('click', () => this.game.restartRace());
    document.getElementById('btn-results-next').addEventListener('click', () => this.game.nextAfterResults());
    document.getElementById('btn-pause').addEventListener('click', () => this.game.pause());

    // settings
    document.getElementById('set-sound').addEventListener('change', (e) => this.game.setSound(e.target.checked));
    document.getElementById('set-music').addEventListener('change', (e) => this.game.setMusic(e.target.checked));
    document.getElementById('set-ghost').addEventListener('change', (e) => this.game.setGhostEnabled(e.target.checked));
    document.getElementById('set-quality').addEventListener('change', (e) => this.game.setQuality(e.target.value));
    const sens = document.getElementById('set-sensitivity');
    sens.addEventListener('input', (e) => this.game.setSensitivity(parseFloat(e.target.value)));
    document.getElementById('btn-reset-save').addEventListener('click', () => this.game.confirmResetSave());

    // first interaction for audio
    window.addEventListener('pointerdown', () => this.game.onFirstInteraction(), { passive: true });
    window.addEventListener('keydown', () => this.game.onFirstInteraction(), { passive: true });
  }

  onAction(action) {
    this.game.audio?.playUi();
    switch (action) {
      case 'quick-race': this.mode='quick'; this.showTracks('Hızlı Yarış', TRACKS, false); break;
      case 'career': this.mode='career'; this.showCareer(); break;
      case 'explore': this.game.startExplore(); break;
      case 'garage': this.showGarage(); break;
      case 'market': this.showMarket(); break;
      case 'settings': this.showPanel('settings'); this.syncSettings(); break;
      case 'missions': this.showMissions(); break;
      case 'back-main': this.game.spawnMenuCar(); this.showPanel('main'); break;
      case 'back-tracks': this.mode==='career'?this.showCareer():this.showTracks('Hızlı Yarış', TRACKS, false); break;
    }
  }

  showScreen(name) {
    for (const [k,el] of Object.entries(this.screens)) el.classList.toggle('hidden', k!==name);
  }
  hideAllScreens() { for (const el of Object.values(this.screens)) el.classList.add('hidden'); }
  showPanel(name) {
    // araba seçilen ekranlar şeffaf: arkadaki 3D araba görünür
    this.game.showcase = ['garage', 'market', 'carSelect', 'car-select'].includes(name);
    document.getElementById('menu-screen').classList.toggle('showcase', this.game.showcase);
    for (const [k,el] of Object.entries(this.panels)) el.classList.toggle('hidden', k!==name);
    this.screens.menu.classList.remove('hidden');
    this.screens.loading.classList.add('hidden');
  }

  setLoading(progress, text) {
    document.getElementById('loading-fill').style.width = `${Math.round(progress*100)}%`;
    document.getElementById('loading-text').textContent = text || 'Yükleniyor...';
  }

  updateMoney() {
    document.getElementById('menu-money').textContent = formatMoney(this.game.save.money);
  }

  showTracks(title, tracks, careerMode) {
    document.getElementById('tracks-title').textContent = title;
    this.trackList.innerHTML = '';
    tracks.forEach((t) => {
      const unlocked = !careerMode || this.game.save.career[t.id]?.unlocked;
      const btn = document.createElement('button');
      btn.className = 'track-card' + (this.selectedTrackId===t.id ? ' selected' : '');
      btn.disabled = !unlocked;
      btn.innerHTML = `
        <div class="track-swatch" style="background:linear-gradient(135deg, ${colorHex(t.sky)}, ${colorHex(t.road)});"></div>
        <div class="track-meta">
          <div class="track-name">${t.name}${!unlocked ? ' (Kilitli)' : ''}</div>
          <div class="track-desc">${t.desc}</div>
          <div class="track-info">Tur: ${t.laps} · Ödül: ${formatMoney(t.reward)}</div>
        </div>`;
      btn.addEventListener('click', () => {
        this.selectedTrackId = t.id;
        this.showCarSelect();
      });
      this.trackList.appendChild(btn);
    });
    this.showPanel('tracks');
  }

  showCareer() {
    this.mode = 'career';
    this.careerList.innerHTML = '';
    const total = TRACKS.reduce((n, t) => n + stars(this.game.save.career[t.id]), 0);
    const head = document.createElement('div');
    head.className = 'career-head';
    head.textContent = `Şehir Şampiyonası · ${total}/${TRACKS.length * 3} ★ · İlk 3'e gir, sonraki parkur açılsın`;
    this.careerList.appendChild(head);
    TRACKS.forEach((t, i) => {
      const st = this.game.save.career[t.id] || {};
      const unlocked = !!st.unlocked;
      const btn = document.createElement('button');
      btn.className = 'track-card';
      btn.disabled = !unlocked;
      btn.innerHTML = `
        <div class="track-swatch" style="background:linear-gradient(135deg, ${colorHex(t.sky)}, ${colorHex(t.road)});"></div>
        <div class="track-meta">
          <div class="track-name">${i+1}. ${t.name} <span class="stars">${'★'.repeat(stars(st))}${'☆'.repeat(3-stars(st))}</span>${!unlocked ? ' (Kilitli)' : ''}</div>
          <div class="track-desc">${t.desc}</div>
          <div class="track-info">Tur: ${t.laps} · Ödül: ${formatMoney(t.reward)} ${st.bestPos ? `· En iyi: ${st.bestPos}.` : ''}</div>
        </div>`;
      btn.addEventListener('click', () => { this.selectedTrackId = t.id; this.showCarSelect(); });
      this.careerList.appendChild(btn);
    });
    this.showPanel('career');
  }

  showCarSelect() {
    this.carSelectList.innerHTML = '';
    const owned = CARS.filter((c) => this.game.save.ownedCars[c.id]?.owned);
    owned.forEach((car) => {
      const st = getCarStats(car, this.game.save.ownedCars[car.id].upgrades);
      const card = document.createElement('button');
      card.className = 'car-card' + (this.game.save.selectedCar===car.id ? ' selected':'');
      card.innerHTML = carCardHtml(car, st, true);
      card.addEventListener('click', () => { this.game.selectCar(car.id); this.showCarSelect(); });
      this.carSelectList.appendChild(card);
    });
    this.showPanel('carSelect');
  }

  showGarage() {
    this.renderGarage();
    this.showPanel('garage');
  }

  renderGarage() {
    this.garageList.innerHTML = '';
    const owned = CARS.filter((c) => this.game.save.ownedCars[c.id]?.owned);
    owned.forEach((car) => {
      const st = getCarStats(car, this.game.save.ownedCars[car.id].upgrades);
      const card = document.createElement('button');
      card.className = 'car-card' + (this.game.save.selectedCar===car.id ? ' selected':'');
      card.innerHTML = carCardHtml(car, st, true);
      card.addEventListener('click', () => { this.game.selectCar(car.id); this.renderGarage(); });
      this.garageList.appendChild(card);
    });
    this.renderGarageDetail();
  }

  renderGarageDetail() {
    const car = getCarById(this.game.save.selectedCar);
    const own = this.game.save.ownedCars[car.id];
    const st = getCarStats(car, own.upgrades);
    const upNames = { engine:'Motor', tires:'Lastik', nitro:'Nitro' };
    const upKeys = ['engine','tires','nitro'];
    this.garageDetail.innerHTML = `
      <h3>${car.name}</h3>
      <div class="muted">${car.type} · Seçili araç</div>
      <div style="margin:10px 0 6px">${statBarsHtml(st)}</div>
      <div class="paint-title">Boya (${formatMoney(PAINT_PRICE)})</div>
      <div class="paint-row">${PAINTS.map((c)=>`<button class="paint${own.paint===c?' selected':''}" data-paint="${c}" style="background:${c}" aria-label="Boya ${c}"></button>`).join('')}</div>
      <div style="margin-top:10px">
        ${upKeys.map((k)=>{
          const lv = own.upgrades[k]||0;
          const cost = getUpgradeCost(lv);
          const costText = cost==null ? 'Maks' : formatMoney(cost);
          return `<div class="upgrade-row">
            <div><div class="upgrade-name">${upNames[k]}</div><div class="upgrade-lv">Seviye ${lv}/3</div></div>
            <button class="upgrade-btn" data-up="${k}" ${cost==null?'disabled':''}>Yükselt (${costText})</button>
          </div>`;
        }).join('')}
      </div>`;
    this.garageDetail.querySelectorAll('[data-paint]').forEach((btn)=>btn.addEventListener('click', ()=> this.game.setPaint(btn.dataset.paint)));
    this.garageDetail.querySelectorAll('[data-up]').forEach((btn)=>{
      btn.addEventListener('click', ()=> this.game.buyUpgrade(car.id, btn.dataset.up));
    });
  }

  showMarket() {
    this.marketList.innerHTML = '';
    CARS.forEach((car) => {
      const owned = !!this.game.save.ownedCars[car.id]?.owned;
      const st = getCarStats(car, {engine:0,tires:0,nitro:0});
      const card = document.createElement('div');
      card.className = 'car-card' + (this.game.save.selectedCar===car.id ? ' selected':'');
      card.innerHTML = `
        <div class="car-name" style="color:${car.color}">${car.name}</div>
        <div class="car-type">${car.type}</div>
        ${statBarsHtml(st)}
        ${owned ? `<div class="car-owned">Sahip Olunan</div>` : `<div class="car-price">${formatMoney(car.price)}</div>`}
        <button class="menu-btn ${owned?'ghost':'primary'}" style="margin-top:10px;padding:10px 12px;font-size:14px" data-buy="${car.id}" ${owned?'disabled':''}>${owned?'Alındı':'Satın Al'}</button>
      `;
      card.addEventListener('click', (e) => { if (!e.target.closest('[data-buy]')) this.game.spawnMenuCar(car.id); });
      card.querySelector('[data-buy]')?.addEventListener('click', () => this.game.buyCar(car.id));
      this.marketList.appendChild(card);
    });
    this.showPanel('market');
  }

  showMissions() {
    const list = document.getElementById('mission-list');
    list.innerHTML = '';
    const s = this.game.save;
    // ödülü hazır olanlar üstte, alınanlar altta
    const order = (m) => (s.claimed[m.id] ? 2 : m.value(s) >= m.goal ? 0 : 1);
    [...MISSIONS].sort((a, b) => order(a) - order(b)).forEach((m) => {
      const v = Math.min(m.goal, m.value(s)), claimed = !!s.claimed[m.id];
      const el = document.createElement('div');
      el.className = 'mission';
      el.innerHTML = `<div><div class="track-name">${m.name}</div><div class="track-desc">${m.desc} · ${v}/${m.goal}</div><div class="bar"><i style="width:${v/m.goal*100}%"></i></div></div>
        <button class="upgrade-btn" ${claimed || v < m.goal ? 'disabled' : ''}>${claimed ? 'Alındı' : formatMoney(m.reward)}</button>`;
      el.querySelector('button').addEventListener('click', () => this.game.claimMission(m.id));
      list.appendChild(el);
    });
    this.showPanel('missions');
  }

  syncSettings() {
    const s = this.game.save.settings;
    document.getElementById('set-sound').checked = !!s.sound;
    document.getElementById('set-music').checked = s.music !== false;
    document.getElementById('set-ghost').checked = s.ghost !== false;
    document.getElementById('set-quality').value = s.quality || 'medium';
    document.getElementById('set-sensitivity').value = s.sensitivity ?? 1;
    document.getElementById('set-sensitivity-val').textContent = Number(s.sensitivity ?? 1).toFixed(2);
  }

  showPause(show) { this.screens.pause.classList.toggle('hidden', !show); }
  showResults(show) { this.screens.results.classList.toggle('hidden', !show); }

  showResultsData({ title, subtitle, rows, rewardText, nextLabel }) {
    document.getElementById('results-title').textContent = title;
    document.getElementById('results-sub').textContent = subtitle || '';
    const list = document.getElementById('results-list');
    list.innerHTML = '';
    rows.forEach((r) => {
      const el = document.createElement('div');
      el.className = 'result-row' + (r.me ? ' me' : '');
      el.innerHTML = `<div class="result-pos">${r.pos}.</div><div>${r.name}</div><div class="result-time">${r.time}</div>`;
      list.appendChild(el);
    });
    document.getElementById('results-reward').textContent = rewardText || '';
    document.getElementById('btn-results-next').textContent = nextLabel || 'Devam';
    this.showResults(true);
  }

  showToast(msg, ms=2200) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(()=>this.toastEl.classList.add('hidden'), ms);
  }

  showError(msg) {
    this.errorEl.textContent = msg;
    this.errorEl.classList.remove('hidden');
    clearTimeout(this._errTimer);
    this._errTimer = setTimeout(()=>this.errorEl.classList.add('hidden'), 5000);
  }
}

function statBarsHtml(st) {
  const row = (label, val, max, cls='') => {
    const pct = Math.max(0, Math.min(100, (val/max)*100));
    return `<div class="stat-bar"><span>${label}</span><div class="bar ${cls}"><i style="width:${pct}%"></i></div></div>`;
  };
  return `
    ${row('Hız', st.maxSpeed, 230)}
    ${row('Hızlanma', st.accel, 12)}
    ${row('Tutuş', st.handling, 12)}
    ${row('Nitro', st.nitroPower, 12, 'nitro')}
  `;
}

function carCardHtml(car, st, owned) {
  return `
    <div class="car-name" style="color:${car.color}">${car.name}</div>
    <div class="car-type">${car.type}</div>
    ${statBarsHtml(st)}
    ${owned ? `<div class="car-owned">Sahip</div>` : `<div class="car-price">${formatMoney(car.price)}</div>`}
  `;
}

function colorHex(n) { return '#' + n.toString(16).padStart(6,'0'); }
