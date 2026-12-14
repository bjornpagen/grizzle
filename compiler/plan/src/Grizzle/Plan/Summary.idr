||| The plan report's view of a plan entry.
module Grizzle.Plan.Summary

import Data.List
import Data.List1
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Plan.Project

%default total
-- ---------------------------------------------------------------------------------------------------------------
-- The plan report's view.

||| What the plan report prints of a statement's plan: its class and the rest of its cost, its worst-case bound, one
||| line per plan node (indented, PostgreSQL's node names) and its advice text.
public export
record PlanSummary where
  constructor MkPlanSummary
  growth : String
  cost : String
  bound : String
  nodes : List String
  advice : String

growthText : Growth -> String
growthText OConst = "O(1)"
growthText OLogSeek = "O(log n) per key seek"
growthText OOutputSeek = "output-sensitive: O(log n) per row"
growthText OFullScan = "full scan: O(n)"
growthText ONLogN = "O(n log n)"
growthText OSuperLinear = "super-linear"

boundText : CardBound -> String
boundText b =
  show b.factor
    ++ concatMap (\a => " * |" ++ a ++ "|") b.arrays
    ++ (if b.tables.num == 0 then "" else " * N^(" ++ show b.tables.num ++ "/" ++ show b.tables.den ++ ")")

methodText : JoinMethod -> String
methodText HashJoin = "Hash Join"
methodText NestedLoopPlain = "Nested Loop"
methodText NestedLoopMaterialize = "Nested Loop (inner Materialize)"
methodText NestedLoopMemoize = "Nested Loop (inner Memoize)"
methodText MergeJoinPlain = "Merge Join"
methodText MergeJoinMaterialize = "Merge Join (inner Materialize)"

shapeText : JoinShape -> String
shapeText ShapeInner = ""
shapeText ShapeAnti = " Anti"
shapeText ShapeSemi = " Semi"
shapeText ShapeSemiUniqueInner = " (inner side made unique)"
shapeText ShapeSemiUniqueOuter = " (outer side made unique)"

scanText : ScanFor ip source -> String
scanText (IndexScan ts) = "Index Scan using " ++ identText ts.spelled.schema ++ "." ++ identText ts.spelled.name
scanText ValuesScan = "Function Scan on unnest"
scanText DeltaScan = "Function Scan on unnest"
scanText FencedScan = "Subquery or CTE Scan"
scanText ViewScan = "Subquery Scan on an export view"

planLines : JoinRegion ip n -> String -> JoinPlan n -> List String
planLines r pad (Scan k ak) = case accessOf r k ak of
  Found a => [pad ++ scanText a.access.scan ++ " (relation " ++ show (finToNat k) ++ ")"]
  Missing => [pad ++ "(relation " ++ show (finToNat k) ++ ": access " ++ show ak ++ " not planned)"]
planLines r pad (Join m sh _ o i) =
  (pad ++ methodText m ++ shapeText sh) :: (planLines r (pad ++ "  ") o ++ planLines r (pad ++ "  ") i)

costText : PlanCost -> String
costText c =
  "unbounded passes " ++ show c.unboundedPasses ++ ", capped work " ++ show c.cappedWork
    ++ ", heap fetches " ++ show c.heapFetches ++ ", materializations " ++ show c.materializations

export
planSummary : PlanEntry ip h -> PlanSummary
planSummary e =
  let lines = concatMap problemLines (problemsOf e.node)
   in MkPlanSummary (growthText e.cost.growth) (costText e.cost) (boundText e.bound) lines
        (case adviceOf e of
           Right a => printAdvice a
           Left _ => "")
  where
    problemLines : (ArmName, ProblemPlan ip h) -> List String
    problemLines (arm, pp) =
      let head = case arm of
                   NoArm => []
                   ArmNamed nm => ["Append arm q_" ++ show nm ++ ":"]
          fenceLines = concatMap (\fp => ("q_" ++ show fp.fence.name ++ ":") :: planLines fp.chosen.region "  " fp.chosen.plan)
                                 pp.fences
       in head ++ fenceLines ++ planLines pp.top.region "" pp.top.plan
