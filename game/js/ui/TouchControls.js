export class TouchControls {
  constructor() {
    this.el = document.getElementById('touch-controls');
    this.buttons = {
      gas: document.getElementById('btn-gas'),
      brake: document.getElementById('btn-brake'),
      drift: document.getElementById('btn-drift'),
      nitro: document.getElementById('btn-nitro'),
    };
    this.state = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    this.activePointers = new Map(); // pointerId -> action
    this.enabled = false;
    this.onFirstInteraction = null;
    this.stick = document.getElementById('joystick');
    this.knob = document.getElementById('joystick-knob');
    this.stickId = null;
    this.stickX = 0;
    this._bind();
    this._bindStick();
  }

  _bindStick() {
    const zone = document.getElementById('stick-zone');
    let origin = null;
    const move = (e) => {
      if (e.pointerId !== this.stickId) return;
      e.preventDefault();
      const max = this.stick.offsetWidth * 0.34;
      let dx = e.clientX - origin.x, dy = e.clientY - origin.y;
      const k = Math.min(1, max / (Math.hypot(dx, dy) || 1));
      dx *= k; dy *= k;
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const v = dx / max, dead = 0.08;
      const m = Math.min(1, Math.max(0, Math.abs(v) - dead) / (0.9 - dead));
      this.stickX = Math.sign(v) * Math.pow(m, 1.25);
      this._update();
    };
    const end = (e) => { if (e.pointerId === this.stickId) { this._releaseStick(); this._update(); } };
    const start = (e) => {
      if (this.stickId !== null) return;
      e.preventDefault();
      this.onFirstInteraction?.();
      this.stickId = e.pointerId;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const rect = this.stick.getBoundingClientRect();
      origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      // joystick'in dışına dokunulursa joystick parmağın altına gelir
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > rect.width / 2) {
        this.stick.style.transform = `translate(${e.clientX - origin.x}px, ${e.clientY - origin.y}px)`;
        origin = { x: e.clientX, y: e.clientY };
      }
      move(e);
    };
    for (const el of [this.stick, zone]) {
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointermove', move);
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, end);
    }
  }

  _releaseStick() { this.stickId = null; this.stickX = 0; this.knob.style.transform = ''; this.stick.style.transform = ''; }

  /** Parmağın altındaki tuş (kenarlarda küçük bir tolerans ile). */
  _hit(x, y) {
    let best = null, bd = 22;
    for (const [action, btn] of Object.entries(this.buttons)) {
      const r = btn.getBoundingClientRect();
      const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (d < bd) { bd = d; best = action; }
    }
    return best;
  }

  _bind() {
    // Uzun basışta WebView'in dokunuşu iptal etmesini önle
    this.el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    const down = (action) => (e) => {
      e.preventDefault();
      this.onFirstInteraction?.();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      this.activePointers.set(e.pointerId, action);
      this._update();
    };
    // parmak kaldırmadan gazdan frene / nitroya kaydırılabilir
    const move = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const action = this._hit(e.clientX, e.clientY);
      if (this.activePointers.get(e.pointerId) !== action) { this.activePointers.set(e.pointerId, action); this._update(); }
    };
    const up = (e) => { if (this.activePointers.delete(e.pointerId)) this._update(); };
    for (const [action, btn] of Object.entries(this.buttons)) {
      btn.addEventListener('pointerdown', down(action));
      btn.addEventListener('pointermove', move);
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(n, up);
    }
  }

  _update() {
    const on = new Set(this.activePointers.values());
    const brake = on.has('brake') ? 1 : 0;
    // nitro ve drift tek parmakla da çalışsın: fren basılı değilse gaz verilmiş sayılır
    const throttle = on.has('gas') || ((on.has('nitro') || on.has('drift')) && !brake) ? 1 : 0;
    this.state = { throttle, brake, steer: this.stickX, drift: on.has('drift'), nitro: on.has('nitro') };
    for (const [action, btn] of Object.entries(this.buttons)) btn.classList.toggle('active', on.has(action));
  }

  show() { this.el.classList.remove('hidden'); this.enabled = true; document.body.classList.add('touch-active'); }
  hide() { this.el.classList.add('hidden'); this.enabled = false; this.reset(); document.body.classList.remove('touch-active'); }
  reset() {
    this.activePointers.clear();
    this._releaseStick();
    this._update();
  }
  getState() { return this.state; }
}
