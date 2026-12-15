||| The watch hub as an installation's generated module exports it (`<root>$Hub`, packages/run's Hub), made from the very
||| functions the install mints (Watch.Hub's watch_poll and watch_gc), never written by hand: their calls, the call gate,
||| the polled scans, and the hub's login `<root>__hub`, a member of the installation contract like every login, whose
||| fence's diagnosis tells its runtime whether a statement that met a catalog it was not prepared against means the
||| installation no longer serves it (Stale) or the engine's own fault.
module Grizzle.Emit.Hub

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.CallGate
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Ddl.Function
import Grizzle.Emit.Contract
import Grizzle.Watch.Hub
import Grizzle.Ddl.Object
import Grizzle.Sql.PlPgSql

%default total

-- A hub function's call, as the statement its runtime prepares: its OUT columns, or the one row a void one ran.
callOf : RootName -> FixedObj -> HubFunction -> Stmt NoBodies
callOf root f (AnswersRow ps cs _) =
  internalCallStmt root (Fixed f) (fromList (map (.type) ps)) (OutColumns (map (\c => MkColumn (identText c.name) c.type) (neToList cs)))
callOf root f (WritesOnly ps _) = internalCallStmt root (Fixed f) (fromList (map (.type) ps)) Ran

-- What the hub's JSON states of its login's member: nothing, in the text the member is the digest of, or the member.
data HubAddress = Unaddressed | AddressedBy Digest

-- The hub as the contract states it (packages/run's Hub, its login packages/run's HubLogin), its login's member as
-- `address` says.
hubJsonAt : HubAddress -> RootName -> HubCalls -> SqlIdent -> PositiveInt -> Stmt NoBodies -> Json
hubJsonAt address root c role sla diagnose =
  let login = [("name", JString (identText role)), ("slaMillis", JInt sla.value), ("diagnose", statementJson diagnose)] in
  JObject
    [ ("callGate", JObject [("utility", JString (printSql (callGateStmt root)))])
    , ("poll", statementJson c.hubPoll)
    , ("gc", statementJson c.hubGc)
    , ("scans", JArray (map (\s => JObject [("bound", JInt (natToInteger s.boundColumns))]) c.hubScans))
    , ("login", JObject (case address of
        Unaddressed => login
        AddressedBy d => ("contractId", JString (digestHex d)) :: login)) ]

||| The hub as its generated module exports it (packages/run's Hub, its login packages/run's HubLogin).
export
hubJson : Hub -> Json
hubJson h =
  let l = h.hubLogin in
  hubJsonAt (AddressedBy l.hubMember) h.hubRoot h.hubStatements l.hubRole l.hubSlaMillis l.hubDiagnose

||| The hub of the installation at `root`, from the two functions its install mints (`poll`, `gc`), the bound route
||| columns of each scan the poll polls, in its order, and the deadline of its rounds: the functions' calls (and the
||| call gate, the root's); its login `<root>__hub`, whose member of the installation contract is the SHA-256 (a
||| login's domain, "grizzle.contract.v1") of the hub's JSON but the member itself, so the member is the content
||| address of every statement and fact its runtime binds; and the fence's diagnosis, a login's (Program.diagnoseStmt).
export
hubOf : RootName -> (poll, gc : HubFunction) -> List Nat -> PositiveInt -> Hub
hubOf root poll gc scans sla =
  let calls = MkHubCalls (callOf root WatchPollFn poll) (callOf root WatchGcFn gc) (map MkHubScan scans)
      role = spell (HubRole root)
      diagnose = diagnoseStmt root
      text = printJson (hubJsonAt Unaddressed root calls role sla diagnose)
      member = sha256Domain (digestDomain "grizzle.contract.v1" Refl) (bytesFromUtf8 text) in
  MkHub root calls (MkHubLogin role member sla diagnose)

||| An installation's watch hub as its install holds it: none where no watch scans a relation, or the hub its runtime
||| serves (Emit.Hub.hubOf) with the objects it runs on, made together from one pair of functions, so the module's calls
||| are of the functions the install mints.
public export
data HubInstall : (0 ev : Evidence) -> Type where
  NoHub : HubInstall ev
  HubInstalled : Hub -> List (DbObject ev) -> HubInstall ev

||| The objects a hub runs on (none without one).
export
hubInstallObjects : HubInstall ev -> List (DbObject ev)
hubInstallObjects NoHub = []
hubInstallObjects (HubInstalled _ os) = os

||| The hub a runtime serves, where there is one.
export
watchHubOf : HubInstall ev -> WatchHub
watchHubOf NoHub = Unwatched
watchHubOf (HubInstalled h _) = Watched h
