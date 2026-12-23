import { lazy, Suspense, useEffect } from 'react'
import { act, get, hm, now, per, T, useApp } from './stores/app'
import { SPEED } from './navigation/graph'
import { LANGS } from './i18n'
import { Icon, IBtn, Logo } from './components/ui'
import MapPage from './map/MapPage'
import ArView from './ar/ArView'
import { Ai, Cards, Home, Login, Me, Plan, Sources } from './pages/Pages'
import { PhotoSheet, QrSheet } from './components/Sheets'
import DemoPanel from './simulation/DemoPanel'
import { parseQR } from './services/qr'
import type { Lang } from './types'
import { beaconTick } from './beacon/runtime'
const Admin = lazy(() => import('./admin/Admin'))
const NAV = ['home', 'map', 'ai', 'plan', 'me'] as const
export default function App() {
  const s = useApp(), { page, prefs } = s
  useEffect(() => { const c = document.documentElement; c.lang = s.lang; c.dataset.theme = prefs.dark ? 'dark' : 'light'; c.classList.toggle('big', prefs.big); c.classList.toggle('contrast', prefs.contrast); c.classList.toggle('still', prefs.reduce) }, [s.lang, prefs])
  useEffect(() => { const f = () => { const q = parseQR(location.hash); if (!q) return; if (!get().user) act.login('minji'); act.scan(q) }; f(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { let last = performance.now(); const id = setInterval(() => { const t = performance.now(), dt = Math.min(.2, (t - last) / 1000); last = t; if (beaconTick(dt)) return; const a = get(); if (!a.trip?.playing || !a.route) return; const v = per(a).speed ?? SPEED[per(a).mode], m = v * a.trip.rate * dt; if (a.clock.virtual) useApp.setState({ clock: { virtual: true, min: a.clock.min + m / v / 60 } }); act.move(m) }, 50); return () => clearInterval(id) }, [])
  useEffect(() => { const k = (e: KeyboardEvent) => { const a = get(); if (e.key === 'Escape') { if (a.sheet === 'qr' || a.sheet === 'photo') useApp.setState({ sheet: null }); else if (a.ar) act.ar(false); return } if (!a.trip || /INPUT|SELECT|TEXTAREA/.test((e.target as Element).tagName)) return; const d = ({ w: 1, W: 1, ArrowUp: 1, s: -1, S: -1, ArrowDown: -1, d: 3, D: 3, a: -3, A: -3, ArrowRight: 3, ArrowLeft: -3 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); act.trip({ playing: false }); act.move(d) } if (e.key === ' ' && (e.target as Element).tagName !== 'BUTTON') { e.preventDefault(); act.trip({ playing: !a.trip.playing }) } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  const toast = s.toast && <div className={`toast ${s.toast.kind}`} role="status"><Icon n={s.toast.kind === 'ok' ? 'check' : 'bell'} />{s.toast.text}</div>
  if (!s.user) return <>{<Login />}{toast}</>
  if (page === 'admin') return <><Suspense fallback={null}><Admin /></Suspense>{toast}</>
  return <div className={`app p-${page} ${s.panel ? 'withdemo' : ''}`}>
    <header className="top"><button type="button" className="brand" onClick={() => act.page('home')}><Logo /><span><b>모두로</b><small>{T('school')}</small></span></button>
      <span className={`clock ${s.clock.virtual ? 'v' : ''}`} title={s.clock.virtual ? T('virtual') : T('realtime')}>{hm(now(s))}<small>{s.clock.virtual ? T('virtual') : T('realtime')}</small></span>
      <select aria-label={T('lang')} value={s.lang} onChange={e => act.lang(e.target.value as Lang)}>{LANGS.map(([l, n]) => <option key={l} value={l}>{n}</option>)}</select>
      <button type="button" className="demob" aria-pressed={s.panel} onClick={() => useApp.setState({ panel: !s.panel })}>{T('demo')}</button></header>
    <nav aria-label="main">{NAV.map(p => <button type="button" key={p} aria-current={page === p ? 'page' : undefined} onClick={() => act.page(p)}><Icon n={p} s={24} />{T(p)}</button>)}</nav>
    {page === 'map' ? <MapPage /> : page === 'home' ? <Home /> : page === 'ai' ? <Ai /> : page === 'plan' ? <Plan /> : page === 'me' ? <Me /> : page === 'cards' ? <Cards /> : <Sources />}
    {s.panel && <DemoPanel />}
    {s.ar && s.trip && <ArView />}
    {s.sheet === 'qr' && <QrSheet />}{s.sheet === 'photo' && <PhotoSheet />}{toast}
  </div>
}
void IBtn
