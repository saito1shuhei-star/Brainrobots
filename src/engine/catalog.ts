export const bodies = {
  hako: {
    name: 'ハコ', kind: '二足郵便機', serial: 'NK-07', paint: 'vermilion',
    note: '島の階段を上り、手紙を届ける。荷台の片隅には、配れなかった絵はがきが一枚。',
    tip: '扱いやすい標準機。着地の直前に加速すると、次の灯標まで一気に走れる。',
    mass: 82, drive: 1090, speed: 6.6, lift: 5.2, drag: 0.37, lag: 0.105, watt: 1520,
  },
  mugi: {
    name: 'ムギ', kind: '四足牧羊機', serial: 'NK-12', paint: 'honey',
    note: '丘の羊を連れ戻すのが本業。競技の笛を聞くと、一度だけ後ろを振り向く。',
    tip: '最高速に優れる。速いぶん、濡れた床での止まり方を教えたい。',
    mass: 61, drive: 885, speed: 7.9, lift: 4.5, drag: 0.31, lag: 0.13, watt: 1390,
  },
  tagane: {
    name: 'タガネ', kind: '六脚船底点検機', serial: 'NK-36', paint: 'sage',
    note: '干潮のうちに船の腹を点検する。鉄板の下の気泡を、六本の脚で聴き分ける。',
    tip: '接触に強く、制動距離が短い。軽い相手には灯標の真ん中を譲らない。',
    mass: 114, drive: 1850, speed: 5.85, lift: 3.8, drag: 0.52, lag: 0.078, watt: 1840,
  },
  tsubame: {
    name: 'ツバメ', kind: '有翼測風機', serial: 'NK-21', paint: 'marine',
    note: '夜明け前、港を一周して風を測る。帰ってくるころには朝市のテントが開く。',
    tip: '上下移動が速い。横風に流されやすいので、風の違う実演を混ぜてみよう。',
    mass: 49, drive: 750, speed: 7.25, lift: 7.2, drag: 0.325, lag: 0.095, watt: 1280,
  },
} as const
export type Body = keyof typeof bodies
export const bodyIds = Object.keys(bodies) as Body[]
export const paints = {
  vermilion: ['郵便朱', '#ce4b2f'], marine: ['船底藍', '#287195'],
  honey: ['麦の黄', '#e9a42c'], sage: ['若竹', '#729677'],
} as const
export type Paint = keyof typeof paints

export const parts = {
  motor: {
    coast: { name: '巡航巻き', note: '発熱を抑え、長いラリーに備える。', mass: 0, drive: 1, power: 1, speed: 1 },
    sprint: { name: '速達巻き', note: '立ち上がりが速い。連続加速で熱を持つ。', mass: 4, drive: 1.27, power: 1.38, speed: 1.12 },
    torque: { name: '荷役巻き', note: '速度を抑え、短い区間で力を出す。', mass: 8, drive: 1.46, power: 1.1, speed: 0.86 },
  },
  sensor: {
    stereo: { name: '二眼カメラ', note: '軽い標準仕様。奥行きを左右の像から読む。', mass: 0, delay: 2, noise: 0.036, power: 17 },
    event: { name: 'イベント視覚', note: '明るさの変化を拾う。応答が速く、静止時は揺らぐ。', mass: 1, delay: 1, noise: 0.084, power: 29 },
    fusion: { name: '測距・慣性融合', note: 'ばらつきは小さいが、統合に時間がかかる。', mass: 3, delay: 3, noise: 0.012, power: 42 },
  },
  pack: {
    air: { name: '空冷電池', note: '標準の整備性と放熱。', mass: 0, cool: 1, capacity: 1 },
    fin: { name: '放熱ジャケット', note: '厚い冷却板で熱を逃がす。押し合いにも強い。', mass: 9, cool: 1.65, capacity: 0.88 },
    foil: { name: '軽量セル', note: '軽さを優先した短距離仕様。熱と残量に注意。', mass: -7, cool: 0.78, capacity: 0.72 },
  },
} as const
export type Kit = { body: Body; paint: Paint } & { -readonly [K in keyof typeof parts]: keyof typeof parts[K] }
export type Slot = keyof typeof parts
export const slotLabels = { motor: '駆動系', sensor: '知覚系', pack: '電源系' }
export const stock = (body: Body): Kit => ({
  body, paint: bodies[body].paint, motor: 'coast', sensor: 'stereo', pack: 'air',
})
export const specKey = (k: Kit) => [k.body, k.motor, k.sensor, k.pack].join('.')
export function spec(kit: Kit) {
  const base = bodies[kit.body], motor = parts.motor[kit.motor], sensor = parts.sensor[kit.sensor], pack = parts.pack[kit.pack]
  const mass = base.mass + motor.mass + sensor.mass + pack.mass
  return {
    id: specKey(kit), mass, accel: base.drive * motor.drive / mass, speed: base.speed * motor.speed,
    lag: base.lag * mass / base.mass, drag: base.drag, lift: base.lift * Math.sqrt(base.mass / mass),
    delay: sensor.delay, noise: sensor.noise, area: kit.body === 'tsubame' ? 1.5 : 1,
    watt: motor.power * base.watt, idle: sensor.power + 65, cooling: pack.cool, capacity: 20 * pack.capacity,
  }
}
export type Spec = ReturnType<typeof spec>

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
