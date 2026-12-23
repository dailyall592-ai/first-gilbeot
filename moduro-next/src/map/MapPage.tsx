import { lazy, Suspense, useRef, useState } from 'react'
import Map2D, { mapApi } from './Map2D'
import { act, bName, floorName, get, gps, hm, now, per, placeOf, pName, stepText, T, useApp, where, notify } from '../stores/app'
import { facilitiesOf } from './facilities'
import { nm } from '../services/data'
import { search } from '../services/search'
import { Badge, Icon, IBtn } from '../components/ui'
import { tools } from '../ai/agent'
import { BCP } from '../i18n'
import type { Mode } from '../types'
import { lv } from '../navigation/graph'
import { BeaconCard, BeaconToggle } from '../beacon/BeaconPanel'
const Map3D = lazy(() => import('./Map3D'))
/** 도면 출처 문구. 보정 도구로 올린 도면에는 붙이지 않는다 */
export const planNote = (p?: { status: string; source?: string }) => p?.source === 'school' ? T('schoolplan') : p?.status === 'demo' ? T('demoplan') : ''
export const MODES: Mode[] = ['walk', 'fast', 'wheel', 'crutch', 'nostairs']

function Search() {
  const s = useApp(), [q, setQ] = useState(''), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), u = per(s)
  const hits = q ? search(s.world.places, q) : []
  const choose = (id: string) => { act.show(id); setOpen(false); setQ(''); (document.activeElement as HTMLElement)?.blur() }
  const voice = () => { const R = (window as unknown as Record<string, new () => { lang: string; onresult: (e: { results: { transcript: string }[][] }) => void; onerror: () => void; start: () => void }>); const C = R.SpeechRecognition ?? R.webkitSpeechRecognition; if (!C) return notify('Speech recognition ✕', 'warn'); const r = new C(); r.lang = BCP[s.lang]; r.onresult = e => { setQ(e.results[0][0].transcript); setOpen(true) }; r.onerror = () => notify('Speech recognition ✕', 'warn'); try { r.start() } catch { /* 이미 듣는 중 */ } }
  const item = (id: string) => { const p = placeOf(id, s); return p && <button type="button" role="option" aria-selected="false" key={id} onClick={() => choose(id)}><b>{pName(id)}</b><span>{p.kind === 'building' ? (p.building && s.world.buildings.find(b => b.id === p.building)?.no ? `${s.world.buildings.find(b => b.id === p.building)!.no}호관` : '') : `${bName(p.building)} ${p.floor != null ? floorName(p.floor) : ''}`}</span><Badge s={p.status} /></button> }
  return <div className="search" ref={box} onBlur={e => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false) }}>
    <form role="search" onSubmit={e => { e.preventDefault(); if (hits[0]) choose(hits[0].p.id) }}><Icon n="search" /><input id="q" type="search" autoComplete="off" aria-label={T('search')} placeholder={T('search')} value={q} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true) }} />{q && <IBtn n="x" label={T('close')} onClick={() => setQ('')} />}<IBtn n="mic" label={T('voice')} onClick={voice} /></form>
    {open && <div className="drop list" role="listbox">{q ? (hits.length ? hits.map(h => item(h.p.id)) : <p>{T('none')}</p>) : <>{u.favs.length > 0 && <><h3>{T('favs')}</h3>{u.favs.map(item)}</>}{u.recents.length > 0 && <><h3>{T('recent')}</h3>{u.recents.map(item)}</>}{!u.recents.length && ['r:3203', 'r:2404', 'f:cafeteria', 'f:library', 'f:f1'].map(item)}</>}</div>}
  </div>
}
function RouteCard() {
  const s = useApp(), { route: r, alt, dest, trip } = s, u = per(s), [txt, setTxt] = useState(false); if (!dest) return null
  const strict = ['wheel', 'crutch', 'nostairs'].includes(u.mode), same = r && alt && Math.abs(r.length - alt.length) < 1 && r.stairs === alt.stairs
  const kind = (x: NonNullable<typeof r>) => x.stairs ? T('stairs') : x.elevators.length ? `${T('lift')} ${x.elevators.join(', ')}` : T('outonly')
  return <div className="routecard">
    <div className="ends"><div><span>{T('from')}</span><b>{where(s.here)}</b></div><div><span>{T('to')}</span><b>{pName(dest)}</b></div><IBtn n="swap" label={T('swap')} onClick={() => { const h = s.here.label; if (h) { act.hereAtPlace(dest); act.dest(h) } }} /><IBtn n="x" label={T('close')} onClick={() => { act.dest(null); useApp.setState({ sheet: null }) }} /></div>
    <div className="modes" role="group" aria-label={T('mode')}>{MODES.map(m => <button type="button" key={m} aria-pressed={u.mode === m} onClick={() => act.mode(m)}>{T(m)}</button>)}</div>
    {r ? <>
      <div className="opts"><div className="on"><b>{T(strict ? 'access' : 'normal')}</b><strong>{T('min', { n: Math.ceil(r.seconds / 60) })}</strong><span>{Math.round(r.length)}m · {hm(now(s) + Math.ceil(r.seconds / 60))} · {kind(r)}</span></div>
        {!strict && (alt ? !same && <button type="button" onClick={() => act.mode('nostairs')}><b>{T('access')}</b><strong>{T('min', { n: Math.ceil(alt.seconds / 60) })}</strong><span>{Math.round(alt.length)}m · {kind(alt)}</span></button> : <div className="no"><b>{T('access')}</b><span>{T('noaccess')}</span></div>)}</div>
      {trip ? <div className="row"><button type="button" className="pri" onClick={() => act.trip({ playing: !trip.playing })}><Icon n={trip.playing ? 'pause' : 'play'} />{trip.playing ? T('pause') : T('play')}</button><button type="button" className="sec" onClick={() => act.ar(true)}><Icon n="ar" />AR</button><button type="button" className="sec" onClick={act.endTrip}>{T('stop')}</button><span className="left">{Math.round(r.length - trip.d)}m</span></div>
        : <div className="row"><button type="button" className="pri" onClick={() => act.startTrip(false)}><Icon n="play" />{s.here.method === 'gps' ? T('start') : T('sim')}</button><button type="button" className="ar-b" onClick={() => tools.startARNavigation()}><Icon n="ar" />{T('arroute')}</button></div>}
      <p className="notes"><Badge s="estimated" /> {T('estimated')}{r.demo && <> · <Badge s="demo" /> {T('hasdemo')}</>}{s.partial && <> · {T('partial')}</>}</p>
      {strict && r.unknownAccess > 0 && <p className="warn">{T('unknownwheel')}</p>}
      <button type="button" className="link" aria-expanded={txt} onClick={() => setTxt(!txt)}>{T('stepsT')}</button>
      {txt && <ol className="steps">{r.steps.map((x, i) => <li key={i} className={trip && x.at <= trip.d ? 'past' : ''}><Icon n={x.type} s={20} />{stepText(x)}</li>)}</ol>}
    </> : <p className="warn" role="alert">{T(s.noAccess ? 'noaccess' : 'noroute')}</p>}
  </div>
}
const Acts = ({ id }: { id: string }) => { const u = per(useApp()); return <><div className="row"><button type="button" className="pri" onClick={() => { act.dest(id); act.go() }}><Icon n="route" /><Icon n="right" />{T('route')}</button><button type="button" className="ar-b" onClick={() => { act.dest(id); tools.startARNavigation() }}><Icon n="ar" />{T('arroute')}</button></div><div className="mini"><button type="button" onClick={() => act.hereAtPlace(id)}><Icon n="locate" />{T('setHere')}</button><button type="button" aria-pressed={u.favs.includes(id)} onClick={() => act.fav(id)}><Icon n="star" />{T('fav')}</button><button type="button" onClick={() => void tools.shareCurrentLocation()}><Icon n="share" />{T('share')}</button></div></> }
function Info() {
  const s = useApp(), b = s.world.buildings.find(x => x.id === s.sel.b), [d, setD] = useState(false); if (!b) return null
  const r = s.sel.r ? s.world.rooms.get(s.sel.r) : null, has = s.world.plans.some(p => p.building === b.id), fs = facilitiesOf(b.id)
  if (r) return <div className="info"><header><div><h2>{pName('r:' + s.sel.r)}</h2><p>{bName(b.id)} · {floorName(r.plan.floor)}</p></div><Badge s={r.room.status} /><IBtn n="x" label={T('close')} onClick={() => useApp.setState({ sel: { ...s.sel, r: null } })} /></header>{planNote(r.plan) && <p className="notes">{planNote(r.plan)}</p>}<Acts id={'r:' + s.sel.r} /></div>
  return <div className="info"><header><div><h2>{b.name[0]}{s.lang !== 'ko' && <small>{nm(b.name, s.lang)}</small>}</h2><p>{[b.no && `${b.no}호관`, ...b.alias.filter(a => a !== `${b.no}호관`)].filter(Boolean).join(' · ')}</p></div><Badge s={b.status} /><IBtn n="x" label={T('close')} onClick={act.campus} /></header>
    <Acts id={'b:' + b.id} />
    {has ? s.sel.f == null ? <button type="button" className="sec wide" onClick={act.indoor}><Icon n="enter" />{T('indoor')}</button> : <p className="notes"><Badge s={s.world.plans.find(p => p.building === b.id)!.status} /> {planNote(s.world.plans.find(p => p.building === b.id))}</p> : <p className="notes">{T('noplan')}</p>}
    {fs.length > 0 && <><h3>{T('directory')}</h3><div className="list dir">{fs.map(f => <button type="button" key={f.id} onClick={() => { act.dest('f:' + f.id); act.go() }}><i>{f.floor == null ? '–' : f.floor < 0 ? `B${-f.floor}` : `${f.floor}F`}</i><b>{s.lang === 'ko' ? f.name[0] : `${nm(f.name, s.lang)} (${f.name[0]})`}</b></button>)}</div></>}
    <button type="button" className="link" aria-expanded={d} onClick={() => setD(!d)}>{T('more')}</button>
    {d && <div className="notes"><p>{T('status_estimated')}: Esri World Imagery · {b.checked} · {b.rep.join(', ')}</p><ul>{b.todo.map(t => <li key={t}>{t}</li>)}<li>출입구 위치(지금은 추정)</li></ul></div>}
    <a className="link" target="_blank" rel="noreferrer" href={`https://map.naver.com/p?c=${b.rep[1]},${b.rep[0]},19,0,0,0,dh`}>{T('naver')}</a>
  </div>
}
export default function MapPage() {
  const s = useApp(), { sel, view, world, dest } = s, floors = world.plans.filter(p => p.building === sel.b).map(p => p.floor).sort((a, b) => b - a), plan = sel.f != null
  const wide = s.sheet === 'route' || s.trip, body = wide && dest ? <RouteCard /> : sel.b ? <Info /> : dest ? <RouteCard /> : null
  const st = !plan ? undefined : world.plans.find(p => lv(p.building, p.floor) === `${sel.b}:${sel.f}`)
  return <div className={`mappage ${body || s.beacon ? 'busy' : ''}`}>
    <div className="stage">{view === '3d' ? <Suspense fallback={<p className="nogl">3D…</p>}><Map3D /></Suspense> : <Map2D tilt={view === '25d' ? 52 : 0} />}
      {plan && planNote(st) && <p className="watermark">{planNote(st)}</p>}
      {s.picking && <p className="pickhint">{T('gpsoff').split('.').pop() || ''}{T('manual')}<button type="button" onClick={() => useApp.setState({ picking: null })}>{T('cancel')}</button></p>}
      <div className="tools"><div className="seg" role="group" aria-label="view">{(['2d', '25d', '3d'] as const).map(v => <button type="button" key={v} aria-pressed={view === v} onClick={() => act.view(v)}>{v === '25d' ? '2.5D' : v.toUpperCase()}</button>)}</div>
        {view !== '3d' && <><IBtn n="plus" cls="zm" label="+" onClick={() => mapApi.zoom(1.5)} /><IBtn n="minus" cls="zm" label="−" onClick={() => mapApi.zoom(1 / 1.5)} /><IBtn n="compass" label={T('north')} onClick={mapApi.north} /><button type="button" className="ibtn txt" aria-label="rotate 30°" onClick={() => mapApi.rotate(30)}>30°</button></>}
        <IBtn n="fit" label={T('campus')} onClick={act.campus} /></div>
      <div className="tools low"><BeaconToggle /><IBtn n="arrive" label={T('manual')} on={!!s.picking} onClick={() => useApp.setState({ picking: s.picking ? null : 'here' })} /><IBtn n="locate" label="GPS" on={s.gps} onClick={() => { gps(!s.gps); mapApi.locate() }} /></div>
      {sel.b && floors.length > 0 && <div className="floors" role="group" aria-label={T('indoor')}>{floors.map(f => <button type="button" key={f} aria-pressed={sel.f === f} onClick={() => act.floor(f)}>{f < 0 ? `B${-f}` : `${f}F`}</button>)}{plan && <button type="button" className="out" aria-label={T('outdoor')} onClick={() => { act.floor(null); useApp.setState({ fit: get().fit + 1 }) }}><Icon n="exit" s={18} /></button>}</div>}
    </div>
    <aside className={`side ${body || s.beacon ? 'has' : ''}`}><Search />{body || s.beacon ? <div className="panel"><BeaconCard />{body}</div> : <div className="panel idle"><p>{T('pick')}</p><div className="list">{world.buildings.map(b => <button type="button" key={b.id} onClick={() => act.building(b.id)}><i>{b.no ?? '·'}</i><b>{bName(b.id)}</b></button>)}</div></div>}</aside>
  </div>
}
