||| The Idris API's update programs (the TypeScript API's `g.updateProgram`): changes to relations (insert, put,
||| update, delete) whose tuples are a relation parameter of the program or a rule's, each guarded by predicates over
||| the written tuple, the parameters and the claims, and read-backs. `call` installs the program as one function called
||| once; `load` copies its relation parameters in by COPY and applies them in one call.
module Grizzle.Edsl.Write

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Rule
import Grizzle.Edsl.Query
import Grizzle.Edsl.Constraint

%default total

namespace Mode
  ||| Once per call (`g.call`).
  public export
  call : ProgramMode
  call = ModeCall

  ||| Its relation parameters loaded by COPY, then applied in one call (`g.load`).
  public export
  load : ProgramMode
  load = ModeLoad

-- ---------------------------------------------------------------------------------------------------------------
-- Relation parameters of a change's tuples

callerWritten : Outcome BaseAttributeDesc -> List (Outcome AttributeDesc)
callerWritten (Done (MkBaseAttribute n t WritingCaller)) = [Done (MkAttribute n t)]
callerWritten (Done _) = []
callerWritten (Refused rs) = [Refused rs]
callerWritten (Internal i) = [Internal i]

inKey : List Name -> Outcome BaseAttributeDesc -> List (Outcome AttributeDesc)
inKey key (Done (MkBaseAttribute n t _)) = if any (\k => text k == text n) key then [Done (MkAttribute n t)] else []
inKey _ (Refused rs) = [Refused rs]
inKey _ (Internal i) = [Internal i]

headingOf : DeclPath -> List (Outcome AttributeDesc) -> Outcome (NonEmpty AttributeDesc)
headingOf at [] = refuseAt at (NothingGiven RelationParameterAttributes)
headingOf _ (a :: rest) = gatherNE id (MkNonEmpty a rest)

||| `tuplesOf "tuples" Alignment` (`{ tuples: g.tuplesOf(Alignment) }`): a relation parameter of the tuples an insert,
||| put or update writes to the relation, its heading the attributes the relation's caller writes.
export
tuplesOf : (s : String) -> {auto 0 named : followsNameRule (nameRule s) = True} -> Relation m h -> {auto 0 _ : Written m} -> RelationParam h
tuplesOf s r =
  MkRelationParam (MkQualName (schema (relationQual r)) (MkUserName s named)) (relationTyped r) (\at => headingOf at (concatMap callerWritten (relationBase r)))
    (MkUses [] [] [relationQual r])

||| `keysOf "keys" R` (`g.keysOf(R)`): a relation parameter of the keys a delete removes from a mutable relation.
export
keysOf : (s : String) -> {auto 0 named : followsNameRule (nameRule s) = True} -> Relation Mutable h -> RelationParam h
keysOf s r =
  MkRelationParam (MkQualName (schema (relationQual r)) (MkUserName s named)) (relationTyped r) (\at => headingOf at (concatMap (inKey (relationKey r)) (relationBase r)))
    (MkUses [] [] [relationQual r])

-- ---------------------------------------------------------------------------------------------------------------
-- Changes

||| Where a change's tuples come from: a relation parameter of the program, or a rule's.
public export
interface ChangeTuples (0 a : Type) (0 ps : RelHeading) | a where
  tuplesDesc : a -> DeclPath -> Outcome TuplesDesc
  tuplesUses : a -> Uses

public export
ChangeTuples (RelationParam h) ps where
  tuplesDesc p at = mapOutcome TuplesParam (nameOf at BearsRelationParameter (name (paramQual p)).userNameText)
  tuplesUses p = paramUses p

public export
ChangeTuples (Rule ps h) ps where
  tuplesDesc r at = mapOutcome (\d => TuplesExpr (RelRules (MkNonEmpty d []))) (ruleDesc r at)
  tuplesUses r = ruleUses r

||| A step of an update program over parameters `ps`: a change, or a read-back.
public export
data Step : (0 ps : RelHeading) -> Type where
  ChangeStep : (DeclPath -> Outcome ChangeDesc) -> Uses -> Step ps
  ReadBackStep : (DeclPath -> Outcome ReadBackDesc) -> Uses -> Step ps

||| A change's guards: over the written tuple, the program's parameters and the claims (`.where((row, j) => pred)`).
public export
Guards : RelHeading -> RelHeading -> Type
Guards h ps = Row (InGuard h ps) h -> Params (InGuard h ps) ps -> List (Expr (InGuard h ps) EBool)

change : ChangeOp -> ChangeTuples a ps => Relation m h -> a -> Guards h ps -> Step ps
change op r tuples guards =
  let gs = guards WrittenRow GuardParams in
  ChangeStep
    (\at => lift3 (\rn, ts, g => oneBranch op rn ts g) (relationName r) (tuplesDesc tuples at) (gatherAll (exprDesc at) gs))
    (MkUses [] [] [relationQual r] <+> tuplesUses {ps} tuples <+> concatMap (\e => uses (built e)) gs)

||| `insert Alignment tuples (\t, p => [semijoin Item ...])` (`u.insert(R, tuples).where(...)`).
export
insert : ChangeTuples a ps => Relation m h -> {auto 0 _ : Written m} -> a -> Guards h ps -> Step ps
insert r = change ChangeInsert r

||| Insert, or replace the tuple of the same key (`u.put`).
export
put : ChangeTuples a ps => Relation m h -> {auto 0 _ : Written m} -> a -> Guards h ps -> Step ps
put r = change ChangePut r

||| Update the tuples of the given keys, of a mutable relation (`u.update`).
export
update : ChangeTuples a ps => Relation Mutable h -> a -> Guards h ps -> Step ps
update = change ChangeUpdate

||| Delete the tuples of the given keys, of a mutable relation (`u.delete`).
export
delete : ChangeTuples a ps => Relation Mutable h -> a -> Guards h ps -> Step ps
delete = change ChangeDelete

||| A read-back (`u.readBack(name, read)`): a read the program answers with after its changes.
export
readBack : String -> RelExpr ps h -> Step ps
readBack s e = ReadBackStep (\at => lift2 MkReadBack (nameOf at BearsReadBack s) (relExprDesc e at)) (relExprUses e)

-- ---------------------------------------------------------------------------------------------------------------
-- Update programs

||| An outcome the program's caller handles: a constraint its changes may raise, answered as the named arm with its HTTP status.
public export
data ExpectedOutcome : Type where
  MkExpectedOutcome : Constraint q -> (arm : String) -> ExpectedStatus -> ExpectedOutcome

||| `expected alignedItem "unknownItem"` (`g.expected`, status 200).
export
expected : Constraint q -> String -> ExpectedOutcome
expected c arm = MkExpectedOutcome c arm ExpectedOk

||| `withStatus ExpectedNotFound (expected alignedItem "unknownItem")` (`g.expectedRefusal`, explicit HTTP refusal status).
export
withStatus : ExpectedStatus -> ExpectedOutcome -> ExpectedOutcome
withStatus st (MkExpectedOutcome c arm _) = MkExpectedOutcome c arm st

expectedDesc : DeclPath -> ExpectedOutcome -> Outcome ExpectedDesc
expectedDesc at (MkExpectedOutcome c arm status) =
  mapOutcome (\(cn, an) => MkExpected cn an status) (both (constraintName c) (nameOf at BearsExpectedArm arm))

-- No two expected outcomes of one arm or one constraint.
distinctExpected : DeclPath -> List ExpectedDesc -> Outcome (List ExpectedDesc)
distinctExpected at es =
  andThen (distinctAttributes at (map (\(MkExpected _ a _) => text a) es)) (\_ =>
    mapOutcome (\_ => es) (distinctAttributes at (map (\(MkExpected c _ _) => text c) es)))

||| An update program reading layer `sn`, with parameters `ps`.
public export
record UpdateProgram (0 q : QualName) (0 ps : RelHeading) where
  constructor MkUpdateProgramDecl
  programName : Outcome Name
  programDecl : Declared

changesOf : List (Step ps) -> List (DeclPath -> Outcome ChangeDesc)
changesOf [] = []
changesOf (ChangeStep c _ :: rest) = c :: changesOf rest
changesOf (ReadBackStep _ _ :: rest) = changesOf rest

readBacksOf : List (Step ps) -> List (DeclPath -> Outcome ReadBackDesc)
readBacksOf [] = []
readBacksOf (ReadBackStep r _ :: rest) = r :: readBacksOf rest
readBacksOf (ChangeStep _ _ :: rest) = readBacksOf rest

stepUses : Step ps -> Uses
stepUses (ChangeStep _ u) = u
stepUses (ReadBackStep _ u) = u

||| `align = updateProgram Qti call (params NoParams [] [MkAnyRelationParam tuples]) [insert ...] [expected ...]`
||| (`g.updateProgram(name, layer, g.call, g.transition(layer).params({...}).changes((u, p) => [...]), [...])`): at least one change.
export
updateProgram :
  {q : QualName} -> Layer (schema q) -> ProgramMode -> {ps : RelHeading} -> Params' ps -> List (Step ps) ->
  List ExpectedOutcome -> UpdateProgram q ps
updateProgram _ mode ps steps outcomes =
  let at = pathOf DeclUpdateProgram q
      n = nameOf at BearsUpdateProgram (name q).userNameText
      changes = case changesOf steps of
                  [] => refuseAt at (NothingGiven (UpdateProgramChanges q))
                  (c :: cs) => gatherNE (\f => f at) (MkNonEmpty c cs)
      readBacks = andThen (gatherAll (\f => f at) (readBacksOf steps))
                    (\rs => mapOutcome (const rs) (distinctAttributes at (map (\(MkReadBack rn _) => text rn) rs)))
      outcomes' = andThen (gatherAll (expectedDesc at) outcomes) (distinctExpected at) in
  MkUpdateProgramDecl n
    (MkDecl at
      (Done (\nm, pd, cs, rbs, es => NodeUpdateProgram (oneStratumProgram nm mode pd cs rbs es []))
        <**> n <**> paramDescs at ps <**> changes <**> readBacks <**> outcomes')
      (paramsUses ps <+> concatMap stepUses steps))
