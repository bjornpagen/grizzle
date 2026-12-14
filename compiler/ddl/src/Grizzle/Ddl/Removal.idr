module Grizzle.Ddl.Removal

-- Removing one installation by hand, in plain PostgreSQL, with no grizzle program running (GRZ-2349). An
-- installation's committed snapshot is its explicit inventory: every object it installed, by exact identity, with the
-- statement that drops it (Ddl.Codec). From it this module prints one inspectable script of four sections:
--
-- 1. the inventory: every stored object, one line each, with the section and statement that removes it;
-- 2. one transaction: two refusals, then every drop, RESTRICT (PostgreSQL's default; never CASCADE), each object
--    after everything that depends on it (the reverse of a creation order of the inventory's own dependencies);
-- 3. the roles (cluster-global): the grants on targets outside the inventory, the memberships, then DROP ROLE;
-- 4. the resources outside any transaction: the installation's logical replication slot, when it watches.
--
-- The refusals of section 2, each raised before any drop, with every offender named:
-- - ownership not proved (42501): an inventory schema missing (3F000), or any schema, relation, type, function or
--   publication of the inventory's schemas owned by a role outside the inventory's roles;
-- - an attached stray (2BP01): a trigger, rule or policy on an inventory table that the inventory does not hold;
-- - a foreign dependent (2BP01): any object outside the inventory's schemas depending on one inside them (another
--   installation's view, foreign key, function or pin view). PostgreSQL's RESTRICT refuses the same drop with the
--   same SQLSTATE, so the check names every offender at once and PostgreSQL stays the backstop.
-- A schema of the inventory holding an object the inventory does not list makes its DROP SCHEMA refuse (2BP01): the
-- script never guesses by prefix, it removes exactly what the snapshot installed or nothing.
--
-- An index is removed with its table (its stored drop is CONCURRENTLY, which no transaction may run, and a table's
-- own indexes are its parts, which RESTRICT drops with it). The extensions schema (grizzle_extensions) is shared by
-- every installation of the database and is never touched. Sections 3 and 4 each refuse (55000) to run while any
-- inventory schema still stands, so they cannot run ahead of an uncommitted section 2.

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Print
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Snapshot

%default total

-- The plan ------------------------------------------------------------------------------------------------------------

||| How an inventory object leaves the database.
public export
data Fate : Type where
  ||| Its own stored drop statement, in section 2.
  OwnDrop  : Fate
  ||| Its table's DROP TABLE, in section 2 (an index).
  WithTable : (table : ObjKey) -> Fate
  ||| Its own stored drop statement, in section 3 (a role, a membership, a grant on a target outside the inventory).
  RoleDrop : Fate
  ||| Never: the database's shared extensions schema.
  Kept     : Fate

public export
record Entry where
  constructor MkEntry
  object : StoredObject
  fate   : Fate

||| Whether the installation streams live reads: the slot to drop, named by its root.
public export
data Replication = NotWatched | Watched String   -- the slot

||| One installation's removal, built only by removalOf from a snapshot (its fields are private), so no caller pairs
||| an inventory with the drops or refusal checks of another.
export
record Removal where
  constructor MkRemoval
  root        : RootName
  description : Digest
  ||| Every stored object, in key order.
  inventory   : List Entry
  ||| The inventory's schemas, the extensions schema excepted: what the refusals read.
  schemas     : NonEmpty String
  ||| The inventory's roles: the owners the ownership proof admits.
  roles       : NonEmpty String
  publications : List String
  ||| The inventory's row security policies, each as its schema, table and name.
  policies    : List (String, String, String)
  ||| Section 2's drops, each after everything depending on it.
  transaction : List String
  ||| Section 3's statements, in the same order.
  roleSection : List String
  replication : Replication

||| Every stored object of the snapshot and how it leaves, in key order.
export
removalInventory : Removal -> List Entry
removalInventory = inventory

||| Section 2's drops, in order.
export
removalTransaction : Removal -> List String
removalTransaction = transaction

||| Section 3's statements, in order.
export
removalRoleSection : Removal -> List String
removalRoleSection = roleSection

export
removalReplication : Removal -> Replication
removalReplication = replication

||| A removal, or why the snapshot cannot be removed by an explicit inventory.
public export
data RemovalPlan : Type where
  Planned : Removal -> RemovalPlan
  ||| The inventory lacks the installation's internals schema, so it cannot be told an installation's.
  NoInternalsSchema : RootName -> RemovalPlan
  ||| The inventory holds no role, so no owner can be proved.
  NoOwnerRole : RemovalPlan
  ||| An index whose table the inventory does not hold.
  IndexOfNoTable : ObjKey -> RemovalPlan
  ||| The inventory's dependencies cycle, so no drop order exists.
  DependencyCycle : NonEmpty ObjKey -> RemovalPlan

-- Deciding fates ------------------------------------------------------------------------------------------------------

extensionsKey : ObjKey
extensionsKey = schemaKey (spell (Fixed ExtensionsSchema))

internalsKey : RootName -> ObjKey
internalsKey r = schemaKey (spell (InternalsSchema r))

isKind : ObjKind -> ObjKind -> Bool
isKind a b = kindText a == kindText b

-- A grant's target: its one dependency that is not a role.
grantTarget : StoredObject -> Lookup ObjKey
grantTarget o = case filter (\k => objClassTag k.objClass /= objClassTag KeyRole) o.deps of
  (t :: _) => Found t
  []       => Missing

-- The table an index is on: its one dependency that is a table of the inventory.
indexTable : TotalMap ObjKey StoredObject -> StoredObject -> Lookup ObjKey
indexTable inv o = case filter (\k => case lookupMap k inv of { Found t => isKind t.kind KTable; Missing => False }) o.deps of
  (t :: _) => Found t
  []       => Missing

fateOf : TotalMap ObjKey StoredObject -> StoredObject -> Either ObjKey Fate
fateOf inv o =
  if o.key == extensionsKey then Right Kept else case o.kind of
    KRole       => Right RoleDrop
    KMembership => Right RoleDrop
    KIndex      => maybeTable (indexTable inv o)
    KGrant      => case grantTarget o of
      Found t => Right (if t /= extensionsKey && memberMap t inv then OwnDrop else RoleDrop)
      Missing => Right RoleDrop
    _           => Right OwnDrop
  where
    maybeTable : Lookup ObjKey -> Either ObjKey Fate
    maybeTable (Found t) = Right (WithTable t)
    maybeTable Missing   = Left o.key

-- The inventory's own dependency graph: an edge from each dependency the inventory holds to its dependent (a creation
-- order); a self-edge (a function calling itself) is no constraint.
creationGraph : TotalMap ObjKey StoredObject -> List StoredObject -> Graph ObjKey
creationGraph inv os =
  graphFromEdges (map (.key) os)
    (concatMap (\o => map (\d => (d, o.key)) (filter (\d => d /= o.key && memberMap d inv) o.deps)) os)

firstPart : ObjKey -> List String
firstPart k = case k.parts of
  (p :: _) => [p]
  []       => []

decideAll : TotalMap ObjKey StoredObject -> List StoredObject -> Either ObjKey (List Entry)
decideAll _ [] = Right []
decideAll inv (o :: os) = case fateOf inv o of
  Left k  => Left k
  Right f => map (MkEntry o f ::) (decideAll inv os)

isOwnDrop : Fate -> Bool
isOwnDrop OwnDrop = True
isOwnDrop _       = False

isRoleDrop : Fate -> Bool
isRoleDrop RoleDrop = True
isRoleDrop _        = False

-- The drop statements of the objects of one kind of fate, in the order given.
dropsOf : (Fate -> Bool) -> TotalMap ObjKey Fate -> TotalMap ObjKey StoredObject -> List ObjKey -> List String
dropsOf p fates inv = concatMap (\k => case (lookupMap k fates, lookupMap k inv) of
  (Found f, Found o) => if p f then [o.drop] else []
  _ => [])

policyParts : List String -> List (String, String, String)
policyParts [sc, t, n] = [(sc, t, n)]
policyParts _          = []

||| The removal of the installation a snapshot describes.
export
removalOf : Snapshot -> RemovalPlan
removalOf s =
  let os  = snapshotObjects s
      r   = snapshotRoot s
      inv = mapFromList (map (\o => (o.key, o)) os) in
  if not (memberMap (internalsKey r) inv) then NoInternalsSchema r else
  case decideAll inv os of
    Left k => IndexOfNoTable k
    Right entries =>
      let fates   = mapFromList (map (\e => (e.object.key, e.fate)) entries)
          schemas = concatMap (\o => if isKind o.kind KSchema && o.key /= extensionsKey then firstPart o.key else []) os
          roles   = concatMap (\o => if isKind o.kind KRole then firstPart o.key else []) os
          pubs    = concatMap (\o => if isKind o.kind KPublication then firstPart o.key else []) os
          pols    = concatMap (\o => if isKind o.kind KPolicy then policyParts o.key.parts else []) os in
      case (neFromList schemas, neFromList roles) of
        (EmptyList, _) => NoInternalsSchema r
        (_, EmptyList) => NoOwnerRole
        (HasElements ss, HasElements rs) => case topoSort (creationGraph inv os) of
          Cyclic c => DependencyCycle c
          Ordered created =>
            let dropOrder = reverse created
                repl = case pubs of
                  [] => NotWatched
                  _  => Watched (identText (spell (ReplicationSlot r))) in
            Planned (MkRemoval r (snapshotDescription s) entries ss rs pubs pols (dropsOf isOwnDrop fates inv dropOrder) (dropsOf isRoleDrop fates inv dropOrder) repl)

-- Printing ------------------------------------------------------------------------------------------------------------

textArray : List String -> String
textArray xs = "ARRAY[" ++ joinBy ", " (map printTextLiteral xs) ++ "]::pg_catalog.text[]"

keyText : ObjKey -> String
keyText k = classText k.objClass ++ " " ++ joinBy "." k.parts

fateText : Fate -> String
fateText OwnDrop       = "section 2, its own drop"
fateText (WithTable t) = "section 2, with " ++ keyText t
fateText RoleDrop      = "section 3, its own drop"
fateText Kept          = "never: shared by every installation of the database"

-- One line per object; a comment, so no text of a name can end it (Name admits no line break in an identifier).
inventoryLine : Entry -> String
inventoryLine e = "--   " ++ kindText e.object.kind ++ " " ++ joinBy "." e.object.key.parts ++ ": " ++ fateText e.fate

block : String -> String
block body = "DO $grizzle$\n" ++ body ++ "$grizzle$"

-- The objects (by class) of the inventory's schemas, with an identity and an owner each.
ownedObjects : String -> String
ownedObjects s =
  "SELECT 'schema ' || pg_catalog.quote_ident(n.nspname) AS what, n.nspowner AS owner FROM pg_catalog.pg_namespace n WHERE n.nspname = ANY (" ++ s ++ ")\n"
    ++ "    UNION ALL SELECT 'relation ' || c.oid::pg_catalog.regclass::pg_catalog.text, c.relowner FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ANY (" ++ s ++ ")\n"
    ++ "    UNION ALL SELECT 'type ' || t.oid::pg_catalog.regtype::pg_catalog.text, t.typowner FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = ANY (" ++ s ++ ")\n"
    ++ "    UNION ALL SELECT 'function ' || p.oid::pg_catalog.regprocedure::pg_catalog.text, p.proowner FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = ANY (" ++ s ++ ")"

refusal : String -> String -> String -> String
refusal code message detail =
  "    RAISE EXCEPTION USING ERRCODE = '" ++ code ++ "', MESSAGE = " ++ printTextLiteral message ++ ", DETAIL = " ++ detail ++ ";"

ownershipCheck : Removal -> String
ownershipCheck rm =
  let s = textArray (neToList rm.schemas)
      who = "grizzle removal of installation " ++ userNameText rm.root ++ " refused: " in
  block (unlines
    [ "DECLARE missing pg_catalog.text; stray pg_catalog.text;"
    , "BEGIN"
    , "  SELECT pg_catalog.string_agg(pg_catalog.quote_ident(x), ', ' ORDER BY x) INTO missing FROM pg_catalog.unnest(" ++ s ++ ") x"
    , "    WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_namespace n WHERE n.nspname = x);"
    , "  IF missing IS NOT NULL THEN"
    , refusal "3F000" (who ++ "its schemas are not in this database") "missing"
    , "  END IF;"
    , "  SELECT pg_catalog.string_agg(o.what || ' owned by ' || pg_catalog.quote_ident(r.rolname), '; ' ORDER BY o.what) INTO stray FROM ("
    , "    " ++ ownedObjects s
    , "    UNION ALL SELECT 'publication ' || pg_catalog.quote_ident(p.pubname), p.pubowner FROM pg_catalog.pg_publication p WHERE p.pubname = ANY (" ++ textArray rm.publications ++ ")"
    , "  ) o JOIN pg_catalog.pg_roles r ON r.oid = o.owner WHERE NOT r.rolname = ANY (" ++ textArray (neToList rm.roles) ++ ");"
    , "  IF stray IS NOT NULL THEN"
    , refusal "42501" (who ++ "objects in its schemas are owned by roles it did not install, so it is not proved to own them") "stray"
    , "  END IF;"
    , "END" ])

-- The schema of a dependent that stands on a relation (a view's rule, a trigger, a policy, a column default), which
-- pg_identify_object does not name: its relation's.
relSchema : String -> String -> String -> String
relSchema relid from w =
  "n.nspname FROM " ++ from ++ " JOIN pg_catalog.pg_class c ON c.oid = " ++ relid
    ++ " JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE " ++ w ++ ".oid = d.objid)"

-- Every dependency onto an object of the inventory's schemas from an object outside them, but an internal one (a
-- TOAST table, a view's own rule: parts of the object they depend on). A dependent in no schema is outside them, but
-- the membership of a table in one of the inventory's own publications. An automatic dependent outside them (a
-- sequence owned by a column, a partition) is refused too: RESTRICT would drop it silently.
foreignCheck : Removal -> String
foreignCheck rm =
  let s = textArray (neToList rm.schemas) in
  block (unlines
    [ "DECLARE found pg_catalog.text;"
    , "BEGIN"
    , "  SELECT pg_catalog.string_agg(pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) || ' depends on ' || pg_catalog.pg_describe_object(d.refclassid, d.refobjid, d.refobjsubid), '; ' ORDER BY 1)"
    , "    INTO found"
    , "    FROM pg_catalog.pg_depend d"
    , "    JOIN (SELECT 'pg_catalog.pg_class'::pg_catalog.regclass AS c, c.oid FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ANY (" ++ s ++ ")"
    , "          UNION ALL SELECT 'pg_catalog.pg_type'::pg_catalog.regclass, t.oid FROM pg_catalog.pg_type t JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = ANY (" ++ s ++ ")"
    , "          UNION ALL SELECT 'pg_catalog.pg_proc'::pg_catalog.regclass, p.oid FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = ANY (" ++ s ++ ")"
    , "          UNION ALL SELECT 'pg_catalog.pg_namespace'::pg_catalog.regclass, n.oid FROM pg_catalog.pg_namespace n WHERE n.nspname = ANY (" ++ s ++ ")) o"
    , "      ON d.refclassid = o.c AND d.refobjid = o.oid"
    , "    CROSS JOIN LATERAL (SELECT CASE d.classid"
    , "      WHEN 'pg_catalog.pg_rewrite'::pg_catalog.regclass THEN (SELECT " ++ relSchema "w.ev_class" "pg_catalog.pg_rewrite w" "w"
    , "      WHEN 'pg_catalog.pg_trigger'::pg_catalog.regclass THEN (SELECT " ++ relSchema "w.tgrelid" "pg_catalog.pg_trigger w" "w"
    , "      WHEN 'pg_catalog.pg_policy'::pg_catalog.regclass THEN (SELECT " ++ relSchema "w.polrelid" "pg_catalog.pg_policy w" "w"
    , "      WHEN 'pg_catalog.pg_attrdef'::pg_catalog.regclass THEN (SELECT " ++ relSchema "w.adrelid" "pg_catalog.pg_attrdef w" "w"
    , "      ELSE (pg_catalog.pg_identify_object(d.classid, d.objid, 0)).schema END AS schema) x"
    , "   WHERE d.deptype <> 'i' AND NOT COALESCE(x.schema = ANY (" ++ s ++ "), false)"
    , "     AND NOT (d.classid = 'pg_catalog.pg_publication_rel'::pg_catalog.regclass AND EXISTS ("
    , "       SELECT FROM pg_catalog.pg_publication_rel pr JOIN pg_catalog.pg_publication p ON p.oid = pr.prpubid"
    , "        WHERE pr.oid = d.objid AND p.pubname = ANY (" ++ textArray rm.publications ++ ")));"
    , "  IF found IS NOT NULL THEN"
    , refusal "2BP01" ("grizzle removal of installation " ++ userNameText rm.root ++ " refused: objects outside it still depend on it") "found"
    , "  END IF;"
    , "END" ])

-- What DROP TABLE would take with an inventory table but the inventory does not hold: a trigger (grizzle installs
-- none; a foreign key's are internal), a rule but a view's own, a policy it did not install. Each stands on its
-- table, not in a schema, so neither DROP SCHEMA RESTRICT nor the dependency check sees it.
-- A relation of the inventory's schemas, joined to the catalogue row of the object standing on it.
onOurs : String -> String -> String
onOurs schemas rel =
  " JOIN pg_catalog.pg_class c ON c.oid = " ++ rel ++ " JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ANY (" ++ schemas ++ ")"

-- The inventory's policies as a VALUES list, none when it holds none.
policyFilter : List (String, String, String) -> String
policyFilter [] = ""
policyFilter ps =
  "\n      AND NOT EXISTS (SELECT FROM (VALUES " ++ joinBy ", " (map (\(a, b, c) => "(" ++ printTextLiteral a ++ ", " ++ printTextLiteral b ++ ", " ++ printTextLiteral c ++ ")") ps)
    ++ ") v (s, t, p) WHERE v.s = n.nspname AND v.t = c.relname AND v.p = y.polname)"

strayCheck : Removal -> String
strayCheck rm =
  let s = textArray (neToList rm.schemas) in
  block (unlines
    [ "DECLARE stray pg_catalog.text;"
    , "BEGIN"
    , "  SELECT pg_catalog.string_agg(x.what, '; ' ORDER BY x.what) INTO stray FROM ("
    , "    SELECT 'trigger ' || pg_catalog.quote_ident(g.tgname) || ' on ' || c.oid::pg_catalog.regclass::pg_catalog.text AS what FROM pg_catalog.pg_trigger g" ++ onOurs s "g.tgrelid" ++ " AND NOT g.tgisinternal"
    , "    UNION ALL SELECT 'rule ' || pg_catalog.quote_ident(w.rulename) || ' on ' || c.oid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_rewrite w" ++ onOurs s "w.ev_class" ++ " AND NOT (w.rulename = '_RETURN' AND c.relkind IN ('v', 'm'))"
    , "    UNION ALL SELECT 'policy ' || pg_catalog.quote_ident(y.polname) || ' on ' || c.oid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_policy y" ++ onOurs s "y.polrelid" ++ policyFilter rm.policies
    , "  ) x;"
    , "  IF stray IS NOT NULL THEN"
    , refusal "2BP01" ("grizzle removal of installation " ++ userNameText rm.root ++ " refused: its tables carry objects it did not install, which their drop would take") "stray"
    , "  END IF;"
    , "END" ])

-- Sections 3 and 4 run only once section 2 has committed.
afterRemoval : Removal -> String -> String
afterRemoval rm section =
  block (unlines
    [ "BEGIN"
    , "  IF EXISTS (SELECT FROM pg_catalog.pg_namespace n WHERE n.nspname = ANY (" ++ textArray (neToList rm.schemas) ++ ")) THEN"
    , refusal "55000" (section ++ " of the removal of installation " ++ userNameText rm.root ++ " refused: section 2 has not committed") "'its schemas still stand'"
    , "  END IF;"
    , "END" ])

statements : List String -> List String
statements = map (++ ";")

replicationSection : Removal -> List String
replicationSection rm = case rm.replication of
  NotWatched => ["-- (none: the installation has no publication, so no slot)"]
  Watched slot =>
    statements
      [ afterRemoval rm "section 4"
      , "SELECT pg_catalog.pg_drop_replication_slot(s.slot_name) FROM pg_catalog.pg_replication_slots s WHERE s.slot_name = "
          ++ printTextLiteral slot ++ " AND s.database = pg_catalog.current_database()" ]

||| The removal script: plain SQL, run whole by `psql -v ON_ERROR_STOP=1 -f`.
export
printRemoval : Removal -> String
printRemoval rm =
  unlines (
    [ "-- Removal of grizzle installation " ++ userNameText rm.root ++ " (schema description " ++ digestHex rm.description ++ ")."
    , "-- Run whole with psql -v ON_ERROR_STOP=1 -f, sections in order, with no program of the installation connected."
    , "--"
    , "-- Section 1: the inventory, every object the installation's snapshot holds (" ++ show (length rm.inventory) ++ "), and what removes it."
    ] ++ map inventoryLine rm.inventory ++
    [ ""
    , "-- Section 2: one transaction. Refused, before any drop, unless the installation's ownership is proved and nothing"
    , "-- outside it depends on it; then every object, RESTRICT, each after its dependents."
    , "BEGIN;"
    ] ++ statements (ownershipCheck rm :: foreignCheck rm :: strayCheck rm :: rm.transaction) ++
    [ "COMMIT;"
    , ""
    , "-- Section 3: the roles, which are the cluster's, not the database's. DROP ROLE refuses (2BP01) while a role still"
    , "-- owns or holds anything, in this database or another."
    , "BEGIN;"
    ] ++ statements (afterRemoval rm "section 3" :: rm.roleSection) ++
    [ "COMMIT;"
    , ""
    , "-- Section 4: what no transaction holds: the logical replication slot (dropping one is not transactional)."
    ] ++ replicationSection rm)
