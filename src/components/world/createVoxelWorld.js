import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { arrivalPosition, canWalk, collisionBox, destinationPoint, destinations, islandBounds, isWorldPath } from './destinations';
import { pixelPaths } from './pixelIcons';
import { buildBlockGrids, buildFloraGrids } from './blockTextures';
import { gridToCanvasTexture, rgbaGridToCanvasTexture } from './canvasTextures';
import {
  createVibrantUniforms,
  createVibrantSkyDome,
  applyVibrantBlockShader,
  applyFloraSwayShader,
  createVibrantWaterMaterial,
  createWaterfallMaterial,
  createGlowHaloTexture,
} from './vibrantShaders';
import {
  inPondArea,
  onPondBridge,
  createPlayerWaterState,
  getMoveSpeedMultiplier,
  stepPlayerVerticalPhysics,
} from './waterPhysics';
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
  // Four single-sided quads (front + back for each diagonal) so normals always point upward without dark backface inversion.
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

export default function createVoxelWorld(host, callbacks, options = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#6daaf8', 0.0032);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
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
  // Hidden until shaders are compiled and the first frame is drawn, so the sky-colored backdrop shows instead of black.
  canvas.style.opacity = '0';
  canvas.style.transition = 'opacity 300ms ease';
  host.appendChild(canvas);

  const vibrant = createVibrantUniforms();
  const skyDome = createVibrantSkyDome(vibrant);
  scene.add(skyDome.mesh);

  const camera = new THREE.PerspectiveCamera(49, 1, 0.1, 240);
  camera.rotation.order = 'YXZ';
  camera.position.set(54, 46, 65);
  camera.lookAt(0, 0, 0);

  const ambient = new THREE.HemisphereLight('#ebf5ff', '#7ca664', 2.45);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight('#fff1d6', 3.1);
  sun.position.set(-36, 39, 44);
  vibrant.uSunDir.value.copy(sun.position).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 150 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const panelGeometry = new THREE.PlaneGeometry(1, 1);
  const groundGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const crossGeometry = createCrossFloraGeometry();
  const flatOverlayGeometry = new THREE.PlaneGeometry(0.94, 0.94).rotateX(-Math.PI / 2);

  const materials = new Set([skyDome.material]);
  const textures = new Set();
  const pendingImages = new Set();
  const imageRequests = new Set(); // in-flight picture fetches, aborted on dispose
  const deferredImageLoads = []; // started once the first frame is drawn

  const charGeoSet = createCharacterGeometrySet(3);
  const armGeometry = skinGeometry(true, 4);
  const catGeoSet = createPetGeometrySet(false);
  const dogGeoSet = createPetGeometrySet(true);

  const batches = new Map();
  const groundTiles = new Map();
  const floraBatches = new Map();
  const flatFloraBatches = new Map();
  const pondTiles = [];
  const inPond = inPondArea;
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
    const map = gridToCanvasTexture(blockGrids[key], textures);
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
    const map = rgbaGridToCanvasTexture(floraGrids[key], textures);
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
  // Multi-material blocks list [sides, top, bottom] (or [sides, caps]); see capsGeometry below.
  const grassBlock = [grassSide, grass, dirt];
  const grassLightBlock = [grassSide, grassLight, dirt];
  const stone = texturedMaterial('stone', { sheen: 0.2 });
  const mossyStone = texturedMaterial('mossyStone', { sheen: 0.16 });
  const cobblestone = texturedMaterial('cobblestone', { sheen: 0.18 });
  const stoneLight = texturedMaterial('stoneLight', { sheen: 0.24 });
  const path = texturedMaterial('path', { sheen: 0.14 });
  const pathLight = texturedMaterial('pathLight', { sheen: 0.14 });
  const wood = texturedMaterial('wood', { sheen: 0.08 });
  const timber = texturedMaterial('timber', { sheen: 0.06 });
  const logTop = texturedMaterial('logTop', { sheen: 0.05 });
  const logBlock = [timber, logTop];
  const planks = texturedMaterial('planks', { sheen: 0.1 });
  const sprucePlanks = texturedMaterial('sprucePlanks', { sheen: 0.1 });
  const bookshelfSide = texturedMaterial('bookshelf', { sheen: 0.08 });
  const bookshelfBlock = [bookshelfSide, planks];
  const craftingSide = texturedMaterial('craftingSide', { sheen: 0.08 });
  const craftingTop = texturedMaterial('craftingTop', { sheen: 0.08 });
  const craftingBlock = [craftingSide, craftingTop, planks];
  const cream = texturedMaterial('cream', { sheen: 0.08 });
  const roof = texturedMaterial('roof', { sheen: 0.28 });
  const roofTile = texturedMaterial('roofTile', { sheen: 0.3 });
  const vermilion = texturedMaterial('vermilion', { sheen: 0.16 });
  const glassTex = rgbaGridToCanvasTexture(floraGrids.glass, textures);
  const glassMat = new THREE.MeshLambertMaterial({ map: glassTex, transparent: true, opacity: 0.9, alphaTest: 0.05, side: THREE.DoubleSide, forceSinglePass: true });
  applyVibrantBlockShader(glassMat, vibrant, { sheen: 0.5 });
  materials.add(glassMat);

  const blossoms = [
    texturedMaterial('blossom0', { sheen: 0.04, foliageSway: 0.025, subsurface: 0.55 }),
    texturedMaterial('blossom1', { sheen: 0.04, foliageSway: 0.028, subsurface: 0.58 }),
    texturedMaterial('blossom2', { sheen: 0.04, foliageSway: 0.03, subsurface: 0.62 }),
  ];
  const leaves = [
    texturedMaterial('leaf0', { sheen: 0.06, foliageSway: 0.02, subsurface: 0.45 }),
    texturedMaterial('leaf1', { sheen: 0.06, foliageSway: 0.022, subsurface: 0.48 }),
    texturedMaterial('leaf2', { sheen: 0.06, foliageSway: 0.025, subsurface: 0.5 }),
  ];
  const gold = texturedMaterial('gold', { sheen: 0.65 });
  const dark = texturedMaterial('dark', { sheen: 0.22 });
  const purple = texturedMaterial('purple', { sheen: 0.05 });
  const red = texturedMaterial('red', { sheen: 0.05 });
  const white = texturedMaterial('white', { sheen: 0.05 });
  const water = createVibrantWaterMaterial(vibrant);
  materials.add(water);
  const waterfall = createWaterfallMaterial(vibrant);
  materials.add(waterfall);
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

  const glowHaloTexture = createGlowHaloTexture(textures);
  // All halos are drawn as one instanced mesh whose quads always face the camera, like sprites.
  const glowHaloMaterial = new THREE.MeshBasicMaterial({
    map: glowHaloTexture,
    color: '#ffc978',
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  glowHaloMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = modelViewMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 );
      mvPosition.xy += transformed.xy * vec2( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ) );
      gl_Position = projectionMatrix * mvPosition;`);
  };
  glowHaloMaterial.customProgramCacheKey = () => 'glow-halo-billboard';
  materials.add(glowHaloMaterial);

  function addGlowHalo(x, y, z, scale = 2.2) {
    glowHalos.push([x, y, z, scale]);
  }

  let station = null;
  function block(x, y, z, w, h, d, mat, solid = false, yawOverride = null) {
    const yaw = yawOverride !== null ? yawOverride : (station?.yaw || 0);
    if (station && yawOverride === null) ({ x, z } = destinationPoint(station, x - station.modelX, z - station.modelZ));
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push([x, y, z, w, h, d, yaw]);
    if (solid) obstacles.push(collisionBox(x, z, w, d, yaw));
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
      if (inPond(x, z)) { pondTiles.push([x, z]); continue; }
      const onPath = isWorldPath(x, z);
      const useLight = onPath ? random() > 0.45 : random() > 0.3;
      const tileMaterial = onPath ? (useLight ? path : pathLight) : (useLight ? grass : grassLight);
      const edge = Math.abs(x) === islandBounds.x || Math.abs(z) === islandBounds.z || Math.abs(x) + Math.abs(z) === islandBounds.diagonal;
      if (edge) {
        const edgeMat = onPath ? tileMaterial : (useLight ? grassBlock : grassLightBlock);
        block(x, -0.5, z, 1, 1, 1, edgeMat);
        block(x, -1.5, z, 1, 1, 1, dirt);
        block(x * 0.98, -2.55, z * 0.98, 1, 1.1 + random() * 0.7, 1, random() > 0.65 ? mossyStone : cobblestone);
      } else {
        if (!groundTiles.has(tileMaterial)) groundTiles.set(tileMaterial, []);
        groundTiles.get(tileMaterial).push([x, z]);
      }
    }
  }
  block(0, -1.8, 0, 61, 2.5, 55, dirt);
  block(0, -3.6, 0, 55, 1.8, 49, cobblestone);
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
      ctx.fillStyle = '#3c8527'; ctx.fillRect(54, 48, 96, 96);
      ctx.save(); ctx.translate(66, 60); ctx.scale(3, 3); ctx.fillStyle = '#fff5dc';
      ctx.fill(new Path2D(pixelPaths[station.icon]), 'evenodd'); ctx.restore();
      [-0.34, 0.34].forEach(offset => block(x + width * offset, y + width * tile.height / 2048 + 0.15, z, 0.08, 0.36, 0.08, dark));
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
    // Pictures load after the first frame and decode off the main thread.
    deferredImageLoads.push(() => decodePicture(src).then(picture => {
      if (disposed) { picture.close?.(); return; }
      const pw = picture.naturalWidth || picture.width, ph = picture.naturalHeight || picture.height;
      const scale = Math.min(672 / pw, (h - 126) / ph);
      const w = pw * scale, imageHeight = ph * scale;
      ctx.drawImage(picture, (768 - w) / 2, 38 + (h - 126 - imageHeight) / 2, w, imageHeight);
      picture.close?.();
      texture.needsUpdate = true; requestRender();
    }).catch(() => { /* The empty frame and its title stay visible. */ }));
  }

  /** Fetches and decodes an image without blocking the main thread (falls back to <img> where unsupported). */
  function decodePicture(src) {
    if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function' || typeof AbortController !== 'function') {
      return new Promise((resolve, reject) => {
        const picture = new Image(); pendingImages.add(picture);
        picture.decoding = 'async';
        picture.onload = () => { pendingImages.delete(picture); resolve(picture); };
        picture.onerror = () => { pendingImages.delete(picture); reject(new Error(`Could not load ${src}`)); };
        picture.src = src;
      });
    }
    const controller = new AbortController(); imageRequests.add(controller);
    return fetch(src, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(`Could not load ${src}`); return response.blob(); })
      .then(blob => createImageBitmap(blob))
      .finally(() => imageRequests.delete(controller));
  }

  function skinMaterial(src, color = '#ffffff', { castsShadow = false } = {}) {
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
      if (castsShadow) shadowDirty = true;
      requestRender();
    };
    picture.onerror = () => pendingImages.delete(picture);
    picture.src = src;
    return mat;
  }

  const playerMaterial = skinMaterial(playerSkin);
  function makeNameTagSprite(name, width = 1.25) {
    const label = document.createElement('canvas'); label.width = 256; label.height = 48;
    const ctx = label.getContext('2d');
    ctx.font = '24px Minecraft, monospace';
    const textW = Math.min(232, Math.max(96, Math.ceil(ctx.measureText(name).width) + 28));
    const left = Math.round((256 - textW) / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(left, 4, textW, 40);
    ctx.fillStyle = '#3f3f3f'; ctx.textAlign = 'center'; ctx.fillText(name, 130, 34);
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
    block(x, 1.1, z, width, 0.22, 1.15, planks, true);
    [-1, 1].forEach(side => [-0.4, 0.4].forEach(dz => block(x + side * (width / 2 - 0.16), 0.62, z + dz, 0.22, 0.92, 0.22, timber)));
    block(x, 0.88, z - 0.38, width - 0.28, 0.34, 0.34, wood);
    block(x, 0.88, z - 0.19, 0.24, 0.08, 0.06, gold);
  }

  function book(x, y, z, color, height = 0.6) {
    block(x, y, z, 0.3, height, 0.52, color);
    block(x, y, z + 0.27, 0.23, height - 0.09, 0.03, cream);
    block(x, y + height * 0.27, z + 0.29, 0.25, 0.03, 0.03, gold);
    block(x, y - height * 0.27, z + 0.29, 0.25, 0.03, 0.03, gold);
  }

  function bonsai(x, y, z) {
    block(x, y + 0.14, z, 0.55, 0.28, 0.45, vermilion);
    block(x, y + 0.4, z, 0.14, 0.38, 0.14, timber);
    block(x - 0.12, y + 0.6, z, 0.6, 0.28, 0.48, leaves[1]);
    block(x + 0.14, y + 0.78, z, 0.42, 0.24, 0.38, leaves[2]);
  }

  function lamp(x, z) {
    block(x, 0.2, z, 0.9, 0.4, 0.9, mossyStone, true);
    block(x, 1.2, z, 0.4, 1.8, 0.4, cobblestone, true);
    block(x, 2.18, z, 0.8, 0.22, 0.8, stone);
    block(x, 2.52, z, 0.54, 0.54, 0.54, glow);
    [-0.3, 0.3].forEach(dx => [-0.3, 0.3].forEach(dz => block(x + dx, 2.52, z + dz, 0.12, 0.58, 0.12, dark)));
    block(x, 2.88, z, 1.05, 0.22, 1.05, roof);
    block(x, 3.08, z, 0.6, 0.2, 0.6, roofTile);
    lanterns.push(new THREE.Vector3(x, 2.55, z));
    addGlowHalo(x, 2.55, z, 2.5);
  }

  function hangingLanternPost(x, z, armDirX = 1) {
    block(x, 0.22, z, 0.6, 0.44, 0.6, cobblestone, true);
    block(x, 1.72, z, 0.3, 2.8, 0.3, logBlock, true);
    block(x + armDirX * 0.48, 2.98, z, 1.2, 0.22, 0.22, planks);
    const lx = x + armDirX * 0.88;
    block(lx, 2.74, z, 0.08, 0.3, 0.08, dark);
    block(lx, 2.54, z, 0.44, 0.12, 0.44, dark);
    block(lx, 2.3, z, 0.36, 0.38, 0.36, glow);
    block(lx, 2.08, z, 0.4, 0.1, 0.4, dark);
    lanterns.push(new THREE.Vector3(lx, 2.3, z));
    addGlowHalo(lx, 2.3, z, 2.1);
  }

  function parkBench(x, z, yaw = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const place = (lx, ly, lz, w, h, d, mat, solid = false) => {
      block(x + lx * cos + lz * sin, ly, z - lx * sin + lz * cos, w, h, d, mat, solid, yaw);
    };
    place(0, 0.44, 0, 2.1, 0.18, 0.72, planks, true);
    place(0, 0.86, -0.28, 2.1, 0.48, 0.16, sprucePlanks);
    [-0.84, 0.84].forEach(ox => {
      place(ox, 0.22, 0.2, 0.2, 0.44, 0.2, timber);
      place(ox, 0.5, -0.24, 0.2, 1.0, 0.2, timber);
      place(ox, 0.64, 0.02, 0.18, 0.14, 0.64, wood);
    });
  }

  function flowerBox(x, z, yaw = 0, flowers = [poppyMat, dandelionMat, cornflowerMat]) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    block(x, 0.26, z, 1.7, 0.52, 0.68, sprucePlanks, true, yaw);
    block(x, 0.53, z, 1.48, 0.06, 0.48, dirt, false, yaw);
    [-0.48, 0, 0.48].forEach((offset, idx) => {
      addFlora(flowers[idx % flowers.length], x + offset * cos, 0.54, z - offset * sin, 0.66, random() * Math.PI);
    });
  }

  function cherryTree(x, z, height = 4.8) {
    block(x, height / 2, z, 0.85, height, 0.85, logBlock, true);
    block(x, height - 1.1, z, 3.4, 0.5, 0.55, timber);
    block(x, height - 0.4, z, 5.2, 1.4, 4.6, blossoms[0]);
    block(x - 0.55, height + 0.65, z + 0.15, 4.5, 1.0, 4.1, blossoms[1]);
    block(x + 0.2, height + 1.4, z, 2.9, 0.7, 2.8, blossoms[2]);
    block(x - 2.3, height - 0.75, z + 0.7, 1.3, 1.0, 1.8, blossoms[1]);
    block(x + 2.2, height - 0.65, z - 0.5, 1.2, 0.9, 1.7, blossoms[2]);
    for (let i = 0; i < 16; i++) {
      const px = x + (random() - 0.5) * 6.8;
      const pz = z + (random() - 0.5) * 6.4;
      if (inPond(px, pz) || isWorldPath(Math.round(px), Math.round(pz)) || Math.abs(px) + Math.abs(pz) > islandBounds.diagonal - 2) continue;
      addFlatFlora(pinkPetalsMat, px, 0.02, pz, 0.78 + random() * 0.35, Math.floor(random() * 4) * (Math.PI / 2));
    }
  }

  // =========================================================================
  // Authentic Blocky Minecraft Cottage & Pavilion Builders
  // =========================================================================
  function minecraftRoof(x, y, z, width, depth, trimMat = cobblestone, innerMat = sprucePlanks, ridgeMat = timber) {
    const steps = 5;
    const stepH = 0.44;
    for (let i = 0; i < steps; i++) {
      const w = width - i * 1.35;
      if (w < 1.2) break;
      const top = y + i * stepH;
      // Inner stepped stair roof planks
      block(x, top, z, w, stepH, depth - 0.55, innerMat);
      // Iconic Minecraft overhanging front & back gable trim stairs
      [-1, 1].forEach(side => {
        block(x - (w / 2 - 0.32), top, z + side * (depth / 2 - 0.18), 0.68, stepH + 0.04, 0.58, trimMat);
        block(x + (w / 2 - 0.32), top, z + side * (depth / 2 - 0.18), 0.68, stepH + 0.04, 0.58, trimMat);
      });
      // Solid gable triangle infill under the stepped eaves
      if (i > 0 && w > 2.0) {
        block(x, top - 0.18, z - depth / 2 + 0.65, w - 1.2, stepH, 0.45, planks);
        block(x, top - 0.18, z + depth / 2 - 0.65, w - 1.2, stepH, 0.45, planks);
      }
    }
    const peakY = y + steps * stepH;
    block(x, peakY - 0.14, z, 1.35, 0.42, depth + 0.35, trimMat);
    block(x, peakY + 0.14, z, 0.65, 0.28, depth + 0.55, ridgeMat);
  }

  function minecraftPorchLantern(x, y, z) {
    block(x, y + 0.22, z, 0.08, 0.3, 0.08, dark);
    block(x, y, z, 0.34, 0.36, 0.34, glow);
    block(x, y - 0.2, z, 0.38, 0.08, 0.38, dark);
    const worldPos = station ? destinationPoint(station, x - station.modelX, z - station.modelZ) : { x, z };
    lanterns.push(new THREE.Vector3(worldPos.x, y, worldPos.z));
    addGlowHalo(worldPos.x, y, worldPos.z, 1.9);
  }

  const chimneySmokes = [];

  function minecraftCottage(x, z, name, { roofTrim = cobblestone, roofInner = sprucePlanks, chimney = false } = {}) {
    // Blocky cobblestone & mossy stone foundation + oak plank floor
    block(x, 0.14, z, 8.8, 0.28, 7.0, cobblestone);
    block(x, 0.26, z + 0.1, 7.8, 0.16, 6.2, planks);
    // Front cobblestone porch steps
    block(x, 0.12, z + 3.9, 3.6, 0.24, 1.0, stoneLight);
    block(x, 0.22, z + 3.45, 3.6, 0.22, 0.55, planks);

    // Full-block vertical Oak Log corner pillars (with log top rings!)
    [-3.7, 3.7].forEach(dx => {
      [-2.65, 2.75].forEach(dz => {
        block(x + dx, 0.45, z + dz, 0.72, 0.5, 0.72, mossyStone, true);
        block(x + dx, 2.05, z + dz, 0.62, 3.2, 0.62, logBlock, true);
      });
    });

    // Back wall: cobblestone lower course + oak planks upper + recessed Minecraft glass window
    block(x, 0.72, z - 2.65, 6.8, 0.9, 0.52, cobblestone, true);
    block(x, 2.38, z - 2.65, 6.8, 2.45, 0.48, planks, true);
    block(x, 3.5, z - 2.65, 7.8, 0.42, 0.56, timber);

    // Left & Right side walls with recessed 16x16 Minecraft Glass windows & wooden shutters
    [-3.65, 3.65].forEach(dx => {
      block(x + dx, 0.72, z + 0.05, 0.52, 0.9, 4.9, cobblestone, true);
      block(x + dx, 2.98, z + 0.05, 0.52, 1.2, 4.9, planks, true);
      [-1.55, 1.65].forEach(dz => block(x + dx, 1.8, z + dz, 0.5, 1.3, 1.5, planks, true));
      // Authentic 16x16 Minecraft Glass window pane + oak sill + spruce shutters
      block(x + dx, 1.82, z + 0.05, 0.18, 1.25, 1.85, glassMat);
      block(x + dx + Math.sign(dx) * 0.28, 1.16, z + 0.05, 0.34, 0.18, 2.1, sprucePlanks);
      [-1.08, 1.18].forEach(dz => block(x + dx + Math.sign(dx) * 0.22, 1.82, z + dz, 0.14, 1.32, 0.36, sprucePlanks));
    });

    // Front wall flanking wide open doorway + Minecraft glass windows + porch fences
    [-2.5, 2.5].forEach(dx => {
      block(x + dx, 0.72, z + 2.65, 2.0, 0.9, 0.5, cobblestone, true);
      block(x + dx, 2.98, z + 2.65, 2.0, 1.2, 0.48, planks, true);
      block(x + dx, 1.82, z + 2.65, 1.35, 1.25, 0.18, glassMat);
      // Porch fence & railing
      block(x + dx, 0.92, z + 3.45, 1.9, 0.18, 0.18, planks, true);
      [-0.72, 0.72].forEach(ox => block(x + dx + ox, 0.62, z + 3.45, 0.22, 0.85, 0.22, timber, true));
    });
    // Doorway oak lintel beam & hanging Minecraft porch lanterns
    block(x, 3.42, z + 2.75, 7.8, 0.44, 0.56, timber);
    minecraftPorchLantern(x - 2.35, 2.9, z + 3.4);
    minecraftPorchLantern(x + 2.35, 2.9, z + 3.4);

    // Iconic stepped Minecraft Gable Roof!
    minecraftRoof(x, 3.78, z + 0.1, 9.6, 7.6, roofTrim, roofInner, timber);

    if (chimney) {
      block(x + 2.45, 4.75, z - 1.45, 1.1, 2.6, 1.1, cobblestone);
      block(x + 2.45, 6.1, z - 1.45, 1.3, 0.28, 1.3, stone);
      const chPos = station ? destinationPoint(station, (x + 2.45) - station.modelX, (z - 1.45) - station.modelZ) : { x: x + 2.45, z: z - 1.45 };
      chimneySmokes.push({ x: chPos.x, y: 6.3, z: chPos.z });
    }

    sign(name, x, 3.12, z + 3.85, 3.9);
  }

  // Cherry trees around the island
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
  hangingLanternPost(-22.4, 6.0, -1);
  hangingLanternPost(11.2, -2.2, -1);

  // =========================================================================
  // Corelocked & kmbap's Cozy Romantic Campfire Date Nook!
  // =========================================================================
  const campX = -10.2, campZ = -1.4;
  // Mossy stepping stones inviting visitors from the central plaza straight to the campfire
  [[-6.8, -0.9], [-7.8, -1.1], [-8.8, -1.25]].forEach(([sx, sz]) => {
    block(sx, 0.03, sz, 0.85, 0.06, 0.85, random() > 0.5 ? mossyStone : stoneLight);
  });
  // Campfire stone ring & crossed logs
  block(campX, 0.06, campZ, 1.65, 0.12, 1.65, mossyStone, true);
  block(campX, 0.18, campZ, 1.2, 0.18, 0.32, timber, false, 0.35);
  block(campX, 0.18, campZ, 0.32, 0.18, 1.2, timber, false, 0.35);
  block(campX, 0.26, campZ, 1.1, 0.16, 0.28, wood, false, 1.12);
  block(campX, 0.26, campZ, 0.28, 0.16, 1.1, wood, false, 1.12);
  block(campX, 0.15, campZ, 0.65, 0.14, 0.65, glow);
  addGlowHalo(campX, 0.62, campZ, 3.2);

  // Cozy Double Oak Log Bench where Corelocked & kmbap sit side-by-side facing the campfire!
  const dateBenchX = campX - 1.95;
  const dateBenchZ = campZ;
  block(dateBenchX, 0.26, dateBenchZ, 0.62, 0.52, 2.35, logBlock, true);
  // Warm crimson wool picnic cushion on the bench
  block(dateBenchX + 0.04, 0.54, dateBenchZ, 0.52, 0.08, 1.95, red);

  // Cozy Stump Picnic Table with a real blocky Minecraft Cake (white frosting + red cherry dots!)
  const tableX = campX - 0.15;
  const tableZ = campZ - 1.75;
  block(tableX, 0.32, tableZ, 0.78, 0.64, 0.78, logBlock, true);
  block(tableX, 0.74, tableZ, 0.62, 0.24, 0.62, planks);
  block(tableX, 0.88, tableZ, 0.64, 0.09, 0.64, white);
  [[-0.14, -0.12], [0.14, -0.1], [0, 0.14], [-0.15, 0.12], [0.16, 0.11]].forEach(([cx, cz]) => {
    block(tableX + cx, 0.94, tableZ + cz, 0.09, 0.05, 0.09, red);
  });
  // Extra cozy log seat for visitors + warm lantern post + romantic flowers around the nook
  block(campX + 0.4, 0.26, campZ + 2.0, 1.75, 0.48, 0.52, logBlock, true, -0.2);
  hangingLanternPost(dateBenchX - 0.35, dateBenchZ - 1.75, 1);
  hangingLanternPost(campX + 1.8, campZ - 1.4, -1);

  // Chunky Blocky Minecraft Entrance Archway (z = 20)
  [-4, 4].forEach(x => {
    block(x, 0.3, 20, 1.35, 0.6, 1.35, mossyStone, true);
    block(x, 0.85, 20, 1.0, 0.7, 1.0, cobblestone, true);
    block(x, 3.4, 20, 0.85, 5.6, 0.85, vermilion, true);
  });
  block(0, 4.95, 20, 9.8, 0.55, 0.65, vermilion);
  block(0, 6.0, 20, 10.8, 0.62, 0.95, vermilion);
  block(0, 6.48, 20, 11.4, 0.42, 1.35, roof);
  [-5.2, 5.2].forEach(x => block(x, 6.72, 20, 1.35, 0.36, 1.35, roofTile));
  block(0, 5.5, 20, 0.45, 0.9, 0.55, timber);
  minecraftPorchLantern(-2.6, 4.35, 20);
  minecraftPorchLantern(2.6, 4.35, 20);

  // =========================================================================
  // 8 Portfolio Stations — Redesigned as Blocky Minecraft Builds (100% functional!)
  // =========================================================================
  station = destinations.find(place => place.id === 'projects');
  minecraftCottage(-11, -8, 'My work', { roofTrim: roof, roofInner: sprucePlanks });
  // Crafting table + stacked crates outside the workshop
  block(-6.35, 0.5, -9.2, 1.0, 1.0, 1.0, craftingBlock, true);
  block(-6.35, 1.35, -9.15, 0.7, 0.7, 0.7, planks, true);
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
  minecraftCottage(11, -8, 'About me', { roofTrim: cobblestone, roofInner: sprucePlanks, chimney: true });
  // Real Minecraft Bookshelf blocks + crafting bench + portrait & desk inside the player cottage
  block(13.2, 1.2, -9.9, 2.0, 2.0, 0.85, bookshelfBlock, true);
  block(8.4, 0.75, -9.9, 0.95, 0.95, 0.95, craftingBlock, true);
  framedImage(portrait, 'Cedric Palapuz', 10.6, 2.1, -10.22, 1.35, 1.75);
  desk(12.2, -6.9, 1.7);
  bonsai(12.6, 1.22, -7.0);
  book(11.7, 1.5, -6.9, purple, 0.55);

  // Achievement Gallery — Blocky Stone-Brick & Quartz Trophy Hall
  station = destinations.find(place => place.id === 'certificates');
  block(0, 0.22, -16, 11.2, 0.44, 3.6, cobblestone);
  block(0, 2.4, -16.1, 10.2, 4.4, 0.85, stone, true);
  [-4.9, 4.9].forEach(x => {
    block(x, 0.45, -15.7, 0.95, 0.6, 0.95, mossyStone, true);
    block(x, 2.55, -15.7, 0.72, 4.8, 0.72, logBlock, true);
  });
  minecraftRoof(0, 4.95, -15.9, 12.0, 4.4, roof, stoneLight, timber);
  minecraftPorchLantern(-4.2, 4.15, -14.4);
  minecraftPorchLantern(4.2, 4.15, -14.4);
  [-3, 0, 3].forEach((x, i) => {
    block(x, 2.35, -15.55, 2.45, 2.45, 0.32, timber);
    framedImage([csharp, award, powerbi][i], ['C#', 'Inabel 2026', 'Power BI'][i], x, 2.35, -15.32, 2.15, 2.1);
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

  // Crafting & Smithing Pavilion (What I use)
  station = destinations.find(place => place.id === 'skills');
  block(-12, 0.14, 5, 7.4, 0.28, 5.6, cobblestone);
  block(-12, 0.28, 5, 6.6, 0.16, 4.8, planks);
  [-15.0, -9.0].forEach(x => [3.0, 7.0].forEach(z => {
    block(x, 0.42, z, 0.72, 0.44, 0.72, mossyStone, true);
    block(x, 1.95, z, 0.56, 3.4, 0.56, logBlock, true);
  }));
  block(-12, 3.4, 7.0, 6.6, 0.4, 0.48, timber);
  minecraftRoof(-12, 3.75, 5, 8.2, 6.4, cobblestone, sprucePlanks, timber);
  minecraftPorchLantern(-14.2, 2.95, 7.0);
  minecraftPorchLantern(-9.8, 2.95, 7.0);
  block(-14.6, 0.8, 5.0, 0.95, 0.95, 0.95, craftingBlock, true);
  desk(-12, 5, 3.7);
  block(-12.4, 1.24, 5.15, 1.35, 0.1, 0.8, dark);
  block(-12.4, 1.62, 4.88, 1.35, 0.68, 0.1, dark);
  sign(`{ ${currentStack[currentStack.length - 1]} }`, -12.4, 1.64, 4.96, 1.15);
  for (let key = 0; key < 9; key++) block(-12.92 + key * 0.13, 1.3, 5.2, 0.075, 0.025, 0.3, stoneLight);
  book(-10.95, 1.52, 4.85, purple, 0.64);
  book(-11.32, 1.48, 4.85, red, 0.56);
  bonsai(-13.35, 1.22, 4.8);
  currentStack.slice(0, -1).forEach((label, i) => {
    const x = -13.65 + (i % 3) * 1.65, y = 2.82 - Math.floor(i / 3) * 0.52;
    block(x, y, 3.35, 1.5, 0.44, 0.18, timber);
    sign(label, x, y, 3.46, 1.35);
  });
  sign('What I use', -12, 3.05, 7.9, 3.9);

  // Minecraft Bookshelf & Lectern Library (My resume)
  station = destinations.find(place => place.id === 'resume');
  block(12, 0.14, 5, 7.8, 0.28, 5.6, cobblestone);
  block(12, 0.28, 5, 7.0, 0.16, 4.8, planks);
  [8.6, 15.4].forEach(x => [2.9, 7.1].forEach(z => {
    block(x, 0.42, z, 0.72, 0.44, 0.72, mossyStone, true);
    block(x, 2.0, z, 0.56, 3.5, 0.56, logBlock, true);
  }));
  // Authentic 3-block-tall Minecraft Bookshelf wall!
  block(12, 1.82, 3.85, 6.0, 3.0, 0.92, bookshelfBlock, true);
  block(12, 3.45, 7.1, 7.2, 0.42, 0.48, timber);
  minecraftRoof(12, 3.82, 5, 8.6, 6.6, roof, planks, timber);
  minecraftPorchLantern(9.4, 3.0, 7.1);
  minecraftPorchLantern(14.6, 3.0, 7.1);
  sign('My resume', 12, 3.12, 8.05, 3.9);
  // Blocky Minecraft Lectern with open Book & Quill
  block(12, 0.28, 6.5, 1.25, 0.24, 1.25, planks, true);
  block(12, 0.82, 6.5, 0.65, 0.9, 0.65, timber, true);
  block(12, 1.32, 6.5, 1.65, 0.18, 1.15, planks);
  block(12, 1.44, 6.5, 1.45, 0.08, 0.98, red);
  [-0.35, 0.35].forEach(offset => {
    block(12 + offset, 1.5, 6.5, 0.64, 0.08, 0.86, cream);
    for (let line = 0; line < 5; line++) block(12 + offset, 1.55, 6.22 + line * 0.13, 0.44, 0.016, 0.03, wood);
  });
  block(12, 1.55, 6.5, 0.06, 0.03, 0.9, timber);
  sign('Cedric Palapuz', 12, 0.82, 7.18, 1.4);

  // Village Post Cottage (Let's talk)
  station = destinations.find(place => place.id === 'contact');
  minecraftCottage(6, 14, 'Let’s talk', { roofTrim: cobblestone, roofInner: vermilion });
  desk(6, 14, 3.2);
  block(5.65, 1.24, 14.15, 0.9, 0.06, 0.65, cream);
  block(5.92, 1.275, 13.97, 0.16, 0.025, 0.14, vermilion);
  for (let line = 0; line < 3; line++) block(5.5, 1.277, 14.05 + line * 0.12, 0.35, 0.02, 0.025, timber);
  block(6.4, 1.3, 14.1, 0.19, 0.2, 0.19, dark);
  block(6.4, 1.57, 14.1, 0.05, 0.5, 0.05, wood);
  bonsai(7.05, 1.22, 13.92);
  block(8.5, 0.67, 13.3, 0.28, 1.25, 0.28, timber, true);
  block(8.5, 1.6, 13.3, 0.95, 0.95, 0.75, vermilion, true);
  block(8.5, 2.14, 13.3, 1.15, 0.22, 0.95, roof);
  block(8.5, 1.8, 13.7, 0.6, 0.12, 0.05, dark);
  sign('Letters', 8.5, 1.47, 13.74, 0.65);

  // Redstone Arcade Pavilion (Games)
  station = destinations.find(place => place.id === 'arcade');
  block(-9, 0.14, 14, 7.6, 0.28, 5.8, cobblestone);
  block(-9, 0.28, 14, 6.8, 0.16, 5.0, planks);
  [-12.2, -5.8].forEach(x => [11.9, 16.1].forEach(z => {
    block(x, 0.42, z, 0.72, 0.44, 0.72, mossyStone, true);
    block(x, 1.95, z, 0.56, 3.4, 0.56, logBlock, true);
  }));
  block(-9, 0.8, 11.9, 6.0, 1.0, 0.52, cobblestone, true);
  block(-9, 2.35, 11.9, 6.0, 2.1, 0.48, planks, true);
  block(-9, 3.4, 16.1, 6.8, 0.4, 0.48, timber);
  minecraftRoof(-9, 3.75, 14, 8.4, 6.6, roof, sprucePlanks, timber);
  minecraftPorchLantern(-11.4, 2.95, 16.1);
  minecraftPorchLantern(-6.6, 2.95, 16.1);
  [-11, -9, -7].forEach((x, i) => {
    block(x, 1.25, 14, 1.45, 2.2, 0.9, [leaves[0], wood, purple][i], true);
    block(x, 2.42, 14, 1.6, 0.18, 1.05, timber);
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
    block(x, 1.16, 14.6, 1.5, 0.16, 0.55, timber);
    block(x - 0.38, 1.33, 14.67, 0.08, 0.23, 0.08, dark);
    block(x - 0.38, 1.47, 14.67, 0.18, 0.14, 0.18, red);
    [0.12, 0.4].forEach(offset => block(x + offset, 1.26, 14.66, 0.15, 0.08, 0.15, offset < 0.2 ? gold : leaves[2]));
  });
  sign('Games', -9, 3.05, 17.05, 3.5);

  // GitHub Contribution Garden Shrine Wall (My GitHub)
  station = destinations.find(place => place.id === 'github');
  block(18, 1.85, -1, 7.6, 3.7, 0.6, cobblestone, true);
  [14.1, 21.9].forEach(x => {
    block(x, 0.4, -1, 0.9, 0.6, 0.95, mossyStone, true);
    block(x, 2.35, -1, 0.65, 4.3, 0.65, logBlock, true);
  });
  minecraftRoof(18, 4.45, -1, 9.2, 3.8, roof, stone, timber);
  minecraftPorchLantern(14.8, 3.6, 0.2);
  minecraftPorchLantern(21.2, 3.6, 0.2);
  block(18, 1.8, -0.66, 6.8, 3.2, 0.14, dark);
  sign('My GitHub', 18, 3.75, 0.55, 4.8, 'CORELOCKED');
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

  // Central Plaza Fountain with Flowing Animated Waterfall Streams!
  block(0, 0.28, 0, 4.2, 0.56, 4.2, stoneLight, true);
  block(0, 0.56, 0, 3.4, 0.14, 3.4, water);
  block(0, 1.05, 0, 0.95, 1.1, 0.95, mossyStone);
  block(0, 1.64, 0, 2.1, 0.26, 2.1, stoneLight);
  block(0, 1.79, 0, 1.75, 0.12, 1.75, water);
  // Flowing Minecraft waterfall curtains cascading from upper basin into lower pool
  [[0, 1.18, 0.95, 0.55, 1.15, 0.08], [0, 1.18, -0.95, 0.55, 1.15, 0.08], [0.95, 1.18, 0, 0.08, 1.15, 0.55], [-0.95, 1.18, 0, 0.08, 1.15, 0.55]].forEach(([fx, fy, fz, fw, fh, fd]) => {
    block(fx, fy, fz, fw, fh, fd, waterfall);
  });

  // Koi Pond (100% swimmable/walkable water — NO invisible solid walls!), Mossy Banks, Lily Pads & Bridge
  pondTiles.forEach(([x, z]) => {
    block(x, -0.62, z, 1, 0.28, 1, cobblestone);
    block(x, -0.1, z, 1, 0.08, 1, water, false);
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dz]) => {
      if (!inPond(x + dx, z + dz)) {
        block(x + dx * 0.5, -0.14, z + dz * 0.5, dx ? 0.32 : 1, 0.34, dz ? 0.32 : 1, random() > 0.45 ? mossyStone : stoneLight);
      }
    });
  });
  for (let z = 1; z <= 11; z++) block(-27, 0.06, z, 2.7, 0.12, 0.94, planks);
  [-28.45, -25.55].forEach(x => {
    block(x, 0.72, 6, 0.16, 0.16, 10.6, vermilion, true);
    [1, 3.5, 6, 8.5, 11].forEach(z => {
      block(x, 0.42, z, 0.2, 0.92, 0.2, vermilion, true);
      block(x, 0.92, z, 0.3, 0.14, 0.3, timber);
    });
  });
  [[-29.1, 4.2, 0.4], [-25.2, 7.9, 2.1], [-29.0, 7.4, 3.9], [-24.9, 4.6, 1.1], [-28.8, 9.1, 5.2]].forEach(([lx, lz, lyaw]) => {
    addFlatFlora(lilyPadMat, lx, -0.045, lz, 0.85, lyaw);
  });
  [[-31.1, 5.2], [-31.0, 6.8], [-23.1, 4.4], [-23.3, 8.3], [-25.8, 11.1]].forEach(([rx, rz]) => {
    for (let seg = 0; seg < 3; seg++) addFlora(tallGrassMat, rx, seg * 0.48, rz, 0.68, seg * 0.7);
  });

  // Lush Authentic Crossed-Plane Minecraft Short Grass, Tall Grass, Ferns & Biome Flower Meadows
  const flowerMats = [poppyMat, dandelionMat, cornflowerMat, alliumMat, daisyMat];
  const isClearMeadow = (x, z) => {
    if (inPond(x, z) || Math.abs(x) + Math.abs(z) > islandBounds.diagonal - 2.2) return false;
    if (Math.abs(x) > islandBounds.x - 1.5 || Math.abs(z) > islandBounds.z - 1.5) return false;
    if (isWorldPath(Math.round(x), Math.round(z)) || isWorldPath(x, z)) return false;
    if (Math.hypot(x - campX, z - campZ) < 3.4) return false;
    if (destinations.some(s => Math.hypot(s.x - x, s.z - z) < 5.6)) return false;
    return true;
  };

  for (let i = 0; i < 340; i++) {
    const gx = (random() - 0.5) * 66;
    const gz = (random() - 0.5) * 62;
    if (!isClearMeadow(gx, gz)) continue;
    const r = random();
    const grassMat = r < 0.56 ? shortGrassMat : (r < 0.84 ? tallGrassMat : fernMat);
    const scale = r < 0.56 ? 0.68 + random() * 0.26 : 0.8 + random() * 0.3;
    addFlora(grassMat, gx, 0, gz, scale, random() * Math.PI);
  }

  const flowerPatches = [
    [-4.8, 13.5, poppyMat, 8], [4.9, 13.2, cornflowerMat, 8],
    [-6.5, 6.8, dandelionMat, 7], [6.8, 7.2, daisyMat, 7],
    [-13.5, -1.5, poppyMat, 9], [11.5, -1.2, alliumMat, 9],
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

  // BoxGeometry draws each face as its own group. Reorder the faces as [+x, -x, +z, -z, +y, -y] so the four
  // sides are one group: a multi-material block then costs 2-3 draw calls instead of 6.
  const faceOrder = [0, 1, 4, 5, 2, 3];
  const sideFirstIndex = faceOrder.flatMap(face => Array.from(geometry.index.array.slice(face * 6, face * 6 + 6)));
  const capsGeometry = geometry.clone(); // groups: sides, top, bottom
  capsGeometry.setIndex(sideFirstIndex); capsGeometry.clearGroups();
  capsGeometry.addGroup(0, 24, 0); capsGeometry.addGroup(24, 6, 1); capsGeometry.addGroup(30, 6, 2);
  const sidesAndCapsGeometry = geometry.clone(); // groups: sides, top + bottom
  sidesAndCapsGeometry.setIndex(sideFirstIndex); sidesAndCapsGeometry.clearGroups();
  sidesAndCapsGeometry.addGroup(0, 24, 0); sidesAndCapsGeometry.addGroup(24, 12, 1);
  const blockGeometryFor = mat => !Array.isArray(mat) ? geometry : mat.length === 2 ? sidesAndCapsGeometry : capsGeometry;

  const dummy = new THREE.Object3D();
  batches.forEach((blocks, mat) => {
    const mesh = new THREE.InstancedMesh(blockGeometryFor(mat), mat, blocks.length);
    blocks.forEach(([x, y, z, w, h, d, yaw], i) => {
      dummy.position.set(x, y, z); dummy.scale.set(w, h, d); dummy.rotation.set(0, yaw, 0); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    const casts = mat !== cloudMaterial && mat !== water && mat !== waterfall && mat !== glow && mat !== glassMat;
    mesh.castShadow = casts;
    mesh.receiveShadow = mat !== cloudMaterial && mat !== glow && mat !== water && mat !== waterfall;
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
    mesh.receiveShadow = false;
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

  const haloMesh = new THREE.InstancedMesh(panelGeometry, glowHaloMaterial, glowHalos.length);
  glowHalos.forEach(([x, y, z, scale], i) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(scale, scale, 1); dummy.updateMatrix();
    haloMesh.setMatrixAt(i, dummy.matrix);
  });
  haloMesh.computeBoundingSphere();
  scene.add(haloMesh);

  // Freeze static architecture matrices before adding live animated entities!
  scene.traverse(object => {
    if ((object.isMesh || object.isPoints) && object !== skyDome.mesh && object !== playerArm) {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    }
  });

  // =========================================================================
  // Living World Layer: Campfire Flame & Smoke, Corelocked & kmbap Date,
  // Floating Pixel Hearts, Roaming Pets, Bees, Petals & Fireflies!
  // =========================================================================
  const dynamicGroup = new THREE.Group();
  scene.add(dynamicGroup);
  // With the roots frozen, only objects that move (matrixAutoUpdate or an explicit updateMatrix) recompute matrices.
  scene.matrixAutoUpdate = false; scene.updateMatrix();
  dynamicGroup.matrixAutoUpdate = false; dynamicGroup.updateMatrix();

  const campfireFlameMesh = new THREE.Mesh(crossGeometry, campfireFlameMat);
  campfireFlameMesh.position.set(campX, 0.24, campZ);
  campfireFlameMesh.scale.set(0.88, 0.98, 0.88);
  dynamicGroup.add(campfireFlameMesh);

  const campfireLight = new THREE.PointLight('#ff9b3d', 4.0, 14, 1.7);
  campfireLight.position.set(campX, 1.0, campZ);
  dynamicGroup.add(campfireLight);

  const smokeMaterial = flatMaterial('#dcd8d0', { basic: true, transparent: true, opacity: 0.34 });
  smokeMaterial.depthWrite = false; // puffs share one draw call, so they must not depth-reject each other
  const smokePuffs = [
    ...Array.from({ length: 6 }, (_, i) => ({ x: campX, y: 0.78, z: campZ, phase: i / 6, height: 2.8 })),
    ...chimneySmokes.flatMap(ch => Array.from({ length: 4 }, (_, i) => ({ x: ch.x, y: ch.y, z: ch.z, phase: i / 4, height: 2.6 }))),
  ];
  const smokeMesh = new THREE.InstancedMesh(geometry, smokeMaterial, smokePuffs.length);
  smokeMesh.frustumCulled = false;
  dynamicGroup.add(smokeMesh);
  // Reused every frame by the instanced smoke and bees.
  const tmpMatrix = new THREE.Matrix4(), tmpPosition = new THREE.Vector3(), tmpScale = new THREE.Vector3();
  const identityQuaternion = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0);

  // Corelocked & kmbap seated together side-by-side on the campfire log bench!
  const corelockedRig = createCharacterRig(charGeoSet, skinMaterial(corelockedSkin, '#ffffff', { castsShadow: true }));
  const corelockedTag = makeNameTagSprite('Corelocked', 1.25);
  corelockedTag.position.set(0, 2.28, 0);
  corelockedRig.root.add(corelockedTag);
  const heldPoppy = new THREE.InstancedMesh(crossGeometry, poppyMat, 1);
  heldPoppy.setMatrixAt(0, new THREE.Matrix4());
  heldPoppy.computeBoundingSphere();
  heldPoppy.scale.setScalar(0.36);
  heldPoppy.position.set(0, -0.62, 0.14);
  heldPoppy.rotation.x = 0.65;
  corelockedRig.leftArm.add(heldPoppy);
  corelockedRig.root.position.set(dateBenchX + 0.08, -0.18, dateBenchZ - 0.52);
  corelockedRig.root.rotation.y = Math.PI / 2 - 0.14;
  dynamicGroup.add(corelockedRig.root);

  const kmbapRig = createCharacterRig(charGeoSet, skinMaterial(kmbapSkin, '#ffffff', { castsShadow: true }));
  const kmbapTag = makeNameTagSprite('kmbap', 1.12);
  kmbapTag.position.set(0, 2.28, 0);
  kmbapRig.root.add(kmbapTag);
  kmbapRig.root.position.set(dateBenchX + 0.08, -0.18, dateBenchZ + 0.52);
  kmbapRig.root.rotation.y = Math.PI / 2 + 0.14;
  dynamicGroup.add(kmbapRig.root);

  const lanternLights = Array.from({ length: 2 }, () => {
    const light = new THREE.PointLight('#ffd285', 0, 12, 1.75);
    scene.add(light);
    return light;
  });

  // Roaming Pets (Yuuki, Kuro, Luca, Spotted Wolf) exploring the whole island & visiting the campfire!
  const islandWaypoints = [
    [0, 7.5], [4.8, 5.2], [-4.8, 5.5], [0, 15.5],
    [-8.4, -0.6], [-8.8, 1.4], [7.5, -4.5], [-7.2, -4.5],
    [9.5, 3.5], [-9.8, 2.8], [3.5, 13.5], [-3.8, 13.5],
    [-18.5, 6.2], [12.5, -3.5], [2.5, -11.5], [-14.5, 11.5],
  ];

  const isActorWalkable = (x, z) => {
    if (inPond(x, z)) return onPondBridge(x, z);
    if (Math.hypot(x, z) < 3.2) return false;
    if (Math.hypot(x - campX, z - campZ) < 1.8) return false;
    if (destinations.some(s => Math.hypot(s.x - x, s.z - z) < 5.1)) return false;
    return canWalk(x, z, obstacles);
  };
  const petGroundHeightAt = (x, z) => (onPondBridge(x, z) ? 0.12 : 0);

  const blobShadowGeo = new THREE.CircleGeometry(0.45, 12).rotateX(-Math.PI / 2);
  const blobShadowMat = flatMaterial('#000000', { basic: true, transparent: true, opacity: 0.24 });

  const roamers = [];
  function spawnRoamingPet(dog, skinSrc, x, z, yaw, homeX, homeZ) {
    const rig = createPetRig(dog ? dogGeoSet : catGeoSet, skinMaterial(skinSrc), dog ? dogCollar : catCollar);
    rig.root.traverse(obj => { if (obj.isMesh) obj.castShadow = false; });
    const shadow = new THREE.Mesh(blobShadowGeo, blobShadowMat);
    shadow.position.set(0, 0.015, 0);
    rig.root.add(shadow);
    dynamicGroup.add(rig.root);
    const actor = createRoamer({
      id: `${dog ? 'dog' : 'cat'}-${roamers.length}`,
      kind: dog ? 'dog' : 'cat',
      x,
      z,
      yaw,
      homeX,
      homeZ,
      roamRadius: 20,
      waypoints: islandWaypoints,
      random,
    });
    applyPetPose(rig, actor);
    roamers.push({ actor, rig });
  }

  spawnRoamingPet(false, whiteCatSkin, 2.2, 12.6, -0.2, 3, 6);
  spawnRoamingPet(true, dogSkin, -2.1, 14.2, 0.25, -4, 8);
  spawnRoamingPet(false, brownCatSkin, -8.2, 0.6, 1.1, -8, 0);
  spawnRoamingPet(true, spottedDogSkin, 6.8, -2.8, -1.2, 6, -2);

  // Cute Blocky Minecraft Bees hovering among the flower meadows
  const beeBodyMat = flatMaterial('#f3c42e');
  const beeStripeMat = flatMaterial('#362516');
  const beeWingMat = flatMaterial('#eef7ff', { basic: true, transparent: true, opacity: 0.72 });
  beeWingMat.depthWrite = false; // wings share one draw call
  const beeMeadowAnchors = [[-4.8, 13.5], [4.9, 13.2], [-13.2, -1.5], [11.2, -1.2], [-20.5, 8.5]];
  const bees = beeMeadowAnchors.map(([bx, bz], idx) => ({
    position: new THREE.Vector3(bx, 1.05, bz), yaw: 0, cx: bx, cz: bz, phase: idx * 1.7 + random() * 2, radius: 1.4 + random() * 1.3,
  }));
  // Every bee part is an instance; part matrices are relative to the bee.
  const beePart = (x, y, z, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  const beeBodyLocal = beePart(0, 0, 0, 0.28, 0.24, 0.38);
  const beeStripeLocals = [-0.06, 0.08].map(sz => beePart(0, 0.002, sz, 0.29, 0.25, 0.065));
  const beeWingOffsets = [new THREE.Vector3(-0.14, 0.14, -0.02), new THREE.Vector3(0.14, 0.14, -0.02)];
  const beeWingScale = new THREE.Vector3(0.18, 0.02, 0.14), zAxis = new THREE.Vector3(0, 0, 1);
  const beeBodies = new THREE.InstancedMesh(geometry, beeBodyMat, bees.length);
  const beeStripes = new THREE.InstancedMesh(geometry, beeStripeMat, bees.length * 2);
  const beeWings = new THREE.InstancedMesh(geometry, beeWingMat, bees.length * 2);
  const beeMeshes = [beeBodies, beeStripes, beeWings];
  beeMeshes.forEach(mesh => { mesh.frustumCulled = false; dynamicGroup.add(mesh); });
  const beeWorld = new THREE.Matrix4(), beeQuaternion = new THREE.Quaternion(), wingQuaternion = new THREE.Quaternion(), wingLocal = new THREE.Matrix4();

  // Drifting Cherry Blossom Petals & Cozy Night Fireflies
  const petalCount = 55;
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
  const petalMaterial = new THREE.PointsMaterial({ color: '#ffb7d2', size: 0.13, transparent: true, opacity: 0.85 });
  materials.add(petalMaterial);
  dynamicGroup.add(new THREE.Points(petalGeometry, petalMaterial));

  const fireflyCount = 36;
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
  dynamicGroup.add(new THREE.Points(fireflyGeometry, fireflyMaterial));

  let running = false, disposed = false, suspended = Boolean(options.suspended), frame = 0, last = performance.now(), lastReport = 0;
  // Startup: nothing renders until every shader program is compiled (see `ready` below).
  let compiled = false, renderQueued = 0, shadowDirty = false;
  // Behind the welcome card the world is ambient scenery, so 30 fps looks the same and frees most of the main thread.
  const IDLE_FRAME_MS = 1000 / 30;
  let lastRenderAt = 0;
  let elapsed = 0;
  let currentDaylight = 1;
  const lastLanternSortPos = new THREE.Vector3(999, 999, 999);
  let walkCycle = 0, armBaseX = 0.6;
  let yaw = 0, pitch = 0, nearest = null, locked = false;
  let drag = null;
  let jumpPending = false, touchSwim = false;
  const waterState = createPlayerWaterState();
  const altKeys = new Set();
  let restoreLock = false, altUnlockPending = false;
  const keys = new Set();
  const touch = { x: 0, z: 0 };
  const position = { ...arrivalPosition };
  // matchMedia is too slow to call every frame; cache it and follow changes.
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let motionReduced = Boolean(motionQuery?.matches);
  const onMotionChange = event => { motionReduced = event.matches; if (!motionReduced) scheduleLoop(); };
  if (motionQuery?.addEventListener) motionQuery.addEventListener('change', onMotionChange); else motionQuery?.addListener?.(onMotionChange);
  const reducedMotion = () => motionReduced;

  function updateCampfireDate(t) {
    // Seated Minecraft pose + cozy couple animations: warming hands, gazing at each other, floating pixel hearts!
    const sway = Math.sin(t * 1.4) * 0.05;
    const gazePhase = Math.sin(t * 0.65);

    const applySeatedCouple = (rig, sideSign) => {
      // Legs bent forward nicely on the log bench
      rig.leftLeg.rotation.set(-1.46, 0, -0.06);
      rig.rightLeg.rotation.set(-1.46, 0, 0.06);

      // Arms warming toward campfire; Corelocked's inner arm gently holds out the poppy toward kmbap
      rig.rightArm.rotation.set(-0.72 + Math.sin(t * 2.1 + sideSign) * 0.06, 0, -0.08 - sway * 0.4);
      rig.leftArm.rotation.set(-0.78 + Math.cos(t * 1.9 - sideSign) * 0.06, 0, 0.08 + sway * 0.4);

      // Alternate gazing fondly at each other and admiring the warm campfire (or glancing at the visitor!)
      let headYaw = sideSign * (0.48 + gazePhase * 0.24);
      let headPitch = 0.08 + Math.sin(t * 1.2 + sideSign) * 0.06;
      if (running && Math.hypot(position.x - dateBenchX, position.z - dateBenchZ) < 4.5) {
        const dx = position.x - rig.root.position.x;
        const dz = position.z - rig.root.position.z;
        const rel = Math.atan2(dx, dz) - rig.root.rotation.y;
        const normRel = Math.atan2(Math.sin(rel), Math.cos(rel));
        if (Math.abs(normRel) < 1.2 && gazePhase < -0.1) {
          headYaw = Math.max(-0.7, Math.min(0.7, normRel));
          headPitch = -0.08;
        }
      }
      rig.head.rotation.set(headPitch, headYaw, sway * 0.5);
    };

    applySeatedCouple(corelockedRig, -1); // Corelocked at z - 0.52 looks toward +Z (kmbap)
    applySeatedCouple(kmbapRig, 1);       // kmbap at z + 0.52 looks toward -Z (Corelocked)
  }

  function updateWorldSimulation(dt) {
    elapsed += dt;
    vibrant.uTime.value = elapsed;

    const flicker = 0.88 + Math.sin(elapsed * 11.3) * 0.08 + Math.cos(elapsed * 17.7) * 0.06;
    campfireFlameMesh.scale.set(0.84 * flicker, 0.92 + Math.sin(elapsed * 13.0) * 0.1, 0.84 * flicker);
    campfireLight.intensity = (2.6 + (1 - currentDaylight) * 4.8) * flicker;
    smokePuffs.forEach((cfg, i) => {
      const p = (cfg.phase + elapsed * 0.22) % 1;
      tmpPosition.set(
        cfg.x + Math.sin(elapsed * 1.2 + p * 5.0) * 0.22 * p,
        cfg.y + p * cfg.height,
        cfg.z + Math.cos(elapsed * 1.0 + p * 4.5) * 0.18 * p
      );
      const s = 0.18 + p * 0.34;
      smokeMesh.setMatrixAt(i, tmpMatrix.compose(tmpPosition, identityQuaternion, tmpScale.set(s, s * 0.85, s)));
    });
    smokeMesh.instanceMatrix.needsUpdate = true;

    updateCampfireDate(elapsed);

    const playerRef = running ? position : null;
    roamers.forEach(entry => {
      stepRoamer(entry.actor, dt, {
        isWalkable: isActorWalkable,
        groundHeightAt: petGroundHeightAt,
        playerPosition: playerRef,
      });
      applyPetPose(entry.rig, entry.actor);
    });

    const beeVisible = currentDaylight > 0.25;
    beeMeshes.forEach(mesh => { mesh.visible = beeVisible; });
    if (beeVisible) {
      bees.forEach((bee, i) => {
        const t = elapsed * 0.85 + bee.phase;
        const nx = bee.cx + Math.cos(t) * bee.radius;
        const nz = bee.cz + Math.sin(t * 1.3) * bee.radius;
        const dx = nx - bee.position.x;
        const dz = nz - bee.position.z;
        bee.position.set(nx, 0.95 + Math.sin(elapsed * 3.4 + bee.phase) * 0.18, nz);
        if (Math.abs(dx) + Math.abs(dz) > 0.0001) bee.yaw = Math.atan2(dx, dz);
        beeWorld.compose(bee.position, beeQuaternion.setFromAxisAngle(yAxis, bee.yaw), tmpScale.set(1, 1, 1));
        beeBodies.setMatrixAt(i, tmpMatrix.multiplyMatrices(beeWorld, beeBodyLocal));
        beeStripeLocals.forEach((local, k) => beeStripes.setMatrixAt(i * 2 + k, tmpMatrix.multiplyMatrices(beeWorld, local)));
        const flap = Math.sin(elapsed * 28 + bee.phase) * 0.45;
        beeWingOffsets.forEach((offset, k) => {
          wingLocal.compose(offset, wingQuaternion.setFromAxisAngle(zAxis, k === 0 ? flap : -flap), beeWingScale);
          beeWings.setMatrixAt(i * 2 + k, tmpMatrix.multiplyMatrices(beeWorld, wingLocal));
        });
      });
      beeMeshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
    }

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
  }

  function render() {
    if (disposed || document.hidden || !compiled) return;
    skyDome.mesh.position.copy(camera.position);
    if (currentDaylight <= 0.85 && lastLanternSortPos.distanceToSquared(camera.position) > 2.25) {
      lastLanternSortPos.copy(camera.position);
      // The two lantern lights follow the two lanterns nearest the camera (single pass, no allocation).
      let first = null, second = null, firstD = Infinity, secondD = Infinity;
      for (const lantern of lanterns) {
        const d = lantern.distanceToSquared(camera.position);
        if (d < firstD) { second = first; secondD = firstD; first = lantern; firstD = d; }
        else if (d < secondD) { second = lantern; secondD = d; }
      }
      if (first) lanternLights[0].position.copy(first);
      if (second && lanternLights[1]) lanternLights[1].position.copy(second);
    }
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    renderer.render(scene, camera);
  }

  /** Coalesces off-loop redraws (image loads, lighting, contributions) into at most one per frame. */
  function requestRender() {
    if (disposed || !compiled || frame || renderQueued) return; // a running loop draws on its next tick anyway
    renderQueued = requestAnimationFrame(() => { renderQueued = 0; render(); });
  }

  function scheduleLoop() {
    if (compiled && !frame && !disposed && !suspended && !document.hidden && (running || !reducedMotion())) {
      last = performance.now();
      lastRenderAt = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  const canvasSize = new THREE.Vector2();
  function resize() {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    camera.aspect = width / height; camera.updateProjectionMatrix();
    armBaseX = camera.aspect * 0.36;
    playerArm.position.set(armBaseX, -0.68, -0.95); playerArm.updateMatrix();
    const maxDpr = width * height > 1280 * 720 ? 1.0 : 1.25;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const dprChanged = renderer.getPixelRatio() !== dpr;
    if (dprChanged) renderer.setPixelRatio(dpr);
    renderer.getSize(canvasSize);
    const sizeChanged = canvasSize.x !== Math.floor(width) || canvasSize.y !== Math.floor(height);
    if (sizeChanged) renderer.setSize(width, height);
    // Synchronous on purpose: ResizeObserver fires after rAF, and a resized but undrawn canvas would flash.
    if (dprChanged || sizeChanged) render();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function clearInput() { keys.clear(); touch.x = touch.z = 0; drag = null; jumpPending = false; touchSwim = false; }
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
    requestRender();
    scheduleLoop();
  }
  function pause() { stop(); callbacks.onPause(); }
  function interact() { if (running && nearest) { pause(); callbacks.onInteract(nearest.id); } }
  function jump() { if (running) jumpPending = true; }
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

  // Static per-world data used by the player each frame, computed once.
  const destinationEntrances = destinations.map(station => ({ station, entrance: destinationPoint(station, 0, 3.8) }));
  function canStepPlayer(nx, nz) {
    if (!canWalk(nx, nz, obstacles)) return false;
    for (const { actor } of roamers) {
      const rx = actor.x - nx, rz = actor.z - nz;
      if (rx * rx + rz * rz < 0.36) return false; // keep 0.6 away from pets
    }
    return true;
  }

  function tick(now) {
    frame = 0;
    if (disposed || suspended || document.hidden) return;
    if (running || !reducedMotion()) {
      frame = requestAnimationFrame(tick);
    }
    // Idle cap: skip vsyncs until ~33 ms passed; `last` is untouched so dt covers the skipped time.
    if (!running && now - lastRenderAt < IDLE_FRAME_MS - 4) return;
    lastRenderAt = now;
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
      const baseSpeed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7 : 4.5;
      const speed = baseSpeed * getMoveSpeedMultiplier(waterState) * dt;
      const dx = (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * speed;
      const dz = (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * speed;
      const prevX = position.x, prevZ = position.z;
      if (dx && canStepPlayer(position.x + dx, position.z)) position.x += dx;
      if (dz && canStepPlayer(position.x, position.z + dz)) position.z += dz;
      const moved = Math.hypot(position.x - prevX, position.z - prevZ);

      const nearBank = waterState.inWater && (
        !inPond(position.x + Math.sign(dx || 0) * 0.85, position.z)
        || !inPond(position.x, position.z + Math.sign(dz || 0) * 0.85)
        || onPondBridge(position.x + (dx ? Math.sign(dx) * 0.7 : 0), position.z)
      );
      const swimHeld = keys.has('Space') || touchSwim;
      const vPhys = stepPlayerVerticalPhysics(waterState, dt, {
        x: position.x,
        z: position.z,
        swimHeld,
        jumpTriggered: jumpPending,
        nearBank,
      });
      jumpPending = false;

      if (vPhys.splashed) {
        vibrant.uSplashCenter.value.set(position.x, 0, position.z);
        vibrant.uSplashStart.value = elapsed;
      }
      if (vPhys.inWater) {
        vibrant.uWakeCenter.value.set(position.x, 0, position.z);
        vibrant.uWake.value = moved > 0.001 ? 1.0 : 0.35;
      } else {
        vibrant.uWake.value *= Math.max(0, 1 - dt * 4);
      }

      if (moved > 0.0005 && (waterState.onGround || waterState.inWater)) {
        walkCycle += moved * (waterState.inWater ? 1.5 : 2.1);
        playerArm.position.set(armBaseX + Math.sin(walkCycle) * 0.038, -0.68 + Math.abs(Math.cos(walkCycle)) * 0.032, -0.95);
        playerArm.updateMatrix();
      } else if (walkCycle !== 0 && moved <= 0.0005) {
        walkCycle = 0;
        playerArm.position.set(armBaseX, -0.68, -0.95);
        playerArm.updateMatrix();
      }

      camera.position.set(position.x, 1.85 + vPhys.cameraOffsetY, position.z);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      const target = destinationEntrances.find(({ entrance }) => {
        const edx = entrance.x - position.x, edz = entrance.z - position.z;
        const distance = Math.hypot(edx, edz);
        return distance < 4.7 && (distance < 1.6 || (-Math.sin(yaw) * edx - Math.cos(yaw) * edz) / distance > -0.15);
      })?.station || null;
      if (target?.id !== nearest?.id) { nearest = target; callbacks.onNearby(target); }
      if (now - lastReport > 120) { lastReport = now; callbacks.onPosition({ ...position, yaw }); }
    }

    render();
  }

  const contributionShades = ['#3b4248', '#8ee878', '#52c445', '#2f9e34', '#1b6e24'].map(hex => new THREE.Color(hex));
  function applyLighting(daylight) {
    currentDaylight = daylight;
    vibrant.uDaylight.value = daylight;
    scene.fog.color.set('#0e1936').lerp(new THREE.Color('#6daaf8'), daylight);
    scene.fog.density = 0.0044 - daylight * 0.0014;
    ambient.color.set('#809cd8').lerp(new THREE.Color('#ebf5ff'), daylight);
    ambient.groundColor.set('#3b4c6e').lerp(new THREE.Color('#7ca664'), daylight);
    ambient.intensity = 1.25 + daylight * 1.35;
    sun.color.set('#a8c4ff').lerp(new THREE.Color('#fff1d6'), daylight);
    sun.intensity = 0.65 + daylight * 2.55;
    cloudMaterial.color.set('#2c3856').lerp(new THREE.Color('#ffffff'), daylight);
    starMaterial.opacity = Math.pow(1 - daylight, 1.2);
    starMaterial.visible = starMaterial.opacity > 0.01;
    moon.visible = daylight < 0.4;
    sunDisc.visible = daylight > 0.3;
    petalMaterial.opacity = 0.25 + daylight * 0.65;
    fireflyMaterial.opacity = Math.max(0, (0.72 - daylight) * 1.25);
    fireflyMaterial.visible = fireflyMaterial.opacity > 0.01;
    glowHaloMaterial.opacity = 0.24 + (1 - daylight) * 0.56;
    const lanternPower = daylight > 0.85 ? 0 : (1 - daylight) * 14.0;
    lanternLights.forEach(light => { light.intensity = lanternPower; });
    lastLanternSortPos.set(999, 999, 999);
    // No shadow pass needed: the sun and shadow camera never move, and depth does not depend on color.
  }

  applyLighting(options.daylight ?? 1);
  updateWorldSimulation(0); // place instanced smoke and bees (also the final pose when motion is reduced)
  const yieldTask = () => new Promise(resolve => setTimeout(resolve, 0));
  // Compiling ~20 shader programs synchronously froze the page for seconds. Compile them in parallel
  // (KHR_parallel_shader_compile), upload textures in short slices, and only then draw the first frame.
  const ready = (async () => {
    await yieldTask(); // end the scene-build task so the page can paint and respond
    if (disposed) return;
    try { await renderer.compileAsync(scene, camera); } catch { /* falls back to compiling on first render */ }
    const queue = [...textures].filter(texture => texture.version > 0); // skins that have not loaded yet upload later
    while (queue.length) {
      if (disposed) return;
      const sliceStart = performance.now();
      while (queue.length && performance.now() - sliceStart < 8) renderer.initTexture(queue.shift());
      await yieldTask();
    }
    if (disposed) return;
    compiled = true;
    render(); // also compiles the few shadow-depth programs and draws the shadow map once
    canvas.style.opacity = '';
    deferredImageLoads.splice(0).forEach(load => load());
    await yieldTask();
    scheduleLoop(); // no-op while a portfolio panel is open
  })();

  return {
    ready,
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
      applyLighting(daylight);
      requestRender();
    },
    setContributions(weeks = []) {
      for (let i = 0; i < 53 * 7; i++) garden.setColorAt(i, contributionShades[0]);
      weeks.slice(0, 53).forEach((week, index) => week.contributionDays.forEach(day => {
        if (day.weekday < 0 || day.weekday > 6) return;
        const n = day.contributionCount, level = n <= 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4;
        garden.setColorAt(index * 7 + day.weekday, contributionShades[level]);
      }));
      garden.instanceColor.needsUpdate = true; requestRender();
    },
    start() {
      camera.fov = 68; camera.updateProjectionMatrix();
      lastReport = 0;
      running = true; playerArm.visible = true; canvas.tabIndex = 0; clearInput(); canvas.focus(); requestLock();
      scheduleLoop();
    },
    pause: stop,
    move(x, z) { touch.x = x; touch.z = z; },
    jump,
    holdJump(active) { touchSwim = Boolean(active); if (touchSwim) jump(); },
    interact,
    travel(id) {
      const targetStation = destinations.find(s => s.id === id);
      if (!targetStation) return;
      Object.assign(position, destinationPoint(targetStation)); yaw = targetStation.yaw; pitch = 0;
      waterState.y = 0; waterState.vy = 0; waterState.inWater = false; waterState.onGround = true;
      camera.position.set(position.x, 1.85, position.z); camera.rotation.set(0, yaw, 0); requestRender();
    },
    dispose() {
      disposed = true; running = false; unlock(); cancelAnimationFrame(frame); cancelAnimationFrame(renderQueued); observer.disconnect();
      if (motionQuery?.removeEventListener) motionQuery.removeEventListener('change', onMotionChange); else motionQuery?.removeListener?.(onMotionChange);
      window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur);
      document.removeEventListener('pointerlockchange', lockchange); document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('pointerdown', pointerdown); canvas.removeEventListener('pointermove', pointermove);
      canvas.removeEventListener('pointerup', pointerup); canvas.removeEventListener('pointercancel', pointercancel);
      canvas.removeEventListener('click', click); canvas.removeEventListener('webglcontextlost', contextLost);
      scene.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      pendingImages.forEach(picture => { picture.onload = null; picture.onerror = null; picture.src = ''; }); pendingImages.clear();
      imageRequests.forEach(controller => controller.abort()); imageRequests.clear(); deferredImageLoads.length = 0;
      geometry.dispose(); capsGeometry.dispose(); sidesAndCapsGeometry.dispose(); panelGeometry.dispose(); groundGeometry.dispose(); crossGeometry.dispose(); flatOverlayGeometry.dispose();
      blobShadowGeo.dispose(); skyDome.geometry.dispose(); starGeometry.dispose(); petalGeometry.dispose(); fireflyGeometry.dispose();
      charGeoSet.dispose(); armGeometry.dispose(); catGeoSet.dispose(); dogGeoSet.dispose();
      materials.forEach(mat => mat.dispose()); textures.forEach(texture => texture.dispose());
      renderer.dispose(); canvas.remove();
    },
  };
}
