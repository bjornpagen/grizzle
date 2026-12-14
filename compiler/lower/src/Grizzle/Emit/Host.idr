||| The host interface every generated login module declares and consumes: the whole of what an app supplies once the
||| runtime is erased, PostgreSQL reached through node-postgres or Hyperdrive, and the app's Effect. No member is
||| optional: a capability a deployment lacks is an arm of a sum. `hostItems` are the declarations a login module
||| prints; `hostModule` is them alone, compiler/lower/test/golden/host/transport.g.d.ts (HostTest proves the text).
module Grizzle.Emit.Host

import Data.List1
import Grizzle.Emit.TsAst

%default total

public export
name : String -> TsName
name = tsIdent

public export
ref : String -> TsType
ref n = TRef (name n) []

public export
field : String -> TsType -> TsField
field = MkTsField

public export
param : String -> TsType -> TsParam
param n = MkTsParam (name n)

public export
tagged : String -> List TsField -> TsType
tagged t fs = TRecord (field "tag" (TLitString t) :: fs)

public export
effectOf : TsType -> TsType
effectOf a = TEffect FxEffect "Effect" [a]

public export
scope : TsType
scope = TEffect FxScope "Scope" []

-- A transport's members: how it leases, its reach, the deployment's id, the scope background work runs in.
public export
transportFields : TsType -> List TsField
transportFields lease =
  [ field "acquire" (TEffect FxEffect "Effect" [lease, ref "PgUnreachable"]), field "reach" (ref "PgReach")
  , field "deploymentId" TString, field "scope" scope ]

public export
hostItems : List TsItem
hostItems =
  [ MkTsItem ["What one statement answered: its command tag and its rows, each cell the text the server sent (no type parser)."]
      (DInterface (name "PgAnswer") [] [field "command" TString, field "rows" (TArray (TArray TString))])
  , MkTsItem
      [ "Why a statement failed: the server refused it (an ErrorResponse: its SQLSTATE, constraint, DETAIL, HINT, message,"
      , "and whether its severity ended the session, FATAL or PANIC), or the connection is gone." ]
      (DTypeAlias (name "PgFailure") []
         (TUnion (tagged "Server" [ field "code" TString, field "constraint" TString, field "detail" TString
                                  , field "hint" TString, field "message" TString, field "fatal" TBoolean ]
                  ::: [tagged "Lost" [field "message" TString]])))
  , MkTsItem ["A statement's outcome as a value: a pipeline keeps every message's outcome in order (no rejection escapes)."]
      (DTypeAlias (name "PgOutcome") []
         (TUnion (tagged "Answered" [field "answer" (ref "PgAnswer")] ::: [tagged "Failed" [field "failure" (ref "PgFailure")]])))
  , MkTsItem
      [ "A leased connection. `statement` and `utility` queue one message each and return its outcome's promise without"
      , "waiting, so a call's messages (BEGIN, the prologue, the statement, COMMIT) go out in one pipeline. Parameters are"
      , "text, or bytes bound in binary." ]
      (DInterface (name "PgConnection") []
         [ field "statement"
             (TFunction [param "name" TString, param "text" TString, param "params" (TArray (TUnion (TString ::: [TBytes])))]
                (TPromise (ref "PgOutcome")))
         , field "utility" (TFunction [param "text" TString] (TPromise (ref "PgOutcome"))) ])
  , MkTsItem
      [ "How a deployment reaches PostgreSQL: `Direct`, a connection of its own, so a call past its deadline asks the server to"
      , "cancel that backend; `Hyperdrive`, Cloudflare's transaction-mode pooler, where only the server's timeouts end a"
      , "statement." ]
      (DTypeAlias (name "PgReach") []
         (TUnion (tagged "Direct" [field "cancel" (TFunction [param "lease" (ref "PgLease")] (effectOf TVoid))]
                  ::: [tagged "Hyperdrive" []])))
  , MkTsItem ["A leased connection and how it goes back: clean (to the pool) or destroyed (after any failure or interruption)."]
      (DInterface (name "PgLease") []
         [ field "connection" (ref "PgConnection")
         , field "release" (TFunction [param "how" (TUnion (TLitString "clean" ::: [TLitString "destroy"]))] (effectOf TVoid)) ])
  , MkTsItem ["Why no connection could be leased."]
      (DInterface (name "PgUnreachable") []
         [field "phase" (TUnion (TLitString "connect" ::: [TLitString "credentials"])), field "detail" TString])
  , MkTsItem ["A query transport: leases, its reach, the deployment's id, and the scope background work (lease renewal) runs in."]
      (DInterface (name "PgTransport") [] (transportFields (ref "PgLease")))
  , MkTsItem ["A load's transport: a query transport whose leases also stream `COPY … FROM STDIN (FORMAT binary)`, out of pipeline mode."]
      (DInterface (name "PgCopyLease") [ref "PgLease"]
         [field "copyIn" (TFunction [param "copy" TString, param "chunks" (TIterable TBytes)] (TPromise (ref "PgOutcome")))])
  , MkTsItem [] (DInterface (name "PgCopyTransport") [] (transportFields (ref "PgCopyLease"))) ]

public export
hostModule : TsModule
hostModule =
  MkTsModule
    [ ""
    , "FROZEN HOST INTERFACE (CUTOVER-3 T2, lane BOUNDARY): what every generated `<login>.login.g.js` declares and consumes,"
    , "and the whole of what an app supplies: PostgreSQL reached through node-postgres or Hyperdrive, and the app's Effect."
    , "Nothing here is grizzle's code; the generated session (transaction, prologue, deadline and cancel, CommitUnknown,"
    , "lease, fences, typed errors) is printed against exactly these types, and Grizzle.Emit's printer must print this"
    , "file byte for byte. No member is optional: a capability a deployment lacks is an arm of a sum, never an absent member." ]
    hostItems
