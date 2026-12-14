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
             | KProviderView | KFunction | KWriteFunction | KGrant | KRlsEnable | KPolicy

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
kindAndParts (DbProviderView _)  = (KProviderView, NoParts)
kindAndParts (DbFunction f)      = (KFunction, FunctionParts (paramTypes (fnParams f)) (map identText (fnCallers f)))
kindAndParts (DbWriteFunction w) =
  (KWriteFunction, FunctionParts (paramTypes (writeSpec w).params) [identText (writeCaller w)])
kindAndParts (DbGrant _ _)       = (KGrant, NoParts)
kindAndParts (DbRlsEnable _)     = (KRlsEnable, NoParts)
kindAndParts (DbRlsPolicy _)     = (KPolicy, NoParts)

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
ownerOf _ = OwnObject

-- Whether an object is named by its content: a table, composite type or function whose own name Grizzle.Name reads
-- as a content name. (Read from the object's own name once, here, until Ddl.Object's records carry their Name object.)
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
export
storedOf : DbObject lockEv -> StoredObject
storedOf o =
  let (k, ps) = kindAndParts o in
  MkStoredObject (objKey o) k (sort (nub (objDeps o))) (printDdl o) (printDrop o) ps (ownerOf o) (namingOf o)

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
kindText KProviderView = "providerView"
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
kindOf "providerView" = Found KProviderView
kindOf "function" = Found KFunction
kindOf "writeFunction" = Found KWriteFunction
kindOf "grant" = Found KGrant
kindOf "rlsEnable" = Found KRlsEnable
kindOf "policy" = Found KPolicy
kindOf _ = Missing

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

ownerJson : StoredOwner -> Json
ownerJson OwnObject = JObject [("kind", str "own")]
ownerJson (OwnedBy k) = JObject [("key", keyJson k), ("kind", str "ownedBy")]

namingText : StoredNaming -> String
namingText AuthorNamed = "author"
namingText ContentNamed = "content"

||| A stored object as canonical JSON (members in name order, as printJson prints them).
export
storedJson : StoredObject -> Json
storedJson s =
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", str s.drop), ("key", keyJson s.key), ("kind", str (kindText s.kind))
          , ("naming", str (namingText s.naming)), ("owner", ownerJson s.owner), ("parts", partsJson s.parts)
          , ("statements", strs (neToList s.statements)) ]
