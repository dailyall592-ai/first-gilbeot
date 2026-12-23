// 학교 층별 도면(픽셀) → 캠퍼스 로컬 미터 도면 + 문·복도 길 + 가상 비콘. 결과는 모두 추정(estimated)
import fs from 'node:fs'
const U = p => new URL('../' + p, import.meta.url), J = p => JSON.parse(fs.readFileSync(U(p), 'utf8'))
const L = J('data/original/school-layout.json'), FIT = J('data/original/school-fit.json').buildings, C = J('data/generated/campus.json'), NG = J('data/generated/navigation-graph.json'), BC = J('data/original/school-beacons.json')
const r2 = v => Math.round(v * 100) / 100, floorNo = f => f[0] === 'B' ? -f.slice(1) : +f, D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const inside = (p, g) => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if ((g[i][1] > p[1]) !== (g[j][1] > p[1]) && p[0] < (g[j][0] - g[i][0]) * (p[1] - g[i][1]) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; return c }
const minrect = poly => { let b; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a), u = poly.map(z => z[0] * c + z[1] * s), v = poly.map(z => -z[0] * s + z[1] * c), x0 = Math.min(...u), x1 = Math.max(...u), y0 = Math.min(...v), y1 = Math.max(...v); if (!b || (x1 - x0) * (y1 - y0) < b.w * b.h) b = { w: x1 - x0, h: y1 - y0, a, cu: (x0 + x1) / 2, cv: (y0 + y1) / 2 } }); let { w, h, a, cu, cv } = b; const c = [cu * Math.cos(a) - cv * Math.sin(a), cu * Math.sin(a) + cv * Math.cos(a)]; if (h > w) { [w, h] = [h, w]; a += Math.PI / 2 } return { w, h, a, c } }
const ext = f => { const all = [...f.rooms, ...f.spaces, ...f.stairs, ...f.elevators].map(r => r.box); return [Math.min(...all.map(q => q[0])), Math.min(...all.map(q => q[1])), Math.max(...all.map(q => q[0] + q[2])), Math.max(...all.map(q => q[1] + q[3]))] }
const cross = (a, b, skip) => { for (let t = .04; t < .96; t += .04) { const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (C.buildings.some(x => x.polys.some(g => inside(p, g))) || C.structures.some(x => inside(p, x.poly))) return true } return false }

const JOIN = J('data/building-links.json').links, ports = {}
const EXTRA = J('data/original/school-extra-halls.json').halls
for (const b of L.buildings) for (const f of b.floors) for (const [x, y, w, h] of EXTRA[`${b.id}:${f.floor}`] ?? []) f.spaces.push({ id: `extra-${x}-${y}`, type: 'corridor', box: [x, y, w, h], polygon: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] })

/** 격자 위 최단 경로로 복도 선을 만든다. 벽에서 떨어질수록, 복도일수록 싸다 */
function network(f, targets, sx, sy) {
  const S = Math.max(8, Math.round(.28 / Math.max(sx, sy))), W = Math.ceil(f.width / S) + 2, H = Math.ceil(f.height / S) + 2, cost = new Float32Array(W * H).fill(400), kind = new Int16Array(W * H).fill(-1)
  const fill = (poly, box, v, id) => { for (let y = Math.max(0, Math.floor(box[1] / S)); y <= Math.min(H - 1, (box[1] + box[3]) / S); y++) for (let x = Math.max(0, Math.floor(box[0] / S)); x <= Math.min(W - 1, (box[0] + box[2]) / S); x++) if (!poly || inside([(x + .5) * S, (y + .5) * S], poly)) { cost[y * W + x] = v; kind[y * W + x] = id } }
  const open = f.spaces.some(s => s.type === 'corridor') ? 6 : 2.5
  f.spaces.forEach((s, i) => fill(s.polygon, s.box, s.type === 'corridor' ? 1 : open, i))
  f.rooms.forEach((r, i) => fill(r.polygon, r.box, /워킹실|복도|로비/.test(r.label ?? '') ? 2 : 60, 1000 + i)); f.stairs.forEach((s, i) => fill(null, s.box, 3, 2000 + i)); f.elevators.forEach((s, i) => fill(null, s.box, 3, 2100 + i))
  const c2 = cost.slice() // 벽 가까이는 비싸게
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (cost[i] > 6) continue; let near = 0; for (let r = 1; r <= 4 && !near; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H || cost[Y * W + X] > 20) { near = 5 - r; break } } c2[i] += near * .5 * cost[i] }
  f.doors.forEach(d => { const m = S * 1.2, b = [d.box[0] - m, d.box[1] - m, d.box[2] + 2 * m, d.box[3] + 2 * m]; for (let y = Math.max(0, Math.floor(b[1] / S)); y <= Math.min(H - 1, (b[1] + b[3]) / S); y++) for (let x = Math.max(0, Math.floor(b[0] / S)); x <= Math.min(W - 1, (b[0] + b[2]) / S); x++) { const i = y * W + x; if (kind[i] < 0) c2[i] = Math.min(c2[i], 1.5) } })
  const cell = p => Math.max(0, Math.min(H - 1, Math.floor(p[1] / S))) * W + Math.max(0, Math.min(W - 1, Math.floor(p[0] / S)))
  const dij = (srcs, goal, own) => { const dist = new Map(), prev = new Map(), heap = []; const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let m = k, a = 2 * k + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (a + 1 < heap.length && heap[a + 1][0] < heap[m][0]) m = a + 1; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m } } return t }
    for (const s of srcs) { dist.set(s, 0); push(0, s) }
    while (heap.length) { const [d, i] = pop(); if (d > dist.get(i)) continue; if (i === goal) break; const x = i % W, y = (i / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X, w = kind[j] === own ? 1.5 : c2[j], n = d + w * Math.hypot(dx * sx, dy * sy); if (n < (dist.get(j) ?? 1e9)) { dist.set(j, n); prev.set(j, i); push(n, j) } } }
    const path = [goal]; while (prev.has(path[path.length - 1])) path.push(prev.get(path[path.length - 1])); return { path, d: dist.get(goal) } }
  const P = i => [((i % W) + .5) * S, (((i / W) | 0) + .5) * S]
  return { cell, dij, P, cost, kind }
}
const rdp = (l, e, k = q => q) => { if (l.length < 3) return l; const a = k(l[0]), b = k(l[l.length - 1]), n = D(a, b) || 1; let m = 0, mi = 0; for (let i = 1; i < l.length - 1; i++) { const p = k(l[i]), d = n === 1 && D(a, b) === 0 ? D(p, a) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / n; if (d > m) { m = d; mi = i } } return m > e ? [...rdp(l.slice(0, mi + 1), e, k).slice(0, -1), ...rdp(l.slice(mi), e, k)] : [l[0], l[l.length - 1]] }

const cnt = {}; L.buildings.forEach(b => b.floors.forEach(f => f.rooms.forEach(r => r.room && (cnt[r.room] = (cnt[r.room] ?? 0) + 1))))
const KEEP = { 3203: ['3203호 e-Learning 11', 'Room 3203 e-Learning 11', '3203室 e-Learning 11', 'Phòng 3203 e-Learning 11'], 2404: ['2404호 e-Learning 27', 'Room 2404 e-Learning 27', '2404室 e-Learning 27', 'Phòng 2404 e-Learning 27'] }
const plans = [], entrances = {}, links = {}, beacons = [], log = []
for (const b of L.buildings) {
  const F = FIT[b.id], app = C.buildings.find(x => x.id === F.app), poly = app.polys.reduce((a, p) => minrect(p).w > minrect(a).w ? p : a), R = minrect(poly)
  const affine = f => { const o = F.floors[f.floor]; if (!o) return p => p; const [[a, A], [c, K]] = o.x, k = (K - A) / (c - a), ky = o.ky ?? k; return ([x, y]) => [A + (x - a) * k, o.y[1] + (y - o.y[0]) * ky] }
  const base = b.floors.find(f => f.floor === F.base), [x0, y0, x1, y1] = ext(base), sx = R.w / (x1 - x0), sy = Math.max(sx * .8, Math.min(sx * 1.25, R.h / (y1 - y0))), one = b.floors.find(f => f.floor === '1')
  const place = turn => ([x, y]) => { let u = (x - (x0 + x1) / 2) * sx, v = -(y - (y0 + y1) / 2) * sy; if (turn) { u = -u; v = -v } return [r2(R.c[0] + u * Math.cos(R.a) - v * Math.sin(R.a)), r2(R.c[1] + u * Math.sin(R.a) + v * Math.cos(R.a))] }
  const outN = app.entrances.map(e => NG.nodes[e.node]), ax = affine(one)
  const score = t => { const T = place(t), ds = one.exteriorDoors.map(p => T(ax(p))); return outN.reduce((s, n) => s + Math.min(...ds.map(d => D(d, n))), 0) }
  const turn = F.turn ?? score(true) < score(false), T = place(turn); const line = `${app.id} ${turn ? '180도' : '그대로'} 문-길 ${score(turn).toFixed(0)}m(반대 ${score(!turn).toFixed(0)}m) 축척 ${sx.toFixed(3)}/${sy.toFixed(3)}`
  const shafts = [] // 층마다 같은 자리의 계단을 하나로 묶음
  for (const f of b.floors) {
    const A = affine(f), M = p => T(A(p)), no = floorNo(f.floor), k = F.floors[f.floor] ? (F.floors[f.floor].x[1][1] - F.floors[f.floor].x[0][1]) / (F.floors[f.floor].x[1][0] - F.floors[f.floor].x[0][0]) : 1, ky = F.floors[f.floor]?.ky ?? k
    const box = q => [[q[0], q[1]], [q[0] + q[2], q[1]], [q[0] + q[2], q[1] + q[3]], [q[0], q[1] + q[3]]], mid = q => [q[0] + q[2] / 2, q[1] + q[3] / 2]
    const N = network(f, [], sx * k, sy * ky), met = p => [p[0] * sx * k, p[1] * sy * ky]
    const vs = [...f.stairs.map(s => ({ type: 'stair', b: s.box })), ...f.elevators.map(s => ({ type: 'elevator', b: s.box })).sort((p, q) => p.b[0] - q.b[0])].map((v, i, all) => {
      const at = M(mid(v.b)); if (v.type === 'elevator') { const n = all.filter(z => z.type === 'elevator').indexOf(v); return { ...v, id: 'elev-' + 'AB'[n], name: 'AB'[n], at } }
      let h = shafts.filter(s => !s.used.has(no)).map(s => [D(s.at, at), s]).sort((p, q) => p[0] - q[0])[0]; if (!h || h[0] > 7) { const s = { id: `stair-${shafts.length + 1}`, at, used: new Set() }; shafts.push(s); h = [0, s] } h[1].used.add(no); h[1].at = at; return { ...v, id: h[1].id, at } })
    // 방 문: 복도 쪽으로 가장 싼 문. 없으면 방에서 가장 가까운 빈 곳을 추정
    const start = vs.length ? N.cell(mid(vs[0].b)) : N.cell(f.exteriorDoors[0]), startOwn = vs.length ? 2000 : -9, used = new Set([start]), paths = []
    const add = (goal, own) => { const { path } = N.dij(used, goal, own); if (path.length > 1) paths.push(path); path.forEach(i => used.add(i)); return path }
    vs.forEach(v => add(N.cell(mid(v.b))))
    const exits = f.exteriorDoors.map(p => ({ p, c: N.cell(p) })); if (f.floor === '1') exits.forEach(e => add(e.c))
    const out = JOIN.flatMap(l => ['a', 'b'].filter(s => l[s].building === app.id && l[s].floor === no).map(s => ({ l, s, c: N.cell(l[s].px) }))); out.forEach(o => { add(o.c); ports[o.l.id + o.s] = M(N.P(o.c)) })
    const rooms = f.rooms.map((r, ri) => {
      const own = 1000 + f.rooms.map(q => q.box.join()).lastIndexOf(r.box.join()) // 벽 없이 한 공간인 두 방은 같은 문을 쓴다
      const inC = N.cell(r.labelAt), path = N.dij(used, inC, own).path, i = path.findIndex(z => N.kind[z] !== own), out = path.slice(Math.max(0, i)), doors = f.doors.filter(d => d.connects.includes(r.id)).map(d => mid(d.box)), enter = i < 0 ? paths.map(p => p.filter((z, k) => N.kind[z] === own && ((p[k - 1] != null && N.kind[p[k - 1]] !== own) || (p[k + 1] != null && N.kind[p[k + 1]] !== own)))).find(l => l.length)?.at(-1) : null, edge = N.P(enter ?? path[Math.max(0, i - 1)]) // 길이 이미 이 방을 지나면 들어서는 자리가 문
      const near = doors.sort((p, q) => D(met(p), met(edge)) - D(met(q), met(edge)))[0], door = near && D(met(near), met(edge)) < 6 ? near : edge
      if (i >= 0 && out.length > 1) { paths.push(out); out.forEach(z => used.add(z)) }
      const nm = r.displayName ?? (r.label ?? '').replace(/\s*\(\d+\)\s*$/, ''), id = r.room && cnt[r.room] === 1 ? r.room : `${app.id}.${no}.${ri + 1}`, wc = /화장실/.test(nm), t = r.room ? (nm ? `${r.room} ${nm}` : `${r.room}호`) : nm || '이름 없는 방'
      return { id, no: r.room || undefined, name: KEEP[r.room] ?? (wc ? ['화장실', 'Restroom', '洗手间', 'Nhà vệ sinh'] : [t, r.room ? `Room ${t}` : nm, r.room ? `${r.room}室 ${nm}` : nm, r.room ? `Phòng ${t}` : nm]), kw: `${r.room ?? ''} ${r.label ?? ''} ${r.displayName ?? ''}`.trim(), kind: wc ? 'restroom' : 'room', poly: r.polygon.map(M), door: M(door), doorStatus: near && door === near ? 'documented' : 'estimated', status: 'documented' }
    })
    // 경로 조각 → 갈림점에서 나눈 선
    const deg = new Map(), ek = new Set(); for (const p of paths) for (let i = 1; i < p.length; i++) { const e = [p[i - 1], p[i]].sort((x, y) => x - y).join(); if (ek.has(e)) continue; ek.add(e); for (const z of [p[i - 1], p[i]]) deg.set(z, (deg.get(z) ?? 0) + 1) }
    const adj = new Map(); for (const e of ek) { const [x, y] = e.split(',').map(Number); (adj.get(x) ?? adj.set(x, []).get(x)).push(y); (adj.get(y) ?? adj.set(y, []).get(y)).push(x) }
    const keep = new Set([...vs.map(v => N.cell(mid(v.b))), ...(f.floor === '1' ? exits.map(e => e.c) : []), ...out.map(o => o.c)]), len = c => c.slice(1).reduce((s, z, i) => s + D(met(N.P(z)), met(N.P(c[i]))), 0)
    const chains = () => { const out = [], seen = new Set(); for (const [n, l] of adj) if (l.length !== 2) for (const m of l) { const c = [n, m]; if (seen.has(n + '-' + m)) continue; while (adj.get(c[c.length - 1]).length === 2) { const z = c[c.length - 1], nx = adj.get(z).find(q => q !== c[c.length - 2]); if (nx == null) break; c.push(nx) } seen.add(n + '-' + m); seen.add(c[c.length - 1] + '-' + c[c.length - 2]); out.push(c) } return out }
    for (let pass = 0; pass < 3; pass++) for (const c of chains()) for (const cc of [c, [...c].reverse()]) { const e = cc[cc.length - 1]; if (adj.get(e)?.length === 1 && !keep.has(e) && adj.get(cc[0])?.length > 1 && len(cc) < 2.4) { for (let i = cc.length - 1; i > 0; i--) { adj.delete(cc[i]); const q = cc[i - 1]; if (adj.has(q)) adj.set(q, adj.get(q).filter(z => z !== cc[i])) } break } }
    // 선을 펴되, 펴다가 방을 가로지르면 덜 편다
    const walls = f.rooms.filter(r => !/워킹실|복도|로비/.test(r.label ?? '')), hits = l => { let n = 0; for (let i = 1; i < l.length; i++) { const a = l[i - 1], q = l[i], m = Math.max(1, Math.ceil(D(met(a), met(q)) / .25)); for (let t = 0; t <= m; t++) { const p = [a[0] + (q[0] - a[0]) * t / m, a[1] + (q[1] - a[1]) * t / m]; if (N.kind[N.cell(p)] < 0 || walls.some(r => inside(p, r.polygon))) n++ } } return n }
    const thru = {}, isRoom = z => N.kind[z] >= 1000 && N.kind[z] < 2000 && !/워킹실|복도|로비/.test(f.rooms[N.kind[z] - 1000].label ?? '')
    // 방을 지나는 부분만 따로 떼어 표시한다
    const pieces = chains().flatMap(c => { const o = []; let a = 0; for (let i = 1; i <= c.length; i++) if (i === c.length || isRoom(c[i]) !== isRoom(c[a])) { o.push({ c: c.slice(Math.max(0, a - 1), i), room: isRoom(c[a]) ? N.kind[c[a]] - 1000 : null }); a = i } return o }).filter(x => x.c.length > 1)
    const corridors = pieces.map(({ c, room }) => { const l = c.map(N.P); let best = null; for (const e of [.7, .45, .25, .1]) { const x = rdp(l, e, met), n = hits(x); if (!best || n < best.n * .6) best = { x, n }; if (!n) break } const x = best.x.map(M); x.room = room; return x }).filter(c => c.length > 1)
    corridors.forEach((c, i) => { if (c.room != null && c.slice(1).reduce((s, q, k) => s + D(q, c[k]), 0) > .4) thru[i] = rooms[c.room].id })
    const crossed = new Set(); for (const c of chains()) for (const z of c) crossed.add(N.kind[z])
    const blocks = f.spaces.filter((s, i) => s.type !== 'corridor' && !crossed.has(i) && s.box[2] * sx * k * s.box[3] * sy * ky > 1.5).map(s => s.polygon.map(M))
    const halls = f.spaces.filter((s, i) => s.type === 'corridor' || crossed.has(i)).map(s => s.polygon.map(M)), rot = r2(-((R.a * 180 / Math.PI + (turn ? 180 : 0) + 540) % 360 - 180))
    plans.push({ building: app.id, floor: no, status: 'estimated', source: 'school', rot, halls, rooms, blocks, corridors, ...(Object.keys(thru).length ? { thru } : {}), corridorWidth: 1.8, verticals: vs.map(v => ({ id: v.id, type: v.type, ...(v.name ? { name: v.name } : {}), at: v.at, poly: box(v.b).map(M) })) })
    if (f.floor === '1') {
      const wall = p => { let b = [1e9]; app.polys.forEach(g => g.forEach((q, i) => { const w = g[(i + 1) % g.length], dx = w[0] - q[0], dy = w[1] - q[1], t = Math.max(.02, Math.min(.98, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy))), h = [q[0] + t * dx, q[1] + t * dy], d = D(p, h); if (d < b[0]) { const l = Math.hypot(dx, dy), n = [-dy / l * .3, dx / l * .3], o = [h[0] + n[0], h[1] + n[1]]; b = [d, app.polys.some(x => inside(o, x)) ? [h[0] - n[0], h[1] - n[1]] : o] } })); return b[1].map(r2) }
      const real = f.exteriorDoors.map(M), cand = (real.length ? real : vs.map(v => v.at)).map((p, i) => { const g = real.length ? N.dij([start], N.cell(f.exteriorDoors[i]), startOwn).path.filter(isRoom).length : 0; return { p, w: wall(p), bad: g > 4 ? 40 : 0 } }), taken = new Set()
      for (const e of app.entrances) {
        const own = NG.nodes[e.node], near = Object.entries(NG.nodes).filter(([i, n]) => !i.startsWith('ent-') && D(n, own) < 45)
        const opt = cand.flatMap(c => [[e.node, own], ...near].map(([i, n]) => ({ i, c, d: D(c.w, n) + (i === e.node ? 0 : 4 + D(n, own) * .3) + (taken.has(c) ? 30 : 0) + c.bad, n }))).sort((p, q) => p.d - q.d).find(o => o.d - o.c.bad < 60 && !cross(o.n, o.c.w))
        if (opt) { taken.add(opt.c); entrances[e.id] = opt.c.w; links[e.id] = { node: opt.i, door: opt.c.p, status: real.length ? 'documented' : 'estimated' }; if (opt.i !== e.node || !real.length) log.push(`${e.id}: ${opt.i !== e.node ? '바깥길 ' + e.node + ' 대신 ' + opt.i + '에 연결' : ''}${real.length ? '' : ' 도면에 바깥 문이 없어 계단 옆으로 추정'}`) } else log.push(`${e.id}: 이을 수 있는 1층 문이 없음`)
      }
    }
    BC.beacons.filter(x => x.building === b.id && x.floor === f.floor).forEach(x => beacons.push({ id: x.id, major: x.major, minor: x.minor, building: app.id, floor: no, level: `${app.id}:${no}`, type: ['stair', 'elevator', 'entrance'].includes(x.type) ? x.type : 'corridor', name: x.name, at: M([x.x, x.y]) }))
  }
  log.push(line)
}
// 건물 사이 통로: 두 복도 끝을 곧게 잇는 바닥을 두 층 도면에 함께 그린다
const joins = JOIN.map(l => {
  const p = ports[l.id + 'a'], q = ports[l.id + 'b'], d = D(p, q) || 1, n = [-(q[1] - p[1]) / d * 1.3, (q[0] - p[0]) / d * 1.3], strip = [[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]], [q[0] - n[0], q[1] - n[1]], [p[0] - n[0], p[1] - n[1]]].map(z => z.map(r2))
  const A = plans.find(x => x.building === l.a.building && x.floor === l.a.floor), B = plans.find(x => x.building === l.b.building && x.floor === l.b.floor), st = B.verticals.find(v => v.id === l.b.stair)
  A.exits = [...(A.exits ?? []), { at: q, to: [l.b.building, l.b.floor], floor: strip, ...(st ? { stair: st.poly } : {}) }]; B.exits = [...(B.exits ?? []), { at: p, to: [l.a.building, l.a.floor], floor: strip }]
  log.push(`통로 ${l.id}: ${d.toFixed(1)}m`); return { id: l.id, a: `${l.a.building}:${l.a.floor}`, b: `${l.b.building}:${l.b.floor}`, pa: p, pb: q, status: l.status, wheelchair: l.wheelchair }
})
fs.writeFileSync(U('data/generated/school-plans.json'), JSON.stringify({ note: '학교 층별 도면에서 만든 추정 도면. scripts/build-school.mjs가 생성', plans, entrances, links, joins }))
const { beacons: _, ...head } = BC; fs.writeFileSync(U('data/generated/beacons.json'), JSON.stringify({ ...head, status: 'demo', positionUnit: '캠퍼스 로컬 미터(원점 기준 동쪽 x, 북쪽 y)', signalModel: { ...BC.signalModel, metersPerPixel: undefined }, count: beacons.length, beacons }, null, 1))
console.log(`학교 도면 ${plans.length}층 · 방 ${plans.reduce((s, p) => s + p.rooms.length, 0)} · 비콘 ${beacons.length} · 문 추정 ${plans.flatMap(p => p.rooms).filter(r => r.doorStatus === 'estimated').length}`); log.forEach(l => console.log(' -', l))
