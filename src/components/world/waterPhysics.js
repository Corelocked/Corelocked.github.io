export const POND_FLOOR_Y = -0.5;
export const WATER_SURFACE_Y = -0.07;
export const BRIDGE_DECK_Y = 0.12;
export const POND_X = -27;
export const POND_Z = 6;

export function inPondArea(x, z) {
  const dx = Math.abs(Math.round(x) - POND_X), dz = Math.abs(Math.round(z) - POND_Z);
  return dx <= 3 && dz <= 4 && dx + dz <= 6;
}

export function onPondBridge(x, z) {
  return Math.abs(x - POND_X) <= 1.35 && Math.abs(z - POND_Z) <= 5.5;
}

export function canCrossPondBank(state, x, z) {
  return !state.inWater || state.y >= WATER_SURFACE_Y - 0.14 || inPondArea(x, z);
}

export function createPlayerWaterState() {
  return {
    y: 0,
    vy: 0,
    inWater: false,
    onGround: true,
    bobPhase: 0,
  };
}

export function getMoveSpeedMultiplier(waterState) {
  return waterState.inWater ? 0.58 : 1.0;
}

export function stepPlayerVerticalPhysics(
  state,
  dt,
  { x, z, swimHeld = false, jumpTriggered = false, nearBank = false }
) {
  const wasInWater = state.inWater;
  const overBridge = onPondBridge(x, z);
  const overPond = inPondArea(x, z);

  // Stay on bridge deck if walking above it; drop into pond water otherwise.
  const onBridgeTop = overBridge && state.y >= -0.08;
  const floorY = onBridgeTop ? BRIDGE_DECK_Y : (overPond ? POND_FLOOR_Y : 0);
  const submerged = overPond && !onBridgeTop && state.y < WATER_SURFACE_Y + 0.2;

  state.inWater = submerged;
  let splashed = false;

  if (submerged) {
    if (!wasInWater) {
      splashed = true;
      state.vy = Math.max(state.vy * 0.35, -1.8);
    }
    state.bobPhase += dt * 2.8;

    // Viscous water damping + Minecraft swim-up / gentle sink
    state.vy *= Math.exp(-5.0 * dt);
    if (swimHeld || jumpTriggered) {
      state.vy = jumpTriggered ? Math.max(state.vy, 3.0) : Math.min(2.9, state.vy + 12.0 * dt);
      // Classic Minecraft bank hop when swimming up at the shoreline!
      if (nearBank && state.y >= WATER_SURFACE_Y - 0.18) {
        state.vy = 4.35;
      }
    } else {
      state.vy -= 3.1 * dt;
    }

    state.y += state.vy * dt;
    if (state.y <= POND_FLOOR_Y) {
      state.y = POND_FLOOR_Y;
      if (state.vy < 0) state.vy = 0;
      state.onGround = true;
    } else {
      state.onGround = false;
    }

    // Gentle surface buoyancy cap when swimming without exiting bank
    if (!nearBank && swimHeld && state.y > WATER_SURFACE_Y + 0.04 && state.vy > 0 && state.vy < 3.5) {
      state.y = WATER_SURFACE_Y + 0.04;
      state.vy = 0;
    }
  } else {
    state.bobPhase = 0;
    // Smoothly step onto low 0.12 bridge deck from ground
    if (floorY > state.y && floorY - state.y <= 0.18 && state.vy <= 0) {
      state.y = floorY;
      state.vy = 0;
      state.onGround = true;
    }

    if (jumpTriggered && state.onGround) {
      state.vy = 5.15;
      state.onGround = false;
    }

    if (state.y > floorY || state.vy !== 0) {
      state.vy -= 13.4 * dt;
      state.y += state.vy * dt;
      if (state.y <= floorY) {
        state.y = floorY;
        state.vy = 0;
        state.onGround = true;
      } else {
        state.onGround = false;
      }
    } else {
      state.y = floorY;
      state.onGround = true;
    }
  }

  const bobOffset = state.inWater ? Math.sin(state.bobPhase) * 0.022 : 0;
  return {
    y: state.y,
    cameraOffsetY: state.y + bobOffset,
    inWater: state.inWater,
    splashed,
  };
}
