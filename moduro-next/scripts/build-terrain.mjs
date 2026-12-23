// data/original/terrain-*.json → data/generated/terrain.json. 높이를 지어내지 않는다: 값은 모두 표고 원본에서 온다
import fs from 'node:fs'
import { profile, sampler, unpack } from '../src/terrain/dem.js'
const J = p => JSON.parse(fs.readFileSync(new URL('../data/' + p, import.meta.url)))
const D = J('original/terrain-dem.json'), O = J('original/terrain-osm.json').elements, C = J('generated/campus.json'), G = J('generated/navigation-graph.json')
const { lat, lon, KX, KY } = C.origin, r1 = v => Math.round(v * 10) / 10, loc = ([a, o]) => [r1((o - lon) * KX), r1((a - lat) * KY)], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const inside = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c } return c }
const near = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return dist(p, [a[0] + t * x, a[1] + t * y]) }
const toLine = (p, l) => { let m = 1e9; for (let i = 1; i < l.length; i++) m = Math.min(m, near(p, l[i - 1], l[i])); return m }
const grid = { nx: D.cols, ny: D.rows, x0: (D.west - lon) * KX, y0: (D.north - lat) * KY, dx: D.stepDeg * KX, dy: D.stepDeg * KY }, { nx, ny } = grid
const surf = unpack(D.copernicus), srtm = unpack(D.srtm), at = i => [grid.x0 + (i % nx) * grid.dx, grid.y0 - Math.floor(i / nx) * grid.dy]

// 표고 원본은 건물 지붕까지 잰 '표면' 높이다. 건물에 닿는 칸만 비우고 둘레 땅 높이로 잇는다
const osmB = O.filter(e => e.tags.building).map(e => ({ poly: e.geom.map(loc) }))
const roofs = [...C.buildings.flatMap(b => b.polys), ...C.structures.map(s => s.poly), ...osmB.map(b => b.poly)]
const ground = Float32Array.from(surf), hole = []
for (let i = 0; i < ground.length; i++) { const p = at(i); if (roofs.some(l => inside(p, l) || toLine(p, [...l, l[0]]) < 8)) hole.push(i) }
const hs = new Set(hole); for (const i of hole) { let s = 0, w = 0; for (let j = -6; j <= 6; j++) for (let k = -6; k <= 6; k++) { const n = i + j * nx + k; if (!hs.has(n) && surf[n] !== undefined) { const q = 1 / (j * j + k * k) ** 1.5; s += q * surf[n]; w += q } } ground[i] = w ? s / w : surf[i] }
for (let it = 0; it < 200; it++) for (const i of hole) ground[i] = (ground[i - 1] + ground[i + 1] + ground[i - nx] + ground[i + nx]) / 4
const H = sampler(grid, ground), H2 = sampler(grid, srtm)

// 산 정상: 높이는 OpenStreetMap에 적힌 값. 표고 자료와 견주어 자료의 정확도를 적어 둔다
const peaks = [], dif = []
for (const e of O.filter(e => e.tags.natural === 'peak' && e.tags.ele)) { const [x, y] = loc(e.at); let m = -1; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) m = Math.max(m, H(x + a * 25, y + b * 31) ?? -1); if (H(x, y) == null) continue; if (peaks.some(p => p.name === e.tags.name && dist(p.at, [x, y]) < 1500)) continue; dif.push(Math.abs(m - e.tags.ele)); peaks.push({ name: e.tags.name ?? '', ele: +e.tags.ele, at: [x, y] }) }
dif.sort((a, b) => a - b)

// 길. 가까운 정도(rank)로 나눠 지도 배율에 맞춰 보여 준다
const RANK = { motorway: 0, trunk: 0, primary: 1, secondary: 1, tertiary: 1, residential: 2, unclassified: 2, living_street: 2, service: 3, footway: 4, path: 4, track: 4, steps: 5 }
const traced = [...C.roads.map(r => [r.line, 16]), ...G.edges.filter(e => e.kind !== 'door').map(e => [[G.nodes[e.a], G.nodes[e.b]], 12])]
const onOld = p => Math.abs(p[0]) < 420 && Math.abs(p[1]) < 460 && traced.some(([l, d]) => toLine(p, l) < d)
const nodes = [], idx = new Map(), ways = [], slopes = []
const nid = (id, p) => { if (!idx.has(id)) { idx.set(id, nodes.length); nodes.push(p) } return idx.get(id) }
/** 두 표고 자료가 비슷하게 말하는 구간만 확실(1)로 본다 */
const grades = (line, push) => { const a = profile(line, H), b = profile(line, H2); if (!a || !b || a.length < 25) return; const n = Math.max(1, Math.round(a.length / 50)), m = a.pts.length - 1; for (let i = 0; i < n; i++) { const u = Math.round(m * i / n), v = Math.round(m * (i + 1) / n), L = a.pts[v].d - a.pts[u].d; if (!L) continue; const g = (a.pts[v].h - a.pts[u].h) / L * 100, g2 = (b.pts[v].h - b.pts[u].h) / L * 100; push(a.pts.slice(u, v + 1).map(p => p.at.map(r1)), r1(g), Math.abs(g - g2) <= 5 ? 1 : 0) } }
for (const e of O.filter(e => e.tags.highway && e.type === 'way')) {
  const t = e.tags, k = RANK[t.highway.replace('_link', '')]; if (k == null) continue
  const line = e.geom.map(loc), st = t.bridge ? 'bridge' : t.tunnel ? 'tunnel' : null
  ways.push({ k, ...(st ? { st } : {}), ...(t.name ? { name: t.name } : {}), n: line.map((p, i) => nid(e.nodes[i], p)), old: line.map((p, i) => onOld(p) && (i === line.length - 1 || onOld(line[i + 1])) ? 1 : 0) })
  if (!st && k <= 4 && line.some(p => Math.hypot(...p) < 1500)) grades(line, (l, g, ok) => { if (!l.every(onOld)) slopes.push({ k, g, ok, l: g < 0 ? l.reverse() : l }) })
}
// 캠퍼스 길은 이어진 순서대로 붙여서 잰다(짧은 마디로 재면 30m 자료보다 잘게 재게 된다)
const E = G.edges.filter(e => e.kind !== 'door'), deg = {}; E.forEach(e => [e.a, e.b].forEach(n => (deg[n] ??= []).push(e))); const used = new Set()
for (const start of [...E].sort((a, b) => (deg[b.a].length !== 2) - (deg[a.a].length !== 2))) { if (used.has(start.id)) continue; const chain = [start.a, start.b]; used.add(start.id); for (const end of [1, 0]) for (;;) { const n = end ? chain[chain.length - 1] : chain[0], nx2 = deg[n].length === 2 && deg[n].find(e => !used.has(e.id)); if (!nx2) break; used.add(nx2.id); const o = nx2.a === n ? nx2.b : nx2.a; end ? chain.push(o) : chain.unshift(o) } grades(chain.map(n => G.nodes[n]), (l, g, ok) => slopes.push({ k: 3, g, ok, l: g < 0 ? l.reverse() : l })) }

const flat = l => l.flat().map(r1), b64 = Buffer.alloc(ground.length * 2); ground.forEach((v, i) => b64.writeInt16LE(Math.round(v * 10), i * 2))
const out = { grid: { nx, ny, x0: r1(grid.x0), y0: r1(grid.y0), dx: grid.dx, dy: grid.dy }, h: b64.toString('base64'), peaks, nodes: nodes.flat(), ways: ways.map(w => ({ ...w, old: w.old.some(Boolean) ? w.old.join('') : undefined })), slopes: slopes.map(s => [s.k, Math.abs(s.g), s.ok, ...flat(s.l)]),
  water: O.filter(e => e.tags.natural === 'water' && e.geom).map(e => flat(e.geom.map(loc))), streams: O.filter(e => ['river', 'stream', 'drain'].includes(e.tags.waterway)).map(e => flat(e.geom.map(loc))),
  bld: osmB.filter(b => { const c = b.poly.reduce((a, p) => [a[0] + p[0] / b.poly.length, a[1] + p[1] / b.poly.length], [0, 0]); return !roofs.slice(0, roofs.length - osmB.length).some(l => inside(c, l) || l.some(p => inside(p, b.poly)) || toLine(c, [...l, l[0]]) < 6) }).map(b => flat(b.poly)),
  check: { peaks: dif.length, median: r1(dif[dif.length >> 1]), p90: r1(dif[Math.floor(dif.length * .9)]), roofCells: hole.length },
  sources: { height: 'Copernicus DEM GLO-30 (2011-2015 촬영, 약 30m 간격, EGM2008). 건물에 닿는 칸은 둘레 땅 높이로 이음. 숲은 나무 높이가 섞일 수 있음', compare: 'SRTM 계열 1초 자료(Tilezen/AWS). 경사가 확실한지 대조하는 데만 씀', map: '© OpenStreetMap contributors (ODbL)', none: '옹벽, 경사로, 교량과 터널의 높이, 주변 건물 높이는 자료가 없어 만들지 않음' } }
fs.writeFileSync(new URL('../data/generated/terrain.json', import.meta.url), JSON.stringify(out))
const hi = s => s.reduce((a, x) => (a[x.g < 3 && x.g > -3 ? '평지' : Math.abs(x.g) < 8 ? '완만' : Math.abs(x.g) < 15 ? '오르막' : '급경사']++, a), { 평지: 0, 완만: 0, 오르막: 0, 급경사: 0 })
console.log('지형', out.check, '봉우리', peaks.length, '길', ways.length, '경사 구간', slopes.length, hi(slopes), '불확실', slopes.filter(s => !s.ok).length, '크기 KB', Math.round(JSON.stringify(out).length / 1024), '정문', H(...G.nodes.gate).toFixed(1), '물', out.water.length, out.streams.length, '건물', out.bld.length)
