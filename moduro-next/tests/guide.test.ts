import { expect, it } from 'vitest'
import layout from '../data/original/school-layout.json'
import fit from '../data/original/school-fit.json'
import { EMPTY, goalNodes, makeWorld } from '../src/services/data'
import { findRoute, lv, NO_INCIDENT, OUT } from '../src/navigation/graph'
import { dist, inside, project } from '../src/utils/geo'
const W = makeWorld(EMPTY, true), gate = { at: W.graph.nodes.get('gate')!.at, level: OUT }, o = { mode: 'walk' as const, inc: NO_INCIDENT }
it('학교 도면의 모든 층과 방이 앱에 있다', () => {
  const F = (fit as unknown as { buildings: Record<string, { app: string }> }).buildings; let n = 0
  for (const b of layout.buildings) for (const f of b.floors) { const no = f.floor[0] === 'B' ? -f.floor.slice(1) : +f.floor, p = W.plans.find(x => x.building === F[b.id].app && x.floor === no); expect(p?.rooms.length, b.id + f.floor).toBe(f.rooms.length); n += f.rooms.length }
  expect(n).toBe(386)
})
it('모든 방: 건물 입구를 지나 맞는 층의 문 앞에 닿고, 돌아 나올 수 있다', () => {
  for (const p of W.plans) for (const r of p.rooms) {
    const x = findRoute(W.graph, gate, goalNodes(W, 'r:' + r.id).nodes, o); expect(x, r.id).toBeTruthy(); const e = x!.pts.at(-1)!
    if (r.door && inside(r.door, r.poly)) expect(Math.min(...r.poly.map((v, k) => project(r.door!, v, r.poly[(k + 1) % r.poly.length]).d)), '문이 벽에서 멈 ' + r.id).toBeLessThan(1.2)
    expect(e.level, r.id).toBe(lv(p.building, p.floor)); expect(r.door ? dist(e.at, r.door) < 2.5 : inside(e.at, r.poly), r.id).toBe(true)
    expect(x!.pts.some(q => q.kind === 'entrance' && q.level.startsWith(p.building + ':')), r.id).toBe(true); expect(findRoute(W.graph, e, ['gate'], o), r.id).toBeTruthy()
  }
})
