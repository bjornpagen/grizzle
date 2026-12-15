<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
||| Den.Emit: each flow's manifest as a value of its generated module, what packages/run's den runtime binds: one
||| frozen object named by the flow's export, holding every program its runtime calls by the program's own export (its
||| claim, spend, requeue, lapse, admit and finishGroups; per kind its done end and its failed end, an end with an arm
||| per tag holding one program an arm), typed by each program's own type, so the manifest names no program its module
||| does not export and spells no program name of its own.
module Den.Emit

import Data.List1
=======
||| Den.Emit: each flow of a generated module bound to packages/run's den runtime. Its manifest (`<flow>$Manifest`)
||| holds every program its runtime calls by the program's own export (its claim, spend, requeue, lapse, admit and
||| finishGroups; per kind its walks and its ends), typed by each program's own type; each end is a function from the
||| attempt's keys and the ending's output to the call of the program the output's tags choose, its output's type an
||| alias the module declares (a union over the end's programs, each arm's record spelt out); the flow itself
||| (`<flow>`, `R.den.flow`) binds each kind where the module states its types.
module Den.Emit

import Data.List1
import Data.Vect
import Data.String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Emit.TsAst
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
import Grizzle.Emit.Runtime
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Den.Lower.Manifest
import Den.Flow

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InEmitJs f)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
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
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A value and its type.
Typed : Type
Typed = (TsExpr, TsType)

record' : List (PropKey, Typed) -> Typed
record' ms = (frozen (EObject (map (\(k, (e, _)) => (k, e)) ms)), TRecord (map (\(k, (_, t)) => MkTsField k t) ms))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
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
=======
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

||| Where an end program's member comes from: the attempt's keys, the fields of the arm a tagged output field chose
||| (den names such a member the field's name and the arm field's, capitalized: `loadedEdges`), or the output itself.
data MemberSource = FromKeys | FromArm Name PropKey | FromOutput

||| An arm field's own name, as the output's arm record holds it, if `m` is a member of `fld`'s arms.
armMember : Name -> PropKey -> Lookup PropKey
armMember fld m =
  let t = keyText m
      f = fld.text
      rest = substr (length f) (length t) t in
  case strUncons rest of
    Just (c, cs) => if Data.String.isPrefixOf f t && isUpper c then Found (propKey (strCons (toLower c) cs)) else Missing
    Nothing => Missing

||| Where member `m` of the program an end's choices `cs` (each tagged field and its tag) select comes from.
sourceOf : List (Name, Name) -> PropKey -> MemberSource
sourceOf cs m =
  if elem m attemptKeys then FromKeys
  else case findFirst (\(f, _) => listed' (armMember f m)) cs of
    Found (f, _) => case armMember f m of { Found a => FromArm f a; Missing => FromOutput }
    Missing => FromOutput
  where
    listed' : Lookup PropKey -> Bool
    listed' (Found _) = True
    listed' Missing = False

||| The output an end's program takes, as a record: its own members, and each tagged field's chosen arm with its tag.
outputOf : List (Name, Name) -> Served ev -> TsType
outputOf cs s =
  let ms = input s.spec
      own = concatMap (\m => case sourceOf cs (memberName m) of { FromOutput => [MkTsField (memberName m) (wireType (memberWire m))]; _ => [] }) ms
      arm = \(f, t) => MkTsField (propKey f.text) (TRecord (MkTsField "tag" (TLitString t.text)
              :: concatMap (\m => case sourceOf cs (memberName m) of
                                    { FromArm g a => if g == f then [MkTsField a (wireType (memberWire m))] else []; _ => [] }) ms)) in
  TRecord (own ++ map arm cs)

||| The call of an end's program with its input, each member written out from the keys `k`, the chosen arm of the
||| output `o`, or the output: `R.den.bind`, or for a load `R.den.bindLoad` with the flow's Ended query (`ended`),
||| which reads the end the load wrote.
callOf : List (Served ev) -> Name -> List (Name, Name) -> Served ev -> Outcome TsExpr
callOf ps ended cs s = exportedName (exportName s.spec) `andThen` \p =>
  let input' = EObject (map member (input s.spec)) in
  case shape s.spec of
    LoadCase _ _ _ => mapOutcome (\(q, _) => ERun DenBindLoad [EName p, input', q]) (programIn ps ended)
    _ => Done (ERun DenBind [EName p, input'])
  where
    member : InputMember -> (PropKey, TsExpr)
    member m = (memberName m, case sourceOf cs (memberName m) of
      FromKeys => EProp (EName (tsNameLit "k")) (memberName m)
      FromArm f a => EProp (EProp (EName (tsNameLit "o")) (propKey f.text)) a
      FromOutput => EProp (EName (tsNameLit "o")) (memberName m))

||| An end's programs, each with the choices that select it, outermost field first.
leavesOf : List (Served ev) -> List (Name, Name) -> EndPrograms -> Outcome (List (List (Name, Name), Served ev))
armLeaves : List (Served ev) -> List (Name, Name) -> Name -> List (Name, EndPrograms) -> Outcome (List (List (Name, Name), Served ev))
leavesOf ps cs (Whole p) = mapOutcome (\s => [(cs, s)]) (servedIn ps p)
leavesOf ps cs (ByArm fld (MkNonEmpty (t, e) rest)) =
  both (leavesOf ps (cs ++ [(fld, t)]) e) (armLeaves ps cs fld rest) `andThen` \(x, xs) => Done (x ++ xs)
armLeaves _ _ _ [] = Done []
armLeaves ps cs fld ((t, e) :: rest) = both (leavesOf ps (cs ++ [(fld, t)]) e) (armLeaves ps cs fld rest) `andThen` \(x, xs) => Done (x ++ xs)

||| An end's dispatch: the call of the program the output's tags choose, each tagged field tested in turn, its last arm
||| taken where the others are not (TypeScript narrows the output's field in each branch).
dispatchOf : List (Served ev) -> Name -> List (Name, Name) -> EndPrograms -> Outcome TsExpr
armsDispatch : List (Served ev) -> Name -> List (Name, Name) -> Name -> Name -> EndPrograms -> List (Name, EndPrograms) -> Outcome TsExpr
dispatchOf ps ended cs (Whole p) = servedIn ps p `andThen` callOf ps ended cs
dispatchOf ps ended cs (ByArm fld (MkNonEmpty (t, e) rest)) = armsDispatch ps ended cs fld t e rest
armsDispatch ps ended cs fld t e [] = dispatchOf ps ended (cs ++ [(fld, t)]) e
armsDispatch ps ended cs fld t e ((t', e') :: rest) =
  both (dispatchOf ps ended (cs ++ [(fld, t)]) e) (armsDispatch ps ended cs fld t' e' rest) `andThen` \(yes, no) =>
  Done (ECond (EEq (EProp (EProp (EName (tsNameLit "o")) (propKey fld.text)) "tag") (EString t.text)) yes no)

||| A kind's end: its output's type, a union over its programs declared as `alias`, and the end itself, typed
||| `R.DenEnd<alias, L, R>` (its programs' logins and roles).
endOf : List (Served ev) -> Name -> TsName -> EndPrograms -> Outcome (TsDecl, Typed)
endOf ps ended alias e =
  both (leavesOf ps [] e) (dispatchOf ps ended [] e) `andThen` \(leaves, body) => case leaves of
    [] => ice (Missed (LookupMember MProgram WholeInstallation))
    ((c, s) :: rest) =>
      let out = TUnion (outputOf c s ::: map (\(c', s') => outputOf c' s') rest)
          reads = \(c', s') => any (\m => case sourceOf c' (memberName m) of { FromKeys => False; _ => True }) (input s'.spec)
          o = if any reads leaves then tsNameLit "o" else tsNameLit "_o" in
      Done ( DTypeAlias alias out
           , ( EArrow [tsNameLit "k", o] body
             , TRun TyDenEnd [TRef alias [], literals (forget s.logins), literals (roleNames s.spec)] ) )

||| A kind's manifest and the aliases of its ends' outputs (`<flow><Kind>$Done`, `<flow><Kind>$Failed`).
kindOf : List (Served ev) -> Name -> Name -> KindManifest -> Outcome (List TsDecl, (PropKey, Typed))
kindOf ps flow ended k =
  both (both (programIn ps k.due) (programIn ps k.expired)) (exportedName (flow.text ++ k.kind.text ++ "$Done")) `andThen` \((q, x), doneAlias) =>
  endOf ps ended doneAlias k.done `andThen` \(doneDecl, d) =>
  let entry = \decls, f => Done (decls, (propKey k.kind.text, record' [("due", q), ("expired", x), ("done", d), ("failed", f)])) in
  case k.failed of
    Bare p => programIn ps p `andThen` \fp => entry [doneDecl] (record' [("tag", (EString "Bare", TLitString "Bare")), ("program", fp)])
    Typed e => exportedName (flow.text ++ k.kind.text ++ "$Failed") `andThen` \failAlias =>
      endOf ps ended failAlias e `andThen` \(failDecl, f) => entry [doneDecl, failDecl] f
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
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
=======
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
  both (gatherAll (\(k, n) => mapOutcome (k,) (programIn ps n)) fixed) (both (gatherAll (kindOf ps exported m.ended) m.kinds) (gatherAll (scheduleOf ps) m.schedules))
  `andThen` \(fs, (dks, ss)) => let (e, t) = record' (fs ++ [("kinds", record' (map snd dks)), ("schedules", (frozen (EArray (map fst ss)), TTuple (map snd ss)))]) in
  both (exportedName (exported.text ++ "$Manifest")) (exportedName exported.text) `andThen` \(mn, fn) =>
  let kinds = map (\k => (propKey k.kind.text, binderOf k.failed (EProp (EProp (EName mn) "kinds") (propKey k.kind.text)))) m.kinds in
  Done (concatMap fst dks ++
       [ DConst mn t e
       , DConst fn (TRun TyFlowOf [t]) (frozen (ERun DenFlow [EName mn, EObject kinds])) ])
  where
    fixed : List (PropKey, Name)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    fixed = [ ("claim", m.claim), ("spend", m.spend), ("requeue", m.requeue), ("lapse", m.lapse), ("admit", m.admit)
            , ("finishGroups", m.finishGroups) ]
