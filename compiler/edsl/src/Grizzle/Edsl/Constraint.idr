||| The Idris API's integrity constraints and functions: keys beyond a relation's primary key, inclusion dependencies,
||| tuple constraints, denial constraints (a query whose violations must be empty), first-writer-wins keys and dense
||| sequences, each named and stating whether its violation is disclosed to the caller; and functions written in SQL or
||| PL/pgSQL. The same constructors, in the same order of arguments, as the TypeScript API's.
module Grizzle.Edsl.Constraint

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Query

%default total

||| An integrity constraint of a layer.
public export
record Constraint (0 sn : SchemaName) where
  constructor MkConstraintDecl
  constraintDesc : Outcome ConstraintDesc

||| A relation's attributes, in order: a key's, or a side of an inclusion dependency (the TypeScript API's `cols`); the
||| relation of any layer the constraint's layer reaches (the engine checks the reach).
public export
data Columns : Type where
  MkColumns : Relation rs wm su h -> ColSet h names -> Columns

sideDesc : Columns -> Outcome SideDesc
sideDesc (MkColumns r key) =
  mapOutcome (\n => MkSide n (neMap TermAttribute (colSetNames key)) []) (relationName r)

arity : Columns -> Nat
arity (MkColumns _ key) = length (neToList (colSetNames key))

constraint : {sn : SchemaName} -> String -> Disclosure -> (DeclPath -> Outcome ConstraintRuleDesc) -> Constraint sn
constraint s d rule =
  let at = MkDeclPath DeclConstraint (MkQualName sn s) in
  MkConstraintDecl (lift2 (\n, r => MkConstraint n d r) (nameOf at "a constraint" s) (rule at))

||| `key Qti "itemBySlug" Hidden (MkColumns Item (cols ItemH "slug" []))`: a key beyond the primary key.
export
key : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Columns -> Constraint sn
key _ s d c = constraint s d (\_ => mapOutcome RuleKey (sideDesc c))

||| An inclusion dependency: every `from` tuple's attributes are some `to` tuple's, the sides of one arity.
export
inclusion : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> (from : Columns) -> (to : Columns) -> Constraint sn
inclusion _ s d f t = constraint s d sides
  where
    arityOk : DeclPath -> Outcome ()
    arityOk at = if arity f == arity t then Done () else refuseAt at (InclusionDependencyArity (arity f) (arity t))
    sides : DeclPath -> Outcome ConstraintRuleDesc
    sides at = lift3 (\_, fd, td => RuleInclusion fd td) (arityOk at) (sideDesc f) (sideDesc t)

||| A tuple constraint: a predicate every tuple of the relation meets.
export
tupleConstraint :
  {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Relation rs wm su h -> Expr (InTuple h) TyBool -> Constraint sn
tupleConstraint _ s d r p = constraint s d (\_ => lift2 RuleTuple (relationName r) (exprDesc p))

||| A denial constraint: its violations are empty.
export
denial : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> RelExpr NoParams h -> Constraint sn
denial _ s d violations = constraint s d (\at => mapOutcome RuleDenial (relExprDesc violations at))

||| The relation's key is a first-writer-wins key: a second insert of a key keeps the first tuple.
export
firstWriterWinsKey : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Relation rs wm su h -> Constraint sn
firstWriterWinsKey _ s d r = constraint s d (\_ => mapOutcome RuleFirstWriterWinsKey (relationName r))

||| A dense sequence: the attribute counts 0, 1, 2, ... with no gap per key prefix.
export
denseSequence :
  {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Relation rs wm su h -> ColToken h n TyNatural -> Constraint sn
denseSequence _ s d r tok = constraint s d (\_ => mapOutcome (\n => RuleDenseSequence n (tokenName tok)) (relationName r))

-- ---------------------------------------------------------------------------------------------------------------
-- Functions

||| A function the author writes in SQL or PL/pgSQL, called by name from queries and update programs.
public export
record Fn (0 sn : SchemaName) where
  constructor MkFnDecl
  fnName : Outcome Name
  fnDesc : Outcome FnDesc

||| What a function returns: a scalar of a type, or tuples of a heading (typed, in order).
public export
data Returns : Type where
  ReturnsOne : FieldType t -> Returns
  ||| `rows`: the most tuples one call returns.
  ReturnsTuples : (h : Heading) -> TypeSpecs (headingAttributes h) -> (rows : PositiveInt) -> Returns

returnsDesc : DeclPath -> Returns -> Outcome FnReturnsDesc
returnsDesc at (ReturnsOne t) = mapOutcome ReturnsScalar (typeDesc at t)
returnsDesc at (ReturnsTuples _ ts rows) =
  mapOutcome (\as => ReturnsRelation as rows) (nonEmptyAttributes at "the tuples a function returns" ts)

||| `fn Qti "slugOf" ArgsH (anyText &&: NoTypes) (ReturnsOne anyText) LanguageSql VolatilityImmutable "select ..."`.
export
fn :
  {sn : SchemaName} -> Layer sn -> String -> (args : Heading) -> TypeSpecs (headingAttributes args) -> Returns -> Language ->
  Volatility -> (body : String) -> Fn sn
fn _ s _ args r lang vol body =
  let at = MkDeclPath DeclFunction (MkQualName sn s)
      n = nameOf at "a function" s in
  MkFnDecl n (lift3 (\nm, as, rt => MkFn nm as rt lang vol body) n (attributeDescs at args) (returnsDesc at r))
