module Grizzle.Ddl.Codec

-- An installed object as the snapshot stores it: its key, its kind, the keys its CREATE resolved (so a later drop
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- or rebuild orders by them), the statements that created it (the printed DDL is the one equality between an
-- installed object and a planned one) and the parts a migration diffs by name: a table's persistence, columns
=======
-- or rebuild orders by them), the statements that created it, what it is attached to and whether its name is its
-- content (each stated from the typed object, so no reader recovers them from a key's spelling), and the parts a
-- migration diffs by name (two stored objects are equal member by member, Eq StoredObject): a table's persistence, columns
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- or rebuild orders by them), the statements that created it, what it is attached to and whether its name is its
-- content (each stated from the typed object, so no reader recovers them from a key's spelling), and the parts a
-- migration diffs by name (two stored objects are equal member by member, Eq StoredObject): a table's persistence, columns
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- or rebuild orders by them), the statements that created it, what it is attached to and whether its name is its
-- content (each stated from the typed object, so no reader recovers them from a key's spelling), and the parts a
-- migration diffs by name (two stored objects are equal member by member, Eq StoredObject): a table's persistence, columns
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- or rebuild orders by them), the statements that created it, what it is attached to and whether its name is its
-- content (each stated from the typed object, so no reader recovers them from a key's spelling), and the parts a
-- migration diffs by name (two stored objects are equal member by member, Eq StoredObject): a table's persistence, columns
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- (type, NOT NULL name, fill), primary key and constraints; a domain's base and checks; a function's signature and
-- callers, and the statement that drops it. A stored object holds text, never the AST, so nothing read back can enter an install plan.

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Vect
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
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
import Grizzle.Json
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data ObjKind = KSchema | KRole | KMembership | KDomain | KComposite | KTable | KForeignKey | KIndex | KView
             | KFunction | KWriteFunction | KGrant | KRlsEnable | KPolicy

public export
record StoredPart where
  constructor MkStoredPart
  name       : String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A named part of an object: a constraint or check by its name and its printed definition.
public export
record StoredPart where
  constructor MkStoredPart
  name       : CatalogName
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
  definition : String

public export
data StoredFill = FillSupplied | FillGenerated String | FillXact

public export
record StoredColumn where
  constructor MkStoredColumn
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  name    : String
  type    : String
  notNull : String
  fill    : StoredFill

public export
data ConstraintKind = UniqueConstraint | CheckConstraint | RefinementConstraint String   -- its column
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  name    : CatalogName
  type    : String
  notNull : CatalogName
  fill    : StoredFill

public export
data ConstraintKind = UniqueConstraint | CheckConstraint | RefinementConstraint CatalogName   -- its column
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
record StoredConstraint where
  constructor MkStoredConstraint
  kind : ConstraintKind
  part : StoredPart

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data StoredParts : Type where
  NoParts       : StoredParts
  TableParts    : (logged : Bool) -> NonEmpty StoredColumn -> (primaryKey : StoredPart) -> List StoredConstraint
               -> StoredParts
  DomainParts   : (base : String) -> List StoredPart -> StoredParts
  FunctionParts : (paramTypes : List String) -> (callers : List String) -> StoredParts
  ||| A foreign key's columns and the referenced columns, pairwise (a PERIOD key's period last), so a migration can
  ||| tell which columns a stored foreign key holds.
  ForeignKeyParts : (cols : List String) -> (targetCols : List String) -> StoredParts

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The kinds stored with no parts.
public export
data Partless : ObjKind -> Type where
  PartlessSchema     : Partless KSchema
  PartlessMembership : Partless KMembership
  PartlessComposite  : Partless KComposite
  PartlessIndex      : Partless KIndex
  PartlessView       : Partless KView
  PartlessGrant      : Partless KGrant
  PartlessRlsEnable  : Partless KRlsEnable
  PartlessPolicy     : Partless KPolicy

||| A role's sessions as stored: a NOLOGIN role opens none; a login (a login role or a psql login) at most its
||| CONNECTION LIMIT, so a migration tells a login whose limit alone changed (an ALTER ROLE) from any other change.
public export
data StoredSessions = NoSessions | LoginSessions ConnLimit

export
Eq StoredSessions where
  NoSessions == NoSessions = True
  LoginSessions a == LoginSessions b = a == b
  _ == _ = False

||| A role's sessions, from its kind's own field.
export
sessionsOf : RoleObj -> StoredSessions
sessionsOf (MkRoleObj _ LoginRole c) = LoginSessions c
sessionsOf (MkRoleObj _ PsqlLoginRole c) = LoginSessions c
sessionsOf (MkRoleObj _ _ _) = NoSessions

||| What a migration diffs an object of a kind by, the kind's own: a table's persistence, columns, primary key and
||| constraints; a domain's base and checks; a function's parameter types and callers (a write function's one caller);
||| a foreign key's column pairs.
||| What fills a table at its creation, as a migration diffs it: nothing (its rows are written), or the text of the
||| statement inserting a stored derived relation's definition (Ddl.Object.TableFill): a changed definition is a
||| changed table.
public export
data StoredTableFill = TableWritten | TableFilled String

export
Eq StoredTableFill where
  TableWritten == TableWritten = True
  TableFilled a == TableFilled b = a == b
  _ == _ = False

public export
data StoredParts : ObjKind -> Type where
  NoParts       : (0 _ : Partless k) -> StoredParts k
  RoleParts     : StoredSessions -> StoredParts KRole
  TableParts    : Persistence -> NonEmpty StoredColumn -> (primaryKey : StoredPart) -> List StoredConstraint
               -> StoredTableFill -> StoredParts KTable
  DomainParts   : (base : String) -> List StoredPart -> StoredParts KDomain
  FunctionParts : (paramTypes : List String) -> (callers : List CatalogName) -> StoredParts KFunction
  WriteFunctionParts : (paramTypes : List String) -> (caller : CatalogName) -> StoredParts KWriteFunction
  ||| A foreign key's own and referenced columns, pairwise (a PERIOD key's period last), so a migration can tell which
  ||| columns a stored foreign key holds.
  ForeignKeyParts : NonEmpty (CatalogName, CatalogName) -> StoredParts KForeignKey

||| What an object lives and goes with, stated when it is stored from its typed object (never recovered from its key's
||| spelling): itself, or the object it is attached to (a foreign key's, an index's, a policy's or row security's table,
||| a grant's target).
|||
||| A foreign key, index, policy or row security is always attached to its table; a grant to its target (a revoke from
||| PUBLIC, stored as a grant, to nothing); every other kind is its own.
public export
data Attached : ObjKind -> Type where
  AttachedForeignKey : Attached KForeignKey
  AttachedIndex      : Attached KIndex
  AttachedPolicy     : Attached KPolicy
  AttachedRlsEnable  : Attached KRlsEnable
  AttachedGrant      : Attached KGrant

public export
data Standalone : ObjKind -> Type where
  StandaloneSchema        : Standalone KSchema
  StandaloneRole          : Standalone KRole
  StandaloneMembership    : Standalone KMembership
  StandaloneDomain        : Standalone KDomain
  StandaloneComposite     : Standalone KComposite
  StandaloneTable         : Standalone KTable
  StandaloneView          : Standalone KView
  StandaloneFunction      : Standalone KFunction
  StandaloneWriteFunction : Standalone KWriteFunction
  StandaloneGrant         : Standalone KGrant

public export
data StoredOwner : ObjKind -> Type where
  OwnObject : (0 _ : Standalone k) -> StoredOwner k
  OwnedBy   : (0 _ : Attached k) -> ObjKey -> StoredOwner k

||| The kinds an object of which may be attached, decided.
export
attachable : (k : ObjKind) -> Lookup (Attached k)
attachable KForeignKey = Found AttachedForeignKey
attachable KIndex      = Found AttachedIndex
attachable KPolicy     = Found AttachedPolicy
attachable KRlsEnable  = Found AttachedRlsEnable
attachable KGrant      = Found AttachedGrant
attachable _           = Missing

||| The kinds an object of which may be its own, decided.
export
standalone : (k : ObjKind) -> Lookup (Standalone k)
standalone KSchema        = Found StandaloneSchema
standalone KRole          = Found StandaloneRole
standalone KMembership    = Found StandaloneMembership
standalone KDomain        = Found StandaloneDomain
standalone KComposite     = Found StandaloneComposite
standalone KTable         = Found StandaloneTable
standalone KView          = Found StandaloneView
standalone KFunction      = Found StandaloneFunction
standalone KWriteFunction = Found StandaloneWriteFunction
standalone KGrant         = Found StandaloneGrant
standalone _              = Missing

||| How an object is named: by its author (a nominal object, diffed under its key) or by the digest of its content (a
||| table, composite type or function of the internals schema named `t_…`, `st_…`, `d_…`, `w_…` or `a_…`).
public export
data StoredNaming = AuthorNamed | ContentNamed

||| The namespace each kind's objects are keyed in.
public export
kindClass : ObjKind -> ObjClass
kindClass KSchema        = KeySchema
kindClass KRole          = KeyRole
kindClass KMembership    = KeyMembership
kindClass KDomain        = KeyTypeRel
kindClass KComposite     = KeyTypeRel
kindClass KTable         = KeyTypeRel
kindClass KForeignKey    = KeyConstraint
kindClass KIndex         = KeyIndex
kindClass KView          = KeyTypeRel
kindClass KFunction      = KeyFunction
kindClass KWriteFunction = KeyFunction
kindClass KGrant         = KeyGrant
kindClass KRlsEnable     = KeyRlsEnable
kindClass KPolicy        = KeyPolicy

||| An installed object as stored. Its key is of its kind's class (keyMatchesKind, erased): a foreign key's key names a
||| constraint, a grant's a grant, and so on, so a reader of the key under a kind needs no case for another class.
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
record StoredObject where
  constructor MkStoredObject
  key        : ObjKey
  kind       : ObjKind
  deps       : List ObjKey
  statements : NonEmpty String
  drop       : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  parts      : StoredParts

||| A foreign key's column pairs, own and referenced, a PERIOD key's period last.
export
refPairs : RefShape -> List (SqlIdent, SqlIdent)
refPairs (PlainRef ps _ _)     = neToList ps
refPairs (PeriodRef ps p tp _) = ps ++ [(p, tp)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  parts      : StoredParts kind
  owner      : StoredOwner kind
  naming     : StoredNaming
  0 keyMatchesKind : objClass key = kindClass kind

||| A stored object's key's class, under a kind it is known to be of.
export
0 keyClass : (o : StoredObject) -> o.kind = k -> objClass o.key = kindClass k
keyClass o p = rewrite sym p in o.keyMatchesKind

-- Structural equality of the stored forms, member by member (a migration compares two objects of one key by these,
-- never by their printed statements alone).
export
Eq StoredPart where
  a == b = a.name == b.name && a.definition == b.definition

export
Eq StoredFill where
  FillSupplied == FillSupplied = True
  FillGenerated a == FillGenerated b = a == b
  FillXact == FillXact = True
  _ == _ = False

export
Eq StoredColumn where
  a == b = a.name == b.name && a.type == b.type && a.notNull == b.notNull && a.fill == b.fill

export
Eq ConstraintKind where
  UniqueConstraint == UniqueConstraint = True
  CheckConstraint == CheckConstraint = True
  RefinementConstraint a == RefinementConstraint b = a == b
  _ == _ = False

export
Eq StoredConstraint where
  a == b = a.kind == b.kind && a.part == b.part

export
Eq Persistence where
  Logged == Logged = True
  Unlogged == Unlogged = True
  _ == _ = False

export
Eq (StoredParts k) where
  NoParts _ == NoParts _ = True
  RoleParts a == RoleParts b = a == b
  TableParts l1 cs1 pk1 ks1 f1 == TableParts l2 cs2 pk2 ks2 f2 =
    l1 == l2 && neToList cs1 == neToList cs2 && pk1 == pk2 && ks1 == ks2 && f1 == f2
  DomainParts b1 cs1 == DomainParts b2 cs2 = b1 == b2 && cs1 == cs2
  FunctionParts ts1 cs1 == FunctionParts ts2 cs2 = ts1 == ts2 && cs1 == cs2
  WriteFunctionParts ts1 c1 == WriteFunctionParts ts2 c2 = ts1 == ts2 && c1 == c2
  ForeignKeyParts ps1 == ForeignKeyParts ps2 = neToList ps1 == neToList ps2

||| A foreign key's column pairs, own and referenced, a PERIOD key's period last.
export
refPairs : RefShape -> NonEmpty (SqlIdent, SqlIdent)
refPairs (PlainRef ps _ _)     = ps
refPairs (PeriodRef ps p tp _) = case ps of
  [] => MkNonEmpty (p, tp) []
  (x :: xs) => MkNonEmpty x (xs ++ [(p, tp)])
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

-- From an object ----------------------------------------------------------------------------------------------------

storedColumn : ColumnObj -> StoredColumn
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
storedColumn (StoredColumn n t nn Supplied) = MkStoredColumn (identText n) (printType t) (identText nn) FillSupplied
storedColumn (StoredColumn n t nn (GeneratedStored e)) =
  MkStoredColumn (identText n) (printType t) (identText nn) (FillGenerated (printExpr e))
storedColumn (XactColumn n nn) = MkStoredColumn (identText n) "xid8" (identText nn) FillXact

storedConstraint : TableConstraint -> StoredConstraint
storedConstraint c@(UniqueKey n _)            = MkStoredConstraint UniqueConstraint (MkStoredPart (identText n) (printTableConstraint c))
storedConstraint c@(RowCheck n _)             = MkStoredConstraint CheckConstraint (MkStoredPart (identText n) (printTableConstraint c))
storedConstraint c@(ColumnCheck n col _ _) =
  MkStoredConstraint (RefinementConstraint (identText col)) (MkStoredPart (identText n) (printTableConstraint c))

paramTypes : List FnParam -> List String
paramTypes = map (\p => printType p.type)

kindAndParts : DbObject lockEv -> (ObjKind, StoredParts)
kindAndParts (DbSchema _)        = (KSchema, NoParts)
kindAndParts (DbRole _)          = (KRole, NoParts)
kindAndParts (DbMembership _)    = (KMembership, NoParts)
kindAndParts (DbDomain d)        =
  (KDomain, DomainParts (printType d.base) (map (\c => MkStoredPart (identText c.name) (printDomainCheck c)) d.checks))
kindAndParts (DbComposite _)     = (KComposite, NoParts)
kindAndParts (DbTable t)         =
  ( KTable
  , TableParts (case t.persistence of { Logged => True; Unlogged => False }) (neMap storedColumn t.columns)
      (MkStoredPart (identText (fst t.primaryKey)) (printPrimaryKey t.primaryKey)) (map storedConstraint t.constraints) )
kindAndParts (DbForeignKey fk)   =
  let pairs = refPairs fk.shape in
  (KForeignKey, ForeignKeyParts (map (identText . fst) pairs) (map (identText . snd) pairs))
kindAndParts (DbIndex _)         = (KIndex, NoParts)
kindAndParts (DbView _)          = (KView, NoParts)
kindAndParts (DbFunction f)      = (KFunction, FunctionParts (paramTypes (fnParams f)) (map identText (fnCallers f)))
kindAndParts (DbWriteFunction w) =
  (KWriteFunction, FunctionParts (paramTypes (writeSpec w).params) [identText (writeCaller w)])
kindAndParts (DbGrant _ _)       = (KGrant, NoParts)
kindAndParts (DbRlsEnable _)     = (KRlsEnable, NoParts)
kindAndParts (DbRlsPolicy _)     = (KPolicy, NoParts)

||| The stored form of an object; its dependencies sorted and without repeats.
export
storedOf : DbObject lockEv -> StoredObject
storedOf o = let (k, ps) = kindAndParts o in MkStoredObject (objKey o) k (sort (nub (objDeps o))) (printDdl o) (printDrop o) ps

-- Text forms of the closed sums, and their inverses by match (no list to drift) ---------------------------------------

export
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
storedColumn (StoredColumn n t nn Supplied) = MkStoredColumn (catalogName n) (printType t) (catalogName nn) FillSupplied
storedColumn (StoredColumn n t nn (GeneratedStored e)) =
  MkStoredColumn (catalogName n) (printType t) (catalogName nn) (FillGenerated (printExpr e))
storedColumn (XactColumn n nn) = MkStoredColumn (catalogName n) "xid8" (catalogName nn) FillXact

storedConstraint : TableConstraint -> StoredConstraint
storedConstraint c@(UniqueKey n _)            = MkStoredConstraint UniqueConstraint (MkStoredPart (catalogName n) (render (tableConstraint c)))
storedConstraint c@(RowCheck n _)             = MkStoredConstraint CheckConstraint (MkStoredPart (catalogName n) (render (tableConstraint c)))
storedConstraint c@(ColumnCheck n col _ _) =
  MkStoredConstraint (RefinementConstraint (catalogName col)) (MkStoredPart (catalogName n) (render (tableConstraint c)))

objKind : DbObject ev -> ObjKind
objKind (DbSchema _)         = KSchema
objKind (DbRole _)           = KRole
objKind (DbMembership _)     = KMembership
objKind (DbDomain _)         = KDomain
objKind (DbComposite _)      = KComposite
objKind (DbTable _)          = KTable
objKind (DbForeignKey _)     = KForeignKey
objKind (DbIndex _)          = KIndex
objKind (DbView _)           = KView
objKind (DbFunction _)       = KFunction
objKind (DbWriteFunction _)  = KWriteFunction
objKind (DbGrant _ _)        = KGrant
objKind (DbRlsEnable _)      = KRlsEnable
objKind (DbRlsPolicy _)      = KPolicy
objKind (DbPublicRevoke _ _) = KGrant

partsOf : (o : DbObject ev) -> StoredParts (objKind o)
partsOf (DbDomain d) =
  DomainParts (printType d.base) (map (\c => MkStoredPart (catalogName c.name) (render (domainCheck c))) d.checks)
partsOf (DbTable t) =
  TableParts t.persistence (neMap storedColumn t.columns)
    (MkStoredPart (catalogName (fst t.primaryKey)) (render (primaryKey t.primaryKey))) (map storedConstraint t.constraints)
    (case t.fill of { Written => TableWritten; FilledBy _ sel => TableFilled (render (fillInsert t.name t.columns sel)) })
partsOf (DbForeignKey fk) = ForeignKeyParts (neMap (\(a, b) => (catalogName a, catalogName b)) (refPairs fk.shape))
partsOf (DbFunction f) =
  FunctionParts (map (\p => printType p.type) (fnParams f)) (map catalogName (fnCallers f))
partsOf (DbWriteFunction w) =
  WriteFunctionParts (map (\p => printType p.type) (toList (writeSpec w).params)) (catalogName (writeCaller w))
partsOf (DbSchema _)         = NoParts PartlessSchema
partsOf (DbRole r)           = RoleParts (sessionsOf r)
partsOf (DbMembership _)     = NoParts PartlessMembership
partsOf (DbComposite _)      = NoParts PartlessComposite
partsOf (DbIndex _)          = NoParts PartlessIndex
partsOf (DbView _)           = NoParts PartlessView
partsOf (DbGrant _ _)        = NoParts PartlessGrant
partsOf (DbRlsEnable _)      = NoParts PartlessRlsEnable
partsOf (DbRlsPolicy _)      = NoParts PartlessPolicy
partsOf (DbPublicRevoke _ _) = NoParts PartlessGrant

-- The object an attached object lives and goes with, from its own typed fields.
export
ownerOf : (o : DbObject ev) -> StoredOwner (objKind o)
ownerOf (DbForeignKey fk) = OwnedBy AttachedForeignKey (typeRelKey fk.table)
ownerOf (DbIndex i) = OwnedBy AttachedIndex (typeRelKey i.table)
ownerOf (DbRlsEnable t) = OwnedBy AttachedRlsEnable (typeRelKey t)
ownerOf (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = OwnedBy AttachedPolicy (typeRelKey t)
ownerOf (DbGrant _ g) = OwnedBy AttachedGrant (target g)
  where
    target : GrantObj k -> ObjKey
    target (GrantUsage s _) = schemaKey s
    target (GrantSelect q _ _) = typeRelKey q
    target (GrantStagingTableInsert q _ _) = typeRelKey q
    target (GrantInsert _ q _ _) = typeRelKey q
    target (GrantUpdate _ q _ _) = typeRelKey q
    target (GrantDelete _ q _) = typeRelKey q
    target (GrantLockShare q _) = typeRelKey q
    target (GrantConnect r) = roleKey (roleIdent r)
ownerOf (DbSchema _)         = OwnObject StandaloneSchema
ownerOf (DbRole _)           = OwnObject StandaloneRole
ownerOf (DbMembership _)     = OwnObject StandaloneMembership
ownerOf (DbDomain _)         = OwnObject StandaloneDomain
ownerOf (DbComposite _)      = OwnObject StandaloneComposite
ownerOf (DbTable _)          = OwnObject StandaloneTable
ownerOf (DbView _)           = OwnObject StandaloneView
ownerOf (DbFunction _)       = OwnObject StandaloneFunction
ownerOf (DbWriteFunction _)  = OwnObject StandaloneWriteFunction
ownerOf (DbPublicRevoke _ _) = OwnObject StandaloneGrant

-- Whether an object is named by its content: a table, composite type or function whose own name Grizzle.Name reads
-- as a content name. (Read from the object's own name once, here, until Ddl.Object's objects carry their Name object.)
byName : Space -> QualIdent -> StoredNaming
byName sp q = case (parse SchemaSpace (identText q.schema), parse sp (identText q.name)) of
  (Found (InternalsSchema _), Found (Content _ _)) => ContentNamed
  _ => AuthorNamed

namingOf : DbObject ev -> StoredNaming
namingOf (DbTable t) = byName InternalRelationSpace t.name
namingOf (DbComposite c) = byName InternalRelationSpace c.name
namingOf (DbFunction f) = byName InternalFunctionSpace (fnName f)
namingOf (DbWriteFunction w) = byName InternalFunctionSpace (writeSpec w).name
namingOf _ = AuthorNamed

||| The stored form of an object; its dependencies sorted and without repeats, its owner and naming from its typed fields.
-- Each object's key is of its kind's class.
0 keyOfKind : (o : DbObject ev) -> objClass (objKey o) = kindClass (objKind o)
keyOfKind (DbSchema _)         = Refl
keyOfKind (DbRole _)           = Refl
keyOfKind (DbMembership _)     = Refl
keyOfKind (DbDomain _)         = Refl
keyOfKind (DbComposite _)      = Refl
keyOfKind (DbTable _)          = Refl
keyOfKind (DbForeignKey _)     = Refl
keyOfKind (DbIndex _)          = Refl
keyOfKind (DbView _)           = Refl
keyOfKind (DbFunction _)       = Refl
keyOfKind (DbWriteFunction _)  = Refl
keyOfKind (DbGrant _ _)        = Refl
keyOfKind (DbRlsEnable _)      = Refl
keyOfKind (DbRlsPolicy (MkRlsPolicyObj _ _ _ _ _ _ _)) = Refl
keyOfKind (DbPublicRevoke _ _) = Refl

export
storedOf : DbObject ev -> StoredObject
storedOf o =
  MkStoredObject (objKey o) (objKind o) (sort (nub (objDeps o))) (neMap render (ddlSql o)) (render (dropSql o)) (partsOf o) (ownerOf o)
    (namingOf o) (keyOfKind o)

-- Text forms of the closed sums, and their inverses by match (no list to drift) ---------------------------------------

public export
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
classText : ObjClass -> String
classText KeySchema = "schema"
classText KeyRole = "role"
classText KeyMembership = "membership"
classText KeyTypeRel = "typeRel"
classText KeyIndex = "index"
classText KeyConstraint = "constraint"
classText KeyFunction = "function"
classText KeyGrant = "grant"
classText KeyRlsEnable = "rlsEnable"
classText KeyPolicy = "policy"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
classOf : String -> Lookup ObjClass
classOf "schema" = Found KeySchema
classOf "role" = Found KeyRole
classOf "membership" = Found KeyMembership
classOf "typeRel" = Found KeyTypeRel
classOf "index" = Found KeyIndex
classOf "constraint" = Found KeyConstraint
classOf "function" = Found KeyFunction
classOf "grant" = Found KeyGrant
classOf "rlsEnable" = Found KeyRlsEnable
classOf "policy" = Found KeyPolicy
classOf _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Two kinds, the same one (as a proof, so their parts compare at one kind), or not.
export
sameKind : (a, b : ObjKind) -> Lookup (a = b)
sameKind KSchema KSchema = Found Refl
sameKind KRole KRole = Found Refl
sameKind KMembership KMembership = Found Refl
sameKind KDomain KDomain = Found Refl
sameKind KComposite KComposite = Found Refl
sameKind KTable KTable = Found Refl
sameKind KForeignKey KForeignKey = Found Refl
sameKind KIndex KIndex = Found Refl
sameKind KView KView = Found Refl
sameKind KFunction KFunction = Found Refl
sameKind KWriteFunction KWriteFunction = Found Refl
sameKind KGrant KGrant = Found Refl
sameKind KRlsEnable KRlsEnable = Found Refl
sameKind KPolicy KPolicy = Found Refl
sameKind _ _ = Missing

export
Eq ObjKind where
  a == b = isFound (sameKind a b)

export
Eq (StoredOwner k) where
  OwnObject _ == OwnObject _ = True
  OwnedBy _ a == OwnedBy _ b = a == b
  _ == _ = False

export
Eq StoredNaming where
  AuthorNamed == AuthorNamed = True
  ContentNamed == ContentNamed = True
  _ == _ = False

||| Two stored objects are one exactly when every member is: key, kind, dependencies, statements, drop, parts, owner
||| and naming.
export
Eq StoredObject where
  (MkStoredObject k1 kd1 ds1 ss1 dr1 ps1 ow1 nm1 _) == (MkStoredObject k2 kd2 ds2 ss2 dr2 ps2 ow2 nm2 _) =
    case sameKind kd1 kd2 of
      Found Refl => k1 == k2 && ds1 == ds2 && neToList ss1 == neToList ss2 && dr1 == dr2 && ps1 == ps2 && ow1 == ow2
                    && nm1 == nm2
      Missing => False

||| An object kind's word, as a snapshot spells it.
public export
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
kindText : ObjKind -> String
kindText KSchema = "schema"
kindText KRole = "role"
kindText KMembership = "membership"
kindText KDomain = "domain"
kindText KComposite = "composite"
kindText KTable = "table"
kindText KForeignKey = "foreignKey"
kindText KIndex = "index"
kindText KView = "view"
kindText KFunction = "function"
kindText KWriteFunction = "writeFunction"
kindText KGrant = "grant"
kindText KRlsEnable = "rlsEnable"
kindText KPolicy = "policy"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
kindOf : String -> Lookup ObjKind
kindOf "schema" = Found KSchema
kindOf "role" = Found KRole
kindOf "membership" = Found KMembership
kindOf "domain" = Found KDomain
kindOf "composite" = Found KComposite
kindOf "table" = Found KTable
kindOf "foreignKey" = Found KForeignKey
kindOf "index" = Found KIndex
kindOf "view" = Found KView
kindOf "function" = Found KFunction
kindOf "writeFunction" = Found KWriteFunction
kindOf "grant" = Found KGrant
kindOf "rlsEnable" = Found KRlsEnable
kindOf "policy" = Found KPolicy
kindOf _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Writing -----------------------------------------------------------------------------------------------------------

str : String -> Json
str = JString

strs : List String -> Json
strs = JArray . map JString

keyJson : ObjKey -> Json
keyJson k = JObject [("class", str (classText k.objClass)), ("parts", strs k.parts)]

partJson : StoredPart -> Json
partJson p = JObject [("definition", str p.definition), ("name", str p.name)]

fillJson : StoredFill -> Json
fillJson FillSupplied      = JObject [("kind", str "supplied")]
fillJson (FillGenerated e) = JObject [("expression", str e), ("kind", str "generated")]
fillJson FillXact          = JObject [("kind", str "xact")]

columnJson : StoredColumn -> Json
columnJson c = JObject [("fill", fillJson c.fill), ("name", str c.name), ("notNull", str c.notNull), ("type", str c.type)]

constraintJson : StoredConstraint -> Json
constraintJson (MkStoredConstraint k p) =
  JObject (("definition", str p.definition) :: ("kind", str (kt k)) :: ("name", str p.name) :: col k)
  where
    kt : ConstraintKind -> String
    kt UniqueConstraint = "unique"
    kt CheckConstraint = "check"
    kt (RefinementConstraint _) = "refinement"
    col : ConstraintKind -> List (String, Json)
    col (RefinementConstraint c) = [("column", str c)]
    col _                        = []

partsJson : StoredParts -> Json
partsJson NoParts = JObject [("kind", str "none")]
partsJson (TableParts l cs pk ks) =
  JObject [ ("columns", JArray (map columnJson (neToList cs))), ("constraints", JArray (map constraintJson ks))
          , ("kind", str "table"), ("logged", JBool l), ("primaryKey", partJson pk) ]
partsJson (DomainParts b cs) = JObject [("base", str b), ("checks", JArray (map partJson cs)), ("kind", str "domain")]
partsJson (FunctionParts ts cs) = JObject [("callers", strs cs), ("kind", str "function"), ("paramTypes", strs ts)]
partsJson (ForeignKeyParts cs ts) = JObject [("columns", strs cs), ("kind", str "foreignKey"), ("targetColumns", strs ts)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each text reads back as its arm, every arm: one table per sum, the reader its inverse by match.
0 classRoundTrip : (c : ObjClass) -> classOf (classText c) = Found c
classRoundTrip KeySchema = Refl
classRoundTrip KeyRole = Refl
classRoundTrip KeyMembership = Refl
classRoundTrip KeyTypeRel = Refl
classRoundTrip KeyIndex = Refl
classRoundTrip KeyConstraint = Refl
classRoundTrip KeyFunction = Refl
classRoundTrip KeyGrant = Refl
classRoundTrip KeyRlsEnable = Refl
classRoundTrip KeyPolicy = Refl

0 kindRoundTrip : (k : ObjKind) -> kindOf (kindText k) = Found k
kindRoundTrip KSchema = Refl
kindRoundTrip KRole = Refl
kindRoundTrip KMembership = Refl
kindRoundTrip KDomain = Refl
kindRoundTrip KComposite = Refl
kindRoundTrip KTable = Refl
kindRoundTrip KForeignKey = Refl
kindRoundTrip KIndex = Refl
kindRoundTrip KView = Refl
kindRoundTrip KFunction = Refl
kindRoundTrip KWriteFunction = Refl
kindRoundTrip KGrant = Refl
kindRoundTrip KRlsEnable = Refl
kindRoundTrip KPolicy = Refl

-- Writing -----------------------------------------------------------------------------------------------------------

keyJson : ObjKey -> Json
keyJson k = JObject [("class", JString (classText (objClass k))), ("parts", JArray (map JString (keyParts k)))]

partJson : StoredPart -> Json
partJson p = JObject [("definition", JString p.definition), ("name", JString (catalogText p.name))]

fillJson : StoredFill -> Json
fillJson FillSupplied      = JObject [("kind", JString "supplied")]
fillJson (FillGenerated e) = JObject [("expression", JString e), ("kind", JString "generated")]
fillJson FillXact          = JObject [("kind", JString "xact")]

columnJson : StoredColumn -> Json
columnJson c = JObject [("fill", fillJson c.fill), ("name", JString (catalogText c.name)), ("notNull", JString (catalogText c.notNull)), ("type", JString c.type)]

constraintJson : StoredConstraint -> Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
constraintJson (MkStoredConstraint k p) =
  JObject (("definition", JString p.definition) :: ("name", JString (catalogText p.name)) :: kindMembers k)
  where
    kindMembers : ConstraintKind -> List (String, Json)
    kindMembers UniqueConstraint = [("kind", JString "unique")]
    kindMembers CheckConstraint = [("kind", JString "check")]
    kindMembers (RefinementConstraint c) = [("column", JString (catalogText c)), ("kind", JString "refinement")]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
constraintJson (MkStoredConstraint UniqueConstraint p) =
  JObject [("definition", JString p.definition), ("name", JString (catalogText p.name)), ("kind", JString "unique")]
constraintJson (MkStoredConstraint CheckConstraint p) =
  JObject [("definition", JString p.definition), ("name", JString (catalogText p.name)), ("kind", JString "check")]
constraintJson (MkStoredConstraint (RefinementConstraint c) p) =
  JObject [ ("definition", JString p.definition), ("name", JString (catalogText p.name)), ("column", JString (catalogText c))
          , ("kind", JString "refinement") ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

functionJson : List String -> List CatalogName -> Json
functionJson ts cs =
  JObject [("callers", JArray (map (JString . catalogText) cs)), ("kind", JString "function"), ("paramTypes", JArray (map JString ts))]

partsJson : StoredParts k -> Json
partsJson (NoParts _) = JObject [("kind", JString "none")]
partsJson (RoleParts NoSessions) = JObject [("kind", JString "nologin")]
partsJson (RoleParts (LoginSessions c)) = JObject [("connections", JInt c.value), ("kind", JString "login")]
partsJson (TableParts l cs pk ks TableWritten) =
  JObject [ ("columns", JArray (map columnJson (neToList cs))), ("constraints", JArray (map constraintJson ks))
          , ("kind", JString "table"), ("logged", JBool (case l of { Logged => True; Unlogged => False }))
          , ("primaryKey", partJson pk) ]
partsJson (TableParts l cs pk ks (TableFilled f)) =
  JObject [ ("columns", JArray (map columnJson (neToList cs))), ("constraints", JArray (map constraintJson ks))
          , ("fill", JString f), ("kind", JString "filledTable"), ("logged", JBool (case l of { Logged => True; Unlogged => False }))
          , ("primaryKey", partJson pk) ]
partsJson (DomainParts b cs) = JObject [("base", JString b), ("checks", JArray (map partJson cs)), ("kind", JString "domain")]
partsJson (FunctionParts ts cs) = functionJson ts cs
partsJson (WriteFunctionParts ts c) = functionJson ts [c]
partsJson (ForeignKeyParts ps) =
  JObject [ ("columns", JArray (map (JString . catalogText . fst) (neToList ps))), ("kind", JString "foreignKey")
          , ("targetColumns", JArray (map (JString . catalogText . snd) (neToList ps))) ]

ownerJson : StoredOwner k -> Json
ownerJson (OwnObject _) = JObject [("kind", JString "own")]
ownerJson (OwnedBy _ k) = JObject [("key", keyJson k), ("kind", JString "ownedBy")]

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

||| A stored object as canonical JSON (members in name order, as printJson prints them).
export
storedJson : StoredObject -> Json
storedJson s =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", str s.drop), ("key", keyJson s.key), ("kind", str (kindText s.kind))
          , ("parts", partsJson s.parts), ("statements", strs (neToList s.statements)) ]
=======
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", JString s.drop), ("key", keyJson s.key), ("kind", JString (kindText s.kind))
          , ("naming", JString (case s.naming of { AuthorNamed => "author"; ContentNamed => "content" })), ("owner", ownerJson s.owner), ("parts", partsJson s.parts)
          , ("statements", JArray (map JString (neToList s.statements))) ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", JString s.drop), ("key", keyJson s.key), ("kind", JString (kindText s.kind))
          , ("naming", JString (case s.naming of { AuthorNamed => "author"; ContentNamed => "content" })), ("owner", ownerJson s.owner), ("parts", partsJson s.parts)
          , ("statements", JArray (map JString (neToList s.statements))) ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", JString s.drop), ("key", keyJson s.key), ("kind", JString (kindText s.kind))
          , ("naming", JString (case s.naming of { AuthorNamed => "author"; ContentNamed => "content" })), ("owner", ownerJson s.owner), ("parts", partsJson s.parts)
          , ("statements", JArray (map JString (neToList s.statements))) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", JString s.drop), ("key", keyJson s.key), ("kind", JString (kindText s.kind))
          , ("naming", JString (case s.naming of { AuthorNamed => "author"; ContentNamed => "content" })), ("owner", ownerJson s.owner), ("parts", partsJson s.parts)
          , ("statements", JArray (map JString (neToList s.statements))) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
