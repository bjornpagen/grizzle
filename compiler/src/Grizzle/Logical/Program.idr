||| A program's logical IR: a read's nested plan and paging, or a write's strata and read-backs, with the passes that
||| walk every relation a program evaluates. Built only by the program checker's one walk (Check.Program); every later
||| pass (the optimizer, access, lowering) reads and rewrites it.
module Grizzle.Logical.Program

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Scan

%default total

||| A read's paging: none, or a page form. A page's key is its root's ResultOrder (the order its rows leave the
||| database in), stated once on the root's NestedPlan, so the page and the result can never order differently.
public export
data PageSpec : Type where
  Unpaged : PageSpec
  Paged : PageForm -> PageSpec

||| A nested plan with its result type.
public export
record SomePlan {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkSomePlan
  planTy : (OutTy r)
  somePlan : NestedPlan {r} renv cenv planTy


||| A read program: its nested plan over the state, and its paging.
||| What a read's call holds (Desc PremiseDesc): nothing (its parameters are the caller's), or a row of the relation,
||| read by the read's atom 0 at its key, which its parameters bind (a den task's input row, under its claim).
public export
data ReadPremise = NoPremise | HeldRow QualName

||| What a read carries for cardinality proof before its non-stored derived relations are unfolded: none for a Many or
||| unpremised read (`UnfoldedView`), or the read's root built with derived relations kept as atoms (`PreservedDerived`)
||| so Analysis.Cardinality sees derived relations read as atoms rather than their unfolded definitions.
public export
data CardinalityView : (0 r : Roster) -> Type where
  UnfoldedView : CardinalityView r
  PreservedDerived : SomeRel r -> CardinalityView r

public export
record ReadIR (0 r : Roster) where
  constructor MkReadIR
  readPath : DeclPath
  readAt : JsonPath
  readCardinality : Cardinality
  readParams : List (ParamSpec r)
  readTy : (OutTy r)
  readPlan : NestedPlan {r} [] [] readTy
  readPage : PageSpec
  ||| Its gates: predicates over the caller's claims and literals in the empty context (as a write's), checked by the
  ||| read's call before its statement runs: a caller failing one is refused NotPermitted, never answered fewer rows.
  readGates : List (Expr {r} [] TyBool)
  ||| The relations the read declares it reads whole (Logical.Scan).
  readScans : DeclaredScans
  ||| The row its call holds, the premise a proof of at least one row rests on (Desc PremiseDesc).
  readPremise : ReadPremise
  ||| The read's root before non-stored derived relations are unfolded, for Analysis.Cardinality.
  readCardinalityView : CardinalityView r

public export
data LogicalProgram : (0 r : Roster) -> Type where
  ReadLogical : (ReadIR r) -> (LogicalProgram r)
  WriteLogical : (WriteIR r) -> (LogicalProgram r)

export
programPath : (LogicalProgram r) -> DeclPath
programPath (ReadLogical r) = readPath r
programPath (WriteLogical w) = path w

export
programAt : (LogicalProgram r) -> JsonPath
programAt (ReadLogical r) = readAt r
programAt (WriteLogical w) = at w

mutual
  ||| Every relation of a nested plan, each under the rows of its ancestors.
  export
  nestedRoots : (renv : List (Heading r)) -> (cenv : List (Heading r)) -> (t : (OutTy r)) -> NestedPlan {r} renv cenv t -> List (SomeRel r)
  nestedRoots renv cenv (OutNode h cs) (MkNestedPlan root _ kids) = MkSomeRel renv cenv h root :: kidRoots renv (h :: cenv) cs kids

  kidRoots : (renv : List (Heading r)) -> (ctx : List (Heading r)) -> (cs : List (OutChild r)) -> Children {r} renv ctx cs -> List (SomeRel r)
  kidRoots _ _ [] NoChildren = []
  kidRoots renv ctx (MkOutChild _ _ t :: cs) (Child _ _ p ks) = nestedRoots renv ctx t p ++ kidRoots renv ctx cs ks

||| Every relation a program evaluates: a read's plan (every nesting depth), a write's inputs, guards and read-backs, and its outcome arms.
export
programTerms : (LogicalProgram r) -> List (SomeRel r)
programTerms (ReadLogical r) = nestedRoots [] [] (readTy r) (readPlan r)
programTerms (WriteLogical w) =
  writeReads w ++ concatMap (\(MkReadBack _ t p) => nestedRoots w.letEnv [] t p) (readBacks w)
  ++ map (\a => MkSomeRel [] [] a.preHead a.preRel) w.preState
  ++ map (\a => MkSomeRel [] [] a.armHead a.armRel) (answerArms w.outcome)

||| A pass over one relation under the lets `renv`: the relation replaced, and a log.
public export
0 VisitIn : (r : Roster) -> List (Heading r) -> Type -> Type
VisitIn r renv a = {0 cenv : List (Heading r)} -> {0 h : (Heading r)} -> Rel renv cenv h -> Outcome (Rel renv cenv h, List a)

||| A pass over one relation of a read: the relation replaced, and a log.
public export
0 Visit : Roster -> Type -> Type
Visit r a = VisitIn r [] a

||| A pass over one relation of any program, under any lets (a write's changes read its lets).
public export
0 VisitAll : Roster -> Type -> Type
VisitAll r a = {0 renv, cenv : List (Heading r)} -> {0 h : (Heading r)} -> Rel renv cenv h -> Outcome (Rel renv cenv h, List a)

mutual
  travPlan : VisitIn r renv a -> NestedPlan {r} renv cenv t -> Outcome (NestedPlan renv cenv t, List a)
  travPlan f (MkNestedPlan root o kids) = andThen (f root) (\rr =>
    mapOutcome (\kr => (MkNestedPlan (Builtin.fst rr) o (Builtin.fst kr), Builtin.snd rr ++ Builtin.snd kr)) (travKids f kids))

  travKids : VisitIn r renv a -> Children {r} renv ctx cs -> Outcome (Children renv ctx cs, List a)
  travKids _ NoChildren = Done (NoChildren, [])
  travKids f (Child n c p ks) = andThen (travPlan f p) (\pr =>
    mapOutcome (\kr => (Child n c (Builtin.fst pr) (Builtin.fst kr), Builtin.snd pr ++ Builtin.snd kr)) (travKids f ks))

travList : (x -> Outcome (x, List a)) -> List x -> Outcome (List x, List a)
travList _ [] = Done ([], [])
travList g (x :: xs) = andThen (g x) (\xr => mapOutcome (\rr => (Builtin.fst xr :: Builtin.fst rr, Builtin.snd xr ++ Builtin.snd rr)) (travList g xs))

travChange : VisitAll r a -> (Change r ls) -> Outcome ((Change r ls), List a)
travChange f (MkChange op th tref ih irel gs asg) = andThen (f irel) (\ir =>
  mapOutcome (\gr => (MkChange op th tref ih (Builtin.fst ir) (Builtin.fst gr) asg, Builtin.snd ir ++ Builtin.snd gr)) (travList guard gs))
  where
    guard : RowPred {r} ih -> Outcome (RowPred ih, List a)
    guard (MkRowPred ph body) = mapOutcome (\br => (MkRowPred ph (Builtin.fst br), Builtin.snd br)) (f body)

||| Every relation of a read replaced by a pass, at every nesting depth: the read stays a read.
export
traverseReadRels : Visit r a -> (ReadIR r) -> Outcome ((ReadIR r), List a)
traverseReadRels f (MkReadIR p at card ps ty plan pg gs sc pr cv) = mapOutcome (\x => (MkReadIR p at card ps ty (Builtin.fst x) pg gs sc pr cv, Builtin.snd x)) (travPlan f plan)

||| Every relation of a program replaced by a pass, in `programTerms`' order: a read's plan at every nesting depth, a
||| write's inputs and guards, then its read-backs.
export
traverseProgramRels : VisitAll r a -> (LogicalProgram r) -> Outcome ((LogicalProgram r), List a)
traverseProgramRels f (ReadLogical r) = mapOutcome (\(r', l) => (ReadLogical r', l)) (traverseReadRels (\q => f q) r)
traverseProgramRels f (WriteLogical (MkWriteIR p at md ps le lts sts rbs gs egs wr es pre o)) =
  andThen (travLets lts) (\(lts', l0) =>
  andThen (travList stratum sts) (\(sts', l1) =>
  andThen (travList readBack rbs) (\(rbs', l2) =>
  andThen (travList eraseGuard egs) (\(egs', l3) =>
  andThen (travList preArm pre) (\(pre', l4) =>
    mapOutcome (\(o', l5) => (WriteLogical (MkWriteIR p at md ps le lts' sts' rbs' gs egs' wr es pre' o'), l0 ++ l1 ++ l2 ++ l3 ++ l4 ++ l5))
      (answer o))))))
  where
    eraseGuard : EraseGuard r -> Outcome (EraseGuard r, List a)
    eraseGuard (MkEraseGuard c g b bc h v) = mapOutcome (\(v', ls) => (MkEraseGuard c g b bc h v', ls)) (f v)
    travLets : Lets r ls -> Outcome (Lets r ls, List a)
    travLets NoLets = Done (NoLets, [])
    travLets (LetThen rest k lat h body) = andThen (travLets rest) (\(rest', l1) =>
      mapOutcome (\(body', l2) => (LetThen rest' k lat h body', l1 ++ l2)) (f body))
    stratum : (Stratum r le) -> Outcome ((Stratum r le), List a)
    stratum (MkStratum c cs) = andThen (travChange f c) (\(c', l1) =>
      mapOutcome (\(cs', l2) => (MkStratum c' cs', l1 ++ l2)) (travList (travChange f) cs))
    readBack : (ReadBack r le) -> Outcome ((ReadBack r le), List a)
    readBack (MkReadBack n t p) = mapOutcome (\(p', l) => (MkReadBack n t p', l)) (travPlan (\q => f q) p)
    preArm : PreStateArm r w' -> Outcome (PreStateArm r w', List a)
    preArm (MkPreStateArm n k h t) = mapOutcome (\(t', l) => (MkPreStateArm n k h t', l)) (f t)
    arm : OutcomeArm r w' -> Outcome (OutcomeArm r w', List a)
    arm (MkOutcomeArm n h t) = mapOutcome (\(t', l) => (MkOutcomeArm n h t', l)) (f t)
    -- the last arm rewritten keeps its proof of one row, decided again over the rewritten term
    answer : WriteAnswer r w' -> Outcome (WriteAnswer r w', List a)
    answer AnswersCommit = Done (AnswersCommit, [])
    answer (AnswersArms as l _) = andThen (travList arm as) (\(as', l1) => andThen (arm l) (\(l', l2) =>
      case yieldsOne l'.armRel of
        YieldsOneRow p => Done (AnswersArms as' l' p, l1 ++ l2)
        MayYieldNone => Internal (MkIce InLogicalBuild (Rejected TotalityLost (SubjectNode at)))))

