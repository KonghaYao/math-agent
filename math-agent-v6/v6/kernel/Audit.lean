import Lean.Elab.Frontend
import Lean.Util.CollectAxioms

/- This is a trusted driver. Candidate.lean is parsed and checked in a separate
   environment whose only explicit import is Problem. No candidate text is
   interpolated into this module. -/
open Lean
namespace Gate

def fail (kind msg : String) : IO Unit := do
  IO.FS.writeFile "Result.json" <| Json.compress <| Json.mkObj [
    ("status", toJson kind), ("diagnostic", toJson msg)]

def diagnostics (msgs : MessageLog) : IO String := do
  let mut out := ""
  let errorsOnly := msgs.hasErrors
  for msg in msgs.toList do
    if errorsOnly && msg.severity != .error then continue
    if out.utf8ByteSize > 10240 then break
    out := out ++ (← msg.toString) ++ "\n"
  return out

def forbidden : List String := [
  "sorry", "sorryAx", "admit", "admitGoal", "axiom", "unsafe", "partial",
  "native_decide", "native", "ofReduceBool", "ofReduceNat", "reduceBool", "reduceNat",
  "bv_decide", "bv_decide?", "bv_check", "bv_normalize", "external",
  "run_tac", "run_cmd", "run_elab", "run_meta", "by_elab", "elab", "meta",
  "macro", "syntax", "elab_rules", "macro_rules", "initialize", "builtin_initialize",
  "notation", "set_option", "attribute", "@[", "open", "namespace", "import",
  "deriving", "private", "protected", "nonrec", "implemented_by", "extern",
  "IO", "BaseIO", "EIO", "Lean", "System", "unsafeCast", "unsafeIO",
  "eval", "evalTactic", "evalExpr", "dbg_trace", "dbg_sleep", "panic!",
  "trace", "trace_state", "sleep", "_root_", "_private"
]

partial def checkTree (s : Syntax) : Except String Unit := do
  if s.isMissing then throw "Missing syntax"
  if s.isIdent || s.isAtom then
    let t := if s.isIdent then s.getId.toString else s.getAtomVal
    if (t.splitOn ".").any (forbidden.contains ·) ||
        t.contains '`' || t.contains '«' || t.contains '»' ||
        t.contains '"' || (t.contains '$' && t != "$") || (t.endsWith "%" && t != "%") ||
        (t.startsWith "#" && t != "#[") then
      throw s!"Forbidden syntax: {t}"
  else
    for child in s.getArgs do checkTree child

def checkCommand (cmd : Syntax) (finalCheck : Bool) : Except String Name := do
  unless cmd.isOfKind `Lean.Parser.Command.declaration do
    throw s!"Only def and theorem declarations are allowed (got {cmd.getKind})"
  let mods := cmd[0]
  let decl := cmd[1]
  let isThm := decl.isOfKind `Lean.Parser.Command.theorem
  unless isThm || decl.isOfKind `Lean.Parser.Command.definition do
    throw s!"Unsupported declaration {decl.getKind}"
  for i in [:mods.getNumArgs] do
    unless mods[i].isNone ||
        (i == 4 && !isThm && mods[i][0].isOfKind `Lean.Parser.Command.noncomputable) do
      throw "Modifiers are restricted to noncomputable def"
  let id := decl[1][0]
  let name := id.getId
  unless id.isIdent && name.isAtomic && !name.toString.startsWith "_" &&
      decl[1][1].isNone && !name.hasMacroScopes do
    throw "Expected a simple declaration name"
  if finalCheck && name == `solution then
    unless isThm && decl[2][0].getNumArgs == 0 && decl[2][1][1].isIdent &&
        decl[2][1][1].getId == `Claim && decl[3].isOfKind `Lean.Parser.Command.declValSimple do
      throw "Expected theorem solution : Claim := ..."
  checkTree cmd
  return name

-- Peel the entire outer lambda telescope before testing de Bruijn indices.
-- A later binder's domain cannot, on its own, mark an earlier argument used.
partial def argUse (e : Expr) (arity : Nat := 0) : Array Bool :=
  match e.consumeMData with
  | .lam _ _ body _ => argUse body (arity + 1)
  | body => (Array.range arity).map fun i => body.hasLooseBVar (arity - i - 1)

-- Complete axiom closure (including types) via the same kernel traversal
-- that powers Lean.collectAxioms, sharing the visited set across roots.
def collect (env : Environment) (roots : Array Name) (state : CollectAxioms.State := {}) :
    CollectAxioms.State :=
  let walk : CollectAxioms.M Unit := roots.forM CollectAxioms.collect
  ((walk.run env).run state).2

def main (args : List String) : IO Unit := do
  let roots := args.toArray.map Name.mkSimple
  let source ← IO.FS.readFile "Candidate.lean"
  let input := Parser.mkInputContext source "Candidate.lean"
  let (header, state, msgs) ← Parser.parseHeader input
  if msgs.hasErrors then return ← fail "policy" (← diagnostics msgs)
  let imps := header.raw[2]
  unless header.raw[0].isNone && header.raw[1].isNone && imps.getNumArgs == 1 &&
      imps[0][0].isNone && imps[0][1].isNone && imps[0][3].isNone &&
      imps[0][4].isIdent && imps[0][4].getId == `Problem && imps[0][5].isNone do
    return ← fail "policy" "Exactly one import Problem is required"
  let opts := Elab.async.set {} false
  let (base, msgs) ← Elab.processHeader header opts msgs input (mainModule := `Candidate) (leakEnv := true)
  if msgs.hasErrors then return ← fail "compile" (← diagnostics msgs)
  if roots.contains `solution && !base.contains `Claim then
    return ← fail "target" "Problem must supply Claim"
  let mut state := state
  let mut names := #[]
  let mut cs := Elab.Command.mkState base msgs opts
  repeat
    let (cmd, next, errors) := Parser.parseCommand input {env := cs.env, options := opts} state {}
    if errors.hasErrors then return ← fail "compile" (← diagnostics errors)
    if cmd.isOfKind `Lean.Parser.Command.eoi then break
    if (input.fileMap.toPosition (cmd.getPos?.getD 0)).column != 0 then
      return ← fail "policy" "Start each declaration on a new, unindented line"
    match checkCommand cmd (roots.contains `solution) with
    | .error why => return ← fail "policy" why
    | .ok n => names := names.push n
    -- Elaborate exactly the validated syntax, with no second parse.
    let fs : Elab.Frontend.State := { commandState := cs, parserState := next, cmdPos := state.pos }
    let (_, fs) ← ((Elab.Frontend.elabCommandAtFrontend cmd).run {inputCtx := input}).run fs
    cs := fs.commandState
    if cs.messages.hasErrors then return ← fail "compile" (← diagnostics cs.messages)
    state := next
  let env := cs.env
  let kernel := env.checked.get
  for n in roots do
    unless names.contains n do return ← fail "target" s!"Missing local theorem {n}"
    let some (.thmInfo info) := kernel.find? n
      | return ← fail "target" s!"Expected theorem {n}"
    if n == `solution && (info.type != mkConst `Claim || !info.levelParams.isEmpty) then
      return ← fail "target" "Expected the exact kernel type Claim"
  let targetAudit := collect env roots
  let targetAxioms := targetAudit.axioms
  let allAxioms := (collect env names targetAudit).axioms
  let invalid := allAxioms.filter fun n => ![`propext, `Quot.sound, `Classical.choice].contains n
  -- Only VALUE edges count as witnesses. Imported constants cannot refer
  -- back into this fresh module. Preserve local compiler-generated helpers.
  let mut reachable := roots
  let mut edges : Array (String × String) := #[]
  let mut usedArgs := []
  let mut i := 0
  while i < reachable.size do
    let n := reachable[i]!
    i := i + 1
    let some info := kernel.find? n | return ← fail "audit" s!"Missing kernel declaration {n}"
    let some v := info.value? (allowOpaque := true) | continue
    usedArgs := (n.toString, toJson (argUse v)) :: usedArgs
    for dep in v.getUsedConstants do
      if (env.getModuleIdxFor? dep).isNone && (kernel.find? dep).isSome then
        edges := edges.push (n.toString, dep.toString)
        unless reachable.contains dep do reachable := reachable.push dep
  let status := if invalid.isEmpty then "pass" else "axiom"
  let diag ← if invalid.isEmpty then diagnostics cs.messages else pure s!"Forbidden axioms: {invalid}"
  IO.FS.writeFile "Result.json" <| Json.compress <| Json.mkObj [
    ("status", toJson status), ("diagnostic", toJson diag),
    ("axioms", toJson ((if invalid.isEmpty then targetAxioms else allAxioms).map Name.toString)),
    ("reachable", toJson (reachable.map Name.toString)), ("edges", toJson edges),
    ("usedArgs", Json.mkObj usedArgs)]

end Gate
