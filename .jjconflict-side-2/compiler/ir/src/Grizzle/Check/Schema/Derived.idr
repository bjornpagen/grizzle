||| A derived relation's definition, decided at the description: what its key rests on, and what it reads. Owner
||| N-CONSTR.
|||
||| A derived relation's declared key becomes a functional dependency of every read over it (Logical.Build's catalogue
||| hands it to the closure's key repair), so it must hold of every state, never be taken on the author's word. Its body
||| is a set (a union of rules, a set of value tuples, or a least fixpoint: each built at a set head), so its whole
||| heading is a key of it by construction: `KeyedByHeading` is admitted on that proof alone. A key of fewer attributes
||| holds of no body by construction, so it is admitted as `KeyNeedsCheck`, its positions in the declared heading:
||| Check.Schema hands it to SetWise, which checks at commit that no key value holds two rows (or proves it from the
||| body's closure), and refuses it until SetWise decides it. A body that is not one flat set (nested, ordered,
||| limited, nearest or paged) is refused. A key naming an attribute the heading lacks, or one twice, and a heading naming an attribute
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

%default total

||| Why a derived relation's declared key holds.
public export
data DerivedKey : Type where
  ||| The key is the whole heading, each attribute once: a set's rows are distinct.
  KeyedByHeading : DerivedKey
  ||| A key of fewer attributes than the heading, by position in the declared heading, in the key's order: it holds
  ||| only where SetWise checks it (no key value holds two rows).
  KeyNeedsCheck : (positions : NonEmpty Bits32) -> DerivedKey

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

-- A path without its last segment (the relation's own node, from its `definition` node).
parentOf : JsonPath -> JsonPath
parentOf [] = []
parentOf [_] = []
parentOf (x :: y :: rest) = x :: parentOf (y :: rest)

-- A body that is one flat set.
flatSet : RelationExprDesc -> Bool
flatSet (RelRules _) = True
flatSet (RelValues _ _) = True
flatSet (RelRecursive _ _ _) = True
flatSet (RelNest _ _ _ _) = False
flatSet (RelOrder _ _) = False
flatSet (RelTake _ _) = False
flatSet (RelNearest _ _ _) = False
flatSet (RelPage _ _ _) = False

||| The derived relation `rel` (its description `r`), `at` its `definition` node, its declared heading and its body:
||| admitted with the proof its key holds, or refused.
export
checkDerived : (relation : QualName) -> RelationDesc -> (at : JsonPath) -> NonEmpty AttributeDesc -> RelationExprDesc
            -> Verdict DerivedRelation
checkDerived rel r at heading body =
  let ks = map (.text) (neToList r.key)
      hs = map (\a => a.name.text) (neToList heading)
      keyPath = parentOf at ++ [AtKey "key"]
      twice = concatMap (\(j, h) => if elem h (take j hs)
                                      then [refuseAt (at ++ [AtKey "heading", AtIndex j]) (DuplicateAttribute rel h)] else [])
                (numbered 0 hs)
      named = concatMap (\(j, k) =>
                (if elem k hs then [] else [refuseAt (keyPath ++ [AtIndex j]) (UnknownAttribute rel k NoNearest)])
                ++ (if elem k (take j ks) then [refuseAt (keyPath ++ [AtIndex j]) (KeyRepeatsAttribute rel k)] else []))
                (numbered 0 ks)
      shape = if flatSet body then []
                else [refuseAt (at ++ [AtKey "body"])
                        (NotImplemented "a derived relation over a nested, ordered, limited, nearest or paged body")]
  in case twice ++ named ++ shape of
       [] => Accepted (MkDerivedRelation heading body
                (if all (\h => elem h ks) hs then KeyedByHeading
                 else KeyNeedsCheck (neMap (\k => positionIn 0 k.text hs) r.key)))
       (x :: xs) => Declined (MkNonEmpty x xs)
  where
    -- a key attribute's position in the heading (every one stands there: `named` refused any other)
    positionIn : Bits32 -> String -> List String -> Bits32
    positionIn i _ [] = i
    positionIn i k (h :: rest) = if h == k then i else positionIn (i + 1) k rest

mutual
  -- The relations a source names, and those its arguments read (a parameter or `self` names none).
  sourceReads : SourceDesc -> List String
  sourceReads (SourceRelation n) = [n.text]
  sourceReads (SourceQuery _ bind) = argsReads bind
  sourceReads (SourceRelationParam _) = []
  sourceReads SourceSelf = []
  sourceReads (SourceCall _ args) = argsReads args

  exprReads : ExprDesc -> List String
  exprReads (ExprSemijoin s bs) = sourceReads s ++ bindingsReads bs
  exprReads (ExprAntijoin s bs) = sourceReads s ++ bindingsReads bs
  exprReads (ExprCompute _ args) = exprsReads args
  exprReads (ExprCompare _ l r) = exprReads l ++ exprReads r
  exprReads (ExprAnd (MkNonEmpty x xs)) = exprReads x ++ exprsReads xs
  exprReads (ExprOr (MkNonEmpty x xs)) = exprReads x ++ exprsReads xs
  exprReads (ExprNot x) = exprReads x
  exprReads (ExprCond x a b) = exprReads x ++ exprReads a ++ exprReads b
  exprReads (ExprBetween x lo hi) = exprReads x ++ exprReads lo ++ exprReads hi
  exprReads (ExprIn x _) = exprReads x
  exprReads (ExprCast _ x) = exprReads x
  exprReads (ExprCall _ args) = argsReads args
  exprReads (ExprConstantAt r _ (MkNonEmpty x xs)) = r.text :: exprReads x ++ exprsReads xs
  exprReads (ExprConstantHas r (MkNonEmpty x xs)) = r.text :: exprReads x ++ exprsReads xs
  exprReads (ExprSumTag x) = exprReads x
  exprReads (ExprSumAttribute x _ _) = exprReads x
  exprReads (ExprSumMake _ _ args) = argsReads args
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
  exprReads ExprTransactionTime = []
  exprReads (ExprLiteral _) = []

  exprsReads : List ExprDesc -> List String
  exprsReads [] = []
  exprsReads (x :: xs) = exprReads x ++ exprsReads xs

  bindingsReads : List BindingDesc -> List String
  bindingsReads [] = []
  bindingsReads (MkBinding _ v :: bs) = exprReads v ++ bindingsReads bs

  argsReads : List ArgumentDesc -> List String
  argsReads [] = []
  argsReads (MkArgument _ v :: as) = exprReads v ++ argsReads as

  armReads : CaseArmDesc -> List String
  armReads (MkCaseArm _ v) = exprReads v

  armsReads : List CaseArmDesc -> List String
  armsReads [] = []
  armsReads (a :: as) = armReads a ++ armsReads as

headReads : HeadDesc -> List String
headReads (HeadTerm v) = exprReads v
headReads HeadCount = []
headReads (HeadAggregate _ v) = exprReads v

ruleReads : RuleDesc -> List String
ruleReads r =
  concatMap (\a => sourceReads a.source ++ bindingsReads a.bindings) r.atoms
  ++ exprsReads r.selection
  ++ concatMap (\pr => headReads pr.head) (neToList r.projection)

||| The relations a derived relation's body reads, each once.
export
derivedReads : RelationExprDesc -> List String
derivedReads body = nub (go body)
  where
    go : RelationExprDesc -> List String
    go (RelRules arms) = concatMap ruleReads (neToList arms)
    go (RelValues _ _) = []
    go (RelRecursive _ base inductive) = concatMap ruleReads (neToList base) ++ concatMap ruleReads (neToList inductive)
    go (RelNest input _ _ child) = go input ++ go child
    go (RelOrder input _) = go input
    go (RelTake input _) = go input
    go (RelNearest input _ _) = go input
    go (RelPage input _ _) = go input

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
                      (NotImplemented "a derived relation that reads itself through derived relations (a recursive body reads itself as self)")]
              else []
