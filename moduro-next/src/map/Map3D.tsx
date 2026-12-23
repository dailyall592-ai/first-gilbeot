import { nm } from '../services/data'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Pt } from '../types'
import { act, get, pos, useApp } from '../stores/app'
import { campus } from '../services/data'
import { OUT } from '../navigation/graph'
import { centroid, project } from '../utils/geo'
import { arView } from '../ar/view'
import { beaconsOn } from '../beacon/engine'

/** 2D 지도와 같은 외곽선·좌표를 그대로 쓴다. fp=true면 AR 가상 배경용 1인칭 시점 */
export default function Map3D({ fp = false }: { fp?: boolean }) {
  const el = useRef<HTMLDivElement>(null), [bad, setBad] = useState(false)
  useEffect(() => {
    const host = el.current!; let R: THREE.WebGLRenderer
    try { R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }) } catch { setBad(true); if (!fp) act.view('25d'); return }
    const dark = get().prefs.dark, sky = dark ? 0x101a2c : 0xdbe9f7
    R.setPixelRatio(Math.min(2, devicePixelRatio)); host.append(R.domElement)
    const S = new THREE.Scene(); S.background = new THREE.Color(sky); S.fog = new THREE.Fog(sky, fp ? 60 : 500, fp ? 260 : 1100)
    S.add(new THREE.HemisphereLight(0xffffff, 0x9fb0a0, 2.1)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-160, 260, 120); S.add(sun)
    const C = new THREE.PerspectiveCamera(fp ? arView.fov : 45, 1, fp ? .1 : 4, 2000), ctl = fp ? null : new OrbitControls(C, R.domElement)
    if (ctl) { C.position.set(-60, 300, 330); ctl.target.set(0, 0, 40); ctl.maxPolarAngle = 1.45; ctl.enableDamping = false }
    const V = (p: Pt, y = 0) => new THREE.Vector3(p[0], y, -p[1]), mat = (c: number | string, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o })
    const shape = (l: Pt[]) => new THREE.Shape(l.map(p => new THREE.Vector2(p[0], p[1])))
    const flat = (l: Pt[], c: number, y: number) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(shape(l)), mat(c, { side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = y; return m }
    const solid = (l: Pt[], h: number, roof: number, wall: number, y = 0, o = {}) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape(l), { depth: h, bevelEnabled: false }), [mat(roof, o), mat(wall, o)]); m.rotation.x = -Math.PI / 2; m.position.y = y; return m }
    const ribbon = (l: Pt[], w: number, c: number, y: number) => { const G = new THREE.Group(); l.slice(1).forEach((b, i) => { const a = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = new THREE.Mesh(new THREE.PlaneGeometry(d + w * .6, w), mat(c)); m.rotation.set(-Math.PI / 2, 0, Math.atan2(b[1] - a[1], b[0] - a[0])); m.position.copy(V([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], y)); G.add(m) }); return G }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), mat(dark ? 0x1a2637 : 0xe9ece6)); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.5; S.add(ground)
    const LC: Record<string, number> = { boundary: 0xf3efe3, forest: 0x9cc49a, green: 0xbfdcae, track: 0xd98d78, field: 0xc9b08d, court: 0x3f8f5f, parking: 0xd5d9df }
    campus.landscape.forEach((l, i) => S.add(flat(l.poly as Pt[], LC[l.kind], -1.2 + i * .1)))
    campus.roads.forEach(r => S.add(ribbon(r.line as Pt[], r.kind === 'major' ? 11 : 6, 0xffffff, .02)))
    const W = get().world; W.raw.edges.forEach(e => e.kind !== 'door' && S.add(ribbon([W.raw.nodes[e.a], W.raw.nodes[e.b]] as Pt[], e.kind === 'road' ? 6 : 2, e.kind === 'road' ? 0xfafbfc : 0xf1e3c4, .04)))
    campus.structures.forEach(b => S.add(solid(b.poly as Pt[], b.kind === 'connector' ? 8 : 4, 0xd9dde3, 0xc3c9d2)))
    const dyn = new THREE.Group(); S.add(dyn); const label = (t: string) => { const c = document.createElement('canvas'), x = c.getContext('2d')!; x.font = '700 44px Pretendard,sans-serif'; const w = x.measureText(t).width + 40; c.width = w; c.height = 68; x.font = '700 44px Pretendard,sans-serif'; x.fillStyle = 'rgba(16,36,69,.88)'; x.beginPath(); x.roundRect(0, 0, w, 68, 20); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(t, w / 2, 49); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, sizeAttenuation: false, fog: false })); s.scale.set(w / 2500, 68 / 2500, 1); return s }
    const me = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14), new THREE.MeshBasicMaterial({ color: 0x1665fa })); if (!fp) S.add(me)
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
    let sig = ''
    const FH = 3.6
    const build = () => {
      const s = get(), here = pos(s), lvl = fp ? (here.level === OUT ? null : here.level) : s.sel.f != null ? `${s.sel.b}:${s.sel.f}` : null, k = [lvl, s.sel.b, s.sel.r, s.route?.length, s.lang, s.inc.elevA, s.inc.elevB, s.demo].join()
      if (k === sig) return; sig = k; dyn.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose() }); dyn.clear()
      const [lb, lf] = lvl?.split(':') ?? []
      for (const b of s.world.buildings) {
        const on = b.id === s.sel.b, open = b.id === lb
        if (!open) b.polys.forEach(l => { const m = solid(l, b.h, on ? 0x1665fa : 0xffffff, on ? 0x4d8bff : 0xcfd9e8, 0, !fp && s.sel.b && !on ? { transparent: true, opacity: .45 } : {}); m.userData.b = b.id; dyn.add(m); if (b.h > 6) for (let f = 1; f < Math.round(b.h / FH); f++) { const e = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(l.map(p => V(p, f * FH))), new THREE.LineBasicMaterial({ color: 0x9fb0c9 })); dyn.add(e) } })
        if (!fp && (!s.sel.b || on) && !open) { const t = label(nm(b.name, s.lang)); t.position.copy(V(centroid(b.polys[0]), b.h + 7)); dyn.add(t) }
      }
      const pl = lb && s.world.plans.find(p => p.building === lb && p.floor === +lf)
      if (pl) {
        const B = s.world.buildings.find(b => b.id === lb)!; B.polys.forEach(l => dyn.add(flat(l, fp ? 0xd8dee6 : 0xf7f9fc, .06)))
        const h = fp ? 2.8 : 1.6
        if (pl.source) pl.corridors.forEach(c => dyn.add(ribbon(c, pl.corridorWidth, fp ? 0xd8dee6 : 0xeef1f6, .065)))
        pl.blocks?.forEach(l => dyn.add(solid(l, h, 0xd9dde3, fp ? 0xdcdad3 : 0xc3c9d2, .07)))
        pl.rooms.forEach(r => { const on = r.id === s.sel.r || s.dest === 'r:' + r.id, m = solid(r.poly, h, on ? 0x00d9d9 : 0xe6eefb, on ? 0x36cfd6 : fp ? 0xf4f1ea : 0xbfd0ea, .07); m.userData.r = r.id; dyn.add(m); if (r.door && fp) { const a = wall(r.poly, r.door), ce = centroid(r.poly), dl = Math.hypot(ce[0] - r.door[0], ce[1] - r.door[1]), q: Pt = [r.door[0] - (ce[0] - r.door[0]) / dl * .03, r.door[1] - (ce[1] - r.door[1]) / dl * .03], d = new THREE.Mesh(new THREE.BoxGeometry(1, 2.1, .06), mat(on ? 0x00b8c4 : 0x8d6b4f)); d.position.copy(V(q, 1.1)); d.rotation.y = a; dyn.add(d); const t = label(r.no ?? (/^\d/.test(r.id) ? r.id : nm(r.name, s.lang))); t.scale.multiplyScalar(.8); t.material.depthTest = true; t.position.copy(V([q[0] - (ce[0] - r.door[0]) / dl * .3, q[1] - (ce[1] - r.door[1]) / dl * .3], 2.35)); dyn.add(t) } })
        pl.verticals.forEach(v => { if (v.poly) dyn.add(solid(v.poly, v.type === 'stair' && !fp ? .6 : h, v.type === 'elevator' ? 0x7d8ea8 : 0xf5c469, v.type === 'elevator' ? 0x65778f : 0xe0ab4a, .07)); const t = label(v.type === 'elevator' ? `EV ${v.name ?? ''}` : s.lang === 'ko' ? '계단' : s.lang === 'vi' ? 'Cầu thang' : 'Stairs'); if (fp) { t.scale.multiplyScalar(.8); t.material.depthTest = true } t.position.copy(V(v.at, fp ? 2.35 : 3)); if (fp || s.route) dyn.add(t) })
        if (fp) pl.corridors.forEach(c => { const g = ribbon(c, pl.corridorWidth + .2, 0xfafafa, 2.86); g.children.forEach(m => { ((m as THREE.Mesh).material as THREE.Material).side = THREE.DoubleSide }); dyn.add(g) })
      }
      if (s.route && !fp) { const g = s.route.pts.filter((p, i, a) => lvl ? p.level === lvl || a[i + 1]?.level === lvl : p.level === OUT); if (g.length > 1) dyn.add(ribbon(g.map(p => p.at), lvl ? .7 : 3, 0x00c8d6, lvl ? .14 : .3)) }
    }
    const draw = () => { build(); beacons(level()); const s = get(), h = pos(s); if (fp) { const v = arView.cur; C.position.set(v.at[0], arView.height, -v.at[1]); const a = v.heading * Math.PI / 180, p = arView.pitch; C.lookAt(v.at[0] + Math.sin(a), arView.height - Math.tan(p), -(v.at[1] + Math.cos(a))) } else { const k = s.beacon && s.sel.f != null ? .3 : 1; me.scale.setScalar(k); me.position.copy(V(h.at, 2.6)) }; R.render(S, C) }
    const size = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; R.setSize(w, h); C.aspect = w / h; C.updateProjectionMatrix(); draw() }
    const ro = new ResizeObserver(size); ro.observe(host)
    let raf = 0; if (fp) { const loop = () => { draw(); raf = requestAnimationFrame(loop) }; loop() }
    ctl?.addEventListener('change', draw)
    let fit = get().fit, lastSel = ''; const focus = () => { const s = get(); if (!ctl) return; const b = s.world.buildings.find(x => x.id === s.sel.b), k = `${s.sel.b}${s.sel.f != null}`; if (s.fit === fit && k === lastSel) return; fit = s.fit; lastSel = k; const t = b ? V(centroid(b.polys[0])) : new THREE.Vector3(0, 0, 40), dir = C.position.clone().sub(ctl.target).normalize(); if (dir.y < .5) dir.y = .5; dir.normalize(); const t0 = ctl.target.clone(), p0 = C.position.clone(), p1 = t.clone().add(dir.multiplyScalar(b ? (s.sel.f != null ? 62 : 130) : 440)), st = performance.now(), step = () => { const q = s.prefs.reduce ? 1 : Math.min(1, (performance.now() - st) / 450), e = 1 - (1 - q) ** 3; ctl.target.lerpVectors(t0, t, e); C.position.lerpVectors(p0, p1, e); ctl.update(); draw(); if (q < 1) requestAnimationFrame(step) }; step() }
    const un = useApp.subscribe(() => { if (!fp) { focus(); draw() } }); size(); focus()
    let dn: Pt = [0, 0]; const ray = new THREE.Raycaster()
    const pd = (e: PointerEvent) => { dn = [e.clientX, e.clientY] }, pu = (e: PointerEvent) => { if (fp || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 6) return; const r = R.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), C); const h = ray.intersectObjects(dyn.children, true).find(x => x.object.userData.b || x.object.userData.r)?.object.userData; if (h?.r) useApp.setState({ sel: { ...get().sel, r: h.r } }); else if (h?.b) act.building(h.b) }
    R.domElement.addEventListener('pointerdown', pd); R.domElement.addEventListener('pointerup', pu)
    return () => { un(); ro.disconnect(); cancelAnimationFrame(raf); ctl?.dispose(); [bkG, bkR, bkA, bkOff, bkLit, bkRing, bkAcc].forEach(x => x.dispose()); R.dispose(); R.domElement.remove() }
  }, [fp])
  return <div ref={el} className="map3d">{bad && <p className="nogl">WebGL ✕ → 2D</p>}</div>
}
