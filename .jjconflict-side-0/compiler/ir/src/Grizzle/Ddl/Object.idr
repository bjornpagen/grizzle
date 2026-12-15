module Grizzle.Ddl.Object

-- The data of every object an installation's DDL creates. The types make PostgreSQL 19's refusals and grizzle's
-- rules unrepresentable where a shape can: no FOR ALL or implicit WITH CHECK policy, no policy or grant to a role of
-- the wrong kind, no table write privilege for a login or read role, no SECURITY DEFINER function without its owner
-- of the right kind, more than 100 arguments (RETURNS TABLE columns counted), a keyless table, a second primary key,
-- an index shape its access method refuses, a referential action on a PERIOD foreign key, or a foreign key whose
-- two column lists differ in length. A write or apply function is its own kind of object, minted only from a FnSpec
-- at the installation's lock proof type, so nothing polymorphic downstream can forge, drop or swap one.

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Data.Nat
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Nat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function

%default total

-- Types -------------------------------------------------------------------------------------------------------------

-- A check over VALUE (a domain's) or over one column (a table's refinement CHECK), unnamed: its name is where it
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- stands. A pattern is its ARE text, written only by Regex.Ir's printAre (`VALUE ~ '<ARE>'`, a search).
public export
data CheckPred : Type where
  PatternCheck   : (are : String) -> (0 noNul : hasNul are = False) -> CheckPred
  ByteBoundCheck : (bytes : Nat) -> CheckPred                  -- octet_length(VALUE) <= bytes
  NfcCheck       : CheckPred                                   -- VALUE IS NFC NORMALIZED
  IntegralCheck  : CheckPred                                   -- scale(VALUE) = 0: an integer, a fraction refused
  PredCheck      : SqlExpr NotNull -> CheckPred                -- a declared check over VALUE
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- stands. A pattern is a PredCheck over its ARE (Regex.Are's printAre, `VALUE ~ '<ARE>'`, a search).
public export
data CheckPred : Type where
  ByteBoundCheck : (bytes : Nat) -> CheckPred                  -- octet_length(VALUE) <= bytes
  ByteLengthCheck : (bytes : Nat) -> CheckPred                 -- octet_length(VALUE) = bytes (a digest's exact width)
  NfcCheck       : CheckPred                                   -- VALUE IS NFC NORMALIZED
  IntegralCheck  : CheckPred                                   -- scale(VALUE) = 0: an integer, a fraction refused
  PredCheck      : SqlExpr 0 NotNull -> CheckPred                -- a declared check over VALUE
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
record NamedCheck where
  constructor MkNamedCheck
  name : SqlIdent
  pred : CheckPred

-- A domain: NOT NULL always, the type of function parameters and composite fields.
public export
record DomainObj where
  constructor MkDomainObj
  name   : QualIdent
  base   : SqlType
  checks : List NamedCheck

public export
record CompositeObj where
  constructor MkCompositeObj
  name   : QualIdent
  fields : NonEmpty CompositeField

-- Tables ------------------------------------------------------------------------------------------------------------

public export
data ColumnFill : Type where
  Supplied        : ColumnFill
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  GeneratedStored : SqlExpr NotNull -> ColumnFill   -- GENERATED ALWAYS AS (expr) STORED
=======
  GeneratedStored : SqlExpr 0 NotNull -> ColumnFill   -- GENERATED ALWAYS AS (expr) STORED
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  GeneratedStored : SqlExpr 0 NotNull -> ColumnFill   -- GENERATED ALWAYS AS (expr) STORED
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  GeneratedStored : SqlExpr 0 NotNull -> ColumnFill   -- GENERATED ALWAYS AS (expr) STORED
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  GeneratedStored : SqlExpr 0 NotNull -> ColumnFill   -- GENERATED ALWAYS AS (expr) STORED
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A column, NOT NULL under a Name-derived constraint name (the name an online NOT NULL added later carries). A
-- staging table's transaction column is its own form: xid8, DEFAULT pg_current_xact_id().
public export
data ColumnObj : Type where
  StoredColumn : (name : SqlIdent) -> (type : SqlType) -> (notNull : SqlIdent) -> ColumnFill -> ColumnObj
  XactColumn   : (name : SqlIdent) -> (notNull : SqlIdent) -> ColumnObj

export
columnName : ColumnObj -> SqlIdent
columnName (StoredColumn n _ _ _) = n
columnName (XactColumn n _)       = n

public export
data Persistence = Logged | Unlogged

-- A key of at most 32 columns (INDEX_MAX_KEYS); a temporal key's last column a range held WITHOUT OVERLAPS.
public export
data KeyShape : Type where
  PlainKey    : (cols : NonEmpty SqlIdent) -> (0 fits : (neLength cols <= 32) = True) -> KeyShape
  TemporalKey : (cols : List SqlIdent) -> (period : SqlIdent) -> (0 fits : (S (length cols) <= 32) = True) -> KeyShape

-- Where a column's check comes from: its refinement type (a 23514 maps back to it) or its attribute's own type.
public export
data CheckOrigin : Type where
  FromRefinement    : QualIdent -> CheckOrigin
  FromAttributeType : CheckOrigin

-- A table's other constraints; its primary key is a field of the table, so it has exactly one. A column holds its
-- base type and each check of its type stands on the table as a named CHECK, VALUE read as the column, so columns
-- and refinements change online.
public export
data TableConstraint : Type where
  UniqueKey   : (name : SqlIdent) -> KeyShape -> TableConstraint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  RowCheck    : (name : SqlIdent) -> SqlExpr NotNull -> TableConstraint
  ColumnCheck : (name : SqlIdent) -> (column : SqlIdent) -> CheckOrigin -> CheckPred -> TableConstraint

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  RowCheck    : (name : SqlIdent) -> SqlExpr 0 NotNull -> TableConstraint
  ColumnCheck : (name : SqlIdent) -> (column : SqlIdent) -> CheckOrigin -> CheckPred -> TableConstraint

||| What fills a table in the transaction that creates it: nothing (its rows are written: a base relation's, an
||| internal one's), or the rows of a stored derived relation's definition (Analysis.Storage), its planned read of every
||| row (Plan.Catalogue plannedFills), inserted right after the table is created and after every relation it reads, so a
||| stored relation created over populated relations holds its definition's rows from its first commit. `reads` are the
||| tables the statement reads (the table follows them).
public export
data TableFill : Type where
  Written : TableFill
  FilledBy : (reads : List QualIdent) -> SelectStmt 0 -> TableFill

||| A stored derived relation's fill as the planner planned it (Plan.Catalogue plannedFills): the relation, the
||| relations its statement reads, and the statement, every row of its definition in heading order.
public export
record PlannedFill where
  constructor MkPlannedFill
  relation : QualName
  reads : List QualName
  select : SelectStmt 0

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How full a table's pages are filled before a row goes to a new one: PostgreSQL's default (every page full), or
||| to a fillfactor below it, leaving room on each page for a new version of its rows (a rank index's node table, Sql.Rank,
||| whose counts change in place), at least HEAP_MIN_FILLFACTOR (10) and below 100.
public export
data PageFill : Type where
  FullPages : PageFill
  FillTo : (percent : Nat) -> (0 least : LTE 10 percent) -> (0 below : LT percent 100) -> PageFill

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Every table is a heap table (the printer prints USING heap).
public export
record TableObj where
  constructor MkTableObj
  name        : QualIdent
  persistence : Persistence
  columns     : NonEmpty ColumnObj
  primaryKey  : (SqlIdent, KeyShape)
  constraints : List TableConstraint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  fill        : TableFill
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  fill        : TableFill
  pages       : PageFill
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  fill        : TableFill
  pages       : PageFill
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  fill        : TableFill
  pages       : PageFill
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data OnDelete = NoAction | Cascade

-- Foreign keys stand apart from their tables (mutual inclusion dependencies need no order among tables). Columns are
-- paired, so both sides have one length; PostgreSQL 19 refuses a referential action on a PERIOD foreign key. Every
-- one is NOT DEFERRABLE: a native key exists only onto a key target; an inclusion checked at commit is a constraint check.
public export
data RefShape : Type where
  PlainRef  : (pairs : NonEmpty (SqlIdent, SqlIdent)) -> (0 fits : (neLength pairs <= 32) = True) -> OnDelete
           -> RefShape
  PeriodRef : (pairs : List (SqlIdent, SqlIdent)) -> (period : SqlIdent) -> (targetPeriod : SqlIdent)
           -> (0 fits : (S (length pairs) <= 32) = True) -> RefShape

public export
record ForeignKeyObj where
  constructor MkForeignKeyObj
  name     : SqlIdent
  table    : QualIdent
  target   : QualIdent
  shape    : RefShape

-- Indexes: each access method's shape as PostgreSQL 19 admits it (unique, multicolumn and INCLUDE only where the
-- method supports them; at most 32 columns).
public export
data OpClass : Type where
  DefaultOpClass : OpClass
  NamedOpClass   : QualIdent -> OpClass

public export
data IndexKey : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  KeyColumn : SqlIdent -> OpClass -> IndexKey
  KeyExpr   : SqlExpr NotNull -> OpClass -> IndexKey
=======
  ||| A column, in its stored direction (descending where an order mixing directions walks the index as one).
  KeyColumn : SqlIdent -> OpClass -> SortDir -> IndexKey
  KeyExpr   : SqlExpr 0 NotNull -> OpClass -> IndexKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A column, in its stored direction (descending where an order mixing directions walks the index as one).
  KeyColumn : SqlIdent -> OpClass -> SortDir -> IndexKey
  KeyExpr   : SqlExpr 0 NotNull -> OpClass -> IndexKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A column, in its stored direction (descending where an order mixing directions walks the index as one).
  KeyColumn : SqlIdent -> OpClass -> SortDir -> IndexKey
  KeyExpr   : SqlExpr 0 NotNull -> OpClass -> IndexKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A column, in its stored direction (descending where an order mixing directions walks the index as one).
  KeyColumn : SqlIdent -> OpClass -> SortDir -> IndexKey
  KeyExpr   : SqlExpr 0 NotNull -> OpClass -> IndexKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data Uniqueness = UniqueIndex | NonUniqueIndex

public export
data IndexSpec : Type where
  BtreeIndex : Uniqueness -> (keys : NonEmpty IndexKey) -> (include : List SqlIdent)
            -> (0 fits : (neLength keys + length include <= 32) = True) -> IndexSpec
  HashIndex  : IndexKey -> IndexSpec
  GistIndex  : (keys : NonEmpty IndexKey) -> (include : List SqlIdent)
            -> (0 fits : (neLength keys + length include <= 32) = True) -> IndexSpec
  GinIndex   : (keys : NonEmpty IndexKey) -> (0 fits : (neLength keys <= 32) = True) -> IndexSpec

public export
data IndexRows : Type where
  AllRows : IndexRows
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Partial : SqlExpr NotNull -> IndexRows
=======
  Partial : SqlExpr 0 NotNull -> IndexRows
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Partial : SqlExpr 0 NotNull -> IndexRows
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Partial : SqlExpr 0 NotNull -> IndexRows
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Partial : SqlExpr 0 NotNull -> IndexRows
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
record IndexObj where
  constructor MkIndexObj
  name  : SqlIdent
  table : QualIdent
  spec  : IndexSpec
  rows  : IndexRows

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- A computed derived relation; the printer always prints security_invoker and security_barrier.
public export
record ViewObj where
  constructor MkViewObj
  name  : QualIdent
  query : SelectStmt
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Grants and RLS ----------------------------------------------------------------------------------------------------

-- The role kinds that may hold a table write privilege: a writer role (its programs' tables), the maintainer
-- (stored derived tables), the internals role (the internals tables).
public export
data TableWriter : RoleKind -> Type where
  WriterWrites     : TableWriter WriterRole
  MaintainerWrites : TableWriter MaintainerRole
  InternalsWrites  : TableWriter InternalsRole

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
-- One object per PostgreSQL privilege. A column grant survives any change to the other columns.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- One object per PostgreSQL privilege. A column grant survives any change to the other columns.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- One object per PostgreSQL privilege. A column grant survives any change to the other columns.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- One object per PostgreSQL privilege. A column grant survives any change to the other columns.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Grants by grantee kind: any role SELECT and USAGE; a read role column INSERT on a staging table (its loads' COPY);
-- table writes only with a TableWriter. EXECUTE is a function's callers.
public export
data GrantObj : RoleKind -> Type where
  GrantUsage              : SqlIdent -> RoleRef k -> GrantObj k
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  GrantSelect             : QualIdent -> NonEmpty SqlIdent -> RoleRef k -> GrantObj k
  GrantStagingTableInsert : QualIdent -> NonEmpty SqlIdent -> RoleRef ReadRole -> GrantObj ReadRole
  GrantInsert             : TableWriter k -> QualIdent -> NonEmpty SqlIdent -> RoleRef k -> GrantObj k
  GrantUpdate             : TableWriter k -> QualIdent -> NonEmpty SqlIdent -> RoleRef k -> GrantObj k
  GrantDelete             : TableWriter k -> QualIdent -> RoleRef k -> GrantObj k
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  GrantSelect             : QualIdent -> SqlIdent -> RoleRef k -> GrantObj k
  GrantStagingTableInsert : QualIdent -> SqlIdent -> RoleRef ReadRole -> GrantObj ReadRole
  GrantInsert             : TableWriter k -> QualIdent -> SqlIdent -> RoleRef k -> GrantObj k
  GrantUpdate             : TableWriter k -> QualIdent -> SqlIdent -> RoleRef k -> GrantObj k
  GrantDelete             : TableWriter k -> QualIdent -> RoleRef k -> GrantObj k
  ||| CONNECT on the installation's database (the one the statement runs in), to a login and to nothing else: a
  ||| database whose PUBLIC lost CONNECT (an earlier installation's least privilege) admits exactly the declared logins.
  GrantConnect            : RoleRef LoginRole -> GrantObj LoginRole
  ||| SELECT on the call gate (a view of no rows, Migrate.AdminFunctions), to a login, for its LOCK ... IN ACCESS SHARE MODE
  ||| (PostgreSQL 19 lockcmds.c: SELECT permits ACCESS SHARE; a column grant does not), which every call takes right
  ||| after BEGIN, before its prologue (Program.callGate). Never a table's.
  GrantLockShare          : QualIdent -> RoleRef LoginRole -> GrantObj LoginRole

||| A view's security (Neon barrier-1 verdict Q1.3): an invoker view reads as its caller (security_invoker, and
||| security_barrier so no caller's leaky qual runs before its own); a barrier view reads as its owner (security_barrier
||| alone), its owner the one role holding SELECT on what it reads: a publisher's source view over its own relation,
||| or a consumer's barrier view over a publisher's source view.
public export
data ViewSecurity = InvokerView | SourceBarrierView | ConsumerBarrierView | CallGateView

||| Who owns a view of each security: an invoker view is the installer's (its reads are its caller's); a source view
||| its installation's publisher role; a consumer barrier view its installation's import role. A barrier view is
||| created as its owner (Ddl.Print), so PostgreSQL checks the owner's reach when it is made; `reach` is the grants
||| that creation relies on (its USAGE and SELECT on what it reads), so the view is ordered after them (Ddl.Graph).
public export
data ViewOwner : ViewSecurity -> Type where
  InstallerOwns : ViewOwner InvokerView
  PublisherOwns : RoleRef PublisherRole -> (reach : List (GrantObj PublisherRole)) -> ViewOwner SourceBarrierView
  ImporterOwns  : RoleRef ImportRole -> (reach : List (GrantObj ImportRole)) -> ViewOwner ConsumerBarrierView
  ||| The call gate (Migrate.AdminFunctions.callGate): the installer's, as the accepted contracts it reads over are, so a
  ||| login's LOCK of it in ACCESS SHARE mode locks the accepted contracts with the owner's reach (PostgreSQL 19
  ||| lockcmds.c LockViewRecurse checks a view's base relations as its owner unless it is security_invoker).
  GateOwns      : ViewOwner CallGateView

public export
record ViewObj where
  constructor MkViewObj
  name     : QualIdent
  security : ViewSecurity
  owner    : ViewOwner security
  query    : SelectStmt 0
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data PolicyCommand = ForSelect | ForInsert | ForUpdate | ForDelete

-- Who a policy of each command may be for: read, policy reader, maintainer and writer roles read; only writer
-- and maintainer roles write; never a login.
public export
data PolicyGrantee : PolicyCommand -> RoleKind -> Type where
  ReadsAsRead         : PolicyGrantee ForSelect ReadRole
  ReadsAsPolicyReader : PolicyGrantee ForSelect PolicyReaderRole
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  WriterCommand       : PolicyGrantee c WriterRole
  MaintainerCommand   : PolicyGrantee c MaintainerRole
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The reader owner reads every row of a table a reader entry reads (Ddl.Reader): its entries state the rows.
  ReadsAsReaderOwner  : PolicyGrantee ForSelect ReaderOwnerRole
  WriterCommand       : PolicyGrantee c WriterRole
  MaintainerCommand   : PolicyGrantee c MaintainerRole
  ||| The internals role reads and writes what a stored relation's maintenance does (Lower.Program), every row.
  InternalsCommand    : PolicyGrantee c InternalsRole
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Per command, UPDATE stating both USING and WITH CHECK.
public export
data RlsClauses : PolicyCommand -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  SelectUsing      : SqlExpr NotNull -> RlsClauses ForSelect
  InsertCheck      : SqlExpr NotNull -> RlsClauses ForInsert
  UpdateUsingCheck : SqlExpr NotNull -> SqlExpr NotNull -> RlsClauses ForUpdate
  DeleteUsing      : SqlExpr NotNull -> RlsClauses ForDelete
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  SelectUsing      : SqlExpr 0 NotNull -> RlsClauses ForSelect
  InsertCheck      : SqlExpr 0 NotNull -> RlsClauses ForInsert
  UpdateUsingCheck : SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> RlsClauses ForUpdate
  DeleteUsing      : SqlExpr 0 NotNull -> RlsClauses ForDelete
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data RlsPolicyObj : Type where
  MkRlsPolicyObj : (name : SqlIdent) -> (table : QualIdent) -> (c : PolicyCommand) -> (k : RoleKind)
                -> PolicyGrantee c k -> RoleRef k -> RlsClauses c -> RlsPolicyObj

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data DbObject : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  DbSchema        : SqlIdent -> DbObject lockEv
  DbRole          : RoleObj -> DbObject lockEv
  DbMembership    : MembershipObj -> DbObject lockEv
  DbDomain        : DomainObj -> DbObject lockEv
  DbComposite     : CompositeObj -> DbObject lockEv
  DbTable         : TableObj -> DbObject lockEv
  DbForeignKey    : ForeignKeyObj -> DbObject lockEv
  DbIndex         : IndexObj -> DbObject lockEv
  DbView          : ViewObj -> DbObject lockEv
  DbFunction      : FunctionObj -> DbObject lockEv
  DbWriteFunction : WriteFunctionObj lockEv -> DbObject lockEv
  DbGrant         : (k : RoleKind) -> GrantObj k -> DbObject lockEv
  DbRlsEnable     : QualIdent -> DbObject lockEv
  DbRlsPolicy     : RlsPolicyObj -> DbObject lockEv
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Who installs, a stated fact of the installation: PostgreSQL's bootstrap superuser (a self-hosted server), the only
||| role that owns pg_catalog's functions and so the only one whose REVOKE on them takes effect; or a managed service's
||| administrator (RDS's rds_superuser, PlanetScale's default role: NOSUPERUSER), whose REVOKE on a pg_catalog function
||| stock PostgreSQL 19 answers with WARNING 01006 "no privileges could be revoked" and revokes nothing.
public export
data InstallerPrivilege = BootstrapSuperuser | ManagedAdministrator

||| The authority to change a pg_catalog object's privileges: held only by an installer that is the bootstrap superuser.
||| Minted only by `catalogReach`, so a catalog revoke exists only for an installation that declared that installer.
export
data CatalogAuthority : Type where
  HeldByBootstrapSuperuser : CatalogAuthority

||| Whether an installation's installer reaches pg_catalog's privileges.
public export
data CatalogReach : Type where
  CatalogRevocable : CatalogAuthority -> CatalogReach
  CatalogOutOfReach : CatalogReach

export
catalogReach : InstallerPrivilege -> CatalogReach
catalogReach BootstrapSuperuser = CatalogRevocable HeldByBootstrapSuperuser
catalogReach ManagedAdministrator = CatalogOutOfReach

||| A PUBLIC default the installation revokes, closed: EXECUTE on every pg_catalog function that writes a large object
||| (they persist in pg_largeobject, a write no grizzle program serves). Its signatures are pg_proc's in PostgreSQL 19.
public export
data PublicRevoke = LargeObjectWrites

||| The pg_catalog functions that write a large object, each one signature (pg_proc's in PostgreSQL 19); Ddl.Print
||| spells each.
public export
data RevokedFn
  = LoCreate | LoCreat | LoFromBytea | LoWrite | LoPut | LoTruncate | LoTruncate64 | LoUnlink | LoImport | LoImportOid

||| The pg_catalog functions a revoke names, in the order its statement names them.
export
revokedFunctions : PublicRevoke -> NonEmpty RevokedFn
revokedFunctions LargeObjectWrites =
  MkNonEmpty LoCreate [LoCreat, LoFromBytea, LoWrite, LoPut, LoTruncate, LoTruncate64, LoUnlink, LoImport, LoImportOid]

public export
data DbObject : (0 ev : Evidence) -> Type where
  DbSchema        : SqlIdent -> DbObject ev
  DbRole          : RoleObj -> DbObject ev
  DbMembership    : MembershipObj -> DbObject ev
  DbDomain        : DomainObj -> DbObject ev
  DbComposite     : CompositeObj -> DbObject ev
  DbTable         : TableObj -> DbObject ev
  DbForeignKey    : ForeignKeyObj -> DbObject ev
  DbIndex         : IndexObj -> DbObject ev
  DbView          : ViewObj -> DbObject ev
  DbFunction      : FunctionObj -> DbObject ev
  DbWriteFunction : WriteFunctionObj ev -> DbObject ev
  DbGrant         : (k : RoleKind) -> GrantObj k -> DbObject ev
  DbRlsEnable     : QualIdent -> DbObject ev
  DbRlsPolicy     : RlsPolicyObj -> DbObject ev
  ||| A privilege PostgreSQL grants PUBLIC by default, revoked database-wide (Ddl.Reader: only grizzle's write programs
  ||| write, and stock PostgreSQL lets every login write large objects), by an installer holding the catalog's
  ||| authority (its REVOKE takes effect).
  DbPublicRevoke  : CatalogAuthority -> PublicRevoke -> DbObject ev

||| An object carried to another evidence (PlPgSql.Carry): a write function's proofs carried (carryWriteFunction),
||| every other object, which holds no proof, as itself.
export
carryObject : (0 c : Carry a b) -> DbObject a -> DbObject b
carryObject _ (DbSchema s)         = DbSchema s
carryObject _ (DbRole r)           = DbRole r
carryObject _ (DbMembership m)     = DbMembership m
carryObject _ (DbDomain d)         = DbDomain d
carryObject _ (DbComposite c)      = DbComposite c
carryObject _ (DbTable t)          = DbTable t
carryObject _ (DbForeignKey k)     = DbForeignKey k
carryObject _ (DbIndex i)          = DbIndex i
carryObject _ (DbView v)           = DbView v
carryObject _ (DbFunction fn)      = DbFunction fn
carryObject c (DbWriteFunction w)  = DbWriteFunction (carryWriteFunction c w)
carryObject _ (DbGrant k g)        = DbGrant k g
carryObject _ (DbRlsEnable q)      = DbRlsEnable q
carryObject _ (DbRlsPolicy p)      = DbRlsPolicy p
carryObject _ (DbPublicRevoke c r) = DbPublicRevoke c r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
