import Audit

unsafe def main (args : List String) : IO Unit := do
  Lean.enableInitializersExecution
  Gate.main args
