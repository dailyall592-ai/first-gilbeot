import f from '../../data/facilities.json'
import type { L4 } from '../types'
export const facilitiesOf = (b: string) => f.filter(x => x.building === b).map(x => ({ ...x, name: x.name as unknown as L4 })).sort((a, c) => (a.floor ?? 99) - (c.floor ?? 99))
