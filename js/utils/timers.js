/**
 * Deterministic fixed-timestep frame-counted timers for trap scripts & sequences.
 * Always advances once per simulation tick (`FIXED_DT`) and clears on respawn/dispose.
 */
export class TimerRegistry {
  constructor() {
    this._nextId = 1;
    this._entries = [];
  }

  /**
   * Run `fn` once after `frames` simulation frames.
   * @param {number} frames
   * @param {Function} fn
   */
  after(frames, fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('TimerRegistry.after requires a callback function.');
    }
    const totalFrames = Math.max(0, Math.round(frames));
    const entry = {
      id: this._nextId++,
      kind: 'after',
      remaining: totalFrames,
      total: totalFrames,
      interval: 0,
      cancelled: false,
      fn,
    };
    this._entries.push(entry);
    return this._createHandle(entry);
  }

  /**
   * Run `fn` repeatedly every `frames` simulation frames.
   * Return `false` from `fn` or call `.cancel()` to stop.
   * @param {number} frames
   * @param {Function} fn
   */
  every(frames, fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('TimerRegistry.every requires a callback function.');
    }
    const interval = Math.max(1, Math.round(frames));
    const entry = {
      id: this._nextId++,
      kind: 'every',
      remaining: interval,
      total: interval,
      interval,
      cancelled: false,
      fn,
    };
    this._entries.push(entry);
    return this._createHandle(entry);
  }

  /**
   * Execute a sequential list of `{ frames, fn }` (or `[frames, fn]`) steps deterministically.
   * @param {Array<{ frames?: number, delayFrames?: number, wait?: number, fn?: Function, run?: Function } | [number, Function]>} steps
   */
  sequence(steps = []) {
    const normalized = steps.map((item) => {
      if (Array.isArray(item)) {
        return { frames: Math.max(0, Math.round(item[0] ?? 0)), fn: item[1] };
      }
      const frames = item?.frames ?? item?.delayFrames ?? item?.wait ?? 0;
      const fn = item?.fn ?? item?.run;
      return { frames: Math.max(0, Math.round(frames)), fn };
    });

    const controller = {
      cancelled: false,
      currentHandle: null,
      cancel: () => {
        controller.cancelled = true;
        if (controller.currentHandle) {
          controller.currentHandle.cancel();
          controller.currentHandle = null;
        }
      },
      get active() {
        return !controller.cancelled && Boolean(controller.currentHandle?.active);
      },
    };

    const runStep = (idx) => {
      if (controller.cancelled || idx >= normalized.length) {
        controller.currentHandle = null;
        return;
      }
      const stepDef = normalized[idx];
      controller.currentHandle = this.after(stepDef.frames, () => {
        if (controller.cancelled) return;
        if (typeof stepDef.fn === 'function') {
          stepDef.fn(idx);
        }
        if (!controller.cancelled) {
          runStep(idx + 1);
        }
      });
    };

    if (normalized.length > 0) {
      runStep(0);
    }

    return controller;
  }

  /**
   * Advance all active timers by `frames` simulation ticks (default: 1 frame).
   * @param {number} [frames=1]
   */
  step(frames = 1) {
    const count = Math.max(0, Math.round(frames));
    for (let f = 0; f < count; f++) {
      if (this._entries.length === 0) break;
      // Snapshot current entries so callbacks scheduling new timers wait cleanly for next frame
      const current = [...this._entries];
      for (const entry of current) {
        if (entry.cancelled) continue;
        entry.remaining -= 1;
        if (entry.remaining <= 0) {
          if (entry.kind === 'after') {
            entry.cancelled = true;
            entry.fn();
          } else {
            const res = entry.fn();
            if (res === false) {
              entry.cancelled = true;
            } else if (!entry.cancelled) {
              entry.remaining = entry.interval;
            }
          }
        }
      }
      this._entries = this._entries.filter((e) => !e.cancelled);
    }
  }

  /** Cancel and remove every active timer. */
  clear() {
    for (const entry of this._entries) {
      entry.cancelled = true;
    }
    this._entries.length = 0;
  }

  /** Lightweight snapshot for F3 debug telemetry. */
  getActive() {
    return this._entries
      .filter((e) => !e.cancelled)
      .map((e) => ({
        id: e.id,
        kind: e.kind,
        remainingFrames: Math.max(0, e.remaining),
        totalFrames: e.total,
      }));
  }

  _createHandle(entry) {
    return {
      id: entry.id,
      get active() {
        return !entry.cancelled;
      },
      cancel: () => {
        entry.cancelled = true;
      },
    };
  }
}
