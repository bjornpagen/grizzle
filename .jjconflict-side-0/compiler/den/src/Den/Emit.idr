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

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A name the checker admitted, as a TypeScript name; one that is no identifier is an ICE (never mangled).
nameOf : String -> Outcome TsName
nameOf s = case tsName s of
  ValidTsName n => Done n
  InvalidTsName => ice (Unadmitted (AdmittedTsName WholeInstallation))

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
||| A value and its type.
Typed : Type
Typed = (TsExpr, TsType)

record' : List (PropKey, Typed) -> Typed
record' ms = (frozen (EObject (map (\(k, (e, _)) => (k, e)) ms)), TRecord (map (\(k, (_, t)) => MkTsField k t) ms))

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
tagged : String -> List (PropKey, Typed) -> Typed
tagged tag ms = record' (("tag", (EString tag, TLitString tag)) :: ms)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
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
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

||| The module's program named `n`: its export and its type; a program the module does not hold is an ICE.
programIn : List (Served ev) -> Name -> Outcome Typed
programIn ps n = case findFirst (\s => programName s.spec == n.text) ps of
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Found s => mapOutcome (\t => (EName t, programType s.spec s.logins)) (nameOf (exportName s.spec))
=======
  Found s => mapOutcome (\t => (EName t, programType s.spec s.logins)) (exportedName (exportName s.spec))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Found s => mapOutcome (\t => (EName t, programType s.spec s.logins)) (exportedName (exportName s.spec))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  Missing => ice (Missed (LookupMember MProgram WholeInstallation))

-- A kind's ends one way: its program, or by the arm of its first tagged field, each arm's ends on (`arms`, keyed by tag).
endOf : List (Served ev) -> EndPrograms -> Outcome Typed
armsOf : List (Served ev) -> List (Name, EndPrograms) -> Outcome (List (PropKey, Typed))
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
endOf ps (Whole p) = mapOutcome (\x => tagged "Whole" [("program", x)]) (programIn ps p)
endOf ps (ByArm fld (MkNonEmpty (t, p) rest)) =
  both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) =>
  Done (tagged "ByArm" [("field", (EString fld.text, TLitString fld.text)), ("arms", record' ((propKey t.text, x) :: xs))])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
endOf ps (Whole p) = mapOutcome (\x => tagged TagWhole [("program", x)]) (programIn ps p)
endOf ps (ByArm fld (MkNonEmpty (t, p) rest)) =
  both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) =>
  Done (tagged TagByArm [("field", (EString fld.text, TLitString fld.text)), ("arms", record' ((propKey t.text, x) :: xs))])
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
armsOf _ [] = Done []
armsOf ps ((t, p) :: rest) = both (endOf ps p) (armsOf ps rest) `andThen` \(x, xs) => Done ((propKey t.text, x) :: xs)

failOf : List (Served ev) -> FailEnd -> Outcome Typed
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
failOf ps (Bare p) = mapOutcome (\x => tagged "Bare" [("program", x)]) (programIn ps p)
failOf ps (Typed e) = mapOutcome (\x => tagged "Typed" [("end", x)]) (endOf ps e)
=======
failOf ps (Bare p) = mapOutcome (\x => tagged TagBare [("program", x)]) (programIn ps p)
failOf ps (Typed e) = mapOutcome (\x => tagged TagTyped [("end", x)]) (endOf ps e)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
failOf ps (Bare p) = mapOutcome (\x => tagged TagBare [("program", x)]) (programIn ps p)
failOf ps (Typed e) = mapOutcome (\x => tagged TagTyped [("end", x)]) (endOf ps e)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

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

||| The manifest of a flow, exported as `exported` (the flow's own export name), over its module's programs.
export
manifestDecl : List (Served ev) -> (exported : Name) -> FlowManifest -> Outcome TsDecl
manifestDecl ps exported m =
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  both (gatherAll (\(k, n) => mapOutcome (propKey k,) (programIn ps n)) fixed) (both (gatherAll (kindOf ps) m.kinds) (gatherAll (scheduleOf ps) m.schedules))
  `andThen` \(fs, (ks, ss)) => let (e, t) = record' (fs ++ [("kinds", record' ks), ("schedules", (frozen (EArray (map fst ss)), TTuple (map snd ss)))]) in
  mapOutcome (\n => DConst n t e) (nameOf exported.text)
  where
    fixed : List (String, Name)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  both (gatherAll (\(k, n) => mapOutcome (k,) (programIn ps n)) fixed) (both (gatherAll (kindOf ps) m.kinds) (gatherAll (scheduleOf ps) m.schedules))
  `andThen` \(fs, (ks, ss)) => let (e, t) = record' (fs ++ [("kinds", record' ks), ("schedules", (frozen (EArray (map fst ss)), TTuple (map snd ss)))]) in
  mapOutcome (\n => DConst n t e) (exportedName exported.text)
  where
    fixed : List (PropKey, Name)
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
    fixed = [ ("claim", m.claim), ("spend", m.spend), ("requeue", m.requeue), ("lapse", m.lapse), ("admit", m.admit)
            , ("finishGroups", m.finishGroups) ]
