import { nm } from '../services/data'
import { get } from '../stores/app'
import type { L4, Lang } from '../types'

/** 지금 고른 언어의 글. 영어와 베트남어는 원어민 검토 전 초안 */
export const L = (ko: string, en: string, vi: string) => { const l = get().lang; return l === 'ko' ? ko : l === 'vi' ? vi : en }
/** 건물, 방 이름을 지금 언어로 */
export const N = (n: L4) => nm(n, get().lang)
export const LANGS: [Lang, string][] = [['ko', '한국어'], ['en', 'English'], ['vi', 'Tiếng Việt']]
