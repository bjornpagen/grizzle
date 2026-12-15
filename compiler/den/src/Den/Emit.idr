||| Den.Emit: each flow's manifest as a value of its generated module, what packages/run's den runtime binds: one
||| frozen object named by the flow's export, holding every program its runtime calls by the program's own export (its
||| claim, spend, requeue, lapse, admit and finishGroups; per kind its done end and its failed end, an end with an arm
||| per tag holding one program an arm), typed by each program's own type, so the manifest names no program its module
||| does not export and spells no program name of its own.
module Den.Emit

import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Den.Lower.Manifest
import Den.Flow

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)

||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
nameOf : String -> Outcome TsName
nameOf s = case tsName s of
  ValidTsName n => Done n
  InvalidTsName => ice (Unadmitted (AdmittedTsName WholeInstallation))

||| A value and its type.
Typed : Type
Typed = (TsExpr, TsType)

record' : List (PropKey, Typed) -> Typed
record' ms = (frozen (EObject (map (\(k, (e, _)) => (k, e)) ms)), TRecord (map (\(k, (_, t)) => MkTsField k t) ms))

tagged : String -> List (PropKey, Typed) -> Typed
tagged tag ms = record' (("tag", (EString tag, TLitString tag)) :: ms)

||| The module's program named `n`: its export and its type; a program the module does not hold is an ICE.
programIn : List (ProgramSpec ev) -> Name -> Outcome Typed
programIn ps n = case findFirst (\s => programName s == n.text) ps of
  Found s => mapOutcome (\t => (EName t, programType s)) (nameOf (exportName s))
  Missing => ice (Missed (LookupMember MProgram WholeInstallation))

-- A kind's ends one way: its program, or by the arm of its first tagged field, each arm's ends on (`arms`, keyed by tag).
endOf : List (ProgramSpec ev) -> EndPrograms -> Outcome Typed
armsOf : List (ProgramSpec ev) -> List (Name, EndPrograms) -> Outcome (List (PropKey, Typed))
endOf ps (Whole p) = mapOutcome (\x => tagged "Whole" [("program", x)]) (programIn ps p)
endOf ps (ByArm fld (MkNonEmpty (t, p) rest)) =
  both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) =>
  Done (tagged "ByArm" [("field", (EString fld.text, TLitString fld.text)), ("arms", record' ((propKey t.text, x) :: xs))])
armsOf _ [] = Done []
armsOf ps ((t, p) :: rest) = both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) => Done ((propKey t.text, x) :: xs)

failOf : List (ProgramSpec ev) -> FailEnd -> Outcome Typed
failOf ps (Bare p) = mapOutcome (\x => tagged "Bare" [("program", x)]) (programIn ps p)
failOf ps (Typed e) = mapOutcome (\x => tagged "Typed" [("end", x)]) (endOf ps e)

kindOf : List (ProgramSpec ev) -> KindManifest -> Outcome (PropKey, Typed)
kindOf ps k = both (both (programIn ps k.due) (programIn ps k.expired)) (both (endOf ps k.done) (failOf ps k.failed))
  `andThen` \((q, x), (d, f)) => Done (propKey k.kind.text, record' [("due", q), ("expired", x), ("done", d), ("failed", f)])

||| A cron field's mask, its bit `v` the value `v` (a bigint: a minute's mask passes 2^53).
maskOf : CronField valid -> Typed
maskOf f = (EBigint (cast f.mask), TBigint)

||| A scheduled root: its name, its request program, its cron's masks and its members.
scheduleOf : List (ProgramSpec ev) -> ScheduleManifest -> Outcome Typed
scheduleOf ps s = mapOutcome (\req => record'
    [ ("root", (EString s.root.text, TString)), ("request", req)
    , ("cron", record' [ ("minute", maskOf s.cron.minute), ("hour", maskOf s.cron.hour)
                       , ("dayOfMonth", maskOf s.cron.dayOfMonth), ("month", maskOf s.cron.month)
                       , ("dayOfWeek", maskOf s.cron.dayOfWeek) ])
    , ("members", (frozen (EArray (map (EString . (.text)) (neToList s.members))), TArray TString)) ])
  (programIn ps s.request)

||| The manifest of a flow, exported as `exported` (the flow's own export name), over its module's programs.
export
manifestDecl : List (ProgramSpec ev) -> (exported : Name) -> FlowManifest -> Outcome TsDecl
manifestDecl ps exported m =
  both (gatherAll (\(k, n) => mapOutcome (propKey k,) (programIn ps n)) fixed) (both (gatherAll (kindOf ps) m.kinds) (gatherAll (scheduleOf ps) m.schedules))
  `andThen` \(fs, (ks, ss)) => let (e, t) = record' (fs ++ [("kinds", record' ks), ("schedules", (frozen (EArray (map fst ss)), TTuple (map snd ss)))]) in
  mapOutcome (\n => DConst n t e) (nameOf exported.text)
  where
    fixed : List (String, Name)
    fixed = [ ("claim", m.claim), ("spend", m.spend), ("requeue", m.requeue), ("lapse", m.lapse), ("admit", m.admit)
            , ("finishGroups", m.finishGroups) ]
