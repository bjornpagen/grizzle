||| Den.Emit: each flow of a generated module bound to packages/run's den runtime. Its manifest (`<flow>$Manifest`)
||| holds every program its runtime calls by the program's own export (its claim, spend, requeue, lapse, admit and
||| finishGroups; per kind its walks and its ends), typed by each program's own type; each end is a function from the
||| attempt's keys and the ending's output to the call of the program the output's tags choose, its output's type an
||| alias the module declares (a union over the end's programs, each arm's record spelt out); the flow itself
||| (`<flow>`, `R.den.flow`) binds each kind where the module states its types.
module Den.Emit

import Data.List
import Data.List1
import Data.Vect
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.UserName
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

||| The module's program named `n`; a program the module does not hold is an ICE.
servedIn : List (Served ev) -> Name -> Outcome (Served ev)
servedIn ps n = case findFirst (\s => programName s.spec == n.text) ps of
  Found s => Done s
  Missing => ice (Missed (LookupMember MProgram WholeInstallation))

||| A served program's export and its type.
typedOf : Served ev -> Outcome Typed
typedOf s = mapOutcome (\t => (EName t, programType s.spec s.logins s.wakes)) (exportedName (exportName s.spec))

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
||| output `o`, or the output: `R.den.bind`, `R.den.bindExpected` when a write has expected conflicts mapped to den's
||| fallback end, or `R.den.bindLoad` for a load with the flow's Ended query (`ended`).
callOf : List (Served ev) -> Name -> List (Name, Name) -> List (Name, Name) -> Served ev -> Outcome TsExpr
callOf ps ended cs conflicts s = exportedName (exportName s.spec) `andThen` \p =>
  case (shape s.spec, conflicts) of
    (LoadCase _ _ _ [] _, []) =>
      let params' = EObject (map member (filter isField (input s.spec)))
          doc' = EObject (map member (filter (not . isField) (input s.spec)))
          noExpected = EArrow [tsNameLit "a"] (EName (tsNameLit "a")) in
      mapOutcome (\(q, _) => ERun DenBindLoad [EName p, params', doc', q, noExpected]) (programIn ps ended)
    (LoadCase _ _ _ expected@(_ :: _) _, c0 :: cs') =>
      if covers expected (c0 :: cs')
        then let params' = EObject (map member (filter isField (input s.spec)))
                 doc' = EObject (map member (filter (not . isField) (input s.spec))) in
             both (programIn ps ended) (onExpectedExpr c0 cs')
               `andThen` \((q, _), handler) => Done (ERun DenBindLoad [EName p, params', doc', q, handler])
        else ice (Unproduced ShapeDeclarationRefusal WholeInstallation)
    (LoadCase _ _ _ _ _, _) => ice (Unproduced ShapeDeclarationRefusal WholeInstallation)
    (WriteCase _ _ _ [] PlainCommit _, []) => Done (ERun DenBind [EName p, EObject (map member (input s.spec))])
    (WriteCase _ _ _ [] (ArmedCommit _) _, []) =>
      let noExpected = EArrow [tsNameLit "a"] (EName (tsNameLit "a")) in
      Done (ERun DenBindExpected [EName p, EObject (map member (input s.spec)), noExpected])
    (WriteCase _ _ _ expected@(_ :: _) _ _, c0 :: cs') =>
      if covers expected (c0 :: cs')
        then mapOutcome (\handler => ERun DenBindExpected [EName p, EObject (map member (input s.spec)), handler])
                        (onExpectedExpr c0 cs')
        else ice (Unproduced ShapeDeclarationRefusal WholeInstallation)
    (WriteCase _ _ _ _ _ _, _) => ice (Unproduced ShapeDeclarationRefusal WholeInstallation)
    (_, []) => Done (ERun DenBind [EName p, EObject (map member (input s.spec))])
    (_, _ :: _) => ice (Unproduced ShapeDeclarationRefusal WholeInstallation)
  where
    isField : InputMember -> Bool
    isField (FieldInput _ _) = True
    isField (RowsInput _ _) = False
    member : InputMember -> (PropKey, TsExpr)
    member m = (memberName m, case sourceOf cs (memberName m) of
      FromKeys => EProp (EName (tsNameLit "k")) (memberName m)
      FromArm f a => EProp (EProp (EName (tsNameLit "o")) (propKey f.text)) a
      FromOutput => EProp (EName (tsNameLit "o")) (memberName m))
    covers : List ExpectedArmSpec -> List (Name, Name) -> Bool
    covers exps mps =
      all (\e => any (\(a, _) => a.text == identNameText e.arm) mps) exps
      && all (\(a, _) => any (\e => identNameText e.arm == a.text) exps) mps
    fallbackCall : Name -> Outcome TsExpr
    fallbackCall fbName = servedIn ps fbName `andThen` \fb =>
      mapOutcome (\fp => ERun DenBind [EName fp, EObject (map member (input fb.spec))]) (exportedName (exportName fb.spec))
    dispatchExpected : (Name, Name) -> List (Name, Name) -> Outcome TsExpr
    dispatchExpected (_, fb) [] = fallbackCall fb
    dispatchExpected (arm, fb) (next :: rest) =
      both (fallbackCall fb) (dispatchExpected next rest) `andThen` \(yes, no) =>
      Done (ECond (EEq (EProp (EName (tsNameLit "a")) "tag") (EString arm.text)) yes no)
    onExpectedExpr : (Name, Name) -> List (Name, Name) -> Outcome TsExpr
    onExpectedExpr (_, fb) [] = mapOutcome (EArrow [tsNameLit "_a"]) (fallbackCall fb)
    onExpectedExpr c0 (c1 :: rest) = mapOutcome (EArrow [tsNameLit "a"]) (dispatchExpected c0 (c1 :: rest))

||| An end's programs, each with the choices that select it, outermost field first.
leavesOf : List (Served ev) -> List (Name, Name) -> EndPrograms -> Outcome (List (List (Name, Name), Served ev))
armLeaves : List (Served ev) -> List (Name, Name) -> Name -> List (Name, EndPrograms) -> Outcome (List (List (Name, Name), Served ev))
leavesOf ps cs (Whole p _) = mapOutcome (\s => [(cs, s)]) (servedIn ps p)
leavesOf ps cs (ByArm fld (MkNonEmpty (t, e) rest)) =
  both (leavesOf ps (cs ++ [(fld, t)]) e) (armLeaves ps cs fld rest) `andThen` \(x, xs) => Done (x ++ xs)
armLeaves _ _ _ [] = Done []
armLeaves ps cs fld ((t, e) :: rest) = both (leavesOf ps (cs ++ [(fld, t)]) e) (armLeaves ps cs fld rest) `andThen` \(x, xs) => Done (x ++ xs)

||| An end's dispatch: the call of the program the output's tags choose, each tagged field tested in turn, its last arm
||| taken where the others are not (TypeScript narrows the output's field in each branch).
dispatchOf : List (Served ev) -> Name -> List (Name, Name) -> EndPrograms -> Outcome TsExpr
armsDispatch : List (Served ev) -> Name -> List (Name, Name) -> Name -> Name -> EndPrograms -> List (Name, EndPrograms) -> Outcome TsExpr
dispatchOf ps ended cs (Whole p conflicts) = servedIn ps p `andThen` callOf ps ended cs conflicts
dispatchOf ps ended cs (ByArm fld (MkNonEmpty (t, e) rest)) = armsDispatch ps ended cs fld t e rest
armsDispatch ps ended cs fld t e [] = dispatchOf ps ended (cs ++ [(fld, t)]) e
armsDispatch ps ended cs fld t e ((t', e') :: rest) =
  both (dispatchOf ps ended (cs ++ [(fld, t)]) e) (armsDispatch ps ended cs fld t' e' rest) `andThen` \(yes, no) =>
  Done (ECond (EEq (EProp (EProp (EName (tsNameLit "o")) (propKey fld.text)) "tag") (EString t.text)) yes no)

||| Every served program an end can call (each leaf and each expected-conflict fallback).
endServed : List (Served ev) -> EndPrograms -> Outcome (List (Served ev))
armServed : List (Served ev) -> List (Name, EndPrograms) -> Outcome (List (Served ev))
endServed ps (Whole p conflicts) =
  both (servedIn ps p) (gatherAll (\(_, fb) => servedIn ps fb) conflicts) `andThen` \(s, fbs) => Done (s :: fbs)
endServed ps (ByArm _ (MkNonEmpty (_, e) rest)) =
  both (endServed ps e) (armServed ps rest) `andThen` \(x, xs) => Done (x ++ xs)
armServed _ [] = Done []
armServed ps ((_, e) :: rest) =
  both (endServed ps e) (armServed ps rest) `andThen` \(x, xs) => Done (x ++ xs)

||| A kind's end: its output's type, a union over its programs declared as `alias`, and the end itself, typed
||| `R.DenEnd<alias, L, R, W>` (its programs' logins, roles, and woken flows).
endOf : List (Served ev) -> Name -> TsName -> EndPrograms -> Outcome (TsDecl, Typed)
endOf ps ended alias e =
  both (both (leavesOf ps [] e) (endServed ps e)) (dispatchOf ps ended [] e) `andThen` \((leaves, called), body) => case leaves of
    [] => ice (Missed (LookupMember MProgram WholeInstallation))
    ((c, s) :: rest) =>
      let out = TUnion (outputOf c s ::: map (\(c', s') => outputOf c' s') rest)
          reads = \(c', s') => any (\m => case sourceOf c' (memberName m) of { FromKeys => False; _ => True }) (input s'.spec)
          o = if not (isNil rest) || any reads leaves then tsNameLit "o" else tsNameLit "_o"
          wakes = sortBy (\a, b => compare a.text b.text) (nub (concatMap (.wakes) called)) in
      Done ( DTypeAlias alias out
           , ( EArrow [tsNameLit "k", o] body
             , TRun TyDenEnd [ TRef alias []
                             , literals (forget s.logins)
                             , literals (map (.userNameText) (roleNames s.spec))
                             , TTuple (map (\n => TLitString n.text) wakes) ] ) )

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
  both (gatherAll (\(k, n) => mapOutcome (k,) (programIn ps n)) fixed) (both (gatherAll (kindOf ps exported m.ended) m.kinds) (gatherAll (scheduleOf ps) m.schedules))
  `andThen` \(fs, (dks, ss)) => let (e, t) = record' (fs ++ [("kinds", record' (map snd dks)), ("schedules", (frozen (EArray (map fst ss)), TTuple (map snd ss)))]) in
  both (exportedName (exported.text ++ "$Manifest")) (exportedName exported.text) `andThen` \(mn, fn) =>
  let kinds = map (\k => (propKey k.kind.text, binderOf k.failed (EProp (EProp (EName mn) "kinds") (propKey k.kind.text)))) m.kinds in
  Done (concatMap fst dks ++
       [ DConst mn t e
       , DConst fn (TRun TyFlowOf [t]) (frozen (ERun DenFlow [EName mn, EObject kinds])) ])
  where
    fixed : List (PropKey, Name)
    fixed = [ ("claim", m.claim), ("spend", m.spend), ("requeue", m.requeue), ("lapse", m.lapse), ("admit", m.admit)
            , ("finishGroups", m.finishGroups) ]
