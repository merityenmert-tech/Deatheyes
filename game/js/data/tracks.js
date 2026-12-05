export const TRACKS = [
  {
    id: 'sehir', name: 'Şehir Merkezi', theme: 'city', laps: 2, reward: 1800, careerUnlocked: true,
    desc: 'Geniş bulvarlar, keskin kavşaklar ve neon tabelalar.',
    sky: 0x8ec8ff, fog: 0xb7d8f5, fogD: 0.0021, ground: 0x7a7f87, road: 0x2f343b, rail: 0xcfd8dc,
    sun: { color: 0xfff2d8, intensity: 1.35, pos: [80, 120, 40] }, amb: 0.72,
    points: [[0,0],[120,10],[220,70],[260,150],[220,230],[120,260],[0,240],[-120,250],[-220,200],[-250,120],[-210,40],[-120,-10]],
    width: 23,
  },
  {
    id: 'dag', name: 'Dağ Geçidi', theme: 'mountain', laps: 2, reward: 2100, careerUnlocked: false,
    desc: 'Yüksek virajlar, dar geçitler ve keskin inişler.',
    sky: 0xbfdfff, fog: 0xcfe6ff, fogD: 0.0017, ground: 0x6d775f, road: 0x3a3f45, rail: 0xd7ccc8,
    sun: { color: 0xfff6e8, intensity: 1.45, pos: [60, 140, 60] }, amb: 0.78,
    points: [[0,0],[80,-60],[170,-40],[240,40],[210,140],[120,210],[20,260],[-80,220],[-170,240],[-240,170],[-220,70],[-140,20],[-60,50]],
    width: 21,
  },
  {
    id: 'col', name: 'Çöl Fırtınası', theme: 'desert', laps: 2, reward: 2000, careerUnlocked: false,
    desc: 'Uzun düzlükler, kum tepeleri ve sıcak rüzgar.',
    sky: 0xffd39a, fog: 0xf2c98f, fogD: 0.0016, ground: 0xd2a55d, road: 0x4a4038, rail: 0xf4e1b5,
    sun: { color: 0xfff0c2, intensity: 1.55, pos: [100, 130, 20] }, amb: 0.82,
    points: [[0,0],[160,0],[260,60],[280,150],[220,230],[120,260],[-20,240],[-140,260],[-240,200],[-260,100],[-200,30],[-100,-20]],
    width: 24,
  },
  {
    id: 'sahil', name: 'Sahil Yolu', theme: 'coast', laps: 2, reward: 2200, careerUnlocked: false,
    desc: 'Deniz kenarı virajları, palmiye ağaçları ve ferah hava.',
    sky: 0x87ceeb, fog: 0xaadcf3, fogD: 0.0015, ground: 0xcdbb88, road: 0x39424d, rail: 0xe0f7fa,
    sun: { color: 0xfff7df, intensity: 1.5, pos: [120, 120, 80] }, amb: 0.8,
    points: [[0,0],[100,-30],[200,-10],[260,70],[240,170],[160,240],[40,270],[-80,250],[-180,270],[-260,200],[-250,90],[-180,20],[-80,20]],
    width: 22,
  },
  {
    id: 'gece', name: 'Gece Bulvarı', theme: 'night', laps: 3, reward: 2600, careerUnlocked: false,
    desc: 'Neon ışıklar, karanlık virajlar ve yüksek tempo.',
    sky: 0x050814, fog: 0x091225, fogD: 0.0032, ground: 0x1b2430, road: 0x232b36, rail: 0x7dd3fc,
    sun: { color: 0x8899ff, intensity: 0.35, pos: [-40, 100, -60] }, amb: 0.28,
    points: [[0,0],[130,20],[230,90],[240,190],[170,260],[60,240],[-40,280],[-150,250],[-240,180],[-250,80],[-180,10],[-80,-30]],
    width: 22,
  },
];

export const EXPLORE_CONFIG = {
  id: 'explore',
  name: 'Keşif Alanı',
  theme: 'explore',
  sky: 0x87ceeb, fog: 0xbddff2, fogD: 0.0012, ground: 0x6d8b57, road: 0x3c424b,
  sun: { color: 0xfff4d6, intensity: 1.4, pos: [100,150,60] }, amb: 0.75,
  worldSize: 570,
  zones: [
    { id:'zone-sehir', name:'Şehir Kapısı', x:135, z:-45, radius:18, unlockTrack:'sehir', reward:500, color:'#ff5a2f' },
    { id:'zone-dag', name:'Dağ Tüneli', x:-135, z:-135, radius:18, unlockTrack:'dag', reward:700, color:'#7dd3fc' },
    { id:'zone-sahil', name:'Sahil Rıhtımı', x:45, z:135, radius:18, unlockTrack:'sahil', reward:600, color:'#ffd166' },
  ],
};

export function getTrackById(id) { return TRACKS.find((t) => t.id === id) || TRACKS[0]; }
