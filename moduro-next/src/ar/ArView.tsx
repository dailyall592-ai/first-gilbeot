import { useTer } from '../terrain/store'
import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { act, get, hm, now, pName, pos, repeat, stepText, T, useApp, where, notify } from '../stores/app'
import { along, lv, nextStep } from '../navigation/graph'
import { angDiff, dist } from '../utils/geo'
import { arView, toScreen } from './view'
import { Icon, IBtn, Logo } from '../components/ui'
import { planNote } from '../map/MapPage'
import type { Pt } from '../types'
import { BeaconChip } from '../beacon/BeaconPanel'
const Map3D = lazy(() => import('../map/Map3D'))

export default function ArView() {
  const s = useApp(), { route, trip, dest } = s, cv = useRef<HTMLCanvasElement>(null), vid = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null)
  const [cam, setCam] = useState(false), sensor = useRef<{ raw: number | null; off: number }>({ raw: null, off: 0 }), [hasSensor, setHas] = useState(false)
  const stopCam = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; setCam(false) }
  const startCam = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw 0
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); setCam(true)
      const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined; if (D?.requestPermission) await D.requestPermission().catch(() => 'denied')
    } catch { stopCam(); notify(T('camNo'), 'warn') }
  }
  useEffect(() => { if (cam && vid.current && stream.current) { vid.current.srcObject = stream.current; void vid.current.play().catch(() => {}) } }, [cam])
  useEffect(() => { arView.cur = { at: pos().at, heading: pos().heading ?? 0 }; return stopCam }, [])
  useEffect(() => {
    const f = (e: DeviceOrientationEvent) => { const w = (e as unknown as { webkitCompassHeading?: number }).webkitCompassHeading, h = w ?? (e.alpha != null ? 360 - e.alpha : null); if (h == null) return; const r = sensor.current; r.raw = r.raw == null ? h : (r.raw + angDiff(r.raw, h) * .2 + 360) % 360; setHas(true) }
    addEventListener('deviceorientation', f); return () => removeEventListener('deviceorientation', f)
  }, [])
  const align = () => { const h = pos().heading; if (h != null && sensor.current.raw != null) sensor.current.off = angDiff(sensor.current.raw, h) }

  useEffect(() => {
    let raf = 0; const still = matchMedia('(prefers-reduced-motion: reduce)').matches || get().prefs.reduce
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop); const c = cv.current, a = get(); if (!c) return
      const w = c.clientWidth, h = c.clientHeight, dp = Math.min(2, devicePixelRatio); if (c.width !== Math.round(w * dp)) { c.width = Math.round(w * dp); c.height = Math.round(h * dp) }
      const x = c.getContext('2d')!; x.setTransform(dp, 0, 0, dp, 0, 0); x.clearRect(0, 0, w, h); if (!a.route || !a.trip) return
      const P = pos(a), look = along(a.route, Math.min(a.route.length, a.trip.d + 1.6)), V = arView.cur, target = stream.current && sensor.current.raw != null ? sensor.current.raw + sensor.current.off : look.level === P.level ? look.heading : P.heading ?? 0
      V.heading = (V.heading + angDiff(V.heading, target) * Math.min(.36, .09 * arView.boost) + 360) % 360; const jump = dist(V.at, P.at) > 12; V.at = jump ? P.at : [V.at[0] + (P.at[0] - V.at[0]) * .25, V.at[1] + (P.at[1] - V.at[1]) * .25]
      // 실제 경로 점을 바닥(z=0)에 투영해 띠와 화살표를 그린다
      const pts: { p: Pt; d: number }[] = []; for (let d = a.trip.d + 1.2; d < Math.min(a.route.length, a.trip.d + 34); d += .5) { const q = along(a.route, d); if (q.level !== P.level) break; if (!pts.length || dist(pts[pts.length - 1].p, q.at) > .05) pts.push({ p: q.at, d }) }
      const side = (i: number, o: number): Pt => { const u = pts[Math.max(0, i - 1)].p, v = pts[Math.min(pts.length - 1, i + 1)].p, l = dist(u, v) || 1; return [pts[i].p[0] + (v[1] - u[1]) / l * o, pts[i].p[1] - (v[0] - u[0]) / l * o] }
      const hw = P.level === 'out' ? useTer.getState().on ? .7 : .95 : .55, L: number[][] = [], Rr: number[][] = []
      pts.forEach((_, i) => { const l = toScreen(side(i, -hw), 0, w, h), r = toScreen(side(i, hw), 0, w, h); if (l && r) { L.push(l); Rr.push(r) } })
      if (L.length > 1) {
        const g = x.createLinearGradient(0, h, 0, L[L.length - 1][1]); g.addColorStop(0, useTer.getState().on && P.level === 'out' ? 'rgba(0,205,235,.3)' : 'rgba(0,229,255,.62)'); g.addColorStop(1, 'rgba(0,217,217,.12)')
        x.beginPath(); L.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); [...Rr].reverse().forEach(q => x.lineTo(q[0], q[1])); x.closePath(); x.fillStyle = g; x.fill()
        x.shadowColor = '#00E5FF'; x.shadowBlur = 12; x.strokeStyle = 'rgba(0,229,255,.95)'; x.lineWidth = 3; for (const E of [L, Rr]) { x.beginPath(); E.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke() } x.shadowBlur = 0
        const gap = 5, ph = still ? 0 : (t / 420) % gap
        x.fillStyle = '#fff'; for (let i = 2; i < pts.length - 2; i++) { const m = ((i * .5 - ph) % gap + gap) % gap; if (m >= .5) continue; const f = Math.min(pts.length - 1, i + 1), tip = toScreen(pts[f].p, .02, w, h), k = (o: number, j: number) => toScreen(side(Math.max(0, i + j), o), .02, w, h), A = k(-hw * .62, -1), B = k(hw * .62, -1), C = k(0, 0); if (tip && A && B && C) { x.globalAlpha = Math.min(1, 14 / tip[2]); x.beginPath(); x.moveTo(tip[0], tip[1]); x.lineTo(B[0], B[1]); x.lineTo(C[0], C[1]); x.lineTo(A[0], A[1]); x.closePath(); x.fill() } } x.globalAlpha = 1
      }
      const tag = (p: Pt, up: number, a1: string, a2: string, col: string) => { let q = toScreen(p, up, w, h); if (!q) return; x.font = '700 17px Pretendard,sans-serif'; const W2 = Math.max(x.measureText(a1).width, 70) + 34, m = Math.min(w / 2, W2 / 2 + 10), y = Math.max(170, Math.min(h * .62, q[1])), X = Math.max(m, Math.min(w - m, q[0])); x.fillStyle = 'rgba(16,36,69,.86)'; x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.roundRect(X - W2 / 2, y - 54, W2, 50, 14); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(a1, X, y - 32); x.font = '500 14px Pretendard,sans-serif'; x.fillStyle = '#9ff4ff'; x.fillText(a2, X, y - 13); x.beginPath(); x.moveTo(X - 8, y - 4); x.lineTo(X + 8, y - 4); x.lineTo(X, y + 7); x.closePath(); x.fillStyle = col; x.fill() }
      const end = a.route.pts[a.route.pts.length - 1], left = a.route.length - a.trip.d
      if (end.level === P.level && left < 45) { const q = toScreen(end.at, 0, w, h); if (q) { x.strokeStyle = '#00E5FF'; x.lineWidth = 4; for (const k of [1, .55]) { x.beginPath(); x.ellipse(q[0], q[1], 900 / q[2] * k * .5, 900 / q[2] * k * .17, 0, 0, 7); x.stroke() } } tag(end.at, 1.9, pName(a.dest), `${Math.round(left)}m`, '#00E5FF') }
      else { const n = nextStep(a.route, a.trip.d), q = along(a.route, n.at); if (q.level === P.level) tag(q.at, 2, n.type === 'arrive' ? pName(a.dest) : stepText({ ...n, dist: n.dist }), T('ahead', { d: Math.max(1, Math.round(n.at - a.trip.d)) }), '#00D9D9') }
    }
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf)
  }, [])

  if (!route || !trip) return null
  const n = nextStep(route, trip.d), P = pos(s), left = route.length - trip.d, sec = route.seconds * left / Math.max(1, route.length), plan = s.world.plans.find(p => lv(p.building, p.floor) === P.level), cur = route.steps.filter(x => x.at <= trip.d + 1).pop()!, lead = n.at - trip.d < 12 && n.type !== 'arrive' ? n : cur
  return <div className="ar" role="dialog" aria-label={T('arroute')}>
    {cam ? <video ref={vid} playsInline muted /> : <Suspense fallback={null}><Map3D fp /></Suspense>}
    <canvas ref={cv} aria-hidden="true" />
    <header><div className="hud"><Logo s={26} /><div><b>AR</b><span>{where({ ...s.here, at: P.at, level: P.level, label: '' })}</span></div></div>
      <div className="hudb"><IBtn n="qr" label={T('scan')} onClick={() => useApp.setState({ sheet: 'qr' })} /><IBtn n="cam" label={cam ? T('arVirtual') : T('arCam')} on={cam} onClick={() => cam ? stopCam() : void startCam()} /><IBtn n="map" label={T('map')} onClick={() => act.ar(false)} /><IBtn n="x" label={T('stop')} onClick={act.endTrip} /></div></header>
    <p className="arnote">{cam ? T('arNote') : `${T('arVirtual')}${planNote(plan) ? ' · ' + planNote(plan) : ''}`}{cam && hasSensor && <button type="button" onClick={align}>{T('align')}</button>}<BeaconChip /></p>
    <footer>
      <div className="now"><span className="big"><Icon n={lead === cur && trip.d > cur.at + 3 && (cur.type === 'left' || cur.type === 'right') ? 'straight' : lead.type} s={34} /></span><div aria-live="polite"><b>{lead === n ? `${T('ahead', { d: Math.max(1, Math.round(n.at - trip.d)) })} · ${stepText(n)}` : stepText({ ...cur, type: trip.d > cur.at + 3 && (cur.type === 'left' || cur.type === 'right') ? 'straight' : cur.type, dist: Math.max(1, n.at - trip.d) })}</b><span>{pName(dest)}</span></div></div>
      <dl><div><dt>{T('left2')}</dt><dd>{Math.round(left)}m</dd></div><div><dt>{T('eta')}</dt><dd>{hm(now(s) + sec / 60)}</dd></div><div><dt>{T('takes')}</dt><dd>{T('min', { n: Math.max(1, Math.ceil(sec / 60)) })}</dd></div></dl>
      <div className="row"><IBtn n={trip.playing ? 'pause' : 'play'} label={trip.playing ? T('pause') : T('play')} onClick={() => act.trip({ playing: !trip.playing })} /><button type="button" className="hold" onClick={() => act.move(-3)} aria-label="-3m">−3m</button><button type="button" className="hold" onClick={() => act.move(3)} aria-label="+3m">+3m</button><select aria-label="speed" value={trip.rate} onChange={e => act.trip({ rate: +e.target.value })}>{[1, 2, 4, 8].map(v => <option key={v} value={v}>{v}×</option>)}</select><IBtn n="sound" label={T('again')} onClick={repeat} /><IBtn n={s.prefs.voice ? 'mute' : 'sound'} label={T('mute')} on={!s.prefs.voice} onClick={() => act.pref({ voice: !s.prefs.voice })} /></div>
    </footer>
  </div>
}
