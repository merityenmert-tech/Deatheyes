import { Game } from './game/Game.js';

window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  // expose for debug
  const params = new URLSearchParams(location.search);
  if (params.get('debug') === '1') {
    window.__deahteyes = {
      game,
      addMoney: (n=10000) => { game.save.money += Number(n)||0; game.persist(); game.ui.updateMoney(); game.ui.showToast(`+₺${n} eklendi`); },
      unlockAll: () => {
        Object.values(game.save.career).forEach(c=>{c.unlocked=true;});
        Object.keys(game.save.ownedCars).forEach(id=>{game.save.ownedCars[id].owned=true;});
        game.persist(); game.ui.updateMoney(); game.ui.showToast('Tüm içerik açıldı');
      },
      finishRace: () => game.debugFinish(),
      startRace: (id) => game.startRace(id, 'quick'),
      gotoExplore: () => game.startExplore(),
      tick: (seconds=1/60) => game.tick(seconds),
      getState: () => ({
        state: game.state,
        mode: game.mode,
        money: game.save.money,
        car: game.save.selectedCar,
        ghost: !!game.ghostMesh,
        ghostVisible: !!game.ghostMesh?.visible,
        ghostFrames: game.ghostData?.frames?.length || 0,
        ghostBest: game.save.ghosts?.[game.trackDef?.id]?.bestLapTime ?? null,
        bestLap: game.player?.bestLap || null,
        speed: game.player?.getSpeedKmh?.() || 0,
        lap: game.player?.lap || null,
        place: game.player?.place || null,
        checkpoint: game.player?.nextCheckpoint || 0,
        raceTime: game.raceTime,
        quality: game.save.settings.quality,
        pixelRatio: game.renderer.renderer?.getPixelRatio?.() || null,
        ghostEnabled: game.save.settings.ghost !== false,
        musicEnabled: game.save.settings.music !== false,
      }),
    };
    console.log('Deahteyes debug aktif: window.__deahteyes');
  }
  game.init().catch((err) => {
    console.error(err);
    const el = document.getElementById('error-banner');
    if (el) { el.textContent = 'Oyun başlatılamadı. Lütfen sayfayı yenileyin.'; el.classList.remove('hidden'); }
  });
});
