import { request, Agent } from 'node:http'
import { gunzipSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const label = process.argv[2]
const ramp = label === 'ramp'
const control = /^control-(before|after)-[12]$/.test(label)
if (!ramp && !control && !['before', 'after', 'smoke'].includes(label)) throw Error('Unknown benchmark run')
const smoke = label === 'smoke'
const agents = Array.from({length:20}, () => new Agent({keepAlive:true,maxSockets:1}))
const users = []
function send(index,path,body) {
  return new Promise((resolve,reject)=>{
    const start = performance.now()
    const headers = { 'Accept-Encoding':'gzip', 'X-Requested-With':'Techpost' }
    if(body) headers['Content-Type']='application/json'
    else headers.Cookie=users[index]
    const req=request({hostname:'web',agent:agents[index],path:'/api/v1'+path,
      method:body?'POST':'GET',headers,signal:AbortSignal.timeout(5000)}, res=>{
      const chunks=[]
      res.on('data',chunk=>chunks.push(chunk))
      res.on('error',reject)
      res.on('end',()=>{
        const ms=performance.now()-start
        if(res.statusCode!==200)return reject(Error('HTTP '+res.statusCode))
        try{
          const bytes=Buffer.concat(chunks)
          const data=JSON.parse(res.headers['content-encoding']==='gzip'?gunzipSync(bytes):bytes)
          resolve({data,ms,bytes:bytes.length,cache:res.headers['x-summary-cache']||'none',
            cookie:res.headers['set-cookie']?.[0].split(';')[0]})
        } catch(e){reject(e)}
      })
    })
    req.on('error',reject)
    req.end(body?JSON.stringify(body):undefined)
  })
}

const routes={
  queue:['/requests?page=1&limit=25',d=>d.total===10000&&d.items.length===25&&d.items[0].id===10999],
  summary:['/summary',d=>d.total===10000&&d.working===2000&&d.closed===4000&&d.overdue===571],
  deep:['/requests?status=working&sort=due_at&page=50&limit=25',d=>d.total===2000&&d.items.length===25&&d.items.every(r=>r.status==='working')],
  history:['/requests/1005/events',d=>d.length===5&&d[4].next_status==='closed']
}
const mix=['queue','summary','deep','history','summary']
function stats(rows,elapsed){
  const good=rows.filter(r=>!r.error).sort((a,b)=>a.ms-b.ms)
  const percentile=p=>good.length?+good[Math.ceil(good.length*p)-1].ms.toFixed(2):null
  const states={}
  for(const r of rows){
    const key=r.error||r.cache
    states[key]=(states[key]||0)+1
  }
  return {n:rows.length,errors:rows.length-good.length,p50:percentile(.5),p95:percentile(.95),
    rps:+(rows.length*1000/elapsed).toFixed(2),
    bytes:good.length?Math.round(good.reduce((s,r)=>s+r.bytes,0)/good.length):null,states}
}
async function phase(name,seconds,clients=agents.length){
  const samples={}
  const start=performance.now()
  await Promise.all(agents.slice(0,clients).map(async(_,index)=>{
    let step=index
    do{
      const k=seconds?mix[step++%mix.length]:'summary'
      const [path,valid]=routes[k]
      const rows=samples[k]??=[]
      try{
        const {data,ms,bytes,cache}=await send(index,path)
        if(!valid(data))throw Error('wrong content')
        rows.push({ms,bytes,cache})
      }catch(e){rows.push({error:e.message==='wrong content'?'invalid':e.code||'http'})}
      if(seconds)await sleep(120)
    }while(performance.now()-start<seconds*1000)
  }))
  const elapsed=performance.now()-start
  const routesStats=Object.fromEntries(Object.entries(samples).map(([k,rows])=>[k,stats(rows,elapsed)]))
  const result={seconds:+(elapsed/1000).toFixed(3),routes:routesStats}
  console.log(name,JSON.stringify(result))
  return result
}
for(const [i] of agents.entries()){
  const auth=await send(i,'/session',{login:'bench'+(i+1),password:process.env.DEMO_PASSWORD})
  if(!auth.cookie)throw Error('Login failed')
  users.push(auth.cookie)
}
const result={}
const output='/results/'+label+'.json'
const phases = ramp ? [1,5,10,20].flatMap(n => [['warm'+n,5,n], ['clients'+n,20,n]]) : control ? [['preheat',10],['run1',30]] :
  [['cold',0],['warm',0],['preheat',smoke?2:60],['run1',smoke?3:300],['run2',300],['run3',300]]
for(const [name,seconds,clients] of phases){
  result[name]=await phase(name,seconds,clients)
  if(!smoke)writeFileSync(output,JSON.stringify(result,null,2)+'\n')
  if(Object.values(result[name].routes).some(r=>r.errors/r.n>=.01))throw Error('Check errors before continuing')
  if(smoke&&name==='run1')break
}
agents.forEach(a=>a.destroy())
