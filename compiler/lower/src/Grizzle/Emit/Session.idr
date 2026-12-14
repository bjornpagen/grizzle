||| The per-login session, printed as specialized TypeScript into `<login>.login.g.js` against the frozen host interface
||| (compiler/lower/test/golden/host/transport.g.d.ts): the session's services (Deadline, QueryDb, CopyDb) and state, the
||| handshake (learned once per session, single-flight), the binding's lease (single-flight first lease, its settling
||| uninterruptible, waiters held to their own deadlines, one background renewal at a time, a GZ801 refusing for good),
||| and the transactions: txRead and txWrite (BEGIN [READ ONLY], the login's prologue, the statement, COMMIT, in one
||| pipeline; the deadline's remainder the prologue's timeouts; past it a Direct reach cancels and the login's SLA is the
||| grace; the lease destroyed on every outcome not answered), and txLoad (each message awaited on a COPY lease, the lease
||| given back before any failure is classified). Every login constant (each fixed statement's name and text, the
||| contract, the fingerprint, the SLA, the lease's lifetime) is printed inline: no function takes a login, a program or
||| a refusal table. The failures are classified by Grizzle.Emit.Errors' printed functions (readFailed, leaseFailed,
||| diagnosisFailed, staleOf, unavailable), which call this module's `diagnose`. Reference semantics: packages/run run.ts
||| (transact, leased, firstFailure, waitAll, factsOf, bound, firstLease, renewal, load).
module Grizzle.Emit.Session

import Data.List
import Data.List1
import Grizzle.Name
import Grizzle.Program
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst

%default total

------------------------------------------------------------------------------------------------------------------------
-- Pieces

nm : String -> TsName
nm = tsIdent

v : String -> TsExpr
v = EName . tsIdent

str : String -> TsExpr
str = EString

int : Integer -> TsExpr
int = EInteger

dot : TsExpr -> String -> TsExpr
dot = EProp

-- `o.m(as)`
method : TsExpr -> String -> List TsExpr -> TsExpr
method o m = ECall (EProp o m)

call : String -> List TsExpr -> TsExpr
call f = ECall (v f)

-- `Effect.m(as)`, `Effect.m`
fx : String -> List TsExpr -> TsExpr
fx = method (EEffect FxEffect)

fxv : String -> TsExpr
fxv = EProp (EEffect FxEffect)

-- `<Module>.m(as)`, `<Module>.m`
on : EffectModule -> String -> List TsExpr -> TsExpr
on m = method (EEffect m)

onv : EffectModule -> String -> TsExpr
onv m = EProp (EEffect m)

lam : List String -> TsExpr -> TsExpr
lam ps = EArrow (map nm ps)

block : List String -> List TsStmt -> TsExpr
block ps = EArrowBlock (map nm ps)

eq : TsExpr -> TsExpr -> TsExpr
eq = EBinary StrictEq

neq : TsExpr -> TsExpr -> TsExpr
neq = EBinary StrictNotEq

orE : TsExpr -> TsExpr -> TsExpr
orE = EBinary Or

andE : TsExpr -> TsExpr -> TsExpr
andE = EBinary And

plus : TsExpr -> TsExpr -> TsExpr
plus = EBinary Plus

tag : String -> TsExpr
tag t = str t

obj : List (String, TsExpr) -> TsExpr
obj = EObject

-- `{ tag: t, … }`
tagged : String -> List (String, TsExpr) -> TsExpr
tagged t fs = EObject (("tag", str t) :: fs)

ret : TsExpr -> TsStmt
ret = SReturn

caseOf : String -> List TsStmt -> TsExpr -> TsCase
caseOf l body e = MkTsCase (l ::: []) body (ExitReturn e)

-- A switch on `e.tag` whose every case returns.
switchTag : TsExpr -> List TsCase -> TsStmt
switchTag e cs = SSwitch (dot e "tag") cs FallsOut

------------------------------------------------------------------------------------------------------------------------
-- Types

ty : String -> TsType
ty s = TRef (nm s) []

tEffect : TsType -> TsType -> TsType -> TsType
tEffect a e r = TEffect FxEffect "Effect" [a, e, r]

union : TsType -> List TsType -> TsType
union t ts = TUnion (t ::: ts)

field : String -> TsType -> TsField
field = MkTsField

param : String -> TsType -> TsParam
param n t = MkTsParam (nm n) t

tDeadline : TsType
tDeadline = ty "Deadline"

tUnavailable : TsType
tUnavailable = ty "Unavailable"

tBindingRefused : TsType
tBindingRefused = ty "BindingRefused"

tCommitUnknown : TsType
tCommitUnknown = ty "CommitUnknown"

-- BindingRefused | Unavailable: what a lease answers.
tLeaseError : TsType
tLeaseError = union tBindingRefused [tUnavailable]

tRan : TsType
tRan = ty "Ran"

tRows : TsType
tRows = TArray (TArray TString)

tParams : TsType
tParams = TArray (union TString [TBytes])

tDeferred : TsType -> TsType
tDeferred e = TEffect FxDeferred "Deferred" [TVoid, e]

tExit : TsType -> TsType
tExit e = TEffect FxExit "Exit" [TVoid, e]

tDuration : TsType
tDuration = TEffect FxDuration "Duration" []

-- `{ readonly answers: ReadonlyArray<PgAnswer> }`: an answered Ran, as the helpers that read one take it.
tAnswers : TsType
tAnswers = TRecord [field "answers" (TArray (ty "PgAnswer"))]

------------------------------------------------------------------------------------------------------------------------
-- What a login fixes

-- A fixed statement as `connection.statement(name, text, params)` on `lease`.
statementOn : String -> Stmt -> List TsExpr -> TsExpr
statementOn lease s ps = method (dot (v lease) "connection") "statement" [str (identText (stmtName s)), str (stmtText s), EArray ps]

millis : Bits32 -> TsExpr
millis n = int (cast n)

------------------------------------------------------------------------------------------------------------------------
-- Declarations

item : List String -> TsDecl -> TsItem
item = MkTsItem

local : String -> List TsParam -> TsType -> List TsStmt -> TsDecl
local n ps r body = DLocal (nm n) (EFunction [] ps r body)

-- `Effect.fail(unavailable(phase, detail))`
failUnavailable : String -> TsExpr -> TsExpr
failUnavailable phase detail = fx "fail" [call "unavailable" [str phase, detail]]

serviceKey : Login -> String -> String
serviceKey l s = "grizzle/" ++ identText (name l) ++ "/" ++ s

tagsAndState : Login -> List TsItem
tagsAndState l =
  [ item ["The moment a call must end by, in monotonic nanoseconds: every wait of a call ends by it."]
      (DService (nm "Deadline") (serviceKey l "Deadline") (TRecord [field "at" TBigint]))
  , item ["A deadline `millis` from now: `Effect.provideServiceEffect(call, Deadline, deadlineIn(millis))`."]
      (DFunction (nm "deadlineIn") [] [param "millis" TNumber] (tEffect (TRecord [field "at" TBigint]) TNever TNever)
        [ret (fx "map" [onv FxClock "monotonicTimeNanos",
            lam ["now"] (obj [("at", plus (v "now") (EBinary Times
               (ECall (EGlobal GBigInt) [method (EGlobal GMath) "max" [int 0, method (EGlobal GMath) "floor" [v "millis"]]])
               (EBigint 1000000)))])])])
  , item ["Who a call runs as: the role, its database role, its claims' JSON."]
      (DTypeAlias (nm "Principal") [] (TRecord [field "role" (ty "Role"), field "dbRole" TString, field "claims" TString]))
  , item ["The server's facts: not learned yet, being learned by one call every other call awaits, or learned."]
      (DTypeAlias (nm "Facts") [] (union (TRecord [field "tag" (TLitString "Unknown")])
        [ TRecord [field "tag" (TLitString "Learning"), field "answer" (tDeferred tUnavailable)]
        , TRecord [field "tag" (TLitString "Known")] ]))
  , item [ "The binding's lease: not held, being taken by one call every other call awaits, held since `grantedAt` (epoch"
         , "milliseconds) with a background renewal running or not, or refused by the installation for good." ]
      (DTypeAlias (nm "Binding") [] (union (TRecord [field "tag" (TLitString "Unbound")])
        [ TRecord [field "tag" (TLitString "Binding"), field "answer" (tDeferred tLeaseError)]
        , TRecord [field "tag" (TLitString "Bound"), field "grantedAt" TNumber, field "renewal" (union (TLitString "idle") [TLitString "running"])]
        , TRecord [field "tag" (TLitString "Refused"), field "error" tBindingRefused] ]))
  , item ["What a session learned and keeps: two cells, written only by this module."]
      (DCells (nm "SessionState") [field "facts" (ty "Facts"), field "binding" (ty "Binding")])
  , item ["A query session: its transport and its state."]
      (DTypeAlias (nm "Session") [] (TRecord [field "transport" (ty "PgTransport"), field "state" (ty "SessionState")]))
  , item ["A load session: its COPY transport and its state."]
      (DTypeAlias (nm "CopySession") [] (TRecord [field "transport" (ty "PgCopyTransport"), field "state" (ty "SessionState")]))
  , item ["A session's state, learned nothing yet: one per pool, or one per Worker isolate."]
      (DFunction (nm "sessionState") [] [] (ty "SessionState")
        [ret (obj [("facts", tagged "Unknown" []), ("binding", tagged "Unbound" [])])])
  , item ["The session of reads, pages and writes."] (DService (nm "QueryDb") (serviceKey l "QueryDb") (ty "Session"))
  , item ["The session of loads, whose COPY needs a client out of pipeline mode."]
      (DService (nm "CopyDb") (serviceKey l "CopyDb") (ty "CopySession"))
  , item ["QueryDb over a transport, with the state its pool or isolate keeps."]
      (DFunction (nm "queryDb") [] [param "transport" (ty "PgTransport"), param "state" (ty "SessionState")]
        (TEffect FxLayer "Layer" [ty "QueryDb"])
        [ret (on FxLayer "succeed" [v "QueryDb", obj [("transport", v "transport"), ("state", v "state")]])])
  , item ["CopyDb over a COPY transport, with the state its pool keeps."]
      (DFunction (nm "copyDb") [] [param "transport" (ty "PgCopyTransport"), param "state" (ty "SessionState")]
        (TEffect FxLayer "Layer" [ty "CopyDb"])
        [ret (on FxLayer "succeed" [v "CopyDb", obj [("transport", v "transport"), ("state", v "state")]])])
  ]

------------------------------------------------------------------------------------------------------------------------
-- Leaf primitives: no login constant

session : TsExpr
session = v "session"

state : TsExpr
state = dot session "state"

transport : TsExpr
transport = dot session "transport"

ran : TsExpr
ran = v "ran"

zero : TsExpr
zero = onv FxDuration "zero"

newError : TsExpr -> TsExpr
newError m = ENew (EGlobal GError) [m]

toText : TsExpr -> TsExpr
toText e = ECall (EGlobal GString) [e]

pSession : TsParam
pSession = param "session" (ty "Session")

pWho : TsParam
pWho = param "who" (ty "Principal")

tLeaseEffect : TsType
tLeaseEffect = tEffect TVoid tLeaseError tDeadline

-- A Ran's three arms.
ranType : TsItem
ranType =
  item [ "How a call's messages ended: every answer, the first failure that decides and its message's index, or"
       , "nothing by the deadline and its grace (owed at the index of the message waited for)." ]
    (DTypeAlias (nm "Ran") [] (union (TRecord [field "tag" (TLitString "Answered"), field "answers" (TArray (ty "PgAnswer"))])
      [ TRecord [field "tag" (TLitString "Failed"), field "failure" (ty "PgFailure"), field "at" TNumber]
      , TRecord [field "tag" (TLitString "Silent"), field "at" TNumber] ]))

-- `x.tag === t`
isTag : TsExpr -> String -> TsExpr
isTag x t = eq (dot x "tag") (str t)

notTag : TsExpr -> String -> TsExpr
notTag x t = neq (dot x "tag") (str t)

primitives : List TsItem
primitives =
  [ ranType
  , item ["No message answered yet."] (local "answeredNone" [] tRan [ret (tagged "Answered" [("answers", EArray [])])])
  , item ["Silence past the deadline, owed at message `at`."]
      (local "silentAt" [param "at" TNumber] tRan [ret (tagged "Silent" [("at", v "at")])])
  , item ["The first failure that is not 25P02 (in failed transaction), else the first; every answer when none failed."]
      (local "firstFailure" [param "outcomes" (TArray (ty "PgOutcome"))] tRan
        [ret (method (v "outcomes") "reduce"
          [ EFunction [] [param "ran" tRan, param "o" (ty "PgOutcome"), param "at" TNumber] tRan
              [ SIf (isTag (v "o") "Answered")
                  [ret (ECond (isTag ran "Answered")
                    (tagged "Answered" [("answers", method (dot ran "answers") "concat" [EArray [dot (v "o") "answer"]])]) ran)] []
              , SIf (isTag ran "Answered") [ret (tagged "Failed" [("failure", dot (v "o") "failure"), ("at", v "at")])] []
              , SIf (andE (andE (andE (isTag ran "Failed") (isTag (dot ran "failure") "Server"))
                        (eq (dot (dot ran "failure") "code") (str "25P02")))
                      (orE (isTag (dot (v "o") "failure") "Lost") (neq (dot (dot (v "o") "failure") "code") (str "25P02"))))
                  [ret (tagged "Failed" [("failure", dot (v "o") "failure"), ("at", v "at")])] []
              , ret ran ]
          , call "answeredNone" [] ])])
  , item ["What remains of the call's deadline: zero once it passed."]
      (DLocal (nm "remaining") (fx "flatMap" [v "Deadline", lam ["d"] (fx "map" [onv FxClock "monotonicTimeNanos",
        lam ["now"] (on FxDuration "nanos" [ECond (EBinary Greater (dot (v "d") "at") (v "now"))
          (EBinary Minus (dot (v "d") "at") (v "now")) (EBigint 0)])])]))
  , item ["Every message's outcome, waited for until the deadline plus `grace`; silent past it, owed at `owed`."]
      (local "waitAll" [param "messages" (TArray (TPromise (ty "PgOutcome"))), param "grace" tDuration, param "owed" TNumber]
        (tEffect tRan TNever tDeadline)
        [ret (fx "flatMap" [v "remaining", lam ["left"] (fx "timeoutOrElse"
          [ fx "map" [fx "promise" [lam [] (method (EGlobal GPromise) "all" [v "messages"])], v "firstFailure"]
          , obj [ ("duration", on FxDuration "sum" [v "left", v "grace"])
                , ("orElse", lam [] (fx "succeed" [call "silentAt" [v "owed"]])) ] ])])])
  , item [ "Runs `use` on a lease taken within the deadline, given back clean only when every message was answered,"
         , "destroyed otherwise (a failure, silence, an interruption)." ]
      (local "leased" [pSession, param "use" (TFunction [param "lease" (ty "PgLease")] (tEffect tRan TNever tDeadline))]
        (tEffect tRan tUnavailable tDeadline) [ret (leasedBody "session")])
  , item ["A load's lease: `leased` on the COPY transport."]
      (local "copyLeased"
        [param "session" (ty "CopySession"), param "use" (TFunction [param "lease" (ty "PgCopyLease")] (tEffect tRan TNever tDeadline))]
        (tEffect tRan tUnavailable tDeadline) [ret (leasedBody "session")])
  , item ["The first row's cells of a fixed statement's answer."]
      (local "firstRow" [param "ran" tAnswers] (TArray TString)
        [ret (method (method (dot ran "answers") "flatMap" [lam ["a"] (dot (v "a") "rows")]) "flatMap"
          [lam ["row", "i"] (ECond (eq (v "i") (int 0)) (v "row") (EArray []))])])
  , item ["The statement's rows: the third answer's (BEGIN, the prologue, the statement, COMMIT)."]
      (local "statementRows" [param "ran" tAnswers] tRows
        [ret (method (dot ran "answers") "flatMap" [lam ["a", "i"] (ECond (eq (v "i") (int 2)) (dot (v "a") "rows") (EArray []))])])
  , item ["The server answered BEGIN or COMMIT with another command: a rollback by construction, a protocol violation (08P01)."]
      (local "protocolViolation" [param "message" TString] tRan
        [ret (tagged "Failed"
          [ ("failure", obj [ ("tag", str "Server"), ("code", str "08P01"), ("constraint", str ""), ("detail", str "")
                            , ("hint", str ""), ("message", v "message"), ("fatal", EBool False) ])
          , ("at", int 0) ])])
  , item [ "A transaction's answers checked: BEGIN answered BEGIN and COMMIT answered COMMIT (the fourth answer: a load"
         , "keeps BEGIN, the prologue, the apply call and COMMIT)." ]
      (local "checked" [param "ran" tRan] tRan
        [ SIf (notTag ran "Answered") [ret ran] []
        , SConst (nm "commands") (method (dot ran "answers") "map" [lam ["a"] (dot (v "a") "command")])
        , SIf (neq (EIndex (v "commands") (int 0)) (str "BEGIN"))
            [ret (call "protocolViolation" [plus (str "BEGIN answered ") (toText (EIndex (v "commands") (int 0)))])] []
        , SIf (neq (EIndex (v "commands") (int 3)) (str "COMMIT"))
            [ret (call "protocolViolation" [plus (str "COMMIT answered ") (toText (EIndex (v "commands") (int 3)))])] []
        , ret ran ])
  ]
  where
    leasedBody : String -> TsExpr
    leasedBody s =
      fx "acquireUseRelease"
        [ fx "flatMap" [v "remaining", lam ["left"] (fx "timeoutOrElse"
            [ fx "mapError" [dot (dot (v s) "transport") "acquire", lam ["e"] (call "unavailable" [dot (v "e") "phase", dot (v "e") "detail"])]
            , obj [ ("duration", v "left")
                  , ("orElse", lam [] (failUnavailable "deadline" (str "no connection was free by the deadline"))) ] ])]
        , v "use"
        , lam ["lease", "exit"] (method (v "lease") "release"
            [ECond (andE (on FxExit "isSuccess" [v "exit"]) (isTag (dot (v "exit") "value") "Answered")) (str "clean") (str "destroy")]) ]

------------------------------------------------------------------------------------------------------------------------
-- The login's session: each fixed statement and constant inline

-- `Effect.flatMap(leased(session, (lease) => waitAll([…], Duration.zero, 0)), (ran) => { switch (ran.tag) … })`: one
-- fixed statement on a lease of its own, read after the lease is given back.
fixedCall : TsExpr -> List TsCase -> TsExpr
fixedCall message cases =
  fx "flatMap"
    [ call "leased" [session, lam ["lease"] (call "waitAll" [EArray [message], zero, int 0])]
    , block ["ran"] [switchTag ran cases] ]

failure : TsExpr
failure = dot ran "failure"

-- The handshake's row: mode, recorded mode, server_version_num, plan_cache_mode, jit, geqo, geqo_threshold,
-- join_collapse_limit, from_collapse_limit, the stash's name.
settings : List TsItem
settings =
  [ item ["A server setting grizzle refuses to run under."]
      (local "refusedSetting" [param "setting" TString, param "value" TString] (tEffect TNever tUnavailable TNever)
        [ret (failUnavailable "handshake" (plus (plus (plus (v "setting") (str " = ")) (v "value")) (str " is not what grizzle requires")))])
  , item [ "The handshake's row: refused when a setting is not what grizzle requires (PostgreSQL 19, generic plans, no JIT,"
         , "GEQO and the collapse limits above a join problem's 8 relations, no stashed advice); a plan-advice mode other"
         , "than the recorded one is logged (the lease refuses a mode `grizzle verify` has not recorded)." ]
      (local "settingsOf" [param "cells" (TArray TString)] (tEffect TVoid tUnavailable TNever)
        [ SIf (neq (dot (v "cells") "length") (int 10))
            [ret (fx "die" [newError (plus (str "the handshake answers 10 columns, not ") (toText (dot (v "cells") "length")))])] []
        , refuseIf (EBinary Less (num 2) (int 190000)) "server_version_num" (cell 2)
        , refuseIf (neq (at 3) (str "force_generic_plan")) "plan_cache_mode" (cell 3)
        , refuseIf (eq (at 4) (str "t")) "jit" (str "on")
        , refuseIf (andE (eq (at 5) (str "t")) (EBinary LessEq (num 6) (int 8))) "geqo_threshold" (cell 6)
        , refuseIf (EBinary Less (num 7) (int 8)) "join_collapse_limit" (cell 7)
        , refuseIf (EBinary Less (num 8) (int 8)) "from_collapse_limit" (cell 8)
        , refuseIf (neq (at 9) (str "")) "pg_stash_advice.stash_name" (cell 9)
        , SIf (neq (at 0) (at 1))
            [ret (fx "logWarning" [str "PlanAdviceModeChanged", obj [("recorded", cell 1), ("server", cell 0)]])] []
        , ret (fxv "void") ])
  ]
  where
    at : Integer -> TsExpr
    at i = EIndex (v "cells") (int i)
    cell : Integer -> TsExpr
    cell i = toText (at i)
    num : Integer -> TsExpr
    num i = ECall (EGlobal GNumber) [at i]
    refuseIf : TsExpr -> String -> TsExpr -> TsStmt
    refuseIf c setting value = SIf c [ret (call "refusedSetting" [str setting, value])] []

handshakeItems : Login -> List TsItem
handshakeItems l =
  [ item [ "The Hyperdrive cache probe: read, bump, read, each in autocommit, in one pipeline. The same answer twice means"
         , "the binding caches reads, which writes do not invalidate and the fence could not trust: refused." ]
      (local "probeCache" [pSession] (tEffect TVoid tUnavailable tDeadline)
        [ret (fx "flatMap"
          [ call "leased" [session, lam ["lease"] (call "waitAll"
              [EArray [statementOn "lease" (cacheProbeRead l) [], statementOn "lease" (cacheProbeBump l) [], statementOn "lease" (cacheProbeRead l) []], zero, int 0])]
          , block ["ran"] [switchTag ran
              [ caseOf "Silent" [] (failUnavailable "handshake" (str "the cache probe did not answer by the deadline"))
              , caseOf "Failed" [] (failUnavailable "handshake" (dot failure "message"))
              , caseOf "Answered" []
                  (ECond (eq (stringified 0) (stringified 2))
                    (failUnavailable "cache" (str "the Hyperdrive binding caches reads; grizzle needs --caching-disabled"))
                    (fxv "void")) ]] ])])
  , item ["The handshake, run by the one call that learns the session's facts (factsOf)."]
      (local "handshake" [pSession] (tEffect TVoid tUnavailable tDeadline)
        [ret (fixedCall (statementOn "lease" (handshake l) [])
          [ caseOf "Silent" [] (failUnavailable "handshake" (str "the handshake did not answer by the deadline"))
          , caseOf "Failed" [] (failUnavailable "handshake" (dot failure "message"))
          , caseOf "Answered" [] (fx "andThen" [call "settingsOf" [call "firstRow" [ran]],
              ECond (isTag (dot transport "reach") "Hyperdrive") (call "probeCache" [session]) (fxv "void")]) ])])
  , item ["The cache probe on its own, for a deploy gate: Unavailable `cache` when the session's binding caches reads."]
      (DConst (nm "probeCacheOf") (tEffect TVoid tUnavailable (union (ty "QueryDb") [tDeadline])) (fx "flatMap" [v "QueryDb", v "probeCache"]))
  , item ["The server's facts, learned once per session: the first call runs the handshake, every other call awaits it."]
      (local "factsOf" [pSession] (tEffect TVoid tUnavailable tDeadline)
        [ret (fx "suspend" [block []
          [ SConst (nm "learned") (dot state "facts")
          , switchTag (v "learned")
              [ caseOf "Known" [] (fxv "void")
              , caseOf "Learning" [] (on FxDeferred "await" [dot (v "learned") "answer"])
              , caseOf "Unknown"
                  [ SConst (nm "answer") (ECallTyped (onv FxDeferred "makeUnsafe") (TVoid ::: [tUnavailable]) [])
                  , SAssign state "facts" (tagged "Learning" [("answer", v "answer")]) ]
                  (fx "onExit" [call "handshake" [session], block ["exit"]
                    [ SAssign state "facts" (ECond (on FxExit "isSuccess" [v "exit"]) (tagged "Known" []) (tagged "Unknown" []))
                    , ret (on FxDeferred "done" [v "answer",
                        ECond (orE (on FxExit "isSuccess" [v "exit"]) (on FxCause "hasFails" [dot (v "exit") "cause"])) (v "exit")
                          (on FxExit "fail" [call "unavailable" [str "handshake", str "the handshake did not finish"]])]) ]]) ]]])])
  , item ["The fence's diagnosis on a fresh lease, as the login: fails with why the installation does not serve the binding."]
      (local "diagnose" [pSession] (tEffect TNever (union (ty "Stale") [tUnavailable]) tDeadline)
        [ret (fixedCall (statementOn "lease" (diagnose l) [str (digestHex (contractId l))])
          [ caseOf "Silent" [] (failUnavailable "deadline" (str "the fence's diagnosis did not answer by the deadline"))
          , caseOf "Failed" [] (call "diagnosisFailed" [failure])
          , caseOf "Answered" [SConst (nm "cells") (call "firstRow" [ran])]
              (ECond (eq (dot (v "cells") "length") (int 0)) (fx "die" [newError (str "the fence's diagnosis answers one cell")])
                (call "staleOf" [toText (EIndex (v "cells") (int 0))])) ])])
  ]
  where
    stringified : Integer -> TsExpr
    stringified i = method (EGlobal GJSON) "stringify" [EIndex (dot ran "answers") (int i)]

leaseItems : Login -> List TsItem
leaseItems l =
  [ item ["One lease of the binding (`lease_binding(deployment, fingerprint)`) on a lease of its own, within the deadline."]
      (local "takeLease" [pSession] tLeaseEffect
        [ret (fixedCall (statementOn "lease" (lease l) [dot transport "deploymentId", str (fingerprint l)])
          [ caseOf "Silent" [] (failUnavailable "deadline" (str "the lease did not answer by the deadline"))
          , caseOf "Failed" [] (call "leaseFailed" [failure])
          , caseOf "Answered" [] (fxv "void") ])])
  , item ["Awaits the lease another call is taking, within this call's own deadline."]
      (local "awaitLease" [param "answer" (tDeferred tLeaseError)] tLeaseEffect
        [ret (fx "flatMap" [v "remaining", lam ["left"] (fx "timeoutOrElse" [on FxDeferred "await" [v "answer"],
          obj [ ("duration", v "left")
              , ("orElse", lam [] (failUnavailable "deadline" (str "the binding's lease did not settle by the deadline"))) ]])])])
  , item ["The binding after a first lease ended at `now`: held, refused for good, or not held."]
      (local "settledBinding" [param "exit" (tExit tLeaseError), param "now" TNumber] (ty "Binding")
        [ SIf (on FxExit "isSuccess" [v "exit"]) [ret (tagged "Bound" [("grantedAt", v "now"), ("renewal", str "idle")])] []
        , SConst (nm "error") (on FxCause "squash" [dot (v "exit") "cause"])
        , SIf (EBinary InstanceOf (v "error") (v "BindingRefused")) [ret (tagged "Refused" [("error", v "error")])] []
        , ret (tagged "Unbound" []) ])
  , item ["What a call awaiting the first lease answers: its outcome, an interruption of the taking call a retry-safe one."]
      (local "awaitedExit" [param "exit" (tExit tLeaseError)] (tExit tLeaseError)
        [ret (ECond (orE (orE (on FxExit "isSuccess" [v "exit"]) (on FxCause "hasFails" [dot (v "exit") "cause"]))
                      (EUnary Not (on FxCause "hasInterruptsOnly" [dot (v "exit") "cause"])))
          (v "exit") (on FxExit "fail" [call "unavailable" [str "connection", str "the call taking the binding's lease was interrupted"]]))])
  , item ["Takes the lease as the one call every other awaits, settling the session's binding however it ends."]
      (local "firstLease" [pSession, param "restore" (TFunction [param "effect" tLeaseEffect] tLeaseEffect)] tLeaseEffect
        [ SConst (nm "answer") (ECallTyped (onv FxDeferred "makeUnsafe") (TVoid ::: [tLeaseError]) [])
        , SAssign state "binding" (tagged "Binding" [("answer", v "answer")])
        , ret (fx "onExit" [ECall (v "restore") [call "takeLease" [session]], lam ["exit"]
            (fx "flatMap" [onv FxClock "currentTimeMillis", block ["now"]
              [ SAssign state "binding" (call "settledBinding" [v "exit", v "now"])
              , ret (on FxDeferred "done" [v "answer", call "awaitedExit" [v "exit"]]) ]])]) ])
  , item ["One background renewal of a held lease: a grant moves `grantedAt`, a GZ801 refuses the session, anything else waits."]
      (local "renewal" [pSession, param "grantedAt" TNumber] (tEffect TVoid TNever TNever)
        [ret (method (fx "provideServiceEffect" [call "takeLease" [session], v "Deadline", call "deadlineIn" [millis (slaMillis l)]]) "pipe"
          [ fx "andThen" [onv FxClock "currentTimeMillis"]
          , fx "flatMap" [lam ["now"] (fx "sync" [block [] [SAssign state "binding" (bound' (v "now") "idle")]])]
          , fx "catchTag" [str "BindingRefused", lam ["error"] (fx "andThen"
              [ fx "sync" [block [] [SAssign state "binding" (tagged "Refused" [("error", v "error")])]]
              , fx "logError" [str "BindingRefused", v "error"] ])]
          , fx "catchCause" [lam ["cause"] (fx "andThen"
              [ fx "sync" [block [] [SAssign state "binding" (bound' (v "grantedAt") "idle")]]
              , fx "logWarning" [str "BindingLeaseRenewalFailed", v "cause"] ])] ])])
  , item [ "The binding's lease before a call. None held (the session's first call, or a lease past its lifetime): the call"
         , "takes it as the one taker, every other call awaiting it within its own deadline. Held: renewed in the background,"
         , "one renewal at a time, once a quarter of its lifetime has passed since its grant. A GZ801 refuses every later"
         , "call. The state changes and the first lease's settling run uninterruptibly." ]
      (local "bound" [pSession] tLeaseEffect
        [ret (fx "uninterruptibleMask" [lam ["restore"] (fx "flatMap" [onv FxClock "currentTimeMillis", block ["now"]
          [ SConst (nm "binding") (dot state "binding")
          , switchTag (v "binding")
              [ caseOf "Refused" [] (fx "fail" [dot (v "binding") "error"])
              , caseOf "Binding" [] (ECall (v "restore") [call "awaitLease" [dot (v "binding") "answer"]])
              , caseOf "Unbound" [] (call "firstLease" [session, v "restore"])
              , caseOf "Bound"
                  [ SIf (EBinary GreaterEq age (millis (leaseTtlMillis l))) [ret (call "firstLease" [session, v "restore"])] []
                  , SIf (orE (EBinary Less (EBinary Times age (int 4)) (millis (leaseTtlMillis l))) (eq (dot (v "binding") "renewal") (str "running")))
                      [ret (fxv "void")] []
                  , SAssign state "binding" (bound' (dot (v "binding") "grantedAt") "running") ]
                  (fx "asVoid" [fx "forkIn" [call "renewal" [session, dot (v "binding") "grantedAt"], dot transport "scope"]]) ]]])])])
  ]
  where
    bound' : TsExpr -> String -> TsExpr
    bound' at renewal = tagged "Bound" [("grantedAt", at), ("renewal", str renewal)]
    age : TsExpr
    age = EBinary Minus (v "now") (dot (v "binding") "grantedAt")

-- The prologue on `lease`: the role, the deadline's remainder in whole milliseconds (at least 1) as its timeouts, the
-- claims, the statement's advice, the contract.
prologueOn : Login -> String -> TsExpr
prologueOn l lease =
  statementOn lease (prologue l)
    [ dot (v "who") "dbRole"
    , toText (method (EGlobal GMath) "max" [int 1, method (EGlobal GMath) "floor" [on FxDuration "toMillis" [v "left"]]])
    , dot (v "who") "claims", v "advice", str (digestHex (contractId l)) ]

utility : String -> TsExpr -> TsExpr
utility lease text = method (dot (v lease) "connection") "utility" [text]

-- What every transaction does first: the lease held, the facts learned, then the deadline's remainder.
preamble : TsExpr
preamble = fx "andThen" [fx "andThen" [call "bound" [session], call "factsOf" [session]], v "remaining"]

notSent : TsExpr
notSent = failUnavailable "deadline" (str "the deadline passed before the call was sent")

callParams : List TsParam
callParams = [param "name" TString, param "text" TString, param "advice" TString, param "params" tParams]

callArgs : List TsExpr
callArgs = [v "name", v "text", v "advice", v "params"]

tReadErrors : TsType
tReadErrors = union (ty "DomainRefused") [ty "Stale", tUnavailable, ty "AccessRefused", tBindingRefused]

tOutcome : String -> String -> TsType
tOutcome ok rows =
  union (TRecord [field "tag" (TLitString ok), field rows tRows])
    [TRecord [field "tag" (TLitString "Failed"), field "failure" (ty "PgFailure"), field "at" TNumber]]

transactions : Login -> List TsItem
transactions l =
  [ item [ "One call's transaction in one pipeline: `begin`, the login's prologue (the deadline's remainder its timeouts),"
         , "the statement, COMMIT. Past the deadline a Direct reach asks the server to cancel, then waits the login's SLA for"
         , "its answer. The lease goes back clean only when all four answered (leased)." ]
      (local "transact" ([pSession, pWho, param "begin" TString] ++ callParams) (tEffect tRan tLeaseError tDeadline)
        [ret (method preamble "pipe" [fx "flatMap" [lam ["left"] (ECond (on FxDuration "isZero" [v "left"]) notSent
          (call "leased" [session, block ["lease"]
            [ SConst (nm "messages") (EArray
                [ utility "lease" (v "begin"), prologueOn l "lease"
                , method (dot (v "lease") "connection") "statement" [v "name", v "text", v "params"], utility "lease" (str "COMMIT") ])
            , ret (fx "flatMap" [call "waitAll" [v "messages", zero, int 3], block ["first"]
                [ SIf (notTag (v "first") "Silent") [ret (fx "succeed" [call "checked" [v "first"]])] []
                , ret (fx "andThen"
                    [ ECond (isTag (dot transport "reach") "Direct") (method (dot transport "reach") "cancel" [v "lease"]) (fxv "void")
                    , fx "map" [call "waitAll" [v "messages", on FxDuration "millis" [millis (slaMillis l)], int 3], v "checked"] ]) ]]) ]]))]])])
  , item ["A read's rows: BEGIN READ ONLY, the prologue, the statement, COMMIT; a failure classified by the message that failed."]
      (DFunction (nm "txRead") [] ([pSession, pWho] ++ callParams) (tEffect tRows tReadErrors tDeadline)
        [ret (fx "flatMap" [call "transact" ([session, v "who", str "BEGIN READ ONLY"] ++ callArgs), block ["ran"] [switchTag ran
          [ caseOf "Answered" [] (fx "succeed" [call "statementRows" [ran]])
          , caseOf "Failed" [] (call "readFailed" [session, v "who", failure, dot ran "at"])
          , caseOf "Silent" [] (failUnavailable "deadline" (plus (v "name") (str " did not answer by the deadline"))) ]]])])
  , item ["A read's own outcome, unclassified: a refused write's violating rows' read classifies its failure itself."]
      (DTypeAlias (nm "ReadOutcome") [] (tOutcome "Answered" "rows"))
  , item ["A read whose failure its caller classifies."]
      (DFunction (nm "txReadOutcome") [] ([pSession, pWho] ++ callParams) (tEffect (ty "ReadOutcome") tLeaseError tDeadline)
        [ret (fx "flatMap" [call "transact" ([session, v "who", str "BEGIN READ ONLY"] ++ callArgs),
          EFunction [] [param "ran" tRan] (tEffect (ty "ReadOutcome") tUnavailable TNever) [switchTag ran
            [ caseOf "Answered" [] (fx "succeed" [tagged "Answered" [("rows", call "statementRows" [ran])]])
            , caseOf "Failed" [] (fx "succeed" [tagged "Failed" [("failure", failure), ("at", dot ran "at")]])
            , caseOf "Silent" [] (failUnavailable "deadline" (plus (v "name") (str " did not answer by the deadline"))) ]]])])
  , item [ "A write's outcome: committed with the statement's rows, or failed at a message, which the program's refusals"
         , "and then writeFailed classify." ]
      (DTypeAlias (nm "WriteOutcome") [] (tOutcome "Committed" "rows"))
  , item [ "A write: BEGIN, the prologue, the call of its function, COMMIT, in one pipeline. Silence past the deadline and"
         , "its grace, once COMMIT was handed over, is CommitUnknown." ]
      (DFunction (nm "txWrite") [] ([pSession, pWho] ++ callParams)
        (tEffect (ty "WriteOutcome") (union tUnavailable [tBindingRefused, tCommitUnknown]) tDeadline)
        [ret (fx "flatMap" [call "transact" ([session, v "who", str "BEGIN"] ++ callArgs),
          EFunction [] [param "ran" tRan] (tEffect (ty "WriteOutcome") tCommitUnknown TNever) [switchTag ran
            [ caseOf "Answered" [] (fx "succeed" [tagged "Committed" [("rows", call "statementRows" [ran])]])
            , caseOf "Failed" [] (fx "succeed" [tagged "Failed" [("failure", failure), ("at", dot ran "at")]])
            , caseOf "Silent" [] commitUnknownDeadline ]]])])
  ]
  where
    commitUnknownDeadline : TsExpr
    commitUnknownDeadline = fx "fail" [ENew (v "CommitUnknown") [obj [("retry", str "never"), ("phase", str "deadline")]]]

loadItems : Login -> List TsItem
loadItems l =
  [ item ["The next message of a load, sent once every message before it answered; its answer kept when `kept`."]
      (local "thenSent" [param "prior" tRan, param "at" TNumber, param "kept" TBoolean, param "send" (TFunction [] (TPromise (ty "PgOutcome")))]
        (tEffect tRan TNever tDeadline)
        [ SIf (notTag (v "prior") "Answered") [ret (fx "succeed" [v "prior"])] []
        , ret (fx "map" [call "waitAll" [EArray [ECall (v "send") []], zero, v "at"], EFunction [] [param "ran" tRan] tRan
            [ SIf (notTag ran "Answered") [ret ran] []
            , ret (tagged "Answered" [("answers", ECond (v "kept") (method (dot (v "prior") "answers") "concat" [dot ran "answers"]) (dot (v "prior") "answers"))]) ]]) ])
  , item ["One staging table's COPY: its `COPY … FROM STDIN (FORMAT binary)` text and its chunks."]
      (DTypeAlias (nm "Copy") [] (TRecord [field "copy" TString, field "chunks" (TIterable TBytes)]))
  , item [ "A load: on a client out of pipeline mode, BEGIN, the prologue, each staging table's COPY, the apply call, COMMIT,"
         , "each awaited. The lease is given back (destroyed unless every message answered) before any failure is classified,"
         , "so a pool of one serves the diagnosis. Before COMMIT was sent, a lost connection or silence rolled back"
         , "(Unavailable); after it, silence is CommitUnknown, and a lost connection the program's writeFailed's (CommitUnknown)." ]
      (DFunction (nm "txLoad") [] ([param "session" (ty "CopySession"), pWho] ++ callParams ++ [param "copies" (TArray (ty "Copy"))])
        (tEffect (ty "WriteOutcome") (union tUnavailable [tBindingRefused, tCommitUnknown]) tDeadline)
        [ret (method preamble "pipe"
          [ fx "flatMap" [lam ["left"] (ECond (on FxDuration "isZero" [v "left"]) notSent (call "copyLeased" [session, lam ["lease"] chain]))]
          , fx "flatMap" [EFunction [] [param "ran" tRan] (tEffect (ty "WriteOutcome") (union tUnavailable [tCommitUnknown]) TNever) [switchTag ran
              [ caseOf "Answered" [] (fx "succeed" [tagged "Committed" [("rows", call "statementRows" [ran])]])
              , caseOf "Failed" []
                  (ECond (andE (isTag failure "Lost") (EBinary Less (dot ran "at") (int 3)))
                    (failUnavailable "connection" (dot failure "message"))
                    (fx "succeed" [tagged "Failed" [("failure", failure), ("at", dot ran "at")]]))
              , caseOf "Silent" []
                  (ECond (EBinary Less (dot ran "at") (int 3))
                    (failUnavailable "deadline" (plus (v "name") (str " did not finish by the deadline")))
                    (fx "fail" [ENew (v "CommitUnknown") [obj [("retry", str "never"), ("phase", str "deadline")]]])) ]]] ])])
  ]
  where
    next : String -> Integer -> Bool -> TsExpr -> String -> TsExpr -> TsExpr
    next prior at kept send bound rest =
      fx "flatMap" [call "thenSent" [v prior, int at, EBool kept, lam [] send], lam [bound] rest]
    chain : TsExpr
    chain =
      fx "flatMap" [call "waitAll" [EArray [utility "lease" (str "BEGIN")], zero, int 0], lam ["begun"]
        (next "begun" 1 True (prologueOn l "lease") "prologued"
          (fx "flatMap"
            [ fx "reduce" [v "copies", lam [] (v "prologued"), lam ["ran", "c"]
                (call "thenSent" [ran, int 2, EBool False, lam [] (method (v "lease") "copyIn" [dot (v "c") "copy", dot (v "c") "chunks"])])]
            , lam ["copied"]
                (next "copied" 2 True (method (dot (v "lease") "connection") "statement" [v "name", v "text", v "params"]) "applied"
                  (fx "map" [call "thenSent" [v "applied", int 3, EBool True, lam [] (utility "lease" (str "COMMIT"))], v "checked"])) ]))]

||| The session's declarations of a login, in dependency order (a value a declaration reads at load is declared above it).
||| The login module prints them beside the host's declarations (Grizzle.Emit.Host) and the errors and classifiers
||| (Grizzle.Emit.Errors: Role, the error classes, unavailable, readFailed, writeFailed, leaseFailed, diagnosisFailed,
||| staleOf), which call `diagnose`.
export
sessionItems : Login -> List TsItem
sessionItems l = tagsAndState l ++ primitives ++ settings ++ handshakeItems l ++ leaseItems l ++ transactions l ++ loadItems l
