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
import Grizzle.Desc.Located
import Grizzle.Check.Schema.Verdict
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

||| An admitted derived relation: its heading, the body that computes it (at its place, where a program building it
||| refuses its terms), and why its key holds.
public export
record DerivedRelation where
  constructor MkDerivedRelation
  heading : NonEmpty AttributeDesc
  body : RelationExprDesc
  bodyAt : At body
  key : DerivedKey
  ||| Its gates (Desc's), at their place, which every program reading it inherits (Check.Program's inheritedGates): a
  ||| reader whose caller does not meet them is refused before its statements run, never answered fewer rows.
  gates : List ExprDesc
  gatesAt : At gates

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

||| The derived relation `rel` (its description `r`), its definition `DefinitionDerived k heading body gates` at its place
||| `at`: admitted with the proof its key holds, or refused. An inferred key is the whole heading (definedKey); a declared
||| one is checked at its attributes, against the keys of the relations its body reads (`keys`): proved by the body, or
||| probed at commit; one a body of constant rows (`rels`: value tuples, or rules over them alone) does not prove is
||| refused, since no write changes those rows.
export
checkDerived : SourceKeys -> Relations -> (relation : QualName) -> RelationDesc -> (k : DerivedKeyDesc) -> (heading : NonEmpty AttributeDesc)
            -> (body : RelationExprDesc) -> (gates : List ExprDesc) -> At (DefinitionDerived k heading body gates) -> Verdict DerivedRelation
checkDerived keys rels rel r k heading body gates at =
  let ks = map (.text) (neToList (definedKey r))
      hs = map (\a => a.name.text) (neToList heading)
      twice = concatMap (\(j, (h ** a)) => if elem h.name.text (take j hs)
                                      then [refusePlaced a (DuplicateAttribute rel h.name.text)] else [])
                (numbered 0 (neToList (withPlaces1 heading (places1 (definitionDerivedHeading at)))))
      named = declaredNamed k (definitionDerivedKey at)
      shape = if oneSet body then []
                else [refusePlaced (definitionDerivedBody at)
                        (NotImplemented DerivedOverShapedBody)]
      group = groupByOf body
      proved = MkNonEmpty (neMap (.name) heading) (case group of { [] => []; (g :: gs) => [MkNonEmpty g gs] })
      why = if all (\h => elem h ks) hs then Found KeyedByHeading
              else case bodyProof of
                Found kp => Found (KeyedByBody (definedKey r) kp)
                Missing => if andB (probeable body) (not (constantBody rels body)) then Found (KeyedByProbe (definedKey r)) else Missing
      notImplied = refusePlaced (definitionDerivedKey at) (DerivedKeyNotImplied rel (definedKey r) proved)
      narrower = case why of
        Found _ => []
        Missing => [notImplied]
  in case (twice ++ named ++ shape ++ (if null named then narrower else []), why) of
       ([], Found w) => Accepted (MkDerivedRelation heading body (definitionDerivedBody at) w gates (definitionDerivedGates at))
       ((x :: xs), _) => Declined (MkNonEmpty x xs)
       ([], Missing) => Declined (MkNonEmpty notImplied [])
  where
    -- A declared key's attributes, each at its place: one the heading lacks, or one repeated, refused there. An
    -- inferred key is the heading itself.
    declaredNamed : (k' : DerivedKeyDesc) -> At k' -> List Refusal
    declaredNamed DerivedKeyInferred _ = []
    declaredNamed (DerivedKeyDeclared as) ka =
      let hs = map (\a => a.name.text) (neToList heading)
          ks = map (.text) (neToList as)
      in concatMap (\(j, (n ** a)) =>
           (if elem n.text hs then [] else [refusePlaced a (UnknownAttribute rel n.text NoNearest)])
           ++ (if elem n.text (take j ks) then [refusePlaced a (KeyRepeatsAttribute rel n.text)] else []))
           (numbered 0 (neToList (withPlaces1 as (places1 (derivedKeyDeclaredAttributes ka)))))

    -- The proof the body gives a key of fewer attributes than its heading: its value tuples, or its rules.
    bodyProof : Lookup KeyProof
    bodyProof = case body of
      RelValues vh _ _ => if tuplesHoldKey (map (.name) (neToList vh)) (neToList (definedKey r)) (valueRows body) then Found TuplesDistinct else Missing
      RelRules arms => rulesHoldKey keys (neToList (definedKey r)) arms
      _ => Missing

||| What an expression reads, including types named by casts and typed literals: a relation by its name, with the refusal
||| at the node naming it (a source, or a constant lookup's `relation`).
public export
data BodyRead : Type where
  ReadsRelation : (refuse : RefusalKind -> Refusal) -> (name : String) -> BodyRead
  CallsFunction : Name -> BodyRead
  ReadsTransactionTime : BodyRead
  ReadsType : TypeDesc -> BodyRead

valueReads : ValueDesc -> List BodyRead
valueReads (ValueTyped ty _) = [ReadsType ty]
valueReads _ = []

mutual
  sourceReads : (s : SourceDesc) -> At s -> List BodyRead
  sourceReads (SourceRelation n) p = [ReadsRelation (refusePlaced p) n.text]
  sourceReads (SourceQuery n bind rs) p = argsReads bind (places (sourceQueryBind p))
  sourceReads (SourceRelationParam _) _ = []
  sourceReads (SourceLet _) _ = []
  sourceReads (SourceAdded n) p = [ReadsRelation (refusePlaced p) n.text]
  sourceReads SourceSelf _ = []
  sourceReads (SourceSumArm c t) p = exprReads c (sourceSumArmCell p)
  sourceReads (SourceCall f args) p = CallsFunction f :: argsReads args (places (sourceCallArgs p))
  sourceReads (SourceBuiltin (BuiltinRest t pre)) p = exprReads t (restText p) ++ exprReads pre (restPrefix p)
  sourceReads (SourceBuiltin (BuiltinSplit t s)) p = exprReads t (splitText p)
  sourceReads (SourceBuiltin (BuiltinSplitLast t s)) p = exprReads t (splitLastText p)
  sourceReads (SourceBuiltin (BuiltinTokens t)) p = exprReads t (tokensText p)
  sourceReads (SourceBuiltin (BuiltinSeries l h)) p = exprReads l (seriesLow p) ++ exprReads h (seriesHigh p)

  export
  exprReads : (e : ExprDesc) -> At e -> List BodyRead
  exprReads (ExprSemijoin s bs) p = sourceReads s (semijoinSource p) ++ bindingsReads bs (places (semijoinBindings p))
  exprReads (ExprAntijoin s bs) p = sourceReads s (antijoinSource p) ++ bindingsReads bs (places (antijoinBindings p))
  exprReads (ExprCompute fn args) p = exprsReads args (places (computeArgs p))
  exprReads (ExprCompare op l r) p = exprReads l (compareLeft p) ++ exprReads r (compareRight p)
  exprReads (ExprAnd args) p = exprs1Reads args (places1 (andArgs p))
  exprReads (ExprOr args) p = exprs1Reads args (places1 (orArgs p))
  exprReads (ExprNot x) p = exprReads x (notArg p)
  exprReads (ExprCond x a b) p = exprReads x (condPred p) ++ exprReads a (condWhenTrue p) ++ exprReads b (condWhenFalse p)
  exprReads (ExprBetween x lo hi) p = exprReads x (betweenArg p) ++ exprReads lo (betweenLow p) ++ exprReads hi (betweenHigh p)
  exprReads (ExprIn x vs) p = exprReads x (inArg p) ++ concatMap valueReads (neToList vs)
  exprReads (ExprCast ty x) p = ReadsType ty :: exprReads x (castArg p)
  exprReads (ExprCall f args) p = CallsFunction f :: argsReads args (places (callArgs p))
  exprReads (ExprConstantAt r a ks) p = ReadsRelation (refusePlaced (constantAtRelation p)) r.text :: exprs1Reads ks (places1 (constantAtKey p))
  exprReads (ExprConstantHas r ks) p = ReadsRelation (refusePlaced (constantHasRelation p)) r.text :: exprs1Reads ks (places1 (constantHasKey p))
  exprReads (ExprSumTag x) p = exprReads x (sumTagArg p)
  exprReads (ExprSumAttribute x t a) p = exprReads x (sumAttributeArg p)
  exprReads (ExprSumMake n t args) p = ReadsType (TypeSum n) :: argsReads args (places (sumMakeAttributes p))
  exprReads (ExprCases x arms) p = exprReads x (casesSubject p) ++ arms1Reads arms (places1 (casesArms p))
  exprReads (ExprAttribute _ _) _ = []
  exprReads (ExprOuter _) _ = []
  exprReads (ExprParam _) _ = []
  exprReads (ExprClaim _ _) _ = []
  exprReads ExprValue _ = []
  exprReads (ExprField _) _ = []
  exprReads (ExprRow _) _ = []
  exprReads (ExprInput _) _ = []
  exprReads (ExprOutput _) _ = []
  exprReads ExprElement _ = []
  exprReads (ExprElementAttribute _) _ = []
  exprReads ExprTransactionTime _ = [ReadsTransactionTime]
  exprReads (ExprLiteral v) _ = valueReads v

  exprs1Reads : (xs : NonEmpty ExprDesc) -> Places1 xs -> List BodyRead
  exprs1Reads (MkNonEmpty x xs) (PFirst a rest) = exprReads x a ++ exprsReads xs rest

  exprsReads : (xs : List ExprDesc) -> Places xs -> List BodyRead
  exprsReads [] PNil = []
  exprsReads (x :: xs) (PCons a rest) = exprReads x a ++ exprsReads xs rest

  bindingsReads : (bs : List BindingDesc) -> Places bs -> List BodyRead
  bindingsReads [] PNil = []
  bindingsReads (MkBinding n v :: bs) (PCons a rest) = exprReads v (bindingValue a) ++ bindingsReads bs rest

  argsReads : (as : List ArgumentDesc) -> Places as -> List BodyRead
  argsReads [] PNil = []
  argsReads (MkArgument n v :: as) (PCons a rest) = exprReads v (argumentValue a) ++ argsReads as rest

  arms1Reads : (as : NonEmpty CaseArmDesc) -> Places1 as -> List BodyRead
  arms1Reads (MkNonEmpty (MkCaseArm t v) as) (PFirst a rest) = exprReads v (caseArmValue a) ++ armsReads as rest

  armsReads : (as : List CaseArmDesc) -> Places as -> List BodyRead
  armsReads [] PNil = []
  armsReads (MkCaseArm t v :: as) (PCons a rest) = exprReads v (caseArmValue a) ++ armsReads as rest

mutual
  -- The types a term names (a cast's, a typed literal's, a made sum's): what a domain's check depends on.
  exprTypes : ExprDesc -> List TypeDesc
  exprTypes (ExprCast ty x) = ty :: exprTypes x
  exprTypes (ExprLiteral (ValueTyped ty _)) = [ty]
  exprTypes (ExprSumMake n _ args) = TypeSum n :: argTypes args
  exprTypes (ExprCompute _ args) = listTypes args
  exprTypes (ExprCompare _ l r) = exprTypes l ++ exprTypes r
  exprTypes (ExprAnd (MkNonEmpty x xs)) = exprTypes x ++ listTypes xs
  exprTypes (ExprOr (MkNonEmpty x xs)) = exprTypes x ++ listTypes xs
  exprTypes (ExprNot x) = exprTypes x
  exprTypes (ExprCond x a b) = exprTypes x ++ exprTypes a ++ exprTypes b
  exprTypes (ExprBetween x lo hi) = exprTypes x ++ exprTypes lo ++ exprTypes hi
  exprTypes (ExprIn x vs) = exprTypes x ++ concatMap valueTypes (neToList vs)
  exprTypes (ExprCall _ args) = argTypes args
  exprTypes (ExprConstantAt _ _ (MkNonEmpty x xs)) = exprTypes x ++ listTypes xs
  exprTypes (ExprConstantHas _ (MkNonEmpty x xs)) = exprTypes x ++ listTypes xs
  exprTypes (ExprSumTag x) = exprTypes x
  exprTypes (ExprSumAttribute x _ _) = exprTypes x
  exprTypes (ExprCases x (MkNonEmpty (MkCaseArm _ v) as)) = exprTypes x ++ exprTypes v ++ armTypes as
  exprTypes (ExprSemijoin s bs) = sourceTypes s ++ bindingTypes bs
  exprTypes (ExprAntijoin s bs) = sourceTypes s ++ bindingTypes bs
  exprTypes _ = []

  valueTypes : ValueDesc -> List TypeDesc
  valueTypes (ValueTyped ty _) = [ty]
  valueTypes _ = []

  sourceTypes : SourceDesc -> List TypeDesc
  sourceTypes (SourceQuery _ bind _) = argTypes bind
  sourceTypes (SourceCall _ args) = argTypes args
  sourceTypes (SourceBuiltin (BuiltinRest t pre)) = exprTypes t ++ exprTypes pre
  sourceTypes (SourceBuiltin (BuiltinSplit t _)) = exprTypes t
  sourceTypes (SourceBuiltin (BuiltinSplitLast t _)) = exprTypes t
  sourceTypes (SourceBuiltin (BuiltinTokens t)) = exprTypes t
  sourceTypes (SourceBuiltin (BuiltinSeries l h)) = exprTypes l ++ exprTypes h
  sourceTypes (SourceSumArm c _) = exprTypes c
  sourceTypes _ = []

  listTypes : List ExprDesc -> List TypeDesc
  listTypes [] = []
  listTypes (x :: xs) = exprTypes x ++ listTypes xs

  argTypes : List ArgumentDesc -> List TypeDesc
  argTypes [] = []
  argTypes (MkArgument _ v :: as) = exprTypes v ++ argTypes as

  bindingTypes : List BindingDesc -> List TypeDesc
  bindingTypes [] = []
  bindingTypes (MkBinding _ v :: bs) = exprTypes v ++ bindingTypes bs

  armTypes : List CaseArmDesc -> List TypeDesc
  armTypes [] = []
  armTypes (MkCaseArm _ v :: as) = exprTypes v ++ armTypes as

||| A domain check can name another domain even when its base is a primitive.
export
checkTypes : CheckDesc -> List TypeDesc
checkTypes CheckNone = []
checkTypes (CheckPredicate e) = exprTypes e

mutual
  headReads : (h : HeadDesc) -> At h -> List BodyRead
  headReads (HeadTerm v) p = exprReads v (headTermValue p)
  headReads HeadCount _ = []
  headReads (HeadAggregate f v) p = exprReads v (headAggregateArg p)

  atomsReads : (as : List AtomDesc) -> Places as -> List BodyRead
  atomsReads [] PNil = []
  atomsReads (MkAtom s bs :: as) (PCons a rest) =
    sourceReads s (atomSource a) ++ bindingsReads bs (places (atomBindings a)) ++ atomsReads as rest

  projectionReads : (ps : List ProjectedDesc) -> Places ps -> List BodyRead
  projectionReads [] PNil = []
  projectionReads (MkProjected n h :: ps) (PCons a rest) = headReads h (projectedHead a) ++ projectionReads ps rest

  ruleReads : (r : RuleDesc) -> At r -> List BodyRead
  ruleReads (MkRule as sel prs) p =
    atomsReads as (places (ruleAtoms p))
    ++ exprsReads sel (places (ruleSelection p))
    ++ projection1Reads prs (places1 (ruleProjection p))

  projection1Reads : (ps : NonEmpty ProjectedDesc) -> Places1 ps -> List BodyRead
  projection1Reads (MkNonEmpty (MkProjected n h) ps) (PFirst a rest) = headReads h (projectedHead a) ++ projectionReads ps rest

  rulesReads : (rs : List RuleDesc) -> Places rs -> List BodyRead
  rulesReads [] PNil = []
  rulesReads (r :: rs) (PCons a rest) = ruleReads r a ++ rulesReads rs rest

  rules1Reads : (rs : NonEmpty RuleDesc) -> Places1 rs -> List BodyRead
  rules1Reads (MkNonEmpty r rs) (PFirst a rest) = ruleReads r a ++ rulesReads rs rest

||| Everything a derived relation's body (at its place) reads, in reading order, repeats kept.
export
derivedBodyReads : (b : RelationExprDesc) -> At b -> List BodyRead
derivedBodyReads (RelRules arms) p = rules1Reads arms (places1 (rulesArms p))
derivedBodyReads (RelValues _ _ _) _ = []
derivedBodyReads (RelRecursive h base inductive) p =
  rules1Reads base (places1 (recursiveBase p)) ++ rules1Reads inductive (places1 (recursiveInductive p))
derivedBodyReads (RelNest input n c child) p = derivedBodyReads input (nestInput p) ++ derivedBodyReads child (nestChild p)
derivedBodyReads (RelOrder input by) p = derivedBodyReads input (orderInput p)
derivedBodyReads (RelTake input c) p = derivedBodyReads input (takeInput p)
derivedBodyReads (RelNearest input by c) p = derivedBodyReads input (nearestInput p)
derivedBodyReads (RelPage input by f) p = derivedBodyReads input (pageInput p)

||| The relations a derived relation's body (at its place) reads, each once.
export
derivedReads : (b : RelationExprDesc) -> At b -> List String
derivedReads body p = nub (concatMap relation (derivedBodyReads body p))
  where
    relation : BodyRead -> List String
    relation (ReadsRelation _ n) = [n]
    relation (CallsFunction _) = []
    relation ReadsTransactionTime = []
    relation (ReadsType _) = []

||| One derived relation: its body's place, its name and the relations its body reads.
public export
record DerivedReads where
  constructor MkDerivedReads
  at : (b : RelationExprDesc ** At b)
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
              then [refusePlaced (DPair.snd d.at)
                      (NotImplemented DerivedReadsItself)]
              else []
