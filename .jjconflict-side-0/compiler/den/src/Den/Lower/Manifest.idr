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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Doc
import Grizzle.Doc.Prose
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Doc
import Grizzle.Doc.Prose
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Doc
import Grizzle.Doc.Prose
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| How a kind ends one way: through one program, or, its value holding tagged fields, by the arm of the first: each arm
||| with how its end goes on by the arms of the tagged fields after it, so a value of n tagged fields ends through one
||| program a choice of an arm of each.
public export
data EndPrograms : Type where
  Whole : (program : Name) -> EndPrograms
  ByArm : (field : Name) -> NonEmpty (Name, EndPrograms) -> EndPrograms

||| How a kind fails: with no value, through the flow's FailAttempt; or with a value, through its own fail programs.
public export
data FailEnd : Type where
  Bare  : (failAttempt : Name) -> FailEnd
  Typed : EndPrograms -> FailEnd

||| One kind a task runs as (a task kind, a group's or a root's finish): its name, its ends, the query of its due tasks
||| and the query of its live claims whose lease passed (Den.Lower.Due).
public export
record KindManifest where
  constructor MkKindManifest
  kind   : Name
  done   : EndPrograms
  failed : FailEnd
  due    : Name
  expired : Name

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
  ||| The attempt's end by its key, which a commit through a load (it reads nothing back) is answered by
  ||| (`<stem>Ended`, declared where a kind commits through a load).
  ended        : Name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
endPrograms at f k end NoValue = mapOutcome Whole (mintComposed at f.stem f.sigs (EndProgram k end []))
endPrograms at f k end (HasValue o) = tree [] o.tags
  where
    -- the ends after choosing the arms `chosen` (in field order) of the tagged fields before `ts`
    tree : List Name -> List OutputTag -> Outcome EndPrograms
    tree chosen [] = mapOutcome Whole (mintComposed at f.stem f.sigs (EndProgram k end chosen))
    tree chosen (t :: ts) =
      let MkNonEmpty a as = t.arms
          arm = \x => mapOutcome (armTag x,) (tree (chosen ++ [armTag x]) ts) in
      both (arm a) (gatherAll arm as) `andThen` \(y, ys) => Done (ByArm t.field (MkNonEmpty y ys))

failEnd : JsonPath -> FlowNames -> (f : Flow) -> KindIx f.sigs -> LoweredFailure x -> Outcome FailEnd
failEnd _ ns _ _ NoErrorEnd = Done (Bare (ns.program PFail))
failEnd at _ f k (ErrorEnd v) = mapOutcome Typed (endPrograms at f k Fails v)

||| The manifest of a lowered flow: every kind's ends over its lowered outputs and failures, and its fixed programs.
export
manifestOf : JsonPath -> FlowNames -> (f : Flow) -> FlowOutputs f.sigs -> List (DeclKind, Name) -> Outcome FlowManifest
manifestOf at ns f outputs declared =
  both (gatherAll kindOf (kinds f.sigs)) (gatherAll scheduleOf (scheduled (rootsIndexed f.sigs)))
  `andThen` \(ks, schedules) =>
  Done (MkFlowManifest f.stem f.writer (ns.program PClaim) (ns.program PSpend) (ns.program PRequeue)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
          (ns.program PLapse) (ns.program PAdmit) (ns.program PFinish) schedules ks declared [] [])
=======
          (ns.program PLapse) (ns.program PAdmit) (ns.program PFinish) (ns.relation REnded) schedules ks declared [] [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    scheduled : List (Fin (S f.sigs.nExtraRoots), RootKind) -> List (Fin (S f.sigs.nExtraRoots), Name, Schedule)
    scheduled [] = []
    scheduled ((i, r) :: rs) = case r.entry of
      Scheduled s _ => (i, r.name, s) :: scheduled rs
      Commanded _ => scheduled rs
    scheduleOf : (Fin (S f.sigs.nExtraRoots), Name, Schedule) -> Outcome ScheduleManifest
    scheduleOf (i, r, s) = mapOutcome (\p => MkScheduleManifest r p s.cron s.members) (mintComposed at f.stem f.sigs (RequestProgram i))
    kindOf : KindIx f.sigs -> Outcome KindManifest
    kindOf k = both (endPrograms at f k Commits (outputAt outputs k))
                    (both (failEnd at ns f k (failureAt outputs k)) (both (mintComposed at f.stem f.sigs (DueQuery k)) (mintComposed at f.stem f.sigs (ExpiredQuery k))))
      `andThen` \(d, (e, (due, expired))) => Done (MkKindManifest (kindName f.sigs k) d e due expired)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A manifest as text, one line a program it names (what den's test holds as a golden).
export
manifestLines : FlowManifest -> List String
manifestLines m =
  [ "flow " ++ m.flow.text ++ " writer " ++ m.writer.text
  , "  claim " ++ m.claim.text, "  spend " ++ m.spend.text, "  requeue " ++ m.requeue.text, "  lapse " ++ m.lapse.text
  , "  admit " ++ m.admit.text, "  finishGroups " ++ m.finishGroups.text ]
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
    -- each program with the arms it is chosen by, `fld.Tag` each, after `way`
    endLines : String -> EndPrograms -> List String
    armLines : String -> Name -> List (Name, EndPrograms) -> List String
    endLines way (Whole p) = ["    " ++ way ++ " " ++ p.text]
    endLines way (ByArm fld (MkNonEmpty (t, p) rest)) = endLines (way ++ " " ++ fld.text ++ "." ++ t.text) p ++ armLines way fld rest
    armLines _ _ [] = []
    armLines way fld ((t, p) :: rest) = endLines (way ++ " " ++ fld.text ++ "." ++ t.text) p ++ armLines way fld rest
    endingsLine : EndingsReads -> String
    endingsLine e = "  endings " ++ e.finish.text ++ " " ++ e.child.text ++ (case e.key of { ByFinishTask => " by task "; ByRoot => " by root " })
      ++ e.endings.text ++ (case e.outputs of
        NoOutputs => ""
        OutputsRead o => " outputs " ++ o.text)
      ++ concatMap (\a => " arm " ++ a.field.text ++ "." ++ a.tag.text ++ " " ++ a.read.text) e.arms
      ++ concatMap (\q => " sequence " ++ q.field.text ++ " " ++ q.read.text) e.sequences
    kindLines : KindManifest -> List String
    kindLines k = ("  kind " ++ k.kind.text) :: ("    due " ++ k.due.text) :: ("    expired " ++ k.expired.text) :: endLines "done" k.done ++ case k.failed of
      Bare p => ["    failed bare " ++ p.text]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A manifest as lines, one a program it names (what den's test holds as a golden, each line rendered by renderDoc):
||| every name as it stands, every cron mask in decimal.
export
manifestLines : FlowManifest -> List Doc
manifestLines m =
  [ "flow " <+> nm m.flow <+> " writer " <+> nm m.writer
  , "  claim " <+> nm m.claim, "  spend " <+> nm m.spend, "  requeue " <+> nm m.requeue, "  lapse " <+> nm m.lapse
  , "  admit " <+> nm m.admit, "  finishGroups " <+> nm m.finishGroups ]
  ++ map scheduleLine m.schedules
  ++ concatMap kindLines m.kinds
  ++ map endingsLine m.endings
  ++ map standingLine m.standings
  where
    nm : Name -> Doc
    nm n = EngineText n.text
    mask : CronField v -> Doc
    mask c = Numeral (cast c.mask)
    scheduleLine : ScheduleManifest -> Doc
    scheduleLine s = "  schedule " <+> nm s.root <+> " " <+> nm s.request <+> " cron " <+> mask s.cron.minute <+> " " <+> mask s.cron.hour
      <+> " " <+> mask s.cron.dayOfMonth <+> " " <+> mask s.cron.month <+> " " <+> mask s.cron.dayOfWeek
      <+> " members " <+> joinDocs "," (map nm (neToList s.members))
    standingLine : StandingReads -> Doc
    standingLine s = "  standing " <+> nm s.root <+> " " <+> nm s.standing <+> " roots " <+> nm s.roots
    -- each program with the arms it is chosen by, `fld.Tag` each, after `way`
    endLines : Doc -> EndPrograms -> List Doc
    armLines : Doc -> Name -> List (Name, EndPrograms) -> List Doc
    endLines way (Whole p) = ["    " <+> way <+> " " <+> nm p]
    endLines way (ByArm fld (MkNonEmpty (t, p) rest)) = endLines (way <+> " " <+> nm fld <+> "." <+> nm t) p ++ armLines way fld rest
    armLines _ _ [] = []
    armLines way fld ((t, p) :: rest) = endLines (way <+> " " <+> nm fld <+> "." <+> nm t) p ++ armLines way fld rest
    endingsLine : EndingsReads -> Doc
    endingsLine e = "  endings " <+> nm e.finish <+> " " <+> nm e.child <+> (case e.key of { ByFinishTask => " by task "; ByRoot => " by root " })
      <+> nm e.endings <+> (case e.outputs of
        NoOutputs => Blank
        OutputsRead o => " outputs " <+> nm o)
      <+> concatMap (\a => " arm " <+> nm a.field <+> "." <+> nm a.tag <+> " " <+> nm a.read) e.arms
      <+> concatMap (\q => " sequence " <+> nm q.field <+> " " <+> nm q.read) e.sequences
    kindLines : KindManifest -> List Doc
    kindLines k = ("  kind " <+> nm k.kind) :: ("    due " <+> nm k.due) :: ("    expired " <+> nm k.expired) :: endLines "done" k.done ++ case k.failed of
      Bare p => ["    failed bare " <+> nm p]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Typed e => endLines "failed" e
