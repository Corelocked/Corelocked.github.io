import { CanvasTexture, NearestFilter, RepeatWrapping, SRGBColorSpace } from 'three';

export function rgbaGridToCanvasTexture(grid, textures) {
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
  const map = new CanvasTexture(tile);
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.generateMipmaps = false;
  map.colorSpace = SRGBColorSpace;
  if (textures) textures.add(map);
  return map;
}

export function gridToCanvasTexture(grid, textures) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const ctx = tile.getContext('2d');
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = grid[y][x];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const map = new CanvasTexture(tile);
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.generateMipmaps = false;
  map.colorSpace = SRGBColorSpace;
  if (textures) textures.add(map);
  return map;
}
