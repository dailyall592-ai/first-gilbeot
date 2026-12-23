// 원본(data/original/campus-trace.json, data/buildings.json) → 파생 데이터(data/generated/*)
import fs from 'node:fs'
const J = p => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url)))
const out = new URL('../data/generated/', import.meta.url); fs.mkdirSync(out, { recursive: true })
const W = (n, d) => fs.writeFileSync(new URL(n, out), JSON.stringify(d, null, 1))
const T = J('data/original/campus-trace.json'), B = J('data/buildings.json')
const { originPx: [ox, oy], metersPerPx: k, originLatLon: [lat0, lon0] } = T.frame
const r2 = v => Math.round(v * 100) / 100
export const m = ([x, y]) => [r2((x - ox) * k), r2((oy - y) * k)]
const KY = 110941, KX = 111413 * Math.cos(lat0 * Math.PI / 180) - 93.5 * Math.cos(3 * lat0 * Math.PI / 180)
const ll = ([x, y]) => [+(lon0 + x / KX).toFixed(7), +(lat0 + y / KY).toFixed(7)]
const ring = p => { const c = p.map(m).map(ll); return [...c, c[0]] }
const near = (p, poly) => { let best = [1e9]; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(.08, Math.min(.92, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); const q = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < best[0]) best = [d, q] }); return best[1].map(r2) }
const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c } return c }

const issues = [], today = '2026-12-23'
const FC = f => ({ type: 'FeatureCollection', features: f })
const campus = {
  origin: { lat: lat0, lon: lon0, KX, KY }, sources: T.sources,
  buildings: B.map(b => {
    const polys = T.buildings[b.id].map(p => p.map(m)), rep = [r2((b.rep[1] - lon0) * KX), r2((b.rep[0] - lat0) * KY)]
    const hit = polys.some(p => inside(rep, p)), d = hit ? 0 : Math.min(...polys.map(p => { const q = near(rep, p); return Math.hypot(q[0] - rep[0], q[1] - rep[1]) }))
    if (d > 0) issues.push({ building: b.id, level: d > 15 ? 'warn' : 'info', text: `사용자 제공 대표 좌표가 추적한 외곽선에서 ${d.toFixed(1)}m 떨어져 있음` })
    if (!b.floors) issues.push({ building: b.id, level: 'warn', text: '실제 층수 자료 없음' })
    b.todo.forEach(t => issues.push({ building: b.id, level: 'check', text: t }))
    issues.push({ building: b.id, level: 'check', text: '실제 출입구 위치(지금은 가장 가까운 외벽으로 추정)' })
    return { ...b, polys, repM: rep, status: 'estimated', verified: false, checked: today, heightStatus: 'estimated',
      entrances: T.access[b.id].map((n, i) => ({ id: `ent-${b.id}-${i + 1}`, at: near(m(T.nodes[n]), polys.map(p => [near(m(T.nodes[n]), p), p]).sort((a, c) => Math.hypot(a[0][0] - m(T.nodes[n])[0], a[0][1] - m(T.nodes[n])[1]) - Math.hypot(c[0][0] - m(T.nodes[n])[0], c[0][1] - m(T.nodes[n])[1]))[0][1]), node: n, status: 'estimated' })) }
  }),
  structures: T.structures.map(s => ({ ...s, poly: s.poly.map(m) })),
  landscape: T.landscape.map(s => ({ ...s, poly: s.poly.map(m) })),
  roads: T.roads.map(s => ({ ...s, line: s.line.map(m) }))
}
const nodes = Object.fromEntries(Object.entries(T.nodes).map(([i, p]) => [i, m(p)]))
const edges = T.edges.map(([a, b, kind]) => ({ id: `${a}-${b}`, a, b, kind, status: 'estimated', wheelchair: 'unknown' }))
campus.buildings.forEach(b => b.entrances.forEach(e => { nodes[e.id] = e.at; edges.push({ id: `${e.node}-${e.id}`, a: e.node, b: e.id, kind: 'door', status: 'estimated', wheelchair: 'unknown' }) }))
// 보행 구간이 건물을 관통하는지 검사
for (const e of edges) { const [a, b] = [nodes[e.a], nodes[e.b]]; for (let t = .04; t < .96; t += .04) { const p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; for (const g of [...campus.buildings.map(b => [b.id, b.polys]), ...campus.structures.map(s => [s.id, [s.poly]])]) if (g[1].some(q => inside(p, q))) { issues.push({ building: g[0], level: 'error', text: `보행 구간 ${e.id}이 건물을 지나감` }); t = 1; break } } }
issues.push({ level: 'check', text: '모든 보행 구간의 경사·계단·휠체어 통행 여부' }, { level: 'check', text: '어린이집의 정확한 위치(북측 참고 지점만 있음)' }, { level: 'check', text: '후문 존재 여부와 위치' })

/* ── 가상 시연 도면: 실제 도면이 아니다. 실내 기능을 보여 주기 위한 틀이며 실제 도면을 불러오면 그 건물에서는 쓰지 않는다. ── */
function demo(bid, A, Bp, width, names) {
  const ents = campus.buildings.find(b => b.id === bid).entrances.map(e => e.at) // A→Bp: 건물 긴 축의 중심선(미터)
  const L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), u = [(Bp[0] - A[0]) / L, (Bp[1] - A[1]) / L], v = [-u[1], u[0]]
  const P = (s, t) => [r2(A[0] + u[0] * s + v[0] * t), r2(A[1] + u[1] * s + v[1] * t)], w = width / 2, c = 1.2, n = 5, s0 = 5, cell = (L - 2 * s0) / n
  const box = (a, b, t0, t1) => [P(a, t0), P(b, t0), P(b, t1), P(a, t1)]
  return [1, 2, 3, 4, 5].map(f => {
    const rooms = []
    for (let i = 0; i < n; i++) for (const side of [1, -1]) {
      const a = s0 + i * cell, slot = `${side > 0 ? 'L' : 'R'}${i + 1}`
      if (side < 0 && (i === 1 || i === 3)) continue // 승강기 자리
      const nm = names[`${f}${slot}`], wc = slot === 'L5'
      rooms.push({ id: nm?.id ?? `demo-${bid}-${f}${slot}`, name: nm?.name ?? (wc ? ['화장실(시연)', 'Restroom (demo)', '洗手间（演示）', 'Nhà vệ sinh (mô phỏng)'] : [`시연실 ${f}-${slot}`, `Demo room ${f}-${slot}`, `演示室 ${f}-${slot}`, `Phòng mô phỏng ${f}-${slot}`]), kind: wc ? 'restroom' : 'room', poly: side > 0 ? box(a, a + cell, c, w) : box(a, a + cell, -w, -c), door: P(a + cell / 2, side * c), status: 'demo' })
    }
    // 1층은 출입구에서 복도로 이어지는 자리를 로비로 비워 방을 통과하지 않게 한다
    const lobby = r => f === 1 && ents.some(e => { const t = Math.max(1.5, Math.min(L - 1.5, (e[0] - A[0]) * u[0] + (e[1] - A[1]) * u[1])), q = P(t, 0); for (let i = 0; i <= 1; i += .05) if (inside([e[0] + (q[0] - e[0]) * i, e[1] + (q[1] - e[1]) * i], r.poly)) return true; return false })
    for (let i = rooms.length - 1; i >= 0; i--) if (lobby(rooms[i])) rooms.splice(i, 1)
    return { building: bid, floor: f, status: 'demo', rooms, corridors: [[P(1.5, 0), P(L - 1.5, 0)]], corridorWidth: 2.4,
      verticals: [
        { id: 'stair-1', type: 'stair', at: P(2.5, -c), poly: box(0, s0, -w, -c) }, { id: 'stair-2', type: 'stair', at: P(L - 2.5, -c), poly: box(L - s0, L, -w, -c) },
        { id: 'elev-A', type: 'elevator', name: 'A', at: P(s0 + 1.5 * cell, -c), poly: box(s0 + 1.1 * cell, s0 + 1.9 * cell, -c - 3, -c) }, { id: 'elev-B', type: 'elevator', name: 'B', at: P(s0 + 3.5 * cell, -c), poly: box(s0 + 3.1 * cell, s0 + 3.9 * cell, -c - 3, -c) }] }
  })
}
const plans = [
  ...demo('b3', m([577, 787]), m([623.5, 851]), 13, { '2L3': { id: '3203', name: ['3203호 e-Learning 11', 'Room 3203 e-Learning 11', '3203室 e-Learning 11', 'Phòng 3203 e-Learning 11'] } }),
  ...demo('b2', m([624, 857]), m([681, 938]), 13, { '4R3': { id: '2404', name: ['2404호 e-Learning 27', 'Room 2404 e-Learning 27', '2404室 e-Learning 27', 'Phòng 2404 e-Learning 27'] } })
]
W('campus.json', campus); W('navigation-graph.json', { nodes, edges }); W('demo-plans.json', plans); W('validation.json', { generated: today, issues })
W('buildings.geojson', FC(campus.buildings.map(b => ({ type: 'Feature', id: b.id, properties: { name: b.name[0], no: b.no, alias: b.alias, status: b.status, height: b.h, heightStatus: 'estimated', source: T.sources.imagery, checked: today }, geometry: { type: 'MultiPolygon', coordinates: T.buildings[b.id].map(p => [ring(p)]) } }))))
W('entrances.geojson', FC(campus.buildings.flatMap(b => b.entrances.map(e => ({ type: 'Feature', id: e.id, properties: { building: b.id, status: e.status }, geometry: { type: 'Point', coordinates: ll(e.at) } })))))
W('roads.geojson', FC(T.roads.map(r => ({ type: 'Feature', id: r.id, properties: { name: r.name ?? null, kind: r.kind, source: T.sources.osm }, geometry: { type: 'LineString', coordinates: r.line.map(m).map(ll) } }))))
W('walkways.geojson', FC(edges.map(e => ({ type: 'Feature', id: e.id, properties: { kind: e.kind, status: e.status, wheelchair: e.wheelchair }, geometry: { type: 'LineString', coordinates: [ll(nodes[e.a]), ll(nodes[e.b])] } }))))
W('landscape.geojson', FC(T.landscape.map(l => ({ type: 'Feature', id: l.id, properties: { kind: l.kind, name: l.name ?? null }, geometry: { type: 'Polygon', coordinates: [ring(l.poly)] } }))))
console.log(`건물 ${campus.buildings.length} · 노드 ${Object.keys(nodes).length} · 구간 ${edges.length} · 점검 ${issues.length}건`); issues.filter(i => i.level !== 'check').forEach(i => console.log(' -', i.level, i.building ?? '', i.text))
