import { useEffect, useRef, type ReactNode } from 'react'
import { act, per, useApp } from '../stores/app'
import { Icon, Logo } from '../components/ui'
import { L, LANGS } from './lang'
import { resetTer } from '../terrain/store'
import type { Mode } from '../types'

/** 앱을 열면 처음 보이는 화면. 로고를 누르면 다시 온다 */
export function Intro({ going, onStart, onSet }: { going: boolean; onStart: () => void; onSet: () => void }) {
  return <main className="intro">
    <svg className="road" viewBox="0 0 48 48" aria-hidden="true"><path pathLength="1" d="M7 40V17c0-5 6-6 8.500-2L24 28l8.500-13c2.500-4 8.500-3 8.500 2v14" /><circle cx="41" cy="40" r="4.500" /></svg>
    <p className="wm"><Logo s={40} /><b>{L('모두로', 'MODURO', 'MODURO')}</b><span>{L('MODURO', '모두로', '모두로')}</span></p>
    <div className="say"><h1>{L('누구나, 어디든,', 'Anyone, anywhere,', 'Dù là ai, đi đâu,')}<br />{L('헤매지 않도록.', 'never lost.', 'cũng không lạc.')}</h1><p>{L('처음 가는 캠퍼스도 모두로와 함께.', 'New to campus? MODURO goes with you.', 'Lần đầu đến trường? Đã có MODURO.')}</p><p>{L('전남과학대학교 캠퍼스 길 안내', 'Chunnam Techno University campus guide', 'Chỉ đường trong Đại học Chunnam Techno')}</p>
      <div className="two"><button type="button" className="b1" onClick={onStart}>{going ? L('안내 계속하기', 'Continue', 'Đi tiếp') : L('길찾기 시작', 'Find my way', 'Tìm đường')}</button><button type="button" className="b2" onClick={onSet}>{L('설정', 'Settings', 'Cài đặt')}</button></div></div>
  </main>
}

const MODES: [Mode, string[], string[] | null][] = [['walk', ['일반 보행', 'Walking', 'Đi bộ'], null], ['fast', ['빠른 걸음', 'Fast walking', 'Đi nhanh'], null], ['nostairs', ['계단이 어려워요', 'Stairs are hard for me', 'Khó đi cầu thang'], ['계단 없는 길만', 'Step-free routes only', 'Chỉ đường không có cầu thang']], ['crutch', ['목발', 'Crutches', 'Nạng'], ['계단 없는 길만, 천천히', 'Step-free routes only, slower', 'Chỉ đường không có cầu thang, chậm hơn']], ['wheel', ['휠체어', 'Wheelchair', 'Xe lăn'], ['계단 없는 길만', 'Step-free routes only', 'Chỉ đường không có cầu thang']]]
type Key = 'voice' | 'big' | 'contrast' | 'dark' | 'reduce' | 'glass'
function Tog({ k, children }: { k: Key; children: ReactNode }) {
  const v = useApp(s => !!s.prefs[k])
  return <label className="sw"><span>{children}</span><input type="checkbox" role="switch" checked={v} onChange={() => { act.pref({ [k]: !v }); if (k === 'voice' && v) try { speechSynthesis.cancel() } catch { /* 음성이 없는 기기 */ } }} /></label>
}
export function Settings({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), s = useApp(), mode = per(s).mode
  useEffect(() => { const d = ref.current!; if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', '') } return () => { if (d.close) d.close() } }, [])
  // 안내 중에 이동 방식을 바꾸면 지금 자리에서 길을 다시 찾는다
  const move = (m: Mode) => { if (m === mode) return; if (s.trip) { act.endTrip(); useApp.setState(x => ({ sel: { b: null, f: null, r: null }, sheet: 'route', fit: x.fit + 1 })) } act.mode(m) }
  return <dialog ref={ref} className="set" aria-labelledby="set-t" onCancel={e => { e.preventDefault(); onClose() }} onClick={e => { if (e.target === e.currentTarget) onClose() }}><div>
    <header><h1 id="set-t">{L('설정', 'Settings', 'Cài đặt')}</h1><button type="button" className="x" aria-label={L('설정 닫기', 'Close settings', 'Đóng cài đặt')} onClick={onClose}><Icon n="x" /></button></header>
    <fieldset><legend>{L('언어', 'Language', 'Ngôn ngữ')}{s.lang === 'ko' && ' / Language'}</legend>{LANGS.map(([l, t]) => <label key={l} className="sw" lang={l}><span>{t}</span><input type="radio" name="lang" checked={s.lang === l} onChange={() => act.lang(l)} /></label>)}{s.lang !== 'ko' && <p className="tiny">{L('', 'Draft translation. Some names may differ from the signs, so please follow the room number.', 'Bản dịch nháp. Tên có thể khác biển hiệu, hãy dựa vào số phòng.')}</p>}</fieldset>
    <fieldset><legend>{L('이동 방식', 'How you move', 'Cách di chuyển')}</legend>{MODES.map(([m, t, d]) => <label key={m} className="sw"><span>{L(t[0], t[1], t[2])}{d && <small>{L(d[0], d[1], d[2])}</small>}</span><input type="radio" name="mode" checked={mode === m} onChange={() => move(m)} /></label>)}</fieldset>
    <fieldset><legend>{L('안내', 'Guidance', 'Hướng dẫn')}</legend><Tog k="voice">{L('음성 안내', 'Voice guidance', 'Hướng dẫn bằng giọng nói')}</Tog></fieldset>
    <fieldset><legend>{L('화면', 'Display', 'Màn hình')}</legend><Tog k="big">{L('큰 글씨', 'Large text', 'Chữ lớn')}</Tog><Tog k="contrast">{L('고대비', 'High contrast', 'Tương phản cao')}</Tog><Tog k="dark">{L('어두운 화면', 'Dark mode', 'Màn hình tối')}</Tog><Tog k="glass">{L('반투명 모드', 'See-through panels', 'Bảng trong suốt')}</Tog><Tog k="reduce">{L('움직임 줄이기', 'Reduce motion', 'Giảm chuyển động')}</Tog></fieldset>
    <details><summary>{L('자료 출처와 시험 범위', 'Sources and test limits', 'Nguồn dữ liệu và phạm vi thử nghiệm')}</summary>
      <h2>{L('자료 출처', 'Sources', 'Nguồn dữ liệu')}</h2><ul><li>{L('건물 안: 전남과학대학교 홈페이지의 층별 도면', 'Indoors: floor plans from the university website', 'Trong nhà: sơ đồ tầng trên trang web của trường')}</li><li>{L('건물 밖: OpenStreetMap, Esri 위성사진', 'Outdoors: OpenStreetMap, Esri satellite images', 'Ngoài trời: OpenStreetMap, ảnh vệ tinh Esri')}</li><li>{L('땅 높이: Copernicus DEM GLO-30. © DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, 유럽연합과 ESA의 COPERNICUS 제공, 모든 권리 보유. 건물 자리는 둘레 땅 높이로 고쳐 씀', 'Ground height: adapted from Copernicus DEM GLO-30. © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved', 'Độ cao: chỉnh từ Copernicus DEM GLO-30. © DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, COPERNICUS (EU, ESA)')}</li></ul>
      <h2>{L('추정한 것', 'Estimated', 'Phần ước tính')}</h2><ul><li>{L('도면을 지도에 맞춘 위치, 출입구, 복도 길', 'Plan positions on the map, entrances, hallway routes', 'Vị trí sơ đồ trên bản đồ, lối vào, đường hành lang')}</li><li>{L('엘리베이터 일부와 휠체어로 다닐 수 있는지는 현장에서 확인하지 않았습니다', 'Some elevators and wheelchair access have not been checked on site', 'Một số thang máy và lối cho xe lăn chưa được kiểm tra thực tế')}</li></ul>
      <h2>{L('자료가 없어 넣지 않은 것', 'Left out: no data', 'Không có dữ liệu nên không vẽ')}</h2><ul><li>{L('옹벽, 경사로, 짧은 계단, 다리와 터널의 높이, 학교 밖 건물의 높이', 'Retaining walls, ramps, short stairs, bridge and tunnel heights, heights of buildings off campus', 'Tường chắn, đường dốc, bậc thang ngắn, độ cao cầu và hầm, chiều cao nhà ngoài trường')}</li></ul>
      <h2>{L('가상으로 움직이는 것', 'Simulated', 'Phần mô phỏng')}</h2><ul><li>{L('내 위치와 걷는 움직임, 실내 비콘 신호', 'Your position and walking, indoor beacon signals', 'Vị trí và chuyển động của bạn, tín hiệu beacon trong nhà')}</li></ul></details>
    <button type="button" className="b2" onClick={() => { move('walk'); act.lang('ko'); resetTer(); act.pref({ voice: false, big: false, contrast: false, dark: false, reduce: false, glass: false }) }}>{L('설정 처음으로 되돌리기', 'Reset settings', 'Đặt lại cài đặt')}</button>
  </div></dialog>
}
