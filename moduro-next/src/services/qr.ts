import qr from '../../data/qr-locations.json'
/** 모두로 QR만 인정한다. 다른 주소는 열지 않고 null을 돌려준다. */
export function parseQR(text: string): string | null {
  const t = text.trim(); let m: RegExpMatchArray | null
  if (/^https?:/i.test(t)) m = t.match(/#qr=(M\d{3})$/i)
  else m = t.match(/^(?:#?qr=)?(M\d{3})$/i) ?? (/^\d{1,3}$/.test(t) ? ['', 'M' + t.padStart(3, '0')] as unknown as RegExpMatchArray : null)
  const id = m?.[1]?.toUpperCase(); return id && qr.items.some(i => i.id === id) ? id : null
}
