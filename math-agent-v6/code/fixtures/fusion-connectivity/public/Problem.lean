/- Reconstructed engineering fixture, distinct from the original frozen problem. -/

abbrev Vertex (n : Nat) := Fin n
abbrev Edge (n : Nat) := Vertex n × Vertex n

def Joins {n : Nat} (E : List (Edge n)) (x y : Vertex n) : Bool :=
  E.contains (x, y) || E.contains (y, x)

-- Starting with u, each round retains all reached vertices and adds their neighbors.
def Path {α : Type} [BEq α] (vertices : List α) (adj : α → α → Bool)
    (u v : α) : Bool :=
  let advance := fun (reached : List α) (_ : α) =>
    vertices.filter fun y => reached.contains y || reached.any (fun x => adj x y)
  (vertices.foldl advance [u]).contains v

-- Each undirected edge is stored once with its smaller endpoint first.
def Valid {n : Nat} (E : List (Edge n)) : Prop :=
  E.Nodup ∧ (∀ e ∈ E, e.1 < e.2) ∧
    ∀ u v : Vertex n, Path (List.finRange n) (Joins E) u v = true

def Choices {n : Nat} : List (Edge n) → List (List (Edge n) × List (Edge n))
  | [] => [([], [])]
  | e :: rest => (Choices rest).flatMap fun (A, B) =>
      [(A, B), (e :: A, B), (A, e :: B), (e :: A, e :: B)]

-- false denotes layer 0 and true denotes layer 1. T is a membership function.
def Linked {n : Nat} (A B : List (Edge n)) (T : Vertex n → Bool)
    (u v : Vertex n) (layer : Bool) : Bool :=
  let vertices := (List.finRange n).flatMap fun x => [(x, false), (x, true)]
  let adj := fun (x y : Vertex n × Bool) =>
    if x.2 == y.2 then Joins (if x.2 then B else A) x.1 y.1
    else x.1 == y.1 && T x.1
  Path vertices adj (u, false) (v, layer)

def Count {n : Nat} (E : List (Edge n)) (T : Vertex n → Bool)
    (u v : Vertex n) (layer : Bool) : Nat :=
  (Choices E).countP fun (A, B) => Linked A B T u v layer

def Claim : Prop :=
  ∀ (n : Nat) (E : List (Edge n)), Valid E →
    ∀ (T : Vertex n → Bool) (u v : Vertex n),
      Count E T u v true ≤ Count E T u v false

def Counterexample : Prop :=
  ∃ (n : Nat) (E : List (Edge n)) (T : Vertex n → Bool) (u v : Vertex n),
    Valid E ∧ Count E T u v false < Count E T u v true
