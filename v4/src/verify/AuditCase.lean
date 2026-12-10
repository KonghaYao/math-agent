import Lean
import Submission

open Lean

private partial def bounds (n : Name) : Elab.Command.CommandElabM (Nat × Nat) := do
  if n.isAnonymous then return (0, 0)
  if let some rs ← findDeclarationRanges? n then
    return (rs.range.pos.line, rs.range.endPos.line)
  bounds n.getPrefix

-- Case-generic kernel audit. The controller substitutes __TARGET__ and
-- __RECEIPT__ from the public Problem.lean; it never reads a sealed target.
run_cmd do
  unless (← findModuleOf? `__TARGET__) == some `Problem do
    throwError "__TARGET__ must originate in Problem"
  unless (← findModuleOf? `solution) == some `Submission do
    throwError "solution must originate in Submission"
  let .defnInfo goal ← getConstInfo `__TARGET__ | throwError "__TARGET__ must be a definition"
  let .thmInfo proof ← getConstInfo `solution | throwError "solution must be a theorem"
  unless proof.levelParams.isEmpty && goal.levelParams.isEmpty do
    throwError "unexpected universe parameters"
  let env ← getEnv
  let .ok true := Kernel.isDefEq env {} goal.type (mkSort .zero) |
    throwError "__TARGET__ is not a proposition"
  let .ok true := Kernel.isDefEq env {} proof.type (mkConst `__TARGET__) |
    throwError "solution does not prove the frozen __TARGET__"
  let axioms ← collectAxioms `solution
  for ax in axioms do
    unless [`propext, `Classical.choice, `Quot.sound].contains ax do
      throwError "forbidden axiom {ax}"
  let mut todo := [`solution]
  let mut seen : NameSet := {}
  let mut graph : Array Json := #[]
  while !todo.isEmpty do
    let n := todo.head!
    todo := todo.tail!
    if seen.contains n then continue
    seen := seen.insert n
    let ci ← getConstInfo n
    let mut deps : Array String := #[]
    for d in ci.getUsedConstantsAsSet do
      if (← findModuleOf? d) == some `Submission then
        deps := deps.push d.toString
        todo := d :: todo
    let (first, last) ← bounds n
    graph := graph.push <| Json.mkObj [
      ("name", toJson n.toString), ("first", toJson first), ("last", toJson last),
      ("deps", toJson (deps.qsort (· < ·)))]
  let result := Json.mkObj [
    ("target", toJson "__RECEIPT__"), ("root", toJson "Submission/solution"),
    ("axioms", toJson (axioms.map Name.toString)), ("graph", toJson graph)]
  IO.FS.writeFile "audit.json" result.compress
