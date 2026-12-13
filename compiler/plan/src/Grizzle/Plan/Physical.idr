||| The physical plan of a statement as a DAG of PostgreSQL plan nodes: scans, joins, fenced scans and join problems,
||| each node's children appended before it, so a frozen DAG is acyclic by construction. Its `ValidDag` proof is a
||| fact checked once at freezing: every child stands before its parent and is of the kind its parent reads (a join
||| reads scans and joins of its own problem, a fenced scan reads a fence's problem, a problem its join plan's root),
||| and the root is the outermost problem. Reports and the maintenance lowering address plan nodes by their ids here.
module Grizzle.Plan.Physical

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Plan.Node

%default total

public export
record NodeId where
  constructor MkNodeId
  ix : Nat

||| The join problem a node belongs to: the statement's outermost one, or a fence's, planned under its plan name.
public export
data ProblemOf = OutermostProblem | FenceProblem Bits32

export
Eq ProblemOf where
  OutermostProblem == OutermostProblem = True
  FenceProblem a == FenceProblem b = a == b
  _ == _ = False

||| A node of a statement's physical plan.
public export
data PhysNode : Type where
  ||| A scan of a table, of array parameters or of a delta: region relation `rel` by its access number `access`.
  RelScan : ProblemOf -> (rel : Nat) -> (access : Nat) -> PhysNode
  ||| A CTE scan or subquery scan of fence `fence`, reading the fence's join problem node.
  FenceScan : ProblemOf -> (rel : Nat) -> (fence : Nat) -> (problem : NodeId) -> PhysNode
  ||| A join, its outer and inner sides.
  JoinNode : ProblemOf -> JoinMethod -> JoinShape -> (preds : List Nat) -> (outer : NodeId) -> (inner : NodeId) -> PhysNode
  ||| A join problem: its region's chosen plan (valid for its region) and its join plan's root.
  ProblemNode : ProblemOf -> RegionPlan -> (root : NodeId) -> PhysNode
  ||| The UNION ALL of a split semijoin's arms, each arm's problem node.
  UnionNode : (arms : List NodeId) -> PhysNode

public export
problemOf : PhysNode -> ProblemOf
problemOf (RelScan po _ _) = po
problemOf (FenceScan po _ _ _) = po
problemOf (JoinNode po _ _ _ _ _) = po
problemOf (ProblemNode po _ _) = po
problemOf (UnionNode _) = OutermostProblem

public export
childrenOf : PhysNode -> List NodeId
childrenOf (RelScan _ _ _) = []
childrenOf (FenceScan _ _ _ p) = [p]
childrenOf (JoinNode _ _ _ _ o i) = [o, i]
childrenOf (ProblemNode _ _ r) = [r]
childrenOf (UnionNode as) = as

||| Whether a child node is of the kind its parent reads.
public export
childFits : PhysNode -> PhysNode -> Bool
childFits (JoinNode po _ _ _ _ _) c = case c of
  ProblemNode _ _ _ => False
  UnionNode _ => False
  _ => problemOf c == po
childFits (ProblemNode po _ _) c = case c of
  ProblemNode _ _ _ => False
  UnionNode _ => False
  _ => problemOf c == po
childFits (FenceScan _ _ _ _) c = case c of
  ProblemNode (FenceProblem _) _ _ => True
  _ => False
childFits (UnionNode _) c = case c of
  ProblemNode (FenceProblem _) _ _ => True
  _ => False
childFits (RelScan _ _ _) _ = False

||| Every node's children stand before it and are of the kinds it reads; `seen` holds the nodes before, newest first.
public export
childrenFit : List PhysNode -> List PhysNode -> Bool
childrenFit _ [] = True
childrenFit seen (n :: ns) =
  andB (all (\c => case indexList (minus (length seen) (S c.ix)) seen of
                     Found child => andB (c.ix < length seen) (childFits n child)
                     Missing => False) (childrenOf n))
       (childrenFit (n :: seen) ns)

||| The root is the outermost problem, or the union of a split semijoin's arms.
public export
rootFits : List PhysNode -> NodeId -> Bool
rootFits ns root = case indexList root.ix ns of
  Found (ProblemNode OutermostProblem _ _) => True
  Found (UnionNode (_ :: _)) => True
  _ => False

public export
validDag : List PhysNode -> NodeId -> Bool
validDag ns root = andB (rootFits ns root) (childrenFit [] ns)

public export
ValidDag : List PhysNode -> NodeId -> Type
ValidDag ns root = validDag ns root = True

||| A frozen physical plan. Only `freeze` makes one.
export
data PhysicalDag : Type where
  MkPhysicalDag : (nodes : List PhysNode) -> (root : NodeId) -> (0 valid : ValidDag nodes root) -> PhysicalDag

export
dagNodes : PhysicalDag -> List PhysNode
dagNodes (MkPhysicalDag ns _ _) = ns

export
dagRoot : PhysicalDag -> NodeId
dagRoot (MkPhysicalDag _ r _) = r

||| The DAG's validity, for consumers that reason over its nodes.
export
0 dagValid : (d : PhysicalDag) -> ValidDag (dagNodes d) (dagRoot d)
dagValid (MkPhysicalDag _ _ v) = v

export
nodeAt : PhysicalDag -> NodeId -> Lookup PhysNode
nodeAt (MkPhysicalDag ns _ _) i = indexList i.ix ns

-- ---------------------------------------------------------------------------------------------------------------
-- The append-only builder.

||| A DAG under construction: its nodes, newest first, and their count.
export
record Builder where
  constructor MkBuilder
  newestFirst : List PhysNode
  count : Nat

export
emptyBuilder : Builder
emptyBuilder = MkBuilder [] 0

||| Why a node could not be appended or a DAG frozen (each an internal compiler error; the layout below only appends
||| nodes whose children it has appended): a child not yet a node, a malformed DAG, a fence not laid out, a relation
||| not in its region.
public export
data DagRefusal = ChildNotBuilt NodeId | DagMalformed NodeId | FenceNotLaidOut Nat | RelationNotInRegion Nat

||| Append a node whose children are already nodes; its id is the count before it.
export
append : PhysNode -> Builder -> Either DagRefusal (NodeId, Builder)
append n b =
  case filter (\c => not (c.ix < b.count)) (childrenOf n) of
    [] => Right (MkNodeId b.count, MkBuilder (n :: b.newestFirst) (S b.count))
    (c :: _) => Left (ChildNotBuilt c)

export
freeze : Builder -> NodeId -> Either DagRefusal PhysicalDag
freeze b root =
  let ns = reverse b.newestFirst
   in case checkBool (validDag ns root) of
        IsTrue ok => Right (MkPhysicalDag ns root ok)
        IsFalse _ => Left (DagMalformed root)

-- ---------------------------------------------------------------------------------------------------------------
-- Laying out a plan entry.

layJoin : ProblemOf -> JoinRegion -> List NodeId -> JoinPlan -> Builder -> Either DagRefusal (NodeId, Builder)
layJoin po r fences (Scan rel k) b =
  case indexList rel r.rels of
    Missing => Left (RelationNotInRegion rel)
    Found rr => case rr.source of
      FencedRel f => case indexList f fences of
        Found p => append (FenceScan po rel f p) b
        Missing => Left (FenceNotLaidOut f)
      _ => append (RelScan po rel k) b
layJoin po r fences (Join m sh ps o i) b =
  case layJoin po r fences o b of
    Left why => Left why
    Right (oi, b1) => case layJoin po r fences i b1 of
      Left why => Left why
      Right (ii, b2) => append (JoinNode po m sh ps oi ii) b2

layRegion : ProblemOf -> RegionPlan -> List NodeId -> Builder -> Either DagRefusal (NodeId, Builder)
layRegion po rp fences b =
  case layJoin po rp.region fences rp.plan b of
    Left why => Left why
    Right (root, b1) => append (ProblemNode po rp root) b1

||| One problem's nodes: each fence's problem before the problems that scan it, then the problem's top under `po`.
layProblem : ProblemOf -> ProblemPlan h -> Builder -> Either DagRefusal (NodeId, Builder)
layProblem po pp b0 = go pp.fences [] b0
  where
    go : List FencePlan -> List NodeId -> Builder -> Either DagRefusal (NodeId, Builder)
    go [] fenceRoots b = layRegion po pp.top (reverse fenceRoots) b
    go (fp :: rest) fenceRoots b =
      case layRegion (FenceProblem fp.fence.name) fp.chosen (reverse fenceRoots) b of
        Left why => Left why
        Right (root, b1) => go rest (root :: fenceRoots) b1

||| The DAG of a statement's plan: its one problem as the outermost, or each arm's problem under its plan name, then
||| their union, the root.
export
layout : ChosenPlan h -> Either DagRefusal PhysicalDag
layout e = case e.node of
  OneProblem pp => case layProblem OutermostProblem pp emptyBuilder of
    Left why => Left why
    Right (root, b) => freeze b root
  UnionAllArms arms _ _ => arms' (forget arms) [] emptyBuilder
  where
    arms' : List (Bits32, ProblemPlan h) -> List NodeId -> Builder -> Either DagRefusal PhysicalDag
    arms' [] roots b = case append (UnionNode (reverse roots)) b of
      Left why => Left why
      Right (root, b1) => freeze b1 root
    arms' ((nm, pp) :: rest) roots b = case layProblem (FenceProblem nm) pp b of
      Left why => Left why
      Right (root, b1) => arms' rest (root :: roots) b1
