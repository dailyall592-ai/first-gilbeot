import raw from '../../data/generated/terrain.json'
import type { Pt, Route } from '../types'
import { OUT, type RawGraph } from '../navigation/graph'
import { profile, sampler, unpack, type Grid, type Prof } from './dem'

interface Way { k: number; st?: string; name?: string; n: number[]; old?: string }
export const T = raw as unknown as { grid: Grid; h: string; peaks: { name: string; ele: number; at: Pt }[]; nodes: number[]; ways: Way[]; slopes: number[][]; water: number[][]; streams: number[][]; bld: number[][]; check: { peaks: number; median: number; p90: number } }
export const ground = sampler(T.grid, unpack(T.h))
const G = T.grid
/** 자료가 있는 범위 */
export const BOX = { x0: G.x0, x1: G.x0 + (G.nx - 1) * G.dx, y0: G.y0 - (G.ny - 1) * G.dy, y1: G.y0 }

/** 앞뒤 30m씩 잰 비탈. 자료 간격(약 30m)보다 잘게 재지 않는다 */
export function slopeAt([x, y]: Pt) {
  const d = 30, a = ground(x + d, y), b = ground(x - d, y), c = ground(x, y + d), e = ground(x, y - d); if (a == null || b == null || c == null || e == null) return null
  const p = Math.hypot(a - b, c - e) / (2 * d); return { pct: p * 100, deg: Math.atan(p) * 180 / Math.PI }
}
export const deg = (pct: number) => Math.atan(pct / 100) * 180 / Math.PI
/** 0 평지, 1 완만, 2 비탈, 3 급경사 */
export const grade = (pct: number) => { const g = Math.abs(pct); return g < 3 ? 0 : g < 8 ? 1 : g < 15 ? 2 : 3 }
export const SLOPE = ['#f3d9b1', '#f0a04b', '#d9601a', '#8f1d0c']

/** 오르내린 높이. 1m보다 작은 출렁임은 자료 잡음으로 보고 세지 않는다 */
export function stats(p: Prof) {
  let up = 0, down = 0, ref = p.pts[0].h, steep = 0
  p.pts.forEach((q, i) => { const d = q.h - ref; if (Math.abs(d) >= 1 || i === p.pts.length - 1) { if (d > 0) up += d; else down -= d; ref = q.h } if (Math.abs(gradeAt(p, i)) > Math.abs(steep)) steep = gradeAt(p, i) })
  const h = p.pts.map(q => q.h); return { up, down, steep, min: Math.min(...h), max: Math.max(...h), diff: h[h.length - 1] - h[0] }
}
/** i번째 점을 품은 약 60m 구간의 경사(%). 오르막이 +. 자료 간격이 30m라 더 짧게 재면 값이 튄다 */
export function gradeAt(p: Prof, i: number) { const n = p.pts.length - 1, a = Math.max(0, Math.min(i - 3, n - 6)), l = p.pts.slice(a, a + 7), md = l.reduce((s, q) => s + q.d, 0) / l.length, mh = l.reduce((s, q) => s + q.h, 0) / l.length, v = l.reduce((s, q) => s + (q.d - md) ** 2, 0); return v ? l.reduce((s, q) => s + (q.d - md) * (q.h - mh), 0) / v * 100 : 0 }
export const line = (pts: Pt[]) => profile(pts, ground)
/** 길 가운데 건물 밖 부분만. off는 그 부분이 시작하는 거리 */
export function outdoor(r: Route | null) {
  if (!r) return null; const i = r.pts.findIndex(p => p.level === OUT); if (i < 0) return null
  let j = i; while (j + 1 < r.pts.length && r.pts[j + 1].level === OUT) j++
  if (r.pts[j].cum - r.pts[i].cum < 25) return null; const p = line(r.pts.slice(i, j + 1).map(q => q.at)); return p && { p, off: r.pts[i].cum, end: r.pts[j].cum }
}

const flat = (l: number[]) => { const o: Pt[] = []; for (let i = 0; i < l.length; i += 2) o.push([l[i], l[i + 1]]); return o }
const at = (i: number): Pt => [T.nodes[i * 2], T.nodes[i * 2 + 1]], d = (l: Pt[], close = false) => 'M' + l.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + (close ? 'Z' : '')
/** 세상 좌표(m, 북쪽이 +)로 적은 선. 화면에서는 한꺼번에 옮기고 돌린다 */
export const PATHS = (() => {
  const road = ['', '', '', '', '', ''], bridge = ['', '', '', '', '', ''], tunnel = ['', '', '', '', '', '']
  for (const w of T.ways) { const to = w.st === 'bridge' ? bridge : w.st === 'tunnel' ? tunnel : road; let run: Pt[] = []; const end = () => { if (run.length > 1) to[w.k] += d(run); run = [] }; w.n.forEach((n, i) => { run.push(at(n)); if (w.old?.[i] === '1') { if (run.length > 1) end(); run = [] } }); end() }
  const slope = [0, 1, 2, 3].map(() => ['', '']); for (const s of T.slopes) slope[grade(s[1])][s[2]] += d(flat(s.slice(3)))
  return { road, bridge, tunnel, slope, water: T.water.map(l => d(flat(l), true)).join(''), stream: T.streams.map(l => d(flat(l))).join(''), bld: T.bld.map(l => d(flat(l), true)).join('') }
})()
/** 경사 글자를 놓을 자리. a는 오르막 쪽 방향(라디안) */
export const TAGS = T.slopes.filter(s => s[1] >= 3).map(s => { const l = flat(s.slice(3)), m = l[l.length >> 1], a = l[0], b = l[l.length - 1]; return { at: m, a: Math.atan2(b[1] - a[1], b[0] - a[0]), g: s[1], ok: s[2] === 1, k: s[0] } }).sort((a, b) => b.g - a.g)

export interface Contour { thin: string; bold: string; tags: { at: Pt; a: number; h: number }[] }
/** 등고선. 표고 격자를 cell(m) 간격으로 이어 읽고 step(m)마다 선을 긋는다 */
export function contours(step: number, cell: number, x0: number, y0: number, x1: number, y1: number): Contour {
  x0 = Math.max(x0, BOX.x0 + 1); y0 = Math.max(y0, BOX.y0 + 1); x1 = Math.min(x1, BOX.x1 - 1); y1 = Math.min(y1, BOX.y1 - 1)
  const nx = Math.floor((x1 - x0) / cell) + 1, ny = Math.floor((y1 - y0) / cell) + 1, o: Contour = { thin: '', bold: '', tags: [] }; if (nx < 2 || ny < 2) return o
  const h = new Float32Array(nx * ny), n = new Map<number, number>(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = ground(x0 + i * cell, y0 + j * cell)! + .003
  const thin: string[] = [], bold: string[] = []
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = [h[j * nx + i], h[j * nx + i + 1], h[(j + 1) * nx + i + 1], h[(j + 1) * nx + i]], lo = Math.min(...q), hi = Math.max(...q)
    for (let L = Math.ceil(lo / step) * step; L < hi; L += step) {
      const X: Pt[] = []; for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4]; if (a < L !== b < L) { const t = (L - a) / (b - a); X.push([x0 + (i + [t, 1, 1 - t, 0][e]) * cell, y0 + (j + [0, t, 1, 1 - t][e]) * cell]) } }
      for (let k = 0; k + 1 < X.length; k += 2) { const [a, b] = [X[k], X[k + 1]], s = `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`; (L % (step * 5) === 0 ? bold : thin).push(s); const c = n.get(L) ?? 0; n.set(L, c + 1); if (c % 9 === 4) o.tags.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a: Math.atan2(b[1] - a[1], b[0] - a[0]), h: L }) }
    }
  }
  o.thin = thin.join(''); o.bold = bold.join(''); return o
}

/** 높이별 색(해발 m). 캠퍼스가 90~145m라 낮은 쪽을 더 잘게 나눴다 */
export const RAMP: [number, string, string][] = [[85, '#dcebc8', '#1b3329'], [100, '#cbe0b0', '#23402f'], [120, '#e6e5b4', '#3a4731'], [150, '#efd9a0', '#4d4a30'], [200, '#e2bd84', '#5b4a30'], [300, '#cb9b6c', '#664832'], [450, '#ae7b5a', '#75533f']]
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const pics = new Map<string, HTMLCanvasElement>()
/** 높이 색과 음영(북서쪽 햇빛)을 입힌 바탕 그림. 1칸 = 10m */
export function relief(dark: boolean, color: boolean, shade: number) {
  const key = [dark, color, shade].join(), old = pics.get(key); if (old) return old
  const c = document.createElement('canvas'), W = c.width = Math.floor((BOX.x1 - BOX.x0) / 10), H = c.height = Math.floor((BOX.y1 - BOX.y0) / 10), x = c.getContext('2d')!, im = x.createImageData(W, H), h = new Float32Array(W * H), R = RAMP.map(r => [r[0], ...rgb(r[dark ? 2 : 1])]), base = rgb(dark ? '#1a2433' : '#eceee6')
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) h[j * W + i] = ground(BOX.x0 + (i + .5) * 10, BOX.y1 - (j + .5) * 10) ?? 0
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, z = h[k], gx = (h[j * W + Math.min(W - 1, i + 1)] - h[j * W + Math.max(0, i - 1)]) / 20, gy = (h[Math.max(0, j - 1) * W + i] - h[Math.min(H - 1, j + 1) * W + i]) / 20
    let col = base; if (color) { let a = 0; while (a < R.length - 2 && z > R[a + 1][0]) a++; const t = Math.max(0, Math.min(1, (z - R[a][0]) / (R[a + 1][0] - R[a][0]))); col = [1, 2, 3].map(q => R[a][q] + (R[a + 1][q] - R[a][q]) * t) }
    const lit = (.5 * gx * 1.6 - .5 * gy * 1.6 + .707) / Math.sqrt(1 + 2.56 * (gx * gx + gy * gy)) / .707, f = Math.max(.42, Math.min(1.28, 1 + (lit - 1) * shade)), e = Math.min(i, j, W - 1 - i, H - 1 - j)
    for (let q = 0; q < 3; q++) im.data[k * 4 + q] = Math.min(255, col[q] * f); im.data[k * 4 + 3] = Math.min(255, e * 17)
  }
  x.putImageData(im, 0, 0); pics.set(key, c); return c
}
const urls = new Map<HTMLCanvasElement, string>()
export const reliefUrl = (dark: boolean, color: boolean, near: boolean) => { const c = relief(dark, color, near ? .3 : .7); if (!urls.has(c)) urls.set(c, c.toDataURL()); return urls.get(c)! }

/** 배율에 맞는 등고선 간격, 읽는 간격, 다시 그리는 칸 크기 */
export const lod = (s: number) => s < .3 ? { step: 50, cell: 32, q: 9000, min: .13 } : s < .8 ? { step: 20, cell: 24, q: 1200, min: .3 } : s < 2 ? { step: 10, cell: 14, q: 500, min: .8 } : { step: 5, cell: 9, q: 250, min: 2 }

/** 걸을 수 있는 길 그물: OpenStreetMap 길(고속도로, 국도 제외) + 캠퍼스 길 */
let net: { p: Pt[]; to: [number, number, boolean][][]; seg: [number, number, boolean][] } | null = null
function network(g: RawGraph) {
  if (net) return net; const p: Pt[] = [], to: [number, number, boolean][][] = [], seg: [number, number, boolean][] = []; for (let i = 0; i < T.nodes.length / 2; i++) { p.push(at(i)); to.push([]) }
  const link = (a: number, b: number, z: boolean, s = true) => { const l = Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]); to[a].push([b, l, z]); to[b].push([a, l, z]); if (s) seg.push([a, b, z]) }
  for (const w of T.ways) if (w.k > 0) w.n.slice(1).forEach((b, i) => link(w.n[i], b, !!w.st))
  const n = p.length, id = new Map<string, number>(); for (const e of g.edges) if (e.kind !== 'door') { const [a, b] = [e.a, e.b].map(k => { if (!id.has(k)) { id.set(k, p.length); p.push(g.nodes[k] as Pt); to.push([]) } return id.get(k)! }); link(a, b, false) }
  for (const k of id.values()) { let b = -1, m = 22; for (let i = 0; i < n; i++) if (to[i].length) { const l = Math.hypot(p[i][0] - p[k][0], p[i][1] - p[k][1]); if (l < m) { m = l; b = i } } if (b >= 0) link(k, b, false, false) }
  return net = { p, to, seg }
}
export interface Found { pts: Pt[]; gap: number; odd: boolean }
/** 두 곳을 길을 따라 잇는다. 가까운 길이 없거나 이어지지 않으면 null */
export function walkPath(g: RawGraph, a: Pt, b: Pt): Found | null {
  const N = network(g), snap = (q: Pt) => { let m = 1e9, r: { s: typeof N.seg[0]; q: Pt } | null = null; for (const s of N.seg) { const A = N.p[s[0]], B = N.p[s[1]], x = B[0] - A[0], y = B[1] - A[1], t = Math.max(0, Math.min(1, ((q[0] - A[0]) * x + (q[1] - A[1]) * y) / (x * x + y * y || 1))), c: Pt = [A[0] + t * x, A[1] + t * y], l = Math.hypot(c[0] - q[0], c[1] - q[1]); if (l < m) { m = l; r = { s, q: c } } } return r && { ...r, d: m } }
  const A = snap(a), B = snap(b); if (!A || !B || A.d > 100 || B.d > 100) return null; const gap = A.d + B.d, L = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1])
  if (A.s === B.s) return { pts: [a, A.q, B.q, b], gap, odd: A.s[2] }
  const D = new Map<number, number>(), prev = new Map<number, [number, boolean]>(), heap: [number, number][] = [], push = (c: number, i: number) => { heap.push([c, i]); let k = heap.length - 1; while (k) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u } }
  const popMin = () => { const r = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[k], heap[c]] = [heap[c], heap[k]]; k = c } } return r }
  for (const i of [A.s[0], A.s[1]]) { const c = L(A.q, N.p[i]); if (c < (D.get(i) ?? 1e9)) { D.set(i, c); push(c, i) } }
  while (heap.length) { const [c, i] = popMin(); if (c > D.get(i)!) continue; for (const [j, l, z] of N.to[i]) if (c + l < (D.get(j) ?? 1e9)) { D.set(j, c + l); prev.set(j, [i, z]); push(c + l, j) } }
  const e = [B.s[0], B.s[1]].filter(i => D.has(i)).sort((x, y) => D.get(x)! + L(N.p[x], B.q) - D.get(y)! - L(N.p[y], B.q))[0]; if (e == null) return null
  const pts: Pt[] = [b, B.q]; let odd = A.s[2] || B.s[2]; for (let i: number | undefined = e; i != null;) { pts.push(N.p[i]); const q = prev.get(i); if (q?.[1]) odd = true; i = q?.[0] } pts.push(A.q, a); return { pts: pts.reverse(), gap, odd }
}
