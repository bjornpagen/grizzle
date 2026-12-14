module Grizzle.Emit.Errors

import Data.List
import Data.List1
import Data.String
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime

%default total

-- A login's typed errors and its classification of a failure, as printed code in `<login>.login.g.js`
-- (CUTOVER-3 T2). The errors are Effect tagged errors; the classification is switches over SQLSTATE and constraint,
-- printed from the login's domain CHECKs and each program's refusal table, so no descriptor is read at run time: a
-- login with no domain CHECK prints no domain case, a program with no refusal prints no function. What a failure
-- means is decided by the failsWith message's index in the call's frame (0 BEGIN, 1 the prologue, 2 the statement,
-- 3 COMMIT), as packages/run's run.ts decides it (unclaimed, failedWrite, refusedFor, firstFailure): a 42501 at the
-- prologue is the role's, at the statement the statement's; a lost connection or a FATAL answering COMMIT leaves a
-- write's fate unknown. The session that runs the frame (the transaction, the lease, the fence's diagnosis) is
-- Emit.Session's, which calls these by name.

------------------------------------------------------------------------------------------------------------------------
-- The SQLSTATEs the classification names

||| Every SQLSTATE a login's classification states, one constructor each: the classes it decides by are closed here,
||| so a code is spelled once.
public export
data SqlState
  = CheckViolation          -- 23514: a CHECK (a domain's among them) refused a value
  | InsufficientPrivilege   -- 42501
  | Fence                   -- GZ001: the prologue's fence refused the contract
  | BindingRefusedState     -- GZ801: lease_binding refused the binding
  | FeatureNotSupported     -- 0A000: the catalog changed under a prepared statement (cached plan)
  | InvalidStatementName    -- 26000
  | DuplicatePreparedStmt   -- 42P05
  | UndefinedFunction       -- 42883
  | UndefinedTable          -- 42P01
  | UndefinedColumn         -- 42703
  | InternalError           -- XX000
  | QueryCanceled           -- 57014: statement_timeout (or a cancel)
  | LockNotAvailable        -- 55P03: lock_timeout
  | IdleInTransactionTimeout -- 25P04: transaction_timeout
  | InvalidSchemaName       -- 3F000

export
sqlStateText : SqlState -> String
sqlStateText CheckViolation = "23514"
sqlStateText InsufficientPrivilege = "42501"
sqlStateText Fence = "GZ001"
sqlStateText BindingRefusedState = "GZ801"
sqlStateText FeatureNotSupported = "0A000"
sqlStateText InvalidStatementName = "26000"
sqlStateText DuplicatePreparedStmt = "42P05"
sqlStateText UndefinedFunction = "42883"
sqlStateText UndefinedTable = "42P01"
sqlStateText UndefinedColumn = "42703"
sqlStateText InternalError = "XX000"
sqlStateText QueryCanceled = "57014"
sqlStateText LockNotAvailable = "55P03"
sqlStateText IdleInTransactionTimeout = "25P04"
sqlStateText InvalidSchemaName = "3F000"

||| The codes that mean the catalog changed under the client: the fence's diagnosis decides (Stale or not).
export
driftCodes : List1 SqlState
driftCodes =
  FeatureNotSupported ::: [InvalidStatementName, DuplicatePreparedStmt, UndefinedFunction, UndefinedTable, UndefinedColumn, InternalError]

||| The codes of a deadline the server enforced: statement_timeout, lock_timeout, transaction_timeout.
export
timeoutCodes : List1 SqlState
timeoutCodes = QueryCanceled ::: [LockNotAvailable, IdleInTransactionTimeout]

------------------------------------------------------------------------------------------------------------------------
-- The frame

||| A message of a call's frame, by its index: what a failure there means.
public export
data FrameMessage = AtBegin | AtPrologue | AtStatement | AtCommit

export
frameIndex : FrameMessage -> Integer
frameIndex AtBegin = 0
frameIndex AtPrologue = 1
frameIndex AtStatement = 2
frameIndex AtCommit = 3

||| Where a 42501 was raised, as AccessRefused's Privilege names it.
public export
data PrivilegeAt = PrivilegeRole | PrivilegeStatement

privilegeAtText : PrivilegeAt -> String
privilegeAtText PrivilegeRole = "role"
privilegeAtText PrivilegeStatement = "statement"

privilegeMessage : PrivilegeAt -> FrameMessage
privilegeMessage PrivilegeRole = AtPrologue
privilegeMessage PrivilegeStatement = AtStatement

------------------------------------------------------------------------------------------------------------------------
-- Names and expressions

name : String -> TsName
name = tsIdent

ref : String -> TsExpr
ref = EName . name

effect : String -> List TsExpr -> TsExpr
effect f = ECall (EProp (EEffect FxEffect) f)

fail : TsExpr -> TsExpr
fail e = effect "fail" [e]

str : String -> TsExpr
str = EString

eq : TsExpr -> TsExpr -> TsExpr
eq = EBinary StrictEq

new : String -> List (String, TsExpr) -> TsExpr
new c fs = ENew (ref c) [EObject fs]

-- The names the functions below bind: the failure, its frame index, the session, the principal.
failure : TsExpr
failure = ref "failure"

code : TsExpr
code = EProp failure "code"

constraintOf : TsExpr
constraintOf = EProp failure "constraint"

message : TsExpr
message = EProp failure "message"

atIs : FrameMessage -> TsExpr
atIs m = eq (ref "at") (EInteger (frameIndex m))

isLost : TsExpr
isLost = eq (EProp failure "tag") (str "Lost")

-- `code + ": " + message`, the detail of an Unavailable for a server error.
codeAndMessage : TsExpr
codeAndMessage = EBinary Plus (EBinary Plus code (str ": ")) message

unavailableOf : String -> TsExpr -> TsExpr
unavailableOf phase detail = ECall (ref "unavailable") [str phase, detail]

lostIsUnavailable : TsStmt
lostIsUnavailable = SIf isLost [SReturn (fail (unavailableOf "connection" message))] []

defect : TsExpr -> TsExpr
defect cause = new "GeneratedModuleDefect" [("cause", cause)]

||| A generated decoder's answer as an Effect: its throw is a defect of the generated module (GeneratedModuleDefect),
||| never an error a caller handles. Emit.Session's row decoders print through it too.
export
decodedExpr : TsExpr -> TsExpr
decodedExpr e =
  effect "orDie"
    [effect "try"
      [EObject
        [ ("try", EArrow [] e)
        , ("catch", EArrow [name "cause"] (defect (ECall (EGlobal GString) [ref "cause"]))) ]]]

------------------------------------------------------------------------------------------------------------------------
-- Types

lit : String -> TsType
lit = TLitString

litUnion : List String -> TsType
litUnion [] = TNever
litUnion (x :: xs) = TUnion (map lit (x ::: xs))

field : String -> TsType -> TsField
field = MkTsField

tref : String -> TsType
tref n = TRef (name n) []

stringArray : TsType
stringArray = TArray TString

typeK : TsTypeParam
typeK = MkTsTypeParam (name "K") TString

||| `Effect.Effect<never, E, Deadline>`: what every classifier answers (it always fails; Deadline is Emit.Session's
||| service, which a diagnosis's fresh lease waits within).
failsWith : TsType -> TsType
failsWith e = TEffect FxEffect "Effect" [TNever, e, tref "Deadline"]

errorsOf : List1 String -> TsType
errorsOf = TUnion . map tref

pgFailure : TsType
pgFailure = tref "PgFailure"

param : String -> TsType -> TsParam
param n t = MkTsParam (name n) t

sessionP : TsParam
sessionP = param "session" (tref "Session")

whoP : TsParam
whoP = param "who" (tref "Principal")

failureP : TsParam
failureP = param "failure" pgFailure

atP : TsParam
atP = param "at" TNumber

||| A function local to the login module, typed for the strict .ts target, with its doc.
local : List String -> String -> List TsTypeParam -> List TsParam -> TsType -> List TsStmt -> TsItem
local doc n tps ps ret body = MkTsItem doc (DLocal (name n) (EFunction tps ps ret body))

item : List String -> TsDecl -> TsItem
item = MkTsItem

roleNames : Login -> List String
roleNames l = map (userNameText . role) (roles l)

domainNames : Login -> List String
domainNames l = map (identText . domain) (domains l)

||| The login's error classes and their types (packages/run's errors.ts with ACCESS-REFUSALS' AccessRefused, which
||| replaces Unreadable): its role and domain names as literal unions, then each class, then the read and write unions.
||| AccessRefused's cause has no Gate arm until a Desc states gates.
export
errorItems : Login -> List TsItem
errorItems l =
  [ item ["The login's roles."] (DTypeAlias (name "Role") [] (litUnion (roleNames l)))
  , item ["The domains whose CHECKs the login's inputs can break."] (DTypeAlias (name "Domain") [] (litUnion (domainNames l)))
  , item ["Where an input broke a check its types cannot state."]
      (DTypeAlias (name "InputFault") [] (TRecord [field "path" stringArray, field "fault" TString]))
  , item ["Why the installation does not serve the binding: the fence's diagnosis."]
      (DTypeAlias (name "StaleReason") [] (litUnion ["Behind", "Migrating", "Migrated", "Incompatible"]))
  , item ["Where an Unavailable call stopped."]
      (DTypeAlias (name "UnavailablePhase") []
        (litUnion ["connect", "credentials", "handshake", "cache", "deadline", "connection", "server", "live"]))
  , item ["A refusal's violating rows' keys, or none left after the rollback: a concurrent change removed them."]
      (DTypeAlias (name "ViolatingRows") []
        (TUnion (TRecord [field "tag" (lit "Confirmed"), field "keys" stringArray] ::: [TRecord [field "tag" (lit "ConcurrentChange")]])))
  , item [ "Why a call was refused access: a claim its role reads is absent or ill-typed, or the server refused a"
         , "privilege (42501) at the prologue's SET ROLE (`role`) or at the call's statement (`statement`)." ]
      (DTypeAlias (name "AccessCause") []
        (TUnion
          (TRecord [field "tag" (lit "Claim"), field "path" stringArray, field "fault" TString] :::
            [ TRecord [field "tag" (lit "Privilege"), field "at" (lit "role"), field "detail" TString]
            , TRecord [field "tag" (lit "Privilege"), field "at" (lit "statement"), field "detail" TString] ])))
  , item [ "Why lease_binding refused the binding (GZ801, its HINT the kind; the server raises the first that holds of"
         , "wrong-owner, not-released, not-live, definition-differs, unverified)." ]
      (DTypeAlias (name "BindingRefusal") []
        (TUnion
          (TRecord [field "kind" (lit "unrecorded"), field "contract" TString] :::
            [ TRecord [field "kind" (lit "unverified"), field "fingerprint" TString]
            , TRecord [field "kind" (litUnion ["not-live", "definition-differs", "wrong-owner", "not-released"]), field "owner" TString, field "relation" TString] ])))
  , item ["The input broke a check its types cannot state (NFC, a byte bound); nothing was sent."]
      (DTaggedError (name "InputRefused") [field "fault" (tref "InputFault")])
  , item ["A domain's CHECK refused a value of the input; nothing was committed."]
      (DTaggedError (name "DomainRefused") [field "domain" (tref "Domain")])
  , item ["The installation does not serve this binding; retry after a deploy."]
      (DTaggedError (name "Stale") [field "reason" (tref "StaleReason")])
  , item ["The call committed nothing; a retry is safe."]
      (DTaggedError (name "Unavailable") [field "retry" (lit "safe"), field "phase" (tref "UnavailablePhase"), field "detail" TString])
  , item ["A write's COMMIT was handed to the server and nothing settled it; never retry it blindly."]
      (DTaggedError (name "CommitUnknown") [field "retry" (lit "never"), field "phase" (litUnion ["deadline", "connection"])])
  , item ["A write or load was refused for one of its constraints; nothing was committed."]
      (DTaggedError (name "Refused") [field "constraint" TString, field "violating" (tref "ViolatingRows")])
  , item ["The principal may not make this call; never retried."]
      (DTaggedError (name "AccessRefused") [field "retry" (lit "never"), field "role" (tref "Role"), field "cause" (tref "AccessCause")])
  , item ["The installation refused this binding's lease; no call of the session runs until a deploy. Never retried."]
      (DTaggedError (name "BindingRefused") [field "retry" (lit "never"), field "refusal" (tref "BindingRefusal")])
  , item ["The generated module or the server broke the contract: a defect, never an error a caller handles."]
      (DTaggedError (name "GeneratedModuleDefect") [field "cause" TString])
  , item ["A refusal for one of the constraints K a program can break."]
      (DTypeAlias (name "RefusedFor") [typeK] (TIntersection (tref "Refused" ::: [TRecord [field "constraint" (tref "K")]])))
  , item ["Every error a read or page can answer."]
      (DTypeAlias (name "ReadError") [] (errorsOf ("InputRefused" ::: ["DomainRefused", "Stale", "Unavailable", "AccessRefused", "BindingRefused"])))
  , item ["Every error a write or load of constraints K can answer."]
      (DTypeAlias (name "WriteError") [typeK] (TUnion (tref "ReadError" ::: [tref "CommitUnknown", TRef (name "RefusedFor") [tref "K"]])))
  ]

------------------------------------------------------------------------------------------------------------------------
-- Switches

returns : List1 String -> TsExpr -> TsCase
returns ls e = MkTsCase ls [] (ExitReturn e)

codes : List1 SqlState -> TsExpr -> TsCase
codes cs = returns (map sqlStateText cs)

||| `switch (subject) { case …: { …; return e; } … }` then `rest`: a switch of no case prints only `rest`.
switchOn : TsExpr -> List TsCase -> List TsStmt -> List TsStmt
switchOn _ [] rest = rest
switchOn subject cases rest = SSwitch subject cases FallsOut :: rest

------------------------------------------------------------------------------------------------------------------------
-- The login's classification

diagnoseCall : TsExpr
diagnoseCall = ECall (ref "diagnose") [ref "session"]

-- `unavailable(phase, detail)`.
unavailableItem : TsItem
unavailableItem =
  local ["An Unavailable: the call committed nothing."] "unavailable" []
    [param "phase" (tref "UnavailablePhase"), param "detail" TString] (tref "Unavailable")
    [SReturn (new "Unavailable" [("retry", str "safe"), ("phase", ref "phase"), ("detail", ref "detail")])]

-- `refused(constraint, violating)`, typed by its constraint.
refusedItem : TsItem
refusedItem =
  local ["The refusal for constraint `constraint`, typed by it."] "refused" [typeK]
    [param "constraint" (tref "K"), param "violating" (tref "ViolatingRows")] (TRef (name "RefusedFor") [tref "K"])
    [SReturn (ECall (EProp (EGlobal GObject) "assign")
      [ new "Refused" [("constraint", ref "constraint"), ("violating", ref "violating")]
      , EObject [("constraint", ref "constraint")] ])]

||| `unclaimed(session, failure)`: what no refusal claims. A lost connection is Unavailable connection; a domain's CHECK
||| (23514 naming one of the login's domain constraints) is DomainRefused; the fence, a drift code or any other 23…
||| asks the fence's diagnosis (Emit.Session's `diagnose`); a server-enforced deadline is Unavailable deadline; anything
||| else Unavailable server. A login of no domain prints no 23514 case.
export
unclaimedItem : Login -> TsItem
unclaimedItem l =
  local ["What no refusal claims: a domain's CHECK, staleness after the fence's diagnosis, a deadline, an unavailable server."]
    "unclaimed" [] [sessionP, failureP] (failsWith (errorsOf ("DomainRefused" ::: ["Stale", "Unavailable"])))
    ( lostIsUnavailable
    :: switchOn code
        ( domainCase (domains l)
          ++ [ returns (sqlStateText Fence ::: [])
                 (ECond (eq constraintOf (str (identText (spell (Fixed FenceConstraint)))))
                   diagnoseCall
                   (fail (unavailableOf "server" codeAndMessage)))
             , codes driftCodes diagnoseCall
             , codes timeoutCodes (fail (unavailableOf "deadline" codeAndMessage)) ] )
        [ SReturn (ECond (ECall (EProp code "startsWith") [str "23"])
            diagnoseCall
            (fail (unavailableOf "server" codeAndMessage))) ] )
  where
    domainArm : DomainCheck -> TsCase
    domainArm d = returns (identText (constraint d) ::: []) (fail (new "DomainRefused" [("domain", str (identText (domain d)))]))

    domainCase : List DomainCheck -> List TsCase
    domainCase [] = []
    domainCase ds@(_ :: _) =
      [MkTsCase (sqlStateText CheckViolation ::: []) (switchOn constraintOf (map domainArm ds) []) (ExitReturn diagnoseCall)]

privilegeRefused : PrivilegeAt -> TsExpr
privilegeRefused p =
  fail (new "AccessRefused"
    [ ("retry", str "never"), ("role", EProp (ref "who") "role")
    , ("cause", EObject [("tag", str "Privilege"), ("at", str (privilegeAtText p)), ("detail", message)]) ])

||| `readFailed(session, who, failure, at)`: a call's failed message. A lost connection is Unavailable connection; a
||| 42501 at the prologue is the role's (its SET ROLE), at the statement the statement's: AccessRefused, never
||| retried; anything else is unclaimed.
export
readFailedItem : TsItem
readFailedItem =
  local ["A read's failed message, by its index in the call's frame."] "readFailed" [] [sessionP, whoP, failureP, atP]
    (failsWith (errorsOf ("DomainRefused" ::: ["Stale", "Unavailable", "AccessRefused"])))
    [ lostIsUnavailable
    , SIf (eq code (str (sqlStateText InsufficientPrivilege)))
        [ SIf (atIs (privilegeMessage PrivilegeRole)) [SReturn (privilegeRefused PrivilegeRole)] []
        , SIf (atIs (privilegeMessage PrivilegeStatement)) [SReturn (privilegeRefused PrivilegeStatement)] [] ]
        []
    , SReturn (ECall (ref "unclaimed") [ref "session", failure]) ]

||| `writeFailed(session, who, failure, at)`: a write's or load's failed message no refusal of its program claims. A
||| lost connection, or a FATAL answering COMMIT, leaves the write's fate unknown: CommitUnknown; else as a read's.
export
writeFailedItem : TsItem
writeFailedItem =
  local ["A write's or load's failed message that no refusal of its program claims."] "writeFailed" []
    [sessionP, whoP, failureP, atP]
    (failsWith (errorsOf ("DomainRefused" ::: ["Stale", "Unavailable", "AccessRefused", "CommitUnknown"])))
    [ SIf (EBinary Or isLost (EBinary And (EProp failure "fatal") (atIs AtCommit)))
        [SReturn (fail (new "CommitUnknown" [("retry", str "never"), ("phase", str "connection")]))] []
    , SReturn (ECall (ref "readFailed") [ref "session", ref "who", failure, ref "at"]) ]

||| The six kinds of a GZ801, its HINT; the four naming a relation carry `{owner,relation}` in DETAIL.
public export
data BindingKind = Unrecorded | Unverified | NotLive | DefinitionDiffers | WrongOwner | NotReleased

export
bindingKindText : BindingKind -> String
bindingKindText Unrecorded = "unrecorded"
bindingKindText Unverified = "unverified"
bindingKindText NotLive = "not-live"
bindingKindText DefinitionDiffers = "definition-differs"
bindingKindText WrongOwner = "wrong-owner"
bindingKindText NotReleased = "not-released"

-- A kind naming a relation: its DETAIL's two elements.
relationKind : BindingKind -> TsCase
relationKind k =
  MkTsCase (bindingKindText k ::: [])
    [SConst (name "names") (EChunk ArrayPair [ref "detail"])]
    (ExitReturn (EObject
      [ ("kind", str (bindingKindText k))
      , ("owner", EIndex (ref "names") (EInteger 0)), ("relation", EIndex (ref "names") (EInteger 1)) ]))

-- `bindingRefusalOf(hint, detail)`: a GZ801's refusal, its HINT exactly one of the six kinds and its DETAIL non-empty
-- (the contract, the fingerprint, or `{owner,relation}`); any other shape breaks the installation's contract and is
-- thrown, so `decodedExpr` makes it a defect.
bindingRefusalOfItem : TsItem
bindingRefusalOfItem =
  local ["A GZ801's refusal: its HINT the kind, its DETAIL what the kind names; any other shape is a defect."]
    "bindingRefusalOf" [] [param "hint" TString, param "detail" TString] (tref "BindingRefusal")
    [ SIf (eq (ref "detail") (str "")) [SThrow (defect (str "a binding refusal's DETAIL is empty"))] []
    , SSwitch (ref "hint")
        [ returns (bindingKindText Unrecorded ::: []) (EObject [("kind", str "unrecorded"), ("contract", ref "detail")])
        , returns (bindingKindText Unverified ::: []) (EObject [("kind", str "unverified"), ("fingerprint", ref "detail")])
        , relationKind NotLive, relationKind DefinitionDiffers, relationKind WrongOwner, relationKind NotReleased ]
        (Default [] (ExitThrow (defect (EBinary Plus (str "a binding refusal's HINT is one of six kinds, not ") (ref "hint"))))) ]

||| `leaseFailed(failure)`: the lease's failed message. GZ801 is BindingRefused, never retried; else Unavailable.
export
leaseFailedItem : TsItem
leaseFailedItem =
  local ["The lease's failed message: GZ801 is BindingRefused, anything else Unavailable."] "leaseFailed" [] [failureP]
    (TEffect FxEffect "Effect" [TNever, errorsOf ("BindingRefused" ::: ["Unavailable"]), TNever])
    [ lostIsUnavailable
    , SIf (eq code (str (sqlStateText BindingRefusedState)))
        [ SReturn (effect "flatMap"
            [ decodedExpr (ECall (ref "bindingRefusalOf") [EProp failure "hint", EProp failure "detail"])
            , EArrow [name "refusal"] (fail (new "BindingRefused" [("retry", str "never"), ("refusal", ref "refusal")])) ]) ]
        []
    , SReturn (fail (unavailableOf "server" message)) ]

||| `diagnosisFailed(failure)`: the fence's diagnosis failed. No internals schema or no diagnosis function (3F000,
||| 42P01) means the installation is behind the binding; anything else is Unavailable.
export
diagnosisFailedItem : TsItem
diagnosisFailedItem =
  local ["The fence's diagnosis failed: no internals (3F000, 42P01) is Behind; anything else Unavailable."]
    "diagnosisFailed" [] [failureP]
    (TEffect FxEffect "Effect" [TNever, errorsOf ("Stale" ::: ["Unavailable"]), TNever])
    ( lostIsUnavailable
    :: switchOn code [codes (InvalidSchemaName ::: [UndefinedTable]) (fail (new "Stale" [("reason", str "Behind")]))]
        [SReturn (fail (unavailableOf "server" message))] )

||| `staleOf(cell)`: the diagnosis's one text, one of the four reasons; any other text is a defect.
export
staleOfItem : TsItem
staleOfItem =
  local ["The diagnosis's answer: one of the four reasons; any other text is a defect."] "staleOf" []
    [param "cell" TString] (TEffect FxEffect "Effect" [TNever, tref "Stale", TNever])
    [ SSwitch (ref "cell")
        (map (\r => returns (r ::: []) (fail (new "Stale" [("reason", str r)]))) ["Behind", "Migrating", "Migrated", "Incompatible"])
        (Default [] (ExitReturn (effect "die"
          [defect (EBinary Plus (str "the fence's diagnosis answers a stale reason, not ") (ref "cell"))]))) ]

||| The login's classification, each function before its first use.
export
classifyItems : Login -> List TsItem
classifyItems l =
  [ unavailableItem, refusedItem, unclaimedItem l, readFailedItem, writeFailedItem
  , bindingRefusalOfItem, leaseFailedItem, diagnosisFailedItem, staleOfItem ]

------------------------------------------------------------------------------------------------------------------------
-- A program's refusals

confirmed : TsExpr -> TsExpr
confirmed keys = EObject [("tag", str "Confirmed"), ("keys", keys)]

refusedWith : String -> TsExpr -> TsExpr
refusedWith cid violating = fail (ECall (ref "refused") [str cid, violating])

-- One refusal's answer: its DETAIL's keys (an array literal), or the violating read after the rollback (none left: a
-- concurrent change).
refusalAnswer : (Stmt -> TsExpr) -> RefusalEntry -> TsExpr
refusalAnswer _ (MkRefusalEntry _ _ cid InDetail) =
  effect "flatMap"
    [ decodedExpr (EChunk ArrayElements [EProp failure "detail"])
    , EArrow [name "keys"] (refusedWith cid (confirmed (ref "keys"))) ]
refusalAnswer violatingRead (MkRefusalEntry _ _ cid (ReadAfter s)) =
  effect "flatMap"
    [ violatingRead s
    , EArrow [name "keys"]
        (refusedWith cid
          (ECond (eq (EProp (ref "keys") "length") (EInteger 0))
            (EObject [("tag", str "ConcurrentChange")])
            (confirmed (ref "keys")))) ]

||| Entries grouped by a key, in first-seen order.
groupOn : (RefusalEntry -> String) -> List RefusalEntry -> List (String, List1 RefusalEntry)
groupOn key = foldl add []
  where
    add : List (String, List1 RefusalEntry) -> RefusalEntry -> List (String, List1 RefusalEntry)
    add [] r = [(key r, r ::: [])]
    add ((k, rs) :: rest) r = if k == key r then (k, appendl rs [r]) :: rest else (k, rs) :: add rest r

writeFailedCall : TsExpr
writeFailedCall = ECall (ref "writeFailed") [ref "session", ref "who", failure, ref "at"]

-- A constraint's case: its first entry (a repeated SQLSTATE and constraint keeps its first, the runtime's findFirst).
constraintCase : (Stmt -> TsExpr) -> (String, List1 RefusalEntry) -> TsCase
constraintCase read (c, r ::: _) = returns (c ::: []) (refusalAnswer read r)

-- A SQLSTATE's case: its constraints' switch, then, for a constraint no refusal names, writeFailed.
codeCase : (Stmt -> TsExpr) -> (String, List1 RefusalEntry) -> TsCase
codeCase read (state, rs) =
  MkTsCase (state ::: [])
    (switchOn constraintOf (map (constraintCase read) (groupOn (identText . constraint) (forget rs))) [])
    (ExitReturn writeFailedCall)

||| The name a write's or load's failed message is classified by: `<program>Failed` when the program can be refused,
||| else the login's `writeFailed`.
export
failedName : String -> List RefusalEntry -> TsName
failedName _ [] = name "writeFailed"
failedName program (_ :: _) = name (program ++ "Failed")

||| `<program>Failed(session, who, input, failure, at)`, printed from the program's refusal table: a server failure
||| that did not end the session at COMMIT is matched by SQLSTATE, then constraint, to its refusal; anything else is
||| writeFailed. `input` is the program's input type; `violatingRead s` is the program printer's read of a ReadAfter
||| statement: an Effect of the violating keys under `session`, `who` and `input`, its own failure classified by
||| unclaimed (a 42501 there is not the write's: it was refused, only its follow-up read lacked a grant). A program of
||| no refusal prints nothing: its failures go to writeFailed (failedName).
export
programFailed : String -> TsType -> List RefusalEntry -> (Stmt -> TsExpr) -> List TsItem
programFailed _ _ [] _ = []
programFailed program input rs@(r :: rest) violatingRead =
  [ local ["The failed message of `" ++ program ++ "`: its refusals by SQLSTATE and constraint, else writeFailed."]
      (program ++ "Failed") [] [sessionP, whoP, param "input" input, failureP, atP]
      (failsWith (TRef (name "WriteError") [litUnion (map constraintId (r :: rest))]))
      [ SIf (EBinary And (eq (EProp failure "tag") (str "Server")) (EUnary Not (EBinary And (EProp failure "fatal") (atIs AtCommit))))
          (switchOn code (map (codeCase violatingRead) (groupOn sqlstate rs)) [])
          []
      , SReturn writeFailedCall ] ]
