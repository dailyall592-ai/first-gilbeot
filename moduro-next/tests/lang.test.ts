import { expect, it } from 'vitest'
import { EMPTY, makeWorld } from '../src/services/data'
import { search } from '../src/services/search'
const w = makeWorld(EMPTY, true)
it('모든 건물과 방 이름이 영어와 베트남어로 있다', () => { for (const p of w.places) for (const i of [1, 3]) expect(p.name[i], p.id).toMatch(/^[^가-힣]+$/) })
it('번호는 어느 언어에서나 그대로다', () => { for (const { room } of w.rooms.values()) if (room.no && room.name[0].startsWith(room.no)) for (const i of [1, 3]) expect(room.name[i].startsWith(room.no), room.id).toBe(true) })
it('영어와 성조 없는 베트남어로 찾는다', () => { expect(search(w.places, 'gym')[0].p.id).toBe('r:B201'); expect(search(w.places, 'phong tu lieu')[0].p.id).toBe('r:303'); expect(search(w.places, '종합자료실')[0].p.id).toBe('r:303') })
