export interface Grid { nx: number; ny: number; x0: number; y0: number; dx: number; dy: number }
export type Height = (x: number, y: number) => number | null
export interface Prof { length: number; pts: { d: number; h: number; at: [number, number] }[] }
export function unpack(b64: string): Float32Array
export function sampler(g: Grid, h: ArrayLike<number>): Height
export function profile(pts: [number, number][], H: Height, step?: number, sigma?: number): Prof | null
