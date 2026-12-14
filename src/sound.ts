export type SoundScene = 'harbor' | 'lab' | 'match'
export type Cue =
  | 'tap' | 'back' | 'equip' | 'hello' | 'train' | 'ready' | 'count' | 'go'
  | 'boost' | 'jump' | 'bump' | 'point' | 'rival' | 'win' | 'lose' | 'draw' | 'deploy'

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const clamp = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0

// Each mode rings for a different time. Bake the struck strings and bars once,
// so a whole chord only costs one buffer source per note on the audio thread.
type Sample = { buffer: AudioBuffer, root: number }
type Mode = [multiple: number, strength: number, decay: number]

function sample(ctx: AudioContext, root: number, modes: Mode[]): Sample {
  const rate = 24000
  const buffer = ctx.createBuffer(1, 3 * rate, rate)
  const data = buffer.getChannelData(0)
  for (const [multiple, strength, decay] of modes) {
    const step = 2 * Math.PI * hz(root) * multiple / rate
    const loss = Math.exp(-1 / (rate * decay))
    // Damped sine recurrence keeps the initial gesture light on a phone.
    const a = 2 * loss * Math.cos(step)
    const b = loss * loss
    const end = Math.min(data.length, 7 * decay * rate)
    let prev = 0
    let value = strength * loss * Math.sin(step)
    for (let i = 1; i < end; i++) {
      data[i] += value
      const next = a * value - b * prev
      prev = value
      value = next
    }
  }
  return { buffer, root: hz(root) }
}

function instruments(ctx: AudioContext) {
  const noise = ctx.createBuffer(1, 16000, 24000)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return {
    noise,
    bass: sample(ctx, 40, [
      [1, .52, 1.5], [2, .32, .82], [3, .17, .42], [4.02, .065, .19], [6, .04, .08],
    ]),
    strings: sample(ctx, 62, [
      [1, .58, 1.1], [1.004, .11, .76], [2, .24, .5], [3.003, .13, .32],
      [4.01, -.085, .24], [5.02, .04, .14], [7.04, .06, .055], [10.1, .04, .018],
    ]),
    keys: sample(ctx, 71, [
      [1, .62, 1.55], [.997, .14, 1.15], [2.002, .14, .72], [3.015, .09, .4],
      [4.07, .055, .15], [5.12, .035, .1], [7.15, .038, .028],
    ]),
    bell: sample(ctx, 74, [
      [1, .73, 1.3], [2.01, .065, .14], [3.99, .16, .25], [9.12, .052, .04],
    ]),
    reed: ctx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, .16, .105, .035, .023])),
  }
}

type Bank = ReturnType<typeof instruments>

function gain(ctx: AudioContext, output: AudioNode) {
  const g = ctx.createGain()
  g.connect(output)
  return g
}

// Short stereo reflections. Keeping the return inside the music bus also
// silences the reverberation when the player turns just the music off.
function room(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  const rate = ctx.sampleRate
  const ir = ctx.createBuffer(2, Math.ceil(rate * .76), rate)
  for (let side = 0; side < 2; side++) {
    const wave = ir.getChannelData(side)
    const start = Math.floor(rate * .025)
    const decay = Math.exp(-6 / wave.length)
    let wet = .0055 * Math.sqrt(48000 / rate) * decay ** start
    let air = 0
    for (let i = start; i < wave.length; i++) {
      air = .68 * air + .32 * (Math.random() * 2 - 1)
      wave[i] = air * wet
      wet *= decay
    }
    wave[Math.floor(rate * (.043 + side * .016))] += .1
    wave[Math.floor(rate * (.128 - side * .029))] += .065
  }
  const reverb = ctx.createConvolver()
  reverb.normalize = false
  reverb.buffer = ir
  input.connect(reverb)
  reverb.connect(output)
}

class Track {
  private readonly volume: GainNode
  private readonly mix: GainNode
  private input: GainNode
  private readonly live = new Map<AudioScheduledSourceNode, number>()

  constructor(private readonly ctx: AudioContext, private readonly limit: number, ambience = false) {
    this.volume = gain(ctx, ctx.destination)
    this.volume.gain.value = 0
    this.mix = gain(ctx, this.volume)
    if (ambience) room(ctx, this.mix, this.volume)
    this.input = gain(ctx, this.mix)
  }

  setVolume(value: number) {
    this.volume.gain.setTargetAtTime(value, this.ctx.currentTime, .012)
  }

  duck() {
    const now = this.ctx.currentTime
    this.mix.gain.cancelScheduledValues(now)
    this.mix.gain.setTargetAtTime(.48, now, .04)
    this.mix.gain.setTargetAtTime(1, now + .95, .3)
  }

  clear(fade = 0) {
    const now = this.ctx.currentTime
    if (fade > 0 && this.live.size) {
      this.input.gain.setTargetAtTime(0, now, fade / 6)
      this.input = gain(this.ctx, this.mix)
    }
    // Fade sounding notes, but cancel the next scheduled beat outright.
    for (const [source, start] of this.live) source.stop(start > now ? now : now + fade)
    this.live.clear()
  }

  private start(source: AudioScheduledSourceNode, node: AudioNode, time: number,
    length: number, level: number, pan: number, attack: number, hold: number) {
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(level, time + attack)
    env.gain.exponentialRampToValueAtTime(level * .78, time + length * hold)
    env.gain.exponentialRampToValueAtTime(.00001, time + length)
    node.connect(env)
    if (pan && this.ctx.createStereoPanner) {
      const stereo = this.ctx.createStereoPanner()
      stereo.pan.value = pan
      env.connect(stereo)
      stereo.connect(this.input)
    } else {
      env.connect(this.input)
    }
    this.live.set(source, time)
    source.onended = () => this.live.delete(source)
    source.start(time)
    source.stop(time + length)
  }

  note(sound: Sample, time: number, midi: number, length: number, level: number, pan = 0) {
    if (this.live.size >= this.limit) return
    const source = this.ctx.createBufferSource()
    source.buffer = sound.buffer
    const speed = hz(midi) / sound.root
    source.playbackRate.value = speed
    this.start(source, source, time, Math.min(length, sound.buffer.duration / speed), level, pan, .004, .62)
  }

  tone(wave: OscillatorType | PeriodicWave, time: number, from: number, to: number,
    length: number, level: number, pan = 0, attack = .006, hold = .26) {
    if (this.live.size >= this.limit) return
    const source = this.ctx.createOscillator()
    if (typeof wave === 'string') source.type = wave as OscillatorType
    else source.setPeriodicWave(wave)
    source.frequency.setValueAtTime(from, time)
    source.frequency.exponentialRampToValueAtTime(to, time + Math.min(.12, length * .65))
    this.start(source, source, time, length, level, pan, attack, hold)
  }

  brush(noise: AudioBuffer, time: number, from: number, to: number,
    length: number, level: number, pan = 0) {
    if (this.live.size >= this.limit) return
    const source = this.ctx.createBufferSource()
    source.buffer = noise
    const swell = length > noise.duration
    if (swell) source.playbackRate.value = noise.duration / length
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.4
    filter.frequency.setValueAtTime(from, time)
    filter.frequency.exponentialRampToValueAtTime(to, time + length * .75)
    source.connect(filter)
    const attack = swell ? length * .24 : Math.min(.022, length * .08)
    this.start(source, filter, time, length, level, pan, attack, swell ? .42 : .17)
  }
}

// 「凪浦の上昇気流」. Bass + four close voices, followed by the melody in
// eighths. Zero leaves the previous note ringing. The A–D–E–F♯ call also
// comes back in the workshop and in the little victory fanfare.
type Bar = [chord: number[], melody: number[]]
const sail: Bar[] = [
  [[38, 54, 57, 62, 64], [69, 0, 74, 76, 78, 0, 76]],
  [[49, 52, 57, 61, 66], [73, 0, 71, 0, 69]],
  [[47, 54, 57, 62, 66], [0, 66, 69, 71, 0, 74, 0, 76]],
  [[43, 55, 59, 62, 66], [71, 0, 69, 0, 67]],
  [[42, 54, 57, 62, 64], [69, 0, 74, 76, 78, 0, 81]],
  [[40, 55, 59, 62, 66], [76, 0, 71, 0, 67, 0, 66]],
  [[45, 52, 55, 59, 62], [67, 0, 71, 74, 76, 0, 74]],
  [[45, 52, 55, 61, 64], [73, 0, 71, 0, 69]],
]
const tide: Bar[] = [
  [[43, 50, 55, 59, 64], [71, 0, 0, 74, 76, 0, 0, 74]],
  [[42, 52, 57, 61, 66], [73, 0, 69, 0, 66]],
  [[40, 55, 59, 62, 66], [67, 0, 71, 0, 74, 0, 69]],
  [[38, 54, 57, 62, 64], [66, 0, 0, 69, 74]],
  [[48, 55, 59, 62, 64], [67, 0, 72, 74, 76, 0, 79]],
  [[47, 55, 59, 62, 66], [78, 0, 0, 74, 71]],
  [[40, 55, 59, 62, 66], [0, 67, 69, 71, 0, 74, 0, 76]],
  [[45, 52, 55, 61, 64], [73, 0, 0, 0, 69]],
]
const flight: Bar[] = [
  [[47, 54, 57, 62, 66], [66, 0, 71, 73, 74, 0, 0, 76]],
  [[42, 52, 57, 61, 66], [78, 0, 0, 76, 73]],
  [[43, 55, 59, 62, 66], [0, 71, 69, 67, 74, 0, 76]],
  [[42, 54, 57, 62, 64], [78, 0, 76, 0, 74]],
  [[40, 55, 59, 62, 66], [71, 0, 0, 67, 64, 0, 0, 66]],
  [[47, 54, 57, 62, 66], [69, 0, 71, 0, 66]],
  [[43, 50, 55, 59, 64], [67, 0, 71, 0, 76, 0, 74]],
  [[45, 52, 55, 61, 64], [73, 0, 71, 0, 69, 0, 0, 64]],
]

const form = {
  harbor: { bpm: 88, swing: .09, parts: [sail, tide, sail, flight, tide, flight] },
  lab: { bpm: 68, swing: .025, parts: [tide, flight, sail, tide, sail, flight] },
  match: { bpm: 124, swing: .045, parts: [flight, sail, tide, flight, tide, sail] },
}
const picking = {
  harbor: [[0, 1, 2, 0, 4, 3, 0, 2], [1, 0, 3, 2, 0, 4, 0, 3], [0, 2, 4, 0, 1, 0, 3, 0]],
  lab: [[1, 0, 0, 3, 0, 0, 4, 0], [0, 0, 2, 0, 0, 4, 0, 0], [1, 0, 0, 0, 3, 0, 0, 0]],
  match: [[1, 0, 2, 4, 0, 3, 2, 0], [0, 1, 0, 3, 0, 4, 2, 3], [1, 0, 3, 4, 0, 2, 3, 0]],
}

function score(track: Track, bank: Bank, scene: SoundScene, step: number, time: number) {
  const { bpm, swing, parts } = form[scene]
  const unit = 30 / bpm
  const slot = step % 8
  const bar = Math.floor(step / 8)
  const section = Math.floor(bar / 8)
  const [chord, melody] = parts[section % parts.length][bar % 8]
  const lab = scene === 'lab'
  const match = scene === 'match'
  const open = (bar + section) % 8 < 6
  const t = time + (slot % 2) * swing * unit
  const touch = (.93 + .07 * Math.sin(step * 2.31) + .05 * Math.sin(bar * .65)) *
    (lab ? 1.62 : match ? 1.09 : 1.29)
  const pos = picking[scene][(bar + section) % 3][slot]
  if (slot === 0 || (match && (slot === 4 || (slot === 7 && bar % 2)))) {
    track.note(bank.bass, t, chord[0] + (slot === 7 ? 12 : 0),
      unit * (match ? 2.8 : 6.7), (lab ? .067 : .106) * touch)
  }
  if (pos) {
    track.note(lab ? bank.keys : bank.strings, t + .009 * touch, chord[pos],
      unit * (match ? 2 : 4.4), (lab ? .046 : .059) * touch, -.32 + pos * .052)
  }
  if (!match && slot === 0 && (lab || open)) {
    const pitch = hz(chord[3])
    track.tone(bank.reed, t, pitch * .995, pitch, unit * 7.9, lab ? .028 : .031, .28, .21, .64)
  }
  if (slot === 5 && !open) {
    track.note(bank.bell, t, chord[2] + 12, unit * 3.4, .037 * touch, .36)
  }

  const pitch = melody[slot]
  if (pitch && (open || !slot) && (!lab || slot % 2 === 0 || melody[slot - 1] === 0)) {
    let span = 1
    while (slot + span < 8 && !melody[slot + span]) span++
    const length = unit * (span + .8)
    const velocity = (slot % 2 ? .84 : 1) * touch
    if (!lab && section % 3 === 1 && open) {
      const f = hz(pitch - (match ? 0 : 12))
      track.tone(bank.reed, t, f * .986, f, length, .061 * velocity, .11, .036, .58)
    } else {
      const low = lab || section % 5 === 3
      track.note(match || section % 4 === 2 ? bank.bell : bank.keys, t, pitch - (low ? 12 : 0),
        length, (lab ? .064 : .092) * velocity, .1)
    }
  }
  if (match) {
    if (slot % 4 === 0) track.tone('sine', t, 133, 65, .22, .087, 0, .003, .18)
    if (slot % 4 === 2) {
      track.brush(bank.noise, t, 1650, 880, .17, .088, -.14)
      track.tone('triangle', t, 340, 205, .085, .032, -.14)
    }
    if (slot % 2 && (open || slot === 3)) track.brush(bank.noise, t, 5400, 2600, .112, .039 * touch, .28)
  } else if (!lab) {
    if (slot % 4 === 2 && section % 3 !== 2) track.brush(bank.noise, t, 2850, 1420, .19, .042 * touch, .28)
    // A breath of surf in the gap between phrases.
    if (slot === 0 && (bar + section) % 4 === 3) {
      track.brush(bank.noise, t, 1460, 530, unit * 6.6, .02, -.32)
    }
  }
}

function effect(track: Track, bank: Bank, cue: Cue, t: number) {
  const chime = (offset: number, midi: number, length: number, level = .118) =>
    track.note(bank.bell, t + offset, midi, length, level, .05)
  const motor = (offset: number, from: number, to: number, length: number, level = .064) =>
    track.tone('triangle', t + offset, from, to, length, level, -.06, .006, .45)
  const latch = (offset: number, pitch: number) => {
    track.brush(bank.noise, t + offset, 2440, 1120, .058, .12)
    track.tone('sine', t + offset, pitch, pitch * .64, .072, .095)
  }
  switch (cue) {
    case 'tap':
      latch(0, 820)
      chime(.012, 78, .105, .067)
      break
    case 'back':
      motor(0, 545, 328, .135)
      chime(.045, 66, .16, .079)
      break
    case 'equip':
      latch(0, 440)
      motor(.018, 180, 410, .135)
      latch(.106, 715)
      chime(.119, 76, .29)
      break
    case 'hello':
      motor(0, 360, 620, .15, .09)
      motor(.12, 520, 790, .194, .085)
      chime(.244, 74, .235, .082)
      break
    case 'train':
      latch(0, 514)
      for (const [i, pitch] of [69, 74, 76, 78].entries()) chime(.04 + i * .106, pitch, .34, .095)
      break
    case 'ready':
      motor(0, 147, 294, .31)
      chime(.05, 69, .38)
      chime(.225, 74, .42)
      break
    case 'count':
      latch(0, 492)
      chime(.006, 71, .238, .15)
      break
    case 'go':
      track.brush(bank.noise, t, 720, 3150, .34, .18)
      chime(0, 74, .55)
      chime(.052, 78, .524, .103)
      chime(.105, 81, .58, .098)
      break
    case 'boost':
      track.brush(bank.noise, t, 650, 2580, .39, .23, -.07)
      motor(0, 124, 367, .32, .084)
      break
    case 'jump':
      motor(0, 220, 587, .227, .096)
      track.brush(bank.noise, t, 1200, 3100, .185, .108)
      break
    case 'bump':
      track.tone('sine', t, 256, 102, .163, .134)
      track.brush(bank.noise, t, 1200, 620, .11, .16)
      motor(.032, 352, 226, .094, .045)
      break
    case 'point':
      chime(0, 74, .28, .155)
      chime(.082, 81, .415, .137)
      break
    case 'rival':
      track.note(bank.strings, t, 69, .22, .145, -.18)
      track.note(bank.strings, t + .085, 64, .285, .122, -.18)
      break
    case 'win':
      for (const [i, pitch] of [69, 74, 76, 78, 81, 86].entries()) {
        chime(i * .122, pitch, i === 5 ? .97 : .41, .112 - .006 * i)
      }
      track.note(bank.keys, t, 62, .55, .109, -.25)
      track.note(bank.keys, t + .608, 62, 1.13, .101, -.19)
      track.note(bank.strings, t + .615, 66, 1.07, .08, .22)
      break
    case 'lose':
      for (const [i, pitch] of [74, 71, 69, 66].entries()) {
        track.note(bank.keys, t + i * .158, pitch, i === 3 ? .88 : .39, .103)
      }
      track.note(bank.strings, t + .47, 59, 1.06, .084, -.18)
      break
    case 'draw':
      chime(0, 69, .31)
      chime(.153, 71, .34)
      chime(.34, 69, .68)
      track.note(bank.keys, t + .34, 62, .8, .094, -.14)
      break
    case 'deploy':
      latch(0, 368)
      motor(.025, 142, 337, .31, .077)
      track.brush(bank.noise, t + .03, 820, 1840, .265, .162)
      latch(.225, 532)
      chime(.248, 69, .27)
      chime(.328, 74, .327)
      break
  }
}

function studio(ctx: AudioContext) {
  return { ctx, bank: instruments(ctx), music: new Track(ctx, 24, true), fx: new Track(ctx, 20) }
}

export class Soundscape {
  private audio?: ReturnType<typeof studio>
  private scene: SoundScene = 'harbor'
  private music = .55
  private effects = .7
  private readonly last = new Map<Cue, number>()
  private readonly steps: Record<SoundScene, number> = { harbor: 0, lab: 0, match: 0 }
  private next = 0
  private timer?: number
  private idleTimer?: number
  private away = false
  private disposed = false

  unlock(): void {
    if (this.disposed || typeof window === 'undefined') return
    let ctx: AudioContext | undefined
    try {
      if (!this.audio) {
        const Context = window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Context) return
        ctx = new Context()
        if (ctx.state === 'suspended') {
          // Some versions of iOS require a source started during the gesture.
          const primer = ctx.createBufferSource()
          primer.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
          primer.connect(ctx.destination)
          primer.start()
        }
        this.audio = studio(ctx)
        ctx.onstatechange = this.onState
        document.addEventListener('visibilitychange', this.sync)
        window.addEventListener('pagehide', this.onHide)
        window.addEventListener('pageshow', this.onShow)
        window.addEventListener('focus', this.sync)
        this.setVolume(this.music, this.effects)
        return
      }
      this.sync()
    } catch {
      // Web Audio may be unavailable in an embedded browser or in a private tab.
      if (ctx && !this.audio) void ctx.close().catch(() => {})
      this.dispose()
    }
  }

  setScene(scene: SoundScene): void {
    if (this.disposed || this.scene === scene) return
    // Continue from the next bar when returning to this part of town.
    this.steps[this.scene] = Math.ceil(this.steps[this.scene] / 8) * 8
    this.scene = scene
    this.stopClock()
    if (!this.audio) return
    this.audio.music.clear(.25)
    this.next = this.audio.ctx.currentTime + .085
    this.schedule()
  }

  setVolume(music: number, effects: number): void {
    if (this.disposed) return
    this.music = clamp(music)
    this.effects = clamp(effects)
    if (!this.audio) return
    this.audio.music.setVolume(this.music)
    this.audio.fx.setVolume(this.effects)
    if (!this.music) {
      this.stopClock()
      this.audio.music.clear(.07)
    }
    if (!this.effects) this.audio.fx.clear(.07)
    this.sync()
  }

  play(cue: Cue): void {
    if (!this.audio || !this.effects || this.away || document.hidden) return
    const { ctx, bank, music, fx } = this.audio
    const now = ctx.currentTime
    const gap = cue === 'bump' || cue === 'boost' ? .12 : .05
    if (now - (this.last.get(cue) ?? -1) < gap) return
    this.last.set(cue, now)
    if (cue === 'win' || cue === 'lose' || cue === 'draw') {
      fx.clear(.06)
      music.duck()
    }
    effect(fx, bank, cue, now + .005)
  }

  dispose(): void {
    this.disposed = true
    this.stopClock()
    if (this.idleTimer !== undefined) window.clearTimeout(this.idleTimer)
    if (!this.audio) return
    document.removeEventListener('visibilitychange', this.sync)
    window.removeEventListener('pagehide', this.onHide)
    window.removeEventListener('pageshow', this.onShow)
    window.removeEventListener('focus', this.sync)
    const { ctx, music, fx } = this.audio
    this.audio = undefined
    ctx.onstatechange = null
    music.clear()
    fx.clear()
    void ctx.close().catch(() => {})
  }

  private readonly onHide = () => { this.away = true; this.sync() }
  private readonly onShow = () => { this.away = false; this.sync() }
  private readonly onState = () => {
    const state: string | undefined = this.audio?.ctx.state
    if (state !== 'running') this.stopClock()
    if (state === 'running' || state === 'interrupted') this.sync()
  }

  private readonly suspend = () => {
    this.idleTimer = undefined
    const ctx = this.audio?.ctx
    if (ctx?.state !== 'running') return
    void ctx.suspend().then(() => {
      // A quick hide/show can happen before suspend() settles.
      if (this.audio && !this.away && !document.hidden && (this.music || this.effects)) this.sync()
    }).catch(() => {})
  }

  private readonly sync = () => {
    if (!this.audio) return
    const { ctx, fx } = this.audio
    if (this.idleTimer !== undefined) window.clearTimeout(this.idleTimer)
    this.idleTimer = undefined
    if (this.away || document.hidden) {
      this.stopClock()
      fx.clear()
      this.suspend()
      return
    }
    if (!this.music && !this.effects) {
      this.stopClock()
      // Let both click-free fades finish before freezing the audio clock.
      if (ctx.state === 'running') this.idleTimer = window.setTimeout(this.suspend, 100)
      return
    }
    // Keep resume in the original gesture call stack for mobile Safari.
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    this.schedule()
  }

  private stopClock() {
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = undefined
  }

  // Schedule in audio time, with a small look-ahead for dropped animation
  // frames. A late callback resumes the phrase instead of replaying a backlog.
  private readonly schedule = () => {
    if (!this.audio || this.timer !== undefined || !this.music || this.away || document.hidden) return
    const { ctx, music, bank } = this.audio
    if (ctx.state !== 'running') return
    const now = ctx.currentTime
    if (this.next < now + .005) this.next = now + .022
    while (this.next < now + .31) {
      score(music, bank, this.scene, this.steps[this.scene]++, this.next)
      this.next += 30 / form[this.scene].bpm
    }
    this.timer = window.setTimeout(() => {
      this.timer = undefined
      this.schedule()
    }, (this.next - now - .21) * 1000)
  }
}
