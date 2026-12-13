||| The optimizer's rule dispatch: the body of each rule `Opt.Rules.*` implements, by its identity, and the first rule of
||| a list that changes a term. Decorrelation is `Opt.Decorrelate`'s and dispatched by `Opt.Passes`, which never asks
||| this module for it.
module Grizzle.Opt.Rules

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Existence

%default total

||| The rules this module's submodules implement: every rule but decorrelation's.
public export
data LocalRule : RuleId -> Type where
  LSelectTrue       : LocalRule SelectTrue
  LSelectFalse      : LocalRule SelectFalse
  LSelectDuplicate  : LocalRule SelectDuplicate
  LEmptyRegion      : LocalRule EmptyRegion
  LConstantRow      : LocalRule ConstantRow
  LEmptyArm         : LocalRule EmptyArm
  LEmptyDependent   : LocalRule EmptyDependentJoin
  LEmptyInput       : LocalRule EmptyInput
  LEmptyBinding     : LocalRule EmptyBinding
  LLetDead          : LocalRule LetDead
  LRegionFusion     : LocalRule RegionFusion
  LSelfJoinCollapse : LocalRule SelfJoinCollapse
  LKeyedAggregation : LocalRule KeyedAggregation
  LSemijoinOneRow   : LocalRule SemijoinOneRow
  LSemijoinOverArms : LocalRule SemijoinOverArms
  LSemijoinGate     : LocalRule SemijoinGate

||| A rule with the proof that this module implements it.
public export
record Local where
  constructor MkLocal
  ruleOf : RuleId
  implemented : LocalRule ruleOf

||| The body of a rule, by its identity.
export
ruleAt : LocalRule r -> (q : Rel renv cenv h) -> Attempt r q
ruleAt LSelectTrue       q = selectTrue q
ruleAt LSelectFalse      q = selectFalse q
ruleAt LSelectDuplicate  q = selectDuplicate q
ruleAt LEmptyRegion      q = emptyRegion q
ruleAt LConstantRow      q = constantRow q
ruleAt LEmptyArm         q = emptyArm q
ruleAt LEmptyDependent   q = emptyDependentJoin q
ruleAt LEmptyInput       q = emptyInput q
ruleAt LEmptyBinding     q = emptyBinding q
ruleAt LLetDead          q = letDead q
ruleAt LRegionFusion     q = regionFusion q
ruleAt LSelfJoinCollapse q = selfJoinCollapse q
ruleAt LKeyedAggregation q = keyedAggregation q
ruleAt LSemijoinOneRow   q = semijoinOneRow q
ruleAt LSemijoinOverArms q = semijoinOverArms q
ruleAt LSemijoinGate     q = semijoinGate q

||| The first rule of `rules`, in the order given, that changes `q`, applied (`applyRule`); `Unchanged` where none does.
||| Each pass fixes its order, so the result is deterministic.
export
firstChange : List Local -> (q : Rel renv cenv h) -> RewriteOut q
firstChange [] _ = unchanged
firstChange (MkLocal r l :: rest) q =
  let out = applyRule r q (ruleAt l q) in
  if isUnchanged out then firstChange rest q else out
