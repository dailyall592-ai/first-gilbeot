import { describe, expect, it } from 'vitest'
import { EMPTY, goalNodes, makeWorld, qr, people, tasks } from '../src/services/data'
import demoPlans from '../data/generated/demo-plans.json'
import { findRoute, lv, NO_INCIDENT, OUT } from '../src/navigation/graph'
import { fromQwerty, search } from '../src/services/search'
import { haversine, inside, toLatLon, toLocal } from '../src/utils/geo'
import { josa } from '../src/i18n'
import { optimize } from '../src/ai/optimize'
import { parseQR } from '../src/services/qr'
import type { FloorPlan, Incidents, Mode, Pt } from '../src/types'

// 엔진 시험용 고정 자료: 모양이 단순하고 엘리베이터가 둘 있는 가상 도면. 앱 화면에는 나오지 않는다(school.test.ts에서 확인)
const w = makeWorld({ ...EMPTY, plans: demoPlans as unknown as FloorPlan[] }, false), real = makeWorld(EMPTY, false)
const gate = { at: w.graph.nodes.get('gate')!.at, level: OUT }
const go = (to: string, mode: Mode = 'walk', inc: Partial<Incidents> = {}, from = gate, W = w) => findRoute(W.graph, from, goalNodes(W, to).nodes, { mode, inc: { ...NO_INCIDENT, ...inc } })
const door = (id: string) => { const r = w.rooms.get(id)!; return { at: r.room.door!, level: lv(r.plan.building, r.plan.floor) } }

describe('공간 데이터', () => {
  it('건물 13곳, 외곽선은 모두 다각형', () => { expect(w.buildings.length).toBe(13); w.buildings.forEach(b => b.polys.forEach(p => expect(p.length).toBeGreaterThanOrEqual(4))) })
  it('좌표 변환이 왕복되고 거리 계산이 하버사인과 1% 안에서 같다', () => { const a: Pt = [120, -80], p = toLatLon(a), q = toLocal(p.lat, p.lon); expect(q[0]).toBeCloseTo(120, 4); expect(q[1]).toBeCloseTo(-80, 4); expect(haversine(p, toLatLon([0, 0])) / Math.hypot(120, 80)).toBeCloseTo(1, 2) })
  it('야외 구간이 어떤 건물도 관통하지 않는다', () => { for (const e of real.graph.edges) { const a = real.graph.nodes.get(e.a)!.at, b = real.graph.nodes.get(e.b)!.at; for (let t = .04; t < .96; t += .04) { const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; real.buildings.forEach(B => B.polys.forEach(q => expect(inside(p, q), `${e.id} × ${B.id}`).toBe(false))) } } })
  it('고정 자료는 demo로만 표시되고, 실내를 끄면 도면이 없다', () => { expect(w.plans.every(p => p.status === 'demo')).toBe(true); expect(real.plans.length).toBe(0) })
})
describe('길찾기', () => {
  it('정문에서 모든 건물 입구까지 길이 있다', () => real.buildings.forEach(b => expect(go(`b:${b.id}`, 'walk', {}, gate, real), b.id).not.toBeNull()))
  it('같은 층: 문에서 문까지 복도로만', () => { const r = go('r:demo-b3-2R5', 'walk', {}, door('3203'))!; expect(r.pts.every(p => p.level === 'b3:2')).toBe(true); expect(r.stairs).toBe(0) })
  it('실내 경로가 방 안을 지나지 않는다', () => { for (const id of ['r:3203', 'r:2404']) { const r = go(id)!; for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i]; if (a.level !== b.level) continue; const pl = w.plans.find(p => lv(p.building, p.floor) === a.level); for (let t = .1; t < .95; t += .1) pl?.rooms.forEach(m => expect(inside([a.at[0] + (b.at[0] - a.at[0]) * t, a.at[1] + (b.at[1] - a.at[1]) * t], m.poly), `${a.level} ${m.id}`).toBe(false)) } } })
  it('층과 건물을 넘어간다', () => { const r = go('r:2404', 'walk', {}, door('3203'))!; const L = new Set(r.pts.map(p => p.level)); expect([...L]).toEqual(expect.arrayContaining(['b3:2', 'b3:1', OUT, 'b2:1', 'b2:4'])); expect(r.demo).toBe(true) })
  it('목적지가 아닌 건물을 지름길로 쓰지 않는다', () => { expect(go('r:3203')!.pts.some(p => p.level.startsWith('b2'))).toBe(false); expect(go('b:main')!.pts.every(p => p.level === OUT)).toBe(true) })
  it('층은 계단이나 승강기로만 바뀐다', () => { const r = go('r:2404')!; r.pts.forEach((p, i) => { if (i && p.level !== r.pts[i - 1].level) expect(['stair', 'elevator', 'entrance']).toContain(p.kind) }) })
  it('휠체어는 계단을 완전히 제외한다', () => { const r = go('r:3203', 'wheel')!; expect(r.stairs).toBe(0); expect(r.elevators.length).toBe(1); expect(r.unknownAccess).toBeGreaterThan(0) })
  it('계단 앞에 있어도 휠체어는 복도로 이어 간다', () => { const v = w.plans.find(p => p.building === 'b3' && p.floor === 2)!.verticals[1]; expect(go('r:3203', 'wheel', {}, { at: v.at, level: 'b3:2' })).not.toBeNull() })
  it('A 고장이면 B로, 모두 고장이면 경로 없음', () => { const a = go('r:3203', 'wheel', { elevB: true })!, b = go('r:3203', 'wheel', { elevA: true })!; expect(a.elevators).toEqual(['A']); expect(b.elevators).toEqual(['B']); expect(go('r:3203', 'wheel', { elevA: true, elevB: true })).toBeNull(); expect(go('r:3203', 'walk', { elevA: true, elevB: true })!.stairs).toBeGreaterThan(0) })
  it('막힌 구간을 피하고, 혼잡·대기는 시간을 늘린다', () => { const r = go('b:galmoe')!; const s = go('b:galmoe', 'walk', { closedEdges: [r.edges[r.edges.length - 3]] })!; expect(s.length).toBeGreaterThan(r.length); expect(go('r:3203', 'wheel', { elevWait: 300 })!.seconds).toBeGreaterThan(go('r:3203', 'wheel')!.seconds + 200) })
  it('도면이 없으면 건물 입구까지만(partial)', () => { expect(goalNodes(real, 'r:3203').partial).toBe(true); expect(go('r:3203', 'walk', {}, gate, real)!.pts.every(p => p.level === OUT)).toBe(true) })
  it('목적지 도착 안내는 하나뿐', () => { const s = go('r:3203')!.steps; expect(s.filter(x => x.type === 'arrive').length).toBe(1); expect(s.some(x => x.type === 'enter')).toBe(true) })
})
describe('검색', () => {
  const top = (q: string) => search(w.places, q)[0]?.p.name[0]
  it.each([['3203', '3203호 e-Learning 11'], ['2404', '2404호 e-Learning 27'], ['행정처', '행정처'], ['행정쳐', '행정처'], ['ㅎㅈㅊ', '행정처'], ['교입처', '교무입학처'], ['godwjdcj', '행정처'], ['학생식당', '학생식당'], ['도서관', '중앙도서관'], ['Tòa nhà chính', '본관'], ['Nhà ăn sinh viên', '학생식당'], ['toa nha chinh', '본관'], ['友岩馆', '우암관'], ['1호관', '본관'], ['main building', '본관']])('%s → %s', (q, a) => expect(top(q)).toBe(a))
  it('화장실·엘리베이터는 여러 결과', () => { expect(search(w.places, '화장실').length).toBeGreaterThan(1); expect(search(w.places, '엘리베이터').length).toBeGreaterThan(1) })
  it('없는 말은 결과 없음', () => expect(search(w.places, 'zzqxv').length).toBe(0))
  it('영문 자판 복원', () => expect(fromQwerty('dndkarhks')).toBe('우암관'))
})
describe('한국어 조사', () => { it('받침에 맞춘다', () => { expect(josa('본관은(는) 3203호 e-Learning 11이에요(예요)')).toBe('본관은 3203호 e-Learning 11이에요'); expect(josa('행정처은(는)')).toBe('행정처는') }) })
describe('QR', () => {
  it('29개, 미확인 번호는 위치 없음', () => { expect(qr.items.length).toBe(29); expect(qr.items.filter(i => i.label === '미확인').every(i => !i.place)).toBe(true) })
  it('기존 주소와 번호를 읽고 외부 주소는 거부', () => { expect(parseQR('https://moduro-campus-guide-k7m.finaldream5.chatgpt.site/#qr=M028')).toBe('M028'); expect(parseQR('m029')).toBe('M029'); expect(parseQR('29')).toBe('M029'); expect(parseQR('https://evil.example/?x=1')).toBeNull(); expect(parseQR('M999')).toBeNull() })
  it('연결된 장소가 실제 데이터에 있다', () => qr.items.filter(i => i.place).forEach(i => expect(goalNodes(w, i.place!).nodes.length, i.id).toBeGreaterThan(0)))
})
describe('일정', () => {
  it('시간표 장소가 모두 길찾기로 이어진다', () => people.forEach(p => p.classes.forEach(c => expect(go(c[4]), c[4]).not.toBeNull())))
  it('방문 순서: 선행 업무를 지키고 입력 순서보다 늦지 않다', () => {
    const ids = people[0].tasks.filter(t => tasks[t].place), r = optimize(ids, 780, gate, w, { mode: 'walk', inc: NO_INCIDENT }, 840)
    expect(r.best.order.indexOf('idcard')).toBeLessThan(r.best.order.indexOf('library')); expect(r.best.end).toBeLessThanOrEqual(r.base.end)
  })
})
