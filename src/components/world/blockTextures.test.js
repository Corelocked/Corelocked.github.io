import { buildBlockGrids, buildFloraGrids } from './blockTextures';

test('every Minecraft block texture is a deterministic 16x16 hex pixel grid', () => {
  const first = buildBlockGrids();
  const second = buildBlockGrids();
  const keys = Object.keys(first);

  expect(keys).toEqual(expect.arrayContaining([
    'grassTop', 'grassLightTop', 'grassSide', 'dirt',
    'stone', 'stoneLight', 'mossyStone', 'cobblestone', 'path', 'pathLight',
    'planks', 'sprucePlanks', 'wood', 'timber', 'logTop', 'bookshelf',
    'craftingSide', 'craftingTop', 'cream',
    'roof', 'roofTile', 'vermilion',
    'blossom0', 'blossom1', 'blossom2',
    'leaf0', 'leaf1', 'leaf2',
    'water', 'gold', 'glow', 'dark', 'purple', 'red', 'white',
  ]));

  keys.forEach(key => {
    const grid = first[key];
    expect(grid).toHaveLength(16);
    grid.forEach((row, y) => {
      expect(row).toHaveLength(16);
      row.forEach((color, x) => {
        expect(color).toMatch(/^#[0-9a-f]{6}$/i);
        expect(color).toBe(second[key][y][x]);
      });
    });
  });
});

test('every Minecraft flora sprite is a 16x16 transparent pixel-art cutout', () => {
  const flora = buildFloraGrids();
  const expected = [
    'shortGrass', 'tallGrass', 'fern', 'poppy', 'dandelion',
    'cornflower', 'allium', 'oxeyeDaisy', 'pinkPetals', 'lilyPad',
    'campfireFlame', 'glass', 'heart',
  ];
  expect(Object.keys(flora)).toEqual(expect.arrayContaining(expected));

  expected.forEach(key => {
    const grid = flora[key];
    expect(grid).toHaveLength(16);
    let opaqueCount = 0;
    let transparentCount = 0;
    grid.forEach(row => {
      expect(row).toHaveLength(16);
      row.forEach(cell => {
        if (cell === null) transparentCount++;
        else {
          expect(cell).toMatch(/^#[0-9a-f]{6}$/i);
          opaqueCount++;
        }
      });
    });
    expect(opaqueCount).toBeGreaterThan(20);
    expect(transparentCount).toBeGreaterThan(40);
  });
});

test('grassSide renders a green grass overhang above earthy dirt', () => {
  const { grassSide } = buildBlockGrids();
  // Top row is green grass; bottom row is brown dirt.
  const topGreen = grassSide[0].every(hex => parseInt(hex.slice(3, 5), 16) > parseInt(hex.slice(1, 3), 16));
  const bottomDirt = grassSide[15].every(hex => parseInt(hex.slice(1, 3), 16) >= parseInt(hex.slice(3, 5), 16));
  expect(topGreen).toBe(true);
  expect(bottomDirt).toBe(true);
});
