import type { FloorPlan, Graph, GEdge, GNode, Here, Incidents, Leg, Join, Mode, Pt, Route, Step, Building } from '../types'
import { angDiff, bearing, dist, project } from '../utils/geo'

export const OUT = 'out'
export const lv = (b: string, f: number) => `${b}:${f}`
export const SPEED: Record<Mode, number> = { walk: 1.2, fast: 1.5, wheel: 0.9, crutch: 0.7, nostairs: 1.0 }
export const noStairs = (m: Mode) => m === 'wheel' || m === 'nostairs' || m === 'crutch'
export const NO_INCIDENT: Incidents = { elevA: false, elevB: false, elevWait: 30, crowd: false, closedEdges: [], ice: false, ramp: false, roomChange: false, queueUp: false }
const FLOOR_M = 4

export interface RawGraph { nodes: Record<string, number[]>; edges: { id: string; a: string; b: string; kind: string; status: string; wheelchair: string }[] }

/** 야외 보행 그래프와 층별 도면을 하나의 그래프로 묶는다. 방 안을 지나는 구간은 만들지 않는다. */
export function buildGraph(raw: RawGraph, buildings: Building[], plans: FloorPlan[], joins: Join[] = []): Graph {
  const nodes = new Map<string, GNode>(), adj = new Map<string, GEdge[]>(), edges: GEdge[] = []
  const node = (id: string, at: Pt, level: string) => { if (!nodes.has(id)) { nodes.set(id, { id, at, level }); adj.set(id, []) } return id }
  const link = (e: Omit<GEdge, 'len'> & { len?: number }) => { const g = { ...e, len: e.len ?? dist(nodes.get(e.a)!.at, nodes.get(e.b)!.at) }; edges.push(g); adj.get(g.a)!.push(g); adj.get(g.b)!.push(g) }
  for (const [id, p] of Object.entries(raw.nodes)) node(id, p as Pt, OUT)
  for (const e of raw.edges) if (nodes.has(e.a) && nodes.has(e.b)) link(e as GEdge)
  const shafts = new Map<string, { f: number; id: string; type: string; status: GEdge['status'] }[]>()
  for (const p of plans) {
    const L = lv(p.building, p.floor), segs = p.corridors.flatMap((c, ci) => c.slice(1).map((b, i) => ({ a: c[i], b, thru: p.thru?.[ci], key: `${ci}.${i}`, on: [] as { t: number; id: string }[] })))
    const attach = (id: string, at: Pt, kind: string, shaft?: string) => {
      let best: { s: typeof segs[0]; t: number; q: Pt; d: number } | null = null
      for (const s of segs) { const r = project(at, s.a, s.b); if (!best || r.d < best.d) best = { s, ...r } }
      if (!best) return
      node(id, at, L); const c = node(`${id}~c`, best.q, L); best.s.on.push({ t: best.t, id: c })
      link({ id: `${id}~`, a: id, b: c, kind, status: p.status, wheelchair: 'unknown', shaft })
    }
    segs.forEach(s => { for (const [q, t] of [[s.a, 0], [s.b, 1]] as [Pt, number][]) s.on.push({ t, id: node(`${L}@${q[0].toFixed(1)},${q[1].toFixed(1)}`, q, L) }) })
    p.rooms.forEach(r => r.door && attach(`${L}/r:${r.id}`, r.door, 'door'))
    p.verticals.forEach(v => { attach(`${L}/v:${v.id}`, v.at, v.type); const k = `${p.building}/${v.id}`; shafts.set(k, [...(shafts.get(k) ?? []), { f: p.floor, id: `${L}/v:${v.id}`, type: v.type, status: p.status }]) })
    if (p.floor === 1) buildings.find(b => b.id === p.building)?.entrances.forEach(e => {
      if (!nodes.has(e.id)) return
      const id = `${L}/in:${e.id}`; attach(id, e.door ?? e.at, 'corridor')
      if (nodes.has(id)) link({ id: `door:${e.id}`, a: e.id, b: id, kind: 'entrance', status: p.status, wheelchair: 'unknown', len: e.door ? Math.max(1, dist(e.at, e.door)) : 1 })
    })
    joins.forEach(j => { if (j.a === L) attach(`${L}/j:${j.id}`, j.pa, 'corridor'); if (j.b === L) attach(`${L}/j:${j.id}`, j.pb, 'corridor') })
    segs.forEach(s => { s.on.sort((x, y) => x.t - y.t); s.on.forEach((n, i) => { const m = s.on[i + 1]; if (m && m.id !== n.id) link({ id: `${L}#${s.key}.${i}`, a: n.id, b: m.id, kind: 'corridor', status: p.status, wheelchair: 'unknown', ...(s.thru ? { thru: s.thru } : {}) }) }) })
  }
  for (const [k, l] of shafts) { l.sort((a, b) => a.f - b.f); l.forEach((n, i) => { const m = l[i + 1]; if (m && nodes.has(n.id) && nodes.has(m.id)) link({ id: `${k}:${n.f}-${m.f}`, a: n.id, b: m.id, kind: n.type, status: n.status, wheelchair: n.type === 'elevator' ? 'unknown' : 'no', shaft: k, len: (m.f - n.f) * FLOOR_M }) }) }
  // 확인된 건물 사이 통로
  for (const j of joins) { const a = `${j.a}/j:${j.id}`, b = `${j.b}/j:${j.id}`; if (nodes.has(a) && nodes.has(b)) link({ id: `join:${j.id}`, a, b, kind: 'join', status: j.status, wheelchair: j.wheelchair, len: Math.max(1, dist(j.pa, j.pb)) }) }
  return { nodes, adj, edges }
}

export interface Opt { mode: Mode; speed?: number; inc: Incidents; avoidStairs?: boolean }
export function usable(e: GEdge, o: Opt) {
  if (e.status === 'unknown') return false
  if (o.inc.closedEdges.includes(e.id)) return false
  if ((noStairs(o.mode) || o.avoidStairs) && (e.kind === 'stair' || e.wheelchair === 'no')) return false
  if (e.shaft?.endsWith('elev-A') && o.inc.elevA) return false
  if (e.shaft?.endsWith('elev-B') && o.inc.elevB) return false
  if (e.kind === 'elevator' && !e.shaft && ((e.a.includes('v:elev-A') && o.inc.elevA) || (e.a.includes('v:elev-B') && o.inc.elevB))) return false
  return true
}
/** 구간 통과 시간(초). 승강기 대기는 탈 때 한 번만 더한다. */
export function cost(e: GEdge, o: Opt, prev?: GEdge) {
  const v = o.speed ?? SPEED[o.mode]
  if (e.kind === 'elevator' && e.shaft) return e.len / 1 + (prev?.shaft === e.shaft ? 0 : o.inc.elevWait + 8)
  if (e.kind === 'stair' && e.shaft) return e.len * 2 / (v * 0.6)
  let t = e.len / v
  if (e.thru) t *= 2.5 // 남의 방을 지나는 길은 다른 길이 없을 때만
  if (o.inc.crowd && e.kind === 'corridor') t *= 1.6
  if (o.inc.ice && (e.kind === 'road' || e.kind === 'path')) t *= 1.4
  return t
}

/** 현재 위치를 같은 층에서 가장 가까운 통로에 붙인다. */
export function snap(g: Graph, at: Pt, level: string, ok: (e: GEdge) => boolean = () => true) {
  let best: { e: GEdge; q: Pt; d: number } | null = null
  for (const e of g.edges) {
    const a = g.nodes.get(e.a)!, b = g.nodes.get(e.b)!
    if (a.level !== level || b.level !== level || !ok(e)) continue
    const r = project(at, a.at, b.at); if (!best || r.d < best.d) best = { e, q: r.q, d: r.d }
  }
  return best
}

/** A*. 상태에 직전 구간을 함께 두어 승강기 대기를 정확히 한 번 계산한다. */
export function findRoute(g: Graph, from: { at: Pt; level: string }, goals: string[], o: Opt): Route | null {
  const s = snap(g, from.at, from.level, e => usable(e, o)); if (!s || !goals.length) return null
  const goalSet = new Set(goals.filter(x => g.nodes.has(x))); if (!goalSet.size) return null
  // 출발·도착 건물이 아닌 건물은 통과하지 않는다. 현장 확인(verified)된 실내 통로만 예외
  const own = new Set([from.level, ...[...goalSet].map(i => g.nodes.get(i)!.level)].map(l => l.split(':')[0]))
  // 확인된 통로로 바로 이어진 옆 건물은 그 층만 지나갈 수 있다(예: 3호관 1층 입구 → 2호관 3층). 옆 건물의 계단이나 다른 층은 쓰지 않는다
  const next = new Set(g.edges.filter(e => e.kind === 'join' && e.status === 'verified').flatMap(e => { const [a, b] = [e.a, e.b].map(x => g.nodes.get(x)!.level), A = own.has(a.split(':')[0]), B = own.has(b.split(':')[0]); return [...(A && !B ? [b] : []), ...(B && !A ? [a] : [])] }))
  const vmax = Math.max(o.speed ?? SPEED[o.mode], 1), gp = [...goalSet].map(i => g.nodes.get(i)!.at), h = (p: Pt) => Math.min(...gp.map(q => dist(p, q))) / vmax
  type S = { id: string; e?: GEdge; c: number; f: number; p?: S; at: Pt }
  const open: S[] = [], done = new Map<string, number>()
  const startAt = s.d < 60 ? s.q : from.at
  const starts: S = { id: '*', c: 0, f: 0, at: startAt }
  for (const id of [s.e.a, s.e.b]) { const n = g.nodes.get(id)!, part = { ...s.e, len: dist(startAt, n.at) }, c = cost(part, o); open.push({ id, e: part, c, f: c + h(n.at), p: starts, at: n.at }) }
  while (open.length) {
    let k = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[k].f) k = i
    const cur = open.splice(k, 1)[0], key = `${cur.id}|${cur.e?.shaft ?? ''}`
    if (goalSet.has(cur.id)) return assemble(g, cur, starts, o)
    if ((done.get(key) ?? 1e9) <= cur.c) continue
    done.set(key, cur.c)
    for (const e of g.adj.get(cur.id)!) { if (!usable(e, o)) continue; const to = e.a === cur.id ? e.b : e.a, n = g.nodes.get(to)!; if (n.level !== OUT && (e.status !== 'verified' || e.kind === 'join') && !own.has(n.level.split(':')[0]) && (e.shaft || !next.has(n.level))) continue; const c = cur.c + cost(e, o, cur.e); open.push({ id: to, e, c, f: c + h(n.at), p: cur, at: n.at }) }
  }
  return null
  function assemble(g: Graph, end: S, st: S, o: Opt): Route {
    const chain: S[] = []; for (let c: S | undefined = end; c; c = c.p) chain.unshift(c)
    const pts: Leg[] = [{ at: st.at, level: from.level, cum: 0, kind: 'start', status: 'estimated' }]; let cum = 0, wait = 0, prev: GEdge | undefined
    const el = new Set<string>(); let stairs = 0, unk = 0, demo = false
    for (const c of chain.slice(1)) {
      const e = c.e!; cum += e.len; const n = g.nodes.get(c.id)!
      if (e.shaft && e.kind === 'elevator') { if (prev?.shaft !== e.shaft) wait += o.inc.elevWait; el.add(e.shaft.split('elev-')[1] ?? '') }
      if (e.shaft && e.kind === 'stair') stairs++
      if (e.wheelchair === 'unknown') unk += e.len
      if (e.status === 'demo') demo = true
      pts.push({ at: n.at, level: n.level, cum, kind: e.shaft ? e.kind : e.kind === 'entrance' || e.kind === 'join' ? e.kind : 'walk', status: e.status }); prev = e
    }
    return { pts, length: cum, seconds: end.c, wait, stairs, elevators: [...el], unknownAccess: unk, demo, edges: chain.slice(1).map(c => c.e!.id), thru: [...new Set(chain.slice(1).flatMap(c => c.e!.thru && !goals.some(x => x.endsWith('/r:' + c.e!.thru)) ? [c.e!.thru] : []))], steps: makeSteps(pts) }
  }
}

export function makeSteps(pts: Leg[]): Step[] {
  const s: Step[] = []; let last = 0
  const push = (x: Omit<Step, 'dist'>) => { s.push({ ...x, dist: 0 }) }
  push({ type: 'straight', at: 0 })
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], q = pts[i - 1]
    if (p.kind === 'elevator' || p.kind === 'stair') { const prev = s[s.length - 1], f = +p.level.split(':')[1]; if (prev.type === p.kind && prev.at >= last) prev.floor = f; else push({ type: p.kind, at: q.cum, floor: f }); last = prev.at; continue }
    if (p.kind === 'join') { const [b, f] = p.level.split(':'); push({ type: 'join', at: q.cum, floor: +f, name: b }); push({ type: 'straight', at: p.cum }); continue }
    if (p.kind === 'entrance') { push({ type: p.level === OUT ? 'exit' : 'enter', at: q.cum }); continue }
    const n = pts[i + 1]
    if (n && n.kind === 'walk' && n.level === p.level && dist(q.at, p.at) > .4 && dist(p.at, n.at) > .4) {
      const d = angDiff(bearing(q.at, p.at), bearing(p.at, n.at))
      if (Math.abs(d) > 35) push({ type: d > 0 ? 'right' : 'left', at: p.cum })
    }
  }
  const end = pts[pts.length - 1].cum
  push({ type: 'arrive', at: end })
  s.forEach((x, i) => { x.dist = (s[i + 1]?.at ?? end) - x.at })
  return s
}
export function along(r: Route, d: number) {
  const p = r.pts; let i = 1; while (i < p.length - 1 && p[i].cum < d) i++
  const a = p[i - 1], b = p[i] ?? a, t = b.cum > a.cum ? Math.max(0, Math.min(1, (d - a.cum) / (b.cum - a.cum))) : 1
  const at: Pt = [a.at[0] + (b.at[0] - a.at[0]) * t, a.at[1] + (b.at[1] - a.at[1]) * t]
  let k = i; while (k < p.length - 1 && dist(p[k - 1].at, p[k].at) < .4) k++
  return { at, level: t > .5 ? b.level : a.level, heading: dist(p[k - 1].at, p[k].at) > .1 ? bearing(p[k - 1].at, p[k].at) : 0, seg: i }
}
export const nextStep = (r: Route, d: number) => r.steps.find(s => s.at > d + .5) ?? r.steps[r.steps.length - 1]
export type { Here }
