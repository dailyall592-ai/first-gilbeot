// 내려받은 원본에서 캠퍼스 둘레만 잘라 data/original/에 둔다. 자료를 새로 받을 때만 쓴다(npm run data에는 없음).
//   node scripts/clip-terrain.mjs <cop30.tif> <N35E127.hgt.gz> <osm.json>
// 받은 곳(2026-12-23, 로그인과 열쇠 없이 공개된 주소)
//   https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N35_00_E127_00_DEM/Copernicus_DSM_COG_10_N35_00_E127_00_DEM.tif
//   https://s3.amazonaws.com/elevation-tiles-prod/skadi/N35/N35E127.hgt.gz
//   https://overpass-api.de/api/interpreter  (highway, waterway, natural=water/peak, bridge, tunnel, retaining_wall, building)
import fs from 'node:fs'
import z from 'node:zlib'
const [cf, sf, of] = process.argv.slice(2), out = n => new URL('../data/original/' + n, import.meta.url)
function tif(f) {
  const b = fs.readFileSync(f), T = {}, o = b.readUInt32LE(4), n = b.readUInt16LE(o), sz = { 3: 2, 4: 4, 12: 8 }
  for (let i = 0; i < n; i++) { const p = o + 2 + i * 12, t = b.readUInt16LE(p), y = b.readUInt16LE(p + 2), c = b.readUInt32LE(p + 4), q = (sz[y] || 1) * c > 4 ? b.readUInt32LE(p + 8) : p + 8, v = []; for (let k = 0; k < Math.min(c, 5000); k++) v.push(y === 3 ? b.readUInt16LE(q + 2 * k) : y === 4 ? b.readUInt32LE(q + 4 * k) : y === 12 ? b.readDoubleLE(q + 8 * k) : b[q + k]); T[t] = v }
  if (T[259][0] !== 8 || T[317][0] !== 3) throw Error('예상과 다른 압축 방식')
  const W = T[256][0], tw = T[322][0], th = T[323][0], C = {}
  const tile = i => { if (C[i]) return C[i]; const r = z.inflateSync(b.subarray(T[324][i], T[324][i] + T[325][i])), a = new Float32Array(tw * th), rb = tw * 4, t = Buffer.alloc(4); for (let y = 0; y < th; y++) { const w = r.subarray(y * rb, y * rb + rb); for (let k = 1; k < rb; k++) w[k] = (w[k] + w[k - 1]) & 255; for (let x = 0; x < tw; x++) { for (let k = 0; k < 4; k++) t[3 - k] = w[x + k * tw]; a[y * tw + x] = t.readFloatLE(0) } } return C[i] = a }
  return (c, r) => tile(Math.floor(r / th) * Math.ceil(W / tw) + Math.floor(c / tw))[(r % th) * tw + c % tw]
}
const cop = tif(cf), sb = z.gunzipSync(fs.readFileSync(sf)), srt = (c, r) => sb.readInt16BE((r * 3601 + c) * 2)
// 이 자료의 격자점은 1초 간격이고 (0,0)이 북위 36도, 동경 127도다
const W = 127.0955, E = 127.1615, N = 35.3065, S = 35.2545, c0 = Math.round((W - 127) * 3600), c1 = Math.round((E - 127) * 3600), r0 = Math.round((36 - N) * 3600), r1 = Math.round((36 - S) * 3600)
const pack = f => { const b = Buffer.alloc((c1 - c0 + 1) * (r1 - r0 + 1) * 2); let k = 0; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) b.writeInt16LE(Math.round(f(c, r) * 10), 2 * k++); return b.toString('base64') }
fs.writeFileSync(out('terrain-dem.json'), JSON.stringify({ note: '표고 원본을 잘라 낸 것. 손으로 고치지 않는다', checked: '2026-12-23', cols: c1 - c0 + 1, rows: r1 - r0 + 1, west: 127 + c0 / 3600, north: 36 - r0 / 3600, stepDeg: 1 / 3600, unit: '0.1m, int16 little endian, base64', copernicus: pack(cop), srtm: pack(srt) }))
const osm = JSON.parse(fs.readFileSync(of)), inb = p => p && p.lon > W && p.lon < E && p.lat > S && p.lat < N, keep = ['highway', 'waterway', 'natural', 'bridge', 'tunnel', 'barrier', 'building', 'building:levels', 'height', 'man_made', 'name', 'ele', 'incline', 'layer', 'surface']
const els = osm.elements.filter(e => e.type === 'node' ? true : e.geometry?.some(inb)).map(e => ({ type: e.type, id: e.id, tags: Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => keep.includes(k))), ...(e.type === 'node' ? { at: [e.lat, e.lon] } : { nodes: e.nodes, geom: e.geometry.map(p => [p.lat, p.lon]) }) }))
fs.writeFileSync(out('terrain-osm.json'), JSON.stringify({ license: '© OpenStreetMap contributors (ODbL)', checked: '2026-12-23', elements: els }))
console.log(c1 - c0 + 1, r1 - r0 + 1, els.length)
