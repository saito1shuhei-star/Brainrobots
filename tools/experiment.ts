import { stock } from '../src/engine/catalog'
import { defaultData, defaultTraining, study, type Score, type StudyJob } from '../src/engine/study'

// Reproduce the example in docs/research.md without a browser or a saved profile.
const print=(method:string,s:Score) => console.log(
  [method,s.success+'/'+s.n,s.time.toFixed(3),s.energy.toFixed(3),s.exits].join(','),
)
console.log('条件,獲得,平均時間_s,平均電力量_Wh,離脱回数')
for (const [title,search] of [['模倣のみ',undefined],['先着','time'],['省電力','power'],['静止','steady']] as const) {
  const job:StudyJob={
    kit:stock('hako'),set:{options:defaultData(),corrections:[],manual:[]},
    config:{...defaultTraining(),search},baseline:null,examSeed:53291,
  }
  const run=study(job)
  let step=run.next()
  while (!step.done) step=run.next()
  if (!search) print('標準制御',step.value.base.total)
  print(title,step.value.candidate.total)
}
