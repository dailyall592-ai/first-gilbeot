import { describe, expect, it } from 'vitest'
import raw from '../data/generated/beacons.json'
import { beacons, beaconsOn, createLocator, progress, scan, UUID } from '../src/beacon/engine'
import type { Fix } from '../src/beacon/types'
import { along, findRoute, NO_INCIDENT } from '../src/navigation/graph'
import { passing, strayPath } from '../src/beacon/runtime'
import { EMPTY, goalNodes, makeWorld } from '../src/services/data'
import type { FloorPlan, Mode, Pt, Route } from '../src/types'
import { dist, inside, project } from '../src/utils/geo'

const seeded = (a: number) => () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const W = makeWorld(EMPTY, true), quant = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)]
const route = (id: string, mode: Mode) => { const n = W.graph.nodes.get('gate')!; return findRoute(W.graph, n, goalNodes(W, id).nodes, { mode, inc: NO_INCIDENT })! }
/** 경로를 실제로 걷는 사람. 엔진에는 신호만 넘긴다 */
const walker = (r: Route, d: number) => {
  const a = along(r, d), p = r.pts[a.seg - 1], q = r.pts[a.seg], f = (l: string) => l === 'out' ? 1 : +l.split(':')[1], t = q.cum > p.cum ? (d - p.cum) / (q.cum - p.cum) : 1
  return { at: a.at, building: (q.level === 'out' ? p.level : q.level).split(':')[0], z: f(p.level) + (f(q.level) - f(p.level)) * Math.max(0, Math.min(1, t)) }
}
function follow(r: Route, seed: number) {
  const rnd = seeded(seed), loc = createLocator(W.plans), start = r.pts.find(p => p.level !== 'out')!.cum
  let real = start, d = start, maxOff = 0, back = 0, run = 0, maxRun = 0, fix: Fix | null = null; const err: number[] = [], lag: number[] = []
  for (let k = 0; k < 4000; k++) {
    fix = loc.feed(scan(walker(r, real), rnd))!; const n = progress(r, fix, d)
    if (n.d < d) back++; d = n.d; if (passing(r, fix.level)) { run = n.off > 6 ? run + 1 : 0; maxRun = Math.max(maxRun, run) } else { run = 0; maxOff = Math.max(maxOff, n.off) } lag.push(Math.abs(d - real))
    const w = walker(r, real); if (fix.level === `${w.building}:${w.z}`) err.push(dist(fix.at, w.at))
    if (real >= r.length && r.length - d < 2.5) return { ok: true, fix, d, maxOff, maxRun, back, err, lag }
    real = Math.min(r.length, real + .36)
  }
  return { ok: false, fix: fix!, d, maxOff, maxRun, back, err, lag }
}

describe('비콘 데이터', () => {
  it('가상으로 표시되고 번호가 겹치지 않는다', () => {
    expect(raw.virtual).toBe(true); expect(raw.count).toBe(beacons.length); expect(raw.note).toContain('가상')
    expect(new Set(beacons.map(b => `${b.major}-${b.minor}`)).size).toBe(beacons.length)
  })
  it('번호 규칙과 층이 맞고 그 층의 도면 위에 있다', () => {
    for (const b of beacons) {
      const B = W.buildings.find(x => x.id === b.building)!; expect(b.major).toBe((B.no ?? 13) * 100 + (b.floor < 0 ? 90 - b.floor : b.floor)); expect(b.level).toBe(`${b.building}:${b.floor}`)
      // 학교 도면은 위성영상 외곽선보다 큰 층이 있어(연결 통로, 별관) 그 층의 도면에 붙어 있는지 본다
      const p = W.plans.find(x => `${x.building}:${x.floor}` === b.level)!, edge = (l: Pt[]) => inside(b.at, l) ? 0 : Math.min(...l.map((q, i) => project(b.at, q, l[(i + 1) % l.length]).d))
      expect(Math.min(...[...p.rooms.map(r => r.poly), ...(p.blocks ?? []), ...p.verticals.flatMap(v => v.poly ? [v.poly] : [])].map(edge), ...p.corridors.flatMap(c => c.slice(1).map((q, i) => project(b.at, c[i], q).d))), b.id).toBeLessThan(6)
    }
    for (const p of W.plans) expect(beaconsOn(`${p.building}:${p.floor}`).length, `${p.building}:${p.floor}`).toBeGreaterThanOrEqual(4) // 위치 계산에는 3개가 필요
  })
})
describe('위치 계산', () => {
  it('층을 맞히고 오차가 작다', () => {
    const rnd = seeded(7), err: number[] = []; let wrong = 0, n = 0
    for (const p of W.plans) for (let k = 0; k < 12; k++) {
      const segs = p.corridors.flatMap(c => c.slice(1).map((q, i) => [c[i], q] as [Pt, Pt])), [a, b] = segs[Math.floor(rnd() * segs.length)], t = rnd(), at: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], loc = createLocator(W.plans); let f: Fix | null = null
      for (let i = 0; i < 12; i++) f = loc.feed(scan({ at, building: p.building, z: p.floor }, rnd))
      n++; if (f!.level !== `${p.building}:${p.floor}`) wrong++; else err.push(dist(f!.at, at))
    }
    console.log(`층 틀림 ${wrong}/${n} · 오차 가운데값 ${quant(err, .5).toFixed(2)}m · 90% ${quant(err, .9).toFixed(2)}m`)
    expect(wrong / n).toBeLessThan(.03); expect(quant(err, .5)).toBeLessThan(2); expect(quant(err, .9)).toBeLessThan(4)
  })
  it('다른 UUID, 모르는 번호, 잘못된 세기는 무시한다', () => {
    const loc = createLocator(W.plans), b = beacons[0], bad = [{ uuid: 'ffffffff-0000-4000-8000-000000000001', major: b.major, minor: b.minor, rssi: -50 }, { major: 9999, minor: 1, rssi: -50 }, { major: b.major, minor: b.minor, rssi: NaN }, { major: b.major, minor: b.minor, rssi: 127 }]
    expect(loc.feed(bad)).toBeNull(); expect(loc.feed([])).toBeNull()
    expect(loc.feed([...bad, { uuid: UUID.toUpperCase(), major: b.major, minor: b.minor, rssi: -55 }])!.count).toBe(1)
  })
  it('신호가 끊기면 위치를 지운다', () => {
    const loc = createLocator(W.plans), b = beacons[0]; loc.feed([{ major: b.major, minor: b.minor, rssi: -55 }])
    let f: Fix | null = null; for (let i = 0; i < 4; i++) f = loc.feed([]); expect(f).toBeNull()
  })
  it('비콘이 없는 실제 도면과 도면이 없는 상태에서도 멈추지 않는다', () => {
    const real: FloorPlan = { building: 'galmoe', floor: 1, status: 'documented', rooms: [], corridors: [], corridorWidth: 2, verticals: [] }, r = scan({ at: beacons[0].at, building: beacons[0].building, z: 1 }, seeded(1))
    expect(beaconsOn('galmoe:1')).toEqual([]); expect(createLocator([real]).feed(r)).toBeNull(); expect(createLocator([]).feed(r)).toBeNull()
    expect(createLocator([real, ...W.plans]).feed(r)).not.toBeNull()
    // 보정 도구로 올린 도면(출처 표시 없음)에는 학교 도면용 비콘을 쓰지 않는다
    expect(createLocator(W.plans.map(p => ({ ...p, source: undefined }))).feed(r)).toBeNull()
  })
})
describe('경로 따라가기', () => {
  for (const [id, mode, kind] of [['r:3203', 'walk', null], ['r:2404', 'walk', null], ['r:9301', 'wheel', 'elevator'], ['r:303', 'wheel', 'elevator'], ['r:2404', 'walk', 'stair']] as [string, Mode, string | null][]) it(`${id} ${mode} ${kind ?? ''}: 신호만으로 도착까지 따라간다`, () => {
    const r = kind === 'stair' ? findRoute(W.graph, W.graph.nodes.get('gate')!, goalNodes(W, id).nodes, { mode, inc: { ...NO_INCIDENT, elevA: true, elevB: true } })! : route(id, mode)
    expect(r).toBeTruthy(); if (kind === 'elevator') { expect(r.elevators.length).toBeGreaterThan(0); expect(r.stairs).toBe(0) } if (kind === 'stair') expect(r.stairs).toBeGreaterThan(0)
    const res = Array.from({ length: 30 }, (_, i) => follow(r, i + 1)), err = res.flatMap(x => x.err), lag = res.flatMap(x => x.lag)
    console.log(`${id} ${mode} ${kind ?? ''} 도착 ${res.filter(x => x.ok).length}/30 · 위치 오차 ${quant(err, .5).toFixed(2)}/${quant(err, .9).toFixed(2)}m · 진행 차이 ${quant(lag, .5).toFixed(2)}/${quant(lag, .9).toFixed(2)}m · 최대 벗어남 ${Math.max(...res.map(x => x.maxOff)).toFixed(1)}m · 뒤로 ${res.reduce((n, x) => n + x.back, 0)}회`)
    expect(res.every(x => x.ok)).toBe(true); expect(res.every(x => x.fix.level === r.pts.at(-1)!.level)).toBe(true); expect(quant(err, .9)).toBeLessThan(4); expect(Math.max(...res.map(x => x.maxOff))).toBeLessThan(8)
    // 지나기만 하는 층에서는 잠깐 흔들려도, 앱이 다시 안내하는 기준(10번 연속)에 닿지 않아야 한다
    expect(Math.max(...res.map(x => x.maxRun))).toBeLessThan(7)
  })
  it('다른 쪽 복도로 가면 벗어난 거리가 커지고, 다른 층이면 999가 된다', () => {
    const r = route('r:1106', 'walk'), p = W.plans.find(x => x.building === 'main' && x.floor === 1)!, on = r.pts.filter(x => x.level === 'main:1'), far = p.corridors.flat().sort((x, y) => Math.min(...on.map(q => dist(q.at, y))) - Math.min(...on.map(q => dist(q.at, x))))[0]
    const see = (at: Pt, z: number) => { const rnd = seeded(3), loc = createLocator(W.plans); let f: Fix | null = null; for (let i = 0; i < 12; i++) f = loc.feed(scan({ at, building: 'main', z }, rnd)); return progress(r, f!, r.length - 5) }
    const away = see(far, 1); console.log(`반대쪽 끝에서 벗어난 거리 ${away.off.toFixed(1)}m`); expect(away.off).toBeGreaterThan(8); expect(see(on.at(-1)!.at, 1).off).toBeLessThan(5); expect(see(far, 4).off).toBe(999)
  })
  it('일부러 벗어나는 길이 있고, 끝에서는 벗어남으로 잡힌다', () => {
    for (const id of ['3203', '1106', '9301']) {
      const r = route('r:' + id, 'walk'), hit: number[] = []
      for (let d = 0; d < r.length - 3; d += 1) { const a = along(r, d); if (a.level === 'out') continue; const s = strayPath(W.graph, r, d, a.at, a.level); if (!s) continue; const [b, z] = a.level.split(':'), rnd = seeded(d), loc = createLocator(W.plans); let f: Fix | null = null; for (let i = 0; i < 12; i++) f = loc.feed(scan({ at: s.at(-1)!, building: b, z: +z }, rnd)); const n = progress(r, f!, d); hit.push(n.off > 6 || d - n.d > 8 ? 1 : 0) }
      console.log(`${id} 벗어날 수 있는 지점 ${hit.length} · 잡힘 ${hit.reduce((x, y) => x + y, 0)}`); expect(hit.length).toBeGreaterThan(3); expect(hit.filter(Boolean).length / hit.length).toBeGreaterThan(.9)
    }
  })
  it('짧은 떨림에는 뒤로 가지 않고, 많이 되돌아가면 따라간다', () => {
    const r = route('r:3203', 'walk'), i = r.pts.findIndex((x, k) => x.level === 'b3:2' && r.pts[k + 1]?.level === 'b3:2' && r.pts[k + 1].cum - x.cum > 1), d = r.pts[i + 1].cum, fix = { at: r.pts[i].at, level: 'b3:2', acc: 2, count: 3, top: [] }
    expect(progress(r, fix, r.pts[i].cum + 1).d).toBe(r.pts[i].cum + 1); expect(progress(r, fix, r.pts[i].cum + 6).d).toBeLessThan(r.pts[i].cum + 1); expect(d).toBeGreaterThan(0)
  })
})
