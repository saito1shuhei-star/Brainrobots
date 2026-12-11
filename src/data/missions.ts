import type { MissionDef } from '../game/types';

export const ARENA_WIDTH = 560;
export const ARENA_HEIGHT = 600;
export const AMBIENT_TEMP_C = 32;

export const MISSIONS: MissionDef[] = [
  {
    id: 'formation_std',
    title: '試験01：対抗2機編隊（標準）',
    subtitle: '軽装スカウト ＋ 中距離支援機',
    description:
      '近接攪乱型の軽装機と中距離精密射撃機の2機編隊。目標優先や距離指定を切り替えて対処する基本戦術試験。',
    rewardExpWin: 70,
    rewardExpLoss: 34,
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
    title: '試験02：重装砲撃ペア',
    subtitle: 'SiC装甲前衛 ＋ 35mmコイルガン',
    description:
      '高耐久の20mm前衛機と、後方から高威力コイルガンを撃つ砲撃機の組。高脅威優先で砲撃機を先に崩すか、遮蔽で耐えるかが鍵。',
    rewardExpWin: 95,
    rewardExpLoss: 45,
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
    title: '試験03：高熟練試験機（1vs1）',
    subtitle: 'Lv.5 姿勢制御試験機との対抗戦',
    description:
      '高圧インペラ＋RCSを搭載し、高度な姿勢制御で移動射撃を続ける評価用エース機。姿勢制御育成とチューニングの成果を試す。',
    rewardExpWin: 120,
    rewardExpLoss: 55,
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
];

export function getMissionById(id: string): MissionDef {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}
