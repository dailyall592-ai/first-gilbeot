import { createRoot } from 'react-dom/client'
import Simple from './simple/Simple'
import { get, useApp } from './stores/app'
import { NO_INCIDENT } from './navigation/graph'
// 로그인 없이 바로 쓰는 간소한 화면. 매번 정문에서 시작하고, 설정(언어, 이동 방식, 화면, 음성)은 기억한다
const s = get(), old = s.user === 'guest' ? s.per.guest : undefined
useApp.setState({ user: 'guest', lang: old ? s.lang : 'ko', page: 'map', inc: NO_INCIDENT, dest: null, route: null, per: { guest: { done: [], favs: [], recents: [], order: null, mode: old?.mode ?? 'walk', speed: null, margin: 5, lang: old ? s.lang : 'ko' } }, prefs: old ? s.prefs : { ...s.prefs, voice: false, big: false, contrast: false, dark: document.documentElement.dataset.theme === 'dark' || matchMedia('(prefers-color-scheme: dark)').matches } })
createRoot(document.getElementById('root')!).render(<Simple />)
;(window as unknown as Record<string, unknown>).__app = useApp
