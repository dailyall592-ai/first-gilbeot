import { useEffect, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { act, classes, departure, hm, me, now, per, pName, T, useApp, where, notify } from '../stores/app'
import { li, nm, people, qr, tasks, validation } from '../services/data'
import { advise, alarm, ask, pending, tools, type Btn, type Reply } from '../ai/agent'
import { queueAt } from '../ai/optimize'
import { LANGS } from '../i18n'
import { SPEED } from '../navigation/graph'
import { Badge, Icon, IBtn, Logo } from '../components/ui'
import { MODES } from '../map/MapPage'

const Btns = ({ b }: { b: Btn[] }) => <div className="row wrap">{b.map((x, i) => <button type="button" key={i} className={i ? 'sec' : 'pri'} onClick={x.run}>{x.label}</button>)}</div>
export function Login() {
  const [no, setNo] = useState(''), [bad, setBad] = useState(false), lang = useApp(s => s.lang)
  const go = () => { const v = no.trim().toUpperCase(), p = people.find(x => x.no === v) ?? (v === 'PRE-001' ? people[0] : null); p ? act.login(p.id) : setBad(true) }
  return <main className="login"><div className="hero"><Logo s={64} /><h1>모두로</h1><p>{T('slogan')}</p><svg viewBox="0 0 400 220" aria-hidden="true"><path d="M20 200C90 200 80 120 150 120S210 170 260 150 290 60 372 46" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="26" strokeLinecap="round" /><path d="M20 200C90 200 80 120 150 120S210 170 260 150 290 60 372 46" fill="none" stroke="#00D9D9" strokeWidth="5" strokeDasharray="1 13" strokeLinecap="round" /><circle cx="372" cy="46" r="11" fill="#fff" /><circle cx="20" cy="200" r="8" fill="#fff" /></svg></div>
    <section><div className="row wrap" role="group" aria-label={T('lang')}>{LANGS.map(([l, n]) => <button type="button" className="chip" key={l} aria-pressed={lang === l} onClick={() => act.lang(l)}>{n}</button>)}</div>
      <form onSubmit={e => { e.preventDefault(); go() }}><label htmlFor="sid">학번 · Student ID</label><div className="row"><input id="sid" value={no} placeholder="20260001 / PRE-001" onChange={e => { setNo(e.target.value); setBad(false) }} /><button type="submit" className="pri">{T('ok')}</button></div>{bad && <p className="warn" role="alert">20260001, 20260002, PRE-001</p>}</form>
      <div className="who">{people.map(p => <button type="button" key={p.id} onClick={() => act.login(p.id)}><b>{nm(p.name, lang)}</b><span>{nm(p.type, lang)} · {nm(p.from, lang)}</span><Icon n="chev" /></button>)}</div>
      <p className="notes">공모전 시연용 가상 계정입니다. 실제 학사 시스템과 연결되어 있지 않으며 개인정보를 받지 않습니다.</p></section></main>
}
export function Home() {
  const s = useApp(), p = me(s), d = departure(s), u = per(s), left = p.tasks.length - pending().length, [tip, setTip] = useState<Reply>({ text: '', btns: [] }), cs = classes(s)
  useEffect(() => setTip(advise()), [s.here, s.clock, s.dest, s.lang, s.inc, s.per, s.tick])
  return <main className="page home"><h1>{T('hello', { n: nm(p.call, s.lang) })}</h1>
    <section className="next">{d ? <><p>{T('next')} · {T('inmin', { n: d.c[1] - now(s) })}</p><h2>{nm(d.c[3], s.lang)}</h2><p className="where"><Icon n="arrive" />{pName(d.c[4])}</p>
      {d.r ? <dl><div><dt>{T('takes')}</dt><dd>{T('min', { n: d.mins })}</dd></div><div><dt>{T('leave')}</dt><dd>{hm(d.leave)}</dd></div><div><dt>{T('eta')}</dt><dd>{hm(d.arrive)}</dd></div></dl> : <p>{T('noaccess')}</p>}
      <div className="row"><button type="button" className="white" onClick={() => { act.dest(d.c[4]); act.go() }}><Icon n="right" />{T('route')}</button><button type="button" className="cy" onClick={() => tools.startARNavigation(d.c[4])}><Icon n="ar" />{T('arroute')}</button></div></> : <h2>{T('done')}</h2>}
      <p className="from">{T('loc')}: {where(s.here)}</p></section>
    <section className="quick">{([['qr', 'qr', () => useApp.setState({ sheet: 'qr' })], ['cam', 'photo', () => useApp.setState({ sheet: 'photo' })], ['map', 'campus', () => { act.page('map'); act.campus() }], ['wheel', 'access', () => { act.mode('nostairs'); act.go() }], ['doc', 'office', () => act.page('plan')], ['bell', 'alarm', alarm]] as [string, string, () => void][]).map(([i, k, f]) => <button type="button" key={k} onClick={f}><Icon n={i} s={26} />{T(k)}</button>)}</section>
    <div className="cols"><section><h2>모두로 AI</h2><p className="tip">{tip.text}</p><Btns b={tip.btns.slice(0, 2)} /><h2>{T('onboard')}</h2><button type="button" className="prog" onClick={() => act.page('plan')}><span><i style={{ width: `${left / p.tasks.length * 100}%` }} /></span><b>{left}/{p.tasks.length}</b></button></section>
      <section><h2>{T('today')}</h2><ol className="tl">{cs.map(c => <li key={c[0]} className={c[2] <= now(s) ? 'past' : c === d?.c ? 'cur' : ''}><time>{hm(c[1])}</time><button type="button" onClick={() => act.show(c[4])}><b>{nm(c[3], s.lang)}</b><span>{pName(c[4])}</span></button></li>)}</ol></section></div></main>
}
export function Ai() {
  const s = useApp(), [q, setQ] = useState(''), [m, setM] = useState<{ me?: string; r?: Reply }[]>([]), end = useRef<HTMLDivElement>(null)
  useEffect(() => { setM([{ r: advise() }]) }, [s.user, s.lang]); useEffect(() => { void end.current?.scrollIntoView({ block: 'nearest' }) }, [m])
  const send = (t: string) => { if (!t.trim()) return; const r = ask(t); setM(x => [...x, { me: t }, { r }]); setQ('') }
  return <main className="page ai"><h1>모두로 AI</h1><p className="notes">{T('rule')}</p><div className="chat" aria-live="polite">{m.map((x, i) => x.me ? <p key={i} className="mine">{x.me}</p> : <div key={i} className="bot"><p>{x.r!.text}</p>{x.r!.btns.length > 0 && <Btns b={x.r!.btns} />}</div>)}<div ref={end} /></div>
    <div className="dock"><div className="chips sc">{[1, 2, 3, 4, 5, 6, 7, 8].map(i => <button type="button" key={i} onClick={() => send(T('q' + i))}>{T('q' + i)}</button>)}</div><form className="row" onSubmit={e => { e.preventDefault(); send(q) }}><input id="ask" aria-label={T('ask')} placeholder={T('ask')} value={q} onChange={e => setQ(e.target.value)} /><button type="submit" className="pri">{T('ok')}</button></form></div></main>
}
export function Plan() {
  const s = useApp(), p = me(s), u = per(s), [wk, setWk] = useState(false), [r, setR] = useState<ReturnType<typeof tools.optimizeSchedule>>(null), list = [...pending(), ...p.tasks.filter(t => u.done.includes(t))]
  useEffect(() => setR(null), [s.user, s.inc.queueUp, s.per])
  const days = ['월', '화', '수', '목', '금'], cs = classes(s)
  return <main className="page"><h1>{T('plan')}</h1><div className="cols"><section><div className="hd"><h2>{T('today')}</h2><div className="seg" role="group"><button type="button" aria-pressed={!wk} onClick={() => setWk(false)}>{T('day')}</button><button type="button" aria-pressed={wk} onClick={() => setWk(true)}>{T('week')}</button></div></div>
    {wk ? <><div className="week">{days.map((d, i) => <div key={d}><b>{d}</b>{cs.map(c => <span key={c[0]} className={i === 0 ? 'on' : ''} title={nm(c[3], s.lang)}>{i === 0 ? hm(c[1]) : ''}</span>)}</div>)}</div><p className="notes">시연 시간표는 하루(월요일로 표시)만 준비되어 있어요.</p></> : <ol className="tl">{cs.map(c => <li key={c[0]} className={c[2] <= now(s) ? 'past' : ''}><time>{hm(c[1])}<br />{hm(c[2])}</time><button type="button" onClick={() => { act.dest(c[4]); act.go() }}><b>{nm(c[3], s.lang)}</b><span>{pName(c[4])}</span></button><Icon n="right" /></li>)}</ol>}</section>
    <section><div className="hd"><h2>{T('onboard')}</h2><b>{u.done.filter(t => p.tasks.includes(t)).length}/{p.tasks.length}</b></div><p className="notes">{T('queue')}</p>
      <ul className="tasks">{list.map(t => { const k = tasks[t]; return <li key={t}><label><input type="checkbox" checked={u.done.includes(t)} onChange={() => act.done(t)} /><span><b>{nm(k.name, s.lang)}</b>{k.place && <small>{pName('f:' + k.place)} · {T('wait', { n: queueAt(t, now(s), s.inc.queueUp) })} + {T('min', { n: k.serve! })} · {hm(k.open!)}–{hm(k.close!)}{k.after && ` · ${nm(tasks[k.after].name, s.lang)} →`}</small>}</span></label>{k.place && <IBtn n="right" label={T('route')} onClick={() => { act.dest('f:' + k.place); act.go() }} />}</li> })}</ul>
      <button type="button" className="sec wide" onClick={() => { const x = tools.optimizeSchedule(); setR(x); if (!x) notify(T('nosave')) }}><Icon n="ai" />{T('optimize')}</button>
      {r && <div className="optim"><h3>{r.saved > 0 ? T('saved', { n: r.saved }) : T('nosave')}</h3><p>{hm(r.base.end)} → <b>{hm(r.best.end)}</b></p><ol>{r.best.stops.map(x => <li key={x.id}>{hm(x.arrive)} <b>{nm(tasks[x.id].name, s.lang)}</b> · {T('wait', { n: x.wait })}</li>)}</ol><button type="button" className="pri" onClick={() => { act.order(r.best.order); act.go() }}>{T('apply')}</button></div>}</section></div></main>
}
const Tog = ({ k }: { k: 'voice' | 'big' | 'contrast' | 'dark' | 'reduce' }) => { const v = useApp(s => s.prefs[k]); return <label className="tog"><span>{T(k)}</span><input type="checkbox" role="switch" checked={v} onChange={() => act.pref({ [k]: !v })} /></label> }
export function Me() {
  const s = useApp(), p = me(s), u = per(s), sp = u.speed ?? SPEED[u.mode], [sure, setSure] = useState(false)
  return <main className="page"><h1>{nm(p.name, s.lang)}</h1><p>{p.no} · {nm(p.type, s.lang)} · {nm(p.from, s.lang)} <Badge s="demo" /></p><div className="cols"><section>
    <h2>{T('mode')}</h2><div className="modes" role="group">{MODES.map(m => <button type="button" key={m} aria-pressed={u.mode === m} onClick={() => act.mode(m)}>{T(m)}</button>)}</div>
    <label className="rng">{T('speed')} <b>{sp.toFixed(1)}m/s</b><input type="range" min=".4" max="1.8" step=".1" value={sp} onChange={e => act.speed(+e.target.value)} /></label><label className="rng">{T('margin')} <b>{T('min', { n: u.margin })}</b><input type="range" min="0" max="20" value={u.margin} onChange={e => act.margin(+e.target.value)} /></label>
    <h2>{T('lang')}</h2><div className="row wrap">{LANGS.map(([l, n]) => <button type="button" className="chip" key={l} aria-pressed={s.lang === l} onClick={() => act.lang(l)}>{n}</button>)}</div>
    <h2>{T('switch')}</h2><div className="row wrap">{people.map(x => <button type="button" className="chip" key={x.id} aria-pressed={x.id === s.user} onClick={() => act.login(x.id)}>{nm(x.name, s.lang)}</button>)}</div></section>
    <section><Tog k="voice" /><label className="rng">{T('vrate')} <b>{s.prefs.vrate}×</b><input type="range" min=".6" max="1.6" step=".1" value={s.prefs.vrate} onChange={e => act.pref({ vrate: +e.target.value })} /></label><Tog k="big" /><Tog k="contrast" /><Tog k="dark" /><Tog k="reduce" />
      <div className="menu">{([['sources', 'sources'], ['cards', 'cards'], ['admin', 'admin']] as const).map(([k, g]) => <button type="button" key={k} onClick={() => act.page(g)}>{T(k)}<Icon n="chev" /></button>)}<button type="button" onClick={() => sure ? act.reset() : setSure(true)}>{T('reset')}{sure ? ' ?' : ''}<Icon n="chev" /></button><button type="button" onClick={act.logout}>{T('logout')}<Icon n="chev" /></button></div></section></div></main>
}
export function Sources() {
  const L: [string, string, string][] = [
    ['건물 외곽선', 'estimated', 'Esri World Imagery 위성영상(2026-12-23 열람)에서 지붕 윤곽을 눈으로 추적했습니다. 지상 외벽과 몇 m 차이 날 수 있습니다.'], ['학교 경계·주변 도로', 'estimated', '© OpenStreetMap contributors (ODbL). 교내 길은 위성영상으로 보완했습니다.'], ['건물 대표 좌표', 'estimated', '사용자가 제공한 13곳. 모두 추적한 건물과 11m 안에서 일치합니다.'], ['건물 높이', 'estimated', '층수와 그림자 길이로 짐작한 값입니다.'], ['출입구', 'estimated', '가장 가까운 길 쪽 외벽으로 추정했습니다. 현장 확인이 필요합니다.'],
    ['층별 시설 목록(본관·2·3호관·e스포츠동)', 'documented', '사용자의 기존 프로토타입 ‘안에서 길찾기’에서 가져왔습니다. 그 자료는 학교 공식 층별 안내를 참고했다고 적혀 있습니다.'], ['QR 번호 29개', 'documented', '사용자 제공 기록. 이 가운데 7개는 번호만 있고 위치는 미확인입니다.'],
    ['실내 도면(건물 11곳, 54개 층)', 'documented', '방 이름과 번호, 배치는 학교 홈페이지의 층별 안내 도면에서 옮겼습니다. 도면을 위성영상 외곽선에 맞춰 놓은 방향, 크기, 실제 위치와 걷는 길은 추정입니다.'], ['비콘의 위치, 번호, 신호', 'demo', '시험용으로 만든 가상 비콘입니다. 실제로 설치된 비콘이 아닙니다.'], ['인물·시간표·체크리스트·대기열', 'demo', '공모전 시연용으로 만든 가상 자료입니다.'], ['엘리베이터·결빙·혼잡 센서', 'demo', '발표자가 켜고 끄는 가상 센서입니다.'], ['모두로 AI', 'demo', '외부 생성형 AI 없이 규칙으로 동작합니다. 시간과 거리는 앱의 경로 계산값입니다.'], ['외국어 번역', 'unknown', '원어민과 학교의 검토가 필요합니다.']]
  return <main className="page"><h1>{T('sources')}</h1><div className="src">{L.map(([a, b, c]) => <div key={a}><h2>{a} <Badge s={b as 'demo'} /></h2><p>{c}</p></div>)}</div>
    <h2>참고하지 못한 자료</h2><p>네이버 지도는 개발 환경에서 접속이 막혀 확인하지 못했습니다. 카카오맵과 Google 지도, 복도 영상, 강의실 사진도 사용하지 않았습니다.</p>
    <h2>현장 확인이 필요한 항목 {validation.issues.length}건</h2><button type="button" className="sec" onClick={() => act.page('admin')}>{T('admin')}</button></main>
}
export function Cards() {
  const [base, setBase] = useState(qr.baseUrl), mk = (t: string) => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }
  return <main className="page cards"><div className="noprint"><h1>{T('cards')}</h1><label htmlFor="qbase">QR 주소 앞부분</label><div className="row"><input id="qbase" value={base} onChange={e => setBase(e.target.value)} /><button type="button" className="sec" onClick={() => setBase(location.origin + location.pathname + '#qr=')}>이 주소로</button><button type="button" className="pri" onClick={() => window.print()}>인쇄</button></div><p className="notes">기본 주소는 기존 배포본(chatgpt.site)으로 연결됩니다. 이 앱을 다른 주소에 올리면 그 주소로 다시 만들어 인쇄하세요. 앱은 어느 주소든 번호를 읽어 인식합니다.</p></div>
    <div className="grid">{qr.items.map(i => <figure key={i.id} className={i.place ? '' : 'off'}><div dangerouslySetInnerHTML={{ __html: mk(base + i.id) }} /><figcaption><b>{i.id}</b>{i.label}{!i.place && <Badge s="unknown" />}</figcaption></figure>)}</div></main>
}
void li
