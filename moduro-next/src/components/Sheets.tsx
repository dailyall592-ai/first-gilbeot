import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { act, bName, floorName, notify, pName, T, useApp } from '../stores/app'
import { search } from '../services/search'
import { qr } from '../services/data'
import { Badge, Modal } from './ui'
import { tools } from '../ai/agent'

const close = () => useApp.setState({ sheet: null })
function decode(src: CanvasImageSource, w: number, h: number) { const k = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(src, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height); return jsQR(d.data, d.width, d.height)?.data ?? null }
export function QrSheet() {
  const v = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false), [code, setCode] = useState(''), st = useRef<MediaStream | null>(null), lastT = useRef({ t: '', at: 0 }), demo = useApp(s => s.demo)
  useEffect(() => () => st.current?.getTracks().forEach(t => t.stop()), [])
  const hit = (t: string) => { const n = Date.now(); if (t === lastT.current.t && n - lastT.current.at < 4000) return; lastT.current = { t, at: n }; tools.scanQRCode(t) }
  const start = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw 0
      const m = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); st.current = m; setOn(true); await new Promise(r => setTimeout(r, 0)); v.current!.srcObject = m; await v.current!.play()
      const BD = (window as unknown as { BarcodeDetector?: new (o: object) => { detect: (x: unknown) => Promise<{ rawValue: string }[]> } }).BarcodeDetector; let det: { detect: (x: unknown) => Promise<{ rawValue: string }[]> } | null = null; try { det = BD ? new BD({ formats: ['qr_code'] }) : null } catch { det = null }
      const loop = async () => { if (!m.active || !v.current) return; const e = v.current; if (e.videoWidth) { let t: string | null = null; try { t = det ? (await det.detect(e))[0]?.rawValue ?? null : decode(e, e.videoWidth, e.videoHeight) } catch { det = null } if (t) hit(t) } setTimeout(loop, 220) }; void loop()
    } catch { st.current?.getTracks().forEach(t => t.stop()); setOn(false); notify(T('camNo'), 'warn') }
  }
  const file = async (f?: File) => { if (!f) return; const b = await createImageBitmap(f).catch(() => null), t = b && decode(b, b.width, b.height); t ? hit(t) : notify(T('qrBad'), 'warn') }
  return <Modal title={T('qr')} onClose={close}><p>{T('qrHelp')}</p>
    {on ? <video ref={v} className="scan" playsInline muted /> : <button type="button" className="pri" onClick={() => void start()}>{T('arCam')}</button>}
    <form className="row" onSubmit={e => { e.preventDefault(); if (code) hit(code) }}><input id="qrcode" aria-label="QR" placeholder="M028" value={code} onChange={e => setCode(e.target.value)} /><button type="submit" className="sec">{T('ok')}</button></form>
    <label className="file">{T('photo')} · QR<input type="file" accept="image/*" onChange={e => void file(e.target.files?.[0])} /></label>
    {demo && <><h3>{T('demo')}</h3><div className="chips">{qr.items.filter(i => i.place).map(i => <button type="button" key={i.id} onClick={() => hit(qr.baseUrl + i.id)}>{i.id} {i.label}</button>)}</div></>}
  </Modal>
}
export function PhotoSheet() {
  const [img, setImg] = useState(''), [q, setQ] = useState(''), W = useApp(s => s.world), hits = q ? search(W.places.filter(p => p.kind !== 'node'), q, 5) : []
  useEffect(() => () => { if (img) URL.revokeObjectURL(img) }, [img])
  return <Modal title={T('photo')} onClose={close}><p>{T('photoHelp')}</p>
    <label className="file">{T('arCam')}<input type="file" accept="image/*" capture="environment" onChange={e => { const f = e.target.files?.[0]; if (f) setImg(URL.createObjectURL(f)) }} /></label>
    {img && <img src={img} alt="" className="scan" />}<input id="signtext" aria-label={T('photo')} placeholder="3203" value={q} onChange={e => setQ(e.target.value)} />
    <div className="list">{hits.map(({ p }) => <button type="button" key={p.id} onClick={() => { tools.recognizeLocation(q); act.hereAtPlace(p.id, 'photo'); act.show(p.id, false); close(); notify(T('qrOk', { p: pName(p.id) }), 'ok') }}><b>{pName(p.id)}</b><span>{bName(p.building)} {p.floor != null ? floorName(p.floor) : ''}</span><Badge s={p.status} /></button>)}</div>{q && !hits.length && <p>{T('none')}</p>}
  </Modal>
}
