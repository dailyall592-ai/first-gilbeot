import type { Pt } from '../types'
/** 비콘 하나. at은 다른 도면과 같은 캠퍼스 로컬 미터. major = 건물 번호 x 100 + 층, minor = 층 안의 번호 */
export interface Beacon { id: string; major: number; minor: number; building: string; floor: number; level: string; type: 'entrance' | 'corridor' | 'stair' | 'elevator'; name: string; at: Pt }
/** 휴대폰이 한 번 들은 신호. 실제 앱도 이 모양으로 넘긴다 */
export interface Reading { uuid?: string; major: number; minor: number; rssi: number }
/** 신호만으로 계산한 위치. acc는 추정 오차(m) */
export interface Fix { at: Pt; level: string; acc: number; count: number; top: { b: Beacon; rssi: number; d: number }[] }
/** 신호를 만들 때만 쓰는 가상 보행자의 자리. z는 층(계단·승강기 안에서는 소수) */
export interface Walker { at: Pt; building: string; z: number }
export interface Locator { feed(r: Reading[]): Fix | null; reset(): void }
/** 스토어의 beacon 필드. null이면 비콘을 쓰지 않는 상태 */
export interface BeaconState { source: 'virtual' | 'device'; fix: Fix | null; reroutes: number; straying: boolean }

/* engine.ts가 내보내는 것 (순수 함수, 스토어를 모름)
   beacons: Beacon[]; UUID: string; beaconsOn(level): Beacon[]
   scan(w: Walker, rnd?: () => number): Reading[]
   createLocator(plans: FloorPlan[]): Locator
   progress(route: Route, fix: Fix, prevD: number): { d: number; off: number }   // d 경로 위 진행 거리, off 경로에서 벗어난 거리(m)
   runtime.ts가 내보내는 것 (스토어 연결)
   beaconApi: { start(): void; stop(): void; stray(): void; feed(r: Reading[]): void }  // window.moduroBeacon 으로도 연결
   스토어: S.beacon: BeaconState | null, Here.method에 'beacon' 추가 */
