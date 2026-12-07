function hash2d(x, y, seed = 1) {
  let n = Math.imul(x + 37 * seed, 374761393) + Math.imul(y + 91 * seed, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeGrid(paint) {
  const rows = [];
  for (let y = 0; y < 16; y++) {
    const row = [];
    for (let x = 0; x < 16; x++) row.push(paint(x, y));
    rows.push(row);
  }
  return rows;
}

function organicGrid(palette, seed, cluster = 2) {
  return makeGrid((x, y) => {
    const cx = Math.floor(x / cluster);
    const cy = Math.floor(y / cluster);
    const base = hash2d(cx, cy, seed);
    const fine = hash2d(x, y, seed + 17);
    const v = base * 0.68 + fine * 0.32;
    const idx = Math.min(palette.length - 1, Math.floor(v * palette.length));
    return palette[idx];
  });
}

function dirtPixel(x, y, seed = 11) {
  const n = hash2d(x, y, seed);
  const cluster = hash2d(Math.floor(x / 2), Math.floor(y / 2), seed + 3);
  // Subtle clean Minecraft pebbles on dirt
  if ((x === 3 && y === 5) || (x === 11 && y === 12) || (x === 13 && y === 4) || (x === 6 && y === 13)) {
    return '#9b9488';
  }
  if ((x === 4 && y === 5) || (x === 12 && y === 12)) {
    return '#7d776d';
  }
  const v = cluster * 0.6 + n * 0.4;
  if (v < 0.22) return '#6f4e36';
  if (v < 0.56) return '#855f42';
  if (v < 0.84) return '#91694a';
  return '#7a563b';
}

function planksGrid({ base, light, dark, groove, grain }, seed = 21) {
  const seams = [5, 12, 2, 9];
  return makeGrid((x, y) => {
    const board = Math.floor(y / 4);
    const localY = y % 4;
    if (localY === 3) return groove;
    if (x === seams[board]) return groove;
    if (x === (seams[board] + 1) % 16) return light;
    if (localY === 0) {
      return hash2d(Math.floor(x / 3), board, seed) > 0.35 ? light : base;
    }
    const streak = hash2d(Math.floor(x / 3), y, seed + 5);
    if (localY === 2 && streak < 0.42) return dark;
    if (streak > 0.78) return grain;
    return base;
  });
}

function logBarkGrid({ dark, mid, base, light }, seed = 31) {
  return makeGrid((x, y) => {
    const col = hash2d(x, Math.floor(y / 4), seed);
    const fine = hash2d(x, y, seed + 9);
    const ridge = (x % 4 === 0) ? -0.22 : (x % 4 === 2) ? 0.16 : 0;
    const v = col * 0.6 + fine * 0.4 + ridge;
    if (v < 0.28) return dark;
    if (v < 0.54) return mid;
    if (v < 0.80) return base;
    return light;
  });
}

function stoneBricksGrid({ mortar, shadow, base, light, sheen }, seed = 41) {
  return makeGrid((x, y) => {
    const row = Math.floor(y / 8);
    const ly = y % 8;
    const joint = row === 0 ? 7 : 15;
    if (ly === 7 || x === joint) return mortar;
    if (ly === 0 || x === (joint + 1) % 16) return light;
    if (ly === 6 || x === (joint + 15) % 16) return shadow;
    const v = hash2d(Math.floor(x / 2), Math.floor(y / 2), seed) * 0.65 + hash2d(x, y, seed + 4) * 0.35;
    if (v > 0.78) return sheen;
    if (v < 0.24) return shadow;
    return base;
  });
}

function polishedStoneGrid({ borderDark, borderLight, base, light, mid }, seed = 51) {
  return makeGrid((x, y) => {
    if (x === 15 || y === 15) return borderDark;
    if (x === 0 || y === 0) return borderLight;
    if (x === 14 || y === 14) return mid;
    const v = hash2d(Math.floor(x / 2), Math.floor(y / 2), seed) * 0.7 + hash2d(x, y, seed + 7) * 0.3;
    if (v > 0.76) return light;
    if (v < 0.26) return mid;
    return base;
  });
}

function deepslateTilesGrid({ mortar, dark, base, light }, seed = 61) {
  return makeGrid((x, y) => {
    const row = Math.floor(y / 4);
    const ly = y % 4;
    const shift = (row % 2) * 4;
    const lx = (x + shift) % 8;
    if (ly === 3 || lx === 7) return mortar;
    if (ly === 0) return light;
    if (lx === 0) return hash2d(x, y, seed) > 0.4 ? light : base;
    const v = hash2d(Math.floor(x / 2), y, seed + 2);
    return v < 0.34 ? dark : base;
  });
}

function pathPaverGrid({ seam, light, base, warm, shade }, seed = 71) {
  return makeGrid((x, y) => {
    const row = Math.floor(y / 4);
    const ly = y % 4;
    const shift = [0, 3, 6, 2][row];
    const lx = (x + shift) % 8;
    if ((ly === 3 && lx !== 3) || (lx === 7 && ly !== 1)) return seam;
    if (ly === 0 && lx > 0 && lx < 6) return light;
    const v = hash2d(Math.floor(x / 2), Math.floor(y / 2), seed) * 0.7 + hash2d(x, y, seed + 13) * 0.3;
    if (v < 0.24) return shade;
    if (v > 0.76) return warm;
    return base;
  });
}

function leavesGrid({ deep, dark, base, light, accent }, seed = 81) {
  return makeGrid((x, y) => {
    // Clean Minecraft leaf cluster structure with gentle dappled highlights
    const leafCluster = ((x + Math.floor(y / 2) * 2) % 4 === 0 && (y % 4 === 1))
      || ((x + 2) % 4 === 0 && (y % 4 === 3));
    const n = hash2d(x, y, seed);
    const clump = hash2d(Math.floor(x / 2), Math.floor(y / 2), seed + 19);
    if (leafCluster && n < 0.55) return deep;
    const v = clump * 0.6 + n * 0.4;
    if (v < 0.22) return dark;
    if (v < 0.58) return base;
    if (v < 0.84) return light;
    return accent;
  });
}

function goldBlockGrid() {
  return makeGrid((x, y) => {
    const edge = Math.min(x, y, 15 - x, 15 - y);
    if (edge === 0) {
      if (x === 0 || y === 0) return '#ffe866';
      return '#b57b18';
    }
    if (edge === 1) {
      if (x === 1 || y === 1) return '#fff394';
      return '#d19520';
    }
    if (edge === 2 && (x === 2 || y === 2)) return '#f7cb38';
    // Iconic diagonal metallic glint
    const diag = x + y;
    if (diag >= 7 && diag <= 9 && x >= 3 && y >= 3 && x <= 9 && y <= 9) return '#fff7b2';
    if (diag === 10 && x >= 4 && y >= 4 && x <= 11 && y <= 11) return '#ffe761';
    if (x >= 10 && y >= 10) return '#d99e26';
    return '#f4c531';
  });
}

function lanternGlowGrid() {
  return makeGrid((x, y) => {
    const edge = Math.min(x, y, 15 - x, 15 - y);
    if (edge === 0) return '#c2812d';
    if (edge === 1) return '#e3a844';
    if (edge === 2) return '#f7ce6b';
    if (edge === 3 || edge === 4) return '#ffe89c';
    return '#fff7d4';
  });
}

function waterGrid() {
  return makeGrid((x, y) => {
    const wave = (x + y * 2) % 8;
    const n = hash2d(Math.floor(x / 2), Math.floor(y / 2), 97);
    if (wave === 0 && n > 0.35) return '#5caeea';
    if (wave === 1 && n > 0.55) return '#6ec0f5';
    if (wave === 4 && n < 0.5) return '#337ec7';
    return n > 0.5 ? '#4396df' : '#3a8ad4';
  });
}

function woolGrid(palette, seed) {
  return makeGrid((x, y) => {
    const weave = ((x + y) % 2 === 0) ? 0.1 : -0.1;
    const v = Math.max(0, Math.min(0.999, hash2d(Math.floor(x / 2), Math.floor(y / 2), seed) * 0.6 + hash2d(x, y, seed + 3) * 0.4 + weave));
    return palette[Math.floor(v * palette.length)];
  });
}

function mossyStoneBricksGrid(seed = 45) {
  const bricks = stoneBricksGrid({
    mortar: '#4a5a3f',
    shadow: '#717875',
    base: '#848a88',
    light: '#999f9d',
    sheen: '#909694',
  }, seed);
  return makeGrid((x, y) => {
    const row = Math.floor(y / 8);
    const ly = y % 8;
    const joint = row === 0 ? 7 : 15;
    const nearSeam = ly >= 5 || ly === 0 || Math.abs(x - joint) <= 1;
    const n = hash2d(x, y, seed + 19);
    if (nearSeam && n > 0.42) return n > 0.72 ? '#6ab047' : '#4f8c35';
    if (n > 0.88) return '#5c9e3e';
    return bricks[y][x];
  });
}

function cobblestoneGrid() {
  // Iconic 16x16 Minecraft Cobblestone: interlocking rounded stones with crisp mortar & highlights
  const template = [
    'ddlllmmddddllmm.',
    'dllbbbmddllbbbbd',
    'dlbbbbmdllbbbbmd',
    'dmbbbmmddlbbbmm.',
    'ddmmmddlllmmmddd',
    'llddddllbbbbmddl',
    'bbbmddllbbbbmdlb',
    'bbbmdllbbbmmddlb',
    'bbmmddmmmmddllmm',
    'mmddlllldddllbbb',
    'dddllbbbmddlbbbb',
    'llmdlbbbbmdllbbm',
    'bbmddlbbbmmddmmm',
    'bbmdllmmmddlllmd',
    'bmmdddllmddllbbb',
    'mddddllbbmdllbbm',
  ];
  const pal = { '.': '#5a5f5d', d: '#646968', m: '#7b8180', b: '#919796', l: '#a9afae' };
  return template.map(row => [...row].map(ch => pal[ch]));
}

function bookshelfGrid() {
  // Iconic 16x16 Minecraft Bookshelf: oak plank top/bottom/divider + colorful pixel book spines!
  const oak = planksGrid({
    groove: '#7c5a34',
    dark: '#a57c4b',
    base: '#ba8f5b',
    grain: '#c59b65',
    light: '#cfa670',
  }, 21);
  const spinesTop = ['#b8382e', '#c9493d', '#35261a', '#3b7d34', '#4e9644', '#35261a', '#3461a8', '#4879c4', '#d9a528', '#ecc048', '#35261a', '#7c4ba3', '#925ec0', '#35261a', '#a85a32', '#bf6e42'];
  const spinesBot = ['#3e6db3', '#5285cf', '#35261a', '#c99722', '#e0b13b', '#8f352d', '#ab463d', '#35261a', '#3f8438', '#549e4b', '#35261a', '#784aa1', '#8e5cb8', '#b83c32', '#cf4e42', '#35261a'];
  return makeGrid((x, y) => {
    if (y <= 1 || y === 7 || y === 8 || y >= 14) return oak[y][x];
    if (y === 2 || y === 9) return (x % 3 === 2) ? '#261b12' : '#433020';
    const base = y < 7 ? spinesTop[x] : spinesBot[x];
    if ((y === 4 && x % 4 === 0) || (y === 11 && x % 5 === 1)) return '#f0dca8';
    return base;
  });
}

function logTopGrid() {
  return makeGrid((x, y) => {
    const edge = Math.min(x, y, 15 - x, 15 - y);
    if (edge <= 1) return edge === 0 ? '#4d3624' : '#634630';
    if (edge % 2 === 0) return '#c49b66';
    return '#ab814e';
  });
}

function craftingSideGrid() {
  const oak = planksGrid({
    groove: '#74522f',
    dark: '#9b7244',
    base: '#b38754',
    grain: '#c09560',
    light: '#cca16b',
  }, 29);
  return makeGrid((x, y) => {
    if (y < 3) return y === 2 ? '#4d331e' : '#8c5a36';
    if (x === 0 || x === 15) return '#5c3e24';
    // Little pixel saw & pliers silhouettes on crafting bench side
    if (x >= 3 && x <= 5 && y >= 5 && y <= 11) {
      if (y <= 6) return '#6b472a';
      return x === 4 ? '#c7cdd1' : '#8f969c';
    }
    if (x >= 10 && x <= 12 && y >= 6 && y <= 12) {
      return y <= 8 ? '#8f969c' : '#5e3f24';
    }
    return oak[y][x];
  });
}

function craftingTopGrid() {
  return makeGrid((x, y) => {
    if (x === 0 || y === 0 || x === 15 || y === 15) return '#593b22';
    if (x === 1 || y === 1 || x === 14 || y === 14) return '#8f6039';
    if (x === 5 || x === 10 || y === 5 || y === 10) return '#5c3d24';
    return ((x + y) % 2 === 0) ? '#b88954' : '#aa7c49';
  });
}

function spriteFromTemplate(rows, palette) {
  return rows.map(row => [...row].map(ch => (ch === '.' ? null : palette[ch])));
}
export function buildBlockGrids() {
  const grassFringe = [4, 3, 4, 5, 3, 4, 3, 5, 4, 3, 4, 4, 5, 3, 4, 3];

  return {
    grassTop: organicGrid(['#5fa33e', '#6cb248', '#76bc50', '#67ab44', '#7fc458'], 101, 2),
    grassLightTop: organicGrid(['#6eb54a', '#7ac054', '#85ca5e', '#74ba4f', '#8dd166'], 102, 2),
    grassSide: makeGrid((x, y) => {
      const overhang = grassFringe[x];
      if (y < overhang - 1) {
        return hash2d(Math.floor(x / 2), y, 105) > 0.45 ? '#75bb4f' : '#65aa43';
      }
      if (y === overhang - 1) return '#538e36';
      if (y === overhang) return '#684830';
      return dirtPixel(x, y, 11);
    }),
    dirt: makeGrid((x, y) => dirtPixel(x, y, 11)),

    stone: stoneBricksGrid({
      mortar: '#5e6361',
      shadow: '#737977',
      base: '#848a88',
      light: '#999f9d',
      sheen: '#909694',
    }, 41),

    stoneLight: polishedStoneGrid({
      borderDark: '#828681',
      borderLight: '#bcc0b9',
      mid: '#979b95',
      base: '#a8aca6',
      light: '#b5b9b2',
    }, 51),

    path: pathPaverGrid({
      seam: '#918770',
      shade: '#a59a80',
      base: '#b6aa8e',
      warm: '#c0b497',
      light: '#cabfa4',
    }, 71),

    pathLight: pathPaverGrid({
      seam: '#9d947e',
      shade: '#b3a991',
      base: '#c4ba9f',
      warm: '#cec4aa',
      light: '#d8ceb5',
    }, 73),

    planks: planksGrid({
      groove: '#7c5a34',
      dark: '#a57c4b',
      base: '#ba8f5b',
      grain: '#c59b65',
      light: '#cfa670',
    }, 21),

    wood: planksGrid({
      groove: '#68472b',
      dark: '#865d3a',
      base: '#996d45',
      grain: '#a4774e',
      light: '#ae8156',
    }, 23),

    timber: logBarkGrid({
      dark: '#483222',
      mid: '#5a3f2b',
      base: '#6c4d36',
      light: '#7e5b41',
    }, 31),

    sprucePlanks: planksGrid({
      groove: '#4f3620',
      dark: '#6d4c2f',
      base: '#805a38',
      grain: '#8c6440',
      light: '#996f48',
    }, 25),

    cream: polishedStoneGrid({
      borderDark: '#cfc6b0',
      borderLight: '#f8f4e8',
      mid: '#e4dcc8',
      base: '#eee8d8',
      light: '#f4efe2',
    }, 57),

    roof: deepslateTilesGrid({
      mortar: '#2e353d',
      dark: '#3e4752',
      base: '#4d5866',
      light: '#637080',
    }, 61),

    roofTile: deepslateTilesGrid({
      mortar: '#3b444d',
      dark: '#4f5a66',
      base: '#606d7a',
      light: '#778694',
    }, 63),

    vermilion: planksGrid({
      groove: '#7d2a25',
      dark: '#9d3731',
      base: '#b6443d',
      grain: '#c24e46',
      light: '#cc5b52',
    }, 27),

    blossom0: leavesGrid({
      deep: '#c46a8d',
      dark: '#db88a8',
      base: '#eba2be',
      light: '#f5bcd2',
      accent: '#fdd2e2',
    }, 81),

    blossom1: leavesGrid({
      deep: '#cf799b',
      dark: '#e598b6',
      base: '#f3b4cc',
      light: '#facbdd',
      accent: '#ffe0ec',
    }, 83),

    blossom2: leavesGrid({
      deep: '#da8aa9',
      dark: '#eea9c3',
      base: '#f8c4d8',
      light: '#fdd8e6',
      accent: '#ffebf3',
    }, 85),

    leaf0: leavesGrid({
      deep: '#336624',
      dark: '#417c2f',
      base: '#50903a',
      light: '#5fa446',
      accent: '#6fb552',
    }, 87),

    leaf1: leavesGrid({
      deep: '#3d742b',
      dark: '#4d8c37',
      base: '#5da143',
      light: '#6db550',
      accent: '#7ec65e',
    }, 89),

    leaf2: leavesGrid({
      deep: '#4b8233',
      dark: '#5d9b40',
      base: '#6fb04d',
      light: '#81c25b',
      accent: '#92d269',
    }, 91),

    water: waterGrid(),
    gold: goldBlockGrid(),
    glow: lanternGlowGrid(),

    dark: polishedStoneGrid({
      borderDark: '#2a3038',
      borderLight: '#56606e',
      mid: '#38404b',
      base: '#434c59',
      light: '#4f5968',
    }, 93),

    purple: woolGrid(['#6d5a8a', '#7c689b', '#8975a8', '#9683b5'], 95),
    red: woolGrid(['#9f4239', '#b24d43', '#c1594e', '#ce665b'], 97),
    white: woolGrid(['#e7e5dc', '#f0eee6', '#f6f4ee', '#fbfaf6'], 99),
    mossyStone: mossyStoneBricksGrid(45),
    cobblestone: cobblestoneGrid(),
    bookshelf: bookshelfGrid(),
    logTop: logTopGrid(),
    craftingSide: craftingSideGrid(),
    craftingTop: craftingTopGrid(),
  };
}

export function buildFloraGrids() {
  const grassPalette = { d: '#488a31', m: '#5da340', g: '#74bf52', l: '#8ed669', t: '#a6e880' };
  const stemPalette = { d: '#45862e', m: '#5aa03e', g: '#72bc50', l: '#8ad366' };

  return {
    shortGrass: spriteFromTemplate([
      '................',
      '................',
      '................',
      '.......t........',
      '...l...l....t...',
      '...g...g....l...',
      '.t.g.l.g..l.g...',
      '.l.m.g.m..g.g.t.',
      '.g.m.g.m.lg.m.l.',
      '.g.m.m.m.gm.m.g.',
      '..gm.m.d.gm.m.g.',
      '..gm.dmd.mm.mg..',
      '..dm.dmd.md.md..',
      '..dmmdddmddmmd..',
      '..ddddmddddmdd..',
      '..dddddddddddd..',
    ], grassPalette),

    tallGrass: spriteFromTemplate([
      '.......t........',
      '...t...l....t...',
      '...l...g....l...',
      '.t.g..lg....g...',
      '.l.g..gm..t.g.t.',
      '.g.m..gm..l.m.l.',
      '.g.m.lgm..g.m.g.',
      '..gm.gmm..g.m.g.',
      '..gm.mmd.lg.md..',
      '..mm.mmd.gm.md..',
      '..dm.dmd.mm.md..',
      '..dmmdddmmdmmd..',
      '..ddmdddmddmdd..',
      '..ddddmddddmdd..',
      '..dddddddddddd..',
      '..dddddddddddd..',
    ], grassPalette),

    fern: spriteFromTemplate([
      '.......l........',
      '......lgl.......',
      '.....lgmgl......',
      '......dmd.......',
      '....llgmgl......',
      '...lgmmmgml.....',
      '.....ddmdd......',
      '...llgmmmgll....',
      '..lgmmmdmmmgl...',
      '....dddmddd.....',
      '..llgmmmdmmgll..',
      '.lgmmmdddmmmgl..',
      '...ddddmdddd....',
      '.....ddmdd......',
      '......dmd.......',
      '......ddd.......',
    ], { d: '#3c7c2c', m: '#50963b', g: '#66b44d', l: '#82cf65' }),

    poppy: spriteFromTemplate([
      '................',
      '.....hhhh.......',
      '....hrrrrh......',
      '...hrrccrrh.....',
      '...rrccccrr.....',
      '....rrssrr......',
      '.....ssss.......',
      '......mg........',
      '......mg........',
      '....l.dm........',
      '....gldm..l.....',
      '.....gdm.gl.....',
      '......dmgm......',
      '....l.dmd.......',
      '.....gdmd.......',
      '......ddd.......',
    ], { ...stemPalette, h: '#ff6a5c', r: '#e63329', s: '#a61c18', c: '#291714' }),

    dandelion: spriteFromTemplate([
      '................',
      '................',
      '......wwww......',
      '.....wyyyyw.....',
      '....wyyyyyyw....',
      '....yyooooyy....',
      '.....oooooo.....',
      '.......gm.......',
      '.......gm.......',
      '.......dm.......',
      '....l..dm..l....',
      '....gl.dm.lg....',
      '.....gmdmgm.....',
      '....lgdmdmgl....',
      '.....ddmddd.....',
      '......dddd......',
    ], { ...stemPalette, w: '#fff59e', y: '#ffd429', o: '#e09e14' }),

    cornflower: spriteFromTemplate([
      '................',
      '.....bb..bb.....',
      '....bllbbllb....',
      '...bllwwwwllb...',
      '....bbwccwbb....',
      '...bllbbbbllb...',
      '....bb.ss.bb....',
      '.......gm.......',
      '.......gm.......',
      '.....l.dm.......',
      '.....gldm.l.....',
      '......gdmgl.....',
      '.......dmm......',
      '.....l.dmd......',
      '......ddmd......',
      '.......ddd......',
    ], { ...stemPalette, l: '#75a8ff', b: '#3f70db', s: '#284ca6', w: '#e6f0ff', c: '#1f2f66' }),

    allium: spriteFromTemplate([
      '................',
      '......wwww......',
      '.....wppppw.....',
      '....wppppppw....',
      '....ppmmmmpp....',
      '....pmssssmp....',
      '.....ssssss.....',
      '.......gm.......',
      '.......gm.......',
      '.......dm.......',
      '.......dm.......',
      '.....l.dm.l.....',
      '.....gldmgl.....',
      '......gdmd......',
      '......ddmd......',
      '......dddd......',
    ], { ...stemPalette, w: '#f4ccff', p: '#d58cfa', m: '#ae5fd9', s: '#843eab' }),

    oxeyeDaisy: spriteFromTemplate([
      '................',
      '......wwww......',
      '....wwffffww....',
      '...wffyyyyffw...',
      '...wfyyooyyfw...',
      '...wffyyyyffw...',
      '....ssffffss....',
      '......sgms......',
      '.......gm.......',
      '.....l.dm.......',
      '.....gldm..l....',
      '......gdm.gl....',
      '.......dmgm.....',
      '.......dmd......',
      '......ddmd......',
      '......dddd......',
    ], { ...stemPalette, w: '#ffffff', f: '#edf2f7', s: '#c7d0dc', y: '#ffd836', o: '#e09816' }),

    pinkPetals: spriteFromTemplate([
      '................',
      '..pp.......g....',
      '.pwwp.....gmg...',
      '..psp....pp.g...',
      '...g....pwwp....',
      '..gm.....pp.....',
      '................',
      '.........g......',
      '....g...gmg.....',
      '...gmg....pp....',
      '..pp.g...pwwp...',
      '.pwwp.....psp...',
      '..psp...........',
      '.......pp.......',
      '......pwwp..g...',
      '.......pp..gm...',
    ], { w: '#ffe6f0', p: '#f4a4c4', s: '#d6749b', g: '#5aa141', m: '#3f7a2c' }),

    lilyPad: spriteFromTemplate([
      '.....dddddd.....',
      '...ddggggggdd...',
      '..dggllllllggd..',
      '.dggllggggllggd.',
      '.dglgggggggglgd.',
      'ddglggggggg..ddd',
      'dgglgggggg....dd',
      'dgglggggg......d',
      'dgglgggggg....dd',
      'ddglggggggg..ddd',
      '.dglgggggggglgd.',
      '.dggllggggllggd.',
      '..dggllllllggd..',
      '...ddggggggdd...',
      '.....dddddd.....',
      '................',
    ], { d: '#23591f', g: '#387e31', l: '#4e9b44' }),

    campfireFlame: spriteFromTemplate([
      '.......rr.......',
      '......roor......',
      '......roor......',
      '.....roooor.....',
      '....rooyyoor....',
      '....royyyyoor...',
      '...rooyyyyyoor..',
      '...royyywyyyoor.',
      '..rooyywwwyyoor.',
      '..royyywwwyyyoor',
      '..royywwwwwyyoor',
      '...roywwwwwyoor.',
      '...rooywwwyyoor.',
      '....rooyyyyoor..',
      '.....roooooor...',
      '......rrrrrr....',
    ], { r: '#d93d12', o: '#f57818', y: '#ffc233', w: '#fff7b2' }),

    glass: spriteFromTemplate([
      'bbbbbbbbbbbbbbbb',
      'bwwwwwwwwwwwwwwd',
      'bw..ss.........d',
      'bw.ss..........d',
      'bwss...........d',
      'bw.............d',
      'bw.........s...d',
      'bw........ss...d',
      'bw.......ss....d',
      'bw.............d',
      'bw.............d',
      'bw.............d',
      'bw.............d',
      'bw.............d',
      'bddddddddddddddd',
      'bbbbbbbbbbbbbbbb',
    ], { b: '#a8d4e6', w: '#e6f8ff', s: '#ffffff', d: '#7fb4ca' }),

    heart: spriteFromTemplate([
      '................',
      '................',
      '..bbbb....bbbb..',
      '.brrrrb..brrrrb.',
      'brwwrrrbbrrrrrrb',
      'brwrrrrrrrrrrrrb',
      'brrrrrrrrrrrrrrb',
      'brrrrrrrrrrrrrrb',
      '.brrrrrrrrrrrrb.',
      '..brrrrrrrrrrb..',
      '...brrrrrrrrb...',
      '....brrrrrrb....',
      '.....brrrrb.....',
      '......brrb......',
      '.......bb.......',
      '................',
    ], { b: '#7a0c1e', r: '#ff2b4a', w: '#ff9eb0' }),
  };
}

export function rgbaGridToCanvasTexture(THREE, grid, textures) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const ctx = tile.getContext('2d');
  ctx.clearRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const color = grid[y][x];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const map = new THREE.CanvasTexture(tile);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  if (textures) textures.add(map);
  return map;
}

export function gridToCanvasTexture(THREE, grid, textures) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const ctx = tile.getContext('2d');
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = grid[y][x];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const map = new THREE.CanvasTexture(tile);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  if (textures) textures.add(map);
  return map;
}

/**
 * Keeps 16x16 pixel textures crisp at true 1-block voxel scale on stretched
 * InstancedMesh boxes by tiling UVs using each instance's world dimensions.
 */
export function applyVoxelTiling(mat, { anchorTop = false } = {}) {
  mat.customProgramCacheKey = () => (anchorTop ? 'voxel-tile-top' : 'voxel-tile');
  mat.onBeforeCompile = shader => {
    const uvSnippet = anchorTop
      ? `
      #include <uv_vertex>
      #if defined( USE_MAP ) && defined( USE_INSTANCING )
        float _vx = length( instanceMatrix[0].xyz );
        float _vy = length( instanceMatrix[1].xyz );
        float _vz = length( instanceMatrix[2].xyz );
        vec2 _vTile = abs( normal.y ) > 0.5
          ? vec2( _vx, _vz )
          : ( abs( normal.x ) > 0.5 ? vec2( _vz, _vy ) : vec2( _vx, _vy ) );
        vMapUv = vec2( vMapUv.x * _vTile.x, 1.0 - ( 1.0 - vMapUv.y ) * _vTile.y );
      #endif
      `
      : `
      #include <uv_vertex>
      #if defined( USE_MAP ) && defined( USE_INSTANCING )
        float _vx = length( instanceMatrix[0].xyz );
        float _vy = length( instanceMatrix[1].xyz );
        float _vz = length( instanceMatrix[2].xyz );
        vec2 _vTile = abs( normal.y ) > 0.5
          ? vec2( _vx, _vz )
          : ( abs( normal.x ) > 0.5 ? vec2( _vz, _vy ) : vec2( _vx, _vy ) );
        vMapUv *= _vTile;
      #endif
      `;
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', uvSnippet);
  };
  return mat;
}
