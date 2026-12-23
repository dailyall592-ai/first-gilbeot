import type { Pt } from '../types'
import campus from '../../data/generated/campus.json'
const { lat, lon, KX, KY } = campus.origin
export const toLatLon = ([x, y]: Pt) => ({ lat: lat + y / KY, lon: lon + x / KX })
export const toLocal = (la: number, lo: number): Pt => [(lo - lon) * KX, (la - lat) * KY]
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** 북쪽 0°, 시계 방향 */
export const bearing = (a: Pt, b: Pt) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360
export const angDiff = (a: number, b: number) => ((b - a + 540) % 360) - 180
export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(h))
}
export function inside(p: Pt, poly: Pt[]) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c }
  return c
}
export function project(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)), q: Pt = [a[0] + t * dx, a[1] + t * dy]
  return { t, q, d: dist(p, q) }
}
export function centroid(poly: Pt[]): Pt {
  let a = 0, x = 0, y = 0
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c })
  return a ? [x / (3 * a), y / (3 * a)] : poly[0]
}
