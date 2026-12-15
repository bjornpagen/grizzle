<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A derived relation's definition. Owner N-CONSTR.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A derived relation's definition, decided at the description: what its key rests on, and what it reads. Owner
||| N-CONSTR.
|||
||| A derived relation's declared key becomes a functional dependency of every read over it (Logical.Build's catalogue
||| hands it to the closure's key repair), so it must hold of every state, never be taken on the author's word. Its body
||| is a set (a union of rules, a set of value tuples, or a least fixpoint: each built at a set head), so its whole
||| heading is a key of it by construction: `KeyedByHeading` is admitted on that proof alone. A key of fewer attributes
||| is admitted with the proof its body gives (`KeyedByBody`, Check.Schema.DerivedKey: distinct value tuples, or rules
||| each determining their head from it by the keys and equalities they read, disjoint on it), and is otherwise probed at
||| commit (`KeyedByProbe`, Logical.DerivedCheck) where its body is rules none aggregating, except over constant
||| rows, which no write changes; otherwise it is refused (DerivedKeyNotImplied, naming the keys the body proves), as is a body that is not one flat set (nested, ordered,
||| limited, nearest or paged). A key naming an attribute the heading lacks, or one twice, and a heading naming an attribute
||| twice, are refused as such.
|||
||| A derived relation is a view over what it reads: the relations its rules' atoms and their semijoins and antijoins
||| name (`derivedReads`). A derived relation that reads itself through derived relations has no view order, and outside
||| a recursive body (a fixpoint, which reads itself as `self`) no set it denotes; `derivedCycles` refuses each.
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
|||
||| Contract with Check.Schema: `checkDerived` is called for every relation whose definition is derived, `at` its
||| `definition` node; an Accepted DerivedRelation is stored in the checked schema (Check.Schema.derivedRelations, by
||| the relation's qualified name). The relation's heading and key stay its description's (headingOf, resolvedKeys).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
module Grizzle.Check.Schema.Derived

import Grizzle.Base.Prelude
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Check.Schema checks the heading's types, and gives `derivedCycles` every derived relation's reads.
module Grizzle.Check.Schema.Derived

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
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
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

||| An admitted derived relation: its heading and the body that computes it.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import public Grizzle.Check.Schema.DerivedKey
import Grizzle.Check.Schema.TupleConstraint

%default total

||| Why a derived relation's declared key holds.
public export
data DerivedKey : Type where
  ||| The key is the whole heading, each attribute once: a set's rows are distinct.
  KeyedByHeading : DerivedKey
  ||| The key is fewer attributes, which the body proves (Check.Schema.DerivedKey).
  KeyedByBody : (key : NonEmpty Name) -> (why : KeyProof) -> DerivedKey
  ||| The key is fewer attributes, which the body does not prove: a commit-time probe of the rows each write makes arrive
  ||| in the relation refuses two of its rows agreeing on the key and differing elsewhere (Logical.DerivedCheck).
  KeyedByProbe : (key : NonEmpty Name) -> DerivedKey

||| An admitted derived relation: its heading, the body that computes it, and why its key holds.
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
public export
record DerivedRelation where
  constructor MkDerivedRelation
  heading : NonEmpty AttributeDesc
  body : RelationExprDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

export
checkDerived : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty AttributeDesc -> RelationExprDesc
            -> Verdict DerivedRelation
checkDerived _ _ at _ _ = declinedAt at (NotImplemented "a derived relation")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  key : DerivedKey
  ||| Its gates (Desc's), which every program reading it inherits (Check.Program's inheritedGates): a reader whose caller
  ||| does not meet them is refused before its statements run, never answered fewer rows.
  gates : List ExprDesc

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

-- A body whose arriving rows a commit-time probe reads (Logical.Definitions.arrivalsThrough): rules, none aggregating
-- (an aggregate's rows are recomputed, never an arrival), none recursive.
probeable : RelationExprDesc -> Bool
probeable (RelRules arms) =
  all (\r => all (\p => case p.head of { HeadTerm _ => True; _ => False }) (neToList r.projection)) (neToList arms)
probeable _ = False

||| Why a key of a derived relation (its heading `heading`, its body `body`, the keys of what the body reads `keys`, the
||| relations it may read as constants `rels`) holds: the whole heading (a set's rows are distinct); fewer attributes
||| its body proves (Check.Schema.DerivedKey); or fewer it does not prove, probed at commit, where its body is rules
||| none aggregating that a write can change. Missing: no write-time probe can hold it (a body of constant rows no
||| write changes, or one a probe reads no arrivals of), so it is refused. The one decision of the own key
||| (checkDerived) and of every key declared over the relation (Check.Catalogue's keyOver).
export
derivedKeyOf : SourceKeys -> Relations -> NonEmpty AttributeDesc -> RelationExprDesc -> NonEmpty Name -> Lookup DerivedKey
derivedKeyOf keys rels heading body key =
  let ks = map (.text) (neToList key) in
  if all (\a => elem a.name.text ks) (neToList heading) then Found KeyedByHeading
    else case bodyProof of
      Found kp => Found (KeyedByBody key kp)
      Missing => if andB (probeable body) (not (constantBody rels body)) then Found (KeyedByProbe key) else Missing
  where
    -- The proof the body gives a key of fewer attributes than its heading: its value tuples, or its rules.
    bodyProof : Lookup KeyProof
    bodyProof = case body of
      RelValues vh _ _ => if tuplesHoldKey (map (.name) (neToList vh)) (neToList key) (valueRows body) then Found TuplesDistinct else Missing
      RelRules arms => rulesHoldKey keys (neToList key) arms
      _ => Missing

||| The keys a derived relation's body proves, named by a refusal of a key it cannot hold: its whole heading, and a
||| grouping rule's group-by columns.
export
provedKeysOf : NonEmpty AttributeDesc -> RelationExprDesc -> NonEmpty (NonEmpty Name)
provedKeysOf heading body = MkNonEmpty (neMap (.name) heading) (case groupByOf body of { [] => []; (g :: gs) => [MkNonEmpty g gs] })

||| The derived relation `rel` (its description `r`), `at` its `definition` node, its declared heading and its body:
||| admitted with the proof its key holds, or refused. An inferred key is the whole heading (definedKey); a declared
||| one is checked at `definition.key.attributes`, against the keys of the relations its body reads (`keys`): proved by
||| the body, or probed at commit; one a body of constant rows (`rels`: value tuples, or rules over them alone) does
||| not prove is refused, since no write changes those rows.
export
checkDerived : SourceKeys -> Relations -> (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty AttributeDesc
            -> RelationExprDesc -> List ExprDesc -> Verdict DerivedRelation
checkDerived keys rels rel r at heading body gates =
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
      why = derivedKeyOf keys rels heading body (definedKey r)
      notImplied = refuseAt (at ++ [AtKey "key"]) (DerivedKeyNotImplied rel (definedKey r) (provedKeysOf heading body))
      narrower = case why of
        Found _ => []
        Missing => [notImplied]
  in case (twice ++ named ++ shape ++ (if null named then narrower else []), why) of
       ([], Found w) => Accepted (MkDerivedRelation heading body w gates)
       ((x :: xs), _) => Declined (MkNonEmpty x xs)
       ([], Missing) => Declined (MkNonEmpty notImplied [])

||| What an expression reads, including types named by casts and typed literals.
public export
data BodyRead : Type where
  ReadsRelation : (source : JsonPath) -> String -> BodyRead
  CallsFunction : Name -> BodyRead
  ReadsTransactionTime : BodyRead
  ReadsType : TypeDesc -> BodyRead

valueReads : ValueDesc -> List BodyRead
valueReads (ValueTyped ty _) = [ReadsType ty]
valueReads _ = []

-- Grow paths from the leaf end so following a child costs one cons. Only relation reads keep a source.
mutual
  sourceReads : JsonPath -> SourceDesc -> List BodyRead
  sourceReads p (SourceRelation n) = [ReadsRelation (reverse p) n.text]
  sourceReads p (SourceQuery _ bind _) = argsReads (AtKey "bind" :: p) 0 bind
  sourceReads _ (SourceRelationParam _) = []
  sourceReads _ (SourceLet _) = []
  sourceReads p (SourceAdded n) = [ReadsRelation (reverse p) n.text]
  sourceReads _ SourceSelf = []
  sourceReads p (SourceCall f args) = CallsFunction f :: argsReads (AtKey "args" :: p) 0 args
  sourceReads p (SourceBuiltin c) = builtinReads p c
  sourceReads p (SourceSumArm c _) = exprReads (AtKey "cell" :: p) c
  sourceReads _ (SourceRequest _) = []
  sourceReads _ (SourceRequestSequence _ _) = []

  builtinReads : JsonPath -> BuiltinDesc -> List BodyRead
  builtinReads p (BuiltinRest t pre) = exprReads (AtKey "text" :: p) t ++ exprReads (AtKey "prefix" :: p) pre
  builtinReads p (BuiltinSplit t _) = exprReads (AtKey "text" :: p) t
  builtinReads p (BuiltinSplitLast t _) = exprReads (AtKey "text" :: p) t
  builtinReads p (BuiltinTokens t) = exprReads (AtKey "text" :: p) t
  builtinReads p (BuiltinSeries l h) = exprReads (AtKey "low" :: p) l ++ exprReads (AtKey "high" :: p) h

  exprReads : JsonPath -> ExprDesc -> List BodyRead
  exprReads p (ExprSemijoin s bs) = sourceReads (AtKey "source" :: p) s ++ bindingsReads p 0 bs
  exprReads p (ExprAntijoin s bs) = sourceReads (AtKey "source" :: p) s ++ bindingsReads p 0 bs
  exprReads p (ExprCompute _ args) = exprsReads (AtKey "args" :: p) 0 args
  exprReads p (ExprCompare _ l r) = exprReads (AtKey "left" :: p) l ++ exprReads (AtKey "right" :: p) r
  exprReads p (ExprAnd args) = nonEmptyReads (AtKey "args" :: p) args
  exprReads p (ExprOr args) = nonEmptyReads (AtKey "args" :: p) args
  exprReads p (ExprNot x) = exprReads (AtKey "arg" :: p) x
  exprReads p (ExprCond x a b) =
    exprReads (AtKey "pred" :: p) x ++ exprReads (AtKey "whenTrue" :: p) a ++ exprReads (AtKey "whenFalse" :: p) b
  exprReads p (ExprBetween x lo hi) =
    exprReads (AtKey "arg" :: p) x ++ exprReads (AtKey "low" :: p) lo ++ exprReads (AtKey "high" :: p) hi
  exprReads p (ExprIn x vs) = exprReads (AtKey "arg" :: p) x ++ concatMap valueReads (neToList vs)
  exprReads p (ExprCast ty x) = ReadsType ty :: exprReads (AtKey "arg" :: p) x
  exprReads p (ExprCall f args) = CallsFunction f :: argsReads (AtKey "args" :: p) 0 args
  exprReads p (ExprConstantAt r _ ks) = ReadsRelation (reverse (AtKey "relation" :: p)) r.text :: nonEmptyReads (AtKey "key" :: p) ks
  exprReads p (ExprConstantHas r ks) = ReadsRelation (reverse (AtKey "relation" :: p)) r.text :: nonEmptyReads (AtKey "key" :: p) ks
  exprReads p (ExprSumTag x) = exprReads (AtKey "arg" :: p) x
  exprReads p (ExprSumAttribute x _ _) = exprReads (AtKey "arg" :: p) x
  exprReads p (ExprSumMake n _ args) = ReadsType (TypeSum n) :: argsReads (AtKey "attributes" :: p) 0 args
  exprReads p (ExprCases x (MkNonEmpty a as)) = exprReads (AtKey "subject" :: p) x ++ armReads p 0 a ++ armsReads p 1 as
  exprReads _ (ExprAttribute _ _) = []
  exprReads _ (ExprOuter _) = []
  exprReads _ (ExprParam _) = []
  exprReads _ (ExprClaim _ _) = []
  exprReads _ ExprValue = []
  exprReads _ (ExprField _) = []
  exprReads _ (ExprRow _) = []
  exprReads _ (ExprInput _) = []
  exprReads _ (ExprOutput _) = []
  exprReads _ ExprElement = []
  exprReads _ (ExprElementAttribute _) = []
  exprReads _ ExprTransactionTime = [ReadsTransactionTime]
  exprReads _ (ExprLiteral v) = valueReads v

  nonEmptyReads : JsonPath -> NonEmpty ExprDesc -> List BodyRead
  nonEmptyReads p (MkNonEmpty x xs) = exprReads (AtIndex 0 :: p) x ++ exprsReads p 1 xs

  exprsReads : JsonPath -> Nat -> List ExprDesc -> List BodyRead
  exprsReads _ _ [] = []
  exprsReads p i (x :: xs) = exprReads (AtIndex i :: p) x ++ exprsReads p (S i) xs

  bindingsReads : JsonPath -> Nat -> List BindingDesc -> List BodyRead
  bindingsReads _ _ [] = []
  bindingsReads p i (MkBinding _ v :: bs) =
    exprReads (AtKey "value" :: AtIndex i :: AtKey "bindings" :: p) v ++ bindingsReads p (S i) bs

  argsReads : JsonPath -> Nat -> List ArgumentDesc -> List BodyRead
  argsReads _ _ [] = []
  argsReads p i (MkArgument _ v :: as) = exprReads (AtKey "value" :: AtIndex i :: p) v ++ argsReads p (S i) as

  armReads : JsonPath -> Nat -> CaseArmDesc -> List BodyRead
  armReads p i (MkCaseArm _ v) = exprReads (AtKey "value" :: AtIndex i :: AtKey "arms" :: p) v

  armsReads : JsonPath -> Nat -> List CaseArmDesc -> List BodyRead
  armsReads _ _ [] = []
  armsReads p i (a :: as) = armReads p i a ++ armsReads p (S i) as

||| A domain check can name another domain even when its base is a primitive.
export
checkTypes : CheckDesc -> List TypeDesc
checkTypes CheckNone = []
checkTypes (CheckPredicate e) = concatMap (\r => case r of { ReadsType t => [t]; _ => [] }) (exprReads [] e)

headReads : JsonPath -> HeadDesc -> List BodyRead
headReads p (HeadTerm v) = exprReads (AtKey "value" :: p) v
headReads _ HeadCount = []
headReads p (HeadAggregate _ v) = exprReads (AtKey "arg" :: p) v

eachRead : JsonPath -> (JsonPath -> a -> List BodyRead) -> List a -> List BodyRead
eachRead p f = go 0
  where
    go : Nat -> List a -> List BodyRead
    go _ [] = []
    go i (x :: xs) = f (AtIndex i :: p) x ++ go (S i) xs

ruleReads : JsonPath -> RuleDesc -> List BodyRead
ruleReads p r =
  eachRead (AtKey "atoms" :: p) (\q, a => sourceReads (AtKey "source" :: q) a.source ++ bindingsReads q 0 a.bindings) r.atoms
  ++ exprsReads (AtKey "selection" :: p) 0 r.selection
  ++ eachRead (AtKey "projection" :: p) (\q, pr => headReads (AtKey "head" :: q) pr.head) (neToList r.projection)

||| Everything a derived relation's body reads, in reading order, repeats kept.
export
derivedBodyReads : RelationExprDesc -> List BodyRead
derivedBodyReads = go []
  where
    go : JsonPath -> RelationExprDesc -> List BodyRead
    go p (RelRules arms) = eachRead (AtKey "arms" :: p) ruleReads (neToList arms)
    go _ (RelValues _ _ _) = []
    go p (RelRecursive _ base inductive) =
      eachRead (AtKey "base" :: p) ruleReads (neToList base) ++ eachRead (AtKey "inductive" :: p) ruleReads (neToList inductive)
    go p (RelNest input _ _ child) = go (AtKey "input" :: p) input ++ go (AtKey "child" :: p) child
    go p (RelOrder input _) = go (AtKey "input" :: p) input
    go p (RelTake input _) = go (AtKey "input" :: p) input
    go p (RelNearest input _ _) = go (AtKey "input" :: p) input
    go p (RelPage input _ _) = go (AtKey "input" :: p) input

||| The relations a derived relation's body reads, each once.
export
derivedReads : RelationExprDesc -> List String
derivedReads body = nub (concatMap relation (derivedBodyReads body))
  where
    relation : BodyRead -> List String
    relation (ReadsRelation _ n) = [n]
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
