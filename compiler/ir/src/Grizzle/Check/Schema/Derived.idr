||| A derived relation's definition, decided at the description: what its key rests on, and what it reads. Owner
||| N-CONSTR.
|||
||| A derived relation's declared key becomes a functional dependency of every read over it (Logical.Build's catalogue
||| hands it to the closure's key repair), so it must hold of every state, never be taken on the author's word. Its body
||| is a set (a union of rules, a set of value tuples, or a least fixpoint: each built at a set head), so its whole
||| heading is a key of it by construction: `KeyedByHeading` is admitted on that proof alone. A key of fewer attributes
||| is admitted with the proof its body gives (`KeyedByBody`, Check.Schema.DerivedKey: distinct value tuples, or rules
||| each determining their head from it by the keys and equalities they read, disjoint on it), and is otherwise refused
||| (DerivedKeyNotImplied, naming the keys the body proves), as is a body that is not one flat set (nested, ordered,
||| limited, nearest or paged). A key naming an attribute the heading lacks, or one twice, and a heading naming an attribute
||| twice, are refused as such.
|||
||| A derived relation is a view over what it reads: the relations its rules' atoms and their semijoins and antijoins
||| name (`derivedReads`). A derived relation that reads itself through derived relations has no view order, and outside
||| a recursive body (a fixpoint, which reads itself as `self`) no set it denotes; `derivedCycles` refuses each.
|||
||| Contract with Check.Schema: `checkDerived` is called for every relation whose definition is derived, `at` its
||| `definition` node; an Accepted DerivedRelation is stored in the checked schema (Check.Schema.derivedRelations, by
||| the relation's qualified name). The relation's heading and key stay its description's (headingOf, resolvedKeys).
||| Check.Schema checks the heading's types, and gives `derivedCycles` every derived relation's reads.
module Grizzle.Check.Schema.Derived

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import public Grizzle.Check.Schema.DerivedKey

%default total

||| Why a derived relation's declared key holds.
public export
data DerivedKey : Type where
  ||| The key is the whole heading, each attribute once: a set's rows are distinct.
  KeyedByHeading : DerivedKey
  ||| The key is fewer attributes, which the body proves (Check.Schema.DerivedKey).
  KeyedByBody : (key : NonEmpty Name) -> (why : KeyProof) -> DerivedKey

||| An admitted derived relation: its heading, the body that computes it, and why its key holds.
public export
record DerivedRelation where
  constructor MkDerivedRelation
  heading : NonEmpty AttributeDesc
  body : RelationExprDesc
  key : DerivedKey

numbered : Nat -> List a -> List (Nat, a)
numbered _ [] = []
numbered n (x :: xs) = (n, x) :: numbered (S n) xs

-- A body that is one set: a flat one, or an order, a take or a nearest of one (the first n rows of a set by an order
-- the builder completes with its key are a set, keyed by its heading). A nest holds relations in its rows and a page
-- answers a window a caller moves, so neither is a relation.
oneSet : RelationExprDesc -> Bool
oneSet (RelRules _) = True
oneSet (RelValues _ _ _) = True
oneSet (RelRecursive _ _ _) = True
oneSet (RelOrder input _) = oneSet input
oneSet (RelTake input _) = oneSet input
oneSet (RelNearest input _ _) = oneSet input
oneSet (RelNest _ _ _ _) = False
oneSet (RelPage _ _ _) = False

-- The group-by columns of a body of one rule that aggregates: its plain term heads, where at least one other head is an
-- aggregate or a count and at least one is a term (one row per group; a rule of aggregates alone answers one row, keyed
-- by its heading).
groupByOf : RelationExprDesc -> List Name
groupByOf (RelRules (MkNonEmpty rule [])) =
  let heads = neToList rule.projection
      terms = concatMap (\p => case p.head of { HeadTerm _ => [p.name]; _ => [] }) heads
   in if length terms < length heads then terms else []
groupByOf _ = []

||| The derived relation `rel` (its description `r`), `at` its `definition` node, its declared heading and its body:
||| admitted with the proof its key holds, or refused. An inferred key is the whole heading (definedKey); a declared
||| one is checked at `definition.key.attributes`, against the keys of the relations its body reads (`keys`).
export
checkDerived : SourceKeys -> (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty AttributeDesc
            -> RelationExprDesc -> Verdict DerivedRelation
checkDerived keys rel r at heading body =
  let ks = map (.text) (neToList (definedKey r))
      hs = map (\a => a.name.text) (neToList heading)
      keyPath = at ++ [AtKey "key", AtKey "attributes"]
      twice = concatMap (\(j, h) => if elem h (take j hs)
                                      then [refuseAt (at ++ [AtKey "heading", AtIndex j]) (DuplicateAttribute rel h)] else [])
                (numbered 0 hs)
      named = concatMap (\(j, k) =>
                (if elem k hs then [] else [refuseAt (keyPath ++ [AtIndex j]) (UnknownAttribute rel k NoNearest)])
                ++ (if elem k (take j ks) then [refuseAt (keyPath ++ [AtIndex j]) (KeyRepeatsAttribute rel k)] else []))
                (numbered 0 ks)
      shape = if oneSet body then []
                else [refuseAt (at ++ [AtKey "body"])
                        (NotImplemented DerivedOverShapedBody)]
      group = groupByOf body
      proved = MkNonEmpty (neMap (.name) heading) (case group of { [] => []; (g :: gs) => [MkNonEmpty g gs] })
      why = if all (\h => elem h ks) hs then Found KeyedByHeading
              else mapLookup (KeyedByBody (definedKey r)) bodyProof
      notImplied = refuseAt (at ++ [AtKey "key"]) (DerivedKeyNotImplied rel (definedKey r) proved)
      narrower = case why of
        Found _ => []
        Missing => [notImplied]
  in case (twice ++ named ++ shape ++ (if null named then narrower else []), why) of
       ([], Found w) => Accepted (MkDerivedRelation heading body w)
       ((x :: xs), _) => Declined (MkNonEmpty x xs)
       ([], Missing) => Declined (MkNonEmpty notImplied [])
  where
    -- The proof the body gives a key of fewer attributes than its heading: its value tuples, or its rules.
    bodyProof : Lookup KeyProof
    bodyProof = case body of
      RelValues vh _ _ => if tuplesHoldKey (map (.name) (neToList vh)) (neToList (definedKey r)) (valueRows body) then Found TuplesDistinct else Missing
      RelRules arms => rulesHoldKey keys (neToList (definedKey r)) arms
      _ => Missing

||| What an expression reads, including types named by casts and typed literals.
public export
data BodyRead : Type where
  ReadsRelation : String -> BodyRead
  CallsFunction : Name -> BodyRead
  ReadsTransactionTime : BodyRead
  ReadsType : TypeDesc -> BodyRead

valueReads : ValueDesc -> List BodyRead
valueReads (ValueTyped ty _) = [ReadsType ty]
valueReads _ = []

mutual
  -- The relations a source names, and those its arguments read (a parameter or `self` names none).
  sourceReads : SourceDesc -> List BodyRead
  sourceReads (SourceRelation n) = [ReadsRelation n.text]
  sourceReads (SourceQuery _ bind _) = argsReads bind
  sourceReads (SourceRelationParam _) = []
  sourceReads SourceSelf = []
  sourceReads (SourceCall f args) = CallsFunction f :: argsReads args
  sourceReads (SourceBuiltin c) = builtinReads c

  builtinReads : BuiltinDesc -> List BodyRead
  builtinReads (BuiltinRest t p) = exprReads t ++ exprReads p
  builtinReads (BuiltinSplit t _) = exprReads t
  builtinReads (BuiltinSplitLast t _) = exprReads t
  builtinReads (BuiltinTokens t) = exprReads t
  builtinReads (BuiltinSeries l h) = exprReads l ++ exprReads h

  exprReads : ExprDesc -> List BodyRead
  exprReads (ExprSemijoin s bs) = sourceReads s ++ bindingsReads bs
  exprReads (ExprAntijoin s bs) = sourceReads s ++ bindingsReads bs
  exprReads (ExprCompute _ args) = exprsReads args
  exprReads (ExprCompare _ l r) = exprReads l ++ exprReads r
  exprReads (ExprAnd (MkNonEmpty x xs)) = exprReads x ++ exprsReads xs
  exprReads (ExprOr (MkNonEmpty x xs)) = exprReads x ++ exprsReads xs
  exprReads (ExprNot x) = exprReads x
  exprReads (ExprCond x a b) = exprReads x ++ exprReads a ++ exprReads b
  exprReads (ExprBetween x lo hi) = exprReads x ++ exprReads lo ++ exprReads hi
  exprReads (ExprIn x vs) = exprReads x ++ concatMap valueReads (neToList vs)
  exprReads (ExprCast ty x) = ReadsType ty :: exprReads x
  exprReads (ExprCall f args) = CallsFunction f :: argsReads args
  exprReads (ExprConstantAt r _ (MkNonEmpty x xs)) = ReadsRelation r.text :: exprReads x ++ exprsReads xs
  exprReads (ExprConstantHas r (MkNonEmpty x xs)) = ReadsRelation r.text :: exprReads x ++ exprsReads xs
  exprReads (ExprSumTag x) = exprReads x
  exprReads (ExprSumAttribute x _ _) = exprReads x
  exprReads (ExprSumMake n _ args) = ReadsType (TypeSum n) :: argsReads args
  exprReads (ExprCases x (MkNonEmpty a as)) = exprReads x ++ armReads a ++ armsReads as
  exprReads (ExprAttribute _ _) = []
  exprReads (ExprOuter _) = []
  exprReads (ExprParam _) = []
  exprReads (ExprClaim _ _) = []
  exprReads ExprValue = []
  exprReads (ExprField _) = []
  exprReads (ExprRow _) = []
  exprReads (ExprInput _) = []
  exprReads (ExprOutput _) = []
  exprReads ExprElement = []
  exprReads (ExprElementAttribute _) = []
  exprReads ExprTransactionTime = [ReadsTransactionTime]
  exprReads (ExprLiteral v) = valueReads v

  exprsReads : List ExprDesc -> List BodyRead
  exprsReads [] = []
  exprsReads (x :: xs) = exprReads x ++ exprsReads xs

  bindingsReads : List BindingDesc -> List BodyRead
  bindingsReads [] = []
  bindingsReads (MkBinding _ v :: bs) = exprReads v ++ bindingsReads bs

  argsReads : List ArgumentDesc -> List BodyRead
  argsReads [] = []
  argsReads (MkArgument _ v :: as) = exprReads v ++ argsReads as

  armReads : CaseArmDesc -> List BodyRead
  armReads (MkCaseArm _ v) = exprReads v

  armsReads : List CaseArmDesc -> List BodyRead
  armsReads [] = []
  armsReads (a :: as) = armReads a ++ armsReads as

||| A domain check can name another domain even when its base is a primitive.
export
checkTypes : CheckDesc -> List TypeDesc
checkTypes CheckNone = []
checkTypes (CheckPredicate e) = concatMap (\r => case r of { ReadsType t => [t]; _ => [] }) (exprReads e)

headReads : HeadDesc -> List BodyRead
headReads (HeadTerm v) = exprReads v
headReads HeadCount = []
headReads (HeadAggregate _ v) = exprReads v

ruleReads : RuleDesc -> List BodyRead
ruleReads r =
  concatMap (\a => sourceReads a.source ++ bindingsReads a.bindings) r.atoms
  ++ exprsReads r.selection
  ++ concatMap (\pr => headReads pr.head) (neToList r.projection)

||| Everything a derived relation's body reads, in reading order, repeats kept.
export
derivedBodyReads : RelationExprDesc -> List BodyRead
derivedBodyReads = go
  where
    go : RelationExprDesc -> List BodyRead
    go (RelRules arms) = concatMap ruleReads (neToList arms)
    go (RelValues _ _ _) = []
    go (RelRecursive _ base inductive) = concatMap ruleReads (neToList base) ++ concatMap ruleReads (neToList inductive)
    go (RelNest input _ _ child) = go input ++ go child
    go (RelOrder input _) = go input
    go (RelTake input _) = go input
    go (RelNearest input _ _) = go input
    go (RelPage input _ _) = go input

||| The relations a derived relation's body reads, each once.
export
derivedReads : RelationExprDesc -> List String
derivedReads body = nub (concatMap relation (derivedBodyReads body))
  where
    relation : BodyRead -> List String
    relation (ReadsRelation n) = [n]
    relation (CallsFunction _) = []
    relation ReadsTransactionTime = []
    relation (ReadsType _) = []

||| One derived relation: where it stands, its name and the relations its body reads.
public export
record DerivedReads where
  constructor MkDerivedReads
  at : JsonPath
  name : String
  reads : List String

||| Each derived relation that reads itself, directly or through other derived relations, refused at its definition.
||| The reads graph over derived relations is walked from each, each relation visited once per walk: O(V (V + E)).
export
derivedCycles : List DerivedReads -> List Refusal
derivedCycles ds = concatMap one ds
  where
    graph : TotalMap String (List String)
    graph = mapFromList (map (\d => (d.name, d.reads)) ds)

    -- Whether `target` is reached from `frontier`, each relation visited once (fuel: the derived relations' count).
    reaches : Nat -> String -> TotalMap String () -> List String -> Bool
    reaches Z _ _ _ = False
    reaches (S fuel) target seen [] = False
    reaches (S fuel) target seen (n :: rest) =
      if n == target then True
      else if memberMap n seen then reaches (S fuel) target seen rest
      else case lookupMap n graph of
        Found next => reaches fuel target (insertMap n () seen) (next ++ rest)
        Missing => reaches (S fuel) target seen rest

    one : DerivedReads -> List Refusal
    one d = if reaches (S (length ds)) d.name emptyMap d.reads
              then [refuseAt (d.at ++ [AtKey "definition", AtKey "body"])
                      (NotImplemented DerivedReadsItself)]
              else []
