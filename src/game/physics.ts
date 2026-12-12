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
  ArenaEnvironment,
  BattleAudioEvent,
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
  Particle,
  PlayerControlInput,
  PowerMode,
  RangeOrder,
  TacticalOrders,
  Team,
} from './types';

export const FIXED_DT = 1 / 60;
export const MIN_ALTITUDE = 12;
export const MAX_AIM_PITCH = 0.72;

export function getArenaMaxAltitude(env?: ArenaEnvironment): number {
  if (env === 'urban') return 340;
  if (env === 'orbital') return 320;
  return 200;
}

export function getDefaultSpawnAltitude(env?: ArenaEnvironment): number {
  if (env === 'urban') return 42;
  if (env === 'orbital') return 55;
  return 24;
}

export function getCoverTopZ(cover: CoverRect): number {
  return (cover.height ?? 5.2) * 10;
}

const RANGE_DISTANCE: Record<RangeOrder, number> = {
  close: 210,
  mid: 380,
  long: 560,
};

export function createDefaultPlayerInput(): PlayerControlInput {
  return {
    moveForward: 0,
    moveRight: 0,
    moveUp: 0,
    worldRelativeMove: false,
    turnRate: 0,
    turnDeltaRad: 0,
    pitchRate: 0,
    pitchDeltaRad: 0,
    firing: false,
    boosting: false,
    cooling: false,
    aimAssist: true,
  };
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function segmentIntersectsBox3D(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  r: CoverRect,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  const topZ = getCoverTopZ(r);
  let t0 = 0;
  let t1 = 1;

  const checks: [number, number][] = [
    [-dx, x1 - r.x],
    [dx, r.x + r.w - x1],
    [-dy, y1 - r.y],
    [dy, r.y + r.h - y1],
    [-dz, z1],
    [dz, topZ - z1],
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

function segmentPointDistSq3D(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  px: number,
  py: number,
  pz: number,
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const vz = z2 - z1;
  const lenSq = vx * vx + vy * vy + vz * vz;
  if (lenSq < 1e-8) {
    const dx = px - x1;
    const dy = py - y1;
    const dz = pz - z1;
    return dx * dx + dy * dy + dz * dz;
  }
  const t = clamp(
    ((px - x1) * vx + (py - y1) * vy + (pz - z1) * vz) / lenSq,
    0,
    1,
  );
  const cx = x1 + vx * t;
  const cy = y1 + vy * t;
  const cz = z1 + vz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  covers: CoverRect[],
  z1 = 24,
  z2 = 24,
): boolean {
  for (const cover of covers) {
    if (segmentIntersectsBox3D(x1, y1, z1, x2, y2, z2, cover)) {
      return false;
    }
  }
  return true;
}

function findBlockingCover(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  covers: CoverRect[],
  z1 = 24,
  z2 = 24,
): CoverRect | null {
  for (const cover of covers) {
    if (segmentIntersectsBox3D(x1, y1, z1, x2, y2, z2, cover)) {
      return cover;
    }
  }
  return null;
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
  z: number;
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
    z: params.z,
    vx: 0,
    vy: 0,
    vz: 0,
    angle: params.angle,
    omega: 0,
    desiredAngle: params.angle,
    aimPitch: 0,
    desiredAimPitch: 0,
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
    boostIntensity: 0,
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

  const defaultAlt = getDefaultSpawnAltitude(effectiveMission.environment);
  const drones: DroneEntity[] = [];
  drones.push(
    createDroneEntity({
      id: 'player',
      name: '試験ロボットBR-01',
      callsign: 'BR-01',
      team: 'player',
      role: 'player_unit',
      threatRating: 3.0,
      loadout: playerLoadout,
      control: playerControl,
      x: ARENA_WIDTH * 0.5,
      y: ARENA_HEIGHT - 190,
      z: defaultAlt,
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
        z: spec.z ?? defaultAlt + (idx % 3) * 26,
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
    audioEvents: [],
    orders: { ...initialOrders },
    playerInput: createDefaultPlayerInput(),
    manualFocusId: null,
    manualFocusTimer: 0,
    overdriveGauge: 0,
    overdriveActiveTimer: 0,
    overdriveDuration: 5.0,
    hitMarkerTimer: 0,
    hitMarkerKill: false,
    playerDamageFlash: 0,
    slowMoTimer: 0,
    nextEntitySeq: 1,
    result: null,
  };
}

function pushAudioEvent(state: BattleState, ev: BattleAudioEvent): void {
  if (state.audioEvents.length >= 24) {
    state.audioEvents.shift();
  }
  state.audioEvents.push(ev);
}

export function drainAudioEvents(state: BattleState): BattleAudioEvent[] {
  if (state.audioEvents.length === 0) return [];
  const out = state.audioEvents;
  state.audioEvents = [];
  return out;
}

export function activateTacticalOverdrive(state: BattleState): boolean {
  if (state.phase !== 'running') return false;
  if (state.overdriveActiveTimer > 0 || state.overdriveGauge < 100) return false;
  const player = state.drones.find((d) => d.team === 'player' && d.alive);
  if (!player) return false;

  state.overdriveGauge = 0;
  state.overdriveActiveTimer = state.overdriveDuration;
  player.heat = Math.max(0, player.heat * 0.15);
  player.overheated = false;
  player.power = Math.min(player.stats.maxPower, player.power + player.stats.maxPower * 0.35);
  player.lowPower = false;
  player.stability = 100;
  player.aimJitterOffset = 0;

  spawnParticles(state, player.x, player.y, 1, '#22d3ee', 'ring', 0, 0.45, player.z);
  spawnParticles(state, player.x, player.y, 14, '#67e8f9', 'vent', 125, 0.42, player.z);
  addCallout(state, player.x, player.y - 30, 'TACTICAL OVERDRIVE!', '#38bdf8', player.z + 18);
  pushAudioEvent(state, { type: 'overdrive' });
  return true;
}

export function getEffectiveSpreadRad(
  drone: DroneEntity,
  targetEvasionPenalty = 0,
): number {
  const baseRad =
    ((drone.weapon.baseSpreadDeg * Math.PI) / 180) *
    (1 - clamp(drone.stats.spreadReduction, 0, 0.5));
  const instability = clamp(1 - drone.stability / 100, 0, 1);
  const instabilitySpread = Math.pow(instability, 1.35) * 0.3;
  const angularRateSpread = Math.min(0.18, Math.abs(drone.omega) * 0.065);
  const mitigatedEvasion =
    targetEvasionPenalty * (1 - clamp(drone.stats.stealthCounter, 0, 0.92));
  return baseRad + instabilitySpread + angularRateSpread + mitigatedEvasion;
}

function addCallout(
  state: BattleState,
  x: number,
  y: number,
  text: string,
  color: string,
  z = 26,
): void {
  if (state.callouts.length > 14) {
    state.callouts.shift();
  }
  state.callouts.push({
    x,
    y,
    z,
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
  kind: Particle['kind'],
  speedMax: number,
  life: number,
  z = 24,
): void {
  for (let i = 0; i < count; i++) {
    if (state.particles.length > 300) {
      state.particles.shift();
    }
    const ang = Math.random() * Math.PI * 2;
    const el = (Math.random() - 0.5) * Math.PI * 0.72;
    const spd = kind === 'ring' ? 0 : (0.25 + Math.random() * 0.75) * speedMax;
    const size =
      kind === 'ring'
        ? 8
        : kind === 'debris'
          ? 2.8 + Math.random() * 2.4
          : kind === 'trail'
            ? 1.4 + Math.random() * 1.1
            : 2 + Math.random() * 2.5;
    state.particles.push({
      x,
      y,
      z,
      vx: Math.cos(el) * Math.cos(ang) * spd,
      vy: Math.cos(el) * Math.sin(ang) * spd,
      vz: Math.sin(el) * spd * 0.85,
      size,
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

    // プレイヤー直接操作時は、現在の3D照準方向（方位＋仰角）に最も近い敵を自動ロック候補にする
    let best = hostiles[0];
    let bestScore = -Infinity;
    for (const candidate of hostiles) {
      const dx = candidate.x - drone.x;
      const dy = candidate.y - drone.y;
      const dz = candidate.z - drone.z;
      const horizDist = Math.max(1, Math.hypot(dx, dy));
      const dist = Math.hypot(dx, dy, dz);
      const bearing = Math.atan2(dy, dx);
      const elev = Math.atan2(dz, horizDist);
      const angDiff = Math.abs(wrapAngle(bearing - drone.angle));
      const elDiff = Math.abs(elev - drone.aimPitch);
      const score = -angDiff * 650 - elDiff * 480 - dist * 0.45;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  }

  return hostiles[0];
}

export function computeLeadPoint(
  shooter: DroneEntity,
  target: DroneEntity,
  maxAltitude = 340,
): { x: number; y: number; z: number } {
  const dist = Math.hypot(
    target.x - shooter.x,
    target.y - shooter.y,
    target.z - shooter.z,
  );
  const leadFactor = clamp(
    0.45 + shooter.stats.controlSkillFactor * 0.48 + shooter.stats.leadAccuracyBonus,
    0.35,
    1.0,
  );
  const timeToHit = dist / Math.max(200, shooter.weapon.projectileSpeed);
  return {
    x: clamp(target.x + target.vx * timeToHit * leadFactor, 24, ARENA_WIDTH - 24),
    y: clamp(target.y + target.vy * timeToHit * leadFactor, 24, ARENA_HEIGHT - 24),
    z: clamp(target.z + target.vz * timeToHit * leadFactor, MIN_ALTITUDE, maxAltitude),
  };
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
      return 210;
    case 'heavy_gunner':
      return 560;
    case 'ace_duelist':
      return 340;
    case 'rifleman':
    default:
      return 380;
  }
}

function computeAvoidanceForce(
  drone: DroneEntity,
  covers: CoverRect[],
  maxAltitude: number,
): { ax: number; ay: number; az: number } {
  let ax = 0;
  let ay = 0;
  let az = 0;
  const margin = drone.stats.frameRadius + 24;

  if (drone.x < margin) ax += (margin - drone.x) / margin;
  if (drone.x > ARENA_WIDTH - margin) ax -= (drone.x - (ARENA_WIDTH - margin)) / margin;
  if (drone.y < margin) ay += (margin - drone.y) / margin;
  if (drone.y > ARENA_HEIGHT - margin) ay -= (drone.y - (ARENA_HEIGHT - margin)) / margin;

  const altMargin = 24;
  if (drone.z < MIN_ALTITUDE + altMargin) {
    az += (MIN_ALTITUDE + altMargin - drone.z) / altMargin;
  }
  if (drone.z > maxAltitude - altMargin) {
    az -= (drone.z - (maxAltitude - altMargin)) / altMargin;
  }

  for (const cover of covers) {
    const topZ = getCoverTopZ(cover);
    // 遮蔽物の上空を飛んでいるときは水平回避を不要にする
    if (drone.z > topZ + 12) continue;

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
      if (drone.z > topZ - 26 && topZ + 22 < maxAltitude) {
        az += 0.65;
      }
    }
  }

  return { ax, ay, az };
}

function resolveDroneCollisions(state: BattleState, drone: DroneEntity): void {
  const r = drone.stats.frameRadius;
  const halfH = Math.max(8, r * 0.55);
  const restitution = 0.28;
  const maxAlt = getArenaMaxAltitude(state.mission.environment);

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

  if (drone.z < MIN_ALTITUDE) {
    drone.z = MIN_ALTITUDE;
    if (drone.vz < 0) {
      drone.vz = -drone.vz * 0.22;
    }
  } else if (drone.z > maxAlt) {
    drone.z = maxAlt;
    if (drone.vz > 0) {
      drone.vz = -drone.vz * 0.22;
    }
  }

  for (const cover of state.mission.covers) {
    const topZ = getCoverTopZ(cover);
    // 遮蔽物・ビル屋上より上空なら衝突せず飛び越えられる
    if (drone.z >= topZ + halfH) continue;

    const nearestX = clamp(drone.x, cover.x, cover.x + cover.w);
    const nearestY = clamp(drone.y, cover.y, cover.y + cover.h);
    const dx = drone.x - nearestX;
    const dy = drone.y - nearestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < r * r) {
      // 屋上付近から降りてきた場合は屋上に乗る／跳ね返る
      if (drone.z >= topZ - 6 && topZ + halfH <= maxAlt) {
        drone.z = topZ + halfH;
        if (drone.vz < 0) {
          drone.vz = -drone.vz * 0.2;
        }
        continue;
      }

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
        // 内部に入り込んでしまった場合は最も近い側面または屋上へ脱出
        const distLeft = Math.abs(drone.x - cover.x);
        const distRight = Math.abs(cover.x + cover.w - drone.x);
        const distTop = Math.abs(drone.y - cover.y);
        const distBottom = Math.abs(cover.y + cover.h - drone.y);
        const minEdge = Math.min(distLeft, distRight, distTop, distBottom);
        if (minEdge === distLeft) drone.x = cover.x - r;
        else if (minEdge === distRight) drone.x = cover.x + cover.w + r;
        else if (minEdge === distTop) drone.y = cover.y - r;
        else drone.y = cover.y + cover.h + r;
      }
    }
  }
}

function resolveDroneToDroneSeparation(drones: DroneEntity[], maxAlt: number): void {
  for (let i = 0; i < drones.length; i++) {
    const a = drones[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < drones.length; j++) {
      const b = drones[j];
      if (!b.alive) continue;
      const minDist = a.stats.frameRadius + b.stats.frameRadius + 6;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const nz = dist > 0.001 ? dz / dist : 0;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        a.z = clamp(a.z - nz * overlap, MIN_ALTITUDE, maxAlt);
        b.x += nx * overlap;
        b.y += ny * overlap;
        b.z = clamp(b.z + nz * overlap, MIN_ALTITUDE, maxAlt);
      }
    }
  }
}

function fireWeapon(
  state: BattleState,
  drone: DroneEntity,
  mode: PowerMode,
  target: DroneEntity | null,
): void {
  const weapon = drone.weapon;
  const stats = drone.stats;
  const isTacticalOd = drone.team === 'player' && state.overdriveActiveTimer > 0;
  const heatScale = (mode === 'overdrive' ? 1.45 : 1.0) * (isTacticalOd ? 0.55 : 1.0);
  const powerScale = (mode === 'overdrive' ? 1.35 : 1.0) * (isTacticalOd ? 0.65 : 1.0);

  if (drone.power < weapon.powerPerShot * 0.5) {
    return;
  }

  drone.power = clamp(drone.power - weapon.powerPerShot * powerScale, 0, stats.maxPower);
  drone.heat = clamp(drone.heat + weapon.heatPerShot * heatScale, 0, stats.heatCapacity * 1.15);
  const baseInterval =
    (mode === 'overdrive' ? weapon.fireInterval * 0.85 : weapon.fireInterval) *
    (isTacticalOd ? 0.68 : 1.0);
  drone.fireCooldown = baseInterval * drone.fireIntervalScale;
  drone.muzzleFlash = 0.095;

  const isRecoilless = weapon.recoilTorque === 0 && weapon.recoilImpulse === 0;
  drone.recoilAnim = isRecoilless ? 0.15 : isTacticalOd ? 0.38 : 1.0;

  // ステルス機に対する照準難化を加味した散布角
  const evasionPenalty = target ? target.stats.evasionSpreadPenalty : 0;
  const spreadRad =
    getEffectiveSpreadRad(drone, evasionPenalty) *
    (isTacticalOd ? 0.45 : 1.0);
  const muzzleDist = stats.frameRadius + 9;
  const baseAngle = drone.angle + drone.aimJitterOffset;
  const baseEl = drone.aimPitch;
  const shotDamage = isTacticalOd ? weapon.damage * 1.28 : weapon.damage;

  for (let p = 0; p < weapon.pellets; p++) {
    const pelletAz = (Math.random() - 0.5) * 2 * spreadRad;
    const pelletEl = (Math.random() - 0.5) * 2 * spreadRad * 0.75;
    const shotAngle = baseAngle + pelletAz;
    const shotEl = clamp(baseEl + pelletEl, -0.95, 0.95);
    const cosEl = Math.cos(shotEl);
    const dirX = cosEl * Math.cos(shotAngle);
    const dirY = cosEl * Math.sin(shotAngle);
    const dirZ = Math.sin(shotEl);
    const sx = drone.x + dirX * muzzleDist;
    const sy = drone.y + dirY * muzzleDist;
    const sz = Math.max(4, drone.z + dirZ * muzzleDist);

    const homingRate = (weapon.homingTurnRate ?? 0) * (1 + stats.homingBonus);
    const projRadius =
      weapon.kind === 'emp'
        ? 6.4
        : weapon.kind === 'explosive' || weapon.kind === 'loitering'
          ? 4.0
          : weapon.id === 'coilgun_35'
            ? 3.8
            : weapon.kind === 'missile' || weapon.kind === 'rocket'
              ? 3.4
              : weapon.kind === 'laser'
                ? 2.8
                : 2.5;

    state.projectiles.push({
      id: `proj_${state.nextEntitySeq++}`,
      ownerId: drone.id,
      team: drone.team,
      kind: weapon.kind,
      weaponId: weapon.id,
      targetId: target ? target.id : null,
      homingTurnRate: homingRate,
      splashRadius: weapon.splashRadius ?? 0,
      armorPierce: weapon.armorPierce ?? 0,
      empStabilityDrain: weapon.empStabilityDrain ?? 0,
      empPowerDrain: weapon.empPowerDrain ?? 0,
      empHeatSpike: weapon.empHeatSpike ?? 0,
      x: sx,
      y: sy,
      z: sz,
      prevX: sx,
      prevY: sy,
      prevZ: sz,
      vx: dirX * weapon.projectileSpeed,
      vy: dirY * weapon.projectileSpeed,
      vz: dirZ * weapon.projectileSpeed,
      damage: shotDamage,
      knockback: (weapon.recoilImpulse * 0.35) / weapon.pellets,
      radius: projRadius,
      life: 0,
      maxLife: weapon.maxRange / weapon.projectileSpeed,
      color: isTacticalOd ? '#38bdf8' : weapon.color,
    });
  }

  drone.shotsFired += 1;
  pushAudioEvent(state, {
    type: 'fire',
    weaponId: weapon.id,
    isPlayer: drone.team === 'player',
  });

  if (!isRecoilless) {
    const odRecoilScale = isTacticalOd ? 0.12 : 1.0;
    const recoilVel = (weapon.recoilImpulse / stats.totalMass) * odRecoilScale;
    const cosBaseEl = Math.cos(baseEl);
    drone.vx -= cosBaseEl * Math.cos(drone.angle) * recoilVel;
    drone.vy -= cosBaseEl * Math.sin(drone.angle) * recoilVel;
    drone.vz -= Math.sin(baseEl) * recoilVel * 0.75;

    const prevStability = drone.stability;
    const tuningNorm = drone.control.tuning / 100;
    const tuningRecoilMult = 0.78 + tuningNorm * 0.48;
    const rawTorqueRatio = weapon.recoilTorque / stats.inertia;
    const stabilityDrop =
      rawTorqueRatio * 1.15 * (1 - stats.recoilMitigation) * tuningRecoilMult * odRecoilScale;
    drone.stability = clamp(drone.stability - stabilityDrop, 0, 100);

    const kickDirection = Math.random() < 0.5 ? -1 : 1;
    const omegaKick =
      kickDirection *
      (rawTorqueRatio * 0.11) *
      (1 - stats.recoilMitigation * 0.75) *
      (0.85 + tuningNorm * 0.4) *
      odRecoilScale;
    drone.omega += omegaKick;
    drone.aimJitterOffset = clamp(
      drone.aimJitterOffset + kickDirection * (1 - stats.controlSkillFactor) * 0.08 * odRecoilScale,
      -0.25,
      0.25,
    );

    drone.pitchVel +=
      clamp(
        rawTorqueRatio * 0.42 * (1 - stats.recoilMitigation * 0.72) * tuningRecoilMult,
        0.35,
        4.8,
      ) * odRecoilScale;
    drone.rollVel +=
      kickDirection *
      clamp(rawTorqueRatio * 0.16 * (1 - stats.recoilMitigation * 0.75), 0.1, 1.8) *
      odRecoilScale;

    if (prevStability >= 55 && drone.stability < 55 && drone.team === 'player') {
      addCallout(state, drone.x, drone.y - 24, '姿勢乱れ', '#f59e0b', drone.z + 18);
    }
  }

  const cosBaseEl = Math.cos(baseEl);
  spawnParticles(
    state,
    drone.x + cosBaseEl * Math.cos(drone.angle) * muzzleDist,
    drone.y + cosBaseEl * Math.sin(drone.angle) * muzzleDist,
    weapon.id === 'coilgun_35' ? 7 : 4,
    isTacticalOd ? '#67e8f9' : weapon.color,
    'spark',
    95,
    0.16,
    Math.max(4, drone.z + Math.sin(baseEl) * muzzleDist),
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
    ? Math.hypot(target.x - drone.x, target.y - drone.y, target.z - drone.z)
    : 380;
  const maxAlt = getArenaMaxAltitude(state.mission.environment);

  const isPlayer = drone.team === 'player';
  const inp = state.playerInput;
  const isPlayerBoosting =
    isPlayer && inp.boosting && !inp.cooling && !drone.overheated && drone.power > 4;
  drone.boostIntensity = isPlayerBoosting
    ? Math.min(1, drone.boostIntensity + dt * 6)
    : Math.max(0, drone.boostIntensity - dt * 5);

  const mode: PowerMode = isPlayer
    ? inp.cooling
      ? 'cooling'
      : isPlayerBoosting
        ? 'overdrive'
        : 'normal'
    : determineDronePowerMode(drone, state, distToTarget);

  if (!drone.overheated && drone.heat >= stats.heatCapacity) {
    drone.overheated = true;
    addCallout(state, drone.x, drone.y - 26, '過熱制限', '#ef4444', drone.z + 18);
    spawnParticles(state, drone.x, drone.y, 10, '#f97316', 'smoke', 55, 0.5, drone.z);
    if (isPlayer) {
      pushAudioEvent(state, { type: 'overheat' });
    }
  } else if (
    drone.overheated &&
    drone.heat <= stats.heatCapacity * stats.overheatRecoveryRatio
  ) {
    drone.overheated = false;
    if (isPlayer) {
      addCallout(state, drone.x, drone.y - 24, '冷却完了', '#34d399', drone.z + 18);
    }
  }

  if (!drone.lowPower && drone.power <= stats.maxPower * 0.08) {
    drone.lowPower = true;
    if (isPlayer) {
      addCallout(state, drone.x, drone.y - 24, '電力低下', '#f59e0b', drone.z + 18);
    }
  } else if (drone.lowPower && drone.power >= stats.maxPower * 0.22) {
    drone.lowPower = false;
  }

  let moveDirX = 0;
  let moveDirY = 0;
  let moveDirZ = 0;
  let thrustInput = 0;
  let hasLos = false;
  let desiredOmega = 0;

  if (isPlayer) {
    // プレイヤー完全手動3D操縦（前後左右＋上昇下降＋ピッチ連動飛行＋3D自由照準）
    const inFwd = clamp(inp.moveForward, -1, 1);
    const inRight = clamp(inp.moveRight, -1, 1);
    const inUp = clamp(inp.moveUp, -1, 1);
    let rawX = 0;
    let rawY = 0;
    if (inp.worldRelativeMove) {
      rawX = inRight;
      rawY = -inFwd;
    } else {
      const fX = Math.cos(drone.angle);
      const fY = Math.sin(drone.angle);
      const rX = -fY;
      const rY = fX;
      rawX = fX * inFwd + rX * inRight;
      rawY = fY * inFwd + rY * inRight;
    }
    // FPV/TPSでは機首の仰角方向へ前進すると自然に上昇・降下し、E/Q・▲▼ボタンで独立垂直推力も出力
    const pitchCoupleZ = inp.worldRelativeMove ? 0 : Math.sin(drone.aimPitch) * inFwd * 0.68;
    const rawZ = clamp(inUp + pitchCoupleZ, -1, 1);

    const rawMag = Math.hypot(rawX, rawY, rawZ);
    if (rawMag > 0.04) {
      moveDirX = rawX / rawMag;
      moveDirY = rawY / rawMag;
      moveDirZ = rawZ / rawMag;
      thrustInput = Math.min(1, rawMag);
    } else if (isPlayerBoosting) {
      // ニュートラル状態でブーストを押した場合は現在の3D照準方向へダッシュ
      const cosEl = Math.cos(drone.aimPitch);
      moveDirX = cosEl * Math.cos(drone.angle);
      moveDirY = cosEl * Math.sin(drone.angle);
      moveDirZ = Math.sin(drone.aimPitch);
      thrustInput = 1.0;
    }

    // マウス／ドラッグの直接3D旋回・仰角＋キーボード連続旋回・仰角
    const turnSpeedRad = 2.6 + stats.controlSkillFactor * 0.85;
    const pitchSpeedRad = 1.9 + stats.controlSkillFactor * 0.5;
    const manualTurn = inp.turnDeltaRad + clamp(inp.turnRate, -1, 1) * turnSpeedRad * dt;
    const manualPitch = inp.pitchDeltaRad + clamp(inp.pitchRate, -1, 1) * pitchSpeedRad * dt;
    inp.turnDeltaRad = 0;
    inp.pitchDeltaRad = 0;
    drone.desiredAngle = wrapAngle(drone.desiredAngle + manualTurn);
    drone.desiredAimPitch = clamp(
      drone.desiredAimPitch + manualPitch,
      -MAX_AIM_PITCH,
      MAX_AIM_PITCH,
    );

    // 視界内のロック目標に対する3Dソフトエイムアシスト（任意ON/OFF可）
    if (target) {
      hasLos = hasLineOfSight(
        drone.x,
        drone.y,
        target.x,
        target.y,
        state.mission.covers,
        drone.z,
        target.z,
      );
      if (
        inp.aimAssist &&
        hasLos &&
        Math.abs(manualTurn) < 0.04 &&
        Math.abs(manualPitch) < 0.04 &&
        Math.abs(inp.turnRate) < 0.1 &&
        Math.abs(inp.pitchRate) < 0.1
      ) {
        const lead = computeLeadPoint(drone, target, maxAlt);
        const leadDx = lead.x - drone.x;
        const leadDy = lead.y - drone.y;
        const leadDz = lead.z - drone.z;
        const leadHoriz = Math.max(1, Math.hypot(leadDx, leadDy));
        const leadAngle = Math.atan2(leadDy, leadDx);
        const leadPitch = clamp(Math.atan2(leadDz, leadHoriz), -MAX_AIM_PITCH, MAX_AIM_PITCH);
        const diff = wrapAngle(leadAngle - drone.desiredAngle);
        const elDiff = leadPitch - drone.desiredAimPitch;
        const assistCone = 0.24 + stats.aimAssistConeBonus;
        if (Math.abs(diff) < assistCone && Math.abs(elDiff) < assistCone * 1.15) {
          drone.desiredAngle = wrapAngle(drone.desiredAngle + diff * Math.min(1, 3.8 * dt));
          drone.desiredAimPitch = clamp(
            drone.desiredAimPitch + elDiff * Math.min(1, 3.6 * dt),
            -MAX_AIM_PITCH,
            MAX_AIM_PITCH,
          );
        }
      }
    }
  } else if (target) {
    const dx = target.x - drone.x;
    const dy = target.y - drone.y;
    const horizDist = Math.max(1, Math.hypot(dx, dy));
    const dirX = dx / horizDist;
    const dirY = dy / horizDist;
    const perpX = -dirY * drone.strafeSign;
    const perpY = dirX * drone.strafeSign;

    const blockingCover = findBlockingCover(
      drone.x,
      drone.y,
      target.x,
      target.y,
      state.mission.covers,
      drone.z,
      target.z,
    );
    hasLos = blockingCover === null;
    const desiredDist = determineDesiredDistance(drone, state);
    const distErr = horizDist - desiredDist;

    let radialWeight = clamp(distErr / 130, -1, 1);
    let strafeWeight = drone.role === 'heavy_gunner' ? 0.32 : 0.62;
    let flankX = perpX;
    let flankY = perpY;

    // 敵AIの立体高度制御：ロール別巡航高度＋プレイヤー高度追従＋遮蔽物飛び越し
    const env = state.mission.environment;
    const roleBaseZ =
      env === 'urban'
        ? drone.role === 'ace_duelist'
          ? 145
          : drone.role === 'heavy_gunner'
            ? 105
            : drone.role === 'scout'
              ? 68
              : 52
        : env === 'orbital'
          ? drone.role === 'ace_duelist'
            ? 165
            : drone.role === 'heavy_gunner'
              ? 115
              : drone.role === 'scout'
                ? 75
                : 90
          : drone.role === 'ace_duelist'
            ? 95
            : drone.role === 'heavy_gunner'
              ? 78
              : drone.role === 'scout'
                ? 42
                : 48;
    const phaseSeed = (drone.id.charCodeAt(drone.id.length - 1) || 1) * 1.7;
    const verticalWeave = Math.sin(state.elapsed * 0.85 + phaseSeed) * 24;
    let desiredZ = clamp(
      roleBaseZ * 0.55 + target.z * 0.45 + verticalWeave,
      MIN_ALTITUDE + 10,
      maxAlt - 18,
    );

    if (blockingCover) {
      const coverOverZ = getCoverTopZ(blockingCover) + 28;
      if (coverOverZ < maxAlt - 14 && drone.role !== 'rifleman') {
        // 高機動・高高度機はビル上空へ上昇して射線を通す
        desiredZ = Math.max(desiredZ, coverOverZ);
      }

      const leftX = blockingCover.x - drone.stats.frameRadius - 26;
      const rightX = blockingCover.x + blockingCover.w + drone.stats.frameRadius + 26;
      const midY = blockingCover.y + blockingCover.h * 0.5;
      const leftValid = leftX > 36;
      const rightValid = rightX < ARENA_WIDTH - 36;
      const leftCost =
        Math.hypot(leftX - drone.x, midY - drone.y) +
        Math.hypot(target.x - leftX, target.y - midY);
      const rightCost =
        Math.hypot(rightX - drone.x, midY - drone.y) +
        Math.hypot(target.x - rightX, target.y - midY);
      const chooseLeft = leftValid && (!rightValid || leftCost <= rightCost);
      const wpX = chooseLeft ? leftX : rightX;
      const wpY = midY;
      const fdx = wpX - drone.x;
      const fdy = wpY - drone.y;
      const fLen = Math.max(1, Math.hypot(fdx, fdy));
      flankX = fdx / fLen;
      flankY = fdy / fLen;
      strafeWeight = mode === 'cooling' ? 0.45 : 1.38;
      radialWeight = mode === 'cooling' ? -0.35 : clamp(radialWeight, -0.2, 0.65);
    }

    moveDirX = dirX * radialWeight + flankX * strafeWeight;
    moveDirY = dirY * radialWeight + flankY * strafeWeight;
    moveDirZ = clamp((desiredZ - drone.z) / 55, -0.95, 0.95);

    const lead = computeLeadPoint(drone, target, maxAlt);
    const leadDx = lead.x - drone.x;
    const leadDy = lead.y - drone.y;
    const leadDz = lead.z - drone.z;
    drone.desiredAngle = Math.atan2(leadDy, leadDx);
    drone.desiredAimPitch = clamp(
      Math.atan2(leadDz, Math.max(1, Math.hypot(leadDx, leadDy))),
      -MAX_AIM_PITCH,
      MAX_AIM_PITCH,
    );

    const relVx = target.vx - drone.vx;
    const relVy = target.vy - drone.vy;
    const targetAngVel = clamp(
      (dx * relVy - dy * relVx) / (horizDist * horizDist),
      -3.0,
      3.0,
    );
    desiredOmega = targetAngVel * (0.4 + stats.controlSkillFactor * 0.55);

    const avoid = computeAvoidanceForce(drone, state.mission.covers, maxAlt);
    moveDirX += avoid.ax * 1.45;
    moveDirY += avoid.ay * 1.45;
    moveDirZ += avoid.az * 1.25;

    const moveMag = Math.hypot(moveDirX, moveDirY, moveDirZ);
    if (moveMag > 0.001) {
      moveDirX /= moveMag;
      moveDirY /= moveMag;
      moveDirZ /= moveMag;
      thrustInput = moveMag > 0.05 ? clamp(moveMag, 0.35, 1) : 0;
    }
  }

  const isTacticalOd = isPlayer && state.overdriveActiveTimer > 0;
  const boostThrustMult = isPlayerBoosting ? 1.88 : mode === 'overdrive' ? 1.32 : mode === 'cooling' ? 0.68 : 1.0;
  const boostSpeedMult = isPlayerBoosting ? 1.68 : mode === 'overdrive' ? 1.28 : mode === 'cooling' ? 0.72 : 1.0;
  const modeThrustMult = boostThrustMult * (isTacticalOd ? 1.18 : 1.0);
  const modeTorqueMult =
    (mode === 'overdrive' ? 1.22 : mode === 'cooling' ? 0.88 : 1.0) *
    (isTacticalOd ? 1.25 : 1.0);
  const overheatMult = drone.overheated ? 0.52 : 1.0;
  const lowPowerMult = drone.lowPower ? 0.58 : 1.0;

  const effectiveThrust = stats.thrustAccel * modeThrustMult * overheatMult * lowPowerMult;
  const effectiveTurnAccel = stats.turnAccel * modeTorqueMult * lowPowerMult;

  drone.thrustIntensity = thrustInput;

  drone.vx += moveDirX * effectiveThrust * thrustInput * dt;
  drone.vy += moveDirY * effectiveThrust * thrustInput * dt;
  drone.vz += moveDirZ * effectiveThrust * 0.95 * thrustInput * dt;

  // 低軌道ステージでは慣性ドリフトが強め・減衰が控えめになる
  const linearDrag = state.mission.linearDrag ?? 1.65;
  const angDampMult = state.mission.angularDampingMult ?? 1.0;
  const dragFactor = Math.exp(-linearDrag * dt);
  drone.vx *= dragFactor;
  drone.vy *= dragFactor;
  drone.vz *= dragFactor;

  const maxSpeed =
    stats.maxSpeed *
    boostSpeedMult *
    (isTacticalOd ? 1.15 : 1.0) *
    overheatMult *
    lowPowerMult *
    (state.mission.environment === 'orbital' ? 1.14 : 1.0);
  const speed = Math.hypot(drone.vx, drone.vy, drone.vz);
  if (speed > maxSpeed && speed > 0.001) {
    const scale = maxSpeed / speed;
    drone.vx *= scale;
    drone.vy *= scale;
    drone.vz *= scale;
  }

  drone.x += drone.vx * dt;
  drone.y += drone.vy * dt;
  drone.z += drone.vz * dt;
  resolveDroneCollisions(state, drone);

  const angleError = wrapAngle(drone.desiredAngle - drone.angle);
  const kp = isPlayer
    ? 18.0 + stats.controlSkillFactor * 8.0
    : 11.0 + stats.controlSkillFactor * 5.0;
  const kd =
    (isPlayer ? 3.8 + stats.controlSkillFactor * 1.8 : 2.6 + stats.controlSkillFactor * 1.4) *
    stats.dampingFactor *
    (isTacticalOd ? 1.35 : 1.0);
  const controlEffort = clamp(kp * angleError - kd * (drone.omega - desiredOmega), -1, 1);

  if (controlEffort > 0.14) drone.rcsLeftPulse = Math.min(1, controlEffort);
  if (controlEffort < -0.14) drone.rcsRightPulse = Math.min(1, -controlEffort);

  const jitterNoise =
    isTacticalOd || isPlayer
      ? 0
      : (1 - stats.controlSkillFactor) *
        0.45 *
        Math.sin(state.elapsed * 7.3 + 2.1);

  drone.omega += (controlEffort * effectiveTurnAccel * (isPlayer ? 1.35 : 1.0) + jitterNoise) * dt;
  drone.omega *= Math.exp(-(isPlayer ? 1.25 : 0.8) * stats.dampingFactor * angDampMult * dt);
  drone.angle = wrapAngle(drone.angle + drone.omega * dt);

  // 3D照準仰角の追従（プレイヤーはダイレクト追従、敵AIは滑らか追従）
  const aimPitchBlend = 1 - Math.exp(-(isPlayer ? 22 : 10) * dt);
  drone.aimPitch = clamp(
    drone.aimPitch + (drone.desiredAimPitch - drone.aimPitch) * aimPitchBlend,
    -MAX_AIM_PITCH,
    MAX_AIM_PITCH,
  );
  const pitchError = drone.desiredAimPitch - drone.aimPitch;

  // 3D姿勢（移動傾き＋反動ピッチ／被弾ロールのPD復帰）
  const fwdX = Math.cos(drone.angle);
  const fwdY = Math.sin(drone.angle);
  const rightX = -fwdY;
  const rightY = fwdX;
  const fwdSpeed = drone.vx * fwdX + drone.vy * fwdY;
  const rightSpeed = drone.vx * rightX + drone.vy * rightY;
  const tiltGain = 0.75 + (drone.control.tuning / 100) * 0.65;
  const targetPitch = clamp((-fwdSpeed / Math.max(100, stats.maxSpeed)) * 0.15 * tiltGain, -0.24, 0.24);
  const targetRoll = clamp((rightSpeed / Math.max(100, stats.maxSpeed)) * 0.22 * tiltGain, -0.3, 0.3);
  const wobble = isTacticalOd ? 0 : (1 - drone.stability / 100) * 0.09;
  const pitchErr = targetPitch + wobble * Math.sin(state.elapsed * 9.5) - drone.pitch;
  const rollErr = targetRoll + wobble * Math.cos(state.elapsed * 8.2) - drone.roll;
  const attKp = (28 + stats.controlSkillFactor * 16) * (isTacticalOd ? 1.5 : 1.0);
  const attKd = (6.8 + stats.controlSkillFactor * 2.5) * stats.dampingFactor * Math.sqrt(angDampMult);
  drone.pitchVel += (attKp * pitchErr - attKd * drone.pitchVel) * dt;
  drone.rollVel += (attKp * rollErr - attKd * drone.rollVel) * dt;
  drone.pitch = clamp(drone.pitch + drone.pitchVel * dt, -0.46, 0.46);
  drone.roll = clamp(drone.roll + drone.rollVel * dt, -0.46, 0.46);

  drone.aimJitterOffset *= Math.exp(-(4.5 + stats.controlSkillFactor * 5.0) * dt);
  const recoveryBoost = (mode === 'cooling' ? 1.35 : 1.0) * (isTacticalOd ? 3.0 : 1.0);
  const angularPenalty = isTacticalOd ? 0 : Math.min(10, Math.abs(drone.omega) * 1.8);
  const moveVibPenalty = isTacticalOd ? 0 : stats.moveStabilityPenalty * drone.thrustIntensity;
  drone.stability = clamp(
    drone.stability +
      (stats.stabilityRecoveryRate * recoveryBoost - angularPenalty - moveVibPenalty) * dt,
    0,
    100,
  );

  const boostExtraPower = isPlayerBoosting
    ? (isTacticalOd ? 6.5 : 13.5) / Math.max(0.75, stats.boostEfficiency)
    : 0;
  const movePowerCost =
    stats.powerDrawMove * thrustInput * (mode === 'cooling' ? 0.5 : 1.0) + boostExtraPower;
  const regenScale = (mode === 'cooling' ? 1.65 : 1.0) * (isTacticalOd ? 1.45 : 1.0);
  drone.power = clamp(
    drone.power + (stats.powerRegen * regenScale - movePowerCost) * dt,
    0,
    stats.maxPower,
  );

  const boostExtraHeat = isPlayerBoosting ? (isTacticalOd ? 4.5 : 10.5) : 0;
  const moveHeatGain =
    stats.heatMove *
      thrustInput *
      (mode === 'cooling' ? 0.35 : 1.0) *
      (isTacticalOd ? 0.4 : 1.0) +
    boostExtraHeat;
  const coolScale = (mode === 'cooling' ? 2.65 : 1.0) * (isTacticalOd ? 1.9 : 1.0);
  drone.heat = clamp(
    drone.heat + (moveHeatGain - stats.coolingRate * coolScale) * dt,
    0,
    stats.heatCapacity * 1.15,
  );

  if (mode === 'cooling' && Math.random() < 0.4) {
    spawnParticles(state, drone.x, drone.y, 1, '#93c5fd', 'vent', 44, 0.35, drone.z);
  }
  if (drone.overheated && Math.random() < 0.28) {
    spawnParticles(state, drone.x, drone.y, 1, '#f97316', 'smoke', 32, 0.45, drone.z);
  }
  if (
    (drone.thrustIntensity > 0.45 || isPlayerBoosting) &&
    Math.random() < (isPlayerBoosting ? 0.78 : isTacticalOd ? 0.55 : 0.24)
  ) {
    const tailX = drone.x - fwdX * (stats.frameRadius + 4);
    const tailY = drone.y - fwdY * (stats.frameRadius + 4);
    const tailZ = Math.max(4, drone.z - Math.sin(drone.aimPitch) * (stats.frameRadius * 0.5));
    const trailColor = isPlayerBoosting
      ? '#f59e0b'
      : isTacticalOd
        ? '#67e8f9'
        : isPlayer
          ? '#38bdf8'
          : '#fb7185';
    spawnParticles(state, tailX, tailY, 1, trailColor, 'trail', isPlayerBoosting ? 36 : 18, 0.3, tailZ);
  }

  drone.stabilitySum += drone.stability;
  drone.stabilitySamples += 1;

  if (isPlayer) {
    if (inp.firing && mode !== 'cooling' && !drone.overheated && drone.fireCooldown <= 0) {
      fireWeapon(state, drone, mode, target);
    }
  } else if (
    target &&
    mode !== 'cooling' &&
    !drone.overheated &&
    drone.fireCooldown <= 0 &&
    hasLos &&
    distToTarget <= drone.weapon.maxRange * 1.04 &&
    Math.abs(angleError) < 0.14 &&
    Math.abs(pitchError) < 0.16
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
    const dist = Math.hypot(d.x - proj.x, d.y - proj.y, d.z - proj.z);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

function applyDamageToDrone(
  state: BattleState,
  proj: BattleState['projectiles'][number],
  hitDrone: DroneEntity,
  damageScale: number,
  isDirectHit: boolean,
): void {
  const shooter = state.drones.find((d) => d.id === proj.ownerId);
  if (shooter && isDirectHit) shooter.shotsHit += 1;

  const pierce = clamp(proj.armorPierce ?? 0, 0, 0.9);
  const effectiveArmor = hitDrone.stats.armorMitigation * (1 - pierce);
  const mitigatedDamage = proj.damage * damageScale * (1 - effectiveArmor);
  hitDrone.hp = Math.max(0, hitDrone.hp - mitigatedDamage);
  hitDrone.hitFlash = isDirectHit ? 0.12 : 0.08;

  const pSpeed = Math.max(1, Math.hypot(proj.vx, proj.vy, proj.vz));
  const pnx = proj.vx / pSpeed;
  const pny = proj.vy / pSpeed;
  const pnz = proj.vz / pSpeed;
  const impulse = (proj.knockback * damageScale) / hitDrone.stats.totalMass;
  hitDrone.vx += pnx * impulse;
  hitDrone.vy += pny * impulse;
  hitDrone.vz += pnz * impulse * 0.75;

  const hitStabDrop =
    proj.damage * damageScale * 0.16 * (1 - hitDrone.stats.recoilMitigation * 0.45);
  const empStab = (proj.empStabilityDrain ?? 0) * damageScale;
  hitDrone.stability = clamp(hitDrone.stability - hitStabDrop - empStab, 0, 100);
  hitDrone.omega +=
    (Math.random() - 0.5) * 2.2 * damageScale * (1 - hitDrone.stats.controlSkillFactor * 0.5);

  if (proj.empPowerDrain && proj.empPowerDrain > 0) {
    hitDrone.power = clamp(hitDrone.power - proj.empPowerDrain * damageScale, 0, hitDrone.stats.maxPower);
  }
  if (proj.empHeatSpike && proj.empHeatSpike > 0) {
    hitDrone.heat = clamp(
      hitDrone.heat + proj.empHeatSpike * damageScale,
      0,
      hitDrone.stats.heatCapacity * 1.15,
    );
    if (isDirectHit) {
      addCallout(state, hitDrone.x, hitDrone.y - 30, 'EMP妨害', '#c084fc', hitDrone.z + 18);
    }
  }

  const hfx = Math.cos(hitDrone.angle);
  const hfy = Math.sin(hitDrone.angle);
  const hrx = -hfy;
  const hry = hfx;
  const impactMag = clamp(
    proj.damage * damageScale * 0.055 * (1 - hitDrone.stats.recoilMitigation * 0.4),
    0.25,
    3.2,
  );
  hitDrone.pitchVel += -(pnx * hfx + pny * hfy) * impactMag;
  hitDrone.rollVel += (pnx * hrx + pny * hry) * impactMag * 1.15;

  if (proj.team === 'player') {
    const playerRef = state.drones.find((d) => d.team === 'player');
    const odMult = playerRef?.stats.overdriveChargeMult ?? 1;
    const isKill = hitDrone.hp <= 0;
    state.hitMarkerTimer = isKill ? 0.3 : 0.2;
    state.hitMarkerKill = isKill;
    const dmgInt = Math.max(1, Math.round(mitigatedDamage));
    addCallout(
      state,
      hitDrone.x + (Math.random() - 0.5) * 14,
      hitDrone.y - 16,
      `-${dmgInt}`,
      proj.kind === 'emp'
        ? '#d8b4fe'
        : state.overdriveActiveTimer > 0
          ? '#67e8f9'
          : '#fde68a',
      hitDrone.z + 14,
    );
    if (state.overdriveActiveTimer <= 0) {
      state.overdriveGauge = clamp(
        state.overdriveGauge + clamp(mitigatedDamage * 0.24, 1.5, 9) * odMult,
        0,
        100,
      );
    }
    pushAudioEvent(state, {
      type: 'hit_enemy',
      damage: mitigatedDamage,
      critical: isKill || mitigatedDamage >= 38,
    });
  } else if (hitDrone.team === 'player') {
    state.playerDamageFlash = Math.min(0.45, 0.22 + mitigatedDamage * 0.0045);
    if (state.overdriveActiveTimer <= 0) {
      state.overdriveGauge = clamp(
        state.overdriveGauge + 3.0 * hitDrone.stats.overdriveChargeMult,
        0,
        100,
      );
    }
    pushAudioEvent(state, { type: 'hit_player', damage: mitigatedDamage });
  }

  if (hitDrone.hp <= 0) {
    hitDrone.alive = false;
    spawnParticles(state, hitDrone.x, hitDrone.y, 1, '#f59e0b', 'ring', 0, 0.46, hitDrone.z);
    spawnParticles(state, hitDrone.x, hitDrone.y, 1, '#38bdf8', 'ring', 0, 0.32, hitDrone.z);
    spawnParticles(state, hitDrone.x, hitDrone.y, 14, '#cbd5e1', 'debris', 165, 0.72, hitDrone.z);
    spawnParticles(state, hitDrone.x, hitDrone.y, 18, '#f59e0b', 'spark', 155, 0.52, hitDrone.z);
    spawnParticles(state, hitDrone.x, hitDrone.y, 10, '#64748b', 'smoke', 72, 0.75, hitDrone.z);
    addCallout(state, hitDrone.x, hitDrone.y - 24, `${hitDrone.callsign} 撃破`, '#34d399', hitDrone.z + 20);
    pushAudioEvent(state, { type: 'kill', isPlayer: hitDrone.team === 'player' });
    if (hitDrone.team === 'enemy') {
      state.slowMoTimer = 0.26;
      if (state.overdriveActiveTimer <= 0) {
        const playerRef = state.drones.find((d) => d.team === 'player');
        const odMult = playerRef?.stats.overdriveChargeMult ?? 1;
        state.overdriveGauge = clamp(state.overdriveGauge + 12 * odMult, 0, 100);
      }
    }
  }
}

function triggerSplashExplosion(
  state: BattleState,
  proj: BattleState['projectiles'][number],
  excludeDroneId: string | null,
): void {
  const splashR = proj.splashRadius ?? 0;
  if (splashR <= 0) return;

  spawnParticles(state, proj.x, proj.y, 1, proj.color, 'ring', 0, 0.34, proj.z);
  spawnParticles(state, proj.x, proj.y, 8, proj.color, 'spark', 120, 0.28, proj.z);

  for (const drone of state.drones) {
    if (!drone.alive || drone.team === proj.team || drone.id === excludeDroneId) continue;
    const dist = Math.hypot(drone.x - proj.x, drone.y - proj.y, drone.z - proj.z);
    const effectiveR = splashR + drone.stats.frameRadius;
    if (dist <= effectiveR) {
      const falloff = clamp(1 - (dist / effectiveR) * 0.62, 0.36, 0.85);
      applyDamageToDrone(state, proj, drone, falloff, false);
    }
  }
}

function updateProjectiles(state: BattleState, dt: number): void {
  const remaining: typeof state.projectiles = [];
  const maxAlt = getArenaMaxAltitude(state.mission.environment);

  for (const proj of state.projectiles) {
    // 誘導弾・ロケット・徘徊子機・滑空弾の3D球面線形補間（Slerp）誘導
    if (proj.homingTurnRate && proj.homingTurnRate > 0) {
      const target = findHomingTarget(state, proj);
      if (target) {
        const spd = Math.max(1, Math.hypot(proj.vx, proj.vy, proj.vz));
        const cx = proj.vx / spd;
        const cy = proj.vy / spd;
        const cz = proj.vz / spd;
        const tdx = target.x - proj.x;
        const tdy = target.y - proj.y;
        const tdz = target.z - proj.z;
        const tLen = Math.max(1e-5, Math.hypot(tdx, tdy, tdz));
        const tx = tdx / tLen;
        const ty = tdy / tLen;
        const tz = tdz / tLen;
        const dot = clamp(cx * tx + cy * ty + cz * tz, -1, 1);
        const theta = Math.acos(dot);
        if (theta > 1e-4) {
          const maxTurn = Math.min(theta, proj.homingTurnRate * dt);
          const frac = maxTurn / theta;
          const sinTheta = Math.sin(theta);
          let nx: number;
          let ny: number;
          let nz: number;
          if (sinTheta > 1e-4) {
            const w0 = Math.sin((1 - frac) * theta) / sinTheta;
            const w1 = Math.sin(frac * theta) / sinTheta;
            nx = cx * w0 + tx * w1;
            ny = cy * w0 + ty * w1;
            nz = cz * w0 + tz * w1;
          } else {
            nx = tx;
            ny = ty;
            nz = tz;
          }
          const nLen = Math.max(1e-5, Math.hypot(nx, ny, nz));
          proj.vx = (nx / nLen) * spd;
          proj.vy = (ny / nLen) * spd;
          proj.vz = (nz / nLen) * spd;
        }
      }
      if (proj.kind === 'missile' || proj.kind === 'rocket') {
        if (Math.random() < 0.45) {
          spawnParticles(state, proj.x, proj.y, 1, '#94a3b8', 'smoke', 16, 0.25, proj.z);
        }
      } else if (proj.kind === 'loitering') {
        if (Math.random() < 0.32) {
          spawnParticles(state, proj.x, proj.y, 1, proj.color, 'trail', 12, 0.22, proj.z);
        }
      }
    }

    proj.prevX = proj.x;
    proj.prevY = proj.y;
    proj.prevZ = proj.z;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.z += proj.vz * dt;
    proj.life += dt;

    if (
      proj.life >= proj.maxLife ||
      proj.x < 0 ||
      proj.x > ARENA_WIDTH ||
      proj.y < 0 ||
      proj.y > ARENA_HEIGHT ||
      proj.z < 0 ||
      proj.z > maxAlt + 90
    ) {
      if (proj.z < 0) {
        proj.z = 2;
        spawnParticles(state, proj.x, proj.y, 4, '#94a3b8', 'spark', 65, 0.16, 2);
        if ((proj.splashRadius ?? 0) > 0) {
          triggerSplashExplosion(state, proj, null);
        }
      } else if (
        proj.life >= proj.maxLife &&
        proj.kind === 'explosive' &&
        (proj.splashRadius ?? 0) > 0
      ) {
        triggerSplashExplosion(state, proj, null);
      }
      continue;
    }

    let hitCover = false;
    for (const cover of state.mission.covers) {
      if (
        segmentIntersectsBox3D(
          proj.prevX,
          proj.prevY,
          proj.prevZ,
          proj.x,
          proj.y,
          proj.z,
          cover,
        )
      ) {
        hitCover = true;
        spawnParticles(state, proj.x, proj.y, 4, '#94a3b8', 'spark', 75, 0.18, proj.z);
        if ((proj.splashRadius ?? 0) > 0) {
          triggerSplashExplosion(state, proj, null);
        }
        break;
      }
    }
    if (hitCover) continue;

    let hitDrone: DroneEntity | null = null;
    for (const drone of state.drones) {
      if (!drone.alive || drone.team === proj.team) continue;
      const hitRadius = drone.stats.frameRadius + proj.radius;
      if (
        segmentPointDistSq3D(
          proj.prevX,
          proj.prevY,
          proj.prevZ,
          proj.x,
          proj.y,
          proj.z,
          drone.x,
          drone.y,
          drone.z,
        ) <=
        hitRadius * hitRadius
      ) {
        hitDrone = drone;
        break;
      }
    }

    // 30mm空中炸裂砲の3D近接信管チェック
    if (!hitDrone && proj.weaponId === 'airburst_30' && (proj.splashRadius ?? 0) > 0) {
      const proxR = (proj.splashRadius ?? 58) * 0.44;
      for (const drone of state.drones) {
        if (!drone.alive || drone.team === proj.team) continue;
        if (
          Math.hypot(drone.x - proj.x, drone.y - proj.y, drone.z - proj.z) <=
          proxR + drone.stats.frameRadius
        ) {
          triggerSplashExplosion(state, proj, null);
          hitCover = true;
          break;
        }
      }
      if (hitCover) continue;
    }

    if (hitDrone) {
      spawnParticles(state, proj.x, proj.y, 7, proj.color, 'spark', 115, 0.22, proj.z);
      if (proj.kind === 'emp') {
        spawnParticles(state, proj.x, proj.y, 1, '#c084fc', 'ring', 0, 0.3, proj.z);
      }
      applyDamageToDrone(state, proj, hitDrone, 1.0, true);
      if ((proj.splashRadius ?? 0) > 0) {
        triggerSplashExplosion(state, proj, hitDrone.id);
      }
      continue;
    }

    remaining.push(proj);
  }

  state.projectiles = remaining;
}

function updateEffects(state: BattleState, dt: number): void {
  const nextParticles: typeof state.particles = [];
  const damp = Math.exp(-3.2 * dt);
  for (const p of state.particles) {
    p.life -= dt;
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z = Math.max(1, p.z + p.vz * dt);
    p.vx *= damp;
    p.vy *= damp;
    p.vz *= damp;
    nextParticles.push(p);
  }
  state.particles = nextParticles;

  const nextCallouts: typeof state.callouts = [];
  for (const c of state.callouts) {
    c.life -= dt;
    if (c.life <= 0) continue;
    c.z += 14 * dt;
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
    addCallout(
      state,
      player.x,
      player.y - 30,
      `WAVE ${state.wave} 突破! 機体回復`,
      '#34d399',
      player.z + 20,
    );
    return;
  }

  state.waveTransitionTimer = Math.max(0, state.waveTransitionTimer - dt);
  if (state.waveTransitionTimer === 0) {
    state.wave += 1;
    state.projectiles = [];
    state.manualFocusId = null;
    state.manualFocusTimer = 0;

    const nextSpecs = generateEndlessWaveEnemies(state.wave);
    const defaultAlt = getDefaultSpawnAltitude(state.mission.environment);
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
          z: spec.z ?? defaultAlt + (idx % 3) * 28,
          angle: Math.PI / 2,
          hpScale: spec.hpScale,
          fireIntervalScale: spec.fireIntervalScale,
        }),
      );
    });
    addCallout(state, ARENA_WIDTH * 0.5, 90, `WAVE ${state.wave} 開始`, '#22d3ee', defaultAlt + 35);
  }
}

export function stepBattle(state: BattleState, dt: number): void {
  state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - dt);
  state.playerDamageFlash = Math.max(0, state.playerDamageFlash - dt);

  if (state.phase !== 'running') {
    state.slowMoTimer = 0;
    updateEffects(state, dt);
    return;
  }

  let simDt = dt;
  if (state.slowMoTimer > 0) {
    state.slowMoTimer = Math.max(0, state.slowMoTimer - dt);
    simDt = dt * 0.34;
  }

  state.elapsed += simDt;
  if (state.manualFocusTimer > 0) {
    state.manualFocusTimer = Math.max(0, state.manualFocusTimer - simDt);
    if (state.manualFocusTimer === 0) {
      state.manualFocusId = null;
    }
  }

  if (state.overdriveActiveTimer > 0) {
    state.overdriveActiveTimer = Math.max(0, state.overdriveActiveTimer - simDt);
  } else {
    const playerRef = state.drones.find((d) => d.team === 'player' && d.alive);
    const odMult = playerRef?.stats.overdriveChargeMult ?? 1;
    const boostBonus = playerRef && playerRef.boostIntensity > 0.5 ? 4.2 : 0;
    const speedBonus =
      playerRef && Math.hypot(playerRef.vx, playerRef.vy, playerRef.vz) > playerRef.stats.maxSpeed * 0.55
        ? 1.8
        : 0;
    state.overdriveGauge = clamp(
      state.overdriveGauge + (3.6 + speedBonus + boostBonus) * odMult * simDt,
      0,
      100,
    );
  }

  for (const drone of state.drones) {
    updateDrone(state, drone, simDt);
  }
  resolveDroneToDroneSeparation(state.drones, getArenaMaxAltitude(state.mission.environment));
  updateProjectiles(state, simDt);
  updateEffects(state, simDt);

  const player = state.drones.find((d) => d.team === 'player');
  const aliveEnemies = state.drones.filter((d) => d.team === 'enemy' && d.alive);

  if (!player || !player.alive) {
    state.phase = 'lost';
    state.overdriveActiveTimer = 0;
    state.result = evaluateBattleRewards(state, false, {});
  } else if (aliveEnemies.length === 0) {
    if (state.isEndless) {
      advanceEndlessWave(state, player, simDt);
    } else {
      state.phase = 'won';
      state.overdriveActiveTimer = 0;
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
    isOrbital: state.mission.environment === 'orbital',
    isUrban: state.mission.environment === 'urban',
    wave: state.wave,
    wavesCleared: state.wavesCleared,
    overdriveGauge: state.overdriveGauge,
    overdriveActive: state.overdriveActiveTimer > 0,
    overdriveRemaining: state.overdriveActiveTimer,
    playerBoosting: player.boostIntensity > 0.2,
    playerCooling: state.playerInput.cooling,
    playerSpeed: Math.hypot(player.vx, player.vy, player.vz),
    playerAltitudeM: player.z * 0.1,
    aimAssist: state.playerInput.aimAssist,
  };
}

export function cycleLockedEnemy(state: BattleState): boolean {
  if (state.phase !== 'running') return false;
  const player = state.drones.find((d) => d.team === 'player' && d.alive);
  const enemies = state.drones.filter((d) => d.team === 'enemy' && d.alive);
  if (!player || enemies.length === 0) return false;

  const curId = state.manualFocusId ?? player.targetId;
  const idx = enemies.findIndex((e) => e.id === curId);
  const next = enemies[(idx + 1) % enemies.length];
  state.manualFocusId = next.id;
  state.manualFocusTimer = 14.0;
  // ターゲット切替時に穏やかに3D目標方向（方位＋仰角）へ向くアシスト（手動でいつでも上書き可）
  const dx = next.x - player.x;
  const dy = next.y - player.y;
  const dz = next.z - player.z;
  player.desiredAngle = Math.atan2(dy, dx);
  player.desiredAimPitch = clamp(
    Math.atan2(dz, Math.max(1, Math.hypot(dx, dy))),
    -MAX_AIM_PITCH,
    MAX_AIM_PITCH,
  );
  addCallout(state, next.x, next.y - 24, `LOCK ${next.callsign}`, '#22d3ee', next.z + 20);
  pushAudioEvent(state, { type: 'lock' });
  return true;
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
  addCallout(state, picked.x, picked.y - 24, `手動ロック ${picked.callsign}`, '#22d3ee', picked.z + 20);
  pushAudioEvent(state, { type: 'lock' });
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
  addCallout(state, picked.x, picked.y - 24, `手動ロック ${picked.callsign}`, '#22d3ee', picked.z + 20);
  pushAudioEvent(state, { type: 'lock' });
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
  pitchHistory: number[];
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
    pitchHistory: new Array(60).fill(0),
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
  sim.pitchHistory.push(sim.pitch);
  if (sim.pitchHistory.length > 80) {
    sim.pitchHistory.shift();
  }

  if (sim.shotsRemaining === 0 && sim.stability > 99.2 && Math.abs(sim.angle) < 0.01) {
    sim.active = false;
  }
}
