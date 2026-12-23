import { LEVELS, HERO_IDS, TILE, HERO_H, parseLevel, stepHero, stepWorld, createState, openGates, isHurt, atDoor, touchesGem } from './emberTideRules';

const MOVES = [{}, { left: true }, { right: true }, { jump: true }, { left: true, jump: true }, { right: true, jump: true }];
const key = hero => `${Math.round(hero.x * 4)},${Math.round(hero.y * 4)},${Math.round(hero.vy * 4)},${hero.grounded ? 1 : 0}`;

/** Explores every place a hero can reach with the real physics, never stepping on its bane. */
function explore(level, id, open) {
  const start = { ...level.spawn[id] };
  const seen = new Set([key(start)]);
  const queue = [start];
  const result = { door: false, gems: new Set(), plates: new Set() };
  while (queue.length) {
    const hero = queue.pop();
    if (atDoor(level, id, hero)) result.door = true;
    level.gems.forEach(gem => { if (gem.hero === id && touchesGem(hero, gem)) result.gems.add(gem.id); });
    level.plates.forEach(plate => { if (openGates({ ...level, gates: [], plates: [plate] }, { hero }).size) result.plates.add(plate.gate); });
    for (const move of MOVES) {
      if (move.jump && !hero.grounded) continue;
      const next = stepHero(hero, move, level, open);
      if (isHurt(id, level, next)) continue;
      const k = key(next);
      if (!seen.has(k)) { seen.add(k); queue.push(next); }
    }
  }
  return result;
}

test('every level map is rectangular and has both heroes and doors', () => {
  LEVELS.forEach(({ map }) => {
    expect(new Set(map.map(row => row.length)).size).toBe(1);
    const level = parseLevel(map);
    HERO_IDS.forEach(id => { expect(level.spawn[id]).toBeDefined(); expect(level.doors[id]).toBeDefined(); });
  });
});

test.each(LEVELS.map((level, index) => [index + 1, level]))('level %i: each hero can reach its door and all of its gems', (_, { map }) => {
  const level = parseLevel(map);
  const allOpen = new Set(level.gates.map(gate => gate.id));
  HERO_IDS.forEach(id => {
    const reach = explore(level, id, allOpen);
    expect(reach.door).toBe(true);
    expect([...reach.gems].sort()).toEqual(level.gems.filter(gem => gem.hero === id).map(gem => gem.id).sort());
  });
});

test('gated levels cannot be finished alone, and each plate is reachable by the hero who must hold it', () => {
  [1, 2].forEach(index => {
    const level = parseLevel(LEVELS[index].map);
    const closed = new Set();
    expect(explore(level, 'ember', closed).door).toBe(false);
    expect(explore(level, 'tide', closed).door).toBe(false);
    // Tide holds plate "a" from where it starts; Ember can reach a "b" plate once gate A is open.
    expect(explore(level, 'tide', closed).plates.has('A')).toBe(true);
    expect(explore(level, 'ember', new Set(['A'])).plates.has('B')).toBe(true);
  });
});

test('ember is hurt by water, tide by lava, and both by sludge', () => {
  const level = parseLevel(['#####', '#...#', '#LWG#']);
  const standing = c => ({ x: c * TILE + 4, y: 2 * TILE - HERO_H, vy: 0, grounded: true });
  expect(isHurt('ember', level, standing(1))).toBe(false);
  expect(isHurt('tide', level, standing(1))).toBe(true);
  expect(isHurt('ember', level, standing(2))).toBe(true);
  expect(isHurt('tide', level, standing(2))).toBe(false);
  expect(isHurt('ember', level, standing(3))).toBe(true);
  expect(isHurt('tide', level, standing(3))).toBe(true);
});

test('a gate only opens while a hero holds its plate', () => {
  const level = parseLevel(['#######', '#a..A.#', '#######']);
  const onPlate = { x: TILE + 4, y: 2 * TILE - HERO_H, vy: 0, grounded: true };
  const away = { x: 2 * TILE + 4, y: 2 * TILE - HERO_H, vy: 0, grounded: true };
  expect(openGates(level, { ember: onPlate }).has('A')).toBe(true);
  expect(openGates(level, { ember: away }).has('A')).toBe(false);
  const walked = Array.from({ length: 30 }).reduce(hero => stepHero(hero, { right: true }, level, new Set()), away);
  expect(walked.x + 14).toBeLessThanOrEqual(4 * TILE);
});

test('the world reports a fall and a win', () => {
  const level = parseLevel(LEVELS[0].map);
  let state = createState(level);
  for (let i = 0; i < 40; i++) state = stepWorld(state, { ember: { right: true } }, level);
  expect(state.status).toBe('playing');
  const doorHero = id => ({ x: level.doors[id].c * TILE + 4, y: level.doors[id].r * TILE + TILE - HERO_H, vy: 0, grounded: true });
  const won = stepWorld({ ...state, heroes: { ember: doorHero('ember'), tide: doorHero('tide') } }, {}, level);
  expect(won.status).toBe('won');
  const water = { x: 18 * TILE + 4, y: 13 * TILE - HERO_H, vy: 0, grounded: true };
  const fallen = stepWorld({ ...state, heroes: { ember: water, tide: doorHero('tide') } }, {}, level);
  expect(fallen.status).toBe('fallen');
  expect(fallen.fallen).toBe('ember');
});
