import { create } from 'zustand'
import type { Pt } from '../types'
import type { RawGraph } from '../navigation/graph'
import { get as app } from '../stores/app'
import { line, walkPath, type Found } from './ground'
import type { Prof } from './dem'

// 처음에는 예전 지도. '지형' 버튼에서 켜면 실사풍 지형이 나온다. 높이 색, 등고선, 길 경사는 그 위에 골라서 겹친다
const KEY = 'moduro-terrain-3', FIRST = { on: false, contour: false, color: false, slope: false }
type Opt = typeof FIRST
const saved = (): Partial<Opt> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
export interface Result { path: Found | null; road: Prof | null; direct: Prof | null }
interface S extends Opt { open: boolean; spot: { at: Pt; px?: Pt } | null; meas: { pts: Pt[]; res: Result | null } | null }
export const useTer = create<S>(() => ({ ...FIRST, ...saved(), open: false, spot: null, meas: null }))
export const setTer = (o: Partial<Opt>) => { useTer.setState(o); if (o.on === false) useTer.setState({ spot: null, meas: null }); const { on, contour, color, slope } = useTer.getState(); try { localStorage.setItem(KEY, JSON.stringify({ on, contour, color, slope })) } catch { /* 저장이 막힌 환경 */ } }
export const resetTer = () => setTer(FIRST)
export const startMeasure = (p?: Pt) => useTer.setState({ meas: { pts: p ? [p] : [], res: null }, spot: null, open: false })
/** 건물이 아닌 땅을 눌렀을 때 */
export function tapGround(at: Pt, px?: Pt) {
  const { meas } = useTer.getState(); if (!meas) return useTer.setState({ spot: { at, px } })
  if (meas.res) return; const pts = [...meas.pts, at]; if (pts.length < 2) return useTer.setState({ meas: { pts, res: null } })
  const path = walkPath(app().world.raw as RawGraph, pts[0], pts[1]); useTer.setState({ meas: { pts, res: { path, road: path && line(path.pts), direct: line(pts) } } })
}
