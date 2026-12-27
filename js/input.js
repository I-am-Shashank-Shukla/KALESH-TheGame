import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './config.js';

const KEY_ACTION_MAP = new Map([
  ['ArrowLeft', 'left'],
  ['KeyA', 'left'],
  ['ArrowRight', 'right'],
  ['KeyD', 'right'],
  ['ArrowUp', 'jump'],
  ['KeyW', 'jump'],
  ['Space', 'jump'],
  ['ArrowDown', 'zShift'],
  ['KeyS', 'zShift'],
  ['ShiftLeft', 'zShift'],
  ['ShiftRight', 'zShift'],
  ['KeyQ', 'rotateLeft'],
  ['KeyE', 'rotateRight'],
]);

export class InputManager {
  constructor({ canvas, touchButtons = {} }) {
    this.canvas = canvas;
    this.touchButtons = touchButtons;

    this.inputDelayMs = 0;
    this.inputDelayFrames = 0;

    // Raw hardware sources
    this._heldKeys = new Set();
    this._virtualKeys = new Set();
    this._touchPointers = {
      left: new Set(),
      right: new Set(),
      jump: new Set(),
      action3d: new Set(),
    };
    this._dpadPointers = new Map();

    this._rawState = {
      left: false,
      right: false,
      jump: false,
      zShift: false,
      rotateLeft: false,
      rotateRight: false,
      action3d: false,
    };
    this._delayedQueue = [];
    this._frameDelayQueue = [];

    // Committed state read by physics
    this.left = false;
    this.right = false;
    this.leftJustPressed = false;
    this.rightJustPressed = false;
    this.jumpHeld = false;
    this.jumpJustPressed = false;
    this.jumpJustReleased = false;
    this.rawJumpHeld = false;
    this.rawJumpJustPressed = false;
    this.rawJumpJustReleased = false;
    this.zShiftHeld = false;
    this.zShiftJustPressed = false;
    this.rotateLeftHeld = false;
    this.rotateLeftJustPressed = false;
    this.rotateRightHeld = false;
    this.rotateRightJustPressed = false;
    this.action3dHeld = false;
    this.action3dJustPressed = false;

    // Input lock hooks for fourth-wall UI traps
    this.jumpLocked = false;
    this.lockedJumpJustPressed = false;
    this._rawJumpPrev = false;

    // Immediate meta edges (never delayed by input lag traps)
    this.restartJustPressed = false;
    this.muteJustPressed = false;
    this.debugToggleJustPressed = false;
    this.clueJustPressed = false;
    this.skipJustPressed = false;
    this._suppressSpaceJump = false;
    this._suppressJumpUntilRelease = false;

    this._keyAliases = new Map();
    this._unlocked = false;
    this._firstGestureCallbacks = [];
    this._pointerClickCallbacks = [];

    this._bindEvents();
  }

  onFirstGesture(callback) {
    if (this._unlocked) {
      callback();
      return;
    }
    this._firstGestureCallbacks.push(callback);
  }

  onStageClick(callback) {
    this._pointerClickCallbacks.push(callback);
  }

  setInputDelay(ms) {
    this.inputDelayMs = Math.max(0, Number(ms) || 0);
    if (this.inputDelayMs === 0) {
      this._delayedQueue.length = 0;
    }
  }

  setInputDelayFrames(frames = 0) {
    const clamped = Math.max(0, Math.min(7, Math.round(Number(frames) || 0)));
    this.inputDelayFrames = clamped;
    if (clamped === 0) {
      this._frameDelayQueue.length = 0;
    }
  }

  setJumpLocked(locked) {
    this.jumpLocked = Boolean(locked);
    if (this.jumpLocked) {
      this.jumpHeld = false;
      this.jumpJustPressed = false;
      this.jumpJustReleased = false;
    }
  }

  clearAll() {
    this._heldKeys.clear();
    this._virtualKeys.clear();
    this._touchPointers.left.clear();
    this._touchPointers.right.clear();
    this._touchPointers.jump.clear();
    this._touchPointers.action3d.clear();
    this._dpadPointers.clear();
    this._delayedQueue.length = 0;
    this._frameDelayQueue.length = 0;

    for (const btn of Object.values(this.touchButtons)) {
      if (btn) btn.classList.remove('is-pressed');
    }

    const wasJump = this.jumpHeld;
    this._rawState.left = false;
    this._rawState.right = false;
    this._rawState.jump = false;
    this._rawState.zShift = false;
    this._rawState.rotateLeft = false;
    this._rawState.rotateRight = false;
    this._rawState.action3d = false;
    this.left = false;
    this.right = false;
    this.leftJustPressed = false;
    this.rightJustPressed = false;
    this.jumpHeld = false;
    this.jumpJustPressed = false;
    this.jumpJustReleased = wasJump;
    this.rawJumpHeld = false;
    this.rawJumpJustPressed = false;
    this.rawJumpJustReleased = false;
    this.zShiftHeld = false;
    this.zShiftJustPressed = false;
    this.rotateLeftHeld = false;
    this.rotateLeftJustPressed = false;
    this.rotateRightHeld = false;
    this.rotateRightJustPressed = false;
    this.action3dHeld = false;
    this.action3dJustPressed = false;
    this.lockedJumpJustPressed = false;
    this._rawJumpPrev = false;
    this._suppressSpaceJump = false;
    this._suppressJumpUntilRelease = false;
  }

  update(now = performance.now()) {
    if (this.inputDelayFrames > 0) {
      this._frameDelayQueue.push({
        left: this._rawState.left,
        right: this._rawState.right,
        jump: this._rawState.jump,
        zShift: this._rawState.zShift,
        rotateLeft: this._rawState.rotateLeft,
        rotateRight: this._rawState.rotateRight,
        action3d: this._rawState.action3d,
      });
      if (this._frameDelayQueue.length > this.inputDelayFrames) {
        const delayed = this._frameDelayQueue.shift();
        this._applyCommittedState(delayed);
      }
      return;
    }

    if (this.inputDelayMs <= 0) {
      this._applyCommittedState(this._rawState);
      return;
    }

    while (this._delayedQueue.length > 0 && this._delayedQueue[0].deliverAt <= now) {
      const next = this._delayedQueue.shift();
      this._applyCommittedState(next.state);
    }
  }

  consumeStepEdges() {
    this.jumpJustPressed = false;
    this.jumpJustReleased = false;
    this.rawJumpJustPressed = false;
    this.rawJumpJustReleased = false;
    this.lockedJumpJustPressed = false;
    this.leftJustPressed = false;
    this.rightJustPressed = false;
    this.zShiftJustPressed = false;
    this.rotateLeftJustPressed = false;
    this.rotateRightJustPressed = false;
    this.action3dJustPressed = false;
  }

  consumeGlobalEdges() {
    this.restartJustPressed = false;
    this.muteJustPressed = false;
    this.debugToggleJustPressed = false;
    this.clueJustPressed = false;
    this.skipJustPressed = false;
  }

  suppressJumpUntilRelease() {
    const rawHeld = this._hasRawHardwareJump();
    if (rawHeld) {
      this._suppressJumpUntilRelease = true;
    }
    this._rawState.jump = false;
    this.jumpJustPressed = false;
    this.jumpJustReleased = false;
    this.jumpHeld = false;
    this._rawJumpPrev = false;
  }

  suppressSpaceJumpUntilRelease() {
    if (this._heldKeys.has('Space')) {
      this._suppressSpaceJump = true;
    }
    this.suppressJumpUntilRelease();
  }

  _hasRawHardwareJump() {
    if (this._virtualKeys.has('jump') || this._touchPointers.jump.size > 0) return true;
    for (const code of this._heldKeys) {
      if (KEY_ACTION_MAP.get(code) === 'jump') return true;
    }
    return false;
  }

  /** Set active bot/virtual actions ('left' | 'right' | 'jump' | 'zShift' | 'rotateLeft' | 'rotateRight' | 'action3d'). */
  setVirtualKeys(actions = []) {
    this._virtualKeys.clear();
    for (const a of actions) {
      if (
        a === 'left' ||
        a === 'right' ||
        a === 'jump' ||
        a === 'zShift' ||
        a === 'rotateLeft' ||
        a === 'rotateRight' ||
        a === 'action3d'
      ) {
        this._virtualKeys.add(a);
      }
    }
    this._recomputeRawState();
  }

  clearVirtualKeys() {
    if (this._virtualKeys.size === 0) return;
    this._virtualKeys.clear();
    this._recomputeRawState();
  }

  /**
   * Bind a non-blocking keyboard alias for accessible HUD/stage widgets.
   * Refuses movement/system keys so platformer controls are never shadowed.
   */
  registerKeyAlias(code, handler) {
    if (!code || typeof handler !== 'function') return () => {};
    const reserved =
      KEY_ACTION_MAP.has(code) ||
      code === 'KeyR' ||
      code === 'KeyM' ||
      code === 'F3';
    if (reserved) {
      console.warn(`[INPUT] Ignoring keyAlias "${code}" because it is reserved.`);
      return () => {};
    }
    if (!this._keyAliases.has(code)) {
      this._keyAliases.set(code, new Set());
    }
    const set = this._keyAliases.get(code);
    set.add(handler);
    return () => {
      set.delete(handler);
      if (set.size === 0) {
        this._keyAliases.delete(code);
      }
    };
  }

  triggerKey(code) {
    if (code === 'KeyR') {
      this.restartJustPressed = true;
      return;
    }
    if (code === 'KeyM') {
      this.muteJustPressed = true;
      return;
    }
    if (code === 'F3') {
      this.debugToggleJustPressed = true;
      return;
    }
    if (code === 'KeyH') {
      this.clueJustPressed = true;
    }
    if (code === 'Space' || code === 'Enter') {
      this.skipJustPressed = true;
      return;
    }
    const aliases = this._keyAliases.get(code);
    if (aliases) {
      for (const fn of [...aliases]) {
        fn({ code, synthetic: true });
      }
    }
  }

  getStageCoordinates(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { x: 0, y: 0 };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  _notifyFirstGesture() {
    if (this._unlocked) return;
    this._unlocked = true;
    while (this._firstGestureCallbacks.length > 0) {
      const cb = this._firstGestureCallbacks.shift();
      cb();
    }
  }

  _recomputeRawState() {
    const nextLeft =
      this._hasActionKey('left') || this._touchPointers.left.size > 0;
    const nextRight =
      this._hasActionKey('right') || this._touchPointers.right.size > 0;
    const hwJump = this._hasRawHardwareJump();
    if (!hwJump) {
      this._suppressJumpUntilRelease = false;
    }
    const nextJump =
      !this._suppressJumpUntilRelease &&
      (this._hasActionKey('jump') || this._touchPointers.jump.size > 0);
    const nextZShift = this._hasActionKey('zShift');
    const nextRotateLeft = this._hasActionKey('rotateLeft');
    const nextRotateRight = this._hasActionKey('rotateRight');
    const nextAction3d =
      this._hasActionKey('action3d') || this._touchPointers.action3d.size > 0;

    if (
      nextLeft === this._rawState.left &&
      nextRight === this._rawState.right &&
      nextJump === this._rawState.jump &&
      nextZShift === this._rawState.zShift &&
      nextRotateLeft === this._rawState.rotateLeft &&
      nextRotateRight === this._rawState.rotateRight &&
      nextAction3d === this._rawState.action3d
    ) {
      return;
    }

    this._rawState = {
      left: nextLeft,
      right: nextRight,
      jump: nextJump,
      zShift: nextZShift,
      rotateLeft: nextRotateLeft,
      rotateRight: nextRotateRight,
      action3d: nextAction3d,
    };

    if (this.inputDelayFrames > 0) {
      return;
    }

    if (this.inputDelayMs > 0) {
      this._delayedQueue.push({
        deliverAt: performance.now() + this.inputDelayMs,
        state: { ...this._rawState },
      });
    } else {
      this._applyCommittedState(this._rawState);
    }
  }

  _applyCommittedState(nextState) {
    const prevRawJump = Boolean(this._rawJumpPrev);
    const freshRawJump = nextState.jump && !prevRawJump;
    const releasedRawJump = !nextState.jump && prevRawJump;
    this._rawJumpPrev = nextState.jump;
    this.rawJumpHeld = Boolean(nextState.jump);
    if (freshRawJump) this.rawJumpJustPressed = true;
    if (releasedRawJump) this.rawJumpJustReleased = true;

    if (nextState.left && !this.left) {
      this.leftJustPressed = true;
    }
    if (nextState.right && !this.right) {
      this.rightJustPressed = true;
    }
    const zShiftNow = Boolean(nextState.zShift);
    const rotLeftNow = Boolean(nextState.rotateLeft);
    const rotRightNow = Boolean(nextState.rotateRight);
    const act3dNow = Boolean(nextState.action3d);
    if (zShiftNow && !this.zShiftHeld) this.zShiftJustPressed = true;
    if (rotLeftNow && !this.rotateLeftHeld) this.rotateLeftJustPressed = true;
    if (rotRightNow && !this.rotateRightHeld) this.rotateRightJustPressed = true;
    if (act3dNow && !this.action3dHeld) this.action3dJustPressed = true;
    this.zShiftHeld = zShiftNow;
    this.rotateLeftHeld = rotLeftNow;
    this.rotateRightHeld = rotRightNow;
    this.action3dHeld = act3dNow;

    if (this.jumpLocked) {
      if (freshRawJump) {
        this.lockedJumpJustPressed = true;
      }
      this.jumpJustPressed = false;
      this.jumpJustReleased = false;
      this.jumpHeld = false;
      this.left = nextState.left;
      this.right = nextState.right;
      return;
    }

    if (nextState.jump && !this.jumpHeld) {
      this.jumpJustPressed = true;
    } else if (!nextState.jump && this.jumpHeld) {
      this.jumpJustReleased = true;
    }
    this.left = nextState.left;
    this.right = nextState.right;
    this.jumpHeld = nextState.jump;
  }

  _hasActionKey(action) {
    if (this._virtualKeys.has(action)) return true;
    for (const code of this._heldKeys) {
      if (action === 'jump' && code === 'Space' && this._suppressSpaceJump) continue;
      if (KEY_ACTION_MAP.get(code) === action) return true;
    }
    return false;
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      this._notifyFirstGesture();

      if (e.code === 'F3' && !e.repeat) {
        e.preventDefault();
        this.debugToggleJustPressed = true;
        return;
      }
      if (e.code === 'KeyR' && !e.repeat) {
        this.restartJustPressed = true;
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        this.muteJustPressed = true;
        return;
      }
      if (e.code === 'KeyH' && !e.repeat) {
        this.clueJustPressed = true;
      }
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        this.skipJustPressed = true;
        if (e.code === 'Enter') {
          const active = document.activeElement;
          if (!active || active.tagName !== 'BUTTON') {
            e.preventDefault();
          }
        }
      }

      if (!e.repeat && this._keyAliases.has(e.code)) {
        const aliases = this._keyAliases.get(e.code);
        for (const fn of [...aliases]) {
          fn(e);
        }
      }

      if (KEY_ACTION_MAP.has(e.code)) {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
        if (!this._heldKeys.has(e.code)) {
          this._heldKeys.add(e.code);
          this._recomputeRawState();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this._suppressSpaceJump = false;
      }
      if (this._heldKeys.has(e.code)) {
        this._heldKeys.delete(e.code);
        this._recomputeRawState();
      }
    });

    window.addEventListener('blur', () => {
      this.clearAll();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.clearAll();
      }
    });

    const releaseOrphanPointer = (e) => {
      let changed = false;
      if (this._dpadPointers.delete(e.pointerId)) {
        this._syncDpadPointers();
        changed = true;
      }
      for (const action of ['left', 'right', 'jump', 'action3d']) {
        const set = this._touchPointers[action];
        if (set && set.delete(e.pointerId)) {
          if (set.size === 0 && this.touchButtons[action]) {
            this.touchButtons[action].classList.remove('is-pressed');
          }
          changed = true;
        }
      }
      if (changed) this._recomputeRawState();
    };
    window.addEventListener('pointercancel', releaseOrphanPointer);
    window.addEventListener('pointerup', releaseOrphanPointer);

    this.canvas.addEventListener('pointerdown', (e) => {
      this._notifyFirstGesture();
      const coords = this.getStageCoordinates(e.clientX, e.clientY);
      for (const cb of this._pointerClickCallbacks) {
        cb(coords, e);
      }
    });

    if (this.touchButtons.left && this.touchButtons.right) {
      this._bindDpadSlide();
    } else {
      for (const action of ['left', 'right']) {
        if (this.touchButtons[action]) {
          this._bindTouchButton(action, this.touchButtons[action]);
        }
      }
    }
    if (this.touchButtons.jump) {
      this._bindTouchButton('jump', this.touchButtons.jump);
    }
    if (this.touchButtons.action3d) {
      this._bindTouchButton('action3d', this.touchButtons.action3d);
    }
  }

  _syncDpadPointers() {
    this._touchPointers.left.clear();
    this._touchPointers.right.clear();
    for (const [pid, dir] of this._dpadPointers.entries()) {
      if (dir === 'left' || dir === 'right') {
        this._touchPointers[dir].add(pid);
      }
    }
    if (this.touchButtons.left) {
      this.touchButtons.left.classList.toggle('is-pressed', this._touchPointers.left.size > 0);
    }
    if (this.touchButtons.right) {
      this.touchButtons.right.classList.toggle('is-pressed', this._touchPointers.right.size > 0);
    }
    this._recomputeRawState();
  }

  _vibrateTouch(e) {
    try {
      if (e && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
        navigator.vibrate?.(8);
      }
    } catch {
      // Ignore platforms without Vibration API support
    }
  }

  _resolveDpadDir(clientX, clientY) {
    const leftBtn = this.touchButtons.left;
    const rightBtn = this.touchButtons.right;
    if (!leftBtn || !rightBtn) return null;

    const lRect = leftBtn.getBoundingClientRect();
    const rRect = rightBtn.getBoundingClientRect();
    if (!lRect.width && !rRect.width) return null;

    const top = Math.min(lRect.top, rRect.top) - 40;
    const bottom = Math.max(lRect.bottom, rRect.bottom) + 40;
    const leftEdge = Math.min(lRect.left, rRect.left) - 36;
    const rightEdge = Math.max(lRect.right, rRect.right) + 36;

    if (clientY < top || clientY > bottom || clientX < leftEdge || clientX > rightEdge) {
      return null;
    }

    const lCx = lRect.left + lRect.width * 0.5;
    const rCx = rRect.left + rRect.width * 0.5;
    const midX = (lCx + rCx) * 0.5;
    return lCx <= rCx
      ? clientX <= midX ? 'left' : 'right'
      : clientX <= midX ? 'right' : 'left';
  }

  _bindDpadSlide() {
    const container =
      this.touchButtons.dpad ||
      this.touchButtons.left.closest('#touch-dpad') ||
      this.touchButtons.left.parentElement;
    if (!container) return;

    const onDown = (e) => {
      e.preventDefault();
      this._notifyFirstGesture();
      if (typeof container.setPointerCapture === 'function') {
        try {
          container.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events in tests may not map to an active hardware pointerId
        }
      }
      const dir =
        e.target === this.touchButtons.left
          ? 'left'
          : e.target === this.touchButtons.right
            ? 'right'
            : this._resolveDpadDir(e.clientX, e.clientY);
      if (dir) this._vibrateTouch(e);
      this._dpadPointers.set(e.pointerId, dir);
      this._syncDpadPointers();
    };

    const onMove = (e) => {
      if (!this._dpadPointers.has(e.pointerId)) return;
      const dir = this._resolveDpadDir(e.clientX, e.clientY);
      if (this._dpadPointers.get(e.pointerId) !== dir) {
        if (dir) this._vibrateTouch(e);
        this._dpadPointers.set(e.pointerId, dir);
        this._syncDpadPointers();
      }
    };

    const onUp = (e) => {
      if (!this._dpadPointers.has(e.pointerId)) return;
      this._dpadPointers.delete(e.pointerId);
      if (typeof container.releasePointerCapture === 'function') {
        try {
          container.releasePointerCapture(e.pointerId);
        } catch {
          // Capture already released
        }
      }
      this._syncDpadPointers();
    };

    container.addEventListener('pointerdown', onDown);
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerup', onUp);
    container.addEventListener('pointercancel', onUp);
    container.addEventListener('lostpointercapture', onUp);
    container.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    container.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    container.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _bindTouchButton(action, btn) {
    const activeSet = this._touchPointers[action];

    const press = (e) => {
      e.preventDefault();
      this._notifyFirstGesture();
      if (typeof btn.setPointerCapture === 'function') {
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointerId
        }
      }
      activeSet.add(e.pointerId);
      btn.classList.add('is-pressed');
      this._vibrateTouch(e);
      this._recomputeRawState();
    };

    const release = (e) => {
      if (!activeSet.has(e.pointerId)) return;
      activeSet.delete(e.pointerId);
      if (typeof btn.releasePointerCapture === 'function') {
        try {
          btn.releasePointerCapture(e.pointerId);
        } catch {
          // Capture already released
        }
      }
      if (activeSet.size === 0) {
        btn.classList.remove('is-pressed');
      }
      this._recomputeRawState();
    };

    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    btn.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
