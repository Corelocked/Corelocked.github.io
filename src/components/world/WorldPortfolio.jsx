import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import WorldPanels, { PixelIcon } from './WorldPanels';
import WorldMusic from './WorldMusic';
import { useGitHubContributions } from '../../hooks/useGitHubContributions';
import { daylightAt } from './worldState';
import { arrivalPosition, campApproach, courtyardRadius, destinations, destinationPath, islandBounds, pondApproach, sectionFromLocation } from './destinations';
import './WorldPortfolio.css';
import playerSkin from '../../assets/skins/player.png';

const loadWorldChat = () => import('./WorldChat');
const WorldChat = lazy(loadWorldChat);
const mapTransform = ({x,z,yaw}) => `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${(-yaw*180/Math.PI).toFixed(1)})`;
const mapCoordsText = ({x,z}) => `X: ${Math.round(x)}  Z: ${Math.round(z)}`;

export default function WorldPortfolio() {
  const location = useLocation();
  const navigate = useNavigate();
  const section = sectionFromLocation(location.pathname, location.hash);
  const host = useRef(null);
  const engine = useRef(null);
  const dialog = useRef(null);
  const resumeButton = useRef(null);
  const joystick = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [swimming, setSwimming] = useState(false);
  const [entered, setEntered] = useState(false);
  const [nearby, setNearby] = useState(null);
  const position = useRef({ ...arrivalPosition, yaw: 0 });
  const mapPlayer = useRef(null);
  const mapCoords = useRef(null);
  const mapShown = useRef({ transform: '', coords: '' });
  const [visited, setVisited] = useState(() => new Set());
  const [help, setHelp] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMounted, setChatMounted] = useState(false);
  const resumeAfterChat = useRef(false);
  const [clock, setClock] = useState(() => new Date());
  const [lightingMode, setLightingMode] = useState(() => {
    try { const saved = localStorage.getItem('portfolio-world-lighting'); return ['day','night'].includes(saved) ? saved : 'auto'; } catch { return 'auto'; }
  });
  const [year, setYear] = useState(() => new Date().getFullYear());
  const contributions = useGitHubContributions(year);
  const daylight = daylightAt(lightingMode, clock);
  const callbacks = useRef({});
  callbacks.current = {
    onInteract: id => navigate(destinationPath(id)),
    onGuide: () => navigate('/#guide'),
    onPause: () => setPlaying(false),
    onSwimming: setSwimming,
    onNearby: target => {
      setNearby(target);
      if (target) setVisited(prev => prev.has(target.id) ? prev : new Set([...prev, target.id]));
    },
    onPosition: next => {
      position.current=next;
      const shown = mapShown.current;
      const transform = mapTransform(next);
      if (transform !== shown.transform) { shown.transform = transform; mapPlayer.current?.setAttribute('transform',transform); }
      const coords = mapCoordsText(next);
      if (coords !== shown.coords) { shown.coords = coords; if (mapCoords.current) mapCoords.current.textContent = coords; }
    },
    onError: () => { setFailed(true); setPlaying(false); },
  };

  // Read by the one-time engine setup below without re-running it.
  const sectionRef = useRef(section); sectionRef.current = section;
  const daylightRef = useRef(daylight); daylightRef.current = daylight;
  useEffect(() => {
    if (navigator.userAgent === 'ReactSnap') return;
    let cancelled = false;
    Promise.all([import('./createVoxelWorld'), document.fonts?.load('16px Minecraft').catch(() => {})]).then(async ([{ default: createVoxelWorld }]) => {
      // Let the welcome card paint before the scene build starts.
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      if (cancelled) return;
      try {
        engine.current = createVoxelWorld(
          host.current,
          Object.fromEntries(Object.keys(callbacks.current).map(key => [key, (...args) => callbacks.current[key](...args)])),
          { suspended: Boolean(sectionRef.current), daylight: daylightRef.current },
        );
        // Shaders compile in the background; the race keeps the button from waiting forever if compiling stalls.
        await Promise.race([engine.current.ready ?? Promise.resolve(), new Promise(resolve => setTimeout(resolve, 10000))]);
        if (!cancelled) setReady(true);
      } catch (error) {
        console.warn('The 3D world could not start. The portfolio is still available.', error);
        setFailed(true);
      }
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; engine.current?.dispose(); engine.current = null; };
  }, []);

  useEffect(() => {
    engine.current?.setSuspended?.(Boolean(section));
    if (section) {
      if (destinations.some(d => d.id === section)) {
        setVisited(prev => prev.has(section) ? prev : new Set([...prev, section]));
      }
      setChatOpen(false); resumeAfterChat.current = false;
      engine.current?.pause(); setPlaying(false); setHelp(false);
      if (!dialog.current.open) dialog.current.showModal();
      dialog.current.scrollTop = 0;
    } else if (dialog.current?.open) {
      dialog.current.close(); resumeButton.current?.focus();
    }
  }, [section, location.pathname]);

  useEffect(() => {
    const update = () => { if (!document.hidden) setClock(new Date()); };
    const timer = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, []);
  useEffect(() => {
    engine.current?.setLighting?.(daylight);
    try { localStorage.setItem('portfolio-world-lighting', lightingMode); } catch { /* Settings still work without storage. */ }
  }, [daylight, lightingMode, ready]);
  useEffect(() => { engine.current?.setContributions?.(contributions.data?.weeks || []); }, [contributions.data, ready]);
  useEffect(() => {
    if (contributions.error && contributions.availableYears.length && !contributions.availableYears.includes(year)) setYear(contributions.availableYears[0]);
  }, [contributions.error, contributions.availableYears, year]);

  const openChat = useCallback(() => {
    resumeAfterChat.current = playing;
    engine.current?.pause(); setPlaying(false); setHelp(false); setChatMounted(true); setChatOpen(true);
  }, [playing]);

  useEffect(() => {
    if (!ready) return undefined;
    // Fetch the chat chunk in idle time so the first T press opens it without a network wait.
    const prefetch = () => { loadWorldChat().catch(() => {}); };
    if (window.requestIdleCallback) { const id = window.requestIdleCallback(prefetch, { timeout: 5000 }); return () => window.cancelIdleCallback(id); }
    const id = setTimeout(prefetch, 2000);
    return () => clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  useEffect(() => {
    const shortcut = event => {
      if (section || chatOpen || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, textarea, select')) return;
      const index = Number(event.code.replace('Digit', '')) - 1;
      if (/^Digit[1-8]$/.test(event.code)) { event.preventDefault(); navigate(destinationPath(destinations[index].id)); }
      if (event.code === 'KeyM' && !playing) { event.preventDefault(); navigate('/#guide'); }
      if (event.code === 'KeyI') { event.preventDefault(); navigate('/#inventory'); }
      if (event.code === 'KeyT') { event.preventDefault(); openChat(); }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [navigate, playing, section, chatOpen, openChat]);

  const start = useCallback(() => {
    if (!engine.current || failed) { navigate('/#guide'); return; }
    setEntered(true); setPlaying(true); setHelp(false); engine.current.start();
  }, [failed, navigate]);

  const closeChat = (resume = true) => {
    setChatOpen(false);
    if (resume && resumeAfterChat.current) start();
    resumeAfterChat.current = false;
  };

  const travel = id => {
    if (failed || !engine.current) { navigate(destinationPath(id)); return; }
    dialog.current.close(); engine.current.travel(id); navigate('/'); start();
  };

  const pause = () => { engine.current?.pause(); setPlaying(false); };
  const clickWithCursor = event => {
    if (!playing || !event.altKey || event.button !== 0) return;
    const link = event.target.closest('a[href]');
    if (!link || link.origin !== window.location.origin) return;
    // Router links treat Alt-click as a browser shortcut; use their normal click while showing the cursor.
    event.preventDefault(); event.stopPropagation(); link.click();
  };
  const closePanel = () => navigate('/');
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen?.();
    } catch { /* The world also works in a normal browser window. */ }
  };

  const moveTouch = event => {
    if (joystick.current !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left - bounds.width / 2) / (bounds.width / 2);
    const z = -(event.clientY - bounds.top - bounds.height / 2) / (bounds.height / 2);
    engine.current?.move(Math.max(-1,Math.min(1,x)),Math.max(-1,Math.min(1,z)));
  };
  const stopTouch = () => { joystick.current=null; engine.current?.move(0,0); };
  const stopJump = () => engine.current?.holdJump(false);
  const panelTitle = destinations.find(item => item.id === section)?.name || ({ inventory: 'Inventory', guide: 'Portfolio', project: 'Project details', support: 'Support my work' }[section] || 'Page not found');
  const showWelcome = !playing && !section && !chatOpen;

  return <main id="page-content" onClickCapture={clickWithCursor} data-lighting={daylight < .5 ? 'night' : 'day'} className={`voxel-portfolio ${playing ? 'is-playing' : ''} ${failed ? 'world-unavailable' : ''}`}>
    <div className="world-canvas" ref={host} aria-hidden={!playing} />
    <div className="world-vignette" aria-hidden="true" />
    <a className="world-skip" href="/#guide">Skip walking and browse portfolio</a>

    <header className="world-header">
      <Link to="/" className="world-brand" onClick={pause} aria-label="Cedric Palapuz home"><span className="world-brand-block" style={{backgroundImage:`url(${playerSkin})`}} aria-hidden="true"><span /></span><span>CEDRIC PALAPUZ</span></Link>
      <nav aria-label="Portfolio navigation" className="world-header-nav"><WorldMusic playing={playing} onOpen={pause} /><Link to="/#inventory" aria-label="Inventory and world settings"><PixelIcon name="workshop" /><span>Inventory</span><kbd>I</kbd></Link><Link to="/#guide"><PixelIcon name="book" /> Portfolio <kbd>M</kbd></Link><button onClick={() => { pause(); setHelp(!help); }} aria-label="Show controls" aria-expanded={help}>?</button><button className="world-fullscreen" onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} aria-pressed={fullscreen}>⛶</button></nav>
    </header>

    {showWelcome && <section className={`world-welcome ${entered ? 'world-paused' : ''}`}>
      {entered ? <><h1>Let me show you <em>more.</em></h1><p className="world-welcome-copy">My work, what I’ve learned, and a little about me.</p></> : <><p className="world-kicker">Hi, I’m Cedric.</p><h1>I design the interface.<br /><em>I engineer what’s underneath.</em></h1><p className="world-welcome-copy">Web developer at Foxblossom &amp; Mega Cat Studios.<br />Here’s a look at my work.</p></>}
      <div className="world-welcome-actions"><button ref={resumeButton} className="world-button world-button-primary" onClick={start} disabled={!ready && !failed}>{failed ? 'Browse portfolio' : !ready ? 'Loading…' : entered ? 'Continue' : 'Let me show you'}<span aria-hidden="true">→</span></button><Link className="world-browse-link" to="/#guide">Browse portfolio ↗</Link></div>
      {failed && <p className="world-compatibility" role="status">3D is unavailable. You can still browse my portfolio.</p>}
    </section>}

    {playing && <>
      <div className="world-explore-note"><div>{swimming ? 'Hold Space to swim up' : nearby ? nearby.name : 'WASD to move · E to open'}</div><button onClick={pause} aria-label="Pause">Ⅱ</button></div>
      <div className="world-crosshair" aria-hidden="true" />
      {nearby && <button className="world-interact" onClick={() => engine.current?.interact()}><kbd>E</kbd><span><small>INTERACT</small><strong>{nearby.label}</strong></span><span aria-hidden="true">↗</span></button>}
      <div className="world-touch-controls"><button className="world-joystick" aria-label="Movement pad: hold and drag to walk" onPointerDown={event => { joystick.current=event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); moveTouch(event); }} onPointerMove={moveTouch} onPointerUp={stopTouch} onPointerCancel={stopTouch} onLostPointerCapture={stopTouch}><span aria-hidden="true">▲<br />◀ <i /> ▶<br />▼</span></button><span className="world-touch-look">{swimming ? 'Hold Swim to rise' : 'Drag the world to look'}</span>
        <button className="world-jump" aria-label={swimming ? 'Swim up' : 'Jump'} onPointerDown={event => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          engine.current?.holdJump(true);
        }} onPointerUp={stopJump} onPointerCancel={stopJump} onLostPointerCapture={stopJump} onClick={event => {
          if (event.detail === 0) engine.current?.jump();
        }}>↑<small>{swimming ? 'SWIM' : 'JUMP'}</small></button>
      </div>
    </>}

    {help && !section && <aside className="world-help" aria-label="Exploration controls"><div><h2>Controls</h2><button onClick={() => setHelp(false)} aria-label="Close controls">×</button></div><dl><dt>W A S D</dt><dd>Walk around</dd><dt>Mouse / drag</dt><dd>Look around</dd><dt>Hold Alt</dt><dd>Show cursor</dd><dt>Arrow keys</dt><dd>Walk forward/back, turn left/right</dd><dt>E / click</dt><dd>Open a nearby display</dd><dt>Space / Shift</dt><dd>Jump (hold to swim up) / walk faster</dd><dt>Esc / M</dt><dd>Pause / portfolio</dd><dt>I / T</dt><dd>Inventory / chat</dd><dt>Touch</dt><dd>Move with the pad. Drag the scene to look.</dd></dl><Link to="/#guide">Browse portfolio ↗</Link></aside>}

    {!section && playing && <aside className="world-minimap" aria-label="Map">
      <div className="world-map-title"><span>MAP</span><span ref={mapCoords}>{mapCoordsText(position.current)}</span></div>
      <svg viewBox={`${-islandBounds.x-3} ${-islandBounds.z-3} ${islandBounds.x*2+6} ${islandBounds.z*2+6}`} role="img" aria-label="Island map">
        <path d={`M${islandBounds.z-islandBounds.diagonal} ${-islandBounds.z}H${islandBounds.diagonal-islandBounds.z}L${islandBounds.x} ${islandBounds.x-islandBounds.diagonal}V${islandBounds.diagonal-islandBounds.x}L${islandBounds.diagonal-islandBounds.z} ${islandBounds.z}H${islandBounds.z-islandBounds.diagonal}L${-islandBounds.x} ${islandBounds.diagonal-islandBounds.x}V${islandBounds.x-islandBounds.diagonal}Z`} fill="#7db856" stroke="#538637" strokeWidth=".8" />
        {destinations.map(place => <path key={place.id} d={`M0 0L${place.x} ${place.z}`} stroke="#cfc3a3" strokeWidth="3.6" />)}
        {[pondApproach, campApproach].map(route => <polyline key={route.length} points={route.map(point => point.join(',')).join(' ')} fill="none" stroke="#cfc3a3" strokeWidth="2.6" />)}
        <path d="M0 0V29" stroke="#cfc3a3" strokeWidth="4" />
        <circle r={courtyardRadius} fill="#cfc3a3" />
        <ellipse cx="-27" cy="6" rx="3.4" ry="4.4" fill="#4692da" stroke="#858c8a" strokeWidth=".6" />
        <path d="M-27 .5v11" stroke="#b6443d" strokeWidth="2" />
        <path d="M-4 20H4" stroke="#b6443d" strokeWidth="1.4" />
        <rect x="-2" y="-2" width="4" height="4" fill="#4692da" stroke="#9aa09c" strokeWidth=".6" />
        {destinations.map(place => <rect key={place.id} x={place.x-2} y={place.z-1.5} width="4" height="3" fill={place.color} stroke="#2a241c" strokeWidth=".6" transform={`rotate(${-place.yaw*180/Math.PI} ${place.x} ${place.z})`} />)}
        <path ref={mapPlayer} d="M0-2.2L1.6 1.6L0 .7L-1.6 1.6Z" fill="#ffffff" stroke="#1b1b1b" strokeWidth=".45" transform={mapTransform(position.current)} />
      </svg>
    </aside>}

    {!section && <footer className="world-hud">
      {playing && <div className="world-xp-bar" aria-label={`Explored ${visited.size} of ${destinations.length} landmarks`} title={`Explored ${visited.size} of ${destinations.length} landmarks`}><div className="world-xp-track"><span style={{ width: `${(visited.size / destinations.length) * 100}%` }} /></div><output className="world-xp-level">{visited.size}</output></div>}
      <nav className="world-hotbar" aria-label="Quick access to portfolio sections">{destinations.map((place,i) => <Link key={place.id} to={destinationPath(place.id)} title={place.label} aria-label={place.label} className={`${nearby?.id === place.id ? 'is-nearby' : ''} ${visited.has(place.id) ? 'is-visited' : ''}`}><small>{i+1}</small><span className="hotbar-icon" style={{ color: place.color }}><PixelIcon name={place.icon} /></span><span className="hotbar-tooltip">{place.label.split(' &')[0]}</span></Link>)}</nav>
    </footer>}

    <dialog ref={dialog} className="world-dialog" aria-labelledby="world-panel-title" onCancel={event => { if(event.target === event.currentTarget) { event.preventDefault(); closePanel(); } }}>
      <div className="world-dialog-header"><Link to="/#guide" aria-label="Open portfolio"><PixelIcon name="book" /><span>PORTFOLIO</span></Link><h2 id="world-panel-title">{panelTitle}</h2><button onClick={closePanel} aria-label="Close portfolio and return to world">×</button></div>
      {section && <div className="world-panel-body" key={location.pathname+location.hash}><WorldPanels section={section} onTravel={travel} lightingMode={lightingMode} onLightingMode={setLightingMode} clock={clock} contributions={contributions} year={year} onYear={setYear} /></div>}
      <nav className="world-panel-nav" aria-label="Portfolio sections">{destinations.map(place => <Link key={place.id} to={destinationPath(place.id)} aria-current={section === place.id ? 'page' : undefined}><PixelIcon name={place.icon} />{place.label.split(' &')[0]}</Link>)}</nav>
    </dialog>
    {!section && !chatOpen && <button className="world-chat-launcher" onClick={openChat}><kbd>T</kbd> Chat</button>}
    {chatMounted && <Suspense fallback={null}><WorldChat open={chatOpen && !section} onClose={closeChat} /></Suspense>}
  </main>;
}
