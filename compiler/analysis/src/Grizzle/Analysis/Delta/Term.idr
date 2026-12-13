||| The vocabulary of the delta calculus: a write program's effects, the polarity of a delta, the telescoped terms,
||| the rules of non-linear positions, and the delta of a definition in one program.
module Grizzle.Analysis.Delta.Term

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Delta.Shape

%default total

------------------------------------------------------------------------------------------------------------------------
-- Write effects and polarity
------------------------------------------------------------------------------------------------------------------------

||| What a write program does to one relation.
public export
data WriteEffect : Type where
  Inserts : WriteEffect
  Deletes : WriteEffect
  ||| An update setting these columns (captured by `RETURNING OLD, NEW`), and every computed attribute the database
  ||| recomputes from them: a reader of a computed attribute changes with the columns it is computed from.
  Updates : (cols : NonEmpty Col) -> WriteEffect

||| A program's effects, by relation; a relation the map does not hold is unchanged. Stored derived relations
||| maintained earlier in the same write function are given as their deltas' polarity (`effectOfPolarity`).
public export
record Effects where
  constructor MkEffects
  byRelation : TotalMap QualName (List WriteEffect)

||| Which signs a delta's rows may carry.
public export
data Polarity : Type where
  Unchanged : Polarity
  ||| Only Δ⁺ rows.
  Inserted : Polarity
  ||| Only Δ⁻ rows.
  Deleted : Polarity
  Both : Polarity

export
Eq Polarity where
  Unchanged == Unchanged = True
  Inserted == Inserted = True
  Deleted == Deleted = True
  Both == Both = True
  _ == _ = False

||| The polarity of a sum of two deltas.
export
plusPolarity : Polarity -> Polarity -> Polarity
plusPolarity Unchanged p = p
plusPolarity p Unchanged = p
plusPolarity Inserted Inserted = Inserted
plusPolarity Deleted Deleted = Deleted
plusPolarity _ _ = Both

||| A term's sign.
public export
data Sign : Type where
  Plus : Sign
  Minus : Sign

export
Eq Sign where
  Plus == Plus = True
  Minus == Minus = True
  _ == _ = False

export
negateSign : Sign -> Sign
negateSign Plus = Minus
negateSign Minus = Plus

export
signed : Sign -> Polarity -> Polarity
signed Plus p = p
signed Minus Inserted = Deleted
signed Minus Deleted = Inserted
signed Minus p = p

export
mayInsert : Polarity -> Bool
mayInsert Inserted = True
mayInsert Both = True
mayInsert _ = False

export
mayDelete : Polarity -> Bool
mayDelete Deleted = True
mayDelete Both = True
mayDelete _ = False

||| The effects a stored derived relation's maintenance has on the relations reading it.
export
effectOfPolarity : Polarity -> List WriteEffect
effectOfPolarity Unchanged = []
effectOfPolarity Inserted = [Inserts]
effectOfPolarity Deleted = [Deletes]
effectOfPolarity Both = [Inserts, Deletes]

anyRead : List Col -> List Col -> Bool
anyRead [] _ = False
anyRead (c :: cs) reads = if elem c reads then True else anyRead cs reads

effectPolarity : List Col -> WriteEffect -> Polarity
effectPolarity _ Inserts = Inserted
effectPolarity _ Deletes = Deleted
effectPolarity reads (Updates cs) = if anyRead (neToList cs) reads then Both else Unchanged

effectsPolarity : List Col -> List WriteEffect -> Polarity
effectsPolarity _ [] = Unchanged
effectsPolarity reads (e :: es) = plusPolarity (effectPolarity reads e) (effectsPolarity reads es)

||| A leaf's polarity under a program's effects: an update of columns the leaf neither reads nor fixes by a selection
||| leaves it unchanged (an update of a fixed column moves rows in or out of it).
export
leafPolarity : Effects -> Source -> List Col -> List Col -> Polarity
leafPolarity _ Constant _ _ = Unchanged
leafPolarity effects (Table rel _) reads fixed =
  effectsPolarity (fixed ++ reads) (lookupOr [] (lookupMap rel effects.byRelation))

------------------------------------------------------------------------------------------------------------------------
-- Terms, rules and the delta
------------------------------------------------------------------------------------------------------------------------

||| An edit a term makes to its block on the path from the root to its changed position.
public export
data Edit : Type where
  ||| A union keeps only the arm (0-based) holding the changed position: Δ(A + B) = ΔA + ΔB.
  KeepArm : (union : NodeId) -> (arm : Nat) -> Edit
  ||| An antijoin whose right side changed reads as a semijoin on it, with the term's sign negated:
  ||| Δ_B (A ▷ B) = −(Aᵒˡᵈ ⋉ ΔB).
  AntiAsSemi : (anti : NodeId) -> Edit

||| One telescoped term of a block: the block with its changed position `at` read at its delta, the changed positions
||| in `old` read at their old state, and every other position at its new state (an unchanged position's old and new
||| states are one, so it is always read new).
public export
record DeltaTerm where
  constructor MkDeltaTerm
  at : NodeId
  sign : Sign
  old : List NodeId
  edits : List Edit

||| How a distinct's output delta is read off its input's.
public export
data DistinctRule : Type where
  ||| For each row of the input's delta, its presence before and after by an index probe of the input.
  ByProbe : DistinctRule
  ||| At a stored relation's output: the row's multiplicity, updated by the input's weights.
  ByMultiplicity : DistinctRule

||| How an aggregate's value follows its input's delta.
public export
data CarrierRule : Type where
  ||| A group (count, an exact sum, a mean of exact values as sum and count): add the delta's weights.
  GroupLinear : CarrierRule
  ||| An inexact sum or mean (float, unrefined numeric) on input that may lose rows: subtraction does not undo an
  ||| addition, so the affected group's value is computed again from its input, sought by the group.
  RecomputeGroupValue : CarrierRule
  ||| Least or greatest on inserted-only input, a monoid: combine forward.
  MonoidForward : CarrierRule
  ||| Least or greatest with deletions: where the current extremum leaves, seek the group's next by an ordered index.
  ReseekExtremum : CarrierRule

||| The rule of one non-linear position.
public export
data NodeRule : Type where
  DistinctBy : (node : NodeId) -> DistinctRule -> NodeRule
  ||| An aggregate, the polarity of its input's delta in this program, and each carrier's rule. Whether its stored
  ||| groups carry their row count is the stored relation's representation (`GroupCount`), decided over every program.
  AggregateBy : (node : NodeId) -> (input : Polarity) -> List CarrierRule -> NodeRule
  ||| Top-k: recompute each affected group by an ordered seek of the input.
  RecomputeGroups : (node : NodeId) -> NodeRule
  ||| μ with inserted-only input: semi-naive evaluation seeded by the delta. In its input block's terms a self-use
  ||| read old is the rows before the current iteration's delta, read new the rows with it, at its delta that delta.
  SemiNaive : (node : NodeId) -> NodeRule
  ||| A binding's use: the binding's delta.
  SharedDelta : (use : NodeId) -> (binding : NodeId) -> NodeRule

||| Why a definition has no incremental form in a program.
public export
data Gap : Type where
  ||| A recursion whose input may lose rows.
  RecursionLosesRows : (node : NodeId) -> Gap
  ||| A recursion whose body reads itself more than once: PostgreSQL's WITH RECURSIVE takes one recursive reference.
  RecursionNotLinear : (node : NodeId) -> Gap

||| Whose block a list of terms is: the definition's root, or a non-linear position's input.
public export
data BlockOwner : Type where
  RootBlock : BlockOwner
  InputOf : (node : NodeId) -> BlockOwner

public export
record DeltaBlock where
  constructor MkDeltaBlock
  owner : BlockOwner
  terms : NonEmpty DeltaTerm

||| How a stored relation's rows carry their weights.
public export
data MultiplicityRep : Type where
  ||| `UniqueOutput` holds: after consolidation each key has at most a −1 row and a +1 row, applied by key.
  Keyed : MultiplicityRep
  ||| An aggregate's groups carry their row count (`__cnt`); a group leaves when it reaches zero.
  GroupCount : MultiplicityRep
  ||| A projection drops every key, or a union is not disjoint: each row carries its multiplicity
  ||| (`__cnt int8 CHECK (__cnt >= 0)`), applied by the three-statement kernel, in this order: UPDATE adding each
  ||| row's weight (its row lock serializes writers, EvalPlanQual re-applies the weight to the latest count); DELETE the
  ||| updated rows at zero (rechecked); INSERT the positive rows no update reached, ON CONFLICT adding to the first
  ||| inserter. A zero exists only between the first two statements, under the writer's own row lock, so no committed
  ||| state holds one and no lock group is needed (each statement takes its rows in key order, so two writers never wait
  ||| on each other both ways). Its presence changes are the delta downstream (H).
  Multiplicity : MultiplicityRep

export
Eq MultiplicityRep where
  Keyed == Keyed = True
  GroupCount == GroupCount = True
  Multiplicity == Multiplicity = True
  _ == _ = False

||| A definition's delta in one program: the root block's terms, each changed non-linear position's input block and
||| rule (inputs before their uses), and the polarity of the output.
||| Which signs a delta that changes something carries: never none (that is `Unaffected`).
public export
data Change : Type where
  InsertsOnly : Change
  DeletesOnly : Change
  InsertsAndDeletes : Change

export
changePolarity : Change -> Polarity
changePolarity InsertsOnly = Inserted
changePolarity DeletesOnly = Deleted
changePolarity InsertsAndDeletes = Both

public export
record Delta where
  constructor MkDelta
  polarity : Change
  root : NonEmpty DeltaTerm
  blocks : List DeltaBlock
  rules : List NodeRule

||| How the definition's output is held: stored with a representation, or not stored (a computed relation's delta,
||| read by a live watch, or a violation query's). A stored output's distinct reads its multiplicity and its group
||| carriers read the stored row; an output not stored probes and seeks its input.
public export
data RootForm : Type where
  StoredAs : MultiplicityRep -> RootForm
  NotStored : RootForm

public export
data DeltaOutcome : Type where
  ||| No relation the definition reads changes: nothing to maintain.
  Unaffected : DeltaOutcome
  Incremental : Delta -> DeltaOutcome
  NotIncremental : NonEmpty Gap -> DeltaOutcome

