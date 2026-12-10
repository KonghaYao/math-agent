// Local wire fixture only. No native runtime and no inference.
import http from 'node:http'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'

export async function fixture(answer:(input:string,session:string)=>string|Promise<string>=x=>'answer '+x){
 const sessions=new Map<string,any>(),calls:string[]=[],errors:string[]=[]
 const fault={dropAck:false,dropCreate:false,wrongUser:false,badTurn:false,cancel:false,wrongContract:false,pending:0,commentary:false,commentaryAfter:false,noAnswer:false,doubleFinal:false,doubleOutput:false}
 const server=http.createServer(async(req,res)=>{
  try{
   assert.equal(req.headers.authorization,'Bearer fixture-placeholder')
   assert.equal(req.headers['x-peri-swarm-expect'],'1')
   assert.equal(req.headers['openai-beta'],'agents=v1')
   const url=new URL(req.url!,'http://localhost'),segments=url.pathname.split('/')
   assert.deepEqual(segments.slice(0,4),['','v1','agents','sessions'])
   const [, , , ,id,op,tid]=segments
   calls.push(req.method+' '+url.pathname)
   let text=''
   for await(const chunk of req)text+=chunk
   const b=text?JSON.parse(text):null
   function send(code:number,v:any){
    res.writeHead(code,{'content-type':'application/json','x-peri-swarm-contract':fault.wrongContract?'2':'1'})
    res.end(JSON.stringify(v))
   }
   const view=(s:any)=>({object:'agent.session',logicalId:s.id,id:s.id,rootSessionId:s.root,status:'idle',lastItemSeq:s.rows.length,agent:{id:'root',model:s.model,tools:[]},environment:{type:'none'},sandbox:null,vault_ids:[]})
   if(!id){
    assert.equal(req.method,'POST')
    assert.deepEqual(b,{logicalId:b.logicalId,agent:{model:b.agent.model,tools:[]},environment:{type:'none'}})
    const created=!sessions.has(b.logicalId)
    if(created)sessions.set(b.logicalId,{id:b.logicalId,model:b.agent.model,root:randomUUID(),rows:[],items:[],turns:new Map()})
    if(fault.dropCreate){fault.dropCreate=false;return res.destroy()}
    return send(created?201:200,{...view(sessions.get(b.logicalId)),created})
   }
   const s=sessions.get(id);assert(s)
   if(!op)return send(200,view(s))
   if(op==='events'){
    assert.equal(req.method,'POST')
    assert.equal(req.headers['idempotency-key'],b.inputId)
    const t='turn_input_'+b.inputId,existing=s.turns.has(t)
    if(!existing){
     const reply=await answer(b.text,id),u='itim_input_'+b.inputId,a='itim_'+randomUUID(),h='itim_'+randomUUID()
     const row=(itemId:string,kind:string,payload:any,item:any)=>{
      s.rows.push({id:itemId,itemId,seq:s.rows.length+1,kind,source:{agentId:'root',taskId:null},payload,truncated:false})
      s.items.push({id:itemId,turn_id:t,status:'completed',...item})
     }
     row(u,'message',{role:'user',text:b.text,inputId:b.inputId},{type:'message',role:'user',phase:null,content:[{type:'text',text:'fixture-ignored'},{type:'input_text',text:b.text}]})
     row(h,'thought',{complete:true,text:'fixture-private-thought'},{type:'reasoning',summary:[{type:'summary_text',text:'fixture-private-thought'}]})
     if(fault.commentary){
      row('itim_'+randomUUID(),'message',{role:'assistant',complete:true,text:'tool call'},{type:'message',role:'assistant',phase:'commentary',content:[{type:'reasoning',summary:[{type:'summary_text',text:'plan'}]},{type:'text',text:'calling'},{type:'tool_use',id:'tool_1',name:'read_text_file',input:{}},{type:'tool_use',id:'tool_2',name:'list_directory',input:{}}]})
      row('itim_'+randomUUID(),'message',{role:'assistant',complete:true,text:'commentary'},{type:'message',role:'assistant',phase:'commentary',content:[{type:'reasoning',summary:[{type:'summary_text',text:'fixture-reasoning'}]},{type:'text',text:'commentary'}]})
     }
     if(!fault.noAnswer)row(a,'message',{role:'assistant',complete:true,text:reply},{type:'message',role:'assistant',phase:'final_answer',content:[{type:'reasoning',summary:[{type:'summary_text',text:'fixture-reasoning'}]},{type:'output_text',text:reply},...(fault.doubleOutput?[{type:'output_text',text:'extra'}]:[])]})
     if(fault.commentaryAfter)row('itim_'+randomUUID(),'message',{role:'assistant',complete:true,text:'trailing commentary'},{type:'message',role:'assistant',phase:'commentary',content:[{type:'reasoning',summary:[{type:'summary_text',text:'fixture-reasoning'}]},{type:'text',text:'trailing commentary'}]})
     if(fault.doubleFinal)row('itim_'+randomUUID(),'message',{role:'assistant',complete:true,text:reply+' second'},{type:'message',role:'assistant',phase:'final_answer',content:[{type:'output_text',text:reply+' second'}]})
     s.turns.set(t,{id:t,object:'agent.session.turn',session_id:id,agent_id:'root',subagent_id:null,created_at:1,started_at:1,completed_at:2,error:null,usage:null,status:'completed'})
    }
    if(fault.dropAck){fault.dropAck=false;return res.destroy()}
    return send(202,{inputId:b.inputId,accepted:true,disposition:existing?'existing':'inserted',mode:'turn',lastItemSeq:s.rows.length})
   }
   if(op==='turns'&&!tid){
    const a=[...s.turns.values()],after=url.searchParams.get('after'),i=after?a.findIndex(t=>t.id===after)+1:0
    const data=a.slice(i,i+1),more=i+1<a.length
    return send(200,{object:'list',data,has_more:more,hasMore:more,nextCursor:data[0]?.id??null})
   }
   if(op==='turns'){
    const t=s.turns.get(tid);assert(t)
    if(fault.pending-->0)return send(404,{error:{message:'pending'}})
    return send(200,{...t,id:fault.badTurn?'wrong':tid,status:fault.cancel?'cancelled':'completed'})
   }
   assert.equal(op,'items')
   assert.equal(url.searchParams.get('order'),'asc')
   // Force pagination through all three native row kinds.
   const i=Number(url.searchParams.get('afterSeq')),more=i+1<s.rows.length
   const item=structuredClone(s.items[i]);assert(item)
   if(fault.wrongUser&&item.role==='user')item.content.find((b:any)=>b.type==='input_text').text='foreign'
   return send(200,{logicalId:id,object:'list',order:'asc',lastItemSeq:s.rows.length,items:[s.rows[i]],data:[item],hasMore:more,has_more:more,nextCursor:more?i+1:null})
  }catch(e){errors.push(String(e));res.writeHead(500);res.end()}
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const addr=server.address();assert(addr&&typeof addr==='object')
 return {sessions,calls,fault,url:'http://127.0.0.1:'+addr.port+'/v1',close(){server.close();server.closeAllConnections();assert.deepEqual(errors,[])}}
}
