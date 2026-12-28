import { formatTime } from '../../../services/api'

export const SKINS = [
  'cover', 'video', 'stream', 'turntable', 'sleeve', 'picture', 'cd', 'discman', 'cassette', 'boombox',
  'reel', 'minidisc', 'hifi', 'pocket', 'polaroid', 'halo', 'deckblue', 'deckgreen',
] as const

export type SkinId = (typeof SKINS)[number]

export const DEFAULT_SKIN: SkinId = 'cover'

export function resolveSkin(id: string | null | undefined): SkinId {
  return SKINS.find((skin) => skin === id) ?? DEFAULT_SKIN
}

export function showsAmbient(skin: SkinId): boolean {
  return skin === 'cover' || skin === 'picture' || skin === 'halo'
}

export function tempoLabel(rate: number): string {
  const percent = Math.round((rate - 1) * 100)
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`
}

const SEGMENTS: Record<string, string> = {
  '0': '1111110',
  '1': '0110000',
  '2': '1101101',
  '3': '1111001',
  '4': '0110011',
  '5': '1011011',
  '6': '1011111',
  '7': '1110000',
  '8': '1111111',
  '9': '1111011',
  '-': '0000001'
}

export function segmentsOf(digit: string): boolean[] {
  return [...(SEGMENTS[digit] ?? '0000000')].map((bar) => bar === '1')
}

export function secondsAhead(buffered: number, position: number): number {
  return Math.max(0, buffered - position)
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

export function playedRatio(position: number, duration: number): number {
  return duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0
}

export function tonearmAngle(ratio: number, isPlaying: boolean): number {
  return isPlaying || ratio > 0 ? 15 + 21 * ratio : 0
}

export function discRpm(played: number): number {
  return (60 * 625) / (2 * Math.PI * tapeRadius(played, 25, 58))
}

export function tapeRadius(share: number, empty: number, full: number): number {
  return Math.sqrt(empty ** 2 + (full ** 2 - empty ** 2) * share)
}

export function angleAt(x: number, y: number, box: { left: number; top: number; width: number; height: number }): number {
  const degrees = (Math.atan2(x - box.left - box.width / 2, box.top + box.height / 2 - y) * 180) / Math.PI
  return (degrees + 360) % 360
}

export function turnBy(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180
}

export function ringValue(angle: number, last: number | null): number {
  const value = angle / 360
  if (last !== null && Math.abs(value - last) > 0.5) return last > 0.5 ? 1 : 0
  return value
}

export function clockText(position: number, duration: number, remaining: boolean): string {
  if (!remaining || !(duration > 0)) return formatTime(position)
  return `-${formatTime(Math.max(0, Math.floor(duration) - Math.floor(position)))}`
}
