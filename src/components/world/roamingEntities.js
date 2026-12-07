function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current, target, factor) {
  return wrapAngle(current + wrapAngle(target - current) * Math.min(1, factor));
}

export function createRoamer({
  id,
  kind = 'character',
  x,
  z,
  yaw = 0,
  homeX = x,
  homeZ = z,
  roamRadius = 20,
  speed,
  waypoints = [],
  random = Math.random,
}) {
  const moveSpeed = speed || (kind === 'dog' ? 1.95 : kind === 'cat' ? 1.55 : 1.72);
  return {
    id,
    kind,
    x,
    z,
    y: 0,
    yaw,
    homeX,
    homeZ,
    roamRadius,
    speed: moveSpeed,
    waypoints,
    state: 'idle',
    timer: 0.08 + random() * 0.45,
    targetX: x,
    targetZ: z,
    stuckTime: 0,
    walkPhase: random() * Math.PI * 2,
    limbSwing: 0,
    idlePhase: random() * Math.PI * 2,
    lookYawOffset: 0,
    headYaw: 0,
    headPitch: 0,
    tailYaw: 0,
    random,
  };
}

function pickNextTarget(actor, isWalkable) {
  const rand = actor.random;
  // Mix curated cozy island landmarks with organic nearby strolls.
  for (let attempt = 0; attempt < 18; attempt++) {
    let tx;
    let tz;
    if (actor.waypoints.length && attempt < 6 && rand() < 0.55) {
      const wp = actor.waypoints[Math.floor(rand() * actor.waypoints.length)];
      tx = wp[0] + (rand() - 0.5) * 3.2;
      tz = wp[1] + (rand() - 0.5) * 3.2;
    } else {
      const angle = rand() * Math.PI * 2;
      const dist = 3 + rand() * actor.roamRadius;
      const originX = rand() < 0.65 ? actor.homeX : actor.x;
      const originZ = rand() < 0.65 ? actor.homeZ : actor.z;
      tx = originX + Math.cos(angle) * dist;
      tz = originZ + Math.sin(angle) * dist;
    }
    const stepDist = Math.hypot(tx - actor.x, tz - actor.z);
    if (stepDist < 2.2 || stepDist > 18) continue;
    const clearLine = [0.25, 0.5, 0.75, 1].every(f =>
      isWalkable(actor.x + (tx - actor.x) * f, actor.z + (tz - actor.z) * f)
    );
    if (clearLine) {
      actor.targetX = tx;
      actor.targetZ = tz;
      actor.state = 'walking';
      actor.stuckTime = 0;
      actor.timer = 12;
      return true;
    }
  }
  actor.state = 'idle';
  actor.timer = 1.5 + rand() * 2.0;
  return false;
}

export function stepRoamer(actor, dt, { isWalkable, groundHeightAt, playerPosition }) {
  actor.idlePhase += dt * 1.7;
  actor.timer -= dt;

  const dxPlayer = playerPosition ? playerPosition.x - actor.x : 999;
  const dzPlayer = playerPosition ? playerPosition.z - actor.z : 999;
  const playerDist = Math.hypot(dxPlayer, dzPlayer);

  if (actor.state === 'idle') {
    actor.limbSwing *= Math.max(0, 1 - dt * 8);
    if (actor.timer <= 0) {
      pickNextTarget(actor, isWalkable);
      if (actor.random() < 0.5) {
        actor.lookYawOffset = (actor.random() - 0.5) * 0.9;
      }
    }
  } else {
    const dx = actor.targetX - actor.x;
    const dz = actor.targetZ - actor.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.35 || actor.timer <= 0) {
      actor.state = 'idle';
      actor.timer = 0.9 + actor.random() * 1.6;
      actor.lookYawOffset = (actor.random() - 0.5) * 0.85;
    } else {
      // Model forward is local +Z -> atan2(dx, dz) faces target cleanly!
      const desiredYaw = Math.atan2(dx, dz);
      actor.yaw = lerpAngle(actor.yaw, desiredYaw, dt * 5.5);

      const step = Math.min(dist, actor.speed * dt);
      const nx = actor.x + (dx / dist) * step;
      const nz = actor.z + (dz / dist) * step;

      let moved = 0;
      if (isWalkable(nx, nz) && Math.hypot(dxPlayer, dzPlayer) > 0.95) {
        moved = Math.hypot(nx - actor.x, nz - actor.z);
        actor.x = nx;
        actor.z = nz;
      } else if (isWalkable(nx, actor.z)) {
        moved = Math.abs(nx - actor.x);
        actor.x = nx;
      } else if (isWalkable(actor.x, nz)) {
        moved = Math.abs(nz - actor.z);
        actor.z = nz;
      }

      if (moved < step * 0.25) {
        actor.stuckTime += dt;
        if (actor.stuckTime > 0.55) {
          actor.state = 'idle';
          actor.timer = 0.6 + actor.random() * 1.2;
        }
      } else {
        actor.stuckTime = 0;
      }

      const phaseRate = actor.kind === 'character' ? 3.2 : 5.4;
      actor.walkPhase += moved * phaseRate;
      const targetSwing = moved > 0.0001 ? 1 : 0;
      actor.limbSwing += (targetSwing - actor.limbSwing) * Math.min(1, dt * 10);
    }
  }

  actor.y = groundHeightAt ? groundHeightAt(actor.x, actor.z) : 0;

  // Head look: greet player softly when nearby, otherwise glance gently around.
  let desiredHeadYaw = Math.sin(actor.idlePhase * 0.55) * 0.22 + (actor.state === 'idle' ? actor.lookYawOffset * 0.5 : 0);
  let desiredHeadPitch = actor.state === 'idle' ? Math.sin(actor.idlePhase * 0.8) * 0.08 : 0;
  if (playerDist < 5.5 && playerDist > 0.2) {
    const angleToPlayer = wrapAngle(Math.atan2(dxPlayer, dzPlayer) - actor.yaw);
    if (Math.abs(angleToPlayer) < 1.35) {
      desiredHeadYaw = Math.max(-0.75, Math.min(0.75, angleToPlayer));
      desiredHeadPitch = actor.kind === 'character' ? -0.05 : -0.18;
    }
  }
  actor.headYaw += (desiredHeadYaw - actor.headYaw) * Math.min(1, dt * 6);
  actor.headPitch += (desiredHeadPitch - actor.headPitch) * Math.min(1, dt * 6);

  const wagSpeed = actor.kind === 'dog' ? (playerDist < 5.5 ? 9.5 : 6.0) : 2.6;
  const wagAmp = actor.kind === 'dog' ? 0.36 : 0.24;
  actor.tailYaw = Math.sin(actor.idlePhase * wagSpeed) * wagAmp;

  return actor;
}

export function applyCharacterPose(rig, actor) {
  rig.root.position.set(actor.x, actor.y, actor.z);
  rig.root.rotation.y = actor.yaw;

  const stride = Math.sin(actor.walkPhase) * 0.68 * actor.limbSwing;
  const breath = Math.sin(actor.idlePhase * 1.1) * 0.045;

  rig.leftLeg.rotation.x = stride;
  rig.rightLeg.rotation.x = -stride;
  rig.rightArm.rotation.x = stride * 0.85;
  rig.leftArm.rotation.x = -stride * 0.85;
  rig.rightArm.rotation.z = -0.04 - breath;
  rig.leftArm.rotation.z = 0.04 + breath;

  rig.head.rotation.y = actor.headYaw;
  rig.head.rotation.x = actor.headPitch;
}

export function applyPetPose(rig, actor) {
  rig.root.position.set(actor.x, actor.y, actor.z);
  rig.root.rotation.y = actor.yaw;

  const trot = Math.sin(actor.walkPhase) * 0.62 * actor.limbSwing;
  // Diagonal quadruped gait: FL & HR together, FR & HL opposite
  rig.legs[0].rotation.x = trot;
  rig.legs[1].rotation.x = -trot;
  rig.legs[2].rotation.x = -trot;
  rig.legs[3].rotation.x = trot;

  rig.head.rotation.y = actor.headYaw;
  rig.head.rotation.x = actor.headPitch;
  rig.tail.rotation.y = actor.tailYaw;
}
