import Lean
import Submission

open Lean

private partial def bounds (n : Name) : Elab.Command.CommandElabM (Nat × Nat) := do
  if n.isAnonymous then return (0, 0)
  if let some rs ← findDeclarationRanges? n then
    return (rs.range.pos.line, rs.range.endPos.line)
  bounds n.getPrefix

private def sameType (env : Environment) (a b : Expr) : Bool :=
  match Kernel.isDefEq env {} a b with
  | .ok true => true
  | _ => false

-- Decision audit: the public Problem declares two propositions, Claim and
-- Counterexample. A submission proves exactly one of them; the controller
-- substitutes the four placeholders from the public identifiers. Logical
-- equivalents (Claim ∨ Counterexample, ¬ Counterexample) are not accepted:
-- Kernel.isDefEq is definitional equality, not propositional equivalence.
run_cmd do
  unless (← findModuleOf? `__CLAIM__) == some `Problem do
    throwError "__CLAIM__ must originate in Problem"
  unless (← findModuleOf? `__COUNTEREXAMPLE__) == some `Problem do
    throwError "__COUNTEREXAMPLE__ must originate in Problem"
  unless (← findModuleOf? `solution) == some `Submission do
    throwError "solution must originate in Submission"
  let .defnInfo claim ← getConstInfo `__CLAIM__ | throwError "__CLAIM__ must be a definition"
  let .defnInfo counter ← getConstInfo `__COUNTEREXAMPLE__ | throwError "__COUNTEREXAMPLE__ must be a definition"
  let .thmInfo proof ← getConstInfo `solution | throwError "solution must be a theorem"
  unless proof.levelParams.isEmpty && claim.levelParams.isEmpty && counter.levelParams.isEmpty do
    throwError "unexpected universe parameters"
  let env ← getEnv
  let .ok true := Kernel.isDefEq env {} claim.type (mkSort .zero) |
    throwError "__CLAIM__ is not a proposition"
  let .ok true := Kernel.isDefEq env {} counter.type (mkSort .zero) |
    throwError "__COUNTEREXAMPLE__ is not a proposition"
  let isClaim := sameType env proof.type (mkConst `__CLAIM__)
  let isCounter := sameType env proof.type (mkConst `__COUNTEREXAMPLE__)
  if isClaim && isCounter then
    throwError "ambiguous decision type: solution proves both Claim and Counterexample"
  if !isClaim && !isCounter then
    throwError "solution must prove exactly Claim or Counterexample"
  let branch := if isClaim then "claim" else "counterexample"
  let target := if isClaim then "__CLAIM_RECEIPT__" else "__COUNTEREXAMPLE_RECEIPT__"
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
    ("target", toJson target), ("branch", toJson branch), ("root", toJson "Submission/solution"),
    ("axioms", toJson (axioms.map Name.toString)), ("graph", toJson graph)]
  IO.FS.writeFile "audit.json" result.compress
