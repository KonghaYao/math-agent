// A queue file may outlive its server. Only a completed send can be reconciled
// after a supervisor restart. Missing native completion still blocks acceptance.
export function requireCurrentWire(id:string,prior:ReadonlySet<string>,sent:boolean){
 if(prior.has(id)&&!sent)throw Error('prior relay lifetime, no send receipt: quarantine and reconcile explicitly')
}
