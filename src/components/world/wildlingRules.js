// Wildling Trail: a short creature-taming RPG with original creatures. Pure rules, randomness injected for tests.

export const TYPES = {
  flame: { name: 'Flame', color: '#f06d22', beats: 'leaf' },
  leaf: { name: 'Leaf', color: '#4fae3a', beats: 'tide' },
  tide: { name: 'Tide', color: '#2f8ddc', beats: 'flame' },
  plain: { name: 'Plain', color: '#8d8a80', beats: null },
};

export const MOVES = {
  tackle: { name: 'Tackle', type: 'plain', power: 9 },
  pebbleToss: { name: 'Pebble Toss', type: 'plain', power: 10 },
  emberSnap: { name: 'Ember Snap', type: 'flame', power: 12 },
  vineLash: { name: 'Vine Lash', type: 'leaf', power: 12 },
  splashJet: { name: 'Splash Jet', type: 'tide', power: 12 },
};

// Each sprite is an 8x8 pixel map: a = main color, b = accent, k = eyes/outline, w = white, . = empty.
export const SPECIES = {
  cindercub: { name: 'Cindercub', type: 'flame', hp: 22, atk: 11, def: 8, spd: 11, moves: ['tackle', 'emberSnap'], colors: { a: '#f07a2a', b: '#ffd24a' },
    sprite: ['..b..b..', '.abaaba.', '.aaaaaa.', '.akaaka.', '.aawwaa.', '..aaaa.b', '.aa..aab', '.a....a.'] },
  sproutle: { name: 'Sproutle', type: 'leaf', hp: 25, atk: 9, def: 10, spd: 8, moves: ['tackle', 'vineLash'], colors: { a: '#6cc04a', b: '#2f7d2b' },
    sprite: ['...bb...', '..bbbb..', '...b....', '..aaaa..', '.aaaaaa.', '.akaaka.', '.aaaaaa.', '..a..a..'] },
  driplet: { name: 'Driplet', type: 'tide', hp: 23, atk: 10, def: 9, spd: 10, moves: ['tackle', 'splashJet'], colors: { a: '#4aa8f0', b: '#bde6ff' },
    sprite: ['...a....', '..aaa...', '.aaaaa..', '.akaka..', 'aaaaaaa.', 'aabaaaa.', '.aaaaa..', '..a.a...'] },
  flickerbat: { name: 'Flickerbat', type: 'flame', hp: 18, atk: 10, def: 7, spd: 13, moves: ['tackle', 'emberSnap'], colors: { a: '#c8452a', b: '#ff9a3c' },
    sprite: ['b......b', 'bb.aa.bb', 'bbaaaabb', '.bakkab.', '..awwa..', '..aaaa..', '..a..a..', '........'] },
  mossmole: { name: 'Mossmole', type: 'leaf', hp: 24, atk: 9, def: 11, spd: 6, moves: ['pebbleToss', 'vineLash'], colors: { a: '#8a6a4a', b: '#5bb043' },
    sprite: ['..bbbb..', '.bbbbbb.', '.aaaaaa.', 'aakaakaa', 'aaawwaaa', '.aaaaaa.', '.w.aa.w.', '........'] },
  puddlepup: { name: 'Puddlepup', type: 'tide', hp: 21, atk: 10, def: 8, spd: 10, moves: ['tackle', 'splashJet'], colors: { a: '#3c7fd0', b: '#9fd4ff' },
    sprite: ['a.....a.', 'aa...aa.', 'aaaaaaa.', 'akaaaka.', 'aaabaaa.', '.aaaaa.b', '.a.a.abb', '........'] },
  pebblet: { name: 'Pebblet', type: 'plain', hp: 20, atk: 8, def: 12, spd: 5, moves: ['tackle', 'pebbleToss'], colors: { a: '#9a958a', b: '#c9c4b8' },
    sprite: ['........', '..aaaa..', '.abaaba.', 'aaaaaaaa', 'akaaakaa', 'aaaaaaaa', '.abaaab.', '..aaaa..'] },
  thornback: { name: 'Thornback', type: 'leaf', hp: 27, atk: 11, def: 11, spd: 8, moves: ['pebbleToss', 'vineLash'], colors: { a: '#7b5a3a', b: '#3f9a3a' },
    sprite: ['b.b.b.b.', 'bbbbbbb.', 'baaaaab.', 'aakaakab', 'aaaaaaab', '.awwaaa.', '.a..a.a.', '........'] },
  tidalisk: { name: 'Tidalisk', type: 'tide', hp: 25, atk: 12, def: 9, spd: 11, moves: ['tackle', 'splashJet'], colors: { a: '#2a6bb8', b: '#7fd0ff' },
    sprite: ['..aaa...', '.akaka..', '.aaaaa..', '..bab...', '...aa...', '..aa....', '.aa..aa.', '..aaaa..'] },
};

export const STARTERS = ['cindercub', 'sproutle', 'driplet'];
const WILD = ['flickerbat', 'mossmole', 'puddlepup'];
export const MAX_TEAM = 3;
export const MAX_LEVEL = 12;
export const SNARES = 5;
const FOE_POWER = 0.8; // foes hit a little softer so a run is winnable without perfect play

/** The trail: four wild encounters (with a campfire rest), then the warden's team of one of each type. */
export const TRAIL = [
  { kind: 'wild', species: ['pebblet'], level: 3 },
  { kind: 'wild', species: WILD, level: 3 },
  { kind: 'wild', species: WILD, level: 4, campfire: true },
  { kind: 'wild', species: WILD, level: 5 },
  { kind: 'warden', name: 'Warden Sol', team: [['flickerbat', 5], ['thornback', 5], ['tidalisk', 6]] },
];

let uid = 0;
export function createCreature(species, level) {
  const creature = { uid: `w${++uid}`, species, level };
  return { ...creature, hp: stats(creature).maxHp };
}

export function stats({ species, level }) {
  const base = SPECIES[species];
  return { maxHp: base.hp + level * 4, atk: base.atk + level * 2, def: base.def + level * 2, spd: base.spd + level };
}

export function typeMultiplier(moveType, defenderType) {
  if (TYPES[moveType].beats === defenderType) return 1.5;
  if (TYPES[defenderType].beats === moveType) return 0.6;
  return 1;
}

export function damage(attacker, defender, moveId, rng = Math.random, scale = 1) {
  const move = MOVES[moveId];
  const a = stats(attacker), d = stats(defender);
  const sameType = SPECIES[attacker.species].type === move.type ? 1.2 : 1;
  const roll = 0.85 + rng() * 0.15;
  return Math.max(1, Math.round(move.power * (a.atk / d.def) * 0.9 * typeMultiplier(move.type, SPECIES[defender.species].type) * sameType * roll * scale));
}

/** A healthy creature is hard to catch; a weakened one is easy. */
export const catchChance = creature => 0.15 + 0.75 * (1 - creature.hp / stats(creature).maxHp);

export function encounterFoes(stage, rng = Math.random) {
  const step = TRAIL[stage];
  if (step.kind === 'warden') return step.team.map(([species, level]) => createCreature(species, level));
  return [createCreature(step.species[Math.floor(rng() * step.species.length)], step.level)];
}

export function newRun(starter) {
  const foes = encounterFoes(0);
  return { stage: 0, team: [createCreature(starter, 5)], active: 0, snares: SNARES, caught: 0, foes, log: [`A wild ${name(foes[0])} appeared!`], phase: 'battle' };
}

function name(creature) { return SPECIES[creature.species].name; }
const effectNote = (moveId, defender) => {
  const multiplier = typeMultiplier(MOVES[moveId].type, SPECIES[defender.species].type);
  return multiplier > 1 ? ' It’s super effective!' : multiplier < 1 ? ' It’s not very effective.' : '';
};

/** The foe picks the move that hurts most, with a little randomness. */
export function foeMove(foe, target, rng = Math.random) {
  const moves = SPECIES[foe.species].moves;
  if (rng() < 0.25) return moves[Math.floor(rng() * moves.length)];
  return [...moves].sort((x, y) => damage(foe, target, y, () => 0.5) - damage(foe, target, x, () => 0.5))[0];
}

function hit(run, side, moveId, rng, log) {
  const attacker = side === 'player' ? run.team[run.active] : run.foes[0];
  const defender = side === 'player' ? run.foes[0] : run.team[run.active];
  const amount = damage(attacker, defender, moveId, rng, side === 'foe' ? FOE_POWER : 1);
  defender.hp = Math.max(0, defender.hp - amount);
  log.push(`${side === 'foe' ? 'Foe ' : ''}${name(attacker)} used ${MOVES[moveId].name}.${effectNote(moveId, defender)}`);
  if (!defender.hp) log.push(`${side === 'player' ? 'Foe ' : ''}${name(defender)} fainted!`);
}

const cloneRun = run => ({ ...run, team: run.team.map(c => ({ ...c })), foes: run.foes.map(c => ({ ...c })) });
const healthy = run => run.team.some(c => c.hp > 0);

function foeTurn(run, rng, log) {
  if (!run.foes[0]?.hp) return;
  hit(run, 'foe', foeMove(run.foes[0], run.team[run.active], rng), rng, log);
}

function settle(run, log) {
  if (!run.foes[0].hp) {
    run.foes.shift();
    // Experience is shared: every creature still standing gains a level.
    const growing = run.team.filter(c => c.hp && c.level < MAX_LEVEL);
    growing.forEach(c => { const before = stats(c).maxHp; c.level += 1; c.hp += stats(c).maxHp - before; });
    if (growing.length === 1) log.push(`${name(growing[0])} grew to level ${growing[0].level}!`);
    else if (growing.length) log.push('Your team grew stronger! Everyone still standing gained a level.');
    if (run.foes.length) { log.push(`${TRAIL[run.stage].name} sent out ${name(run.foes[0])}!`); }
    else return winEncounter(run, log);
  }
  if (!run.team[run.active].hp) {
    if (healthy(run)) { run.phase = 'switch'; log.push('Choose who goes next.'); }
    else { run.phase = 'defeat'; log.push('Your whole team is worn out. The trail ends here.'); }
  }
  return run;
}

function winEncounter(run, log) {
  const step = TRAIL[run.stage];
  run.stage += 1;
  if (run.stage >= TRAIL.length) { run.phase = 'cleared'; log.push(`You beat ${step.name}! The trail is yours.`); return run; }
  run.team.forEach(c => { c.hp = step.campfire ? stats(c).maxHp : Math.min(stats(c).maxHp, c.hp + Math.ceil(stats(c).maxHp * 0.5)); });
  log.push(step.campfire ? 'You rest at a campfire. Your team is fully healed.' : 'Your team catches its breath and recovers half its health.');
  run.phase = 'between';
  return run;
}

/** Applies one player action and the foe's reply. Actions: {type:'move', move}, {type:'catch'}, {type:'switch', index}, {type:'run'}, {type:'next'} */
export function act(previous, action, rng = Math.random) {
  const run = cloneRun(previous);
  const log = [];
  const wild = TRAIL[run.stage]?.kind === 'wild';

  if (action.type === 'next' && run.phase === 'between') {
    run.foes = encounterFoes(run.stage, rng);
    run.phase = 'battle';
    const step = TRAIL[run.stage];
    log.push(step.kind === 'warden' ? `${step.name} challenges you and sends out ${name(run.foes[0])}!` : `A wild ${name(run.foes[0])} appeared!`);
    if (!run.team[run.active].hp) run.active = run.team.findIndex(c => c.hp > 0);
    return { ...run, log };
  }

  if (action.type === 'switch' && (run.phase === 'battle' || run.phase === 'switch')) {
    const target = run.team[action.index];
    if (!target || !target.hp || action.index === run.active) return previous;
    const forced = run.phase === 'switch';
    run.active = action.index; run.phase = 'battle';
    log.push(`Go, ${name(target)}!`);
    if (!forced) { foeTurn(run, rng, log); settle(run, log); }
    return { ...run, log };
  }

  if (run.phase !== 'battle') return previous;

  if (action.type === 'run') {
    if (!wild) return previous;
    log.push('You slipped away safely.');
    run.stage += 1; run.phase = 'between';
    return { ...run, log };
  }

  if (action.type === 'catch') {
    if (!wild || !run.snares || run.team.length >= MAX_TEAM) return previous;
    run.snares -= 1;
    const foe = run.foes[0];
    if (rng() < catchChance(foe)) {
      run.team.push({ ...foe, uid: `c${++uid}` });
      run.caught += 1;
      log.push(`Gotcha! ${name(foe)} joined your team.`);
      run.foes = [];
      return { ...winEncounter(run, log), log };
    }
    log.push(`${name(foe)} broke free of the snare!`);
    foeTurn(run, rng, log);
    return { ...settle(run, log), log };
  }

  if (action.type === 'move') {
    const partner = run.team[run.active], foe = run.foes[0];
    const order = stats(partner).spd >= stats(foe).spd ? ['player', 'foe'] : ['foe', 'player'];
    for (const side of order) {
      if (!run.team[run.active].hp || !run.foes[0].hp) break;
      if (side === 'player') hit(run, 'player', action.move, rng, log); else foeTurn(run, rng, log);
    }
    return { ...settle(run, log), log };
  }
  return previous;
}
