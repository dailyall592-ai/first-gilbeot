import * as THREE from 'three'
import type { Building, Pt } from '../types'
import type { RawGraph } from '../navigation/graph'
import { campus } from '../services/data'
import { BOX, ground, PATHS, slopeAt } from '../terrain/ground'
import { sheet, up } from '../terrain/scene'
import { inside, project } from '../utils/geo'
import { asphalt, bark, canvas, facade, farTree, grass, leaves, noise, once, paving, rng, sheetNoise, sky, type Slow, tex, tuft } from './textures'

/** 실사풍 바깥 길. 길·건물의 자리와 모양, 땅 높이는 앱의 자료 그대로이고
 *  벽 색, 창문, 나무와 풀의 자리, 경계석은 자료가 없어 그럴듯하게 꾸민 것이다 */
const NEAR = [-240, -300, 240, 300] as const, SUN = new THREE.Vector3(-120, 170, 150), V = (p: Pt, y = 0) => new THREE.Vector3(p[0], y, -p[1])
type Seg = { a: Pt; b: Pt; w: number; road: boolean }
/** 꼭짓점을 모아 한 덩어리로 만든다(그리는 횟수를 줄임) */
class Geo {
  p: number[] = []; u: number[] = []; c: number[] = []; i: number[] = []
  add(x: number, y: number, z: number, u: number, v: number, k = 1) { this.p.push(x, y, z); this.u.push(u, v); this.c.push(k, k, k); return this.p.length / 3 - 1 }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d) }
  mesh(m: THREE.Material) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeVertexNormals(); return new THREE.Mesh(g, m) }
}
const macro = noise(60, 4, 3), shade = (x: number, y: number) => .86 + macro(x / 90 + 9, y / 90 + 9) * .28
/** 땅을 따라 까는 길 띠. 이어지는 끝은 둥글게 겹친다 */
function strip(G: Geo, s: Seg, lift: number, tile: number) {
  const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); if (L < .01) return; const dx = (s.b[0] - s.a[0]) / L, dy = (s.b[1] - s.a[1]) / L, n = Math.max(1, Math.ceil(L / 2)), m = Math.max(2, Math.ceil(s.w / 2)); let prev: number[] | null = null
  for (let i = 0; i <= n; i++) { const row: number[] = []; for (let j = 0; j <= m; j++) { const t = L * i / n, o = s.w * (j / m - .5), x = s.a[0] + dx * t - dy * o, y = s.a[1] + dy * t + dx * o; row.push(G.add(x, up([x, y]) + lift, -y, x / tile, y / tile, shade(x, y))) } if (prev) for (let j = 0; j < m; j++) G.quad(prev[j + 1], prev[j], row[j], row[j + 1]); prev = row }
  for (const c of [s.a, s.b]) { const o = G.add(c[0], up(c) + lift, -c[1], c[0] / tile, c[1] / tile, shade(...c)), r: number[] = []; for (let k = 0; k <= 16; k++) { const a = k / 16 * 2 * Math.PI, x = c[0] + Math.cos(a) * s.w / 2, y = c[1] + Math.sin(a) * s.w / 2; r.push(G.add(x, up([x, y]) + lift, -y, x / tile, y / tile, shade(x, y))) } for (let k = 0; k < 16; k++) G.i.push(o, r[k], r[k + 1]) }
}
export interface Real { group: THREE.Group; follow: (at: Pt) => void; show: (on: boolean) => void; dispose: () => void }

/** 여러 번에 나눠 만든다. yield마다 화면이 쉬어 가므로 휴대폰에서도 멈추지 않는다. trash는 도중에 그만둘 때 치울 것 */
export function* realWorld(R: THREE.WebGLRenderer, S: THREE.Scene, raw: RawGraph, buildings: Building[], light: boolean, trash: { dispose: () => void }[], map = false): Generator<void, Real> {
  const G = new THREE.Group(), keep = <T extends { dispose: () => void }>(x: T) => { trash.push(x); return x }, T = (c: HTMLCanvasElement, color = true, repeat = true) => { const t = keep(tex(c, color, repeat)); R.initTexture(t); return t }
  const N = raw.nodes as Record<string, Pt>, segs: Seg[] = [...campus.roads.flatMap(r => (r.line as Pt[]).slice(1).map((b, i) => ({ a: r.line[i] as Pt, b, w: r.kind === 'major' ? 11 : 6, road: true }))), ...raw.edges.filter(e => N[e.a] && N[e.b]).map(e => ({ a: N[e.a], b: N[e.b], w: e.kind === 'road' ? 6 : e.kind === 'door' ? 2.6 : 2, road: e.kind === 'road' }))]
  const polys = [...buildings.flatMap(b => b.polys), ...campus.structures.map(s => s.poly as Pt[])], far = (p: Pt, s: Seg, d: number) => p[0] < Math.min(s.a[0], s.b[0]) - d || p[0] > Math.max(s.a[0], s.b[0]) + d || p[1] < Math.min(s.a[1], s.b[1]) - d || p[1] > Math.max(s.a[1], s.b[1]) + d, near = (p: Pt) => { let m = 9; for (const s of segs) if (!far(p, s, 15)) m = Math.min(m, project(p, s.a, s.b).d - s.w / 2); return m }, hulls = polys.map(g => ({ a: [Math.min(...g.map(q => q[0])), Math.min(...g.map(q => q[1]))] as Pt, b: [Math.max(...g.map(q => q[0])), Math.max(...g.map(q => q[1]))] as Pt, w: 0, road: false })), wallGap = (p: Pt) => { let m = 9; for (const [k, g] of polys.entries()) { if (far(p, hulls[k], 9)) continue; if (inside(p, g)) return 0; g.forEach((a, i) => { m = Math.min(m, project(p, a, g[(i + 1) % g.length]).d) }) } return m }

  // 하늘과 둘레 빛
  yield; const skyC = yield* once('sky', () => sky(SUN)); yield; const skyT = T(skyC, true, false); skyT.mapping = THREE.EquirectangularReflectionMapping; const [eC, eG] = canvas(512, 256); eG.filter = 'saturate(.4)'; eG.drawImage(skyT.image as HTMLCanvasElement, 0, 0, 512, 256); if (!eG.filter) { eG.globalAlpha = .55; eG.fillStyle = '#c9cac6'; eG.fillRect(0, 0, 512, 256) } // 그늘이 파랗게 물들지 않게 색을 뺀 하늘
  const eT = tex(eC, true, false); eT.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(R), env = keep(pm.fromEquirectangular(eT)); pm.dispose(); eT.dispose()
  const sun = new THREE.DirectionalLight(0xfff1da, 3.4), size = (light ? 1024 : 2048) * (map ? 2 : 1); sun.castShadow = true; sun.shadow.mapSize.set(size, size); Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 20, far: 480 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .12; if (map) { Object.assign(sun.shadow.camera, { left: -330, right: 330, top: 330, bottom: -330, near: 100, far: 1700 }); sun.shadow.normalBias = .5 } G.add(sun, sun.target); trash.push(sun)

  yield
  // 땅: 색 그림 × 가까이서 보이는 풀·바닥 결. k 그림이 흰 곳은 풀
  const gC = yield* once('grass', grass); yield; const aC = yield* once('asphalt', asphalt); yield; const gT = T(gC), aT = T(aC), gm = new THREE.Vector3(.073, .128, .0156), am = new THREE.Vector3(.121, .121, .127) // 두 질감의 평균 밝기를 미리 재어 둔 값(그림을 바꾸면 mean()으로 다시 잰다)
  const land = (tint: HTMLCanvasElement, kind: HTMLCanvasElement) => {
    const m = keep(new THREE.MeshStandardMaterial({ map: T(tint, true, false), roughness: 1, envMapIntensity: .55 })), kT = T(kind, false, false)
    m.onBeforeCompile = s => { Object.assign(s.uniforms, { gT: { value: gT }, aT: { value: aT }, kT: { value: kT }, gm: { value: gm }, am: { value: am } }); s.vertexShader = 'varying vec2 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz;'); s.fragmentShader = 'varying vec2 vW; uniform sampler2D gT, aT, kT; uniform vec3 gm, am;\n' + s.fragmentShader.replace('#include <map_fragment>', 'vec3 tt = texture2D(map, vMapUv).rgb; float kk = texture2D(kT, vMapUv).r; vec3 g1 = texture2D(gT, vW / 2.3).rgb / gm, g2 = texture2D(gT, vW.yx / 9.7).rgb / gm, a1 = texture2D(aT, vW / 3.1).rgb / am; float big = texture2D(gT, vW / 57.).g / gm.g; diffuseColor.rgb *= tt * mix(a1, mix(g1, g2, .35) * (.6 + .4 * big), kk);') }; return m
  }
  const drawn = function* (b: readonly number[], px: number, far: boolean): Slow<THREE.Material> {
    const k = px / (b[2] - b[0]), h = Math.round((b[3] - b[1]) * k), mk = () => { const [c, g] = canvas(px, h); g.setTransform(k, 0, 0, -k, -b[0] * k, b[3] * k); g.lineCap = g.lineJoin = 'round'; return [c, g] as const }, [c, g] = mk(), [q, e] = mk(), path = (l: Pt[]) => { const p = new Path2D(); l.forEach((v, i) => i ? p.lineTo(...v) : p.moveTo(...v)); p.closePath(); return p }
    const fill = (p: Path2D, col: string, kind: number) => { g.fillStyle = col; g.fill(p); e.fillStyle = `rgb(${kind},${kind},${kind})`; e.fill(p) }, stroke = (p: Path2D, col: string, w: number, kind = 0) => { g.strokeStyle = col; e.strokeStyle = `rgb(${kind},${kind},${kind})`; g.lineWidth = e.lineWidth = w; g.stroke(p); e.stroke(p) }
    g.fillStyle = '#6d8045'; g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); e.fillStyle = '#fff'; e.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1])
    if (far) { const st = 35, nx = Math.ceil((b[2] - b[0]) / st), ny = Math.ceil((b[3] - b[1]) / st), [sc, sg] = canvas(nx, ny); for (let j = 0; j < ny; j++) { if (j % 4 === 3) yield; for (let i = 0; i < nx; i++) { const x = b[0] + (i + .5) * st, y = b[1] + (j + .5) * st; const v = macro(x / 900, y / 900), hi = wooded([x, y]); sg.fillStyle = hi ? `rgb(${50 + v * 26},${72 + v * 26},${38 + v * 14})` : `rgb(${96 + v * 50},${118 + v * 34},${62 + v * 26})`; sg.fillRect(i, j, 1, 1) } } g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(sc, b[0], b[1], nx * st, ny * st) } // 작게 그려 늘려서 숲 가장자리를 부드럽게
    const col: Record<string, [string, number]> = { forest: ['#4d5c34', 255], green: ['#74904a', 255], track: ['#a4503a', 0], field: ['#b3996e', 40], court: ['#3f7f5a', 0], parking: ['#77787a', 0] }
    if (!far) for (const x of polys) { const p = path(x); stroke(p, '#a8a49a', 7); fill(p, '#a8a49a', 0) }
    for (const l of campus.landscape) { const v = col[l.kind]; if (v) fill(path(l.poly as Pt[]), ...v) }
    yield; const w = new Path2D(PATHS.water); fill(w, '#4f6f7e', 0); if (map) { const p = new Path2D(PATHS.bld); stroke(p, '#8b8a80', 3); fill(p, '#c3beb2', 0) } stroke(new Path2D(PATHS.stream), '#567482', 4); for (const [i, n] of [14, 9, 6, 4, 2.5].entries()) { yield; if (!far || i < 4) stroke(new Path2D(PATHS.road[i]), '#7c7d80', n) }
    yield
    return land(c, q)
  }
  const wooded = (p: Pt) => up(p) > 45 || (slopeAt(p)?.pct ?? 0) > 17
  const e = 2, all = [BOX.x0 + e, BOX.y0 + e, BOX.x1 - e, BOX.y1 - e] as const, put = (m: THREE.Mesh, cast = false, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; trash.push(m.geometry); G.add(m); return m }
  const farM = yield* drawn(all, map ? light ? 2048 : 3072 : light ? 768 : 1024, true); yield; put(new THREE.Mesh(sheet(...all, 160, 152, [...NEAR]), farM), false, false); yield; put(new THREE.Mesh(sheet(...NEAR, 120, 150), yield* drawn(NEAR, light ? 1280 : 2048, false)))

  yield; const pvC = yield* once('paving', paving); yield
  // 길: 찻길은 아스팔트, 걷는 길은 보도블록, 찻길 가장자리는 경계석
  const lay = (m: THREE.MeshStandardMaterialParameters, o: number) => keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, envMapIntensity: .6, polygonOffset: true, polygonOffsetFactor: -o, polygonOffsetUnits: -o, ...m }))
  const road = new Geo(), walk = new Geo(), curb = new Geo(), lineG = new Geo(), pvT = T(pvC); segs.forEach(s => s.road ? strip(road, s, .19, 3.2) : strip(walk, s, .23, 1.6))
  put(road.mesh(lay({ map: aT, bumpMap: aT, bumpScale: .7, color: 0xffffff }, 1))); put(walk.mesh(lay({ map: pvT, bumpMap: pvT, bumpScale: 1.6 }, 2)))
  yield
  for (const s of segs.filter(s => s.road)) { yield
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), dx = (s.b[0] - s.a[0]) / L, dy = (s.b[1] - s.a[1]) / L, n = Math.max(1, Math.round(L)); if (L < .5) continue
    const by = segs.filter(q => q !== s && !(Math.min(q.a[0], q.b[0]) > Math.max(s.a[0], s.b[0]) + 14 || Math.max(q.a[0], q.b[0]) < Math.min(s.a[0], s.b[0]) - 14 || Math.min(q.a[1], q.b[1]) > Math.max(s.a[1], s.b[1]) + 14 || Math.max(q.a[1], q.b[1]) < Math.min(s.a[1], s.b[1]) - 14))
    for (const d of [-1, 1]) { let prev: number[] | null = null; for (let i = 0; i <= n; i++) {
      const t = L * i / n, at = (o: number): Pt => [s.a[0] + dx * t - dy * o * d, s.a[1] + dy * t + dx * o * d], p = at(s.w / 2 + .1), hit = by.some(q => project(p, q.a, q.b).d < q.w / 2 + (q.road ? .02 : .3)); if (hit) { prev = null; continue }
      const y = up(p) + .12, k = i % 2 ? .97 : 1.03, a = at(s.w / 2), b = at(s.w / 2 + .18), c = at(s.w / 2 + .2), row = [[a, .02], [a, .2], [b, .2], [c, -.05]].map(([q, h], j) => curb.add((q as Pt)[0], y + (h as number), -(q as Pt)[1], t, j / 3, k)); if (prev) for (let j = 0; j < 3; j++) d < 0 ? curb.quad(prev[j], row[j], row[j + 1], prev[j + 1]) : curb.quad(prev[j + 1], row[j + 1], row[j], prev[j]); prev = row
    } }
  }
  put(curb.mesh(lay({ color: 0xb9b6ae, side: THREE.DoubleSide }, 0)), true)
  for (const s of segs) if (s.w > 10) for (const o of [-.14, .14]) { const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), nx = -(s.b[1] - s.a[1]) / L * o, ny = (s.b[0] - s.a[0]) / L * o; strip(lineG, { a: [s.a[0] + nx, s.a[1] + ny], b: [s.b[0] + nx, s.b[1] + ny], w: .12, road: true }, .21, 1) } // 큰길의 가운데 선(국내 도로의 일반 모양)
  if (lineG.i.length) put(lineG.mesh(lay({ color: 0xd9a520, roughness: .7 }, 3)))

  // 건물: 층수와 높이는 자료, 벽과 창문은 꾸밈
  yield; const F = yield* once('facade', facade); yield; const palC = yield* once('pale', asphaltPale); yield; const fm = { map: T(F.c), roughnessMap: T(F.m, false), metalnessMap: undefined as THREE.Texture | undefined, bumpMap: T(F.b, false) }; fm.metalnessMap = fm.roughnessMap
  const tones = [0xf2ece0, 0xe9e7e2, 0xefe2d0, 0xe3e6e8], wallM = tones.map(c => keep(new THREE.MeshStandardMaterial({ color: c, ...fm, metalness: 1, roughness: 1, bumpScale: 3, envMapIntensity: .9 }))), plainM = keep(new THREE.MeshStandardMaterial({ color: 0xdcd6ca, vertexColors: true, map: T(palC), roughness: .95, envMapIntensity: .7, side: THREE.DoubleSide })), roofM = keep(new THREE.MeshStandardMaterial({ color: 0xb4b5ae, map: plainM.map, roughness: 1, envMapIntensity: .6 }))
  const block = (l: Pt[], h: number, floors: number, m: THREE.Material, win = true) => {
    const cw = l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) > 0, P = cw ? l : [...l].reverse(), hs = l.map(up), lo = Math.min(...hs) - 1, mid = hs.reduce((a, b) => a + b, 0) / hs.length, top = mid + h, W = new Geo(), B = new Geo()
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 3.4), g = win && L > 2.4 && n ? W : B, off = g === W ? Math.floor(rng(i * 7 + l.length)() * 4) / 4 : 0, u = g === W ? n / 4 : L / 4, v = (y: number) => g === W ? (y - mid) / (h / floors) / 4 : y / 4, base = mid + .1, cut = g === W ? base : lo
      const wall = (g: Geo, y0: number, y1: number, U: number, vv: (y: number) => number, o = 0, off = 0) => { const nx = (b[1] - a[1]) / L * o, ny = -(b[0] - a[0]) / L * o; g.quad(g.add(a[0] + nx, y0, -(a[1] + ny), off, vv(y0)), g.add(b[0] + nx, y0, -(b[1] + ny), off + U, vv(y0)), g.add(b[0] + nx, y1, -(b[1] + ny), off + U, vv(y1)), g.add(a[0] + nx, y1, -(a[1] + ny), off, vv(y1))) }
      wall(g, cut, top, u, v, 0, off); if (g === W) wall(B, lo, base, L / 4, y => y / 4); { const st = Math.max(1, Math.ceil(L / 3)), X = (b[1] - a[1]) / L * .07, Y2 = -(b[0] - a[0]) / L * .07; let pr: number[] | null = null; for (let k = 0; k <= st; k++) { const t = k / st, p: Pt = [a[0] + (b[0] - a[0]) * t + X, a[1] + (b[1] - a[1]) * t + Y2], y = up(p), row = [B.add(p[0], y - .6, -p[1], t * L / 4, 0, .72), B.add(p[0], y + .75, -p[1], t * L / 4, .3, .8)]; if (pr) B.quad(pr[0], row[0], row[1], pr[1]); pr = row } } wall(B, top - .25, top + .9, L / 4, y => y / 4, .16) }) // 맨 아래 돌림벽과 옥상 난간
    for (const [g, mt] of [[W, m], [B, plainM]] as const) if (g.i.length) put(g.mesh(mt), true)
    const r = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(l.map(p => new THREE.Vector2(p[0], p[1])))), roofM); r.rotation.x = -Math.PI / 2; r.position.y = top; put(r, true)
  }
  for (const x of wallM) x.vertexColors = false
  for (const [i, b] of buildings.entries()) { yield; for (const l of b.polys) block(l, b.h, b.floors?.filter(f => f > 0).length || Math.max(1, Math.round(b.h / 3.6)), wallM[i % wallM.length]) }
  const glassM = keep(new THREE.MeshStandardMaterial({ color: 0xdfe9ea, roughness: .25, transparent: true, opacity: .55, side: THREE.DoubleSide }))
  campus.structures.forEach(s => s.kind === 'greenhouse' ? block(s.poly as Pt[], 3.6, 1, glassM, false) : block(s.poly as Pt[], s.kind === 'connector' ? 8 : 4, s.kind === 'connector' ? 2 : 1, wallM[1]))

  yield
  // 입구: 유리문, 처마, 건물 이름
  const doorM = keep(new THREE.MeshStandardMaterial({ color: 0x8fa9b4, roughness: .1, metalness: .55 })), frameM = keep(new THREE.MeshStandardMaterial({ color: 0x9a9fa3, roughness: .45, metalness: .5 })), slabM = keep(new THREE.MeshStandardMaterial({ color: 0xe4e2dc, roughness: .85 }))
  const box = keep(new THREE.BoxGeometry(1, 1, 1))
  for (const b of buildings) for (const en of b.entrances) {
    let best = { d: 1e9, a: [0, 0] as Pt, b: [1, 0] as Pt }; b.polys.forEach(l => l.forEach((p, i) => { const q = l[(i + 1) % l.length], d = project(en.at, p, q).d; if (d < best.d) best = { d, a: p, b: q } })); if (best.d > 4) continue
    const g = new THREE.Group(), y = up(en.at), q = project(en.at, best.a, best.b).q as Pt, L = Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]); let nx = (best.b[1] - best.a[1]) / L, ny = -(best.b[0] - best.a[0]) / L; if (b.polys.some(l => inside([q[0] + nx * .5, q[1] + ny * .5], l))) { nx = -nx; ny = -ny }
    const add = (w: number, h: number, d: number, x: number, yy: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(box, m); o.scale.set(w, h, d); o.position.set(x, yy, z); o.castShadow = o.receiveShadow = true; g.add(o) }
    add(3.4, 2.9, .12, 0, 1.45, .06, frameM); for (const x of [-1.2, -.4, .4, 1.2]) add(.72, 2.35, .06, x, 1.28, .13, doorM); add(4.4, .2, 2, 0, 3.05, 1, slabM); add(4.4, .12, 2.1, 0, .06, 1.05, slabM)
    const [c, k] = canvas(512, 96); k.font = '700 58px Pretendard,sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = '#23384a'; k.fillRect(0, 0, 512, 96); k.fillStyle = '#fff'; k.fillText(b.name[0], 256, 50, 490); const sg = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.4, .64)), keep(new THREE.MeshStandardMaterial({ map: T(c, true, false), roughness: .6 }))); sg.position.set(0, 3.55, 1.9); g.add(sg)
    g.position.copy(V(q, y)); g.rotation.y = Math.atan2(nx, -ny); G.add(g)
  }

  yield
  // 나무와 풀. 숲과 정원의 자리만 자료이고 한 그루 한 그루는 꾸밈
  const r = rng(2026), spots: { p: Pt; s: number; pine: boolean }[] = [], ok = (p: Pt, gap: number) => near(p) > gap && wallGap(p) > gap + 1.2 && spots.every(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1]) > 3.4)
  const zone = (k: string) => campus.landscape.filter(l => l.kind === k).map(l => l.poly as Pt[]), hard = [...zone('track'), ...zone('field'), ...zone('court'), ...zone('parking')], open = (p: Pt) => !hard.some(l => inside(p, l))
  for (const [k, area, pine] of [['forest', 38, .6], ['green', 130, .3]] as const) for (const l of zone(k)) { const x = l.map(p => p[0]), y = l.map(p => p[1]), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y), n = Math.min(light ? 120 : 320, (x1 - x0) * (y1 - y0) / area); for (let i = 0; i < n; i++) { const p: Pt = [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)]; if (inside(p, l) && ok(p, 1.6)) spots.push({ p, s: .75 + r() * .6, pine: r() < pine }) } }
  yield
  const own = segs.filter(s => Math.max(Math.abs(s.a[0]), Math.abs(s.b[0])) < 230 && Math.max(Math.abs(s.a[1]), Math.abs(s.b[1])) < 290)
  for (const s of own) { const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); for (const d of [-1, 1]) for (let t = 5 + r() * 5; t < L - 3; t += 11 + r() * 5) { const o = (s.w / 2 + 2.3 + r()) * d, p: Pt = [s.a[0] + (s.b[0] - s.a[0]) * t / L - (s.b[1] - s.a[1]) / L * o, s.a[1] + (s.b[1] - s.a[1]) * t / L + (s.b[0] - s.a[0]) / L * o]; if (open(p) && ok(p, 1.8)) spots.push({ p, s: .7 + r() * .4, pine: false }) } }
  yield
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), inst = (g: THREE.BufferGeometry, m: THREE.Material, l: { p: Pt; s: number }[], tint: number, cast = true, sink = .1) => { if (!l.length) return; const I = keep(new THREE.InstancedMesh(keep(g), m, l.length)); l.forEach((o, i) => { Q.setFromAxisAngle(Y, r() * 6.3); I.setMatrixAt(i, M.compose(V(o.p, up(o.p) - sink), Q, new THREE.Vector3(o.s, o.s * (.9 + r() * .25), o.s))); I.setColorAt(i, C.setHSL(.17 + r() * .1, tint, .84 + r() * .12)) }); I.castShadow = cast; I.receiveShadow = !cast; I.computeBoundingSphere(); G.add(I) }
  const crown = (pine: boolean, seed: number) => { const g = new Geo(), q = rng(seed), nm: number[] = [], n = light ? 60 : 96, o = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), d = new THREE.Vector3(); for (let i = 0; i < n; i++) { const h = q(), a = q() * 6.3, rad = pine ? (1 - h * .82) * 1.9 * Math.sqrt(.35 + q() * .65) : Math.sin(Math.acos(1 - 2 * h)) * 2.3 * Math.sqrt(.45 + q() * .55), y = pine ? 2.6 + h * 5.2 : 4.9 + (h - .5) * 3.9; o.set(Math.cos(a) * rad, y, Math.sin(a) * rad); d.set(q() - .5, (q() - .5) * (pine ? .5 : 1.1), q() - .5).normalize(); ax.crossVectors(d, Y).normalize(); ay.crossVectors(ax, d); const z = (pine ? .74 : .9) * (.8 + q() * .5), c = .62 + .38 * Math.min(1, Math.hypot(rad / 2.3, (y - 4.6) / 3)); const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = o.x + (ax.x * u + ay.x * v) * z, yy = o.y + (ax.y * u + ay.y * v) * z, zz = o.z + (ax.z * u + ay.z * v) * z; const e = new THREE.Vector3(x, (yy - (pine ? 3.6 : 4.2)) * .9, zz).normalize(); nm.push(e.x, e.y, e.z); return g.add(x, yy, zz, (u + 1) / 2, (v + 1) / 2, c) }); g.quad(id[0], id[1], id[2], id[3]) } const m = g.mesh(barkM).geometry; m.setAttribute('normal', new THREE.Float32BufferAttribute(nm, 3)); return m }
  yield; const lf = [yield* once('leaf0', () => leaves(false, 90)), yield* once('leaf1', () => leaves(true, 91))]; yield
  const barkM = keep(new THREE.MeshStandardMaterial({ map: T(yield* once('bark', bark)), roughness: 1 })), leafM = lf.map(c => keep(new THREE.MeshStandardMaterial({ map: T(c, true, false), alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .8, envMapIntensity: .75 })))
  // 뒷면도 바깥쪽을 향한 것처럼 빛을 받게 한다(잎이 검게 보이지 않게)
  for (const m of leafM) m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.); material.specularColorBlended = vec3(0.); material.specularF90 = 0.;') } // 잎의 번들거림을 없앤다
  const trunk = (h: number) => { const g = new THREE.CylinderGeometry(.09, .2, h, 7); g.translate(0, h / 2, 0); return g }
  yield
  for (const v of [0, 1]) { yield; const l = spots.filter((o, i) => !o.pine && i % 2 === v); inst(crown(false, 5 + v), leafM[0], l, .3) } { const l = spots.filter(o => o.pine); inst(crown(true, 8), leafM[1], l, .15) }
  inst(trunk(4.6), barkM, spots.filter(o => !o.pine), .1); inst(trunk(6.6), barkM, spots.filter(o => o.pine), .15)
  yield
  const cross = (w: number, h: number) => { const g = new Geo(), n: number[] = []; for (const a of [0, 2.1, 4.2]) { const x = Math.cos(a) * w / 2, z = Math.sin(a) * w / 2; g.quad(g.add(-x, 0, -z, 0, 0, .8), g.add(x, 0, z, 1, 0, .8), g.add(x, h, z, 1, 1, 1.1), g.add(-x, h, -z, 0, 1, 1.1)); for (let i = 0; i < 4; i++) n.push(0, 1, 0) } const m = g.mesh(barkM).geometry; m.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return m }
  const flatLeaf = (c: HTMLCanvasElement) => { const m = keep(new THREE.MeshStandardMaterial({ map: T(c, true, false), alphaTest: .4, side: THREE.DoubleSide, vertexColors: true, roughness: 1, envMapIntensity: .6 })); m.onBeforeCompile = leafM[0].onBeforeCompile; return m }
  const tufts: { p: Pt; s: number }[] = [], want = light ? 2400 : 8000, tot = own.reduce((a, s) => a + Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), 0); for (const s of own) { const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), n = want * L / tot; for (let i = 0; i < n; i++) { const t = r(), o = (s.w / 2 + .35 + r() ** 1.6 * 5) * (r() < .5 ? -1 : 1), p: Pt = [s.a[0] + (s.b[0] - s.a[0]) * t - (s.b[1] - s.a[1]) / L * o, s.a[1] + (s.b[1] - s.a[1]) * t + (s.b[0] - s.a[0]) / L * o]; if (near(p) > .3 && open(p) && wallGap(p) > 3.8) tufts.push({ p, s: .6 + r() * .9 }) } }
  if (!map) inst(cross(.42, .26), flatLeaf(yield* once('tuft', tuft)), tufts, .25, false, .02)
  yield
  // 먼 산의 나무
  const hills: { p: Pt; s: number }[] = []; for (let i = 0; i < (light ? 2600 : 9000); i++) { const a = r() * 6.3, d = 260 + r() ** 1.4 * 1500, p: Pt = [Math.cos(a) * d, Math.sin(a) * d]; if (Math.abs(p[0]) < 245 && Math.abs(p[1]) < 305 || ground(...p) == null) continue; if (wooded(p)) hills.push({ p, s: .8 + r() * .8 }) }
  inst(cross(11, 12), flatLeaf(yield* once('far', farTree)), hills, .2, false, .6)

  yield
  const fog = new THREE.Fog(0xccd8e0, map ? 1500 : 90, map ? 12000 : 5200); let last: Pt | null = null
  const old = { bg: S.background, fog: S.fog, lights: S.children.filter(o => (o as THREE.Light).isLight) as THREE.Light[] }
  const follow = (at: Pt) => { if (last && (map || Math.hypot(at[0] - last[0], at[1] - last[1]) < 4)) return; last = at; sun.target.position.copy(V(at, up(at))); sun.position.copy(sun.target.position).addScaledVector(SUN, map ? 850 / SUN.length() : 1); sun.target.updateMatrixWorld(); R.shadowMap.needsUpdate = true }
  const show = (on: boolean) => { G.visible = on; S.background = on ? skyT : old.bg; S.fog = on ? fog : old.fog; S.environment = on ? env.texture : null; S.environmentIntensity = 1; old.lights.forEach(l => { l.visible = !on }); R.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; R.toneMappingExposure = map ? 1.3 : 1.12; R.shadowMap.enabled = on; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false; last = null }
  G.visible = false; S.add(G)
  return { group: G, follow, show, dispose: () => { trash.forEach(x => x.dispose()); S.environment = null } }
}
/** 콘크리트 결 */
function* asphaltPale(): Slow<HTMLCanvasElement> { const n = sheetNoise(256, 70, 4, 5), r = rng(71), [c, g] = canvas(256), d = g.createImageData(256, 256), D = d.data; for (let i = 0; i < 65536; i++) { if (i % 2048 === 2047) yield; const k = 206 + (n[i] - .5) * 60 + (r() - .5) * 12; const j = i * 4; D[j] = D[j + 1] = k; D[j + 2] = k - 3; D[j + 3] = 255 } g.putImageData(d, 0, 0); return c }
