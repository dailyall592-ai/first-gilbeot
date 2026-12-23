import type { FloorPlan, GEdge, Graph, Here, Pt, Route } from '../types'
import type { Fix, Locator, Reading } from './types'
import { act, get, notify, per, pos, T, useApp, where } from '../stores/app'
import { along, lv, OUT, snap, SPEED } from '../navigation/graph'
import { dist, project } from '../utils/geo'
import { beaconsOn, createLocator, progress, scan } from './engine'

/** 신호 간격(초), 벗어남 기준(m), 연속 횟수 */
const EVERY = .3, OFF = 6, BACK = 8, LOST = 5
/** 가상 보행자. 신호를 만들 때만 쓰고, 화면과 안내에는 절대 넘기지 않는다. */
interface Person { route: Route | null; d: number; shift: Pt; shiftFor: number; stray: { path: Pt[]; level: string; m: number; len: number } | null; at: Pt; level: string; z: number; b: string }
let loc: Locator | null = null, plans: FloorPlan[] | null = null, who: Person | null = null, here: Here | null = null
let route: Route | null = null, target = 0, best = 0, shown = -1, lost = 0, near = 0, idle = 0, silent = 0, acc = 0, want = false, outside = false

const clear = () => { loc = null; plans = null; who = null; here = null; route = null; target = best = lost = near = idle = silent = acc = 0; shown = -1; want = outside = false }
const patch = (p: Partial<{ fix: Fix | null; reroutes: number; straying: boolean }>) => useApp.setState(s => s.beacon ? { beacon: { ...s.beacon, ...p } } : {})
/** 이 층에서 비콘을 쓸 수 있는가. 가상 비콘은 학교 도면 위에서만 쓴다. */
const covered = (level: string) => { if (level === OUT || !beaconsOn(level).length) return false; const s = get(); return s.beacon?.source === 'device' || s.world.plans.some(p => lv(p.building, p.floor) === level && p.source === 'school') }
export const beaconHere = (s = get()) => !!s.beacon && covered(pos(s).level)

/** 경로 위 d 지점의 실제 자리. 계단·승강기에서는 층이 소수로 이어진다. */
function spot(r: Route, d: number) {
  const a = along(r, d), p = r.pts[a.seg - 1], q = r.pts[a.seg] ?? p, f = (l: string) => +l.split(':')[1]
  if (a.level === OUT) return { at: a.at, level: OUT, z: 0, b: '' }
  const t = q.cum > p.cum ? Math.max(0, Math.min(1, (d - p.cum) / (q.cum - p.cum))) : 1, z = p.level.split(':')[0] !== q.level.split(':')[0] ? f(a.level) : f(p.level) + (f(q.level) - f(p.level)) * t
  return { at: a.at, level: a.level, z, b: a.level.split(':')[0] }
}
const stand = (h: Here): Person => { const [b, f] = h.level.split(':'); return { route: null, d: 0, shift: [0, 0], shiftFor: 0, stray: null, at: h.at, level: h.level, z: h.level === OUT ? 0 : +f, b: h.level === OUT ? '' : b } }

function place() {
  const p = who!; if (p.stray) { const q = p.stray.path; let m = p.stray.m, i = 1; while (i < q.length - 1 && m > dist(q[i - 1], q[i])) m -= dist(q[i - 1], q[i++]); const a = q[i - 1], b = q[i], l = dist(a, b), t = l ? Math.min(1, m / l) : 1; p.at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return }
  if (!p.route) return
  const q = spot(p.route, p.d), k = p.shiftFor > 0 ? Math.max(0, 1 - p.d / p.shiftFor) : 0
  Object.assign(p, q, { at: [q.at[0] + p.shift[0] * k, q.at[1] + p.shift[1] * k] as Pt })
}
/** 경로가 새로 생기면 보행자는 서 있던 곳에서 이어 걷는다. 멀리 옮겨졌으면(QR 등) 그 자리로 옮긴다. */
function join(r: Route, d: number) {
  const q = spot(r, d), keep = who && who.level === q.level && dist(who.at, q.at) < 25 ? who.at : null
  who = { route: r, d, shift: keep ? [keep[0] - q.at[0], keep[1] - q.at[1]] : [0, 0], shiftFor: keep ? d + Math.max(3, dist(keep, q.at)) : 0, stray: null, ...q }
  if (!keep) loc?.reset()
  place()
}
/** 같은 층 복도를 따라, 남은 경로에서 충분히(10m 넘게) 멀어지는 가장 가까운 곳까지의 길. 없으면 null */
export function strayPath(g: Graph, r: Route, d: number, at: Pt, level: string): Pt[] | null {
  const ok = (e: GEdge) => e.kind === 'corridor' && !e.shaft, s = snap(g, at, level, ok); if (!s || s.d > 1.5) return null
  // 방금 지나온 길 옆도 벗어난 것이 아니므로 함께 피한다
  const rest = [...r.pts.filter(x => x.level === level && x.cum >= d - BACK - 2).map(x => x.at), s.q]
  const away = (x: Pt) => Math.min(dist(x, rest[0]), dist(x, s.q), ...rest.slice(1, -1).map((b, i) => project(x, rest[i], b).d))
  const seen = new Map<string, { c: number; p: Pt[] }>(), open = [s.e.a, s.e.b].map(id => ({ id, c: dist(s.q, g.nodes.get(id)!.at), p: [at, s.q, g.nodes.get(id)!.at] }))
  while (open.length) {
    open.sort((x, y) => y.c - x.c); const n = open.pop()!; if (seen.has(n.id) || n.c > 40) continue
    seen.set(n.id, n); const here = n.p[n.p.length - 1]
    if (away(here) >= BACK + 2) { // 너무 멀리 가지 않게 마지막 구간을 자른다
      const a = n.p[n.p.length - 2], l = dist(a, here); let t = 1; for (let k = 1; k <= 10; k++) { const x: Pt = [a[0] + (here[0] - a[0]) * k / 10, a[1] + (here[1] - a[1]) * k / 10]; if (away(x) >= Math.min(BACK + 6, away(here))) { t = k / 10; break } }
      return l ? [...n.p.slice(0, -1), [a[0] + (here[0] - a[0]) * t, a[1] + (here[1] - a[1]) * t]] : n.p
    }
    for (const e of g.adj.get(n.id)!) { if (!ok(e)) continue; const id = e.a === n.id ? e.b : e.a, m = g.nodes.get(id)!; if (m.level === level && !seen.has(id)) open.push({ id, c: n.c + e.len, p: [...n.p, m.at] }) }
  }
  return null
}
function tryStray() {
  const p = who; if (!p?.route || p.stray || Math.abs(p.z - Math.round(p.z)) > .01 || !covered(p.level)) return
  const path = strayPath(get().world.graph, p.route, p.d, p.at, p.level); if (!path) return
  p.stray = { path, level: p.level, m: 0, len: path.slice(1).reduce((n, b, i) => n + dist(path[i], b), 0) }; want = false; idle = 0
}

/** 신호로 찾은 자리에서 다시 안내. 목적지와 이동 상태는 그대로 둔다. */
function again(fix: Fix) {
  lost = near = idle = 0; want = false
  act.refix({ at: fix.at, level: fix.level, method: 'beacon', acc: fix.acc, label: '' })
  const s = get(); if (s.beacon) patch({ reroutes: s.beacon.reroutes + 1, straying: false })
  if (s.route) notify(T('bcAgain', { p: where(s.here) }), 'info', true)
}
/** 계단·승강기로 지나기만 하는 층인가. 층 사이에서는 신호가 약해 위치가 흔들리므로 벗어남을 더 오래 지켜본다 */
export const passing = (r: Route, level: string) => !r.pts.some((p, i) => i > 0 && p.level === level && r.pts[i - 1].level === level && p.cum - r.pts[i - 1].cum > .5)
/** 신호 한 묶음 → 위치 → 경로 위 진행. true면 안내 상태가 크게 바뀐 것(다시 안내, 도착) */
function hear(r: Reading[]): Fix | 'changed' | null {
  const s = get(); if (!loc || plans !== s.world.plans) { plans = s.world.plans; loc = createLocator(plans) }
  const fix = loc.feed(r); if (!fix) return null
  silent = 0; if (!s.trip || !s.route) return fix
  if (route !== s.route) attach(s.route, s.trip.d)
  const p = progress(s.route, fix, target), end = s.route.pts[s.route.pts.length - 1]
  target = Math.max(0, Math.min(s.route.length, p.d)); best = Math.max(best, target)
  lost = p.off > OFF || best - target > BACK ? lost + 1 : 0
  near = fix.level === end.level && s.route.length - target <= 2 && p.off <= OFF ? near + 1 : 0
  const still = idle > 4 && !who?.stray && fix.level === end.level && dist(fix.at, end.at) < 8
  if (near >= 3 || still) { patch({ fix, straying: false }); act.move(1e6); return 'changed' }
  // 걸음이 멈췄는데 도착도 벗어남도 정해지지 않으면 지금 자리에서 다시 안내해 막히지 않게 한다
  if (lost >= (passing(s.route, fix.level) ? LOST * 2 : LOST) || idle > (who?.stray ? 4 : 8)) { patch({ fix }); again(fix); return 'changed' }
  return fix
}
const attach = (r: Route, d: number) => { route = r; target = best = shown = d; lost = near = idle = 0 }

/** App의 50ms 타이머가 먼저 부른다. true면 이번 이동은 비콘이 맡았다는 뜻 */
export function beaconTick(dt: number): boolean {
  const s = get(); if (!s.beacon) { if (loc || who) clear(); return false }
  const dev = s.beacon.source === 'device', t = s.trip, r = s.route
  silent += dt
  if (!t || !r) {
    route = null; want = false; if (s.beacon.straying) patch({ straying: false })
    if (dev) { if (silent > 5 && s.beacon.fix) patch({ fix: null }); return false }
    // 안내 전: 사용자가 정한 현재 위치에 서 있는 것으로 본다
    if (here !== s.here) { here = s.here; who = stand(here); loc?.reset(); acc = EVERY }
    if (!covered(who!.level)) { if (s.beacon.fix) patch({ fix: null }); return false }
    acc += dt; if (acc >= EVERY) { acc = 0; const f = hear(scan({ at: who!.at, building: who!.b, z: who!.z })); if (f && f !== 'changed') patch({ fix: f }) }
    return false
  }
  here = null
  if (route !== r) { attach(r, t.d); if (!dev) join(r, t.d) }
  else if (Math.abs(t.d - shown) > .001) { // 사용자가 앞뒤로 옮김
    const m = t.d - shown; target = Math.max(0, Math.min(r.length, target + m)); best = target; shown = t.d; lost = near = idle = 0
    if (who && !dev) { who.stray = null; who.d = Math.max(0, Math.min(r.length, who.d + m)); place(); if (Math.abs(m) > 6) loc?.reset() }
  }
  const lvl = pos(s).level
  if (dev) {
    if (silent > 5 && s.beacon.fix) patch({ fix: null })
    if (lvl === OUT && !get().beacon?.fix) return false
    if (silent > 3) { const out = r.pts.find(p => p.level === OUT && p.cum >= t.d); if (out && out.cum - t.d < 4) { target = best = shown = out.cum; act.track(out.cum); return true } }
    return glide(t.d)
  }
  if (!covered(lvl)) { // 건물 밖은 원래 이동 방식
    outside = true; who!.d = t.d; who!.stray = null; place(); shown = t.d; target = best = t.d; idle = silent = 0; if (s.beacon.fix) { patch({ fix: null }); loc?.reset() }
    if (t.playing && t.d < r.length) { const m = (per(s).speed ?? SPEED[per(s).mode]) * t.rate * dt; shown = Math.min(r.length, t.d + m) }
    return false
  }
  if (outside) { outside = false; acc = 0; who!.d = target = best = shown = t.d; place() } // 방금 건물에 들어옴
  const v = per(s).speed ?? SPEED[per(s).mode]; let left = dt * (t.playing ? t.rate : 1), got: Fix | null = null
  while (left > 0) {
    const h = Math.min(left, EVERY - acc + 1e-6), p = who!; left -= h; acc += h
    if (t.playing) {
      if (want) tryStray()
      if (p.stray) { p.stray.m = Math.min(p.stray.len, p.stray.m + v * h); if (p.stray.m >= p.stray.len) idle += h }
      else { p.d = Math.min(r.length, p.d + v * h); if (p.d >= r.length - .01) idle += h }
      place()
      if (p.level === OUT) { patch({ fix: null, straying: false }); want = false; loc?.reset(); target = best = shown = p.d; act.track(p.d); if (p.d >= r.length - .3) act.move(1e6); return true }
    }
    if (acc < EVERY) continue
    acc = 0; const f = hear(scan({ at: p.at, building: p.b, z: p.z })); if (f === 'changed') return true; if (f) got = f
  }
  if (got) patch({ fix: got })
  if (silent > 8) { act.trip({ playing: false }); beaconApi.stop(); notify(T('bcLost'), 'warn', true); return true }
  if (t.playing && s.clock.virtual) useApp.setState({ clock: { virtual: true, min: s.clock.min + dt * t.rate / 60 } })
  return glide(t.d)
}
const glide = (d: number) => { const n = Math.abs(target - d) < .05 ? target : d + (target - d) * .22; shown = n; if (n !== d) act.track(n); return true }

export const beaconApi = {
  start() { clear(); useApp.setState({ beacon: { source: 'virtual', fix: null, reroutes: 0, straying: false } }) },
  stop() { clear(); useApp.setState({ beacon: null }) },
  /** 가상 보행자를 일부러 다른 쪽으로 걷게 한다. 지금 벗어날 수 없는 자리면 복도에 들어선 뒤 벗어난다. */
  stray() { const s = get(); if (s.beacon?.source !== 'virtual' || !s.trip) return notify(T('bcStrayNo'), 'warn'); want = true; patch({ straying: true }); if (!s.trip.playing) act.trip({ playing: true }) },
  /** 실제 앱이 들은 신호를 넣는 통로. 한 번이라도 들어오면 가상 보행자를 쓰지 않는다. */
  feed(r: Reading[]) {
    if (!Array.isArray(r)) return
    if (get().beacon?.source !== 'device') { clear(); useApp.setState({ beacon: { source: 'device', fix: null, reroutes: 0, straying: false } }) }
    const f = hear(r); if (!f || f === 'changed') return
    patch({ fix: f }); const s = get(); if (s.trip) return
    if (s.here.level !== f.level || dist(s.here.at, f.at) > 2.5) { const moved = s.here.level !== f.level; act.here({ at: f.at, level: f.level, method: 'beacon', acc: f.acc, label: '' }); if (moved) { const [b, n] = f.level.split(':'); useApp.setState(x => ({ sel: { b, f: +n, r: null }, fit: x.fit + 1 })) } }
  }
}
if (typeof window !== 'undefined') (window as unknown as { moduroBeacon: Pick<typeof beaconApi, 'feed' | 'stop'> }).moduroBeacon = beaconApi
