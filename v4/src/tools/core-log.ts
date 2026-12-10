// Node 24. Source records are hand-curated. Never ingest a run or a chat automatically.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')
const kinds=['负责人明确','共同采纳','研究提议','助手执行选择','暂缓','否决']
export function compile(base=root){
 const dir=path.join(base,'docs','core-log')
 const read=(p:string)=>fs.readFileSync(path.join(dir,p),'utf8').trim()
 const seen=new Set<string>(),chapters:string[]=[],decisions:string[]=[]
 const entries:string[]=[],choices:string[]=[],changes:string[]=[]
 const paths=new Map<string,string>(),reverse=new Map<string,string[]>()
 const future=new Map<string,string>()
 for(const name of fs.readdirSync(path.join(dir,'decisions')))future.set(name.split('-')[0],'decisions/'+name)
 const table=(t:string,rows:string[])=>t+'\n|---|---|---|\n'+rows.join('\n')
 const link=(id:string)=>'['+id+']('+(paths.get(id)??future.get(id))+')'
 for(const group of ['entries','decisions']){
  const decision=group==='decisions',folder=path.join(dir,group)
  const names=fs.readdirSync(folder).sort()
  assert(names.length,'empty '+group)
  for(const [i,name] of names.entries()){
   assert((decision?/^D\d{3}-[a-z0-9-]+\.md$/:/^\d{3}-[a-z0-9-]+\.md$/).test(name),'only numbered Markdown records: '+name)
   const id=name.split('-')[0],p=group+'/'+name
   assert.equal(id,(decision?'D':'')+String(i+1).padStart(3,'0'),'duplicate or missing number')
   assert(fs.lstatSync(path.join(dir,p)).isFile())
   const src=read(p),lines=src.split('\n')
   assert(lines[0].startsWith('# '+id+' · '),p+' heading')
   const title=lines[0].slice(2)
   const [a,b,c,...extra]=lines[2].split(' · ')
   assert(extra.length<=(decision?0:1)&&a&&b,p+' metadata')
   let refs:string[]=[],relation=''
   if(decision){
    assert(kinds.includes(a)&&(/^(独立|关联 \d{3}(、\d{3})*)$/.test(b)),p+' decision scope')
    if(b!=='独立')refs=b.slice(3).split('、')
    if(c){assert(/^(确认|纠正|替代) D\d{3}(、D\d{3})*$/.test(c),p+' decision change');refs.push(...c.slice(3).split('、'))}
    relation=b+(c?' · '+c:'')
   }else{
    assert(['观察','纠正','决策','假设'].includes(b),p+' kind')
    if(id==='001')assert.equal(c,'起点')
    else{assert(/^(承接|纠正|替代) \d{3}(、\d{3})*$/.test(c),p+' relation');refs=c.slice(3).split('、')}
    if(extra.length){assert(/^关联 D\d{3}(、D\d{3})*$/.test(extra[0]),p+' cross reference');refs.push(...extra[0].slice(3).split('、'))}
    relation=c+(extra.length?' · '+extra[0]:'')
   }
   for(const ref of refs){
    assert(seen.has(ref)||(!decision&&future.has(ref)),p+' missing or forward reference '+ref)
    reverse.set(ref,[...(reverse.get(ref)||[]),id])
   }
   const sections=src.split(/^## /m).slice(1)
   assert.deepEqual(sections.map(s=>s.split('\n')[0]),decision?['对话转折','决定与理由','影响与复议','依据']:['原判断','关键证据','代际决定','未决问题','来源'],p)
   assert(sections.every(s=>s.includes('\n')&&s.slice(s.indexOf('\n')+1).trim()),p+' empty section')
   if(!decision)assert(sections[4].includes('- '),p+' missing source')
   assert(!/!\[|data:.*base64|^\x60\x60\x60(?:json|jsonl|log|csv|lean)\b/im.test(src),p+' move raw records to case archive')
   const portable=src.replace(/\[([^\]]+)\]\(([^)]+)\)/g,(full,label,url)=>{
    if(/^https:\/\//.test(url))return full
    const named=path.resolve(folder,url.split('#')[0])
    // Evidence moved to .archive/ stays checkable. The record keeps its original path.
    const rel=path.relative(base,named)
    const archived=rel.startsWith('research/')?path.join(base,'.archive',rel.slice('research/'.length)):path.join(base,'.archive',rel)
    const target=fs.existsSync(named)?named:archived
    const root=fs.realpathSync(base)
    assert(target.startsWith(root+path.sep)&&fs.statSync(target).isFile(),p+' invalid evidence link')
    return label+'（项目路径 `'+path.relative(base,named)+'`）'
   })
   const rel=relation.replace(/D?\d{3}/g,link)
   const row='| ['+title+']('+p+') | '+a+(decision?'':' · '+b)+' | '+rel+' |'
   if(decision){choices.push(row);decisions.push(portable)}else{entries.push(row);chapters.push(portable)}
   if((!decision&&b==='纠正')||/^(纠正|替代|确认)/.test(c||''))changes.push('- ['+title+']('+p+')，'+rel+'。具体作用范围见原文。')
   seen.add(id);paths.set(id,p)
  }
 }
 const current=read('CURRENT.md'),charter=read('CHARTER.md')
 const refs=[...reverse].map(([id,other])=>'- '+link(id)+' → '+other.map(link).join('、')).join('\n')
 const index=[current,'## 代际认识',table('| 编号与转折 | 阶段与性质 | 关系 |',entries),'## 共同决策',table('| 编号与主题 | 决定归属 | 关系 |',choices),'## 纠正与后续裁决',changes.join('\n')||'暂无。','## 反向索引 · 哪些记录引用了它',refs,'## 维护','阅读 [记录规范](CHARTER.md)，按 [代际模板](TEMPLATE.md) 或 [决策模板](DECISION-TEMPLATE.md) 追加。更新 CURRENT.md，再从项目根目录运行 `node v4/src/tools/core-log.ts build` 和 `node v4/src/tools/core-log.ts check`。本索引自动生成。'].join('\n\n')+'\n'
 const list=[...entries,...choices].map(s=>s.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1'))
 const book=[current,'## 阅读索引',table('| 条目 | 性质或归属 | 关系 |',list),'以下为单文件阅读版。来源路径相对于 Math Agents 项目根目录。原始记录留在项目档案。',charter,'# 第一部分 · 代际认识',...chapters,'# 第二部分 · 共同决策',...decisions].join('\n\n---\n\n')+'\n'
 const dialogue=['# Math Agents · 共同决策记录','以下只保留影响长期方向的对话转折和决定。负责人原话以引用显示，其他文字为整理与解释。首批 D001–D013 于 2026-12-08 回填，较早讨论按主题定位，原始日期未逐条核实。关联编号指向核心日志的代际记录，项目路径供追溯。',table('| 编号与主题 | 归属 | 关系 |',list.slice(entries.length)),...decisions].join('\n\n---\n\n')+'\n'
 return {index,book,dialogue,count:seen.size}
}
if(import.meta.main){
 const [cmd,out]=process.argv.slice(2),r=compile(),file=path.join(root,'docs','core-log','README.md')
 if(cmd==='build')fs.writeFileSync(file,r.index)
 else if(cmd==='check')assert.equal(fs.readFileSync(file,'utf8'),r.index,'rebuild index')
 else if(['export','decisions'].includes(cmd)&&out){assert.equal(fs.readFileSync(file,'utf8'),r.index);fs.writeFileSync(out,cmd==='export'?r.book:r.dialogue)}
 else throw Error('node v4/src/tools/core-log.ts build | check | export FILE | decisions FILE')
 console.log(r.count+' records · '+cmd+' OK')
}
