import {
  BRIDGE_DECK_Y,
  POND_FLOOR_Y,
  WATER_SURFACE_Y,
  canCrossPondBank,
  createPlayerWaterState,
  getMoveSpeedMultiplier,
  inPondArea,
  stepPlayerVerticalPhysics,
} from './waterPhysics';

test('player walks smoothly across the bridge deck and drops into water with buoyancy off the bank', () => {
  const state = createPlayerWaterState();

  // Stepping onto the koi pond bridge keeps player elevated on the wooden planks
  const bridgeStep = stepPlayerVerticalPhysics(state, 0.03, { x: -27, z: 3 });
  expect(bridgeStep.inWater).toBe(false);
  expect(bridgeStep.y).toBeCloseTo(BRIDGE_DECK_Y, 3);
  expect(getMoveSpeedMultiplier(state)).toBe(1.0);

  // Walking into the open pond triggers a splash, water drag, and gentle sinking to the basin floor
  const firstWater = stepPlayerVerticalPhysics(state, 0.03, { x: -29, z: 6 });
  expect(firstWater.inWater).toBe(true);
  expect(firstWater.splashed).toBe(true);
  expect(getMoveSpeedMultiplier(state)).toBeLessThan(0.7);

  for (let i = 0; i < 140; i++) {
    stepPlayerVerticalPhysics(state, 0.03, { x: -29, z: 6 });
  }
  expect(state.y).toBeCloseTo(POND_FLOOR_Y, 2);

  // Holding Space swims upward toward the water surface and hops cleanly onto a nearby bank
  for (let i = 0; i < 30; i++) {
    stepPlayerVerticalPhysics(state, 0.03, { x: -29, z: 6, swimHeld: true });
  }
  expect(state.y).toBeGreaterThanOrEqual(WATER_SURFACE_Y - 0.05);

  stepPlayerVerticalPhysics(state, 0.03, { x: -24.2, z: 6, swimHeld: true, nearBank: true });
  expect(state.vy).toBeGreaterThan(3.5);
});

test('pond physics follows the stepped shore and requires the player to rise before climbing out', () => {
  const state = createPlayerWaterState();
  expect(inPondArea(-24.1, 9.45)).toBe(true);
  expect(inPondArea(-24.1, 9.55)).toBe(false);
  expect(inPondArea(-23.45, 6)).toBe(false);

  const pond = { x: -24, z: 6, nearBank: true };
  for (let i = 0; i < 60; i++) stepPlayerVerticalPhysics(state, 0.03, pond);
  expect(canCrossPondBank(state, -24.1, 6)).toBe(true);
  expect(canCrossPondBank(state, -23.45, 6)).toBe(false);

  for (let i = 0; i < 15; i++) stepPlayerVerticalPhysics(state, 0.03, { ...pond, swimHeld: true });
  expect(canCrossPondBank(state, -23.45, 6)).toBe(true);
  const dry = stepPlayerVerticalPhysics(state, 0.03, { x: -23.45, z: 6 });
  expect(dry.inWater).toBe(false);
  expect(dry.y).toBeGreaterThanOrEqual(0);
});
