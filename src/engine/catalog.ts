import {
  cloneKit,
  defaultRegistry,
  evaluateKit,
  SLOT_IDS,
  type Body,
  type Kit,
  type ModuleRegistry,
  type Spec,
} from './modules'

export {
  bodies,
  bodyIds,
  paints,
  SLOT_IDS,
  slotLabels,
  defaultRegistry,
  createRegistry,
  validateBuild,
  evaluateKit,
  previewInstall,
  behaviorOf,
  validateModulePackInput,
  exportBuildShare,
  importBuildShare,
  sampleModulePackTemplate,
  normalizeKit,
  cloneKit,
  DEFAULT_BEHAVIOR,
  kitSchema,
  savedBuildSchema,
  customModulesSchema,
  buildShareSchema,
  modulePartSchema,
  synergySchema,
  modulePackSchema,
  type Body,
  type BodyDef,
  type Paint,
  type Slot,
  type SlotMeta,
  type Kit,
  type Spec,
  type BehaviorProfile,
  type StatModifiers,
  type BehaviorModifiers,
  type ModulePartDef,
  type RegisteredPart,
  type SynergyDef,
  type RegisteredSynergy,
  type ModuleRegistry,
  type ModulePack,
  type CustomModules,
  type BuildEvaluation,
  type ValidationIssue,
  type ValidationResult,
  type SavedBuild,
  type BuildShare,
  type ImportedBuild,
} from './modules'

export const stock = (body: Body, registry: ModuleRegistry = defaultRegistry): Kit => {
  const def = registry.bodies[body]
  return cloneKit({
    body,
    paint: def.paint,
    slots: { ...def.stock },
  })
}

export const specKey = (k: Kit) => [k.body, ...SLOT_IDS.map(slot => k.slots[slot])].join('.')

export function spec(kit: Kit, registry: ModuleRegistry = defaultRegistry): Spec {
  return evaluateKit(kit, registry).spec
}

export const venues = {
  pier: { name: '潮見桟橋', weather: '晴れ', wind: 1.8, grip: 1, temp: 25, noise: 1, lag: 0, tip: '風の穏やかな木曜の朝。短い加速で先手を取ろう。' },
  hill: { name: '風車の丘', weather: '強風', wind: 8.5, grip: 0.91, temp: 30, noise: 1.2, lag: 0, tip: '突風が灯標の手前で機体を押し流す。浮きすぎに注意。' },
  yard: { name: '雨の造船所', weather: '小雨', wind: 4.2, grip: 0.68, temp: 21, noise: 1.8, lag: 1, tip: '濡れた床では早めに減速。二眼カメラにも雨粒が付く。' },
} as const
export type Venue = keyof typeof venues
export const venueIds = Object.keys(venues) as Venue[]
export const cup = [
  { venue: 'pier', stage: '予選 一', name: '魚市場のトロ', club: '東浜水産組合', body: 'tagane', paint: 'marine', pace: 0.43, burst: 0, line: 'うちのは重いよ。朝いちばんの氷を積んだままだからね。' },
  { venue: 'pier', stage: '予選 二', name: '白灯台のヤマセ', club: '灯台守の会', body: 'hako', paint: 'sage', pace: 0.66, burst: 0.19, line: '船が入るまでのひと勝負だ。潮が変わる前に決めよう。' },
  { venue: 'hill', stage: '準々決勝', name: '牧場のラムネ', club: '風ノ原牧場', body: 'mugi', paint: 'honey', pace: 0.82, burst: 0.48, line: '風が止むのは一瞬よ。草の倒れる向き、見ておいて。' },
  { venue: 'yard', stage: '準決勝', name: '造船工のリベット', club: '凪浦造船所', body: 'tagane', paint: 'vermilion', pace: 0.8, burst: 0.48, line: '毎日この雨で働くのさ。滑るのも、曲がり方のひとつだよ。' },
  { venue: 'hill', stage: '決勝 前半', name: '測候所のナギ', club: '第六測候所', body: 'tsubame', paint: 'marine', pace: 0.97, burst: 0.74, line: '海風が丘を越えてくる。空の灯標、もらうね。' },
  { venue: 'pier', stage: '決勝 後半', name: '郵便局のアサヒ', club: '凪浦中央郵便局', body: 'hako', paint: 'honey', pace: 1, burst: 0.98, line: 'あの日の速達便、覚えてる？　今度は隣で走れるね。' },
] as const
export type Rival = (typeof cup)[number]
export const letters = [
  ['朝の桟橋', '灯標はもともと、霧の中で小舟に水路を教える浮きだ。港が休みの日だけ、子どもたちがそれを借りて走った。今は、町じゅうの働く機械がその続きをやっている。'],
  ['魚箱の底から', '氷の下に、古い伝票が一枚挟まっていた。宛先は第七工房。ハコの初仕事は、市場まで新しい長靴を届けることだったらしい。'],
  ['山道の郵便受け', '丘の上では、空になった牛乳缶が風に鳴る。ムギは帰り道に缶を一つずつ裏返す。誰に教わったのか、牧場の人も知らない。'],
  ['雨上がりの船台', '造船所の壁には、整備工が毎年つけた満潮の線が残る。いちばん下の線の横に、背を測ってもらったらしい子どもの名前がある。'],
  ['夜の測候所', 'ツバメが帰ると、観測室の赤い電球が消える。明日の風を印刷した一枚の紙が、麓へ下りる最後のバスに乗る。'],
  ['風待ちの日', '優勝旗は一年だけ、工房の屋根に上がる。翌朝、ハコはいつもの坂をのぼった。荷台には島を一周して戻ってきた、あの絵はがきが入っていた。'],
] as const
