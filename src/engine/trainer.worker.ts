import { study, type StudyJob } from './study'

self.onmessage = (e: MessageEvent<StudyJob>) => {
  try {
    const it = study(e.data)
    let step = it.next()
    while (!step.done) {
      self.postMessage({ progress: step.value })
      step = it.next()
    }
    self.postMessage({ result: step.value })
  } catch {
    self.postMessage({ failed: true })
  }
}
