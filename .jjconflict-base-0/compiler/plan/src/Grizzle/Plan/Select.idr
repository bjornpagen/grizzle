||| Plan selection: each statement's join problems are planned bottom-up (fences first, each fence's frontier of plans
||| read by the region that scans it, which chooses among them), the least of the top's frontier is taken (for a union,
||| the least combination of its arms' frontiers), a sort is added only where no join order delivers the wanted order, and every chosen plan is validated against its region before it can be printed.
|||
||| DPhyp is untrusted: `validatePlan` checks every chosen plan (its leaves and their accesses, where each predicate is
||| applied, semijoin and antijoin shapes, method viability, probe binding), the problem itself is checked once (its
||| fences, names and SQL), and a chosen plan's rows, order and cost are computed afresh from the plan, never taken
||| from the enumeration. A mismatch is an internal compiler error, never a plan.
module Grizzle.Plan.Select

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Quantifiers
import Grizzle.Logical.Rel
import Data.Fin
import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Refusal
import Grizzle.Sql.Advice
import Grizzle.Analysis.Bounds
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate

%default total

||| The result of validating one join plan against its region.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Validation : JoinRegion -> JoinPlan -> Type where
  Valid : (0 ok : ValidLowering r p) -> Validation r p
  Invalid : (found : List1 Mismatch) -> Validation r p

export
validatePlan : (r : JoinRegion) -> (p : JoinPlan) -> Validation r p
validatePlan r p with (planMismatches r p) proof eq
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Validation : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Type where
  Valid : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> {0 p : JoinPlan {r} rg} -> (0 ok : ValidLowering rg p) -> Validation {r} rg p
  Invalid : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> {0 p : JoinPlan {r} rg} -> (found : List1 Mismatch) -> Validation {r} rg p

export
validatePlan : (rg : JoinRegion {r} ip fv n) -> (p : JoinPlan {r} rg) -> Validation {r} rg p
validatePlan rg p with (planMismatches rg p) proof eq
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ | [] = Valid (rewrite eq in Refl)
  _ | (m :: ms) = Invalid (m ::: ms)

||| Which join problem a refusal is about: the statement's top region or fence `k`.
public export
data ProblemSpot = TopRegion | FenceRegion Nat

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Why a statement's problem is malformed: a fence read by a region at or above it, or read by no region or by two; two
||| fences of one plan name; two relations of one occurrence (one alias twice); a fenced scan whose probes disagree with its fence's providers; a semijoin or antijoin edge
||| that is not correlated (PostgreSQL leaves an uncorrelated EXISTS as an InitPlan, not a join); a lateral fence inside
||| an EXISTS reading relations outside it (PostgreSQL leaves that EXISTS a correlated SubPlan); a predicate ordinal
||| with no SQL; a relation's own predicate (a conjunct over that one occurrence, a claim binding among them) applied
||| anywhere but on the relation itself, above a fence holding it or over other occurrences; an export view whose own
||| plan has subplans (their names are the exporter's, so two imports of it, or a consumer fence, could take the same
||| plan name and the re-rooted advice would name the wrong one); no output column.
public export
data ProblemFault
  = FenceReadOutOfOrder ProblemSpot Nat
  | FenceReadCount Nat Nat
  | PlanNameTwice Bits32
  | OccurrenceTwice Bits32
  | FenceProvidersDiffer ProblemSpot Nat
  | SemijoinUncorrelated ProblemSpot Nat
  | LateralEscapesExists ProblemSpot Nat
  | PredicateUnwritten ProblemSpot Nat
  | LocalAboveItsOccurrence ProblemSpot Nat
  | ImportHasSubplans ProblemSpot Nat
  | NoOutputColumns ProblemSpot
  | ArmLabelsDiffer Bits32
  | ArmOrdered Bits32
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Why a statement's problem is malformed: a fence read by no region or by two; two fences of one plan name; two
||| relations of one occurrence (one alias twice); a fenced scan whose probes disagree with its fence's providers (an
||| uncorrelated semijoin or antijoin is not written: its outer side is non-empty by its type); a lateral fence inside
||| an EXISTS reading relations outside it (PostgreSQL leaves that EXISTS a correlated SubPlan); a relation's own predicate (a conjunct over that one occurrence, a claim binding among them) applied
||| anywhere but on the relation itself, above a fence holding it or over other occurrences; no output column.
public export
data ProblemFault
  = FenceReadCount Nat Nat
  | PlanNameTwice PlanName
  | OccurrenceTwice OccId
  | FenceProvidersDiffer ProblemSpot Nat
  | LateralEscapesExists ProblemSpot Nat
  | LocalAboveItsOccurrence ProblemSpot Nat
  | NoOutputColumns ProblemSpot
  | ArmLabelsDiffer PlanName
  | ArmOrdered PlanName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | OrderLabelUnknown

||| Why a statement has no plan. Each is an internal compiler error (the region builder and the analyses hand the
||| planner only problems that have one), except `FormNotPlanned`: a form this slice of planRel does not plan yet,
||| named and refused, never approximated (the stub rule). `RegionUnclosed` is a region Analysis.Closure found empty or
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `TermRefused` a term Logical.Sql
=======
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `PositionPastRegion` a relation position past its region's relations, as the region builder numbered them; `TermRefused` a term Logical.Sql
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `PositionPastRegion` a relation position past its region's relations, as the region builder numbered them; `TermRefused` a term Logical.Sql
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `PositionPastRegion` a relation position past its region's relations, as the region builder numbered them; `TermRefused` a term Logical.Sql
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| malformed; `SeekNotPlanned` a table atom with no seek Analysis.Index planned; `PositionPastRegion` a relation position past its region's relations, as the region builder numbered them; `TermRefused` a term Logical.Sql
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| refused to spell (the author's refusals, passed through), `TermBroken` an internal error inside that spelling.
public export
data PlanRefusal
  = FenceUnbuilt FenceRefusal
  | ProblemMalformed (List1 ProblemFault)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | RegionTooWide ProblemSpot Nat
  | NoCompletePlan ProblemSpot
  | PlanInvalid ProblemSpot (List1 Mismatch)
  | FormNotPlanned String
  | RegionUnclosed
  | SeekNotPlanned Nat
=======
  | NoCompletePlan ProblemSpot
  | PlanInvalid ProblemSpot (List1 Mismatch)
  | FormNotPlanned Unimplemented
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | NoCompletePlan ProblemSpot
  | PlanInvalid ProblemSpot (List1 Mismatch)
  | FormNotPlanned Unimplemented
  | PositionedNotBounded PositionedFault
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | RegionUnclosed
  | SeekNotPlanned Nat
  | PositionPastRegion Nat
  | ArmNotSet
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | TermRefused (NonEmpty Refusal)
  | TermBroken Ice

-- ---------------------------------------------------------------------------------------------------------------
-- The problem's own checks.

||| The fences a region reads, with the relation reading each.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fenceReads : JoinRegion -> List (Nat, Nat)
fenceReads r = go 0 r.rels
  where
    go : Nat -> List RegionRel -> List (Nat, Nat)
    go _ [] = []
    go k (rr :: rest) = case rr.source of
      FencedRel f => (k, f) :: go (S k) rest
      _ => go (S k) rest

||| Every predicate ordinal a region applies.
ordinalsOf : JoinRegion -> List Nat
ordinalsOf r = concatMap (\e => edgePreds e.pred) r.edges ++ map (.pred) r.locals ++ r.constants

||| What a relation reads: an occurrence of its own, or fence `f`.
data RelReads = OwnOccurrence Bits32 | ThroughFence Nat

relReads : RelSource -> RelReads
relReads (TableRel o _ _) = OwnOccurrence o
relReads (ParamArrays o _) = OwnOccurrence o
relReads (DeltaRows o _) = OwnOccurrence o
relReads (FencedRel f) = ThroughFence f
relReads (ImportView o _ _) = OwnOccurrence o
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fenceReads : {n : Nat} -> JoinRegion {r} ip fv n -> List (Fin n, FenceSig, Nat)
fenceReads rg = concatMap (\i => case (index i rg.rels).source of
                                   FencedRel sig f => [(i, sig, finToNat f)]
                                   _ => []) (everyRel n)

||| The fences a region's constant probes test (each its SublinkExists fence, read by no relation).
probeReads : JoinRegion {r} ip fv n -> List Nat
probeReads rg = concatMap (\p => case p of { ByFence _ f => [finToNat f]; BySeek _ => [] }) rg.probes

||| Every predicate ordinal a region applies.
ordinalsOf : JoinRegion {r} ip fv n -> List Nat
ordinalsOf rg = map (.ord) (concatMap (\e => edgePreds e) rg.edges ++ map (.pred) rg.locals) ++ map constOrd rg.constants ++ concatMap (\p => case p of { BySeek q => [q.pred.ord]; ByFence _ _ => [] }) rg.probes

||| What a relation reads: an occurrence of its own, or fence `f`.
data RelReads = OwnOccurrence OccId | ThroughFence Nat

relReads : RelSource {r} fv -> RelReads
relReads (TableRel o _ _) = OwnOccurrence o
relReads (ArrayRows o _) = OwnOccurrence o
relReads (BuiltinRows o _) = OwnOccurrence o
relReads (FencedRel _ f) = ThroughFence (finToNat f)
relReads (ImportView o _ _ _) = OwnOccurrence o

||| A fence's region, where its body is one (a statement fence's regions are its own statement's).
regionOf : Fence {r} ip fv -> Lookup (w : Nat ** JoinRegion {r} ip fv w)
regionOf f = case f.body of
  RegionBody {width} rg _ => Found (width ** rg)
  StatementBody _ _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Where each predicate is applied: its ordinal and the region (the top or a fence) whose plan applies it, as an edge,
||| a relation's own predicate or a constant. Access.Terms reads this to check a claim binding is evaluated with the
||| occurrence it binds.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
conjunctRegions : Problem -> List (Nat, ProblemSpot)
conjunctRegions p =
  map (\k => (k, TopRegion)) (ordinalsOf p.top)
  ++ concatMap (\kf => map (\k => (k, FenceRegion (fst kf))) (ordinalsOf (snd kf).region)) (zip (natsBelow (length p.fences)) p.fences)

regionFaults : List Fence -> ProblemSpot -> (below : Nat) -> JoinRegion -> RegionSql -> List ProblemFault
regionFaults fs spot below r sql =
  concatMap order (fenceReads r)
  ++ concatMap correlated r.edges
  ++ concatMap escapes (fenceReads r)
  ++ map (PredicateUnwritten spot) (filter (\k => not (k < length sql.preds)) (ordinalsOf r))
  ++ concatMap ownLocal r.locals
  ++ concatMap oneOccurrenceEdge r.edges
  ++ concatMap importSubplans (zip (natsBelow (regionWidth r)) r.rels)
  where
    subplanTarget : AdviceTarget -> Bool
    subplanTarget t = case t.planOf of
      Outermost => False
      Subplan _ => True

    sideTargets : InnerSide -> List AdviceTarget
    sideTargets (InnerRel t) = [t]
    sideTargets (InnerSet ts) = forget ts

    ||| Any target an item names with a plan name (a join order's members included).
    namesSubplan : AdviceItem -> Bool
    namesSubplan (JoinOrder _) = False
    namesSubplan (JoinMethodItem _ s) = any subplanTarget (sideTargets s)
    namesSubplan (IndexScanItem t _) = subplanTarget t
    namesSubplan (IndexOnlyScanItem t _) = subplanTarget t
    namesSubplan (SeqScanItem t) = subplanTarget t
    namesSubplan (TidScanItem t) = subplanTarget t
    namesSubplan (SemijoinUniqueItem s) = any subplanTarget (sideTargets s)
    namesSubplan (SemijoinNonUniqueItem s) = any subplanTarget (sideTargets s)
    namesSubplan (NoGatherItem t) = subplanTarget t

    importSubplans : (Nat, RegionRel) -> List ProblemFault
    importSubplans (k, rr) = case rr.source of
      ImportView _ _ adv => if any namesSubplan adv then [ImportHasSubplans spot k] else []
      _ => []

    ||| A conjunct over one occurrence (a claim binding among them) is applied on that occurrence's own relation,
    ||| never above a fence holding it: a local predicate of one occurrence is its relation's, and no edge reads one.
    ownLocal : LocalPred -> List ProblemFault
    ownLocal l = case (indexList l.rel r.rels, indexList l.pred sql.preds) of
      (Found rr, Found sp) => case (sp.reads, relReads rr.source) of
        ([(o, _)], OwnOccurrence o') => if o == o' then [] else [LocalAboveItsOccurrence spot l.pred]
        ([_], ThroughFence _) => [LocalAboveItsOccurrence spot l.pred]
        _ => []
      _ => []

    oneOccurrenceEdge : Edge -> List ProblemFault
    oneOccurrenceEdge e = concatMap (\k => case indexList k sql.preds of
                                            Found sp => if length sp.reads == 1 then [LocalAboveItsOccurrence spot k] else []
                                            Missing => []) (edgePreds e.pred)

    firstAccess : Nat -> Lookup Access
    firstAccess rel = case indexList rel r.rels of
      Found rr => Found rr.accesses.neHead
      Missing => Missing

    order : (Nat, Nat) -> List ProblemFault
    order (rel, f) =
      if f < below
        then case (indexList f fs, firstAccess rel) of
               (Found fence, Found a) => case fence.kind of
                 LateralOffsetZero => if isNone a.needs then [FenceProvidersDiffer spot rel] else []
                 MaterializedCte => if isNone a.needs then [] else [FenceProvidersDiffer spot rel]
               _ => [FenceProvidersDiffer spot rel]
        else [FenceReadOutOfOrder spot f]

    correlated : Edge -> List ProblemFault
    correlated e = case (e.kind, e.pred) of
      (JoinInner, _) => []
      (_, Predicate k) => if isNone e.left then [SemijoinUncorrelated spot k] else []
      (_, LateralReference) => [SemijoinUncorrelated spot 0]

    ||| A lateral fence on a semijoin's or antijoin's inner side reads only relations of that side.
    escapes : (Nat, Nat) -> List ProblemFault
    escapes (rel, f) = case indexList f fs of
      Found fence => case fence.kind of
        LateralOffsetZero =>
          let ps = case firstAccess rel of
                     Found a => a.needs
                     Missing => noRels in
          if all (\e => orB (e.kind == JoinInner) (orB (not (member rel e.right)) (subsetOf ps e.right))) r.edges
            then [] else [LateralEscapesExists spot rel]
        MaterializedCte => []
      Missing => []

||| Every fault of a problem: each region's own, each fence read by exactly one region, plan names distinct, an output.
problemFaults : Problem -> RegionSql -> List ProblemFault
problemFaults p sql =
  let fenceFaults = concatMap (\kf => regionFaults p.fences (FenceRegion (fst kf)) (fst kf) (snd kf).region sql)
                              (zip (natsBelow (length p.fences)) p.fences)
      topFaults = regionFaults p.fences TopRegion (length p.fences) p.top sql
      reads = map snd (concatMap (\f => fenceReads f.region) p.fences ++ fenceReads p.top)
      counts = concatMap (\k => let c = length (filter (== k) reads) in if c == 1 then [] else [FenceReadCount k c])
                         (natsBelow (length p.fences))
      names = map (.name) p.fences
      twice = map PlanNameTwice (nub (filter (\nm => length (filter (== nm) names) > 1) names))
      occs = concatMap occurrencesOf (p.top :: map (.region) p.fences)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
conjunctRegions : Problem {r} ip -> List (Nat, ProblemSpot)
conjunctRegions p =
  map (\k => (k, TopRegion)) (ordinalsOf p.top)
  ++ concatMap (\kf => case regionOf (snd kf).item of
                          Found (_ ** rg) => map (\k => (k, FenceRegion (fst kf))) (ordinalsOf rg)
                          Missing => [])
                (zip (natsBelow p.fenceCount) (teleItems p.fences))

regionFaults : {n : Nat} -> (statementFence : Nat -> Bool) -> ProblemSpot -> JoinRegion {r} ip fv n -> List ProblemFault
regionFaults {r} statementFence spot rg =
  concatMap order (fenceReads rg)
  ++ concatMap escapes (fenceReads rg)
  ++ concatMap ownLocal rg.locals
  ++ concatMap oneOccurrenceEdge rg.edges
  where
    ||| A conjunct over one occurrence (a claim binding among them) is applied on that occurrence's own relation,
    ||| never above a fence holding it: a local predicate of one occurrence is its relation's, and no edge reads one. A
    ||| statement fence's read holds no occurrence of its body's: the occurrence it exposes is the reading relation's own.
    ownLocal : LocalPred {r} n -> List ProblemFault
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    ownLocal l = case (l.pred.spell.reads, relReads (index l.rel rg.rels).source) of
=======
    ownLocal l = case (predReads l.pred.spell, relReads (index l.rel rg.rels).source) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ownLocal l = case (predReads l.pred.spell, relReads (index l.rel rg.rels).source) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ownLocal l = case (predReads l.pred.spell, relReads (index l.rel rg.rels).source) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ([(o, _)], OwnOccurrence o') => if o == o' then [] else [LocalAboveItsOccurrence spot l.pred.ord]
      ([(o, _)], ThroughFence k) => case (index l.rel rg.rels).source of
        FencedRel sig _ => if andB (statementFence k) (all (\e => fst e == o) sig.exposes) then [] else [LocalAboveItsOccurrence spot l.pred.ord]
        _ => [LocalAboveItsOccurrence spot l.pred.ord]
      _ => []

    oneOccurrenceEdge : Edge {r} n -> List ProblemFault
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    oneOccurrenceEdge e = concatMap (\k => if length k.spell.reads == 1 then [LocalAboveItsOccurrence spot k.ord] else [])
=======
    oneOccurrenceEdge e = concatMap (\k => if length (predReads k.spell) == 1 then [LocalAboveItsOccurrence spot k.ord] else [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    oneOccurrenceEdge e = concatMap (\k => if length (predReads k.spell) == 1 then [LocalAboveItsOccurrence spot k.ord] else [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    oneOccurrenceEdge e = concatMap (\k => if length (predReads k.spell) == 1 then [LocalAboveItsOccurrence spot k.ord] else [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                    (edgePreds e)

    firstNeeds : Fin n -> RelSet n
    firstNeeds rel = (index rel rg.rels).accesses.neHead.needs

    order : (Fin n, FenceSig, Nat) -> List ProblemFault
    order (rel, sig, _) =
      if isLateral sig.kind == isNone (firstNeeds rel) then [FenceProvidersDiffer spot (finToNat rel)] else []

    ||| A lateral or tested fence on a semijoin's or antijoin's inner side reads only relations of that side (a tested
    ||| fence's own test, whose whole inner side it is, reads its outer side: its correlation).
    escapes : (Fin n, FenceSig, Nat) -> List ProblemFault
    escapes (rel, sig, _) =
      let ps = firstNeeds rel in
      if orB (not (isLateral sig.kind))
             (all (\e => orB (e.kind == JoinInner) (orB (not (member rel e.right)) (orB (e.right == single rel) (subsetOf ps e.right)))) rg.edges)
        then [] else [LateralEscapesExists spot (finToNat rel)]

||| Every fault of a problem: each region's own, each fence read by exactly one region, plan names distinct, an output.
problemFaults : Problem {r} ip -> (RegionSql r) -> List ProblemFault
problemFaults {r} p sql =
  let fences = teleItems p.fences
      statementFence = \k => any (\kf => andB (fst kf == k) (case regionOf (snd kf).item of { Found _ => False; Missing => True }))
                                 (zip (natsBelow p.fenceCount) fences)
      fenceFaults = concatMap (\kf => case regionOf (snd kf).item of
                                        Found (_ ** rg) => regionFaults statementFence (FenceRegion (fst kf)) rg
                                        Missing => [])
                              (zip (natsBelow p.fenceCount) fences)
      topFaults = regionFaults statementFence TopRegion p.top
      reads = concatMap (\f => case regionOf f.item of { Found (_ ** rg) => map (\x => snd (snd x)) (fenceReads rg) ++ probeReads rg; Missing => [] }) fences
              ++ map (\x => snd (snd x)) (fenceReads p.top) ++ probeReads p.top
      counts = concatMap (\k => let c = length (filter (== k) reads) in if c == 1 then [] else [FenceReadCount k c])
                         (natsBelow p.fenceCount)
      names = map (\f => f.item.name) fences
      twice = map PlanNameTwice (nub (filter (\nm => length (filter (== nm) names) > 1) names))
      occs = occurrencesOf p.top ++ concatMap (\f => case regionOf f.item of { Found (_ ** rg) => occurrencesOf rg; Missing => [] }) fences
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      occTwice = map OccurrenceTwice (nub (filter (\o => length (filter (== o) occs) > 1) occs))
      output = if isNil sql.select then [NoOutputColumns TopRegion] else []
   in fenceFaults ++ topFaults ++ counts ++ twice ++ occTwice ++ output
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    occurrencesOf : JoinRegion -> List Bits32
    occurrencesOf r = concatMap (\rr => case rr.source of
                                          TableRel o _ _ => [o]
                                          ParamArrays o _ => [o]
                                          DeltaRows o _ => [o]
                                          ImportView o _ _ => [o]
                                          FencedRel _ => []) r.rels
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    occurrencesOf : {0 lv, w : Nat} -> JoinRegion {r} ip lv w -> List OccId
    occurrencesOf rg = concatMap (\rr => case rr.source of
                                          TableRel o _ _ => [o]
                                          ArrayRows o _ => [o]
                                          BuiltinRows o _ => [o]
                                          ImportView o _ _ _ => [o]
                                          FencedRel _ _ => []) (toList rg.rels)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


-- ---------------------------------------------------------------------------------------------------------------
-- Regions.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A candidate's finished form: a sort to the wanted order when its plan does not deliver it (n log n over its rows,
||| one more pass and one more materialization over unbounded rows, super-linear over rows above N).
finish : JoinRegion -> Cand -> (TopSort, List SortKey, PlanCost)
finish r c =
  case (isOrderPrefix r.want c.ordering, r.want) of
    (True, _) => (Unsorted, c.ordering, c.cost)
    (False, []) => (Unsorted, c.ordering, c.cost)
    (False, k :: ks) =>
      (SortTo (k ::: ks), r.want,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The class of a plan of class `g` whose unbounded rows (at most N^p, p a constant the tables' sizes' exponent bounds) are
||| sorted: sorting its k output rows costs O(k log k), and k <= N^p for a constant p, so O(log n) per row: an
||| output-sensitive plan stays output-sensitive (a full scan sorted is n log n). Ranking the sort of a plan's own output
||| with a full scan's n log n let a whole walk delivering the order tie, and win, against seeks whose output is sorted.
sortedGrowth : Growth -> Growth
sortedGrowth g = if growthRank g <= growthRank OOutputSeek then OOutputSeek else maxGrowth g ONLogN

||| A candidate's finished form: its top (Plan.Node.topSortOf: none where its plan delivers the wanted order, else a
||| sort to it) and its cost, the sort's added (sortedGrowth over its rows, one more pass and one more materialization
||| over unbounded rows). Rows above N stay output-sensitive too: producing them already costs one step a row, and the
||| sort adds O(log n) a row; ranking them super-linear made every plan of such a region tie at the top class, so its
||| tie-break, not its work, chose (a lead rereading every course of a grade beat keyed probes).
finish : (rg : JoinRegion {r} ip fv n) -> (c : Cand {r} rg) -> (TopSort {r} rg c.plan, PlanCost)
finish rg c =
  case topSortOf rg c.plan of
    s@(Unsorted _) => (s, c.cost)
    s@(SortTo _) =>
      (s,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       { growth := sortGrowth
       , unboundedPasses := (if isBounded c.rows then c.cost.unboundedPasses else S c.cost.unboundedPasses)
       , materializations := S c.cost.materializations } c.cost)
  where
    sortGrowth : Growth
    sortGrowth =
      if isBounded c.rows then c.cost.growth
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      else if c.rows.tables.num > c.rows.tables.den then OSuperLinear
      else maxGrowth c.cost.growth ONLogN
=======
      else sortedGrowth c.cost.growth
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      else sortedGrowth c.cost.growth
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      else sortedGrowth c.cost.growth
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      else sortedGrowth c.cost.growth
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The frontier of a region's finished candidates: each complete plan's cost after `finish`, kept unless another's
||| dominates it (Plan.Enumerate.costDominates). Every complete plan of a region may stand for any other above it (a
||| fence's scan delivers no order and reads nothing of its plan but its cost), so the root is one class.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
finishedFrontier : JoinRegion -> List Cand -> List (Cand, PlanCost)
finishedFrontier r = foldl keep []
  where
    keep : List (Cand, PlanCost) -> Cand -> List (Cand, PlanCost)
    keep fr c =
      let (_, _, k) = finish r c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
finishedFrontier : (rg : JoinRegion {r} ip fv n) -> List (Cand {r} rg) -> List (Cand {r} rg, PlanCost)
finishedFrontier {r} rg = foldl keep []
  where
    keep : List (Cand {r} rg, PlanCost) -> Cand {r} rg -> List (Cand {r} rg, PlanCost)
    keep fr c =
      let (_, k) = finish rg c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       in if any (\d => costDominates (snd d) k) fr then fr
          else (c, k) :: filter (\d => not (costDominates k (snd d))) fr

||| One alternative of a region's frontier: its plan, of that region, and the alternative each fence it reads takes.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Alternative (r : JoinRegion) where
  constructor MkAlternative
  chosen : RegionPlan
  0 isOf : chosen.region = r
  choice : List (Nat, Nat)

||| The least of a frontier by the root comparison (PlanCost ends in the plan's structural code).
leastOf : (a -> PlanCost) -> List1 a -> a
leastOf costOf (x ::: xs) = foldl (\b, y => if compareCost (costOf y) (costOf b) == LT then y else b) x xs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Alternative {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} (rg : JoinRegion {r} ip fv n) where
  constructor MkAlternative
  chosen : RegionPlan {r} ip fv n
  0 isOf : chosen.region = rg
  choice : List (Nat, Nat)

||| The least of a frontier in the root's two steps (Plan.Node.leastPlan: those no other outranks by its work, then the
||| least by compareCost, which ends in the plan's structural code).
leastOf : (a -> PlanCost) -> List1 a -> a
leastOf = leastPlan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Plan one region of at most eight relations, `fenceAlts` holding the frontier costs of each fence below it: the
||| frontier of its finished plans, each plan's rows, order and cost recomputed from the plan itself
||| (Plan.Enumerate.candOf) and the plan validated.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
planAlternatives : ProblemSpot -> (r : JoinRegion) -> List (List PlanCost) -> Either PlanRefusal (List1 (Alternative r))
planAlternatives spot r fenceAlts =
  case checkBool (regionWidth r <= joinProblemCap) of
    IsFalse _ => Left (RegionTooWide spot (regionWidth r))
    IsTrue fits =>
      case finishedFrontier r (dphyp r fits fenceAlts) of
        [] => Left (NoCompletePlan spot)
        (c :: cs) => realizeAll (c ::: cs)
  where
    realize : (Cand, PlanCost) -> Either PlanRefusal (Alternative r)
    realize (picked, _) =
      case candOf r fenceAlts picked.fenceChoice picked.plan of
        Missing => Left (NoCompletePlan spot)
        Found c =>
          let (sort, ordering, cost) = finish r c
           in case validatePlan r c.plan of
                Invalid found => Left (PlanInvalid spot found)
                Valid ok => Right (MkAlternative (MkRegionPlan r c.plan ok sort c.rows ordering cost) Refl c.fenceChoice)

    realizeAll : List1 (Cand, PlanCost) -> Either PlanRefusal (List1 (Alternative r))
=======
planAlternatives : {n : Nat} -> ProblemSpot -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> Either PlanRefusal (List1 (Alternative {r} rg))
planAlternatives {r} spot rg fits fenceAlts =
  case finishedFrontier rg (dphyp rg fits fenceAlts) of
    [] => Left (FormNotPlanned (CallWhereConcurrencyProofReads dbgRegion))
    (c :: cs) => realizeAll (c ::: cs)
  where
    dbgSet : RelSet n -> String
    dbgSet s = show (map finToNat (members s))
    dbgSrc : RegionRel {r} ip fv n -> String
    dbgSrc rr = case rr.source of
      TableRel o _ q => "T" ++ show o.occNumber ++ ":" ++ identText q.name
      ArrayRows o _ => "A" ++ show o.occNumber
      FencedRel _ f => "F" ++ show (finToNat f)
      BuiltinRows o _ => "B" ++ show o.occNumber
      ImportView o _ _ _ => "I" ++ show o.occNumber
    dbgRel : Fin n -> String
    dbgRel i = let rr = index i rg.rels in
      show (finToNat i) ++ "=" ++ dbgSrc rr ++ " needs" ++ show (map (\a => dbgSet a.needs) (neToList rr.accesses))
    dbgKind : JoinType -> String
    dbgKind JoinInner = "I"
    dbgKind JoinSemi = "S"
    dbgKind JoinAnti = "A"
    dbgEdge : Edge {r} n -> String
    dbgEdge e = dbgKind e.kind ++ dbgSet e.left ++ "->" ++ dbgSet e.right
    dbgRegion : String
    dbgRegion = "DBGREGION rels " ++ show (map dbgRel (everyRel n)) ++ " edges " ++ show (map dbgEdge rg.edges)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planAlternatives : {n : Nat} -> ProblemSpot -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> Either PlanRefusal (List1 (Alternative {r} rg))
planAlternatives {r} spot rg fits fenceAlts =
  case finishedFrontier rg (dphyp rg fits fenceAlts) of
    [] => Left (NoCompletePlan spot)
    (c :: cs) => realizeAll (c ::: cs)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    realize : (Cand {r} rg, PlanCost) -> Either PlanRefusal (Alternative {r} rg)
    realize (picked, _) =
      case candOf rg fenceAlts picked.fenceChoice picked.plan of
        Missing => Left (NoCompletePlan spot)
        Found c =>
          let (sort, cost) = finish rg c
           in case validatePlan rg c.plan of
                Invalid found => Left (PlanInvalid spot found)
                Valid ok => Right (MkAlternative (MkRegionPlan rg c.plan ok sort c.rows cost) Refl c.fenceChoice)

    realizeAll : List1 (Cand {r} rg, PlanCost) -> Either PlanRefusal (List1 (Alternative {r} rg))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    realizeAll (x ::: xs) =
      case (realize x, realizeRest xs) of
        (Right a, Right as) => Right (a ::: as)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        realizeRest : List (Cand, PlanCost) -> Either PlanRefusal (List (Alternative r))
=======
        realizeRest : List (Cand {r} rg, PlanCost) -> Either PlanRefusal (List (Alternative {r} rg))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        realizeRest : List (Cand {r} rg, PlanCost) -> Either PlanRefusal (List (Alternative {r} rg))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        realizeRest : List (Cand {r} rg, PlanCost) -> Either PlanRefusal (List (Alternative {r} rg))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        realizeRest : List (Cand {r} rg, PlanCost) -> Either PlanRefusal (List (Alternative {r} rg))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        realizeRest [] = Right []
        realizeRest (y :: ys) = case (realize y, realizeRest ys) of
          (Right a, Right as) => Right (a :: as)
          (Left why, _) => Left why
          (_, Left why) => Left why

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A fence's frontier: each alternative's plan and the alternatives of the fences below it that it reads.
record FenceAlts where
  constructor MkFenceAlts
  fence : Fence
  alts : List1 (RegionPlan, List (Nat, Nat))

||| Plan every fence of a problem in order, each reading only fences below it, as its frontier.
planFences : List Fence -> Either PlanRefusal (List FenceAlts)
planFences fs = go 0 fs []
  where
    go : Nat -> List Fence -> List FenceAlts -> Either PlanRefusal (List FenceAlts)
    go _ [] done = Right (reverse done)
    go k (f :: rest) done =
      case planAlternatives (FenceRegion k) f.region (map (\fa => map (\a => (fst a).cost) (forget fa.alts)) (reverse done)) of
        Left why => Left why
        Right as => go (S k) rest (MkFenceAlts f (map (\a => (a.chosen, a.choice)) as) :: done)

||| Each fence's plan under a top alternative's choice: fences resolved from the last down (each is read only by a
||| region above it, already resolved), each taking the alternative its reader chose and adding that alternative's own
||| choices.
resolveFences : List FenceAlts -> List (Nat, Nat) -> Either PlanRefusal (List FencePlan)
resolveFences fas topChoice = go (reverse (zip (natsBelow (length fas)) fas)) topChoice []
  where
    go : List (Nat, FenceAlts) -> List (Nat, Nat) -> List FencePlan -> Either PlanRefusal (List FencePlan)
    go [] _ done = Right done
    go ((k, fa) :: rest) choice done =
      case map snd (filter (\fj => fst fj == k) choice) of
        [j] => case indexList j (forget fa.alts) of
          Found (rp, below) => go rest (below ++ choice) (MkFencePlan fa.fence rp :: done)
          Missing => Left (NoCompletePlan (FenceRegion k))
        _ => Left (NoCompletePlan (FenceRegion k))

||| The index seeks of a statement's plan.
seeksOf : RegionPlan -> List FencePlan -> List SeekRef
seeksOf top fs =
  concatMap (\fp => seeksOfPlan fp.chosen.region fp.chosen.plan) fs ++ seeksOfPlan top.region top.plan

||| A problem planned, with the fact that its top region is the problem's.
public export
record PlannedProblem (p : Problem) where
  constructor MkPlannedProblem
  planned : ProblemPlan p.top.output
  0 isTop : planned.top.region = p.top
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A rule reading no relation's cost: one row, of no work beyond its constant probes (each one key seek, run once).
export
rowCost : PlanCost
rowCost = MkPlanCost OConst (atMost 1) noWork 0 0 0 0 0 (ArmsKey [])

||| A part's cost: its problem's top cost, or a row's.
partCost : PlanPart {r} ip -> PlanCost
partCost (ProblemPart pp) = pp.top.cost
partCost (RowPart _) = rowCost

||| A statement fence's cost, as a reader of it costs it: its parts' worst cost.
statementCost : PlanEntry {r} ip h -> PlanCost
statementCost e = case map (\(_, p) => partCost p) (problemsOf e.node) of
  [] => rowCost
  (c :: cs) => foldl (\b, y => if compareCost y b == GT then y else b) c cs

||| One alternative plan of a fence body: its chosen plan, its cost, and the alternatives of the fences below it that it
||| reads.
record FenceAlt {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} {0 lv : Nat} (body : FenceBody {r} ip lv) where
  constructor MkFenceAlt
  chosen : ChosenBody {r} body
  cost : PlanCost
  below : List (Nat, Nat)

||| A fence's frontier: each alternative's plan and the alternatives of the fences below it that it reads (a statement
||| fence has one: its entry, planned before it).
record FenceAlts {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (lv : Nat) where
  constructor MkFenceAlts
  fence : Fence {r} ip lv
  alts : List1 (FenceAlt {r} fence.body)

||| Each fence's frontier costs, by its position.
altCosts : Tele (FenceAlts {r} ip) k -> Vect k (List PlanCost)
altCosts Lin = []
altCosts (t :< fa) = snoc (altCosts t) (map (.cost) (forget fa.alts))

||| Plan every fence of a problem in order, each reading only fences before it, as its frontier: a region's
||| alternatives, a statement's own plan.
planFences : {k : Nat} -> Tele (Fence {r} ip) k -> Either PlanRefusal (Tele (FenceAlts {r} ip) k)
planFences Lin = Right Lin
planFences {k = S j} (t :< MkFence kind nm (RegionBody region fits) ex) = case planFences t of
  Left why => Left why
  Right fas => case planAlternatives (FenceRegion j) region fits (altCosts fas) of
    Left why => Left why
    Right as => Right (fas :< MkFenceAlts (MkFence kind nm (RegionBody region fits) ex)
                                (map (\a => MkFenceAlt (replace {p = \x => ChosenBody (RegionBody x fits)} a.isOf (ChosenRegion a.chosen))
                                                       a.chosen.cost a.choice) as))
planFences {k = S j} (t :< MkFence kind nm (StatementBody row entry) ex) = case planFences t of
  Left why => Left why
  Right fas => Right (fas :< MkFenceAlts (MkFence kind nm (StatementBody row entry) ex) (MkFenceAlt ChosenStatement (statementCost entry) [] ::: []))

||| Each fence's plan under a top alternative's choice: fences resolved from the last down (each is read only by a
||| region after it, already resolved), each taking the alternative its reader chose and adding that alternative's own
||| choices.
resolveFences : {k : Nat} -> Tele (FenceAlts {r} ip) k -> List (Nat, Nat) -> Either PlanRefusal (Tele (FencePlan {r} ip) k)
resolveFences Lin _ = Right Lin
resolveFences {k = S j} (t :< fa) choice =
  case (map snd (filter (\fj => fst fj == j) choice), fa.fence.kind, fa.alts) of
    ([ix], _, _) => case indexList ix (forget fa.alts) of
      Found alt => map (\ps => ps :< MkFencePlan fa.fence alt.chosen) (resolveFences t (alt.below ++ choice))
      Missing => Left (NoCompletePlan (FenceRegion j))
    -- a sublink fence is read by no relation, so no alternative chooses it: its statement is its one plan
    ([], SublinkExists, alt ::: []) => map (\ps => ps :< MkFencePlan fa.fence alt.chosen) (resolveFences t (alt.below ++ choice))
    _ => Left (NoCompletePlan (FenceRegion j))

||| A problem planned, with the fact that its top region is the problem's.
public export
record PlannedProblem {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} (p : Problem {r} ip) where
  constructor MkPlannedProblem
  planned : ProblemPlan {r} ip p.top.output
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Plan one problem: its fences in order as frontiers, then its top region's frontier, each top alternative with the
||| fence plans it chose.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
planProblem : (p : Problem) -> RegionSql -> Either PlanRefusal (List1 (PlannedProblem p))
planProblem p sql =
=======
planProblem : (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
planProblem {r} p sql d =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
planProblem : (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
planProblem {r} p sql d =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
planProblem : (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
planProblem {r} p sql d =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
planProblem : (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
planProblem {r} p sql d =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case problemFaults p sql of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] =>
      case planFences p.fences of
        Left why => Left why
        Right fas =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          case planAlternatives TopRegion p.top (map (\fa => map (\a => (fst a).cost) (forget fa.alts)) fas) of
            Left why => Left why
            Right tops => withFences fas tops
  where
    one : List FenceAlts -> Alternative p.top -> Either PlanRefusal (PlannedProblem p)
    one fas a = case resolveFences fas a.choice of
      Left why => Left why
      Right fps => Right (MkPlannedProblem (MkProblemPlan a.chosen (cong (.output) a.isOf) sql fps) a.isOf)

    withFences : List FenceAlts -> List1 (Alternative p.top) -> Either PlanRefusal (List1 (PlannedProblem p))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          case planAlternatives TopRegion p.top p.topFits (altCosts fas) of
            Left why => Left why
            Right tops => withFences fas tops
  where
    one : Tele (FenceAlts {r} ip) p.fenceCount -> Alternative {r} p.top -> Either PlanRefusal (PlannedProblem {r} p)
    one fas a = case resolveFences fas a.choice of
      Left why => Left why
      Right fps => Right (MkPlannedProblem (MkProblemPlan a.chosen (cong (.output) a.isOf)
                                                  (replace {p = RowsDistinct {r} q} (sym (cong (.rowsKind) a.isOf)) d) sql fps))

    withFences : Tele (FenceAlts {r} ip) p.fenceCount -> List1 (Alternative {r} p.top) -> Either PlanRefusal (List1 (PlannedProblem {r} p))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    withFences fas (x ::: xs) = case (one fas x, rest xs) of
        (Right a, Right as) => Right (a ::: as)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        rest : List (Alternative p.top) -> Either PlanRefusal (List (PlannedProblem p))
=======
        rest : List (Alternative {r} p.top) -> Either PlanRefusal (List (PlannedProblem {r} p))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        rest : List (Alternative {r} p.top) -> Either PlanRefusal (List (PlannedProblem {r} p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        rest : List (Alternative {r} p.top) -> Either PlanRefusal (List (PlannedProblem {r} p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        rest : List (Alternative {r} p.top) -> Either PlanRefusal (List (PlannedProblem {r} p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        rest [] = Right []
        rest (y :: ys) = case (one fas y, rest ys) of
          (Right a, Right as) => Right (a :: as)
          (Left why, _) => Left why
          (_, Left why) => Left why

||| Choose the plan of a statement: its fenced problem, its SQL (one for the top region and every fence), and,
||| at quantity 0, the proof that its rows are a set where its top region's rows are one. The least of the top's
||| frontier by the root comparison.
export
selectPlan :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  (p : Problem) -> RegionSql -> (0 d : RowsDistinct p.top.rowsKind) -> Either PlanRefusal (PlanEntry p.top.output)
selectPlan p sql d =
  case planProblem p sql of
    Left why => Left why
    Right pps =>
      let pp = leastOf (\x => x.planned.top.cost) pps
          top = pp.planned.top
       in Right (MkPlanEntry (OneProblem pp.planned) top.rows top.ordering top.cost (seeksOf top pp.planned.fences)
                   (rewrite cong (.rowsKind) pp.isTop in d))

||| One arm of a semijoin's disjoint split, as the region builder states it: its plan name, its problem (whose output is
||| the statement's) and its SQL.
public export
record ArmInput (h : Heading) where
  constructor MkArmInput
  name : Bits32
  problem : Problem
  0 outIs : problem.top.output = h
  sql : RegionSql
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (p : Problem {r} ip) -> (RegionSql r) -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (PlanEntry {r} ip p.top.output)
selectPlan p sql d =
  case planProblem p sql d of
    Left why => Left why
    Right pps =>
      let pp = leastOf (\x => x.planned.top.cost) pps
       in Right (MkPlanEntry (OneProblem pp.planned))

||| A join problem as the region builder states it: its problem (whose output is the statement's) and its SQL.
public export
record ProblemInput {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkProblemInput
  problem : Problem {r} ip
  0 outIs : problem.top.output = h
  sql : (RegionSql r)
  ||| The term the arm was planned from, and the proof its rows are a set where its region's are.
  {0 query : (SomeRel r)}
  0 distinct : RowsDistinct {r} query problem.top.rowsKind

||| What an arm reads: a join problem, or no relation (one row, ConstRow).
public export
data ArmBody : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (h : Heading r) -> Type where
  ProblemBody : ProblemInput {r} ip h -> ArmBody {r} ip h
  RowBody : ConstRow {r} ip -> ArmBody {r} ip h

||| One arm of a union (or a statement's one region), as the region builder states it: its plan name and its body.
public export
record ArmInput {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkArmInput
  name : PlanName
  body : ArmBody {r} ip h

||| An arm's select list.
export
armSql : ArmInput {r} ip h -> RegionSql r
armSql a = case a.body of
  ProblemBody p => p.sql
  RowBody row => row.rowSql

||| An arm's kind of rows: its problem's, or a set (one row).
export
armInputRows : ArmInput {r} ip h -> RowsKind
armInputRows a = case a.body of
  ProblemBody p => p.problem.top.rowsKind
  RowBody _ => SetRows

||| Whether an arm orders its own rows: its problem's wanted order; a row orders nothing.
ordersItself : ArmInput {r} ip h -> Bool
ordersItself a = case a.body of
  ProblemBody p => not (isNil p.problem.top.want)
  RowBody _ => False

||| One row is a set: it fits every union's kind.
rowFits : (rk : ArmRows) -> ArmFits rk SetRows
rowFits ArmSet = Refl
rowFits RuleSet = ()
rowFits ArmBag = ()

||| One arm's chosen plan: its problem's, or its row.
data ArmChoice : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (h : Heading r) -> Type where
  ChoseProblem : ProblemPlan {r} ip h -> ArmChoice {r} ip h
  ChoseRow : ConstRow {r} ip -> ArmChoice {r} ip h

choiceCost : ArmChoice {r} ip h -> PlanCost
choiceCost (ChoseProblem pp) = pp.top.cost
choiceCost (ChoseRow _) = rowCost

choiceRows : ArmChoice {r} ip h -> CardBound
choiceRows (ChoseProblem pp) = pp.top.rows
choiceRows (ChoseRow _) = atMost 1

choiceFences : ArmChoice {r} ip h -> List PlanName
choiceFences (ChoseProblem pp) = map (\t => t.item.fence.name) (teleItems pp.fences)
choiceFences (ChoseRow _) = []

||| Whether a kind of rows is a set.
isSetRows : (k : RowsKind) -> Lookup (k = SetRows)
isSetRows SetRows = Found Refl
isSetRows _ = Missing

||| One planned arm with its rows as the union's kind asks of them: a set for a union of disjoint sets (refused ArmNotSet
||| where its rows are no set, by its own problem; one row is a set), nothing for a deduplicated union or a bag.
armPlan : (rk : ArmRows) -> (PlanName, ArmChoice {r} ip h) -> Either PlanRefusal (ArmPlan {r} ip h rk)
armPlan rk (nm, ChoseRow row) = Right (RowArm nm row (rowFits rk))
armPlan ArmSet (nm, ChoseProblem p) = case isSetRows p.top.region.rowsKind of
  Found isSet => Right (ProblemArm nm p isSet)
  Missing => Left ArmNotSet
armPlan RuleSet (nm, ChoseProblem p) = Right (ProblemArm nm p ())
armPlan ArmBag (nm, ChoseProblem p) = Right (ProblemArm nm p ())

||| Every planned arm with its rows as the union's kind asks of them.
armPlans : (rk : ArmRows) -> List1 (PlanName, ArmChoice {r} ip h) -> Either PlanRefusal (List1 (ArmPlan {r} ip h rk))
armPlans rk (a ::: as) = case (armPlan rk a, traverse (armPlan rk) as) of
  (Right x, Right xs) => Right (x ::: xs)
  (Left why, _) => Left why
  (_, Left why) => Left why
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Two arms' costs side by side: the larger class and worst rows, the other counts summed, the structural codes in
||| order. Monotone in each argument under Plan.Enumerate.costDominates (maxima, sums, and a concatenation of
||| prefix-free codes), so a combination of arms dominated by another is never the least union.
addArm : PlanCost -> PlanCost -> PlanCost
addArm a b =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkPlanCost (maxGrowth a.growth b.growth) (largerBound a.worstRows b.worstRows)
    (a.unboundedPasses + b.unboundedPasses) (a.cappedWork + b.cappedWork) (a.heapFetches + b.heapFetches)
    (a.materializations + b.materializations) (a.methodRank + b.methodRank) (a.tieBreak ++ b.tieBreak)

||| The cost of a union of planned arms: the arms' costs side by side over the union's rows; a sort to the union's
||| wanted order above it (n log n over unbounded rows).
unionCost : List PlanCost -> CardBound -> Bool -> PlanCost
unionCost cs rows sorted =
  let base = foldl addArm (MkPlanCost OConst rows 0 0 0 0 0 []) cs
   in if andB sorted (not (isBounded rows))
        then { growth := maxGrowth base.growth ONLogN, unboundedPasses := S base.unboundedPasses
             , materializations := S base.materializations } base
        else base

||| The plan of a semijoin over a union split into disjoint arms (C-OPT's split, printed as UNION ALL): each arm planned
||| alone, every plan name across the arms and their fences distinct; the union's rows bounded by the sum of the arms'
||| (Analysis.Bounds' boundSum); its order the wanted labels' (a sort above the union); its rows kind its left side's,
||| with that side's proof at quantity 0.
export
selectArms :
  (h : Heading) -> (arms : List1 (ArmInput h)) -> (order : List (SqlIdent, SortDir)) ->
  (rk : RowsKind) -> (0 d : RowsDistinct rk) ->
  Either PlanRefusal (PlanEntry h)
selectArms h arms order rk d =
  case armFaults of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] => case planArms (forget arms) of
        Left why => Left why
        Right [] => Left (NoCompletePlan TopRegion)
        Right (firstArm :: restArms) =>
          let rowsOfArm = \fr : List1 (Bits32, ProblemPlan h) => (snd (head fr)).top.rows
              bound = foldl (\b, fr => boundSum b (rowsOfArm fr)) (rowsOfArm firstArm) restArms
              combos = foldl extend (map (\np => ([np], (snd np).top.cost)) (forget firstArm)) restArms
           in case combos of
                [] => Left (NoCompletePlan TopRegion)
                (c :: cs) =>
                  let finalCost = \combo : (List (Bits32, ProblemPlan h), PlanCost) =>
                                    unionCost (map (\np => (snd np).top.cost) (fst combo)) bound (not (isNil order))
                      best = leastOf finalCost (c ::: cs)
                   in case fst best of
                        [] => Left (NoCompletePlan TopRegion)
                        (first :: rest) =>
                          let planned = first ::: rest
                              names = concatMap (\np => fst np :: map (\fp => fp.fence.name) (snd np).fences) (first :: rest)
                           in case filter (\nm => length (filter (== nm) names) > 1) names of
                                (nm :: _) => Left (ProblemMalformed (PlanNameTwice nm ::: []))
                                [] => Right (MkPlanEntry (UnionAllArms planned order rk) bound [] (finalCost best)
                                              (concatMap (\np => seeksOf (snd np).top (snd np).fences) (first :: rest)) d)
  where
    labelsOf : ArmInput h -> List SqlIdent
    labelsOf a = map fst a.sql.select

    ||| Every arm selects the first arm's labels in its order, no arm orders itself (the union is sorted once, above the
    ||| append), and the union is ordered only by labels it selects.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkPlanCost (maxGrowth a.growth b.growth) (largerBound a.worstRows b.worstRows) (addWork a.work b.work)
    (a.unboundedPasses + b.unboundedPasses) (a.cappedWork + b.cappedWork) (a.heapFetches + b.heapFetches)
    (a.materializations + b.materializations) (a.methodRank + b.methodRank) (armsKey a.tieBreak b.tieBreak)

||| Whether a union is sorted above its arms: to remove duplicates or to deliver a wanted order, or not at all.
data UnionSort = SortedUnion | AppendedUnion

||| A union removing duplicates is sorted; a union of all rows is sorted only to a wanted order.
unionSortOf : UnionKind -> List (SqlIdent, SortDir) -> UnionSort
unionSortOf UnionDistinct _ = SortedUnion
unionSortOf UnionAll (_ :: _) = SortedUnion
unionSortOf UnionAll [] = AppendedUnion

||| The cost of a union of planned arms: the arms' costs side by side over the union's rows; a sort to the union's
||| wanted order above it (sortedGrowth over unbounded rows).
unionCost : List PlanCost -> CardBound -> UnionSort -> PlanCost
unionCost cs rows how =
  let base = foldl addArm (MkPlanCost OConst rows noWork 0 0 0 0 0 (ArmsKey [])) cs
   in case (how, rowsClass rows) of
        (SortedUnion, UnboundedRows) =>
          { growth := sortedGrowth base.growth, unboundedPasses := S base.unboundedPasses
          , materializations := S base.materializations } base
        (SortedUnion, BoundedRows) => base
        (AppendedUnion, _) => base

||| The plan of a union of rules or a split semijoin: each arm planned
||| alone, every plan name across the arms and their fences distinct; the union's rows bounded by the sum of the arms'
||| (Analysis.Bounds' boundSum); its order the wanted labels'. Charge for duplicate removal even without an order.
export
selectArms :
  (h : (Heading r)) -> (arms : List1 (ArmInput {r} ip h)) -> (order : List (SqlIdent, SortDir)) -> RowLimit r ->
  (rk : ArmRows) -> Either PlanRefusal (PlanEntry {r} ip h)
selectArms {r} h arms order limit rk =
  case armFaults of
    (f :: fs) => Left (ProblemMalformed (f ::: fs))
    [] => case planArms arms of
        Left why => Left why
        Right (firstArm ::: restArms) =>
          let rowsOfArm = \fr : List1 (PlanName, ArmChoice ip h) => choiceRows (snd (head fr))
              bound = foldl (\b, fr => boundSum b (rowsOfArm fr)) (rowsOfArm firstArm) restArms
              combos = foldl extend (map (\np => (np ::: [], choiceCost (snd np))) firstArm) restArms
              finalCost = \combo : (List1 (PlanName, ArmChoice ip h), PlanCost) =>
                            unionCost (map (\np => choiceCost (snd np)) (forget (fst combo))) bound
                              (unionSortOf (unionKind rk) order)
              best = leastOf finalCost combos
              planned = fst best
              names = concatMap (\np => fst np :: choiceFences (snd np)) (forget planned)
           in case filter (\nm => length (filter (== nm) names) > 1) names of
                (nm :: _) => Left (ProblemMalformed (PlanNameTwice nm ::: []))
                [] => map (\aps => MkPlanEntry (UnionArms rk aps order limit)) (armPlans rk planned)
  where
    labelsOf : ArmInput {r} ip h -> List SqlIdent
    labelsOf a = map fst (armSql a).select

    ||| Every arm selects the first arm's labels in its order, no arm of an unlimited union orders itself (the union is
    ||| sorted once, above the append; a limited union's arms are ordered and cut, merged by their order), and the union
    ||| is ordered only by labels it selects.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    armFaults : List ProblemFault
    armFaults =
      let first = labelsOf (head arms)
       in concatMap (\a => (if labelsOf a == first then [] else [ArmLabelsDiffer a.name])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                            ++ (if isNil a.problem.top.want then [] else [ArmOrdered a.name])) (forget arms)
          ++ (if all (\od => elem (fst od) first) order then [] else [OrderLabelUnknown])

    ||| Each arm's frontier of plans.
    planArms : List (ArmInput h) -> Either PlanRefusal (List (List1 (Bits32, ProblemPlan h)))
    planArms [] = Right []
    planArms (a :: as) =
      case planProblem a.problem a.sql of
        Left why => Left why
        Right pps => case planArms as of
          Left why => Left why
          Right ps => Right (map (\pp => (a.name, replace {p = ProblemPlan} a.outIs pp.planned)) pps :: ps)

    ||| The combinations of the arms so far extended by one more arm's frontier, each combination's cost the arms' side
    ||| by side, those another dominates dropped (addArm is monotone, and the union's sort depends only on its rows).
    extend : List (List (Bits32, ProblemPlan h), PlanCost) -> List1 (Bits32, ProblemPlan h)
          -> List (List (Bits32, ProblemPlan h), PlanCost)
    extend combos arm =
      foldl keep [] [ (fst c ++ [np], addArm (snd c) (snd np).top.cost) | c <- combos, np <- forget arm ]
      where
        keep : List (List (Bits32, ProblemPlan h), PlanCost) -> (List (Bits32, ProblemPlan h), PlanCost)
            -> List (List (Bits32, ProblemPlan h), PlanCost)
        keep fr x = if any (\y => costDominates (snd y) (snd x)) fr then fr
                    else x :: filter (\y => not (costDominates (snd x) (snd y))) fr

-- ---------------------------------------------------------------------------------------------------------------
-- Narrow and wide plans.

||| Where a statement may switch plans at the call: none, or at the length of array parameter `array` (its `ANY($n)`
||| length, exact and O(1) at the call site): narrow while the length is at most `cap`, wide past it, `cap` (at least 1)
||| from the schema's declared density bound.
public export
data SwitchPoint : Type where
  NoSwitch : SwitchPoint
  SwitchAt : (array : String) -> (cap : Nat) -> (0 positive : LeNat 1 cap) -> SwitchPoint

||| A statement's plans: one, or a narrow plan for at most `cap` array elements and a wide one past it.
public export
data CallPlans : Heading -> Type where
  OnePlan : PlanEntry h -> CallPlans h
  NarrowWide : (array : String) -> (cap : Nat) -> (narrow : PlanEntry h) -> (wide : PlanEntry h) -> CallPlans h

||| A bound with array parameter `array`'s length counted as a table's size: the wide plan's view for choosing its
||| joins, where the array may be as long as the relation it probes. Never a row bound of the result: the wide entry
||| reports the narrow one's (the result's rows do not depend on the plan).
widen : String -> CardBound -> CardBound
widen a b =
  let hits = length (filter (== a) b.arrays)
   in { arrays := filter (\x => not (x == a)) b.arrays
      , tables := { num := b.tables.num + hits * b.tables.den } b.tables } b

||| A region seen wide. Built by its constructor, so its output heading and rows kind are the region's own by
||| definition.
widenRegion : String -> JoinRegion -> JoinRegion
widenRegion a r =
  MkJoinRegion r.output (\s, q => widen a (r.rowsOf s q)) r.rels r.edges r.locals r.constants r.want r.limit r.rowsKind

widenProblem : String -> Problem -> Problem
widenProblem a p = MkProblem (widenRegion a p.top) (map (\f => { region := widenRegion a f.region } f) p.fences)

||| An entry's plans' structural codes (each fence's and the top's, with what runs above each).
codeOf : PlanEntry h -> List Nat
codeOf e = concatMap (\ap => concatMap regionCode (map (.chosen) (snd ap).fences) ++ regionCode (snd ap).top)
                     (problemsOf e.node)
  where
    regionCode : RegionPlan -> List Nat
    regionCode rp = planCode rp.plan ++ (case rp.sort of
                                           Unsorted => [0]
                                           SortTo _ => [1])

||| A statement's plans: at a switch point, the narrow plan (the array's length a parameter factor) and the wide plan
||| (its length a table's size), split only when they differ; one plan otherwise, reporting the wide view's cost, the
||| one it runs at for any length.
export
selectCallPlans :
  (p : Problem) -> RegionSql -> (0 d : RowsDistinct p.top.rowsKind) -> SwitchPoint ->
  Either PlanRefusal (CallPlans p.top.output)
selectCallPlans p sql d NoSwitch =
  map OnePlan (selectPlan p sql d)
selectCallPlans p sql d (SwitchAt a cap _) =
  case selectPlan p sql d of
    Left why => Left why
    Right narrow =>
      case selectPlan (widenProblem a p) sql d of
        Left why => Left why
        Right wide =>
          if codeOf narrow == codeOf wide
            then Right (OnePlan ({ cost := wide.cost } narrow))
            else Right (NarrowWide a cap narrow ({ bound := narrow.bound } wide))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                            ++ (case (ordersItself a, limit) of
                                  (False, _) => []
                                  (True, FirstRows _) => []
                                  (True, AllRows) => [ArmOrdered a.name])) (forget arms)
          ++ (if all (\od => elem (fst od) first) order then [] else [OrderLabelUnknown])

    ||| One arm's frontier of plans: its problem's, or its one row.
    planArm : ArmInput {r} ip h -> Either PlanRefusal (List1 (PlanName, ArmChoice {r} ip h))
    planArm a = case a.body of
      ProblemBody p => map (map (\pp => (a.name, ChoseProblem (replace {p = ProblemPlan ip} p.outIs pp.planned)))) (planProblem p.problem p.sql p.distinct)
      RowBody row => Right ((a.name, ChoseRow row) ::: [])

    ||| Each arm's frontier of plans, in the arms' order.
    planArms : List1 (ArmInput {r} ip h) -> Either PlanRefusal (List1 (List1 (PlanName, ArmChoice {r} ip h)))
    planArms (a ::: as) = case planArm a of
      Left why => Left why
      Right p => map (p :::) (traverse planArm as)

    ||| The combinations of the arms so far extended by one more arm's frontier, each combination's cost the arms' side
    ||| by side, those another dominates dropped (addArm is monotone, and the union's sort depends only on its rows).
    extend : List1 (List1 (PlanName, ArmChoice {r} ip h), PlanCost) -> List1 (PlanName, ArmChoice {r} ip h)
          -> List1 (List1 (PlanName, ArmChoice {r} ip h), PlanCost)
    extend combos arm =
      let (x ::: xs) = map (\cn => (snoc1 (fst (fst cn)) (snd cn), addArm (snd (fst cn)) (choiceCost (snd (snd cn)))))
                           (combos `cross` arm)
       in foldl keep (x ::: []) xs
      where
        snoc1 : List1 a -> a -> List1 a
        snoc1 (y ::: ys) z = y ::: (ys ++ [z])

        cross : List1 b -> List1 c -> List1 (b, c)
        cross (b ::: bs) cs = case map (\c => (b, c)) cs of
          (p ::: ps) => p ::: (ps ++ [ (b', c) | b' <- bs, c <- forget cs ])

        keep : List1 (List1 (PlanName, ArmChoice {r} ip h), PlanCost) -> (List1 (PlanName, ArmChoice {r} ip h), PlanCost)
            -> List1 (List1 (PlanName, ArmChoice {r} ip h), PlanCost)
        keep fr x = if any (\y => costDominates (snd y) (snd x)) (forget fr) then fr
                    else x ::: filter (\y => not (costDominates (snd x) (snd y))) (forget fr)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
