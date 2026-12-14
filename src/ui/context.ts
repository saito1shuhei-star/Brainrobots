import type { Body, Venue } from '../engine/catalog'
import type { Mode, Ticket } from '../engine/match'
import type { Profile } from '../profile'
import type { Display } from '../art/display'
import type { Soundscape } from '../sound'

export type Page = 'home' | 'workshop' | 'lobby' | 'match' | 'study' | 'logbook'
export interface Lobby { mode: Mode; venue: Venue; rival: number; second: Body }
export interface App {
  root: HTMLElement
  dialog: HTMLDialogElement
  p: Profile
  lobby: Lobby
  view: Display
  audio: Soundscape
  ticket?: Ticket
  page: Page
  low: boolean
  go(page: Page): void
  save(): void
  notice(text: string): void
  dismiss(): void
  open(title: string, content: string, css?: string): void
  close(): void
}
export interface Screen {
  act?(name: string, button: HTMLElement): void
  tick?(dt: number, time: number): void
  key?(event: KeyboardEvent, down: boolean): void
  cancel?(): void
  leave?(): void
  pause?(): void
}

export function find<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const item = root.querySelector<T>(selector)
  if (!item) throw new Error('画面部品を開けません　' + selector)
  return item
}

export function download(name: string, contents: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
