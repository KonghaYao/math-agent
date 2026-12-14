import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { save, sha } from './mini.ts'

// An operator-side mailbox, never a proxy to a paid provider. Only a real
// pending Mini input may open a slot. Seat workers see a single slot.
export function relay(out:string, box:string, model:string, timeoutMs=900000) {
  const pending=new Map<string,string>()
  mkdirSync(box,{recursive:true,mode:0o700})
  const log=(data:unknown)=>appendFileSync(path.join(box,'traffic.jsonl'),JSON.stringify({at:new Date().toISOString(),data})+'\n',{mode:0o600})
  return createServer(async (req,res)=>{
    let keep: ReturnType<typeof setInterval>|undefined
    try {
      if(req.url!=='/v1/chat/completions'||req.method!=='POST')throw Error('unsupported request')
      const chunks:Buffer[]=[]
      let size=0
      for await(const part of req) {
        if((size+=part.length)>8000000)throw Error('request too large')
        chunks.push(part)
      }
      const raw=Buffer.concat(chunks),v=JSON.parse(raw.toString('utf8'))
      const c=v.messages?.filter((m:any)=>m.role==='user').at(-1)?.content
      const text=Array.isArray(c)?c.map(a=>a.text??'').join(''):c
      const id=typeof text==='string'&&text.match(/"packet_id":"([0-9a-f-]{36})"/g)?.at(-1)?.split('"')[3]
      if(v.model!==model||!id)throw Error('background request')
      if(!pending.has(id)){
        const root=path.join(out,'native')
        for (const file of (await import('node:fs')).readdirSync(root,{recursive:true,encoding:'utf8'})){
          if(!/^[a-z0-9_-]+\/[1-9][0-9]*\/request\.json$/i.test(file))continue
          const b=JSON.parse(readFileSync(path.join(root,file),'utf8'))
          if(b.inputId===id && text.includes(b.input) && b.model===model &&
            !existsSync(path.resolve(root,path.dirname(file),'proof.json'))){
            const slot=path.join(box,path.dirname(file))
            pending.set(id,slot)
            if(!existsSync(path.join(slot,'request.json')))save(path.join(slot,'request.json'),JSON.parse(b.input))
            else if(JSON.stringify(JSON.parse(readFileSync(path.join(slot,'request.json'),'utf8')))!==b.input)throw Error('stale mailbox')
            break
          }
        }
      }
      const slot=pending.get(id)
      if(!slot)throw Error('unbound input')
      const reply=path.join(slot,'reply.json')
      log({type:'bound',id,slot:path.relative(box,slot),sha:sha(raw)})
      if(v.stream){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'})
        res.write(': waiting\n\n')
        keep=setInterval(()=>res.write(': waiting\n\n'),5000)
      }
      const end=Date.now()+timeoutMs
      while(!existsSync(reply)&&Date.now()<end&&!res.destroyed)await delay(150)
      if(res.destroyed)return
      const obj=JSON.parse(readFileSync(reply,'utf8'))
      if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('reply must be an object')
      const content=JSON.stringify(obj)
      const common={id:'chatcmpl-'+randomUUID(),model,created:Math.floor(Date.now()/1000)}
      log({type:'sent',id,sha:sha(content)})
      if(v.stream) {
        const frame=(delta:unknown,finish_reason:string|null)=>res.write('data: '+JSON.stringify({...common,
          object:'chat.completion.chunk',choices:[{index:0,delta,finish_reason}]})+'\n\n')
        frame({role:'assistant',content},null);frame({},'stop');res.end('data: [DONE]\n\n')
      } else {
        res.writeHead(200,{'Content-Type':'application/json'})
        res.end(JSON.stringify({...common,object:'chat.completion',choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}]}))
      }
      pending.delete(id)
    } catch {
      log({type:'rejected'})
      if(!res.headersSent)res.writeHead(400,{'Content-Type':'application/json'})
      res.end('{"error":{"message":"no active local input"}}')
    } finally {clearInterval(keep)}
  })
}
