import * as THREE from 'three'
import type { Pt } from '../types'
import { campus } from '../services/data'
import { get } from '../stores/app'
import { BOX, contours, ground, line, PATHS, relief, SLOPE, T } from './ground'

/** 3D에서 0으로 삼는 해발고도(m). 정문 언저리 */
export const Z0 = 90
export const up = (p: Pt) => (ground(p[0], p[1]) ?? Z0) - Z0
export interface Opt { dark: boolean; color: boolean; contour: boolean; slope: boolean }
const LAND: Record<string, [string, string, number]> = { boundary: ['#f8f5ea', '#1a2840', .28], forest: ['#9cc49a', '#1c3b34', .45], green: ['#bfdcae', '#234236', .8], track: ['#d98d78', '#6e4438', .9], field: ['#e2cba6', '#574a35', .9], court: ['#5fa676', '#2c6144', .9], parking: ['#d5d9df', '#26344d', .9] }
const poly = (l: Pt[], close = true) => { const p = new Path2D(); l.forEach((q, i) => i ? p.lineTo(...q) : p.moveTo(...q)); if (close) p.closePath(); return p }
/** 땅에 입힐 그림: 2D 지도와 같은 자료를 같은 자리에 그린다 */
function skin(x0: number, y0: number, x1: number, y1: number, px: number, o: Opt, near: boolean, walk = false, over = false) {
  const c = document.createElement('canvas'), k = px / (x1 - x0); c.width = px; c.height = Math.round((y1 - y0) * k); const g = c.getContext('2d')!, D = o.dark
  g.setTransform(k, 0, 0, -k, -x0 * k, y1 * k); g.lineCap = g.lineJoin = 'round'; g.imageSmoothingQuality = 'high'
  if (!over) { g.fillStyle = D ? '#1a2433' : '#eceee6'; g.fillRect(x0, y0, x1 - x0, y1 - y0) }
  if (!over || o.color) { const im = relief(D, o.color, near ? .25 : .5); g.save(); if (over) g.globalAlpha = .6; g.translate(BOX.x0, BOX.y1); g.scale(1, -1); g.drawImage(im, 0, 0, BOX.x1 - BOX.x0, BOX.y1 - BOX.y0); g.restore() }
  const st = (d: string | Path2D, col: string, w: number, a = 1, dash: number[] = []) => { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = Math.max(w, (near ? 1 : 1.3) / k); g.setLineDash(dash); g.stroke(typeof d === 'string' ? new Path2D(d) : d); g.setLineDash([]); g.globalAlpha = 1 }
  const wat = D ? '#27507a' : '#8fc0e6'; if (!over) { g.fillStyle = wat; g.fill(new Path2D(PATHS.water)); st(PATHS.stream, wat, 4) }
  if (o.contour) { const q = contours(near ? 5 : 20, near ? 9 : 24, x0, y0, x1, y1), b = D ? '#d9bd8a' : '#7a5a2c'; st(q.thin, b, near ? .5 : 2, .4); st(q.bold, b, near ? 1 : 4, .6) }
  if (!over) {
  for (const l of campus.landscape) { const [a, b, al] = LAND[l.kind] ?? LAND.green; g.globalAlpha = al; g.fillStyle = D ? b : a; g.fill(poly(l.poly as Pt[])); g.globalAlpha = 1 }
  g.fillStyle = D ? '#3b4252' : '#d2cfc6'; g.fill(new Path2D(PATHS.bld))
  const W = [14, 9, 6, 4, 2.5], F = D ? ['#a97f2e', '#7c7350', '#55617a', '#55617a', '#4a556c'] : ['#f6c667', '#fdeab5', '#ffffff', '#ffffff', '#f4eddc'], cs = D ? '#0b1220' : '#a29c8c'
  for (const i of [4, 3, 2, 1, 0]) { if (!near && i === 4) continue; st(PATHS.tunnel[i], '#7b7f88', W[i], .6, [14, 12]); st(PATHS.road[i], cs, W[i] + 1.6); st(PATHS.bridge[i], D ? '#c3c9d4' : '#5f6368', W[i] + 4) }
  for (const i of [4, 3, 2, 1, 0]) { if (!near && i === 4) continue; st(PATHS.road[i], F[i], W[i]); st(PATHS.bridge[i], F[i], W[i]) }
  if (!walk) {
  const raw = get().world.raw, own = raw.edges.filter(e => e.kind !== 'door').map(e => [poly([raw.nodes[e.a], raw.nodes[e.b]] as Pt[], false), e.kind] as const), rd = D ? '#55617a' : '#ffffff'
  for (const r of campus.roads) st(poly(r.line as Pt[], false), cs, (r.kind === 'major' ? 11 : 6) + 1.6); for (const [p, t] of own) if (t === 'road') st(p, cs, 7.6)
  for (const r of campus.roads) st(poly(r.line as Pt[], false), rd, r.kind === 'major' ? 11 : 6); for (const [p, t] of own) st(p, t === 'road' ? rd : D ? '#8b7440' : '#e6cf9c', t === 'road' ? 6 : 2)
  }
  }
  if (o.slope) PATHS.slope.forEach(([no, ok], i) => { if (!i) return; st(ok, SLOPE[i], near ? 2.6 : 5); st(no, SLOPE[i], near ? 2.6 : 5, 1, [3, 6]) })
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
/** 격자 땅. hole 안쪽은 비워 자세한 땅이 들어갈 자리를 만든다 */
export function sheet(x0: number, y0: number, x1: number, y1: number, n: number, m: number, hole?: number[]) {
  const P: number[] = [], U: number[] = [], I: number[] = [], X = (i: number) => x0 + (x1 - x0) * i / n, Y = (j: number) => y0 + (y1 - y0) * j / m
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { P.push(X(i), up([X(i), Y(j)]) + (hole ? 0 : .12), -Y(j)); U.push(i / n, j / m) }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { if (hole && X(i) >= hole[0] && X(i + 1) <= hole[2] && Y(j) >= hole[1] && Y(j + 1) <= hole[3]) continue; const a = j * (n + 1) + i, b = a + n + 1; I.push(a, a + 1, b + 1, a, b + 1, b) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
const NEAR = [-520, -480, 480, 500]
/** over: 실사풍 땅 위에 겹칠 높이 색, 등고선, 길 경사만 그린다 */
export function terrain(o: Opt, aniso: number, walk = false, over = false) {
  const G = new THREE.Group(), e = 2, put = (g: THREE.BufferGeometry, t: THREE.Texture) => { t.anisotropy = aniso; const m = new THREE.Mesh(g, over ? new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }) : new THREE.MeshLambertMaterial({ map: t })); if (over) { m.position.y = .4; m.renderOrder = -1 } G.add(m); return m }
  const b = [BOX.x0 + e, BOX.y0 + e, BOX.x1 - e, BOX.y1 - e] as const
  if (!over || o.color || o.contour || o.slope) { put(sheet(...b, 240, 230, NEAR), skin(...b, 2048, o, false, false, over)); put(sheet(NEAR[0], NEAR[1], NEAR[2], NEAR[3], walk ? 250 : 125, walk ? 244 : 122), skin(NEAR[0], NEAR[1], NEAR[2], NEAR[3], 2048, walk ? { ...o, slope: false, contour: false } : o, true, walk, over)) }
  // 걷는 화면은 눈높이가 낮아 그림이 흐려 보이므로 캠퍼스 길을 따로 또렷하게 깐다
  if (walk) { const raw = get().world.raw, c = o.dark ? 0x4a566e : 0xe8eaee; for (const r of campus.roads) G.add(drape((r.line as Pt[]).filter(p => ground(p[0], p[1]) != null), r.kind === 'major' ? 11 : 6, c, .08)); for (const q of raw.edges) if (q.kind !== 'door') G.add(drape([raw.nodes[q.a], raw.nodes[q.b]] as Pt[], q.kind === 'road' ? 6 : 2, q.kind === 'road' ? c : o.dark ? 0x8b7440 : 0xe6cf9c, q.kind === 'road' ? .1 : .13)) }
  // 자료가 끝나는 가장자리는 아래로 막아 둔다
  const rim: Pt[] = []; for (let i = 0; i <= 80; i++) rim.push([b[0] + (b[2] - b[0]) * i / 80, b[1]]); for (let i = 1; i <= 80; i++) rim.push([b[2], b[1] + (b[3] - b[1]) * i / 80]); for (let i = 1; i <= 80; i++) rim.push([b[2] - (b[2] - b[0]) * i / 80, b[3]]); for (let i = 1; i <= 80; i++) rim.push([b[0], b[3] - (b[3] - b[1]) * i / 80])
  const V: number[] = [], I: number[] = []; rim.forEach((p, i) => { V.push(p[0], up(p), -p[1], p[0], -60, -p[1]); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2) }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); G.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: o.dark ? 0x2a3140 : 0xb9aa8c, side: THREE.DoubleSide })))
  return G
}
/** 땅을 따라 까는 띠 */
export function drape(l: Pt[], w: number, c: number, lift: number) {
  const q: Pt[] = []; l.forEach((b, i) => { if (!i) return q.push(b); const a = l[i - 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let k = 1; k <= n; k++) q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })
  const P: number[] = [], I: number[] = []; q.forEach((p, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / m * w / 2, ny = (b[0] - a[0]) / m * w / 2, y = Math.max(up(p), up([p[0] + nx, p[1] + ny]), up([p[0] - nx, p[1] - ny])) + lift; P.push(p[0] + nx, y, -(p[1] + ny), p[0] - nx, y, -(p[1] - ny)); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2) })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false }))
}
/** 길가에 세울 높이 표지 자리: 해발 5m마다, 가는 방향 오른쪽 */
export function marks(pts: Pt[]) {
  const p = line(pts), o: { at: Pt; h: number }[] = []; if (!p) return o
  for (let i = 1; i < p.pts.length; i++) { const a = p.pts[i - 1], b = p.pts[i], lo = Math.min(a.h, b.h), hi = Math.max(a.h, b.h), h = Math.ceil(lo / 5) * 5; if (h >= hi || h === o[o.length - 1]?.h) continue; const t = (h - a.h) / (b.h - a.h), dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], l = Math.hypot(dx, dy) || 1; o.push({ h, at: [a.at[0] + dx * t + dy / l * 2.6, a.at[1] + dy * t - dx / l * 2.6] }) }
  return o
}
export const PEAKS = T.peaks
