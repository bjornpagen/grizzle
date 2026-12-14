||| Den.Lower.Manifest: a lowered flow's manifest, what grizzle's den runtime (packages/run den.ts) binds and the
||| generated module exports per flow: the program each of its kinds ends through, done and failed, and the flow's fixed
||| attempt programs. Built from the same names the lowering mints (FlowNames and ComposedName, by kind index), so the
||| manifest names exactly the programs `flowDecls` declares and never spells one itself.
module Den.Lower.Manifest

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Payload
import Den.Lower.Endings
import Den.Lower.Standing

%default total

||| How a kind ends one way: through one program, or, its value holding a tagged field, through one program an arm.
public export
data EndPrograms : Type where
  Whole : (program : Name) -> EndPrograms
  ByArm : (field : Name) -> NonEmpty (Name, Name) -> EndPrograms

||| How a kind fails: with no value, through the flow's FailAttempt; or with a value, through its own fail programs.
public export
data FailEnd : Type where
  Bare  : (failAttempt : Name) -> FailEnd
  Typed : EndPrograms -> FailEnd

||| One kind a task runs as (a task kind, a group's or a root's finish): its name, its ends, and the query of its due
||| tasks (Den.Lower.Due).
public export
record KindManifest where
  constructor MkKindManifest
  kind   : Name
  done   : EndPrograms
  failed : FailEnd
  due    : Name

||| A scheduled root kind: the runtime calls its request program with (`at`, `member`) for each member at every moment
||| its cron matches (UTC); den derives the root from that key.
public export
record ScheduleManifest where
  constructor MkScheduleManifest
  root    : Name
  request : Name
  cron    : Cron
  members : NonEmpty Name

||| A flow's manifest: its name and writer, its fixed attempt programs, and every kind's ends, in kind order.
public export
record FlowManifest where
  constructor MkFlowManifest
  flow         : Name
  writer       : Name
  claim        : Name
  spend        : Name
  requeue      : Name
  lapse        : Name
  admit        : Name
  finishGroups : Name
  ||| The query of claims whose lease passed with no end (Den.Lower.Due).
  expired      : Name
  ||| Each scheduled root kind, in root order.
  schedules    : List ScheduleManifest
  kinds        : List KindManifest
  ||| Every program and query den declared for the flow, each by its kind: what its generated module exports.
  declared     : List (DeclKind, Name)
  ||| Each finish's reads of its children's endings and outputs (Den.Lower.Endings), finish by finish.
  endings      : List EndingsReads
  ||| Each root kind's standing reads (Den.Lower.Standing), root by root.
  standings    : List StandingReads

||| A kind's ends of one way (`end`) over its lowered value: its one program, or one an arm of its tagged field.
endPrograms : JsonPath -> (f : Flow) -> KindIx f.sigs -> End -> LoweredValue v -> Outcome EndPrograms
endPrograms at f k end NoValue = mapOutcome Whole (mintComposed at f.stem f.sigs (EndProgram k end WholeValue))
endPrograms at f k end (HasValue o) = case o.tagged of
  Missing => mapOutcome Whole (mintComposed at f.stem f.sigs (EndProgram k end WholeValue))
  Found t => let MkNonEmpty a as = t.arms in
    both (armProgram a) (gatherAll armProgram as) `andThen` \(x, xs) => Done (ByArm t.field (MkNonEmpty x xs))
  where
    armProgram : OutputArm -> Outcome (Name, Name)
    armProgram a = mapOutcome (armTag a,) (mintComposed at f.stem f.sigs (EndProgram k end (ArmNamed (armTag a))))

failEnd : JsonPath -> FlowNames -> (f : Flow) -> KindIx f.sigs -> LoweredFailure x -> Outcome FailEnd
failEnd _ ns _ _ NoErrorEnd = Done (Bare (ns.program PFail))
failEnd at _ f k (ErrorEnd v) = mapOutcome Typed (endPrograms at f k Fails v)

||| The manifest of a lowered flow: every kind's ends over its lowered outputs and failures, and its fixed programs.
export
manifestOf : JsonPath -> FlowNames -> (f : Flow) -> FlowOutputs f.sigs -> List (DeclKind, Name) -> Outcome FlowManifest
manifestOf at ns f outputs declared =
  both (gatherAll kindOf (kinds f.sigs)) (both (mintComposed at f.stem f.sigs ExpiredQuery) (gatherAll scheduleOf (scheduled (rootsIndexed f.sigs))))
  `andThen` \(ks, (expired, schedules)) =>
  Done (MkFlowManifest f.stem f.writer (ns.program PClaim) (ns.program PSpend) (ns.program PRequeue)
          (ns.program PLapse) (ns.program PAdmit) (ns.program PFinish) expired schedules ks declared [] [])
  where
    scheduled : List (Fin (S f.sigs.nExtraRoots), RootKind) -> List (Fin (S f.sigs.nExtraRoots), Name, Schedule)
    scheduled [] = []
    scheduled ((i, r) :: rs) = case r.entry of
      Scheduled s _ => (i, r.name, s) :: scheduled rs
      Commanded _ => scheduled rs
    scheduleOf : (Fin (S f.sigs.nExtraRoots), Name, Schedule) -> Outcome ScheduleManifest
    scheduleOf (i, r, s) = mapOutcome (\p => MkScheduleManifest r p s.cron s.members) (mintComposed at f.stem f.sigs (RequestProgram i))
    kindOf : KindIx f.sigs -> Outcome KindManifest
    kindOf k = both (endPrograms at f k Commits (outputAt outputs k)) (both (failEnd at ns f k (failureAt outputs k)) (mintComposed at f.stem f.sigs (DueQuery k)))
      `andThen` \(d, (e, due)) => Done (MkKindManifest (kindName f.sigs k) d e due)

||| A manifest as text, one line a program it names (what den's test holds as a golden).
export
manifestLines : FlowManifest -> List String
manifestLines m =
  [ "flow " ++ m.flow.text ++ " writer " ++ m.writer.text
  , "  claim " ++ m.claim.text, "  spend " ++ m.spend.text, "  requeue " ++ m.requeue.text, "  lapse " ++ m.lapse.text
  , "  admit " ++ m.admit.text, "  finishGroups " ++ m.finishGroups.text, "  expired " ++ m.expired.text ]
  ++ map scheduleLine m.schedules
  ++ concatMap kindLines m.kinds
  ++ map endingsLine m.endings
  ++ map (\s => "  standing " ++ s.root.text ++ " " ++ s.standing.text ++ " roots " ++ s.roots.text) m.standings
  where
    mask : CronField v -> String
    mask c = show (cast {to = Integer} c.mask)
    scheduleLine : ScheduleManifest -> String
    scheduleLine s = "  schedule " ++ s.root.text ++ " " ++ s.request.text ++ " cron " ++ mask s.cron.minute ++ " " ++ mask s.cron.hour
      ++ " " ++ mask s.cron.dayOfMonth ++ " " ++ mask s.cron.month ++ " " ++ mask s.cron.dayOfWeek
      ++ " members " ++ concat (intersperse "," (map (.text) (neToList s.members)))
    endLines : String -> EndPrograms -> List String
    endLines way (Whole p) = ["    " ++ way ++ " " ++ p.text]
    endLines way (ByArm fld arms) =
      map (\(t, p) => "    " ++ way ++ " " ++ fld.text ++ "." ++ t.text ++ " " ++ p.text) (neToList arms)
    endingsLine : EndingsReads -> String
    endingsLine e = "  endings " ++ e.finish.text ++ " " ++ e.child.text ++ " " ++ e.endings.text ++ case e.outputs of
      NoOutputs => ""
      OutputsRead o => " outputs " ++ o.text
    kindLines : KindManifest -> List String
    kindLines k = ("  kind " ++ k.kind.text) :: ("    due " ++ k.due.text) :: endLines "done" k.done ++ case k.failed of
      Bare p => ["    failed bare " ++ p.text]
      Typed e => endLines "failed" e
