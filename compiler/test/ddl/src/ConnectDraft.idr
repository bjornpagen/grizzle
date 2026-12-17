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
import Grizzle.Desc.Ast as Desc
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
import Grizzle.Migrate.Demand
import Grizzle.Migrate.RoleCatalog
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import DraftBeside
import Grizzle.Migrate.Draft
import Grizzle.Ddl.Law
import Grizzle.Migrate.Auth
import TestDesc

%default total

0 Ev : Evidence
Ev = NoBodies

target : RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> String -> List (DbObject Ev) -> Target Ev
target rp cm r tag objs =
  MkTarget r testDesc AdviceOff (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 tag))) [] objs (MkCatalogue [] []) rp cm emptyCodebook [] []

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
  let (IsIdentName q, IsIdentName a, IsIdentName who, IsIdentName ops) =
         (identName "Qti", identName "App", identName "Reader", identName "Ops") | _ => exitFailure
  rp <- required (plannedOf (MkCatalogue [] []))
  cm <- required (committedOwn (MkCatalogue [] []))
  let reader = roleRef (MkRoleObj (spell (Name.ReadRole q who)) Role.ReadRole ())
      login = roleRef (MkRoleObj (spell (Name.LoginRole q a)) Role.LoginRole (MkConnLimit 4 Refl Refl))
      psqlSession = MkPsqlSession (MkConnLimit 2 Refl Refl) (Desc.MkPositiveInt 30000 Refl)
      psqlLogin = roleRef (MkRoleObj (spell (Name.PsqlLoginRole q ops)) Role.PsqlLoginRole psqlSession)
      schema = DbSchema (spell (InternalsSchema q))
      grant = DbGrant Role.LoginRole (GrantConnect login)
      psqlGrant = DbGrant Role.PsqlLoginRole (GrantConnect psqlLogin)
      common = [schema, DbRole (MkRoleObj (roleIdent reader) Role.ReadRole ())]
      start = target rp cm q "old" common
      middle = target rp cm q "new" (common ++ [grant, DbMembership (MkMembershipObj reader login),
                            DbRole (MkRoleObj (roleIdent login) Role.LoginRole (MkConnLimit 4 Refl Refl))])
      withPsql = target rp cm q "psql" (common ++ [psqlGrant,
                            DbRole (MkRoleObj (roleIdent psqlLogin) Role.PsqlLoginRole psqlSession)])
      held = storedOf {ev=Ev} grant
      user = storedOf {ev=Ev} (DbRole (MkRoleObj (roleIdent login) Role.LoginRole (MkConnLimit 4 Refl Refl)))
      psqlHeld = storedOf {ev=Ev} psqlGrant
      psqlUser = storedOf {ev=Ev} (DbRole (MkRoleObj (roleIdent psqlLogin) Role.PsqlLoginRole psqlSession))
  let roleName = identText (roleIdent login)
      psqlName = identText (roleIdent psqlLogin)
      readName = identText (roleIdent reader)
      col = spell (UserColumn who)
      rel = spellIn (UserSchema q) (UserRelation who)
      column = storedOf {ev=Ev} (DbGrant Role.ReadRole (GrantSelect rel col reader))
      wrong = [ { deps := [] } held, { drop := held.drop ++ " " } held
              , { statements := column.statements } held
              ]
      wrongPsql = [ { deps := [] } psqlHeld, { drop := psqlHeld.drop ++ " " } psqlHeld
                  , { statements := column.statements } psqlHeld
                  ]
  unless (roundTrips held && roundTrips psqlHeld && roundTrips column && all (not . roundTrips) wrong && all (not . roundTrips) wrongPsql
          && not (readable (asKind "membership" held)) && not (readable (asKind "membership" psqlHeld))
          && not (readable (keyed [readName, "CONNECT"] held)) && not (readable (keyed [roleName, "CONNECT", "0"] held))
          && not (readable (keyed [psqlName, "CONNECT", "0"] psqlHeld))
          && not (readable (keyed [psqlName, "SELECT TABLE", "3", identText rel.schema, identText rel.name] psqlHeld)))
    (die "accepted an inconsistent database grant or refused a valid grant")
  unless (createdHeld (\_ => Missing) psqlGrant == createdHeld (\_ => Missing) grant
          && not (isNil (createdHeld (\_ => Missing) psqlGrant)))
    (die "psql login CONNECT lock demand differs from login CONNECT")
  let selected = grantsOnColumn rel col [held, psqlHeld, column]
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
  let prematurePsql : List (Transaction Ev) = [InOne (MkNonEmpty (DropStored psqlUser) [DropStored psqlHeld]) (allInTransaction [DropStored psqlUser, DropStored psqlHeld])]
  let RolesFail (RoleStillUsed actualPsql) = decideRoles [psqlUser, psqlHeld] [] prematurePsql
    | _ => die "accepted a psql login drop ahead of the revoke"
  unless (actualPsql == psqlUser.key && psqlHeld.deps == [psqlUser.key] && opKindOf {ev=Ev} (DropStored psqlHeld) == RevokeOnDatabase)
    (die "wrong psql database dependency")
  removed@(Drafted _ _ _ back) <- required (draft pg (Installed installed) start noAuthorization) | _ => exitFailure
  unless (length (draftFiles removed) == 4 && printJson (JArray (map storedJson (snapshotObjects back))) == printJson (JArray (map storedJson (snapshotObjects s)))
            && (snapshotGeneration back).ordinal == 2 && digestHex (snapshotGeneration back).contract == digestHex (snapshotGeneration s).contract)
    (die "wrong withdrawal result")
  addedPsql@(Drafted _ _ _ mp) <- required (draft pg (Installed s) withPsql noAuthorization) | _ => exitFailure
  unless (length (draftFiles addedPsql) == 3) (die "expected the extensions, psql login and CONNECT grant")
  let SnapshotIs installedPsql = readSnapshot (snapshotJson mp) | _ => die "could not roundtrip psql CONNECT in snapshot"
  removedPsql@(Drafted _ _ _ backPsql) <- required (draft pg (Installed installedPsql) start noAuthorization) | _ => exitFailure
  unless (length (draftFiles removedPsql) == 3 && printJson (JArray (map storedJson (snapshotObjects backPsql))) == printJson (JArray (map storedJson (snapshotObjects s)))
            && (snapshotGeneration backPsql).ordinal == 2 && digestHex (snapshotGeneration backPsql).contract == digestHex (snapshotGeneration s).contract)
    (die "wrong psql withdrawal result")
  putStrLn "grizzle-ddl-connect: every check holds"
