||| Den.Lower.Admit: a checked flow's root programs (slice 1b of den's lowering): request a root, admit it, stop it, and
||| the query its line's admissions read. Each decides in the statement that writes, every row it writes guarded only
||| by relations the program does not write and by its own absence; a verdict another call made first is raised by a
||| named constraint (Den.Lower.Schema's conflicts) and read back, never refused:
|||
|||   RequestRoot(root, kind)        a Root of a shared kind.
|||   QueueRoot(root, kind, seat)    a Root of an exclusive kind and its turn in its seat's Queue, stamped after every
|||                                  turn of the seat before it (request order).
|||   AdmitRoot(root)                its verdict: a shared kind admitted; an exclusive kind admitted at its own turn once
|||                                  no turn before it is unended (passing the ended ones in order and holding its own),
|||                                  else, for a kind that does not wait, skipped, its turn ended skipped in the same write;
|||                                  a kind that waits writes nothing until its turn comes. Reads back the root's verdict.
|||   StopRoot(root)                 Admission(stopped) of an undecided root and, for an exclusive kind, its turn ended
|||                                  stopped in the same write (Den.Lower.Schema's EndsTurn holds it so). Reads back the
|||                                  root's verdict.
|||
||| A root's start (the tasks its admission spawns) is den's spawns slice; until it lands Den.Lower.Programs' lowerFlows
||| refuses every flow by name.
module Den.Lower.Admit

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema

%default total

pRoot, pKind, pSeat, pTurn : Name
pRoot = word "root"
pKind = word "kind"
pSeat = word "seat"
pTurn = word "turn"

aRoot, aKind, aVerdict, aSeat, aTurn : Name
aRoot = word "root"
aKind = word "kind"
aVerdict = word "verdict"
aSeat = word "seat"
aTurn = word "turn"

one : a -> NonEmpty a
one x = MkNonEmpty x []

col : Name -> ExprDesc -> ProjectedDesc
col n e = MkProjected n (HeadTerm e)

||| An attribute of the rule's atom at `i`.
at : Nat -> Name -> ExprDesc
at = ExprAttribute

atom : FlowNames -> DenRelation -> List BindingDesc -> AtomDesc
atom ns r bs = MkAtom (SourceRelation (ns.relation r)) bs

absent : FlowNames -> DenRelation -> List BindingDesc -> ExprDesc
absent ns r bs = ExprAntijoin (SourceRelation (ns.relation r)) bs

insert : FlowNames -> DenRelation -> NonEmpty RuleDesc -> ChangeDesc
insert ns r arms = MkChange ChangeInsert (ns.relation r) (TuplesExpr (RelRules arms)) []

theRoot : List BindingDesc
theRoot = [MkBinding aRoot (ExprParam pRoot)]

sha256, natural : TypeDesc
sha256 = TypeScalar ScalarSha256
natural = TypeScalar ScalarNatural

||| The root kinds of `ks` as the type a `kind` parameter takes.
kindsType : FlowNames -> NonEmpty Name -> TypeDesc
kindsType ns ks = TypeEnum (ns.enumeration ERootKind) (SubsetSome ks)

||| The row of atom `i` is of one of the kinds `ks`.
kindOf : FlowNames -> Nat -> NonEmpty Name -> ExprDesc
kindOf ns i ks = ExprIn (at i aKind) (neMap (rootKindValue ns) ks)

verdict : FlowNames -> Verdict -> ExprDesc
verdict ns v = ExprLiteral (verdictValue ns v)

||| What a root program reads back: the root's verdict, whoever wrote it.
decided : FlowNames -> ReadBackDesc
decided ns = MkReadBack (word "decided") (RelRules (one (MkRule [atom ns RAdmission theRoot] []
  (MkNonEmpty (col aVerdict (at 0 aVerdict)) [col (word "at") (at 0 (word "at"))]))))

-- The line's query ---------------------------------------------------------------------------------------------------

||| UnendedBefore(seat, turn): the turns of `seat`'s queue before `turn` with no end. Empty exactly when `turn` is the
||| seat's next to be held.
unendedBefore : FlowNames -> QueryDesc
unendedBefore ns = MkQuery (ns.query QUnendedBefore) Many
  [MkParam pSeat (ParamScalar sha256), MkParam pTurn (ParamScalar natural)]
  (RelRules (one (MkRule [atom ns RQueue [MkBinding aSeat (ExprParam pSeat)]]
    [ ExprCompare CompareLt (at 0 aTurn) (ExprParam pTurn)
    , absent ns RTurnEnd [MkBinding aSeat (ExprParam pSeat), MkBinding aTurn (at 0 aTurn)] ]
    (one (col aTurn (at 0 aTurn))))))

||| Whether the queued row at atom `i` has an unended turn before it.
before : FlowNames -> Nat -> SourceDesc
before ns i = SourceQuery (ns.query QUnendedBefore)
  [MkArgument pSeat (at i aSeat), MkArgument pTurn (at i aTurn)]

-- Requests -----------------------------------------------------------------------------------------------------------

requestProgram : FlowNames -> NonEmpty Name -> UpdateProgramDesc
requestProgram ns shared = MkUpdateProgram (ns.program PRequest) ModeCall
  [MkParam pRoot (ParamScalar sha256), MkParam pKind (ParamScalar (kindsType ns shared))]
  (one (insert ns RRoot (one (MkRule [] [] (MkNonEmpty (col aRoot (ExprParam pRoot)) [col aKind (ExprParam pKind)])))))
  [] []

queueProgram : FlowNames -> NonEmpty Name -> UpdateProgramDesc
queueProgram ns exclusive = MkUpdateProgram (ns.program PQueue) ModeCall
  [ MkParam pRoot (ParamScalar sha256), MkParam pKind (ParamScalar (kindsType ns exclusive))
  , MkParam pSeat (ParamScalar sha256) ]
  (MkNonEmpty (insert ns RRoot (one (MkRule [] [] (MkNonEmpty (col aRoot (ExprParam pRoot)) [col aKind (ExprParam pKind)]))))
    [insert ns RQueue (one (MkRule [] [] (MkNonEmpty (col aSeat (ExprParam pSeat)) [col aRoot (ExprParam pRoot)])))])
  [] []

-- Admission ----------------------------------------------------------------------------------------------------------

||| The kinds of a line that wait for their seat, and those that skip.
waiting, skipping : NonEmpty (Name, Contended) -> List Name
waiting ks = map fst (filter (\(_, c) => case c of ContendedWait => True; ContendedSkip => False) (neToList ks))
skipping ks = map fst (filter (\(_, c) => case c of ContendedSkip => True; ContendedWait => False) (neToList ks))

||| The atoms of an exclusive root's admission: its Root (atom 0) and its turn in the Queue (atom 1).
queued : FlowNames -> List AtomDesc
queued ns = [atom ns RRoot theRoot, atom ns RQueue theRoot]

||| A flow's shared root kinds: those no line holds.
sharedKinds : Flow -> NonEmpty (Name, Contended) -> List Name
sharedKinds f ks = filter (\k => not (elem k (map fst (neToList ks)))) (map (.name) (neToList f.roots))

||| Admission rows: a shared kind admitted outright; an exclusive kind admitted when no turn before its own is unended,
||| or skipped (a kind that does not wait) when one is. A flow has a root, shared or exclusive, so the arms are never
||| empty: a flow with no line has only shared kinds, one with a line has its admitted arm.
admissionArms : FlowNames -> Flow -> Line -> NonEmpty RuleDesc
admissionArms ns f NoLine = one (sharedArm (neMap (.name) f.roots))
  where
    sharedArm : NonEmpty Name -> RuleDesc
    sharedArm ks = MkRule [atom ns RRoot theRoot] [kindOf ns 0 ks, absent ns RAdmission theRoot]
      (MkNonEmpty (col aRoot (ExprParam pRoot)) [col aKind (at 0 aKind), col aVerdict (verdict ns Admitted)])
admissionArms ns f (Lined ks) =
  MkNonEmpty (MkRule (queued ns) [absent ns RAdmission theRoot, ExprAntijoin (before ns 1) []] (row Admitted))
    (skipArm (skipping ks) ++ sharedArm (sharedKinds f ks))
  where
    row : Verdict -> NonEmpty ProjectedDesc
    row v = MkNonEmpty (col aRoot (ExprParam pRoot)) [col aKind (at 0 aKind), col aVerdict (verdict ns v)]
    skipArm : List Name -> List RuleDesc
    skipArm [] = []
    skipArm (s :: ss) =
      [MkRule (queued ns) [kindOf ns 0 (MkNonEmpty s ss), absent ns RAdmission theRoot, ExprSemijoin (before ns 1) []]
        (row Skipped)]
    sharedArm : List Name -> List RuleDesc
    sharedArm [] = []
    sharedArm (k :: ks) = [MkRule [atom ns RRoot theRoot] [kindOf ns 0 (MkNonEmpty k ks), absent ns RAdmission theRoot]
      (row Admitted)]

||| The line's changes of an admission: the root's own turn held, every ended turn before it passed, and a skipped
||| root's turn ended skipped. Each guarded by its own absence and the line's state before the root's turn, which the
||| program never writes (it writes turns at and after its own).
lineChanges : FlowNames -> Line -> List ChangeDesc
lineChanges _ NoLine = []
lineChanges ns (Lined ks) =
  let seatTurn = [MkBinding aSeat (at 1 aSeat), MkBinding aTurn (at 1 aTurn)]
      free = ExprAntijoin (before ns 1) []
      held = MkRule (queued ns) [absent ns RTurn seatTurn, free]
               (MkNonEmpty (col aSeat (at 1 aSeat)) [col aTurn (at 1 aTurn), col aRoot (ExprParam pRoot)])
      -- every ended turn of the seat before the root's own (atom 2), not yet passed
      passed = MkRule (atom ns RQueue theRoot :: [atom ns RTurnEnd [MkBinding aSeat (at 0 aSeat)]])
                 [ ExprCompare CompareLt (at 1 aTurn) (at 0 aTurn)
                 , absent ns RPassed [MkBinding aSeat (at 0 aSeat), MkBinding aTurn (at 1 aTurn)]
                 , ExprAntijoin (before ns 0) [] ]
                 (MkNonEmpty (col aSeat (at 0 aSeat)) [col aTurn (at 1 aTurn)]) in
  [ insert ns RTurn (one held), insert ns RPassed (one passed) ]
  ++ case skipping ks of
       [] => []
       (s :: ss) =>
         [insert ns RTurnEnd (one (MkRule (queued ns)
            [kindOf ns 0 (MkNonEmpty s ss), absent ns RTurnEnd seatTurn, ExprSemijoin (before ns 1) []]
            (MkNonEmpty (col aSeat (at 1 aSeat))
              [col aTurn (at 1 aTurn), col aRoot (ExprParam pRoot), col aVerdict (verdict ns Skipped)])))]

admitProgram : FlowNames -> Line -> (arms : NonEmpty RuleDesc) -> UpdateProgramDesc
admitProgram ns line arms = MkUpdateProgram (ns.program PAdmit) ModeCall [MkParam pRoot (ParamScalar sha256)]
  (MkNonEmpty (insert ns RAdmission arms) (lineChanges ns line))
  [decided ns]
  (alreadyDecided ns line)
  where
    alreadyDecided : FlowNames -> Line -> List ExpectedDesc
    alreadyDecided ns NoLine = []
    alreadyDecided ns (Lined _) = [MkExpected (ns.constraint CTurnOfAdmitted) (word "alreadyDecided")]

-- Stop ---------------------------------------------------------------------------------------------------------------

||| A stop: Admission(stopped) of a root not yet decided, and for an exclusive root its turn ended stopped, in one
||| write. A root decided otherwise first keeps its verdict: its Admission is guarded by its own absence, and a turn end
||| written for a root admitted or skipped raises TurnEndVerdict, the expected AlreadyDecided.
stopProgram : FlowNames -> Line -> UpdateProgramDesc
stopProgram ns line = MkUpdateProgram (ns.program PStop) ModeCall [MkParam pRoot (ParamScalar sha256)]
  (MkNonEmpty (insert ns RAdmission (one (MkRule [atom ns RRoot theRoot] [absent ns RAdmission theRoot]
      (MkNonEmpty (col aRoot (ExprParam pRoot)) [col aKind (at 0 aKind), col aVerdict (verdict ns Stopped)]))))
    (turnEnd line))
  [decided ns]
  (expected line)
  where
    turnEnd : Line -> List ChangeDesc
    turnEnd NoLine = []
    turnEnd (Lined _) =
      [insert ns RTurnEnd (one (MkRule [atom ns RQueue theRoot]
        [absent ns RTurnEnd [MkBinding aSeat (at 0 aSeat), MkBinding aTurn (at 0 aTurn)]]
        (MkNonEmpty (col aSeat (at 0 aSeat))
          [col aTurn (at 0 aTurn), col aRoot (ExprParam pRoot), col aVerdict (verdict ns Stopped)])))]
    expected : Line -> List ExpectedDesc
    expected NoLine = []
    expected (Lined _) = [MkExpected (ns.constraint CTurnEndVerdict) (word "alreadyDecided")]

-- The module's root programs -----------------------------------------------------------------------------------------

||| Every root program of a flow's module, each by the program it is, and the queries they read. A flow with no line
||| requests every root kind as shared; one with a line queues its exclusive kinds and requests the rest.
export
rootPrograms : (f : Flow) -> DenModule f -> (NonEmpty (DenProgram, UpdateProgramDesc), List QueryDesc)
rootPrograms f m =
  let ns = moduleNames m
      line = moduleLine m
      admit = (PAdmit, admitProgram ns line (admissionArms ns f line))
      stop = (PStop, stopProgram ns line) in
  case line of
    NoLine => (MkNonEmpty admit [(PRequest, requestProgram ns (neMap (.name) f.roots)), stop], [])
    Lined ks =>
      (MkNonEmpty admit ([(PQueue, queueProgram ns (neMap fst ks)), stop] ++ requests ns (sharedKinds f ks)),
       [unendedBefore ns])
  where
    requests : FlowNames -> List Name -> List (DenProgram, UpdateProgramDesc)
    requests ns [] = []
    requests ns (k :: ks) = [(PRequest, requestProgram ns (MkNonEmpty k ks))]
