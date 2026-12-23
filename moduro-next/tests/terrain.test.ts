import { expect, it } from 'vitest'
import { campus, EMPTY, makeWorld } from '../src/services/data'
import dem from '../data/original/terrain-dem.json'
import { sampler, unpack, profile } from '../src/terrain/dem'
import { contours, ground, grade, gradeAt, line, outdoor, slopeAt, stats, T, walkPath } from '../src/terrain/ground'
import { findRoute, NO_INCIDENT, OUT } from '../src/navigation/graph'
import type { Pt } from '../src/types'
const w = makeWorld(EMPTY, true), gate = w.graph.nodes.get('gate')!.at
it('건물 자리가 아닌 칸은 표고 원본 값 그대로다', () => { const a = unpack(dem.copernicus), b = unpack(T.h); let same = 0; a.forEach((v, i) => { if (Math.abs(v - b[i]) < .051) same++ }); expect(a.length).toBe(b.length); expect(a.length - same).toBeLessThanOrEqual((T.check as unknown as { roofCells: number }).roofCells) })
it('격자점에서는 원본 값을 그대로 읽고 밖은 비운다', () => { const g = T.grid, h = unpack(T.h); expect(ground(g.x0 + 50 * g.dx, g.y0 - 60 * g.dy)).toBeCloseTo(h[60 * g.nx + 50], 1); expect(ground(99999, 0)).toBeNull(); expect(slopeAt([99999, 0])).toBeNull() })
it('산 정상 표고가 알려진 높이와 가깝다', () => { expect(T.check.peaks).toBeGreaterThan(5); expect(T.check.median).toBeLessThan(5); expect(T.check.p90).toBeLessThan(10) })
it('모든 건물과 야외 길에 높이가 있다', () => { for (const b of campus.buildings) for (const l of b.polys) for (const p of l) expect(ground(p[0], p[1]), b.id).not.toBeNull(); for (const p of Object.values(w.raw.nodes)) expect(ground(p[0], p[1])).not.toBeNull() })
it('일정한 비탈의 경사와 오르내림을 맞게 센다', () => { const H = (x: number) => 100 + x * .1, p = profile([[0, 0], [300, 0]], H)!, s = stats(p); expect(s.up).toBeCloseTo(30, 0); expect(s.down).toBe(0); expect(gradeAt(p, 10)).toBeCloseTo(10, 1); expect(grade(-10)).toBe(2); const q = stats(profile([[300, 0], [0, 0]], H)!); expect(q.down).toBeCloseTo(30, 0) })
it('등고선은 그 높이를 지난다', () => { const c = contours(10, 14, -300, -300, 300, 300); expect(c.tags.length).toBeGreaterThan(5); for (const t of c.tags) expect(Math.abs(ground(...t.at)! - t.h)).toBeLessThan(1.5) })
it('길찾기 높이 변화는 건물 밖 구간만 잰다', () => { const r = findRoute(w.graph, { at: gate, level: OUT }, ['main:1/r:1106'], { mode: 'walk', inc: NO_INCIDENT }); const o = outdoor(r); if (r) { expect(o).not.toBeNull(); expect(o!.p.length).toBeLessThanOrEqual(r.length + 1) } })
it('두 곳을 길로 이으면 직선보다 짧지 않고 양 끝이 누른 곳이다', () => { const a: Pt = [90, -180], b: Pt = [110, 60], f = walkPath(w.raw, a, b)!; expect(f).not.toBeNull(); expect(f.pts[0]).toEqual(a); expect(f.pts[f.pts.length - 1]).toEqual(b); expect(line(f.pts)!.length).toBeGreaterThanOrEqual(Math.hypot(20, 240)); expect(walkPath(w.raw, a, [9e4, 0])).toBeNull() })
it('경사 구간은 앞이 낮고 뒤가 높다(오르막 화살표)', () => { let bad = 0; for (const s of T.slopes) if (s[1] >= 8 && ground(s[3], s[4])! > ground(s[s.length - 2], s[s.length - 1])! + 2) bad++; expect(bad).toBeLessThan(T.slopes.length * .01) })
import { arView, toScreen } from '../src/ar/view'
it('걷는 화면: 오르막 앞길은 평지보다 위에, 내리막은 아래에 그려진다', () => { arView.cur = { at: [0, 0], heading: 0 }; const y = () => toScreen([0, 20], 0, 400, 800)![1], flat = y(); arView.z = p => p[1] * .1; const upY = y(); arView.z = p => p[1] * -.1; const dn = y(); arView.z = () => 0; expect(upY).toBeLessThan(flat); expect(dn).toBeGreaterThan(flat); expect(y()).toBe(flat) })
import { marks } from '../src/terrain/scene'
it('높이 표지는 5m 단위이고 그 자리 땅 높이와 맞는다', () => { const r = findRoute(w.graph, { at: gate, level: OUT }, w.buildings.find(b => b.id === 'uam')!.entrances.map(e => e.id), { mode: 'walk', inc: NO_INCIDENT })!, m = marks(r.pts.filter(p => p.level === OUT).map(p => p.at)); expect(m.map(k => k.h)).toEqual([90, 95, 100, 105, 110]); for (const k of m) expect(Math.abs(ground(...k.at)! - k.h)).toBeLessThan(1.5) })
import { useTer } from '../src/terrain/store'
it('처음에는 지형이 꺼져 있다', () => expect(useTer.getState().on).toBe(false))
