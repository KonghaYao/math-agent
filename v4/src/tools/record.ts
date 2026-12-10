import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const read=(p:string)=>fs.readFileSync(p,'utf8'),json=(p:string)=>JSON.parse(read(p)),fmt=(x:any)=>JSON.stringify(x,null,2)+'\n'
export const sha=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex'),hash=(p:string)=>sha(fs.readFileSync(p))
export const dirs=(p:string)=>fs.existsSync(p)?fs.readdirSync(p,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort():[]
export const write=(p:string,x:any)=>fs.writeFileSync(p,typeof x==='string'?x:fmt(x),{flag:'wx'})
export function files(p:string):string[]{const st=fs.lstatSync(p);assert(!st.isSymbolicLink());return st.isDirectory()?fs.readdirSync(p).sort().flatMap(x=>files(p+'/'+x)):[p]}
const file='events.jsonl'
export function history(){
 let prev='';const rows=[]
 for(const s of (fs.existsSync(file)?read(file):'').split('\n').filter(Boolean)){
  const r=JSON.parse(s);assert.equal(r.prior,sha(prev));prev=s+'\n'
  for(const [p,h] of Object.entries(r.files))assert.equal(hash(p),h,p)
  rows.push(r)
 }
 return rows
}
if(process.argv[1]===import.meta.filename){
 const [id,group,action,note,...paths]=process.argv.slice(2)
 const rows=history()
 if(id==='audit'){console.log(rows.length+' records verified');process.exit(0)}
 assert(id&&group&&action&&note);assert(!rows.some(x=>x.id===id&&x.action===action))
 const r={id,group,action,note,recorded:new Date().toISOString(),prior:sha(rows.length?JSON.stringify(rows.at(-1))+'\n':''),files:Object.fromEntries(paths.flatMap(files).map(p=>[p,hash(p)]))}
 fs.appendFileSync(file,JSON.stringify(r)+'\n',{flush:true})
}
