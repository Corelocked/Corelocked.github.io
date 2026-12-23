import { SPECIES, MOVES, TRAIL, STARTERS, act, catchChance, createCreature, damage, newRun, stats, typeMultiplier } from './wildlingRules';

test('every creature has an 8x8 sprite with known colors and real moves', () => {
  Object.values(SPECIES).forEach(species => {
    expect(species.sprite).toHaveLength(8);
    species.sprite.forEach(row => { expect(row).toHaveLength(8); expect(row).toMatch(/^[abkw.]+$/); });
    species.moves.forEach(move => expect(MOVES[move]).toBeDefined());
  });
});

test('types form a triangle: flame > leaf > tide > flame', () => {
  expect(typeMultiplier('flame', 'leaf')).toBe(1.5);
  expect(typeMultiplier('leaf', 'tide')).toBe(1.5);
  expect(typeMultiplier('tide', 'flame')).toBe(1.5);
  expect(typeMultiplier('leaf', 'flame')).toBe(0.6);
  expect(typeMultiplier('plain', 'tide')).toBe(1);
  const cub = createCreature('cindercub', 5), sprout = createCreature('sproutle', 5);
  expect(damage(cub, sprout, 'emberSnap', () => 0.5)).toBeGreaterThan(damage(cub, sprout, 'tackle', () => 0.5));
});

test('weakened creatures are easier to catch', () => {
  const pup = createCreature('puddlepup', 4);
  expect(catchChance(pup)).toBeCloseTo(0.15);
  expect(catchChance({ ...pup, hp: 1 })).toBeGreaterThan(0.85);
});

test('a battle can be won, levels the partner up, and moves along the trail', () => {
  let run = newRun('cindercub');
  expect(run.log[0]).toMatch(/A wild Pebblet appeared/);
  let guard = 0;
  while (run.phase === 'battle' && guard++ < 50) run = act(run, { type: 'move', move: 'emberSnap' }, () => 0.9);
  expect(run.phase).toBe('between');
  expect(run.stage).toBe(1);
  expect(run.team[0].level).toBe(6);
  run = act(run, { type: 'next' }, () => 0);
  expect(run.phase).toBe('battle');
  expect(run.log[0]).toMatch(/A wild Flickerbat appeared/);
});

test('catching adds the creature to the team, spends a snare, and ends the encounter', () => {
  const run = newRun('driplet');
  const caught = act(run, { type: 'catch' }, () => 0);
  expect(caught.team).toHaveLength(2);
  expect(caught.team[1].species).toBe('pebblet');
  expect(caught.snares).toBe(run.snares - 1);
  expect(caught.caught).toBe(1);
  expect(caught.phase).toBe('between');
  const missed = act(run, { type: 'catch' }, () => 0.99);
  expect(missed.team).toHaveLength(1);
  expect(missed.log[0]).toMatch(/broke free/);
});

test('a fainted partner forces a switch, and losing everyone ends the run', () => {
  const run = newRun('sproutle');
  run.team.push(createCreature('driplet', 5));
  run.team[0].hp = 1;
  run.foes[0] = { ...createCreature('flickerbat', 9) };
  const forced = act(run, { type: 'move', move: 'tackle' }, () => 0.9);
  expect(forced.phase).toBe('switch');
  const swapped = act(forced, { type: 'switch', index: 1 });
  expect(swapped.active).toBe(1);
  expect(swapped.phase).toBe('battle');
  const doomed = { ...swapped, team: swapped.team.map((c, i) => i === 1 ? { ...c, hp: 1 } : c) };
  expect(act(doomed, { type: 'move', move: 'tackle' }, () => 0.9).phase).toBe('defeat');
});

test('the warden fights with three creatures and beating them clears the trail', () => {
  let run = { ...newRun('driplet'), stage: TRAIL.length - 1, phase: 'between' };
  run.team[0] = { ...run.team[0], level: 12, hp: stats({ species: 'driplet', level: 12 }).maxHp * 10 };
  run = act(run, { type: 'next' });
  expect(run.foes).toHaveLength(3);
  expect(act(run, { type: 'run' })).toBe(run);
  expect(act(run, { type: 'catch' })).toBe(run);
  let guard = 0;
  while (run.phase === 'battle' && guard++ < 80) run = act(run, { type: 'move', move: 'splashJet' }, () => 0.99);
  expect(run.phase).toBe('cleared');
});

test('starters are all different types', () => {
  expect(new Set(STARTERS.map(id => SPECIES[id].type)).size).toBe(3);
});
