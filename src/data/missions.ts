import { clamp } from '../game/stats';
import type {
  AvionicsId,
  BatteryId,
  CoolingId,
  CoverRect,
  EnemyRole,
  EnemySpawnSpec,
  FrameId,
  Loadout,
  MissionDef,
  MissionRecord,
  MotorId,
  PropulsorId,
  SensorId,
  WeaponId,
} from '../game/types';

export const ARENA_WIDTH = 1400;
export const ARENA_HEIGHT = 1400;
export const AMBIENT_TEMP_C = 32;
export const ENDLESS_MISSION_ID = 'endless';

function makeLoadout(partial: Partial<Loadout>): Loadout {
  return {
    frameId: partial.frameId ?? 'alli_std',
    motorId: partial.motorId ?? 'bldc_outrunner',
    propulsorId: partial.propulsorId ?? 'ducted_quad_fan',
    weaponId: partial.weaponId ?? 'autocannon_20',
    sensorId: partial.sensorId ?? 'eoir_std',
    avionicsId: partial.avionicsId ?? 'mems_fcu',
    batteryId: partial.batteryId ?? 'solid_state_cell',
    coolingId: partial.coolingId ?? 'al_heatsink',
  };
}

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
  subtitle: '広大アリーナ無限Wave連戦・全8形態ロボ＆各国兵装出現',
  description:
    '試験03クリアで解放。140m級立体アリーナでWave突破ごとに機体を一部回復しながら、人型・獣型・虫型・多脚型など多彩な敵ロボット編隊を迎え撃ちます。',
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
    id: 'urban_trial',
    order: 0,
    title: '試験U：市街地戦術試験（URBAN / PLATEAU）',
    subtitle: '実在都市3Dモデル（丸の内）・獣型／虫型／人型3機編隊',
    description:
      '国土交通省 PLATEAU 3D Tiles（東京都千代田区丸の内）を舞台にした立体市街地戦。高層ビル群の上空を3次元に飛び回り、獣型・虫型・人型の3機ロボット編隊を撃破せよ（初回から出撃可）。',
    environment: 'urban',
    rewardExpWin: 135,
    rewardExpLoss: 60,
    rewardTokensWin: 4,
    firstClearTokens: 4,
    firstSTokens: 3,
    parTimeSec: 42,
    covers: [
      { x: 220, y: 310, w: 165, h: 120, height: 14.0, label: 'MRN-NW' },
      { x: 1015, y: 310, w: 165, h: 120, height: 14.0, label: 'MRN-NE' },
      { x: 600, y: 420, w: 200, h: 90, height: 11.5, label: 'MRN-N' },
      { x: 230, y: 650, w: 150, h: 160, height: 15.5, label: 'MRN-W' },
      { x: 1020, y: 650, w: 150, h: 160, height: 15.5, label: 'MRN-E' },
      { x: 615, y: 710, w: 170, h: 115, height: 12.8, label: 'MRN-PLAZA' },
      { x: 320, y: 980, w: 155, h: 86, height: 9.2, label: 'MRN-SW' },
      { x: 925, y: 980, w: 155, h: 86, height: 9.2, label: 'MRN-SE' },
    ],
    enemies: [
      {
        callsign: 'URB-01',
        name: '獣型・市街地高速偵察ロボ',
        role: 'scout',
        threatRating: 2.3,
        loadout: makeLoadout({
          frameId: 'beast_quad',
          motorId: 'high_kv_race',
          propulsorId: 'triblade_carbon',
          weaponId: 'gau19_rotary',
          batteryId: 'high_c_lipo',
        }),
        control: { level: 3, exp: 0, tuning: 76 },
        x: 340,
        y: 230,
        z: 34,
        hpScale: 0.36,
        fireIntervalScale: 2.8,
      },
      {
        callsign: 'URB-02',
        name: '虫型・空中炸裂遊撃ロボ',
        role: 'rifleman',
        threatRating: 3.1,
        loadout: makeLoadout({
          frameId: 'insect_mantis',
          motorId: 'halbach_servo',
          propulsorId: 'impeller_rcs_pack',
          weaponId: 'airburst_30',
          sensorId: 'flir_wide',
          avionicsId: 'dual_imu_esc',
        }),
        control: { level: 4, exp: 0, tuning: 60 },
        x: 700,
        y: 210,
        z: 95,
        hpScale: 0.4,
        fireIntervalScale: 2.6,
      },
      {
        callsign: 'URB-03',
        name: '人型・屋上制圧支援ロボ',
        role: 'heavy_gunner',
        threatRating: 3.7,
        loadout: makeLoadout({
          frameId: 'alli_std',
          motorId: 'axial_flux',
          propulsorId: 'coaxial_contra',
          weaponId: 'mam_l_glide',
          sensorId: 'laser_designator',
          coolingId: 'cu_vapor_chamber',
        }),
        control: { level: 4, exp: 0, tuning: 30 },
        x: 1060,
        y: 240,
        z: 175,
        hpScale: 0.42,
        fireIntervalScale: 2.55,
      },
    ],
  },
  {
    id: 'formation_std',
    order: 1,
    title: '試験01：対抗2機編隊（標準）',
    subtitle: '獣型高速スカウト ＋ 虫型中距離精密ロボ',
    description:
      '広大な大型テストハンガーでの基本3D操縦試験。遮蔽物の上下左右を立体的に使って射線を切り、獣型・虫型の2機編隊を撃破せよ。',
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
        name: '獣型・軽装スカウトロボ',
        role: 'scout',
        threatRating: 1.4,
        loadout: makeLoadout({
          frameId: 'beast_quad',
          motorId: 'high_kv_race',
          propulsorId: 'triblade_carbon',
          weaponId: 'autocannon_20',
          batteryId: 'high_c_lipo',
        }),
        control: { level: 1, exp: 0, tuning: 80 },
        x: 380,
        y: 340,
        hpScale: 0.45,
        fireIntervalScale: 2.3,
      },
      {
        callsign: 'E-02',
        name: '虫型・精密狙撃支援ロボ',
        role: 'rifleman',
        threatRating: 2.2,
        loadout: makeLoadout({
          frameId: 'insect_mantis',
          motorId: 'bldc_outrunner',
          propulsorId: 'ducted_quad_fan',
          weaponId: 'burst_127',
          sensorId: 'flir_wide',
        }),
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
    subtitle: '甲虫型重装ガトリング要塞 ＋ 鳥型滑空爆撃ラプター',
    description:
      '重装カブト要塞ロボと高速ラプター滑空弾ロボのコンビ。広大なアリーナの両翼・上空から回り込み、後方支援機を先に仕留めよ。',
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
        name: '甲虫型・重装ガトリング要塞',
        role: 'rifleman',
        threatRating: 2.0,
        loadout: makeLoadout({
          frameId: 'sic_heavy',
          motorId: 'axial_flux',
          propulsorId: 'coaxial_contra',
          weaponId: 'gau19_rotary',
          coolingId: 'pcm_thermal_sink',
        }),
        control: { level: 3, exp: 0, tuning: 24 },
        x: 440,
        y: 410,
        hpScale: 0.48,
        fireIntervalScale: 2.4,
      },
      {
        callsign: 'E-04',
        name: '鳥型・滑空支援ラプター',
        role: 'heavy_gunner',
        threatRating: 3.6,
        loadout: makeLoadout({
          frameId: 'cfrp_light',
          motorId: 'micro_turboshaft',
          propulsorId: 'ducted_quad_fan',
          weaponId: 'mam_l_glide',
          sensorId: 'laser_designator',
          batteryId: 'supercap_burst',
          coolingId: 'micro_liquid_loop',
        }),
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
    subtitle: 'Lv.5 空中炸裂砲＆RCSエース機とのドッグファイト',
    description:
      '高圧インペラ＋RCSと30mmプログラム空中炸裂砲を備えた評価用エース機との一騎打ち。偏差予測レティクルとブースト回避で撃ち勝て。',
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
        name: '人型・高熟練エースロボ「蒼」',
        role: 'ace_duelist',
        threatRating: 4.5,
        loadout: makeLoadout({
          frameId: 'alli_std',
          motorId: 'axial_flux',
          propulsorId: 'impeller_rcs_pack',
          weaponId: 'airburst_30',
          sensorId: 'aesa_radar',
          avionicsId: 'dual_imu_esc',
          batteryId: 'supercap_burst',
          coolingId: 'micro_liquid_loop',
        }),
        control: { level: 5, exp: 0, tuning: 58 },
        x: 700,
        y: 280,
        hpScale: 0.88,
        fireIntervalScale: 1.5,
      },
    ],
  },
  {
    id: 'barrage_trio',
    order: 4,
    title: '試験04：多国籍飽和弾幕3機編隊',
    subtitle: 'Vampire爆撃前衛 ＋ 徘徊子機ステルス ＋ APKWSロケット支援',
    description:
      '近接炸薬・徘徊ロイタリング子機・70mm誘導ロケットが交錯する多国籍混成戦。遮蔽物で誘導弾を切って各個撃破せよ。',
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
        name: '鳥型・近接爆撃ラプター',
        role: 'scout',
        threatRating: 2.8,
        loadout: makeLoadout({
          frameId: 'cfrp_light',
          motorId: 'pde_combustor',
          propulsorId: 'triblade_carbon',
          weaponId: 'fpv_bomblet',
          batteryId: 'high_c_lipo',
          coolingId: 'cu_vapor_chamber',
        }),
        control: { level: 3, exp: 0, tuning: 76 },
        x: 320,
        y: 360,
        hpScale: 0.34,
        fireIntervalScale: 2.9,
      },
      {
        callsign: 'B-02',
        name: '蝠翼型・徘徊子機ステルスロボ',
        role: 'rifleman',
        threatRating: 2.7,
        loadout: makeLoadout({
          frameId: 'stealth_comp',
          motorId: 'halbach_servo',
          propulsorId: 'impeller_rcs_pack',
          weaponId: 'lancet_loiter',
          sensorId: 'flir_wide',
          avionicsId: 'ring_laser_gyro',
        }),
        control: { level: 4, exp: 0, tuning: 66 },
        x: 700,
        y: 250,
        hpScale: 0.34,
        fireIntervalScale: 2.85,
      },
      {
        callsign: 'B-03',
        name: '虫型・誘導ロケット支援ロボ',
        role: 'heavy_gunner',
        threatRating: 3.9,
        loadout: makeLoadout({
          frameId: 'insect_mantis',
          motorId: 'hall_ion_core',
          propulsorId: 'ion_grid_emitter',
          weaponId: 'apkws_rocket',
          sensorId: 'laser_designator',
          batteryId: 'fuel_cell_hb',
          coolingId: 'cu_vapor_chamber',
        }),
        control: { level: 4, exp: 0, tuning: 30 },
        x: 1080,
        y: 310,
        hpScale: 0.34,
        fireIntervalScale: 2.7,
      },
    ],
  },
  {
    id: 'laser_artillery',
    order: 5,
    title: '試験05：電子戦＆重貫通ペア',
    subtitle: 'ステルスHPM電子戦機 ＋ BA-7対戦車ミサイル重機',
    description:
      '姿勢と電力を削るHPMマイクロ波電子戦機と、高貫通BA-7ミサイル機の精鋭ペア。センサー・冷却を最適化し距離管理で押し切れ。',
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
        name: '蝠翼型・ステルスHPM電子戦ロボ',
        role: 'ace_duelist',
        threatRating: 4.4,
        loadout: makeLoadout({
          frameId: 'stealth_comp',
          motorId: 'halbach_servo',
          propulsorId: 'vector_nozzle_3d',
          weaponId: 'ew_hpm_emitter',
          sensorId: 'aesa_radar',
          avionicsId: 'neural_fbw',
          batteryId: 'supercap_burst',
          coolingId: 'phase_radiator_wing',
        }),
        control: { level: 6, exp: 0, tuning: 64 },
        x: 420,
        y: 280,
        hpScale: 0.7,
        fireIntervalScale: 1.95,
      },
      {
        callsign: 'H-02',
        name: '蜘蛛型・多脚BA-7重砲台ロボ',
        role: 'heavy_gunner',
        threatRating: 4.2,
        loadout: makeLoadout({
          frameId: 'gyro_frame',
          motorId: 'micro_turboshaft',
          propulsorId: 'coaxial_contra',
          weaponId: 'ba7_tandem',
          sensorId: 'laser_designator',
          avionicsId: 'cmg_stabilizer',
          batteryId: 'flywheel_sc_pwr',
          coolingId: 'micro_liquid_loop',
        }),
        control: { level: 6, exp: 0, tuning: 26 },
        x: 980,
        y: 240,
        hpScale: 0.65,
        fireIntervalScale: 1.85,
      },
    ],
  },
  {
    id: 'final_command',
    order: 6,
    title: '試験06：最終・司令機＋護衛2機',
    subtitle: 'Lv.9 レーザー司令機 ＋ ブリムストーン＆スパイク護衛',
    description:
      '高熟練のレーザー司令機を中心に、ブリムストーン連装誘導弾とスパイクNLOS長距離護衛が連携する最終評価試験。カスタムと操縦技量の集大成。',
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
        name: '機神型・軌道レーザー司令ロボ「零」',
        role: 'ace_duelist',
        threatRating: 5.4,
        loadout: makeLoadout({
          frameId: 'orbital_ti',
          motorId: 'halbach_servo',
          propulsorId: 'vector_nozzle_3d',
          weaponId: 'pulse_laser',
          sensorId: 'neural_fcs',
          avionicsId: 'neural_fbw',
          batteryId: 'flywheel_sc_pwr',
          coolingId: 'phase_radiator_wing',
        }),
        control: { level: 9, exp: 0, tuning: 54 },
        x: 700,
        y: 230,
        hpScale: 0.42,
        fireIntervalScale: 3.1,
      },
      {
        callsign: 'GRD-1',
        name: '甲虫型・ブリムストーン重装護衛',
        role: 'scout',
        threatRating: 3.2,
        loadout: makeLoadout({
          frameId: 'sic_heavy',
          motorId: 'axial_flux',
          propulsorId: 'impeller_rcs_pack',
          weaponId: 'brimstone_salvo',
          sensorId: 'aesa_radar',
          avionicsId: 'cmg_stabilizer',
          coolingId: 'pcm_thermal_sink',
        }),
        control: { level: 7, exp: 0, tuning: 35 },
        x: 340,
        y: 380,
        hpScale: 0.28,
        fireIntervalScale: 3.5,
      },
      {
        callsign: 'GRD-2',
        name: '蜘蛛型・スパイクNLOS長距離砲台',
        role: 'heavy_gunner',
        threatRating: 4.0,
        loadout: makeLoadout({
          frameId: 'gyro_frame',
          motorId: 'hall_ion_core',
          propulsorId: 'ion_grid_emitter',
          weaponId: 'spike_nlos',
          sensorId: 'laser_designator',
          avionicsId: 'ring_laser_gyro',
          batteryId: 'fuel_cell_hb',
          coolingId: 'cu_vapor_chamber',
        }),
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
      '試験06クリアで解放。地球低軌道の広大なデブリ帯で行う宇宙戦先行試験。強めの慣性ドリフトを制御しながら3機の軌道精鋭を撃墜せよ。',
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
        name: '機神型・低軌道レーザー司令ロボ',
        role: 'ace_duelist',
        threatRating: 5.8,
        loadout: makeLoadout({
          frameId: 'orbital_ti',
          motorId: 'hall_ion_core',
          propulsorId: 'ion_grid_emitter',
          weaponId: 'pulse_laser',
          sensorId: 'neural_fcs',
          avionicsId: 'neural_fbw',
          batteryId: 'flywheel_sc_pwr',
          coolingId: 'phase_radiator_wing',
        }),
        control: { level: 10, exp: 0, tuning: 48 },
        x: 700,
        y: 220,
        z: 120,
        hpScale: 0.38,
        fireIntervalScale: 2.95,
      },
      {
        callsign: 'ORB-02',
        name: '蝠翼型・軌道ステルスHPM遊撃ロボ',
        role: 'scout',
        threatRating: 3.8,
        loadout: makeLoadout({
          frameId: 'stealth_comp',
          motorId: 'halbach_servo',
          propulsorId: 'vector_nozzle_3d',
          weaponId: 'ew_hpm_emitter',
          sensorId: 'aesa_radar',
          avionicsId: 'ring_laser_gyro',
          batteryId: 'supercap_burst',
          coolingId: 'phase_radiator_wing',
        }),
        control: { level: 8, exp: 0, tuning: 62 },
        x: 330,
        y: 340,
        z: 55,
        hpScale: 0.28,
        fireIntervalScale: 3.25,
      },
      {
        callsign: 'ORB-03',
        name: '蜘蛛型・無重力コイル砲台ロボ',
        role: 'heavy_gunner',
        threatRating: 4.4,
        loadout: makeLoadout({
          frameId: 'gyro_frame',
          motorId: 'hall_ion_core',
          propulsorId: 'ion_grid_emitter',
          weaponId: 'coilgun_35',
          sensorId: 'laser_designator',
          avionicsId: 'cmg_stabilizer',
          batteryId: 'fuel_cell_hb',
          coolingId: 'micro_liquid_loop',
        }),
        control: { level: 8, exp: 0, tuning: 26 },
        x: 1070,
        y: 340,
        z: 155,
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
  'alli_std',
  'beast_quad',
  'insect_mantis',
  'cfrp_light',
  'sic_heavy',
  'stealth_comp',
  'gyro_frame',
  'orbital_ti',
];
const ENDLESS_MOTORS: MotorId[] = [
  'bldc_outrunner',
  'high_kv_race',
  'axial_flux',
  'halbach_servo',
  'micro_turboshaft',
  'pde_combustor',
  'hall_ion_core',
];
const ENDLESS_PROPULSORS: PropulsorId[] = [
  'ducted_quad_fan',
  'triblade_carbon',
  'coaxial_contra',
  'impeller_rcs_pack',
  'vector_nozzle_3d',
  'ion_grid_emitter',
];
const ENDLESS_WEAPONS: WeaponId[] = [
  'autocannon_20',
  'burst_127',
  'gau19_rotary',
  'flechette_pod',
  'airburst_30',
  'fpv_bomblet',
  'apkws_rocket',
  'coilgun_35',
  'mam_l_glide',
  'lancet_loiter',
  'ba7_tandem',
  'micro_missile',
  'brimstone_salvo',
  'spike_nlos',
  'pulse_laser',
  'ew_hpm_emitter',
];
const ENDLESS_SENSORS: SensorId[] = [
  'eoir_std',
  'flir_wide',
  'aesa_radar',
  'laser_designator',
  'neural_fcs',
];
const ENDLESS_AVIONICS: AvionicsId[] = [
  'mems_fcu',
  'dual_imu_esc',
  'ring_laser_gyro',
  'cmg_stabilizer',
  'neural_fbw',
];
const ENDLESS_BATTERIES: BatteryId[] = [
  'solid_state_cell',
  'high_c_lipo',
  'supercap_burst',
  'fuel_cell_hb',
  'flywheel_sc_pwr',
];
const ENDLESS_COOLINGS: CoolingId[] = [
  'al_heatsink',
  'cu_vapor_chamber',
  'micro_liquid_loop',
  'pcm_thermal_sink',
  'phase_radiator_wing',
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
    const seed = wave * 7 + i * 5;
    const weaponId = ENDLESS_WEAPONS[seed % ENDLESS_WEAPONS.length];
    const role =
      weaponId === 'flechette_pod' || weaponId === 'fpv_bomblet'
        ? 'scout'
        : weaponId === 'coilgun_35' ||
            weaponId === 'micro_missile' ||
            weaponId === 'spike_nlos' ||
            weaponId === 'mam_l_glide'
          ? 'heavy_gunner'
          : ENDLESS_ROLES[(seed + i) % ENDLESS_ROLES.length];

    specs.push({
      callsign: `W${wave}-${i + 1}`,
      name: `Wave${wave} 試験機${i + 1}`,
      role,
      threatRating: 1.8 + (seed % 4) * 0.8 + wave * 0.15,
      loadout: {
        frameId: ENDLESS_FRAMES[(seed + 1) % ENDLESS_FRAMES.length],
        motorId: ENDLESS_MOTORS[(seed + 2) % ENDLESS_MOTORS.length],
        propulsorId: ENDLESS_PROPULSORS[(seed + 3) % ENDLESS_PROPULSORS.length],
        weaponId,
        sensorId: ENDLESS_SENSORS[(seed + 1) % ENDLESS_SENSORS.length],
        avionicsId: ENDLESS_AVIONICS[(seed + 2) % ENDLESS_AVIONICS.length],
        batteryId: ENDLESS_BATTERIES[(seed + 4) % ENDLESS_BATTERIES.length],
        coolingId: ENDLESS_COOLINGS[(seed + 5) % ENDLESS_COOLINGS.length],
      },
      control: {
        level: enemyLevel,
        exp: 0,
        tuning: role === 'scout' ? 75 : role === 'heavy_gunner' ? 25 : 52,
      },
      x: xCoords[i],
      y: 230 + (i % 2) * 80,
      z: role === 'heavy_gunner' ? 95 : role === 'ace_duelist' ? 75 : 34,
      hpScale: count === 3 ? hpScale * 0.72 : hpScale,
      fireIntervalScale: count === 3 ? fireIntervalScale * 1.28 : fireIntervalScale,
    });
  }
  return specs;
}
