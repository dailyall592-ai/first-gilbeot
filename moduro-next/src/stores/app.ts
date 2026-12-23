import { create } from 'zustand'
import type { Here, Incidents, Lang, Mode, Pt, Route } from '../types'
import { EMPTY, goalNodes, makeWorld, nm, people, qr as QR, tasks, type Overrides, type World } from '../services/data'
import { along, findRoute, lv, NO_INCIDENT, OUT, SPEED } from '../navigation/graph'
import { dist, inside } from '../utils/geo'
import { BCP, tr } from '../i18n'
import { parseQR } from '../services/qr'
import type { BeaconState } from '../beacon/types'

export type Page = 'home' | 'map' | 'ai' | 'plan' | 'me' | 'admin' | 'sources' | 'cards'
export type View = '2d' | '25d' | '3d'
interface PerUser { done: string[]; favs: string[]; recents: string[]; order: string[] | null; mode: Mode; speed: number | null; margin: number; lang: Lang }
export interface Note { id: number; text: string; kind: 'info' | 'warn' | 'ok'; t: number }
export interface Trip { d: number; playing: boolean; rate: number }
interface S {
  user: string | null; per: Record<string, PerUser>; page: Page; lang: Lang
  prefs: { voice: boolean; vrate: number; big: boolean; contrast: boolean; dark: boolean; reduce: boolean; glass?: boolean }
  clock: { virtual: boolean; min: number }; tick: number
  view: View; sel: { b: string | null; f: number | null; r: string | null }; fit: number
  here: Here; dest: string | null; world: World; ov: Overrides; demo: boolean
  inc: Incidents; route: Route | null; alt: Route | null; partial: boolean; noAccess: boolean
  trip: Trip | null; ar: boolean; sheet: null | 'qr' | 'photo' | 'route'; picking: null | 'here'
  notes: Note[]; toast: Note | null; log: { t: string; name: string; out: string }[]; alarm: string | null; gps: boolean; scenario: { id: number; step: number; auto: boolean } | null; panel: boolean
  beacon: BeaconState | null
}
const KEY = 'moduro-next/v1'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null } }
const fresh = (l: Lang): PerUser => ({ done: [], favs: [], recents: [], order: null, mode: 'walk', speed: null, margin: 5, lang: l })
const saved = load() ?? {}
const ov0: Overrides = { ...EMPTY, ...saved.ov }
const gatePos = (w: World): Here => ({ at: w.graph.nodes.get('gate')!.at, level: OUT, method: 'start', acc: null, time: Date.now(), label: 'n:gate' })
const w0 = makeWorld(ov0, true)
const START = 520
export const useApp = create<S>(() => ({
  user: saved.user ?? null, per: saved.per ?? {}, page: 'home', lang: saved.lang ?? 'ko',
  prefs: { voice: true, vrate: 1, big: false, contrast: false, dark: false, reduce: false, ...saved.prefs },
  clock: { virtual: true, min: START }, tick: 0, view: '2d', sel: { b: null, f: null, r: null }, fit: 0,
  here: gatePos(w0), dest: null, world: w0, ov: ov0, demo: true, inc: NO_INCIDENT, route: null, alt: null, partial: false, noAccess: false,
  trip: null, ar: false, sheet: null, picking: null, notes: [], toast: null, log: [], alarm: null, gps: false, scenario: null, panel: false, beacon: null
}))
export const get = useApp.getState
const set = useApp.setState
let last = ''
useApp.subscribe(s => { const j = JSON.stringify({ user: s.user, per: s.per, lang: s.lang, prefs: s.prefs, ov: s.ov }); if (j !== last) { last = j; try { localStorage.setItem(KEY, j) } catch { /* 저장이 막힌 환경에서도 동작 */ } } })

export const T = (k: string, v?: Record<string, string | number>) => tr(get().lang, k, v)
export const me = (s = get()) => people.find(p => p.id === s.user) ?? people[0]
const NOBODY = fresh('ko')
export const per = (s = get()): PerUser => (s.user && s.per[s.user]) || NOBODY
export const now = (s = get()) => s.clock.virtual ? s.clock.min : new Date().getHours() * 60 + new Date().getMinutes()
export const hm = (m: number) => { const x = Math.floor(m); return `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }
export const placeOf = (id: string | null, s = get()) => id ? s.world.places.find(p => p.id === id) : undefined
export const bName = (id: string | undefined, l = get().lang, s = get()) => { const b = s.world.buildings.find(x => x.id === id); return b ? (l === 'ko' ? b.name[0] : `${b.name[0]} ${nm(b.name, l)}`) : '' }
/** 처음 보여 줄 층: 1층이 있으면 1층 */
export const firstFloor = (fs: number[]) => fs.includes(1) ? 1 : Math.min(...fs)
export const floorName = (f: number, l = get().lang) => f < 0 ? tr(l, 'base', { f: -f }) : tr(l, 'fl', { f })
/** 외국어에서는 표지판과 비교할 수 있게 한국어 이름을 함께 보여 준다 */
export const pName = (id: string | null, s = get()) => { const p = placeOf(id, s); if (!p) return ''; return s.lang === 'ko' ? p.name[0] : `${nm(p.name, s.lang)} (${p.name[0]})` }
export const where = (h: Here, s = get()) => { const p = placeOf(h.label, s); if (p) return pName(h.label, s); if (h.level === OUT) return tr(s.lang, 'outdoor'); const [b, f] = h.level.split(':'); return `${bName(b, s.lang, s)} ${floorName(+f, s.lang)}` }

let nid = 0
export function notify(text: string, kind: Note['kind'] = 'info', speak = false) {
  const n = { id: ++nid, text, kind, t: now() }
  set(s => ({ notes: [n, ...s.notes].slice(0, 30), toast: n }))
  setTimeout(() => { if (get().toast?.id === n.id) set({ toast: null }) }, 5000)
  if (speak) say(text)
}
let spoken = ''
export function say(text: string, force = false) {
  const s = get(); spoken = text; if ((!s.prefs.voice && !force) || typeof speechSynthesis === 'undefined') return
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = BCP[s.lang]; u.rate = s.prefs.vrate; const v = speechSynthesis.getVoices().find(x => x.lang.replace('_', '-').startsWith(s.lang)); if (v) u.voice = v; speechSynthesis.speak(u) } catch { /* 음성이 없으면 글로만 안내 */ }
}
export const repeat = () => say(spoken, true)
export const opt = (s = get(), avoidStairs = false) => ({ mode: per(s).mode, speed: per(s).speed ?? SPEED[per(s).mode], inc: { ...s.inc, closedEdges: [...s.inc.closedEdges, ...s.ov.closed] }, avoidStairs })
export const pos = (s = get()) => { if (s.trip && s.route) { const a = along(s.route, s.trip.d); return { at: a.at, level: a.level, heading: a.heading } } return { at: s.here.at, level: s.here.level, heading: null as number | null } }

/** 위치·목적지·이동 방식·센서가 바뀔 때마다 부르는 단일 재계산 지점 */
export function recalc(announce = false) {
  const s = get(), before = s.route
  if (!s.dest) return set({ route: null, alt: null, trip: null, partial: false, noAccess: false })
  const g = goalNodes(s.world, s.dest), from = s.here
  const route = findRoute(s.world.graph, from, g.nodes, opt(s)), alt = findRoute(s.world.graph, from, g.nodes, opt(s, true))
  const strict = ['wheel', 'nostairs', 'crutch'].includes(per(s).mode)
  set({ route, alt, partial: g.partial, noAccess: !route && strict, trip: s.trip && route ? { ...s.trip, d: 0 } : null })
  if (announce) { if (!route) notify(T(strict ? 'noaccess' : 'noroute'), 'warn', true); else if (before) notify(T('rerouted', { a: Math.ceil(before.seconds / 60), b: Math.ceil(route.seconds / 60) }), 'info', true) }
}
const upd = (f: (p: PerUser) => Partial<PerUser>) => set(s => s.user ? { per: { ...s.per, [s.user]: { ...per(s), ...f(per(s)) } } } : {})
const tween = () => { const s = get(); if (s.trip && s.route) { const p = along(s.route, s.trip.d); set({ here: { ...s.here, at: p.at, level: p.level, method: s.beacon?.fix && p.level !== OUT ? 'beacon' : 'sim', time: Date.now(), label: '' } }) } }

export const act = {
  login(id: string) { const p = people.find(x => x.id === id)!; const s = get(); const u = s.per[id] ?? fresh(p.lang); set({ user: id, per: { ...s.per, [id]: u }, lang: u.lang, page: 'home', here: gatePos(s.world), dest: null, trip: null, route: null, ar: false, sel: { b: null, f: null, r: null } }); const c = nextClass(); if (c) act.dest(c[4]) },
  logout() { set({ user: null, ar: false, trip: null }) },
  page(page: Page) { set({ page, sheet: null }) },
  lang(lang: Lang) { set({ lang }); upd(() => ({ lang })) },
  pref(p: Partial<S['prefs']>) { set(s => ({ prefs: { ...s.prefs, ...p } })) },
  mode(mode: Mode) { upd(() => ({ mode, speed: null })); recalc(true) },
  speed(speed: number) { upd(() => ({ speed })); recalc() },
  margin(margin: number) { upd(() => ({ margin })) },
  view(view: View) { set({ view }) },
  campus() { set(s => ({ sel: { b: null, f: null, r: null }, fit: s.fit + 1 })) },
  building(b: string | null) { set(s => ({ sel: { b, f: null, r: null }, fit: s.fit + 1 })) },
  floor(f: number | null) { set(s => ({ sel: { ...s.sel, f, r: null } })) },
  indoor() { const s = get(), fs = s.world.plans.filter(p => p.building === s.sel.b).map(p => p.floor); if (fs.length) set({ sel: { ...s.sel, f: s.sel.f ?? firstFloor(fs), r: null }, fit: s.fit + 1 }) },
  room(id: string) { const s = get(), r = s.world.rooms.get(id); if (r) set({ sel: { b: r.plan.building, f: r.plan.floor, r: id }, page: 'map', fit: s.sel.b === r.plan.building && s.sel.f != null ? s.fit : s.fit + 1 }) },
  show(id: string, remember = true) {
    const s = get(), p = placeOf(id); if (!p) return
    if (remember) upd(u => ({ recents: [id, ...u.recents.filter(x => x !== id)].slice(0, 8) }))
    set({ page: 'map' })
    if (p.kind === 'room' && s.world.rooms.has(id.slice(2))) act.room(id.slice(2))
    else if (p.building) set({ sel: { b: p.building, f: null, r: null }, fit: s.fit + 1 })
    else set({ sel: { b: null, f: null, r: null }, fit: s.fit + 1 })
  },
  dest(id: string | null) { set({ dest: id, trip: null }); recalc() },
  here(h: Omit<Here, 'time'>) { set({ here: { ...h, time: Date.now() }, trip: null, picking: null }); recalc(); arrivedCheck() },
  hereAtPlace(id: string, method: Here['method'] = 'manual') { const w = get().world, g = goalNodes(w, id).nodes[0], n = g && w.graph.nodes.get(g); if (n) act.here({ at: n.at, level: n.level, method, acc: method === 'qr' ? 1 : 5, label: id }) },
  pin(at: Pt, level: string) { let label = ''; if (level !== OUT) { const pl = get().world.plans.find(p => lv(p.building, p.floor) === level); const r = pl?.rooms.find(r => inside(at, r.poly)); if (r?.door) { label = 'r:' + r.id; at = r.door } } act.here({ at, level, method: 'manual', acc: null, label }) },
  fav(id: string) { upd(u => ({ favs: u.favs.includes(id) ? u.favs.filter(x => x !== id) : [id, ...u.favs] })) },
  done(id: string) { upd(u => ({ done: u.done.includes(id) ? u.done.filter(x => x !== id) : [...u.done, id] })) },
  order(order: string[]) { upd(() => ({ order })); const n = order.find(x => !per().done.includes(x)); if (n && tasks[n].place) act.dest('f:' + tasks[n].place) },
  go() { const s = get(); if (!s.dest) return; if (!s.route) recalc(); set({ page: 'map', sheet: 'route', fit: s.fit + 1 }) },
  startTrip(ar = false) { const s = get(); if (!s.route) return notify(T(s.noAccess ? 'noaccess' : 'noroute'), 'warn', true); set({ trip: { d: 0, playing: !ar || s.demo, rate: 4 }, ar, page: 'map', sheet: null }); announceStep(true) },
  trip(t: Partial<Trip>) { set(s => s.trip ? { trip: { ...s.trip, ...t } } : {}) },
  move(m: number) { const s = get(); if (!s.trip || !s.route) return; const d = Math.max(0, Math.min(s.route.length, s.trip.d + m)); set({ trip: { ...s.trip, d } }); follow(); announceStep(); if (d >= s.route.length - .3) arrive() },
  /** 비콘이 계산한 진행 거리로 옮긴다. 도착 판단은 비콘 쪽에서 한다. */
  track(d: number) { const s = get(); if (!s.trip || !s.route) return; set({ trip: { ...s.trip, d: Math.max(0, Math.min(s.route.length, d)) } }); follow(); announceStep() },
  /** 안내를 이어 가면서 현재 위치만 바로잡고 다시 계산한다 */
  refix(h: Omit<Here, 'time'>) { set({ here: { ...h, time: Date.now() } }); recalc(); const s = get(); if (s.dest && !s.route) notify(T(s.noAccess ? 'noaccess' : 'noroute'), 'warn', true); else announceStep(true) },
  endTrip() { tween(); set({ trip: null, ar: false }); recalc() },
  ar(ar: boolean) { set({ ar }) },
  inc(p: Partial<Incidents>) { tween(); set(s => ({ inc: { ...s.inc, ...p } })); recalc(true) },
  clock(min: number, virtual = true) { set({ clock: { virtual, min } }); checkAlarm() },
  demoIndoor(demo: boolean) { const world = makeWorld(get().ov, demo); const s = get(); const sel = s.sel.f != null && !world.plans.some(p => p.building === s.sel.b) ? { ...s.sel, f: null, r: null } : s.sel; set({ demo, world, sel, ...(s.here.level !== OUT && !demo ? { here: gatePos(world) } : {}) }); recalc() },
  overrides(ov: Overrides) { set({ ov, world: makeWorld(ov, get().demo) }); recalc() },
  scan(text: string): boolean {
    const id = parseQR(text); if (!id) { notify(T('qrBad'), 'warn'); return false }
    const s = get(), it = QR.items.find(i => i.id === id)!, place = s.ov.qr[id] ?? it.place
    if (!place) { notify(`${T('qrUnknown', { q: id })} ${'why' in it && it.why ? it.why : ''}`, 'warn'); return false }
    const dest = s.dest; act.hereAtPlace(place, 'qr'); set({ sheet: null, page: 'map' }); act.show(place, false); set({ dest })
    notify(T('qrOk', { p: pName(place) }), 'ok')
    if (dest && dest === place) { arrive(); return true }
    recalc(); if (dest && get().route) act.startTrip(true); return true
  },
  reset() { try { localStorage.removeItem(KEY) } catch { /* noop */ } const w = makeWorld(EMPTY, true); set({ user: null, per: {}, lang: 'ko', ov: EMPTY, world: w, here: gatePos(w), dest: null, route: null, alt: null, trip: null, inc: NO_INCIDENT, clock: { virtual: true, min: START }, notes: [], log: [], demo: true, ar: false, alarm: null, scenario: null, beacon: null, prefs: { voice: true, vrate: 1, big: false, contrast: false, dark: false, reduce: false } }) },
  resetDemo() { const s = get(); set({ inc: NO_INCIDENT, clock: { virtual: true, min: START }, here: gatePos(s.world), trip: null, ar: false, sel: { b: null, f: null, r: null }, fit: s.fit + 1, view: '2d', sheet: null, alarm: null, beacon: null }); recalc() }
}
/** 수업 목록. 강의실 변경 이벤트가 켜지면 첫 수업 장소가 바뀐다. */
export function classes(s = get()) { return me(s).classes.map((c, i) => s.inc.roomChange && i === 0 ? [c[0], c[1], c[2], c[3], c[4] === 'r:3203' ? 'r:2404' : 'r:3203'] as typeof c : c) }
export function nextClass(s = get()) { const n = now(s); return classes(s).find(c => c[1] > n) }
export function departure(s = get()) {
  const c = nextClass(s); if (!c) return null
  const r = s.dest === c[4] && s.route ? s.route : findRoute(s.world.graph, s.here, goalNodes(s.world, c[4]).nodes, opt(s)); if (!r) return { c, r: null, leave: 0, mins: 0, arrive: 0 }
  const mins = Math.ceil(r.seconds / 60); return { c, r, mins, leave: c[1] - mins - per(s).margin, arrive: now(s) + mins }
}
export const stepText = (st: { type: string; dist: number; floor?: number; name?: string }) => T(st.type, { d: Math.max(1, Math.round(st.dist)), f: st.floor ?? '', b: st.name ? bName(st.name) : '' })
let lastStep = ''
function announceStep(force = false) { const s = get(); if (!s.trip || !s.route) return; const st = s.route.steps.filter(x => x.at <= s.trip!.d + 3).pop()!; const k = `${st.type}${st.at}`; if (force || k !== lastStep) { lastStep = k; if (st.type !== 'arrive') say(stepText(st)) } }
function follow() { const s = get(), p = pos(s); if (p.level === OUT) { if (s.sel.f != null) set({ sel: { b: null, f: null, r: null } }) } else { const [b, f] = p.level.split(':'); if (s.sel.b !== b || s.sel.f !== +f) set({ sel: { b, f: +f, r: s.dest?.startsWith('r:') && s.world.rooms.get(s.dest.slice(2))?.plan.floor === +f ? s.dest.slice(2) : null } }) } }
function arrive() { const s = get(); tween(); if (s.dest) set(x => ({ here: { ...x.here, label: s.dest! } })); set({ trip: null, ar: false, route: null, alt: null, dest: null }); notify(`${T('arrive')} · ${pName(s.dest)}${s.partial ? ' · ' + T('partial') : ''}`, 'ok', true) }
function arrivedCheck() { const s = get(); if (!s.dest || !s.route || s.here.method !== 'gps') return; if (s.route.length < 12) arrive() }
export function checkAlarm() { const s = get(); if (!s.alarm) return; const d = departure(s); if (!d?.r || d.c[0] !== s.alarm) return; const left = d.leave - now(s); const fire = (t: string) => { notify(t, left <= 0 ? 'warn' : 'info', true); try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('MODURO', { body: t }) } catch { /* 앱 안 알림으로 충분 */ } }; const late = d.arrive - d.c[1]; if (late > 0) { fire(T('aLate', { t: hm(d.arrive), n: late })); set({ alarm: null }) } else if (left <= 0) { fire(`${T('aNow')} ${d.c[3][{ ko: 0, en: 1, zh: 2, vi: 3 }[s.lang]]}`); set({ alarm: null }) } else if (left <= 10) fire(T('notifyLeave', { l: hm(d.leave), c: nm(d.c[3], s.lang) })) }

let gpsId: number | null = null, prev: Route | null = null
export function gps(on: boolean) {
  if (gpsId != null) { navigator.geolocation.clearWatch(gpsId); gpsId = null }
  set({ gps: false }); if (!on) return
  if (!('geolocation' in navigator)) return notify(T('gpsoff'), 'warn')
  set({ gps: true })
  gpsId = navigator.geolocation.watchPosition(async g => {
    const { toLocal } = await import('../utils/geo'); const at = toLocal(g.coords.latitude, g.coords.longitude), acc = g.coords.accuracy
    if (Math.hypot(at[0], at[1]) > 1500) { notify(T('gpsfar'), 'warn'); return gps(false) }
    if (acc > 25) notify(T('gpsweak', { n: Math.round(acc) }), 'warn')
    const old = get().here, k = old.method === 'gps' ? Math.min(1, 8 / Math.max(8, acc)) * .6 + .4 : 1, sm: Pt = [old.at[0] + (at[0] - old.at[0]) * k, old.at[1] + (at[1] - old.at[1]) * k]
    prev = get().route; const off = prev && Math.min(...prev.pts.map(p => dist(p.at, sm))) > 30
    act.here({ at: sm, level: OUT, method: 'gps', acc, label: '' }); if (off) notify(T('rerouted', { a: Math.ceil(prev!.seconds / 60), b: Math.ceil((get().route?.seconds ?? 0) / 60) }), 'info', true)
  }, () => { gps(false); notify(T('gpsoff'), 'warn') }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 })
}
setInterval(() => { const s = get(); if (!s.clock.virtual) { set({ tick: s.tick + 1 }); checkAlarm() } }, 30000)
