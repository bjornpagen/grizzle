module Grizzle.Ddl.Codec

-- An installed object as the snapshot stores it: its key, its kind, the keys its CREATE resolved (so a later drop
-- or rebuild orders by them), the statements that created it, what it is attached to and whether its name is its
-- content (each stated from the typed object, so no reader recovers them from a key's spelling), and the parts a
-- migration diffs by name (two stored objects are equal member by member, Eq StoredObject): a table's persistence, columns
-- (type, NOT NULL name, fill), primary key and constraints; a domain's base and checks; a function's signature and
-- callers, and the statement that drops it. A stored object holds text, never the AST, so nothing read back can enter an install plan.

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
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

public export
data ObjKind = KSchema | KRole | KMembership | KDomain | KComposite | KTable | KForeignKey | KIndex | KView
             | KFunction | KWriteFunction | KGrant | KRlsEnable | KPolicy

public export
record StoredPart where
  constructor MkStoredPart
  name       : String
  definition : String

public export
data StoredFill = FillSupplied | FillGenerated String | FillXact

public export
record StoredColumn where
  constructor MkStoredColumn
  name    : String
  type    : String
  notNull : String
  fill    : StoredFill

public export
data ConstraintKind = UniqueConstraint | CheckConstraint | RefinementConstraint String   -- its column

public export
record StoredConstraint where
  constructor MkStoredConstraint
  kind : ConstraintKind
  part : StoredPart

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

||| What an object lives and goes with, stated when it is stored from its typed object (never recovered from its key's
||| spelling): itself, or the object it is attached to (a foreign key's, an index's, a policy's or row security's table,
||| a grant's target).
public export
data StoredOwner = OwnObject | OwnedBy ObjKey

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
public export
record StoredObject where
  constructor MkStoredObject
  key        : ObjKey
  kind       : ObjKind
  deps       : List ObjKey
  statements : NonEmpty String
  drop       : String
  parts      : StoredParts
  owner      : StoredOwner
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
Eq StoredParts where
  NoParts == NoParts = True
  TableParts l1 cs1 pk1 ks1 == TableParts l2 cs2 pk2 ks2 =
    l1 == l2 && neToList cs1 == neToList cs2 && pk1 == pk2 && ks1 == ks2
  DomainParts b1 cs1 == DomainParts b2 cs2 = b1 == b2 && cs1 == cs2
  FunctionParts ts1 cs1 == FunctionParts ts2 cs2 = ts1 == ts2 && cs1 == cs2
  ForeignKeyParts cs1 ts1 == ForeignKeyParts cs2 ts2 = cs1 == cs2 && ts1 == ts2
  _ == _ = False

||| A foreign key's column pairs, own and referenced, a PERIOD key's period last.
export
refPairs : RefShape -> List (SqlIdent, SqlIdent)
refPairs (PlainRef ps _ _)     = neToList ps
refPairs (PeriodRef ps p tp _) = ps ++ [(p, tp)]

-- From an object ----------------------------------------------------------------------------------------------------

storedColumn : ColumnObj -> StoredColumn
storedColumn (StoredColumn n t nn Supplied) = MkStoredColumn (identText n) (printType t) (identText nn) FillSupplied
storedColumn (StoredColumn n t nn (GeneratedStored e)) =
  MkStoredColumn (identText n) (printType t) (identText nn) (FillGenerated (printExpr e))
storedColumn (XactColumn n nn) = MkStoredColumn (identText n) "xid8" (identText nn) FillXact

storedConstraint : TableConstraint -> StoredConstraint
storedConstraint c@(UniqueKey n _)            = MkStoredConstraint UniqueConstraint (MkStoredPart (identText n) (printTableConstraint c))
storedConstraint c@(RowCheck n _)             = MkStoredConstraint CheckConstraint (MkStoredPart (identText n) (printTableConstraint c))
storedConstraint c@(ColumnCheck n col _ _) =
  MkStoredConstraint (RefinementConstraint (identText col)) (MkStoredPart (identText n) (printTableConstraint c))

objKind : DbObject lockEv -> ObjKind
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

partsOf : DbObject lockEv -> StoredParts
partsOf (DbDomain d) =
  DomainParts (printType d.base) (map (\c => MkStoredPart (identText c.name) (printDomainCheck c)) d.checks)
partsOf (DbTable t) =
  TableParts (case t.persistence of { Logged => True; Unlogged => False }) (neMap storedColumn t.columns)
    (MkStoredPart (identText (fst t.primaryKey)) (printPrimaryKey t.primaryKey)) (map storedConstraint t.constraints)
partsOf (DbForeignKey fk) =
  let pairs = refPairs fk.shape in ForeignKeyParts (map (identText . fst) pairs) (map (identText . snd) pairs)
partsOf (DbFunction f) = FunctionParts (map (\p => printType p.type) (fnParams f)) (map identText (fnCallers f))
partsOf (DbWriteFunction w) = FunctionParts (map (\p => printType p.type) (writeSpec w).params) [identText (writeCaller w)]
partsOf (DbSchema _)         = NoParts
partsOf (DbRole _)           = NoParts
partsOf (DbMembership _)     = NoParts
partsOf (DbComposite _)      = NoParts
partsOf (DbIndex _)          = NoParts
partsOf (DbView _)           = NoParts
partsOf (DbGrant _ _)        = NoParts
partsOf (DbRlsEnable _)      = NoParts
partsOf (DbRlsPolicy _)      = NoParts
partsOf (DbPublicRevoke _ _) = NoParts

-- The object an attached object lives and goes with, from its own typed fields.
ownerOf : DbObject lockEv -> StoredOwner
ownerOf (DbForeignKey fk) = OwnedBy (typeRelKey fk.table)
ownerOf (DbIndex i) = OwnedBy (typeRelKey i.table)
ownerOf (DbRlsEnable t) = OwnedBy (typeRelKey t)
ownerOf (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = OwnedBy (typeRelKey t)
ownerOf (DbGrant _ g) = OwnedBy (target g)
  where
    target : GrantObj k -> ObjKey
    target (GrantUsage s _) = schemaKey s
    target (GrantSelect q _ _) = typeRelKey q
    target (GrantStagingTableInsert q _ _) = typeRelKey q
    target (GrantInsert _ q _ _) = typeRelKey q
    target (GrantUpdate _ q _ _) = typeRelKey q
    target (GrantDelete _ q _) = typeRelKey q
    target (GrantConnect r) = roleKey (roleIdent r)
ownerOf _ = OwnObject

-- Whether an object is named by its content: a table, composite type or function whose own name Grizzle.Name reads
-- as a content name. (Read from the object's own name once, here, until Ddl.Object's objects carry their Name object.)
byName : Space -> QualIdent -> StoredNaming
byName sp q = case (parse SchemaSpace (identText q.schema), parse sp (identText q.name)) of
  (Found (InternalsSchema _), Found (Content _ _)) => ContentNamed
  _ => AuthorNamed

namingOf : DbObject lockEv -> StoredNaming
namingOf (DbTable t) = byName InternalRelationSpace t.name
namingOf (DbComposite c) = byName InternalRelationSpace c.name
namingOf (DbFunction f) = byName InternalFunctionSpace (fnName f)
namingOf (DbWriteFunction w) = byName InternalFunctionSpace (writeSpec w).name
namingOf _ = AuthorNamed

||| The stored form of an object; its dependencies sorted and without repeats, its owner and naming from its typed fields.
-- Each object's key is of its kind's class.
0 keyOfKind : (o : DbObject lockEv) -> objClass (objKey o) = kindClass (objKind o)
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
storedOf : DbObject lockEv -> StoredObject
storedOf o =
  MkStoredObject (objKey o) (objKind o) (sort (nub (objDeps o))) (printDdl o) (printDrop o) (partsOf o) (ownerOf o)
    (namingOf o) (keyOfKind o)

-- Text forms of the closed sums, and their inverses by match (no list to drift) ---------------------------------------

export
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

export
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

export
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

export
Eq ObjKind where
  a == b = kindText a == kindText b

export
Eq StoredOwner where
  OwnObject == OwnObject = True
  OwnedBy a == OwnedBy b = a == b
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
  a == b = a.key == b.key && a.kind == b.kind && a.deps == b.deps && neToList a.statements == neToList b.statements
           && a.drop == b.drop && a.parts == b.parts && a.owner == b.owner && a.naming == b.naming

export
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

-- Writing -----------------------------------------------------------------------------------------------------------

keyJson : ObjKey -> Json
keyJson k = JObject [("class", JString (classText (objClass k))), ("parts", JArray (map JString (keyParts k)))]

partJson : StoredPart -> Json
partJson p = JObject [("definition", JString p.definition), ("name", JString p.name)]

fillJson : StoredFill -> Json
fillJson FillSupplied      = JObject [("kind", JString "supplied")]
fillJson (FillGenerated e) = JObject [("expression", JString e), ("kind", JString "generated")]
fillJson FillXact          = JObject [("kind", JString "xact")]

columnJson : StoredColumn -> Json
columnJson c = JObject [("fill", fillJson c.fill), ("name", JString c.name), ("notNull", JString c.notNull), ("type", JString c.type)]

constraintJson : StoredConstraint -> Json
constraintJson (MkStoredConstraint k p) =
  JObject (("definition", JString p.definition) :: ("name", JString p.name) :: kindMembers k)
  where
    kindMembers : ConstraintKind -> List (String, Json)
    kindMembers UniqueConstraint = [("kind", JString "unique")]
    kindMembers CheckConstraint = [("kind", JString "check")]
    kindMembers (RefinementConstraint c) = [("column", JString c), ("kind", JString "refinement")]

partsJson : StoredParts -> Json
partsJson NoParts = JObject [("kind", JString "none")]
partsJson (TableParts l cs pk ks) =
  JObject [ ("columns", JArray (map columnJson (neToList cs))), ("constraints", JArray (map constraintJson ks))
          , ("kind", JString "table"), ("logged", JBool l), ("primaryKey", partJson pk) ]
partsJson (DomainParts b cs) = JObject [("base", JString b), ("checks", JArray (map partJson cs)), ("kind", JString "domain")]
partsJson (FunctionParts ts cs) = JObject [("callers", JArray (map JString cs)), ("kind", JString "function"), ("paramTypes", JArray (map JString ts))]
partsJson (ForeignKeyParts cs ts) = JObject [("columns", JArray (map JString cs)), ("kind", JString "foreignKey"), ("targetColumns", JArray (map JString ts))]

ownerJson : StoredOwner -> Json
ownerJson OwnObject = JObject [("kind", JString "own")]
ownerJson (OwnedBy k) = JObject [("key", keyJson k), ("kind", JString "ownedBy")]


||| A stored object as canonical JSON (members in name order, as printJson prints them).
export
storedJson : StoredObject -> Json
storedJson s =
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", JString s.drop), ("key", keyJson s.key), ("kind", JString (kindText s.kind))
          , ("naming", JString (case s.naming of { AuthorNamed => "author"; ContentNamed => "content" })), ("owner", ownerJson s.owner), ("parts", partsJson s.parts)
          , ("statements", JArray (map JString (neToList s.statements))) ]
