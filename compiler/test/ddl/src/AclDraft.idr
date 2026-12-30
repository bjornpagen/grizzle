||| Column grants across a Draft (Codex's per-column GrantObj repair): a reader granted SELECT on (id, title) narrowed to
||| (id), and widened back, by Migrate.Draft's own folders. `grizzle-ddl-acl` (no argument) checks the folders' text: each
||| change grants or revokes the one column that changed and never touches id; `grizzle-ddl-acl sql` prints both cases as
||| one transaction each (rolled back), for acl/pg19.sh to run on PostgreSQL 19 and read has_column_privilege.
module AclDraft

import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Desc.History
import Grizzle.Desc.Located
import Grizzle.Desc.Decode
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Check.Installation
import Grizzle.Logical.Build
import Grizzle.Logical.Sql
import Grizzle.Scalar.Sql
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Access.Endpoint
import DraftBeside
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Access
import Grizzle.Ddl.Claims
import Grizzle.Ddl.Print
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Draft
import Grizzle.Ddl.Law
import Grizzle.Json
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Ddl.Alter
import System
import Data.List
import Data.String
import TestDesc

%default total

0 NoLocks : Evidence
NoLocks = NoBodies

data Projection = IdOnly | IdAndTitle | IdAndTitleTwice | TitleDropped

target : RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> IdentName -> IdentName -> IdentName -> IdentName -> Projection -> Target NoLocks
target rp cm root rel user key title projection =
  let schema = spell (UserSchema root)
      table = spellIn (UserSchema root) (UserRelation rel)
      rn = spell (ReadRole root user)
      ref = the (RoleRef ReadRole) (roleRef (MkRoleObj rn ReadRole ()))
      col = \u => spell (UserColumn u)
      field = \u, t => StoredColumn (col u) (TyBuiltin t) (spell (TableConstraint rel (NotNullOf u))) Supplied
      fields = MkNonEmpty (field key TInt4) (case projection of TitleDropped => []; _ => [field title TText])
      pk = (spell (Derived PrimaryKeyName (OnUser rel [])), PlainKey (MkNonEmpty (col key) []) Refl)
      tableObj = MkTableObj table Logged fields pk [] Written FullPages
      selection = MkNonEmpty (col key) (case projection of IdOnly => []; IdAndTitle => [col title]; IdAndTitleTwice => [col title, col key, col title]; TitleDropped => [])
      cat = MkCatalogue [] []
      summary = case projection of IdOnly => "id"; IdAndTitle => "id,title"; IdAndTitleTwice => "id,title"; TitleDropped => "id, no title"
  in MkTarget root testDesc testDesc AdviceOff (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 summary))) []
       ([DbSchema schema, DbTable tableObj, DbRole (MkRoleObj rn ReadRole ()),
        DbGrant ReadRole (GrantUsage schema ref)] ++
        map (\c => DbGrant ReadRole (GrantSelect table c ref)) (neToList selection))
       (MkCatalogue [] []) rp cm emptyCodebook [] [] []

covering
draftText : (0 pg : Pg19Assumed) -> History Snapshot -> Target NoLocks -> Either String (String, History Snapshot)
draftText pg prior goal =
  case draft pg prior goal noAuthorization of
    Done d@(Drafted _ _ next) => Right (concatMap folderFileText (draftFiles d), Installed next)
    Done _ => Left "an empty draft"
    Internal err => Left (renderDoc (iceDoc err))
    Refused errs => Left (joinBy "\n" (map (renderDoc . refusalMessage) (neToList errs)))

-- Each case: its label, the first draft's text and the change's text.
covering
cases : (0 pg : Pg19Assumed) -> (Projection -> Target NoLocks) -> Either String (List (String, String, String))
cases pg mk = do
  let run = \label, before, after => do
        (t1, prior) <- draftText pg Fresh (mk before)
        (t2, _) <- draftText pg prior (mk after)
        pure (label, t1, t2)
  n <- run "narrow: expected t|t then t|f" IdAndTitle IdOnly
  w <- run "widen: expected t|f then t|t" IdOnly IdAndTitle
  pure [n, w]

-- A granted column dropped from its table: whether the draft refuses it (a table changed under its key is not drafted,
-- so no ALTER TABLE ... DROP COLUMN can run beside a standing column grant).
covering
columnDropRefused : (0 pg : Pg19Assumed) -> (Projection -> Target NoLocks) -> Bool
columnDropRefused pg mk = case draftText pg Fresh (mk IdAndTitle) of
  Right (_, prior) => case draft pg prior (mk TitleDropped) noAuthorization of
    Refused _ => True
    _ => False
  Left _ => False

-- The column changes as Ddl.Alter states them, over the grants a target holds on the item table.
columnChanges : RootName -> IdentName -> IdentName -> IdentName -> Target NoLocks -> List (List String)
columnChanges root rel title headline goal =
  let stored = map storedOf goal.objects
      t = spellIn (UserSchema root) (UserRelation rel)
      ti = spell (UserColumn title)
      hd = spell (UserColumn headline)
  in [ neToList (printChange {ev = NoLocks} (DropColumn t ti (grantsOnColumn t ti stored) []))
     , neToList (printChange {ev = NoLocks} (RenameColumn t ti hd (grantsOnColumn t ti stored) (grantsOnColumn t hd stored)))
     , neToList (printChange {ev = NoLocks} (AddColumn t ti (TyBuiltin TText) (spell (Alias 2)) (LitBool False) (grantsOnColumn t ti stored))) ]

-- A target stating each column's grant twice (two producers of one reader's grant): its fresh draft's text.
covering
twice : (0 pg : Pg19Assumed) -> (Projection -> Target NoLocks) -> Either String String
twice pg mk = map fst (draftText pg Fresh (mk IdAndTitleTwice))

state : String
state = "SELECT has_column_privilege('r__aclproof__reader', 'aclproof.item', 'id', 'SELECT') AS can_id, has_column_privilege('r__aclproof__reader', 'aclproof.item', 'title', 'SELECT') AS can_title;"

-- A stored grant as a snapshot holds it: its key's parts and its drop.
storedGrant : List String -> String -> Json
storedGrant parts drop =
  JObject [ ("deps", JArray []), ("drop", JString drop)
          , ("key", JObject [("class", JString "grant"), ("parts", JArray (map JString parts))])
          , ("kind", JString "grant"), ("naming", JString "author"), ("owner", JObject [("kind", JString "own")])
          , ("parts", JObject [("kind", JString "none")]), ("statements", JArray [JString "GRANT"]) ]

reads : Json -> Bool
reads j = case readStored [] j of
  StoredIs _ => True
  StoredUnreadable _ _ => False

columnDrop : String
columnDrop = "REVOKE SELECT (\"title\") ON TABLE \"aclproof\".\"item\" FROM \"r__aclproof__reader\""

count : String -> String -> Nat
count needle hay = length (filter (isPrefixOf needle) (tails (unpack hay) >>= \cs => [pack cs]))

checks : List (List String) -> Bool -> Either String String -> List (String, String, String) -> List (String, Bool)
checks cols dropRefused dup [(_, _, narrow), (_, _, widen)] =
  [ ("a granted column dropped from its table is refused, never drafted beside its standing grant", dropRefused)
  , ("a column change carries its column's grants: revoked before a drop, revoked and granted around a rename, granted after an add",
      case cols of
        [drop, rename, add] =>
          (case drop of { [r, d] => isPrefixOf "REVOKE SELECT (\"title\")" r && isInfixOf "DROP COLUMN" d; _ => False })
          && (case rename of { (r :: n :: _) => isPrefixOf "REVOKE SELECT (\"title\")" r && isInfixOf "RENAME COLUMN" n; _ => False })
          && (case add of { [a, g] => isInfixOf "ADD COLUMN" a && isPrefixOf "GRANT SELECT (\"title\")" g; _ => False })
        _ => False) ] ++
  [ ("a grant two producers state is one object: drafted, each column granted once",
      case dup of
        Right t => count "GRANT SELECT (\"id\")" t == 1 && count "GRANT SELECT (\"title\")" t == 1
        Left _ => False) ] ++
  [ ("narrowing revokes title alone and leaves id", isInfixOf "REVOKE SELECT (\"title\")" narrow && not (isInfixOf "(\"id\")" narrow))
  , ("widening grants title alone and leaves id", isInfixOf "GRANT SELECT (\"title\")" widen && not (isInfixOf "(\"id\")" widen))
  , ("a stored column grant reads back", reads (storedGrant ["r__aclproof__reader", "SELECT", "3", "aclproof", "item", "title"] columnDrop))
  , ("a stored table-wide SELECT grant is refused: its REVOKE would cascade over every column grant",
      not (reads (storedGrant ["r__aclproof__reader", "SELECT", "3", "aclproof", "item"] "REVOKE SELECT ON TABLE \"aclproof\".\"item\" FROM \"r__aclproof__reader\"")))
  , ("a stored column grant whose drop revokes the whole table is refused",
      not (reads (storedGrant ["r__aclproof__reader", "SELECT", "3", "aclproof", "item", "title"] "REVOKE SELECT ON TABLE \"aclproof\".\"item\" FROM \"r__aclproof__reader\"")))
  , ("a stored grouped grant is refused", not (reads (storedGrant ["r__aclproof__reader", "SELECT", "3", "aclproof", "item", "id", "title"] "REVOKE SELECT (\"id\", \"title\") ON TABLE x FROM y")))
  , ("a stored USAGE grant on a table class is refused", not (reads (storedGrant ["r__aclproof__reader", "USAGE", "3", "aclproof"] "REVOKE USAGE ON SCHEMA \"aclproof\" FROM y"))) ]
checks _ _ _ _ = [("two cases", False)]

-- Multi-layer authority regression (FAN-2 P0 Bug #2 + D-LC6-2):
-- Vocab (enum Status, refinement Code; no tables), Flow (enum StaffRole, claim StaffMembership, private table FlowJob),
-- Facts (Item using Vocab.Status & Vocab.Code; Embedding using vector(3)), and root App (principals staffReader,
-- flowAdmin, publicReader). staffReader and flowAdmin hold StaffMembership (StaffRole in Flow) while their read roles
-- touch only Facts tables; publicReader reads only Facts.Embedding.
schemaUsageFixture : String
schemaUsageFixture =
  "{\"description\":{\"root\":\"App\",\"schemas\":["
    -- Layer 0: Flow (claim enum StaffRole + claim StaffMembership + private table FlowJob)
    ++ "{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"role\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}}],\"name\":\"StaffMembership\",\"shape\":{\"kind\":\"product\"},\"source\":{\"kind\":\"attested\"}}],"
    ++ "\"constraints\":[],\"endpoints\":[],"
    ++ "\"enumerations\":[{\"name\":\"StaffRole\",\"values\":{\"kind\":\"unordered\",\"values\":[\"admin\",\"member\"]}}],"
    ++ "\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Flow\",\"policies\":[],\"principals\":[],"
    ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],"
    ++ "\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"FlowJob\"}],"
    ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]},"
    -- Layer 1: Vocab (types only, zero tables)
    ++ "{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],"
    ++ "\"enumerations\":[{\"name\":\"Status\",\"values\":{\"kind\":\"unordered\",\"values\":[\"draft\",\"live\"]}}],"
    ++ "\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Vocab\",\"policies\":[],\"principals\":[],"
    ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],"
    ++ "\"refinements\":[{\"base\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Code\"}],"
    ++ "\"relations\":[],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]},"
    -- Layer 2: Facts (Item referencing Vocab types, Embedding referencing vector(3))
    ++ "{\"bases\":[\"Vocab\"],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],"
    ++ "\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Facts\",\"policies\":[],\"principals\":[],"
    ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],"
    ++ "\"relations\":["
    ++ "{\"definition\":{\"attributes\":[{\"name\":\"code\",\"type\":{\"kind\":\"refinement\",\"name\":\"Code\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"status\",\"type\":{\"kind\":\"enum\",\"name\":\"Status\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},"
    ++ "{\"definition\":{\"attributes\":[{\"name\":\"embedding\",\"type\":{\"dimensions\":3,\"kind\":\"vector\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Embedding\"}"
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]},"
    -- Layer 3: App (root: principals, queries, updateProgram)
    ++ "{\"bases\":[\"Facts\",\"Flow\",\"Vocab\"],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],"
    ++ "\"flows\":[],\"functions\":[],\"lockGroups\":[],"
    ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"web\",\"principals\":[\"flowAdmin\",\"publicReader\",\"staffReader\"],\"slaMillis\":1000}],"
    ++ "\"name\":\"App\","
    ++ "\"policies\":[{\"principal\":\"publicReader\",\"relation\":\"Embedding\",\"rows\":{\"kind\":\"all\"}}],"
    ++ "\"principals\":["
    ++ "{\"claims\":[\"StaffMembership\"],\"hiddenReads\":[],\"name\":\"flowAdmin\",\"opens\":[\"Facts\",\"Flow\"],\"reads\":[\"liveItems\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addJob\"]},"
    ++ "{\"claims\":[\"StaffMembership\"],\"hiddenReads\":[],\"name\":\"staffReader\",\"opens\":[\"Facts\"],\"reads\":[\"allEmbeddings\",\"liveItems\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]},"
    ++ "{\"claims\":[],\"hiddenReads\":[],\"name\":\"publicReader\",\"opens\":[],\"reads\":[\"allEmbeddings\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}"
    ++ "],\"psqlLogins\":[],\"publications\":[],"
    ++ "\"queries\":["
    ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Embedding\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"embedding\",\"kind\":\"attribute\"}},\"name\":\"embedding\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"allEmbeddings\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Embedding\"]},"
    ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"code\",\"kind\":\"attribute\"}},\"name\":\"code\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},\"name\":\"status\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Status\",\"only\":{\"kind\":\"every\"}}}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[{\"arg\":{\"attribute\":\"role\",\"claims\":\"StaffMembership\",\"kind\":\"claim\"},\"kind\":\"in\",\"values\":[{\"kind\":\"typed\",\"text\":\"admin\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}},{\"kind\":\"typed\",\"text\":\"member\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}}]}],\"name\":\"liveItems\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Item\"]}"
    ++ "],\"refinements\":[],\"relations\":[],\"snapshots\":[],\"sums\":[],"
    ++ "\"updatePrograms\":[{\"expected\":[],\"gates\":[{\"arg\":{\"attribute\":\"role\",\"claims\":\"StaffMembership\",\"kind\":\"claim\"},\"kind\":\"in\",\"values\":[{\"kind\":\"typed\",\"text\":\"admin\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}}]}],\"mode\":\"call\",\"name\":\"addJob\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"FlowJob\"}}],\"lets\":[]}]}],"
    ++ "\"watches\":[]}]},"
    ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

fixtureSqlNames : RootName -> Codebook -> SqlNames
fixtureSqlNames r book = MkSqlNames r named (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement
  where
    named : QualName -> QualIdent
    named q = case (identName q.schema.schemaText, userIdent q.name) of
      (IsIdentName s, IsIdentName n) => spellIn (UserSchema s) (UserRelation n)
      _ => spellIn (UserSchema r) (UserRelation r)

fixtureRoles : (s : CheckedSchema) -> Outcome (List GrizzleRole)
fixtureRoles s = gatherAll one (declarations (envOf s) KPrincipal)
  where
    one : Decl (envOf s) KPrincipal -> Outcome GrizzleRole
    one p = case userIdent (declName (envOf s) p).name of
      IsIdentName u => Done (MkGrizzleRole (declPath (envOf s) p) (spell (ReadRole (schemaRoot (envOf s)) u)) (spell (WriterRole (schemaRoot (envOf s)) u)))
      NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) p)))))

schemaUsageResult : (0 pg : Pg19Assumed) -> Outcome (List (DbObject NoLocks), List (DbObject NoLocks))
schemaUsageResult pg = case decodeInputBytes (bytesFromUtf8 schemaUsageFixture) of
  NotDecoded u => Internal (MkIce InTestDriver (Unproduced ShapePassOrder (SubjectNode u.path)))
  Decoded i =>
    andThen (checkInstallation pg Fresh authorsOnly i) (\c =>
    let ls = installationLogical c
        r = schemaRoot (envOf (schemaOf ls)) in
    andThen (nextCodebook emptyCodebook (schemaOf ls)) (\book =>
    andThen (baseRender (schemaOf ls) (fixtureSqlNames r book)) (\render =>
    andThen (entailConstraints (schemaOf ls) ls) (\plans =>
    andThen (Done (storagePlanOf ls)) (\sp =>
    andThen (schemaObjects (schemaOf ls) book render (MkIndexPlan []) sp []) (\os =>
    andThen (proveAccess plans sp ls) (\proofs =>
    andThen (fixtureRoles (schemaOf ls)) (\gs =>
    let roles = ddlRoles gs in
    andThen (claimAccessors (schemaOf ls) (fixtureSqlNames r book) roles SomeReadGated) (\accessors =>
    andThen (authorityObjects {ev = NoLocks} render roles (proofViews proofs) (proofPrivileges proofs) AdviceOff) (\authority =>
      let allObjs : List (DbObject NoLocks)
          allObjs = map DbSchema os.schemas ++ [DbSchema (spell (InternalsSchema r))]
                      ++ map DbDomain os.domains ++ map DbTable os.tables ++ map DbForeignKey os.foreignKeys
                      ++ [DbRole (MkRoleObj (spell (InternalsRole r)) InternalsRole ())]
                      ++ concatMap (\g => [DbRole (readRoleObj g), DbRole (writerRoleObj g)]) gs
                      ++ accessors ++ authority in
      Done (authority, allObjs)))))))))))

usagePairs : List (DbObject NoLocks) -> List (String, String)
usagePairs [] = []
usagePairs (DbGrant _ (GrantUsage sc r) :: rest) = (identText sc, identText (roleIdent r)) :: usagePairs rest
usagePairs (_ :: rest) = usagePairs rest

tableGrantOnSchemaFor : String -> String -> List (DbObject NoLocks) -> Bool
tableGrantOnSchemaFor sc role = any match
  where
    match : DbObject NoLocks -> Bool
    match (DbGrant _ (GrantSelect t _ r)) = identText t.schema == sc && identText (roleIdent r) == role
    match (DbGrant _ (GrantInsert _ t _ r)) = identText t.schema == sc && identText (roleIdent r) == role
    match (DbGrant _ (GrantUpdate _ t _ r)) = identText t.schema == sc && identText (roleIdent r) == role
    match (DbGrant _ (GrantDelete _ t r)) = identText t.schema == sc && identText (roleIdent r) == role
    match _ = False

allUniquePairs : List (String, String) -> Bool
allUniquePairs = go []
  where
    go : List (String, String) -> List (String, String) -> Bool
    go _ [] = True
    go seen (x :: xs) = if elem x seen then False else go (x :: seen) xs

schemaUsageChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
schemaUsageChecks pg = case schemaUsageResult pg of
  Done (authority, allObjs) =>
    let pairs = usagePairs authority
        hasUsage : String -> String -> Bool
        hasUsage sc role = elem (sc, role) pairs
        countUsage : String -> String -> Nat
        countUsage sc role = length (filter (== (sc, role)) pairs)
        draftsClean : Bool
        draftsClean = case (identName "App", plannedOf (MkCatalogue [] []), committedOwn (MkCatalogue [] [])) of
          (IsIdentName r, Done rp, Done cm) =>
            let goal = MkTarget r testDesc testDesc AdviceOff (singleContract (MkMember (testLogin "l__App__web") (sha256Utf8 "schema-usage"))) [] allObjs (MkCatalogue [] []) rp cm emptyCodebook [] [] [] in
            case draft pg Fresh goal noAuthorization of
              Done (Drafted _ _ _) => True
              _ => False
          _ => False in
    [ ("staffReader read role receives USAGE on claim enum schema Flow (FAN-2 Bug #2)",
        hasUsage "Flow" "r__App__staffReader")
    , ("flowAdmin read role receives USAGE on claim enum schema Flow even though only its writer touches Flow tables",
        hasUsage "Flow" "r__App__flowAdmin")
    , ("staffReader read role has zero table privileges on Flow tables (least privilege)",
        not (tableGrantOnSchemaFor "Flow" "r__App__staffReader" authority))
    , ("staffReader read role receives USAGE on Vocab (cross-layer column enum/refinement schema with zero tables)",
        hasUsage "Vocab" "r__App__staffReader")
    , ("staffReader writer role does not receive USAGE on Vocab (it has no writes touching Vocab columns)",
        not (hasUsage "Vocab" "w__App__staffReader"))
    , ("publicReader read role receives USAGE on Facts only, never Flow or Vocab",
        hasUsage "Facts" "r__App__publicReader" && not (hasUsage "Flow" "r__App__publicReader") && not (hasUsage "Vocab" "r__App__publicReader"))
    , ("flowAdmin writer role receives USAGE on Flow exactly once (claim enum + table grant deduplicated)",
        countUsage "Flow" "w__App__flowAdmin" == 1)
    , ("every emitted (schema, role) USAGE grant in authorityObjects is unique",
        allUniquePairs pairs)
    , ("D-LC6-2: roles reading TyVector columns receive zero USAGE grants on __grizzle__shared__extensions",
        not (any (\(sc, _) => sc == "__grizzle__shared__extensions") pairs))
    , ("full multi-layer authority + claim/column USAGE grants draft cleanly through Migrate.Draft",
        draftsClean) ]
  Internal err => [("schema usage fixture compiled without ICE: " ++ renderDoc (iceDoc err), False)]
  Refused errs => [("schema usage fixture compiled without refusal: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList errs)), False)]

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case (plannedOf (MkCatalogue [] []), committedOwn (MkCatalogue [] [])) of
    (Done rp, Done cm) =>
      case the (IdentNameCheck, IdentNameCheck, IdentNameCheck, IdentNameCheck, IdentNameCheck, IdentNameCheck)
             (identName "aclproof", identName "item", identName "reader", identName "id", identName "title", identName "headline") of
        (IsIdentName root, IsIdentName rel, IsIdentName reader, IsIdentName key, IsIdentName title, IsIdentName headline) =>
          case cases pg (target rp cm root rel reader key title) of
            Left err => do putStrLn ("grizzle-ddl-acl: " ++ err); exitFailure
            Right cs => case drop 1 args of
              ["sql"] => traverse_ (\(label, t1, t2) => do
                            putStrLn ("-- " ++ label); putStrLn "BEGIN;"; putStr t1; putStrLn state; putStr t2; putStrLn state
                            putStrLn "ROLLBACK;") cs
              [] => let dup = twice pg (target rp cm root rel reader key title)
                        dr = columnDropRefused pg (target rp cm root rel reader key title)
                        cols = columnChanges root rel title headline (target rp cm root rel reader key title IdAndTitle)
                        all = checks cols dr dup cs ++ schemaUsageChecks pg in case filter (not . snd) all of
                [] => putStrLn ("grizzle-ddl-acl: every check holds (" ++ show (length all) ++ ")")
                fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
              _ => exitFailure
        _ => exitFailure
    _ => do putStrLn "grizzle-ddl-acl: empty catalogue lock plan failed"; exitFailure
