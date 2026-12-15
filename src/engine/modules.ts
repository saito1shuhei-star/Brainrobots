import { z } from 'zod'
import rawDefaultModules from '../data/default-modules.json'

export const SLOT_IDS = ['head', 'torso', 'arms', 'legs', 'core'] as const
export type Slot = (typeof SLOT_IDS)[number]

export const BODY_IDS = ['hako', 'mugi', 'tagane', 'tsubame'] as const
export type Body = (typeof BODY_IDS)[number]

export const PAINT_IDS = ['vermilion', 'marine', 'honey', 'sage'] as const
export type Paint = (typeof PAINT_IDS)[number]

export const paints = {
  vermilion: ['郵便朱', '#ce4b2f'],
  marine: ['船底藍', '#287195'],
  honey: ['麦の黄', '#e9a42c'],
  sage: ['若竹', '#729677'],
} as const satisfies Record<Paint, readonly [string, string]>

export const slotLabels: Record<Slot, string> = {
  head: '頭部',
  torso: '胴体',
  arms: '腕部',
  legs: '脚部',
  core: 'コア',
}

export interface Kit {
  body: Body
  paint: Paint
  slots: Record<Slot, string>
}

export interface BehaviorProfile {
  factoryGain: number
  factoryCap: number
  windComp: number
  brakeMargin: number
}

export const DEFAULT_BEHAVIOR: BehaviorProfile = {
  factoryGain: 1,
  factoryCap: 0.68,
  windComp: 0,
  brakeMargin: 1,
}

export interface Spec {
  id: string
  mass: number
  accel: number
  speed: number
  lag: number
  drag: number
  lift: number
  delay: number
  noise: number
  area: number
  watt: number
  idle: number
  cooling: number
  capacity: number
  boostPower: number
  brakeRate: number
  chargeRate: number
  stability: number
}

export interface ValidationIssue {
  path: string
  code: string
  message: string
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: ValidationIssue[] }

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,39}$/
const TAG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,23}$/
const CONFLICT_PATTERN = /^(?:tag:)?[a-z0-9][a-z0-9_-]{1,39}$/

const finiteNumber = (min: number, max: number) => z.number().finite().min(min).max(max)

export const statModifiersSchema = z.object({
  driveMul: finiteNumber(0.5, 2.0).optional(),
  speedMul: finiteNumber(0.5, 1.8).optional(),
  powerMul: finiteNumber(0.5, 2.2).optional(),
  liftMul: finiteNumber(0.5, 1.8).optional(),
  dragMul: finiteNumber(0.5, 1.8).optional(),
  lagMul: finiteNumber(0.5, 2.0).optional(),
  areaMul: finiteNumber(0.5, 2.0).optional(),
  coolMul: finiteNumber(0.4, 2.5).optional(),
  capacityMul: finiteNumber(0.4, 2.0).optional(),
  delayAdd: z.int().min(-2).max(4).optional(),
  noiseAdd: finiteNumber(-0.04, 0.15).optional(),
  idleAdd: finiteNumber(-30, 120).optional(),
  boostPowerMul: finiteNumber(0.7, 1.6).optional(),
  brakeMul: finiteNumber(0.6, 1.8).optional(),
  chargeMul: finiteNumber(0.6, 1.8).optional(),
  stabilityMul: finiteNumber(0.6, 1.8).optional(),
}).strict()

export type StatModifiers = z.infer<typeof statModifiersSchema>

export const behaviorModifiersSchema = z.object({
  factoryGain: finiteNumber(0.6, 1.6).optional(),
  factoryCap: finiteNumber(0.4, 1.0).optional(),
  windComp: finiteNumber(0, 1).optional(),
  brakeMargin: finiteNumber(0.6, 1.6).optional(),
}).strict()

export type BehaviorModifiers = z.infer<typeof behaviorModifiersSchema>

export const modulePartSchema = z.object({
  id: z.string().regex(ID_PATTERN, 'IDは半角英小文字・数字・ハイフン・アンダースコア（2〜40文字）で指定してください'),
  slot: z.enum(SLOT_IDS),
  name: z.string().trim().min(1).max(32),
  note: z.string().trim().min(1).max(140),
  cost: z.int().min(0).max(40),
  mass: finiteNumber(-20, 40),
  tags: z.array(z.string().regex(TAG_PATTERN, 'タグは半角英小文字・数字・ハイフン・アンダースコア（1〜24文字）にしてください')).max(6).default([]),
  compatibleBodies: z.array(z.enum(BODY_IDS)).min(1).max(BODY_IDS.length).optional(),
  requiresTags: z.array(z.string().regex(TAG_PATTERN)).max(4).optional(),
  conflictsWith: z.array(z.string().regex(CONFLICT_PATTERN)).max(8).optional(),
  stats: statModifiersSchema.default({}),
  behavior: behaviorModifiersSchema.optional(),
})

export type ModulePartDef = z.infer<typeof modulePartSchema>
export type RegisteredPart = ModulePartDef & { custom: boolean }

export const synergySchema = z.object({
  id: z.string().regex(ID_PATTERN, 'IDは半角英小文字・数字・ハイフン・アンダースコア（2〜40文字）で指定してください'),
  name: z.string().trim().min(1).max(32),
  note: z.string().trim().min(1).max(140),
  requireTags: z.array(z.string().regex(TAG_PATTERN)).min(1).max(4).optional(),
  tagCount: z.object({
    tag: z.string().regex(TAG_PATTERN),
    min: z.int().min(2).max(5),
  }).optional(),
  bonuses: statModifiersSchema,
}).refine(s => Boolean(s.requireTags?.length || s.tagCount), {
  message: 'requireTags または tagCount のいずれかを指定してください',
})

export type SynergyDef = z.infer<typeof synergySchema>
export type RegisteredSynergy = SynergyDef & { custom: boolean }

export const modulePackSchema = z.object({
  format: z.literal('brainrobots-modules'),
  schemaVersion: z.literal(1),
  packName: z.string().trim().min(1).max(48).optional(),
  parts: z.array(modulePartSchema).max(64).default([]),
  synergies: z.array(synergySchema).max(32).default([]),
}).superRefine((pack, ctx) => {
  if (pack.parts.length + pack.synergies.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['parts'], message: 'parts または synergies を1件以上含めてください' })
  }
  const partIds = new Set<string>()
  pack.parts.forEach((p, idx) => {
    if (partIds.has(p.id)) {
      ctx.addIssue({ code: 'custom', path: ['parts', idx, 'id'], message: `パーツID "${p.id}" がパック内で重複しています` })
    }
    partIds.add(p.id)
  })
  const synIds = new Set<string>()
  pack.synergies.forEach((s, idx) => {
    if (synIds.has(s.id)) {
      ctx.addIssue({ code: 'custom', path: ['synergies', idx, 'id'], message: `シナジーID "${s.id}" がパック内で重複しています` })
    }
    synIds.add(s.id)
  })
})

export type ModulePack = z.infer<typeof modulePackSchema>

export const customModulesSchema = z.object({
  parts: z.array(modulePartSchema).max(64).default([]),
  synergies: z.array(synergySchema).max(32).default([]),
}).superRefine((custom, ctx) => {
  const partIds = new Set<string>()
  custom.parts.forEach((p, idx) => {
    if (partIds.has(p.id)) {
      ctx.addIssue({ code: 'custom', path: ['parts', idx, 'id'], message: `パーツID "${p.id}" が重複しています` })
    }
    partIds.add(p.id)
  })
  const synIds = new Set<string>()
  custom.synergies.forEach((s, idx) => {
    if (synIds.has(s.id)) {
      ctx.addIssue({ code: 'custom', path: ['synergies', idx, 'id'], message: `シナジーID "${s.id}" が重複しています` })
    }
    synIds.add(s.id)
  })
})

export type CustomModules = z.infer<typeof customModulesSchema>

const slotMetaSchema = z.object({
  id: z.enum(SLOT_IDS),
  label: z.string().min(1),
  role: z.string().min(1),
})

const bodyDefSchema = z.object({
  name: z.string().min(1),
  kind: z.string().min(1),
  serial: z.string().min(1),
  paint: z.enum(PAINT_IDS),
  note: z.string().min(1),
  tip: z.string().min(1),
  mass: z.number().positive(),
  drive: z.number().positive(),
  speed: z.number().positive(),
  lift: z.number().positive(),
  drag: z.number().positive(),
  lag: z.number().positive(),
  watt: z.number().positive(),
  area: z.number().positive(),
  idleBase: z.number().positive(),
  costLimit: z.int().positive(),
  minMass: z.number().positive(),
  maxMass: z.number().positive(),
  stock: z.object({
    head: z.string().min(1),
    torso: z.string().min(1),
    arms: z.string().min(1),
    legs: z.string().min(1),
    core: z.string().min(1),
  }),
})

export type BodyDef = z.infer<typeof bodyDefSchema>
export type SlotMeta = z.infer<typeof slotMetaSchema>

const defaultCatalogSchema = z.object({
  format: z.literal('brainrobots-modules'),
  schemaVersion: z.literal(1),
  packName: z.string().min(1),
  slots: z.array(slotMetaSchema).length(SLOT_IDS.length),
  bodies: z.record(z.enum(BODY_IDS), bodyDefSchema),
  parts: z.array(modulePartSchema).min(SLOT_IDS.length),
  synergies: z.array(synergySchema),
})

const parsedDefault = defaultCatalogSchema.parse(rawDefaultModules)
export const bodies: Record<Body, BodyDef> = parsedDefault.bodies as Record<Body, BodyDef>
export const bodyIds = [...BODY_IDS] as Body[]

export interface ModuleRegistry {
  slots: readonly SlotMeta[]
  bodies: Record<Body, BodyDef>
  partsById: Map<string, RegisteredPart>
  partsBySlot: Record<Slot, RegisteredPart[]>
  synergies: RegisteredSynergy[]
  synergiesById: Map<string, RegisteredSynergy>
  customIds: Set<string>
  customSynergyIds: Set<string>
}

export function createRegistry(custom?: CustomModules): ModuleRegistry {
  const partsById = new Map<string, RegisteredPart>()
  const partsBySlot: Record<Slot, RegisteredPart[]> = {
    head: [],
    torso: [],
    arms: [],
    legs: [],
    core: [],
  }
  const synergies: RegisteredSynergy[] = []
  const synergiesById = new Map<string, RegisteredSynergy>()
  const builtinPartIds = new Set<string>()
  const builtinSynergyIds = new Set<string>()
  const customIds = new Set<string>()
  const customSynergyIds = new Set<string>()

  for (const part of parsedDefault.parts) {
    const regPart: RegisteredPart = { ...part, custom: false }
    partsById.set(part.id, regPart)
    partsBySlot[part.slot].push(regPart)
    builtinPartIds.add(part.id)
  }
  for (const syn of parsedDefault.synergies) {
    const regSyn: RegisteredSynergy = { ...syn, custom: false }
    synergies.push(regSyn)
    synergiesById.set(syn.id, regSyn)
    builtinSynergyIds.add(syn.id)
  }

  if (custom) {
    for (const part of custom.parts) {
      if (builtinPartIds.has(part.id)) continue
      const regPart: RegisteredPart = { ...part, custom: true }
      const prev = partsById.get(part.id)
      if (prev) {
        partsBySlot[prev.slot] = partsBySlot[prev.slot].filter(item => item.id !== part.id)
      }
      partsById.set(part.id, regPart)
      partsBySlot[part.slot].push(regPart)
      customIds.add(part.id)
    }
    for (const syn of custom.synergies) {
      if (builtinSynergyIds.has(syn.id)) continue
      const regSyn: RegisteredSynergy = { ...syn, custom: true }
      const existingIndex = synergies.findIndex(item => item.id === syn.id)
      if (existingIndex >= 0) synergies[existingIndex] = regSyn
      else synergies.push(regSyn)
      synergiesById.set(syn.id, regSyn)
      customSynergyIds.add(syn.id)
    }
  }

  return {
    slots: parsedDefault.slots,
    bodies: parsedDefault.bodies as Record<Body, BodyDef>,
    partsById,
    partsBySlot,
    synergies,
    synergiesById,
    customIds,
    customSynergyIds,
  }
}

export const defaultRegistry: ModuleRegistry = createRegistry()

export function cloneKit(kit: Kit): Kit {
  return {
    body: kit.body,
    paint: kit.paint,
    slots: {
      head: kit.slots.head,
      torso: kit.slots.torso,
      arms: kit.slots.arms,
      legs: kit.slots.legs,
      core: kit.slots.core,
    },
  }
}

export const kitSchema = z.object({
  body: z.enum(BODY_IDS),
  paint: z.enum(PAINT_IDS),
  slots: z.object({
    head: z.string().min(1),
    torso: z.string().min(1),
    arms: z.string().min(1),
    legs: z.string().min(1),
    core: z.string().min(1),
  }).strict(),
}).strict()

const legacyKitSchema = z.object({
  body: z.enum(BODY_IDS),
  paint: z.enum(PAINT_IDS),
  motor: z.string().min(1),
  sensor: z.string().min(1),
  pack: z.string().min(1),
}).strict()

export function normalizeKit(raw: unknown): Kit | null {
  const modern = kitSchema.safeParse(raw)
  if (modern.success) return cloneKit(modern.data)
  const legacy = legacyKitSchema.safeParse(raw)
  if (!legacy.success) return null
  const { body, paint, motor, sensor, pack } = legacy.data
  const baseStock = defaultRegistry.bodies[body].stock
  return {
    body,
    paint,
    slots: {
      head: sensor,
      torso: pack,
      arms: baseStock.arms,
      legs: motor,
      core: baseStock.core,
    },
  }
}

function formatPath(path: PropertyKey[]): string {
  if (!path.length) return '$'
  return path.reduce<string>((acc, seg) => {
    if (typeof seg === 'number') return `${acc}[${seg}]`
    const s = String(seg)
    return acc ? `${acc}.${s}` : s
  }, '')
}

function formatZodIssue(issue: z.core.$ZodIssue): ValidationIssue {
  const path = formatPath(issue.path)
  const code = issue.code
  let message = issue.message
  if (code === 'too_small') {
    const info = issue as unknown as { minimum?: number; origin?: string }
    if (info.origin === 'string') message = `${path}: ${info.minimum ?? 1}文字以上で入力してください`
    else if (info.origin === 'array') message = `${path}: ${info.minimum ?? 1}件以上必要です`
    else message = `${path}: 値は ${info.minimum} 以上にしてください`
  } else if (code === 'too_big') {
    const info = issue as unknown as { maximum?: number; origin?: string }
    if (info.origin === 'string') message = `${path}: ${info.maximum}文字以内にしてください`
    else if (info.origin === 'array') message = `${path}: ${info.maximum}件以内にしてください`
    else message = `${path}: 値は ${info.maximum} 以下にしてください`
  } else if (code === 'invalid_value') {
    const info = issue as unknown as { values?: unknown[] }
    if (info.values?.length) message = `${path}: 許可されている値 (${info.values.join(', ')}) のいずれかを指定してください`
  } else if (code === 'invalid_type') {
    const info = issue as unknown as { expected?: string }
    message = `${path}: 型が不正です（期待: ${info.expected ?? '有効な値'}）`
  } else if (code === 'unrecognized_keys') {
    const info = issue as unknown as { keys?: string[] }
    message = `${path}: 未定義の項目が含まれています (${(info.keys ?? []).join(', ')})`
  }
  return { path, code, message }
}

function parseRawJson(raw: unknown): ValidationResult<unknown> {
  if (typeof raw !== 'string') return { ok: true, value: raw }
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, errors: [{ path: '$', code: 'empty_input', message: 'JSON文字列が空です' }] }
  }
  try {
    return { ok: true, value: JSON.parse(trimmed) }
  } catch (err) {
    const detail = err instanceof Error ? err.message : '構文エラー'
    return { ok: false, errors: [{ path: '$', code: 'invalid_json', message: `JSONの構文が正しくありません: ${detail}` }] }
  }
}

export function validateModulePackInput(
  raw: unknown,
  existing: ModuleRegistry = defaultRegistry,
): ValidationResult<ModulePack> {
  const parsedJson = parseRawJson(raw)
  if (!parsedJson.ok) return parsedJson

  let target = parsedJson.value
  let wrappedSingle = false
  if (
    target && typeof target === 'object' && !Array.isArray(target) &&
    !('format' in target) && ('slot' in target || 'id' in target) && !('parts' in target)
  ) {
    target = {
      format: 'brainrobots-modules',
      schemaVersion: 1,
      parts: [target],
      synergies: [],
    }
    wrappedSingle = true
  }

  const parsed = modulePackSchema.safeParse(target)
  if (!parsed.success) {
    const errors = parsed.error.issues.map(issue => {
      const formatted = formatZodIssue(issue)
      if (wrappedSingle && formatted.path.startsWith('parts[0].')) {
        formatted.path = formatted.path.slice('parts[0].'.length)
      }
      return formatted
    })
    return { ok: false, errors }
  }

  const errors: ValidationIssue[] = []
  parsed.data.parts.forEach((part, idx) => {
    const prev = existing.partsById.get(part.id)
    if (prev && !prev.custom) {
      errors.push({
        path: wrappedSingle ? 'id' : `parts[${idx}].id`,
        code: 'duplicate_builtin_id',
        message: `標準パーツID "${part.id}" とは別のIDを指定してください`,
      })
    }
  })
  parsed.data.synergies.forEach((syn, idx) => {
    const prev = existing.synergiesById.get(syn.id)
    if (prev && !prev.custom) {
      errors.push({
        path: `synergies[${idx}].id`,
        code: 'duplicate_builtin_id',
        message: `標準シナジーID "${syn.id}" とは別のIDを指定してください`,
      })
    }
  })

  if (errors.length) return { ok: false, errors }
  return { ok: true, value: parsed.data }
}

export interface BuildEvaluation {
  valid: boolean
  spec: Spec
  behavior: BehaviorProfile
  cost: number
  costLimit: number
  mass: number
  massRange: [number, number]
  synergies: RegisteredSynergy[]
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
  parts: Partial<Record<Slot, RegisteredPart>>
}

function synergyMatches(syn: RegisteredSynergy, tagCounts: Map<string, number>): boolean {
  if (syn.requireTags && !syn.requireTags.every(tag => (tagCounts.get(tag) ?? 0) > 0)) {
    return false
  }
  if (syn.tagCount && (tagCounts.get(syn.tagCount.tag) ?? 0) < syn.tagCount.min) {
    return false
  }
  return Boolean(syn.requireTags?.length || syn.tagCount)
}

export function evaluateKit(kit: Kit, registry: ModuleRegistry = defaultRegistry): BuildEvaluation {
  const base = registry.bodies[kit.body]
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const equippedParts: Partial<Record<Slot, RegisteredPart>> = {}
  const resolved: { slot: Slot; part: RegisteredPart }[] = []

  for (const slot of SLOT_IDS) {
    const partId = kit.slots[slot]
    const part = registry.partsById.get(partId)
    if (!part) {
      errors.push({
        path: `slots.${slot}`,
        code: 'slot_invalid',
        message: `${slotLabels[slot]}に未登録のパーツ "${partId}" が指定されています`,
      })
      continue
    }
    if (part.slot !== slot) {
      errors.push({
        path: `slots.${slot}`,
        code: 'slot_invalid',
        message: `${part.name} は${slotLabels[part.slot]}専用のため${slotLabels[slot]}には装着できません`,
      })
      continue
    }
    equippedParts[slot] = part
    resolved.push({ slot, part })
  }

  let cost = 0
  let massOffset = 0
  const tagCounts = new Map<string, number>()

  for (const { part } of resolved) {
    cost += part.cost
    massOffset += part.mass
    for (const tag of part.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }

  const mass = base.mass + massOffset
  const massRange: [number, number] = [base.minMass, base.maxMass]

  for (const { slot, part } of resolved) {
    if (part.compatibleBodies && !part.compatibleBodies.includes(kit.body)) {
      errors.push({
        path: `slots.${slot}`,
        code: 'body_incompatible',
        message: `${part.name} は ${base.name} に対応していません（対応: ${part.compatibleBodies.map(b => registry.bodies[b].name).join('・')}）`,
      })
    }
    if (part.requiresTags?.length) {
      for (const reqTag of part.requiresTags) {
        if ((tagCounts.get(reqTag) ?? 0) === 0) {
          errors.push({
            path: `slots.${slot}`,
            code: 'missing_required_tag',
            message: `${part.name} の稼働には "${reqTag}" タグを持つパーツが必要です`,
          })
        }
      }
    }
    if (part.conflictsWith?.length) {
      for (const rule of part.conflictsWith) {
        if (rule.startsWith('tag:')) {
          const bannedTag = rule.slice(4)
          const conflicting = resolved.find(other => other.slot !== slot && other.part.tags.includes(bannedTag))
          if (conflicting) {
            errors.push({
              path: `slots.${slot}`,
              code: 'part_conflict',
              message: `${part.name} は "${bannedTag}" タグのパーツ（${conflicting.part.name}）と併用できません`,
            })
          }
        } else {
          const conflicting = resolved.find(other => other.slot !== slot && other.part.id === rule)
          if (conflicting) {
            errors.push({
              path: `slots.${slot}`,
              code: 'part_conflict',
              message: `${part.name} は ${conflicting.part.name} と併用できません`,
            })
          }
        }
      }
    }
  }

  if (cost > base.costLimit) {
    errors.push({
      path: 'cost',
      code: 'cost_exceeded',
      message: `合計コスト ${cost} が ${base.name} の上限 ${base.costLimit} を超えています`,
    })
  }
  if (mass < base.minMass || mass > base.maxMass) {
    errors.push({
      path: 'mass',
      code: 'mass_out_of_range',
      message: `総重量 ${mass.toFixed(1)} kg が許容範囲（${base.minMass}〜${base.maxMass} kg）外です`,
    })
  }

  const activeSynergies = registry.synergies.filter(syn => synergyMatches(syn, tagCounts))

  let driveMul = 1
  let speedMul = 1
  let powerMul = 1
  let liftMul = 1
  let dragMul = 1
  let lagMul = 1
  let areaMul = 1
  let coolMul = 1
  let capacityMul = 1
  let boostPowerMul = 1
  let brakeMul = 1
  let chargeMul = 1
  let stabilityMul = 1
  let delayAdd = 0
  let noiseAdd = 0
  let idleAdd = 0

  const behavior: BehaviorProfile = { ...DEFAULT_BEHAVIOR }

  const applyStats = (st: StatModifiers) => {
    if (st.driveMul !== undefined) driveMul *= st.driveMul
    if (st.speedMul !== undefined) speedMul *= st.speedMul
    if (st.powerMul !== undefined) powerMul *= st.powerMul
    if (st.liftMul !== undefined) liftMul *= st.liftMul
    if (st.dragMul !== undefined) dragMul *= st.dragMul
    if (st.lagMul !== undefined) lagMul *= st.lagMul
    if (st.areaMul !== undefined) areaMul *= st.areaMul
    if (st.coolMul !== undefined) coolMul *= st.coolMul
    if (st.capacityMul !== undefined) capacityMul *= st.capacityMul
    if (st.boostPowerMul !== undefined) boostPowerMul *= st.boostPowerMul
    if (st.brakeMul !== undefined) brakeMul *= st.brakeMul
    if (st.chargeMul !== undefined) chargeMul *= st.chargeMul
    if (st.stabilityMul !== undefined) stabilityMul *= st.stabilityMul
    if (st.delayAdd !== undefined) delayAdd += st.delayAdd
    if (st.noiseAdd !== undefined) noiseAdd += st.noiseAdd
    if (st.idleAdd !== undefined) idleAdd += st.idleAdd
  }

  for (const { part } of resolved) {
    applyStats(part.stats)
    if (part.behavior) {
      if (part.behavior.factoryGain !== undefined) behavior.factoryGain *= part.behavior.factoryGain
      if (part.behavior.factoryCap !== undefined) behavior.factoryCap *= part.behavior.factoryCap / DEFAULT_BEHAVIOR.factoryCap
      if (part.behavior.windComp !== undefined) behavior.windComp = Math.min(1, Math.max(0, behavior.windComp + part.behavior.windComp))
      if (part.behavior.brakeMargin !== undefined) behavior.brakeMargin *= part.behavior.brakeMargin
    }
  }
  behavior.factoryGain = Math.max(0.5, Math.min(1.8, behavior.factoryGain))
  behavior.factoryCap = Math.max(0.35, Math.min(1, behavior.factoryCap))
  behavior.brakeMargin = Math.max(0.5, Math.min(1.8, behavior.brakeMargin))

  for (const syn of activeSynergies) {
    applyStats(syn.bonuses)
  }

  const safeMass = Math.max(1, mass)
  const rawDelay = Math.round(delayAdd)
  const rawNoise = noiseAdd
  const rawIdle = base.idleBase + idleAdd

  const spec: Spec = {
    id: [kit.body, ...SLOT_IDS.map(s => kit.slots[s])].join('.'),
    mass: safeMass,
    accel: (base.drive * driveMul) / safeMass,
    speed: base.speed * speedMul,
    lag: (base.lag * safeMass / base.mass) * lagMul,
    drag: base.drag * dragMul,
    lift: base.lift * Math.sqrt(base.mass / safeMass) * liftMul,
    delay: Math.max(1, Math.min(8, rawDelay)),
    noise: Math.max(0.002, Math.min(0.3, rawNoise)),
    area: base.area * areaMul,
    watt: base.watt * powerMul,
    idle: Math.max(10, rawIdle),
    cooling: coolMul,
    capacity: 20 * capacityMul,
    boostPower: 1.95 * boostPowerMul,
    brakeRate: 6.8 * brakeMul,
    chargeRate: chargeMul,
    stability: stabilityMul,
  }

  if (
    rawDelay < 1 || rawDelay > 8 ||
    rawNoise <= 0 || rawNoise > 0.3 ||
    rawIdle <= 0 ||
    !Number.isFinite(spec.accel) || spec.accel <= 0 ||
    !Number.isFinite(spec.speed) || spec.speed <= 0 ||
    !Number.isFinite(spec.lag) || spec.lag < 0.02 ||
    !Number.isFinite(spec.lift) || spec.lift <= 0 ||
    !Number.isFinite(spec.cooling) || spec.cooling <= 0 ||
    !Number.isFinite(spec.capacity) || spec.capacity <= 0
  ) {
    errors.push({
      path: 'stats',
      code: 'stat_out_of_range',
      message: '合成後の性能値が競技規定の範囲を外れています',
    })
  }

  if (spec.watt / spec.cooling > 2400) {
    warnings.push({
      path: 'cooling',
      code: 'thermal_warning',
      message: '消費電力に対して冷却能力が低めです。連続加速で熱制限がかかりやすくなります',
    })
  }
  if (spec.delay >= 4) {
    warnings.push({
      path: 'delay',
      code: 'delay_warning',
      message: `観測遅れが ${spec.delay * 50} ms と大きめです。早めの減速や学習モデルでの補正が有効です`,
    })
  }

  return {
    valid: errors.length === 0,
    spec,
    behavior,
    cost,
    costLimit: base.costLimit,
    mass,
    massRange,
    synergies: activeSynergies,
    errors,
    warnings,
    parts: equippedParts,
  }
}

export function validateBuild(kit: Kit, registry: ModuleRegistry = defaultRegistry): BuildEvaluation {
  return evaluateKit(kit, registry)
}

export function behaviorOf(kit: Kit, registry: ModuleRegistry = defaultRegistry): BehaviorProfile {
  return evaluateKit(kit, registry).behavior
}

export function previewInstall(
  kit: Kit,
  slot: Slot,
  partId: string,
  registry: ModuleRegistry = defaultRegistry,
): BuildEvaluation {
  const next = cloneKit(kit)
  next.slots[slot] = partId
  return evaluateKit(next, registry)
}

export const savedBuildSchema = z.object({
  id: z.string().min(1).max(48),
  name: z.string().trim().min(1).max(36),
  note: z.string().trim().max(120).default(''),
  kit: kitSchema,
  updatedAt: z.int().min(0),
})

export type SavedBuild = z.infer<typeof savedBuildSchema>

export const buildShareSchema = z.object({
  format: z.literal('brainrobots-build'),
  schemaVersion: z.literal(1),
  name: z.string().trim().min(1).max(36),
  note: z.string().trim().max(120).optional(),
  kit: kitSchema,
  embeddedModules: customModulesSchema.optional(),
})

export type BuildShare = z.infer<typeof buildShareSchema>

function stripPartCustom(part: RegisteredPart): ModulePartDef {
  const { custom: _custom, ...rest } = part
  return structuredClone(rest)
}

function stripSynergyCustom(syn: RegisteredSynergy): SynergyDef {
  const { custom: _custom, ...rest } = syn
  return structuredClone(rest)
}

export function exportBuildShare(
  name: string,
  kit: Kit,
  registry: ModuleRegistry = defaultRegistry,
  note = '',
): BuildShare {
  const cleanName = name.trim().slice(0, 36) || `${registry.bodies[kit.body].name}カスタム`
  const cleanNote = note.trim().slice(0, 120)
  const evaluation = evaluateKit(kit, registry)
  const customParts: ModulePartDef[] = []
  const seenPartIds = new Set<string>()
  for (const slot of SLOT_IDS) {
    const part = registry.partsById.get(kit.slots[slot])
    if (part && part.custom && !seenPartIds.has(part.id)) {
      seenPartIds.add(part.id)
      customParts.push(stripPartCustom(part))
    }
  }
  const customSynergies: SynergyDef[] = evaluation.synergies
    .filter(s => s.custom)
    .map(stripSynergyCustom)

  const share: BuildShare = {
    format: 'brainrobots-build',
    schemaVersion: 1,
    name: cleanName,
    ...(cleanNote ? { note: cleanNote } : {}),
    kit: cloneKit(kit),
  }
  if (customParts.length || customSynergies.length) {
    share.embeddedModules = { parts: customParts, synergies: customSynergies }
  }
  return share
}

export interface ImportedBuild {
  name: string
  note: string
  kit: Kit
  newCustomModules: CustomModules
  validation: BuildEvaluation
}

export function importBuildShare(
  raw: unknown,
  registry: ModuleRegistry = defaultRegistry,
): ValidationResult<ImportedBuild> {
  const parsedJson = parseRawJson(raw)
  if (!parsedJson.ok) return parsedJson

  const parsed = buildShareSchema.safeParse(parsedJson.value)
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map(formatZodIssue) }
  }

  const errors: ValidationIssue[] = []
  const newParts: ModulePartDef[] = []
  const newSynergies: SynergyDef[] = []
  const embedded = parsed.data.embeddedModules

  if (embedded) {
    embedded.parts.forEach((part, idx) => {
      const existing = registry.partsById.get(part.id)
      if (!existing) {
        newParts.push(part)
        return
      }
      if (!existing.custom) {
        errors.push({
          path: `embeddedModules.parts[${idx}].id`,
          code: 'duplicate_builtin_id',
          message: `標準パーツID "${part.id}" とは別のIDが必要です`,
        })
        return
      }
      if (JSON.stringify(stripPartCustom(existing)) !== JSON.stringify(part)) {
        errors.push({
          path: `embeddedModules.parts[${idx}].id`,
          code: 'duplicate_custom_id',
          message: `既存の自作パーツ "${part.id}" と内容が異なる同名IDが含まれています`,
        })
      }
    })

    embedded.synergies.forEach((syn, idx) => {
      const existing = registry.synergiesById.get(syn.id)
      if (!existing) {
        newSynergies.push(syn)
        return
      }
      if (!existing.custom) {
        errors.push({
          path: `embeddedModules.synergies[${idx}].id`,
          code: 'duplicate_builtin_id',
          message: `標準シナジーID "${syn.id}" とは別のIDが必要です`,
        })
        return
      }
      if (JSON.stringify(stripSynergyCustom(existing)) !== JSON.stringify(syn)) {
        errors.push({
          path: `embeddedModules.synergies[${idx}].id`,
          code: 'duplicate_custom_id',
          message: `既存の自作シナジー "${syn.id}" と内容が異なる同名IDが含まれています`,
        })
      }
    })
  }

  if (errors.length) return { ok: false, errors }

  const existingCustom: CustomModules = {
    parts: [...registry.partsById.values()].filter(p => p.custom).map(stripPartCustom),
    synergies: registry.synergies.filter(s => s.custom).map(stripSynergyCustom),
  }
  const mergedRegistry = createRegistry({
    parts: [...existingCustom.parts, ...newParts],
    synergies: [...existingCustom.synergies, ...newSynergies],
  })

  const validation = evaluateKit(parsed.data.kit, mergedRegistry)
  if (!validation.valid) {
    return { ok: false, errors: validation.errors }
  }

  return {
    ok: true,
    value: {
      name: parsed.data.name,
      note: parsed.data.note ?? '',
      kit: cloneKit(parsed.data.kit),
      newCustomModules: { parts: newParts, synergies: newSynergies },
      validation,
    },
  }
}

export function sampleModulePackTemplate(): string {
  const sample: ModulePack = {
    format: 'brainrobots-modules',
    schemaVersion: 1,
    packName: '試作モジュール集',
    parts: [
      {
        id: 'harbor-beacon-eye',
        slot: 'head',
        name: '港湾灯標シーカー',
        note: '黄橙光に特化した試作測距頭。遅れを1段抑えつつ風補償を少し備える。',
        cost: 6,
        mass: 2,
        tags: ['aero', 'precision'],
        stats: { delayAdd: 1, noiseAdd: 0.022, idleAdd: 26 },
        behavior: { windComp: 0.25 },
      },
    ],
    synergies: [],
  }
  return JSON.stringify(sample, null, 2)
}
