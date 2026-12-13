||| The constraint kernel: per (write program, integrity constraint), `Checked` or `Proved`.
|||
||| A constraint is `Proved` for a write when the write cannot violate it, by one of three proofs (each an `Implied`,
||| private to this module):
|||
|||   - `ByStrongerKey key`: a key constraint whose columns strictly contain another key of its relation (a superkey)
|||     holds wherever that key does;
|||   - `ByInclusions path`: an inclusion dependency the other declared ones imply (Cover's `InclusionGoal`), composed
|||     only of dependencies holding at least as long as it does (an immediate one from immediate ones);
|||   - `Untouched`: the write's effects reach none of what the constraint reads (AHV ch. 15: a constraint over
|||     relations an update program leaves unchanged keeps holding). An inclusion `R[X] ⊆ S[Y]` is reached by inserts into
|||     R, deletes from S, and updates of X or Y; a key or tuple constraint by inserts into its relation and updates of
|||     its columns; a denial constraint by inserts into (deletes from) the relations its violation query reads
|||     positively (negated), and updates of the columns it reads.
|||
||| Redundancy is eliminated in the constraints' order, each proved from the dependencies not yet eliminated, so two
||| constraints that imply each other never both go unchecked. A `Checked` constraint is enforced (by PostgreSQL's
||| own constraint, or a constraint check in the write function); a `Proved` one emits nothing.
module Grizzle.Analysis.Entails

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Check.Schema
import Grizzle.Logical.Build

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Constraints and effects

||| How a denial constraint's violation query reads one relation: positively (more rows can only add violations), negated
||| (fewer rows can only add violations), or under a non-monotone operator such as an aggregate (either can).
public export
data ReadMode : Type where
  MonotoneRead : ReadMode
  AntitoneRead : ReadMode
  NonMonotoneRead : ReadMode

||| One relation a denial constraint's violation query reads: its mode and the columns it reads.
public export
record DenialRead where
  constructor MkDenialRead
  readRel : QualName
  readMode : ReadMode
  readCols : List Bits32

||| What a constraint states: a key, an inclusion dependency, a tuple constraint over some columns of one relation, or a
||| denial constraint by the atoms of its violation query (relation, polarity, columns read).
public export
data ConstraintBody : Type where
  KeyConstraint : QualName -> NonEmpty Bits32 -> ConstraintBody
  InclusionConstraint : Inclusion -> ConstraintBody
  TupleConstraint : QualName -> List Bits32 -> ConstraintBody
  DenialConstraint : List DenialRead -> ConstraintBody

public export
record DeclaredConstraint where
  constructor MkDeclaredConstraint
  constraintPath : DeclPath
  body : ConstraintBody

||| What a write program does to one relation.
public export
data Effect : Type where
  Inserts : QualName -> Effect
  Deletes : QualName -> Effect
  Updates : QualName -> (cols : List Bits32) -> Effect

public export
record WriteEffects where
  constructor MkWriteEffects
  writePath : DeclPath
  effects : List Effect

-- ---------------------------------------------------------------------------------------------------------------
-- Proofs and plans

||| Proof that the write `w` cannot violate the constraint `c`. Minted only here.
export
data Implied : DeclaredConstraint -> (w : DeclPath) -> Type where
  ByStrongerKey : (key : List Bits32) -> Implied c w
  ByInclusions : (path : List Inclusion) -> Implied c w
  Untouched : Implied c w

||| Whether a write must check a constraint: `Checked` (enforced by PostgreSQL's own constraint or a constraint check
||| in the write function), or `Proved` (the write cannot violate it; nothing is emitted).
public export
data ConstraintPlan : Type where
  Checked : ConstraintPlan
  Proved : {0 c : DeclaredConstraint} -> {0 w : DeclPath} -> (0 ok : Implied c w) -> ConstraintPlan

||| One (write, constraint) decision.
public export
record ConstraintDecision where
  constructor MkConstraintDecision
  entryWrite : DeclPath
  entryConstraint : DeclPath
  entryPlan : ConstraintPlan

||| The installation's decisions: every pair not listed is `Checked`.
public export
record ConstraintPlans where
  constructor MkConstraintPlans
  entries : TotalMap (DeclPath, DeclPath) ConstraintPlan

-- ---------------------------------------------------------------------------------------------------------------
-- Implication independent of the write

||| Why a constraint holds whatever the write: the other constraints imply it.
data Redundant : Type where
  RedundantKey : List Bits32 -> Redundant
  RedundantInclusion : List Inclusion -> Redundant
  NotRedundant : Redundant

strictSubset : List Bits32 -> List Bits32 -> Bool
strictSubset xs ys = all (\x => elem x ys) xs && any (\y => not (elem y xs)) ys

dropFirst : Inclusion -> List Inclusion -> List Inclusion
dropFirst _ [] = []
dropFirst x (y :: ys) = if x == y then ys else y :: dropFirst x ys

||| Decides redundancy in order, from the declared constraints alone (each enforced unless eliminated): `live` holds
||| the inclusions not yet eliminated. A key is proved by a strictly smaller declared key of its relation (every key is
||| immediate, so timing never differs); strict inclusion of key sets is well founded, so the smallest keys stay checked.
redundancy : Dependencies -> List DeclaredConstraint -> List (DeclaredConstraint, Redundant)
redundancy deps cs = go (concatMap declaredInclusion cs) cs
  where
    declaredInclusion : DeclaredConstraint -> List Inclusion
    declaredInclusion c = case c.body of
                            InclusionConstraint i => [i]
                            _ => []

    declaredKeys : QualName -> List (List Bits32)
    declaredKeys rel = concatMap (\c => case c.body of
                                           KeyConstraint r k => if r == rel then [neToList k] else []
                                           _ => []) cs

    keyRedundant : QualName -> List Bits32 -> Redundant
    keyRedundant rel k =
      case findFirst (\k' => strictSubset k' k) (declaredKeys rel) of
        Found k' => RedundantKey k'
        Missing => NotRedundant

    go : List Inclusion -> List DeclaredConstraint -> List (DeclaredConstraint, Redundant)
    go _ [] = []
    go live (c :: rest) =
      case c.body of
        KeyConstraint rel k => (c, keyRedundant rel (neToList k)) :: go live rest
        InclusionConstraint inc =>
          -- proved only from the others: a constraint missing from the live set is never proved by itself
          if not (elem inc live) then (c, NotRedundant) :: go live rest
            else
              let others = dropFirst inc live
               in case cover ({ inclusions := others } deps) (InclusionGoal inc) of
                    Found prf => (c, RedundantInclusion (inclusionPath prf)) :: go others rest
                    Missing => (c, NotRedundant) :: go live rest
        _ => (c, NotRedundant) :: go live rest

-- ---------------------------------------------------------------------------------------------------------------
-- Reach: whether a write's effects touch what a constraint reads

meets : List Bits32 -> List Bits32 -> Bool
meets xs ys = any (\x => elem x ys) xs

||| Whether one effect reaches a constraint.
reaches : ConstraintBody -> Effect -> Bool
reaches (KeyConstraint rel k) (Inserts r) = r == rel
reaches (KeyConstraint rel k) (Updates r cs) = r == rel && meets cs (neToList k)
reaches (KeyConstraint _ _) (Deletes _) = False
reaches (InclusionConstraint i) (Inserts r) = r == i.incFrom
reaches (InclusionConstraint i) (Deletes r) = r == i.incTo
reaches (InclusionConstraint i) (Updates r cs) =
  (r == i.incFrom && meets cs (fromCols i)) || (r == i.incTo && meets cs (toCols i))
reaches (TupleConstraint rel cols) (Inserts r) = r == rel
reaches (TupleConstraint rel cols) (Updates r cs) = r == rel && meets cs cols
reaches (TupleConstraint _ _) (Deletes _) = False
reaches (DenialConstraint reads) e = any (readReached e) reads
  where
    readReached : Effect -> DenialRead -> Bool
    readReached (Inserts r) (MkDenialRead rel MonotoneRead _) = r == rel
    readReached (Inserts r) (MkDenialRead rel NonMonotoneRead _) = r == rel
    readReached (Inserts _) (MkDenialRead _ AntitoneRead _) = False
    readReached (Deletes r) (MkDenialRead rel AntitoneRead _) = r == rel
    readReached (Deletes r) (MkDenialRead rel NonMonotoneRead _) = r == rel
    readReached (Deletes _) (MkDenialRead _ MonotoneRead _) = False
    readReached (Updates r cs) (MkDenialRead rel _ cols) = r == rel && meets cs cols

-- ---------------------------------------------------------------------------------------------------------------
-- The plans

planOne : (c : DeclaredConstraint) -> Redundant -> (w : WriteEffects) -> ConstraintPlan
planOne c (RedundantKey k) w = Proved {c} {w = w.writePath} (ByStrongerKey k)
planOne c (RedundantInclusion p) w = Proved {c} {w = w.writePath} (ByInclusions p)
planOne c NotRedundant w =
  if any (reaches c.body) w.effects then Checked else Proved {c} {w = w.writePath} Untouched

||| Decides every (write, constraint) pair from the dependencies and each write's effects.
export
constraintPlans : Dependencies -> List WriteEffects -> List DeclaredConstraint -> ConstraintPlans
constraintPlans deps writes cs =
  let decided = redundancy deps cs
   in MkConstraintPlans (mapFromList (concatMap (\w => map (\(c, r) => ((w.writePath, c.constraintPath), planOne c r w)) decided) writes))

||| The pass the pipeline runs on the optimized programs. Until the effects of a LogicalSet's writes are read (15-16
||| Dec), every constraint is `Checked` for every write: checking a provable constraint is slow, never wrong.
export
entailConstraints : CheckedSchema -> LogicalSet -> ConstraintPlans
entailConstraints _ _ = MkConstraintPlans emptyMap

||| The decision for one write and one constraint; `Checked` for a pair no proof was found for.
export
constraintPlanOf : ConstraintPlans -> (write : DeclPath) -> (constraint : DeclPath) -> ConstraintPlan
constraintPlanOf plans w c = lookupOr Checked (lookupMap (w, c) plans.entries)

||| Whether a decision emits a check.
export
isChecked : ConstraintPlan -> Bool
isChecked Checked = True
isChecked (Proved _) = False
