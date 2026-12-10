import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {compile} from '../../src/tools/core-log.ts'
const root=path.resolve(import.meta.dirname,'../../..')
test('repository index is current, both histories appear in the reading copy',()=>{
 const r=compile(root)
 assert.equal(fs.readFileSync(root+'/docs/core-log/README.md','utf8'),r.index)
 assert.match(r.book,/D011 · 把共同决策/)
 assert.match(r.book,/纠正把未选作交付/)
 assert(!r.book.includes('](../../'))
})
function fixture(t:any){
 const d=fs.mkdtempSync(root+'/scratch-log-')
 t.after(()=>fs.rmSync(d,{recursive:true,force:true}))
 const put=(p:string,v:string)=>{const f=d+'/docs/core-log/'+p;fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,v)}
 put('CURRENT.md','current');put('CHARTER.md','charter')
 put('entries/001-test.md','# 001 · a\n\nv · 观察 · 起点\n## 原判断\na\n## 关键证据\nb\n## 代际决定\nc\n## 未决问题\nd\n## 来源\n- [ref](../CURRENT.md)')
 const decision=(id:string,meta:string)=>'# '+id+' · b\n\n'+meta+'\n## 对话转折\na\n## 决定与理由\nb\n## 影响与复议\nc\n## 依据\nd'
 put('decisions/D001-test.md',decision('D001','研究提议 · 关联 001'))
 return {d,put,decision}
}
test('later confirmation preserves old proposal and creates a reverse link',t=>{
 const {d,put,decision}=fixture(t)
 put('decisions/D002-new.md',decision('D002','共同采纳 · 独立 · 确认 D001'))
 const s=compile(d).index
 assert.match(s,/研究提议/);assert.match(s,/D001-test.md\) → \[D002\]/)
})
test('unknown references and unrecognized attribution fail',t=>{
 const {d,put,decision}=fixture(t)
 for(const m of ['决策 · 关联 001','负责人明确 · 关联 008','暂缓 · 独立 · 替代 D003']){
  put('decisions/D002-test.md',decision('D002',m));assert.throws(()=>compile(d))
 }
})
test('reject broken evidence, missing sections, mixed-in raw files and repeated IDs',t=>{
 const {d,put,decision}=fixture(t),p='decisions/D002-test.md',v=decision('D002','暂缓 · 独立')
 for(const bad of [v+'\n[missing](missing.md)',v.replace('## 依据','## 缺失'),v+'\n```jsonl\ndata']){
  put(p,bad);assert.throws(()=>compile(d))
 }
 put(p,v);put('entries/raw.jsonl','raw');assert.throws(()=>compile(d))
 fs.unlinkSync(d+'/docs/core-log/entries/raw.jsonl')
 put('decisions/D002-other.md',v);assert.throws(()=>compile(d))
})
test('later generation can cite an existing independent decision, but not invent one',t=>{
 const {d,put,decision}=fixture(t)
 put('decisions/D001-test.md',decision('D001','研究提议 · 独立'))
 const v='# 002 · change\n\nv · 决策 · 承接 001 · 关联 D001\n## 原判断\na\n## 关键证据\nb\n## 代际决定\nc\n## 未决问题\nd\n## 来源\n- [ref](../CURRENT.md)'
 put('entries/002-change.md',v)
 assert.match(compile(d).index,/D001-test.md\) → \[002\]/)
 put('entries/002-change.md',v.replace('D001','D999'))
 assert.throws(()=>compile(d))
})
