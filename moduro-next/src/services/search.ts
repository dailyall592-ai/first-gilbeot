import type { Place } from '../types'
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
const EN = 'rRseEfaqQtTdwWczxvgkoiOjpuPhynbml', KO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅛㅜㅠㅡㅣ'
const MIX: Record<string, string> = { ㅗㅏ: 'ㅘ', ㅗㅐ: 'ㅙ', ㅗㅣ: 'ㅚ', ㅜㅓ: 'ㅝ', ㅜㅔ: 'ㅞ', ㅜㅣ: 'ㅟ', ㅡㅣ: 'ㅢ', ㄱㅅ: 'ㄳ', ㄴㅈ: 'ㄵ', ㄴㅎ: 'ㄶ', ㄹㄱ: 'ㄺ', ㄹㅁ: 'ㄻ', ㄹㅂ: 'ㄼ', ㄹㅅ: 'ㄽ', ㄹㅌ: 'ㄾ', ㄹㅍ: 'ㄿ', ㄹㅎ: 'ㅀ', ㅂㅅ: 'ㅄ' }
export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/đ/g, 'd').replace(/[\s\-_/().,·]/g, '')
export const jamo = (s: string) => [...s].map(c => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] + JUNG[Math.floor(n % 588 / 28)] + JONG[n % 28] : c }).join('')
export const choseong = (s: string) => [...s].map(c => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : c }).join('')
/** 한글 입력을 영문 자판으로 친 문자열을 한글로 되돌린다: godwjdcj → 행정처 */
export function fromQwerty(s: string) {
  const j = [...s].map(c => { const i = EN.indexOf(c) >= 0 ? EN.indexOf(c) : EN.indexOf(c.toLowerCase()); return i >= 0 ? KO[i] : c })
  let out = ''; let i = 0; const V = (c?: string) => !!c && JUNG.includes(c), C = (c?: string) => !!c && CHO.includes(c)
  while (i < j.length) {
    if (C(j[i]) && V(j[i + 1])) {
      const c = CHO.indexOf(j[i++]); let v = j[i++]; if (MIX[v + j[i]] && V(j[i])) v = MIX[v + j[i++]]
      let t = ''
      if (C(j[i]) && !V(j[i + 1]) && JONG.includes(j[i])) { t = j[i++]; if (C(j[i]) && !V(j[i + 1]) && MIX[t + j[i]]) t = MIX[t + j[i++]] }
      out += String.fromCharCode(0xac00 + c * 588 + JUNG.indexOf(v) * 28 + JONG.indexOf(t))
    } else out += j[i++]
  }
  return out
}
function lev(a: string, b: string) { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let k = 1; k <= b.length; k++) { const t = d[k]; d[k] = Math.min(d[k] + 1, d[k - 1] + 1, p + (a[i - 1] === b[k - 1] ? 0 : 1)); p = t } } return d[b.length] }
const subseq = (q: string, s: string) => { let i = 0; for (const c of s) if (c === q[i]) i++; return i === q.length }
const cache = new WeakMap<Place, { t: string[]; j: string[]; c: string[] }>()
const idx = (p: Place) => { let v = cache.get(p); if (!v) { const t = [...p.name, ...p.kw.split(/[\s|]+/)].map(norm).filter(Boolean); v = { t, j: t.map(jamo), c: t.map(choseong) }; cache.set(p, v) } return v }
function score(p: Place, q: string) {
  const { t, j, c } = idx(p); let best = 0
  const cho = /^[ㄱ-ㅎ]+$/.test(q), jq = jamo(q)
  t.forEach((s, i) => {
    let v = 0; const main = i < 4 ? 10 : 0
    if (s === q) v = 100; else if (s.startsWith(q)) v = 85; else if (q.length > 1 && s.includes(q)) v = 70
    else if (cho && c[i].startsWith(q)) v = 68; else if (cho && q.length > 1 && c[i].includes(q)) v = 60
    else if (!cho && q.length > 1) {
      const n = lev(jq, j[i]); if (!/^\d+$/.test(q) && n <= Math.max(1, Math.floor(jq.length * .2))) v = 58 - n * 4
      else if (/^[가-힣]+$/.test(q) && q.length < s.length && s[0] === q[0] && subseq(q, s)) v = 45
      else if (/^[가-힣]+$/.test(q) && q.length > 2 && lev(jq, j[i].slice(0, jq.length)) <= 1) v = 40
    }
    if (v) best = Math.max(best, v + main)
  })
  return best
}
export function search(places: Place[], raw: string, limit = 12) {
  const q = norm(raw); if (!q) return [] as { p: Place; s: number }[]
  const alts = [q]; if (/^[a-z]+$/i.test(raw.trim()) && raw.trim().length > 2) { const k = norm(fromQwerty(raw.trim())); if (/[가-힣]/.test(k)) alts.push(k) }
  return places.map(p => ({ p, s: Math.max(...alts.map(a => score(p, a))) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.p.name[0].length - b.p.name[0].length).slice(0, limit)
}
