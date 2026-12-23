import type { Pt } from '../types'
import { goalNodes, tasks, type World } from '../services/data'
import { findRoute, type Opt } from '../navigation/graph'
/** 시간에 따라 달라지는 가상 대기열: 점심 직전·직후가 붐비고 오후로 갈수록 준다. */
export function queueAt(id: string, min: number, up = false) {
  const w = tasks[id].wait ?? 0, k = min < 600 ? .6 : min < 690 ? 1 : min < 780 ? 1.4 : min < 840 ? 1.1 : min < 930 ? .7 : .4
  return Math.round(w * k * (up && id === 'idcard' ? 2 : 1))
}
export interface Stop { id: string; arrive: number; travel: number; wait: number; done: number }
export interface Plan { order: string[]; stops: Stop[]; end: number; late: boolean }
export function optimize(ids: string[], start: number, from: { at: Pt; level: string }, w: World, o: Opt, deadline?: number, queueUp = false) {
  const memo = new Map<string, number>(), ent = (id: string) => { const n = w.graph.nodes.get(goalNodes(w, 'f:' + tasks[id].place).nodes[0])!; return { at: n.at, level: n.level } }
  const travel = (a: string, b: string) => { const k = a + '>' + b; if (!memo.has(k)) memo.set(k, (findRoute(w.graph, a === '' ? from : ent(a), goalNodes(w, 'f:' + tasks[b].place).nodes, o)?.seconds ?? 1e6) / 60); return memo.get(k)! }
  const run = (order: string[]): Plan => { let t = start, p = ''; const stops = order.map(id => { const tr = travel(p, id), arrive = Math.max(t + tr, tasks[id].open ?? 0), wait = queueAt(id, arrive, queueUp); t = arrive + wait + (tasks[id].serve ?? 0); p = id; return { id, arrive, travel: tr, wait, done: t } }); return { order, stops, end: t, late: !!deadline && t > deadline } }
  const ok = (order: string[]) => order.every((id, i) => !tasks[id].after || !order.includes(tasks[id].after!) || order.indexOf(tasks[id].after!) < i)
  const perms = (a: string[]): string[][] => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]))
  const base = run(ids), rank = (p: Plan) => p.end - p.order.reduce((s, id, i) => s + (tasks[id].prio ?? 1) * (p.order.length - i) * .01, 0)
  const best = perms(ids).filter(ok).map(run).sort((a, b) => rank(a) - rank(b))[0] ?? base
  return { base, best, saved: Math.round(base.end - best.end) }
}
