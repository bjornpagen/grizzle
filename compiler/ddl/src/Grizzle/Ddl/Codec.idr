module Grizzle.Ddl.Codec

-- An installed object as the snapshot stores it: its key, its kind, the keys its CREATE resolved (so a later drop
-- or rebuild orders by them), the statements that created it (the printed DDL is the one equality between an
-- installed object and a planned one) and the parts a migration diffs by name: a table's persistence, columns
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
             | KFunction | KWriteFunction | KGrant | KRlsEnable | KPolicy | KPublication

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

public export
record StoredObject where
  constructor MkStoredObject
  key        : ObjKey
  kind       : ObjKind
  deps       : List ObjKey
  statements : NonEmpty String
  drop       : String
  parts      : StoredParts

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
kindAndParts (DbFunction f)      = (KFunction, FunctionParts (paramTypes (fnParams f)) (map identText (fnCallers f)))
kindAndParts (DbWriteFunction w) =
  (KWriteFunction, FunctionParts (paramTypes (writeSpec w).params) [identText (writeCaller w)])
kindAndParts (DbGrant _ _)       = (KGrant, NoParts)
kindAndParts (DbRlsEnable _)     = (KRlsEnable, NoParts)
kindAndParts (DbRlsPolicy _)     = (KPolicy, NoParts)
kindAndParts (DbPublication _)   = (KPublication, NoParts)

||| The stored form of an object; its dependencies sorted and without repeats.
export
storedOf : DbObject lockEv -> StoredObject
storedOf o = let (k, ps) = kindAndParts o in MkStoredObject (objKey o) k (sort (nub (objDeps o))) (printDdl o) (printDrop o) ps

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
classText KeyPublication = "publication"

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
classOf "publication" = Found KeyPublication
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
kindText KPublication = "publication"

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
kindOf "publication" = Found KPublication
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

||| A stored object as canonical JSON (members in name order, as printJson prints them).
export
storedJson : StoredObject -> Json
storedJson s =
  JObject [ ("deps", JArray (map keyJson s.deps)), ("drop", str s.drop), ("key", keyJson s.key), ("kind", str (kindText s.kind))
          , ("parts", partsJson s.parts), ("statements", strs (neToList s.statements)) ]
