export const CARS = [
  { id:'kartal', name:'Kartal', type:'Hatchback', price:0, color:'#e63946', maxSpeed:152, accel:7.2, handling:7.4, nitroPower:6.5, nitroCapacity:4.5, body:{w:1.78,h:0.52,l:3.8,wheel:0.34} },
  { id:'sahin', name:'Şahin', type:'Sedan', price:4500, color:'#457b9d', maxSpeed:160, accel:7.5, handling:7.0, nitroPower:6.8, nitroCapacity:4.8, body:{w:1.82,h:0.54,l:4.0,wheel:0.35} },
  { id:'yildiz', name:'Yıldız', type:'Coupe', price:8000, color:'#f4a261', maxSpeed:170, accel:7.8, handling:7.6, nitroPower:7.2, nitroCapacity:5.0, body:{w:1.84,h:0.50,l:4.05,wheel:0.35} },
  { id:'firtina', name:'Fırtına', type:'Sport', price:13000, color:'#2a9d8f', maxSpeed:182, accel:8.4, handling:8.0, nitroPower:7.8, nitroCapacity:5.2, body:{w:1.86,h:0.48,l:4.1,wheel:0.36} },
  { id:'bora', name:'Bora', type:'Muscle', price:17000, color:'#8338ec', maxSpeed:188, accel:8.1, handling:6.8, nitroPower:8.4, nitroCapacity:5.8, body:{w:1.92,h:0.56,l:4.25,wheel:0.37} },
  { id:'panter', name:'Panter', type:'Super Sport', price:23000, color:'#111827', maxSpeed:198, accel:8.9, handling:8.4, nitroPower:8.8, nitroCapacity:5.5, body:{w:1.88,h:0.46,l:4.15,wheel:0.36} },
  { id:'geyik', name:'Geyik', type:'SUV', price:11000, color:'#84a98c', maxSpeed:165, accel:7.0, handling:6.6, nitroPower:7.0, nitroCapacity:6.2, body:{w:1.96,h:0.72,l:4.2,wheel:0.39} },
  { id:'zirve', name:'Zirve', type:'Off-Road', price:15000, color:'#bc6c25', maxSpeed:172, accel:7.4, handling:7.2, nitroPower:7.4, nitroCapacity:6.0, body:{w:1.98,h:0.76,l:4.25,wheel:0.41} },
  { id:'volt', name:'Volt', type:'Elektrik', price:20000, color:'#00b4d8', maxSpeed:192, accel:9.4, handling:8.1, nitroPower:7.6, nitroCapacity:5.0, body:{w:1.84,h:0.48,l:4.05,wheel:0.35} },
  { id:'kobra', name:'Kobra', type:'Hyper', price:32000, color:'#ff006e', maxSpeed:212, accel:9.6, handling:8.8, nitroPower:9.4, nitroCapacity:5.8, body:{w:1.9,h:0.44,l:4.2,wheel:0.36} },
  { id:'golge', name:'Gölge', type:'Gece Yarış', price:26000, color:'#3a86ff', maxSpeed:205, accel:9.1, handling:8.9, nitroPower:9.0, nitroCapacity:5.6, body:{w:1.86,h:0.45,l:4.12,wheel:0.36} },
  { id:'kumru', name:'Kumru', type:'Ralli', price:14000, color:'#ffd166', maxSpeed:176, accel:8.0, handling:8.5, nitroPower:7.5, nitroCapacity:5.4, body:{w:1.86,h:0.58,l:4.0,wheel:0.37} },
  { id:'efe', name:'Efe', type:'Pikap', price:12500, color:'#c1121f', maxSpeed:163, accel:7.1, handling:6.5, nitroPower:7.2, nitroCapacity:6.4, body:{w:1.98,h:0.74,l:4.6,wheel:0.41} },
  { id:'nostalji', name:'Nostalji', type:'Klasik', price:9500, color:'#2a6f6b', maxSpeed:158, accel:7.0, handling:6.9, nitroPower:6.8, nitroCapacity:5.0, body:{w:1.8,h:0.58,l:4.15,wheel:0.36} },
  { id:'meltem', name:'Meltem', type:'Roadster', price:18500, color:'#f8fafc', maxSpeed:186, accel:8.6, handling:8.7, nitroPower:7.8, nitroCapacity:4.8, body:{w:1.82,h:0.44,l:3.9,wheel:0.35} },
  { id:'sultan', name:'Sultan', type:'Limuzin', price:24000, color:'#0b0b0f', maxSpeed:184, accel:7.6, handling:6.7, nitroPower:8.0, nitroCapacity:7.0, body:{w:1.94,h:0.56,l:5.3,wheel:0.38} },
  { id:'yolcu', name:'Yolcu', type:'Minivan', price:7000, color:'#e9c46a', maxSpeed:154, accel:6.9, handling:6.5, nitroPower:6.6, nitroCapacity:6.6, body:{w:1.92,h:0.8,l:4.4,wheel:0.36} },
  { id:'cakal', name:'Çakal', type:'Buggy', price:16000, color:'#80b918', maxSpeed:174, accel:8.8, handling:8.6, nitroPower:7.6, nitroCapacity:5.2, body:{w:1.9,h:0.5,l:3.5,wheel:0.43} },
  { id:'atmaca', name:'Atmaca', type:'Gran Turismo', price:29000, color:'#9d0208', maxSpeed:207, accel:9.2, handling:8.7, nitroPower:9.0, nitroCapacity:6.0, body:{w:1.92,h:0.46,l:4.5,wheel:0.37} },
  { id:'simsek', name:'Şimşek', type:'Formula', price:48000, color:'#ff7a00', maxSpeed:228, accel:10.0, handling:9.6, nitroPower:9.6, nitroCapacity:5.0, body:{w:1.95,h:0.34,l:4.5,wheel:0.38} },
];

export const AI_DRIVERS = [
  { name:'Arda', skill:0.94, aggression:0.72, color:'#ff595e' },
  { name:'Mert', skill:0.90, aggression:0.65, color:'#1982c4' },
  { name:'Zeynep', skill:0.97, aggression:0.55, color:'#8ac926' },
  { name:'Ece', skill:0.88, aggression:0.80, color:'#ffca3a' },
  { name:'Kaan', skill:0.92, aggression:0.70, color:'#6a4c93' },
  { name:'Bora', skill:0.86, aggression:0.75, color:'#f77f00' },
  { name:'Deniz', skill:0.95, aggression:0.60, color:'#00afb9' },
  { name:'Lara', skill:0.89, aggression:0.68, color:'#e07a5f' },
];

export function getCarById(id) { return CARS.find((c) => c.id === id) || CARS[0]; }
