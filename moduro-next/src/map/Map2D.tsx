import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Building, Pt } from '../types'
import { act, bName, firstFloor, floorName, get, pos, useApp } from '../stores/app'
import { campus, nm } from '../services/data'
import { lv, OUT } from '../navigation/graph'
import { centroid, inside } from '../utils/geo'
import { beaconsOn } from '../beacon/engine'
import { gateHeight, Slopes, terLabels, Under, useContours } from '../terrain/Layer'
import { tapGround, useTer } from '../terrain/store'

/** 지형을 켜면 둘레 산까지 보이게 더 멀리 볼 수 있다 */
const far = () => useTer.getState().on ? .13 : .5

/** 통로에서 바깥쪽으로 m만큼 더 나간 자리. 이름표를 여기에 놓아 방을 덜 가린다 */
const beyond = (x: { at: Pt; floor: Pt[] }, m: number): Pt => { const c = centroid(x.floor), d = Math.hypot(x.at[0] - c[0], x.at[1] - c[1]) || 1; return [x.at[0] + (x.at[0] - c[0]) / d * m, x.at[1] + (x.at[1] - c[1]) / d * m] }
export interface Cam { x: number; y: number; s: number; rot: number }
export interface Proj { p: (q: Pt, z?: number) => Pt; inv: (sx: number, sy: number) => Pt; s: number; rot: number }
const LAND: Record<string, [string, string]> = { track: ['Sports field', 'Sân vận động'], garden: ['Garden', 'Vườn'], futsal: ['Futsal court', 'Sân futsal'], 'lot-uam': ['Uam parking', 'Bãi xe Uam'], 'lot-north': ['Seolsan parking', 'Bãi xe Seolsan'] }
const R = Math.PI / 180
const FILL: Record<string, string> = { boundary: 'var(--m-campus)', forest: 'var(--m-forest)', green: 'var(--m-green)', track: 'var(--m-track)', field: 'var(--m-field)', court: 'var(--m-court)', parking: 'var(--m-lot)' }
export const mapApi: { zoom: (k: number) => void; north: () => void; rotate: (d: number) => void; locate: () => void } = { zoom() {}, north() {}, rotate() {}, locate() {} }

export default function Map2D({ tilt = 0, overlay, onTap, plain, pop, hidden }: { /** 걷는 화면에 가려져 있을 때: 지형은 그리지 않는다 */ hidden?: boolean; pop?: (pr: Proj & { w: number; h: number }) => ReactNode; tilt?: number; overlay?: (pr: Proj) => ReactNode; onTap?: (p: Pt, pr: Proj) => void; plain?: boolean }) {
  const el = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 800, h: 600 })
  const [cam, setCam] = useState<Cam>({ x: 0, y: -60, s: 1.2, rot: 0 }), camR = useRef(cam); camR.current = cam
  const s = useApp(), { world: W, sel, lang, route, picking } = s, anim = useRef(0), aim = useRef<Cam | null>(null), follow = useRef(true), ready = useRef(false)
  useLayoutEffect(() => { const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); ro.observe(el.current!); return () => ro.disconnect() }, [])
  const ct = Math.cos(tilt * R), st = Math.sin(tilt * R)
  const c = Math.cos(cam.rot * R), n = Math.sin(cam.rot * R)
  const p = (q: Pt, z = 0): Pt => { const dx = q[0] - cam.x, dy = q[1] - cam.y; return [size.w / 2 + (dx * c - dy * n) * cam.s, size.h / 2 - (dx * n + dy * c) * cam.s * ct - z * cam.s * st] }
  const inv = (sx: number, sy: number): Pt => { const a = (sx - size.w / 2) / cam.s, b = (size.h / 2 - sy) / cam.s / ct; return [cam.x + a * c + b * n, cam.y - a * n + b * c] }
  const pr: Proj = { p, inv, s: cam.s, rot: cam.rot }
  const path = (l: Pt[], z = 0, close = true) => 'M' + l.map(q => { const [x, y] = p(q, z); return x.toFixed(1) + ' ' + y.toFixed(1) }).join('L') + (close ? 'Z' : '')

  /** 통로 이름표 자리: 계단을 가리지 않게 조금 위에, 화면 끝에 걸리면 안쪽으로 */
  const signAt = (x: { at: Pt; floor: Pt[] }): Pt => { const [a, b] = p(beyond(x, 4)), e = size.w - 58; return [a > e && a < e + 70 ? e : a, b - 26] }
  const plan = sel.f != null ? W.plans.find(x => x.building === sel.b && x.floor === sel.f) : undefined
  const ter = useTer(), T = ter.on && !plain && !hidden, con = useContours(T && ter.contour && !plan, cam.s, cam.x, cam.y, size.w, size.h)
  const fly = useCallback((to: Partial<Cam>) => {
    cancelAnimationFrame(anim.current); const a = { ...camR.current }, b = { ...(aim.current ?? a), ...to }, t0 = performance.now(), d = get().prefs.reduce || !ready.current ? 0 : 420; ready.current = true; b.rot = a.rot + ((b.rot - a.rot) % 360 + 540) % 360 - 180; aim.current = b
    const f = (t: number) => { const k = d ? Math.min(1, (t - t0) / d) : 1, e = 1 - (1 - k) ** 3; setCam({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, s: a.s * (b.s / a.s) ** e, rot: a.rot + (b.rot - a.rot) * e }); if (k < 1) anim.current = requestAnimationFrame(f); else aim.current = null }
    anim.current = requestAnimationFrame(f)
  }, [])
  const fitTo = useCallback((pts: Pt[], pad = 60, max = 14, rot = 0) => {
    const r = rot * R, co = Math.cos(r), si = Math.sin(r), q = pts.map(([x, y]) => [x * co - y * si, x * si + y * co]), xs = q.map(v => v[0]), ys = q.map(v => v[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = size.w, h = size.h, side = !plain && w < 900 && w >= 560 && h <= 500, mob = w < 900 && !side && !plain
    const inn = get().sel.f != null, left = plain ? 0 : w >= 900 ? 346 : side ? 345 : inn ? 62 : 0, right = !plain && (w >= 900 || side) ? 86 : 0, top = mob ? (document.querySelector('.head')?.getBoundingClientRect().bottom ?? 158) + 34 : 40, bot = mob ? Math.min(h * .62, (document.querySelector('.low')?.clientHeight ?? 370) + 14) : 40, sc = Math.min(max, (w - left - right - pad * 1.4) / Math.max(8, x1 - x0), (h - top - bot) / Math.max(8, (y1 - y0) * ct))
    const mx = (x0 + x1) / 2 - (left - right) / 2 / sc, my = (y0 + y1) / 2 - (bot - top) / 2 / sc / ct; fly({ x: mx * co + my * si, y: -mx * si + my * co, s: sc, rot })
  }, [size.w, size.h, ct, fly, plain])
  const doFit = useCallback(() => {
    const a = get(), b = a.sel.b && a.world.buildings.find(x => x.id === a.sel.b)
    if (a.sheet === 'route' && a.route && a.sel.f == null) return fitTo(a.route.pts.map(q => q.at), 90, 6)
    const pl = b && a.sel.f != null && a.world.plans.find(x => x.building === b.id && x.floor === a.sel.f)
    if (pl) return fitTo([...pl.rooms.flatMap(x => x.poly), ...(pl.blocks ?? []).flat(), ...(pl.halls ?? []).flat(), ...pl.verticals.flatMap(v => v.poly ?? []), ...(pl.exits ?? []).flatMap(x => [...x.floor, ...(x.stair ?? []), beyond(x, 8)])], 30, 16, pl.rot ?? 0)
    if (b) return fitTo(b.polys.flat(), a.sel.f != null ? 50 : 160, a.sel.f != null ? 14 : 6)
    fitTo(a.world.buildings.flatMap(x => x.polys.flat()), 30)
  }, [fitTo])
  const lastFit = useRef<string>('')
  useEffect(() => { const k = `${s.fit}|${size.w > 0 ? Math.round(size.w / 80) : 0}`; if (k !== lastFit.current) { lastFit.current = k; doFit() } }, [s.fit, size.w, size.h, doFit])
  useEffect(() => { mapApi.zoom = k => fly({ s: Math.max(far(), Math.min(40, camR.current.s * k)) }); mapApi.north = () => fly({ rot: 0 }); mapApi.rotate = d => fly({ rot: camR.current.rot + d }); mapApi.locate = () => { const q = pos(), o = q.level === OUT, [b, f] = q.level.split(':'); follow.current = true; useApp.setState({ sel: o ? { b: null, f: null, r: null } : { b, f: +f, r: null } }); fly({ x: q.at[0], y: q.at[1], s: o ? 3 : 9 }) } }, [fly])
  // 층이 바뀌면 그 도면의 방향으로 돌린다
  const face = plan?.rot ?? 0; useEffect(() => { if (Math.abs(camR.current.rot - face) > .5) fly({ rot: face }) }, [face]); const going = !!s.trip; useEffect(() => { follow.current = true }, [going, s.trip?.playing])
  // 이동 중에는 현재 위치를 따라간다
  const P = pos(s); useEffect(() => { if (s.trip?.playing && follow.current) setCam(k => ({ ...k, x: k.x + (P.at[0] - k.x) * .25, y: k.y + (P.at[1] - k.y) * .25, s: k.s + (Math.max(k.s, P.level === OUT ? 3 : 9) - k.s) * .1 })) }, [s.trip?.d])

  const ptr = useRef(new Map<number, Pt>()), g = useRef<{ cam: Cam; mid: Pt; d: number; a: number; moved: boolean } | null>(null)
  const xy = (e: { clientX: number; clientY: number }): Pt => { const r = el.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const begin = () => { const v = [...ptr.current.values()], a = v[0], b = v[1] ?? a; g.current = { cam: camR.current, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]), moved: g.current?.moved ?? false } }
  const down = (e: React.PointerEvent) => { if ((e.target as Element).closest('[data-grab]')) return; cancelAnimationFrame(anim.current); aim.current = null; ptr.current.set(e.pointerId, xy(e)); if (ptr.current.size === 1) g.current = null; begin() }
  const move = (e: React.PointerEvent) => {
    if (!ptr.current.has(e.pointerId) || !g.current) return; ptr.current.set(e.pointerId, xy(e)); const v = [...ptr.current.values()], a = v[0], b = v[1] ?? a, G = g.current
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (Math.hypot(mid[0] - G.mid[0], mid[1] - G.mid[1]) > 5 || v.length > 1) { if (!G.moved) try { el.current!.setPointerCapture(e.pointerId) } catch { /* noop */ } G.moved = true; follow.current = false }
    if (!G.moved) return
    let { s: sc, rot } = G.cam
    if (v.length > 1 && G.d > 10) { sc = Math.max(far(), Math.min(40, sc * Math.hypot(a[0] - b[0], a[1] - b[1]) / G.d)); const da = (Math.atan2(b[1] - a[1], b[0] - a[0]) - G.a) / R; if (Math.abs(da) > 8 && Math.abs(da) < 180) rot -= da - Math.sign(da) * 8 }
    if (e.shiftKey && v.length === 1) return setCam({ ...G.cam, rot: G.cam.rot - (mid[0] - G.mid[0]) * .4 })
    const co = Math.cos(rot * R), si = Math.sin(rot * R), dx = (mid[0] - G.mid[0]) / sc, dy = -(mid[1] - G.mid[1]) / sc / ct
    setCam({ s: sc, rot, x: G.cam.x - (dx * co + dy * si), y: G.cam.y - (-dx * si + dy * co) })
  }
  const up = (e: React.PointerEvent) => {
    if (!ptr.current.delete(e.pointerId)) return; const G = g.current; if (ptr.current.size) return begin()
    if (G && !G.moved && e.type === 'pointerup') tap(xy(e)); g.current = null; if (G?.moved) zoomLevel()
  }
  const zoomLevel = () => { if (plain) return; const a = get(), k = camR.current.s; if (a.sel.b && a.sel.f == null && k > 9 && !a.trip) { const has = a.world.plans.some(x => x.building === a.sel.b); if (has) { const f = firstFloor(a.world.plans.filter(x => x.building === a.sel.b).map(x => x.floor)); useApp.setState({ sel: { ...a.sel, f, r: null } }) } } else if (a.sel.f != null && k < 1.4 && !a.trip) useApp.setState({ sel: { ...a.sel, f: null, r: null } }) }
  const wheelT = useRef(0)
  const wheel = (e: React.WheelEvent) => { cancelAnimationFrame(anim.current); aim.current = null; follow.current = false; const [mx, my] = xy(e), q = inv(mx, my), k = Math.max(far(), Math.min(40, cam.s * Math.exp(-e.deltaY * .0015))), a = (mx - size.w / 2) / k, b = (size.h / 2 - my) / k / ct; setCam({ ...cam, s: k, x: q[0] - (a * c + b * n), y: q[1] - (-a * n + b * c) }); clearTimeout(wheelT.current); wheelT.current = window.setTimeout(zoomLevel, 180) }
  const tap = ([sx, sy]: Pt) => {
    const q = inv(sx, sy); if (onTap) return onTap(q, pr)
    const a = get(), plan = a.sel.f != null && a.world.plans.find(x => x.building === a.sel.b && x.floor === a.sel.f)
    // 통로 이름표를 누르면 옆 건물의 이어진 층으로
    if (plan && !a.trip) { const x = plan.exits?.find(x => { const [u, v] = signAt(x); return Math.abs(u - sx) < 60 && Math.abs(v - sy) < 20 }); if (x) return useApp.setState({ sel: { b: x.to[0], f: x.to[1], r: null }, fit: a.fit + 1 }) }
    if (a.picking === 'here' && !plan) { const b = a.world.buildings.find(b => b.polys.some(k => inside(q, k))), fs = a.world.plans.filter(x => x.building === b?.id).map(x => x.floor); if (b && fs.length) return useApp.setState({ sel: { b: b.id, f: firstFloor(fs), r: null }, fit: a.fit + 1 }); if (b) return act.hereAtPlace('b:' + b.id) }
    if (a.picking === 'here') return act.pin(q, plan ? lv(plan.building, plan.floor) : OUT)
    if (T && ter.meas && !plan) return tapGround(q)
    if (plan) { const r = plan.rooms.find(x => inside(q, x.poly)); if (r) return useApp.setState({ sel: { ...a.sel, r: r.id } }); if ([...a.world.buildings.find(b => b.id === a.sel.b)!.polys, ...(plan.halls ?? []), ...(plan.blocks ?? [])].some(k => inside(q, k))) return useApp.setState({ sel: { ...a.sel, r: null } }) }
    // 입체 표시에서는 지붕을 눌러도 선택된다
    const near = [...a.world.buildings].reverse().find(b => b.polys.some(k => inside(q, k) || (tilt && inside(inv(sx, sy + b.h * cam.s * st), k))))
    if (T) useTer.setState({ spot: null })
    if (T && !near && !a.sel.b && !a.trip) return tapGround(q)
    if (near) act.building(near.id); else if (a.sel.b) useApp.setState({ sel: { b: null, f: null, r: null } })
  }

  const order = [...W.buildings].sort((a, b) => p(centroid(a.polys[0]))[1] - p(centroid(b.polys[0]))[1])
  const lineW = (m: number, min: number) => Math.max(min, m * cam.s)
  const box = (l: Pt[], h: number, key: string, cls: string) => {
    if (!tilt || h <= 0) return <path key={key} d={path(l)} className={cls} />
    const walls = l.map((a, i) => [a, l[(i + 1) % l.length]] as [Pt, Pt]).sort((x, y) => p(x[0])[1] + p(x[1])[1] - p(y[0])[1] - p(y[1])[1])
    return <g key={key} className={cls + ' box'}><path d={path(l)} className="shade" />{walls.map(([a, b], i) => { const A = p(a), B = p(b), C = p(b, h), D = p(a, h); return <path key={i} className={Math.abs(B[0] - A[0]) > Math.abs(B[1] - A[1]) ? 'wall a' : 'wall b'} d={`M${A}L${B}L${C}L${D}Z`} /> })}<path d={path(l, h)} className="roof" /></g>
  }
  // 이름표: 중요한 순서로 놓고 겹치면 숨긴다
  const used: number[][] = [], fits = (x: number, y: number, w: number, h: number) => { const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; if (b[2] < 0 || b[0] > size.w || b[3] < 0 || b[1] > size.h || used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) return false; used.push(b); return true }
  const tw = (t: string, f: number) => [...t].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? f : f * .56), 0) + 12
  const labels: ReactNode[] = [], FS = s.prefs.big ? 16 : 13
  const main = [...W.buildings].sort((a, b) => +(b.id === sel.b) - +(a.id === sel.b) || (a.no ?? 99) - (b.no ?? 99))
  const wide = T && cam.s < .42
  if (wide && !plan) { const [x, y] = p([0, 0]), t = lang === 'ko' ? '전남과학대학교' : 'Chunnam Techno Univ.'; if (fits(x, y, tw(t, 14), 22)) labels.push(<text key="univ" x={x} y={y + 5} fontSize="14" className="univ">{t}</text>) }
  if (!plan && !wide) for (const b of main) {
    const big = b.polys.reduce((x, y) => (Math.abs(area(y)) > Math.abs(area(x)) ? y : x)), [x, y] = p(centroid(big), tilt ? b.h : 0), t = nm(b.name, lang).replace(/^Tòa nhà (?=[A-Ze])/, ''), t2 = lang !== 'ko' && (cam.s > 1.8 || b.id === sel.b) ? b.name[0] : '', w = Math.max(tw(t, FS), tw(t2, FS - 2)), h = (t2 ? 2.4 : 1.4) * FS + 4
    if (fits(x, y, w, h)) labels.push(<g key={b.id} transform={`translate(${x} ${y})`} className={`lab ${b.id === sel.b ? 'on' : ''} ${sel.b && b.id !== sel.b ? 'dim' : ''}`}><text y={t2 ? -2 : FS * .36} fontSize={FS}>{t}</text>{t2 && <text y={FS} fontSize={FS - 2} className="sub">{t2}</text>}</g>)
  }
  if (!plan && !wide) { for (const [id, t] of [['gate', ['정문', 'Main gate', '正门', 'Cổng chính']]] as [string, string[]][]) { const [x, y] = p(W.graph.nodes.get(id)!.at); if (fits(x, y + 16, 60, 20)) labels.push(<g key={id} transform={`translate(${x} ${y})`} className="poi"><circle r="5" /><text y="20" fontSize={FS}>{t[{ ko: 0, en: 1, zh: 2, vi: 3 }[lang]]}{T && gateHeight(W.graph.nodes.get(id)!.at)}</text></g>) } if (cam.s > 1.6) for (const l of campus.landscape) if (l.name && ['track', 'garden', 'futsal', 'lot-uam', 'lot-north'].includes(l.id)) { const ln = lang === 'ko' ? l.name : LAND[l.id][lang === 'vi' ? 1 : 0], [x, y] = p(centroid(l.poly as Pt[])); if (fits(x, y, tw(ln, 12), 18)) labels.push(<text key={l.id} x={x} y={y} fontSize="12" className="soft">{ln}</text>) } }
  // 옆 건물로 이어지는 통로 표시. 누르면 그 층을 보여 준다
  if (plan && !s.trip) for (const x of plan.exits ?? []) { const [a, b] = signAt(x), t = `${bName(x.to[0])} ${floorName(x.to[1])}`, w = tw(t, 13) + 26; used.push([a - w / 2, b - 15, a + w / 2, b + 15]); labels.push(<g key={'x' + x.to} className="jl" transform={`translate(${a} ${b})`}><rect x={-w / 2} y="-14" width={w} height="28" rx="14" /><text x="-8" y="5" fontSize="13">{t}</text><path d={`M${w / 2 - 20}-5 ${w / 2 - 15} 0 ${w / 2 - 20} 5`} /></g>) }
  if (T && !plan) labels.push(...terLabels(pr, con, fits, ter.slope))
  if (plan) for (const r of [...plan.rooms].sort((a, b) => +(b.id === sel.r) - +(a.id === sel.r) || +a.id.startsWith('demo') - +b.id.startsWith('demo'))) { const [x, y] = p(centroid(r.poly)), num = r.no ?? (/^\d/.test(r.id) ? r.id : ''), t = num || nm(r.name, lang); const scr = r.poly.map(q => p(q)), rw = Math.max(...scr.map(q => q[0])) - Math.min(...scr.map(q => q[0])), rh = Math.max(...scr.map(q => q[1])) - Math.min(...scr.map(q => q[1])), nm1 = num ? nm(r.name, lang).replace(num, '').replace(/^호?\s*/, '') : ''; if (num && nm1 && rh > 40 && tw(nm1, 11) < rw + 4 && fits(x, y, Math.max(tw(num, 14), tw(nm1, 11)), 34)) labels.push(<g key={r.id} className={`rl ${r.id === sel.r ? 'on' : ''}`}><text x={x} y={y - 2} fontSize={14}>{num}</text><text x={x} y={y + 13} fontSize={11}>{nm1}</text></g>); else if (cam.s > (num ? 2 : 3) && fits(x, y, tw(t, 12), 18)) labels.push(<text key={r.id} x={x} y={y + 4} fontSize={num ? plan.rooms.length > 12 ? 12 : 15 : 12} className={`rl ${r.id === sel.r ? 'on' : ''}`}>{t}</text>) }

  const lvl = plan ? lv(plan.building, plan.floor) : null
  const segs: { l: Pt[]; demo: boolean; dim: boolean }[] = []
  if (route) for (let i = 1; i < route.pts.length; i++) { const a = route.pts[i - 1], b = route.pts[i], ind = b.level !== OUT || a.level !== OUT, vis = ind ? a.level === lvl || b.level === lvl : true; if (vis || !lvl) segs.push({ l: [a.at, b.at], demo: b.status === 'demo', dim: !vis }) }
  const goal = route?.pts[route.pts.length - 1], showHere = P.level === OUT ? true : lvl === P.level || !lvl
  const [hx, hy] = p(P.at)
  return <div ref={el} className={`map2d ${picking ? 'picking' : ''} ${tilt ? 'tilted' : ''} ${T ? 'ter' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} role="application" aria-label={sel.b ? bName(sel.b) : 'campus map'} tabIndex={0}
    onKeyDown={e => { const k = 60 / cam.s, d: Record<string, Pt> = { ArrowUp: [0, k], ArrowDown: [0, -k], ArrowLeft: [-k, 0], ArrowRight: [k, 0] }; if (s.trip) return; if (d[e.key]) { e.preventDefault(); fly({ x: cam.x + d[e.key][0], y: cam.y + d[e.key][1] }) } if (e.key === '+' || e.key === '=') mapApi.zoom(1.4); if (e.key === '-') mapApi.zoom(1 / 1.4) }}>
    <svg width={size.w} height={size.h}>
      <g className={plan ? 'faded' : ''}>
        {T && <Under pr={pr} con={con} />}
        {campus.landscape.map(l => <path key={l.id} d={path(l.poly as Pt[])} fill={FILL[l.kind]} className={l.kind} />)}
        {['case', 'fill'].map(k => <g key={k} fill="none" strokeLinecap="round" strokeLinejoin="round" className={k}>
          {campus.roads.map(r => <path key={r.id} d={path(r.line as Pt[], 0, false)} strokeWidth={lineW(r.kind === 'major' ? 11 : 6, 2) + (k === 'case' ? 2 : 0)} />)}
          {W.raw.edges.filter(e => e.kind === 'road').map(e => <path key={e.id} d={path([W.raw.nodes[e.a], W.raw.nodes[e.b]] as Pt[], 0, false)} strokeWidth={lineW(6, 2) + (k === 'case' ? 2 : 0)} />)}
        </g>)}
        <g className="walk" fill="none" strokeLinecap="round">{W.raw.edges.filter(e => e.kind === 'path' || (cam.s > 2.5 && e.kind === 'door')).map(e => <path key={e.id} d={path([W.raw.nodes[e.a], W.raw.nodes[e.b]] as Pt[], 0, false)} strokeWidth={Math.min(6, lineW(2, 1.2))} />)}</g>
        {T && ter.slope && !plan && <Slopes pr={pr} />}
        {s.inc.closedEdges.concat(s.ov.closed).map(id => { const e = W.raw.edges.find(x => x.id === id); return e && <path key={id} d={path([W.raw.nodes[e.a], W.raw.nodes[e.b]] as Pt[], 0, false)} className="closed" /> })}
        {campus.structures.map(b => box(b.poly as Pt[], b.kind === 'connector' ? 8 : 4, b.id, 'other'))}
        {order.filter(b => b.id !== sel.b || !plan).map(b => <g key={b.id} className={`bld ${b.id === sel.b ? 'on' : ''} ${sel.b && b.id !== sel.b ? 'dim' : ''}`}>{b.polys.map((l, i) => box(l, b.h, b.id + i, 'b'))}</g>)}
        {!plan && cam.s > 2 && W.buildings.flatMap(b => b.entrances.map(e => { const [x, y] = p(e.at); return <circle key={e.id} cx={x} cy={y} r="4.500" className="ent"><title>{bName(b.id)} · 출입구(추정)</title></circle> }))}
      </g>
      {plan && <g className="plan">
        {plan.source === 'school' ? ['edge', 'floor'].map(k => <g key={k} className={'sl-' + k}>{[...(plan.halls ?? []), ...(plan.blocks ?? []), ...plan.rooms.map(r => r.poly), ...plan.verticals.flatMap(v => v.poly ? [v.poly] : [])].map((l, i) => <path key={i} d={path(l)} />)}{k === 'floor' && (plan.halls ?? []).map((l, i) => <path key={'h' + i} d={path(l)} className="hall" />)}</g>) : W.buildings.find(b => b.id === plan.building)!.polys.map((l, i) => <path key={i} d={path(l)} className="slab" />)}
        {plan.exits?.map((x, i) => <g key={'x' + i} className="join"><path d={path(x.floor)} className="jf" />{x.stair && <g className="vert stair"><path d={path(x.stair)} />{cam.s > 5 && (() => { const [a, b] = p(centroid(x.stair)); return <text x={a} y={b + 4} fontSize={12}>{lang === 'ko' ? '계단' : lang === 'vi' ? 'Cầu thang' : 'Stairs'}</text> })()}</g>}</g>)}
        {plan.corridors.map((l, i) => <path key={i} d={path(l, 0, false)} className="corr" strokeWidth={plan.corridorWidth * cam.s} />)}
        {plan.blocks?.map((l, i) => <path key={i} d={path(l)} className="blk" />)}
        {plan.rooms.map(r => <path key={r.id} d={path(r.poly)} className={`room ${r.kind} ${r.id === sel.r ? 'on' : ''}`} />)}
        {plan.rooms.map(r => { if (!r.door) return null; const [x, y] = p(r.door); return <circle key={r.id} cx={x} cy={y} r={Math.max(3, .45 * cam.s)} className={`door ${r.id === sel.r ? 'on' : ''}`} /> })}
        {plan.verticals.map(v => { const [x, y] = p(v.poly ? centroid(v.poly) : v.at), off = v.type === 'elevator' && ((v.name === 'A' && s.inc.elevA) || (v.name === 'B' && s.inc.elevB)); return <g key={v.id} className={`vert ${v.type} ${off ? 'off' : ''}`}>{v.poly && <path d={path(v.poly)} />}<text x={x} y={y + 4} fontSize={12}>{v.type === 'elevator' ? `EV ${v.name ?? ''}${off ? ' ✕' : ''}` : cam.s > 6 ? lang === 'ko' ? '계단' : lang === 'vi' ? 'Cầu thang' : 'Stairs' : '▤'}</text></g> })}
      </g>}
      {s.beacon && lvl && (() => { const f = s.beacon.fix, top = new Set(f?.top.map(t => t.b.id)), [ax, ay] = f ? p(f.at) : [0, 0], r = Math.max(3, Math.min(6, .4 * cam.s))
        return <g className="bcns" aria-hidden="true">{f && f.level === lvl && <ellipse cx={ax} cy={ay} rx={Math.max(8, f.acc * cam.s)} ry={Math.max(8, f.acc * cam.s) * ct} className="bacc" />}
          {beaconsOn(lvl).map(b => { const [x, y] = p(b.at), on = top.has(b.id); return <g key={b.id} transform={`translate(${x} ${y})`} className={`bcn ${on ? 'on' : ''}`}>{on && <circle r={r + 4} className="bring" />}<circle r={r} /></g> })}</g> })()}
      {route && <g className="route" fill="none" strokeLinecap="round" strokeLinejoin="round">{['halo', 'line'].map(k => <g key={k} className={k}>{segs.map((x, i) => <path key={i} d={path(x.l, 0, false)} className={`${x.demo ? 'demo' : ''} ${x.dim ? 'dim' : ''}`} />)}</g>)}
        {goal && (!lvl || goal.level === lvl || goal.level === OUT) && (() => { const [x, y] = p(goal.at); return <g transform={`translate(${x} ${y})`} className="goal"><path d="M0 0c-9-11-13-16-13-23a13 13 0 0 1 26 0C13-16 9-11 0 0z" /><circle cy="-23" r="5" /></g> })()}</g>}
      {T && ter.meas && !plan && (() => { const m = ter.meas!, l = m.res?.path?.pts ?? m.pts; return <g className="meas">{l.length > 1 && <><path d={path(l, 0, false)} className="mh" /><path d={path(l, 0, false)} className="ml" /></>}{m.pts.map((q, i) => { const [x, y] = p(q); return <g key={i} transform={`translate(${x} ${y})`}><circle r="9" /><text y="4" fontSize="11">{i + 1}</text></g> })}</g> })()}
      {T && ter.spot && !plan && (() => { const [x, y] = p(ter.spot.at); return <circle cx={x} cy={y} r="5" className="spotp" /> })()}
      {labels}
      {showHere && <g className="herep" transform={`translate(${hx} ${hy})`}>{s.here.acc && s.here.method === 'gps' && !s.trip ? <circle r={s.here.acc * cam.s} className="acc" /> : null}{P.heading != null && <path d="M0-24 7-10-7-10Z" transform={`rotate(${P.heading - cam.rot})`} className="dir" />}<circle r="10" className="ring" /><circle r="6.500" className={P.level !== OUT && !lvl ? 'dot in' : 'dot'} /></g>}
      {overlay?.(pr)}
    </svg>
    {pop?.({ ...pr, w: size.w, h: size.h })}
    <div className="scale" aria-hidden="true">{(() => { const m = [5, 10, 20, 50, 100, 200].find(v => v * cam.s > 46) ?? 200; return <><i style={{ width: m * cam.s }} />{m}m</> })()}</div>
  </div>
}
const area = (l: Pt[]) => l.reduce((a, q, i) => { const b = l[(i + 1) % l.length]; return a + q[0] * b[1] - b[0] * q[1] }, 0) / 2
export type { Building }
