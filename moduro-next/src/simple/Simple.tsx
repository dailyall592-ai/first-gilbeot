import { lazy, Suspense, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from 'react'
import '../styles.css'
import './simple.css'
import Map2D, { mapApi } from '../map/Map2D'
import ArView from '../ar/ArView'
import { arView } from '../ar/view'
import { act, floorName, get, per, placeOf, pos, say, stepText, T, useApp } from '../stores/app'
import { along, nextStep, noStairs, OUT, SPEED } from '../navigation/graph'
import { beaconApi, beaconTick } from '../beacon/runtime'
import { search } from '../services/search'
import { Icon, Logo } from '../components/ui'
import { Intro, Settings } from './Front'
import { L, N } from './lang'
import type { Here, Place, Pt, Route } from '../types'
import { centroid } from '../utils/geo'
import popular from './popular.json'
import { gradeAt, outdoor, ground } from '../terrain/ground'
import { hill, MeasureCard, RouteRise, Spot, Strip, TerrainPanel } from '../terrain/Panel'
import { useTer } from '../terrain/store'
const Map3D = lazy(() => import('../map/Map3D'))

const POP = popular as Record<string, string[]>, FIRST = ['main', 'b3', 'seungji', 'uam']
const START = ['r:1106', 'r:3203', 'r:303', 'r:B201', 'r:9301']
const bn = (id?: string) => { const b = get().world.buildings.find(b => b.id === id); return b ? N(b.name) : '' }
const name = (id: string | null) => { const p = placeOf(id); return p ? N(p.name) : '' }
const gateAsk = (b: string) => L(`${bn(b)} 입구에 도착했나요?`, `Are you at the entrance of ${bn(b)}?`, `Bạn đã đến lối vào ${bn(b)} chưa?`)
const spotOf = (p?: Place) => !p ? '' : p.kind === 'building' ? L('건물 입구', 'Building entrance', 'Lối vào tòa nhà') : p.building ? `${bn(p.building)}${p.floor != null ? ' ' + floorName(p.floor) : ''}` : ''
/** 같은 곳이 시설과 방으로 두 번 나오지 않게, 엘리베이터처럼 고를 일이 없는 것은 빼고 찾는다 */
function find(q: string) {
  const seen = new Set<string>(), ok = get().world.places.filter(p => !p.id.startsWith('v:') && p.id !== 'f:library')
  return search(ok, q, 30).map(x => x.p).filter(p => { const k = p.building + ':' + p.floor + ':' + p.name[0].replace(/^[\w-]+호?\s+/, '').replace(/\s/g, ''); if (p.kind !== 'building' && seen.has(k)) return false; seen.add(k); return true }).slice(0, 6)
}
const spot = (h: Here) => { if (placeOf(h.label)) return name(h.label!); if (h.level === OUT) return T('outdoor'); const [b, f] = h.level.split(':'); return `${bn(b)} ${floorName(+f)}` }
const none = { b: null, f: null, r: null }
const go = (id: string) => { if (get().trip) act.endTrip(); act.dest(id); useApp.setState(s => ({ sel: none, sheet: 'route', picking: null, view: '2d', fit: s.fit + 1 })) }
const home = () => { if (get().trip) act.endTrip(); act.dest(null); useApp.setState(s => ({ sel: none, sheet: null, picking: null, fit: s.fit + 1 })) }
const from = (id: string) => { act.hereAtPlace(id); const d = get().dest; if (d) go(d); else useApp.setState(s => ({ sel: none, fit: s.fit + 1 })) }
const see = (b: string, f: number, r: string | null = null) => useApp.setState(x => ({ sel: { b, f, r }, view: '2d', fit: x.fit + 1 }))
const fl = (f: number) => floorName(f)

interface Part { b: string; f: number; m: number; via: 'stair' | 'elevator' | 'join' | null }
/** 건물 안에서 갈 길을 층별로 묶는다. i는 들어선 뒤 첫 점 */
function parts(r: Route, i: number): Part[] {
  const o: Part[] = []
  for (; i < r.pts.length; i++) {
    const p = r.pts[i], q = r.pts[i - 1]; if (p.level === OUT) break
    const b0 = p.level.split(':')[0], f = +p.level.split(':')[1], l = o[o.length - 1]
    if (p.kind === 'join') { o.push({ b: b0, f, m: 0, via: 'join' }); continue }
    if (p.kind === 'stair' || p.kind === 'elevator') { const b = o[o.length - 2]; if (l && !l.via && l.m < 2 && b?.via === p.kind) { o.pop(); b.f = f } else if (l?.via === p.kind) l.f = f; else o.push({ b: b0, f, m: 0, via: p.kind }) }
    else if (l && !l.via && l.f === f) l.m += p.cum - q.cum; else o.push({ b: b0, f, m: p.kind === 'entrance' ? 0 : p.cum - q.cum, via: null })
  }
  if (o.length && o[o.length - 1].via) o.push({ b: o[o.length - 1].b, f: o[o.length - 1].f, m: 0, via: null })
  return o
}
/** 지금 자리 다음에 들어가게 되는 건물 문. 없으면 null */
function door(r: Route, d: number) { const i = r.pts.findIndex((p, k) => k > 0 && p.kind === 'entrance' && p.level !== OUT && p.cum > d); return i < 0 ? null : { i, at: r.pts[i - 1].cum, b: r.pts[i].level.split(':')[0], f: +r.pts[i].level.split(':')[1] } }
const floorsLine = (ps: Part[]) => ps.flatMap((p, i) => p.via === 'join' ? [] : p.via ? [p.via === 'stair' ? L('계단', 'Stairs', 'Cầu thang') : L('엘리베이터', 'Elevator', 'Thang máy')] : [(i && ps[i - 1].via === 'join' ? bn(p.b) + ' ' : '') + fl(p.f)]).join(' → ')

function Field({ id, tag, label, value, ids, onPick, onClear, first }: { id: string; tag: string; label: string; value: string; ids: string[]; onPick: (id: string) => void; onClear?: () => void; first?: () => void }) {
  const [q, setQ] = useState<string | null>(null), box = useRef<HTMLFormElement>(null), inp = useRef<HTMLInputElement>(null), open = q !== null
  const hits = q?.trim() ? find(q) : ids.map(i => placeOf(i)).filter((p): p is Place => !!p), end = () => { setQ(null); inp.current?.blur() }, pick = (i: string) => { end(); onPick(i) }
  useEffect(() => { if (!open) return; const f = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) end() }; document.addEventListener('pointerdown', f, true); return () => document.removeEventListener('pointerdown', f, true) }, [open])
  return <form ref={box} className="field" role="search" onKeyDown={e => { if (e.key === 'Escape') end() }} onSubmit={e => { e.preventDefault(); if (q?.trim() && hits[0]) pick(hits[0].id) }}>
    <label htmlFor={id}>{tag}</label><input ref={inp} id={id} type="text" autoComplete="off" aria-label={label} placeholder={label} value={q ?? value} onFocus={() => setQ('')} onChange={e => setQ(e.target.value)} />
    {!open && onClear && value ? <button type="button" className="x" aria-label={L('목적지 지우기', 'Clear destination', 'Xóa điểm đến')} onClick={onClear}><Icon n="x" s={20} /></button> : <Icon n="search" s={20} />}
    {open && <div className="rows">{first && !q.trim() && <button type="button" onClick={() => { end(); first() }}><b>{L('지도에서 고르기', 'Choose on the map', 'Chọn trên bản đồ')}</b><Icon n="locate" /></button>}{hits.map(p => <button type="button" key={p.id} onClick={() => pick(p.id)}><b>{N(p.name)}</b><span>{spotOf(p)}</span></button>)}{q.trim() && !hits.length && <p>{L('찾는 곳이 없습니다. 방 번호로 찾아보세요.', 'No match. Try a room number.', 'Không tìm thấy. Hãy thử số phòng.')}</p>}</div>}</form>
}

/** 건물의 층. 지금 있는 층과 가야 할 층을 표시하고, 누르면 그 층을 보여 준다 */
function Rail({ b, on, now, goal, lock }: { b: string; on: number | null; now: number | null; goal: number | null; lock: boolean }) {
  const ref = useRef<HTMLElement>(null), fs = get().world.plans.filter(p => p.building === b).map(p => p.floor).sort((x, y) => y - x)
  useEffect(() => { const n = ref.current, c = n?.querySelector<HTMLElement>('.on'); if (n && c) n.scrollTop = c.offsetTop - n.clientHeight / 2 + 20 }, [b, on])
  if (!fs.length) return null
  return <nav ref={ref} className="rail" aria-label={bn(b) + ' ' + L('층', 'floors', 'các tầng')}>{fs.map(f => <button type="button" key={f} disabled={lock} aria-current={f === on} className={(f === on ? 'on ' : '') + (f === now ? 'cur ' : '') + (f === goal ? 'goal' : '')} onClick={() => see(b, f)}>{f < 0 ? 'B' + -f : L(f + '층', f + 'F', f + 'F')}{f === now ? <small>{L('지금', 'Now', 'Đây')}</small> : f === goal ? <small>{L('도착', 'Goal', 'Đích')}</small> : null}</button>)}</nav>
}

type Ask = { step: 'gate' | 'plan'; b: string; f: number; i: number } | null
export default function Simple() {
  const s = useApp(), { dest, route: r, trip, sel } = s, [done, setDone] = useState<string | null>(null), [walk, setWalk] = useState(false), [fast, setFast] = useState(1), boost = useRef(1), [low, setLow] = useState(false), grab = useRef<number | null>(null), [ask, setAsk] = useState<Ask>(null), [intro, setIntro] = useState(true), [set, setSet] = useState(false), held = useRef(false), goal = useRef<string | null>(null), asked = useRef(new Set<string>())
  // 걷는 화면에서 안내 창을 쓸어서 내리고 올린다. 걷는 화면을 나가면 다시 펼친다
  useEffect(() => { if (!walk) setLow(false) }, [walk])
  // 손가락을 떼는 순간 정한다: 쓸면 그 방향, 그냥 누르면 손잡이는 뒤집고 방향 줄은 펼친다. 뒤따르는 click은 막는다
  const swipe = (bar: boolean) => walk ? { onPointerDown: (e: ReactPointerEvent) => { grab.current = e.clientY; try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 이미 뗀 손가락 */ } }, onPointerUp: (e: ReactPointerEvent) => { if (grab.current == null) return; const m = e.clientY - grab.current; grab.current = null; setLow(Math.abs(m) > 20 ? m > 0 : bar ? !low : false) }, onPointerCancel: () => { grab.current = null }, onTouchEnd: (e: ReactTouchEvent) => { if (e.cancelable) e.preventDefault() } } : {}
  boost.current = arView.boost = walk ? fast : 1 // 배속은 걷는 화면에서만
  useEffect(() => { let last = performance.now(); const id = setInterval(() => { const t = performance.now(); let dt = Math.min(.2, (t - last) / 1000); last = t; const a = get()
    if (a.trip && a.route) { // 바깥은 빠르게, 실내는 천천히, 계단은 더 천천히
      const k = a.route.pts[along(a.route, a.trip.d).seg]?.kind, out = pos(a).level === OUT, rate = (k === 'stair' || k === 'elevator' ? 1 : out ? 8 : 3) * boost.current; if (a.trip.rate !== rate) act.trip({ rate })
      // 건물에 들어가기 전에 멈추고 맞는 입구인지 묻는다
      const g = out && a.trip.playing ? door(a.route, a.trip.d) : null
      if (g && a.trip.d >= g.at - .6 && !asked.current.has(g.b)) { asked.current.add(g.b); act.trip({ playing: false }); setAsk({ step: 'gate', b: g.b, f: g.f, i: g.i }); say(gateAsk(g.b)); return }
      // 배속이 높아도 입구를 지나치지 않게 문 앞까지만 간다
      if (g && !asked.current.has(g.b)) dt = Math.min(dt, Math.max(0, g.at - a.trip.d) / ((per(a).speed ?? SPEED[per(a).mode]) * rate)) }
    if (beaconTick(dt)) return; const b = get(); if (b.trip?.playing && b.route) act.move((per(b).speed ?? SPEED[per(b).mode]) * b.trip.rate * dt) }, 50); return () => clearInterval(id) }, [])
  const { prefs } = s; useEffect(() => { const c = document.documentElement; c.lang = s.lang; c.dataset.theme = prefs.dark ? 'dark' : 'light'; c.classList.toggle('big', prefs.big); c.classList.toggle('contrast', prefs.contrast); c.classList.toggle('still', prefs.reduce); c.classList.toggle('glass', !!prefs.glass && !prefs.contrast) }, [prefs, s.lang])
  // 첫 화면이나 설정을 여는 동안에는 안내를 잠시 멈춘다
  const over = intro || set; useEffect(() => { const t = get().trip; if (over) { if (t?.playing) { held.current = true; act.trip({ playing: false }) } } else { if (held.current && t) act.trip({ playing: true }); held.current = false } }, [over])
  // 검색창과 안내 카드의 실제 높이를 재서 층 막대가 그 사이에 들어가게 한다
  const root = useRef<HTMLDivElement>(null); useEffect(() => { const n = root.current, h = n?.querySelector<HTMLElement>('.head'), l = n?.querySelector<HTMLElement>('.low'); if (!n || !h || !l) return; const f = () => { n.style.setProperty('--hd', Math.round(h.getBoundingClientRect().bottom) + 'px'); n.style.setProperty('--lo', Math.round(l.getBoundingClientRect().height) + 'px') }, o = new ResizeObserver(f); o.observe(h); o.observe(l); f(); return () => o.disconnect() }, [intro])
  // 안내가 끝나고 목적지에 서 있으면 도착 화면
  useEffect(() => { if (trip) goal.current = dest; else { setAsk(null); asked.current.clear(); if (goal.current && !dest) { if (s.here.label === goal.current) setDone(goal.current); setWalk(false) } goal.current = null } }, [!!trip, dest])
  useEffect(() => { if (dest || sel.b) setDone(d => dest || (d && sel.b !== placeOf(d)?.building) ? null : d) }, [dest, sel.b])
  // 지도에서 내 위치를 정하면 가던 길을 새로 보여 준다
  const picked = useRef(false); useEffect(() => { if (s.picking) picked.current = true; else if (picked.current) { picked.current = false; if (dest && s.here.method === 'manual') go(dest) } }, [s.picking])
  const ter = useTer(), out = useMemo(() => ter.on ? outdoor(r) : null, [r, ter.on]), ri = out && trip && trip.d >= out.off && trip.d <= out.end ? Math.round((trip.d - out.off) / out.p.length * (out.p.pts.length - 1)) : -1, rise = ri >= 0 ? L(`해발 약 ${Math.round(out!.p.pts[ri].h)}m, `, `About ${Math.round(out!.p.pts[ri].h)} m high, `, `Cao khoảng ${Math.round(out!.p.pts[ri].h)} m, `) + hill(gradeAt(out!.p, ri)) : ''
  // 길찾기, 안내, 도면 보기로 넘어가면 재던 것을 접는다
  useEffect(() => { if (trip || dest || s.picking || sel.b) useTer.setState({ meas: null, spot: null }) }, [!!trip, dest, s.picking, sel.b])
  const d = placeOf(dest), P = pos(s), here = s.here.method === 'manual' && !s.here.label && s.here.level === OUT ? L('지도에서 고른 곳', 'Point on the map', 'Điểm trên bản đồ') : spot(s.here)
  const inB = P.level === OUT ? null : P.level.split(':')[0], inF = P.level === OUT ? null : +P.level.split(':')[1]
  const plans = (b?: string | null) => s.world.plans.some(p => p.building === b), three = s.view === '3d', seeing = sel.f != null
  const pick = sel.r && s.world.rooms.has(sel.r) ? 'r:' + sel.r : sel.b && !seeing ? 'b:' + sel.b : null
  const setHere = () => { if (trip) act.endTrip(); setDone(null); useApp.setState(x => ({ picking: 'here', view: '2d', sel: none, sheet: null, fit: x.fit + 1 })) }
  const locate = () => { if (three) { act.view('2d'); setTimeout(() => mapApi.locate(), 80) } else mapApi.locate() }
  const chips = (l: Place[]) => <div className="chips">{l.map(p => <button type="button" key={p.id} onClick={() => go(p.id)}>{N(p.name)}</button>)}</div>
  const pop = (b: string) => (POP[b] ?? []).map(id => placeOf(id)).filter((p): p is Place => !!p)
  const acts = (id: string) => <div className="two"><button type="button" className="b1" onClick={() => go(id)}>{L('여기로 가기', 'Go here', 'Đến đây')}</button><button type="button" className="b2" onClick={() => from(id)}>{L('여기서 출발', 'Start here', 'Đi từ đây')}</button></div>
  const goalF = d?.floor ?? null

  let card
  if (trip && r && ask) {
    const ps = parts(r, ask.i), last = ps[ps.length - 1], end = r.pts[r.pts.length - 1].level.split(':')[0], to = last.b === end, far = last.b !== ask.b
    card = ask.step === 'gate' ? <><p className="tag">{L('건물에 들어가기 전 확인', 'Before you go in', 'Trước khi vào')}</p><h1>{gateAsk(ask.b)}</h1><p>{L(`지도에서 파란 점이 있는 문입니다. ${fl(ask.f)}으로 들어갑니다.`, `It is the door at the blue dot on the map. You enter on ${fl(ask.f)}.`, `Đó là cửa có chấm xanh trên bản đồ. Bạn vào ở ${fl(ask.f)}.`)}</p>
      <div className="two"><button type="button" className="b1" onClick={() => { setAsk({ ...ask, step: 'plan' }); setWalk(false); see(ask.b, ask.f) }}>{L('네, 도착했어요', 'Yes, I am here', 'Có, tôi đã đến')}</button><button type="button" className="b2" onClick={setHere}>{L('아니요, 다른 곳이에요', 'No, somewhere else', 'Chưa, tôi ở chỗ khác')}</button></div></>
      : <><p className="tag">{L(`${bn(ask.b)} 안에서 가는 길`, `Your way inside ${bn(ask.b)}`, `Đường đi trong ${bn(ask.b)}`)}</p><h1>{to && far ? L(`${bn(ask.b)}을 지나 ${bn(last.b)} ${fl(last.f)}으로 갑니다`, `Through ${bn(ask.b)} to ${bn(last.b)}, ${fl(last.f)}`, `Qua ${bn(ask.b)} đến ${bn(last.b)}, ${fl(last.f)}`) : !to ? L(`${bn(ask.b)}을 지나갑니다`, `You pass through ${bn(ask.b)}`, `Đi qua ${bn(ask.b)}`) : last.f === ask.f ? L(`${fl(last.f)}에 있습니다`, `It is on ${fl(last.f)}`, `Phòng ở ${fl(last.f)}`) : L(`${fl(ask.f)}에서 ${fl(last.f)}으로 갑니다`, `From ${fl(ask.f)} to ${fl(last.f)}`, `Từ ${fl(ask.f)} đến ${fl(last.f)}`)}</h1>
        <ol className="legs">{ps.map((p, i) => p.via === 'join' ? <li key={i} className="via"><Icon n="join" /><span>{L(`같은 높이로 ${bn(p.b)} ${fl(p.f)}과 이어짐`, `Same level, continues into ${bn(p.b)}, ${fl(p.f)}`, `Cùng độ cao, nối sang ${bn(p.b)}, ${fl(p.f)}`)}</span></li> : p.via ? <li key={i} className="via"><Icon n={p.via} /><span>{p.via === 'stair' ? L(`계단으로 ${fl(p.f)}까지`, `Stairs to ${fl(p.f)}`, `Cầu thang đến ${fl(p.f)}`) : L(`엘리베이터로 ${fl(p.f)}까지`, `Elevator to ${fl(p.f)}`, `Thang máy đến ${fl(p.f)}`)}</span></li> : <li key={i}><button type="button" className={sel.f === p.f && sel.b === p.b ? 'on' : ''} onClick={() => see(p.b, p.f)}><b>{p.b !== ask.b ? bn(p.b) + ' ' : ''}{fl(p.f)}</b><span>{i === ps.length - 1 && to ? p.m >= 1 ? L(`${Math.round(p.m)}m 가면 ${name(dest)}`, `${Math.round(p.m)} m to ${name(dest)}`, `${Math.round(p.m)} m đến ${name(dest)}`) : L('바로 ', 'Right there: ', 'Ngay đó: ') + name(dest) : L(`${Math.max(1, Math.round(p.m))}m 이동`, `Walk ${Math.max(1, Math.round(p.m))} m`, `Đi ${Math.max(1, Math.round(p.m))} m`)}</span></button></li>)}</ol>
        <button type="button" className="b1" onClick={() => { setAsk(null); act.trip({ playing: true }) }}>{L('안으로 안내 시작', 'Start indoor guide', 'Bắt đầu dẫn trong nhà')}</button></>
  } else if (trip && r) {
    const n = nextStep(r, trip.d), cur = r.steps.filter(x => x.at <= trip.d + 1).pop()!, soon = n.at - trip.d < 12 && n.type !== 'arrive', turn = cur.type === 'left' || cur.type === 'right', st = soon ? n : { ...cur, type: turn && trip.d > cur.at + 3 ? 'straight' as const : cur.type, dist: Math.max(1, n.at - trip.d) }
    const last = r.steps[r.steps.length - 1], end = (st.type === 'left' || st.type === 'right') && last.at - (soon ? n.at : cur.at) < 3, text = end ? (st.type === 'left' ? L('왼쪽이 목적지입니다', 'Your destination is on the left', 'Điểm đến ở bên trái') : L('오른쪽이 목적지입니다', 'Your destination is on the right', 'Điểm đến ở bên phải')) : (soon && n.at - trip.d > 2.5 ? L(`${Math.round(n.at - trip.d)}m 앞에서 `, `In ${Math.round(n.at - trip.d)} m: `, `Sau ${Math.round(n.at - trip.d)} m: `) : '') + ((st.type === 'left' || st.type === 'right') && st.dist < 3 ? (st.type === 'left' ? L('왼쪽으로 도세요', 'Turn left', 'Rẽ trái') : L('오른쪽으로 도세요', 'Turn right', 'Rẽ phải')) : stepText(st))
    const seg = along(r, trip.d).seg, next = inB ? parts(r, Math.max(1, seg)).find(p => p.f !== inF || p.b !== inB) : null, via = inB ? parts(r, Math.max(1, seg)).find(p => p.via)?.via : null
    const down = walk && low
    card = <>{walk && <button type="button" className={'grab' + (low ? ' up' : '')} aria-expanded={!low} aria-label={low ? L('창 올리기', 'Show panel', 'Mở bảng') : L('창 내리기', 'Hide panel', 'Thu bảng')} {...swipe(true)} onClick={e => { if (e.detail === 0) setLow(!low) }}><Icon n="chev" s={20} /></button>}
      {inB && !down && <div className="lift"><span><small>{L(`${bn(inB)} 지금`, `${bn(inB)}, now`, `${bn(inB)}, hiện tại`)}</small><b>{fl(inF!)}</b></span>{next && via ? <><i><Icon n={via} /><Icon n="chev" /></i><span><small>{via === 'join' ? bn(next.b) : via === 'stair' ? L('계단으로', 'By stairs', 'Cầu thang') : L('엘리베이터로', 'By elevator', 'Thang máy')}</small><b>{fl(next.f)}</b></span></> : <em>{goalF === inF && d?.building === inB ? L('목적지가 있는 층입니다', 'Your destination is on this floor', 'Điểm đến ở tầng này') : L('이 층에서 나갑니다', 'You leave from this floor', 'Bạn ra ngoài từ tầng này')}</em>}</div>}
      <div className={walk ? 'now swp' : 'now'} {...swipe(false)}><span><Icon n={st.type} s={34} /></span><div aria-live="polite"><h1>{text.replace(/ (m|\d+)(?=\W|$)/g, '\u00a0$1')}</h1><p>{inB ? '' : L('건물 밖, ', 'Outdoors, ', 'Ngoài trời, ')}{L(`남은 거리 ${Math.round(r.length - trip.d)}m`, `${Math.round(r.length - trip.d)} m left`, `còn ${Math.round(r.length - trip.d)} m`)}</p>{!inB && rise && <p className="alt">{rise}</p>}</div>{down && <button type="button" className="hold1" aria-label={trip.playing ? L('멈추기', 'Pause', 'Tạm dừng') : L('계속 가기', 'Resume', 'Đi tiếp')} onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()} onClick={() => act.trip({ playing: !trip.playing })}><Icon n={trip.playing ? 'pause' : 'play'} s={24} /></button>}</div>
      {s.toast?.kind === 'info' && s.beacon?.reroutes ? <p className="msg">{s.toast.text}</p> : null}
      {walk && !down && !inB && ri >= 0 && <Strip p={out!.p} i={ri} />}
      {walk && !down && <div className="spd" role="group" aria-label={L('걷는 빠르기', 'Walking speed', 'Tốc độ đi')}>{[1, 2, 3, 4, 5, 6].map(n => <button type="button" key={n} aria-pressed={fast === n} onClick={() => setFast(n)}>{L(n + '배', n + 'x', n + 'x')}</button>)}</div>}
      {!down && <><div className="two"><button type="button" className="b1" onClick={() => act.trip({ playing: !trip.playing })}>{trip.playing ? L('멈추기', 'Pause', 'Tạm dừng') : L('계속 가기', 'Resume', 'Đi tiếp')}</button><button type="button" className="b2" onClick={() => { act.endTrip(); setWalk(false); useApp.setState(x => ({ sel: none, sheet: 'route', fit: x.fit + 1 })) }}>{L('안내 끝내기', 'End', 'Kết thúc')}</button></div>
      <p className="tiny">{L('시험용 가상 이동입니다.', 'Simulated walk for testing.', 'Đi bộ mô phỏng để thử nghiệm.')}{walk && !inB && ter.on && ' ' + L('벽, 창문, 나무는 꾸민 모습이라 실제와 다를 수 있습니다.', 'Walls, windows and trees are illustrative and may differ from reality.', 'Tường, cửa sổ và cây chỉ là minh họa, có thể khác thực tế.')}{inB && ' ' + L('실내 위치는 가상 비콘으로 찾습니다.', 'Indoor position uses simulated beacons.', 'Vị trí trong nhà dùng beacon mô phỏng.')}</p></>}</>
  } else if (s.picking) {
    card = <><h1>{seeing ? L('지금 있는 방이나 복도를 누르세요', 'Tap the room or hallway you are in', 'Chạm vào phòng hoặc hành lang bạn đang ở') : L('지금 있는 곳을 누르세요', 'Tap where you are', 'Chạm vào nơi bạn đang đứng')}</h1><p>{seeing ? bn(sel.b!) + ' ' + fl(sel.f!) + L('. 층을 바꿀 수 있습니다.', '. You can change floors.', '. Bạn có thể đổi tầng.') : L('건물을 누르면 안에서 방을 고를 수 있습니다.', 'Tap a building to pick a room inside.', 'Chạm vào tòa nhà để chọn phòng bên trong.')}</p><div className="two">{seeing && <button type="button" className="b1" onClick={() => from('b:' + sel.b)}>{L('건물 입구에 있어요', 'I am at the entrance', 'Tôi ở lối vào')}</button>}<button type="button" className="b2" onClick={() => useApp.setState(x => ({ picking: null, sel: none, fit: x.fit + 1 }))}>{L('취소', 'Cancel', 'Hủy')}</button></div></>
  } else if (ter.meas) card = <MeasureCard />
  else if (done) {
    const b = placeOf(done)
    card = <><h1>{L('도착했습니다', 'You have arrived', 'Bạn đã đến nơi')}</h1><p>{name(done)}{spotOf(b) && ', ' + spotOf(b)}</p>{b?.kind === 'building' && plans(b.building) && <><p className="tag">{L('건물 안에서 더 가기', 'Go on inside', 'Đi tiếp vào trong')}</p>{chips(pop(b.building!))}</>}<button type="button" className="b1" onClick={() => { setDone(null); home() }}>{L('다른 곳으로 가기', 'Go somewhere else', 'Đi nơi khác')}</button></>
  } else if (dest && d) {
    const easy = noStairs(per(s).mode), g = r && door(r, 0), ps = r && (g ? parts(r, g.i) : s.here.level !== OUT ? parts(r, 1) : null), at = seeing && sel.b === d.building && sel.f === d.floor
    card = <><div><h1>{N(d.name)}</h1><p>{spotOf(d)}</p>{s.lang !== 'ko' && <p className="tiny" lang="ko">{d.name[0]}</p>}</div>
      {r ? <p className="sum"><b>{T('min', { n: Math.max(1, Math.ceil(r.seconds / 60)) })}</b> {Math.round(r.length)}m{r.stairs ? L(', 계단 있음', ', with stairs', ', có cầu thang') : r.elevators.length ? L(', 엘리베이터 이용', ', by elevator', ', đi thang máy') : ''}</p> : <p className="msg">{easy ? L('계단 없이 가는 길이 없습니다. 도면에 엘리베이터가 없는 건물입니다.', 'There is no step-free route. The plan shows no elevator in this building.', 'Không có đường tránh cầu thang. Sơ đồ không có thang máy trong tòa nhà này.') : L('가는 길을 찾지 못했습니다.', 'No route found.', 'Không tìm thấy đường đi.')}</p>}
      {out && <RouteRise p={out.p} />}
      {ps && ps.length > 1 && <p>{ps.some(p => p.via === 'join') ? bn(ps[0].b) + ' ' : bn(g ? g.b : s.here.level.split(':')[0]) + L(' 안', '', '') + ': '}{floorsLine(ps)}{ps.some(p => p.via === 'join') && L(' (같은 높이로 이어짐)', ' (same level)', ' (cùng độ cao)')}</p>}
      {r && r.thru.length > 0 && <p className="tiny">{L(`${r.thru.map(x => name('r:' + x)).join(', ')} 안을 지나갑니다. 도면에 다른 복도가 없습니다.`, `You pass through ${r.thru.map(x => name('r:' + x)).join(', ')}. The plan shows no other hallway.`, `Bạn sẽ đi qua ${r.thru.map(x => name('r:' + x)).join(', ')}. Sơ đồ không có hành lang khác.`)}</p>}
      {s.partial && r && <p className="tiny">{L('방의 정확한 자리를 몰라 건물 입구까지만 안내합니다.', 'The exact room position is unknown, so this guides you to the entrance only.', 'Chưa rõ vị trí chính xác của phòng nên chỉ dẫn đến lối vào.')}</p>}
      {easy && r && <p className="tiny">{L('엘리베이터와 문턱은 현장에서 확인하지 않았습니다.', 'Elevators and door sills have not been checked on site.', 'Thang máy và bậc cửa chưa được kiểm tra thực tế.')}</p>}
      <label className="chk"><input id="easy" type="checkbox" checked={easy} onChange={() => act.mode(easy ? 'walk' : 'nostairs')} />{L('계단 없는 길', 'Step-free route', 'Đường không có cầu thang')}</label>
      <div className="two"><button type="button" className="b1" disabled={!r} onClick={() => { asked.current.clear(); beaconApi.start(); act.startTrip(false); useApp.setState({ sel: none, view: '2d' }) }}>{L('안내 시작', 'Start', 'Bắt đầu')}</button>{d.floor != null && plans(d.building) && <button type="button" className="b2" onClick={() => at ? useApp.setState(x => ({ sel: none, sheet: 'route', fit: x.fit + 1 })) : see(d.building!, d.floor!, dest.startsWith('r:') ? dest.slice(2) : null)}>{at ? L('전체 길 보기', 'Whole route', 'Xem cả đường') : L('도착 층 보기', 'View floor', 'Xem tầng đến')}</button>}</div></>
  } else if (sel.b) {
    const rooms = seeing ? s.world.plans.find(p => p.building === sel.b && p.floor === sel.f)?.rooms ?? [] : []
    card = <><header><div><h1>{bn(sel.b) + (seeing ? ' ' + fl(sel.f!) : '')}</h1><p>{seeing ? L('방을 누르면 목적지로 정합니다', 'Tap a room to set it as your destination', 'Chạm vào phòng để chọn làm điểm đến') : plans(sel.b) ? L('많이 찾는 곳', 'Popular places', 'Nơi hay tìm') : L('실내 도면이 없어 입구까지만 안내합니다', 'No floor plan. This guides you to the entrance only', 'Không có sơ đồ trong nhà. Chỉ dẫn đến lối vào')}</p></div><button type="button" className="x" aria-label={L('닫기', 'Close', 'Đóng')} onClick={home}><Icon n="x" /></button></header>
      {chips(seeing ? rooms.map(x => placeOf('r:' + x.id)).filter((p): p is Place => !!p) : pop(sel.b))}
      {pick && three && <><h2>{name(pick)}</h2>{acts(pick)}</>}
      {!seeing && plans(sel.b) && <button type="button" className="b2" onClick={() => act.indoor()}>{L('건물 안 보기', 'Look inside', 'Xem bên trong')}</button>}</>
  } else card = <><h1>{L('어디로 갈까요?', 'Where to?', 'Bạn muốn đi đâu?')}</h1><p>{L('지도에서 건물을 누르거나 위에서 검색하세요.', 'Tap a building on the map or search above.', 'Chạm vào tòa nhà trên bản đồ hoặc tìm ở trên.')}</p>{chips(START.map(i => placeOf(i)).filter((p): p is Place => !!p))}</>

  // 지도에서 누른 곳 바로 위에 뜨는 선택 창
  const bubble = pick && !trip && !s.picking && pick !== dest && !(done && pick === done) ? (pr: { p: (q: Pt) => Pt; w: number; h: number }) => {
    const b = s.world.buildings.find(x => x.id === sel.b)!, c = sel.r ? centroid(s.world.rooms.get(sel.r)!.room.poly) : centroid(b.polys[0]), [x, y] = pr.p(c), wide = pr.w >= 900, side = !wide && pr.h <= 500 && pr.w >= 560
    if (x < 0 || x > pr.w || y < 0 || y > pr.h) return null
    return <div className="bub" data-grab style={{ left: Math.max(wide ? 494 : side ? 500 : plans(sel.b) ? 206 : 142, Math.min(pr.w - 142, x)), top: Math.max(wide || side ? 130 : s.prefs.big ? 340 : 266, y - 12) }}><b>{name(pick)}</b>{ter.on && !sel.r && c && <p className="gh">{L(`땅 높이 해발 약 ${Math.round(ground(...c)!)}m`, `Ground about ${Math.round(ground(...c)!)} m above sea level`, `Mặt đất cao khoảng ${Math.round(ground(...c)!)} m`)}</p>}{acts(pick)}</div> } : undefined
  // 건물이 아닌 땅을 눌렀을 때: 높이와 경사
  const spotAt = ter.on && ter.spot && !ter.meas && !trip && !seeing ? ter.spot : null, land = (pr: { p: (q: Pt) => Pt; w: number; h: number }) => { if (!spotAt) return null; const [x, y] = pr.p(spotAt.at), wide = pr.w >= 900, side = !wide && pr.h <= 500 && pr.w >= 560; if (x < 0 || x > pr.w || y < 0 || y > pr.h) return null; const up = y > (wide || side ? 170 : 300); return <Spot at={spotAt.at} style={{ left: Math.max(wide ? 490 : side ? 490 : 126, Math.min(pr.w - 126, x)), top: up ? y - 12 : y + 12, transform: up ? undefined : 'translate(-50%,0)' }} /> }
  const railB = trip ? ask?.step === 'plan' ? sel.b ?? ask.b : inB : sel.b
  const front = <>{set && <Settings onClose={() => setSet(false)} />}</>
  if (intro) return <div className="sm"><Intro going={!!trip} onStart={() => setIntro(false)} onSet={() => setSet(true)} />{front}</div>
  return <div className="sm" ref={root}>{front}<div className="stage">{three && !trip ? <Suspense fallback={<p className="nogl">{L('불러오는 중', 'Loading', 'Đang tải')}</p>}><Map3D /></Suspense> : <Map2D hidden={!!trip && walk && !ask} pop={pr => <>{bubble?.(pr)}{land(pr)}</>} />}</div>
    {!seeing && !s.picking && !(trip && (walk || inB || ask)) && <TerrainPanel busy={!!trip} />}
    {trip && walk && !ask && <ArView />}
    {railB && plans(railB) && !(trip && !ask && !inB) && <Rail b={railB} on={trip && !ask ? inF : sel.f} now={inB === railB ? inF : null} goal={d?.building === railB ? goalF : null} lock={!!trip && !ask} />}
    <div className="col"><div className="head"><div className="brand"><button type="button" aria-label={L('모두로 첫 화면', 'MODURO home screen', 'Màn hình đầu MODURO')} onClick={() => setIntro(true)}><Logo s={28} /><b>{L('모두로', 'MODURO', 'MODURO')}</b></button><button type="button" className="x" aria-label={L('설정', 'Settings', 'Cài đặt')} title={L('설정', 'Settings', 'Cài đặt')} onClick={() => setSet(true)}><Icon n="gear" /></button></div>{!trip && <Field id="from" tag={L('출발', 'From', 'Từ')} label={L('출발하는 곳', 'Starting point', 'Điểm xuất phát')} value={here} ids={['n:gate', ...FIRST.map(b => 'b:' + b)]} onPick={from} first={setHere} />}<Field id="q" tag={L('도착', 'To', 'Đến')} label={L('방 번호나 이름', 'Room number or name', 'Số hoặc tên phòng')} value={name(dest)} ids={START} onPick={id => { setDone(null); go(id) }} onClear={home} /></div>
      <div className="low"><div className="bar"><p className="src">© OpenStreetMap contributors, Esri{ter.on && ', Copernicus DEM'}</p><div className="tls">
        <button type="button" aria-pressed={trip ? walk : three} onClick={() => trip ? setWalk(!walk) : act.view(three ? '2d' : '3d')}>{trip ? walk ? L('지도 보기', 'Map', 'Bản đồ') : L('걷는 화면', 'Walk view', 'Góc nhìn đi bộ') : three ? L('평면 보기', '2D view', 'Xem 2D') : L('3D 보기', '3D view', 'Xem 3D')}</button>
        {!s.picking && <button type="button" onClick={setHere}><Icon n="arrive" s={20} />{L('내 위치 정하기', 'Set my location', 'Đặt vị trí')}</button>}
        <button type="button" className="sq" aria-label={L('내 위치로 이동', 'Go to my location', 'Đến vị trí của tôi')} title={L('내 위치로 이동', 'Go to my location', 'Đến vị trí của tôi')} onClick={locate}><Icon n="locate" /></button></div></div>
        <main className="card">{card}</main></div></div></div>
}
