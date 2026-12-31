||| Den.Lower.Requests: a root's request and request sequences, named by the root itself, resolved to the relations den
||| declares for them. An author reads a root's requests (`{kind:"request", root}`, `{kind:"requestSequence", root,
||| field}` as an atom's source) and writes them (a change's target) without naming a relation den mints: each names a
||| commanded root kind of a flow of its own layer or of any transitive base layer (root kind names are unique across a
||| layer and its transitive bases, `visibleRoots`), resolved here to `<stem><Root>Request` and
||| `<stem><Root>Request<Field>` before any check reads the description, so the engine reads relations alone. A root no
||| visible flow declares, or a field that is no sequence of its input, is refused at the declaration naming it.
module Den.Lower.Requests

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names

%default total

lift2 : (a -> b -> c) -> Outcome a -> Outcome b -> Outcome c
lift2 f x y = mapOutcome (\(p, q) => f p q) (both x y)

lift3 : (a -> b -> c -> d) -> Outcome a -> Outcome b -> Outcome c -> Outcome d
lift3 f x y z = mapOutcome (\(p, (q, r)) => f p q r) (both x (both y z))

||| A root kind's request relations: its request relation and each input sequence field's relation.
public export
record RootRelations where
  constructor MkRootRelations
  root      : Name
  request   : Name
  sequences : List (Name, Name)

||| The request relations of every commanded root kind of a checked flow, by the names den mints for them.
export
rootRelationsOf : JsonPath -> Flow -> Outcome (List RootRelations)
rootRelationsOf at f = gatherAll one (commanded (rootsIndexed f.sigs))
  where
    commanded : List (Fin (S f.sigs.nExtraRoots), RootKind) -> List (Fin (S f.sigs.nExtraRoots), RootKind)
    commanded [] = []
    commanded ((i, r) :: rs) = case r.entry of
      Commanded _ => (i, r) :: commanded rs
      Scheduled _ _ => commanded rs
    seqFields : RootKind -> List Name
    seqFields r = case r.entry of
      Commanded Given => concatMap (\p => case p of { Sequence n _ => [n]; _ => [] }) r.input.fields
      _ => []
    one : (Fin (S f.sigs.nExtraRoots), RootKind) -> Outcome RootRelations
    one (i, r) = mintComposed at f.stem f.sigs (RequestRelation i) `andThen` \rel =>
      gatherAll (\fld => mapOutcome (fld,) (mintComposed at f.stem f.sigs (RequestSeqDecl i fld SeqRelation))) (seqFields r)
      `andThen` \seqs => Done (MkRootRelations r.name rel seqs)

||| One flow's commanded root relations, beside the flow's place and stem for ambiguity checks across a layer and its
||| transitive base layers.
public export
record FlowRoots where
  constructor MkFlowRoots
  at    : JsonPath
  stem  : Name
  roots : List RootRelations

||| The root relations visible to a layer (its own flows' and its transitive base layers'), proved free of duplicate
||| root kind names across those flows (`visibleRoots` refuses any collision as `RootsMeet`).
public export
record VisibleRoots where
  constructor MkVisibleRoots
  entries : List RootRelations

||| No visible flow's root relations.
export
noVisibleRoots : VisibleRoots
noVisibleRoots = MkVisibleRoots []

||| Checks that no two flows visible to a layer declare a commanded root kind of the same name (`RootsMeet` at the
||| later flow), returning their combined root relations. Callers pass base layers' flows before the layer's own so a
||| collision in a derived layer reports at that layer's flow.
export
visibleRoots : List FlowRoots -> Outcome VisibleRoots
visibleRoots frs = go [] [] frs
  where
    met : List (Name, Name) -> List RootRelations -> Lookup (Name, Name)
    met _ [] = Missing
    met seen (r :: rs) = case findFirst (\(s, _) => s == r.root) seen of
      Found (_, other) => Found (r.root, other)
      Missing => met seen rs

    go : List (Name, Name) -> List RootRelations -> List FlowRoots -> Outcome VisibleRoots
    go _ acc [] = Done (MkVisibleRoots acc)
    go seen acc (fr :: rest) = case met seen fr.roots of
      Found (r, other) => Refused (MkNonEmpty (denRefusal fr.at fr.stem (RootsMeet r other)) [])
      Missing => go (map (\x => (x.root, fr.stem)) fr.roots ++ seen) (acc ++ fr.roots) rest

||| Where a request is resolved: its layer's roots, and the declaration naming it (where a refusal stands).
record Site where
  constructor MkSite
  roots  : List RootRelations
  at     : JsonPath
  holder : Name

rootOf : Site -> Name -> Outcome RootRelations
rootOf s r = case findFirst (\x => x.root == r) s.roots of
  Found x => Done x
  Missing => Refused (MkNonEmpty (MkRefusal (InDescription s.at) (RequestOfNoRoot s.holder r)) [])

requestOf : Site -> Name -> Outcome Name
requestOf s r = mapOutcome (.request) (rootOf s r)

sequenceOf : Site -> Name -> Name -> Outcome Name
sequenceOf s r fld = rootOf s r `andThen` \x => case findFirst (\(n, _) => n == fld) x.sequences of
  Found (_, rel) => Done rel
  Missing => Refused (MkNonEmpty (MkRefusal (InDescription s.at) (RequestSequenceOfNoField s.holder r fld)) [])

||| What a walk of a description's terms does: at each source (after its own terms are walked), at each leaf term, and at
||| each change's target; every other node is rebuilt as it stands.
public export
record Walk where
  constructor MkWalk
  source : SourceDesc -> Outcome SourceDesc
  leaf   : ExprDesc -> Outcome ExprDesc
  target : ChangeTarget -> Outcome ChangeTarget

||| The walk resolving a site's requests: a request source or target to its relation, every other node as it stands.
requestWalk : Site -> Walk
requestWalk s = MkWalk source Done target
  where
    source : SourceDesc -> Outcome SourceDesc
    source (SourceRequest r) = mapOutcome SourceRelation (requestOf s r)
    source (SourceRequestSequence r fld) = mapOutcome SourceRelation (sequenceOf s r fld)
    source src = Done src
    target : ChangeTarget -> Outcome ChangeTarget
    target (TargetRequest r) = mapOutcome TargetRelation (requestOf s r)
    target (TargetRequestSequence r fld) = mapOutcome TargetRelation (sequenceOf s r fld)
    target t = Done t

mutual
  rq_expr : Walk -> ExprDesc -> Outcome ExprDesc
  rq_expr s (ExprCompute fn args) = mapOutcome (ExprCompute fn) (rq_exprs s args)
  rq_expr s (ExprCompare op x y) = lift2 (ExprCompare op) (rq_expr s x) (rq_expr s y)
  rq_expr s (ExprAnd (MkNonEmpty x xs)) = lift2 (\a, as => ExprAnd (MkNonEmpty a as)) (rq_expr s x) (rq_exprs s xs)
  rq_expr s (ExprOr (MkNonEmpty x xs)) = lift2 (\a, as => ExprOr (MkNonEmpty a as)) (rq_expr s x) (rq_exprs s xs)
  rq_expr s (ExprNot x) = mapOutcome ExprNot (rq_expr s x)
  rq_expr s (ExprCond p t f) = lift3 ExprCond (rq_expr s p) (rq_expr s t) (rq_expr s f)
  rq_expr s (ExprBetween x lo hi) = lift3 ExprBetween (rq_expr s x) (rq_expr s lo) (rq_expr s hi)
  rq_expr s (ExprIn x vs) = mapOutcome (\a => ExprIn a vs) (rq_expr s x)
  rq_expr s (ExprCast t x) = mapOutcome (ExprCast t) (rq_expr s x)
  rq_expr s (ExprSemijoin src bs) = lift2 ExprSemijoin (rq_source s src) (rq_bindings s bs)
  rq_expr s (ExprAntijoin src bs) = lift2 ExprAntijoin (rq_source s src) (rq_bindings s bs)
  rq_expr s (ExprCall f args) = mapOutcome (ExprCall f) (rq_arguments s args)
  rq_expr s (ExprConstantAt rel a (MkNonEmpty k ks)) = lift2 (\x, xs => ExprConstantAt rel a (MkNonEmpty x xs)) (rq_expr s k) (rq_exprs s ks)
  rq_expr s (ExprConstantHas rel (MkNonEmpty k ks)) = lift2 (\x, xs => ExprConstantHas rel (MkNonEmpty x xs)) (rq_expr s k) (rq_exprs s ks)
  rq_expr s (ExprSumTag x) = mapOutcome ExprSumTag (rq_expr s x)
  rq_expr s (ExprSumAttribute x t a) = mapOutcome (\y => ExprSumAttribute y t a) (rq_expr s x)
  rq_expr s (ExprSumMake st t args) = mapOutcome (ExprSumMake st t) (rq_arguments s args)
  rq_expr s (ExprCases x (MkNonEmpty (MkCaseArm t v) as)) =
    lift3 (\y, w, ws => ExprCases y (MkNonEmpty (MkCaseArm t w) ws)) (rq_expr s x) (rq_expr s v) (rq_caseArms s as)
  -- every other node is a leaf: the walk's own answer
  rq_expr s e = s.leaf e

  rq_exprs : Walk -> List ExprDesc -> Outcome (List ExprDesc)
  rq_exprs _ [] = Done []
  rq_exprs s (x :: xs) = lift2 (::) (rq_expr s x) (rq_exprs s xs)

  rq_caseArms : Walk -> List CaseArmDesc -> Outcome (List CaseArmDesc)
  rq_caseArms _ [] = Done []
  rq_caseArms s (MkCaseArm t v :: rest) = lift2 (\w, ws => MkCaseArm t w :: ws) (rq_expr s v) (rq_caseArms s rest)

  rq_arguments : Walk -> List ArgumentDesc -> Outcome (List ArgumentDesc)
  rq_arguments _ [] = Done []
  rq_arguments s (MkArgument n v :: rest) = lift2 (\w, ws => MkArgument n w :: ws) (rq_expr s v) (rq_arguments s rest)

  rq_bindings : Walk -> List BindingDesc -> Outcome (List BindingDesc)
  rq_bindings _ [] = Done []
  rq_bindings s (MkBinding a v :: rest) = lift2 (\w, ws => MkBinding a w :: ws) (rq_expr s v) (rq_bindings s rest)

  rq_rowsArguments : Walk -> List RowsArgumentDesc -> Outcome (List RowsArgumentDesc)
  rq_rowsArguments _ [] = Done []
  rq_rowsArguments s (MkRowsArgument n v :: rest) = lift2 (\w, ws => MkRowsArgument n w :: ws) (rq_relation s v) (rq_rowsArguments s rest)

  rq_builtin : Walk -> BuiltinDesc -> Outcome BuiltinDesc
  rq_builtin s (BuiltinRest t p) = lift2 BuiltinRest (rq_expr s t) (rq_expr s p)
  rq_builtin s (BuiltinSplit t sep) = mapOutcome (\t' => BuiltinSplit t' sep) (rq_expr s t)
  rq_builtin s (BuiltinSplitLast t sep) = mapOutcome (\t' => BuiltinSplitLast t' sep) (rq_expr s t)
  rq_builtin s (BuiltinTokens t) = mapOutcome BuiltinTokens (rq_expr s t)
  rq_builtin s (BuiltinSeries l h) = lift2 BuiltinSeries (rq_expr s l) (rq_expr s h)

  rq_source : Walk -> SourceDesc -> Outcome SourceDesc
  rq_source s (SourceQuery n bs rs) = lift2 (SourceQuery n) (rq_arguments s bs) (rq_rowsArguments s rs) `andThen` s.source
  rq_source s (SourceCall f args) = mapOutcome (SourceCall f) (rq_arguments s args) `andThen` s.source
  rq_source s (SourceBuiltin b) = mapOutcome SourceBuiltin (rq_builtin s b) `andThen` s.source
  rq_source s (SourceSumArm c t) = mapOutcome (\c' => SourceSumArm c' t) (rq_expr s c) `andThen` s.source
  -- every other source holds no term: the walk's own answer alone
  rq_source s src = s.source src

  rq_atoms : Walk -> List AtomDesc -> Outcome (List AtomDesc)
  rq_atoms _ [] = Done []
  rq_atoms s (MkAtom src bs :: rest) = lift3 (\x, y, z => MkAtom x y :: z) (rq_source s src) (rq_bindings s bs) (rq_atoms s rest)

  rq_heads : Walk -> List ProjectedDesc -> Outcome (List ProjectedDesc)
  rq_heads _ [] = Done []
  rq_heads s (MkProjected n h :: rest) = lift2 (\x, xs => MkProjected n x :: xs) (rq_head s h) (rq_heads s rest)

  rq_head : Walk -> HeadDesc -> Outcome HeadDesc
  rq_head s (HeadTerm v) = mapOutcome HeadTerm (rq_expr s v)
  rq_head s (HeadAggregate fn v) = mapOutcome (HeadAggregate fn) (rq_expr s v)
  rq_head _ HeadCount = Done HeadCount
  rq_head _ HeadCountNatural = Done HeadCountNatural

  rq_rule : Walk -> RuleDesc -> Outcome RuleDesc
  rq_rule s (MkRule as sel (MkNonEmpty p ps)) =
    lift3 (\x, y, (z, zs) => MkRule x y (MkNonEmpty z zs)) (rq_atoms s as) (rq_exprs s sel) (lift2 (,) (head' p) (rq_heads s ps))
    where
      head' : ProjectedDesc -> Outcome ProjectedDesc
      head' (MkProjected n h) = mapOutcome (MkProjected n) (rq_head s h)

  rq_rules : Walk -> NonEmpty RuleDesc -> Outcome (NonEmpty RuleDesc)
  rq_rules s (MkNonEmpty r rs) = lift2 MkNonEmpty (rq_rule s r) (rq_rulesList s rs)

  rq_rulesList : Walk -> List RuleDesc -> Outcome (List RuleDesc)
  rq_rulesList _ [] = Done []
  rq_rulesList s (r :: rs) = lift2 (::) (rq_rule s r) (rq_rulesList s rs)

  rq_relation : Walk -> RelationExprDesc -> Outcome RelationExprDesc
  rq_relation s (RelRules rs) = mapOutcome RelRules (rq_rules s rs)
  rq_relation s (RelRecursive h b i) = lift2 (RelRecursive h) (rq_rules s b) (rq_rules s i)
  rq_relation s (RelNest x n c y) = lift2 (\a, b => RelNest a n c b) (rq_relation s x) (rq_relation s y)
  rq_relation s (RelOrder x by) = mapOutcome (\a => RelOrder a by) (rq_relation s x)
  rq_relation s (RelTake x c) = mapOutcome (\a => RelTake a c) (rq_relation s x)
  rq_relation s (RelNearest x by c) = mapOutcome (\a => RelNearest a by c) (rq_relation s x)
  rq_relation s (RelPage x by f) = mapOutcome (\a => RelPage a by f) (rq_relation s x)
  rq_relation _ v@(RelValues _ _ _) = Done v

||| A change's target, resolved: a relation as written, a request or request sequence to its relation.
rq_target : Walk -> ChangeTarget -> Outcome ChangeTarget
rq_target s t = s.target t

||| Each element of a non-empty list made by `g`.
export
gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE g (MkNonEmpty x xs) = lift2 MkNonEmpty (g x) (gatherAll g xs)

rq_tuples : Walk -> TuplesDesc -> Outcome TuplesDesc
rq_tuples s (TuplesExpr v) = mapOutcome TuplesExpr (rq_relation s v)
rq_tuples _ t = Done t

export
rq_change : Walk -> ChangeDesc -> Outcome ChangeDesc
rq_change s (MkChange op t bs) =
  lift2 (MkChange op) (rq_target s t)
    (gatherNE (\(MkBranchDesc tu gs) => lift2 MkBranchDesc (rq_tuples s tu) (rq_exprs s gs)) bs)

rq_stratum : Walk -> StratumDesc -> Outcome StratumDesc
rq_stratum s (MkStratumDesc ls cs) =
  lift2 MkStratumDesc (gatherAll (\(MkLetDesc n b) => mapOutcome (MkLetDesc n) (rq_relation s b)) ls) (gatherNE (rq_change s) cs)

rq_check : Walk -> CheckDesc -> Outcome CheckDesc
rq_check _ CheckNone = Done CheckNone
rq_check s (CheckPredicate e) = mapOutcome CheckPredicate (rq_expr s e)

rq_refinement : Walk -> RefinementDesc -> Outcome RefinementDesc
rq_refinement s r = mapOutcome (\c => { check := c } r) (rq_check s r.check)

rq_sum : Walk -> SumTypeDesc -> Outcome SumTypeDesc
rq_sum s st = mapOutcome (\as => { arms := as } st)
  (gatherNE (\a => mapOutcome (\c => { check := c } a) (rq_check s a.check)) st.arms)

rq_writing : Walk -> WritingDesc -> Outcome WritingDesc
rq_writing s (WritingComputed e) = mapOutcome WritingComputed (rq_expr s e)
rq_writing _ w = Done w

rq_relationDecl : Walk -> RelationDesc -> Outcome RelationDesc
rq_relationDecl s r = case r.definition of
  DefinitionBase k wm attrs =>
    mapOutcome (\as => { definition := DefinitionBase k wm as } r)
      (gatherNE (\a => mapOutcome (\w => { writing := w } a) (rq_writing s a.writing)) attrs)
  DefinitionDerived k h b gs =>
    lift2 (\b', gs' => { definition := DefinitionDerived k h b' gs' } r) (rq_relation s b) (rq_exprs s gs)
  DefinitionImported _ _ _ => Done r

rq_side : Walk -> SideDesc -> Outcome SideDesc
rq_side s side = mapOutcome (\ws => { whereConjuncts := ws } side) (rq_exprs s side.whereConjuncts)

rq_constraint : Walk -> ConstraintDesc -> Outcome ConstraintDesc
rq_constraint s c = mapOutcome (\ru => { rule := ru } c) (rule c.rule)
  where
    rule : ConstraintRuleDesc -> Outcome ConstraintRuleDesc
    rule (RuleKey side) = mapOutcome RuleKey (rq_side s side)
    rule (RuleInclusion from to) = lift2 RuleInclusion (rq_side s from) (rq_side s to)
    rule (RuleTuple rel pred) = mapOutcome (RuleTuple rel) (rq_expr s pred)
    rule (RuleDenial vs) = mapOutcome RuleDenial (rq_relation s vs)
    rule r@(RuleFirstWriterWinsKey _) = Done r
    rule r@(RuleDenseSequence _ _ _) = Done r
    rule (RuleSequence m sl w) = mapOutcome (\m' => RuleSequence m' sl w) (rq_side s m)
    rule (RuleHierarchy m sl rt w) = mapOutcome (\m' => RuleHierarchy m' sl rt w) (rq_side s m)
    rule (RuleFold fam mon st en) = lift2 (RuleFold fam mon) (rq_side s st) (rq_side s en)
    rule (RuleCounted m sl) = mapOutcome (\m' => RuleCounted m' sl) (rq_side s m)
    rule r@(RuleErasableLink _ _ _) = Done r
    rule (RuleEraseGuard g b) = mapOutcome (RuleEraseGuard g) (rq_side s b)
    rule r@(RuleActionBudget _ _ _ _ _ _ _ _ _) = Done r
    rule r@(RuleNoForeignRoot _) = Done r

rq_policy : Walk -> PolicyDesc -> Outcome PolicyDesc
rq_policy s p = case p.rows of
  PolicyAdmitsWrites e => mapOutcome (\e' => { rows := PolicyAdmitsWrites e' } p) (rq_expr s e)
  PolicyAll => Done p
  PolicyWhere e => mapOutcome (\e' => { rows := PolicyWhere e' } p) (rq_expr s e)

rq_program : Walk -> UpdateProgramDesc -> Outcome UpdateProgramDesc
rq_program s p =
  lift2 (\(st, rb), (oc, gs) => { strata := st, reads := rb, outcome := oc, gates := gs } p)
    (lift2 (,) (gatherNE (rq_stratum s) p.strata)
               (gatherAll (\(MkReadBack n b) => mapOutcome (MkReadBack n) (rq_relation s b)) p.reads))
    (lift2 (,) (gatherAll (\(MkOutcomeArm a b k) => mapOutcome (\b' => MkOutcomeArm a b' k) (rq_relation s b)) p.outcome)
               (rq_exprs s p.gates))

rq_query : Walk -> QueryDesc -> Outcome QueryDesc
rq_query s q = lift2 (\b, gs => { body := b, gates := gs } q) (rq_relation s q.body) (rq_exprs s q.gates)

rq_snapshot : Walk -> SnapshotDesc -> Outcome SnapshotDesc
rq_snapshot s n = mapOutcome (\bs => { bodies := bs } n) (gatherNE (\b => mapOutcome (\x => { body := x } b) (rq_relation s b.body)) n.bodies)

||| A layer's requests resolved: every expression, relation expression and change target of layer `i` (refinements,
||| sums, relations, constraints, policies, queries, snapshots and update programs), its every request source and target
||| named by a root of `roots` (the flows visible to the layer, its own and its transitive bases'), each to its relation.
export
resolveLayer : Nat -> VisibleRoots -> SchemaDesc -> Outcome SchemaDesc
resolveLayer i roots sch =
  lift2 (\((rfs, sms), (cs, pols)), ((qs, sn), (rs, ps)) =>
          { refinements := rfs, sums := sms, constraints := cs, policies := pols
          , queries := qs, snapshots := sn, relations := rs, updatePrograms := ps } sch)
    (lift2 (,)
      (lift2 (,) (gatherAll (\(j, r) => rq_refinement (site (AtKey "refinements") j r.name) r) (indexed sch.refinements))
                 (gatherAll (\(j, st) => rq_sum (site (AtKey "sums") j st.name) st) (indexed sch.sums)))
      (lift2 (,) (gatherAll (\(j, c) => rq_constraint (site (AtKey "constraints") j c.name) c) (indexed sch.constraints))
                 (gatherAll (\(j, p) => rq_policy (site (AtKey "policies") j p.principal) p) (indexed sch.policies))))
    (lift2 (,)
      (lift2 (,) (gatherAll (\(j, q) => rq_query (site (AtKey "queries") j q.name) q) (indexed sch.queries))
                 (gatherAll (\(j, n) => rq_snapshot (site (AtKey "snapshots") j n.name) n) (indexed sch.snapshots)))
      (lift2 (,) (gatherAll (\(j, r) => rq_relationDecl (site (AtKey "relations") j r.name) r) (indexed sch.relations))
                 (gatherAll (\(j, p) => rq_program (site (AtKey "updatePrograms") j p.name) p) (indexed sch.updatePrograms))))
  where
    site : JsonSegment -> Nat -> Name -> Walk
    site sec j n = requestWalk (MkSite roots.entries [AtKey "schemas", AtIndex i, sec, AtIndex j] n)
    indexed : List a -> List (Nat, a)
    indexed xs = zip [0 .. length xs] xs
