||| The Idris API's update programs: changes to relations (insert, put, update, delete) whose tuples come from a
||| relation parameter or a relation expression, each guarded by predicates over the written tuple, the parameters and
||| the claims, and read-backs. An update program is one program: `call` installs it as one function called once,
||| `load` copies its relation parameters in by COPY and applies them in one call.
module Grizzle.Edsl.Write

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Query
import Grizzle.Edsl.Constraint

%default total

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
inputHeading at op (MkRelation rn key (DefinitionBase _ _ attrs)) =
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

-- A heading's attributes as a relation parameter's value columns.
valueColumnsOf : NonEmpty AttributeDesc -> NonEmpty ParamColumnDesc
valueColumnsOf (MkNonEmpty a as) = MkNonEmpty (col a) (map col as)
  where
    col : AttributeDesc -> ParamColumnDesc
    col x = MkParamColumn x.name (ColumnValue x.type)

change : ChangeOp -> Relation sn wm su h -> Tuples ps -> List (Expr (InGuard h ps) TyBool) -> Change ps
change op r tuples guards = MkChangeDecl described
  where
    described : DeclPath -> Outcome (ChangeDesc, List ParamDesc)
    described at =
      let guardDescs = exprDescs guards in
      case tuples of
        FromInput p =>
          lift3 (\pn, (rn, hd), gs => (MkChange op rn (TuplesParam pn) gs, [MkParam pn (ParamRelation (valueColumnsOf hd))]))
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
  lift2 (\n, a => MkExpected (TargetConstraint n) a) (constraintName c) (nameOf at "an expected arm" arm)

-- No two expected outcomes of one arm or one constraint: the description's set would merge or keep both.
distinctExpected : DeclPath -> List ExpectedDesc -> Outcome (List ExpectedDesc)
distinctExpected at es =
  andThen (distinctAttributes at (map (\(MkExpected _ a) => text a) es)) (\_ =>
    mapOutcome (\_ => es) (distinctAttributes at (map (\(MkExpected c _) => targetText c) es)))
  where
    targetText : ExpectedTargetDesc -> String
    targetText (TargetConstraint n) = text n
    targetText (TargetPrimaryKey r) = "primary key of " ++ text r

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
