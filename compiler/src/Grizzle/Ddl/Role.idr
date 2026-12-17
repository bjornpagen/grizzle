module Grizzle.Ddl.Role

-- The installation's roles and the one way to name one where its kind matters.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name

%default total

-- Roles -------------------------------------------------------------------------------------------------------------

-- A login is LOGIN NOINHERIT NOBYPASSRLS; every other role NOLOGIN NOINHERIT NOBYPASSRLS. The internals role owns
-- the installation functions a login calls and holds privileges on the internals tables alone. The psql login is the
-- installation's read-only login for one-off reads: LOGIN, a member of no role (a membership names a LoginRole), its
-- privileges SELECT on the reader views and EXECUTE on the reader functions alone; the reader owner owns those views
-- and functions and holds SELECT on the tables they read, nothing else. The publisher role owns the source views of
-- the installation's publications, holding SELECT on the columns they project; the import role owns the barrier views
-- over its imports, holding SELECT on the source views offered to it (Neon barrier-1 verdicts Q1, Q2).
public export
data RoleKind = LoginRole | ReadRole | WriterRole | MaintainerRole | PolicyReaderRole | InternalsRole
              | PsqlLoginRole | ReaderOwnerRole | PublisherRole | ImportRole

||| A psql login's session bounds: its CONNECTION LIMIT and the statement timeout PostgreSQL enforces on its sessions
||| in milliseconds (`ALTER ROLE ... SET statement_timeout = <ms>`).
public export
record PsqlSession where
  constructor MkPsqlSession
  connections : ConnLimit
  statementTimeoutMillis : PositiveInt

export
Eq PsqlSession where
  a == b = a.connections == b.connections && a.statementTimeoutMillis.value == b.statementTimeoutMillis.value

||| What a role of a kind states of its sessions: a login role its CONNECTION LIMIT, a psql login its CONNECTION LIMIT
||| and statement timeout, every other role nothing (a NOLOGIN role opens no session), so no login is created unbounded
||| and no other role carries limits it could not use.
public export
Connections : RoleKind -> Type
Connections LoginRole = ConnLimit
Connections PsqlLoginRole = PsqlSession
Connections _ = ()

public export
record RoleObj where
  constructor MkRoleObj
  name : SqlIdent
  kind : RoleKind
  connections : Connections kind

||| The kinds that log in, whose roles hold a CONNECTION LIMIT.
public export
data LoginKind : RoleKind -> Type where
  IsLoginRole : LoginKind LoginRole
  IsPsqlLogin : LoginKind PsqlLoginRole

||| A login's CONNECTION LIMIT, read off its role object.
export
loginLimit : (r : RoleObj) -> (0 _ : LoginKind r.kind) -> ConnLimit
loginLimit (MkRoleObj _ LoginRole c) IsLoginRole = c
loginLimit (MkRoleObj _ PsqlLoginRole s) IsPsqlLogin = s.connections

||| Server-side idle-session backstop emitted on every LoginRole (`ALTER ROLE ... SET idle_session_timeout`),
||| in milliseconds. Every login role also pins `default_transaction_isolation = 'read committed'` (Ddl.Print) so
||| no server default can leak SERIALIZABLE onto a login's sessions.
|||
||| @limitKind provisional
||| @owner Grizzle.Ddl.Role (login role session timeouts)
||| @unit milliseconds
||| @scope one PostgreSQL backend signed in as a LoginRole, idle outside a transaction
||| @guards orphaned connections leaked by frozen or killed Freezable hosts holding slots of the login's CONNECTION LIMIT until TCP keepalive (~2h)
||| @measure observe connect-to-BEGIN and intra-instance handoff latency under peak serverless GC jitter across Node/Cloudflare deployments; keep the smallest bound with 10x headroom
||| @origin SWAT F21b (2026-12-15)
||| @recorded 2026-12-15
export
loginIdleSessionTimeoutMillis : Nat
loginIdleSessionTimeoutMillis = 30000

||| Server-side idle-in-transaction backstop emitted on every LoginRole (`ALTER ROLE ... SET idle_in_transaction_session_timeout`),
||| in milliseconds.
|||
||| @limitKind provisional
||| @owner Grizzle.Ddl.Role (login role session timeouts)
||| @unit milliseconds
||| @scope one PostgreSQL backend signed in as a LoginRole, idle inside an open transaction
||| @guards orphaned transactions leaked by frozen or killed Freezable hosts holding row/advisory locks and xid horizons until TCP keepalive (~2h)
||| @measure observe inter-round-trip JS encode/group pauses on worst-case nested reads and binary COPY loads under GC load; keep the smallest bound with 10x headroom
||| @origin SWAT F21b (2026-12-15)
||| @recorded 2026-12-15
export
loginIdleInTransactionTimeoutMillis : Nat
loginIdleInTransactionTimeoutMillis = 30000

||| Default `statement_timeout` (milliseconds) applied when reading pre-v6 snapshots whose `psqlLogins` lacked an
||| explicit `statementTimeoutMillis` member (matching `packages/schema/src/program.ts` `defaultPsqlStatementTimeoutMillis`).
|||
||| @limitKind provisional
||| @owner Grizzle.Ddl.Role (psql login statement timeout default)
||| @unit milliseconds
||| @scope one PostgreSQL backend signed in as a PsqlLoginRole upgraded from a pre-v6 snapshot
||| @guards runaway ad-hoc SELECT queries on read-only psql logins that predate explicit per-login statement_timeout
||| @measure observe interactive psql and read-only MCP SQL query latencies on production replicas; keep the smallest bound covering legitimate analytical reads
||| @origin SWAT MCP-READER v5 snapshot carry-forward (2026-12-17)
||| @recorded 2026-12-17
export
defaultPsqlStatementTimeoutMillis : Nat
defaultPsqlStatementTimeoutMillis = 30000

-- A role named where its kind matters (grants, owners, callers, policies, memberships): taken only from the RoleObj
-- that creates it, so its kind is the kind it was created as.
export
data RoleRef : RoleKind -> Type where
  MkRoleRef : SqlIdent -> RoleRef k

export
roleRef : (r : RoleObj) -> RoleRef r.kind
roleRef r = MkRoleRef r.name

export
roleIdent : RoleRef k -> SqlIdent
roleIdent (MkRoleRef n) = n

||| An installation's publisher role and import role, each one object per installation, spelled from its root.
export
publisherRoleObj : RootName -> RoleObj
publisherRoleObj root = MkRoleObj (spell (Grizzle.Name.PublisherRole root)) PublisherRole ()

export
importRoleObj : RootName -> RoleObj
importRoleObj root = MkRoleObj (spell (Grizzle.Name.ImportRole root)) ImportRole ()

||| An installation's publisher and import roles where their kind matters, spelled as their objects create them.
export
publisherRole : RootName -> RoleRef PublisherRole
publisherRole root = MkRoleRef (spell (Grizzle.Name.PublisherRole root))

export
importRole : RootName -> RoleRef ImportRole
importRole root = MkRoleRef (spell (Grizzle.Name.ImportRole root))

||| An installation's login role and psql login where their kind matters (a CONNECT grant read back from its key, a
||| function's callers), spelled as their objects create them: a reference names the role, never its CONNECTION LIMIT.
export
loginRoleRef : RootName -> IdentName -> RoleRef LoginRole
loginRoleRef root u = MkRoleRef (spell (Grizzle.Name.LoginRole root u))

||| The watch hub's login of the installation `root` (Ddl.Objects.hubObjects), a login as a declared one is.
export
hubRoleRef : RootName -> RoleRef LoginRole
hubRoleRef root = MkRoleRef (spell (Grizzle.Name.HubRole root))

export
psqlLoginRef : RootName -> IdentName -> RoleRef PsqlLoginRole
psqlLoginRef root u = MkRoleRef (spell (Grizzle.Name.PsqlLoginRole root u))

||| A principal's role of kind k in installation `root` (Neon barrier-1 verdict Q1.1): minted only from the root and the
||| principal's name by the spelling the install creates that role under, so a grant or a barrier view naming it names
||| that principal's role of that installation, never another's.
export
data PrincipalRoleRef : (0 root : RootName) -> (0 u : IdentName) -> RoleKind -> Type where
  MkPrincipalRoleRef : RoleRef k -> PrincipalRoleRef root u k

export
principalRead : (root : RootName) -> (u : IdentName) -> PrincipalRoleRef root u ReadRole
principalRead root u = MkPrincipalRoleRef (MkRoleRef (spell (Grizzle.Name.ReadRole root u)))

export
principalWriter : (root : RootName) -> (u : IdentName) -> PrincipalRoleRef root u WriterRole
principalWriter root u = MkPrincipalRoleRef (MkRoleRef (spell (Grizzle.Name.WriterRole root u)))

export
principalRole : PrincipalRoleRef root u k -> RoleRef k
principalRole (MkPrincipalRoleRef r) = r

-- A login reaches a read role by SET ROLE only (GRANT r TO login WITH INHERIT FALSE, SET TRUE); the kinds differ, so
-- no role is a member of itself and no login enters a writer, maintainer or internals role.
public export
record MembershipObj where
  constructor MkMembershipObj
  readRole : RoleRef ReadRole
  login    : RoleRef LoginRole


-- The grizzle roles ---------------------------------------------------------------------------------------------------

-- Each grizzle role (a principal, by its declaration's path) has a read role its login enters and a writer role
-- owning its write functions. Both role objects and both references come from one record, so the roles a function
-- names are the roles the install creates.
public export
record GrizzleRole where
  constructor MkGrizzleRole
  path   : DeclPath
  read   : SqlIdent
  writer : SqlIdent

export
readRoleObj : GrizzleRole -> RoleObj
readRoleObj g = MkRoleObj g.read ReadRole ()

export
writerRoleObj : GrizzleRole -> RoleObj
writerRoleObj g = MkRoleObj g.writer WriterRole ()

||| The installation's grizzle roles by their principal's path.
export
record DdlRoles where
  constructor MkDdlRoles
  byPath : TotalMap DeclPath GrizzleRole

export
ddlRoles : List GrizzleRole -> DdlRoles
ddlRoles gs = MkDdlRoles (mapFromList (map (\g => (g.path, g)) gs))

export
grizzleRoles : DdlRoles -> List GrizzleRole
grizzleRoles r = map snd (mapToList r.byPath)

||| A principal's read and writer roles; Missing for a path that names no grizzle role (an internal error at its
||| caller: every proved program's principal is one).
export
rolesOf : DdlRoles -> DeclPath -> Lookup (RoleRef ReadRole, RoleRef WriterRole)
rolesOf r p = case lookupMap p r.byPath of
  Found g => Found (roleRef (readRoleObj g), roleRef (writerRoleObj g))
  Missing => Missing
