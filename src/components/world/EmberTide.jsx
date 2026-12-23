import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getHighscore, setHighscore } from '../../utils/highscores';
import { HEROES, HERO_IDS, HERO_H, HERO_W, LEVELS, TILE, createState, openGates, parseLevel, stepWorld } from './emberTideRules';

const STEP_MS = 1000 / 60;
const KEYMAP = {
  KeyA: ['ember', 'left'], KeyD: ['ember', 'right'], KeyW: ['ember', 'jump'],
  ArrowLeft: ['tide', 'left'], ArrowRight: ['tide', 'right'], ArrowUp: ['tide', 'jump'],
};
const TILE_COLORS = { '#': ['#5b6162', '#7d8485'], L: ['#e85d10', '#ffb030'], W: ['#1f6fd6', '#6cc4ff'], G: ['#4c9a22', '#9be05a'] };
const GATE_COLORS = { A: '#f2c230', B: '#c07bff' };

function draw(ctx, level, state, frame) {
  const { cols, rows, tiles } = level;
  ctx.fillStyle = '#18202b';
  ctx.fillRect(0, 0, cols * TILE, rows * TILE);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let c = 0; c < cols; c++) ctx.fillRect(c * TILE, 0, 1, rows * TILE);
  for (let r = 0; r < rows; r++) ctx.fillRect(0, r * TILE, cols * TILE, 1);
  const open = openGates(level, state.heroes);

  tiles.forEach((row, r) => row.forEach((tile, c) => {
    const x = c * TILE, y = r * TILE;
    if (TILE_COLORS[tile]) {
      const [base, light] = TILE_COLORS[tile];
      ctx.fillStyle = base; ctx.fillRect(x, y, TILE, TILE);
      if (tile === '#') {
        ctx.fillStyle = light; ctx.fillRect(x, y, TILE, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x + 4, y + 9, 6, 4); ctx.fillRect(x + 13, y + 15, 5, 3);
      } else {
        const wave = Math.round(Math.sin((frame / 12) + c) * 2);
        ctx.fillStyle = light; ctx.fillRect(x, y + 2 + wave, TILE, 4);
        ctx.fillRect(x + ((frame / 3 + c * 7) % TILE), y + 10, 3, 3);
      }
    } else if (tile === 'A' || tile === 'B') {
      ctx.strokeStyle = GATE_COLORS[tile];
      if (open.has(tile)) { ctx.globalAlpha = 0.25; ctx.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3); ctx.globalAlpha = 1; }
      else {
        ctx.fillStyle = GATE_COLORS[tile]; ctx.globalAlpha = 0.85;
        for (let i = 2; i < TILE; i += 6) ctx.fillRect(x + i, y, 3, TILE);
        ctx.fillRect(x, y + TILE / 2 - 1, TILE, 3); ctx.globalAlpha = 1;
      }
    }
  }));

  level.plates.forEach(({ c, r, gate }) => {
    ctx.fillStyle = GATE_COLORS[gate];
    const pressed = open.has(gate);
    ctx.fillRect(c * TILE + 3, (r + 1) * TILE - (pressed ? 2 : 5), TILE - 6, pressed ? 2 : 5);
  });

  HERO_IDS.forEach(id => {
    const { c, r } = level.doors[id];
    const x = c * TILE, y = r * TILE - TILE;
    ctx.fillStyle = '#0d1118'; ctx.fillRect(x + 2, y + 4, TILE - 4, TILE * 2 - 4);
    ctx.strokeStyle = HEROES[id].color; ctx.lineWidth = 3; ctx.strokeRect(x + 3.5, y + 5.5, TILE - 7, TILE * 2 - 7); ctx.lineWidth = 1;
    ctx.fillStyle = HEROES[id].color; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
    ctx.fillText(id === 'ember' ? '▲' : '●', x + TILE / 2, y + TILE + 4);
  });

  level.gems.forEach(gem => {
    if (state.collected.has(gem.id)) return;
    const cx = gem.c * TILE + TILE / 2, cy = gem.r * TILE + TILE / 2 + Math.sin(frame / 15 + gem.c) * 2;
    ctx.fillStyle = HEROES[gem.hero].color;
    ctx.beginPath(); ctx.moveTo(cx, cy - 7); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx, cy + 7); ctx.lineTo(cx - 6, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(cx - 2, cy - 4, 2, 3);
  });

  HERO_IDS.forEach(id => {
    const hero = state.heroes[id];
    const x = Math.round(hero.x), y = Math.round(hero.y);
    const faded = state.status === 'fallen' && state.fallen === id;
    ctx.globalAlpha = faded ? 0.35 : 1;
    ctx.fillStyle = HEROES[id].color; ctx.fillRect(x, y + 4, HERO_W, HERO_H - 4);
    if (id === 'ember') { // flame crest
      ctx.fillStyle = '#ffd34a'; ctx.fillRect(x + 2, y, 3, 5); ctx.fillRect(x + 6, y - 3 + (frame % 20 < 10 ? 0 : 1), 3, 8); ctx.fillRect(x + 10, y + 1, 3, 4);
    } else { // droplet crest
      ctx.fillStyle = '#a8e2ff'; ctx.fillRect(x + 5, y - 2, 4, 3); ctx.fillRect(x + 3, y + 1, 8, 4);
    }
    ctx.fillStyle = '#fff'; ctx.fillRect(x + 3, y + 8, 3, 4); ctx.fillRect(x + 8, y + 8, 3, 4);
    ctx.fillStyle = '#10131a'; ctx.fillRect(x + 4, y + 9, 2, 2); ctx.fillRect(x + 9, y + 9, 2, 2);
    ctx.globalAlpha = 1;
  });
}

export default function EmberTide() {
  const [levelIndex, setLevelIndex] = useState(0);
  const [phase, setPhase] = useState('ready');
  const [gems, setGems] = useState(0);
  const [fallen, setFallen] = useState(null);
  const [best, setBest] = useState(() => getHighscore('ember-tide'));
  const level = useMemo(() => parseLevel(LEVELS[levelIndex].map), [levelIndex]);
  const canvas = useRef(null);
  const state = useRef(createState(level));
  const pressed = useRef({ ember: {}, tide: {} });
  const frame = useRef(0);

  const paint = useCallback(() => {
    const ctx = canvas.current?.getContext?.('2d');
    if (ctx) draw(ctx, level, state.current, frame.current);
  }, [level]);

  const begin = useCallback(index => {
    const next = parseLevel(LEVELS[index].map);
    state.current = createState(next);
    pressed.current = { ember: {}, tide: {} };
    setLevelIndex(index); setGems(0); setFallen(null); setPhase('playing');
  }, []);

  useEffect(() => { paint(); }, [paint, phase]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const set = (event, down) => {
      const binding = KEYMAP[event.code];
      if (!binding) return;
      event.preventDefault();
      pressed.current[binding[0]][binding[1]] = down;
    };
    const down = event => set(event, true), up = event => set(event, false);
    const clear = () => { pressed.current = { ember: {}, tide: {} }; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
    let raf, last = performance.now(), carry = 0;
    const loop = now => {
      carry = Math.min(carry + now - last, 250); last = now;
      while (carry >= STEP_MS) {
        carry -= STEP_MS; frame.current++;
        const before = state.current;
        state.current = stepWorld(before, pressed.current, level);
        if (state.current.collected.size !== before.collected.size) setGems(state.current.collected.size);
        if (state.current.status !== 'playing') break;
      }
      paint();
      const { status } = state.current;
      if (status === 'fallen') { setFallen(state.current.fallen); setPhase('fallen'); return; }
      if (status === 'won') {
        const cleared = levelIndex + 1;
        if (cleared > best) { setHighscore('ember-tide', cleared); setBest(cleared); }
        setPhase(cleared === LEVELS.length ? 'finished' : 'won');
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear);
    };
  }, [phase, level, levelIndex, best, paint]);

  const hold = (id, action) => ({
    onPointerDown: event => { event.preventDefault(); pressed.current[id][action] = true; },
    onPointerUp: () => { pressed.current[id][action] = false; },
    onPointerLeave: () => { pressed.current[id][action] = false; },
    onPointerCancel: () => { pressed.current[id][action] = false; },
    onContextMenu: event => event.preventDefault(),
  });

  const total = level.gems.length;
  const notice = phase === 'ready' ? LEVELS[levelIndex].hint
    : phase === 'playing' ? 'Get Ember to the orange door and Tide to the blue door at the same time.'
    : phase === 'fallen' ? `${HEROES[fallen]?.name ?? 'A hero'} stepped into the wrong pool. Try the level again.`
    : phase === 'won' ? `Level cleared with ${gems} of ${total} gems!`
    : `You cleared all ${LEVELS.length} levels. Ember and Tide make a great team.`;

  return <>
    <div className="voxel-game-stats"><span>LEVEL <strong>{levelIndex + 1} / {LEVELS.length}</strong></span><span>GEMS <strong>{gems} / {total}</strong></span><span>CLEARED <strong>{best} / {LEVELS.length}</strong></span></div>
    <div className="ember-tide-screen">
      <canvas ref={canvas} width={level.cols * TILE} height={level.rows * TILE} role="img" aria-label={`${LEVELS[levelIndex].name}: Ember and Tide platform level ${levelIndex + 1}`} />
      {phase !== 'playing' && <div className="ember-tide-overlay"><strong>{phase === 'ready' ? LEVELS[levelIndex].name : phase === 'fallen' ? 'Ouch!' : phase === 'won' ? 'Level clear!' : 'All clear!'}</strong>
        {phase === 'ready' && <button className="world-button" onClick={() => begin(levelIndex)}>Start level</button>}
        {phase === 'fallen' && <button className="world-button" onClick={() => begin(levelIndex)}>Retry level</button>}
        {phase === 'won' && <button className="world-button" onClick={() => begin(levelIndex + 1)}>Next level</button>}
        {phase === 'finished' && <button className="world-button" onClick={() => begin(0)}>Play again</button>}
      </div>}
    </div>
    <p className="voxel-game-notice" role="status">{notice}</p>
    {phase === 'playing' && <div className="ember-tide-pads">{HERO_IDS.map(id => <div key={id} className={`ember-tide-pad pad-${id}`} aria-label={`${HEROES[id].name} touch controls`}>
      <span>{HEROES[id].name}</span>
      <button aria-label={`${HEROES[id].name} left`} {...hold(id, 'left')}>◀</button>
      <button aria-label={`${HEROES[id].name} jump`} {...hold(id, 'jump')}>▲</button>
      <button aria-label={`${HEROES[id].name} right`} {...hold(id, 'right')}>▶</button>
    </div>)}</div>}
    <div className="voxel-game-actions">{phase === 'playing' && <button className="world-button" onClick={() => begin(levelIndex)}>Restart level</button>}</div>
    <p className="voxel-game-tip">Ember: A / D to move, W to jump. Tide: arrow keys. Play with a friend on one keyboard, or control both yourself. Touch screens get on-screen pads.</p>
  </>;
}
