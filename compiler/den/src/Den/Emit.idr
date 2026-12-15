||| Den.Emit: each flow's manifest as a value of its generated module, what packages/run's den runtime binds: one
||| frozen object named by the flow's export, holding every program its runtime calls by the program's own export (its
||| claim, spend, requeue, lapse, admit and finishGroups; per kind its done end and its failed end, an end with an arm
||| per tag holding one program an arm), typed by each program's own type, so the manifest names no program its module
||| does not export and spells no program name of its own.
module Den.Emit

import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Den.Lower.Manifest
import Den.Flow

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)

||| A value and its type.
Typed : Type
Typed = (TsExpr, TsType)

record' : List (PropKey, Typed) -> Typed
record' ms = (frozen (EObject (map (\(k, (e, _)) => (k, e)) ms)), TRecord (map (\(k, (_, t)) => MkTsField k t) ms))

||| The tag of an end's record, which den's runtime reads (packages/run den.ts): one end program, an end by arms, a
||| bare failure or a failure with a value.
data EndTag = TagWhole | TagByArm | TagBare | TagTyped

||| The tag member's value and its literal type.
tagOf : EndTag -> Typed
tagOf TagWhole = (EString "Whole", TLitString "Whole")
tagOf TagByArm = (EString "ByArm", TLitString "ByArm")
tagOf TagBare  = (EString "Bare", TLitString "Bare")
tagOf TagTyped = (EString "Typed", TLitString "Typed")

tagged : EndTag -> List (PropKey, Typed) -> Typed
tagged tag ms = record' (("tag", tagOf tag) :: ms)

||| The module's program named `n`; a program the module does not hold is an ICE.
servedIn : List (Served ev) -> Name -> Outcome (Served ev)
servedIn ps n = case findFirst (\s => programName s.spec == n.text) ps of
  Found s => Done s
  Missing => ice (Missed (LookupMember MProgram WholeInstallation))

||| A served program's export and its type.
typedOf : Served ev -> Outcome Typed
typedOf s = mapOutcome (\t => (EName t, programType s.spec s.logins)) (exportedName (exportName s.spec))

||| The module's program named `n`: its export and its type.
programIn : List (Served ev) -> Name -> Outcome Typed
programIn ps n = servedIn ps n `andThen` typedOf

||| The members an end program takes from its attempt (packages/run den.ts AttemptKeys); every other member is the
||| ending's output.
attemptKeys : List PropKey
attemptKeys = ["root", "task", "attempt", "holder"]

||| An end program's input from its attempt's keys `k` and the ending's output `o` (`R.EndInput<I>`): each member
||| written out from the one that holds it, so the module's own types check it, and no runtime merges records.
inputOf : Served ev -> Typed
inputOf s =
  let k = tsNameLit "k"
      o = tsNameLit "o"
      from = \m => if elem (memberName m) attemptKeys then k else o in
  ( EArrow [k, o] (EObject (map (\m => (memberName m, EProp (EName (from m)) (memberName m))) (input s.spec)))
  , TRun TyEndInput [TRef (inputTypeName s.spec) []] )

-- A kind's ends one way: its program, or by the arm of its first tagged field, each arm's ends on (`arms`, keyed by tag).
endOf : List (Served ev) -> EndPrograms -> Outcome Typed
armsOf : List (Served ev) -> List (Name, EndPrograms) -> Outcome (List (PropKey, Typed))
endOf ps (Whole p) = servedIn ps p `andThen` \s => mapOutcome (\x => tagged TagWhole [("program", x), ("input", inputOf s)]) (typedOf s)
endOf ps (ByArm fld (MkNonEmpty (t, p) rest)) =
  both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) =>
  Done (tagged TagByArm [("field", (EString fld.text, TLitString fld.text)), ("arms", record' ((propKey t.text, x) :: xs))])
armsOf _ [] = Done []
armsOf ps ((t, p) :: rest) = both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) => Done ((propKey t.text, x) :: xs)

failOf : List (Served ev) -> FailEnd -> Outcome Typed
failOf ps (Bare p) = mapOutcome (\x => tagged TagBare [("program", x)]) (programIn ps p)
failOf ps (Typed e) = mapOutcome (\x => tagged TagTyped [("end", x)]) (endOf ps e)

kindOf : List (Served ev) -> KindManifest -> Outcome (PropKey, Typed)
kindOf ps k = both (both (programIn ps k.due) (programIn ps k.expired)) (both (endOf ps k.done) (failOf ps k.failed))
  `andThen` \((q, x), (d, f)) => Done (propKey k.kind.text, record' [("due", q), ("expired", x), ("done", d), ("failed", f)])

||| A cron field's mask, its bit `v` the value `v` (a bigint: a minute's mask passes 2^53).
maskOf : CronField valid -> Typed
maskOf f = (EBigint (cast f.mask), TBigint)

||| A scheduled root: its name, its request program, its cron's masks and its members.
scheduleOf : List (Served ev) -> ScheduleManifest -> Outcome Typed
scheduleOf ps s = mapOutcome (\req => record'
    [ ("root", (EString s.root.text, TString)), ("request", req)
    , ("cron", record' [ ("minute", maskOf s.cron.minute), ("hour", maskOf s.cron.hour)
                       , ("dayOfMonth", maskOf s.cron.dayOfMonth), ("month", maskOf s.cron.month)
                       , ("dayOfWeek", maskOf s.cron.dayOfWeek) ])
    , ("members", (frozen (EArray (map (EString . (.text)) (neToList s.members))), TArray TString)) ])
  (programIn ps s.request)

||| How a kind fails, as the runtime's binder of it names it: `R.den.kind` (with no value) or `R.den.kindTyped`.
binderOf : FailEnd -> TsExpr -> TsExpr
binderOf (Bare _) e = ERun DenKind [e]
binderOf (Typed _) e = ERun DenKindTyped [e]

||| A flow's two exports, over its module's programs: its manifest (`<flow>$Manifest`, every program by its export)
||| and the flow bound to den's runtime under the flow's own export name (`R.den.flow`, each kind bound by its own
||| binder where the module's types state it), typed `R.FlowOf` its manifest.
export
manifestDecl : List (Served ev) -> (exported : Name) -> FlowManifest -> Outcome (List TsDecl)
manifestDecl ps exported m =
  both (gatherAll (\(k, n) => mapOutcome (k,) (programIn ps n)) fixed) (both (gatherAll (kindOf ps) m.kinds) (gatherAll (scheduleOf ps) m.schedules))
  `andThen` \(fs, (ks, ss)) => let (e, t) = record' (fs ++ [("kinds", record' ks), ("schedules", (frozen (EArray (map fst ss)), TTuple (map snd ss)))]) in
  both (exportedName (exported.text ++ "$Manifest")) (exportedName exported.text) `andThen` \(mn, fn) =>
  let kinds = map (\k => (propKey k.kind.text, binderOf k.failed (EProp (EProp (EName mn) "kinds") (propKey k.kind.text)))) m.kinds in
  Done [ DConst mn t e
       , DConst fn (TRun TyFlowOf [t]) (frozen (ERun DenFlow [EName mn, EObject kinds])) ]
  where
    fixed : List (PropKey, Name)
    fixed = [ ("claim", m.claim), ("spend", m.spend), ("requeue", m.requeue), ("lapse", m.lapse), ("admit", m.admit)
            , ("finishGroups", m.finishGroups) ]
