module RemovalTest

-- Ddl.Removal over three installations of one database, built as DDL objects and stored as their snapshots hold
-- them: metis exports a view (IssuedItem) to analytics, whose internals schema pins it with a zero-row view; qti stands
-- beside both, unrelated. `grizzle-ddl-test removal <command>` prints what compiler/ddl/test/pg19-removal.sh runs on
-- PostgreSQL 19: `roles` (every installation's roles and memberships), `install <root>` (its other objects, in a
-- creation order), `remove <root>` (its removal script), `retire` (analytics's migration to a snapshot without its pin,
-- the drops Migrate.Graph's diff gives).

import Data.List
import Data.String
import Data.List1
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Snapshot
import Grizzle.Ddl.Removal
import Grizzle.Migrate.Graph
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockPlanJson

%default total

Obj' : Type
Obj' = DbObject (\_, _ => ())

-- The fixture's names are author names (a check below says so of each).
un : String -> UserName
un s = case userName s of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash ("not an author name: " ++ s))

fixtureNames : List String
fixtureNames = ["metis", "analytics", "qti", "app", "web", "Item", "Part", "Recent", "IssuedItem", "pinMetisIssuedItem", "id", "item", "key", "folder", "pinned"]

col : String -> SqlIdent
col = spell . UserColumn . un

textColumn : String -> String -> ColumnObj
textColumn t c = StoredColumn (col c) (TyBuiltin TText) (spell (Derived NotNullName (OnUser (un t) [un c]))) Supplied

-- A table of text columns keyed by its first.
table : QualIdent -> String -> String -> List String -> TableObj
table q t k cs =
  MkTableObj q Logged (MkNonEmpty (textColumn t k) (map (textColumn t) cs))
    (spell (Derived PrimaryKeyName (OnUser (un t) [])), PlainKey (MkNonEmpty (col k) []) Refl) []

selectFrom : QualIdent -> List1 SelectItem -> WhereClause -> SelectStmt
selectFrom q items w =
  MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll items [FromTable q (spell (Alias 1))] w [] NoHaving)) [] NoLimit NoOffset NoRowLock

maintainerOf : String -> RoleObj
maintainerOf r = MkRoleObj (spell (MaintainerRole (un r))) MaintainerRole

readerOf : String -> RoleObj
readerOf r = MkRoleObj (spell (ReadRole (un r) (un "app"))) ReadRole

loginOf : String -> RoleObj
loginOf r = MkRoleObj (spell (LoginRole (un r) (un "web"))) LoginRole

readerRef : String -> RoleRef ReadRole
readerRef r = roleRef (MkRoleObj (spell (ReadRole (un r) (un "app"))) ReadRole)

maintainerRef : String -> RoleRef MaintainerRole
maintainerRef r = roleRef (MkRoleObj (spell (MaintainerRole (un r))) MaintainerRole)

loginRef : String -> RoleRef LoginRole
loginRef r = roleRef (MkRoleObj (spell (LoginRole (un r) (un "web"))) LoginRole)

userSchema : String -> SqlIdent
userSchema r = spell (UserSchema (un r))

rel : String -> String -> QualIdent
rel r n = spellIn (UserSchema (un r)) (UserRelation (un n))

internal : String -> FixedObj -> QualIdent
internal r f = spellIn (InternalsSchema (un r)) (Fixed f)

-- What every installation holds: its roles, its schema and internals schema with the installation row's table and its
-- migration ledger, Item and Part (a foreign key Part(item) onto Item(id), an index on it), the view Recent, and its
-- read role's grants.
common : String -> List Obj'
common r =
  let reader = readerRef r
      item = rel r "Item"
      part = rel r "Part" in
  [ DbRole (maintainerOf r), DbRole (readerOf r), DbRole (loginOf r)
  , DbMembership (MkMembershipObj reader (loginRef r))
  , DbSchema (userSchema r), DbSchema (spell (InternalsSchema (un r)))
  , DbTable (table (internal r InstallationTable) "installation" "key" [])
  , DbTable (table (internal r MigrationHistoryTable) "history" "folder" [])
  , DbTable (table item "Item" "id" []), DbTable (table part "Part" "id" ["item"])
  , DbForeignKey (MkForeignKeyObj (spell (Derived ForeignKeyName (OnUser (un "Part") [un "item"]))) part item
      (PlainRef (MkNonEmpty (col "item", col "id") []) Refl NoAction))
  , DbIndex (MkIndexObj (spell (Derived IndexName (OnUser (un "Part") [un "item"]))) part
      (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn (col "item") DefaultOpClass) []) [] Refl) AllRows)
  , DbView (MkViewObj (rel r "Recent") (selectFrom item (SelectStar ::: []) NoWhere))
  , DbGrant ReadRole (GrantUsage (userSchema r) reader)
  , DbGrant ReadRole (GrantSelect item (MkNonEmpty (col "id") []) reader)
  , DbGrant ReadRole (GrantSelect (rel r "Recent") (MkNonEmpty (col "id") []) reader)
  , DbGrant ReadRole (GrantUsage (spell (Fixed ExtensionsSchema)) reader) ]

-- metis exports IssuedItem to analytics's read role, the schema's USAGE to the role that installs analytics's pin, and
-- publishes Item; its inventory names the shared extensions schema.
metisObjects : List Obj'
metisObjects =
  let issued = rel "metis" "IssuedItem" in
  common "metis" ++
  [ DbSchema (spell (Fixed ExtensionsSchema))
  , DbView (MkViewObj issued (selectFrom (rel "metis" "Item") (SelectStar ::: []) NoWhere))
  , DbGrant ReadRole (GrantSelect issued (MkNonEmpty (col "id") []) (readerRef "analytics"))
  , DbGrant ReadRole (GrantUsage (userSchema "metis") (readerRef "analytics"))
  , DbGrant MaintainerRole (GrantUsage (userSchema "metis") (maintainerRef "analytics"))
  , DbPublication (MkPublicationObj (spell (Publication (un "metis"))) (MkNonEmpty (rel "metis" "Item") [])) ]

||| analytics's pin of metis's IssuedItem: a view of no rows over it, in analytics's internals schema, so PostgreSQL
||| records the dependency and refuses metis's drop of IssuedItem (2BP01) while analytics binds it.
pin : Obj'
pin = DbView (MkViewObj (spellIn (InternalsSchema (un "analytics")) (UserRelation (un "pinMetisIssuedItem")))
  (selectFrom (rel "metis" "IssuedItem") (SelectExpr (ELit (LitBool True)) (Labelled (col "pinned")) ::: [])
    (WhereExpr (ELit (LitBool False)))))

objectsOf : String -> List Obj'
objectsOf "metis"     = metisObjects
objectsOf "analytics" = common "analytics" ++ [pin]
objectsOf r           = common r

noLocks : Lookup LockPlan
noLocks = lockPlanFromJson (JObject [("holdings", JArray []), ("points", JArray [])])

snapshotOf : String -> List StoredObject -> Lookup Snapshot
snapshotOf r os = case noLocks of
  Found lp => case mkSnapshot (un r) (sha256 (bytesFromUtf8 ("desc " ++ r))) AdviceOff [] os (MkCatalogue [] []) lp of
    Built s => Found s
    _ => Missing
  Missing => Missing

removalFor : String -> List StoredObject -> RemovalPlan
removalFor r os = case snapshotOf r os of
  Found s => removalOf s
  Missing => NoOwnerRole

storedFor : String -> List StoredObject
storedFor r = map storedOf (objectsOf r)

-- A creation order of an installation's objects by their stored dependencies.
creationOrder : List StoredObject -> List StoredObject
creationOrder os =
  let inv = mapFromList (map (\o => (o.key, o)) os) in
  case topoSort (graphFromEdges (map (.key) os) (concatMap (\o => map (\d => (d, o.key)) (filter (\d => d /= o.key && memberMap d inv) o.deps)) os)) of
    Ordered ks => concatMap (\k => case lookupMap k inv of { Found o => [o]; Missing => [] }) ks
    Cyclic _ => []

isRoleKind : StoredObject -> Bool
isRoleKind o = case o.kind of
  KRole => True
  KMembership => True
  _ => False

isExtensions : StoredObject -> Bool
isExtensions o = o.key == schemaKey (spell (Fixed ExtensionsSchema))

-- The fate given each key.
fateAt : RemovalPlan -> ObjKey -> String
fateAt (Planned rm) k = case findFirst (\e => e.object.key == k) (removalInventory rm) of
  Found e => case e.fate of
    OwnDrop => "own"
    WithTable _ => "table"
    RoleDrop => "role"
    Kept => "kept"
  Missing => "absent"
fateAt _ _ = "unplanned"

planned : RemovalPlan -> Bool
planned (Planned _) = True
planned _ = False

grantKeyOf : Obj' -> ObjKey
grantKeyOf o = (storedOf o).key

export
removalChecks : List (String, Bool)
removalChecks =
  let m = removalFor "metis" (storedFor "metis")
      ix = storedOf (the Obj' $ DbIndex (MkIndexObj (spell (Derived IndexName (OnUser (un "Part") [un "item"]))) (rel "metis" "Part")
              (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn (col "item") DefaultOpClass) []) [] Refl) AllRows))
      extGrant = storedOf (the Obj' (DbGrant ReadRole (GrantUsage (spell (Fixed ExtensionsSchema)) (readerRef "metis"))))
      ownGrant = storedOf (the Obj' (DbGrant ReadRole (GrantUsage (userSchema "metis") (readerRef "metis")))) in
  [ ("removal: the fixture's names are author names", all (\s => case userName s of { IsUserName _ => True; _ => False }) fixtureNames)
  , ("removal: each installation's snapshot plans a removal", all (\r => planned (removalFor r (storedFor r))) ["metis", "analytics", "qti"])
  , ("removal: an index goes with its table", fateAt m ix.key == "table")
  , ("removal: the extensions schema is kept", fateAt m (schemaKey (spell (Fixed ExtensionsSchema))) == "kept")
  , ("removal: a grant on the extensions schema is revoked with the roles", fateAt m extGrant.key == "role")
  , ("removal: a grant on its own schema is revoked in the transaction", fateAt m ownGrant.key == "own")
  , ("removal: a snapshot without its internals schema is refused", case removalFor "metis" (filter (\o => o.key /= schemaKey (spell (InternalsSchema (un "metis")))) (storedFor "metis")) of
      NoInternalsSchema _ => True
      _ => False)
  , ("removal: a snapshot without a role is refused", case removalFor "metis" (filter (not . isRoleKind) (storedFor "metis")) of
      NoOwnerRole => True
      _ => False)
  , ("removal: an index whose table is not in the inventory is refused", case removalFor "metis" (filter (\o => o.key /= typeRelKey (rel "metis" "Part")) (storedFor "metis")) of
      IndexOfNoTable _ => True
      _ => False)
  , ("removal: no statement drops CASCADE", case m of
      Planned rm => not (any (isInfixOf "CASCADE") (removalTransaction rm ++ removalRoleSection rm))
      _ => False)
  , ("removal: a watching installation drops its slot by name", case m of
      Planned rm => case removalReplication rm of { Watched s => s == identText (spell (ReplicationSlot (un "metis"))); NotWatched => False }
      _ => False) ]

statementsOf : StoredObject -> List String
statementsOf o = map (++ ";") (neToList o.statements)

-- analytics's migration to its snapshot without the pin: the drops the diff gives.
retireDrops : List String
retireDrops = case diffStored (storedFor "analytics") (map storedOf (common "analytics")) of
  Diffed ns _ => concatMap (\c => case c of { Dropped o => [o.drop ++ ";"]; _ => [] }) ns
  Malformed _ => ["-- FAILED: the diff is malformed"]

||| `removal roles | install <root> | remove <root> | retire`; Missing for any other command.
export
removalCommand : List String -> Lookup (List String)
removalCommand ["roles"] = Found (concatMap (\r => concatMap statementsOf (creationOrder (filter isRoleKind (storedFor r)))) ["metis", "analytics", "qti"])
removalCommand ["install", r] = Found (concatMap statementsOf (filter (\o => not (isRoleKind o || isExtensions o)) (creationOrder (storedFor r))))
removalCommand ["remove", r] = case removalFor r (storedFor r) of
  Planned rm => Found [printRemoval rm]
  _ => Missing
removalCommand ["retire"] = Found retireDrops
removalCommand _ = Missing
