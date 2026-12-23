import { useMemo, type ReactNode } from 'react'
import type { Proj } from '../map/Map2D'
import type { Pt } from '../types'
import { useApp } from '../stores/app'
import { useTer } from './store'
import { BOX, contours, deg, grade, ground, lod, PATHS, reliefUrl, SLOPE, T, TAGS } from './ground'

/** 세상 좌표(m)를 화면으로 옮기는 행렬 */
const mat = (p: Proj['p']) => { const o = p([0, 0]), x = p([1000, 0]), y = p([0, 1000]); return `matrix(${(x[0] - o[0]) / 1000} ${(x[1] - o[1]) / 1000} ${(y[0] - o[0]) / 1000} ${(y[1] - o[1]) / 1000} ${o[0]} ${o[1]})` }
const W = [14, 9, 6, 4, 2.5, 2.5], MIN = [2.6, 2, 1.3, .9, .7, 1], FROM = [0, 0, .25, .6, .5, 1]
export function useContours(on: boolean, s: number, x: number, y: number, w: number, h: number) {
  const l = lod(s), r = Math.ceil(Math.hypot(w, h) / 2 / l.min + l.q / 2), cx = Math.round(x / l.q) * l.q, cy = Math.round(y / l.q) * l.q, R = Math.min(9000, Math.ceil(r / 200) * 200)
  return useMemo(() => on ? contours(l.step, l.cell, cx - R, cy - R, cx + R, cy + R) : null, [on, l.step, cx, cy, R])
}
/** 건물과 캠퍼스 길 아래에 까는 것: 높이 색과 음영, 물, 등고선, 둘레 건물 자리와 길 */
export function Under({ pr, con }: { pr: Proj; con: ReturnType<typeof useContours> }) {
  const color = useTer(t => t.color), dark = useApp(a => a.prefs.dark), s = pr.s, near = s > .9, url = useMemo(() => reliefUrl(dark, color, near), [dark, color, near]), wd = (k: number) => Math.max(MIN[k], W[k] * s), shown = [4, 3, 2, 1, 0].filter(k => s >= FROM[k])
  return <g className="ter-u" transform={mat(pr.p)} fill="none" strokeLinecap="round" strokeLinejoin="round">
    <clipPath id="terbox"><rect x={BOX.x0 + 60} y={BOX.y0 + 60} width={BOX.x1 - BOX.x0 - 120} height={BOX.y1 - BOX.y0 - 120} /></clipPath>
    <image href={url} width={BOX.x1 - BOX.x0} height={BOX.y1 - BOX.y0} transform={`translate(${BOX.x0} ${BOX.y1}) scale(1 -1)`} preserveAspectRatio="none" />
    <g clipPath="url(#terbox)"><path d={PATHS.water} className="wat" /><path d={PATHS.stream} className="riv" strokeWidth={Math.max(1.4, 4 * s)} />
    {con && <><path d={con.thin} className="con" /><path d={con.bold} className="con bold" /></>}
    {s > .7 && <path d={PATHS.bld} className="obld" />}
    {shown.map(k => <path key={'t' + k} d={PATHS.tunnel[k]} className="tun" strokeWidth={wd(k)} />)}
    {shown.map(k => <path key={'c' + k} d={PATHS.road[k]} className="rc" strokeWidth={wd(k) + 1.6} />)}{shown.map(k => <path key={'r' + k} d={PATHS.road[k]} className={'rr k' + k} strokeWidth={wd(k)} />)}
    {shown.map(k => <g key={'b' + k}><path d={PATHS.bridge[k]} className="bc" strokeWidth={wd(k) + 4} strokeLinecap="butt" /><path d={PATHS.bridge[k]} className={'rr k' + k} strokeWidth={wd(k)} strokeLinecap="butt" /></g>)}
    {s >= FROM[5] && <path d={PATHS.road[5]} className="stp" strokeWidth={Math.max(4, 3 * s)} strokeLinecap="butt" />}</g>
  </g>
}
/** 길 위에 칠하는 경사 색. 점선은 두 표고 자료가 서로 달라 확실하지 않은 구간 */
export function Slopes({ pr }: { pr: Proj }) {
  if (pr.s < .55) return null; const w = Math.max(2.2, Math.min(5, 2.2 * pr.s))
  return <g className="ter-s" transform={mat(pr.p)} fill="none" strokeLinecap="round" strokeLinejoin="round">{PATHS.slope.map(([no, ok], i) => i === 0 && pr.s < 1 ? null : <g key={i} stroke={SLOPE[i]} strokeWidth={w}><path d={ok} /><path d={no} strokeDasharray={`${w} ${w * 1.9}`} /></g>)}</g>
}
/** 산 정상, 정문 높이, 경사, 등고선 숫자. 자리가 겹치면 덜 중요한 것을 뺀다 */
export function terLabels(pr: Proj, con: ReturnType<typeof useContours>, fits: (x: number, y: number, w: number, h: number) => boolean, slope: boolean): ReactNode[] {
  const o: ReactNode[] = [], s = pr.s, seen: number[][] = []
  for (const p of [...T.peaks].sort((a, b) => b.ele - a.ele)) { const [x, y] = pr.p(p.at), t = `${p.name} ${Math.round(p.ele)}m`; if (fits(x, y + 8, t.length * 9 + 12, 36)) o.push(<g key={'pk' + p.name} transform={`translate(${x} ${y})`} className="peak"><path d="M0-8 7 5H-7Z" /><text y="19" fontSize="12">{t}</text></g>) }
  if (slope && s > 1.5) for (const [i, t] of TAGS.entries()) { if (t.g < (s < 2.6 ? 8 : 5)) break; const [x, y] = pr.p(t.at); if (x < 0 || y < 0) continue; if (seen.some(k => k[2] === grade(t.g) && Math.hypot(k[0] - x, k[1] - y) < 110)) continue; const q = pr.p([t.at[0] + Math.cos(t.a), t.at[1] + Math.sin(t.a)]), a = Math.atan2(q[1] - y, q[0] - x) * 180 / Math.PI, tx = (t.ok ? '' : '약 ') + Math.round(t.g) + '%' + (s > 3.4 ? ` ${Math.round(deg(t.g))}°` : ''), w = tx.length * 7 + 20; if (fits(x, y, w + 6, 20)) seen.push([x, y, grade(t.g)]), o.push(<g key={'sl' + i} transform={`translate(${x} ${y})`} className={'slt g' + grade(t.g)}><rect x={-w / 2} y="-9" width={w} height="18" rx="9" /><path d="M5 0-3-4V4Z" transform={`translate(${-w / 2 + 10} 0) rotate(${a})`} /><text x="7" y="4" fontSize="11">{tx}</text></g>) }
  if (con) { const last = new Map<number, Pt[]>(); let n = 0; for (const c of con.tags) { if (n > 26) break; const [x, y] = pr.p(c.at); if (x < 10 || y < 10) continue; const l = last.get(c.h) ?? []; if (l.some(q => Math.hypot(q[0] - x, q[1] - y) < 260)) continue; if (!fits(x, y, 34, 16)) continue; last.set(c.h, [...l, [x, y]]); n++; const q = pr.p([c.at[0] + Math.cos(c.a), c.at[1] + Math.sin(c.a)]); let a = Math.atan2(q[1] - y, q[0] - x) * 180 / Math.PI; if (a > 90) a -= 180; if (a < -90) a += 180; o.push(<text key={`c${c.h}-${l.length}`} transform={`translate(${x} ${y}) rotate(${a})`} y="4" fontSize="10.500" className="cot">{c.h}</text>) } }
  return o
}
export const gateHeight = (at: Pt) => { const h = ground(...at); return h == null ? '' : ` ${Math.round(h)}m` }
