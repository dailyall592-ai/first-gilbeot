/** 규칙 기반 모두로 AI. 모든 값은 아래 도구 함수가 앱 상태와 경로 엔진에서 읽어 온다. */
import { act, classes, departure, get, hm, me, nextClass, notify, now, opt, per, placeOf, pName, recalc, T, useApp, where, bName, floorName } from '../stores/app'
import { goalNodes, nm, tasks } from '../services/data'
import { findRoute, SPEED } from '../navigation/graph'
import { search } from '../services/search'
import { optimize, queueAt } from './optimize'
import { TERMS } from '../i18n'

const log = <T,>(name: string, out: T): T => { const s = get(); let o = ''; try { o = JSON.stringify(out)?.slice(0, 160) ?? '' } catch { o = '…' } useApp.setState({ log: [{ t: hm(now(s)), name, out: o }, ...s.log].slice(0, 80) }); return out }
export const pending = () => { const u = per(), ids = me().tasks.filter(t => !u.done.includes(t)); const o = u.order?.filter(t => ids.includes(t)); return o ? [...o, ...ids.filter(t => !o.includes(t))] : ids }
export const tools = {
  getStudentProfile: () => log('getStudentProfile', { name: me().name[0], no: me().no, mode: per().mode, lang: get().lang }),
  getTimetable: () => log('getTimetable', classes().map(c => [hm(c[1]), c[3][0], c[4]])),
  getCurrentLocation: () => { const h = get().here; return log('getCurrentLocation', { label: where(h), method: h.method, acc: h.acc }) },
  scanQRCode: (t: string) => log('scanQRCode', act.scan(t)),
  recognizeLocation: (t: string) => log('recognizeLocation', search(get().world.places.filter(p => p.kind !== 'node'), t, 4).map(x => x.p.id)),
  getBuildingInfo: (id: string) => { const b = get().world.buildings.find(x => x.id === id); return log('getBuildingInfo', b && { name: b.name[0], floors: b.floors, status: b.status }) },
  getFloorLayout: (b: string, f: number) => { const p = get().world.plans.find(x => x.building === b && x.floor === f); return log('getFloorLayout', p ? { rooms: p.rooms.length, status: p.status } : null) },
  getRoomInfo: (id: string) => { const r = get().world.rooms.get(id); return log('getRoomInfo', r ? { name: r.room.name[0], building: r.plan.building, floor: r.plan.floor, status: r.room.status } : null) },
  getPersonalSpeed: () => log('getPersonalSpeed', per().speed ?? SPEED[per().mode]),
  getAccessibleRoute: (id: string) => { const s = get(), r = findRoute(s.world.graph, s.here, goalNodes(s.world, id).nodes, opt(s, true)); log('getAccessibleRoute', r && { m: Math.round(r.length), s: Math.round(r.seconds), stairs: r.stairs }); return r },
  getElevatorStatus: () => { const i = get().inc; return log('getElevatorStatus', { A: !i.elevA, B: !i.elevB, wait: i.elevWait, source: 'mock' }) },
  getQueueStatus: (id: string) => log('getQueueStatus', { id, wait: queueAt(id, now(), get().inc.queueUp), source: 'mock' }).wait,
  getHazardStatus: () => { const i = get().inc; return log('getHazardStatus', { closed: i.closedEdges, ice: i.ice, crowd: i.crowd, source: 'mock' }) },
  calculateETA: (id: string) => { const s = get(), r = findRoute(s.world.graph, s.here, goalNodes(s.world, id).nodes, opt(s)); return log('calculateETA', r ? { m: Math.round(r.length), min: Math.ceil(r.seconds / 60), at: hm(now(s) + r.seconds / 60) } : null) },
  calculateDepartureTime: () => { const d = departure(); log('calculateDepartureTime', d?.r ? { leave: hm(d.leave), min: d.mins } : null); return d },
  optimizeSchedule: () => { const s = get(), ids = pending().filter(t => tasks[t].place), start = Math.max(now(s), 540); const next = nextClass(s); const r = ids.length ? optimize(ids, start, s.here, s.world, opt(s), next?.[1], s.inc.queueUp) : null; log('optimizeSchedule', r && { from: hm(r.base.end), to: hm(r.best.end), order: r.best.order }); return r },
  translateCampusTerm: (t: string) => { const x = TERMS.find(e => e.t.some(y => y.toLowerCase() === t.toLowerCase())); return log('translateCampusTerm', x ? { term: x.t, review: !!x.review } : null) },
  sendNotification: (t: string) => { log('sendNotification', t); notify(t) },
  startARNavigation: (id?: string) => { if (id) act.dest(id); log('startARNavigation', id ?? get().dest); act.startTrip(true) },
  recalculateRoute: () => { recalc(true); return log('recalculateRoute', { m: Math.round(get().route?.length ?? 0) }) },
  shareCurrentLocation: async () => { const s = get(), { toLatLon } = await import('../utils/geo'), p = toLatLon(s.here.at), text = `MODURO: ${where(s.here)} (${p.lat.toFixed(6)}, ${p.lon.toFixed(6)})`; log('shareCurrentLocation', text); try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); notify(text, 'ok') } } catch { notify(text) } }
}
export interface Btn { label: string; run: () => void }
export interface Reply { text: string; btns: Btn[] }
const go = (id: string): Btn[] => [{ label: T('route'), run: () => { act.dest(id); act.go() } }, { label: T('arroute'), run: () => { act.dest(id); tools.startARNavigation() } }]

/** 학생·시간·위치·이동 방식·위험·경로를 차례로 읽고 지금 할 일을 제안한다 */
export function advise(): Reply {
  const p = me(), s = get(); tools.getStudentProfile(); tools.getCurrentLocation(); tools.getHazardStatus()
  const d = tools.calculateDepartureTime()
  if (!d) { const l = pending(); const n = l.find(t => tasks[t].place); return { text: T('done') + (l.length ? ' ' + T('aCheck', { n: l.length, l: l.map(t => nm(tasks[t].name, s.lang)).join(', ') }) : ''), btns: n ? go('f:' + tasks[n].place) : [] } }
  const lead = T('aNext', { n: nm(p.call, s.lang), t: hm(d.c[1]), c: nm(d.c[3], s.lang), p: pName(d.c[4]) })
  if (!d.r) return { text: `${lead} ${T(['wheel', 'nostairs', 'crutch'].includes(per().mode) ? 'noaccess' : 'noroute')}`, btns: [] }
  const late = d.arrive - d.c[1], left = d.leave - now(s)
  const tail = late > 0 ? T('aLate', { t: hm(d.arrive), n: late }) : left <= 0 ? T('aNow') : T('aWaitOk', { n: left })
  return { text: `${lead} ${T('aTravel', { m: d.mins, d: Math.round(d.r.length), l: hm(d.leave) })} ${tail}`, btns: [...go(d.c[4]), { label: T('access'), run: () => { act.dest(d.c[4]); act.mode('nostairs'); act.go() } }, { label: T('alarm'), run: alarm }] }
}
export function alarm() { const c = nextClass(); if (!c) return; useApp.setState({ alarm: c[0] }); try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission().catch(() => {}) } catch { /* 앱 안 알림 사용 */ } notify(T('alarmOn'), 'ok') }
const has = (q: string, ...w: string[]) => w.some(x => q.includes(x))
export function ask(raw: string): Reply {
  const q = raw.toLowerCase(), s = get(), L = s.lang
  const lang = has(q, '베트남어', 'vietnam', 'tiếng việt', '越南') ? 'vi' : has(q, '영어로', 'in english') ? 'en' : has(q, '중국어', 'chinese', '中文') ? 'zh' : has(q, '한국어로', 'in korean') ? 'ko' : null
  if (lang) { act.lang(lang); return advise() }
  if (has(q, '계단', 'stair', '楼梯', 'cầu thang')) { act.mode('nostairs'); const a = advise(); return { text: `${T('aMode')} ${a.text}`, btns: a.btns } }
  if (has(q, '화장실', 'restroom', 'toilet', '洗手间', 'vệ sinh')) {
    const c = s.world.places.filter(p => p.kind === 'room' && s.world.rooms.get(p.id.slice(2))?.room.kind === 'restroom').map(p => ({ p, r: findRoute(s.world.graph, s.here, goalNodes(s.world, p.id).nodes, opt(s)) })).filter(x => x.r).sort((a, b) => a.r!.seconds - b.r!.seconds)[0]
    if (!c) return { text: T('aWcNo'), btns: [] }
    const e = tools.calculateETA(c.p.id)!; return { text: `${T('aPlace', { p: pName(c.p.id), b: `${bName(c.p.building)} ${floorName(c.p.floor!)}` })} ${e.m}m · ${T('min', { n: e.min })} · ${T('schoolplan')}`, btns: go(c.p.id) }
  }
  if (has(q, '순서', 'order', '顺序', 'thứ tự')) { const r = tools.optimizeSchedule(); if (!r) return { text: T('nosave'), btns: [] }; return { text: `${r.best.stops.map((x, i) => `${i + 1}. ${nm(tasks[x.id].name, L)} ${hm(x.arrive)} (${T('wait', { n: x.wait })})`).join('\n')}\n${r.saved > 0 ? T('saved', { n: r.saved }) : T('nosave')}\n${T('queue')}`, btns: [{ label: T('apply'), run: () => { act.order(r.best.order); act.page('plan') } }] } }
  if (has(q, '내 위치', 'where am i', '我在哪', 'đang ở đâu')) { const h = tools.getCurrentLocation(); return { text: T('aHere', { h: h.label, m: h.method === 'qr' ? 'QR' : h.method === 'gps' ? 'GPS' : h.method === 'manual' ? T('manual') : T('vgps') }), btns: [{ label: T('qr'), run: () => useApp.setState({ sheet: 'qr' }) }, { label: T('share'), run: () => void tools.shareCurrentLocation() }] } }
  if (has(q, '학생증', 'student id', '学生证', 'thẻ sinh viên')) { const f = 'f:' + tasks.idcard.place, w = tools.getQueueStatus('idcard'); return { text: `${T('aPlace', { p: pName(f), b: `${bName(placeOf(f)!.building)} ${floorName(placeOf(f)!.floor!)}` })} ${T('wait', { n: w })} (${T('status_demo')})`, btns: go(f) } }
  if (has(q, '오늘', 'today', '今天', 'hôm nay', '다음', 'next', '下节', 'tiếp theo', '출발', 'leave', '出发', 'nên đi')) { tools.getTimetable(); const a = advise(), l = pending(); return has(q, '오늘', 'today', '今天', 'hôm nay') && l.length ? { ...a, text: `${a.text}\n${T('aCheck', { n: l.length, l: l.map(t => nm(tasks[t].name, L)).join(', ') })}` } : a }
  const term = tools.translateCampusTerm(raw.trim()); if (term && L !== 'ko') return { text: term.term.join(' · ') + (term.review ? ` (${T('status_unknown')})` : ''), btns: [] }
  const clean = raw.replace(/(은|는|이|가)?\s*(어디(야|예요|에 있어|있어)?|가는 길|위치|알려\s?줘|안내해\s?줘|찾아\s?줘)\??|where is|how (do i|to) get to|the |在哪里?？?|ở đâu\??|[?？]/gi, ' ').trim()
  const hit = clean && search(s.world.places, clean, 1)[0]
  if (hit && hit.s > 44) { const p = hit.p; if (p.building) tools.getBuildingInfo(p.building); const e = tools.calculateETA(p.id); return { text: `${p.building && p.kind !== 'building' ? T('aPlace', { p: pName(p.id), b: bName(p.building) + (p.floor != null ? ' ' + floorName(p.floor) : '') }) : pName(p.id)}${e ? ` ${e.m}m · ${T('min', { n: e.min })}` : ''}`, btns: go(p.id) } }
  return { text: T('aSorry'), btns: [] }
}
