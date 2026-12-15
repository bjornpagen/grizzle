||| The Idris API's reads (the TypeScript API's query.ts and the queries of program.ts): a union of rules
||| (`Edsl.Rule`), then nested relations, an order and a take; named queries over a layer with their parameters; and
||| derived relations, whose body is a rule.
module Grizzle.Edsl.Query

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Rule

%language ElabReflection
%hide Language.Reflection.TT.Name
%hide Language.Reflection.TT.UserName
%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Relation expressions

||| A relation expression of tuples of heading `outH` over parameters `ps`: its description at its declaration's path,
||| and what it uses.
public export
record RelExpr (0 ps : RelHeading) (0 outH : RelHeading) where
  constructor MkRelExpr
  relExprDesc : DeclPath -> Outcome RelationExprDesc
  relExprUses : Uses

||| The union of its rules, at least one, each of heading `outH` (`.rule(first).rule(...)`): `rules (rule ItemsH body)
||| []`.
export
rules : Rule ps outH -> List (Rule ps outH) -> RelExpr ps outH
rules r rs =
  MkRelExpr (\at => mapOutcome RelRules (gatherNE (\x => ruleDesc x at) (MkNonEmpty r rs)))
    (concatMap ruleUses (r :: rs))

||| The parent of a nested relation: its attributes, as `outer o "id"` reads them in the child's rules.
public export
data Outer : (0 h : RelHeading) -> Type where
  MkOuter : Outer h

export
outerLeaf : Outer h -> Col h n t -> Expr (InRule sc ps) t
outerLeaf _ c = MkExpr (fixed (Done (ExprOuter (colName c))) [])

||| `outer o "id"`: the parent's attribute `id`, in a nested relation's rule.
export %macro
outer : {h : RelHeading} -> {0 sc : Type} -> {0 ps : RelHeading} -> {0 t : Ty} -> Outer h -> String ->
        Elab (Expr (InRule sc ps) t)
outer o n = do
  c <- colTerm h n
  oT <- quote o
  check `(Grizzle.Edsl.Query.outerLeaf ~(oT) ~(c))

||| Every child tuple (`g.many`), or exactly one (`g.one`).
public export
many : Cardinality
many = Many

public export
one : Cardinality
one = One

||| A nested relation (`.nest({ name: (outer) => child }, cardinality)`): each tuple of `e` carries `child`'s tuples as
||| attribute `name`, `child` reading `e`'s attributes as `outer`.
export
nest : RelExpr ps outH -> String -> Cardinality -> (Outer outH -> RelExpr ps childH) -> RelExpr ps outH
nest e n c child =
  let ch = child MkOuter in
  MkRelExpr (\at => lift3 (\d, nm, cd => RelNest d nm c cd) (relExprDesc e at) (nameOf at BearsNestedRelation n)
    (relExprDesc ch at))
    (relExprUses e <+> relExprUses ch)

||| An ordering term: an attribute of the result, ascending or descending.
public export
data OrderTerm : (0 h : RelHeading) -> Type where
  MkOrderTerm : Col h n t -> Direction -> OrderTerm h

export
asc : Col h n t -> OrderTerm h
asc c = MkOrderTerm c Ascending

export
desc : Col h n t -> OrderTerm h
desc c = MkOrderTerm c Descending

orderingDesc : OrderTerm h -> OrderingDesc
orderingDesc (MkOrderTerm c d) = MkOrdering (colName c) d

||| `orderBy e (\r => [asc (col r "at")])`: the result's order, by attributes of its heading.
export
orderBy : RelExpr ps outH -> (Row (InTuple outH) outH -> List (OrderTerm outH)) -> RelExpr ps outH
orderBy e terms =
  MkRelExpr (\at => case terms TupleRow of
      [] => refuseAt at (NothingGiven OrderTerms)
      (t :: ts) => mapOutcome (\d => RelOrder d (neMap orderingDesc (MkNonEmpty t ts))) (relExprDesc e at))
    (relExprUses e)

||| A take's count: a literal number of tuples, or a natural parameter.
public export
data TakeCount : (0 ps : RelHeading) -> Type where
  Tuples : Nat -> TakeCount ps
  ByParam : Col ps n ENatural -> TakeCount ps

countDesc : DeclPath -> TakeCount ps -> Outcome CountDesc
countDesc at (Tuples Z) = refuseAt at (NothingGiven TakeTuples)
countDesc at (Tuples n) = mapOutcome CountLiteral (safeOf at LiteralTakeCount (natToInteger n))
countDesc _ (ByParam c) = Done (CountParam (colName c))

||| The first `count` tuples of the ordered result (`.take(n)`).
export
take : RelExpr ps outH -> TakeCount ps -> RelExpr ps outH
take e n = MkRelExpr (\at => lift2 RelTake (relExprDesc e at) (countDesc at n)) (relExprUses e)

-- ---------------------------------------------------------------------------------------------------------------
-- Parameters

||| A relation parameter of a program, of any heading.
public export
data AnyRelationParam : Type where
  MkAnyRelationParam : RelationParam h -> AnyRelationParam

||| A program's parameters: its scalar ones (the attributes of heading `ps`, typed) and its relation ones.
public export
record Params' (0 ps : RelHeading) where
  constructor MkParams
  scalarTypes : TypeSpecs (headingAttributes ps)
  relationParams : List AnyRelationParam

||| `params ByStandardH [refined StandardId] []` (`.params({ standard: StandardId })`).
public export
params : (ps : RelHeading) -> TypeSpecs (headingAttributes ps) -> List AnyRelationParam -> Params' ps
params _ = MkParams

||| No parameters: a derived relation's body, a denial's violations.
public export
NoParams : RelHeading
NoParams = MkRelHeading (MkQualName (MkSchemaName "") (userNameLit "noParams")) [] Refl

public export
noParams : Params' NoParams
noParams = MkParams [] []

||| The parameters' descriptions, each named once.
export
paramDescs : DeclPath -> {ps : RelHeading} -> Params' ps -> Outcome (List ParamDesc)
paramDescs at (MkParams types rels) =
  andThen
    (lift2 (++)
      (mapOutcome (map (\(MkAttribute n t) => MkParam n (ParamScalar t))) (attributeDescs at types))
      (gatherAll (\(MkAnyRelationParam p) => lift2 (\n, h => MkParam n (ParamRelation h))
                    (nameOf at BearsRelationParameter (name (paramQual p)).userNameText) (paramHeading p at)) rels))
    (\ds => mapOutcome (const ds) (distinctAttributes at (map (\(MkParam n _) => text n) ds)))

export
paramsUses : Params' ps -> Uses
paramsUses (MkParams types rels) = typesUsed (specsTypes types) <+> concatMap (\(MkAnyRelationParam p) => paramUses p) rels

-- ---------------------------------------------------------------------------------------------------------------
-- Queries

||| A named query reading layer `sn`, with parameters `ps`, its tuples of heading `outH`.
public export
record Query (0 q : QualName) (0 ps : RelHeading) (0 outH : RelHeading) where
  constructor MkQueryDecl
  queryName : Outcome Name
  queryDecl : Declared

queryOf : {q : QualName} -> Cardinality -> Layer (schema q) -> {ps : RelHeading} -> Params' ps -> RelExpr ps outH -> Query q ps outH
queryOf c _ ps body =
  let at = pathOf DeclQuery q
      n = nameOf at BearsQuery (name q).userNameText in
  MkQueryDecl n
    (MkDecl at (lift3 (\nm, pd, b => NodeQuery (MkQuery nm c pd b [] [] PremiseNone)) n (paramDescs at ps) (relExprDesc body at))
      (paramsUses ps <+> relExprUses body))

||| `itemsByStandard = query Qti (params ByStandardH [refined StandardId] []) (rules [rule ItemsH body])`: a read of
||| many tuples over `layer` (`g.query(name, layer).params({...}).rule(...)`).
export
query : {q : QualName} -> Layer (schema q) -> {ps : RelHeading} -> Params' ps -> RelExpr ps outH -> Query q ps outH
query = queryOf Many

||| A read of exactly one tuple (`g.queryOne`): a call finding none is refused unless the engine proves one exists.
export
queryOne : {q : QualName} -> Layer (schema q) -> {ps : RelHeading} -> Params' ps -> RelExpr ps outH -> Query q ps outH
queryOne = queryOf One

-- ---------------------------------------------------------------------------------------------------------------
-- Derived relations

||| `derivedRelationKeyed TrigramPostingH (rule TrigramPostingH body) (\r => [col r "trigram", col r "prompt"])`: the
||| tuples of a rule, keyed by its author among the keys the body proves (`g.derivedRelationKeyed`). Its heading's
||| field types are its variables'.
export
derivedRelationKeyed :
  (h : RelHeading) -> Rule NoParams h -> KeyOf h (k :: ks) -> {auto 0 _ : Distinct (k :: ks)} -> Relation Derived h
derivedRelationKeyed h body key =
  let at = relationPath h
      typed = ruleTyped body at
      heading = andThen typed (headingDescs at HeadingOfDerived) in
  MkRelationDecl typed [] (colsNames (key TupleRow))
    (MkDecl at
      (lift3 (\n, hd, r => NodeRelation (MkRelation n (DefinitionDerived (DerivedKeyDeclared (colsNamesNE (key TupleRow))) hd (RelRules (MkNonEmpty r [])) [])))
        (nameOf at BearsRelation (name (headingRelation h)).userNameText) heading (ruleDesc body at))
      (ruleUses body))
