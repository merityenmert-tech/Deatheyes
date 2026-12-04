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
    const move = (e) => {
      if (e.pointerId !== this.stickId) return;
      e.preventDefault();
      const rect = this.stick.getBoundingClientRect(), max = rect.width * 0.34;
      let dx = e.clientX - (rect.left + rect.width / 2), dy = e.clientY - (rect.top + rect.height / 2);
      const k = Math.min(1, max / (Math.hypot(dx, dy) || 1));
      dx *= k; dy *= k;
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const v = dx / max, dead = 0.1;
      this.stickX = Math.abs(v) < dead ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - dead) / (0.92 - dead));
      this._update();
    };
    const end = (e) => { if (e.pointerId === this.stickId) { this._releaseStick(); this._update(); } };
    this.stick.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      this.onFirstInteraction?.();
      this.stickId = e.pointerId;
      this.stick.setPointerCapture?.(e.pointerId);
      move(e);
    });
    this.stick.addEventListener('pointermove', move);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) this.stick.addEventListener(n, end);
  }

  _releaseStick() { this.stickId = null; this.stickX = 0; this.knob.style.transform = ''; }

  _bind() {
    const mapBtn = (btn, action, analog = false) => {
      const down = (e) => {
        e.preventDefault();
        this.onFirstInteraction?.();
        btn.setPointerCapture?.(e.pointerId);
        this.activePointers.set(e.pointerId, { action, btn, analog });
        btn.classList.add('active');
        this._update();
      };
      const up = (e) => {
        e.preventDefault();
        const entry = this.activePointers.get(e.pointerId);
        if (entry) {
          entry.btn.classList.remove('active');
          this.activePointers.delete(e.pointerId);
        }
        this._update();
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', (e) => { if (e.pressure === 0) up(e); });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    mapBtn(this.buttons.gas, 'gas');
    mapBtn(this.buttons.brake, 'brake');
    mapBtn(this.buttons.drift, 'drift');
    mapBtn(this.buttons.nitro, 'nitro');
  }

  _update() {
    const s = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    for (const { action } of this.activePointers.values()) {
      if (action === 'gas') s.throttle = 1;
      if (action === 'brake') s.brake = 1;
      if (action === 'drift') s.drift = true;
      if (action === 'nitro') s.nitro = true;
    }
    s.steer = this.stickX;
    this.state = s;
  }

  show() { this.el.classList.remove('hidden'); this.enabled = true; document.body.classList.add('touch-active'); }
  hide() { this.el.classList.add('hidden'); this.enabled = false; this.reset(); document.body.classList.remove('touch-active'); }
  reset() {
    for (const { btn } of this.activePointers.values()) btn.classList.remove('active');
    this.activePointers.clear();
    this._releaseStick();
    this.state = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
  }
  getState() { return this.state; }
}
