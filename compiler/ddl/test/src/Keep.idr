module Keep

import Grizzle.PgAxiom
import System
import Data.List
import Data.List1
import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Json
import Grizzle.Migrate.Retention
import TestDesc

%default total
-- An object's statements as text.
printDdl : DbObject lockEv -> NonEmpty String
printDdl o = neMap render (ddlSql o)

-- An object's drop as text.
printDrop : DbObject lockEv -> String
printDrop o = render (dropSql o)


world : RootName -> RootName -> UserName -> Predecessor -> String -> Attribute -> Either String Candidate
world p c role previous tag extra =
  let q = MkQualName (MkSchemaName "qti") "Item"
      offered = MkHeading q [MkAttribute "id" TyInt4, MkAttribute "issued" TyDate, MkAttribute "label" TyText] Refl
      projection = \h => Publish c role (sha256Utf8 "visible") (MkRelRef q h (neSingleton (neSingleton 0))) in
  case mkHeading q [MkAttribute "id" TyInt4, extra] of
    AttributeTwice _ => Left "duplicate"
    HeadingOk h =>
      case admit [MkGeneration (Initial p) (sha256Utf8 "export") [projection offered] [],
                  MkGeneration previous (sha256Utf8 tag) [] [Reads p (projection h)]] of
        Left _ => Left "rejected read"
        Right a => Right a

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

store : DbObject Ev -> StoredObject
store = storedOf

consumer : Binding -> List StoredObject
consumer b = store (DbView (importView b)) :: map (store . DbGrant ReadRole) (neToList (importGrants b))

-- This fixture supplies the trusted exporter. The ordinary invoker printer is used only on the consumer side.
exporter : QualIdent -> Binding -> ViewObj
exporter base b =
  let a = spell (Alias 0)
      item = \col => SelectExpr (ECol a col) (Labelled col)
      MkNonEmpty first rest = readColumns b
      select = MkSelectCore SelectAll (item first ::: map item rest) [FromTable base a] NoWhere [] NoHaving in
  MkViewObj (sourceName b) (MkSelectStmt [] (BodySingle select) [] NoLimit NoOffset)

trustedSql : ViewObj -> String
trustedSql v = "CREATE VIEW " ++ printQual v.name ++ " WITH (security_barrier=true,security_invoker=false) AS " ++ printSelect v.query

publisher : QualIdent -> Binding -> List StoredObject
publisher base b = let v = exporter base b in
  {statements := neSingleton (trustedSql v)} (store (DbView v)) :: map (store . DbGrant ReadRole) (neToList (sourceGrants b))

snap : RootName -> List StoredObject -> IO Snapshot
snap name objects = do
  let Built s = mkSnapshot name testDesc AdviceOff 0 (singleContract (MkMember "l__keep__app" (sha256Utf8 "shape"))) [] objects emptyCodebook
    | _ => die "duplicate test objects"
  let SnapshotIs t = readSnapshot (snapshotJson s)
    | _ => die "noncanonical snapshot"
  pure t

pass : String -> Bool -> IO ()
pass label True = putStrLn ("PASS " ++ label)
pass label False = die ("FAIL " ++ label)

ddl : DbObject Ev -> IO ()
ddl o = traverse_ (putStrLn . (++ ";")) (neToList (printDdl o))

install : QualIdent -> Binding -> IO ()
install base b = do
  putStrLn "SET LOCAL ROLE qti_projection;"
  putStrLn (trustedSql (exporter base b) ++ ";")
  traverse_ (ddl . DbGrant ReadRole) (neToList (sourceGrants b))
  putStrLn "SET LOCAL ROLE analytics_internals;"
  ddl (DbView (importView b))
  traverse_ (ddl . DbGrant ReadRole) (neToList (importGrants b))

teardown : QualIdent -> Binding -> IO ()
teardown base b = do
  putStrLn "BEGIN; SET LOCAL ROLE analytics_internals;"
  traverse_ (putStrLn . (++ ";") . printDrop {lockEv = Ev})
    (map (DbGrant ReadRole) (neToList (importGrants b)) ++ [DbView (importView b)])
  putStrLn "SET LOCAL ROLE qti_projection;"
  traverse_ (putStrLn . (++ ";") . printDrop {lockEv = Ev})
    (map (DbGrant ReadRole) (neToList (sourceGrants b)) ++ [DbView (exporter base b)])

readBoth : String -> Binding -> Binding -> IO ()
readBoth label first second = do
  putStrLn "SET SESSION AUTHORIZATION l_analytics_app; SET ROLE r_analytics_read;"
  putStrLn ("SELECT pg_temp.require(count(*)=1 AND min(a.label)='first' AND min(b.issued)=DATE '2025-02-03','"
    ++ label ++ "') FROM " ++ printQual (importName first) ++ " a JOIN " ++ printQual (importName second)
    ++ " b ON a.id=b.id;")
  putStrLn "RESET ROLE; RESET SESSION AUTHORIZATION;"

both : RootName -> RootName -> List StoredObject -> List StoredObject -> IO (List Snapshot)
both p c ps cs = do
  a <- snap p ps
  b <- snap c cs
  pure [a,b]

-- Check identities, not just cardinality or rendering.
delta : List Snapshot -> List Snapshot -> List HeldRead -> List StoredObject -> List StoredObject -> Bool
delta old next pins installs retired =
  case retainedDiff old next pins of
    Right (Diffed [] cs) =>
      sort (concatMap (\c => case c of {Install o => [o.key]; _ => []}) cs) == sort (map key installs) &&
      sort (concatMap (\c => case c of {Unreferenced o => [o.key]; _ => []}) cs) == sort (map key retired)
    _ => False

emit : QualIdent -> RoleRef LoginRole -> Binding -> Binding -> List Snapshot -> List Snapshot -> IO ()
emit base login first second v1 v2 = do
  let ro = readerRole first
      account = MkRoleObj (roleIdent login) LoginRole
      two = v1 ++ v2
      h1 = Hold login first
      h2 = Hold login second
      p1 = publisher base first
      p2 = publisher base second
      a1 = consumer first
      a2 = consumer second
  putStrLn "\\ir setup.sql"
  ddl (DbRole account)
  ddl (DbGrant LoginRole (GrantConnect login))
  ddl (DbRole (MkRoleObj (roleIdent ro) ReadRole))
  ddl (DbMembership (MkMembershipObj ro login))
  putStrLn "\\ir seed.sql"
  install base first
  ddl (DbGrant ReadRole (GrantUsage (importName first).schema ro))
  putStrLn "COMMIT;"
  if delta v1 v2 [h1] (p2 ++ a2) [] then do
    putStrLn "BEGIN;"
    install base second
    putStrLn "SET LOCAL ROLE qti_internals; REVOKE USAGE ON SCHEMA __grizzle_qti FROM analytics_internals; COMMIT;"
    putStrLn "\\ir no-grants.sql"
    readBoth "old generation remains readable after deploying new" first second
   else die "unexpected switch delta"
  if delta two v1 [h2] [] [] && delta two v2 [h1] [] [] then
    readBoth "switching back and forth with both contracts held requires zero DDL" first second
   else die "rollback attempted to change live DDL"
  if delta two v2 [] [] (p1 ++ a1) then do
    teardown base first
    putStrLn "ROLLBACK;"
    readBoth "rolled-back revocation and retirement restore both grants and views" first second
    teardown base first
    putStrLn "COMMIT;"
    putStrLn ("SELECT pg_temp.require(to_regclass('" ++ printQual (importName first) ++ "') IS NULL AND to_regclass('"
          ++ printQual (sourceName first) ++ "') IS NULL,'released generation retired after final pin');")
    putStrLn "SET SESSION AUTHORIZATION l_analytics_app; SET ROLE r_analytics_read;"
    putStrLn ("SELECT pg_temp.require(min(issued)=DATE '2025-02-03','current reader remains authorized') FROM " ++ printQual (importName second) ++ ";")
   else die "unexpected retirement"

main : IO ()
main = do
  pg <- assumePg19
  let (IsUserName q, IsUserName a, IsUserName r, IsUserName item, IsUserName app) =
        (userName "qti",userName "analytics",userName "read",userName "Item",userName "app")
    | _ => exitFailure
  let initial = world q a r (Initial a) "v1"
      later = world q a r (Following (MkVersion a 0 (sha256Utf8 "v1"))) "v2"
  let Right old = initial (MkAttribute "label" TyText) | _ => exitFailure
  let Right next = later (MkAttribute "issued" TyDate) | _ => exitFailure
  let Right t = checkTransition old next | _ => exitFailure
  let Right [first] = (bindings (axiomHolds pg AxNameDataLen)) (before t) | _ => exitFailure
  let Right [second] = (bindings (axiomHolds pg AxNameDataLen)) (after t) | _ => exitFailure
  let base = spellIn (UserSchema q) (UserRelation item)
      ro = readerRole first
      account = MkRoleObj (spell (Grizzle.Name.LoginRole a app)) LoginRole
      login = roleRef (MkRoleObj (spell (Grizzle.Name.LoginRole a app)) LoginRole)
      chain = map store [ DbSchema (importName first).schema, DbRole account
                        , DbGrant LoginRole (GrantConnect login), DbRole (MkRoleObj (roleIdent ro) ReadRole)
                        , DbMembership (MkMembershipObj ro login), DbGrant ReadRole (GrantUsage (importName first).schema ro) ]
      issuer = store (DbSchema (sourceName first).schema)
      a1 = consumer first
      a2 = consumer second
      p1 = publisher base first
      p2 = publisher base second
      h1 = Hold login first
      h2 = Hold login second
      pub1 = issuer :: p1
      con1 = a1 ++ chain
  v1 <- both q a pub1 con1
  v2 <- both q a (issuer :: p2) (a2 ++ chain)
  let two = v1 ++ v2
  [] <- map (drop 1) getArgs
    | ["sql"] => emit base login first second v1 v2
    | _ => exitFailure
  pass "old reader active during switch, only the new views and column grants installed" (delta v1 v2 [h1] (a2 ++ p2) [])
  pass "rollback restores v1, retains v2, and emits no DDL" (delta two v1 [h2] [] [])
  pass "fresh deployment of an already installed path emits no DDL" (delta v1 v1 [] [] [])
  pass "one old login retained, even if its installation has no proposed reads" (delta v1 [] [h1] [] [])
  pass "unreferenced only after all pins, including rollback, are gone" (delta two v2 [] [] (a1 ++ p1))
  let cases = [(physical,held) | physical <- [two, reverse two], held <- [[h1,h2], [h2,h1], [h1,h2,h1], [h2,h2,h1]]]
  pass "coalescing does not depend on order or duplicate holders" (all (\(xs,pins) => delta xs [] pins [] []) cases)
  for_ (pub1 ++ con1) $ \o => do
    let keep = \x => x.key /= o.key
    missing <- both q a (filter keep pub1) (filter keep con1)
    pass ("missing installed " ++ kindText o.kind ++ " fails even if newly desired") $ case retainedDiff missing v1 [h1] of
      Left (MissingObject k) => k == o.key
      _ => False
  moved <- both q a [issuer] (con1 ++ p1)
  pass "wrong publisher ownership refused" $ case retainedDiff moved [] [h1] of
    Left (Conflict k) => k == typeRelKey (sourceName first)
    _ => False
  let changed = store (DbView (MkViewObj (importName first) (importView second).query))
  conflict <- snap a [changed]
  pass "a retained name cannot be replaced by another query" $ case retainedDiff v1 [conflict] [h1] of
    Left (Conflict k) => k == changed.key
    _ => False
  pass "a colliding stored name among installed generations is refused" $ case retainedDiff (conflict :: v1) v2 [] of
    Left (Conflict k) => k == changed.key
    _ => False
  -- Keep just the first column. The second must still be required.
  let [_, stale, omitted] = p1 | _ => exitFailure
  narrow <- both q a (stale :: issuer :: take 1 p1) con1
  pass "a narrower grant cannot satisfy the path" $ case retainedDiff narrow [] [h1] of
    Left (MissingObject k) => k == omitted.key
    _ => False
  let IsUserName other = userName "other" | _ => exitFailure
  let audit = spell (Grizzle.Name.ReadRole a other)
      unused = store (DbGrant ReadRole (GrantSelect (sourceName first) (neHead (readColumns first)) (roleRef (MkRoleObj audit ReadRole))))
  extra <- snap q [unused]
  role <- snap a [store (DbRole (MkRoleObj audit ReadRole))]
  pass "holding a projection does not keep unrelated grants" (delta (extra :: role :: v1) [role] [h1] [] [unused])
