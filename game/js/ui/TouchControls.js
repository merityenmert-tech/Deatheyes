export class TouchControls {
  constructor() {
    this.el = document.getElementById('touch-controls');
    this.buttons = {
      left: document.getElementById('btn-left'),
      right: document.getElementById('btn-right'),
      gas: document.getElementById('btn-gas'),
      brake: document.getElementById('btn-brake'),
      drift: document.getElementById('btn-drift'),
      nitro: document.getElementById('btn-nitro'),
    };
    this.state = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    this.activePointers = new Map(); // pointerId -> action
    this.enabled = false;
    this.onFirstInteraction = null;
    this._bind();
  }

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
    mapBtn(this.buttons.left, 'left');
    mapBtn(this.buttons.right, 'right');
    mapBtn(this.buttons.gas, 'gas');
    mapBtn(this.buttons.brake, 'brake');
    mapBtn(this.buttons.drift, 'drift');
    mapBtn(this.buttons.nitro, 'nitro');
  }

  _update() {
    const s = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
    for (const { action } of this.activePointers.values()) {
      if (action === 'left') s.steer -= 1;
      if (action === 'right') s.steer += 1;
      if (action === 'gas') s.throttle = 1;
      if (action === 'brake') s.brake = 1;
      if (action === 'drift') s.drift = true;
      if (action === 'nitro') s.nitro = true;
    }
    s.steer = Math.max(-1, Math.min(1, s.steer));
    this.state = s;
  }

  show() { this.el.classList.remove('hidden'); this.enabled = true; document.body.classList.add('touch-active'); }
  hide() { this.el.classList.add('hidden'); this.enabled = false; this.reset(); document.body.classList.remove('touch-active'); }
  reset() {
    for (const { btn } of this.activePointers.values()) btn.classList.remove('active');
    this.activePointers.clear();
    this.state = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
  }
  getState() { return this.state; }
}
