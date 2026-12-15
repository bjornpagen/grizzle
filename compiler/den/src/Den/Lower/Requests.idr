||| Den.Lower.Requests: a root's request and request sequences, named by the root itself, resolved to the relations den
||| declares for them. An author reads a root's requests (`{kind:"request", root}`, `{kind:"requestSequence", root,
||| field}` as an atom's source) and writes them (a change's target) without naming a relation den mints: each names a
||| root kind of a flow of its own layer (root kind names are one flow's in a layer, Programs.rootsMeet), resolved here
||| to `<stem><Root>Request` and `<stem><Root>Request<Field>` before any check reads the description, so the engine reads
||| relations alone. A root no flow of the layer declares, or a field that is no sequence of its input, is refused at the
||| declaration naming it.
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

||| The request relations of every root kind of a checked flow, by the names den mints for them.
export
rootRelationsOf : JsonPath -> Flow -> Outcome (List RootRelations)
rootRelationsOf at f = gatherAll one (rootsIndexed f.sigs)
  where
    seqFields : RootKind -> List Name
    seqFields r = case r.entry of
      Commanded Given => concatMap (\p => case p of { Sequence n _ => [n]; _ => [] }) r.input.fields
      _ => []
    one : (Fin (S f.sigs.nExtraRoots), RootKind) -> Outcome RootRelations
    one (i, r) = mintComposed at f.stem f.sigs (RequestRelation i) `andThen` \rel =>
      gatherAll (\fld => mapOutcome (fld,) (mintComposed at f.stem f.sigs (RequestSeqDecl i fld SeqRelation))) (seqFields r)
      `andThen` \seqs => Done (MkRootRelations r.name rel seqs)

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

mutual
  rq_expr : Site -> ExprDesc -> Outcome ExprDesc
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
  -- every other node is a leaf: it reads no source
  rq_expr _ e = Done e

  rq_exprs : Site -> List ExprDesc -> Outcome (List ExprDesc)
  rq_exprs _ [] = Done []
  rq_exprs s (x :: xs) = lift2 (::) (rq_expr s x) (rq_exprs s xs)

  rq_caseArms : Site -> List CaseArmDesc -> Outcome (List CaseArmDesc)
  rq_caseArms _ [] = Done []
  rq_caseArms s (MkCaseArm t v :: rest) = lift2 (\w, ws => MkCaseArm t w :: ws) (rq_expr s v) (rq_caseArms s rest)

  rq_arguments : Site -> List ArgumentDesc -> Outcome (List ArgumentDesc)
  rq_arguments _ [] = Done []
  rq_arguments s (MkArgument n v :: rest) = lift2 (\w, ws => MkArgument n w :: ws) (rq_expr s v) (rq_arguments s rest)

  rq_bindings : Site -> List BindingDesc -> Outcome (List BindingDesc)
  rq_bindings _ [] = Done []
  rq_bindings s (MkBinding a v :: rest) = lift2 (\w, ws => MkBinding a w :: ws) (rq_expr s v) (rq_bindings s rest)

  rq_rowsArguments : Site -> List RowsArgumentDesc -> Outcome (List RowsArgumentDesc)
  rq_rowsArguments _ [] = Done []
  rq_rowsArguments s (MkRowsArgument n v :: rest) = lift2 (\w, ws => MkRowsArgument n w :: ws) (rq_relation s v) (rq_rowsArguments s rest)

  rq_source : Site -> SourceDesc -> Outcome SourceDesc
  rq_source s (SourceRequest r) = mapOutcome SourceRelation (requestOf s r)
  rq_source s (SourceRequestSequence r fld) = mapOutcome SourceRelation (sequenceOf s r fld)
  rq_source s (SourceQuery n bs rs) = lift2 (SourceQuery n) (rq_arguments s bs) (rq_rowsArguments s rs)
  rq_source s (SourceCall f args) = mapOutcome (SourceCall f) (rq_arguments s args)
  rq_source s (SourceSumArm c t) = mapOutcome (\c' => SourceSumArm c' t) (rq_expr s c)
  -- a relation, a relation parameter, a let, a builtin's call, a relation's added rows and the rule's own relation name
  -- no root
  rq_source _ src = Done src

  rq_atoms : Site -> List AtomDesc -> Outcome (List AtomDesc)
  rq_atoms _ [] = Done []
  rq_atoms s (MkAtom src bs :: rest) = lift3 (\x, y, z => MkAtom x y :: z) (rq_source s src) (rq_bindings s bs) (rq_atoms s rest)

  rq_heads : Site -> List ProjectedDesc -> Outcome (List ProjectedDesc)
  rq_heads _ [] = Done []
  rq_heads s (MkProjected n h :: rest) = lift2 (\x, xs => MkProjected n x :: xs) (rq_head s h) (rq_heads s rest)

  rq_head : Site -> HeadDesc -> Outcome HeadDesc
  rq_head s (HeadTerm v) = mapOutcome HeadTerm (rq_expr s v)
  rq_head s (HeadAggregate fn v) = mapOutcome (HeadAggregate fn) (rq_expr s v)
  rq_head _ HeadCount = Done HeadCount

  rq_rule : Site -> RuleDesc -> Outcome RuleDesc
  rq_rule s (MkRule as sel (MkNonEmpty p ps)) =
    lift3 (\x, y, (z, zs) => MkRule x y (MkNonEmpty z zs)) (rq_atoms s as) (rq_exprs s sel) (lift2 (,) (head' p) (rq_heads s ps))
    where
      head' : ProjectedDesc -> Outcome ProjectedDesc
      head' (MkProjected n h) = mapOutcome (MkProjected n) (rq_head s h)

  rq_rules : Site -> NonEmpty RuleDesc -> Outcome (NonEmpty RuleDesc)
  rq_rules s (MkNonEmpty r rs) = lift2 MkNonEmpty (rq_rule s r) (rq_rulesList s rs)

  rq_rulesList : Site -> List RuleDesc -> Outcome (List RuleDesc)
  rq_rulesList _ [] = Done []
  rq_rulesList s (r :: rs) = lift2 (::) (rq_rule s r) (rq_rulesList s rs)

  rq_relation : Site -> RelationExprDesc -> Outcome RelationExprDesc
  rq_relation s (RelRules rs) = mapOutcome RelRules (rq_rules s rs)
  rq_relation s (RelRecursive h b i) = lift2 (RelRecursive h) (rq_rules s b) (rq_rules s i)
  rq_relation s (RelNest x n c y) = lift2 (\a, b => RelNest a n c b) (rq_relation s x) (rq_relation s y)
  rq_relation s (RelOrder x by) = mapOutcome (\a => RelOrder a by) (rq_relation s x)
  rq_relation s (RelTake x c) = mapOutcome (\a => RelTake a c) (rq_relation s x)
  rq_relation s (RelNearest x by c) = mapOutcome (\a => RelNearest a by c) (rq_relation s x)
  rq_relation s (RelPage x by f) = mapOutcome (\a => RelPage a by f) (rq_relation s x)
  rq_relation _ v@(RelValues _ _ _) = Done v

||| A change's target, resolved: a relation as written, a request or request sequence to its relation.
rq_target : Site -> ChangeTarget -> Outcome ChangeTarget
rq_target _ t@(TargetRelation _) = Done t
rq_target s (TargetRequest r) = mapOutcome TargetRelation (requestOf s r)
rq_target s (TargetRequestSequence r fld) = mapOutcome TargetRelation (sequenceOf s r fld)

gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE g (MkNonEmpty x xs) = lift2 MkNonEmpty (g x) (gatherAll g xs)

rq_tuples : Site -> TuplesDesc -> Outcome TuplesDesc
rq_tuples s (TuplesExpr v) = mapOutcome TuplesExpr (rq_relation s v)
rq_tuples _ t = Done t

rq_change : Site -> ChangeDesc -> Outcome ChangeDesc
rq_change s (MkChange op t bs) =
  lift2 (MkChange op) (rq_target s t)
    (gatherNE (\(MkBranchDesc tu gs) => lift2 MkBranchDesc (rq_tuples s tu) (rq_exprs s gs)) bs)

rq_stratum : Site -> StratumDesc -> Outcome StratumDesc
rq_stratum s (MkStratumDesc ls cs) =
  lift2 MkStratumDesc (gatherAll (\(MkLetDesc n b) => mapOutcome (MkLetDesc n) (rq_relation s b)) ls) (gatherNE (rq_change s) cs)

rq_program : Site -> UpdateProgramDesc -> Outcome UpdateProgramDesc
rq_program s p =
  lift3 (\st, rb, oc => { strata := st, reads := rb, outcome := oc } p)
    (gatherNE (rq_stratum s) p.strata)
    (gatherAll (\(MkReadBack n b) => mapOutcome (MkReadBack n) (rq_relation s b)) p.reads)
    (gatherAll (\(MkOutcomeArm a b) => mapOutcome (MkOutcomeArm a) (rq_relation s b)) p.outcome)

rq_query : Site -> QueryDesc -> Outcome QueryDesc
rq_query s q = mapOutcome (\b => { body := b } q) (rq_relation s q.body)

rq_snapshot : Site -> SnapshotDesc -> Outcome SnapshotDesc
rq_snapshot s n = mapOutcome (\bs => { bodies := bs } n) (gatherNE (\b => mapOutcome (\x => { body := x } b) (rq_relation s b.body)) n.bodies)

rq_derived : Site -> RelationDesc -> Outcome RelationDesc
rq_derived s r = case r.definition of
  DefinitionDerived k h b gs => mapOutcome (\b' => { definition := DefinitionDerived k h b' gs } r) (rq_relation s b)
  _ => Done r

||| A layer's requests resolved: each query, snapshot, derived relation and update program of layer `i`, its every
||| request source and target named by a root of `roots` (the layer's flows'), each to its relation.
export
resolveLayer : Nat -> List RootRelations -> SchemaDesc -> Outcome SchemaDesc
resolveLayer i roots sch =
  lift2 (\(qs, sn), (rs, ps) => { queries := qs, snapshots := sn, relations := rs, updatePrograms := ps } sch)
    (lift2 (,) (gatherAll (\(j, q) => rq_query (site "queries" j q.name) q) (indexed sch.queries))
               (gatherAll (\(j, n) => rq_snapshot (site "snapshots" j n.name) n) (indexed sch.snapshots)))
    (lift2 (,) (gatherAll (\(j, r) => rq_derived (site "relations" j r.name) r) (indexed sch.relations))
               (gatherAll (\(j, p) => rq_program (site "updatePrograms" j p.name) p) (indexed sch.updatePrograms)))
  where
    site : String -> Nat -> Name -> Site
    site sec j n = MkSite roots [AtKey "schemas", AtIndex i, AtKey sec, AtIndex j] n
    indexed : List a -> List (Nat, a)
    indexed xs = zip [0 .. length xs] xs
