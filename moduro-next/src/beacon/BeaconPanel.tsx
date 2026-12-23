import './beacon.css'
import { T, useApp } from '../stores/app'
import { beaconApi } from './runtime'
import type { Beacon } from './types'

const bName = (b: Beacon, ko: boolean) => ko ? b.name : `${T('bc_' + b.type)} ${b.minor}`
const note = (dev: boolean) => T(dev ? 'bcDevice' : 'bcVirtual')
/** 지도 오른쪽 아래의 켜고 끄기 단추 */
export function BeaconToggle() {
  const on = useApp(s => !!s.beacon), l = T(on ? 'bcOff' : 'bcOn')
  return <button type="button" className="ibtn bc-toggle" aria-label={l} title={l} aria-pressed={on} onClick={() => on ? beaconApi.stop() : beaconApi.start()}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="1.8" fill="currentColor" /><path d="M8.300 15.700a5.200 5.200 0 0 1 0-7.400M15.700 8.300a5.200 5.200 0 0 1 0 7.400M5.300 18.700a9.500 9.500 0 0 1 0-13.400M18.700 5.300a9.500 9.500 0 0 1 0 13.400" /></svg></button>
}
export function BeaconCard() {
  const s = useApp(), b = s.beacon; if (!b) return null
  const f = b.fix, dev = b.source === 'device'
  return <section className="bc-card" aria-label={T('bcTitle')}>
    <p className="bc-note">{note(dev)}</p>
    {f ? <><p className="bc-sum"><b>{T('bcCount', { n: f.count })}</b><span>{T('bcAcc', { n: Math.max(1, Math.round(f.acc)) })}</span></p>
      <ul>{f.top.slice(0, 3).map(t => <li key={t.b.id}><b>{bName(t.b, s.lang === 'ko')}</b><span>{T('bcDist', { n: Math.max(1, Math.round(t.d)) })}</span></li>)}</ul></>
      : <p className="bc-wait">{T('bcWait')}</p>}
    {!dev && s.trip && <button type="button" className="sec bc-stray" disabled={b.straying} onClick={beaconApi.stray}>{T(b.straying ? 'bcStraying' : 'bcStray')}</button>}
  </section>
}
/** AR 화면의 작은 표시 */
export function BeaconChip() {
  const s = useApp(), b = s.beacon; if (!b) return null
  return <span className="bc-chip">{note(b.source === 'device')}{b.fix && ` · ${T('bcCount', { n: b.fix.count })} · ${T('bcAcc', { n: Math.max(1, Math.round(b.fix.acc)) })}`}
    {b.source === 'virtual' && s.trip && <button type="button" className="bc-stray" disabled={b.straying} onClick={beaconApi.stray}>{T(b.straying ? 'bcStraying' : 'bcStray')}</button>}</span>
}
