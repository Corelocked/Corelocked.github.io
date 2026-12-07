import { BoxGeometry, Group, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function skinBox(w, h, d, u, v, padding = 0, textureHeight = 64) {
  const box = new BoxGeometry((w + padding) / 16, (h + padding) / 16, (d + padding) / 16);
  const faces = [[u, v+d, d, h], [u+d+w, v+d, d, h], [u+d, v, w, d], [u+d+w, v, w, d], [u+d, v+d, w, h], [u+2*d+w, v+d, w, h]];
  faces.forEach(([x,y,width,height], face) => {
    for (let corner=0;corner<4;corner++) {
      box.attributes.uv.setXY(face*4+corner, (x+(corner%2)*width)/64, 1-(y+Math.floor(corner/2)*height)/textureHeight);
    }
  });
  return box;
}

function layeredPart(w, h, d, u, v, outerU, outerV, ox = 0, oy = 0, oz = 0) {
  const inner = skinBox(w, h, d, u, v).translate(ox / 16, oy / 16, oz / 16);
  const outer = skinBox(w, h, d, outerU, outerV, w === 8 && h === 8 ? 1 : 0.5).translate(ox / 16, oy / 16, oz / 16);
  const merged = mergeGeometries([inner, outer]);
  inner.dispose();
  outer.dispose();
  return merged;
}

export function skinGeometry(armOnly = false, armWidth = 3) {
  const parts = armOnly ? [[armWidth,12,4,40,16,40,32,0,0]] : [
    [8,8,8,0,0,32,0,0,28],
    [8,12,4,16,16,16,32,0,18],
    [armWidth,12,4,40,16,40,32,-4-armWidth/2,18],
    [armWidth,12,4,32,48,48,48,4+armWidth/2,18],
    [4,12,4,0,16,0,32,-2,6],
    [4,12,4,16,48,0,48,2,6],
  ];
  const boxes = parts.flatMap(([w,h,d,u,v,outerU,outerV,x,y]) => [
    skinBox(w,h,d,u,v).translate(x/16,y/16,0),
    skinBox(w,h,d,outerU,outerV,w===8 && h===8 ? 1 : 0.5).translate(x/16,y/16,0),
  ]);
  const merged = mergeGeometries(boxes);
  boxes.forEach(box => box.dispose());
  return merged;
}

export function createCharacterGeometrySet(armWidth = 3) {
  return {
    armWidth,
    head: layeredPart(8, 8, 8, 0, 0, 32, 0, 0, 4, 0),
    body: layeredPart(8, 12, 4, 16, 16, 16, 32, 0, 0, 0),
    rightArm: layeredPart(armWidth, 12, 4, 40, 16, 40, 32, 0, -4, 0),
    leftArm: layeredPart(armWidth, 12, 4, 32, 48, 48, 48, 0, -4, 0),
    rightLeg: layeredPart(4, 12, 4, 0, 16, 0, 32, 0, -6, 0),
    leftLeg: layeredPart(4, 12, 4, 16, 48, 0, 48, 0, -6, 0),
    dispose() {
      this.head.dispose();
      this.body.dispose();
      this.rightArm.dispose();
      this.leftArm.dispose();
      this.rightLeg.dispose();
      this.leftLeg.dispose();
    },
  };
}

export function createCharacterRig(geoSet, material) {
  const root = new Group();
  const makeMesh = geo => {
    const m = new Mesh(geo, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  const body = makeMesh(geoSet.body);
  body.position.set(0, 18 / 16, 0);
  root.add(body);

  const head = new Group();
  head.position.set(0, 24 / 16, 0);
  head.add(makeMesh(geoSet.head));
  root.add(head);

  const armOffset = (4 + geoSet.armWidth / 2) / 16;
  const rightArm = new Group();
  rightArm.position.set(-armOffset, 22 / 16, 0);
  rightArm.add(makeMesh(geoSet.rightArm));
  root.add(rightArm);

  const leftArm = new Group();
  leftArm.position.set(armOffset, 22 / 16, 0);
  leftArm.add(makeMesh(geoSet.leftArm));
  root.add(leftArm);

  const rightLeg = new Group();
  rightLeg.position.set(-2 / 16, 12 / 16, 0);
  rightLeg.add(makeMesh(geoSet.rightLeg));
  root.add(rightLeg);

  const leftLeg = new Group();
  leftLeg.position.set(2 / 16, 12 / 16, 0);
  leftLeg.add(makeMesh(geoSet.leftLeg));
  root.add(leftLeg);

  return { root, head, rightArm, leftArm, rightLeg, leftLeg };
}

// Vanilla cat/wolf cuboids and atlas regions, posed facing local +Z.
export function petGeometry(dog) {
  const parts = dog ? [
    [6,6,4,0,0,0,10.5,7], [3,3,4,0,10,0,9,10],
    [2,2,1,16,14,-2,14.5,6.5], [2,2,1,16,14,2,14.5,6.5],
    [6,9,6,18,14,0,10,-2,Math.PI/2], [8,6,7,21,0,0,10,3,Math.PI/2],
    ...[-1.5,1.5].flatMap(x=>[-7,4].map(z=>[2,8,2,0,18,x,4,z])),
    [2,8,2,9,18,0,12,-10,-0.8],
  ] : [
    [5,4,5,0,0,0,9,9.5], [3,2,2,0,24,0,8.016,12],
    [1,1,2,0,10,-1.5,11.5,8], [1,1,2,6,10,1.5,11.5,8],
    [4,16,6,20,0,0,7,-1,Math.PI/2],
    ...[-1.1,1.1].map(x=>[2,6,2,8,13,x,3,-7]),
    ...[-1.2,1.2].map(x=>[2,10,2,40,0,x,5.2,4]),
    [1,8,1,0,15,0,8,-9,-0.5], [1,8,1,4,15,0,14.5,-11.6,-0.25],
  ];
  const boxes=parts.map(([w,h,d,u,v,x,y,z,rotation=0])=>skinBox(w,h,d,u,v,0,32).rotateX(rotation).translate(x/16,y/16,z/16));
  const merged=mergeGeometries(boxes);
  boxes.forEach(box=>box.dispose());
  return merged;
}

export function createPetGeometrySet(dog) {
  const mergeParts = specs => {
    const boxes = specs.map(([w, h, d, u, v, x, y, z, rx = 0]) =>
      skinBox(w, h, d, u, v, 0, 32).rotateX(rx).translate(x / 16, y / 16, z / 16)
    );
    const merged = mergeGeometries(boxes);
    boxes.forEach(b => b.dispose());
    return merged;
  };

  if (dog) {
    return {
      dog: true,
      headPivot: [0, 10.5 / 16, 5.5 / 16],
      head: mergeParts([
        [6, 6, 4, 0, 0, 0, 0, 1.5],
        [3, 3, 4, 0, 10, 0, -1.5, 4.5],
        [2, 2, 1, 16, 14, -2, 4, 1],
        [2, 2, 1, 16, 14, 2, 4, 1],
      ]),
      body: mergeParts([
        [6, 9, 6, 18, 14, 0, 10, -2, Math.PI / 2],
        [8, 6, 7, 21, 0, 0, 10, 3, Math.PI / 2],
      ]),
      frontLeg: skinBox(2, 8, 2, 0, 18, 0, 32).translate(0, -4 / 16, 0),
      hindLeg: skinBox(2, 8, 2, 0, 18, 0, 32).translate(0, -4 / 16, 0),
      legPositions: [
        [-1.5 / 16, 8 / 16, 4 / 16],
        [1.5 / 16, 8 / 16, 4 / 16],
        [-1.5 / 16, 8 / 16, -7 / 16],
        [1.5 / 16, 8 / 16, -7 / 16],
      ],
      tailPivot: [0, 11 / 16, -7.5 / 16],
      tail: skinBox(2, 8, 2, 9, 18, 0, 32).rotateX(-0.85).translate(0, 1.2 / 16, -2.2 / 16),
      dispose() {
        this.head.dispose();
        this.body.dispose();
        this.frontLeg.dispose();
        this.hindLeg.dispose();
        this.tail.dispose();
      },
    };
  }

  return {
    dog: false,
    headPivot: [0, 9 / 16, 7 / 16],
    head: mergeParts([
      [5, 4, 5, 0, 0, 0, 0, 2.5],
      [3, 2, 2, 0, 24, 0, -0.984, 5],
      [1, 1, 2, 0, 10, -1.5, 2.5, 1],
      [1, 1, 2, 6, 10, 1.5, 2.5, 1],
    ]),
    body: mergeParts([
      [4, 16, 6, 20, 0, 0, 7, -1, Math.PI / 2],
    ]),
    frontLeg: skinBox(2, 10, 2, 40, 0, 0, 32).translate(0, -5 / 16, 0),
    hindLeg: skinBox(2, 6, 2, 8, 13, 0, 32).translate(0, -3 / 16, 0),
    legPositions: [
      [-1.2 / 16, 10.2 / 16, 4 / 16],
      [1.2 / 16, 10.2 / 16, 4 / 16],
      [-1.1 / 16, 6 / 16, -7 / 16],
      [1.1 / 16, 6 / 16, -7 / 16],
    ],
    tailPivot: [0, 9 / 16, -8 / 16],
    tail: mergeParts([
      [1, 8, 1, 0, 15, 0, -1, -1, -0.5],
      [1, 8, 1, 4, 15, 0, 5.5, -3.6, -0.25],
    ]),
    dispose() {
      this.head.dispose();
      this.body.dispose();
      this.frontLeg.dispose();
      this.hindLeg.dispose();
      this.tail.dispose();
    },
  };
}

export function createPetRig(geoSet, skinMat, collarMat) {
  const root = new Group();
  const makeMesh = (geo, mat = skinMat) => {
    const m = new Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  const body = makeMesh(geoSet.body);
  if (collarMat) {
    const collar = new Mesh(geoSet.body, collarMat);
    collar.scale.setScalar(1.012);
    body.add(collar);
  }
  root.add(body);

  const head = new Group();
  head.position.set(...geoSet.headPivot);
  head.add(makeMesh(geoSet.head));
  root.add(head);

  const legs = geoSet.legPositions.map((pos, index) => {
    const pivot = new Group();
    pivot.position.set(...pos);
    pivot.add(makeMesh(index < 2 ? geoSet.frontLeg : geoSet.hindLeg));
    root.add(pivot);
    return pivot;
  });

  const tail = new Group();
  tail.position.set(...geoSet.tailPivot);
  tail.add(makeMesh(geoSet.tail));
  root.add(tail);

  return { root, head, legs, tail };
}
