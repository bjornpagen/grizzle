||| A login's CONNECT on its database across Migrate.Draft (Ddl.Object GrantConnect): its stored object reads back, and a
||| stored CONNECT whose key names a non-login or carries a part more, whose dependencies, revoke, statements or kind are
||| not exactly the ones its login prints, is refused; a column's changes never carry it; a draft adding a login adds its
||| role, its CONNECT and its membership, a drop of the login ahead of the revoke is refused (RoleStillUsed), and the
||| withdrawal drafts back to the first snapshot. test/pg/admin/admin.test.ts holds the printed statements on PostgreSQL 19.
module ConnectDraft

import System
import Data.String
import Data.List
import Data.List1
import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.PgAxiom
import Grizzle.Ddl.Snapshot
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Json
import Grizzle.Ddl.Key
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.RoleCatalog
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import DraftBeside
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Auth
import TestDesc

%default total

0 Ev : Evidence
Ev = NoBodies

target : RootName -> String -> List (DbObject Ev) -> Target Ev
target r tag objs =
  let cat = MkCatalogue [] [] in
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
  MkTarget r testDesc AdviceOff (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 tag))) [] objs cat (plannedOf cat) (committedOwn cat) emptyCodebook
=======
  MkTarget r (sha256Utf8 tag) AdviceOff (singleContract (MkMember "l__test__app" (sha256Utf8 tag))) [] objs cat (plannedOf cat)
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
=======
  MkTarget r testDesc AdviceOff (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 tag))) [] objs cat (plannedOf cat) emptyCodebook
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f

required : Outcome a -> IO a
required (Done x) = pure x
required (Internal i) = die (renderDoc (iceDoc i))
required (Refused rs) = die (unlines (map (renderDoc . refusalMessage) (neToList rs)))

-- An object's stored JSON with its key's parts replaced (a key no typed object can state).
keyed : List String -> StoredObject -> Json
keyed ps o = case storedJson o of
  JObject ms => JObject (map (\m => if fst m == "key" then ("key", grantKey) else m) ms)
  j => j
  where
    grantKey : Json
    grantKey = JObject [("class", JString "grant"), ("parts", JArray (map JString ps))]

-- An object's stored JSON under another kind (whose class its key is not of).
asKind : String -> StoredObject -> Json
asKind k o = case storedJson o of
  JObject ms => JObject (map (\m => if fst m == "kind" then ("kind", JString k) else m) ms)
  j => j

readable : Json -> Bool
readable j = case readStored [] j of
  StoredIs _ => True
  _ => False

roundTrips : StoredObject -> Bool
roundTrips o = case readStored [] (storedJson o) of
  StoredIs actual => printJson (storedJson actual) == printJson (storedJson o)
  _ => False

main : IO ()
main = do
  pg <- assumePg19
  let (IsUserName q, IsUserName a, IsUserName who) =
         (userName "Qti", userName "App", userName "Reader") | _ => exitFailure
  let reader = roleRef (MkRoleObj (spell (Name.ReadRole q who)) Role.ReadRole ())
      login = roleRef (MkRoleObj (spell (Name.LoginRole q a)) Role.LoginRole (MkConnLimit 4 Refl Refl))
      schema = DbSchema (spell (InternalsSchema q))
      grant = DbGrant Role.LoginRole (GrantConnect login)
      common = [schema, DbRole (MkRoleObj (roleIdent reader) Role.ReadRole ())]
      start = target q "old" common
      middle = target q "new" (common ++ [grant, DbMembership (MkMembershipObj reader login),
                            DbRole (MkRoleObj (roleIdent login) Role.LoginRole (MkConnLimit 4 Refl Refl))])
      held = storedOf {ev=Ev} grant
      user = storedOf {ev=Ev} (DbRole (MkRoleObj (roleIdent login) Role.LoginRole (MkConnLimit 4 Refl Refl)))
  let roleName = identText (roleIdent login)
      readName = identText (roleIdent reader)
      col = spell (UserColumn who)
      rel = spellIn (UserSchema q) (UserRelation who)
      column = storedOf {ev=Ev} (DbGrant Role.ReadRole (GrantSelect rel col reader))
      wrong = [ { deps := [] } held, { drop := held.drop ++ " " } held
              , { statements := column.statements } held
              ]
  unless (roundTrips held && roundTrips column && all (not . roundTrips) wrong
          && not (readable (asKind "membership" held)) && not (readable (keyed [readName, "CONNECT"] held)) && not (readable (keyed [roleName, "CONNECT", "0"] held)))
    (die "accepted an inconsistent database grant or refused a valid grant")
  let selected = grantsOnColumn rel col [held, column]
  let change = neToList (printChange {ev=Ev} (DropColumn rel col selected))
      alone = neToList (printChange {ev=Ev} (DropColumn rel col (grantsOnColumn rel col [column])))
  unless (change == alone && length change == 2) (die "a database grant is among column privilege changes")
  Drafted _ _ _ s <- required (draft pg Fresh start noAuthorization) | _ => exitFailure
  added@(Drafted _ _ _ m) <- required (draft pg (Installed s) middle noAuthorization) | _ => exitFailure
  unless (length (draftFiles added) == 4) (die "expected the extensions, login, grant and membership")
  let SnapshotIs installed = readSnapshot (snapshotJson m) | _ => die "could not roundtrip CONNECT in snapshot"
  let premature : List (Transaction Ev) = [InOne (MkNonEmpty (DropStored user) [DropStored held]) (allInTransaction [DropStored user, DropStored held])]
  let RolesFail (RoleStillUsed actual) = decideRoles [user, held] [] premature
    | _ => die "accepted a login drop ahead of the revoke"
  unless (actual == user.key && held.deps == [user.key] && opKindOf {ev=Ev} (DropStored held) == RevokeOnDatabase)
    (die "wrong database dependency")
  removed@(Drafted _ _ _ back) <- required (draft pg (Installed installed) start noAuthorization) | _ => exitFailure
  unless (length (draftFiles removed) == 4 && printJson (JArray (map storedJson (snapshotObjects back))) == printJson (JArray (map storedJson (snapshotObjects s)))
            && (snapshotGeneration back).ordinal == 2 && digestHex (snapshotGeneration back).contract == digestHex (snapshotGeneration s).contract)
    (die "wrong withdrawal result")
  putStrLn "grizzle-ddl-connect: every check holds"
