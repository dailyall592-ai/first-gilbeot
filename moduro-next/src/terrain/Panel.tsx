import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Icon } from '../components/ui'
import { L } from '../simple/lang'
import { act, useApp } from '../stores/app'
import type { Pt } from '../types'
import type { Prof } from './dem'
import { deg, grade, gradeAt, ground, RAMP, SLOPE, slopeAt, stats, T } from './ground'
import { setTer, startMeasure, useTer } from './store'

export const gradeName = (p: number) => [L('평지', 'Flat', 'Bằng phẳng'), L('완만한 비탈', 'Gentle slope', 'Dốc nhẹ'), L('비탈', 'Slope', 'Dốc'), L('급경사', 'Steep', 'Dốc đứng')][grade(p)]
export const hill = (g: number) => grade(g) === 0 ? L('평지', 'level', 'bằng phẳng') : g > 0 ? L(`오르막 약 ${Math.round(g)}%`, `uphill ${Math.round(g)}%`, `lên dốc ${Math.round(g)}%`) : L(`내리막 약 ${Math.round(-g)}%`, `downhill ${Math.round(-g)}%`, `xuống dốc ${Math.round(-g)}%`)
/** 오른쪽 아래 '지형' 버튼과 펼친 창 */
export function TerrainPanel({ busy }: { busy: boolean }) {
  const t = useTer(), dark = useApp(s => s.prefs.dark), sw = (k: 'on' | 'contour' | 'color' | 'slope', n: string) => <label className="sw"><span>{n}</span><input type="checkbox" role="switch" checked={t[k]} onChange={() => { const v = !t[k]; setTer({ [k]: v }); if (k === 'on' && v) act.view('3d') }} /></label>
  if (!t.open) return <button type="button" className="tbtn" aria-expanded={false} onClick={() => useTer.setState({ open: true, spot: null })}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M2 20 9 7l4 7 3-5 6 11z" /></svg>{L('지형', 'Terrain', 'Địa hình')}</button>
  return <section className="tpan" aria-label={L('지형', 'Terrain', 'Địa hình')}><header><h2>{L('지형', 'Terrain', 'Địa hình')}</h2><button type="button" className="x" aria-label={L('닫기', 'Close', 'Đóng')} onClick={() => useTer.setState({ open: false })}><Icon n="x" s={20} /></button></header>
    {sw('on', L('자세한 지형 보기', 'Show detailed terrain', 'Hiện địa hình chi tiết'))}
    {t.on && <>{sw('color', L('높이 색', 'Height colors', 'Màu độ cao'))}{t.color && <div className="ramp" aria-hidden="true"><i style={{ background: `linear-gradient(90deg,${RAMP.map(r => r[dark ? 2 : 1]).join()})` }} /><p>{RAMP.filter((_, i) => i % 2 === 0).map(r => <span key={r[0]}>{r[0]}m</span>)}</p></div>}
      {sw('contour', L('등고선', 'Contour lines', 'Đường đồng mức'))}{sw('slope', L('길 경사', 'Road slope', 'Độ dốc đường'))}
      {t.slope && <ul className="sleg">{[L('평지', 'Flat', 'Phẳng') + ' ~3%', '3~8%', '8~15%', L('급경사', 'Steep', 'Dốc đứng') + ' 15%~'].map((n, i) => <li key={n}><i style={{ background: SLOPE[i] }} />{n}</li>)}</ul>}
      <button type="button" className="b2" disabled={busy} onClick={() => startMeasure()}>{L('두 곳 사이 재기', 'Measure two points', 'Đo giữa hai điểm')}</button>
      <p className="tiny">{L(`위성 표고(약 30m 간격)로 만든 추정값입니다. 둘레 산 정상 ${T.check.peaks}곳과 견주면 보통 ${Math.round(T.check.median)}m, 많게는 ${Math.ceil(T.check.p90)}m쯤 다릅니다. 짧은 계단이나 옹벽은 나타나지 않고, 점선은 확실하지 않은 경사입니다. 3D 화면의 벽, 창문, 나무는 꾸민 모습이라 실제와 다를 수 있습니다.`, `Estimated from satellite heights (about 30 m apart). Against ${T.check.peaks} nearby summits it is usually ${Math.round(T.check.median)} m off, up to about ${Math.ceil(T.check.p90)} m. Short stairs and walls do not show. Dotted slopes are uncertain. Walls, windows and trees in 3D are illustrative.`, `Ước tính từ độ cao vệ tinh (cách nhau khoảng 30 m). So với ${T.check.peaks} đỉnh núi quanh đây thường lệch ${Math.round(T.check.median)} m, nhiều nhất khoảng ${Math.ceil(T.check.p90)} m. Bậc thang ngắn và tường chắn không hiện. Nét chấm là độ dốc chưa chắc chắn. Tường, cửa sổ và cây trong 3D chỉ là minh họa.`)}</p></>}</section>
}
/** 누른 곳의 해발고도와 경사 */
export function Spot({ at, style }: { at: Pt; style: CSSProperties }) {
  const h = ground(...at), s = slopeAt(at)
  return <div className="bub spot" data-grab style={style} role="status"><button type="button" className="x" aria-label={L('닫기', 'Close', 'Đóng')} onClick={() => useTer.setState({ spot: null })}><Icon n="x" s={18} /></button>{h == null || !s ? <b>{L('높이 자료가 없는 곳', 'No height data here', 'Không có dữ liệu độ cao')}</b> : <><b>{L(`해발 약 ${Math.round(h)}m`, `About ${Math.round(h)} m above sea level`, `Cao khoảng ${Math.round(h)} m`)}</b><p>{gradeName(s.pct)} {Math.round(s.pct)}% ({s.deg.toFixed(1)}°)</p><button type="button" className="b2" onClick={() => startMeasure(at)}>{L('여기서부터 재기', 'Measure from here', 'Đo từ đây')}</button></>}</div>
}
/** 높이 변화 그래프. 손가락이나 화살표 키로 짚은 곳의 값을 아래에 적는다 */
export function Profile({ p }: { p: Prof }) {
  const [i, setI] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), s = stats(p), n = p.pts.length - 1, mid = (s.min + s.max) / 2, half = Math.max(6, (s.max - s.min) / 2 * 1.15), X = (d: number) => d / p.length * 100, Y = (h: number) => 50 - (h - mid) / half * 46
  const l = p.pts.map((q, k) => (k ? 'L' : 'M') + X(q.d).toFixed(2) + ' ' + Y(q.h).toFixed(2)).join(''), q = i == null ? null : p.pts[i], pick = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); setI(Math.max(0, Math.min(n, Math.round((e.clientX - r.left) / r.width * n)))) }
  const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); e.stopPropagation(); setI(Math.max(0, Math.min(n, (i ?? 0) + d))) } }
  return <div className="prof"><div ref={box} className="pbox" tabIndex={0} role="slider" aria-label={L('높이 변화 그래프', 'Elevation profile', 'Biểu đồ độ cao')} aria-valuemin={0} aria-valuemax={Math.round(p.length)} aria-valuenow={Math.round(q?.d ?? 0)} aria-valuetext={q ? `${Math.round(q.d)}m, ${Math.round(q.h)}m` : `${Math.round(s.min)}–${Math.round(s.max)}m`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setI(null)} onKeyDown={key}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={l + 'L100 100L0 100Z'} className="wash" /><path d={l} className="ln" />{q && <path d={`M${X(q.d)} 0V100`} className="hair" />}</svg><i className="top">{Math.round(s.max)}m</i><i className="btm">{Math.round(s.min)}m</i>{q && <em style={{ left: X(q.d) + '%', top: Y(q.h) + '%' }} />}</div>
    <p className="ends">{q ? <span>{L(`${Math.round(q.d)}m 지점, 해발 ${Math.round(q.h)}m, ${hill(gradeAt(p, i!))}`, `At ${Math.round(q.d)} m: ${Math.round(q.h)} m high, ${hill(gradeAt(p, i!))}`, `Tại ${Math.round(q.d)} m: cao ${Math.round(q.h)} m, ${hill(gradeAt(p, i!))}`)}</span> : <><span>{L('출발', 'Start', 'Đầu')}</span><span>{Math.round(p.length)}m</span></>}</p></div>
}
export const Rise = ({ p }: { p: Prof }) => { const s = stats(p); return <>{L(`오르막 ${Math.round(s.up)}m, 내리막 ${Math.round(s.down)}m`, `${Math.round(s.up)} m up, ${Math.round(s.down)} m down`, `Lên ${Math.round(s.up)} m, xuống ${Math.round(s.down)} m`)}</> }
/** 길찾기 카드에 접어 두는 높이 변화 */
export function RouteRise({ p }: { p: Prof }) { const s = stats(p); return <details className="rise"><summary><Rise p={p} /></summary><Profile p={p} /><p className="tiny">{L(`가장 가파른 곳 약 ${Math.round(Math.abs(s.steep))}% (${deg(Math.abs(s.steep)).toFixed(0)}°). 건물 밖 길만 잰 추정값입니다.`, `Steepest part about ${Math.round(Math.abs(s.steep))}% (${deg(Math.abs(s.steep)).toFixed(0)}°). Estimate, outdoor part only.`, `Chỗ dốc nhất khoảng ${Math.round(Math.abs(s.steep))}% (${deg(Math.abs(s.steep)).toFixed(0)}°). Ước tính, chỉ phần ngoài trời.`)}</p></details> }
/** 두 곳 재기 카드 */
export function MeasureCard() {
  const m = useTer(t => t.meas)!, r = m.res, stop = <button type="button" className="b2" onClick={() => useTer.setState({ meas: null })}>{L('그만 재기', 'Stop measuring', 'Dừng đo')}</button>
  if (!r) return <><h1>{m.pts.length ? L('두 번째 곳을 누르세요', 'Tap the second point', 'Chạm điểm thứ hai') : L('첫 번째 곳을 누르세요', 'Tap the first point', 'Chạm điểm thứ nhất')}</h1><p>{L('지도에서 아무 곳이나 누르면 됩니다.', 'Tap anywhere on the map.', 'Chạm bất kỳ đâu trên bản đồ.')}</p>{stop}</>
  const p = r.road ?? r.direct, again = <div className="two"><button type="button" className="b1" onClick={() => startMeasure()}>{L('다시 재기', 'Measure again', 'Đo lại')}</button>{stop}</div>
  if (!p) return <><h1>{L('높이 자료가 없는 곳입니다', 'No height data here', 'Không có dữ liệu độ cao')}</h1>{again}</>
  const s = stats(p), air = Math.round(Math.hypot(m.pts[0][0] - m.pts[1][0], m.pts[0][1] - m.pts[1][1]))
  return <><p className="sum"><b>{Math.round(p.length)}m</b> {r.road ? L(`길 따라 (직선 ${air}m)`, `along roads (${air} m straight)`, `theo đường (thẳng ${air} m)`) : L('직선', 'straight line', 'đường thẳng')}</p>
    <p>{L('높이 차이', 'Height difference', 'Chênh cao')} {s.diff >= .5 ? '+' : ''}{Math.round(s.diff)}m, <Rise p={p} /></p><Profile p={p} />
    <p className="tiny">{r.road ? r.path!.odd ? L('다리나 터널이 끼어 있습니다. 그 구간은 높이 자료가 없어 땅 높이로 셌으니 오르내림이 다를 수 있습니다.', 'Includes a bridge or tunnel. Its real height is unknown, so ground height was used.', 'Có cầu hoặc hầm. Không rõ độ cao thật nên dùng độ cao mặt đất.') : L('지도에 있는 길 기준 추정값입니다. 걸어서 지날 수 있는지는 확인하지 않았습니다.', 'Estimate using mapped roads. Walking access has not been checked.', 'Ước tính theo đường trên bản đồ. Chưa kiểm tra có đi bộ được không.') : L('이어지는 길을 찾지 못해 직선으로 쟀습니다.', 'No connecting road found, so this is a straight line.', 'Không tìm thấy đường nối nên đo theo đường thẳng.')}</p>{again}</>
}
/** 걷는 화면의 작은 높이 그림. 점이 지금 자리 */
export function Strip({ p, i }: { p: Prof; i: number }) {
  const s = stats(p), mid = (s.min + s.max) / 2, half = Math.max(6, (s.max - s.min) / 2 * 1.2), Y = (h: number) => 50 - (h - mid) / half * 42, l = p.pts.map((q, k) => (k ? 'L' : 'M') + (q.d / p.length * 100).toFixed(2) + ' ' + Y(q.h).toFixed(2)).join('')
  return <div className="strip" role="img" aria-label={L(`건물 밖 길의 높이 ${Math.round(s.min)}m에서 ${Math.round(s.max)}m`, `Outdoor route, ${Math.round(s.min)} to ${Math.round(s.max)} m high`, `Đường ngoài trời, cao ${Math.round(s.min)} đến ${Math.round(s.max)} m`)}><span>{Math.round(p.pts[0].h)}m</span><div className="pbox"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={l + 'L100 100L0 100Z'} className="wash" /><path d={l} className="ln" /></svg><em style={{ left: p.pts[i].d / p.length * 100 + '%', top: Y(p.pts[i].h) + '%' }} /></div><span>{Math.round(p.pts[p.pts.length - 1].h)}m</span></div>
}
