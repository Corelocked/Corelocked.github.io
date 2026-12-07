import { createRoamer, stepRoamer } from './roamingEntities';

test('roaming characters and pets transition from idle to walking and stay within walkable terrain', () => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const isWalkable = (x, z) => Math.hypot(x, z) < 24 && !(Math.abs(x) < 2 && Math.abs(z) < 2);
  const actor = createRoamer({
    id: 'yuuki',
    kind: 'cat',
    x: 6,
    z: 6,
    roamRadius: 12,
    waypoints: [[8, -4], [-6, 8], [4, 12]],
    random: rand,
  });

  const startX = actor.x;
  const startZ = actor.z;
  for (let i = 0; i < 120; i++) {
    stepRoamer(actor, 0.05, {
      isWalkable,
      groundHeightAt: () => 0,
      playerPosition: { x: 20, z: 20 },
    });
    expect(isWalkable(actor.x, actor.z)).toBe(true);
  }

  expect(Math.hypot(actor.x - startX, actor.z - startZ)).toBeGreaterThan(0.5);
  expect(Math.abs(actor.tailYaw)).toBeLessThanOrEqual(0.4);
});
