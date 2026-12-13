||| The Idris API's queries: Datalog rules written in a rule monad whose atoms return O(1)-typed row handles, a
||| projection builder indexed by the output heading, the relation expressions over rules (union, order, take,
||| nearest, page, nested relations, recursion, constant values), named queries and derived relations.
|||
||| The rule monad is not indexed by what it binds (each atom is a row handle of its relation's heading), so a rule's
||| type never grows with its atoms; range restriction, stratification and key binding of aggregates are the engine's.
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

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The rule monad

||| A rule under construction: its atoms (newest first; an atom's index is its position from the oldest) and its
||| selection's conjuncts.
public export
record RuleState where
  constructor MkRuleState
  atomsRev : List (Outcome AtomDesc)
  atomCount : Nat
  selection : List (Outcome ExprDesc)

||| The rule monad of a query whose parameters are heading `ps`.
public export
data RuleM : (0 ps : Heading) -> Type -> Type where
  MkRuleM : (RuleState -> (RuleState, a)) -> RuleM ps a

runRuleM : RuleM p a -> RuleState -> (RuleState, a)
runRuleM (MkRuleM f) = f

export
Functor (RuleM p) where
  map f (MkRuleM g) = MkRuleM (\s => let (s', x) = g s in (s', f x))

export
Applicative (RuleM p) where
  pure x = MkRuleM (\s => (s, x))
  MkRuleM f <*> MkRuleM g = MkRuleM (\s => let (s1, h) = f s; (s2, x) = g s1 in (s2, h x))

export
Monad (RuleM p) where
  MkRuleM g >>= k = MkRuleM (\s => let (s1, x) = g s in runRuleM (k x) s1)

||| A row of an atom of heading `h`: the atom's index in its rule.
public export
data Row : (0 h : Heading) -> Type where
  MkRow : (atom : Nat) -> Row h

addAtom : Outcome AtomDesc -> RuleM p (Row h)
addAtom a = MkRuleM (\(MkRuleState as n sel) => (MkRuleState (a :: as) (S n) sel, MkRow n))

||| `a <- atom Alignment []`: an atom over a relation, its attributes bound to terms by `.==`.
export
atom : Relation sn wm su h -> List (Binding (InRule p) h) -> RuleM p (Row h)
atom r bs = addAtom (lift2 (\n, b => MkAtom (SourceRelation n) b) (relationName r) (bindingDescs bs))

||| An atom over a recursive rule's own tuples, in its inductive rules.
export
selfAtom : List (Binding (InRule p) h) -> RuleM p (Row h)
selfAtom bs = addAtom (mapOutcome (MkAtom SourceSelf) (bindingDescs bs))

||| A conjunct of the rule's selection.
export
select : Expr (InRule p) TyBool -> RuleM p ()
select e = MkRuleM (\(MkRuleState as n sel) => (MkRuleState as n (exprDesc e :: sel), ()))

||| The attribute of a row.
export
at : Row h -> ColToken h n ty -> Expr (InRule p) ty
at (MkRow i) tok = MkExpr (Done (ExprAttribute i (tokenName tok)))

||| `col a "item"`: the attribute `item` of row `a`, resolved by one scan of the row's heading at the call.
export %macro
col : {h : Heading} -> {0 p : Heading} -> {0 ty : ScalarTy} -> Row h -> String -> Elab (Expr (InRule p) ty)
col r n = do
  tok <- tokenOf h n
  rowT <- quote r
  check `(Grizzle.Edsl.Query.at ~(rowT) ~(tok))

||| An attribute of the enclosing query's projection, in a nested relation's rules.
export
outer : ColToken parent n ty -> Expr (InRule p) ty
outer tok = MkExpr (Done (ExprOuter (tokenName tok)))

-- ---------------------------------------------------------------------------------------------------------------
-- Projections

||| One projected attribute: a term (a grouping term where the rule aggregates), the count of its group, or an
||| aggregate of a term. A count's and an aggregate's type is the output attribute's (a mean of integers is a numeric):
||| the engine checks it against the aggregate's signature.
public export
data Head : (0 p : Heading) -> ScalarTy -> Type where
  Term : Expr (InRule p) t -> Head p t
  Count : Head p t
  Aggregate : AggregateFn -> Expr (InRule p) argTy -> Head p t

||| A rule's projection onto an output heading's attributes, one head per attribute, in the heading's order.
public export
data Projection : (0 p : Heading) -> List Attribute -> Type where
  Projected : Projection p []
  Proj : Head p t -> Projection p as -> Projection p (MkAttribute nm t :: as)

export infixr 5 |:

||| `Term (col i "id") |: Term (col i "title") |: Projected`.
export
(|:) : Head p t -> Projection p as -> Projection p (MkAttribute nm t :: as)
(|:) = Proj

headDesc : Head p t -> Outcome HeadDesc
headDesc (Term e) = mapOutcome HeadTerm (exprDesc e)
headDesc Count = Done HeadCount
headDesc (Aggregate fn e) = mapOutcome (HeadAggregate fn) (exprDesc e)

projectedDescs : DeclPath -> {as : List Attribute} -> Projection p as -> Outcome (List ProjectedDesc)
projectedDescs _ Projected = Done []
projectedDescs at {as = MkAttribute nm _ :: _} (Proj hd rest) =
  lift2 (::) (lift2 MkProjected (nameOf at "a projected attribute" nm) (headDesc hd)) (projectedDescs at rest)

||| A rule of a query with parameters `p` whose tuples have heading `outH`.
public export
record Rule (0 p : Heading) (0 outH : Heading) where
  constructor MkRuleDecl
  ruleDesc : DeclPath -> Outcome RuleDesc

||| `rule ItemsH (do ...; pure (Term (col i "id") |: Projected))`: a rule projecting onto `outH`.
export
rule : (outH : Heading) -> RuleM p (Projection p (headingAttributes outH)) -> Rule p outH
rule outH body = MkRuleDecl described
  where
    described : DeclPath -> Outcome RuleDesc
    described at =
      let (MkRuleState as _ sel, proj) = runRuleM body (MkRuleState [] Z [])
          projected = andThen (projectedDescs at proj) nonEmpty in
      lift3 MkRule (gatherAll id (reverse as)) (gatherAll id sel) projected
      where
        nonEmpty : List ProjectedDesc -> Outcome (NonEmpty ProjectedDesc)
        nonEmpty (x :: xs) = Done (MkNonEmpty x xs)
        nonEmpty [] = refuseAt at (NothingGiven "the projection of a rule")

-- ---------------------------------------------------------------------------------------------------------------
-- Relation expressions

||| A relation expression of tuples of heading `outH` over parameters `p`; built at its declaration's path.
public export
record RelExpr (0 p : Heading) (0 outH : Heading) where
  constructor MkRelExpr
  relExprDesc : DeclPath -> Outcome RelationExprDesc

rulesNE : DeclPath -> NonEmpty (Rule p outH) -> Outcome (NonEmpty RuleDesc)
rulesNE at rs = gatherNE (\r => ruleDesc r at) rs

||| The union of its rules.
export
rules : NonEmpty (Rule p outH) -> RelExpr p outH
rules rs = MkRelExpr (\at => mapOutcome RelRules (rulesNE at rs))

||| An ordering by an attribute of the output.
public export
data Ordering' : (0 outH : Heading) -> Type where
  By : ColToken outH n ty -> Direction -> Ordering' outH

orderingDesc : Ordering' outH -> OrderingDesc
orderingDesc (By tok d) = MkOrdering (tokenName tok) d

||| How many tuples: a literal, or a parameter.
public export
data Many : (0 p : Heading) -> Type where
  Literally : Nat -> Many p
  ByParam : ColToken p n ty -> Many p

countDesc : DeclPath -> Many p -> Outcome CountDesc
countDesc at (Literally n) = mapOutcome CountLiteral (safeOf at "count" (natToInteger n))
countDesc _ (ByParam tok) = Done (CountParam (tokenName tok))

export
order : RelExpr p outH -> NonEmpty (Ordering' outH) -> RelExpr p outH
order e by = MkRelExpr (\at => mapOutcome (\d => RelOrder d (neMap orderingDesc by)) (relExprDesc e at))

export
take : RelExpr p outH -> Many p -> RelExpr p outH
take e n = MkRelExpr (\at => lift2 RelTake (relExprDesc e at) (countDesc at n))

export
nearest : RelExpr p outH -> ColToken outH n ty -> Many p -> RelExpr p outH
nearest e tok n = MkRelExpr (\at => lift2 (\d, c => RelNearest d (tokenName tok) c) (relExprDesc e at) (countDesc at n))

export
page : RelExpr p outH -> NonEmpty (Ordering' outH) -> PageForm -> RelExpr p outH
page e by form = MkRelExpr (\at => mapOutcome (\d => RelPage d (neMap orderingDesc by) form) (relExprDesc e at))

||| A nested relation: each tuple of `e` carries `child`'s tuples (`outer` reads `e`'s attributes) as attribute
||| `name`, many or exactly one.
export
nest : RelExpr p outH -> String -> Cardinality -> RelExpr p childH -> RelExpr p outH
nest e n c child =
  MkRelExpr (\at => lift3 (\d, nm, ch => RelNest d nm c ch) (relExprDesc e at) (nameOf at "a nested relation" n)
    (relExprDesc child at))

||| The least fixpoint: `base`'s tuples, and `inductive`'s over them (`selfAtom`), of heading `h` typed by `types`.
export
recursive : (h : Heading) -> TypeSpecs (headingAttributes h) -> NonEmpty (Rule p h) -> NonEmpty (Rule p h) -> RelExpr p h
recursive _ types base ind =
  MkRelExpr (\at => lift3 RelRecursive (nonEmptyAttributes at "the heading of a recursive relation" types)
    (rulesNE at base) (rulesNE at ind))

||| No parameters: the parameter heading of a derived relation and of a denial constraint's violations.
public export
NoParams : Heading
NoParams = MkHeading (MkQualName (MkSchemaName "") "") [] Refl

-- ---------------------------------------------------------------------------------------------------------------
-- Queries and derived relations

||| A named query of layer `sn`, parameters `ps`, output `outH` and cardinality `c`.
public export
record Query (0 sn : SchemaName) (0 ps : Heading) (0 outH : Heading) (0 c : Cardinality) where
  constructor MkQueryDecl
  queryName : Outcome Name
  queryDesc : Outcome QueryDesc

paramDescs : DeclPath -> {as : List Attribute} -> TypeSpecs as -> Outcome (List ParamDesc)
paramDescs at ts = mapOutcome (map (\(MkAttribute n t) => MkParam n (ParamScalar t))) (attributeDescs at ts)

||| `query Qti "itemsByStandard" Many ByStandardH (standardType &&: NoTypes) body`: a query whose parameters are
||| `ps`'s attributes typed by `types`.
export
query :
  {sn : SchemaName} -> Layer sn -> String -> (c : Cardinality) -> (ps : Heading) ->
  TypeSpecs (headingAttributes ps) -> RelExpr ps outH -> Query sn ps outH c
query _ s c _ types body =
  let at = MkDeclPath DeclQuery (MkQualName sn s)
      n = nameOf at "a query" s in
  MkQueryDecl n (lift3 (\nm, ps, b => MkQuery nm c ps b) n (paramDescs at types) (relExprDesc body at))

||| A derived relation of heading `h` (typed by `types`), keyed by `key`, its tuples `body`'s.
export
derived :
  (h : Heading) -> Layer (schema (headingRelation h)) -> TypeSpecs (headingAttributes h) -> ColSet h names -> RelExpr NoParams h ->
  Relation (schema (headingRelation h)) Derived NoSelf h
derived h _ types key body =
  let q = headingRelation h
      at = MkDeclPath DeclRelation q
      n = nameOf at "a relation" (name q) in
  MkRelationDecl n
    (lift3 (\nm, hd, b => MkRelation nm (colSetNames key) (DefinitionDerived hd b)) n
      (nonEmptyAttributes at "the heading of a derived relation" types) (relExprDesc body at))

-- ---------------------------------------------------------------------------------------------------------------
-- Constant relations

||| One tuple of a constant relation: a literal per attribute of its heading, in the heading's order.
public export
data Tuple : List Attribute -> Type where
  EndTuple : Tuple []
  WithValue : Literal t -> Tuple as -> Tuple (MkAttribute nm t :: as)

export infixr 5 &.

||| `refinedValue (refinementLit StandardIdR "NGSS.2") &. EndTuple`.
public export
(&.) : Literal t -> Tuple as -> Tuple (MkAttribute nm t :: as)
(&.) = WithValue

-- A tuple's values in its heading's order (Desc.Encode permutes them with the heading it sorts).
tupleDesc : Tuple fs -> Outcome (List ValueDesc)
tupleDesc EndTuple = Done []
tupleDesc (WithValue v rest) = lift2 (::) (literalDesc v) (tupleDesc rest)

||| A constant relation of heading `h` (typed by `types`), keyed by `key`: its tuples, ground facts.
export
constant :
  (h : Heading) -> Layer (schema (headingRelation h)) -> TypeSpecs (headingAttributes h) -> ColSet h names ->
  List (Tuple (headingAttributes h)) -> Relation (schema (headingRelation h)) Derived NoSelf h
constant h _ types key tuples =
  let q = headingRelation h
      at = MkDeclPath DeclRelation q
      n = nameOf at "a relation" (name q)
      heading = nonEmptyAttributes at "the heading of a constant relation" types in
  MkRelationDecl n
    (lift3 (\nm, hd, ts => MkRelation nm (colSetNames key) (DefinitionDerived hd (RelValues hd ts))) n heading
      (gatherAll tupleDesc tuples))

-- ---------------------------------------------------------------------------------------------------------------
-- Functions

||| What a function returns, as its type states it: a scalar of one type, or tuples of a heading.
public export
data FnShape = OneOf ScalarTy | TuplesOf Heading

||| What a function returns: a scalar of a type, or tuples of a heading (typed, in order).
public export
data Returns : FnShape -> Type where
  ReturnsOne : FieldType t -> Returns (OneOf t)
  ||| `rows`: the most tuples one call returns.
  ReturnsTuples : (h : Heading) -> TypeSpecs (headingAttributes h) -> (rows : PositiveInt) -> Returns (TuplesOf h)

||| A function the author writes in SQL or PL/pgSQL, its arguments heading `args`, returning `r`: called by name from
||| queries and update programs, a function of tuples as an atom of a rule (`callAtom`).
public export
record Fn (0 sn : SchemaName) (0 args : Heading) (0 r : FnShape) where
  constructor MkFnDecl
  fnName : Outcome Name
  ||| Its parameters' names, in its heading's order.
  fnParams : Outcome (List Name)
  fnDesc : Outcome FnDesc

returnsDesc : DeclPath -> Returns r -> Outcome FnReturnsDesc
returnsDesc at (ReturnsOne t) = mapOutcome ReturnsScalar (typeDesc at t)
returnsDesc at (ReturnsTuples _ ts rows) =
  mapOutcome (\as => ReturnsRelation as rows) (nonEmptyAttributes at "the tuples a function returns" ts)

||| `fn Qti "trigrams" TextH (textBytes 2000 &&: NoTypes) (ReturnsTuples TrigramH ...) LanguageSql VolatilityImmutable "..."`.
export
fn :
  {sn : SchemaName} -> Layer sn -> String -> (args : Heading) -> TypeSpecs (headingAttributes args) -> Returns r ->
  Language -> Volatility -> (body : String) -> Fn sn args r
fn _ s _ args r lang vol body =
  let at = MkDeclPath DeclFunction (MkQualName sn s)
      n = nameOf at "a function" s
      params = attributeDescs at args in
  MkFnDecl n (mapOutcome (map (\(Grizzle.Desc.Ast.MkAttribute pn _) => pn)) params)
    (lift3 (\nm, as, rt => MkFn nm as rt lang vol body) n params (returnsDesc at r))

||| A call's arguments: one term per parameter of the function, in its heading's order, so a call binds every
||| parameter exactly once.
public export
data Args : (0 ctx : Ctx) -> List Attribute -> Type where
  NoArgs : Args ctx []
  Arg : Expr ctx t -> Args ctx as -> Args ctx (MkAttribute nm t :: as)

export infixr 5 &$

||| `col p "text" &$ NoArgs`.
public export
(&$) : Expr ctx t -> Args ctx as -> Args ctx (MkAttribute nm t :: as)
(&$) = Arg

argTerms : Args ctx as -> Outcome (List ExprDesc)
argTerms NoArgs = Done []
argTerms (Arg e rest) = lift2 (::) (exprDesc e) (argTerms rest)

-- The terms paired with the parameters' names: both follow the function's heading, so a length mismatch is the API's bug.
pairArgs : List Name -> List ExprDesc -> Outcome (List ArgumentDesc)
pairArgs [] [] = Done []
pairArgs (n :: ns) (v :: vs) = mapOutcome (MkArgument n v ::) (pairArgs ns vs)
pairArgs _ _ = Internal (MkIce "Edsl: a call's arguments and its function's parameters differ in number")

||| `t <- callAtom trigrams (col p "text" &$ NoArgs)`: an atom over the tuples a call returns, its arguments one term
||| per parameter of the function.
export
callAtom : Fn sn ah (TuplesOf h) -> Args (InRule p) (headingAttributes ah) -> RuleM p (Row h)
callAtom f as =
  addAtom (lift2 (\n, vs => MkAtom (SourceCall n vs) []) (fnName f) (andThen (fnParams f) (\ns => andThen (argTerms as) (pairArgs ns))))
