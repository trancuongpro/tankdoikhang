import { BotDifficulty, TankState, WeaponDef } from '../types/game';
import { GRAVITY, MAX_LAUNCH_SPEED, TerrainEngine, WORLD_HEIGHT, WORLD_WIDTH } from './terrain';

export interface BotShotPlan {
  weapon: WeaponDef;
  angleDeg: number; // -180..+180
  power: number; // 0..100
}

export function angleDegToVector(angleDeg: number): { dx: number; dy: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    dx: Math.sin(rad),
    dy: -Math.cos(rad),
  };
}

export function vectorToAngleDeg(dx: number, dy: number): number {
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
  if (deg > 180) return deg - 360;
  if (deg < -180) return deg + 360;
  return deg;
}

function simulateTrajectoryDistance(
  startX: number,
  startY: number,
  angleDeg: number,
  power: number,
  weapon: WeaponDef,
  targetX: number,
  targetY: number,
  terrain: TerrainEngine
): number {
  const { dx, dy } = angleDegToVector(angleDeg);
  const speed = (power / 100) * MAX_LAUNCH_SPEED;
  let x = startX + dx * 32;
  let y = startY + dy * 32;
  let vx = dx * speed;
  let vy = dy * speed;
  const g = weapon.behavior === 'laser' ? 0 : GRAVITY;
  const dt = 0.02;

  let bestDist = Math.hypot(x - targetX, y - targetY);
  let bouncesLeft =
    weapon.behavior === 'grenade' || weapon.behavior === 'slingshot' || weapon.behavior === 'magma'
      ? 2
      : weapon.behavior === 'bouncyball' || weapon.behavior === 'zigzag'
      ? 4
      : weapon.behavior === 'sheep' || weapon.behavior === 'iceglider'
      ? 3
      : weapon.behavior === 'banana' || weapon.behavior === 'brick' || weapon.behavior === 'bouncingmortar'
      ? 1
      : 0;

  let pierceBudget =
    weapon.behavior === 'laser'
      ? 75
      : weapon.behavior === 'piercer'
      ? 34
      : weapon.behavior === 'shovel'
      ? 52
      : 0;

  for (let step = 0; step < 260; step++) {
    if ((weapon.behavior === 'homing' || weapon.behavior === 'dualhoming') && step > 18) {
      const tx = targetX - x;
      const ty = targetY - y;
      const d = Math.hypot(tx, ty) || 1;
      const curSpd = Math.hypot(vx, vy) || 400;
      vx += (tx / d) * 650 * dt;
      vy += (ty / d) * 650 * dt;
      const newSpd = Math.hypot(vx, vy) || 1;
      vx = (vx / newSpd) * curSpd;
      vy = (vy / newSpd) * curSpd;
    }

    vy += g * dt;
    x += vx * dt;
    y += vy * dt;

    if (x < 0 || x >= WORLD_WIDTH || y > WORLD_HEIGHT + 40) {
      break;
    }

    const distToEnemy = Math.hypot(x - targetX, y - targetY);
    if (distToEnemy < bestDist) {
      bestDist = distToEnemy;
    }

    // Airburst / airstrike flare check: X alignment is key!
    if (
      weapon.behavior === 'airstrike' ||
      weapon.behavior === 'napalm' ||
      weapon.behavior === 'meteor' ||
      weapon.behavior === 'lightning' ||
      weapon.behavior === 'donkey'
    ) {
      if (terrain.isSolid(x, y) || distToEnemy < 24) {
        return Math.abs(x - targetX);
      }
      continue;
    }

    if (distToEnemy <= 22) {
      return 0;
    }

    if (terrain.isSolid(x, y)) {
      if (pierceBudget > 0) {
        pierceBudget -= speed * dt;
        continue;
      }
      if (bouncesLeft > 0) {
        bouncesLeft--;
        vy = -Math.abs(vy) * 0.65;
        vx *= weapon.behavior === 'zigzag' ? -0.78 : 0.8;
        y -= 4;
        continue;
      }
      // Impacted terrain
      return distToEnemy;
    }
  }

  return bestDist;
}

export function chooseBotShot(
  botTank: TankState,
  playerTank: TankState,
  terrain: TerrainEngine,
  difficulty: BotDifficulty
): BotShotPlan {
  const weapons = botTank.remainingWeapons;
  if (weapons.length === 0) {
    throw new Error('Bot has no remaining weapons');
  }

  const dx = playerTank.x - botTank.x;
  const dy = playerTank.y - botTank.y;
  const directDist = Math.hypot(dx, dy);
  const highestRidgeY = terrain.getHighestYBetween(botTank.x, playerTank.x);
  const tallObstacle = highestRidgeY < Math.min(botTank.y, playerTank.y) - 65;

  // Score each available weapon given battlefield geometry
  const scoredWeapons = weapons.map((w) => {
    const potentialDmg = w.damage * Math.min(3.5, Math.max(1, w.subProjectiles * 0.68));
    let tacticalScore = potentialDmg + w.blastRadius * 0.45;

    // Smart evaluation for zero-damage terrain & utility weapons
    if (w.terrainAction === 'mega_excavate' || w.terrainAction === 'shovel_tunnel') {
      // Great for undermining enemy's footing toward the abyss!
      const groundThickness = WORLD_HEIGHT - playerTank.y;
      tacticalScore += groundThickness < 185 ? 78 : 42;
    } else if (
      w.terrainAction === 'add_small' ||
      w.terrainAction === 'add_medium' ||
      w.terrainAction === 'add_large'
    ) {
      // Utility mound creation — lower priority than direct damage unless few left
      tacticalScore = w.damage + 16;
    } else if (w.knockbackMode === 'teleport_self') {
      // Save teleport unless stuck or low options
      tacticalScore = 10;
    } else if (w.knockbackMode === 'leap_self') {
      tacticalScore = w.damage + 18;
    } else if (
      w.knockbackMode === 'push_away' ||
      w.knockbackMode === 'launch_up' ||
      w.knockbackMode === 'pull_in'
    ) {
      tacticalScore += 28;
    }

    if (tallObstacle) {
      if (
        w.behavior === 'airstrike' ||
        w.behavior === 'napalm' ||
        w.behavior === 'meteor' ||
        w.behavior === 'lightning' ||
        w.behavior === 'donkey' ||
        w.behavior === 'homing' ||
        w.behavior === 'dualhoming' ||
        w.behavior === 'supersheep' ||
        w.behavior === 'pigeon' ||
        w.behavior === 'mortar' ||
        w.behavior === 'bouncingmortar' ||
        w.behavior === 'mirv' ||
        w.behavior === 'rainbarrage' ||
        w.behavior === 'starburst'
      ) {
        tacticalScore += 45;
      }
      if (
        w.behavior === 'dualpistol' ||
        w.behavior === 'shotgun' ||
        w.behavior === 'uziburst' ||
        w.behavior === 'minigun' ||
        w.behavior === 'boomerang'
      ) {
        tacticalScore -= 28;
      }
    } else if (directDist < 420) {
      if (
        w.category === 'firearm' ||
        w.behavior === 'laser' ||
        w.behavior === 'piercer' ||
        w.behavior === 'tricannon' ||
        w.behavior === 'swarm'
      ) {
        tacticalScore += 22;
      }
    }

    // Avoid blowing self up or falling with own giant crater if adjacent
    if (directDist < 120 && w.blastRadius > 60) {
      tacticalScore -= 45;
    }

    return { weapon: w, tacticalScore };
  });

  scoredWeapons.sort((a, b) => b.tacticalScore - a.tacticalScore);

  let chosenWeapon: WeaponDef;
  if (difficulty === 'hard') {
    const topPool = scoredWeapons.slice(0, Math.min(2, scoredWeapons.length));
    chosenWeapon = topPool[Math.floor(Math.random() * topPool.length)].weapon;
  } else if (difficulty === 'medium') {
    const midPool = scoredWeapons.slice(0, Math.min(5, scoredWeapons.length));
    chosenWeapon = midPool[Math.floor(Math.random() * midPool.length)].weapon;
  } else {
    const easyPool = scoredWeapons.slice(0, Math.min(12, scoredWeapons.length));
    chosenWeapon = easyPool[Math.floor(Math.random() * easyPool.length)].weapon;
  }

  // Barrel turret center
  const originX = botTank.x;
  const originY = botTank.y - 20;

  // Target selection based on weapon type
  let targetX = playerTank.x;
  let targetY = playerTank.y - 10;

  if (chosenWeapon.terrainAction === 'mega_excavate' || chosenWeapon.terrainAction === 'shovel_tunnel') {
    // Aim just beneath opponent's tank treads to carve away mountain into abyss!
    targetY = Math.min(WORLD_HEIGHT - 12, playerTank.y + 14);
  } else if (chosenWeapon.knockbackMode === 'teleport_self') {
    // Teleport to a safe high ridge near mid-field rather than into abyss
    const safeMidX = Math.max(140, Math.min(WORLD_WIDTH - 140, (botTank.x + playerTank.x) * 0.5));
    const safeMidY = terrain.getSurfaceY(safeMidX, 0);
    targetX = safeMidY < WORLD_HEIGHT - 40 ? safeMidX : botTank.x;
    targetY = safeMidY < WORLD_HEIGHT - 40 ? safeMidY - 8 : botTank.y - 8;
  } else if (
    chosenWeapon.terrainAction === 'add_small' ||
    chosenWeapon.terrainAction === 'add_medium' ||
    chosenWeapon.terrainAction === 'add_large'
  ) {
    if (chosenWeapon.damage === 0) {
      // Build defensive mound slightly in front of bot
      const dirSign = dx < 0 ? -1 : 1;
      targetX = Math.max(100, Math.min(WORLD_WIDTH - 100, botTank.x + dirSign * 75));
      targetY = terrain.getSurfaceY(targetX, 0) - 6;
    }
  }

  let bestAngle = targetX - originX < 0 ? -45 : 45;
  let bestPower = 60;
  let lowestError = Infinity;

  // Laser shoots straight!
  if (chosenWeapon.behavior === 'laser') {
    bestAngle = vectorToAngleDeg(targetX - originX, targetY - originY);
    bestPower = 85;
  } else {
    const dirSign = targetX - originX < 0 ? -1 : 1;
    const angleCandidates: number[] = [];
    for (let a = 10; a <= 112; a += 6) {
      angleCandidates.push(dirSign * a);
    }
    const powerCandidates = [24, 35, 45, 55, 65, 75, 85, 96];

    for (const ang of angleCandidates) {
      for (const pwr of powerCandidates) {
        const err = simulateTrajectoryDistance(
          originX,
          originY,
          ang,
          pwr,
          chosenWeapon,
          targetX,
          targetY,
          terrain
        );
        if (err < lowestError) {
          lowestError = err;
          bestAngle = ang;
          bestPower = pwr;
        }
      }
    }

    // Fine refinement pass around the best coarse hit
    const baseAngle = bestAngle;
    const basePower = bestPower;
    for (let da = -6; da <= 6; da += 2) {
      for (let dp = -7; dp <= 7; dp += 2.5) {
        const testAng = Math.max(-180, Math.min(180, baseAngle + da));
        const testPwr = Math.max(12, Math.min(100, basePower + dp));
        const err = simulateTrajectoryDistance(
          originX,
          originY,
          testAng,
          testPwr,
          chosenWeapon,
          targetX,
          targetY,
          terrain
        );
        if (err < lowestError) {
          lowestError = err;
          bestAngle = testAng;
          bestPower = testPwr;
        }
      }
    }
  }

  // Apply difficulty-scaled human-like imperfection
  const angleJitter = difficulty === 'hard' ? 1.4 : difficulty === 'medium' ? 4.5 : 9.5;
  const powerJitter = difficulty === 'hard' ? 1.8 : difficulty === 'medium' ? 5.5 : 11.5;

  let finalAngle = bestAngle + (Math.random() * 2 - 1) * angleJitter;
  if (finalAngle > 180) finalAngle -= 360;
  if (finalAngle < -180) finalAngle += 360;
  const finalPower = Math.max(12, Math.min(100, bestPower + (Math.random() * 2 - 1) * powerJitter));

  return {
    weapon: chosenWeapon,
    angleDeg: Math.round(finalAngle),
    power: Math.round(finalPower),
  };
}
