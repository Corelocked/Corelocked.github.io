import { arrivalPosition, canWalk, collisionBox, destinationPath, destinationPoint, destinations, islandBounds, sectionFromLocation } from './destinations';

test('the player cannot walk off an edge or clip through an obstacle', () => {
  const obstacles = [{ x: 0, z: 0, w: 4, d: 4 }];
  expect(canWalk(arrivalPosition.x, arrivalPosition.z, obstacles)).toBe(true);
  expect(canWalk(0, 0, obstacles)).toBe(false);
  expect(canWalk(2.2, 0, obstacles)).toBe(false);
  expect(canWalk(2.4, 0, obstacles)).toBe(true);
  expect(canWalk(islandBounds.x, 0, obstacles)).toBe(false);
  expect(canWalk(0, islandBounds.z, obstacles)).toBe(false);
  expect(canWalk(islandBounds.x-2, islandBounds.z-2, obstacles)).toBe(false);
});

test('every destination has a direct route that works without walking', () => {
  destinations.forEach(destination => {
    const url = new URL(destinationPath(destination.id), 'https://portfolio.example');
    expect(sectionFromLocation(url.pathname, url.hash)).toBe(destination.id);
    const arrival = destinationPoint(destination);
    expect(canWalk(arrival.x, arrival.z, [])).toBe(true);
  });
  expect(sectionFromLocation('/cedric-joshua-palapuz', '')).toBe('about');
  expect(sectionFromLocation('/projects/pitaka/info', '')).toBe('project');
  expect(sectionFromLocation('/', '#home')).toBe('');
});

test('precomputed collision boxes block exactly like plain ones, including rotated boxes', () => {
  const plain = [{ x: 3, z: -2, w: 4, d: 1, yaw: 0.7 }, { x: -5, z: 6, w: 2, d: 2, yaw: 0 }];
  const precomputed = plain.map(({ x, z, w, d, yaw }) => collisionBox(x, z, w, d, yaw));
  for (let x = -9; x <= 9; x += 0.37) for (let z = -9; z <= 9; z += 0.41) {
    expect(canWalk(x, z, precomputed)).toBe(canWalk(x, z, plain));
  }
});
