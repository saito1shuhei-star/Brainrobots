import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ENDLESS_ARENA_COVERS,
  ENDLESS_MISSION_DEF,
  generateEndlessWaveEnemies,
} from '../data/missions';
import { WEAPONS } from '../data/parts';
import { clamp, computeStats } from './stats';
import type {
  BattleResultSummary,
  BattleState,
  BattleTelemetry,
  ControlProfile,
  CoverRect,
  DroneEntity,
  EnemyRole,
  Loadout,
  MissionDef,
  MissionRank,
  MissionRecord,
  PowerMode,
  RangeOrder,
  TacticalOrders,
  Team,
} from './types';

export const FIXED_DT = 1 / 60;

const RANGE_DISTANCE: Record<RangeOrder, number> = {
  close: 128,
  mid: 228,
  long: 345,
};

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: CoverRect,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const checks: [number, number][] = [
    [-dx, x1 - r.x],
    [dx, r.x + r.w - x1],
    [-dy, y1 - r.y],
    [dy, r.y + r.h - y1],
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

function segmentPointDistSq(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  px: number,
  py: number,
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-8) {
    const dx = px - x1;
    const dy = py - y1;
    return dx * dx + dy * dy;
  }
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / lenSq, 0, 1);
  const cx = x1 + vx * t;
  const cy = y1 + vy * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  covers: CoverRect[],
): boolean {
  for (const cover of covers) {
    if (segmentIntersectsRect(x1, y1, x2, y2, cover)) {
      return false;
    }
  }
  return true;
}

function createDroneEntity(params: {
  id: string;
  name: string;
  callsign: string;
  team: Team;
  role: EnemyRole | 'player_unit';
  threatRating: number;
  loadout: Loadout;
  control: ControlProfile;
  x: number;
  y: number;
  angle: number;
  hpScale?: number;
  fireIntervalScale?: number;
}): DroneEntity {
  const stats = computeStats(params.loadout, params.control);
  const weapon = WEAPONS[params.loadout.weaponId];
  const scaledMaxHp = Math.max(40, Math.round(stats.maxHp * (params.hpScale ?? 1)));
  return {
    id: params.id,
    name: params.name,
    callsign: params.callsign,
    team: params.team,
    role: params.role,
    threatRating: params.threatRating,
    loadout: { ...params.loadout },
    control: { ...params.control },
    stats,
    weapon,
    x: params.x,
    y: params.y,
    vx: 0,
    vy: 0,
    angle: params.angle,
    omega: 0,
    desiredAngle: params.angle,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    recoilAnim: 0,
    hp: scaledMaxHp,
    maxHp: scaledMaxHp,
    stability: 100,
    heat: 0,
    overheated: false,
    power: stats.maxPower,
    lowPower: false,
    fireCooldown: 0.45,
    fireIntervalScale: params.fireIntervalScale ?? 1,
    aimJitterOffset: 0,
    hitFlash: 0,
    muzzleFlash: 0,
    thrustIntensity: 0,
    rcsLeftPulse: 0,
    rcsRightPulse: 0,
    strafeSign: params.team === 'player' ? 1 : -1,
    strafeTimer: 2.0,
    targetId: null,
    shotsFired: 0,
    shotsHit: 0,
    stabilitySamples: 0,
    stabilitySum: 0,
    alive: true,
  };
}

export function createBattleState(
  mission: MissionDef,
  playerLoadout: Loadout,
  playerControl: ControlProfile,
  initialOrders: TacticalOrders,
  isEndless = false,
): BattleState {
  const effectiveMission: MissionDef = isEndless
    ? {
        ...ENDLESS_MISSION_DEF,
        covers: ENDLESS_ARENA_COVERS,
        enemies: generateEndlessWaveEnemies(1),
      }
    : mission;

  const drones: DroneEntity[] = [];
  drones.push(
    createDroneEntity({
      id: 'player',
      name: '試験機BR-01',
      callsign: 'BR-01',
      team: 'player',
      role: 'player_unit',
      threatRating: 3.0,
      loadout: playerLoadout,
      control: playerControl,
      x: ARENA_WIDTH * 0.5,
      y: ARENA_HEIGHT - 84,
      angle: -Math.PI / 2,
    }),
  );

  effectiveMission.enemies.forEach((spec, idx) => {
    drones.push(
      createDroneEntity({
        id: `enemy_${idx + 1}`,
        name: spec.name,
        callsign: spec.callsign,
        team: 'enemy',
        role: spec.role,
        threatRating: spec.threatRating,
        loadout: spec.loadout,
        control: spec.control,
        x: spec.x,
        y: spec.y,
        angle: Math.PI / 2,
        hpScale: spec.hpScale,
        fireIntervalScale: spec.fireIntervalScale,
      }),
    );
  });

  return {
    phase: 'ready',
    mission: effectiveMission,
    isEndless,
    wave: 1,
    wavesCleared: 0,
    waveTransitionTimer: 0,
    elapsed: 0,
    drones,
    projectiles: [],
    particles: [],
    callouts: [],
    orders: { ...initialOrders },
    manualFocusId: null,
    manualFocusTimer: 0,
    nextEntitySeq: 1,
    result: null,
  };
}

export function getEffectiveSpreadRad(
  drone: DroneEntity,
  targetEvasionPenalty = 0,
): number {
  const baseRad = (drone.weapon.baseSpreadDeg * Math.PI) / 180;
  const instability = clamp(1 - drone.stability / 100, 0, 1);
  const instabilitySpread = Math.pow(instability, 1.35) * 0.3;
  const angularRateSpread = Math.min(0.18, Math.abs(drone.omega) * 0.065);
  return baseRad + instabilitySpread + angularRateSpread + targetEvasionPenalty;
}

function addCallout(
  state: BattleState,
  x: number,
  y: number,
  text: string,
  color: string,
): void {
  if (state.callouts.length > 14) {
    state.callouts.shift();
  }
  state.callouts.push({
    x,
    y,
    vy: -22,
    text,
    color,
    life: 1.05,
    maxLife: 1.05,
  });
}

function spawnParticles(
  state: BattleState,
  x: number,
  y: number,
  count: number,
  color: string,
  kind: 'spark' | 'smoke' | 'vent' | 'ring',
  speedMax: number,
  life: number,
): void {
  for (let i = 0; i < count; i++) {
    if (state.particles.length > 260) {
      state.particles.shift();
    }
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.25 + Math.random() * 0.75) * speedMax;
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      size: kind === 'ring' ? 6 : 2 + Math.random() * 2.5,
      life,
      maxLife: life,
      color,
      kind,
    });
  }
}

function selectTargetForDrone(
  state: BattleState,
  drone: DroneEntity,
): DroneEntity | null {
  const hostiles = state.drones.filter(
    (other) => other.alive && other.team !== drone.team,
  );
  if (hostiles.length === 0) return null;

  if (drone.team === 'player') {
    if (state.manualFocusId && state.manualFocusTimer > 0) {
      const manual = hostiles.find((e) => e.id === state.manualFocusId);
      if (manual) return manual;
    }

    const priority = state.orders.priority;
    let best = hostiles[0];
    let bestScore = -Infinity;

    for (const candidate of hostiles) {
      const dist = Math.hypot(candidate.x - drone.x, candidate.y - drone.y);
      let score = 0;
      if (priority === 'nearest') {
        score = -dist;
      } else if (priority === 'lowestHp') {
        const hpRatio = candidate.hp / candidate.maxHp;
        score = -hpRatio * 1000 - dist * 0.15;
      } else {
        score = candidate.threatRating * 400 - dist * 0.15;
      }
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  }

  return hostiles[0];
}

function determineDronePowerMode(
  drone: DroneEntity,
  state: BattleState,
  distToTarget: number,
): PowerMode {
  if (drone.team === 'player') {
    return state.orders.powerMode;
  }
  const heatRatio = drone.heat / drone.stats.heatCapacity;
  const powerRatio = drone.power / drone.stats.maxPower;
  if (drone.overheated || heatRatio > 0.82 || (drone.lowPower && powerRatio < 0.35)) {
    return 'cooling';
  }
  if (
    drone.role === 'ace_duelist' &&
    heatRatio < 0.35 &&
    powerRatio > 0.65 &&
    distToTarget < 240
  ) {
    return 'overdrive';
  }
  return 'normal';
}

function determineDesiredDistance(drone: DroneEntity, state: BattleState): number {
  if (drone.team === 'player') {
    return RANGE_DISTANCE[state.orders.range];
  }
  switch (drone.role) {
    case 'scout':
      return 125;
    case 'heavy_gunner':
      return 340;
    case 'ace_duelist':
      return 215;
    case 'rifleman':
    default:
      return 235;
  }
}

function computeAvoidanceForce(
  drone: DroneEntity,
  covers: CoverRect[],
): { ax: number; ay: number } {
  let ax = 0;
  let ay = 0;
  const margin = drone.stats.frameRadius + 24;

  if (drone.x < margin) ax += (margin - drone.x) / margin;
  if (drone.x > ARENA_WIDTH - margin) ax -= (drone.x - (ARENA_WIDTH - margin)) / margin;
  if (drone.y < margin) ay += (margin - drone.y) / margin;
  if (drone.y > ARENA_HEIGHT - margin) ay -= (drone.y - (ARENA_HEIGHT - margin)) / margin;

  for (const cover of covers) {
    const cx = clamp(drone.x, cover.x, cover.x + cover.w);
    const cy = clamp(drone.y, cover.y, cover.y + cover.h);
    const dx = drone.x - cx;
    const dy = drone.y - cy;
    const dist = Math.hypot(dx, dy);
    const safeDist = drone.stats.frameRadius + 28;
    if (dist < safeDist) {
      if (dist > 0.001) {
        const push = (safeDist - dist) / safeDist;
        ax += (dx / dist) * push * 1.4;
        ay += (dy / dist) * push * 1.4;
      } else {
        ay += drone.y < cover.y + cover.h * 0.5 ? -1.4 : 1.4;
      }
    }
  }

  return { ax, ay };
}

function resolveDroneCollisions(state: BattleState, drone: DroneEntity): void {
  const r = drone.stats.frameRadius;
  const restitution = 0.28;

  if (drone.x < r) {
    drone.x = r;
    if (drone.vx < 0) {
      if (Math.abs(drone.vx) > 65) {
        drone.stability = clamp(drone.stability - 4, 0, 100);
      }
      drone.vx = -drone.vx * restitution;
    }
  } else if (drone.x > ARENA_WIDTH - r) {
    drone.x = ARENA_WIDTH - r;
    if (drone.vx > 0) {
      if (Math.abs(drone.vx) > 65) {
        drone.stability = clamp(drone.stability - 4, 0, 100);
      }
      drone.vx = -drone.vx * restitution;
    }
  }

  if (drone.y < r) {
    drone.y = r;
    if (drone.vy < 0) {
      if (Math.abs(drone.vy) > 65) {
        drone.stability = clamp(drone.stability - 4, 0, 100);
      }
      drone.vy = -drone.vy * restitution;
    }
  } else if (drone.y > ARENA_HEIGHT - r) {
    drone.y = ARENA_HEIGHT - r;
    if (drone.vy > 0) {
      if (Math.abs(drone.vy) > 65) {
        drone.stability = clamp(drone.stability - 4, 0, 100);
      }
      drone.vy = -drone.vy * restitution;
    }
  }

  for (const cover of state.mission.covers) {
    const nearestX = clamp(drone.x, cover.x, cover.x + cover.w);
    const nearestY = clamp(drone.y, cover.y, cover.y + cover.h);
    const dx = drone.x - nearestX;
    const dy = drone.y - nearestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < r * r) {
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = r - dist;
        drone.x += nx * overlap;
        drone.y += ny * overlap;
        const vn = drone.vx * nx + drone.vy * ny;
        if (vn < 0) {
          if (Math.abs(vn) > 65) {
            drone.stability = clamp(drone.stability - 5, 0, 100);
          }
          drone.vx -= (1 + restitution) * vn * nx;
          drone.vy -= (1 + restitution) * vn * ny;
        }
      } else {
        drone.y = cover.y - r;
      }
    }
  }
}

function resolveDroneToDroneSeparation(drones: DroneEntity[]): void {
  for (let i = 0; i < drones.length; i++) {
    const a = drones[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < drones.length; j++) {
      const b = drones[j];
      if (!b.alive) continue;
      const minDist = a.stats.frameRadius + b.stats.frameRadius + 6;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
      }
    }
  }
}

function fireWeapon(
  state: BattleState,
  drone: DroneEntity,
  mode: PowerMode,
  target: DroneEntity,
): void {
  const weapon = drone.weapon;
  const stats = drone.stats;
  const heatScale = mode === 'overdrive' ? 1.75 : 1.0;
  const powerScale = mode === 'overdrive' ? 1.65 : 1.0;

  if (drone.power < weapon.powerPerShot * 0.5) {
    return;
  }

  drone.power = clamp(drone.power - weapon.powerPerShot * powerScale, 0, stats.maxPower);
  drone.heat = clamp(drone.heat + weapon.heatPerShot * heatScale, 0, stats.heatCapacity * 1.15);
  const baseInterval =
    mode === 'overdrive' ? weapon.fireInterval * 0.8 : weapon.fireInterval;
  drone.fireCooldown = baseInterval * drone.fireIntervalScale;
  drone.muzzleFlash = 0.09;

  const isRecoilless = weapon.recoilTorque === 0 && weapon.recoilImpulse === 0;
  drone.recoilAnim = isRecoilless ? 0.15 : 1.0;

  // ステルス機に対する照準難化を加味した散布角
  const spreadRad = getEffectiveSpreadRad(drone, target.stats.evasionSpreadPenalty);
  const muzzleDist = stats.frameRadius + 9;
  const baseAngle = drone.angle + drone.aimJitterOffset;

  for (let p = 0; p < weapon.pellets; p++) {
    const pelletSpread = (Math.random() - 0.5) * 2 * spreadRad;
    const shotAngle = baseAngle + pelletSpread;
    const dirX = Math.cos(shotAngle);
    const dirY = Math.sin(shotAngle);
    const sx = drone.x + dirX * muzzleDist;
    const sy = drone.y + dirY * muzzleDist;

    state.projectiles.push({
      id: `proj_${state.nextEntitySeq++}`,
      ownerId: drone.id,
      team: drone.team,
      kind: weapon.kind,
      targetId: target.id,
      homingTurnRate: weapon.homingTurnRate ?? 0,
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      vx: dirX * weapon.projectileSpeed,
      vy: dirY * weapon.projectileSpeed,
      damage: weapon.damage,
      knockback: (weapon.recoilImpulse * 0.35) / weapon.pellets,
      radius:
        weapon.id === 'coilgun_35'
          ? 3.5
          : weapon.kind === 'missile'
            ? 3.2
            : weapon.kind === 'laser'
              ? 2.6
              : 2.3,
      life: 0,
      maxLife: weapon.maxRange / weapon.projectileSpeed,
      color: weapon.color,
    });
  }

  drone.shotsFired += 1;

  if (!isRecoilless) {
    const recoilVel = weapon.recoilImpulse / stats.totalMass;
    drone.vx -= Math.cos(drone.angle) * recoilVel;
    drone.vy -= Math.sin(drone.angle) * recoilVel;

    const prevStability = drone.stability;
    const tuningNorm = drone.control.tuning / 100;
    const tuningRecoilMult = 0.78 + tuningNorm * 0.48;
    const rawTorqueRatio = weapon.recoilTorque / stats.inertia;
    const stabilityDrop =
      rawTorqueRatio * 1.15 * (1 - stats.recoilMitigation) * tuningRecoilMult;
    drone.stability = clamp(drone.stability - stabilityDrop, 0, 100);

    const kickDirection = Math.random() < 0.5 ? -1 : 1;
    const omegaKick =
      kickDirection *
      (rawTorqueRatio * 0.11) *
      (1 - stats.recoilMitigation * 0.75) *
      (0.85 + tuningNorm * 0.4);
    drone.omega += omegaKick;
    drone.aimJitterOffset = clamp(
      drone.aimJitterOffset + kickDirection * (1 - stats.controlSkillFactor) * 0.08,
      -0.25,
      0.25,
    );

    drone.pitchVel += clamp(
      rawTorqueRatio * 0.42 * (1 - stats.recoilMitigation * 0.72) * tuningRecoilMult,
      0.35,
      4.8,
    );
    drone.rollVel +=
      kickDirection *
      clamp(rawTorqueRatio * 0.16 * (1 - stats.recoilMitigation * 0.75), 0.1, 1.8);

    if (prevStability >= 55 && drone.stability < 55 && drone.team === 'player') {
      addCallout(state, drone.x, drone.y - 24, '姿勢乱れ', '#f59e0b');
    }
  }

  spawnParticles(
    state,
    drone.x + Math.cos(drone.angle) * muzzleDist,
    drone.y + Math.sin(drone.angle) * muzzleDist,
    weapon.id === 'coilgun_35' ? 7 : 3,
    weapon.color,
    'spark',
    95,
    0.16,
  );
}

function updateDrone(state: BattleState, drone: DroneEntity, dt: number): void {
  if (!drone.alive) return;

  const stats = drone.stats;
  drone.hitFlash = Math.max(0, drone.hitFlash - dt);
  drone.muzzleFlash = Math.max(0, drone.muzzleFlash - dt);
  drone.recoilAnim = Math.max(0, drone.recoilAnim - dt * 5.5);
  drone.fireCooldown = Math.max(0, drone.fireCooldown - dt);
  drone.rcsLeftPulse = Math.max(0, drone.rcsLeftPulse - dt * 3);
  drone.rcsRightPulse = Math.max(0, drone.rcsRightPulse - dt * 3);

  drone.strafeTimer -= dt;
  if (drone.strafeTimer <= 0) {
    drone.strafeSign = -drone.strafeSign;
    drone.strafeTimer = 2.2 + Math.random() * 2.0;
  }

  const target = selectTargetForDrone(state, drone);
  drone.targetId = target ? target.id : null;

  const distToTarget = target
    ? Math.hypot(target.x - drone.x, target.y - drone.y)
    : 220;
  const mode = determineDronePowerMode(drone, state, distToTarget);

  if (!drone.overheated && drone.heat >= stats.heatCapacity) {
    drone.overheated = true;
    addCallout(state, drone.x, drone.y - 26, '過熱制限', '#ef4444');
    spawnParticles(state, drone.x, drone.y, 10, '#f97316', 'smoke', 55, 0.5);
  } else if (
    drone.overheated &&
    drone.heat <= stats.heatCapacity * stats.overheatRecoveryRatio
  ) {
    drone.overheated = false;
    if (drone.team === 'player') {
      addCallout(state, drone.x, drone.y - 24, '冷却完了', '#34d399');
    }
  }

  if (!drone.lowPower && drone.power <= stats.maxPower * 0.08) {
    drone.lowPower = true;
    if (drone.team === 'player') {
      addCallout(state, drone.x, drone.y - 24, '電力低下', '#f59e0b');
    }
  } else if (drone.lowPower && drone.power >= stats.maxPower * 0.22) {
    drone.lowPower = false;
  }

  let moveDirX = 0;
  let moveDirY = 0;
  let hasLos = false;
  let desiredOmega = 0;

  if (target) {
    const dx = target.x - drone.x;
    const dy = target.y - drone.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const dirX = dx / dist;
    const dirY = dy / dist;
    const perpX = -dirY * drone.strafeSign;
    const perpY = dirX * drone.strafeSign;

    hasLos = hasLineOfSight(drone.x, drone.y, target.x, target.y, state.mission.covers);
    const desiredDist = determineDesiredDistance(drone, state);
    const distErr = dist - desiredDist;

    let radialWeight = clamp(distErr / 85, -1, 1);
    let strafeWeight = drone.role === 'heavy_gunner' ? 0.3 : 0.58;

    if (!hasLos) {
      strafeWeight = 1.2;
      radialWeight = clamp(radialWeight, -0.25, 0.8);
    }

    moveDirX = dirX * radialWeight + perpX * strafeWeight;
    moveDirY = dirY * radialWeight + perpY * strafeWeight;

    const leadFactor = 0.35 + stats.controlSkillFactor * 0.6;
    const timeToHit = dist / drone.weapon.projectileSpeed;
    const aimX = target.x + target.vx * timeToHit * leadFactor;
    const aimY = target.y + target.vy * timeToHit * leadFactor;
    drone.desiredAngle = Math.atan2(aimY - drone.y, aimX - drone.x);

    const relVx = target.vx - drone.vx;
    const relVy = target.vy - drone.vy;
    const targetAngVel = clamp(
      (dx * relVy - dy * relVx) / (dist * dist),
      -3.0,
      3.0,
    );
    desiredOmega = targetAngVel * (0.4 + stats.controlSkillFactor * 0.55);
  }

  const avoid = computeAvoidanceForce(drone, state.mission.covers);
  moveDirX += avoid.ax * 1.45;
  moveDirY += avoid.ay * 1.45;

  const moveMag = Math.hypot(moveDirX, moveDirY);
  if (moveMag > 0.001) {
    moveDirX /= moveMag;
    moveDirY /= moveMag;
  }

  const modeThrustMult =
    mode === 'overdrive' ? 1.32 : mode === 'cooling' ? 0.65 : 1.0;
  const modeTorqueMult =
    mode === 'overdrive' ? 1.22 : mode === 'cooling' ? 0.85 : 1.0;
  const overheatMult = drone.overheated ? 0.5 : 1.0;
  const lowPowerMult = drone.lowPower ? 0.55 : 1.0;

  const effectiveThrust = stats.thrustAccel * modeThrustMult * overheatMult * lowPowerMult;
  const effectiveTurnAccel = stats.turnAccel * modeTorqueMult * lowPowerMult;

  const thrustInput = moveMag > 0.05 ? clamp(moveMag, 0.35, 1) : 0;
  drone.thrustIntensity = thrustInput;

  drone.vx += moveDirX * effectiveThrust * thrustInput * dt;
  drone.vy += moveDirY * effectiveThrust * thrustInput * dt;

  const linearDrag = 1.72;
  drone.vx *= Math.exp(-linearDrag * dt);
  drone.vy *= Math.exp(-linearDrag * dt);

  const maxSpeed = stats.maxSpeed * modeThrustMult * overheatMult * lowPowerMult;
  const speed = Math.hypot(drone.vx, drone.vy);
  if (speed > maxSpeed && speed > 0.001) {
    const scale = maxSpeed / speed;
    drone.vx *= scale;
    drone.vy *= scale;
  }

  drone.x += drone.vx * dt;
  drone.y += drone.vy * dt;
  resolveDroneCollisions(state, drone);

  const angleError = wrapAngle(drone.desiredAngle - drone.angle);
  const kp = 11.0 + stats.controlSkillFactor * 5.0;
  const kd = (2.6 + stats.controlSkillFactor * 1.4) * stats.dampingFactor;
  const controlEffort = clamp(kp * angleError - kd * (drone.omega - desiredOmega), -1, 1);

  if (controlEffort > 0.14) drone.rcsLeftPulse = Math.min(1, controlEffort);
  if (controlEffort < -0.14) drone.rcsRightPulse = Math.min(1, -controlEffort);

  const jitterNoise =
    (1 - stats.controlSkillFactor) *
    0.45 *
    Math.sin(state.elapsed * 7.3 + (drone.team === 'player' ? 0 : 2.1));

  drone.omega += (controlEffort * effectiveTurnAccel + jitterNoise) * dt;
  drone.omega *= Math.exp(-0.8 * stats.dampingFactor * dt);
  drone.angle = wrapAngle(drone.angle + drone.omega * dt);

  // 3D姿勢（移動傾き＋反動ピッチ／被弾ロールのPD復帰）
  const fwdX = Math.cos(drone.angle);
  const fwdY = Math.sin(drone.angle);
  const rightX = -fwdY;
  const rightY = fwdX;
  const fwdSpeed = drone.vx * fwdX + drone.vy * fwdY;
  const rightSpeed = drone.vx * rightX + drone.vy * rightY;
  const tiltGain = 0.75 + (drone.control.tuning / 100) * 0.65;
  const targetPitch = clamp((-fwdSpeed / Math.max(80, stats.maxSpeed)) * 0.14 * tiltGain, -0.22, 0.22);
  const targetRoll = clamp((rightSpeed / Math.max(80, stats.maxSpeed)) * 0.2 * tiltGain, -0.28, 0.28);
  const wobble = (1 - drone.stability / 100) * 0.1;
  const pitchErr = targetPitch + wobble * Math.sin(state.elapsed * 9.5) - drone.pitch;
  const rollErr = targetRoll + wobble * Math.cos(state.elapsed * 8.2) - drone.roll;
  const attKp = 28 + stats.controlSkillFactor * 16;
  const attKd = (6.8 + stats.controlSkillFactor * 2.5) * stats.dampingFactor;
  drone.pitchVel += (attKp * pitchErr - attKd * drone.pitchVel) * dt;
  drone.rollVel += (attKp * rollErr - attKd * drone.rollVel) * dt;
  drone.pitch = clamp(drone.pitch + drone.pitchVel * dt, -0.46, 0.46);
  drone.roll = clamp(drone.roll + drone.rollVel * dt, -0.46, 0.46);

  drone.aimJitterOffset *= Math.exp(-(4.5 + stats.controlSkillFactor * 5.0) * dt);
  const recoveryBoost = mode === 'cooling' ? 1.25 : 1.0;
  const angularPenalty = Math.min(12, Math.abs(drone.omega) * 2.2);
  const moveVibPenalty = stats.moveStabilityPenalty * drone.thrustIntensity;
  drone.stability = clamp(
    drone.stability +
      (stats.stabilityRecoveryRate * recoveryBoost - angularPenalty - moveVibPenalty) * dt,
    0,
    100,
  );

  const movePowerCost =
    stats.powerDrawMove * thrustInput * (mode === 'overdrive' ? 1.55 : mode === 'cooling' ? 0.5 : 1.0);
  const regenScale = mode === 'cooling' ? 1.5 : 1.0;
  drone.power = clamp(
    drone.power + (stats.powerRegen * regenScale - movePowerCost) * dt,
    0,
    stats.maxPower,
  );

  const moveHeatGain =
    stats.heatMove * thrustInput * (mode === 'overdrive' ? 1.75 : mode === 'cooling' ? 0.35 : 1.0);
  const coolScale = mode === 'cooling' ? 2.5 : 1.0;
  drone.heat = clamp(
    drone.heat + (moveHeatGain - stats.coolingRate * coolScale) * dt,
    0,
    stats.heatCapacity * 1.15,
  );

  if (mode === 'cooling' && Math.random() < 0.35) {
    spawnParticles(state, drone.x, drone.y, 1, '#93c5fd', 'vent', 38, 0.35);
  }
  if (drone.overheated && Math.random() < 0.25) {
    spawnParticles(state, drone.x, drone.y, 1, '#f97316', 'smoke', 30, 0.45);
  }

  drone.stabilitySum += drone.stability;
  drone.stabilitySamples += 1;

  if (
    target &&
    mode !== 'cooling' &&
    !drone.overheated &&
    drone.fireCooldown <= 0 &&
    hasLos &&
    distToTarget <= drone.weapon.maxRange * 1.04 &&
    Math.abs(angleError) < 0.12
  ) {
    fireWeapon(state, drone, mode, target);
  }
}

function findHomingTarget(state: BattleState, proj: BattleState['projectiles'][number]): DroneEntity | null {
  if (proj.targetId) {
    const preferred = state.drones.find((d) => d.id === proj.targetId && d.alive);
    if (preferred) return preferred;
  }
  let best: DroneEntity | null = null;
  let bestDist = Infinity;
  for (const d of state.drones) {
    if (!d.alive || d.team === proj.team) continue;
    const dist = Math.hypot(d.x - proj.x, d.y - proj.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

function updateProjectiles(state: BattleState, dt: number): void {
  const remaining: typeof state.projectiles = [];

  for (const proj of state.projectiles) {
    // 追尾ミサイルの旋回誘導
    if (proj.kind === 'missile' && proj.homingTurnRate && proj.homingTurnRate > 0) {
      const target = findHomingTarget(state, proj);
      if (target) {
        const curAngle = Math.atan2(proj.vy, proj.vx);
        const wantAngle = Math.atan2(target.y - proj.y, target.x - proj.x);
        const diff = wrapAngle(wantAngle - curAngle);
        const maxTurn = proj.homingTurnRate * dt;
        const nextAngle = curAngle + clamp(diff, -maxTurn, maxTurn);
        const spd = Math.hypot(proj.vx, proj.vy);
        proj.vx = Math.cos(nextAngle) * spd;
        proj.vy = Math.sin(nextAngle) * spd;
      }
      if (Math.random() < 0.45) {
        spawnParticles(state, proj.x, proj.y, 1, '#94a3b8', 'smoke', 16, 0.25);
      }
    }

    proj.prevX = proj.x;
    proj.prevY = proj.y;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.life += dt;

    if (
      proj.life >= proj.maxLife ||
      proj.x < 0 ||
      proj.x > ARENA_WIDTH ||
      proj.y < 0 ||
      proj.y > ARENA_HEIGHT
    ) {
      continue;
    }

    let hitCover = false;
    for (const cover of state.mission.covers) {
      if (segmentIntersectsRect(proj.prevX, proj.prevY, proj.x, proj.y, cover)) {
        hitCover = true;
        spawnParticles(state, proj.x, proj.y, 4, '#94a3b8', 'spark', 75, 0.18);
        break;
      }
    }
    if (hitCover) continue;

    let hitDrone: DroneEntity | null = null;
    for (const drone of state.drones) {
      if (!drone.alive || drone.team === proj.team) continue;
      const hitRadius = drone.stats.frameRadius + proj.radius;
      if (
        segmentPointDistSq(proj.prevX, proj.prevY, proj.x, proj.y, drone.x, drone.y) <=
        hitRadius * hitRadius
      ) {
        hitDrone = drone;
        break;
      }
    }

    if (hitDrone) {
      const shooter = state.drones.find((d) => d.id === proj.ownerId);
      if (shooter) shooter.shotsHit += 1;

      const mitigatedDamage = proj.damage * (1 - hitDrone.stats.armorMitigation);
      hitDrone.hp = Math.max(0, hitDrone.hp - mitigatedDamage);
      hitDrone.hitFlash = 0.12;

      const pSpeed = Math.max(1, Math.hypot(proj.vx, proj.vy));
      const pnx = proj.vx / pSpeed;
      const pny = proj.vy / pSpeed;
      const impulse = proj.knockback / hitDrone.stats.totalMass;
      hitDrone.vx += pnx * impulse;
      hitDrone.vy += pny * impulse;

      const hitStabDrop =
        proj.damage * 0.16 * (1 - hitDrone.stats.recoilMitigation * 0.45);
      hitDrone.stability = clamp(hitDrone.stability - hitStabDrop, 0, 100);
      hitDrone.omega += (Math.random() - 0.5) * 2.2 * (1 - hitDrone.stats.controlSkillFactor * 0.5);

      const hfx = Math.cos(hitDrone.angle);
      const hfy = Math.sin(hitDrone.angle);
      const hrx = -hfy;
      const hry = hfx;
      const impactMag = clamp((proj.damage * 0.055) * (1 - hitDrone.stats.recoilMitigation * 0.4), 0.3, 3.2);
      hitDrone.pitchVel += -(pnx * hfx + pny * hfy) * impactMag;
      hitDrone.rollVel += (pnx * hrx + pny * hry) * impactMag * 1.15;

      spawnParticles(state, proj.x, proj.y, 6, proj.color, 'spark', 110, 0.22);

      if (hitDrone.hp <= 0) {
        hitDrone.alive = false;
        spawnParticles(state, hitDrone.x, hitDrone.y, 18, '#f59e0b', 'spark', 150, 0.5);
        spawnParticles(state, hitDrone.x, hitDrone.y, 10, '#64748b', 'smoke', 70, 0.7);
        addCallout(state, hitDrone.x, hitDrone.y - 16, `${hitDrone.callsign} 撃破`, '#34d399');
      }
      continue;
    }

    remaining.push(proj);
  }

  state.projectiles = remaining;
}

function updateEffects(state: BattleState, dt: number): void {
  const nextParticles: typeof state.particles = [];
  for (const p of state.particles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-3.2 * dt);
    p.vy *= Math.exp(-3.2 * dt);
    nextParticles.push(p);
  }
  state.particles = nextParticles;

  const nextCallouts: typeof state.callouts = [];
  for (const c of state.callouts) {
    c.life -= dt;
    if (c.life <= 0) continue;
    c.y += c.vy * dt;
    nextCallouts.push(c);
  }
  state.callouts = nextCallouts;
}

export function computeMissionRank(
  mission: MissionDef,
  remainingHpPct: number,
  avgStabilityPct: number,
  accuracyPct: number,
  duration: number,
): MissionRank {
  const timeScore = clamp(100 - Math.max(0, duration - mission.parTimeSec) * 2.2, 20, 100);
  const totalScore =
    remainingHpPct * 0.4 +
    avgStabilityPct * 0.25 +
    accuracyPct * 0.2 +
    timeScore * 0.15;
  if (totalScore >= 74 && remainingHpPct >= 45) return 'S';
  if (totalScore >= 54) return 'A';
  return 'B';
}

export function evaluateBattleRewards(
  state: BattleState,
  won: boolean,
  records: Record<string, MissionRecord>,
): BattleResultSummary {
  const player = state.drones.find((d) => d.team === 'player')!;
  const accuracyPct =
    player.shotsFired > 0
      ? Math.round((player.shotsHit / player.shotsFired) * 100)
      : 0;
  const avgStabilityPct =
    player.stabilitySamples > 0
      ? Math.round(player.stabilitySum / player.stabilitySamples)
      : Math.round(player.stability);
  const remainingHpPct = Math.round((player.hp / player.maxHp) * 100);

  if (state.isEndless) {
    const earnedExp = 35 + state.wavesCleared * 32 + Math.round(avgStabilityPct * 0.15);
    const waveBonus = state.wavesCleared * 2 + Math.floor(state.wavesCleared / 3) * 2;
    const earnedTokens = Math.max(1, waveBonus);
    const tokenBreakdown =
      state.wavesCleared > 0
        ? `突破Wave×${state.wavesCleared}報酬 ${earnedTokens}RT`
        : '参加補償 1RT';
    const advice =
      state.wavesCleared >= 5
        ? `Wave ${state.wave} まで到達しました！長期戦向けの燃料電池や相変化冷却も強力です。`
        : 'エンドレス戦ではWave間の回復を活かし、冷却や優先目標切替で被弾を抑えるのが有効です。';
    return {
      won: false,
      isEndless: true,
      wavesCleared: state.wavesCleared,
      rank: null,
      duration: state.elapsed,
      shotsFired: player.shotsFired,
      shotsHit: player.shotsHit,
      accuracyPct,
      avgStabilityPct,
      remainingHpPct,
      earnedExp,
      earnedTokens,
      tokenBreakdown,
      advice,
    };
  }

  const baseExp = won ? state.mission.rewardExpWin : state.mission.rewardExpLoss;
  const stabBonus = Math.round(avgStabilityPct * 0.2);
  const earnedExp = baseExp + stabBonus;

  let rank: MissionRank | null = null;
  let earnedTokens = 1;
  let tokenBreakdown = '敗北補償 +1RT';

  if (won) {
    rank = computeMissionRank(
      state.mission,
      remainingHpPct,
      avgStabilityPct,
      accuracyPct,
      state.elapsed,
    );
    const prev = records[state.mission.id];
    const baseRt = state.mission.rewardTokensWin;
    const rankRt = rank === 'S' ? 2 : rank === 'A' ? 1 : 0;
    const firstClearRt = !prev?.cleared ? state.mission.firstClearTokens : 0;
    const firstSRt = rank === 'S' && !prev?.firstSClaimed ? state.mission.firstSTokens : 0;
    earnedTokens = baseRt + rankRt + firstClearRt + firstSRt;

    const parts: string[] = [`基本+${baseRt}`];
    if (rankRt > 0) parts.push(`${rank}評価+${rankRt}`);
    if (firstClearRt > 0) parts.push(`初回+${firstClearRt}`);
    if (firstSRt > 0) parts.push(`初回S+${firstSRt}`);
    tokenBreakdown = `${parts.join(' / ')} RT`;
  }

  let advice = '姿勢安定度・熱管理ともに良好です。次の試験またはパーツ開発へ進めます。';
  if (avgStabilityPct < 62) {
    advice =
      '射撃反動で姿勢が大きく乱れています。「姿勢制御」強化や安定チューニング、ジャイロフレームが有効です。';
  } else if (accuracyPct < 40) {
    advice =
      '命中率が低下しています。武装の適正射程に「交戦距離」を合わせるか、精密武装を検討してください。';
  } else if (!won) {
    advice =
      '高脅威の敵を優先目標に指定し、過熱前に「冷却」モードへ切り替えると継戦能力が上がります。';
  }

  return {
    won,
    isEndless: false,
    wavesCleared: 0,
    rank,
    duration: state.elapsed,
    shotsFired: player.shotsFired,
    shotsHit: player.shotsHit,
    accuracyPct,
    avgStabilityPct,
    remainingHpPct,
    earnedExp,
    earnedTokens,
    tokenBreakdown,
    advice,
  };
}

function advanceEndlessWave(state: BattleState, player: DroneEntity, dt: number): void {
  if (state.waveTransitionTimer === 0) {
    state.wavesCleared += 1;
    state.waveTransitionTimer = 1.6;
    player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3);
    player.heat = Math.max(0, player.heat - player.stats.heatCapacity * 0.45);
    player.overheated = false;
    player.power = Math.min(player.stats.maxPower, player.power + player.stats.maxPower * 0.45);
    player.lowPower = false;
    player.stability = 100;
    addCallout(state, player.x, player.y - 30, `WAVE ${state.wave} 突破! 機体回復`, '#34d399');
    return;
  }

  state.waveTransitionTimer = Math.max(0, state.waveTransitionTimer - dt);
  if (state.waveTransitionTimer === 0) {
    state.wave += 1;
    state.projectiles = [];
    state.manualFocusId = null;
    state.manualFocusTimer = 0;

    const nextSpecs = generateEndlessWaveEnemies(state.wave);
    state.drones = [player];
    nextSpecs.forEach((spec, idx) => {
      state.drones.push(
        createDroneEntity({
          id: `enemy_w${state.wave}_${idx + 1}`,
          name: spec.name,
          callsign: spec.callsign,
          team: 'enemy',
          role: spec.role,
          threatRating: spec.threatRating,
          loadout: spec.loadout,
          control: spec.control,
          x: spec.x,
          y: spec.y,
          angle: Math.PI / 2,
          hpScale: spec.hpScale,
          fireIntervalScale: spec.fireIntervalScale,
        }),
      );
    });
    addCallout(state, ARENA_WIDTH * 0.5, 90, `WAVE ${state.wave} 開始`, '#22d3ee');
  }
}

export function stepBattle(state: BattleState, dt: number): void {
  if (state.phase !== 'running') {
    updateEffects(state, dt);
    return;
  }

  state.elapsed += dt;
  if (state.manualFocusTimer > 0) {
    state.manualFocusTimer = Math.max(0, state.manualFocusTimer - dt);
    if (state.manualFocusTimer === 0) {
      state.manualFocusId = null;
    }
  }

  for (const drone of state.drones) {
    updateDrone(state, drone, dt);
  }
  resolveDroneToDroneSeparation(state.drones);
  updateProjectiles(state, dt);
  updateEffects(state, dt);

  const player = state.drones.find((d) => d.team === 'player');
  const aliveEnemies = state.drones.filter((d) => d.team === 'enemy' && d.alive);

  if (!player || !player.alive) {
    state.phase = 'lost';
    state.result = evaluateBattleRewards(state, false, {});
  } else if (aliveEnemies.length === 0) {
    if (state.isEndless) {
      advanceEndlessWave(state, player, dt);
    } else {
      state.phase = 'won';
      state.result = evaluateBattleRewards(state, true, {});
    }
  }
}

export function extractTelemetry(state: BattleState): BattleTelemetry {
  const player = state.drones.find((d) => d.team === 'player')!;
  const enemies = state.drones.filter((d) => d.team === 'enemy');
  const enemiesRemaining = enemies.filter((e) => e.alive).length;
  const lockedTarget = player.targetId
    ? enemies.find((e) => e.id === player.targetId && e.alive) ?? null
    : null;

  return {
    playerHp: player.hp,
    playerMaxHp: player.maxHp,
    playerStability: player.stability,
    playerHeat: player.heat,
    playerHeatCapacity: player.stats.heatCapacity,
    playerOverheated: player.overheated,
    playerPower: player.power,
    playerMaxPower: player.stats.maxPower,
    playerLowPower: player.lowPower,
    playerAccuracy:
      player.shotsFired > 0
        ? Math.round((player.shotsHit / player.shotsFired) * 100)
        : 100,
    elapsed: state.elapsed,
    enemiesRemaining,
    enemiesTotal: enemies.length,
    lockedTargetCallsign: lockedTarget ? lockedTarget.callsign : null,
    isEndless: state.isEndless,
    wave: state.wave,
    wavesCleared: state.wavesCleared,
  };
}

export function trySelectEnemyAtPoint(
  state: BattleState,
  arenaX: number,
  arenaY: number,
): boolean {
  if (state.phase !== 'running') return false;
  let picked: DroneEntity | null = null;
  let minDist = 42;
  for (const drone of state.drones) {
    if (!drone.alive || drone.team !== 'enemy') continue;
    const d = Math.hypot(drone.x - arenaX, drone.y - arenaY);
    if (d < minDist) {
      minDist = d;
      picked = drone;
    }
  }
  if (!picked) return false;
  state.manualFocusId = picked.id;
  state.manualFocusTimer = 6.0;
  addCallout(state, picked.x, picked.y - 24, `手動ロック ${picked.callsign}`, '#22d3ee');
  return true;
}

export function trySelectEnemyById(
  state: BattleState,
  enemyId: string,
): boolean {
  if (state.phase !== 'running') return false;
  const picked = state.drones.find(
    (d) => d.alive && d.team === 'enemy' && d.id === enemyId,
  );
  if (!picked) return false;
  state.manualFocusId = picked.id;
  state.manualFocusTimer = 6.0;
  addCallout(state, picked.x, picked.y - 24, `手動ロック ${picked.callsign}`, '#22d3ee');
  return true;
}

// ============================================================
// 姿勢制御タブ用：3連射試射シミュレーション
// ============================================================
export interface DryFireSim {
  active: boolean;
  angle: number;
  omega: number;
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  recoilAnim: number;
  stability: number;
  shotsRemaining: number;
  cooldown: number;
  muzzleFlash: number;
  lastDropPct: number;
  history: number[];
  loadout: Loadout;
  control: ControlProfile;
}

export function createDryFireSim(
  loadout: Loadout,
  control: ControlProfile,
): DryFireSim {
  return {
    active: false,
    angle: 0,
    omega: 0,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    recoilAnim: 0,
    stability: 100,
    shotsRemaining: 0,
    cooldown: 0,
    muzzleFlash: 0,
    lastDropPct: 0,
    history: new Array(60).fill(100),
    loadout: { ...loadout },
    control: { ...control },
  };
}

export function triggerDryFireBurst(
  sim: DryFireSim,
  loadout: Loadout,
  control: ControlProfile,
): void {
  sim.loadout = { ...loadout };
  sim.control = { ...control };
  sim.active = true;
  sim.shotsRemaining = 3;
  sim.cooldown = 0;
  sim.stability = 100;
  sim.angle = 0;
  sim.omega = 0;
  sim.pitch = 0;
  sim.pitchVel = 0;
  sim.roll = 0;
  sim.rollVel = 0;
  sim.recoilAnim = 0;
}

export function stepDryFireSim(sim: DryFireSim, dt: number): void {
  const stats = computeStats(sim.loadout, sim.control);
  const weapon = WEAPONS[sim.loadout.weaponId];

  sim.muzzleFlash = Math.max(0, sim.muzzleFlash - dt);
  sim.recoilAnim = Math.max(0, sim.recoilAnim - dt * 5.5);
  if (sim.active && sim.shotsRemaining > 0) {
    sim.cooldown -= dt;
    if (sim.cooldown <= 0) {
      sim.shotsRemaining -= 1;
      sim.cooldown = Math.max(0.24, Math.min(0.65, weapon.fireInterval));
      sim.muzzleFlash = 0.09;

      const isRecoilless = weapon.recoilTorque === 0 && weapon.recoilImpulse === 0;
      sim.recoilAnim = isRecoilless ? 0.15 : 1.0;

      if (!isRecoilless) {
        const tuningNorm = sim.control.tuning / 100;
        const tuningRecoilMult = 0.78 + tuningNorm * 0.48;
        const rawTorqueRatio = weapon.recoilTorque / stats.inertia;
        const drop = rawTorqueRatio * 1.15 * (1 - stats.recoilMitigation) * tuningRecoilMult;
        sim.lastDropPct = drop;
        sim.stability = clamp(sim.stability - drop, 0, 100);

        const dir = sim.shotsRemaining % 2 === 0 ? 1 : -1;
        sim.omega +=
          dir *
          (rawTorqueRatio * 0.14) *
          (1 - stats.recoilMitigation * 0.75) *
          (0.85 + tuningNorm * 0.4);
        sim.pitchVel += clamp(
          rawTorqueRatio * 0.42 * (1 - stats.recoilMitigation * 0.72) * tuningRecoilMult,
          0.35,
          4.8,
        );
        sim.rollVel +=
          dir *
          clamp(rawTorqueRatio * 0.16 * (1 - stats.recoilMitigation * 0.75), 0.1, 1.8);
      } else {
        sim.lastDropPct = 0;
      }
    }
  }

  const kp = 11.5 + stats.controlSkillFactor * 5.0;
  const kd = (3.4 + stats.controlSkillFactor * 1.9) * stats.dampingFactor;
  const accel = clamp(-kp * sim.angle - kd * sim.omega, -stats.turnAccel, stats.turnAccel);
  sim.omega += accel * dt;
  sim.omega *= Math.exp(-2.3 * stats.dampingFactor * dt);
  sim.angle = clamp(sim.angle + sim.omega * dt, -0.75, 0.75);

  const attKp = 28 + stats.controlSkillFactor * 16;
  const attKd = (6.8 + stats.controlSkillFactor * 2.5) * stats.dampingFactor;
  sim.pitchVel += (-attKp * sim.pitch - attKd * sim.pitchVel) * dt;
  sim.rollVel += (-attKp * sim.roll - attKd * sim.rollVel) * dt;
  sim.pitch = clamp(sim.pitch + sim.pitchVel * dt, -0.46, 0.46);
  sim.roll = clamp(sim.roll + sim.rollVel * dt, -0.46, 0.46);

  sim.stability = clamp(
    sim.stability + stats.stabilityRecoveryRate * dt,
    0,
    100,
  );

  sim.history.push(sim.stability);
  if (sim.history.length > 80) {
    sim.history.shift();
  }

  if (sim.shotsRemaining === 0 && sim.stability > 99.2 && Math.abs(sim.angle) < 0.01) {
    sim.active = false;
  }
}
