# Lean proof gate

The synchronous `gate(problem, source, targets, lean)` function in `gate.ts` takes two complete Lean source strings, an array of local theorem names, and the path to the Lean executable. It runs directly in Node 24 with no npm dependencies. Keep `Audit.lean` and `Main.lean` alongside `gate.ts`.

Run the independent regression suite from the project root with the pinned release.

```sh
LEAN_BIN="$PWD/lean-4.24.0-linux/bin/lean" node --test v6/kernel/gate.test.ts
```

The caller supplies a trusted, immutable problem module and a trusted toolchain. The checker verifies the Lean 4.24.0 release banner and commit `797c613eb9b6d4ec95db23e3e00af9ac6657f24b`. It creates a private directory below the writable current working directory, runs Lean inside it with a fresh environment and isolated `LEAN_PATH`, and removes it on return. It shares a 35-second execution budget across child processes and caps diagnostic text at 10 KiB. The process may reuse compiled bytes for its own fixed auditor and the identical trusted problem. It creates a fresh candidate environment on every call.

## Accepted files

The candidate must explicitly import only `Problem` once. Each top-level declaration starts on its own unindented line and must be a plain `theorem`, `def`, or `noncomputable def` with a simple name. Ordinary tactic blocks, including `classical`, are supported. Commands, attributes, options, escaped names, unsafe code, native evaluation, metaprogramming, and proof placeholders are restricted. The accepted language is deliberately narrower than general Lean.

The driver checks the import header before loading it. It parses each declaration with Lean's parser, validates the syntax tree and elaborates that same tree with asynchronous elaboration disabled. The candidate's environment starts from the problem module and Lean's implicit prelude. The auditor's own imports are separate.

| Request | Required result |
| --- | --- |
| `[]` | The complete candidate elaborates and passes the axiom policy. No specific declaration is required. |
| Named targets | Each name designates a theorem declared in the candidate. Imported theorems and local definitions cannot stand in for a target. |
| Targets containing `solution` | The problem already supplies `Claim`. The candidate has the exact declaration form `theorem solution : Claim := …` and its checked type is the constant `Claim`. |

## Evidence

Check `pass` before accepting any candidate. A success has status `pass`. Failure statuses distinguish policy, compilation, target, axiom, problem, toolchain, timeout and audit failures. `version` records the full release banner when available. Diagnostics can include warnings on success.

- `axioms` reports the targets' transitive axiom dependencies on success. Lean's `CollectAxioms` traverses both types and values in the checked kernel environment. The auditor extends this traversal to every submitted declaration and rejects any dependency outside `propext`, `Quot.sound`, and `Classical.choice`, even in unused submitted helpers. On axiom failure it reports the complete offending submission's union of axioms.
- `reachable` starts with the requested roots. `edges` records pairs of local declaration names. Each edge follows a constant in the checked value of its source, using `Lean.Expr.getUsedConstants`. The traversal stops at imported declarations and keeps locally generated auxiliaries, such as proof terms emitted by `omega`. A reference confined to a separate declaration signature cannot create an edge.
- `paths` contains a shortest local value path from a requested root to each reachable name. For several roots, a reachable root's own path has length zero.
- `usedArgs` records occurrences of outer lambda parameters, in binder order, for each reachable declaration with a value. After peeling the entire lambda telescope, the checker tests the corresponding de Bruijn indices in the remaining body. A mention confined to a later binder's domain does not count.

These are syntactic witnesses in checked terms. Lean can keep a redundant argument, a type annotation inside a value, or a redundant intermediate proof. A path or occurrence alone cannot establish mathematical necessity. A separate premise-removal experiment can test whether a submitted proof still elaborates after an argument is removed.

The gate enforces a proof-language policy. It relies on the supplied problem, installed Lean distribution and operating environment. Use operating-system isolation as well when processing adversarial inputs.
