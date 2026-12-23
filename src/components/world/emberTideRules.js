// Ember & Tide: a two-hero co-op platformer. Pure rules so levels can be verified in tests.
//
// Map legend
//   #  stone          L  lava (hurts Tide)      W  water (hurts Ember)     G  sludge (hurts both)
//   E  Ember start    T  Tide start             e  Ember's door            t  Tide's door
//   f  ember gem      w  tide gem               a/b  pressure plate        A/B  gate opened by that plate
export const TILE = 22;
export const HERO_W = 14;
export const HERO_H = 18;
const SPEED = 2.2;
const GRAVITY = 0.45;
const JUMP = 8.5;
const MAX_FALL = 9;
const SOLID = new Set(['#', 'L', 'W', 'G']);

export const HEROES = {
  ember: { name: 'Ember', element: 'fire', bane: new Set(['W', 'G']), color: '#ff8a2a' },
  tide: { name: 'Tide', element: 'water', bane: new Set(['L', 'G']), color: '#3aa0ff' },
};
export const HERO_IDS = ['ember', 'tide'];

export const LEVELS = [
  {
    name: 'Warm Up',
    hint: 'Ember can walk on lava and Tide can wade through water, but sludge hurts both of you.',
    map: [
      '##########################',
      '#........................#',
      '#........................#',
      '#..e..................t..#',
      '#######............#######',
      '#........................#',
      '#.........f....w.........#',
      '#.....######..######.....#',
      '#........................#',
      '#........................#',
      '#..####............####..#',
      '#........................#',
      '#..E.......f..w.......T..#',
      '#####LLLL###GG###WWWW#####',
      '##########################',
    ],
  },
  {
    name: 'Hold the Gate',
    hint: 'A pressure plate opens the gate of the same color, but only while someone stands on it.',
    map: [
      '##########################',
      '#...A..............B.....#',
      '#...A..............B.....#',
      '#b.eA...a..........B..t..#',
      '###########....###########',
      '#........................#',
      '#........................#',
      '#.........######.........#',
      '#........................#',
      '#........................#',
      '#...####..........####...#',
      '#........................#',
      '#.T.......w....f.......E.#',
      '####WWWW##########LLLL####',
      '##########################',
    ],
  },
  {
    name: 'Crossing Streams',
    hint: 'Each climb is sealed. Open the way for your partner, then swap sides along the top bridge.',
    map: [
      '##########################',
      '#........................#',
      '#........................#',
      '#........w......f........#',
      '#.t....b...............e.#',
      '####AA##LL##GG##WW##BB####',
      '#........................#',
      '#........................#',
      '#..####............####..#',
      '#........................#',
      '#........................#',
      '#.....###........###.....#',
      '#.E....b..........a....T.#',
      '##########GGGGGG##########',
      '##########################',
    ],
  },
];

const spawnAt = (c, r) => ({ x: c * TILE + (TILE - HERO_W) / 2, y: r * TILE + TILE - HERO_H, vy: 0, grounded: false });

export function parseLevel(map) {
  const tiles = map.map(row => row.split(''));
  const level = { rows: tiles.length, cols: tiles[0].length, tiles, spawn: {}, doors: {}, gems: [], plates: [], gates: [] };
  tiles.forEach((row, r) => row.forEach((ch, c) => {
    if (ch === 'E' || ch === 'T') { level.spawn[ch === 'E' ? 'ember' : 'tide'] = spawnAt(c, r); row[c] = '.'; }
    else if (ch === 'e' || ch === 't') { level.doors[ch === 'e' ? 'ember' : 'tide'] = { c, r }; row[c] = '.'; }
    else if (ch === 'f' || ch === 'w') { level.gems.push({ id: `${c},${r}`, c, r, hero: ch === 'f' ? 'ember' : 'tide' }); row[c] = '.'; }
    else if (ch === 'a' || ch === 'b') { level.plates.push({ c, r, gate: ch.toUpperCase() }); row[c] = '.'; }
    else if (ch === 'A' || ch === 'B') level.gates.push({ c, r, id: ch });
  }));
  return level;
}

const overlaps = (hero, c, r, inset = 0) =>
  hero.x < (c + 1) * TILE - inset && hero.x + HERO_W > c * TILE + inset &&
  hero.y < (r + 1) * TILE - inset && hero.y + HERO_H > r * TILE + inset;

/** Gates are open while any hero stands on a matching plate, or while a hero is inside the gate (so it never closes on them). */
export function openGates(level, heroes) {
  const open = new Set();
  const list = Object.values(heroes).filter(Boolean);
  level.plates.forEach(plate => { if (list.some(hero => overlaps(hero, plate.c, plate.r, 2))) open.add(plate.gate); });
  level.gates.forEach(gate => { if (list.some(hero => overlaps(hero, gate.c, gate.r, 1))) open.add(gate.id); });
  return open;
}

export function isSolid(level, c, r, open) {
  if (c < 0 || r < 0 || c >= level.cols || r >= level.rows) return true;
  const tile = level.tiles[r][c];
  if (SOLID.has(tile)) return true;
  if (tile === 'A' || tile === 'B') return !open.has(tile);
  return false;
}

const span = (start, size) => [Math.floor(start / TILE), Math.floor((start + size - 0.001) / TILE)];

/** Advances one hero by one 60 Hz frame. Returns a new hero object. */
export function stepHero(hero, input, level, open) {
  let { x, y, vy } = hero;
  const vx = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * SPEED;
  if (input.jump && hero.grounded) vy = -JUMP;
  vy = Math.min(MAX_FALL, vy + GRAVITY);

  if (vx) {
    x += vx;
    const [r0, r1] = span(y, HERO_H);
    const [c0, c1] = span(x, HERO_W);
    const column = vx > 0 ? c1 : c0;
    for (let r = r0; r <= r1; r++) {
      if (isSolid(level, column, r, open)) { x = vx > 0 ? column * TILE - HERO_W : (column + 1) * TILE; break; }
    }
  }

  let grounded = false;
  y += vy;
  const [c0, c1] = span(x, HERO_W);
  const [r0, r1] = span(y, HERO_H);
  const row = vy > 0 ? r1 : r0;
  for (let c = c0; c <= c1; c++) {
    if (isSolid(level, c, row, open)) {
      if (vy > 0) { y = row * TILE - HERO_H; grounded = true; } else y = (row + 1) * TILE;
      vy = 0;
      break;
    }
  }
  return { x, y, vy, grounded };
}

/** The tile under the middle of a standing hero's feet, so brushing the edge of a pool is forgiven. */
export function groundTile(level, hero) {
  if (!hero.grounded) return null;
  const c = Math.floor((hero.x + HERO_W / 2) / TILE);
  const r = Math.round((hero.y + HERO_H) / TILE);
  return level.tiles[r]?.[c] ?? null;
}

export const isHurt = (id, level, hero) => HEROES[id].bane.has(groundTile(level, hero));

export const atDoor = (level, id, hero) => {
  const door = level.doors[id];
  const cx = hero.x + HERO_W / 2, cy = hero.y + HERO_H / 2;
  return Math.floor(cx / TILE) === door.c && Math.floor(cy / TILE) === door.r;
};

export const touchesGem = (hero, gem) => overlaps(hero, gem.c, gem.r, 3);

export function createState(level) {
  return { heroes: { ember: { ...level.spawn.ember }, tide: { ...level.spawn.tide } }, collected: new Set(), status: 'playing', fallen: null, frame: 0 };
}

/** Advances the whole level by one frame. `inputs` is `{ ember: {left,right,jump}, tide: {...} }`. */
export function stepWorld(state, inputs, level) {
  if (state.status !== 'playing') return state;
  const open = openGates(level, state.heroes);
  const heroes = {};
  HERO_IDS.forEach(id => { heroes[id] = stepHero(state.heroes[id], inputs[id] || {}, level, open); });
  const collected = new Set(state.collected);
  level.gems.forEach(gem => { if (!collected.has(gem.id) && touchesGem(heroes[gem.hero], gem)) collected.add(gem.id); });
  const fallen = HERO_IDS.find(id => isHurt(id, level, heroes[id])) || null;
  const won = !fallen && HERO_IDS.every(id => atDoor(level, id, heroes[id]));
  return { heroes, collected, status: fallen ? 'fallen' : won ? 'won' : 'playing', fallen, frame: state.frame + 1 };
}
