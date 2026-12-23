import type { Building, FloorPlan, Graph, Join, L4, Lang, Place, Pt, Room } from '../types'
import campus from '../../data/generated/campus.json'
import raw from '../../data/generated/navigation-graph.json'
import school from '../../data/generated/school-plans.json'
import facilities from '../../data/facilities.json'
import roomNames from '../../data/room-names.json'
import qr from '../../data/qr-locations.json'
import personas from '../../data/personas.json'
import validation from '../../data/generated/validation.json'
import { buildGraph, lv, type RawGraph } from '../navigation/graph'

export { campus, qr, personas, validation }
export const li = (l: Lang) => ({ ko: 0, en: 1, zh: 2, vi: 3 }[l])
export const nm = (n: L4 | string[], l: Lang) => n[li(l)] || n[0]
export type Facility = typeof facilities[0]
export interface Person { id: string; no: string; name: L4; call: L4; age: number; type: L4; from: L4; lang: Lang; classes: [string, number, number, L4, string][]; tasks: string[] }
export interface Task { name: L4; place?: string; wait?: number; serve?: number; prio?: number; open?: number; close?: number; after?: string }
export const people = personas.people as unknown as Person[]
export const tasks = personas.tasks as unknown as Record<string, Task>

/** 관리자 보정값. 원본 파일은 건드리지 않고 이 덮어쓰기만 저장·내보낸다. */
export interface Overrides { buildings: Record<string, { polys?: Pt[][]; repM?: Pt }>; nodes: Record<string, Pt>; closed: string[]; wheelchair: Record<string, 'yes' | 'no'>; plans: FloorPlan[]; qr: Record<string, string> }
export const EMPTY: Overrides = { buildings: {}, nodes: {}, closed: [], wheelchair: {}, plans: [], qr: {} }
export interface World { buildings: Building[]; plans: FloorPlan[]; graph: Graph; places: Place[]; rooms: Map<string, { room: Room; plan: FloorPlan }>; raw: RawGraph }

const S4 = (s: string): L4 => [s, s, s, s]
export const schoolPlans = school.plans as unknown as FloorPlan[]
const doors = school.entrances as unknown as Record<string, Pt>, links = school.links as unknown as Record<string, { node: string; door: Pt }>
/** 사용자가 알려 준 강의실 이름. 학교 도면의 이름은 kw로 함께 검색된다. */
const GIVEN: Record<string, L4> = Object.fromEntries([['3203', '11'], ['2404', '27']].map(([id, n]) => [id, [`${id}호 e-Learning ${n}`, `${id} e-Learning ${n}`, `${id}室 e-Learning ${n}`, `${id} e-Learning ${n}`]]))
/** 방 이름을 영어와 베트남어로 바꾼다. 번호는 그대로 둔다(문에 적힌 것과 같게) */
const inLang = (r: Room): Room => { const ko = r.name[0], no = r.no && ko.startsWith(r.no) ? r.no : '', rest = no ? ko.slice(no.length).replace(/^호?\s*/, '') : ko, t = no && !rest ? ['', ''] : (roomNames as Record<string, string[]>)[rest]; return t ? { ...r, name: [ko, `${no} ${t[0]}`.trim(), r.name[2], `${no} ${t[1]}`.trim()] } : r }
const flat = (s: string) => s.replace(/\s/g, ''), bare = (r: Room) => flat(r.no && r.name[0].startsWith(r.no) ? r.name[0].slice(r.no.length).replace(/^호/, '') : r.name[0])
/** 시설 → 같은 건물·층에서 이름이 똑같은 방. 확실하지 않으면 건물 입구까지만 안내한다. */
export function facilityRoom(w: Pick<World, 'plans'>, id: string): string | null {
  const f = facilities.find(x => x.id === id); if (!f || f.floor == null) return null
  const n = flat(f.name[0]), hit = w.plans.filter(p => p.building === f.building && p.floor === f.floor).flatMap(p => p.rooms).filter(r => r.door && [n, n + '사무실'].includes(bare(r)))
  return hit.length === 1 ? hit[0].id : null
}
/** indoor를 끄면 실내 도면을 모두 뺀다. 우선순위: 보정 도구로 올린 도면 > 학교 도면. 가상 도면은 쓰지 않는다.
 * 원본 + 보정값 → 화면·검색·경로가 함께 쓰는 단 하나의 공간 모델 */
export function makeWorld(o: Overrides, indoor: boolean): World {
  const own = new Set(o.plans.map(p => p.building)), used = indoor ? schoolPlans.filter(p => !own.has(p.building)) : [], usedB = new Set(used.map(p => p.building))
  // 학교 도면을 쓰는 건물은 출입구를 도면의 실제 문 자리로 옮긴다
  const moved = Object.fromEntries((campus.buildings as unknown as Building[]).filter(b => usedB.has(b.id)).flatMap(b => b.entrances.filter(e => doors[e.id]).map(e => [e.id, doors[e.id]])))
  const nodes: Record<string, number[]> = { ...raw.nodes, ...moved, ...o.nodes }
  const buildings = (campus.buildings as unknown as Building[]).map(b => ({ ...b, ...o.buildings[b.id], entrances: b.entrances.map(e => ({ ...e, at: (nodes[e.id] ?? e.at) as Pt, ...(moved[e.id] && links[e.id] ? { node: links[e.id].node, door: links[e.id].door } : {}) })) }))
  const plans = [...o.plans, ...used.map(p => ({ ...p, rooms: p.rooms.map(r => GIVEN[r.id] ? { ...r, name: GIVEN[r.id], kw: `${r.kw ?? ''} ${r.name[0]}` } : inLang(r)) }))]
  const rg = { nodes, edges: raw.edges.map(e => ({ ...e, ...(moved[e.b] && links[e.b] ? { a: links[e.b].node } : moved[e.a] && links[e.a] ? { b: links[e.a].node } : {}), wheelchair: o.wheelchair[e.id] ?? e.wheelchair, status: o.closed.includes(e.id) ? 'unknown' : e.status })) }
  const graph = buildGraph(rg, buildings, plans, used.length ? school.joins as unknown as Join[] : []), rooms = new Map<string, { room: Room; plan: FloorPlan }>()
  plans.forEach(p => p.rooms.forEach(r => rooms.set(r.id, { room: r, plan: p })))
  const bn = (id: string) => buildings.find(b => b.id === id)!
  const places: Place[] = [
    ...buildings.map(b => ({ id: `b:${b.id}`, name: b.name, building: b.id, floor: null, kind: 'building' as const, kw: b.alias.join(' '), status: b.status })),
    // 두 강의실은 도면이 없어도 이름으로 찾을 수 있다(사용자 제공 정보). 층은 호실 번호로 추정.
    ...([['3203', 'b3', 2, '11'], ['2404', 'b2', 4, '27']] as [string, string, number, string][]).filter(x => !rooms.has(x[0])).map(([id, b, f, n]) => ({ id: `r:${id}`, name: [`${id}호 e-Learning ${n}`, `${id} e-Learning ${n}`, `${id}室 e-Learning ${n}`, `${id} e-Learning ${n}`] as L4, building: b, floor: f, kind: 'room' as const, kw: `${id} 이러닝${n} elearning${n}`, status: 'estimated' as const })),
    ...[...rooms.values()].map(({ room, plan }) => ({ id: `r:${room.id}`, name: room.name, building: plan.building, floor: plan.floor, kind: 'room' as const, kw: `${room.no ?? room.id} ${room.kw ?? ''} ${room.kind === 'restroom' ? '화장실 toilet restroom wc' : ''} ${/^3203|2404$/.test(room.id) ? '이러닝 elearning' : ''}`, status: room.status })),
    ...plans.flatMap(p => p.floor === 1 ? p.verticals.filter(v => v.type === 'elevator').map(v => ({ id: `v:${lv(p.building, p.floor)}/v:${v.id}`, name: [`${bn(p.building).name[0]} 엘리베이터 ${v.name ?? ''}`, `${bn(p.building).name[1]} Elevator ${v.name ?? ''}`, `${bn(p.building).name[2]} 电梯 ${v.name ?? ''}`, `Thang máy ${v.name ?? ''} ${bn(p.building).name[3]}`] as L4, building: p.building, floor: p.floor, kind: 'node' as const, kw: '엘리베이터 승강기 elevator lift 电梯 thangmay', status: p.status })) : []),
    // 시설 검색어가 같은 건물의 방 이름과 똑같으면 방이 먼저 나오게 시설 쪽에서 뺀다(예: 열람실 → 승지원 202)
    ...facilities.map(f => ({ id: `f:${f.id}`, name: f.name as unknown as L4, building: f.building, floor: f.floor, kind: 'facility' as const, kw: f.kw.split(' ').filter(k => !plans.some(p => p.source === 'school' && p.building === f.building && p.rooms.some(r => bare(r) === k))).join(' '), status: f.status as 'documented' })),
    { id: 'n:gate', name: ['정문', 'Main Gate', '正门', 'Cổng chính'], kind: 'node', kw: '교문 gate', status: 'estimated' },
    { id: 'n:track', name: ['운동장', 'Sports field', '运动场', 'Sân vận động'], kind: 'node', kw: '트랙 track', status: 'estimated' }
  ]
  return { buildings, plans, graph, places, rooms, raw: rg }
}
/** 목적지 → 그래프의 도착 노드. 실내 도면이 없으면 건물 입구까지만. */
export function goalNodes(w: World, id: string): { nodes: string[]; partial: boolean } {
  const [k, ...rest] = id.split(':'), v = rest.join(':')
  if (k === 'n') return { nodes: [v === 'track' ? 't3' : v], partial: false }
  if (k === 'v') return { nodes: [v], partial: false }
  const ent = (b?: string) => w.buildings.find(x => x.id === b)?.entrances.map(e => e.id) ?? []
  if (k === 'b') return { nodes: ent(v), partial: false }
  const near = k === 'f' ? facilityRoom(w, v) : null; if (near) return goalNodes(w, 'r:' + near)
  const r = w.rooms.get(v)
  if (k === 'r' && r) return r.room.door ? { nodes: [`${lv(r.plan.building, r.plan.floor)}/r:${v}`], partial: false } : { nodes: ent(r.plan.building), partial: true }
  return { nodes: ent(w.places.find(p => p.id === id)?.building), partial: true }
}
export const S4_ = S4
