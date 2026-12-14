||| A coordinated migration of one database: every installation it holds migrated in ONE transaction, so a publisher's
||| breaking change and its readers' repairs commit together or not at all, and a partial plan cannot be expressed.
|||
||| The installations' next generations (each one's published relations and the reads its checker resolved, never
||| written by hand) are admitted as one candidate and checked as a transition from the committed one, against the
||| inventory the database itself supplies (Migrate.Installation `checkInventory`): every reader's every read is
||| re-resolved against its publisher's NEXT published relations, so a publisher change that breaks a reader whose
||| repair is not in the same request is refused there, typed (Unavailable, Incompatible), and a fresh database (no
||| committed generation, no old reader) passes through the very same check. Each installation's own part is its
||| drafted migration (Migrate.Draft) from its committed snapshot; the plan that runs is all of their changes in one
||| transaction, publishers' before readers', and it is verified as exactly that transaction (Migrate.Verified over
||| every installation's previous and next objects), so what is proved is what prints. Each installation's folder
||| keeps its own files and is recorded in its own history inside that transaction.
module Grizzle.Migrate.Coordinated

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.ViewIdentity
import Grizzle.Migrate.RoleCatalog
import Grizzle.Migrate.Verified
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Live
import Grizzle.Check.Published

%default total

||| One installation's request: its committed history, its next generation (derived from its checked reads and
||| publications), the objects its accepted schema installs, and the author's authorization for it.
public export
record Request (0 lockEv : DeclPath -> List LockKey -> Type) where
  constructor MkRequest
  prior         : Previous
  generation    : Generation
  goal          : Target lockEv
  authorization : MigrationAuth

||| One installation's part of a coordinated migration: its request and its own draft.
public export
record Part (0 lockEv : DeclPath -> List LockKey -> Type) where
  constructor MkPart
  request : Request lockEv
  draft   : Draft request.prior request.goal

||| The changes a part contributes to the one transaction (none for a part that writes no folder).
public export
partChanges : Part lockEv -> List (DdlChange lockEv)
partChanges p = case p.draft of
  Drafted plan _ _ => neToList plan
  _ => []

||| Every installation's previous objects, and their next ones, in the parts' order.
public export
allPrevious : List (Part lockEv) -> List StoredObject
allPrevious = concatMap (\p => previousObjects p.request.prior)

public export
allNext : List (Part lockEv) -> List StoredObject
allNext = concatMap (\p => nextObjects p.request.prior p.request.goal)

public export
allChanges : List (Part lockEv) -> List (DdlChange lockEv)
allChanges = concatMap partChanges

||| Why a coordinated migration is refused: the installations do not form a valid transition (a reader's read no longer
||| resolves against its publisher's next publications, a root missing or repeated, a successor not adjacent), an
||| installation's own draft is refused, or the one transaction does not verify.
public export
data CoordinationError : Type where
  Installations : InstallationError -> CoordinationError
  ||| Readers and publishers form a cycle: no order puts every publisher before its readers.
  ReadCycle     : NonEmpty RootName -> CoordinationError
  Drafts        : NonEmpty Refusal -> CoordinationError
  Locks         : NonEmpty Unsafety -> CoordinationError
  Views         : ViewFailure -> CoordinationError
  Roles         : RoleFault -> CoordinationError
  ||| A live reader (a leased or rollback-eligible generation) whose reads the next publications no longer serve: the
  ||| change is refused until that generation is fenced and drained (Migrate.Live, the one rule).
  LiveReaders   : NonEmpty LiveBroken -> CoordinationError
  ||| No installation's schema changes any installed object: there is no transaction to run.
  NothingToApply : CoordinationError
  ||| A request's generation names another installation than its target.
  RootMismatch  : (generation : RootName) -> (target : RootName) -> CoordinationError
  Fault         : Ice -> CoordinationError

||| Each installation's NEXT published catalog: what its request's generation publishes, the one catalog a live reader
||| is re-resolved against.
public export
nextCatalogs : List (Request lockEv) -> List TargetCatalog
nextCatalogs = map (\r => targetCatalog r.goal.root r.generation.published)

||| A coordinated migration of one database: the inventory-complete transition, every installation's part (publishers
||| before their readers), and the proof that all their changes, as one transaction, keep locks, views and roles.
||| Built only by `coordinate`.
export
data Coordinated : Inventory -> List LiveReader -> (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  MkCoordinated : (complete : Complete inv) -> (parts : List (Part lockEv))
               -> (0 plan : NonEmpty (DdlChange lockEv)) -> (0 same : allChanges parts = neToList plan)
               -> (0 ok : Verified (allPrevious parts) (allNext parts) Graph.noRenames [InOne plan])
               -> (live : LiveEvidence (nextCatalogs (map (.request) parts)) readers)
               -> Coordinated inv readers lockEv

||| The transition a coordinated migration carries.
export
transition : Coordinated inv readers lockEv -> Transition
transition (MkCoordinated c _ _ _ _ _) = checkedTransition c

||| Every live reader's evidence: one fresh resolution per live read against the next publications.
export
liveEvidence : Coordinated inv readers lockEv -> List LiveBinding
liveEvidence (MkCoordinated _ _ _ _ _ l) = liveBindings l

||| Each installation's folder files, publishers before readers; an installation whose draft writes no folder has none.
export
folders : Coordinated inv readers lockEv -> List (RootName, List FolderFile)
folders (MkCoordinated _ parts _ _ _ _) = map (\p => (p.request.goal.root, draftFiles p.draft)) parts

-- Publishers before readers: the order of the target candidate's read edges (publisher -> reader), least root first
-- among the ready, or the cycle.
ordered : List (Request lockEv) -> List ReadEdge -> Either CoordinationError (List (Request lockEv))
ordered rs edges =
  let byRoot = mapFromList (map (\r => (r.goal.root, r)) rs)
      pairs = map (\e => withReadEdge e (\c, p, _, _, _ => (p.root, c.root))) edges in
  case topoSort (graphFromEdges (map (\r => r.goal.root) rs) pairs) of
    Ordered roots => Right (concatMap (\k => case lookupMap k byRoot of { Found r => [r]; Missing => [] }) roots)
    Cyclic c => Left (ReadCycle c)

drafted : (0 pg : Pg19Assumed) -> Request lockEv -> Outcome (Part lockEv)
drafted pg r = mapOutcome (MkPart r) (draft pg r.prior r.goal r.authorization)

-- Every part, or every installation's refusals.
partsOf : (0 pg : Pg19Assumed) -> List (Request lockEv) -> Either CoordinationError (List (Part lockEv))
partsOf pg rs = case gatherAll (drafted pg) rs of
  Done ps => Right ps
  Refused fs => Left (Drafts fs)
  Internal ice => Left (Fault ice)

-- The one transaction verified; a database whose installations all write nothing has no transaction to verify.
verifiedAll : (0 pg : Pg19Assumed) -> Complete inv -> (parts : List (Part lockEv))
           -> LiveEvidence (nextCatalogs (map (.request) parts)) readers -> Either CoordinationError (Coordinated inv readers lockEv)
verifiedAll pg c parts live with (allChanges parts) proof same
  _ | [] = Left NothingToApply
  _ | (x :: xs) =
    case decideMigration (axiomHolds pg AxDdlLockTable) (allPrevious parts) (allNext parts) Graph.noRenames [InOne (MkNonEmpty x xs)] of
      MigrationPasses ok => Right (MkCoordinated c parts (MkNonEmpty x xs) same ok live)
      LocksRejected us => Left (Locks us)
      ViewsRejected v => Left (Views v)
      RolesRejected r => Left (Roles r)

||| A coordinated migration of one database, or why it is refused: the committed candidate (every installation's
||| committed generation; `admit []` for a fresh database), the inventory the database supplies, and every
||| installation's request (each installed root and each declared addition once). The requests' generations are
||| admitted and checked as the transition from the committed candidate, which re-resolves every reader's reads against
||| the next publications; then each installation drafts its part, and all the parts' changes, publishers first, are
||| verified as one transaction. Every live reader (a leased generation, or one still rollback-eligible: the caller
||| lists both, by the same rule) must still resolve against the next publications (Migrate.Live), or the change is
||| refused (LiveReaders) until that generation is fenced and drained: never a silent drop of what it reads.
export
coordinate : (0 pg : Pg19Assumed) -> (inv : Inventory) -> (committed : Candidate) -> List (Request lockEv)
          -> (readers : List LiveReader) -> Either CoordinationError (Coordinated inv readers lockEv)
coordinate pg inv committed rs readers = do
  traverse_ (\r => let g = (versionOf r.generation).root in
                     if g == r.goal.root then Right () else Left (RootMismatch g r.goal.root)) rs
  c <- either (Left . Installations) Right (checkInventory inv committed (map (.generation) rs))
  order <- ordered rs (readDependencies (after (checkedTransition c)))
  parts <- partsOf pg order
  live <- either (Left . LiveReaders) Right (checkLive (nextCatalogs (map (.request) parts)) readers)
  verifiedAll pg c parts live
