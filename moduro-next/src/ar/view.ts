import type { Pt } from '../types'
/** AR 화면과 가상 배경이 함께 쓰는 카메라 상태. 둘의 원근이 정확히 겹친다. */
export const arView = { fov: 62, height: 1.6, pitch: .16, cur: { at: [0, 0] as Pt, heading: 0 } }
export function toScreen(p: Pt, up: number, w: number, h: number): [number, number, number] | null {
  const { at, heading } = arView.cur, a = heading * Math.PI / 180, dx = p[0] - at[0], dy = p[1] - at[1], f = dx * Math.sin(a) + dy * Math.cos(a), r = dx * Math.cos(a) - dy * Math.sin(a), u = up - arView.height, c = Math.cos(arView.pitch), s = Math.sin(arView.pitch), z = f * c - u * s, y = f * s + u * c
  if (z < .5) return null; const k = h / 2 / Math.tan(arView.fov * Math.PI / 360); return [w / 2 + r / z * k, h / 2 - y / z * k, z]
}
