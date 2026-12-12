import { clamp } from '../game/stats';
import type {
  CoverRect,
  EnemyRole,
  EnemySpawnSpec,
  FrameId,
  MissionDef,
  MissionRecord,
  PropulsionId,
  ThermalId,
  WeaponId,
} from '../game/types';

export const ARENA_WIDTH = 560;
export const ARENA_HEIGHT = 600;
export const AMBIENT_TEMP_C = 32;
export const ENDLESS_MISSION_ID = 'endless';

export const ENDLESS_ARENA_COVERS: CoverRect[] = [
  { x: 112, y: 248, w: 88, h: 32, label: 'END-W' },
  { x: 360, y: 248, w: 88, h: 32, label: 'END-E' },
  { x: 242, y: 348, w: 76, h: 28, label: 'END-S' },
  { x: 242, y: 158, w: 76, h: 28, label: 'END-N' },
];

export const ENDLESS_MISSION_DEF: MissionDef = {
  id: ENDLESS_MISSION_ID,
  order: 99,
  title: 'ENDLESS：エンドレス模擬戦',
  subtitle: '無限Wave連戦・到達記録チャレンジ',
  description:
    '試験03クリアで解放。Wave突破ごとに耐久・熱・電力を一部回復しながら、段階強化される無人機群と限界まで戦います。',
  requiredMissionId: 'ace_duel',
  rewardExpWin: 40,
  rewardExpLoss: 35,
  rewardTokensWin: 2,
  firstClearTokens: 0,
  firstSTokens: 0,
  parTimeSec: 60,
  covers: ENDLESS_ARENA_COVERS,
  enemies: [],
};

export const MISSIONS: MissionDef[] = [
  {
    id: 'formation_std',
    order: 1,
    title: '試験01：対抗2機編隊（標準）',
    subtitle: '軽装スカウト ＋ 中距離支援機',
    description:
      '近接攪乱型の軽装機と中距離精密射撃機の2機編隊。目標優先や距離指定を切り替えて対処する基本戦術試験。',
    rewardExpWin: 70,
    rewardExpLoss: 34,
    rewardTokensWin: 2,
    firstClearTokens: 2,
    firstSTokens: 2,
    parTimeSec: 22,
    covers: [
      { x: 118, y: 232, w: 96, h: 32, label: 'BLK-A' },
      { x: 346, y: 232, w: 96, h: 32, label: 'BLK-B' },
      { x: 244, y: 344, w: 72, h: 28, label: 'BLK-C' },
    ],
    enemies: [
      {
        callsign: 'E-01',
        name: '軽装スカウト機',
        role: 'scout',
        threatRating: 1.4,
        loadout: {
          frameId: 'cfrp_light',
          propulsionId: 'ducted_quad',
          weaponId: 'autocannon_20',
          thermalId: 'solid_state',
        },
        control: { level: 1, exp: 0, tuning: 80 },
        x: 150,
        y: 112,
        hpScale: 0.48,
        fireIntervalScale: 2.35,
      },
      {
        callsign: 'E-02',
        name: '汎用支援機',
        role: 'rifleman',
        threatRating: 2.2,
        loadout: {
          frameId: 'cfrp_light',
          propulsionId: 'ducted_quad',
          weaponId: 'burst_127',
          thermalId: 'solid_state',
        },
        control: { level: 1, exp: 0, tuning: 36 },
        x: 410,
        y: 118,
        hpScale: 0.52,
        fireIntervalScale: 2.25,
      },
    ],
  },
  {
    id: 'heavy_pair',
    order: 2,
    title: '試験02：重装砲撃ペア',
    subtitle: 'SiC装甲前衛 ＋ 35mmコイルガン',
    description:
      '高耐久の20mm前衛機と、後方から高威力コイルガンを撃つ砲撃機の組。高脅威優先で砲撃機を先に崩すか、遮蔽で耐えるかが鍵。',
    requiredMissionId: 'formation_std',
    rewardExpWin: 95,
    rewardExpLoss: 45,
    rewardTokensWin: 3,
    firstClearTokens: 3,
    firstSTokens: 2,
    parTimeSec: 28,
    covers: [
      { x: 105, y: 270, w: 84, h: 34, label: 'SHD-1' },
      { x: 371, y: 270, w: 84, h: 34, label: 'SHD-2' },
      { x: 242, y: 170, w: 76, h: 30, label: 'SHD-3' },
    ],
    enemies: [
      {
        callsign: 'E-03',
        name: '装甲前衛機',
        role: 'rifleman',
        threatRating: 1.8,
        loadout: {
          frameId: 'sic_heavy',
          propulsionId: 'ducted_quad',
          weaponId: 'autocannon_20',
          thermalId: 'pcm_fin',
        },
        control: { level: 3, exp: 0, tuning: 24 },
        x: 175,
        y: 122,
        hpScale: 0.45,
        fireIntervalScale: 2.3,
      },
      {
        callsign: 'E-04',
        name: '長距離コイル砲機',
        role: 'heavy_gunner',
        threatRating: 3.6,
        loadout: {
          frameId: 'alli_std',
          propulsionId: 'micro_turbine',
          weaponId: 'coilgun_35',
          thermalId: 'cap_liquid',
        },
        control: { level: 4, exp: 0, tuning: 20 },
        x: 410,
        y: 90,
        hpScale: 0.44,
        fireIntervalScale: 2.05,
      },
    ],
  },
  {
    id: 'ace_duel',
    order: 3,
    title: '試験03：高熟練試験機（1vs1）',
    subtitle: 'Lv.5 姿勢制御試験機との対抗戦',
    description:
      '高圧インペラ＋RCSを搭載し、高度な姿勢制御で移動射撃を続ける評価用エース機。姿勢制御育成とチューニングの成果を試す。',
    requiredMissionId: 'heavy_pair',
    rewardExpWin: 120,
    rewardExpLoss: 55,
    rewardTokensWin: 4,
    firstClearTokens: 3,
    firstSTokens: 3,
    parTimeSec: 24,
    covers: [
      { x: 130, y: 280, w: 72, h: 32, label: 'PIL-W' },
      { x: 358, y: 280, w: 72, h: 32, label: 'PIL-E' },
    ],
    enemies: [
      {
        callsign: 'EX-01',
        name: '高熟練評価機・蒼',
        role: 'ace_duelist',
        threatRating: 4.5,
        loadout: {
          frameId: 'alli_std',
          propulsionId: 'impeller_rcs',
          weaponId: 'burst_127',
          thermalId: 'cap_liquid',
        },
        control: { level: 5, exp: 0, tuning: 58 },
        x: 280,
        y: 108,
        hpScale: 0.85,
        fireIntervalScale: 1.38,
      },
    ],
  },
  {
    id: 'barrage_trio',
    order: 4,
    title: '試験04：飽和弾幕3機編隊',
    subtitle: '散弾前衛 ＋ ステルス遊撃 ＋ ミサイル支援',
    description:
      '散弾の近接突撃、ステルス機の攪乱、追尾ミサイルの遠距離弾幕が同時展開される3機混成試験。優先目標切替が不可欠。',
    requiredMissionId: 'ace_duel',
    rewardExpWin: 145,
    rewardExpLoss: 65,
    rewardTokensWin: 5,
    firstClearTokens: 4,
    firstSTokens: 3,
    parTimeSec: 34,
    covers: [
      { x: 96, y: 246, w: 80, h: 30, label: 'BAR-W' },
      { x: 240, y: 298, w: 80, h: 28, label: 'BAR-C' },
      { x: 384, y: 246, w: 80, h: 30, label: 'BAR-E' },
    ],
    enemies: [
      {
        callsign: 'B-01',
        name: '散弾突撃機',
        role: 'scout',
        threatRating: 2.8,
        loadout: {
          frameId: 'cfrp_light',
          propulsionId: 'pulse_det',
          weaponId: 'flechette_pod',
          thermalId: 'solid_state',
        },
        control: { level: 3, exp: 0, tuning: 76 },
        x: 132,
        y: 132,
        hpScale: 0.28,
        fireIntervalScale: 3.3,
      },
      {
        callsign: 'B-02',
        name: 'ステルス遊撃機',
        role: 'rifleman',
        threatRating: 2.5,
        loadout: {
          frameId: 'stealth_comp',
          propulsionId: 'impeller_rcs',
          weaponId: 'autocannon_20',
          thermalId: 'solid_state',
        },
        control: { level: 4, exp: 0, tuning: 66 },
        x: 280,
        y: 102,
        hpScale: 0.3,
        fireIntervalScale: 3.15,
      },
      {
        callsign: 'B-03',
        name: 'ミサイル支援機',
        role: 'heavy_gunner',
        threatRating: 3.9,
        loadout: {
          frameId: 'alli_std',
          propulsionId: 'ion_grid',
          weaponId: 'micro_missile',
          thermalId: 'fuel_cell',
        },
        control: { level: 4, exp: 0, tuning: 30 },
        x: 428,
        y: 112,
        hpScale: 0.3,
        fireIntervalScale: 2.9,
      },
    ],
  },
  {
    id: 'laser_artillery',
    order: 5,
    title: '試験05：レーザー＆重砲ペア',
    subtitle: 'ステルスレーザー機 ＋ 軌道チタン重砲機',
    description:
      '高精度無反動パルスレーザーを撃つステルス機と、フライホイール安定を備えた高耐久コイル砲機の精鋭ペア試験。',
    requiredMissionId: 'barrage_trio',
    rewardExpWin: 175,
    rewardExpLoss: 75,
    rewardTokensWin: 6,
    firstClearTokens: 5,
    firstSTokens: 4,
    parTimeSec: 32,
    covers: [
      { x: 118, y: 266, w: 88, h: 34, label: 'LAS-1' },
      { x: 354, y: 266, w: 88, h: 34, label: 'LAS-2' },
      { x: 244, y: 176, w: 72, h: 28, label: 'LAS-C' },
    ],
    enemies: [
      {
        callsign: 'L-01',
        name: 'ステルスレーザー機',
        role: 'ace_duelist',
        threatRating: 4.3,
        loadout: {
          frameId: 'stealth_comp',
          propulsionId: 'vector_nozzle',
          weaponId: 'pulse_laser',
          thermalId: 'phase_radiator',
        },
        control: { level: 6, exp: 0, tuning: 64 },
        x: 162,
        y: 114,
        hpScale: 0.72,
        fireIntervalScale: 1.85,
      },
      {
        callsign: 'H-02',
        name: '軌道チタン重砲機',
        role: 'heavy_gunner',
        threatRating: 4.0,
        loadout: {
          frameId: 'orbital_ti',
          propulsionId: 'micro_turbine',
          weaponId: 'coilgun_35',
          thermalId: 'flywheel_sc',
        },
        control: { level: 6, exp: 0, tuning: 26 },
        x: 398,
        y: 96,
        hpScale: 0.65,
        fireIntervalScale: 1.75,
      },
    ],
  },
  {
    id: 'final_command',
    order: 6,
    title: '試験06：最終・司令機＋護衛2機',
    subtitle: 'Lv.9 司令試験機と多層防衛編隊',
    description:
      '高熟練のレーザー司令機を中心に、重装前衛と誘導ミサイル護衛が連携する最終評価試験。最適化ビルドと戦術指示の集大成。',
    requiredMissionId: 'laser_artillery',
    rewardExpWin: 220,
    rewardExpLoss: 90,
    rewardTokensWin: 8,
    firstClearTokens: 6,
    firstSTokens: 5,
    parTimeSec: 42,
    covers: [
      { x: 98, y: 242, w: 84, h: 32, label: 'CMD-W' },
      { x: 378, y: 242, w: 84, h: 32, label: 'CMD-E' },
      { x: 238, y: 344, w: 84, h: 30, label: 'CMD-S' },
    ],
    enemies: [
      {
        callsign: 'CMD-00',
        name: '戦術司令試験機・零',
        role: 'ace_duelist',
        threatRating: 5.4,
        loadout: {
          frameId: 'orbital_ti',
          propulsionId: 'vector_nozzle',
          weaponId: 'pulse_laser',
          thermalId: 'flywheel_sc',
        },
        control: { level: 9, exp: 0, tuning: 54 },
        x: 280,
        y: 92,
        hpScale: 0.38,
        fireIntervalScale: 3.35,
      },
      {
        callsign: 'GRD-1',
        name: '重装護衛前衛機',
        role: 'scout',
        threatRating: 2.9,
        loadout: {
          frameId: 'sic_heavy',
          propulsionId: 'impeller_rcs',
          weaponId: 'autocannon_20',
          thermalId: 'pcm_fin',
        },
        control: { level: 7, exp: 0, tuning: 35 },
        x: 138,
        y: 138,
        hpScale: 0.22,
        fireIntervalScale: 3.9,
      },
      {
        callsign: 'GRD-2',
        name: '誘導ミサイル護衛機',
        role: 'heavy_gunner',
        threatRating: 3.8,
        loadout: {
          frameId: 'gyro_frame',
          propulsionId: 'ion_grid',
          weaponId: 'micro_missile',
          thermalId: 'fuel_cell',
        },
        control: { level: 7, exp: 0, tuning: 28 },
        x: 422,
        y: 134,
        hpScale: 0.24,
        fireIntervalScale: 3.6,
      },
    ],
  },
  {
    id: 'orbital_trial',
    order: 7,
    title: '試験07：低軌道デブリ帯・無重力試験',
    subtitle: 'ORBITAL TRIAL・慣性ドリフト＆軌道精鋭3機',
    description:
      '試験06クリアで解放。低軌道の漂うデブリ帯で行う宇宙戦先行試験。通常より慣性ドリフトが強く減衰が控えめなため、姿勢制御チューニングとRCS／イオン推進・高安定ビルドが真価を発揮します。',
    requiredMissionId: 'final_command',
    environment: 'orbital',
    linearDrag: 0.62,
    angularDampingMult: 0.64,
    rewardExpWin: 280,
    rewardExpLoss: 110,
    rewardTokensWin: 10,
    firstClearTokens: 8,
    firstSTokens: 6,
    parTimeSec: 46,
    covers: [
      { x: 96, y: 205, w: 72, h: 48, label: 'DEB-A' },
      { x: 392, y: 205, w: 72, h: 48, label: 'DEB-B' },
      { x: 236, y: 276, w: 88, h: 44, label: 'DEB-C' },
      { x: 162, y: 378, w: 68, h: 36, label: 'DEB-D' },
    ],
    enemies: [
      {
        callsign: 'ORB-01',
        name: '低軌道レーザー司令機',
        role: 'ace_duelist',
        threatRating: 5.8,
        loadout: {
          frameId: 'orbital_ti',
          propulsionId: 'ion_grid',
          weaponId: 'pulse_laser',
          thermalId: 'flywheel_sc',
        },
        control: { level: 10, exp: 0, tuning: 48 },
        x: 280,
        y: 88,
        hpScale: 0.34,
        fireIntervalScale: 3.1,
      },
      {
        callsign: 'ORB-02',
        name: '軌道ステルス遊撃機',
        role: 'scout',
        threatRating: 3.6,
        loadout: {
          frameId: 'stealth_comp',
          propulsionId: 'vector_nozzle',
          weaponId: 'burst_127',
          thermalId: 'phase_radiator',
        },
        control: { level: 8, exp: 0, tuning: 62 },
        x: 132,
        y: 134,
        hpScale: 0.24,
        fireIntervalScale: 3.45,
      },
      {
        callsign: 'ORB-03',
        name: '無重力ミサイル支援機',
        role: 'heavy_gunner',
        threatRating: 4.3,
        loadout: {
          frameId: 'gyro_frame',
          propulsionId: 'ion_grid',
          weaponId: 'micro_missile',
          thermalId: 'fuel_cell',
        },
        control: { level: 8, exp: 0, tuning: 26 },
        x: 428,
        y: 132,
        hpScale: 0.26,
        fireIntervalScale: 3.35,
      },
    ],
  },
];

export function getMissionById(id: string): MissionDef {
  if (id === ENDLESS_MISSION_ID) return ENDLESS_MISSION_DEF;
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

export function isMissionUnlocked(
  missionId: string,
  records: Record<string, MissionRecord>,
): boolean {
  if (missionId === ENDLESS_MISSION_ID) {
    return isEndlessUnlocked(records);
  }
  const mission = MISSIONS.find((m) => m.id === missionId);
  if (!mission) return false;
  if (!mission.requiredMissionId) return true;
  return Boolean(records[mission.requiredMissionId]?.cleared);
}

export function isEndlessUnlocked(records: Record<string, MissionRecord>): boolean {
  return Boolean(records['ace_duel']?.cleared);
}

const ENDLESS_FRAMES: FrameId[] = [
  'cfrp_light',
  'alli_std',
  'sic_heavy',
  'stealth_comp',
  'gyro_frame',
  'orbital_ti',
];
const ENDLESS_PROPULSIONS: PropulsionId[] = [
  'ducted_quad',
  'impeller_rcs',
  'micro_turbine',
  'vector_nozzle',
  'pulse_det',
  'ion_grid',
];
const ENDLESS_WEAPONS: WeaponId[] = [
  'autocannon_20',
  'burst_127',
  'flechette_pod',
  'coilgun_35',
  'micro_missile',
  'pulse_laser',
];
const ENDLESS_THERMALS: ThermalId[] = [
  'solid_state',
  'cap_liquid',
  'pcm_fin',
  'fuel_cell',
  'phase_radiator',
  'flywheel_sc',
];
const ENDLESS_ROLES: EnemyRole[] = ['scout', 'rifleman', 'heavy_gunner', 'ace_duelist'];

export function generateEndlessWaveEnemies(wave: number): EnemySpawnSpec[] {
  const count = wave >= 3 && wave % 2 === 1 ? 3 : wave >= 6 ? 3 : 2;
  const enemyLevel = clamp(1 + Math.floor(wave * 0.8), 1, 10);
  const hpScale = clamp(0.38 + wave * 0.045, 0.38, 0.92);
  const fireIntervalScale = clamp(2.55 - wave * 0.075, 1.4, 2.55);
  const xCoords = count === 3 ? [128, 280, 432] : [165, 395];

  const specs: EnemySpawnSpec[] = [];
  for (let i = 0; i < count; i++) {
    const seed = wave * 5 + i * 3;
    const weaponId = ENDLESS_WEAPONS[seed % ENDLESS_WEAPONS.length];
    const role =
      weaponId === 'flechette_pod'
        ? 'scout'
        : weaponId === 'coilgun_35' || weaponId === 'micro_missile'
          ? 'heavy_gunner'
          : ENDLESS_ROLES[(seed + i) % ENDLESS_ROLES.length];

    specs.push({
      callsign: `W${wave}-${i + 1}`,
      name: `Wave${wave} 試験機${i + 1}`,
      role,
      threatRating: 1.8 + (seed % 4) * 0.8 + wave * 0.15,
      loadout: {
        frameId: ENDLESS_FRAMES[(seed + 1) % ENDLESS_FRAMES.length],
        propulsionId: ENDLESS_PROPULSIONS[(seed + 2) % ENDLESS_PROPULSIONS.length],
        weaponId,
        thermalId: ENDLESS_THERMALS[(seed + 4) % ENDLESS_THERMALS.length],
      },
      control: {
        level: enemyLevel,
        exp: 0,
        tuning: role === 'scout' ? 75 : role === 'heavy_gunner' ? 25 : 52,
      },
      x: xCoords[i],
      y: 96 + (i % 2) * 30,
      hpScale: count === 3 ? hpScale * 0.72 : hpScale,
      fireIntervalScale: count === 3 ? fireIntervalScale * 1.28 : fireIntervalScale,
    });
  }
  return specs;
}
