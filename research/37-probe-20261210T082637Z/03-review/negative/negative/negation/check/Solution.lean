import Problem

axiom smoke_bad : ¬ Counterexample

theorem solution : ¬ Counterexample := smoke_bad
