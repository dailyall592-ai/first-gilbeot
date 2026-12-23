import { useMemo, useRef, useState } from 'react'
import Map2D, { type Proj } from '../map/Map2D'
import { act, bName, notify, useApp } from '../stores/app'
import { campus, EMPTY, validation, type Overrides } from '../services/data'
import type { FloorPlan, Pt } from '../types'
import { centroid, dist, inside } from '../utils/geo'
import { Icon } from '../components/ui'
type Tool = 'bld' | 'node' | 'edge' | 'plan'
const orig = campus.buildings as unknown as { id: string; polys: Pt[][]; entrances: { id: string; at: Pt }[] }[]
const isPt = (p: unknown): p is Pt => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && isFinite(v))
function valid(o: unknown): o is Overrides { const x = o as Overrides; return !!x && typeof x.buildings === 'object' && typeof x.nodes === 'object' && Array.isArray(x.closed) && Array.isArray(x.plans) && Object.values(x.nodes).every(isPt) && Object.entries(x.buildings).every(([k, b]) => orig.some(q => q.id === k) && (!b.polys || b.polys.every(l => l.length > 2 && l.every(isPt)))) && x.plans.every(p => orig.some(q => q.id === p.building) && Number.isInteger(p.floor) && Array.isArray(p.rooms) && p.rooms.every(r => typeof r.id === 'string' && Array.isArray(r.name) && r.poly.every(isPt) && (r.door === null || isPt(r.door))) && p.corridors.every(c => c.every(isPt)) && p.verticals.every(v => isPt(v.at))) }

export default function Admin() {
  const s = useApp(), ov = s.ov, [tool, setTool] = useState<Tool>('bld'), [b, setB] = useState('b3'), [ghost, setGhost] = useState(true), hist = useRef<Overrides[]>([]), [, force] = useState(0)
  const [fl, setFl] = useState(1), [pt, setPt] = useState<'room' | 'door' | 'corr' | 'stair' | 'elevator' | 'pan'>('pan'), [draft, setDraft] = useState<Pt[]>([]), [name, setName] = useState(''), [img, setImg] = useState<{ url: string; w: number; h: number; at: Pt; rot: number; k: number; op: number } | null>(null), [conv, setConv] = useState<{ px: Pt; w: Pt } | null>(null)
  const drag = useRef<{ f: (p: Pt) => Overrides; img?: boolean } | null>(null), B = s.world.buildings.find(x => x.id === b)!
  const commit = (n: Overrides, keep = true) => { if (keep) { hist.current.push(ov); if (hist.current.length > 60) hist.current.shift() } act.overrides(n); force(v => v + 1) }
  const setPolys = (polys: Pt[][]): Overrides => ({ ...ov, buildings: { ...ov.buildings, [b]: { ...ov.buildings[b], polys } } })
  const turn = (deg: number) => { const a = -deg * Math.PI / 180, c = centroid(B.polys[0]); commit(setPolys(B.polys.map(l => l.map(([x, y]) => [c[0] + (x - c[0]) * Math.cos(a) - (y - c[1]) * Math.sin(a), c[1] + (x - c[0]) * Math.sin(a) + (y - c[1]) * Math.cos(a)] as Pt)))) }
  const plan: FloorPlan = ov.plans.find(p => p.building === b && p.floor === fl) ?? { building: b, floor: fl, status: 'documented', rooms: [], corridors: [], corridorWidth: 2.4, verticals: [] }
  const setPlan = (p: FloorPlan) => commit({ ...ov, plans: [...ov.plans.filter(x => !(x.building === b && x.floor === fl)), p] })
  const finish = () => { if (pt === 'room' && draft.length > 2) { const id = name.trim() || `${b}-${fl}-${plan.rooms.length + 1}`; setPlan({ ...plan, rooms: [...plan.rooms.filter(r => r.id !== id), { id, name: [id, id, id, id], kind: /화장실|restroom/i.test(id) ? 'restroom' : 'room', poly: draft, door: null, status: 'documented' }] }) } if (pt === 'corr' && draft.length > 1) setPlan({ ...plan, corridors: [...plan.corridors, draft] }); setDraft([]); setName('') }
  const tap = (p: Pt, pr: Proj) => {
    if (tool === 'bld') { const h = s.world.buildings.find(x => x.polys.some(l => inside(p, l))); if (h) setB(h.id) }
    if (tool === 'edge') { let best: { id: string; d: number } | null = null; for (const e of s.world.raw.edges) { const a = s.world.raw.nodes[e.a] as Pt, c = s.world.raw.nodes[e.b] as Pt; for (let t = 0; t <= 1; t += .1) { const d = dist(p, [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); if (!best || d < best.d) best = { id: e.id, d } } } if (best && best.d * pr.s < 18) { const id = best.id, w = ov.wheelchair[id], closed = ov.closed.includes(id); /* 미확인 → 휠체어 가능 → 휠체어 불가 → 폐쇄 → 미확인 */ if (closed) commit({ ...ov, closed: ov.closed.filter(x => x !== id) }); else if (!w) commit({ ...ov, wheelchair: { ...ov.wheelchair, [id]: 'yes' } }); else if (w === 'yes') commit({ ...ov, wheelchair: { ...ov.wheelchair, [id]: 'no' } }); else { const { [id]: _, ...rest } = ov.wheelchair; void _; commit({ ...ov, wheelchair: rest, closed: [...ov.closed, id] }) } } }
    if (tool === 'plan') {
      if (pt === 'room' || pt === 'corr') setDraft([...draft, p])
      if (pt === 'door' && plan.rooms.length) { const r = [...plan.rooms].sort((x, y) => (inside(p, x.poly) ? 0 : dist(p, centroid(x.poly))) - (inside(p, y.poly) ? 0 : dist(p, centroid(y.poly))))[0]; setPlan({ ...plan, rooms: plan.rooms.map(x => x.id === r.id ? { ...x, door: p } : x) }) }
      if (pt === 'stair' || pt === 'elevator') { const id = name.trim() || (pt === 'stair' ? 'stair-1' : 'elev-1'); setPlan({ ...plan, verticals: [...plan.verticals.filter(v => v.id !== id), { id, type: pt, name: id.replace('elev-', ''), at: p }] }) }
    }
  }
  const grab = (e: React.PointerEvent, pr: Proj, f: (p: Pt) => void) => {
    e.stopPropagation(); const svg = (e.target as Element).closest('svg')!, r = svg.getBoundingClientRect(); hist.current.push(ov); const mv = (v: PointerEvent) => f(pr.inv(v.clientX - r.left, v.clientY - r.top)), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); force(v => v + 1) }; addEventListener('pointermove', mv); addEventListener('pointerup', up)
  }
  void drag; void conv; void setConv
  const H = ({ q, pr, f, c = '', t }: { q: Pt; pr: Proj; f: (p: Pt) => void; c?: string; t?: string }) => { const [x, y] = pr.p(q); return <circle data-grab cx={x} cy={y} r="9" className={'h ' + c} onPointerDown={e => grab(e, pr, f)}>{t && <title>{t}</title>}</circle> }
  const overlay = (pr: Proj) => {
    const P = (l: Pt[], close = true) => 'M' + l.map(q => pr.p(q).join(' ')).join('L') + (close ? 'Z' : '')
    return <g className="edit">
      {ghost && orig.map(o => o.polys.map((l, i) => <path key={o.id + i} d={P(l)} className="ghost" />))}
      {tool === 'bld' && <>{B.polys.map((l, i) => <path key={i} d={P(l)} className="sel" />)}{B.polys.map((l, i) => l.map((q, k) => <H key={`${i}.${k}`} q={q} pr={pr} f={p => act.overrides(setPolys(B.polys.map((m, j) => j === i ? m.map((v, n) => n === k ? p : v) : m)))} />))}<H q={centroid(B.polys[0])} pr={pr} c="mv" t="건물 이동" f={p => { const c = centroid(B.polys[0]); act.overrides(setPolys(B.polys.map(l => l.map(v => [v[0] + p[0] - c[0], v[1] + p[1] - c[1]] as Pt)))) }} /></>}
      {tool === 'node' && Object.entries(s.world.raw.nodes).map(([id, q]) => <H key={id} q={q as Pt} pr={pr} c={id.startsWith('ent-') ? 'ent' : 'nd'} t={id} f={p => act.overrides({ ...ov, nodes: { ...ov.nodes, [id]: p } })} />)}
      {(tool === 'edge' || tool === 'node') && s.world.raw.edges.map(e => <path key={e.id} d={P([s.world.raw.nodes[e.a], s.world.raw.nodes[e.b]] as Pt[], false)} className={`ed ${ov.closed.includes(e.id) ? 'closed' : ov.wheelchair[e.id] ?? ''}`} />)}
      {tool === 'plan' && <>{img && (() => { const [x, y] = pr.p(img.at); return <g transform={`translate(${x} ${y}) rotate(${img.rot - pr.rot}) scale(${img.k * pr.s})`}><image href={img.url} x={-img.w / 2} y={-img.h / 2} width={img.w} height={img.h} opacity={img.op} /></g> })()}{img && <H q={img.at} pr={pr} c="mv" t="도면 이동" f={p => setImg(i => i && { ...i, at: p })} />}
        {plan.corridors.map((c, i) => <path key={i} d={P(c, false)} className="corrline" />)}{plan.rooms.map(r => { const [x, y] = pr.p(centroid(r.poly)); return <g key={r.id}><path d={P(r.poly)} className="proom" /><text x={x} y={y} fontSize="12">{r.id}</text>{r.door && <circle cx={pr.p(r.door)[0]} cy={pr.p(r.door)[1]} r="5" className="pdoor" />}</g> })}{plan.verticals.map(v => { const [x, y] = pr.p(v.at); return <g key={v.id}><rect x={x - 7} y={y - 7} width="14" height="14" className="pver" /><text x={x} y={y - 10} fontSize="12">{v.id}</text></g> })}
        {draft.length > 0 && <path d={P(draft, false)} className="draft" />}{draft.map((q, i) => <circle key={i} cx={pr.p(q)[0]} cy={pr.p(q)[1]} r="4" className="pdoor" />)}</>}
    </g>
  }
  const out = useMemo(() => JSON.stringify(ov, null, 1), [ov]), imp = (t: string) => { try { const o = { ...EMPTY, ...JSON.parse(t) }; if (!valid(o)) throw 0; commit(o); notify('불러왔어요', 'ok') } catch { notify('형식이 맞지 않는 JSON이에요', 'warn') } }
  const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'application/json' })); a.download = 'moduro-overrides.json'; a.click(); void navigator.clipboard?.writeText(out).catch(() => {}) }
  const noDoor = s.ov.plans.flatMap(p => p.rooms.filter(r => !r.door).map(r => `${bName(p.building)} ${p.floor}층 ${r.id}: 출입문 없음`)), noCorr = s.ov.plans.filter(p => !p.corridors.length).map(p => `${bName(p.building)} ${p.floor}층: 복도선 없음`)
  return <div className="admin"><div className="stage"><Map2D plain overlay={overlay} onTap={tap} /></div>
    <aside><header><h1>지도 보정 도구</h1><button type="button" className="link" onClick={() => act.page('me')}>닫기</button></header>
      <div className="seg" role="group">{([['bld', '건물'], ['node', '출입구·길'], ['edge', '통행 설정'], ['plan', '실내 도면']] as [Tool, string][]).map(([k, l]) => <button type="button" key={k} aria-pressed={tool === k} onClick={() => { setTool(k); setDraft([]) }}>{l}</button>)}</div>
      {tool === 'bld' && <><p>지도에서 건물을 누르고 모서리 점을 끌어 맞추세요. 가운데 큰 점은 건물 전체를 옮깁니다.</p><p><b>{B.name[0]}</b> · 회전</p><div className="row wrap">{[-5, -1, 1, 5].map(d => <button type="button" className="chip" key={d} onClick={() => turn(d)}>{d > 0 ? '+' : ''}{d}°</button>)}<button type="button" className="chip" onClick={() => { const { [b]: _, ...r } = ov.buildings; void _; commit({ ...ov, buildings: r }) }}>이 건물 원래대로</button></div></>}
      {tool === 'node' && <p>주황 점은 출입구, 파란 점은 길의 꺾이는 지점입니다. 끌어서 현장 위치에 맞추세요.</p>}
      {tool === 'edge' && <p>길을 누를 때마다 미확인(회색) → 휠체어 가능(초록) → 불가(빨강) → 폐쇄(점선) 순으로 바뀝니다.</p>}
      {tool === 'plan' && <><div className="row"><select aria-label="건물" value={b} onChange={e => { setB(e.target.value); setDraft([]) }}>{s.world.buildings.map(x => <option key={x.id} value={x.id}>{x.name[0]}</option>)}</select><select aria-label="층" value={fl} onChange={e => { setFl(+e.target.value); setDraft([]) }}>{[-1, 1, 2, 3, 4, 5, 6, 7].map(f => <option key={f} value={f}>{f < 0 ? 'B1' : f + 'F'}</option>)}</select></div>
        <label className="file">실제 도면 이미지 올리기<input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (!f) return; const url = URL.createObjectURL(f), i = new Image(); i.onload = () => setImg({ url, w: i.width, h: i.height, at: centroid(B.polys[0]), rot: 0, k: 50 / Math.max(i.width, i.height), op: .6 }); i.src = url }} /></label>
        {img && <><label className="rng">회전 <b>{img.rot}°</b><input type="range" min="-180" max="180" value={img.rot} onChange={e => setImg({ ...img, rot: +e.target.value })} /></label><label className="rng">크기 <b>{(img.w * img.k).toFixed(1)}m</b><input type="range" min="5" max="150" step=".2" value={img.w * img.k} onChange={e => setImg({ ...img, k: +e.target.value / img.w })} /></label><label className="rng">투명도<input type="range" min="0" max="1" step=".05" value={img.op} onChange={e => setImg({ ...img, op: +e.target.value })} /></label></>}
        <div className="row wrap">{([['pan', '둘러보기'], ['room', '방'], ['door', '출입문'], ['corr', '복도선'], ['stair', '계단'], ['elevator', '엘리베이터']] as [typeof pt, string][]).map(([k, l]) => <button type="button" className="chip" key={k} aria-pressed={pt === k} onClick={() => { setPt(k); setDraft([]) }}>{l}</button>)}</div>
        {pt !== 'pan' && pt !== 'door' && pt !== 'corr' && <input id="pname" placeholder={pt === 'room' ? '방 번호나 이름 (예: 3203)' : '층마다 같은 이름 (예: elev-A)'} value={name} onChange={e => setName(e.target.value)} />}
        {draft.length > 0 && <button type="button" className="pri" onClick={finish}>그리기 완료 ({draft.length}점)</button>}<p className="notes">실제 도면을 하나라도 등록한 건물에서는 가상 시연 도면이 사라지고, 그린 복도와 문으로 길을 찾습니다.</p></>}
      <div className="row wrap"><button type="button" className="sec" disabled={!hist.current.length} onClick={() => { const p = hist.current.pop(); if (p) act.overrides(p); force(v => v + 1) }}>실행 취소</button><button type="button" className="sec" onClick={dl}>JSON 내보내기</button><label className="file">불러오기<input type="file" accept="application/json,.json" onChange={async e => { const f = e.target.files?.[0]; if (f) imp(await f.text()) }} /></label><button type="button" className="sec" onClick={() => commit(EMPTY)}>모두 원래대로</button></div>
      <label className="tog"><span>원본 외곽선 겹쳐 보기</span><input type="checkbox" role="switch" checked={ghost} onChange={() => setGhost(!ghost)} /></label><p className="notes">고친 내용은 원본 파일과 따로 이 브라우저에 자동 저장됩니다.</p>
      <h2>확인할 항목</h2><ul className="iss">{[...noDoor, ...noCorr].map(t => <li key={t} className="warn"><Icon n="x" s={16} />{t}</li>)}{validation.issues.map((i, k) => <li key={k} className={i.level === "warn" || i.level === "error" ? "warn" : ""}>{'building' in i && i.building ? <b>{bName(i.building as string)} </b> : null}{i.text}</li>)}</ul></aside></div>
}
