module Grizzle.Logical.Calls

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- The declared functions a logical term calls. `relationsRead` (Logical.Rel) names the catalogue relations a term
-- reads; `functionsCalled` names the declared functions it calls, so the two together name every declared object a
-- term depends on (the access proofs grant both). Each function below puts its names before an accumulator, in
-- reading order, repeats kept, linear in the term's size. Registry functions (`EApply`) are PostgreSQL's built-ins,
-- not declared functions, and are not named.

------------------------------------------------------------------------------------------------------------------------
-- Scalar terms
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| Every `ECall` of a term, at every depth.
  export
  exprCallsOnto : Expr ctx tp -> List String -> List String
  exprCallsOnto (ECol _ _) acc = acc
  exprCallsOnto (EParam _ _) acc = acc
  exprCallsOnto (EClaim _ _ _) acc = acc
  exprCallsOnto (ELit _ _) acc = acc
  exprCallsOnto ETransactionTime acc = acc
  exprCallsOnto (EApply _ as) acc = argsCallsOnto as acc
  exprCallsOnto (ECall fn _ as) acc = fn :: namedCallsOnto as acc
  exprCallsOnto (EAnd x xs) acc = exprCallsOnto x (listCallsOnto xs acc)
  exprCallsOnto (EOr x xs) acc = exprCallsOnto x (listCallsOnto xs acc)
  exprCallsOnto (ENot x) acc = exprCallsOnto x acc
  exprCallsOnto (ECond c a b) acc = exprCallsOnto c (exprCallsOnto a (exprCallsOnto b acc))
  exprCallsOnto (EIn x _ _) acc = exprCallsOnto x acc
  exprCallsOnto (ESumTag _ x) acc = exprCallsOnto x acc
  exprCallsOnto (ESumField x _ _ _) acc = exprCallsOnto x acc
  exprCallsOnto (ESumMake _ _ as) acc = namedCallsOnto as acc
  exprCallsOnto (ECases x a as) acc = exprCallsOnto x (armCallsOnto a (armsCallsOnto as acc))

  argsCallsOnto : Args ctx ts -> List String -> List String
  argsCallsOnto ArgNil acc = acc
  argsCallsOnto (ArgCons x xs) acc = exprCallsOnto x (argsCallsOnto xs acc)

  ||| Every `ECall` of a list of named arguments.
  export
  namedCallsOnto : NamedArgs ctx -> List String -> List String
  namedCallsOnto NamedNil acc = acc
  namedCallsOnto (NamedCons _ _ x xs) acc = exprCallsOnto x (namedCallsOnto xs acc)

  ||| Every `ECall` of a list of terms.
  export
  listCallsOnto : List (Expr ctx tp) -> List String -> List String
  listCallsOnto [] acc = acc
  listCallsOnto (x :: xs) acc = exprCallsOnto x (listCallsOnto xs acc)

  armCallsOnto : CaseArm ctx tp -> List String -> List String
  armCallsOnto (MkCaseArm _ x) acc = exprCallsOnto x acc

  armsCallsOnto : List (CaseArm ctx tp) -> List String -> List String
  armsCallsOnto [] acc = acc
  armsCallsOnto (a :: as) acc = armCallsOnto a (armsCallsOnto as acc)

||| Every `ECall` of a projection's terms.
export
projCallsOnto : Proj ctx fs -> List String -> List String
projCallsOnto ProjNil acc = acc
projCallsOnto (ProjCons e rest) acc = exprCallsOnto e (projCallsOnto rest acc)

------------------------------------------------------------------------------------------------------------------------
-- Relational terms
------------------------------------------------------------------------------------------------------------------------

atomCallsOnto : Atom renv cenv h -> List String -> List String
atomCallsOnto (AtomCall fn _ args) acc = fn :: namedCallsOnto args acc
atomCallsOnto (AtomRel _) acc = acc
atomCallsOnto (AtomImport _) acc = acc
atomCallsOnto (AtomLet _ _) acc = acc
atomCallsOnto (AtomRows _ _) acc = acc
atomCallsOnto (AtomValues _ _) acc = acc

atomsCallsOnto : Atoms renv cenv out -> List String -> List String
atomsCallsOnto AtomsNil acc = acc
atomsCallsOnto (AtomsSnoc rest a) acc = atomsCallsOnto rest (atomCallsOnto a acc)

groupingCallsOnto : Grouping ctx fs -> List String -> List String
groupingCallsOnto GroupNil acc = acc
groupingCallsOnto (GroupKey e rest) acc = exprCallsOnto e (groupingCallsOnto rest acc)
groupingCallsOnto (GroupAgg _ (MkAnyExpr _ e) rest) acc = exprCallsOnto e (groupingCallsOnto rest acc)

orderKeysCallsOnto : List (OrderKey ctx) -> List String -> List String
orderKeysCallsOnto [] acc = acc
orderKeysCallsOnto (MkOrderKey (MkAnyExpr _ e) _ :: ks) acc = exprCallsOnto e (orderKeysCallsOnto ks acc)

limitCallsOnto : Limit cenv -> List String -> List String
limitCallsOnto Unlimited acc = acc
limitCallsOnto (LimitTo e) acc = exprCallsOnto e acc

doutCallsOnto : DOut k cenv l r h -> List String -> List String
doutCallsOnto SemiOut acc = acc
doutCallsOnto AntiOut acc = acc
doutCallsOnto (InnerOut _ p) acc = projCallsOnto p acc
doutCallsOnto (OneOut _ p) acc = projCallsOnto p acc

mutual
  ||| Every declared function a relational term calls, before an accumulator.
  export
  functionsCalledOnto : Rel renv cenv h -> List String -> List String
  functionsCalledOnto (Join _ atoms sel p _ _) acc = atomsCallsOnto atoms (listCallsOnto sel (projCallsOnto p acc))
  functionsCalledOnto (GroupBy _ input g _) acc = functionsCalledOnto input (groupingCallsOnto g acc)
  functionsCalledOnto (OrderLimit _ input (MkOrderBy k ks) lim _) acc =
    functionsCalledOnto input (orderKeysCallsOnto (k :: ks) (limitCallsOnto lim acc))
  functionsCalledOnto (FacetUnion a b rest _) acc =
    functionsCalledOnto a (functionsCalledOnto b (armsCalledOnto rest acc))
  functionsCalledOnto (Fix base arm _) acc = functionsCalledOnto base (functionsCalledOnto arm acc)
  functionsCalledOnto (Let bound body _) acc = functionsCalledOnto bound (functionsCalledOnto body acc)
  functionsCalledOnto (DJoin _ left right out _) acc =
    functionsCalledOnto left (functionsCalledOnto right (doutCallsOnto out acc))

  armsCalledOnto : List (Rel renv cenv h) -> List String -> List String
  armsCalledOnto [] acc = acc
  armsCalledOnto (a :: as) acc = functionsCalledOnto a (armsCalledOnto as acc)

||| Every declared function a term calls, at every nesting depth (`Let`, `Fix` and dependent joins included): each
||| set-returning function an `AtomCall` reads, and each scalar function an `ECall` calls in any of the term's scalar
||| terms (selections, heads, groupings, orders, limits, dependent-join outputs, call arguments).
export
functionsCalled : Rel renv cenv h -> List String
functionsCalled r = functionsCalledOnto r []
