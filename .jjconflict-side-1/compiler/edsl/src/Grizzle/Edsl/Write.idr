<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The Idris API's update programs: changes to relations (insert, put, update, delete) whose tuples come from a
||| relation parameter or a relation expression, each guarded by predicates over the written tuple, the parameters and
||| the claims, and read-backs. An update program is one program: `call` installs it as one function called once,
||| `load` copies its relation parameters in by COPY and applies them in one call.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris API's update programs (the TypeScript API's `g.updateProgram`): changes to relations (insert, put,
||| update, delete) whose tuples are a relation parameter of the program or a rule's, each guarded by predicates over
||| the written tuple, the parameters and the claims, and read-backs. `call` installs the program as one function called
||| once; `load` copies its relation parameters in by COPY and applies them in one call.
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
module Grizzle.Edsl.Write

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Edsl.Rule
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Edsl.Rule
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Edsl.Rule
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Edsl.Rule
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Edsl.Query
import Grizzle.Edsl.Constraint

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The write modes a relation may be inserted into: a base relation's (a derived relation's tuples are its body's).
public export
data Inserts : WriteMode -> Type where
  InsertsInsertOnly : Inserts InsertOnly
  InsertsMutable : Inserts Mutable

||| Where a change's tuples come from: a relation parameter of the program (its heading the attributes the caller gives,
||| or the key's for a delete), or a relation expression over the program's parameters, of whatever heading the change
||| needs (the caller's attributes, the key, the key and the attributes updated: the engine checks it).
public export
data Tuples : (0 ps : Heading) -> Type where
  FromInput : String -> Tuples ps
  FromQuery : RelExpr ps out -> Tuples ps

||| One change of an update program over parameters `ps`, to a relation of any layer the program's layer reaches (the
||| engine checks the reach).
public export
record Change (0 ps : Heading) where
  constructor MkChangeDecl
  ||| The change, and the relation parameter it adds to the program's parameters (if its tuples are one).
  changeDesc : DeclPath -> Outcome (ChangeDesc, List ParamDesc)

-- The relation's name, and the attributes a relation parameter of `op` over it holds: the caller's attributes, or
-- the key's for a delete.
inputHeading : DeclPath -> ChangeOp -> RelationDesc -> Outcome (Name, NonEmpty AttributeDesc)
inputHeading at op (MkRelation rn key (DefinitionBase _ attrs)) =
  case filter (wanted op key) (neToList attrs) of
    (a :: as) => Done (rn, MkNonEmpty (plain a) (map plain as))
    [] => refuseAt at (NothingGiven "the attributes of a relation parameter")
  where
    plain : BaseAttributeDesc -> AttributeDesc
    plain (MkBaseAttribute n t _) = MkAttribute n t
    inKey : Name -> List Name -> Bool
    inKey _ [] = False
    inKey n (k :: ks) = if text n == text k then True else inKey n ks
    wanted : ChangeOp -> NonEmpty Name -> BaseAttributeDesc -> Bool
    wanted ChangeDelete k (MkBaseAttribute n _ _) = inKey n (neToList k)
    wanted _ _ (MkBaseAttribute _ _ WritingCaller) = True
    wanted _ _ _ = False
inputHeading _ _ (MkRelation _ _ (DefinitionDerived _ _)) =
  Internal (MkIce "Edsl: a change's relation parameter over a derived relation (Inserts and Mutable exclude it)")

change : ChangeOp -> Relation sn wm su h -> Tuples ps -> List (Expr (InGuard h ps) TyBool) -> Change ps
change op r tuples guards = MkChangeDecl described
  where
    described : DeclPath -> Outcome (ChangeDesc, List ParamDesc)
    described at =
      let guardDescs = exprDescs guards in
      case tuples of
        FromInput p =>
          lift3 (\pn, (rn, hd), gs => (MkChange op rn (TuplesParam pn) gs, [MkParam pn (ParamRelation hd)]))
            (nameOf at "a relation parameter" p) (andThen (relationDesc r) (inputHeading at op)) guardDescs
        FromQuery e =>
          lift3 (\rn, b, gs => (MkChange op rn (TuplesExpr b) gs, [])) (relationName r) (relExprDesc e at) guardDescs

||| `insert Alignment InsertsInsertOnly (FromInput "tuples") [guard]`.
export
insert : Relation sn wm su h -> (0 _ : Inserts wm) -> Tuples ps -> List (Expr (InGuard h ps) TyBool) -> Change ps
insert r _ = change ChangeInsert r

||| Insert, or replace the tuple of the same key.
export
put : Relation sn wm su h -> (0 _ : Inserts wm) -> Tuples ps -> List (Expr (InGuard h ps) TyBool) -> Change ps
put r _ = change ChangePut r

||| Update the tuples of the given keys (a mutable relation's).
export
update : Relation sn Mutable su h -> Tuples ps -> List (Expr (InGuard h ps) TyBool) -> Change ps
update = change ChangeUpdate

||| Delete the tuples of the given keys (a mutable relation's).
export
delete : Relation sn Mutable su h -> Tuples ps -> List (Expr (InGuard h ps) TyBool) -> Change ps
delete = change ChangeDelete

||| A read-back: a relation expression the program returns after its changes.
public export
record ReadBack (0 ps : Heading) where
  constructor MkReadBackDecl
  readBackName : String
  readBackBody : DeclPath -> Outcome RelationExprDesc

export
readBack : String -> RelExpr ps h -> ReadBack ps
readBack n e = MkReadBackDecl n (relExprDesc e)

readBackDesc : DeclPath -> ReadBack ps -> Outcome ReadBackDesc
readBackDesc at rb = lift2 MkReadBack (nameOf at "a read-back" (readBackName rb)) (readBackBody rb at)

-- A program's parameters (its scalar parameters and the relation parameters its changes add) and its read-backs are
-- named once each; a name standing twice is refused (the description's sets would merge or keep both).
distinctParams : DeclPath -> List ParamDesc -> Outcome (List ParamDesc)
distinctParams at ps = mapOutcome (\_ => ps) (distinctAttributes at (map (\(MkParam n _) => text n) ps))

distinctReadBacks : DeclPath -> List ReadBackDesc -> Outcome (List ReadBackDesc)
distinctReadBacks at rs = mapOutcome (\_ => rs) (distinctAttributes at (map (\(MkReadBack n _) => text n) rs))

||| An update program of layer `sn` over scalar parameters `ps`.
public export
record UpdateProgram (0 sn : SchemaName) (0 ps : Heading) where
  constructor MkUpdateProgramDecl
  programName : Outcome Name
  updateProgramDesc : Outcome UpdateProgramDesc

||| An outcome the program's caller handles: a constraint the program may meet, by the arm that names it (the
||| TypeScript API's `{ constraint, arm }`).
public export
data Expected : Type where
  Expects : Constraint rs -> (arm : String) -> Expected

expectedDesc : DeclPath -> Expected -> Outcome ExpectedDesc
expectedDesc at (Expects c arm) =
  lift2 MkExpected (constraintName c) (nameOf at "an expected arm" arm)

-- No two expected outcomes of one arm or one constraint: the description's set would merge or keep both.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
tuplesOf : String -> Relation m h -> {auto 0 _ : Written m} -> RelationParam h
tuplesOf s r =
  MkRelationParam (MkQualName (schema (relationQual r)) s) (relationTyped r) (\at => headingOf at (concatMap callerWritten (relationBase r)))
    (MkUses [] [] [relationQual r])

||| `keysOf "keys" R` (`g.keysOf(R)`): a relation parameter of the keys a delete removes from a mutable relation.
export
keysOf : String -> Relation Mutable h -> RelationParam h
keysOf s r =
  MkRelationParam (MkQualName (schema (relationQual r)) s) (relationTyped r) (\at => headingOf at (concatMap (inKey (relationKey r)) (relationBase r)))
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
  tuplesDesc p at = mapOutcome TuplesParam (nameOf at BearsRelationParameter (name (paramQual p)))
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

||| An outcome the program's caller handles: a constraint its changes may raise, answered as the named arm.
public export
data ExpectedOutcome : Type where
  MkExpectedOutcome : Constraint q -> (arm : String) -> ExpectedOutcome

||| `expected alignedItem "unknownItem"` (`g.expected`).
export
expected : Constraint q -> String -> ExpectedOutcome
expected = MkExpectedOutcome

expectedDesc : DeclPath -> ExpectedOutcome -> Outcome ExpectedDesc
expectedDesc at (MkExpectedOutcome c arm) = lift2 MkExpected (constraintName c) (nameOf at BearsExpectedArm arm)

-- No two expected outcomes of one arm or one constraint.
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
distinctExpected : DeclPath -> List ExpectedDesc -> Outcome (List ExpectedDesc)
distinctExpected at es =
  andThen (distinctAttributes at (map (\(MkExpected _ a) => text a) es)) (\_ =>
    mapOutcome (\_ => es) (distinctAttributes at (map (\(MkExpected c _) => text c) es)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| `updateProgram Qti "align" ModeCall NoParams NoTypes (MkNonEmpty (insert ...) []) [] [Expects alignedItem
||| "unknownItem"]`: every outcome the caller handles is stated, as the TypeScript API's required fourth argument.
export
updateProgram :
  {sn : SchemaName} -> Layer sn -> String -> ProgramMode -> (ps : Heading) -> TypeSpecs (headingAttributes ps) ->
  NonEmpty (Change ps) -> List (ReadBack ps) -> List Expected -> UpdateProgram sn ps
updateProgram _ s mode _ types changes reads expected =
  let at = MkDeclPath DeclUpdateProgram (MkQualName sn s)
      n = nameOf at "an update program" s
      built = gatherNE (\c => changeDesc c at) changes
      scalars = mapOutcome (map (\(MkAttribute pn t) => MkParam pn (ParamScalar t))) (attributeDescs at types)
      checked = andThen (both scalars built) (\(ps, cs) =>
                  mapOutcome (\ps' => (ps', neMap fst cs)) (distinctParams at (ps ++ concatMap snd (neToList cs))))
      readBacks = andThen (gatherAll (readBackDesc at) reads) (distinctReadBacks at)
      outcomes = andThen (gatherAll (expectedDesc at) expected) (distinctExpected at) in
  MkUpdateProgramDecl n
    (lift2 (\(nm, (ps, cs)), (rbs, es) => MkUpdateProgram nm mode ps cs rbs es) (both n checked) (both readBacks outcomes))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
      n = nameOf at BearsUpdateProgram (name q)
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
