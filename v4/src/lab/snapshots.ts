import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {json,fmt,dirs} from '../tools/record.ts'
const edges=json('graph/v1.json')
function edge(id:string,goal:string,needs:string[],reason:string,prior?:string){
 const p='work/'+id+'/checks/',n=dirs(p).sort((a,b)=>+b-+a)[0]
 const source=n&&json(p+n+'/result.json').pass?p+n:undefined
 edges.push({id,goal,needs,author:id,reason,prior,source})
}
function snapshot(n:number){
 const file='graph/v'+n+'.json'
 fs.writeFileSync(file,fmt(edges))
 execFileSync(process.execPath,['../lab/graph.ts',file,'graph/state'+n+'.json'])
}
edge('combine','target',['obstruction'],'第一轮合成消去上界、标号和复合参数归约，只余一个普遍命题。','north1')
snapshot(2)
const goals=['Basic','Cycle','Inversion','Spins','label tower','Subdivision','Transport','word tower','Tests','impossible']
const refs=[[],[],[],[],[1,3,4],[1],[1],[1,6,7],[1,2,4],[1,2,4,9]]
for(let i=0;i<10;i++)edge('s'+(i+1),goals[i],refs[i].map(j=>goals[j-1]),'按共同接口组织。这里仅列团队内部依赖，完整类型见 interfaces.json。')
edge('m3','capacity package',[],'具名根打包了容量结果。总装直接使用其中的 capacity。')
edge('m4','phase',[],'相位构造。')
edge('m5','boundary package',[],'交替与二次边界。总装使用组件。')
edges.push({id:'plan',goal:'obstruction',needs:[...goals,"phase","capacity package","boundary package"],author:'architect',reason:'还须接入已交付的相位和容量结果并实际总装。此边仅为研究提案。'})
snapshot(3)
if(fs.existsSync('work/final/end.txt')){
 const p='work/final/checks/',n=dirs(p).sort((a,b)=>+b-+a)[0]
 if(json(p+n+'/result.json').pass)edge('final','target',[],'冻结原题通过。具体声明路径见 impact.json。','combine')
 snapshot(4)
}
