||| Den.Lower.Pause: a checked flow's pauses (slice 1b of den's lowering). A pause target is a root kind, a resource or
||| a pause handle of the flow (Den.Check: distinct names); each target's pauses are one chain of turns, a turn paused
||| and then resumed, insert-only, each turn after the first paused only once its predecessor was resumed, so a target
||| holds at most one live pause, its latest:
|||
|||   <P>Paused(target, turn, at)         key (target, turn)
|||   <P>Resumed(target, turn, next, at)  key (target, turn), (target, next)   ResumedOfPaused; PausedAfterResumed
|||   <P>KindTarget(kind, target)         constant: each root kind's own target (a gate of the kind, never of a root)
|||   <P>UsesOf(kind, target)             constant: each task kind's uses (its resources and pause handles)
|||   <P>Gated(root, task)                query: the live pauses gating a task's claim, its root kind's and its uses'
|||
||| A claim is written only where Gated is empty (Den.Lower.Programs). A pause's commit excludes every claim that commits
||| after it: PauseTarget reads back the live claims under its target (`running`), so a claim's gate read of Paused and
||| a pause's read of Claim close a read-write cycle, which every lock plan grizzle's checker accepts serializes (C-LOCKS,
||| 14 Dec: on today's catalogue the Pause group by target, the claim shared, the pause exclusive). The read-back is the
||| guarantee: dropping it lets a claim commit unpaused after a committed pause, as den car 3b did
||| (research/C-DEN-2/car3b, replayed on PG19).
module Den.Lower.Pause

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names

%default total

pTarget, pRoot, pTask : Name
pTarget = word "target"
pRoot = word "root"
pTask = word "task"

aTarget, aTurn, aNext, aAt, aKind, aRoot, aTask, aAttempt : Name
aTarget = word "target"
aTurn = word "turn"
aNext = word "next"
aAt = word "at"
aKind = word "kind"
aRoot = word "root"
aTask = word "task"
aAttempt = word "attempt"

one : a -> NonEmpty a
one x = MkNonEmpty x []

col : Name -> ExprDesc -> ProjectedDesc
col n e = MkProjected n (HeadTerm e)

at : Nat -> Name -> ExprDesc
at = ExprAttribute

bind : Name -> ExprDesc -> BindingDesc
bind = MkBinding

atom : FlowNames -> DenRelation -> List BindingDesc -> AtomDesc
atom ns r bs = MkAtom (SourceRelation (ns.relation r)) bs

absent : FlowNames -> DenRelation -> List BindingDesc -> ExprDesc
absent ns r bs = ExprAntijoin (SourceRelation (ns.relation r)) bs

insert : FlowNames -> DenRelation -> NonEmpty RuleDesc -> ChangeDesc
insert ns r arms = MkChange ChangeInsert (ns.relation r) (TuplesExpr (RelRules arms)) []

natural, timestamp, sha256 : TypeDesc
natural = TypeScalar ScalarNatural
timestamp = TypeScalar ScalarTimestamp
sha256 = TypeScalar ScalarSha256

literalNatural : String -> ExprDesc
literalNatural t = ExprLiteral (ValueTyped natural t)

enum : FlowNames -> DenEnumeration -> TypeDesc
enum ns e = TypeEnum (ns.enumeration e) SubsetEvery

value : FlowNames -> DenEnumeration -> Name -> ValueDesc
value ns e n = ValueTyped (enum ns e) n.text

-- Declarations -------------------------------------------------------------------------------------------------------

||| A flow's pause targets: its root kinds, then its resources, then its pause handles.
targets : Flow -> NonEmpty Name
targets f = let MkNonEmpty r rs = f.roots in
  MkNonEmpty r.name (map (.name) rs ++ map (.name) f.resources ++ f.pauseHandles)

||| Every task kind's uses as (kind, target) rows: each task's, then each group's and each root's finish's.
uses : Flow -> List (Name, Name)
uses f = concatMap (\t => pairs t.name t.uses) f.tasks
      ++ concatMap (\g => pairs g.finish.kind g.finish.uses) f.groups
      ++ concatMap (\r => pairs r.finish.kind r.finish.uses) (neToList f.roots)
  where
    pairs : Name -> Uses -> List (Name, Name)
    pairs k u = map (\x => (k, x)) (u.resources ++ u.handles)

export
pauseEnumeration : FlowNames -> Flow -> EnumerationDesc
pauseEnumeration ns f = MkEnumeration (ns.enumeration EPausable) (ValuesUnordered (targets f))

||| A constant relation (kind, target), keyed by `key`, holding `rows`.
constantRelation : FlowNames -> DenRelation -> DenEnumeration -> NonEmpty Name -> List (Name, Name) -> RelationDesc
constantRelation ns r kindEnum key rows =
  let heading = MkNonEmpty (MkAttribute aKind (enum ns kindEnum)) [MkAttribute aTarget (enum ns EPausable)] in
  MkRelation (ns.relation r) key (DefinitionDerived heading
    (RelValues heading (map (\kt => [value ns kindEnum (fst kt), value ns EPausable (snd kt)]) rows)))

export
pauseRelations : FlowNames -> Flow -> List RelationDesc
pauseRelations ns f =
  let target = MkBaseAttribute aTarget (enum ns EPausable) WritingCaller
      turn = MkBaseAttribute aTurn natural WritingCaller
      stamp = MkBaseAttribute aAt timestamp WritingTransactionTime
      next = MkBaseAttribute aNext natural (WritingComputed (ExprCompute FnAdd [ExprRow aTurn, literalNatural "1"]))
      turnKey = MkNonEmpty aTarget [aTurn]
      constant = constantRelation ns in
  [ MkRelation (ns.relation RPaused) turnKey (DefinitionBase WriteInsertOnly (MkNonEmpty target [turn, stamp]))
  , MkRelation (ns.relation RResumed) turnKey (DefinitionBase WriteInsertOnly (MkNonEmpty target [turn, next, stamp]))
  , constant RKindTarget ERootKind (one aKind) (map (\r => (r.name, r.name)) (neToList f.roots))
  , constant RUsesOf ETaskKind (MkNonEmpty aKind [aTarget]) (uses f) ]

export
pauseConstraints : FlowNames -> List ConstraintDesc
pauseConstraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      turnKey = MkNonEmpty aTarget [aTurn]
      nextKey = MkNonEmpty aTarget [aNext] in
  [ c CResumedOfPaused (RuleInclusion (MkSide (ns.relation RResumed) (neMap TermAttribute turnKey) [])
      (MkSide (ns.relation RPaused) (neMap TermAttribute turnKey) []))
  , c CResumedNext (RuleKey (MkSide (ns.relation RResumed) (neMap TermAttribute nextKey) []))
  , c CPausedAfterResumed (RuleInclusion
      (MkSide (ns.relation RPaused) (neMap TermAttribute turnKey) [ExprCompare CompareGe (ExprRow aTurn) (literalNatural "1")])
      (MkSide (ns.relation RResumed) (neMap TermAttribute nextKey) [])) ]

-- The gate -----------------------------------------------------------------------------------------------------------

||| A live pause of the target at atom `i` (its latest turn, not resumed), as atom `i + 1` and its selection.
livePause : FlowNames -> Nat -> (AtomDesc, ExprDesc)
livePause ns i =
  ( atom ns RPaused [bind aTarget (at i aTarget)]
  , absent ns RResumed [bind aTarget (at (S i) aTarget), bind aTurn (at (S i) aTurn)] )

||| Gated(root, task): each live pause gating the task's claim, by its target: one of the task kind's uses, or its root
||| kind's own target.
export
gatedQuery : FlowNames -> QueryDesc
gatedQuery ns =
  let gate = livePause ns 1
      task = atom ns RTask [bind aRoot (ExprParam pRoot), bind aTask (ExprParam pTask)]
      root = atom ns RRoot [bind aRoot (ExprParam pRoot)] in
  MkQuery (ns.query QGated) Many [MkParam pRoot (ParamScalar sha256), MkParam pTask (ParamScalar sha256)]
    (RelRules (MkNonEmpty
      (MkRule [task, atom ns RUsesOf [bind aKind (at 0 aKind)], fst gate] [snd gate]
        (MkNonEmpty (col aTarget (at 2 aTarget)) [col aTurn (at 2 aTurn)]))
      [MkRule [root, atom ns RKindTarget [bind aKind (at 0 aKind)], fst gate] [snd gate]
        (MkNonEmpty (col aTarget (at 2 aTarget)) [col aTurn (at 2 aTurn)])]))

||| The claim's gate: no live pause gates the call's task.
export
ungated : FlowNames -> ExprDesc
ungated ns = ExprAntijoin (SourceQuery (ns.query QGated) [MkArgument pRoot (ExprParam pRoot), MkArgument pTask (ExprParam pTask)]) []

-- Programs -----------------------------------------------------------------------------------------------------------

theTarget : List BindingDesc
theTarget = [bind aTarget (ExprParam pTarget)]

||| The target's live pause, read back: its turn and when it was paused.
pausedBack : FlowNames -> ReadBackDesc
pausedBack ns = MkReadBack (word "paused") (RelRules (one (MkRule [atom ns RPaused theTarget]
  [absent ns RResumed [bind aTarget (ExprParam pTarget), bind aTurn (at 0 aTurn)]]
  (MkNonEmpty (col aTurn (at 0 aTurn)) [col aAt (at 0 aAt)]))))

||| The live claims under the target, read back by the pause: the attempts already running when it took effect. This
||| read is what serializes a pause with every claim it gates (module header); it is never dropped.
runningBack : FlowNames -> ReadBackDesc
runningBack ns =
  let unended = absent ns RAttemptEnd [bind aRoot (at 0 aRoot), bind aTask (at 0 aTask), bind aAttempt (at 0 aAttempt)]
      row = MkNonEmpty (col aRoot (at 0 aRoot)) [col aTask (at 0 aTask), col aAttempt (at 0 aAttempt)] in
  MkReadBack (word "running") (RelRules (MkNonEmpty
    (MkRule [ atom ns RClaim [], atom ns RTask [bind aRoot (at 0 aRoot), bind aTask (at 0 aTask)]
            , atom ns RUsesOf [bind aKind (at 1 aKind), bind aTarget (ExprParam pTarget)] ] [unended] row)
    [MkRule [ atom ns RClaim [], atom ns RRoot [bind aRoot (at 0 aRoot)]
            , atom ns RKindTarget [bind aKind (at 1 aKind), bind aTarget (ExprParam pTarget)] ] [unended] row]))

||| PauseTarget(target): the target's first turn, or the turn after its latest resumed one; nothing while a pause is
||| live (PausedAfterResumed leaves no turn to take). Two pauses at once meet on Paused's key (AlreadyPaused).
pauseProgram : FlowNames -> UpdateProgramDesc
pauseProgram ns = MkUpdateProgram (ns.program PPause) ModeCall [MkParam pTarget (ParamScalar (enum ns EPausable))]
  (one (insert ns RPaused (MkNonEmpty
    (MkRule [] [absent ns RPaused theTarget] (MkNonEmpty (col aTarget (ExprParam pTarget)) [col aTurn (literalNatural "0")]))
    [MkRule [atom ns RResumed theTarget] [absent ns RPaused [bind aTarget (ExprParam pTarget), bind aTurn (at 0 aNext)]]
       (MkNonEmpty (col aTarget (ExprParam pTarget)) [col aTurn (at 0 aNext)])])))
  [pausedBack ns, runningBack ns] []

||| ResumeTarget(target): the live pause's turn resumed; nothing when none is live.
resumeProgram : FlowNames -> UpdateProgramDesc
resumeProgram ns = MkUpdateProgram (ns.program PResume) ModeCall [MkParam pTarget (ParamScalar (enum ns EPausable))]
  (one (insert ns RResumed (one (MkRule [atom ns RPaused theTarget]
    [absent ns RResumed [bind aTarget (ExprParam pTarget), bind aTurn (at 0 aTurn)]]
    (MkNonEmpty (col aTarget (ExprParam pTarget)) [col aTurn (at 0 aTurn)])))))
  [pausedBack ns] []

export
pausePrograms : FlowNames -> NonEmpty (DenProgram, UpdateProgramDesc)
pausePrograms ns = MkNonEmpty (PPause, pauseProgram ns) [(PResume, resumeProgram ns)]
