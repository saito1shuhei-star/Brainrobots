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

export const ARENA_WIDTH = 1400;
export const ARENA_HEIGHT = 1400;
export const AMBIENT_TEMP_C = 32;
export const ENDLESS_MISSION_ID = 'endless';

export const ENDLESS_ARENA_COVERS: CoverRect[] = [
  { x: 240, y: 420, w: 150, h: 56, height: 5.2, label: 'END-NW' },
  { x: 1010, y: 420, w: 150, h: 56, height: 5.2, label: 'END-NE' },
  { x: 610, y: 630, w: 180, h: 110, height: 7.5, label: 'CORE-HUB' },
  { x: 260, y: 880, w: 160, h: 56, height: 4.4, label: 'END-SW' },
  { x: 980, y: 880, w: 160, h: 56, height: 4.4, label: 'END-SE' },
  { x: 620, y: 290, w: 160, h: 48, height: 4.2, label: 'END-N' },
  { x: 620, y: 1030, w: 160, h: 48, height: 4.2, label: 'END-S' },
];

export const ENDLESS_MISSION_DEF: MissionDef = {
  id: ENDLESS_MISSION_ID,
  order: 99,
  title: 'ENDLESS：エンドレス模擬戦',
  subtitle: '広大アリーナ無限Wave連戦・到達記録',
  description:
    '試験03クリアで解放。140m級アリーナでWave突破ごとに機体を一部回復しながら、段階強化される敵無人機群を自らの操縦で迎え撃ちます。',
  requiredMissionId: 'ace_duel',
  rewardExpWin: 45,
  rewardExpLoss: 35,
  rewardTokensWin: 2,
  firstClearTokens: 0,
  firstSTokens: 0,
  parTimeSec: 65,
  covers: ENDLESS_ARENA_COVERS,
  enemies: [],
};

export const MISSIONS: MissionDef[] = [
  {
    id: 'formation_std',
    order: 1,
    title: '試験01：対抗2機編隊（標準）',
    subtitle: '軽装スカウト ＋ 中距離支援機（140m試験場）',
    description:
      '広大な大型テストハンガーでの基本実戦操縦試験。遮蔽物を使って射線を切り、ブースト回避と射撃で2機編隊を撃破せよ。',
    rewardExpWin: 70,
    rewardExpLoss: 34,
    rewardTokensWin: 2,
    firstClearTokens: 2,
    firstSTokens: 2,
    parTimeSec: 32,
    covers: [
      { x: 260, y: 540, w: 170, h: 58, height: 5.4, label: 'BLK-W1' },
      { x: 970, y: 540, w: 170, h: 58, height: 5.4, label: 'BLK-E1' },
      { x: 615, y: 690, w: 170, h: 86, height: 6.8, label: 'BLK-CTR' },
      { x: 310, y: 920, w: 150, h: 52, height: 4.0, label: 'BLK-SW' },
      { x: 940, y: 920, w: 150, h: 52, height: 4.0, label: 'BLK-SE' },
      { x: 630, y: 360, w: 140, h: 48, height: 4.6, label: 'BLK-N' },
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
        x: 380,
        y: 340,
        hpScale: 0.45,
        fireIntervalScale: 2.3,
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
        x: 1020,
        y: 360,
        hpScale: 0.5,
        fireIntervalScale: 2.25,
      },
    ],
  },
  {
    id: 'heavy_pair',
    order: 2,
    title: '試験02：重装砲撃ペア',
    subtitle: 'SiC装甲前衛 ＋ 長距離35mmコイル砲',
    description:
      '重装前衛と長射程コイル砲機のコンビ。広大なアリーナの両翼から遮蔽物を伝って回り込み、後方砲撃機を先に仕留めるのが有効。',
    requiredMissionId: 'formation_std',
    rewardExpWin: 95,
    rewardExpLoss: 45,
    rewardTokensWin: 3,
    firstClearTokens: 3,
    firstSTokens: 2,
    parTimeSec: 38,
    covers: [
      { x: 220, y: 620, w: 180, h: 64, height: 6.2, label: 'SHD-W1' },
      { x: 1000, y: 620, w: 180, h: 64, height: 6.2, label: 'SHD-E1' },
      { x: 610, y: 460, w: 180, h: 72, height: 7.4, label: 'SHD-N' },
      { x: 460, y: 860, w: 140, h: 52, height: 4.4, label: 'SHD-SW' },
      { x: 800, y: 860, w: 140, h: 52, height: 4.4, label: 'SHD-SE' },
      { x: 260, y: 310, w: 120, h: 90, height: 6.0, label: 'PIL-NW' },
      { x: 1020, y: 310, w: 120, h: 90, height: 6.0, label: 'PIL-NE' },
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
        x: 440,
        y: 410,
        hpScale: 0.48,
        fireIntervalScale: 2.25,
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
        x: 980,
        y: 260,
        hpScale: 0.45,
        fireIntervalScale: 2.05,
      },
    ],
  },
  {
    id: 'ace_duel',
    order: 3,
    title: '試験03：高熟練試験機（1vs1）',
    subtitle: 'Lv.5 姿勢制御エース機との高速ドッグファイト',
    description:
      '高圧インペラ＋RCSで縦横に飛び回る評価用エース機との一騎打ち。偏差予測レティクルとブースト回避を駆使して撃ち勝て。',
    requiredMissionId: 'heavy_pair',
    rewardExpWin: 120,
    rewardExpLoss: 55,
    rewardTokensWin: 4,
    firstClearTokens: 3,
    firstSTokens: 3,
    parTimeSec: 34,
    covers: [
      { x: 300, y: 640, w: 140, h: 120, height: 8.2, label: 'TOW-W' },
      { x: 960, y: 640, w: 140, h: 120, height: 8.2, label: 'TOW-E' },
      { x: 640, y: 400, w: 120, h: 60, height: 4.8, label: 'WALL-N' },
      { x: 640, y: 940, w: 120, h: 60, height: 4.8, label: 'WALL-S' },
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
        x: 700,
        y: 280,
        hpScale: 0.88,
        fireIntervalScale: 1.45,
      },
    ],
  },
  {
    id: 'barrage_trio',
    order: 4,
    title: '試験04：飽和弾幕3機編隊',
    subtitle: '散弾前衛 ＋ ステルス遊撃 ＋ ミサイル支援',
    description:
      '散弾の近接突撃、ステルス機の側面攪乱、誘導ミサイルの長距離弾幕が交錯する3機混成戦。遮蔽物でミサイルを切って各個撃破せよ。',
    requiredMissionId: 'ace_duel',
    rewardExpWin: 145,
    rewardExpLoss: 65,
    rewardTokensWin: 5,
    firstClearTokens: 4,
    firstSTokens: 3,
    parTimeSec: 44,
    covers: [
      { x: 210, y: 520, w: 160, h: 60, height: 5.8, label: 'BAR-W' },
      { x: 620, y: 680, w: 160, h: 90, height: 7.4, label: 'BAR-C' },
      { x: 1030, y: 520, w: 160, h: 60, height: 5.8, label: 'BAR-E' },
      { x: 340, y: 900, w: 150, h: 52, height: 4.4, label: 'BAR-SW' },
      { x: 910, y: 900, w: 150, h: 52, height: 4.4, label: 'BAR-SE' },
      { x: 620, y: 310, w: 160, h: 52, height: 4.6, label: 'BAR-N' },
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
        x: 320,
        y: 360,
        hpScale: 0.34,
        fireIntervalScale: 3.0,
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
        x: 700,
        y: 250,
        hpScale: 0.34,
        fireIntervalScale: 2.95,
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
        x: 1080,
        y: 310,
        hpScale: 0.34,
        fireIntervalScale: 2.75,
      },
    ],
  },
  {
    id: 'laser_artillery',
    order: 5,
    title: '試験05：レーザー＆重砲ペア',
    subtitle: 'ステルスレーザー機 ＋ 軌道チタン重砲機',
    description:
      '高速レーザーを撃つステルス機と、高耐久コイル砲機の精鋭ペア。遮蔽物間のブースト移動で射線を切りながら狙い撃て。',
    requiredMissionId: 'barrage_trio',
    rewardExpWin: 175,
    rewardExpLoss: 75,
    rewardTokensWin: 6,
    firstClearTokens: 5,
    firstSTokens: 4,
    parTimeSec: 42,
    covers: [
      { x: 250, y: 600, w: 170, h: 64, height: 6.6, label: 'LAS-W' },
      { x: 980, y: 600, w: 170, h: 64, height: 6.6, label: 'LAS-E' },
      { x: 615, y: 420, w: 170, h: 62, height: 7.0, label: 'LAS-N' },
      { x: 615, y: 840, w: 170, h: 62, height: 5.2, label: 'LAS-S' },
      { x: 400, y: 310, w: 110, h: 90, height: 5.4, label: 'LAS-NW' },
      { x: 890, y: 310, w: 110, h: 90, height: 5.4, label: 'LAS-NE' },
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
        x: 420,
        y: 280,
        hpScale: 0.72,
        fireIntervalScale: 1.9,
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
        x: 980,
        y: 240,
        hpScale: 0.65,
        fireIntervalScale: 1.8,
      },
    ],
  },
  {
    id: 'final_command',
    order: 6,
    title: '試験06：最終・司令機＋護衛2機',
    subtitle: 'Lv.9 司令試験機と多層防衛編隊',
    description:
      '高熟練のレーザー司令機を中心に、重装前衛と誘導ミサイル護衛が連携する最終評価試験。オーバードライブと操縦技量の集大成。',
    requiredMissionId: 'laser_artillery',
    rewardExpWin: 220,
    rewardExpLoss: 90,
    rewardTokensWin: 8,
    firstClearTokens: 6,
    firstSTokens: 5,
    parTimeSec: 52,
    covers: [
      { x: 220, y: 540, w: 170, h: 66, height: 7.2, label: 'CMD-W' },
      { x: 1010, y: 540, w: 170, h: 66, height: 7.2, label: 'CMD-E' },
      { x: 610, y: 690, w: 180, h: 110, height: 8.6, label: 'CMD-CORE' },
      { x: 340, y: 940, w: 160, h: 56, height: 4.8, label: 'CMD-SW' },
      { x: 900, y: 940, w: 160, h: 56, height: 4.8, label: 'CMD-SE' },
      { x: 620, y: 340, w: 160, h: 54, height: 5.6, label: 'CMD-N' },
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
        x: 700,
        y: 230,
        hpScale: 0.42,
        fireIntervalScale: 3.1,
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
        x: 340,
        y: 380,
        hpScale: 0.28,
        fireIntervalScale: 3.6,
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
        x: 1060,
        y: 370,
        hpScale: 0.28,
        fireIntervalScale: 3.4,
      },
    ],
  },
  {
    id: 'orbital_trial',
    order: 7,
    title: '試験07：低軌道デブリ帯・無重力試験',
    subtitle: 'ORBITAL TRIAL・広大デブリ海域＆慣性ドリフト',
    description:
      '試験06クリアで解放。地球低軌道の広大なデブリ帯で行う宇宙戦先行試験。強めの慣性ドリフトと控えめな減衰を制御しながら3機の軌道精鋭を撃墜せよ。',
    requiredMissionId: 'final_command',
    environment: 'orbital',
    linearDrag: 0.58,
    angularDampingMult: 0.64,
    rewardExpWin: 280,
    rewardExpLoss: 110,
    rewardTokensWin: 10,
    firstClearTokens: 8,
    firstSTokens: 6,
    parTimeSec: 56,
    covers: [
      { x: 210, y: 460, w: 145, h: 110, height: 6.4, label: 'DEB-NW' },
      { x: 1045, y: 460, w: 145, h: 110, height: 6.4, label: 'DEB-NE' },
      { x: 600, y: 640, w: 200, h: 120, height: 8.2, label: 'DEB-CORE' },
      { x: 310, y: 890, w: 150, h: 96, height: 5.5, label: 'DEB-SW' },
      { x: 940, y: 890, w: 150, h: 96, height: 5.5, label: 'DEB-SE' },
      { x: 620, y: 310, w: 160, h: 80, height: 5.8, label: 'DEB-N' },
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
        x: 700,
        y: 220,
        hpScale: 0.38,
        fireIntervalScale: 2.95,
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
        x: 330,
        y: 340,
        hpScale: 0.28,
        fireIntervalScale: 3.25,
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
        x: 1070,
        y: 340,
        hpScale: 0.28,
        fireIntervalScale: 3.15,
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
  const fireIntervalScale = clamp(2.45 - wave * 0.07, 1.4, 2.45);
  const xCoords = count === 3 ? [320, 700, 1080] : [420, 980];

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
      y: 230 + (i % 2) * 80,
      hpScale: count === 3 ? hpScale * 0.72 : hpScale,
      fireIntervalScale: count === 3 ? fireIntervalScale * 1.28 : fireIntervalScale,
    });
  }
  return specs;
}
