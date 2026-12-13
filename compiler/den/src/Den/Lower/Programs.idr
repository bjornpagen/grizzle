||| Den.Lower.Programs, the first end-to-end run's stub (research/NEXT/E2E-SLICE.md section 3) behind the frozen
||| signatures of INTERFACES-V1.md section 4. It states no fact it has not established: a description holding no flow
||| passes unchanged (nothing to lower); every flow is refused at its node as not implemented yet. The lowering itself
||| (lowerSchema, lowerPrograms over Den.Check's checked flows) replaces this stub when it lands.
module Den.Lower.Programs

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast

%default total

||| Every program den lowers a flow to, by the task, root or group it serves.
public export
data DenProgram : Type where
  ClaimProgram        : (kind : String) -> DenProgram
  CommitProgram       : (kind : String) -> DenProgram
  RecordFailedProgram : (kind : String) -> DenProgram
  RecordRetryProgram  : (kind : String) -> DenProgram
  RecordFencedProgram : (kind : String) -> DenProgram
  AdmitRootProgram    : (root : String) -> DenProgram
  AdmitFinishProgram  : (holder : String) -> DenProgram
  RelayProgram        : DenProgram
  CensusProgram       : DenProgram
  RetireProgram       : DenProgram
  ProbeLoginProgram   : DenProgram
  StopProgram         : DenProgram
  PauseProgram        : DenProgram
  ResumeProgram       : DenProgram
  WatchProgram        : DenProgram

||| Each flow's programs, by the path of the declaration each lowers to.
public export
record FlowPrograms where
  constructor MkFlowPrograms
  flow     : String
  programs : List (DenProgram, DeclPath)

||| Where each node of an expanded description came from: the path of each node lowering inserted, and the path of
||| the author's node it stands for. An author's node keeps its path once the insertions before it in its set are
||| undone (`originOf`).
public export
data Origin : Type where
  MkOrigin : List (JsonPath, JsonPath) -> Origin

public export
record Expanded where
  constructor MkExpanded
  description : SemanticDesc
  origin      : Origin
  den         : List FlowPrograms

||| The author's node an expanded description's node came from. With nothing inserted, every path is its own.
export
originOf : Origin -> JsonPath -> JsonPath
originOf (MkOrigin inserted) p = case lookupPath inserted of
    Found q => q
    Missing => p
  where
    lookupPath : List (JsonPath, JsonPath) -> Lookup JsonPath
    lookupPath [] = Missing
    lookupPath ((x, y) :: rest) = if x == p then Found y else lookupPath rest

||| The set of every den program's path, built once.
export
denPaths : List FlowPrograms -> TotalMap DeclPath ()
denPaths fps = mapFromList (concatMap (\fp => map (\pr => (snd pr, ())) fp.programs) fps)

||| Whether a declaration is one of den's programs, O(log n).
export
isDenProgram : TotalMap DeclPath () -> DeclPath -> Bool
isDenProgram set d = memberMap d set

||| Each flow of the description, at its path `schemas[i].flows[j]`, with its name.
flowPaths : SemanticDesc -> List (JsonPath, String)
flowPaths d = schemaPaths 0 (neToList d.schemas)
  where
    flowsOf : Nat -> Nat -> List FlowDesc -> List (JsonPath, String)
    flowsOf _ _ [] = []
    flowsOf i j (f :: fs) = ([AtKey "schemas", AtIndex i, AtKey "flows", AtIndex j], f.name.text) :: flowsOf i (S j) fs
    schemaPaths : Nat -> List SchemaDesc -> List (JsonPath, String)
    schemaPaths _ [] = []
    schemaPaths i (s :: ss) = flowsOf i 0 s.flows ++ schemaPaths (S i) ss

||| The stub: the description unchanged when it holds no flow; otherwise every flow refused at its node, not yet
||| implemented. It lowers nothing, so it never states a fact about a flow it has not established.
export
lowerFlows : SemanticDesc -> Outcome Expanded
lowerFlows d = case flowPaths d of
  [] => Done (MkExpanded d (MkOrigin []) [])
  (p :: ps) => Refused (neMap (\(at, n) => MkRefusal (InDescription at) (NotImplemented ("den flow " ++ n))) (MkNonEmpty p ps))
