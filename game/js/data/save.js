import { CARS } from './cars.js';
import { PAINTS, MISSIONS } from './extras.js';
import { TRACKS, EXPLORE_CONFIG } from './tracks.js';

const KEY = 'deahteyes_save_v1';
const TRACK_IDS = new Set(TRACKS.map((t) => t.id));
const ZONE_IDS = new Set(EXPLORE_CONFIG.zones.map((z) => z.id));

export const DEFAULT_SETTINGS = {
  sound: true,
  music: true,
  ghost: true,
  quality: 'medium',
  sensitivity: 1,
};

export function defaultSave() {
  const ownedCars = {};
  CARS.forEach((c) => { ownedCars[c.id] = { owned: c.price === 0, upgrades: { engine: 0, tires: 0, nitro: 0 } }; });
  const career = {};
  TRACKS.forEach((t) => { career[t.id] = { unlocked: !!t.careerUnlocked, bestPos: null, bestTime: null, completed: false }; });
  return {
    version: 1,
    money: 3500,
    selectedCar: 'kartal',
    ownedCars,
    career,
    explore: { discovered: {}, rewards: {} },
    ghosts: {},
    settings: { ...DEFAULT_SETTINGS },
    stats: { races: 0, wins: 0 },
    claimed: {},
  };
}

function mergeSave(base, raw) {
  if (!raw || typeof raw !== 'object') return base;
  const out = base;
  if (Number.isFinite(raw.money) && raw.money >= 0) out.money = Math.floor(raw.money);
  if (raw.ownedCars && typeof raw.ownedCars === 'object') {
    for (const id of Object.keys(out.ownedCars)) {
      const r = raw.ownedCars[id];
      if (!r || typeof r !== 'object') continue;
      if (typeof r.owned === 'boolean') out.ownedCars[id].owned = r.owned;
      if (PAINTS.includes(r.paint)) out.ownedCars[id].paint = r.paint;
      if (r.upgrades && typeof r.upgrades === 'object') {
        for (const k of ['engine', 'tires', 'nitro']) {
          const v = r.upgrades[k];
          if (Number.isFinite(v)) out.ownedCars[id].upgrades[k] = Math.max(0, Math.min(3, Math.floor(v)));
        }
      }
    }
  }
  if (typeof raw.selectedCar === 'string' && out.ownedCars[raw.selectedCar]?.owned) out.selectedCar = raw.selectedCar;
  if (!Object.values(out.ownedCars).some((c) => c.owned)) out.ownedCars.kartal.owned = true;
  if (!out.ownedCars[out.selectedCar]?.owned) out.selectedCar = Object.keys(out.ownedCars).find((id) => out.ownedCars[id].owned) || 'kartal';
  if (raw.career && typeof raw.career === 'object') {
    for (const id of Object.keys(out.career)) {
      const r = raw.career[id];
      if (!r || typeof r !== 'object') continue;
      out.career[id].unlocked = !!r.unlocked || !!out.career[id].unlocked;
      out.career[id].completed = !!r.completed;
      if (Number.isFinite(r.bestPos)) out.career[id].bestPos = Math.floor(r.bestPos);
      if (Number.isFinite(r.bestTime)) out.career[id].bestTime = r.bestTime;
    }
  }
  const first = TRACKS[0]?.id;
  if (first) out.career[first].unlocked = true;
  if (raw.explore && typeof raw.explore === 'object') {
    if (raw.explore.discovered && typeof raw.explore.discovered === 'object') {
      for (const [k, v] of Object.entries(raw.explore.discovered)) if (ZONE_IDS.has(k) && typeof v === 'boolean') out.explore.discovered[k] = v;
    }
    if (raw.explore.rewards && typeof raw.explore.rewards === 'object') {
      for (const [k, v] of Object.entries(raw.explore.rewards)) if (ZONE_IDS.has(k) && typeof v === 'boolean') out.explore.rewards[k] = v;
    }
  }
  if (raw.settings && typeof raw.settings === 'object') {
    if (typeof raw.settings.sound === 'boolean') out.settings.sound = raw.settings.sound;
    if (typeof raw.settings.music === 'boolean') out.settings.music = raw.settings.music;
    if (typeof raw.settings.ghost === 'boolean') out.settings.ghost = raw.settings.ghost;
    if (['low', 'medium', 'high'].includes(raw.settings.quality)) out.settings.quality = raw.settings.quality;
    if (Number.isFinite(raw.settings.sensitivity)) out.settings.sensitivity = Math.max(0.6, Math.min(1.6, raw.settings.sensitivity));
  }
  if (raw.ghosts && typeof raw.ghosts === 'object') {
    for (const [trackId, g] of Object.entries(raw.ghosts)) {
      if (!TRACK_IDS.has(trackId) || !g || typeof g !== 'object') continue;
      const time = Number(g.bestLapTime);
      const sampleHz = Number(g.sampleHz);
      const frames = Array.isArray(g.frames) ? g.frames : null;
      if (!Number.isFinite(time) || time <= 0 || !frames || frames.length < 2) continue;
      const clean = [];
      for (let i=0;i<frames.length;i++) {
        const f = frames[i];
        if (!f || typeof f !== 'object') continue;
        const x=Number(f.x), z=Number(f.z), yaw=Number(f.yaw);
        if (Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(yaw)) clean.push({x,z,yaw});
        if (clean.length > 3600) break;
      }
      if (clean.length >= 2) {
        out.ghosts[trackId] = { bestLapTime: time, sampleHz: (Number.isFinite(sampleHz) && sampleHz>=2 && sampleHz<=30) ? sampleHz : 10, frames: clean };
      }
    }
  }
  for (const m of MISSIONS) if (raw.claimed?.[m.id] === true) out.claimed[m.id] = true;
  if (raw.stats && typeof raw.stats === 'object') {
    if (Number.isFinite(raw.stats.races)) out.stats.races = Math.max(0, Math.floor(raw.stats.races));
    for (const k of ['wins', 'broken', 'glass', 'lamps', 'balloons', 'jumps', 'deliveries', 'contracts']) {
      if (Number.isFinite(raw.stats[k])) out.stats[k] = Math.max(0, Math.floor(raw.stats[k]));
    }
  }
  return out;
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    return mergeSave(defaultSave(), JSON.parse(raw));
  } catch (err) {
    console.warn('Kayıt okunamadı, varsayılan kullanılıyor', err);
    try { localStorage.removeItem(KEY); } catch {}
    return defaultSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    console.warn('Kayıt yazılamadı', err);
    return false;
  }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch {}
  return defaultSave();
}

export function getUpgradeCost(level) {
  return [2500, 5000, 9000][level] ?? null;
}

export function getCarStats(carDef, upgrades = { engine: 0, tires: 0, nitro: 0 }) {
  const e = upgrades.engine || 0;
  const t = upgrades.tires || 0;
  const n = upgrades.nitro || 0;
  return {
    ...carDef,
    maxSpeed: carDef.maxSpeed + e * 7,
    accel: carDef.accel + e * 0.8,
    handling: carDef.handling + t * 0.45,
    nitroPower: carDef.nitroPower + n * 0.8,
    nitroCapacity: carDef.nitroCapacity + n * 0.35,
  };
}
