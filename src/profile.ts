import { z } from 'zod'
import {
  bodyIds,
  cloneKit,
  createRegistry,
  cup,
  customModulesSchema,
  kitSchema as baseKitSchema,
  normalizeKit,
  savedBuildSchema,
  SLOT_IDS,
  specKey,
  stock,
  type Kit,
  type ModuleRegistry,
} from './engine/catalog'
import { type Match } from './engine/match'
import { sizeOf } from './engine/policy'
import { checkIds, REPEATS, type StudyJob, type StudyResult } from './engine/study'

export const SAVE_KEY = 'brainrobots.nagiura.v2'
export const ARCHIVE_SIZE = 12
const nat = z.int().min(0).max(2 ** 31 - 1)
const unit = z.number().min(0).max(1)
const measured = z.number().min(-100).max(100)
const body = z.enum(bodyIds)

const kitSchema = z.preprocess(val => normalizeKit(val) ?? val, baseKitSchema)

const obsSchema = z.object({
  dx: measured, dz: measured, vx: measured, vz: measured, ax: measured, az: measured,
  wx: measured, wz: measured, delay: unit, accel: measured.positive(), speed: measured.positive(), lag: unit,
})
const steer = z.object({ x: z.number().min(-1).max(1), z: z.number().min(-1).max(1) })
const corrections = z.array(obsSchema.extend({
  tick: nat.optional(), cause: z.enum(['exit', 'contact', 'away', 'cruise']).optional(), steer: steer.optional(), target: steer.optional(),
})).max(96)
const manual = z.array(z.object({
  tick: nat.optional(), obs: obsSchema, steer,
})).max(160)
const width = z.literal([8, 16, 32])
const netSchema = z.object({
  width, weights: z.array(measured).max(sizeOf(32)),
}).refine(m => m.weights.length === sizeOf(m.width))
const jobSchema = z.object({
  kit: kitSchema,
  baseline: netSchema.nullable(),
  examSeed: nat,
  customModules: customModulesSchema.optional(),
  config: z.object({
    width, epochs: z.literal([8, 20, 40]), rate: z.literal([0.003, 0.012, 0.03]),
    search: z.enum(['time', 'power', 'steady']).optional(),
  }),
  set: z.object({
    corrections, manual, options: z.object({
      venue: z.enum(['pier', 'hill', 'yard']), runs: z.literal([12, 32, 64]), spread: z.boolean(),
      style: z.enum(['swift', 'eco']), calibrated: z.boolean(), useLog: z.boolean(), useHuman: z.boolean(), seed: nat,
    }),
  }),
})
const score = z.object({
  n: nat.positive(), success: nat, time: measured.nonnegative(), energy: measured.nonnegative(),
  sd: measured.nonnegative(), exits: nat, worst: nat,
}).refine(s => s.success <= s.n && s.worst < s.n)
const exam = z.object({
  total: score, by: z.record(z.enum(checkIds), score.refine(s => s.n === REPEATS)),
})
const modelSchema = z.object({
  id: nat.positive(), previous: nat, job: jobSchema, result: z.object({
    network: netSchema, curve: z.array(z.object({ epoch: nat, train: measured, valid: measured })).min(2).max(41),
    base: exam, candidate: exam, sampleCount: nat, validCount: nat,
    refinement: z.array(z.object({
      cycle: nat, reward: measured, time: measured, energy: measured, success: nat, speed: measured,
    })).max(20).optional(),
  }),
})
const logSchema = z.object({
  kit: kitSchema, venue: z.enum(['pier', 'hill', 'yard']), corrections, manual, seed: nat, rival: nat.max(cup.length - 1),
})

const baseRegistry = createRegistry()

function validateKitParts(kit: Kit, reg: ModuleRegistry, ctx: z.RefinementCtx, basePath: (string | number)[]) {
  for (const slot of SLOT_IDS) {
    const partId = kit.slots[slot]
    const part = reg.partsById.get(partId)
    if (!part || part.slot !== slot) {
      ctx.addIssue({
        code: 'custom',
        path: [...basePath, 'slots', slot],
        message: `スロット ${slot} のパーツ "${partId}" が不正です`,
      })
    }
  }
}

const schema = z.object({
  version: z.literal(2), body, lineup: z.record(body, kitSchema),
  stage: nat.max(cup.length), best: z.array(nat.max(14)).length(cup.length), games: nat, wins: nat,
  models: z.array(modelSchema).max(ARCHIVE_SIZE), serial: nat, deployed: z.record(body, nat),
  logs: z.array(logSchema).max(4),
  builds: z.array(savedBuildSchema).max(24).default([]),
  customModules: customModulesSchema.default({ parts: [], synergies: [] }),
  muted: z.boolean(), music: unit, effects: unit, simple: z.boolean(),
  reduced: z.boolean(), tutorial: z.boolean(), read: z.array(nat.max(cup.length - 1)).max(cup.length),
}).superRefine((p, ctx) => {
  p.customModules.parts.forEach((part, idx) => {
    const builtin = baseRegistry.partsById.get(part.id)
    if (builtin) {
      ctx.addIssue({
        code: 'custom',
        path: ['customModules', 'parts', idx, 'id'],
        message: `標準パーツID "${part.id}" と衝突しています`,
      })
    }
  })
  p.customModules.synergies.forEach((syn, idx) => {
    const builtin = baseRegistry.synergiesById.get(syn.id)
    if (builtin) {
      ctx.addIssue({
        code: 'custom',
        path: ['customModules', 'synergies', idx, 'id'],
        message: `標準シナジーID "${syn.id}" と衝突しています`,
      })
    }
  })

  const reg = createRegistry(p.customModules)

  for (const b of bodyIds) {
    if (p.lineup[b].body !== b) {
      ctx.addIssue({ code: 'custom', path: ['lineup', b, 'body'], message: '機体IDが一致しません' })
    }
    validateKitParts(p.lineup[b], reg, ctx, ['lineup', b])
    if (p.deployed[b] && !p.models.some(m => m.id === p.deployed[b] && m.job.kit.body === b)) {
      ctx.addIssue({ code: 'custom', path: ['deployed', b], message: '配備中のモデルが存在しません' })
    }
  }

  p.models.forEach((m, idx) => {
    validateKitParts(m.job.kit, reg, ctx, ['models', idx, 'job', 'kit'])
    if (m.id > p.serial) {
      ctx.addIssue({ code: 'custom', path: ['models', idx, 'id'], message: 'モデルIDが連番を超えています' })
    }
  })
  if (new Set(p.models.map(m => m.id)).size !== p.models.length) {
    ctx.addIssue({ code: 'custom', path: ['models'], message: 'モデルIDが重複しています' })
  }

  p.logs.forEach((l, idx) => validateKitParts(l.kit, reg, ctx, ['logs', idx, 'kit']))
  p.builds.forEach((b, idx) => validateKitParts(b.kit, reg, ctx, ['builds', idx, 'kit']))
})

export type Profile = z.infer<typeof schema>
export type ModelRecord = Profile['models'][number]

export function freshProfile(): Profile {
  return {
    version: 2, body: 'hako', lineup: { hako: stock('hako'), mugi: stock('mugi'), tagane: stock('tagane'), tsubame: stock('tsubame') },
    stage: 0, games: 0, wins: 0, best: cup.map(() => 0),
    models: [], serial: 0, deployed: { hako: 0, mugi: 0, tagane: 0, tsubame: 0 }, logs: [],
    builds: [], customModules: { parts: [], synergies: [] },
    muted: false, music: 0.34, effects: 0.58, reduced: false, simple: false, tutorial: true, read: [],
  }
}

export function registryOf(p: Profile): ModuleRegistry {
  return createRegistry(p.customModules)
}

export function findCustomModuleUsage(p: Profile, partId: string): string[] {
  const refs: string[] = []
  const usesPart = (kit: Kit) => SLOT_IDS.some(s => kit.slots[s] === partId)
  for (const b of bodyIds) {
    if (usesPart(p.lineup[b])) refs.push(`整備中の機体 (${b})`)
  }
  for (const build of p.builds) {
    if (usesPart(build.kit)) refs.push(`保存ビルド「${build.name}」`)
  }
  for (const m of p.models) {
    if (usesPart(m.job.kit)) refs.push(`学習モデル M${String(m.id).padStart(2, '0')}`)
  }
  for (const log of p.logs) {
    if (usesPart(log.kit)) refs.push(`試合記録 (${log.kit.body})`)
  }
  return refs
}

export function decode(raw: string): Profile | null {
  if (raw.length > 2_400_000) return null
  try {
    const result = schema.safeParse(JSON.parse(raw))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
export function loadProfile() {
  const blank = freshProfile()
  blank.reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw === null) return { profile: blank, issue: '' }
    const data = decode(raw)
    if (data) return { profile: data, issue: '' }
    return { profile: blank, issue: '保存データを読み込めません。元の記録を残し、一時プレイに切り替えました。' }
  } catch {
    return { profile: blank, issue: '端末の保存領域を使えません。終了前に設定から記録を書き出せます。' }
  }
}

export function storeProfile(profile: Profile) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(profile))
    return true
  } catch {
    return false
  }
}

export function current(p: Profile) { return p.lineup[p.body] }
export function active(p: Profile, k: Kit = current(p)) {
  return p.models.find(m => m.id === p.deployed[k.body] && specKey(m.job.kit) === specKey(k))
}
export function recentLog(p: Profile) {
  return p.logs.find(l => specKey(l.kit) === specKey(current(p)))
}
export function recordStudy(p: Profile, job: StudyJob, result: StudyResult) {
  const previous = active(p, job.kit)?.id ?? 0
  const normalizedJob = { ...job, kit: cloneKit(job.kit) }
  const entry = modelSchema.parse({ id: p.serial + 1, previous, job: normalizedJob, result })
  p.serial++
  p.models.unshift(entry)
  if (p.models.length > ARCHIVE_SIZE) {
    for (let i = p.models.length - 1; i > 0; i--) {
      if (Object.values(p.deployed).includes(p.models[i].id)) continue
      p.models.splice(i, 1)
      break
    }
  }
  return entry
}
export function recordMatch(p: Profile, m: Match) {
  if (!m.done) return
  p.games++
  const { mode, seed, kit, rival, venue } = m.ticket
  if (mode !== 'duo' && m.winner === 0) p.wins++
  const corrections = m.incidents().map(({ obs, tick, cause, steer }) => ({ ...obs, tick, cause, steer }))
  p.logs = [{ kit: cloneKit(kit), corrections, manual: m.manual.slice(-160), seed, rival, venue },
    ...p.logs.filter(item => item.kit.body !== kit.body)].slice(0, 4)
  if (mode !== 'cup' || m.winner !== 0 || rival > p.stage) return
  p.stage = Math.max(p.stage, rival + 1)
  p.best[rival] = Math.max(p.best[rival], m.score[0] - m.score[1])
}
