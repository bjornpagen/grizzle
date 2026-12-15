||| Column grants across a Draft (Codex's per-column GrantObj repair): a reader granted SELECT on (id, title) narrowed to
||| (id), and widened back, by Migrate.Draft's own folders. `grizzle-ddl-acl` (no argument) checks the folders' text: each
||| change grants or revokes the one column that changed and never touches id; `grizzle-ddl-acl sql` prints both cases as
||| one transaction each (rolled back), for acl/pg19.sh to run on PostgreSQL 19 and read has_column_privilege.
module AclDraft

import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Draft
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
target : RootName -> IdentName -> IdentName -> IdentName -> IdentName -> Projection -> Target NoLocks
=======
target : RootName -> UserName -> UserName -> UserName -> UserName -> Projection -> Target NoLocks
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
target : RootName -> UserName -> UserName -> UserName -> UserName -> Projection -> Target NoLocks
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
target root rel user key title projection =
  let schema = spell (UserSchema root)
      table = spellIn (UserSchema root) (UserRelation rel)
      rn = spell (ReadRole root user)
      ref = the (RoleRef ReadRole) (roleRef (MkRoleObj rn ReadRole ()))
      col = \u => spell (UserColumn u)
      field = \u, t => StoredColumn (col u) (TyBuiltin t) (spell (TableConstraint rel (NotNullOf u))) Supplied
      fields = MkNonEmpty (field key TInt4) (case projection of TitleDropped => []; _ => [field title TText])
      pk = (spell (Derived PrimaryKeyName (OnUser rel [])), PlainKey (MkNonEmpty (col key) []) Refl)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      tableObj = MkTableObj table Logged fields pk [] Written
=======
      tableObj = MkTableObj table Logged fields pk [] Written FullPages
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      tableObj = MkTableObj table Logged fields pk [] Written FullPages
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      tableObj = MkTableObj table Logged fields pk [] Written FullPages
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      selection = MkNonEmpty (col key) (case projection of IdOnly => []; IdAndTitle => [col title]; IdAndTitleTwice => [col title, col key, col title]; TitleDropped => [])
      cat = MkCatalogue [] []
      summary = case projection of IdOnly => "id"; IdAndTitle => "id,title"; IdAndTitleTwice => "id,title"; TitleDropped => "id, no title"
  in MkTarget root testDesc AdviceOff (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 summary))) []
       ([DbSchema schema, DbTable tableObj, DbRole (MkRoleObj rn ReadRole ()),
        DbGrant ReadRole (GrantUsage schema ref)] ++
        map (\c => DbGrant ReadRole (GrantSelect table c ref)) (neToList selection))
       cat (plannedOf cat) (committedOwn cat) emptyCodebook

covering
draftText : (0 pg : Pg19Assumed) -> History Snapshot -> Target NoLocks -> Either String (String, History Snapshot)
draftText pg prior goal =
  case draft pg prior goal noAuthorization of
    Done d@(Drafted _ _ _ next) => Right (concatMap folderFileText (draftFiles d), Installed next)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
columnChanges : RootName -> IdentName -> IdentName -> IdentName -> Target NoLocks -> List (List String)
=======
columnChanges : RootName -> UserName -> UserName -> UserName -> Target NoLocks -> List (List String)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
columnChanges : RootName -> UserName -> UserName -> UserName -> Target NoLocks -> List (List String)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
columnChanges root rel title headline goal =
  let stored = map storedOf goal.objects
      t = spellIn (UserSchema root) (UserRelation rel)
      ti = spell (UserColumn title)
      hd = spell (UserColumn headline)
  in [ neToList (printChange {ev = NoLocks} (DropColumn t ti (grantsOnColumn t ti stored)))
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

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  case the (IdentNameCheck, IdentNameCheck, IdentNameCheck, IdentNameCheck, IdentNameCheck, IdentNameCheck)
         (identName "aclproof", identName "item", identName "reader", identName "id", identName "title", identName "headline") of
    (IsIdentName root, IsIdentName rel, IsIdentName reader, IsIdentName key, IsIdentName title, IsIdentName headline) =>
=======
  case the (UserNameCheck, UserNameCheck, UserNameCheck, UserNameCheck, UserNameCheck, UserNameCheck)
         (userName "aclproof", userName "item", userName "reader", userName "id", userName "title", userName "headline") of
    (IsUserName root, IsUserName rel, IsUserName reader, IsUserName key, IsUserName title, IsUserName headline) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  case the (UserNameCheck, UserNameCheck, UserNameCheck, UserNameCheck, UserNameCheck, UserNameCheck)
         (userName "aclproof", userName "item", userName "reader", userName "id", userName "title", userName "headline") of
    (IsUserName root, IsUserName rel, IsUserName reader, IsUserName key, IsUserName title, IsUserName headline) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      case cases pg (target root rel reader key title) of
        Left err => do putStrLn ("grizzle-ddl-acl: " ++ err); exitFailure
        Right cs => case drop 1 args of
          ["sql"] => traverse_ (\(label, t1, t2) => do
                        putStrLn ("-- " ++ label); putStrLn "BEGIN;"; putStr t1; putStrLn state; putStr t2; putStrLn state
                        putStrLn "ROLLBACK;") cs
          [] => let dup = twice pg (target root rel reader key title)
                    dr = columnDropRefused pg (target root rel reader key title)
                    cols = columnChanges root rel title headline (target root rel reader key title IdAndTitle) in case filter (not . snd) (checks cols dr dup cs) of
            [] => putStrLn ("grizzle-ddl-acl: every check holds (" ++ show (length (checks cols dr dup cs)) ++ ")")
            fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
          _ => exitFailure
    _ => exitFailure
