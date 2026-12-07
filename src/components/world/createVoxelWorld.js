import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { arrivalPosition, canWalk, destinationPoint, destinations, islandBounds, isWorldPath } from './destinations';
import { pixelPaths } from './pixelIcons';
import { buildBlockGrids, buildFloraGrids, gridToCanvasTexture, rgbaGridToCanvasTexture } from './blockTextures';
import {
  createVibrantUniforms,
  createVibrantSkyDome,
  applyVibrantBlockShader,
  applyFloraSwayShader,
  createVibrantWaterMaterial,
  createGlowHaloTexture,
} from './vibrantShaders';
import { projects } from '../../data/projects';
import { currentStack } from '../../data/currentStack';
import {
  skinGeometry,
  createCharacterGeometrySet,
  createCharacterRig,
  createPetGeometrySet,
  createPetRig,
} from './skinGeometry';
import { createRoamer, stepRoamer, applyPetPose } from './roamingEntities';
import {
  BRIDGE_DECK_Y, POND_FLOOR_Y, POND_X, POND_Z, WATER_SURFACE_Y,
  canCrossPondBank, createPlayerWaterState, getMoveSpeedMultiplier, inPondArea, onPondBridge, stepPlayerVerticalPhysics,
} from './waterPhysics';
import corelockedSkin from '../../assets/skins/corelocked.png';
import kmbapSkin from '../../assets/skins/kmbap.png';
import playerSkin from '../../assets/skins/player.png';
import whiteCatSkin from '../../assets/skins/cat-white.png';
import brownCatSkin from '../../assets/skins/cat-tabby.png';
import dogSkin from '../../assets/skins/wolf-wolf_chestnut_tame.png';
import spottedDogSkin from '../../assets/skins/wolf-wolf_spotted_tame.png';
import catCollarSkin from '../../assets/skins/cat-cat_collar.png';
import dogCollarSkin from '../../assets/skins/wolf-wolf_collar.png';
import portrait from '../../assets/images/Hero-512.png';
import award from '../../assets/images/inabel-awards-2026-innsight.jpg';
import csharp from '../../assets/images/certificates/dometrain-csharp-certificate.jpg';
import powerbi from '../../assets/images/certificates/simplilearn-powerbi-certificate.jpg';

function createCrossFloraGeometry() {
  // Four single-sided quads (front + back for each diagonal) so normals ALWAYS point upward into sunlight without backface normal inversion!
  const angles = [Math.PI / 4, Math.PI / 4 + Math.PI, -Math.PI / 4, -Math.PI / 4 + Math.PI];
  const quads = angles.map(angle => new THREE.PlaneGeometry(0.92, 0.92).translate(0, 0.46, 0).rotateY(angle));
  const merged = mergeGeometries(quads);
  quads.forEach(q => q.dispose());
  const norm = merged.attributes.normal;
  for (let i = 0; i < norm.count; i++) {
    norm.setXYZ(i, norm.getX(i) * 0.14, 0.99, norm.getZ(i) * 0.14);
  }
  norm.needsUpdate = true;
  return merged;
}

export default function createVoxelWorld(host, callbacks) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#6daaf8', 0.0032);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Walkable voxel portfolio. Use WASD to walk, drag to look, and E to interact.');
  canvas.tabIndex = -1;
  host.appendChild(canvas);

  const vibrant = createVibrantUniforms(THREE);
  const skyDome = createVibrantSkyDome(THREE, vibrant);
  scene.add(skyDome.mesh);

  const camera = new THREE.PerspectiveCamera(49, 1, 0.1, 240);
  camera.rotation.order = 'YXZ';
  camera.position.set(54, 46, 65);
  camera.lookAt(0, 0, 0);

  const ambient = new THREE.HemisphereLight('#e5f3ff', '#819667', 2.1);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight('#ffefd1', 3.15);
  sun.position.set(-36, 39, 44);
  vibrant.uSunDir.value.copy(sun.position).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 160 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const panelGeometry = new THREE.PlaneGeometry(1, 1);
  const groundGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const crossGeometry = createCrossFloraGeometry();
  const flatOverlayGeometry = new THREE.PlaneGeometry(0.94, 0.94).rotateX(-Math.PI / 2);

  const materials = new Set([skyDome.material]);
  const textures = new Set();
  const pendingImages = new Set();

  const charGeoSet = createCharacterGeometrySet(3);
  const armGeometry = skinGeometry(true, 4);
  const catGeoSet = createPetGeometrySet(false);
  const dogGeoSet = createPetGeometrySet(true);

  const batches = new Map();
  const groundTiles = new Map();
  const floraBatches = new Map();
  const flatFloraBatches = new Map();
  const pondTiles = [];
  const obstacles = [];
  const lanterns = [];
  const glowHalos = [];

  let seed = 42;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const blockGrids = buildBlockGrids();
  const floraGrids = buildFloraGrids();

  function texturedMaterial(
    key,
    { anchorTop = false, transparent = false, opacity = 1, basic = false, tiled = true, sheen = 0.1, foliageSway = 0, subsurface = 0 } = {}
  ) {
    const map = gridToCanvasTexture(THREE, blockGrids[key], textures);
    const mat = basic
      ? new THREE.MeshBasicMaterial({ map, transparent, opacity })
      : new THREE.MeshLambertMaterial({ color: '#ffffff', map, transparent, opacity });
    if (tiled && !basic) {
      applyVibrantBlockShader(mat, vibrant, { anchorTop, sheen, foliageSway, subsurface });
    }
    materials.add(mat);
    return mat;
  }

  function floraMaterial(key, { sway = 0.085, basic = false, doubleSide = false } = {}) {
    const map = rgbaGridToCanvasTexture(THREE, floraGrids[key], textures);
    const side = doubleSide ? THREE.DoubleSide : THREE.FrontSide;
    const mat = basic
      ? new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side })
      : new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side });
    if (!basic && sway > 0) applyFloraSwayShader(mat, vibrant, { sway });
    materials.add(mat);
    return mat;
  }

  function flatMaterial(color, { basic = false, fog = true, transparent = false, opacity = 1 } = {}) {
    const mat = basic
      ? new THREE.MeshBasicMaterial({ color, fog, transparent, opacity })
      : new THREE.MeshLambertMaterial({ color, transparent, opacity });
    materials.add(mat);
    return mat;
  }

  const grass = texturedMaterial('grassTop', { sheen: 0.05 });
  const grassLight = texturedMaterial('grassLightTop', { sheen: 0.05 });
  const grassSide = texturedMaterial('grassSide', { anchorTop: true, sheen: 0.04 });
  const dirt = texturedMaterial('dirt', { sheen: 0.02 });
  const grassBlock = [grassSide, grassSide, grass, dirt, grassSide, grassSide];
  const grassLightBlock = [grassSide, grassSide, grassLight, dirt, grassSide, grassSide];
  const stone = texturedMaterial('stone', { sheen: 0.22 });
  const mossyStone = texturedMaterial('mossyStone', { sheen: 0.16 });
  const stoneLight = texturedMaterial('stoneLight', { sheen: 0.26 });
  const path = texturedMaterial('path', { sheen: 0.15 });
  const pathLight = texturedMaterial('pathLight', { sheen: 0.15 });
  const wood = texturedMaterial('wood', { sheen: 0.08 });
  const timber = texturedMaterial('timber', { sheen: 0.06 });
  const planks = texturedMaterial('planks', { sheen: 0.1 });
  const cream = texturedMaterial('cream', { sheen: 0.08 });
  const roof = texturedMaterial('roof', { sheen: 0.34 });
  const roofTile = texturedMaterial('roofTile', { sheen: 0.36 });
  const vermilion = texturedMaterial('vermilion', { sheen: 0.18 });
  const blossoms = [
    texturedMaterial('blossom0', { sheen: 0.04, foliageSway: 0.028, subsurface: 0.55 }),
    texturedMaterial('blossom1', { sheen: 0.04, foliageSway: 0.032, subsurface: 0.58 }),
    texturedMaterial('blossom2', { sheen: 0.04, foliageSway: 0.035, subsurface: 0.62 }),
  ];
  const leaves = [
    texturedMaterial('leaf0', { sheen: 0.06, foliageSway: 0.022, subsurface: 0.45 }),
    texturedMaterial('leaf1', { sheen: 0.06, foliageSway: 0.025, subsurface: 0.48 }),
    texturedMaterial('leaf2', { sheen: 0.06, foliageSway: 0.028, subsurface: 0.5 }),
  ];
  const gold = texturedMaterial('gold', { sheen: 0.65 });
  const dark = texturedMaterial('dark', { sheen: 0.24 });
  const purple = texturedMaterial('purple', { sheen: 0.05 });
  const red = texturedMaterial('red', { sheen: 0.05 });
  const water = createVibrantWaterMaterial(THREE, vibrant);
  materials.add(water);
  const glow = texturedMaterial('glow', { basic: true, tiled: false });
  const sunMaterial = flatMaterial('#fff7c2', { basic: true, fog: false });
  const cloudMaterial = flatMaterial('#ffffff', { basic: true, transparent: true, opacity: 0.9 });

  const shortGrassMat = floraMaterial('shortGrass', { sway: 0.095 });
  const tallGrassMat = floraMaterial('tallGrass', { sway: 0.115 });
  const fernMat = floraMaterial('fern', { sway: 0.085 });
  const poppyMat = floraMaterial('poppy', { sway: 0.075 });
  const dandelionMat = floraMaterial('dandelion', { sway: 0.07 });
  const cornflowerMat = floraMaterial('cornflower', { sway: 0.075 });
  const alliumMat = floraMaterial('allium', { sway: 0.08 });
  const daisyMat = floraMaterial('oxeyeDaisy', { sway: 0.075 });
  const pinkPetalsMat = floraMaterial('pinkPetals', { sway: 0 });
  const lilyPadMat = floraMaterial('lilyPad', { sway: 0 });
  const campfireFlameMat = floraMaterial('campfireFlame', { basic: true, sway: 0 });

  const glowHaloTexture = createGlowHaloTexture(THREE, textures);
  const glowHaloMaterial = new THREE.SpriteMaterial({
    map: glowHaloTexture,
    color: '#ffc978',
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.add(glowHaloMaterial);

  function addGlowHalo(x, y, z, scale = 2.2) {
    const sprite = new THREE.Sprite(glowHaloMaterial);
    sprite.position.set(x, y, z);
    sprite.scale.set(scale, scale, 1);
    scene.add(sprite);
    glowHalos.push({ sprite, baseScale: scale });
  }

  let station = null;
  function block(x, y, z, w, h, d, mat, solid = false, yawOverride = null) {
    const yaw = yawOverride !== null ? yawOverride : (station?.yaw || 0);
    if (station && yawOverride === null) ({ x, z } = destinationPoint(station, x - station.modelX, z - station.modelZ));
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push([x, y, z, w, h, d, yaw]);
    if (solid) obstacles.push({ x, z, w, d, yaw });
  }

  function addFlora(mat, x, y, z, scale = 0.85, yaw = 0) {
    if (!floraBatches.has(mat)) floraBatches.set(mat, []);
    floraBatches.get(mat).push([x, y, z, scale, yaw]);
  }

  function addFlatFlora(mat, x, y, z, scale = 0.95, yaw = 0) {
    if (!flatFloraBatches.has(mat)) flatFloraBatches.set(mat, []);
    flatFloraBatches.get(mat).push([x, y, z, scale, yaw]);
  }

  // Terrain & multi-face Minecraft Grass Block cliff edges.
  for (let x = -islandBounds.x; x <= islandBounds.x; x++) {
    for (let z = -islandBounds.z; z <= islandBounds.z; z++) {
      if (Math.abs(x) + Math.abs(z) > islandBounds.diagonal) continue;
      if (inPondArea(x, z)) { pondTiles.push([x, z]); continue; }
      const onPath = isWorldPath(x, z);
      const useLight = onPath ? random() > 0.45 : random() > 0.3;
      const tileMaterial = onPath ? (useLight ? path : pathLight) : (useLight ? grass : grassLight);
      const edge = Math.abs(x) === islandBounds.x || Math.abs(z) === islandBounds.z || Math.abs(x) + Math.abs(z) === islandBounds.diagonal;
      if (edge) {
        const edgeMat = onPath ? tileMaterial : (useLight ? grassBlock : grassLightBlock);
        block(x, -0.5, z, 1, 1, 1, edgeMat);
        block(x, -1.5, z, 1, 1, 1, dirt);
        block(x * 0.98, -2.55, z * 0.98, 1, 1.1 + random() * 0.7, 1, random() > 0.72 ? mossyStone : stone);
      } else {
        if (!groundTiles.has(tileMaterial)) groundTiles.set(tileMaterial, []);
        groundTiles.get(tileMaterial).push([x, z]);
      }
    }
  }
  block(0, -1.8, 0, 61, 2.5, 55, dirt);
  block(0, -3.6, 0, 55, 1.8, 49, stone);
  block(0, -4.9, 0, 45, 1, 43, stone);

  function canvasPanel(tile, x, y, z, width, height) {
    block(x, y, z, width, height, 0.13, timber);
    z += 0.071;
    if (station) ({ x, z } = destinationPoint(station, x - station.modelX, z - station.modelZ));
    const texture = new THREE.CanvasTexture(tile);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.add(texture);
    const mat = new THREE.MeshBasicMaterial({ map: texture });
    materials.add(mat);
    const board = new THREE.Mesh(panelGeometry, mat);
    board.position.set(x, y, z); board.scale.set(width, height, 1);
    board.rotation.y = station?.yaw || 0;
    scene.add(board);
    return texture;
  }

  function sign(text, x, y, z, width = 4, subtitle = '') {
    const main = text === station?.name;
    const tile = document.createElement('canvas');
    tile.width = 1024; tile.height = subtitle ? 248 : 192;
    const ctx = tile.getContext('2d');
    ctx.fillStyle = '#4a3322'; ctx.fillRect(0, 0, 1024, tile.height);
    ctx.fillStyle = '#b98d59'; ctx.fillRect(14, 14, 996, tile.height - 28);
    const bandCount = subtitle ? 4 : 3;
    const bandHeight = (tile.height - 28) / bandCount;
    for (let b = 0; b < bandCount; b++) {
      const by = Math.round(14 + b * bandHeight);
      ctx.fillStyle = b % 2 === 0 ? '#c39762' : '#b28652';
      ctx.fillRect(14, by, 996, Math.ceil(bandHeight));
      ctx.fillStyle = '#8b6339';
      ctx.fillRect(14, by + Math.ceil(bandHeight) - 5, 996, 5);
    }
    ctx.strokeStyle = '#6d4a2b'; ctx.lineWidth = 8; ctx.strokeRect(18, 18, 988, tile.height - 36);
    ctx.fillStyle = '#4a3322';
    [[28, 28], [980, 28], [28, tile.height - 44], [980, tile.height - 44]].forEach(([nx, ny]) => ctx.fillRect(nx, ny, 16, 16));
    if (main) {
      ctx.fillStyle = '#3b281a'; ctx.fillRect(48, 42, 108, 108);
      ctx.fillStyle = '#a83c36'; ctx.fillRect(54, 48, 96, 96);
      ctx.save(); ctx.translate(66, 60); ctx.scale(3, 3); ctx.fillStyle = '#fff5dc';
      ctx.fill(new Path2D(pixelPaths[station.icon]), 'evenodd'); ctx.restore();
      [-0.34, 0.34].forEach(offset => block(x + width * offset, y + width * tile.height / 2048 + 0.15, z, 0.055, 0.32, 0.055, dark));
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const textX = main ? 567 : 512;
    const maxW = main ? 790 : 910;
    ctx.font = '58px Minecraft, monospace';
    ctx.fillStyle = '#5c3f26'; ctx.fillText(text, textX + 4, 101, maxW);
    ctx.fillStyle = '#fff9e6'; ctx.fillText(text, textX, 97, maxW);
    if (subtitle) {
      ctx.font = '28px Minecraft, monospace';
      ctx.fillStyle = '#4e3521'; ctx.fillText(subtitle, textX + 2, 185, 790);
      ctx.fillStyle = '#f3e3bd'; ctx.fillText(subtitle, textX, 183, 790);
    }
    canvasPanel(tile, x, y, z, width, width * tile.height / 1024);
  }

  function framedImage(src, title, x, y, z, width, height) {
    const tile = document.createElement('canvas'); tile.width = 768; tile.height = Math.round(768 * height / width);
    const ctx = tile.getContext('2d'), h = tile.height;
    ctx.fillStyle = '#5c3d24'; ctx.fillRect(0, 0, 768, h);
    ctx.fillStyle = '#b78c59'; ctx.fillRect(12, 12, 744, h - 24);
    ctx.fillStyle = '#e8dfc8'; ctx.fillRect(28, 28, 712, h - 56);
    ctx.strokeStyle = '#6e4a2b'; ctx.lineWidth = 6; ctx.strokeRect(28, 28, 712, h - 56);
    ctx.fillStyle = '#3b2d22'; ctx.textAlign = 'center'; ctx.font = '32px Minecraft, monospace';
    ctx.fillText(title, 384, h - 42, 670);
    const texture = canvasPanel(tile, x, y, z, width, height);
    const picture = new Image(); pendingImages.add(picture);
    picture.onload = () => {
      pendingImages.delete(picture);
      if (disposed) return;
      const scale = Math.min(672 / picture.naturalWidth, (h - 126) / picture.naturalHeight);
      const w = picture.naturalWidth * scale, imageHeight = picture.naturalHeight * scale;
      ctx.drawImage(picture, (768 - w) / 2, 38 + (h - 126 - imageHeight) / 2, w, imageHeight);
      texture.needsUpdate = true; render();
    };
    picture.onerror = () => pendingImages.delete(picture);
    picture.src = src;
  }

  function skinMaterial(src, color = '#ffffff') {
    const texture = new THREE.Texture();
    texture.magFilter = texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    textures.add(texture);
    const mat = new THREE.MeshLambertMaterial({ map: texture, color, alphaTest: 0.5 });
    materials.add(mat);
    const picture = new Image(); pendingImages.add(picture);
    picture.onload = () => {
      pendingImages.delete(picture);
      if (disposed) return;
      texture.image = picture; texture.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true; render();
    };
    picture.onerror = () => pendingImages.delete(picture);
    picture.src = src;
    return mat;
  }

  const playerMaterial = skinMaterial(playerSkin);
  function makeNameTagSprite(name, width = 1.5) {
    const label = document.createElement('canvas'); label.width = 256; label.height = 48;
    const ctx = label.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.fillRect(0, 0, 256, 48);
    ctx.fillStyle = '#3f3f3f'; ctx.font = '24px Minecraft, monospace'; ctx.textAlign = 'center'; ctx.fillText(name, 130, 34);
    ctx.fillStyle = '#ffffff'; ctx.fillText(name, 128, 32);
    const texture = new THREE.CanvasTexture(label); texture.colorSpace = THREE.SRGBColorSpace; textures.add(texture);
    const labelMaterial = new THREE.SpriteMaterial({ map: texture, transparent: true }); materials.add(labelMaterial);
    const tag = new THREE.Sprite(labelMaterial);
    tag.scale.set(width, width * 48 / 256, 1);
    return tag;
  }

  const catCollar = skinMaterial(catCollarSkin, '#c52c35');
  const dogCollar = skinMaterial(dogCollarSkin, '#327cdb');

  const playerArm = new THREE.Mesh(armGeometry, playerMaterial);
  playerArm.position.set(0.6, -0.68, -0.95); playerArm.rotation.set(-1, 0, Math.PI); playerArm.scale.setScalar(0.85);
  playerArm.visible = false; camera.add(playerArm); scene.add(camera);

  function desk(x, z, width = 1.8) {
    block(x, 1.1, z, width, 0.16, 1.15, planks, true);
    [-1, 1].forEach(side => [-0.42, 0.42].forEach(dz => block(x + side * (width / 2 - 0.15), 0.64, z + dz, 0.14, 0.95, 0.14, timber)));
    block(x, 0.9, z - 0.4, width - 0.2, 0.3, 0.28, wood);
    block(x, 0.9, z - 0.24, 0.25, 0.055, 0.05, gold);
  }

  function book(x, y, z, color, height = 0.6) {
    block(x, y, z, 0.3, height, 0.52, color);
    block(x, y, z + 0.27, 0.23, height - 0.09, 0.025, cream);
    block(x, y + height * 0.27, z + 0.29, 0.25, 0.025, 0.025, gold);
    block(x, y - height * 0.27, z + 0.29, 0.25, 0.025, 0.025, gold);
  }

  function bonsai(x, y, z) {
    block(x, y + 0.12, z, 0.6, 0.24, 0.42, vermilion);
    block(x, y + 0.38, z, 0.09, 0.4, 0.09, timber);
    block(x - 0.14, y + 0.57, z, 0.65, 0.25, 0.45, leaves[1]);
    block(x + 0.14, y + 0.74, z, 0.4, 0.2, 0.36, leaves[2]);
  }

  function lamp(x, z) {
    block(x, 0.15, z, 0.85, 0.3, 0.85, mossyStone, true);
    block(x, 1.1, z, 0.35, 1.9, 0.35, stoneLight, true);
    block(x, 2.07, z, 0.8, 0.16, 0.8, stone);
    block(x, 2.4, z, 0.5, 0.5, 0.5, glow);
    [-0.32, 0.32].forEach(dx => [-0.32, 0.32].forEach(dz => block(x + dx, 2.4, z + dz, 0.12, 0.55, 0.12, stone)));
    block(x, 2.75, z, 1.1, 0.2, 1.1, roof);
    block(x, 2.94, z, 0.65, 0.18, 0.65, roof);
    block(x, 3.1, z, 0.25, 0.2, 0.25, stoneLight);
    lanterns.push(new THREE.Vector3(x, 2.5, z));
    addGlowHalo(x, 2.42, z, 2.5);
  }

  function hangingLanternPost(x, z, armDirX = 1) {
    block(x, 0.2, z, 0.55, 0.4, 0.55, mossyStone, true);
    block(x, 1.65, z, 0.24, 2.9, 0.24, timber, true);
    block(x + armDirX * 0.45, 2.95, z, 1.15, 0.18, 0.18, timber);
    const lx = x + armDirX * 0.85;
    block(lx, 2.72, z, 0.06, 0.32, 0.06, dark);
    block(lx, 2.52, z, 0.42, 0.1, 0.42, dark);
    block(lx, 2.3, z, 0.34, 0.36, 0.34, glow);
    block(lx, 2.08, z, 0.38, 0.08, 0.38, dark);
    lanterns.push(new THREE.Vector3(lx, 2.3, z));
    addGlowHalo(lx, 2.3, z, 2.1);
  }

  function parkBench(x, z, yaw = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const place = (lx, ly, lz, w, h, d, mat, solid = false) => {
      block(x + lx * cos + lz * sin, ly, z - lx * sin + lz * cos, w, h, d, mat, solid, yaw);
    };
    place(0, 0.44, 0, 2.1, 0.12, 0.68, planks, true);
    place(0, 0.84, -0.28, 2.1, 0.48, 0.1, planks);
    [-0.82, 0.82].forEach(ox => {
      place(ox, 0.22, 0.18, 0.16, 0.44, 0.16, timber);
      place(ox, 0.5, -0.24, 0.16, 1.0, 0.16, timber);
      place(ox, 0.62, 0.02, 0.14, 0.1, 0.62, wood);
    });
  }

  function flowerBox(x, z, yaw = 0, flowers = [poppyMat, dandelionMat, cornflowerMat]) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    block(x, 0.24, z, 1.65, 0.48, 0.65, wood, true, yaw);
    block(x, 0.49, z, 1.45, 0.06, 0.46, dirt, false, yaw);
    [-0.48, 0, 0.48].forEach((offset, idx) => {
      addFlora(flowers[idx % flowers.length], x + offset * cos, 0.5, z - offset * sin, 0.66, random() * Math.PI);
    });
  }

  function cherryTree(x, z, height = 4.8) {
    block(x, height / 2, z, 0.8, height, 0.8, timber, true);
    block(x, height - 1.1, z, 3.4, 0.45, 0.5, timber);
    block(x, height - 0.4, z, 5.2, 1.4, 4.6, blossoms[0]);
    block(x - 0.55, height + 0.65, z + 0.15, 4.5, 1.0, 4.1, blossoms[1]);
    block(x + 0.2, height + 1.4, z, 2.9, 0.65, 2.8, blossoms[2]);
    block(x - 2.3, height - 0.75, z + 0.7, 1.3, 1.0, 1.8, blossoms[1]);
    block(x + 2.2, height - 0.65, z - 0.5, 1.2, 0.9, 1.7, blossoms[2]);
    // Authentic Minecraft Cherry Grove Pink Petals carpet beneath every cherry tree!
    for (let i = 0; i < 16; i++) {
      const px = x + (random() - 0.5) * 6.8;
      const pz = z + (random() - 0.5) * 6.4;
      if (inPondArea(px, pz) || isWorldPath(Math.round(px), Math.round(pz)) || Math.abs(px) + Math.abs(pz) > islandBounds.diagonal - 2) continue;
      addFlatFlora(pinkPetalsMat, px, 0.02, pz, 0.78 + random() * 0.35, Math.floor(random() * 4) * (Math.PI / 2));
    }
  }

  [
    [-28, -21, 5.2], [-29, -6, 6], [-31, 11, 5.1], [-25, 25, 5],
    [29, -20, 6], [32, -5, 5.2], [30, 20, 5.1], [-14, -29, 5.4],
    [18, -28, 5.3], [24, 28, 5], [-5, 30, 5], [-7, 13, 5.2],
    [7, 13, 5.2], [-7, 24, 5], [5, 28, 5.1], [2, -31, 5.6], [-21, 19, 4.9], [22, 16, 4.9],
  ].forEach(([x, z, h]) => cherryTree(x, z, h));

  [[-4, 5], [4, 5]].forEach(([x, z]) => lamp(x, z));
  destinations.forEach(place => { const point = destinationPoint(place, -2.8, 6); lamp(point.x, point.z); });

  // Cozy benches, flower planters, and hanging lanterns along the sakura walkways
  parkBench(-5.8, 16.4, Math.PI / 2);
  parkBench(5.8, 16.4, -Math.PI / 2);
  flowerBox(-5.8, 18.2, Math.PI / 2, [poppyMat, daisyMat, alliumMat]);
  flowerBox(5.8, 18.2, -Math.PI / 2, [cornflowerMat, dandelionMat, poppyMat]);
  hangingLanternPost(-5.6, 10.2, 1);
  hangingLanternPost(5.6, 10.2, -1);
  hangingLanternPost(POND_X + 2.8, POND_Z - 7.1, -1);
  hangingLanternPost(11.2, -2.2, -1);

  // Cozy Minecraft Campfire Nook tucked in the western meadow
  const campX = -9.6, campZ = -3.0;
  block(campX, 0.05, campZ, 1.5, 0.1, 1.5, mossyStone, true);
  block(campX, 0.16, campZ, 1.15, 0.16, 0.3, timber, false, 0.35);
  block(campX, 0.16, campZ, 0.3, 0.16, 1.15, timber, false, 0.35);
  block(campX, 0.24, campZ, 1.05, 0.15, 0.26, wood, false, 1.12);
  block(campX, 0.24, campZ, 0.26, 0.15, 1.05, wood, false, 1.12);
  block(campX, 0.14, campZ, 0.62, 0.12, 0.62, glow);
  addGlowHalo(campX, 0.58, campZ, 3.0);
  // Seat the couple together with a second log for visitors.
  block(campX - 1.9, 0.26, campZ + 0.2, 0.48, 0.48, 1.75, timber, true, 0.18);
  parkBench(campX, campZ - 2.25);
  hangingLanternPost(campX - 2.1, campZ - 1.8, 1);

  // Torii gate approach
  [-4, 4].forEach(x => {
    block(x, 0.18, 20, 1.15, 0.36, 1.15, mossyStone, true);
    block(x, 3.1, 20, 0.7, 6.2, 0.7, vermilion, true);
    block(x, 0.65, 20, 0.82, 0.9, 0.82, timber);
  });
  block(0, 4.9, 20, 9.5, 0.45, 0.5, vermilion);
  block(0, 6.1, 20, 10.4, 0.55, 0.85, vermilion);
  block(0, 6.48, 20, 11, 0.25, 1.05, roof);
  [-5.1, 5.1].forEach(x => block(x, 6.65, 20, 1.2, 0.25, 1.05, roof));
  block(0, 5.5, 20, 0.3, 0.9, 0.45, vermilion);

  function shrineRoof(x, y, z, width, depth) {
    block(x, y - 0.22, z, width - 0.4, 0.24, depth - 0.4, timber);
    for (let tier = 0; tier < 4; tier++) {
      const w = width * (1 - tier * 0.17), d = depth * (1 - tier * 0.18), top = y + tier * 0.32;
      block(x, top, z, w, 0.32, d, roof);
      [-1, 1].forEach(side => {
        block(x, top + 0.08, z + side * d / 2, w, 0.15, 0.16, roofTile);
        for (let offset = -w / 2 + 0.3; offset < w / 2; offset += 0.6) block(x + offset, top + 0.2, z + side * (d / 2 - 0.22), 0.1, 0.12, 0.55, roofTile);
      });
    }
    [-1, 1].forEach(sx => [-1, 1].forEach(sz => block(x + sx * (width / 2 - 0.35), y + 0.3, z + sz * (depth / 2 - 0.3), 1.0, 0.22, 0.8, roof)));
    block(x, y + 1.2, z, width * 0.48, 0.24, 0.5, roofTile);
    [-1, 1].forEach(side => block(x + side * width * 0.24, y + 1.37, z, 0.3, 0.3, 0.55, roof));
  }

  function shojiPanel(x, y, z, width, height, solid = true) {
    block(x, y, z, width, height, 0.12, cream, solid);
    [-1, 1].forEach(side => block(x + side * width / 2, y, z + 0.08, 0.12, height + 0.12, 0.12, timber));
    for (let i = 0; i <= 4; i++) block(x, y - height / 2 + i * height / 4, z + 0.08, width, 0.07, 0.1, timber);
    [-0.25, 0, 0.25].forEach(offset => block(x + width * offset, y, z + 0.08, 0.05, height, 0.1, wood));
  }

  function gabledRoof(x, y, z, width, depth, tiles, gable) {
    const stepWidth = width / 12;
    for (let step = 0; step < 6; step++) {
      const offset = width / 2 - (step + 0.5) * stepWidth;
      const level = y + step * 0.43;
      [-1, 1].forEach(side => {
        block(x + side * offset, level, z, stepWidth + 0.04, 0.5, depth, tiles);
        if (step < 5) block(x, level - 0.035, z + side * (depth / 2 - 0.5), 2 * offset - stepWidth, 0.43, 0.18, gable);
      });
    }
    block(x, y + 2.55, z, 0.7, 0.3, depth + 0.24, roofTile);
  }

  function building(x, z, name, { wall, foundation, beam, roofMaterial }) {
    block(x, 0.08, z, 8.4, 0.16, 6.5, foundation);
    block(x, 0.19, z + 0.15, 7.8, 0.12, 6.4, planks);
    for (let dx = -3.6; dx <= 3.6; dx += 0.45) block(x + dx, 0.26, z + 0.15, 0.025, 0.02, 6.3, wood);
    block(x, 0.07, z + 3.85, 3, 0.14, 1.1, stoneLight);
    block(x, 0.14, z + 3.45, 3.3, 0.14, 0.55, planks);
    block(x, 1.8, z - 2.4, 7.2, 3.6, 0.4, wall, true);
    [-3.5, 3.5].forEach(dx => {
      block(x + dx * 0.97, 1.75, z, 0.4, 3.5, 5, wall, true);
      [-2.45, 2.65].forEach(dz => {
        block(x + dx, 1.8, z + dz, 0.38, 3.6, 0.38, timber, true);
        block(x + dx, 0.4, z + dz, 0.55, 0.3, 0.55, stoneLight);
        block(x + dx, 3.15, z + dz, 0.7, 0.2, 0.7, wood);
      });
      [0.6, 2.85].forEach(y => block(x + dx * 1.04, y, z, 0.16, 0.22, 4.9, beam));
    });
    [-2.3, 0, 2.3].forEach(dx => shojiPanel(x + dx, 1.85, z - 2.12, 2.05, 2.35));
    [-2.5, 2.5].forEach(dx => {
      shojiPanel(x + dx, 1.7, z + 2.45, 1.45, 2.25);
      block(x + dx, 0.95, z + 3.3, 1.8, 0.14, 0.14, timber, true);
      [-0.7, 0.7].forEach(offset => block(x + dx + offset, 0.62, z + 3.3, 0.12, 0.8, 0.12, timber, true));
    });
    block(x, 3.35, z + 2.65, 7.7, 0.35, 0.35, beam);
    gabledRoof(x, 3.65, z, 8.8, 6.9, roofMaterial, wall);
    sign(name, x, 3.05, z + 3.82, 3.9);
  }

  station = destinations.find(place => place.id === 'projects');
  building(-11, -8, 'My work', { wall: stoneLight, foundation: mossyStone, beam: timber, roofMaterial: roof });
  block(-13.45, 3.7, -9.3, 0.95, 6.7, 0.95, stone, true);
  block(-13.45, 6.95, -9.3, 1.2, 0.27, 1.2, mossyStone);
  // Cozy stacked workshop crates beside My work
  block(-6.6, 0.42, -9.2, 0.85, 0.85, 0.85, wood, true);
  block(-6.6, 0.62, -9.2, 0.88, 0.09, 0.88, dark);
  block(-6.6, 0.22, -9.2, 0.88, 0.09, 0.88, dark);
  block(-6.5, 1.18, -9.15, 0.68, 0.68, 0.68, planks, true);
  [-13.2, -10.9, -8.6].forEach((x, i) => {
    const project = projects.find(item => item.slug === ['lakbay', 'pitaka', 'blogshark'][i]);
    desk(x, -8);
    block(x, 1.24, -8.15, 0.65, 0.08, 0.35, dark);
    block(x, 1.51, -8.22, 0.13, 0.5, 0.12, dark);
    block(x, 1.94, -8.2, 1.67, 1.06, 0.18, dark);
    framedImage(project.image, project.title, x, 1.94, -8.08, 1.5, 0.9);
    block(x, 1.22, -7.62, 0.9, 0.07, 0.28, dark);
    for (let key = 0; key < 8; key++) block(x - 0.37 + key * 0.1, 1.27, -7.62, 0.055, 0.025, 0.17, cream);
    block(x + 0.62, 1.24, -7.6, 0.16, 0.09, 0.23, stoneLight);
  });

  station = destinations.find(place => place.id === 'about');
  building(11, -8, 'About me', { wall: planks, foundation: stone, beam: cream, roofMaterial: timber });
  shojiPanel(11, 4.63, -4.98, 1.25, 1.42, false);
  block(11, 3.88, -4.88, 1.6, 0.14, 0.35, planks);
  for (let y = 0.5; y < 2.5; y += 0.7) {
    block(13, y, -9.8, 2, 0.12, 0.5, wood);
    [0, 1, 2, 3].forEach(i => book(12.3 + i * 0.4, y + 0.28, -9.8, [purple, red, leaves[1], gold][i], 0.44));
  }
  framedImage(portrait, 'Cedric Palapuz', 10.2, 2.05, -9.78, 1.35, 1.75);
  desk(12.3, -6.8, 1.7);
  bonsai(12.7, 1.2, -6.9);
  book(11.8, 1.48, -6.8, purple, 0.55);

  // Achievement gallery
  station = destinations.find(place => place.id === 'certificates');
  block(0, 0.12, -14.8, 10.4, 0.24, 3.4, stoneLight);
  block(0, 0.06, -12.9, 7.6, 0.12, 0.85, mossyStone);
  block(0, 2.3, -16, 10, 4.6, 0.6, stone, true);
  shrineRoof(0, 5.0, -16, 11.4, 3.3);
  [-4.6, 4.6].forEach(x => {
    block(x, 2.5, -15.25, 0.6, 5, 0.85, stoneLight, true);
    [0.3, 4.25].forEach(y => block(x, y, -15.25, 0.9, 0.4, 1.04, gold));
  });
  [-3, 0, 3].forEach((x, i) => {
    block(x, 2.35, -15.6, 2.4, 2.4, 0.3, timber);
    framedImage([csharp, award, powerbi][i], ['C#', 'Inabel 2026', 'Power BI'][i], x, 2.35, -15.36, 2.15, 2.1);
  });
  sign('Achievements', 0, 4.25, -14.18, 4.8);
  const trophyX = 6.5;
  block(trophyX, 0.5, -13.5, 1.7, 1, 1.7, stoneLight, true);
  block(trophyX, 1.1, -13.5, 1.1, 0.22, 1.1, timber);
  block(trophyX, 1.4, -13.5, 0.25, 0.6, 0.25, gold);
  block(trophyX, 1.9, -13.5, 0.85, 0.65, 0.7, gold);
  [-0.6, 0.6].forEach(x => {
    block(trophyX + x, 2, -13.5, 0.18, 0.55, 0.25, gold);
    block(trophyX + x * 0.8, 2.25, -13.5, 0.38, 0.15, 0.25, gold);
    block(trophyX + x * 0.8, 1.75, -13.5, 0.38, 0.15, 0.25, gold);
  });
  sign('Inabel 2026', trophyX, 0.6, -12.6, 1.35);

  // Crafting pavilion
  station = destinations.find(place => place.id === 'skills');
  block(-12, 0.1, 5, 6.8, 0.2, 5.2, stoneLight);
  block(-12, 0.22, 5, 6.4, 0.12, 4.8, planks);
  [-14.7, -9.3].forEach(x => [3.3, 6.7].forEach(z => {
    block(x, 1.75, z, 0.35, 3.5, 0.35, timber, true);
    block(x, 0.35, z, 0.6, 0.3, 0.6, stone);
  }));
  block(-12, 3.2, 6.7, 5.8, 0.22, 0.35, vermilion);
  gabledRoof(-12, 3.6, 5, 7.2, 5.4, roof, timber);
  desk(-12, 5, 3.7);
  block(-12.4, 1.23, 5.15, 1.35, 0.1, 0.8, dark);
  block(-12.4, 1.62, 4.88, 1.35, 0.68, 0.1, dark);
  sign(`{ ${currentStack[currentStack.length - 1]} }`, -12.4, 1.64, 4.96, 1.15);
  for (let key = 0; key < 9; key++) block(-12.92 + key * 0.13, 1.3, 5.2, 0.075, 0.025, 0.3, stoneLight);
  book(-10.95, 1.52, 4.85, purple, 0.64);
  book(-11.32, 1.48, 4.85, red, 0.56);
  bonsai(-13.35, 1.21, 4.8);
  currentStack.slice(0, -1).forEach((label, i) => {
    const x = -13.65 + (i % 3) * 1.65, y = 2.82 - Math.floor(i / 3) * 0.52;
    block(x, y, 3.35, 1.5, 0.44, 0.15, timber);
    sign(label, x, y, 3.46, 1.35);
  });
  sign('What I use', -12, 2.98, 7.9, 3.9);

  // Open-air library
  station = destinations.find(place => place.id === 'resume');
  block(12, 0.1, 5, 7.2, 0.2, 5.2, stoneLight);
  block(12, 0.22, 5, 6.8, 0.12, 4.8, planks);
  [8.9, 15.1].forEach(x => [3.1, 6.9].forEach(z => {
    block(x, 1.85, z, 0.35, 3.7, 0.35, timber, true);
    block(x, 0.38, z, 0.6, 0.3, 0.6, stone);
  }));
  block(12, 1.5, 4, 5.7, 3, 0.7, timber, true);
  for (let row = 0; row < 3; row++) {
    block(12, 0.15 + row, 4.3, 5.7, 0.15, 1, planks);
    for (let i = 0; i < 12; i++) book(9.5 + i * 0.45, 0.6 + row, 4.4, [red, purple, leaves[1], wood][i % 4], 0.54 + (i % 3) * 0.07);
  }
  block(12, 3.35, 6.9, 6.6, 0.22, 0.35, vermilion);
  shrineRoof(12, 3.8, 5, 7.8, 5.8);
  [-2.2, 2.2].forEach(offset => {
    block(12 + offset, 2.6, 7.45, 0.1, 0.55, 0.1, timber);
    block(12 + offset, 2.25, 7.45, 0.33, 0.34, 0.33, glow);
  });
  sign('My resume', 12, 3.1, 8.05, 3.9);
  block(12, 0.65, 6.5, 1.8, 1.3, 1.2, wood, true);
  block(12, 1.35, 6.5, 1.5, 0.08, 1, red);
  [-0.36, 0.36].forEach(offset => {
    block(12 + offset, 1.42, 6.5, 0.66, 0.08, 0.88, cream);
    for (let line = 0; line < 5; line++) block(12 + offset, 1.468, 6.22 + line * 0.13, 0.46, 0.014, 0.025, wood);
  });
  block(12, 1.47, 6.5, 0.055, 0.025, 0.92, timber);
  sign('Cedric Palapuz', 12, 0.8, 7.16, 1.4);

  // Post office & Arcade
  station = destinations.find(place => place.id === 'contact');
  building(6, 14, 'Let’s talk', { wall: cream, foundation: stoneLight, beam: vermilion, roofMaterial: red });
  desk(6, 14, 3.2);
  block(5.65, 1.22, 14.15, 0.9, 0.06, 0.65, cream);
  block(5.92, 1.255, 13.97, 0.16, 0.025, 0.14, vermilion);
  for (let line = 0; line < 3; line++) block(5.5, 1.257, 14.05 + line * 0.12, 0.35, 0.02, 0.025, timber);
  block(6.4, 1.29, 14.1, 0.19, 0.2, 0.19, dark);
  block(6.4, 1.56, 14.1, 0.045, 0.5, 0.045, wood);
  bonsai(7.05, 1.2, 13.92);
  block(8.6, 0.67, 18.2, 0.22, 1.25, 0.22, timber, true);
  block(8.6, 1.6, 18.2, 0.9, 0.95, 0.7, vermilion, true);
  block(8.6, 2.13, 18.2, 1.1, 0.18, 0.9, roof);
  block(8.6, 1.8, 18.57, 0.6, 0.1, 0.035, dark);
  sign('Letters', 8.6, 1.47, 18.62, 0.65);

  station = destinations.find(place => place.id === 'arcade');
  block(-9, 0.1, 14, 7.1, 0.2, 5.4, stoneLight);
  block(-9, 0.22, 14, 6.7, 0.12, 5, planks);
  [-11.9, -6.1].forEach(x => [12.1, 15.9].forEach(z => block(x, 1.75, z, 0.35, 3.5, 0.35, timber, true)));
  shojiPanel(-9, 1.8, 11.95, 5.5, 2.5);
  block(-9, 3.35, 16.05, 6.7, 0.55, 0.36, purple);
  block(-9, 3.72, 14, 7.6, 0.35, 5.8, roof);
  block(-9, 4.03, 14, 6.95, 0.28, 5.15, purple);
  [-1, 1].forEach(side => {
    for (let offset = 0.5; offset < 3.4; offset += 0.65) block(-9 + side * offset, 3.36, 16.26, 0.16, 0.16, 0.13, glow);
  });
  [-11, -9, -7].forEach((x, i) => {
    block(x, 1.25, 14, 1.45, 2.2, 0.9, [leaves[0], wood, purple][i], true);
    block(x, 2.42, 14, 1.6, 0.16, 1.05, timber);
    block(x, 1.78, 14.48, 1.26, 1.0, 0.08, dark);
    const tile = document.createElement('canvas'); tile.width = 512; tile.height = 448;
    const ctx = tile.getContext('2d'); ctx.fillStyle = '#1e302c'; ctx.fillRect(0, 0, 512, 448);
    ctx.fillStyle = ['#b5d597', '#deb16f', '#c0afd4'][i]; ctx.font = '32px Minecraft, monospace'; ctx.textAlign = 'center';
    ctx.fillText(['Ore Rush', 'Crafting Bench', 'Creeper Sweep'][i], 256, 52, 476);
    for (let row = 0; row < 5; row++) for (let col = 0; col < 7; col++) {
      ctx.fillStyle = (row + col + i) % 3 === 0 ? ['#70bcd0', '#ca9f67', '#91b46d'][i] : '#3e5550';
      ctx.fillRect(59 + col * 57, 108 + row * 57, 47, 47);
    }
    canvasPanel(tile, x, 1.78, 14.55, 1.14, 0.92);
    block(x, 1.16, 14.6, 1.5, 0.14, 0.55, timber);
    block(x - 0.38, 1.33, 14.67, 0.07, 0.23, 0.07, dark);
    block(x - 0.38, 1.47, 14.67, 0.18, 0.14, 0.18, red);
    [0.12, 0.4].forEach(offset => block(x + offset, 1.26, 14.66, 0.15, 0.08, 0.15, offset < 0.2 ? gold : leaves[2]));
  });
  sign('Games', -9, 2.98, 17.05, 3.5);

  // GitHub Contribution Garden Wall
  station = destinations.find(place => place.id === 'github');
  block(18, 1.8, -1, 7.2, 3.6, 0.4, timber, true);
  [14.2, 21.8].forEach(x => {
    block(x, 2.2, -1, 0.4, 4.4, 0.55, timber, true);
    block(x, 0.22, -1, 0.7, 0.44, 0.85, stoneLight);
  });
  block(18, 4.28, -1, 8.65, 0.3, 0.45, timber);
  for (let x = 14; x <= 22; x += 0.5) {
    block(x, 4.5, -1, 0.2, 0.22, 2.3, wood);
    if (x < 15.5 || x > 20.5) block(x, 4.68, -0.65, 0.64, 0.22, 1.32, leaves[1]);
  }
  block(18, 1.8, -0.76, 6.8, 3.2, 0.12, dark);
  sign('My GitHub', 18, 3.68, 0.55, 4.8, 'CORELOCKED');
  block(18, 0.3, 0.1, 7.5, 0.6, 1.3, mossyStone, true);
  [15, 16, 20, 21].forEach(x => {
    block(x, 0.8, 0.1, 0.3, 0.8, 0.3, leaves[0]);
    block(x, 1.25, 0.1, 0.65, 0.4, 0.65, leaves[2]);
  });
  const gardenMaterial = texturedMaterial('white', { tiled: false, sheen: 0.08 });
  const garden = new THREE.InstancedMesh(geometry, gardenMaterial, 53 * 7);
  garden.position.set(station.x, 0, station.z); garden.rotation.y = station.yaw;
  const gardenTransform = new THREE.Object3D();
  for (let week = 0; week < 53; week++) for (let day = 0; day < 7; day++) {
    const index = week * 7 + day;
    gardenTransform.position.set(-3.18 + week * 0.122, 2.5 - day * 0.23, 0.39);
    gardenTransform.scale.set(0.105, 0.195, 0.12); gardenTransform.updateMatrix();
    garden.setMatrixAt(index, gardenTransform.matrix); garden.setColorAt(index, new THREE.Color('#3b4248'));
  }
  scene.add(garden);
  station = null;

  // Central Plaza Fountain
  block(0, 0.27, 0, 4, 0.55, 4, stoneLight, true);
  block(0, 0.57, 0, 3.4, 0.15, 3.4, water);
  block(0, 1.0, 0, 0.9, 1.0, 0.9, mossyStone);
  block(0, 1.6, 0, 2, 0.25, 2, stoneLight);
  block(0, 1.77, 0, 1.7, 0.12, 1.7, water);

  // Koi Pond, Mossy Stone Banks, Notched Lily Pads, Reeds & Red Bridge
  pondTiles.forEach(([x, z]) => {
    block(x, POND_FLOOR_Y - 0.15, z, 1, 0.3, 1, stone);
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dz]) => {
      if (!inPondArea(x + dx, z + dz)) {
        block(x + dx * 0.5, -0.25, z + dz * 0.5, dx ? 0.35 : 1, 0.5, dz ? 0.35 : 1, random() > 0.45 ? mossyStone : stoneLight);
      }
    });
  });
  for (let z = POND_Z - 5; z <= POND_Z + 5; z++) {
    block(POND_X, BRIDGE_DECK_Y / 2, z, 2.7, BRIDGE_DECK_Y, 1, z % 2 ? planks : wood);
  }
  [-28.45, -25.55].forEach(x => {
    block(x, 0.72, 6, 0.15, 0.15, 10.6, vermilion, true);
    [1, 3.5, 6, 8.5, 11].forEach(z => {
      block(x, 0.4, z, 0.18, 0.9, 0.18, vermilion, true);
      block(x, 0.9, z, 0.28, 0.12, 0.28, timber);
    });
  });
  // Authentic notched Minecraft Lily Pads floating on the koi pond
  [[-29.1, 4.2, 0.4], [-25.2, 7.9, 2.1], [-29.0, 7.4, 3.9], [-24.9, 4.6, 1.1], [-28.8, 9.1, 5.2]].forEach(([lx, lz, lyaw]) => {
    addFlatFlora(lilyPadMat, lx, -0.055, lz, 0.85, lyaw);
  });
  // Blocky Minecraft Sugar Cane / Reeds along the pond shore
  [[-31.1, 5.2], [-31.0, 6.8], [-23.1, 4.4], [-23.3, 8.3], [-25.8, 11.1]].forEach(([rx, rz]) => {
    for (let seg = 0; seg < 3; seg++) {
      addFlora(tallGrassMat, rx, seg * 0.48, rz, 0.68, seg * 0.7);
    }
  });

  // Lush Authentic Crossed-Plane Minecraft Short Grass, Tall Grass, Ferns & Biome Flower Meadows!
  const flowerMats = [poppyMat, dandelionMat, cornflowerMat, alliumMat, daisyMat];
  const isClearMeadow = (x, z) => {
    if (inPondArea(x, z) || Math.abs(x) + Math.abs(z) > islandBounds.diagonal - 2.2) return false;
    if (Math.abs(x) > islandBounds.x - 1.5 || Math.abs(z) > islandBounds.z - 1.5) return false;
    if (isWorldPath(Math.round(x), Math.round(z)) || isWorldPath(x, z)) return false;
    if (Math.hypot(x - campX, z - campZ) < 2.9) return false;
    if (destinations.some(s => Math.hypot(s.x - x, s.z - z) < 5.3)) return false;
    return true;
  };

  for (let i = 0; i < 720; i++) {
    const gx = (random() - 0.5) * 66;
    const gz = (random() - 0.5) * 62;
    if (!isClearMeadow(gx, gz)) continue;
    const r = random();
    const grassMat = r < 0.56 ? shortGrassMat : (r < 0.84 ? tallGrassMat : fernMat);
    const scale = r < 0.56 ? 0.68 + random() * 0.26 : 0.8 + random() * 0.3;
    addFlora(grassMat, gx, 0, gz, scale, random() * Math.PI);
  }

  // Curated + organic flower patches so colors group naturally like real Minecraft flower meadows
  const flowerPatches = [
    [-4.8, 13.5, poppyMat, 8], [4.9, 13.2, cornflowerMat, 8],
    [-6.5, 6.8, dandelionMat, 7], [6.8, 7.2, daisyMat, 7],
    [-11.8, -0.5, poppyMat, 9], [11.5, -1.2, alliumMat, 9],
    [-4.5, -9.5, cornflowerMat, 8], [5.2, -9.8, dandelionMat, 8],
    [-21.0, 9.5, alliumMat, 9], [-20.5, 2.2, daisyMat, 8],
    [15.0, 14.5, poppyMat, 9], [-16.5, -20.5, dandelionMat, 8],
    [14.5, -20.5, cornflowerMat, 8], [-3.2, 23.5, alliumMat, 7],
    [3.6, 23.2, poppyMat, 7], [23.5, 8.5, daisyMat, 8],
  ];
  flowerPatches.forEach(([cx, cz, fMat, count]) => {
    for (let i = 0; i < count; i++) {
      const fx = cx + (random() - 0.5) * 4.4;
      const fz = cz + (random() - 0.5) * 4.4;
      if (!isClearMeadow(fx, fz)) continue;
      const mat = random() < 0.72 ? fMat : flowerMats[Math.floor(random() * flowerMats.length)];
      addFlora(mat, fx, 0, fz, 0.72 + random() * 0.22, random() * Math.PI);
    }
  });
  for (let i = 0; i < 85; i++) {
    const fx = (random() - 0.5) * 62;
    const fz = (random() - 0.5) * 58;
    if (!isClearMeadow(fx, fz)) continue;
    const fMat = flowerMats[Math.floor(random() * flowerMats.length)];
    addFlora(fMat, fx, 0, fz, 0.7 + random() * 0.22, random() * Math.PI);
  }

  // Perimeter Minecraft Cloud Layer
  [[-33, 22, -32], [28, 24, -40], [-35, 26, 10], [38, 20, 0], [-6, 25, -46]].forEach(([x, y, z]) => {
    block(x * 1.5, y, z * 1.5, 12, 1.2, 5, cloudMaterial);
    block(x * 1.5 + 3, y + 0.8, z * 1.5 + 1, 6, 1.1, 3.5, cloudMaterial);
  });

  const dummy = new THREE.Object3D();
  const pondSurface = new THREE.InstancedMesh(groundGeometry, water, pondTiles.length);
  pondTiles.forEach(([x, z], i) => {
    dummy.position.set(x, WATER_SURFACE_Y, z);
    dummy.updateMatrix();
    pondSurface.setMatrixAt(i, dummy.matrix);
  });
  pondSurface.computeBoundingSphere();
  scene.add(pondSurface);
  batches.forEach((blocks, mat) => {
    const mesh = new THREE.InstancedMesh(geometry, mat, blocks.length);
    blocks.forEach(([x, y, z, w, h, d, yaw], i) => {
      dummy.position.set(x, y, z); dummy.scale.set(w, h, d); dummy.rotation.set(0, yaw, 0); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    const casts = mat !== cloudMaterial && mat !== water && mat !== glow;
    mesh.castShadow = casts;
    mesh.receiveShadow = mat !== cloudMaterial && mat !== glow && mat !== water;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });

  dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
  groundTiles.forEach((tiles, mat) => {
    const mesh = new THREE.InstancedMesh(groundGeometry, mat, tiles.length);
    tiles.forEach(([x, z], i) => {
      dummy.position.set(x, 0, z); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });

  floraBatches.forEach((items, mat) => {
    const mesh = new THREE.InstancedMesh(crossGeometry, mat, items.length);
    items.forEach(([x, y, z, scale, yaw], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(scale, scale, scale);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });

  flatFloraBatches.forEach((items, mat) => {
    const mesh = new THREE.InstancedMesh(flatOverlayGeometry, mat, items.length);
    items.forEach(([x, y, z, scale, yaw], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(scale, 1, scale);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });

  const starGeometry = new THREE.BufferGeometry();
  const starPositions = [];
  for (let i = 0; i < 240; i++) {
    const angle = random() * Math.PI * 2, elevation = 0.18 + random() * 1.2;
    starPositions.push(Math.cos(angle) * Math.cos(elevation) * 140, Math.sin(elevation) * 140, Math.sin(angle) * Math.cos(elevation) * 140);
  }
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({ color: '#e6efff', size: 0.35, transparent: true, opacity: 0, fog: false });
  materials.add(starMaterial);
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  const moonMaterial = new THREE.MeshBasicMaterial({ color: '#eef4ff', fog: false });
  materials.add(moonMaterial);
  const moon = new THREE.Mesh(geometry, moonMaterial);
  moon.position.set(34, 44, -52);
  vibrant.uMoonDir.value.copy(moon.position).normalize();
  moon.scale.set(5, 5, 0.8);
  moon.visible = false;
  scene.add(moon);

  const sunDisc = new THREE.Mesh(geometry, sunMaterial);
  sunDisc.position.copy(vibrant.uSunDir.value).multiplyScalar(115);
  sunDisc.lookAt(0, 0, 0);
  sunDisc.scale.set(9.5, 9.5, 0.8);
  scene.add(sunDisc);

  // Freeze static architecture matrices before adding live animated entities!
  scene.traverse(object => {
    if ((object.isMesh || object.isPoints) && object !== skyDome.mesh && object !== playerArm) {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    }
  });

  // =========================================================================
  // Living World Layer: Campfire Flame & Smoke, Drifting Petals/Fireflies,
  // Articulated Roaming Characters, Dogs, Cats, and Minecraft Bees!
  // =========================================================================
  const dynamicGroup = new THREE.Group();
  scene.add(dynamicGroup);

  const campCouple = [
    [corelockedSkin, 'Corelocked', -1],
    [kmbapSkin, 'kmbap', 1],
  ].map(([skin, name, side]) => {
    const rig = createCharacterRig(charGeoSet, skinMaterial(skin));
    rig.root.position.set(campX + side * 0.47, -0.14, campZ - 2.25);
    rig.root.rotation.y = -side * 0.26;
    rig.leftLeg.rotation.x = rig.rightLeg.rotation.x = -Math.PI / 2;
    rig.leftArm.rotation.x = rig.rightArm.rotation.x = -0.32;
    rig.head.rotation.y = -side * 0.5;
    const tag = makeNameTagSprite(name);
    tag.position.set(0, 2.32, 0);
    rig.root.add(tag);
    dynamicGroup.add(rig.root);
    return { rig, side };
  });
  const campfireFlameMesh = new THREE.Mesh(crossGeometry, campfireFlameMat);
  campfireFlameMesh.position.set(campX, 0.22, campZ);
  campfireFlameMesh.scale.set(0.85, 0.95, 0.85);
  dynamicGroup.add(campfireFlameMesh);

  const campfireLight = new THREE.PointLight('#ff9b3d', 3.5, 12, 1.8);
  campfireLight.position.set(campX, 0.9, campZ);
  dynamicGroup.add(campfireLight);

  const smokeMaterial = flatMaterial('#d8d4cc', { basic: true, transparent: true, opacity: 0.34 });
  const smokePuffs = Array.from({ length: 6 }, (_, i) => {
    const puff = new THREE.Mesh(geometry, smokeMaterial);
    puff.userData.phase = i / 6;
    dynamicGroup.add(puff);
    return puff;
  });

  // Keep every lantern visible, calculating real point light from the nearest 5.
  const lanternLights = Array.from({ length: 5 }, () => {
    const light = new THREE.PointLight('#ffd285', 0, 11, 1.85);
    scene.add(light);
    return light;
  });

  // Roaming Characters & Pets
  const islandWaypoints = [
    [0, 7.5], [4.8, 5.2], [-4.8, 5.5], [0, 15.5],
    [7.5, -4.5], [-7.2, -4.5], [-7.5, -1.2], [9.5, 3.5],
    [-9.8, 2.8], [3.5, 13.5], [-3.8, 13.5], [-18.5, 6.2],
    [12.5, -3.5], [2.5, -11.5], [-2.5, -11.5], [-14.5, 11.5],
  ];

  const isActorWalkable = (x, z) => {
    if (inPondArea(x, z) && !onPondBridge(x, z)) return false;
    if (Math.hypot(x, z) < 3.1) return false;
    if (destinations.some(s => Math.hypot(s.x - x, s.z - z) < 4.9)) return false;
    return canWalk(x, z, obstacles);
  };
  const groundHeightAt = (x, z) => onPondBridge(x, z) ? BRIDGE_DECK_Y : 0;

  const roamers = [];
  function spawnRoamingPet(dog, skinSrc, x, z, yaw, homeX, homeZ) {
    const rig = createPetRig(dog ? dogGeoSet : catGeoSet, skinMaterial(skinSrc), dog ? dogCollar : catCollar);
    dynamicGroup.add(rig.root);
    const actor = createRoamer({
      id: `${dog ? 'dog' : 'cat'}-${roamers.length}`,
      kind: dog ? 'dog' : 'cat',
      x,
      z,
      yaw,
      homeX,
      homeZ,
      roamRadius: 19,
      waypoints: islandWaypoints,
      random,
    });
    applyPetPose(rig, actor);
    roamers.push({ actor, rig });
  }

  spawnRoamingPet(false, whiteCatSkin, 2.2, 12.6, -0.2, 3, 6);
  spawnRoamingPet(true, dogSkin, -2.1, 14.2, 0.25, -3, 8);
  spawnRoamingPet(false, brownCatSkin, -6.8, 2.4, 1.1, -7, 2);
  spawnRoamingPet(true, spottedDogSkin, 6.8, -2.8, -1.2, 6, -2);

  // Cute Blocky Minecraft Bees hovering among the flower patches!
  const beeBodyMat = flatMaterial('#f3c42e');
  const beeStripeMat = flatMaterial('#362516');
  const beeWingMat = flatMaterial('#eef7ff', { basic: true, transparent: true, opacity: 0.72 });
  const beeMeadowAnchors = [
    [-4.8, 13.5], [4.9, 13.2], [-11.5, -0.5], [11.2, -1.2], [-20.5, 8.5],
  ];
  const bees = beeMeadowAnchors.map(([bx, bz], idx) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(geometry, beeBodyMat);
    body.scale.set(0.28, 0.24, 0.38);
    body.castShadow = true;
    group.add(body);
    [-0.06, 0.08].forEach(sz => {
      const stripe = new THREE.Mesh(geometry, beeStripeMat);
      stripe.position.set(0, 0.002, sz);
      stripe.scale.set(0.29, 0.25, 0.065);
      group.add(stripe);
    });
    const leftWing = new THREE.Mesh(geometry, beeWingMat);
    leftWing.position.set(-0.14, 0.14, -0.02);
    leftWing.scale.set(0.18, 0.02, 0.14);
    const rightWing = new THREE.Mesh(geometry, beeWingMat);
    rightWing.position.set(0.14, 0.14, -0.02);
    rightWing.scale.set(0.18, 0.02, 0.14);
    group.add(leftWing, rightWing);
    group.position.set(bx, 1.05, bz);
    dynamicGroup.add(group);
    return { group, leftWing, rightWing, cx: bx, cz: bz, phase: idx * 1.7 + random() * 2, radius: 1.4 + random() * 1.3 };
  });

  // Drifting Cherry Blossom Petals (Day) & Cozy Meadow Fireflies (Night)
  const petalCount = 95;
  const petalGeometry = new THREE.BufferGeometry();
  const petalPositions = new Float32Array(petalCount * 3);
  const petalSeeds = Array.from({ length: petalCount }, (_, i) => {
    const px = (random() - 0.5) * 62;
    const py = 0.6 + random() * 7.5;
    const pz = (random() - 0.5) * 58;
    petalPositions[i * 3] = px;
    petalPositions[i * 3 + 1] = py;
    petalPositions[i * 3 + 2] = pz;
    return { x: px, y: py, z: pz, speed: 0.35 + random() * 0.35, drift: random() * Math.PI * 2 };
  });
  petalGeometry.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
  const petalMaterial = new THREE.PointsMaterial({
    color: '#ffb7d2',
    size: 0.13,
    transparent: true,
    opacity: 0.85,
  });
  materials.add(petalMaterial);
  const petalPoints = new THREE.Points(petalGeometry, petalMaterial);
  dynamicGroup.add(petalPoints);

  const fireflyCount = 60;
  const fireflyGeometry = new THREE.BufferGeometry();
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflySeeds = Array.from({ length: fireflyCount }, (_, i) => {
    let fx = (random() - 0.5) * 58;
    let fz = (random() - 0.5) * 54;
    if (Math.hypot(fx, fz - 25) < 4.5) fx += 6;
    const fy = 0.65 + random() * 2.1;
    fireflyPositions[i * 3] = fx;
    fireflyPositions[i * 3 + 1] = fy;
    fireflyPositions[i * 3 + 2] = fz;
    return { x: fx, y: fy, z: fz, phase: random() * Math.PI * 2 };
  });
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  const fireflyMaterial = new THREE.PointsMaterial({
    color: '#d8ff72',
    size: 0.13,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.add(fireflyMaterial);
  const fireflyPoints = new THREE.Points(fireflyGeometry, fireflyMaterial);
  dynamicGroup.add(fireflyPoints);

  let running = false, disposed = false, suspended = false, frame = 0, last = performance.now(), lastReport = 0;
  let elapsed = 0, shadowStep = 0;
  let currentDaylight = 1;
  let walkCycle = 0, armBaseX = 0.6;
  let yaw = 0, pitch = 0, jumpQueued = false, nearest = null, locked = false;
  let drag = null;
  const altKeys = new Set();
  let restoreLock = false, altUnlockPending = false;
  const keys = new Set();
  const touch = { x: 0, z: 0, jump: false };
  const position = { ...arrivalPosition };
  let waterState = createPlayerWaterState();
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function updateWorldSimulation(dt) {
    elapsed += dt;
    vibrant.uTime.value = elapsed;

    campCouple.forEach(({ rig, side }) => {
      rig.head.rotation.y = -side * (0.45 + 0.21 * Math.sin(elapsed * 0.78 + side * 0.65));
      rig.head.rotation.x = -0.06 + 0.055 * Math.cos(elapsed * 1.22 + side);
      rig.root.rotation.z = side * (0.035 + 0.018 * Math.sin(elapsed * 0.6));
    });
    // Campfire flicker & rising smoke puffs
    const flicker = 0.88 + Math.sin(elapsed * 11.3) * 0.08 + Math.cos(elapsed * 17.7) * 0.06;
    campfireFlameMesh.scale.set(0.82 * flicker, 0.9 + Math.sin(elapsed * 13.0) * 0.1, 0.82 * flicker);
    campfireLight.intensity = (2.2 + (1 - currentDaylight) * 4.5) * flicker;
    smokePuffs.forEach(puff => {
      const p = (puff.userData.phase + elapsed * 0.22) % 1;
      puff.position.set(
        campX + Math.sin(elapsed * 1.2 + p * 5.0) * 0.22 * p,
        0.75 + p * 2.7,
        campZ + Math.cos(elapsed * 1.0 + p * 4.5) * 0.18 * p
      );
      const s = 0.18 + p * 0.34;
      puff.scale.set(s, s * 0.85, s);
    });

    const playerRef = running ? position : null;
    roamers.forEach(entry => {
      stepRoamer(entry.actor, dt, {
        isWalkable: isActorWalkable,
        groundHeightAt,
        playerPosition: playerRef,
      });
      applyPetPose(entry.rig, entry.actor);
    });

    // Buzzing bees (active in daylight, tucked quietly at night)
    const beeVisible = currentDaylight > 0.25;
    bees.forEach(bee => {
      bee.group.visible = beeVisible;
      if (!beeVisible) return;
      const t = elapsed * 0.85 + bee.phase;
      const nx = bee.cx + Math.cos(t) * bee.radius;
      const nz = bee.cz + Math.sin(t * 1.3) * bee.radius;
      const dx = nx - bee.group.position.x;
      const dz = nz - bee.group.position.z;
      bee.group.position.set(nx, 0.95 + Math.sin(elapsed * 3.4 + bee.phase) * 0.18, nz);
      if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
        bee.group.rotation.y = Math.atan2(dx, dz);
      }
      const flap = Math.sin(elapsed * 28 + bee.phase) * 0.45;
      bee.leftWing.rotation.z = flap;
      bee.rightWing.rotation.z = -flap;
    });

    // Drifting cherry blossom petals
    const pArr = petalGeometry.attributes.position.array;
    for (let i = 0; i < petalCount; i++) {
      const s = petalSeeds[i];
      s.y -= s.speed * dt;
      if (s.y < 0.08) s.y = 6.8 + (i % 5) * 0.4;
      pArr[i * 3] = s.x + Math.sin(elapsed * 0.9 + s.drift) * 0.85;
      pArr[i * 3 + 1] = s.y;
      pArr[i * 3 + 2] = s.z + Math.cos(elapsed * 0.75 + s.drift) * 0.75;
    }
    petalGeometry.attributes.position.needsUpdate = true;

    // Gentle fireflies at dusk/night
    if (currentDaylight < 0.75) {
      const fArr = fireflyGeometry.attributes.position.array;
      for (let i = 0; i < fireflyCount; i++) {
        const f = fireflySeeds[i];
        fArr[i * 3] = f.x + Math.sin(elapsed * 0.8 + f.phase) * 0.65;
        fArr[i * 3 + 1] = f.y + Math.sin(elapsed * 1.7 + f.phase * 1.3) * 0.28;
        fArr[i * 3 + 2] = f.z + Math.cos(elapsed * 0.7 + f.phase) * 0.65;
      }
      fireflyGeometry.attributes.position.needsUpdate = true;
    }

    shadowStep = (shadowStep + 1) % 2;
    if (shadowStep === 0) renderer.shadowMap.needsUpdate = true;
  }

  function render() {
    if (disposed || document.hidden) return;
    skyDome.mesh.position.copy(camera.position);
    const nearestLanterns = [...lanterns].sort((a, b) => a.distanceToSquared(camera.position) - b.distanceToSquared(camera.position));
    lanternLights.forEach((light, i) => { if (nearestLanterns[i]) light.position.copy(nearestLanterns[i]); });
    renderer.render(scene, camera);
  }

  function scheduleLoop() {
    if (!frame && !disposed && !suspended && !document.hidden && (running || !reducedMotion())) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function resize() {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    camera.aspect = width / height; camera.updateProjectionMatrix();
    armBaseX = camera.aspect * 0.36;
    playerArm.position.set(armBaseX, -0.68, -0.95); playerArm.updateMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1920 * 1080 / (width * height))));
    renderer.setSize(width, height); render();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function clearInput() { keys.clear(); touch.x = touch.z = 0; drag = null; touch.jump = jumpQueued = false; }
  function unlock() { if (document.pointerLockElement === canvas) document.exitPointerLock(); }
  function stop() {
    running = false;
    canvas.tabIndex = -1;
    playerArm.visible = false;
    clearInput();
    altKeys.clear();
    restoreLock = false;
    altUnlockPending = false;
    unlock();
    render();
    scheduleLoop();
  }
  function pause() { stop(); callbacks.onPause(); }
  function interact() { if (running && nearest) { pause(); callbacks.onInteract(nearest.id); } }
  function jump() { if (running) jumpQueued = true; }
  function requestLock() {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    try { const request = canvas.requestPointerLock?.(); request?.catch(() => {}); } catch { /* Drag-to-look remains available when pointer lock is unavailable. */ }
  }
  function look(dx, dy) {
    yaw -= dx * 0.0025; pitch = Math.max(-1.1, Math.min(1.1, pitch - dy * 0.0025));
  }
  function keydown(event) {
    if (running && (event.code === 'AltLeft' || event.code === 'AltRight')) {
      event.preventDefault();
      if (!altKeys.size) {
        clearInput(); restoreLock = document.pointerLockElement === canvas;
        altUnlockPending = restoreLock; unlock();
      }
      altKeys.add(event.code); return;
    }
    if (!running || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('button, a, input, textarea, select, dialog')) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Escape', 'KeyM'].includes(event.code)) event.preventDefault();
    keys.add(event.code);
    if (event.code === 'Escape') pause();
    if (event.code === 'KeyE' && !event.repeat) interact();
    if (event.code === 'KeyM' && !event.repeat) { pause(); callbacks.onGuide(); }
    if (event.code === 'Space' && !event.repeat) jump();
  }
  function keyup(event) {
    keys.delete(event.code);
    if (!altKeys.delete(event.code)) return;
    event.preventDefault();
    if (!altKeys.size && running && restoreLock && !altUnlockPending) {
      restoreLock = false; canvas.focus(); requestLock();
    }
  }
  function pointerdown(event) {
    if (!running || altKeys.size || document.pointerLockElement === canvas) return;
    drag = { x: event.clientX, y: event.clientY, moved: 0, id: event.pointerId };
    canvas.setPointerCapture(event.pointerId); canvas.focus();
  }
  function pointermove(event) {
    if (!running || altKeys.size) return;
    if (document.pointerLockElement === canvas) { look(event.movementX, event.movementY); return; }
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy); look(dx, dy); drag.x = event.clientX; drag.y = event.clientY;
  }
  function pointerup(event) {
    if (drag?.id !== event.pointerId) return;
    const tapped = drag.moved < 5;
    drag = null;
    if (tapped) interact();
  }
  const pointercancel = () => { drag = null; };
  const click = () => { if (running && !altKeys.size && document.pointerLockElement === canvas) interact(); };
  function lockchange() {
    const wasLocked = locked; locked = document.pointerLockElement === canvas;
    if (locked && altKeys.size) { restoreLock = true; altUnlockPending = true; unlock(); return; }
    if (!locked && altUnlockPending) {
      altUnlockPending = false;
      if (!altKeys.size && running && restoreLock) { restoreLock = false; canvas.focus(); requestLock(); }
      return;
    }
    if (wasLocked && !locked && running) pause();
  }
  const visibility = () => {
    if (document.hidden) {
      if (running) pause();
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
    } else {
      render();
      scheduleLoop();
    }
  };
  const blur = () => { if (running) pause(); else clearInput(); };
  const contextLost = event => { event.preventDefault(); pause(); callbacks.onError(); };
  window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup);
  window.addEventListener('blur', blur);
  document.addEventListener('pointerlockchange', lockchange);
  document.addEventListener('visibilitychange', visibility);
  canvas.addEventListener('pointerdown', pointerdown); canvas.addEventListener('pointermove', pointermove);
  canvas.addEventListener('pointerup', pointerup); canvas.addEventListener('pointercancel', pointercancel);
  canvas.addEventListener('click', click); canvas.addEventListener('webglcontextlost', contextLost);

  function tick(now) {
    frame = 0;
    if (disposed || suspended || document.hidden) return;
    if (running || !reducedMotion()) {
      frame = requestAnimationFrame(tick);
    }
    const dt = Math.min((now - last) / 1000, 0.045);
    last = now;

    if (!reducedMotion()) {
      updateWorldSimulation(dt);
    }

    if (running) {
      let forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')) + touch.z;
      let side = Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + touch.x;
      if (keys.has('ArrowLeft')) yaw += dt * 1.8;
      if (keys.has('ArrowRight')) yaw -= dt * 1.8;
      const length = Math.max(1, Math.hypot(forward, side)); forward /= length; side /= length;
      const sprinting = !waterState.inWater && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
      const speed = (sprinting ? 7 : 4.5) * getMoveSpeedMultiplier(waterState) * dt;
      const dx = (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * speed;
      const dz = (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * speed;
      const prevX = position.x, prevZ = position.z;
      const canStepPlayer = (nx, nz) => canWalk(nx, nz, obstacles) && canCrossPondBank(waterState, nx, nz);
      if (dx && canStepPlayer(position.x + dx, position.z)) position.x += dx;
      if (dz && canStepPlayer(position.x, position.z + dz)) position.z += dz;
      const moved = Math.hypot(position.x - prevX, position.z - prevZ);
      const nearBank = inPondArea(position.x, position.z) && [
        [-0.55, 0], [0.55, 0], [0, -0.55], [0, 0.55],
      ].some(([x, z]) => !inPondArea(position.x + x, position.z + z));
      const wasSwimming = waterState.inWater;
      const vertical = stepPlayerVerticalPhysics(waterState, dt, {
        ...position, jumpTriggered: jumpQueued, swimHeld: keys.has('Space') || touch.jump, nearBank,
      });
      if (vertical.inWater !== wasSwimming) callbacks.onSwimming(vertical.inWater);
      jumpQueued = false;
      if (vertical.splashed && !reducedMotion()) {
        vibrant.uSplashCenter.value.set(position.x, WATER_SURFACE_Y, position.z);
        vibrant.uSplashStart.value = elapsed;
      }
      vibrant.uWake.value = waterState.inWater && !reducedMotion() ? Math.min(1, moved / (dt * 2.5 || 1)) : 0;
      vibrant.uWakeCenter.value.set(position.x, WATER_SURFACE_Y, position.z);
      if (moved > 0.0005 && waterState.onGround && !waterState.inWater) {
        walkCycle += moved * 2.1;
        playerArm.position.set(armBaseX + Math.sin(walkCycle) * 0.038, -0.68 + Math.abs(Math.cos(walkCycle)) * 0.032, -0.95);
        playerArm.updateMatrix();
      } else if (walkCycle !== 0) {
        walkCycle = 0;
        playerArm.position.set(armBaseX, -0.68, -0.95);
        playerArm.updateMatrix();
      }
      camera.position.set(position.x, 1.85 + vertical.cameraOffsetY, position.z);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      const target = destinations.find(s => {
        const entrance = destinationPoint(s, 0, 3.8);
        const edx = entrance.x - position.x, edz = entrance.z - position.z;
        const distance = Math.hypot(edx, edz);
        return distance < 4.7 && (distance < 1.6 || (-Math.sin(yaw) * edx - Math.cos(yaw) * edz) / distance > -0.15);
      }) || null;
      if (target?.id !== nearest?.id) { nearest = target; callbacks.onNearby(target); }
      if (now - lastReport > 120) { lastReport = now; callbacks.onPosition({ ...position, yaw }); }
    }

    render();
  }

  scheduleLoop();

  return {
    setSuspended(nextSuspended) {
      suspended = Boolean(nextSuspended);
      if (suspended && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else if (!suspended) {
        render();
        scheduleLoop();
      }
    },
    setLighting(daylight) {
      currentDaylight = daylight;
      vibrant.uDaylight.value = daylight;
      scene.fog.color.set('#0e1936').lerp(new THREE.Color('#6daaf8'), daylight);
      scene.fog.density = 0.0046 - daylight * 0.0014;
      ambient.color.set('#6e89c8').lerp(new THREE.Color('#e5f3ff'), daylight);
      ambient.groundColor.set('#3b4862').lerp(new THREE.Color('#819667'), daylight);
      ambient.intensity = 1.05 + daylight * 1.05;
      sun.color.set('#9ab8ff').lerp(new THREE.Color('#ffefd1'), daylight);
      sun.intensity = 0.45 + daylight * 2.75;
      cloudMaterial.color.set('#2c3856').lerp(new THREE.Color('#ffffff'), daylight);
      starMaterial.opacity = Math.pow(1 - daylight, 1.2);
      moon.visible = daylight < 0.4;
      sunDisc.visible = daylight > 0.3;
      petalMaterial.opacity = 0.25 + daylight * 0.65;
      fireflyMaterial.opacity = Math.max(0, (0.72 - daylight) * 1.25);
      glowHaloMaterial.opacity = 0.22 + (1 - daylight) * 0.58;
      lanternLights.forEach(light => { light.intensity = 1.4 + (1 - daylight) * 13.5; });
      renderer.shadowMap.needsUpdate = true;
      render();
    },
    setContributions(weeks = []) {
      const shades = ['#3b4248', '#8ee878', '#52c445', '#2f9e34', '#1b6e24'];
      for (let i = 0; i < 53 * 7; i++) garden.setColorAt(i, new THREE.Color(shades[0]));
      weeks.slice(0, 53).forEach((week, index) => week.contributionDays.forEach(day => {
        if (day.weekday < 0 || day.weekday > 6) return;
        const n = day.contributionCount, level = n <= 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4;
        garden.setColorAt(index * 7 + day.weekday, new THREE.Color(shades[level]));
      }));
      garden.instanceColor.needsUpdate = true; render();
    },
    start() {
      camera.fov = 68; camera.updateProjectionMatrix();
      lastReport = 0;
      running = true; playerArm.visible = true; canvas.tabIndex = 0; clearInput(); canvas.focus(); requestLock();
      scheduleLoop();
    },
    pause: stop,
    move(x, z) { touch.x = x; touch.z = z; },
    holdJump(held) { touch.jump = held; if (held) jump(); },
    jump, interact,
    travel(id) {
      const targetStation = destinations.find(s => s.id === id);
      if (!targetStation) return;
      Object.assign(position, destinationPoint(targetStation)); yaw = targetStation.yaw; pitch = 0;
      waterState = createPlayerWaterState();
      vibrant.uWake.value = 0;
      vibrant.uSplashStart.value = -100;
      callbacks.onSwimming(false);
      camera.position.set(position.x, 1.85, position.z); camera.rotation.set(0, yaw, 0); render();
    },
    dispose() {
      disposed = true; running = false; unlock(); cancelAnimationFrame(frame); observer.disconnect();
      window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur);
      document.removeEventListener('pointerlockchange', lockchange); document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('pointerdown', pointerdown); canvas.removeEventListener('pointermove', pointermove);
      canvas.removeEventListener('pointerup', pointerup); canvas.removeEventListener('pointercancel', pointercancel);
      canvas.removeEventListener('click', click); canvas.removeEventListener('webglcontextlost', contextLost);
      scene.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      pendingImages.forEach(picture => { picture.onload = null; picture.onerror = null; picture.src = ''; }); pendingImages.clear();
      geometry.dispose(); panelGeometry.dispose(); groundGeometry.dispose(); crossGeometry.dispose(); flatOverlayGeometry.dispose();
      skyDome.geometry.dispose(); starGeometry.dispose(); petalGeometry.dispose(); fireflyGeometry.dispose();
      charGeoSet.dispose(); armGeometry.dispose(); catGeoSet.dispose(); dogGeoSet.dispose();
      materials.forEach(mat => mat.dispose()); textures.forEach(texture => texture.dispose());
      renderer.dispose(); canvas.remove();
    },
  };
}
