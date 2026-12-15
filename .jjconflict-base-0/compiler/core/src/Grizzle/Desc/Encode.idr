<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The canonical writer of the schema description: every node to its one `Json` value, every
||| object's members sorted by their names' bytes, every set sorted by its elements' canonical text without duplicates,
||| `schemas` in its one admissible order; `printJson` then writes the one text. The description alone is hashed
||| (`descDigest`); the compile input's sidecars are written beside it and never hashed.
|||
||| Cost: the text of a set's element is written once per set that holds it, to sort by, so writing a description of
||| N bytes whose sets nest d deep costs O(N * (d + 1)) bytes written plus the comparisons of the sorts; an object's
||| members (at most 11) are sorted by name.
module Grizzle.Desc.Encode

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The canonical writer of the compile input: the description's nodes are written from their specs
||| (Grizzle.Desc.Spec), `schemas` in its one admissible order, and the two sidecars beside it; `printJson` then writes
||| the one text. The description alone is hashed (`descDigest`); the sidecars are never hashed.
module Grizzle.Desc.Encode

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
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
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Base.Bytes

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
------------------------------------------------------------------------------------------------------------------------
-- The writer's combinators
------------------------------------------------------------------------------------------------------------------------

||| An object, its members sorted by name (the names of one node are distinct ASCII constants).
obj : List (String, Json) -> Json
obj ms = JObject (sortBy (\a, b => compare (fst a) (fst b)) ms)

||| A sum's arm: its `kind` beside its members.
arm : String -> List (String, Json) -> Json
arm k ms = obj (("kind", JString k) :: ms)
=======
||| An object, its members sorted by name (the names of one node are distinct ASCII constants).
obj : List (String, Json) -> Json
obj ms = JObject (sortBy (\a, b => compareNames (fst a) (fst b)) ms)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| An object, its members sorted by name (the names of one node are distinct ASCII constants).
obj : List (String, Json) -> Json
obj ms = JObject (sortBy (\a, b => compareNames (fst a) (fst b)) ms)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| An object, its members sorted by name (the names of one node are distinct ASCII constants).
obj : List (String, Json) -> Json
obj ms = JObject (sortBy (\a, b => compareNames (fst a) (fst b)) ms)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| An object, its members sorted by name (the names of one node are distinct ASCII constants).
obj : List (String, Json) -> Json
obj ms = JObject (sortBy (\a, b => compareNames (fst a) (fst b)) ms)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

str : String -> Json
str = JString

name : Name -> Json
name n = JString n.text

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
int : SafeInt -> Json
int n = JInt n.value

nat : Nat -> Json
nat n = JInt (natToInteger n)

seq : List Json -> Json
seq = JArray

seqNE : NonEmpty Json -> Json
seqNE (MkNonEmpty x xs) = JArray (x :: xs)

dropRepeats : List (String, Json) -> List (String, Json)
dropRepeats [] = []
dropRepeats [x] = [x]
dropRepeats (x :: y :: rest) =
  if fst x == fst y then dropRepeats (y :: rest) else x :: dropRepeats (y :: rest)

||| A set: its elements sorted by the bytes of their canonical text (UTF-8 order is code point order), each once.
export
set : List Json -> Json
set js = JArray (map snd (dropRepeats (sortBy (\a, b => compare (fst a) (fst b)) (map (\j => (printJson j, j)) js))))

setNE : NonEmpty Json -> Json
setNE (MkNonEmpty x xs) = set (x :: xs)

mapNE : (a -> b) -> NonEmpty a -> NonEmpty b
mapNE f (MkNonEmpty x xs) = MkNonEmpty (f x) (map f xs)

names : List Name -> Json
names ns = set (map name ns)

namesNE : NonEmpty Name -> Json
namesNE ns = setNE (mapNE name ns)

namesSeqNE : NonEmpty Name -> Json
namesSeqNE ns = seqNE (mapNE name ns)

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Types
------------------------------------------------------------------------------------------------------------------------

numericPrecision : NumericPrecisionDesc -> Json
numericPrecision PrecisionAny = arm "any" []
numericPrecision PrecisionIntegral = arm "integral" []
numericPrecision (PrecisionFixed p s) = arm "fixed" [("precision", int p), ("scale", int s)]

byteBound : ByteBoundDesc -> Json
byteBound BytesUnbounded = arm "unbounded" []
byteBound (BytesAtMost b) = arm "atMost" [("bytes", int b)]

enumSubset : EnumSubsetDesc -> Json
enumSubset SubsetEvery = arm "every" []
enumSubset (SubsetSome vs) = arm "some" [("values", namesNE vs)]

pattern : PatternDesc -> Json
pattern p = obj [("source", str p.source), ("flags", JArray (map str (patternFlagTexts p.flags)))]

export
type : TypeDesc -> Json
type (TypeScalar k) = arm (scalarKindText k) []
type (TypeNumeric p) = arm "numeric" [("precision", numericPrecision p)]
type (TypeText ps b) = arm "text" [("patterns", set (map pattern ps)), ("bytes", byteBound b)]
type (TypeRange e) = arm "range" [("endpoint", type e)]
type (TypeVector d) = arm "vector" [("dimensions", int d)]
type (TypeBytea b c) = arm "bytea" [("bytes", byteBound b), ("content", content c)]
  where
    content : ByteContent -> Json
    content ContentOpaque = arm "opaque" []
    content ContentUtf8 = arm "utf8" []
type (TypeSearch c) = arm "search" [("configuration", str (searchConfigText c))]
type (TypeRefinement n) = arm "refinement" [("name", name n)]
type (TypeSum n) = arm "sum" [("name", name n)]
type (TypeEnum n o) = arm "enum" [("name", name n), ("only", enumSubset o)]
type (TypeSet e) = arm "set" [("enumeration", name e)]

attribute : AttributeDesc -> Json
attribute a = obj [("name", name a.name), ("type", type a.type)]

attributes : List AttributeDesc -> Json
attributes as = set (map attribute as)

attributesNE : NonEmpty AttributeDesc -> Json
attributesNE as = setNE (mapNE attribute as)

attributesSeqNE : NonEmpty AttributeDesc -> Json
attributesSeqNE as = seqNE (mapNE attribute as)

------------------------------------------------------------------------------------------------------------------------
-- 2.5 Expressions
------------------------------------------------------------------------------------------------------------------------

value : ValueDesc -> Json
value (ValueText t) = arm "text" [("text", str t)]
value (ValueInteger i) = arm "integer" [("integer", str i.text)]
value (ValueDecimal d) = arm "decimal" [("decimal", str d.text)]
value (ValueBoolean b) = arm "boolean" [("boolean", JBool b)]
value (ValueTyped t x) = arm "typed" [("type", type t), ("text", str x)]

mutual
  export
  expr : ExprDesc -> Json
  expr (ExprAttribute a n) = arm "attribute" [("atom", nat a), ("attribute", name n)]
  expr (ExprOuter n) = arm "outer" [("attribute", name n)]
  expr (ExprParam n) = arm "param" [("name", name n)]
  expr (ExprClaim c n) = arm "claim" [("claims", name c), ("attribute", name n)]
  expr ExprValue = arm "value" []
  expr (ExprField n) = arm "field" [("attribute", name n)]
  expr (ExprRow n) = arm "row" [("attribute", name n)]
  expr (ExprInput n) = arm "input" [("attribute", name n)]
  expr (ExprOutput n) = arm "output" [("attribute", name n)]
  expr ExprElement = arm "element" []
  expr (ExprElementAttribute n) = arm "elementAttribute" [("attribute", name n)]
  expr ExprTransactionTime = arm "transactionTime" []
  expr (ExprLiteral v) = arm "literal" [("value", value v)]
  expr (ExprCompute f as) = arm "compute" [("fn", str (computeFnText f)), ("args", seq (exprs as))]
  expr (ExprCompare o l r) = arm "compare" [("op", str (compareOpText o)), ("left", expr l), ("right", expr r)]
  expr (ExprAnd as) = arm "and" [("args", setNE (exprsNE as))]
  expr (ExprOr as) = arm "or" [("args", setNE (exprsNE as))]
  expr (ExprNot a) = arm "not" [("arg", expr a)]
  expr (ExprCond p t f) = arm "cond" [("pred", expr p), ("whenTrue", expr t), ("whenFalse", expr f)]
  expr (ExprBetween a l h) = arm "between" [("arg", expr a), ("low", expr l), ("high", expr h)]
  expr (ExprIn a vs) = arm "in" [("arg", expr a), ("values", setNE (mapNE value vs))]
  expr (ExprCast t a) = arm "cast" [("to", type t), ("arg", expr a)]
  expr (ExprSemijoin s bs) = arm "semijoin" [("source", source s), ("bindings", set (bindings bs))]
  expr (ExprAntijoin s bs) = arm "antijoin" [("source", source s), ("bindings", set (bindings bs))]
  expr (ExprCall f as) = arm "call" [("function", name f), ("args", set (arguments as))]
  expr (ExprConstantAt r a k) =
    arm "constantAt" [("relation", name r), ("attribute", name a), ("key", seqNE (exprsNE k))]
  expr (ExprConstantHas r k) = arm "constantHas" [("relation", name r), ("key", seqNE (exprsNE k))]
  expr (ExprSumTag a) = arm "sumTag" [("arg", expr a)]
  expr (ExprSumAttribute a t n) = arm "sumAttribute" [("arg", expr a), ("tag", name t), ("attribute", name n)]
  expr (ExprSumMake s t as) = arm "sumMake" [("sum", name s), ("tag", name t), ("attributes", set (arguments as))]
  expr (ExprCases s as) = arm "cases" [("subject", expr s), ("arms", setNE (caseArms as))]

  exprs : List ExprDesc -> List Json
  exprs [] = []
  exprs (e :: es) = expr e :: exprs es

  exprsNE : NonEmpty ExprDesc -> NonEmpty Json
  exprsNE (MkNonEmpty e es) = MkNonEmpty (expr e) (exprs es)

  bindings : List BindingDesc -> List Json
  bindings [] = []
  bindings (MkBinding a v :: bs) = obj [("attribute", name a), ("value", expr v)] :: bindings bs

  bindingsNE : NonEmpty BindingDesc -> NonEmpty Json
  bindingsNE (MkNonEmpty (MkBinding a v) bs) = MkNonEmpty (obj [("attribute", name a), ("value", expr v)]) (bindings bs)

  arguments : List ArgumentDesc -> List Json
  arguments [] = []
  arguments (MkArgument n v :: as) = obj [("name", name n), ("value", expr v)] :: arguments as

  caseArms : NonEmpty CaseArmDesc -> NonEmpty Json
  caseArms (MkNonEmpty a as) = MkNonEmpty (caseArm a) (caseArmList as)

  caseArmList : List CaseArmDesc -> List Json
  caseArmList [] = []
  caseArmList (a :: as) = caseArm a :: caseArmList as

  caseArm : CaseArmDesc -> Json
  caseArm (MkCaseArm t v) = obj [("tag", name t), ("value", expr v)]

  source : SourceDesc -> Json
  source (SourceRelation n) = arm "relation" [("name", name n)]
  source (SourceQuery n bs) = arm "query" [("name", name n), ("bind", set (arguments bs))]
  source (SourceRelationParam n) = arm "relationParam" [("name", name n)]
  source SourceSelf = arm "self" []
  source (SourceCall f as) = arm "call" [("function", name f), ("args", set (arguments as))]

check : CheckDesc -> Json
check CheckNone = arm "none" []
check (CheckPredicate p) = arm "check" [("predicate", expr p)]

exprSet : List ExprDesc -> Json
exprSet es = set (map expr es)

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Refinement, enumerated and sum types
------------------------------------------------------------------------------------------------------------------------

refinement : RefinementDesc -> Json
refinement r = obj [("name", name r.name), ("base", type r.base), ("check", check r.check)]

enumeration : EnumerationDesc -> Json
enumeration e = obj [("name", name e.name), ("values", values e.values)]
  where
    values : EnumValuesDesc -> Json
    values (ValuesOrdered vs) = arm "ordered" [("values", namesSeqNE vs)]
    values (ValuesUnordered vs) = arm "unordered" [("values", namesNE vs)]

sumArm : SumArmDesc -> Json
sumArm a = obj [("tag", name a.tag), ("attributes", attributes a.attributes), ("check", check a.check)]

sumType : SumTypeDesc -> Json
sumType s = obj [("name", name s.name), ("arms", seqNE (mapNE sumArm s.arms))]

------------------------------------------------------------------------------------------------------------------------
-- 2.6 Relation expressions and queries
------------------------------------------------------------------------------------------------------------------------

head : HeadDesc -> Json
head (HeadTerm v) = arm "term" [("value", expr v)]
head HeadCount = arm "count" []
head (HeadAggregate f a) = arm "aggregate" [("fn", str (aggregateFnText f)), ("arg", expr a)]

projected : ProjectedDesc -> Json
projected p = obj [("name", name p.name), ("head", head p.head)]

atom : AtomDesc -> Json
atom a = obj [("source", source a.source), ("bindings", set (bindings a.bindings))]

rule : RuleDesc -> Json
rule r =
  obj [ ("atoms", seq (map atom r.atoms)), ("selection", exprSet r.selection)
      , ("projection", setNE (mapNE projected r.projection)) ]

rules : NonEmpty RuleDesc -> Json
rules rs = setNE (mapNE rule rs)

ordering : OrderingDesc -> Json
ordering o = obj [("attribute", name o.attribute), ("direction", str (directionText o.direction))]

count : CountDesc -> Json
count (CountLiteral n) = arm "literal" [("count", int n)]
count (CountParam n) = arm "param" [("name", name n)]

||| A constant relation's heading in its canonical order (a set: sorted by each attribute's canonical text, the first
||| of equal attributes kept), and each built position's rank in it (Missing for a dropped duplicate), so every tuple's
||| values follow it. O(k log k) once for a heading of k.
headingOrder : NonEmpty AttributeDesc -> (NonEmpty Json, List (Lookup Nat))
headingOrder h@(MkNonEmpty a as) =
  let built : List (Nat, AttributeDesc)
      built = zip [0 .. length as] (a :: as)
      sorted : List (String, (Nat, Json))
      sorted = sortBy (\x, y => compare (fst x) (fst y)) (map (\(i, at) => let j = attribute at in (printJson j, (i, j))) built)
      kept : List (String, (Nat, Json))
      kept = case sorted of
        [] => []
        (x :: rest) => firstOfEqual x rest
      byBuilt : List (Nat, Nat)
      byBuilt = sortBy (\x, y => compare (fst x) (fst y)) (zip (map (\k => fst (snd k)) kept) [0 .. length kept])
  in (case map (\k => snd (snd k)) kept of
        (x :: xs) => MkNonEmpty x xs
        [] => mapNE attribute h,
      rankOf 0 byBuilt (S (length as)))
  where
    firstOfEqual : (String, (Nat, Json)) -> List (String, (Nat, Json)) -> List (String, (Nat, Json))
    firstOfEqual x [] = [x]
    firstOfEqual x (y :: rest) = if fst y == fst x then firstOfEqual x rest else x :: firstOfEqual y rest
    ||| Ranks by built position, ascending: Missing at a dropped position.
    rankOf : Nat -> List (Nat, Nat) -> Nat -> List (Lookup Nat)
    rankOf _ _ Z = []
    rankOf i [] (S n) = Missing :: rankOf (S i) [] n
    rankOf i ps@((b, r) :: rest) (S n) = if b == i then Found r :: rankOf (S i) rest n else Missing :: rankOf (S i) ps n

||| A tuple's values in the heading's canonical order: each value at its attribute's rank, a dropped duplicate's
||| value dropped with it. A tuple of another arity than the built heading keeps its values as built (the reader
||| refuses it). O(k log k) for a tuple of k values.
aligned : List (Lookup Nat) -> List ValueDesc -> List Json
aligned ranks vs =
  if length ranks == length vs
    then map snd (sortBy (\x, y => compare (fst x) (fst y)) (keep (zip ranks vs)))
    else map value vs
  where
    keep : List (Lookup Nat, ValueDesc) -> List (Nat, Json)
    keep [] = []
    keep ((Found r, v) :: rest) = (r, value v) :: keep rest
    keep ((Missing, _) :: rest) = keep rest

export
relationExpr : RelationExprDesc -> Json
relationExpr (RelRules rs) = arm "rules" [("arms", rules rs)]
relationExpr (RelValues h ts) =
  let (heading, ranks) = headingOrder h
  in arm "values" [("heading", seqNE heading), ("tuples", set (map (\t => seq (aligned ranks t)) ts))]
relationExpr (RelRecursive h b i) =
  arm "recursive" [("heading", attributesNE h), ("base", rules b), ("inductive", rules i)]
relationExpr (RelNest i n c ch) =
  arm "nest" [ ("input", relationExpr i), ("name", name n), ("cardinality", str (cardinalityText c))
             , ("child", relationExpr ch) ]
relationExpr (RelOrder i by) = arm "order" [("input", relationExpr i), ("by", seqNE (mapNE ordering by))]
relationExpr (RelTake i c) = arm "take" [("input", relationExpr i), ("count", count c)]
relationExpr (RelNearest i by c) = arm "nearest" [("input", relationExpr i), ("by", name by), ("count", count c)]
relationExpr (RelPage i by f) =
  arm "page" [("input", relationExpr i), ("by", seqNE (mapNE ordering by)), ("form", str (pageFormText f))]

paramType : ParamTypeDesc -> Json
paramType (ParamScalar t) = arm "scalar" [("type", type t)]
paramType (ParamRelation h) = arm "relation" [("heading", attributesNE h)]
paramType ParamPattern = arm "pattern" []

params : List ParamDesc -> Json
params ps = set (map (\p => obj [("name", name p.name), ("type", paramType p.type)]) ps)

query : QueryDesc -> Json
query q =
  obj [ ("name", name q.name), ("cardinality", str (cardinalityText q.cardinality)), ("params", params q.params)
      , ("body", relationExpr q.body) ]

------------------------------------------------------------------------------------------------------------------------
-- 2.3 Relations, 2.4 constraints, lock groups, functions
------------------------------------------------------------------------------------------------------------------------

writing : WritingDesc -> Json
writing WritingCaller = arm "caller" []
writing WritingTransactionTime = arm "transactionTime" []
writing (WritingComputed e) = arm "computed" [("expr", expr e)]
writing (WritingPosition o) = arm "position" [("order", order o)]
  where
    order : PositionOrderDesc -> Json
    order PositionUnordered = arm "unordered" []
    order (PositionBy a) = arm "by" [("attribute", name a)]

baseAttribute : BaseAttributeDesc -> Json
baseAttribute a = obj [("name", name a.name), ("type", type a.type), ("writing", writing a.writing)]

definition : DefinitionDesc -> Json
definition (DefinitionBase m as) = arm "base" [("writeMode", writeMode m), ("attributes", setNE (mapNE baseAttribute as))]
  where
    writeMode : WriteModeDesc -> Json
    writeMode WriteInsertOnly = arm "insertOnly" []
    writeMode (WriteMutable g) = arm "mutable" [("lockGroup", name g)]
definition (DefinitionDerived h b) = arm "derived" [("heading", attributesNE h), ("body", relationExpr b)]

relation : RelationDesc -> Json
relation r = obj [("name", name r.name), ("key", namesSeqNE r.key), ("definition", definition r.definition)]

term : TermDesc -> Json
term (TermAttribute a) = arm "attribute" [("attribute", name a)]
term (TermOverlap a) = arm "overlap" [("attribute", name a)]

side : SideDesc -> Json
side s =
  obj [("relation", name s.relation), ("terms", seqNE (mapNE term s.terms)), ("where", exprSet s.whereConjuncts)]

slots : SlotsDesc -> Json
slots s = obj [("owner", name s.owner), ("count", name s.count)]

constraintRule : ConstraintRuleDesc -> Json
constraintRule (RuleKey s) = arm "key" [("side", side s)]
constraintRule (RuleInclusion f t) = arm "inclusion" [("from", side f), ("to", side t)]
constraintRule (RuleTuple r p) = arm "tuple" [("relation", name r), ("predicate", expr p)]
constraintRule (RuleDenial v) = arm "denial" [("violations", relationExpr v)]
constraintRule (RuleFirstWriterWinsKey r) = arm "firstWriterWinsKey" [("relation", name r)]
constraintRule (RuleDenseSequence r a) = arm "denseSequence" [("relation", name r), ("attribute", name a)]
constraintRule (RuleSequence m s) = arm "sequence" [("member", side m), ("slots", slots s)]
constraintRule (RuleHierarchy m s r) = arm "hierarchy" [("member", side m), ("slots", slots s), ("root", namesSeqNE r)]

constraint : ConstraintDesc -> Json
constraint c =
  obj [ ("name", name c.name), ("disclosure", str (disclosureText c.disclosure)), ("rule", constraintRule c.rule) ]

lockGroup : LockGroupDesc -> Json
lockGroup g =
  obj [ ("name", name g.name), ("key", attributesSeqNE g.key), ("firstInsert", str (firstInsertText g.firstInsert))
      , ("locking", str (lockingText g.locking)) ]

fn : FnDesc -> Json
fn f =
  obj [ ("name", name f.name), ("args", seq (map attribute f.args)), ("returns", returns f.returns)
      , ("language", str (languageText f.language)), ("volatility", str (volatilityText f.volatility))
      , ("body", str f.body) ]
  where
    returns : FnReturnsDesc -> Json
    returns (ReturnsScalar t) = arm "scalar" [("type", type t)]
    returns (ReturnsRelation h r) = arm "relation" [("heading", attributesSeqNE h), ("rows", JInt r.value)]

------------------------------------------------------------------------------------------------------------------------
-- 2.7 Update programs, 2.8 access, 2.9 endpoints
------------------------------------------------------------------------------------------------------------------------

change : ChangeDesc -> Json
change c =
  obj [ ("op", str (changeOpText c.op)), ("relation", name c.relation), ("tuples", tuples c.tuples)
      , ("guards", exprSet c.guards) ]
  where
    tuples : TuplesDesc -> Json
    tuples (TuplesParam n) = arm "param" [("name", name n)]
    tuples (TuplesExpr b) = arm "expr" [("body", relationExpr b)]

readBack : ReadBackDesc -> Json
readBack r = obj [("name", name r.name), ("body", relationExpr r.body)]

updateProgram : UpdateProgramDesc -> Json
updateProgram u =
  obj [ ("name", name u.name), ("mode", str (programModeText u.mode)), ("params", params u.params)
      , ("changes", setNE (mapNE change u.changes)), ("reads", set (map readBack u.reads))
      , ("expected", set (map (\e => obj [("constraint", name e.constraint), ("arm", name e.arm)]) u.expected)) ]

claims : ClaimsDesc -> Json
claims c = obj [("name", name c.name), ("attributes", attributesNE c.attributes), ("source", src c.source)]
  where
    at : TokenAtDesc -> Json
    at AtPayload = arm "payload" []
    at (AtClaim n) = arm "claim" [("claim", name n)]
    src : ClaimsSourceDesc -> Json
    src (SourceToken a) = arm "token" [("at", at a)]
    src SourceAttested = arm "attested" []

policyTuples : PolicyTuplesDesc -> Json
policyTuples PolicyAll = arm "all" []
policyTuples (PolicyWhere p) = arm "where" [("predicate", expr p)]

policy : PolicyDesc -> Json
policy p = obj [("principal", name p.principal), ("relation", name p.relation), ("rule", rule' p.rule)]
  where
    rule' : PolicyRuleDesc -> Json
    rule' (RuleRead as u) = arm "read" [("attributes", namesNE as), ("using", policyTuples u)]
    rule' (RuleInsert c) = arm "insert" [("check", policyTuples c)]
    rule' (RuleUpdate as u c) =
      arm "update" [("attributes", namesNE as), ("using", policyTuples u), ("check", policyTuples c)]
    rule' (RuleDelete u) = arm "delete" [("using", policyTuples u)]

principal : PrincipalDesc -> Json
principal p =
  obj [ ("name", name p.name), ("claims", names p.claims), ("reads", names p.reads), ("updates", names p.updates)
      , ("releases", set (map release p.releases)), ("hiddenReads", names p.hiddenReads) ]
  where
    release : ReleaseDesc -> Json
    release r = obj [("relation", name r.relation), ("kind", str (releaseKindText r.kind))]

loginRole : LoginRoleDesc -> Json
loginRole l =
  obj [ ("name", name l.name), ("principals", namesNE l.principals), ("connections", int l.connections)
      , ("slaMillis", int l.slaMillis) ]

tool : ToolDesc -> Json
tool t = obj [("program", name t.program), ("title", str t.title), ("confirm", confirm t.confirm), ("ui", ui t.ui)]
  where
    option : ConfirmOptionDesc -> Json
    option o = obj [("value", str o.value), ("title", str o.title)]
    field : ConfirmFieldDesc -> Json
    field (FieldBoolean n ti d) = arm "boolean" [("name", name n), ("title", str ti), ("description", str d)]
    field (FieldText n ti d) = arm "text" [("name", name n), ("title", str ti), ("description", str d)]
    field (FieldChoice n ti d os) =
      arm "choice" [("name", name n), ("title", str ti), ("description", str d), ("options", seqNE (mapNE option os))]
    confirm : ConfirmDesc -> Json
    confirm ConfirmNone = arm "none" []
    confirm (ConfirmElicit m fs) = arm "elicit" [("message", str m), ("fields", seq (map field fs))]
    ui : ToolUiDesc -> Json
    ui UiNone = arm "none" []
    ui (UiApp r v) = arm "app" [("resource", name r), ("visibility", str (visibilityText v))]
    ui (UiViewless v) = arm "viewless" [("visibility", str (visibilityText v))]

mcpResource : McpResourceDesc -> Json
mcpResource (ResourceText n t) = arm "text" [("name", name n), ("text", str t)]
mcpResource (ResourceApp n h c b) =
  arm "app" [("name", name n), ("html", str h), ("csp", csp c), ("border", str (borderText b))]
  where
    origins : List String -> Json
    origins os = set (map str os)
    csp : CspDesc -> Json
    csp c' = obj [ ("connect", origins c'.connect), ("resource", origins c'.resource), ("frame", origins c'.frame)
                 , ("baseUri", origins c'.baseUri) ]

route : RouteDesc -> Json
route r = obj [("method", str (methodText r.method)), ("path", str r.path), ("program", name r.program)]

endpoint : EndpointDesc -> Json
endpoint (EndpointMcp n ti l p d a ts rs) =
  arm "mcp" [ ("name", name n), ("title", str ti), ("loginRole", name l), ("principal", name p), ("description", str d)
            , ("apps", str (appsText a)), ("tools", setNE (mapNE tool ts)), ("resources", set (map mcpResource rs)) ]
endpoint (EndpointHttp n l p rs) =
  arm "http" [("name", name n), ("loginRole", name l), ("principal", name p), ("routes", setNE (mapNE route rs))]

------------------------------------------------------------------------------------------------------------------------
-- 2.10 den flows
------------------------------------------------------------------------------------------------------------------------

flowType : FlowTypeDesc -> Json
flowType (FlowTypeOf t) = arm "type" [("type", type t)]
flowType (FlowTypeValues vs) = arm "values" [("values", namesSeqNE vs)]

flowAttribute : FlowAttributeDesc -> Json
flowAttribute a = obj [("name", name a.name), ("type", flowType a.type)]

payload : PayloadDesc -> Json
payload p = obj [("attributes", set (map payloadAttribute p.attributes))]
  where
    element : ElementDesc -> Json
    element (ElementValue t) = arm "value" [("type", flowType t)]
    element (ElementTuple as) = arm "tuple" [("attributes", setNE (mapNE flowAttribute as))]
    taggedArm : TaggedArmDesc -> Json
    taggedArm a = obj [("tag", name a.tag), ("attributes", set (map flowAttribute a.attributes))]
    payloadAttribute : PayloadAttributeDesc -> Json
    payloadAttribute (PayloadFlat n t) = arm "flat" [("name", name n), ("type", flowType t)]
    payloadAttribute (PayloadSequence n e) = arm "sequence" [("name", name n), ("element", element e)]
    payloadAttribute (PayloadTagged n as) = arm "tagged" [("name", name n), ("arms", seqNE (mapNE taggedArm as))]

errorPayload : ErrorPayloadDesc -> Json
errorPayload ErrorNever = arm "never" []
errorPayload (ErrorPayload p) = arm "payload" [("payload", payload p)]

again : AgainDesc -> Json
again AgainUntilSettled = arm "untilSettled" []
again AgainOnce = arm "once" []

due : DueDesc -> Json
due DueSpawned = arm "spawned" []
due (DueAfter m) = arm "after" [("millis", int m)]
due (DueAt a) = arm "at" [("attribute", name a)]

commit : CommitDesc -> Json
commit CommitNothing = arm "nothing" []
commit (CommitThrough u c) = arm "through" [("updateProgram", name u), ("clock", set (map entry c))]
  where
    entry : ClockEntryDesc -> Json
    entry e = obj [("param", name e.param), ("resolution", str (resolutionText e.resolution))]

flowRead : FlowReadDesc -> Json
flowRead r = obj [("name", name r.name), ("query", name r.query), ("bind", set (arguments r.bind))]

await : AwaitDesc -> Json
await a = obj [("relation", name a.relation), ("key", setNE (bindingsNE a.key))]

task : TaskDesc -> Json
task t =
  obj [ ("name", name t.name), ("input", payload t.input), ("output", payload t.output)
      , ("error", errorPayload t.error), ("reads", set (map flowRead t.reads)), ("awaits", set (map await t.awaits))
      , ("uses", seq (map name t.uses)), ("retry", again t.retry), ("waits", again t.waits), ("due", due t.due)
      , ("commit", commit t.commit) ]

finish : FinishDesc -> Json
finish f =
  obj [ ("reads", names f.reads), ("output", payload f.output), ("error", errorPayload f.error)
      , ("uses", seq (map name f.uses)), ("retry", again f.retry), ("waits", again f.waits)
      , ("commit", commit f.commit) ]

mutual
  spawn : SpawnDesc -> Json
  spawn (SpawnOne t i) = arm "one" [("target", name t), ("input", set (arguments i))]
  spawn (SpawnEach o s t i) =
    arm "each" [ ("of", str (spawnOfText o)), ("sequence", name s), ("target", name t)
               , ("input", set (arguments i)) ]
  spawn (SpawnByArm a as) = arm "byArm" [("attribute", name a), ("arms", setNE (armSpawns as))]

  spawns : List SpawnDesc -> List Json
  spawns [] = []
  spawns (s :: ss) = spawn s :: spawns ss

  armSpawns : NonEmpty ArmSpawnsDesc -> NonEmpty Json
  armSpawns (MkNonEmpty a as) = MkNonEmpty (armSpawn a) (armSpawnList as)

  armSpawnList : List ArmSpawnsDesc -> List Json
  armSpawnList [] = []
  armSpawnList (a :: as) = armSpawn a :: armSpawnList as

  armSpawn : ArmSpawnsDesc -> Json
  armSpawn (MkArmSpawns t ss) = obj [("tag", name t), ("spawns", seq (spawns ss))]

taskGroup : TaskGroupDesc -> Json
taskGroup g =
  obj [("name", name g.name), ("input", payload g.input), ("start", seq (spawns g.start)), ("finish", finish g.finish)]

cronField : CronFieldDesc -> Json
cronField CronEvery = arm "every" []
cronField (CronAt vs) = arm "at" [("values", setNE (mapNE int vs))]

trigger : TriggerDesc -> Json
trigger (TriggerSchedule c ms) = arm "schedule" [("cron", cron c), ("members", namesNE ms)]
  where
    cron : CronDesc -> Json
    cron c' = obj [ ("minute", cronField c'.minute), ("hour", cronField c'.hour)
                  , ("dayOfMonth", cronField c'.dayOfMonth), ("month", cronField c'.month)
                  , ("dayOfWeek", cronField c'.dayOfWeek) ]
trigger TriggerOperator = arm "operator" []
trigger TriggerApp = arm "app" []

root : RootDesc -> Json
root r =
  obj [ ("name", name r.name), ("trigger", trigger r.trigger), ("source", rootSource r.source)
      , ("input", payload r.input), ("start", seq (spawns r.start)), ("finish", finish r.finish)
      , ("exclusive", exclusive r.exclusive), ("window", window r.window)
      , ("precondition", precondition r.precondition) ]
  where
    rootSource : RootSourceDesc -> Json
    rootSource RootGiven = arm "given" []
    rootSource (RootDerived k q) = arm "derived" [("key", setNE (mapNE flowAttribute k)), ("query", name q)]
    exclusive : ExclusiveDesc -> Json
    exclusive Shared = arm "shared" []
    exclusive (Exclusive k c) = arm "exclusive" [("key", expr k), ("contended", str (contendedText c))]
    window : WindowDesc -> Json
    window WindowAlways = arm "always" []
    window (WindowUtcHours o c) = arm "utcHours" [("opens", int o), ("closes", int c)]
    precondition : PreconditionDesc -> Json
    precondition PreconditionNone = arm "none" []
    precondition (PreconditionIdle fs) = arm "idle" [("flows", namesNE fs)]

edge : EdgeDesc -> Json
edge e = obj [("name", name e.name), ("from", name e.from), ("to", name e.to), ("spawns", seq (spawns e.spawns))]

flow : FlowDesc -> Json
flow f =
  obj [ ("name", name f.name), ("writer", name f.writer), ("tasks", set (map task f.tasks))
      , ("groups", set (map taskGroup f.groups)), ("roots", set (map root f.roots)), ("edges", set (map edge f.edges))
      , ("resources", set (map resource f.resources)), ("pauseHandles", names f.pauseHandles) ]
  where
    resource : FlowResourceDesc -> Json
    resource r = obj [("name", name r.name), ("seats", int r.seats)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nat : Nat -> Json
nat n = JInt (natToInteger n)

||| A layer of the description, written from its spec.
export
schemaJson : SchemaDesc -> Json
schemaJson = encodeOut encodeKnot (SObj schemaObj)

||| A relation's canonical value, as the description writes it, from its spec (a publication's digest takes its
||| source's).
export
relationJson : RelationDesc -> Json
relationJson = encodeOut encodeKnot (SObj relationObj)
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

------------------------------------------------------------------------------------------------------------------------
-- 2.1 The description and its schema layers
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
schema : SchemaDesc -> Json
schema s =
  obj [ ("name", name s.name), ("bases", names s.bases), ("refinements", set (map refinement s.refinements))
      , ("enumerations", set (map enumeration s.enumerations)), ("sums", set (map sumType s.sums))
      , ("relations", set (map relation s.relations)), ("constraints", set (map constraint s.constraints))
      , ("lockGroups", set (map lockGroup s.lockGroups)), ("functions", set (map fn s.functions))
      , ("claims", set (map claims s.claims)), ("policies", set (map policy s.policies))
      , ("queries", set (map query s.queries)), ("updatePrograms", set (map updateProgram s.updatePrograms))
      , ("principals", set (map principal s.principals)), ("loginRoles", set (map loginRole s.loginRoles))
      , ("endpoints", set (map endpoint s.endpoints)), ("flows", set (map flow s.flows)) ]

||| A layer with its position as built, so two layers of one name stay two (the reader refuses the second).
Layer : Type
Layer = (Nat, SchemaDesc)

||| Whether a layer may come next: each of its bases is written, or names no layer of the description (the reader
||| refuses such a base; the writer still writes every layer).
ready : List String -> List String -> Layer -> Bool
ready all' written (_, s) = all (\b => orB (elem b.text written) (not (elem b.text all'))) s.bases

||| The least ready layer by (name, position as built), in one pass.
leastReady : List String -> List String -> List Layer -> Lookup Layer
leastReady all' written ls = least Missing ls
  where
    before : Layer -> Layer -> Bool
    before (i, a) (j, b) = case compare a.name.text b.name.text of
      LT => True
      EQ => i < j
      GT => False
    least : Lookup Layer -> List Layer -> Lookup Layer
    least best [] = best
    least best (l :: rest) =
      if ready all' written l
        then least (case best of { Found b => if before l b then Found l else Found b; Missing => Found l }) rest
        else least best rest

removeAt : Nat -> List Layer -> List Layer
removeAt _ [] = []
removeAt i (l :: ls) = if fst l == i then ls else l :: removeAt i ls

||| Kahn's order, the least name first among the layers that may come next; layers on a cycle follow in name order
||| (the reader refuses them). Fuel: one layer is written per round, so the layers' count suffices.
order : Nat -> List String -> List String -> List Layer -> List SchemaDesc
order Z _ _ ls = map snd ls
order (S k) all' written ls =
  case leastReady all' written ls of
    Found (i, s) => s :: order k all' (s.name.text :: written) (removeAt i ls)
    Missing => map snd (sortBy (\a, b => compare (snd a).name.text (snd b).name.text) ls)

||| The layers in their one admissible order: each after all its bases, the least name first among
||| the layers that may come next. O(n^2 (1 + b)) for n layers of at most b bases: a description has a few layers.
export
canonicalSchemas : NonEmpty SchemaDesc -> NonEmpty SchemaDesc
canonicalSchemas ss@(MkNonEmpty s rest) =
  let all' = map (\x => x.name.text) (s :: rest)
      layers = zip [0 .. length rest] (s :: rest)
  in case order (S (length rest)) all' [] layers of
       (x :: xs) => MkNonEmpty x xs
       [] => ss

||| The description's canonical value.
export
encodeDescJson : SemanticDesc -> Json
encodeDescJson d = obj [("root", name d.root), ("schemas", seqNE (mapNE schema (canonicalSchemas d.schemas)))]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The description's canonical value: written from its spec, its layers in their one order (the stack's).
export
encodeDescJson : SemanticDesc -> Json
encodeDescJson d = encodeOut encodeKnot (SObj descriptionObj) (toRaw d)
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

||| The description's canonical text, the one text the digest is taken over.
export
encodeDesc : SemanticDesc -> String
encodeDesc d = printJson (encodeDescJson d)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The domain of the digest: the format and its version (NUL-free, as a domain must be).
export
descDigestDomain : DigestDomain
descDigestDomain = digestDomain "grizzle.desc.v3" Refl

||| The installation's identity: SHA-256 of `grizzle.desc.v3`, one 0x00 byte, and the
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The domain of the digest: the format and its version (NUL-free, as a domain must be). The version it names is the
||| format's own: domainVersion proves formatVersion is 42, so a format change that does not move this domain does not
||| compile (format 4 had left it at v3, so the TypeScript writer's digest and this one disagreed).
export
descDigestDomain : DigestDomain
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
descDigestDomain = digestDomain "grizzle.desc.v42" Refl

0 domainVersion : Grizzle.Desc.Ast.formatVersion = 42
domainVersion = Refl

||| The installation's identity: SHA-256 of `grizzle.desc.v42`, one 0x00 byte, and the
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
descDigestDomain = digestDomain "grizzle.desc.v43" Refl

0 domainVersion : Grizzle.Desc.Ast.formatVersion = 43
domainVersion = Refl

||| The installation's identity: SHA-256 of `grizzle.desc.v43`, one 0x00 byte, and the
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
descDigestDomain = digestDomain "grizzle.desc.v44" Refl

0 domainVersion : Grizzle.Desc.Ast.formatVersion = 44
domainVersion = Refl

||| The installation's identity: SHA-256 of `grizzle.desc.v44`, one 0x00 byte, and the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| description's canonical text. The sidecars are never hashed.
export
descDigest : SemanticDesc -> Digest
descDigest d = sha256Domain descDigestDomain (bytesFromUtf8 (encodeDesc d))

export
descDigestHex : SemanticDesc -> String
descDigestHex d = digestHex (descDigest d)

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The span table: `files` a set (sorted by text, each once), every span's `file` moved with its file, and `spans`
||| in their one order, ascending by node (the reader refuses two spans of one node). O(f log f + s f + s log s).
spanTable : SpanTable -> Json
spanTable t =
  let texts = map (\f => printJson (str f.text)) t.files
      unique = dedupe (sortBy (\x, y => compare (fst x) (fst y)) (zip texts (map (.text) t.files)))
      moved = map (\n => MkNodeSpan n.node (movedFile texts (map fst unique) n.file) n.line n.column n.lineFromOne n.columnFromOne) t.spans
  in obj [ ("files", JArray (map (\f => str (snd f)) unique))
         , ("spans", seq (map nodeSpan (sortBy (\x, y => compare x.node y.node) moved))) ]
  where
    nodeSpan : NodeSpan -> Json
    nodeSpan n = obj [("node", nat n.node), ("file", nat n.file), ("line", nat n.line), ("column", nat n.column)]
    dedupe : List (String, String) -> List (String, String)
    dedupe [] = []
    dedupe [x] = [x]
    dedupe (x :: y :: rest) = if fst x == fst y then dedupe (y :: rest) else x :: dedupe (y :: rest)
    position : String -> Nat -> List String -> Lookup Nat
    position _ _ [] = Missing
    position x i (y :: ys) = if x == y then Found i else position x (S i) ys
    textAt : Nat -> List String -> Lookup String
    textAt _ [] = Missing
    textAt Z (x :: _) = Found x
    textAt (S n) (_ :: xs) = textAt n xs
    ||| The index of a span's file among the written files; an index naming no file stays as it is (refused).
    movedFile : List String -> List String -> Nat -> Nat
    movedFile ts us i = case textAt i ts of
      Found x => case position x 0 us of
        Found j => j
        Missing => i
      Missing => i

emitMap : EmitMap -> Json
emitMap m = obj [("exports", set (map export' m.exports))]
  where
    export' : Export -> Json
    export' e = obj [ ("kind", str (declKindText e.kind)), ("name", name e.name), ("module", str e.modulePath.text)
                    , ("export", name e.exportName) ]

||| The compile input's member holding the description.
export
descriptionMember : String
descriptionMember = "description"

||| The compile input's canonical value.
export
encodeInputJson : CompileInput -> Json
encodeInputJson i =
  obj [ ("format", str formatName), ("version", JInt formatVersion), (descriptionMember, encodeDescJson i.description)
      , ("spans", spanTable i.spans), ("emit", emitMap i.emit) ]

||| The compile input's canonical text, the wire form.
export
encodeInput : CompileInput -> String
encodeInput i = printJson (encodeInputJson i)

------------------------------------------------------------------------------------------------------------------------
-- Preorder indices
------------------------------------------------------------------------------------------------------------------------
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A span's node: its members in canonical order.
public export
nodeSpanJson : NodeSpan n f -> Json
nodeSpanJson s =
  JObject [ ("column", JInt s.column.value), ("file", JInt (natToInteger s.file.value)), ("line", JInt s.line.value)
          , ("node", JInt (natToInteger s.node.value)) ]

||| The span table: its files and spans, each already in its one order.
export
spanTable : SpanTable n -> Json
spanTable t = JObject [("files", JArray (fileNodes t.files)), ("spans", JArray (map nodeSpanJson t.spans))]


export
emitMap : EmitMap -> Json
emitMap = encodeOut encodeKnot (SObj emitMapObj)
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

mutual
  ||| The objects a value holds, itself included: the preorder indices it spans.
  export
  objectCount : Json -> Nat
  objectCount (JObject ms) = S (memberObjects ms)
  objectCount (JArray js) = elementObjects js
  objectCount _ = Z

  memberObjects : List (String, Json) -> Nat
  memberObjects [] = Z
  memberObjects ((_, j) :: ms) = objectCount j + memberObjects ms

  elementObjects : List Json -> Nat
  elementObjects [] = Z
  elementObjects (j :: js) = objectCount j + elementObjects js

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A request for a node's preorder index: its position among the requests, and the rest of its path.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A description's count of nodes: the objects its canonical value holds, in preorder (objectCount), which its span
||| table's node indices are below.
export
descNodes : SemanticDesc -> Nat
descNodes d = objectCount (encodeDescJson d)

||| One installation's compile input: the description, alone hashed, and its two sidecars, its span table's nodes those
||| of the description itself (descNodes): no table names a node the description does not hold.
public export
record CompileInput where
  constructor MkCompileInput
  description : SemanticDesc
  spans : SpanTable (descNodes description)
  emit : EmitMap

||| The compile input's member holding the description.
public export
descriptionMember : String
descriptionMember = "description"

||| The compile input's canonical value, its members in canonical order.
export
encodeInputJson : CompileInput -> Json
encodeInputJson i =
  JObject [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", JString formatName)
          , ("spans", spanTable i.spans), ("version", JInt formatVersion) ]

||| The compile input's canonical text, the wire form.
export
encodeInput : CompileInput -> String
encodeInput i = printJson (encodeInputJson i)

------------------------------------------------------------------------------------------------------------------------
-- Preorder indices
------------------------------------------------------------------------------------------------------------------------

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
Request : Type
Request = (Nat, JsonPath)

||| A request below the current node: its position, the segment it enters next, and the rest of its path.
Pending : Type
Pending = (Nat, JsonSegment, JsonPath)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
missing : Pending -> (Nat, Lookup Nat)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Scalars and arrays inherit their enclosing object. At the root there is none.
data Position = Node Nat | Within Nat

missing : Pending -> (Nat, Lookup Position)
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
missing (n, _, _) = (n, Missing)

||| The requests ending here, and those going deeper.
split : List Request -> (List Nat, List Pending)
split [] = ([], [])
split ((n, []) :: rs) = let (e, p) = split rs in (n :: e, p)
split ((n, seg :: rest) :: rs) = let (e, p) = split rs in (e, (n, seg, rest) :: p)

keyOf : Pending -> String
keyOf (_, AtKey k, _) = k
keyOf (_, AtIndex _, _) = ""

indexOf : Pending -> Nat
indexOf (_, AtIndex i, _) = i
indexOf (_, AtKey _, _) = Z

isKey : Pending -> Bool
isKey (_, AtKey _, _) = True
isKey (_, AtIndex _, _) = False

rest' : Pending -> Request
rest' (n, _, p) = (n, p)

mutual
  ||| The answers to the requests (paths relative to `j`, whose preorder index is `here`), and `j`'s object count.
  ||| Each node is visited once: a subtree no request enters is counted by `objectCount`, one a request enters by
  ||| this walk. With the requests sorted per object and array, O(size + k * d * log k) for k requests d deep.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  walk : Nat -> Json -> List Request -> (Nat, List (Nat, Lookup Nat))
  walk _ j [] = (objectCount j, [])
  walk here (JObject ms) rs =
    let (ends, pending) = split rs
        (keys, others) = partition isKey pending
        (n, as) = walkMembers (S here) ms (sortBy (\x, y => compare (keyOf x) (keyOf y)) keys)
    in (S n, map (\e => (e, Found here)) ends ++ map missing others ++ as)
  walk here (JArray js) rs =
    let (ends, pending) = split rs
        (keys, indexes) = partition isKey pending
        (n, as) = walkElements here 0 js (sortBy (\x, y => compare (indexOf x) (indexOf y)) indexes)
    in (n, map (\e => (e, Missing)) ends ++ map missing keys ++ as)
  walk _ _ rs = (Z, map (\r => (fst r, Missing)) rs)

  ||| Members in canonical order (by name) against requests sorted by the member they enter: one merge.
  walkMembers : Nat -> List (String, Json) -> List Pending -> (Nat, List (Nat, Lookup Nat))
  walkMembers _ ms [] = (memberObjects ms, [])
  walkMembers _ [] qs = (Z, map missing qs)
  walkMembers at ((k, j) :: ms) qs =
    let (none, from) = span (\q => keyOf q < k) qs
        (mine, later) = span (\q => keyOf q == k) from
        (c, as) = walk at j (map rest' mine)
        (c', as') = walkMembers (at + c) ms later
    in (c + c', map missing none ++ as ++ as')

  ||| Elements in order against requests sorted by index: one merge.
  walkElements : Nat -> Nat -> List Json -> List Pending -> (Nat, List (Nat, Lookup Nat))
  walkElements _ _ js [] = (elementObjects js, [])
  walkElements _ _ [] qs = (Z, map missing qs)
  walkElements at i (j :: js) qs =
    let (none, from) = span (\q => indexOf q < i) qs
        (mine, later) = span (\q => indexOf q == i) from
        (c, as) = walk at j (map rest' mine)
        (c', as') = walkElements (at + c) (S i) js later
    in (c + c', map missing none ++ as ++ as')

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  walk : Lookup Position -> Nat -> Json -> List Request -> (Nat, List (Nat, Lookup Position))
  walk _ _ j [] = (objectCount j, [])
  walk _ here (JObject ms) rs =
    let (ends, pending) = split rs
        (keys, others) = partition isKey pending
        (n, as) = walkMembers (Found (Within here)) (S here) ms (sortBy (\x, y => compare (keyOf x) (keyOf y)) keys)
    in (S n, map (\e => (e, Found (Node here))) ends ++ map missing others ++ as)
  walk parent here (JArray js) rs =
    let (ends, pending) = split rs
        (keys, indexes) = partition isKey pending
        (n, as) = walkElements parent here 0 js (sortBy (\x, y => compare (indexOf x) (indexOf y)) indexes)
    in (n, map (\e => (e, parent)) ends ++ map missing keys ++ as)
  walk parent _ _ rs = (Z, map (\(n, path) => (n, if null path then parent else Missing)) rs)

  ||| Members in canonical order (by name) against requests sorted by the member they enter: one merge.
  walkMembers : Lookup Position -> Nat -> List (String, Json) -> List Pending -> (Nat, List (Nat, Lookup Position))
  walkMembers _ _ ms [] = (memberObjects ms, [])
  walkMembers _ _ [] qs = (Z, map missing qs)
  walkMembers parent at ((k, j) :: ms) qs =
    let (none, from) = span (\q => keyOf q < k) qs
        (mine, later) = span (\q => keyOf q == k) from
        (c, as) = walk parent at j (map rest' mine)
        (c', as') = walkMembers parent (at + c) ms later
    in (c + c', map missing none ++ as ++ as')

  ||| Elements in order against requests sorted by index: one merge.
  walkElements : Lookup Position -> Nat -> Nat -> List Json -> List Pending -> (Nat, List (Nat, Lookup Position))
  walkElements _ _ _ js [] = (elementObjects js, [])
  walkElements _ _ _ [] qs = (Z, map missing qs)
  walkElements parent at i (j :: js) qs =
    let (none, from) = span (\q => indexOf q < i) qs
        (mine, later) = span (\q => indexOf q == i) from
        (c, as) = walk parent at j (map rest' mine)
        (c', as') = walkElements parent (at + c) (S i) js later
    in (c + c', map missing none ++ as ++ as')

positions : Json -> List JsonPath -> List (Lookup Position)
positions _ [] = []
positions j paths =
  map snd (sortBy (\a, b => compare (fst a) (fst b)) (snd (walk Missing 0 j (zip [0 .. length paths] paths))))

||| Bind the path resolver to the original canonical description at decode time.
||| A refusal points to the closest enclosing object even when its path ends at an attribute.
export
sourceNodes : Json -> List JsonPath -> List (Lookup Nat)
sourceNodes j paths = map (mapLookup owner) (positions j paths)
  where
    owner : Position -> Nat
    owner (Node i) = i
    owner (Within i) = i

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
||| The preorder indices of the description's nodes at `paths` (each relative to the
||| description, which is node 0), in the paths' order: one walk of the description's canonical value. Missing where a
||| path names no object.
export
nodeIndexes : SemanticDesc -> List JsonPath -> List (Lookup Nat)
nodeIndexes _ [] = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
nodeIndexes d paths =
  map snd (sortBy (\a, b => compare (fst a) (fst b)) (snd (walk 0 (encodeDescJson d) (zip [0 .. length paths] paths))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nodeIndexes d paths = map exact (positions (encodeDescJson d) paths)
  where
    exact : Lookup Position -> Lookup Nat
    exact (Found (Node i)) = Found i
    exact _ = Missing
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

||| The preorder index of one node: the walk to it alone.
export
nodeIndex : SemanticDesc -> JsonPath -> Lookup Nat
nodeIndex d path = case nodeIndexes d [path] of
  (i :: _) => i
  [] => Missing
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

------------------------------------------------------------------------------------------------------------------------
-- What the writer writes, as equations (its definitions stay unexported, so a proof never unfolds the specs)
------------------------------------------------------------------------------------------------------------------------
||| A description already in its layer order is written from its spec as it is.
||| A description is written from its spec as it is written (toRaw).
export
0 descAs : (d : SemanticDesc) -> encodeDescJson d = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.descriptionObj) (toRaw d)
descAs d = Refl

||| The emit map is written from its spec.
export
0 emitAs : (e : EmitMap) -> emitMap e = encodeOut Grizzle.Desc.Spec.encodeKnot (SObj Grizzle.Desc.Spec.emitMapObj) e
emitAs e = Refl

||| The span table is its files and spans as they stand.
export
0 spanTableAs : (t : SpanTable n) -> spanTable t = JObject [("files", JArray (fileNodes t.files)), ("spans", JArray (map Grizzle.Desc.Encode.nodeSpanJson t.spans))]
spanTableAs t = Refl

||| The compile input is its members in canonical order.
export
0 inputAs : (i : CompileInput) -> encodeInputJson i
         = JObject [ ("description", encodeDescJson i.description), ("emit", emitMap i.emit), ("format", JString Grizzle.Desc.Ast.formatName)
                   , ("spans", spanTable i.spans), ("version", JInt Grizzle.Desc.Ast.formatVersion) ]
inputAs i = Refl

||| A compile input of no span (a description the Idris writer or a snapshot states): its span table indexed by the
||| description's count of nodes, erased, so never counted.
public export
unspanned : SemanticDesc -> EmitMap -> CompileInput
unspanned d e = MkCompileInput d noSpans e

||| A description's count of nodes is its canonical value's count of objects.
export
0 descNodesAs : (d : SemanticDesc) -> descNodes d = objectCount (encodeDescJson d)
descNodesAs d = Refl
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
