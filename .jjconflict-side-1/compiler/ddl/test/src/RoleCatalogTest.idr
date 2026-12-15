||| All orders of creating or retiring a login, read role, membership and grant.
||| The independent oracle is precedence between the four positions.
module RoleCatalogTest

import Grizzle.PgAxiom
import System
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Json
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Gate
import Grizzle.Migrate.RoleCatalog

%default total

0 Ev : Evidence
Ev = NoBodies

Change : Type
Change = DdlChange Ev

record Fixture where
  constructor MkFixture
  schema, reader, login, member, usage, altered : StoredObject
  addReader, addLogin, joinRoles, allow : Change

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
fixture : IdentName -> IdentName -> IdentName -> Fixture
=======
fixture : UserName -> UserName -> UserName -> Fixture
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fixture : UserName -> UserName -> UserName -> Fixture
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixture root user app =
  let r = spell (Name.ReadRole root user)
      l = spell (Name.LoginRole root app)
      s = spell (UserSchema root)
      reader = MkRoleObj r Role.ReadRole ()
      login = MkRoleObj l Role.LoginRole (MkConnLimit 4 Refl Refl)
      m = MkMembershipObj (roleRef (MkRoleObj r Role.ReadRole ())) (roleRef (MkRoleObj l Role.LoginRole (MkConnLimit 4 Refl Refl)))
      g = GrantUsage s (roleRef (MkRoleObj r Role.ReadRole ()))
  in MkFixture (storedOf {ev=Ev} (DbSchema s))
       (storedOf {ev=Ev} (DbRole reader)) (storedOf {ev=Ev} (DbRole login))
       (storedOf {ev=Ev} (DbMembership m)) (storedOf {ev=Ev} (DbGrant Role.ReadRole g))
       (storedOf {ev=Ev} (DbRole (MkRoleObj r Role.LoginRole (MkConnLimit 4 Refl Refl))))
       (Create (DbRole reader) Refl) (Create (DbRole login) Refl)
       (Create (DbMembership m) Refl) (Create (DbGrant Role.ReadRole g) Refl)

catalog : Fixture -> List StoredObject
catalog f = [f.usage, f.member, f.login, f.reader, f.schema]

transactions : Bool -> List Change -> List (Transaction Ev)
transactions _ [] = []
transactions True (c :: cs) = [InOne (MkNonEmpty c cs) (allInTransaction (c :: cs))]
transactions False cs = map ownTransaction cs

passes : List StoredObject -> List StoredObject -> List (Transaction Ev) -> Bool
passes from to txs = case decideRoles from to txs of
  RolesPass _ => True
  RolesFail _ => False

same : RoleFault -> RoleFault -> Bool
same (MissingRole a) (MissingRole b) = a == b
same (DuplicateRole a) (DuplicateRole b) = a == b
same (RetainedRoleDrop a) (RetainedRoleDrop b) = a == b
same (UnexpectedRole a) (UnexpectedRole b) = a == b
same (DifferentRole a) (DifferentRole b) = a == b
same (RoleStillUsed a) (RoleStillUsed b) = a == b
same (UsesStatedTwice a) (UsesStatedTwice b) = a == b
same (DroppedUsesDiffer a) (DroppedUsesDiffer b) = a == b
same (FinalUsesDiffer a) (FinalUsesDiffer b) = a == b
same _ _ = False

refuses : RoleFault -> List StoredObject -> List StoredObject -> List Change -> Bool
refuses want from to cs = case decideRoles from to (transactions True cs) of
  RolesFail got => same want got
  RolesPass _ => False

orders : List (Nat, Nat, Nat, Nat)
orders = [(r, l, m, g) | r <- ns, l <- ns, m <- ns, g <- ns, length (nub [r,l,m,g]) == 4]
  where
    ns : List Nat
    ns = [0,1,2,3]

check : Fixture -> Bool -> (Nat, Nat, Nat, Nat) -> Bool
check f grouped (r,l,m,g) =
  let sorted = sortBy (\a,b => compare (fst a) (fst b))
        [(r, (f.addReader, f.reader)), (l, (f.addLogin, f.login)),
         (m, (f.joinRoles, f.member)), (g, (f.allow, f.usage))]
      additions = map (fst . snd) sorted
      removals = map (DropStored . snd . snd) sorted
      install = passes [f.schema] (catalog f) (transactions grouped additions)
      retire = passes (catalog f) [f.schema] (transactions grouped removals)
  in install == (r < m && l < m && r < g) && retire == (r > m && l > m && r > g)

subsets : List a -> List (List a)
subsets [] = [[]]
subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

-- Two distinct logins and one schema grant depend on the same read role.
-- Delete any subset, with the edges either stored already or created by this very plan.
dependents : Fixture -> Fixture -> List Bool
dependents f other =
  let edges = [f.member, other.member, f.usage]
      kept = [f.schema, f.login, other.login]
      start = f.reader :: kept
      add = [f.joinRoles, other.joinRoles, f.allow]
  in [ (let prior = if existing then edges ++ start else start
            setup = if existing then [] else add
            changes = setup ++ map DropStored revoked ++ [DropStored f.reader]
       in if length revoked == 3 then passes prior kept (transactions True changes)
          else refuses (RoleStillUsed f.reader.key) prior kept changes)
     | existing <- [True,False], revoked <- subsets edges ]

-- An object's stored JSON under another object's key (a key of another kind's class, which no StoredObject holds).
keyedAs : StoredObject -> StoredObject -> Json
keyedAs k o = case (storedJson k, storedJson o) of
  (JObject ks, JObject ms) => JObject (map (\m => if fst m == "key" then lookupElim m (\v => ("key", v)) (member "key" ks) else m) ms)
  (_, j) => j

readable : Json -> Bool
readable j = case readStored [] j of
  StoredIs _ => True
  StoredUnreadable _ _ => False

specific : Fixture -> List (String, Bool)
specific f =
  let r = f.reader
      l = f.login
      m = f.member
      s = f.schema
      snapshot = catalog f
      g = f.usage
      inUse = refuses (RoleStillUsed r.key)
      twice = \k => refuses (UsesStatedTwice k)
      dropDiffers = \k => refuses (DroppedUsesDiffer k)
      finalDiffers = \k => refuses (FinalUsesDiffer k)
      missing = refuses (MissingRole r.key)
      retained = refuses (RetainedRoleDrop r.key) snapshot snapshot
      duplicate = refuses (DuplicateRole r.key)
  in [ ("unchanged membership", passes snapshot (reverse snapshot) [])
     , ("grant before its role", missing [s] [r,s,f.usage] [f.allow, f.addReader])
     , ("membership before login", refuses (MissingRole l.key) [r] [r,l,m] [f.joinRoles, f.addLogin])
     , ("initial membership missing reader", missing [l,m] [r,l,m] [f.addReader])
     , ("target grant missing reader", missing [s,r] [s,f.usage] [])
     , ("initial grant missing reader", missing [s,f.usage] [s] [])
     , ("target membership missing reader", missing [r,l] [l,m] [])
     , ("drop absent role", missing [] [] [DropStored r])
     , ("stored grant still refers to retired role", inUse [s,r,g] [s] [DropStored r])
     , ("new grant still refers to retired role", inUse [s,r] [s] [f.allow, DropStored r])
     , ("stored membership still refers to reader", inUse [r,l,m] [l] [DropStored r])
     , ("stored membership still refers to login",
        refuses (RoleStillUsed l.key) [r,l,m] [r] [DropStored l])
     , ("new membership still refers to reader", inUse [r,l] [l] [f.joinRoles, DropStored r])
     , ("revoking membership still leaves a grant",
        inUse snapshot [s,l] [DropStored m, DropStored r])
     , ("revoking the grant still leaves membership",
        inUse snapshot [s,l] [DropStored g, DropStored r])
     , ("duplicate grant", twice g.key [s,r,g] [s,r,g] [f.allow])
     , ("revoke unknown grant", dropDiffers g.key [s,r] [s,r] [DropStored g])
     , ("revoke with stale dependencies", dropDiffers g.key [s,r,g] [s,r] [DropStored ({deps := []} g)])
     , ("grant omitted from migration", finalDiffers g.key [s,r] [s,r,g] [])
     , ("revoke omitted from migration", finalDiffers g.key [s,r,g] [s,r] [])
     , ("unexpected new grant", finalDiffers g.key [s,r] [s,r] [f.allow])
     , ("retained role lost grant", finalDiffers g.key [s,r,g] [s,r,g] [DropStored g])
     , ("membership omitted from migration", finalDiffers m.key [r,l] [r,l,m] [])
     , ("membership revoke omitted", finalDiffers m.key [r,l,m] [r,l] [])
     , ("retained role lost membership", finalDiffers m.key [r,l,m] [r,l,m] [DropStored m])
     , ("revoke while retaining roles",
        passes snapshot [s,r,l] (transactions True [DropStored m, DropStored g]))
     , ("retire only after both revokes",
        passes snapshot [s,l] (transactions True [DropStored m, DropStored g, DropStored r]))
     , ("same spelling with retained membership", retained [DropStored r, f.addReader])
     , ("regranting would still replace a retained role",
        retained [DropStored m, DropStored f.usage, DropStored r, f.addReader, f.allow, f.joinRoles])
     , ("duplicate create", duplicate [] [r] [f.addReader, f.addReader])
     , ("preexisting role", duplicate [r] [r] [f.addReader])
     , ("duplicate in initial catalog", duplicate [r,r] [r] [])
     , ("duplicate in destination catalog", duplicate [r] [r,r] [])
     , ("unexpected role at end", refuses (UnexpectedRole r.key) [r] [] [])
     , ("missing role at end", missing [] [r] [])
     , ("same key but altered definition", refuses (DifferentRole r.key) [r] [f.altered] [])
     , ("nonrole using a role key is unreadable", not (readable (keyedAs r s)))
     , ("role using a schema key is unreadable", not (readable (keyedAs s r)))
     ]

assert : String -> Bool -> IO ()
assert _ True = pure ()
assert label False = do
  putStrLn ("FAILED: " ++ label)
  exitFailure

main : IO ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
main = case (identName "Qti", identName "Reader", identName "Web", identName "Batch") of
  (IsIdentName root, IsIdentName reader, IsIdentName login, IsIdentName batch) => do
=======
main = case (userName "Qti", userName "Reader", userName "Web", userName "Batch") of
  (IsUserName root, IsUserName reader, IsUserName login, IsUserName batch) => do
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
main = case (userName "Qti", userName "Reader", userName "Web", userName "Batch") of
  (IsUserName root, IsUserName reader, IsUserName login, IsUserName batch) => do
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    let f = fixture root reader login
        edges = dependents f (fixture root reader batch)
    assert "all inverse use subsets" (length edges == 16 && all id edges)
    assert "all permutations" (length orders == 24)
    assert "same transaction" (all (check f True) orders)
    assert "separate transactions" (all (check f False) orders)
    traverse_ (\(name, result) => assert name result) (specific f)
    putStrLn ("96 role orders, 16 inverse-use subsets and " ++ show (length (specific f)) ++ " catalog and identity cases passed")
  _ => assert "valid names" False

