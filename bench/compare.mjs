import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (file) => JSON.parse(readFileSync(new URL('./results/' + file + '.json', import.meta.url)))
const median = (a) => [...a].sort((a,b) => a-b)[1]
const sum = (a) => a.reduce((x,y) => x+y,0)
const before=read('before')
const after=read('after')
const runs=['run1','run2','run3']
const paths=['queue','deep','history','summary']
const stats=(data,key)=>runs.map(run=>data[run].routes[key])
const values=(data,key,metric)=>stats(data,key).map(s=>s[metric])

for (const data of [before, after]) {
  const name=data===before?'before':'after'
  assert.equal(data.cold.routes.summary.n,20)
  assert.equal(data.warm.routes.summary.n,20)
  assert.ok(data.preheat.seconds>=60)
  for(const window of runs) {
    const {seconds,routes}=data[window]
    assert.ok(seconds>=300)
    const n=sum(Object.values(routes).map(s=>s.n))
    const errors=sum(Object.values(routes).map(s=>s.errors))
    console.log(name,window,n,'requests,',errors,'errors,',(n/seconds).toFixed(2),'rps')
    for (const route of paths) {
      const row=routes[route]
      assert.ok(row.n>0 && row.p95!==null)
      if (row.p95>500 || row.errors/row.n>=.01) console.warn('Threshold exceeded', name,window,route)
    }
  }
}

console.log('| Маршрут | p95 до | p95 после | Медианы, мс | Изменение p95 | p50 до → после | Байт до → после |')
console.log('|---|---|---|---|---|---|---|')
for (const route of paths) {
  const old=values(before,route,'p95')
  const next=values(after,route,'p95')
  const a=median(old), b=median(next)
  const pair=(metric)=>[before,after].map(d=>median(values(d,route,metric))).join(' → ')
  console.log('|',route,'|',old.join(' / '),'|',next.join(' / '),'|',a,'→',b,'|',((b/a-1)*100).toFixed(1)+'%','|',pair('p50'),'|',pair('bytes'),'|')
}
const summaries=stats(after,'summary')
const hits=sum(summaries.map(s=>s.states.HIT??0))
const misses=sum(summaries.map(s=>s.states.MISS??0))
const total=sum(summaries.map(s=>s.n))
console.log('Summary', {hits,misses,total,share:(100*hits/total).toFixed(2)+'%'})
assert.equal(after.cold.routes.summary.states.MISS,20)
assert.equal(after.warm.routes.summary.states.HIT,20)
assert.ok(hits>0)
