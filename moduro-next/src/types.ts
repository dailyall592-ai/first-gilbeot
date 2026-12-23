export type Pt = [number, number]
export type L4 = [string, string, string, string]
export type Lang = 'ko' | 'en' | 'zh' | 'vi'
export type Status = 'verified' | 'documented' | 'estimated' | 'demo' | 'unknown'
/** door: 도면에 그려진 1층 문 자리. 없으면 at을 그대로 쓴다 */
export interface Entrance { id: string; at: Pt; node: string; status: Status; door?: Pt }
export interface Building { id: string; no: number | null; name: L4; alias: string[]; rep: Pt; repM: Pt; floors: number[] | null; h: number; todo: string[]; polys: Pt[][]; status: Status; entrances: Entrance[]; checked: string }
export interface Room { id: string; name: L4; kind: string; poly: Pt[]; door: Pt | null; status: Status; no?: string; kw?: string }
export interface Vertical { id: string; type: 'stair' | 'elevator'; name?: string; at: Pt; poly?: Pt[] }
/** 한 층의 도면. 좌표는 모두 캠퍼스 로컬 미터(원점 기준 동쪽 x, 북쪽 y) */
export interface FloorPlan { /** 학교 도면처럼 똑바로 보이게 하는 지도 회전(도) */ rot?: number; /** 복도가 없어 방을 지나야 하는 선: corridors 번호 → 방 id */ thru?: Record<string, string>; /** 복도·로비 모양 */ halls?: Pt[][]; building: string; floor: number; status: Status; rooms: Room[]; corridors: Pt[][]; corridorWidth: number; verticals: Vertical[]; /** school = 학교 도면에서 옮긴 것 */ source?: 'school'; /** 이름 없는 닫힌 공간 */ blocks?: Pt[][]; /** 같은 높이로 이어지는 옆 건물. at은 통로 건너편, floor는 통로 바닥, stair는 사이에 있는 옆 건물 계단 */ exits?: { at: Pt; to: [string, number]; floor: Pt[]; stair?: Pt[] }[] }
/** 건물 사이 실내 통로. pa, pb는 두 복도의 끝 */
export interface Join { id: string; a: string; b: string; pa: Pt; pb: Pt; status: Status; wheelchair: 'yes' | 'no' | 'unknown' }
export interface GNode { id: string; at: Pt; level: string }
export interface GEdge { id: string; a: string; b: string; kind: string; status: Status; wheelchair: 'yes' | 'no' | 'unknown'; len: number; shaft?: string; thru?: string }
export interface Graph { nodes: Map<string, GNode>; adj: Map<string, GEdge[]>; edges: GEdge[] }
export type Mode = 'walk' | 'fast' | 'wheel' | 'crutch' | 'nostairs'
export interface Leg { at: Pt; level: string; cum: number; kind: string; status: Status }
export interface Route { pts: Leg[]; length: number; seconds: number; wait: number; stairs: number; elevators: string[]; unknownAccess: number; demo: boolean; edges: string[]; /** 지나야 하는 방 */ thru: string[]; steps: Step[] }
export interface Step { type: 'straight' | 'left' | 'right' | 'enter' | 'exit' | 'elevator' | 'stair' | 'join' | 'arrive'; at: number; dist: number; floor?: number; name?: string }
export interface Here { at: Pt; level: string; method: 'manual' | 'gps' | 'qr' | 'photo' | 'sim' | 'start' | 'beacon'; acc: number | null; time: number; label: string }
export interface Place { id: string; name: L4; building?: string; floor?: number | null; kind: 'building' | 'room' | 'facility' | 'node'; kw: string; status: Status }
export interface Incidents { elevA: boolean; elevB: boolean; elevWait: number; crowd: boolean; closedEdges: string[]; ice: boolean; ramp: boolean; roomChange: boolean; queueUp: boolean }
