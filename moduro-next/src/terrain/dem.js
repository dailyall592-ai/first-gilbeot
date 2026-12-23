// 표고 격자 읽기. 앱과 자료 변환 스크립트가 함께 쓴다. 격자: 서→동, 북→남 순서, 값은 0.1m
export function unpack(b64) { const s = atob(b64), o = new Float32Array(s.length / 2); for (let i = 0; i < o.length; i++) o[i] = ((s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8) << 16 >> 16) / 10; return o }
const cr = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
/** 격자점을 정확히 지나는 3차 보간. 격자 밖은 null */
export function sampler(g, h) {
  const { nx, ny, x0, y0, dx, dy } = g, at = (i, j) => h[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))]
  return (x, y) => { const u = (x - x0) / dx, v = (y0 - y) / dy; if (!(u >= 0 && v >= 0 && u <= nx - 1 && v <= ny - 1)) return null; const i = Math.floor(u), j = Math.floor(v), r = k => cr(at(i - 1, j + k), at(i, j + k), at(i + 1, j + k), at(i + 2, j + k), u - i); return cr(r(-1), r(0), r(1), r(2), v - j) }
}
/** 선을 따라 step 간격으로 잰 높이. 30m 자료의 잡음을 줄이려고 앞뒤 sigma(m)로 고르게 한다 */
export function profile(pts, H, step = 10, sigma = 25) {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const L = cum[cum.length - 1], n = Math.max(1, Math.round(L / step)), raw = []; let k = 1
  for (let i = 0; i <= n; i++) { const d = L * i / n; while (k < pts.length - 1 && cum[k] < d) k++; const a = pts[k - 1], b = pts[k] ?? a, t = (d - cum[k - 1]) / ((cum[k] ?? 0) - cum[k - 1] || 1), at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h = H(at[0], at[1]); if (h == null) return null; raw.push({ d, h, at }) }
  const w = Math.ceil(sigma * 2.5 / (L / n || 1))
  return { length: L, pts: raw.map((q, i) => { let s = 0, t = 0; const m = Math.min(w, i, n - i); for (let j = i - m; j <= i + m; j++) { const e = Math.exp(-(((raw[j].d - q.d) / sigma) ** 2) / 2); s += e; t += e * raw[j].h } return { ...q, h: t / s } }) }
}
