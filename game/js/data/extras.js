export const PAINTS = ['#e63946','#1d4ed8','#ffd166','#2a9d8f','#111827','#f8fafc','#8338ec','#ff7a00','#ff006e','#9ca3af'];
export const PAINT_PRICE = 500;

const owned = (s) => Object.values(s.ownedCars).filter((c) => c.owned).length;
const upgrades = (s) => Object.values(s.ownedCars).reduce((n, c) => n + c.upgrades.engine + c.upgrades.tires + c.upgrades.nitro, 0);
export const stars = (st) => (!st?.bestPos || st.bestPos > 3 ? 0 : 4 - st.bestPos);
const totalStars = (s) => Object.values(s.career).reduce((n, c) => n + stars(c), 0);

export const MISSIONS = [
  { id:'ilk', name:'İlk Yarış', desc:'Bir yarışı tamamla', goal:1, reward:1000, value:(s)=>s.stats.races },
  { id:'galip', name:'Sokakların Hakimi', desc:'3 yarış kazan', goal:3, reward:3000, value:(s)=>s.stats.wins },
  { id:'maraton', name:'Maraton', desc:'10 yarış tamamla', goal:10, reward:4000, value:(s)=>s.stats.races },
  { id:'koleksiyon', name:'Koleksiyoncu', desc:'4 arabaya sahip ol', goal:4, reward:3500, value:owned },
  { id:'usta', name:'Usta Mekanik', desc:'5 yükseltme yap', goal:5, reward:3000, value:upgrades },
  { id:'gezgin', name:'Şehir Gezgini', desc:'Keşif modunda 3 noktayı bul', goal:3, reward:2000, value:(s)=>Object.values(s.explore.discovered).filter(Boolean).length },
  { id:'yildiz', name:'Yıldız Avcısı', desc:'Kariyerde 10 yıldız topla', goal:10, reward:8000, value:totalStars },
  { id:'sampiyon', name:'Şehir Şampiyonu', desc:'Kariyerde 15 yıldızın hepsini topla', goal:15, reward:20000, value:totalStars },
];
