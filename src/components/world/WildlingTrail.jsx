import { useState } from 'react';
import { getHighscore, setHighscore } from '../../utils/highscores';
import { MAX_TEAM, MOVES, SPECIES, STARTERS, TRAIL, TYPES, act, newRun, stats } from './wildlingRules';

function Sprite({ species, flip = false, size = 96 }) {
  const { sprite, colors } = SPECIES[species];
  const palette = { ...colors, k: '#1b1b1f', w: '#ffffff' };
  return <svg className="wildling-sprite" viewBox="0 0 8 8" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    {sprite.flatMap((row, y) => [...row].map((cell, x) => cell === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={palette[cell]} />))}
  </svg>;
}

const TypeTag = ({ type }) => <span className="wildling-type" style={{ background: TYPES[type].color }}>{TYPES[type].name}</span>;

function Combatant({ creature, label, flip }) {
  const { maxHp } = stats(creature);
  const species = SPECIES[creature.species];
  const percent = Math.round((creature.hp / maxHp) * 100);
  return <div className={`wildling-combatant ${flip ? 'is-player' : 'is-foe'}`}>
    <Sprite species={creature.species} flip={flip} />
    <div className="wildling-card">
      <small>{label}</small>
      <strong>{species.name} <span>Lv {creature.level}</span></strong>
      <TypeTag type={species.type} />
      <div className="wildling-hp" role="img" aria-label={`${species.name} health ${creature.hp} of ${maxHp}`}><i style={{ width: `${percent}%`, background: percent > 50 ? '#4caf50' : percent > 20 ? '#f2b630' : '#e04a3a' }} /></div>
      <em>{creature.hp} / {maxHp} HP</em>
    </div>
  </div>;
}

export default function WildlingTrail() {
  const [run, setRun] = useState(null);
  const [best, setBest] = useState(() => getHighscore('wildling-trail'));

  const update = next => {
    setRun(next);
    const reached = next.phase === 'cleared' ? TRAIL.length : next.stage;
    if (reached > best) { setHighscore('wildling-trail', reached); setBest(reached); }
  };
  const take = action => update(act(run, action));

  if (!run) return <>
    <div className="voxel-game-stats"><span>BATTLES <strong>{TRAIL.length}</strong></span><span>BEST <strong>{best} / {TRAIL.length}</strong></span></div>
    <h3 className="wildling-heading">Choose your partner</h3>
    <div className="wildling-starters">{STARTERS.map(id => {
      const species = SPECIES[id];
      return <button key={id} onClick={() => update(newRun(id))}><Sprite species={id} size={72} /><strong>{species.name}</strong><TypeTag type={species.type} /><small>Strong against {TYPES[TYPES[species.type].beats].name}</small></button>;
    })}</div>
    <p className="voxel-game-tip">Flame beats Leaf, Leaf beats Tide, and Tide beats Flame. Weaken wild creatures before you throw a snare. Everyone still standing gains a level after each win.</p>
  </>;

  const partner = run.team[run.active];
  const foe = run.foes[0];
  const step = TRAIL[Math.min(run.stage, TRAIL.length - 1)];
  const wild = step.kind === 'wild';
  const over = run.phase === 'cleared' || run.phase === 'defeat';

  return <>
    <div className="voxel-game-stats"><span>BATTLE <strong>{Math.min(run.stage + 1, TRAIL.length)} / {TRAIL.length}</strong></span><span>SNARES <strong>{run.snares}</strong></span><span>TEAM <strong>{run.team.length} / {MAX_TEAM}</strong></span><span>BEST <strong>{best} / {TRAIL.length}</strong></span></div>
    {foe && (run.phase === 'battle' || run.phase === 'switch' || run.phase === 'defeat')
      ? <div className="wildling-arena">
        <Combatant creature={foe} label={wild ? 'WILD' : `${step.name.toUpperCase()} · ${run.foes.length} LEFT`} />
        <Combatant creature={partner} label="YOUR PARTNER" flip />
      </div>
      : <div className="wildling-arena wildling-rest"><div className="wildling-team-row">{run.team.map(creature => <Sprite key={creature.uid} species={creature.species} size={64} flip />)}</div></div>}
    <div className="voxel-game-notice wildling-log" role="status">{run.log.map((line, index) => <p key={index}>{line}</p>)}</div>

    {run.phase === 'battle' && <div className="wildling-actions">
      <div className="wildling-moves">{SPECIES[partner.species].moves.map(id => <button key={id} onClick={() => take({ type: 'move', move: id })}><strong>{MOVES[id].name}</strong><TypeTag type={MOVES[id].type} /></button>)}</div>
      <div className="wildling-commands">
        {wild && <button onClick={() => take({ type: 'catch' })} disabled={!run.snares || run.team.length >= MAX_TEAM}>Throw snare ({run.snares})</button>}
        {wild && <button onClick={() => take({ type: 'run' })}>Run away</button>}
      </div>
    </div>}
    {(run.phase === 'battle' || run.phase === 'switch') && run.team.length > 1 && <div className="wildling-team" aria-label="Switch partner">
      <small>{run.phase === 'switch' ? 'Choose your next partner:' : 'Switch partner (the foe gets a free hit):'}</small>
      {run.team.map((creature, index) => <button key={creature.uid} disabled={index === run.active || !creature.hp} onClick={() => take({ type: 'switch', index })}>
        <Sprite species={creature.species} size={32} /> {SPECIES[creature.species].name} · Lv {creature.level} · {creature.hp} HP
      </button>)}
    </div>}
    {run.phase === 'between' && <button className="world-button" onClick={() => take({ type: 'next' })}>{TRAIL[run.stage].kind === 'warden' ? `Face ${TRAIL[run.stage].name}` : 'Continue along the trail'}</button>}
    {over && <button className="world-button" onClick={() => setRun(null)}>{run.phase === 'cleared' ? 'Start a new trail' : 'Try again'}</button>}
    <p className="voxel-game-tip">Wildling Trail is an original creature battler made for this site. You can only throw snares at wild creatures, and your team holds up to {MAX_TEAM}.</p>
  </>;
}
