||| The physical plan of a statement as a DAG of PostgreSQL plan nodes: scans, joins, fenced scans and join problems,
||| each node's children appended before it, so a frozen DAG is acyclic by construction. Its `ValidDag` proof is a
||| fact checked once at freezing: every child stands before its parent and is of the kind its parent reads (a join
||| reads scans and joins of its own problem, a fenced scan reads a fence's problem, a problem its join plan's root),
||| and the root is the outermost problem. Reports and the maintenance lowering address plan nodes by their ids here.
module Grizzle.Plan.Physical

import Data.List
import Data.List1
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Analysis.Index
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
data PhysNode : (0 ip : IndexPlan) -> Type where
  ||| A scan of a table, of array parameters or of a delta: region relation `rel` by its access number `access`.
  RelScan : ProblemOf -> (rel : Nat) -> (access : Nat) -> PhysNode ip
  ||| A CTE scan or subquery scan of fence `fence`, reading the fence's join problem node.
  FenceScan : ProblemOf -> (rel : Nat) -> (fence : Nat) -> (problem : NodeId) -> PhysNode ip
  ||| A join, its outer and inner sides.
  JoinNode : ProblemOf -> JoinMethod -> JoinShape -> (preds : List Nat) -> (outer : NodeId) -> (inner : NodeId) -> PhysNode ip
  ||| A join problem: its region's chosen plan (valid for its region) and its join plan's root.
  ProblemNode : ProblemOf -> RegionPlan ip fv n -> (root : NodeId) -> PhysNode ip
  ||| The union's children, each arm's problem node.
  UnionNode : (arms : List NodeId) -> PhysNode ip

public export
problemOf : PhysNode ip -> ProblemOf
problemOf (RelScan po _ _) = po
problemOf (FenceScan po _ _ _) = po
problemOf (JoinNode po _ _ _ _ _) = po
problemOf (ProblemNode po _ _) = po
problemOf (UnionNode _) = OutermostProblem

public export
childrenOf : PhysNode ip -> List NodeId
childrenOf (RelScan _ _ _) = []
childrenOf (FenceScan _ _ _ p) = [p]
childrenOf (JoinNode _ _ _ _ o i) = [o, i]
childrenOf (ProblemNode _ _ r) = [r]
childrenOf (UnionNode as) = as

||| Whether a child node is of the kind its parent reads.
public export
childFits : PhysNode ip -> PhysNode ip -> Bool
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
childrenFit : List (PhysNode ip) -> List (PhysNode ip) -> Bool
childrenFit _ [] = True
childrenFit seen (n :: ns) =
  andB (all (\c => case indexList (minus (length seen) (S c.ix)) seen of
                     Found child => andB (c.ix < length seen) (childFits n child)
                     Missing => False) (childrenOf n))
       (childrenFit (n :: seen) ns)

||| The root is the outermost problem or a union of arms.
public export
rootFits : List (PhysNode ip) -> NodeId -> Bool
rootFits ns root = case indexList root.ix ns of
  Found (ProblemNode OutermostProblem _ _) => True
  Found (UnionNode (_ :: _)) => True
  _ => False

public export
validDag : List (PhysNode ip) -> NodeId -> Bool
validDag ns root = andB (rootFits ns root) (childrenFit [] ns)

public export
ValidDag : List (PhysNode ip) -> NodeId -> Type
ValidDag ns root = validDag ns root = True

||| A frozen physical plan. Only `freeze` makes one.
export
data PhysicalDag : (0 ip : IndexPlan) -> Type where
  MkPhysicalDag : (nodes : List (PhysNode ip)) -> (root : NodeId) -> (0 valid : ValidDag nodes root) -> PhysicalDag ip

export
dagNodes : PhysicalDag ip -> List (PhysNode ip)
dagNodes (MkPhysicalDag ns _ _) = ns

export
dagRoot : PhysicalDag ip -> NodeId
dagRoot (MkPhysicalDag _ r _) = r

||| The DAG's validity, for consumers that reason over its nodes.
export
0 dagValid : (d : PhysicalDag ip) -> ValidDag (dagNodes d) (dagRoot d)
dagValid (MkPhysicalDag _ _ v) = v

export
nodeAt : PhysicalDag ip -> NodeId -> Lookup (PhysNode ip)
nodeAt (MkPhysicalDag ns _ _) i = indexList i.ix ns

-- ---------------------------------------------------------------------------------------------------------------
-- The append-only builder.

||| A DAG under construction: its nodes, newest first, and their count.
export
record Builder (0 ip : IndexPlan) where
  constructor MkBuilder
  newestFirst : List (PhysNode ip)
  count : Nat

export
emptyBuilder : Builder ip
emptyBuilder = MkBuilder [] 0

||| Why a node could not be appended or a DAG frozen (each an internal compiler error; the layout below only appends
||| nodes whose children it has appended): a child not yet a node, or a malformed DAG.
public export
data DagRefusal = ChildNotBuilt NodeId | DagMalformed NodeId

||| Append a node whose children are already nodes; its id is the count before it.
export
append : PhysNode ip -> Builder ip -> Either DagRefusal (NodeId, Builder ip)
append n b =
  case filter (\c => not (c.ix < b.count)) (childrenOf n) of
    [] => Right (MkNodeId b.count, MkBuilder (n :: b.newestFirst) (S b.count))
    (c :: _) => Left (ChildNotBuilt c)

export
freeze : Builder ip -> NodeId -> Either DagRefusal (PhysicalDag ip)
freeze b root =
  let ns = reverse b.newestFirst
   in case checkBool (validDag ns root) of
        IsTrue ok => Right (MkPhysicalDag ns root ok)
        IsFalse _ => Left (DagMalformed root)

-- ---------------------------------------------------------------------------------------------------------------
-- Laying out a plan entry.

layJoin : ProblemOf -> (r : JoinRegion ip fv n) -> Vect fv NodeId -> JoinPlan r -> Builder ip -> Either DagRefusal (NodeId, Builder ip)
layJoin po r fences (Scan rel k) b =
  case (index rel r.rels).source of
    FencedRel _ f => append (FenceScan po (finToNat rel) (finToNat f) (index f fences)) b
    _ => append (RelScan po (finToNat rel) (accessNumber k)) b
layJoin po r fences (Join m sh ps o i) b =
  case layJoin po r fences o b of
    Left why => Left why
    Right (oi, b1) => case layJoin po r fences i b1 of
      Left why => Left why
      Right (ii, b2) => append (JoinNode po m sh (map (.ord) ps) oi ii) b2

layRegion : ProblemOf -> RegionPlan ip fv n -> Vect fv NodeId -> Builder ip -> Either DagRefusal (NodeId, Builder ip)
layRegion po rp fences b =
  case layJoin po rp.region fences rp.plan b of
    Left why => Left why
    Right (root, b1) => append (ProblemNode po rp root) b1

||| One problem's nodes: each fence's problem before the problems that scan it, then the problem's top under `po`.
layProblem : ProblemOf -> ProblemPlan ip h -> Builder ip -> Either DagRefusal (NodeId, Builder ip)
layProblem po pp b0 = case layFences pp.fences b0 of
    Left why => Left why
    Right (roots, b1) => layRegion po pp.top roots b1
  where
    -- Each fence's problem, first laid first, its root beside the roots of the fences it may read.
    layFences : Tele (FencePlan ip) k -> Builder ip -> Either DagRefusal (Vect k NodeId, Builder ip)
    layFences Lin b = Right ([], b)
    layFences (t :< fp) b = case layFences t b of
      Left why => Left why
      Right (roots, b1) => case layRegion (FenceProblem fp.fence.name) fp.chosen roots b1 of
        Left why => Left why
        Right (root, b2) => Right (snoc roots root, b2)

||| The DAG of a statement's plan: its one problem as the outermost, or each arm's problem under its plan name, then
||| their union, the root.
export
layout : PlanEntry ip h -> Either DagRefusal (PhysicalDag ip)
layout e = case e.node of
  OneProblem pp => case layProblem OutermostProblem pp emptyBuilder of
    Left why => Left why
    Right (root, b) => freeze b root
  UnionArms arms _ _ => arms' (forget arms) [] emptyBuilder
  where
    arms' : List (Bits32, ProblemPlan ip h) -> List NodeId -> Builder ip -> Either DagRefusal (PhysicalDag ip)
    arms' [] roots b = case append (UnionNode (reverse roots)) b of
      Left why => Left why
      Right (root, b1) => freeze b1 root
    arms' ((nm, pp) :: rest) roots b = case layProblem (FenceProblem nm) pp b of
      Left why => Left why
      Right (root, b1) => arms' rest (root :: roots) b1
