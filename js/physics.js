import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from './config.js';

export function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

/**
 * Returns a 20% shrunk forgiving hitbox for spikes and hazards.
 * Upward spikes anchor at their bottom edge so players aren't clipped
 * hovering above the tips; other directions shrink symmetrically.
 */
export function getForgivingHazardBox(hazard) {
  const ratio = PHYSICS.HAZARD_SHRINK_RATIO;
  const insetX = hazard.w * (ratio * 0.5);
  const dir = hazard.direction || 'up';

  if (dir === 'up') {
    const insetTop = hazard.h * ratio;
    return {
      x: hazard.x + insetX,
      y: hazard.y + insetTop,
      w: Math.max(2, hazard.w - insetX * 2),
      h: Math.max(2, hazard.h - insetTop),
    };
  }

  if (dir === 'down') {
    const insetBottom = hazard.h * ratio;
    return {
      x: hazard.x + insetX,
      y: hazard.y,
      w: Math.max(2, hazard.w - insetX * 2),
      h: Math.max(2, hazard.h - insetBottom),
    };
  }

  const insetY = hazard.h * (ratio * 0.5);
  return {
    x: hazard.x + insetX,
    y: hazard.y + insetY,
    w: Math.max(2, hazard.w - insetX * 2),
    h: Math.max(2, hazard.h - insetY * 2),
  };
}

/**
 * Advances moving platforms and records frame delta (dx, dy) for player carry.
 */
export function updatePlatforms(platforms, dt, elapsed) {
  for (const p of platforms) {
    if (p.broken) continue;

    if (p.type === 'moving') {
      const prevX = p.x;
      const prevY = p.y;
      const startX = p.startX ?? p.x;
      const startY = p.startY ?? p.y;
      const endX = p.endX ?? startX;
      const endY = p.endY ?? startY;
      const dist = Math.hypot(endX - startX, endY - startY);

      if (dist > 0) {
        const speed = p.speed ?? 90;
        const duration = dist / speed;
        const phase = p.phase ?? 0;
        // Smooth ping-pong cosine curve (0 -> 1 -> 0)
        const t = 0.5 - 0.5 * Math.cos(((elapsed + phase) * Math.PI) / duration);
        p.x = startX + (endX - startX) * t;
        p.y = startY + (endY - startY) * t;
      }

      p.dx = p.x - prevX;
      p.dy = p.y - prevY;
    } else {
      p.dx = 0;
      p.dy = 0;
    }
  }
}

function isCeilingCornerNudgeSafe(player, candX, ignorePlatform, platforms, hazards) {
  if (candX < 0 || candX + player.w > LOGICAL_WIDTH) return false;
  const testSolidBox = { x: candX, y: player.y, w: player.w, h: player.h };
  for (const pl of platforms) {
    if (!pl || pl === ignorePlatform || pl.broken || pl.passThrough || pl.oneWay) continue;
    if (rectsOverlap(testSolidBox, pl)) return false;
  }
  const testHazardBox = {
    x: candX - 1,
    y: Math.max(0, player.y - 4),
    w: player.w + 2,
    h: player.h + 4,
  };
  for (const h of hazards || []) {
    if (!h || h.disabled) continue;
    if (rectsOverlap(testHazardBox, getForgivingHazardBox(h))) return false;
  }
  return true;
}

/**
 * Fixed-step player movement, coyote time, jump buffer, variable jump height,
 * apex air-control boost, safe ceiling corner correction, solid AABB resolution,
 * and moving-platform carry.
 */
export function stepPlayerPhysics(player, input, platforms, dt, onJump, onLand, hazards = []) {
  const wasGrounded = player.grounded;

  // Carry player with platform stood on during previous step
  if (player.standingPlatform && !player.standingPlatform.broken) {
    player.x += player.standingPlatform.dx || 0;
    player.y += player.standingPlatform.dy || 0;
  }

  // Horizontal acceleration & friction (+12% air steering boost near jump apex)
  const mods = player.modifiers;
  const rawMoveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const moveDir = mods?.controlsReversed ? -rawMoveDir : rawMoveDir;
  const nearApex = !player.grounded && Math.abs(player.vy) <= PHYSICS.APEX_VY_THRESHOLD;
  const airMult = nearApex && moveDir !== 0 && player.vx * moveDir <= 0
    ? PHYSICS.APEX_AIR_ACCEL_BOOST
    : 1;
  const accel = player.grounded
    ? PHYSICS.MOVE_ACCEL_GROUND
    : PHYSICS.MOVE_ACCEL_AIR * airMult;
  const decel = player.grounded
    ? PHYSICS.MOVE_DECEL_GROUND
    : PHYSICS.MOVE_DECEL_AIR;

  if (moveDir !== 0) {
    player.facing = moveDir;
    player.vx += moveDir * accel * dt;
    if (Math.abs(player.vx) > PHYSICS.MAX_RUN_SPEED) {
      player.vx = moveDir * PHYSICS.MAX_RUN_SPEED;
    }
  } else {
    const drop = decel * dt;
    if (Math.abs(player.vx) <= drop) {
      player.vx = 0;
    } else {
      player.vx -= Math.sign(player.vx) * drop;
    }
  }

  // Frame-accurate Coyote time (6 frames) & Jump buffer (7 frames)
  if (player.grounded) {
    player.coyoteFrames = PHYSICS.COYOTE_FRAMES;
  } else {
    const curFrames = typeof player.coyoteFrames === 'number' ? player.coyoteFrames : Math.round((player.coyoteTimer || 0) / Math.max(dt, 1 / 120));
    player.coyoteFrames = Math.max(0, curFrames - 1);
  }
  player.coyoteTimer = player.coyoteFrames * dt;

  if (input.jumpJustPressed) {
    player.jumpBufferFrames = PHYSICS.JUMP_BUFFER_FRAMES;
  } else {
    const curBuf = typeof player.jumpBufferFrames === 'number' ? player.jumpBufferFrames : Math.round((player.jumpBufferTimer || 0) / Math.max(dt, 1 / 120));
    player.jumpBufferFrames = Math.max(0, curBuf - 1);
  }
  player.jumpBufferTimer = player.jumpBufferFrames * dt;

  // Execute buffered / coyote jump
  if (player.jumpBufferFrames > 0 && player.coyoteFrames > 0) {
    player.vy = PHYSICS.JUMP_VELOCITY;
    player.grounded = false;
    player.standingPlatform = null;
    player.coyoteFrames = 0;
    player.jumpBufferFrames = 0;
    player.coyoteTimer = 0;
    player.jumpBufferTimer = 0;
    if (typeof onJump === 'function') onJump();
  }

  // Variable jump height: short tap cuts upward velocity cleanly (0.5x)
  if (input.jumpJustReleased && player.vy < 0) {
    player.vy *= PHYSICS.JUMP_CUT_MULTIPLIER;
  }

  // Gravity
  const gravScale =
    mods && Number.isFinite(mods.gravityScale)
      ? Math.max(0.5, Math.min(2.0, mods.gravityScale))
      : 1;
  player.vy = Math.min(
    PHYSICS.MAX_FALL_SPEED,
    player.vy + PHYSICS.GRAVITY * gravScale * dt
  );

  // Axis-separated AABB resolution: X then Y
  player.x += player.vx * dt;
  if (player.x < 0) {
    player.x = 0;
    player.vx = 0;
  } else if (player.x + player.w > LOGICAL_WIDTH) {
    player.x = LOGICAL_WIDTH - player.w;
    player.vx = 0;
  }

  for (const p of platforms) {
    if (p.broken || p.passThrough) continue;
    if (!rectsOverlap(player, p)) continue;

    if (player.vx > 0) {
      player.x = p.x - player.w;
      player.vx = 0;
    } else if (player.vx < 0) {
      player.x = p.x + p.w;
      player.vx = 0;
    }
  }

  const prevVy = player.vy;
  player.y += player.vy * dt;
  player.grounded = false;
  player.standingPlatform = null;

  for (const p of platforms) {
    if (p.broken) continue;

    if (p.oneWay) {
      const prevBottom = player.y + player.h - player.vy * dt;
      if (
        player.vy >= 0 &&
        prevBottom <= p.y + 4 &&
        rectsOverlap(player, p)
      ) {
        player.y = p.y - player.h;
        player.vy = 0;
        player.grounded = true;
        player.standingPlatform = p;
      }
      continue;
    }

    if (!rectsOverlap(player, p)) continue;

    if (player.vy > 0) {
      player.y = p.y - player.h;
      player.vy = 0;
      player.grounded = true;
      player.standingPlatform = p;
    } else if (player.vy < 0) {
      const maxNudge = PHYSICS.CORNER_CORRECTION_PX;
      const leftOverlap = player.x + player.w - p.x;
      const rightOverlap = p.x + p.w - player.x;
      let nudged = false;

      if (leftOverlap > 0 && leftOverlap <= maxNudge) {
        const candX = p.x - player.w;
        if (isCeilingCornerNudgeSafe(player, candX, p, platforms, hazards)) {
          player.x = candX;
          nudged = true;
        }
      } else if (rightOverlap > 0 && rightOverlap <= maxNudge) {
        const candX = p.x + p.w;
        if (isCeilingCornerNudgeSafe(player, candX, p, platforms, hazards)) {
          player.x = candX;
          nudged = true;
        }
      }

      if (!nudged) {
        player.y = p.y + p.h;
        player.vy = 0;
      }
    }
  }

  if (!wasGrounded && player.grounded && prevVy > 140) {
    if (typeof onLand === 'function') onLand(prevVy);
  }

  // Pitfall check (slightly below stage)
  return {
    fellOut: player.y > LOGICAL_HEIGHT + 28,
  };
}

/**
 * Checks if player collides with any active hazard (using forgiving hitboxes)
 * and computes normalized proximity [0..1] for panic eye animation.
 */
export function evaluateHazards(player, hazards) {
  const playerCx = player.x + player.w * 0.5;
  const playerCy = player.y + player.h * 0.5;
  let nearestDist = Infinity;

  for (const h of hazards) {
    if (h.disabled) continue;
    const box = getForgivingHazardBox(h);
    if (rectsOverlap(player, box)) {
      return { hitHazard: h, panicFactor: 1 };
    }

    const hCx = h.x + h.w * 0.5;
    const hCy = h.y + h.h * 0.5;
    const dx = Math.max(0, Math.abs(playerCx - hCx) - (player.w + h.w) * 0.5);
    const dy = Math.max(0, Math.abs(playerCy - hCy) - (player.h + h.h) * 0.5);
    const d = Math.hypot(dx, dy);
    if (d < nearestDist) nearestDist = d;
  }

  const panicFactor = nearestDist < 54 ? 1 - nearestDist / 54 : 0;
  return { hitHazard: null, panicFactor };
}

/**
 * Checks entity collision hooks (e.g., trampolines / breakable tiles / triggers).
 */
export function evaluateEntityHooks(player, entities, api) {
  for (const ent of entities) {
    if (ent.disabled) continue;
    if (!rectsOverlap(player, ent)) continue;

    if (ent.type === 'trampoline' && player.vy >= 0) {
      player.vy = -(ent.bounceSpeed || 860);
      player.grounded = false;
      player.standingPlatform = null;
      if (typeof ent.onBounce === 'function') ent.onBounce(api);
    } else if (ent.type === 'trigger') {
      if (ent.once && ent.triggered) continue;
      ent.triggered = true;
      if (typeof ent.onEnter === 'function') ent.onEnter(api);
    }
  }
}
