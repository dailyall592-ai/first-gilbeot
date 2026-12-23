import * as THREE from 'three'

/** 바깥 길에 입히는 질감. 사진을 쓰지 않고 모두 코드로 그린다(실제 학교의 재질을 찍은 것이 아님) */
export const rng = (a: number) => () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
/** 이어 붙여도 끊기지 않는 잡음. x, y는 0~1 */
export function noise(seed: number, base: number, oct: number) {
  const r = rng(seed), g = Array.from({ length: oct }, (_, o) => { const n = base << o; return { n, v: Float32Array.from({ length: n * n }, r) } })
  return (x: number, y: number) => { let s = 0, a = .5, w = 0; for (let o = 0; o < oct; o++) { const { n, v } = g[o], X = x * n, Y = y * n, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, u = fx * fx * (3 - 2 * fx), t = fy * fy * (3 - 2 * fy), i0 = (i % n + n) % n, i1 = (i0 + 1) % n, j0 = ((j % n + n) % n) * n, j1 = (j0 + n) % (n * n), p = v[j0 + i0], q = v[j1 + i0]; const c = p + (v[j0 + i1] - p) * u, d = q + (v[j1 + i1] - q) * u; s += a * (c + (d - c) * t); w += a; a /= 2 } return s / w }
}
/** noise를 N×N 한 장으로 한꺼번에. 픽셀마다 따로 부르는 것보다 훨씬 빠르다 */
export function sheetNoise(N: number, seed: number, base: number, oct: number) {
  const r = rng(seed), out = new Float32Array(N * N), A = new Int32Array(N), B = new Int32Array(N), U = new Float32Array(N); let amp = .5, w = 0
  for (let o = 0; o < oct; o++) { const n = base << o, v = new Float32Array(n * n); for (let i = 0; i < v.length; i++) v[i] = r(); for (let x = 0; x < N; x++) { const X = x / N * n, i = Math.floor(X), f = X - i; A[x] = i % n; B[x] = (i + 1) % n; U[x] = f * f * (3 - 2 * f) } for (let y = 0, k = 0; y < N; y++) { const a = A[y] * n, b = B[y] * n, t = U[y]; for (let x = 0; x < N; x++, k++) { const i = A[x], j = B[x], u = U[x], c = v[a + i] + (v[a + j] - v[a + i]) * u, d = v[b + i] + (v[b + j] - v[b + i]) * u; out[k] += amp * (c + (d - c) * t) } } w += amp; amp /= 2 }
  for (let i = 0; i < out.length; i++) out[i] /= w; return out
}
const made = new Map<string, unknown>()
/** 조금 그리고 쉬기를 되풀이하는 일. 화면이 멈추지 않게 한다 */
export type Slow<T> = Generator<void, T>
/** 한 번 그린 질감은 다시 쓴다 */
export function* once<T>(k: string, f: () => Slow<T>): Slow<T> { if (!made.has(k)) made.set(k, yield* f()); return made.get(k) as T }
export const canvas = (w: number, h = w, read = false) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: read })!] as const }
export const tex = (c: HTMLCanvasElement, color = true, repeat = true) => { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t }
function* paint(n: number, f: (x: number, y: number, i: number) => [number, number, number]): Slow<readonly [HTMLCanvasElement, CanvasRenderingContext2D]> { const [c, g] = canvas(n), d = g.createImageData(n, n), D = d.data; for (let y = 0, i = 0; y < n; y++) { if (y % 8 === 7) yield; for (let x = 0; x < n; x++, i += 4) { const p = f(x / n, y / n, i >> 2); D[i] = p[0]; D[i + 1] = p[1]; D[i + 2] = p[2]; D[i + 3] = 255 } } g.putImageData(d, 0, 0); return [c, g] as const }
/** 그림의 평균 밝기(선형). 색을 곱해 쓸 때 어두워지지 않게 나눈다 */
export const mean = (c: HTMLCanvasElement) => { const [s, g] = canvas(16, 16, true); g.drawImage(c, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data, o = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) o[i % 4] += (d[i] / 255) ** 2.2 / 256; void s; return new THREE.Vector3(o[0], o[1], o[2]) }

export function* asphalt(): Slow<HTMLCanvasElement> {
  const r = rng(3), a = sheetNoise(512, 1, 4, 5), b = sheetNoise(512, 2, 64, 2), [c, g] = yield* paint(512, (_x, _y, i) => { const s = r(), k = 98 + (a[i] - .5) * 14 + (b[i] - .5) * 26 + (s > .965 ? 40 : s < .06 ? -26 : (s - .5) * 16); return [k, k, k + 2] })
  g.strokeStyle = 'rgba(28,28,30,.5)'; for (let i = 0; i < 3; i++) { let x = 60 + r() * 390, y = 60 + r() * 390; g.lineWidth = .8 + r(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { x += (r() - .5) * 26; y += (r() - .35) * 13; g.lineTo(x, y) } g.stroke() }
  return c
}
export function* grass(): Slow<HTMLCanvasElement> {
  const r = rng(9), a = sheetNoise(512, 4, 4, 4), [c, g] = yield* paint(512, (_x, _y, i) => { const k = a[i]; return [52 + k * 34, 70 + k * 38, 26 + k * 18] })
  for (let i = 0; i < 5200; i++) { if (i % 60 === 59) yield; const x = r() * 512, y = r() * 512, l = 5 + r() * 11, t = r() * 6.3, h = r(), q = r(); g.strokeStyle = q > .93 ? `rgba(${165 + h * 40},${155 + h * 30},${95},.6)` : `rgba(${48 + h * 80},${82 + h * 82},${24 + h * 34},.8)`; g.lineWidth = .9 + r() * 1.1; for (const [ox, oy] of [[0, 0], [512, 0], [0, 512], [-512, 0], [0, -512]]) { if (x + ox < -20 || x + ox > 532 || y + oy < -20 || y + oy > 532) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(t) * l * .5 + 2, y + oy + Math.sin(t) * l * .5, x + ox + Math.cos(t) * l, y + oy + Math.sin(t) * l); g.stroke() } }
  return c
}
/** 보도블록 1.6m 한 장 */
export function* paving(): Slow<HTMLCanvasElement> {
  const r = rng(14), a = sheetNoise(512, 6, 8, 4), [c, g] = canvas(512, 512, true), W = 64, H = 32; g.fillStyle = '#6d675f'; g.fillRect(0, 0, 512, 512)
  for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const x = i * W + (j % 2) * W / 2, q = rng(j * 31 + (i + 8) % 8)(), k = 142 + q * 40; g.fillStyle = q > .72 ? `rgb(${k + 6},${k - 26},${k - 42})` : `rgb(${k},${k - 5},${k - 13})`; g.fillRect(x + 1.2, j * H + 1.2, W - 2.4, H - 2.4) }
  const d = g.getImageData(0, 0, 512, 512), D = d.data; yield; for (let y = 0, i = 0; y < 512; y++) { if (y % 8 === 7) yield; for (let x = 0; x < 512; x++, i += 4) { const k = (a[i >> 2] - .5) * 34 + (r() - .5) * 18; D[i] += k; D[i + 1] += k; D[i + 2] += k } } g.putImageData(d, 0, 0)
  return c
}
/** 건물 벽 4칸 × 4층. 색, 거침(초록)·금속(파랑), 높낮이를 함께 만든다 */
export function* facade(): Slow<{ c: HTMLCanvasElement; m: HTMLCanvasElement; b: HTMLCanvasElement }> {
  const N = 1024, Q = 256, r = rng(21), a = sheetNoise(256, 8, 4, 4), [w0] = yield* paint(256, (_x, _y, i) => { const k = 214 + (a[i] - .5) * 30 + (r() - .5) * 6; return [k, k - 3, k - 9] }), [c, g] = canvas(N), [m, u] = canvas(N), [b, v] = canvas(N)
  g.imageSmoothingQuality = 'high'; g.drawImage(w0, 0, 0, N, N); u.fillStyle = 'rgb(0,225,0)'; u.fillRect(0, 0, N, N); v.fillStyle = '#c8c8c8'; v.fillRect(0, 0, N, N)
  for (let j = 0; j < 4; j++) {
    g.fillStyle = 'rgba(70,64,56,.28)'; g.fillRect(0, j * Q, N, 3); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, j * Q + 3, N, 3); v.fillStyle = '#707070'; v.fillRect(0, j * Q, N, 4)
    for (let i = 0; i < 4; i++) {
      yield; const x = i * Q + 40, y = j * Q + 62, w = Q - 80, h = 128, s = r(), G = g.createLinearGradient(x, y, x + w * .5, y + h); G.addColorStop(0, '#9fb6c6'); G.addColorStop(.5, '#6c8494'); G.addColorStop(1, '#46596a')
      g.fillStyle = 'rgba(60,54,46,.4)'; g.fillRect(x - 7, y - 9, w + 14, 9); g.fillStyle = '#e9eaea'; g.fillRect(x - 6, y - 6, w + 12, h + 12); g.fillStyle = G; g.fillRect(x, y, w, h)
      if (s > .45) { g.fillStyle = `rgba(228,224,212,${.5 + r() * .3})`; g.fillRect(x, y, w, h * (.18 + r() * .6)) }
      g.fillStyle = 'rgba(20,28,36,.4)'; g.fillRect(x, y, w, 7); g.fillRect(x, y, 5, h); g.fillStyle = '#e4e6e7'; g.fillRect(x + w / 2 - 3, y, 6, h); g.fillRect(x, y + h * .7, w, 5)
      g.fillStyle = '#cfcbc2'; g.fillRect(x - 12, y + h + 6, w + 24, 8); g.fillStyle = 'rgba(60,54,46,.35)'; g.fillRect(x - 12, y + h + 14, w + 24, 5)
      const D = g.createLinearGradient(0, y + h + 14, 0, y + h + 66); D.addColorStop(0, 'rgba(90,82,70,.24)'); D.addColorStop(1, 'rgba(90,82,70,0)'); g.fillStyle = D; g.fillRect(x - 8, y + h + 14, 10, 52); g.fillRect(x + w - 2, y + h + 14, 10, 52)
      u.fillStyle = 'rgb(0,120,0)'; u.fillRect(x - 6, y - 6, w + 12, h + 12); u.fillStyle = 'rgb(0,26,190)'; u.fillRect(x, y, w, h); u.fillStyle = 'rgb(0,120,0)'; u.fillRect(x + w / 2 - 3, y, 6, h); u.fillRect(x, y + h * .7, w, 5)
      v.fillStyle = '#ffffff'; v.fillRect(x - 12, y + h + 6, w + 24, 8); v.fillStyle = '#404040'; v.fillRect(x, y, w, h)
    }
  }
  return { c, m, b }
}
/** 잎 뭉치 한 장. pine이면 솔잎 */
export function* leaves(pine: boolean, seed: number): Slow<HTMLCanvasElement> {
  const r = rng(seed), [c, g] = canvas(256)
  for (let i = 0; i < (pine ? 900 : 620); i++) {
    if (i % 60 === 59) yield
    const t = r() * 6.3, d = Math.sqrt(r()) * 112, x = 128 + Math.cos(t) * d, y = 128 + Math.sin(t) * d * .86, h = r(), l = 1 - (y / 256) * .45, a = r() * 6.3
    if (pine) { g.strokeStyle = `rgb(${(44 + h * 34) * l},${(78 + h * 40) * l},${(44 + h * 22) * l})`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); g.stroke() }
    else { g.fillStyle = `rgb(${(74 + h * 62) * l},${(108 + h * 58) * l},${(38 + h * 30) * l})`; g.beginPath(); g.ellipse(x, y, 7.5, 3.8, a, 0, 7); g.fill() }
  }
  return c
}
export function* bark(): Slow<HTMLCanvasElement> { const a = noise(31, 8, 4); return (yield* paint(128, (x, y) => { const k = 78 + (a(x, y * .25) - .5) * 90; return [k + 8, k, k - 10] }))[0] }
/** 멀리 있는 나무 한 그루 그림 */
export function* farTree(): Slow<HTMLCanvasElement> {
  const r = rng(77), [c, g] = canvas(128); g.fillStyle = '#4a3f33'; g.fillRect(60, 92, 8, 36)
  for (let i = 0; i < 700; i++) { const t = r() * 6.3, d = Math.sqrt(r()), x = 64 + Math.cos(t) * d * 46, y = 56 + Math.sin(t) * d * 50, l = 1.15 - y / 150, h = r(); g.fillStyle = `rgb(${(52 + h * 34) * l},${(80 + h * 36) * l},${(36 + h * 18) * l})`; g.beginPath(); g.ellipse(x, y, 5, 3.6, r() * 3, 0, 7); g.fill() }
  return c
}
/** 풀 한 포기 */
export function* tuft(): Slow<HTMLCanvasElement> { const r = rng(55), [c, g] = canvas(128, 96); for (let i = 0; i < 46; i++) { const x = 18 + r() * 92, h = 34 + r() * 56, k = r(); g.strokeStyle = `rgb(${66 + k * 66},${98 + k * 66},${32 + k * 28})`; g.lineWidth = 2 + r() * 1.5; g.beginPath(); g.moveTo(x, 96); g.quadraticCurveTo(x + (r() - .5) * 10, 96 - h * .6, x + (r() - .5) * 38, 96 - h); g.stroke() } return c }
/** 하늘 전체(위아래 180도, 둘레 360도). sun은 해의 방향 */
export function* sky(sun: THREE.Vector3): Slow<HTMLCanvasElement> {
  const W = 768, H = 384, n = noise(40, 5, 5), [c, g] = canvas(W, H), d = g.createImageData(W, H), D = d.data, s = sun.clone().normalize(), mix = (a: number, b: number, t: number) => a + (b - a) * t
  for (let y = 0, i = 0; y < H; y++) { if (y % 4 === 3) yield; const e = (.5 - (y + .5) / H) * Math.PI, sy = Math.sin(e), cy = Math.cos(e), k = Math.max(0, sy) ** .5
    for (let x = 0; x < W; x++, i += 4) {
      const t = ((x + .5) / W - .5) * 2 * Math.PI, dx = Math.cos(t) * cy, dz = Math.sin(t) * cy, dot = Math.max(0, dx * s.x + sy * s.y + dz * s.z); let q = [mix(214, 62, k), mix(226, 118, k), mix(236, 192, k)]
      if (sy > .015) { const px = dx / (sy + .16) * .16 + .5, pz = dz / (sy + .16) * .16 + .5, v = n(px, pz), a = Math.max(0, Math.min(1, (v - .47) * 7)) * Math.min(1, sy * 6) * .94, sh = mix(255, 206, Math.max(0, Math.min(1, (v - .6) * 4))); q = [mix(q[0], sh, a), mix(q[1], sh + 1, a), mix(q[2], sh + 4, a)] }
      const d2 = dot * dot, d8 = d2 * d2 * d2 * d2, gl = (dot > .9 ? dot ** 90 * 120 : 0) + d8 * 26 + (dot > .9993 ? 255 : 0); if (sy < 0) q = [mix(214, 120, Math.min(1, -sy * 6)), mix(226, 126, Math.min(1, -sy * 6)), mix(236, 104, Math.min(1, -sy * 6))]
      D[i] = q[0] + gl; D[i + 1] = q[1] + gl * .95; D[i + 2] = q[2] + gl * .8; D[i + 3] = 255
    } }
  g.putImageData(d, 0, 0); return c
}
