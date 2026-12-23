import raw from '../../data/generated/beacons.json'
import type { FloorPlan, Pt, Route } from '../types'
import type { Beacon, Fix, Locator, Reading, Walker } from './types'
import { lv, OUT } from '../navigation/graph'
import { dist, project } from '../utils/geo'

export const beacons = raw.beacons as unknown as Beacon[]
export const UUID = raw.uuid
const M = raw.signalModel, key = (major: number, minor: number) => `${major}-${minor}`
const byKey = new Map(beacons.map(b => [key(b.major, b.minor), b])), byLevel = new Map<string, Beacon[]>()
beacons.forEach(b => byLevel.set(b.level, [...(byLevel.get(b.level) ?? []), b]))
export const beaconsOn = (level: string): Beacon[] => byLevel.get(level) ?? []

/** 가상 신호. 거리 감쇠, 층 사이 감쇠, 잡음을 더한다 */
export function scan(w: Walker, rnd: () => number = Math.random): Reading[] {
  const out: Reading[] = []
  for (const b of beacons) {
    const dz = Math.abs(b.floor - w.z); if (b.building !== w.building || dz >= 1.7) continue
    const noise = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()) * M.noiseDb
    const rssi = Math.round(M.txPowerAt1m - 10 * M.pathLossExponent * Math.log10(Math.max(.5, dist(b.at, w.at))) - M.floorLossDb * dz + noise)
    if (rssi > M.minRssi) out.push({ uuid: UUID, major: b.major, minor: b.minor, rssi })
  }
  return out
}

const STEP = .5
const sample = (a: Pt, b: Pt): Pt[] => { const n = Math.max(1, Math.ceil(dist(a, b) / STEP)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n] as Pt) }
/** 사람이 있을 수 있는 자리: 복도 선과, 문·계단·승강기·출입구로 가는 짧은 가지 */
function walkable(p: FloorPlan): Pt[] {
  const segs = p.corridors.flatMap(c => c.slice(1).map((b, i) => [c[i], b] as [Pt, Pt])), out = segs.flatMap(([a, b]) => sample(a, b))
  if (!segs.length) return out
  const ends = [...p.rooms.flatMap(r => r.door ? [r.door] : []), ...p.verticals.map(v => v.at), ...beaconsOn(lv(p.building, p.floor)).filter(b => b.type === 'entrance').map(b => b.at)]
  for (const e of ends) out.push(...sample(e, segs.map(([a, b]) => project(e, a, b)).reduce((m, r) => r.d < m.d ? r : m).q))
  return out
}

/** 신호를 고르게 한 뒤 층을 정하고, 신호로 구한 거리와 가장 잘 맞는 자리를 찾는다 */
export function createLocator(plans: FloorPlan[]): Locator {
  // 비콘은 학교 도면에 맞춘 것이라, 보정 도구로 올린 다른 도면에는 쓰지 않는다
  const plan = new Map(plans.filter(p => p.source === 'school').map(p => [lv(p.building, p.floor), p])), cache = new Map<string, Pt[]>()
  const cands = (l: string) => { let c = cache.get(l); if (!c) cache.set(l, c = walkable(plan.get(l)!)); return c }
  const heard = new Map<string, { b: Beacon; v: number; miss: number }>()
  let level: string | null = null, want: string | null = null, wn = 0, at: Pt | null = null
  const reset = () => { heard.clear(); level = want = at = null; wn = 0 }
  return {
    reset,
    feed(rs) {
      const seen = new Set<string>()
      for (const r of rs) {
        if (r.uuid && r.uuid.toLowerCase() !== UUID || !Number.isFinite(r.rssi) || r.rssi >= 0) continue
        const k = key(r.major, r.minor), b = byKey.get(k); if (!b || !plan.has(b.level)) continue
        seen.add(k); const o = heard.get(k)
        if (o) { o.v = o.v * .6 + r.rssi * .4; o.miss = 0 } else heard.set(k, { b, v: r.rssi, miss: 0 })
      }
      for (const [k, o] of heard) if (!seen.has(k) && ++o.miss > 3) heard.delete(k)
      if (!heard.size) { reset(); return null }
      const by = new Map<string, { b: Beacon; v: number }[]>()
      for (const o of heard.values()) { const l = by.get(o.b.level); if (l) l.push(o); else by.set(o.b.level, [o]) }
      let best = '', score = -1
      for (const [l, a] of by) { a.sort((p, q) => q.v - p.v); const s = a.slice(0, 3).reduce((n, o) => n + 10 ** (o.v / 20), 0); if (s > score) { score = s; best = l } }
      if (level == null || !by.has(level)) { level = best; at = null; want = null; wn = 0 }
      else if (best !== level) { if (want === best) wn++; else { want = best; wn = 1 } if (wn >= 3) { level = best; at = null; want = null; wn = 0 } }
      else { want = null; wn = 0 }
      const top = by.get(level)!.slice(0, 5).map(o => ({ b: o.b, rssi: Math.round(o.v), d: 10 ** ((M.txPowerAt1m - o.v) / (10 * M.pathLossExponent)) }))
      let spot = top[0].b.at, err = Infinity
      for (const c of cands(level)) { let e = 0; for (const o of top) { const t = (dist(c, o.b.at) - o.d) / (o.d + 1); e += t * t } if (e < err) { err = e; spot = c } }
      at = at ? [at[0] + (spot[0] - at[0]) * .4, at[1] + (spot[1] - at[1]) * .4] : spot
      const w = top.reduce((n, o) => n + 1 / (o.d + 1), 0), miss = top.reduce((n, o) => n + Math.abs(dist(at!, o.b.at) - o.d) / (o.d + 1), 0) / w
      return { at, level, acc: Math.round(Math.max(1.5, Math.min(15, miss * 1.5)) * 10) / 10, count: heard.size, top }
    }
  }
}

/** 되돌아간 것으로 볼 최소 거리(m). 이보다 짧으면 신호의 떨림으로 본다 */
const BACK = 3
/** 추정 위치를 경로의 같은 층 구간에만 붙인다. 층이 경로에 없으면 off는 999 */
export function progress(route: Route, fix: Fix, prevD: number): { d: number; off: number } {
  const p = route.pts; let best: { d: number; off: number; c: number } | null = null
  const add = (d: number, off: number) => { const c = off + Math.abs(d - prevD) * .05; if (!best || c < best.c) best = { d, off, c } }
  p.forEach((b, i) => {
    if (b.level !== fix.level || b.level === OUT) return
    add(b.cum, dist(fix.at, b.at)) // 층을 지나기만 하는 계단·승강기 지점도 후보
    const a = p[i - 1]; if (a?.level === b.level) { const r = project(fix.at, a.at, b.at); add(a.cum + (b.cum - a.cum) * r.t, r.d) }
  })
  if (!best) return { d: prevD, off: 999 }
  const { d, off } = best as { d: number; off: number }
  return { d: d < prevD && prevD - d < BACK ? prevD : d, off }
}
