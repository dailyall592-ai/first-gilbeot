import { nm } from '../services/data'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Pt } from '../types'
import { act, floorName, get, pos, useApp } from '../stores/app'
import { campus } from '../services/data'
import { OUT } from '../navigation/graph'
import { centroid, project } from '../utils/geo'
import { arView } from '../ar/view'
import { beaconsOn } from '../beacon/engine'
import { drape, marks, PEAKS, terrain, up } from '../terrain/scene'
import { Spot } from '../terrain/Panel'
import { realWorld, type Real } from '../real/scene'
import { L } from '../simple/lang'
import { tapGround, useTer } from '../terrain/store'

const place = ([x, y]: Pt) => { const w = innerWidth, wide = w >= 900 || (w >= 560 && innerHeight <= 500), up = y > (wide ? 170 : 300); return { left: Math.max(wide ? 490 : 126, Math.min(w - 126, x)), top: up ? y - 12 : y + 12, transform: up ? undefined : 'translate(-50%,0)' } }
/** 2D 지도와 같은 외곽선·좌표를 그대로 쓴다. fp=true면 AR 가상 배경용 1인칭 시점 */
export default function Map3D({ fp = false }: { fp?: boolean }) {
  const el = useRef<HTMLDivElement>(null), [bad, setBad] = useState(false), [wait, setWait] = useState(false), eye = useRef<THREE.Vector3[] | null>(null)
  // 실제 지형. 걷는 화면(fp)에서는 건물 밖에서만 쓰고, 건물 안은 평평한 층 그대로 둔다
  const ter = useTer(), T = ter.on, real = T // 지형을 켜면 3D 지도와 걷는 화면의 바깥이 실사풍으로 나온다
  useEffect(() => {
    const host = el.current!; let R: THREE.WebGLRenderer
    try { R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }) } catch { setBad(true); if (!fp) act.view('25d'); return }
    const dark = get().prefs.dark, sky = dark ? 0x101a2c : 0xdbe9f7
    R.setPixelRatio(Math.min(real ? 1.5 : 2, devicePixelRatio)); host.append(R.domElement)
    const S = new THREE.Scene(); S.background = new THREE.Color(sky); S.fog = T ? new THREE.Fog(sky, fp ? 500 : 4200, fp ? 6500 : 9000) : new THREE.Fog(sky, fp ? 60 : 500, fp ? 260 : 1100)
    S.add(new THREE.HemisphereLight(0xffffff, 0x9fb0a0, 2.1)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-160, 260, 120); S.add(sun)
    const C = new THREE.PerspectiveCamera(fp ? arView.fov : 45, 1, fp ? .1 : 4, T ? 9000 : 2000), ctl = fp ? null : new OrbitControls(C, R.domElement)
    if (ctl) { C.position.set(-60, 300, 330); ctl.target.set(0, 0, 40); ctl.maxPolarAngle = 1.45; ctl.enableDamping = false; if (T) { ctl.maxDistance = 5000; if (eye.current) { C.position.copy(eye.current[0]); ctl.target.copy(eye.current[1]) } } }
    const V = (p: Pt, y = 0) => new THREE.Vector3(p[0], y, -p[1]), mat = (c: number | string, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o })
    const shape = (l: Pt[]) => new THREE.Shape(l.map(p => new THREE.Vector2(p[0], p[1])))
    const flat = (l: Pt[], c: number, y: number) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(shape(l)), mat(c, { side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = y; return m }
    const solid = (l: Pt[], h: number, roof: number, wall: number, y = 0, o = {}) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(l), { depth: h, bevelEnabled: false }), [mat(roof, o), mat(wall, o)]); m.rotation.x = -Math.PI / 2; m.position.y = y; return m }
    const ribbon = (l: Pt[], w: number, c: number, y: number) => { const G = new THREE.Group(); l.slice(1).forEach((b, i) => { const a = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = new THREE.Mesh(new THREE.PlaneGeometry(d + w * .6, w), mat(c)); m.rotation.set(-Math.PI / 2, 0, Math.atan2(b[1] - a[1], b[0] - a[0])); m.position.copy(V([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], y)); G.add(m) }); return G }
    /** 걷는 화면에서 건물 안에 있을 때: 지형을 치우고 예전의 평평한 바닥을 쓴다 */
    let inside = false; const plain = new THREE.Group(), hills = new THREE.Group(); S.add(plain, hills)
    const base = (b: { polys: Pt[][] }) => { if (!T || inside) return { lo: 0, mid: 0, hi: 0 }; const v = b.polys.flat().map(up); return { lo: Math.min(...v), mid: v.reduce((x, y) => x + y, 0) / v.length, hi: Math.max(...v) } }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), mat(dark ? 0x1a2637 : 0xe9ece6)); ground.rotation.x = -Math.PI / 2; ground.position.y = T ? -62 : -1.5; S.add(ground); 
    // 지도: old는 실사풍이 준비될 때까지와 층을 열었을 때 보이는 그림 지형, over는 실사풍 위에 겹치는 선과 색
    const old = new THREE.Group(); hills.add(old); let land: THREE.Group | null = null, over: THREE.Group | null = null, optSig = ''
    const wipe = (g: THREE.Group | null) => { g?.removeFromParent(); g?.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); const x = m.material as THREE.MeshLambertMaterial; x?.map?.dispose(); x?.dispose() }) }
    const paint = () => { if (!T || fp) return; const { color, contour, slope } = useTer.getState(), k = [color, contour, slope].join(); if (k === optSig) return; optSig = k; wipe(land); wipe(over); const o = { dark, color, contour, slope }, an = R.capabilities.getMaxAnisotropy(); land = terrain(o, an); old.add(land); over = terrain(o, an, false, true); over.visible = !old.visible; hills.add(over) }
    paint()
    const LC: Record<string, number> = { boundary: 0xf3efe3, forest: 0x9cc49a, green: 0xbfdcae, track: 0xd98d78, field: 0xc9b08d, court: 0x3f8f5f, parking: 0xd5d9df }
    if (!T || fp) campus.landscape.forEach((l, i) => plain.add(flat(l.poly as Pt[], LC[l.kind], -1.2 + i * .1)))
    if (!T || fp) campus.roads.forEach(r => plain.add(ribbon(r.line as Pt[], r.kind === 'major' ? 11 : 6, 0xffffff, .02)))
    const W = get().world; if (!T || fp) W.raw.edges.forEach(e => e.kind !== 'door' && plain.add(ribbon([W.raw.nodes[e.a], W.raw.nodes[e.b]] as Pt[], e.kind === 'road' ? 6 : 2, e.kind === 'road' ? 0xfafbfc : 0xf1e3c4, .04)))
    campus.structures.forEach(b => { const g = base({ polys: [b.poly as Pt[]] }), h = b.kind === 'connector' ? 8 : 4; if (T && fp) plain.add(solid(b.poly as Pt[], h, 0xd9dde3, 0xc3c9d2)); if (!(T && fp)) old.add(solid(b.poly as Pt[], h + g.mid - g.lo + (T ? 1 : 0), 0xd9dde3, 0xc3c9d2, g.lo - (T ? 1 : 0))) })
    const dyn = new THREE.Group(); S.add(dyn); const label = (t: string) => { const c = document.createElement('canvas'), x = c.getContext('2d')!; x.font = '700 44px Pretendard,sans-serif'; const w = x.measureText(t).width + 40; c.width = w; c.height = 68; x.font = '700 44px Pretendard,sans-serif'; x.fillStyle = 'rgba(16,36,69,.88)'; x.beginPath(); x.roundRect(0, 0, w, 68, 20); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(t, w / 2, 49); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, sizeAttenuation: false, fog: false, toneMapped: false })); s.scale.set(w / 2500, 68 / 2500, 1); return s }
    // 실사풍은 뒤에서 조금씩 만들고, 다 될 때까지는 예전 화면을 보여 준다
    let RW: Real | null = null, gone = false; const junk: { dispose: () => void }[] = []
    if (ter.on) PEAKS.forEach(p => { const t = label(`▲ ${p.name} ${Math.round(p.ele)}m`); t.scale.multiplyScalar(.8); t.position.copy(V(p.at, up(p.at) + 26)); t.material.depthTest = true; if (fp) t.scale.multiplyScalar(1.3); hills.add(t) })
    // 멀리서 보면 건물 이름 대신 학교 이름 하나만
    const univ = T && !fp ? label(get().lang === 'ko' ? '전남과학대학교' : 'Chunnam Techno Univ.') : null; if (univ) { univ.position.copy(V([0, 0], up([0, 0]) + 60)); S.add(univ) }
    const me = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14), new THREE.MeshBasicMaterial({ color: 0x1665fa, toneMapped: false })); if (!fp) S.add(me)
    // 비콘 표식: 신호가 0.3초마다 바뀌므로 build()와 따로 갱신한다. 모양과 재질은 함께 쓰고 켜짐만 바꾼다
    const bk = new THREE.Group(); S.add(bk); let bkSig = '', bkOn: { id: string; m: THREE.Mesh; r: THREE.Mesh }[] = []
    const bkG = fp ? new THREE.CylinderGeometry(.11, .11, .06, 18) : new THREE.SphereGeometry(.45, 16, 12), bkR = fp ? new THREE.RingGeometry(.17, .22, 28) : new THREE.RingGeometry(.8, 1.05, 32), bkA = new THREE.CircleGeometry(1, 48)
    const glow = (c: number, opacity: number) => new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity === 1 })
    const bkOff = glow(0xc2700a, fp ? 1 : .6), bkLit = glow(0xff9d1c, 1), bkRing = glow(0xff9d1c, 1), bkAcc = glow(0x1665fa, .16)
    const acc = new THREE.Mesh(bkA, bkAcc); acc.rotation.x = -Math.PI / 2; acc.visible = false; if (!fp) S.add(acc)
    const beacons = (lvl: string | null) => {
      const b = get().beacon, k = b && lvl && !fp ? lvl : ''
      if (k !== bkSig) { bkSig = k; bk.clear(); bkOn = k ? beaconsOn(k).map(x => { const m = new THREE.Mesh(bkG, bkOff), r = new THREE.Mesh(bkR, bkRing); m.position.copy(V(x.at, fp ? 2.8 : 2)); r.position.copy(V(x.at, fp ? 2.76 : 2)); r.rotation.x = -Math.PI / 2; bk.add(m, r); return { id: x.id, m, r } }) : [] }
      const top = b?.fix?.top; bkOn.forEach(x => { const on = !!top?.some(t => t.b.id === x.id); x.m.material = on ? bkLit : bkOff; x.r.visible = on })
      const f = b?.fix; acc.visible = !fp && !!f && f.level === lvl; if (f && acc.visible) { acc.position.copy(V(f.at, .2)); acc.scale.setScalar(Math.max(.5, f.acc)) }
    }
    const level = () => { const s = get(); if (fp) { const l = pos(s).level; return l === OUT ? null : l } return s.sel.f != null ? `${s.sel.b}:${s.sel.f}` : null }
    /** 문이 붙은 벽의 방향 */
    const wall = (l: Pt[], d: Pt) => { const [a, b] = l.map((p, i): [Pt, Pt] => [p, l[(i + 1) % l.length]]).sort((x, y) => project(d, ...x).d - project(d, ...y).d)[0]; return Math.atan2(b[1] - a[1], b[0] - a[0]) }
    /** 지금 보는 층의 바닥 높이. 비탈에 선 건물은 가장 높은 땅 위에 도면을 편다 */
    const floorY = (id?: string | null) => { if (!T || fp || !id) return 0; const s = get(), b = s.world.buildings.find(x => x.id === id), rs = s.world.plans.find(p => p.building === id && p.floor === s.sel.f)?.rooms.map(r => r.poly) ?? []; return b ? base({ polys: [...b.polys, ...rs] }).hi + .3 : 0 }
    let sig = ''
    const FH = 3.6
    const build = () => {
      const s = get(), here = pos(s), lvl = fp ? (here.level === OUT ? null : here.level) : s.sel.f != null ? `${s.sel.b}:${s.sel.f}` : null, k = [lvl, s.sel.b, s.sel.r, s.route?.length, s.lang, s.inc.elevA, s.inc.elevB, s.demo, !!RW, useTer.getState().meas?.pts.length, useTer.getState().meas?.pts[0]].join()
      if (k === sig) return; sig = k; if (T && fp) { inside = !!lvl || (real && !RW); ground.position.y = inside ? -1.5 : -62; plain.visible = inside; hills.visible = !inside; RW?.show(!inside); if (!RW || inside) { const g = S.fog as THREE.Fog; g.near = inside ? 60 : 500; g.far = inside ? 260 : 6500 } arView.z = inside ? () => 0 : p => up(p) + (RW ? .2 : .1) } else if (T) { const on = !!RW && !lvl; old.visible = !on; if (over) over.visible = on; RW?.show(on); if (on) RW!.follow([0, 0]) } dyn.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose() }); dyn.clear()
      const [lb, lf] = lvl?.split(':') ?? [], pl0 = lb ? s.world.plans.find(p => p.building === lb && p.floor === +lf) : undefined
      // 같은 높이로 이어진 옆 건물의 층은 함께 열어 한 층처럼 보여 준다
      const shown = pl0 ? [pl0, ...(pl0.exits ?? []).flatMap(x => s.world.plans.find(p => p.building === x.to[0] && p.floor === x.to[1]) ?? [])] : [], lv1 = new Set(shown.map(p => `${p.building}:${p.floor}`))
      for (const b of s.world.buildings) {
        const on = b.id === s.sel.b, rm = !!RW && !lvl && !fp, open = b.id === lb || shown.some(p => p.building === b.id), g = base(b)
        if (!open && !(fp && RW && !lvl)) b.polys.forEach(l => { const m = solid(l, b.h + g.mid - g.lo + (T ? 1 : 0), on ? 0x1665fa : 0xffffff, on ? 0x4d8bff : 0xcfd9e8, g.lo - (T ? 1 : 0), !fp && s.sel.b && !on ? { transparent: true, opacity: .45 } : {}); m.userData.b = b.id; if (rm) { m.visible = on; (m as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: 0x1665fa, transparent: true, opacity: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) } dyn.add(m); if (b.h > 6 && !rm) for (let f = 1; f < Math.round(b.h / FH); f++) { const e = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(l.map(p => V(p, g.mid + f * FH))), new THREE.LineBasicMaterial({ color: 0x9fb0c9 })); dyn.add(e) } })
        if (!fp && (!s.sel.b || on) && !open) { const t = label(nm(b.name, s.lang)); t.position.copy(V(centroid(b.polys[0]), g.mid + b.h + 7)); if (T) t.userData.near = 1; dyn.add(t) }
      }
      const inn = new THREE.Group(); inn.position.y = floorY(lb); dyn.add(inn)
      for (const pl of shown) {
        const B = s.world.buildings.find(b => b.id === pl.building)!; if (T && !fp) B.polys.forEach(l => { const g = base(B); inn.add(solid(l, inn.position.y - g.lo + 1, 0xf7f9fc, 0xb9c3d3, g.lo - 1 - inn.position.y)) }); B.polys.forEach(l => inn.add(flat(l, fp ? 0xd8dee6 : 0xf7f9fc, .06)))
        const h = fp ? 2.8 : 1.6
        if (pl.source) pl.corridors.forEach(c => inn.add(ribbon(c, pl.corridorWidth, fp ? 0xd8dee6 : 0xeef1f6, .065)))
        if (pl === pl0) pl.exits?.forEach(x => { inn.add(flat(x.floor, fp ? 0xd8dee6 : 0xeef1f6, .07)); if (fp) { const c = flat(x.floor, 0xfafafa, 2.86); c.traverse(m => { if (m instanceof THREE.Mesh) (m.material as THREE.Material).side = THREE.DoubleSide }); inn.add(c); const t = label(`${nm(s.world.buildings.find(b => b.id === x.to[0])!.name, s.lang)} ${floorName(x.to[1], s.lang)}`); t.scale.multiplyScalar(.8); t.position.copy(V(x.at, 2.4)); inn.add(t) } else { const t = label(`${nm(s.world.buildings.find(b => b.id === x.to[0])!.name, s.lang)} ${floorName(x.to[1], s.lang)}`); t.position.copy(V(x.at, 5)); inn.add(t) } })
        pl.blocks?.forEach(l => inn.add(solid(l, h, 0xd9dde3, fp ? 0xdcdad3 : 0xc3c9d2, .07)))
        pl.rooms.forEach(r => { const on = r.id === s.sel.r || s.dest === 'r:' + r.id, m = solid(r.poly, h, on ? 0x00d9d9 : 0xe6eefb, on ? 0x36cfd6 : fp ? 0xf4f1ea : 0xbfd0ea, .07); if (pl === pl0) m.userData.r = r.id; else m.userData.b = pl.building; inn.add(m); if (r.door && fp) { const a = wall(r.poly, r.door), ce = centroid(r.poly), dl = Math.hypot(ce[0] - r.door[0], ce[1] - r.door[1]), q: Pt = [r.door[0] - (ce[0] - r.door[0]) / dl * .03, r.door[1] - (ce[1] - r.door[1]) / dl * .03], d = new THREE.Mesh(new THREE.BoxGeometry(1, 2.1, .06), mat(on ? 0x00b8c4 : 0x8d6b4f)); d.position.copy(V(q, 1.1)); d.rotation.y = a; inn.add(d); const t = label(r.no ?? (/^\d/.test(r.id) ? r.id : nm(r.name, s.lang))); t.scale.multiplyScalar(.8); t.material.depthTest = true; t.position.copy(V([q[0] - (ce[0] - r.door[0]) / dl * .3, q[1] - (ce[1] - r.door[1]) / dl * .3], 2.35)); inn.add(t) } })
        pl.verticals.forEach(v => { if (v.poly) inn.add(solid(v.poly, v.type === 'stair' && !fp ? .6 : h, v.type === 'elevator' ? 0x7d8ea8 : 0xf5c469, v.type === 'elevator' ? 0x65778f : 0xe0ab4a, .07)); const t = label(v.type === 'elevator' ? `EV ${v.name ?? ''}` : s.lang === 'ko' ? '계단' : s.lang === 'vi' ? 'Cầu thang' : 'Stairs'); if (fp) { t.scale.multiplyScalar(.8); t.material.depthTest = true } t.position.copy(V(v.at, fp ? 2.35 : 3)); if (fp || s.route) inn.add(t) })
        if (fp) pl.corridors.forEach(c => { const g = ribbon(c, pl.corridorWidth + .2, 0xfafafa, 2.86); g.children.forEach(m => { ((m as THREE.Mesh).material as THREE.Material).side = THREE.DoubleSide }); inn.add(g) })
      }
      if (s.route && !fp) { const g = s.route.pts.filter((p, i, a) => lvl ? lv1.has(p.level) || a[i + 1]?.level === lvl : p.level === OUT); if (g.length > 1) (lvl ? inn : dyn).add(T && !lvl ? drape(g.map(p => p.at), 3.4, 0x00a9c4, .7) : ribbon(g.map(p => p.at), lvl ? .7 : 3, 0x00c8d6, lvl ? .14 : .3)) }
      if (ter.on && fp && !lvl && s.route) { const i = s.route.pts.findIndex(p => p.level === OUT), g = i < 0 ? [] : s.route.pts.slice(i).filter(p => p.level === OUT); if (g.length > 1) marks(g.map(p => p.at)).forEach(k => { const y = up(k.at), m = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 1.9, 10), new THREE.MeshBasicMaterial({ color: 0xd9601a })); m.position.copy(V(k.at, y + .95)); const t = label(`${s.lang === 'ko' ? '해발 ' : ''}${k.h}m`), r = t.scale.x / t.scale.y; t.material.sizeAttenuation = true; t.material.depthTest = true; t.scale.set(.62 * r, .62, 1); t.position.copy(V(k.at, y + 2.1)); dyn.add(m, t) }) }
      const me2 = T && !fp && useTer.getState().meas; if (me2) { const l = me2.res?.path?.pts ?? me2.pts; if (l.length > 1) dyn.add(drape(l, 3.4, 0x7a2fd0, .9)); me2.pts.forEach(q => { const m = new THREE.Mesh(new THREE.SphereGeometry(3, 18, 12), new THREE.MeshBasicMaterial({ color: 0x7a2fd0 })); m.position.copy(V(q, up(q) + 3)); dyn.add(m) }) }
    }
    const draw = () => { build(); beacons(level()); const s = get(), h = pos(s); if (fp) { const v = arView.cur, y = arView.z(v.at) + arView.height; if (RW && !inside) RW.follow(v.at); C.position.set(v.at[0], y, -v.at[1]); const a = v.heading * Math.PI / 180, p = arView.pitch; C.lookAt(v.at[0] + Math.sin(a), y - Math.tan(p), -(v.at[1] + Math.cos(a))) } else { const k = s.beacon && s.sel.f != null ? .3 : 1; me.scale.setScalar(k); me.position.copy(V(h.at, T ? h.level === OUT ? up(h.at) + 2.6 : (level() === h.level ? floorY(s.sel.b) : base(s.world.buildings.find(b => b.id === h.level.split(':')[0]) ?? { polys: [[h.at]] }).mid) + 2.6 : 2.6)); if (T && ctl) { bk.position.y = level() ? floorY(s.sel.b) : 0; acc.position.y += acc.visible ? bk.position.y : 0; const g = up([C.position.x, -C.position.z]) + 5; if (C.position.y < g) { C.position.y = g; C.lookAt(ctl.target) } eye.current = [C.position.clone(), ctl.target.clone()] } }; if (univ && ctl) { const wide = C.position.distanceTo(ctl.target) > 1100; univ.visible = wide; dyn.children.forEach(o => { if (o.userData.near) o.visible = !wide }) } R.render(S, C) }
    const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; R.setSize(w, h); C.aspect = w / h; C.updateProjectionMatrix(); draw() }
    const ro = new ResizeObserver(size); ro.observe(host)
    if (real) { setWait(true); R.debug.checkShaderErrors = false; let left = performance.now(); const work = realWorld(R, S, W.raw, W.buildings, innerWidth < 900, junk, !fp), step = () => { if (gone) return; const t0 = performance.now(), room = Math.max(24, Math.min(110, (t0 - left) * 1.3)); try { for (;;) { const x = work.next(); if (x.done) { const w = x.value; w.show(true); const ready = () => { if (gone) return; RW = w; sig = ''; host.dataset.real = 'on'; setWait(false); if (!fp) draw() }; const p = R.compileAsync(S, C); w.show(false); p.then(ready, ready); return } if (performance.now() - t0 > room) break } } catch (e) { setWait(false); console.warn('실사풍을 만들지 못해 예전 화면으로 둡니다', e); return } left = performance.now(); setTimeout(step, 4) }; setTimeout(step, 60) }
    let raf = 0; if (fp) { const loop = () => { draw(); raf = requestAnimationFrame(loop) }; loop() }
    ctl?.addEventListener('change', () => { if (useTer.getState().spot?.px) useTer.setState({ spot: null }); draw() })
    const unT = T && !fp ? useTer.subscribe(() => { paint(); draw() }) : () => {}
    let fit = get().fit, lastSel = T && eye.current ? `${get().sel.b}${get().sel.f != null}` : ''; const focus = () => { const s = get(); if (!ctl) return; const b = s.world.buildings.find(x => x.id === s.sel.b), k = `${s.sel.b}${s.sel.f != null}`; if (s.fit === fit && k === lastSel) return; fit = s.fit; lastSel = k; const t = b ? V(centroid(b.polys[0]), T ? s.sel.f != null ? floorY(b.id) : base(b).mid : 0) : new THREE.Vector3(0, T ? 12 : 0, 40), dir = C.position.clone().sub(ctl.target).normalize(); if (dir.y < .5) dir.y = .5; dir.normalize(); const t0 = ctl.target.clone(), p0 = C.position.clone(), p1 = t.clone().add(dir.multiplyScalar(b ? (s.sel.f != null ? 62 : 130) : 440)), st = performance.now(), step = () => { const q = s.prefs.reduce ? 1 : Math.min(1, (performance.now() - st) / 450), e = 1 - (1 - q) ** 3; ctl.target.lerpVectors(t0, t, e); C.position.lerpVectors(p0, p1, e); ctl.update(); draw(); if (q < 1) requestAnimationFrame(step) }; step() }
    const un = useApp.subscribe(() => { if (!fp) { focus(); draw() } }); size(); focus()
    let dn: Pt = [0, 0]; const ray = new THREE.Raycaster()
    const pd = (e: PointerEvent) => { dn = [e.clientX, e.clientY] }, pu = (e: PointerEvent) => { if (fp || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 6) return; const r = R.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), C); const h = ray.intersectObjects(dyn.children, true).find(x => x.object.userData.b || x.object.userData.r)?.object.userData; if (T) { const q = land && ray.intersectObjects(land.children)[0]?.point, near = ray.intersectObjects(dyn.children, true).find(x => x.object.userData.b || x.object.userData.r)?.distance ?? 1e9, m = useTer.getState().meas; if (q && get().sel.f == null && (m || q.distanceTo(C.position) < near)) return tapGround([q.x, -q.z], [e.clientX - r.left, e.clientY - r.top]) } if (h?.r) useApp.setState({ sel: { ...get().sel, r: h.r } }); else if (h?.b) act.building(h.b) }
    R.domElement.addEventListener('pointerdown', pd); R.domElement.addEventListener('pointerup', pu)
    return () => { if (fp) arView.z = () => 0; gone = true; junk.forEach(x => x.dispose()); un(); unT(); wipe(land); wipe(over); ro.disconnect(); cancelAnimationFrame(raf); ctl?.dispose(); [bkG, bkR, bkA, bkOff, bkLit, bkRing, bkAcc].forEach(x => x.dispose()); R.dispose(); R.domElement.remove() }
  }, [fp, T])
  return <div ref={el} className="map3d">{bad && <p className="nogl">WebGL ✕ → 2D</p>}{wait && real && <p className="rwait" role="status">{L('실사풍 화면을 준비하고 있습니다', 'Preparing the realistic view', 'Đang chuẩn bị khung cảnh chân thực')}</p>}{T && !fp && ter.spot?.px && !ter.meas && <Spot at={ter.spot.at} style={place(ter.spot.px)} />}</div>
}
