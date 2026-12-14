||| Two distinct callers sharing one projection never hold each other's access (Bjorn, 14 Dec): one publisher offers the
||| same projection of qti.Item to two recipients (two consumer installations, and two principals of one consumer). Each
||| binding grants only its own reader role, on its own source and import views; the access checks key on the
||| recipient and the principal, never on the publication's name. Revoking one reader's read changes only that reader's
||| objects: the other's view and grants stand untouched.
module CallerIsolationTest

import Data.List
import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Ast
import Grizzle.Ddl.Graph
import Data.String
import Data.List1
import Grizzle.Ddl.Role
import Grizzle.Ddl.Key
import Grizzle.Json
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Draft
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import System
import TestDesc

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

item : QualName
item = MkQualName (MkSchemaName "qti") "Item"

shape : Heading
shape = MkHeading item [MkAttribute "id" TyInt4, MkAttribute "label" TyText] Refl

-- The same projection, offered to one recipient and principal.
offer : RootName -> UserName -> PublishedRelation
offer r who = Publish r who (sha256Utf8 "visible") (MkRelRef item shape (neSingleton (neSingleton 0)))

-- A world where the publisher offers the one projection to each (recipient, principal) and each reads it.
bindingsOf : (0 pg : Pg19Assumed) -> RootName -> List (RootName, UserName) -> List Binding
bindingsOf pg p readers =
  let consumers = nub (map fst readers)
      gens = MkGeneration (Initial p) (sha256Utf8 "export") (map (\(r, w) => offer r w) readers) []
             :: map (\c => MkGeneration (Initial c) (sha256Utf8 "reader")
                             [] (map (\(_, w) => Reads p (offer c w)) (filter (\x => fst x == c) readers))) consumers in
  case admit gens of
    Right cand => case (bindings (axiomHolds pg AxNameDataLen)) cand of
      Right bs => bs
      Left _ => []
    Left _ => []

-- The publisher's column grants and the consumer's import view and column grants.
boundObjects : Binding -> List (DbObject Ev)
boundObjects b = map (DbGrant ReadRole) (neToList (sourceGrants b))
              ++ [DbView (importView b)] ++ map (DbGrant ReadRole) (neToList (importGrants b))

objectsOf : Binding -> List StoredObject
objectsOf = map storedOf . boundObjects

grantedTo : Binding -> QualIdent -> GrantObj ReadRole -> Bool
grantedTo b target (GrantSelect t _ r) = t == target && roleIdent r == roleIdent (readerRole b)
grantedTo _ _ _ = False

-- Every key a diff touches.
touched : GraphDiff -> List ObjKey
touched (Diffed ns cs) = map nom ns ++ map con cs
  where
    nom : NominalChange -> ObjKey
    nom (Created o) = o.key
    nom (Dropped o) = o.key
    nom (Changed o _) = o.key
    con : ContentChange -> ObjKey
    con (Install o) = o.key
    con (Unreferenced o) = o.key
touched (Malformed _) = []

-- Two bindings are isolated: distinct reader roles, each grant on its own views to its own role only, and revoking
-- the first touches only the first's objects.
isolated : Binding -> Binding -> Bool
isolated a b =
  let ka = map (.key) (objectsOf a)
      kb = map (.key) (objectsOf b)
      revoked = touched (diffStored (objectsOf a ++ objectsOf b) (objectsOf b)) in
  roleIdent (readerRole a) /= roleIdent (readerRole b)
    && all (grantedTo a (sourceName a)) (neToList (sourceGrants a))
    && all (grantedTo a (importName a)) (neToList (importGrants a))
    && sourceName a /= sourceName b && importName a /= importName b
    && all (\k => not (any (== k) kb)) ka
    && not (null revoked) && all (\k => any (== k) ka) revoked && all (\k => not (any (== k) revoked)) kb

pairIsolated : List Binding -> Bool
pairIsolated [a, b] = isolated a b && isolated b a
pairIsolated _ = False

-- A binding's installed objects as one installation holds them for the draft: its reader role, both schemas, the
-- source view and grant, the import view and grant.
installed : QualIdent -> Binding -> List (DbObject Ev)
installed base b =
  let a = spell (Alias 0)
      item = \col => SelectExpr (ECol a col) (Labelled col)
      MkNonEmpty first rest = readColumns b
      select = MkSelectCore SelectAll (item first ::: map item rest) [FromTable base a] NoWhere [] NoHaving
      source = MkViewObj (sourceName b) (MkSelectStmt [] (BodySingle select) [] NoLimit NoOffset) in
  DbView source :: boundObjects b

-- What every installation of the test holds whoever reads: the schemas, the base relation, both reader roles.
shared : QualIdent -> List Binding -> List (DbObject Ev)
shared base bs =
  nubBy (\x, y => objKey x == objKey y)
    (map (\b => DbRole (MkRoleObj (roleIdent (readerRole b)) ReadRole)) bs
      ++ concatMap (\b => [DbSchema (sourceName b).schema, DbSchema (importName b).schema]) bs)

targetOf : RootName -> List (DbObject Ev) -> Target Ev
targetOf r os = let cat = MkCatalogue [] [] in MkTarget r testDesc AdviceOff (singleContract (MkMember "l__test__app" (sha256Utf8 "d"))) [] os cat (plannedOf cat) (committedOwn cat) emptyCodebook

-- The plan's statements, or none.
planText : Outcome (Draft prior goal) -> List String
planText (Done d) = map folderFileText (draftFiles d)
planText _ = []

-- Revoking the first of two callers drops its grants IN the migration's one transaction (REVOKE in the plan, no gc
-- pass), and touches nothing of the second's.
revokedAtOnce : (0 pg : Pg19Assumed) -> RootName -> QualIdent -> List Binding -> Bool
revokedAtOnce pg r base [a, b] =
  let both = targetOf r (shared base [a, b] ++ installed base a ++ installed base b)
      onlyB = targetOf r (shared base [a, b] ++ installed base b) in
  case draft pg Fresh both noAuthorization of
    Done (Drafted _ _ _ s) =>
      let text = fastConcat (planText (draft pg (Installed s) onlyB noAuthorization))
          revokes = \g => isInfixOf ("REVOKE SELECT") text && isInfixOf (identText (roleIdent (readerRole g))) text in
      revokes a && not (isInfixOf (identText (roleIdent (readerRole b))) text)
    _ => False
revokedAtOnce _ _ _ _ = False

-- A view and its reader survive. Narrowing then widening its column grant must touch only the second column.
columnDelta : (0 pg : Pg19Assumed) -> RootName -> QualIdent -> List Binding -> Bool
columnDelta pg r base [a, b] =
  case neToList (sourceGrants a) of
    [_, second] =>
      let key = objKey {lockEv = Ev} (DbGrant ReadRole second)
          objects = shared base [a, b] ++ installed base a ++ installed base b
          wide = targetOf r objects
          narrow = targetOf r (filter (\o => objKey o /= key) objects) in
      case draft pg Fresh wide noAuthorization of
        Done (Drafted _ _ _ old) => case draft pg (Installed old) narrow noAuthorization of
          Done (Drafted (MkNonEmpty (InstallExtensions _) [DropStored gone]) _ _ next) =>
            gone.key == key && case draft pg (Installed next) wide noAuthorization of
              Done (Drafted (MkNonEmpty (InstallExtensions _) [Create added _]) _ _ _) => objKey added == key
              _ => False
          _ => False
        _ => False
    _ => False
columnDelta _ _ _ _ = False

-- A grouped grant's stored teardown would revoke retained columns as well.
rejectsGrouped : List Binding -> Bool
rejectsGrouped (a :: _) =
  let one = storedOf {lockEv = Ev} (DbGrant ReadRole (neHead (sourceGrants a)))
      grouped = case storedJson one of
        JObject ms => JObject (map (\m => if fst m == "key" then ("key", JObject [("class", JString "grant"), ("parts", JArray (map JString (keyParts one.key ++ ["label"])))]) else m) ms)
        j => j in
  case readStored [] grouped of
    StoredUnreadable _ _ => True
    StoredIs _ => False
rejectsGrouped _ = False

export
checkCallerIsolation : (0 pg : Pg19Assumed) -> IO ()
checkCallerIsolation pg = case (userName "qti", userName "analytics", userName "metis", userName "read", userName "audit") of
  (IsUserName q, IsUserName a, IsUserName m, IsUserName r, IsUserName au) => do
    let consumers = (bindingsOf pg) q [(a, r), (m, r)]
        principals = (bindingsOf pg) q [(a, r), (a, au)]
        base = spellIn (UserSchema q) (UserRelation q)
    let all = [ ("revoking one of two principals revokes its grants in the migration's own transaction, never by gc, and leaves the other's",
                  revokedAtOnce pg a base principals), ("two consumers sharing a projection each hold only their own grants; revoking one leaves the other", pairIsolated consumers)
              , ("two principals of one consumer sharing a projection each hold only their own grants; revoking one leaves the other", pairIsolated principals)
              , ("narrowing and widening preserve retained columns", columnDelta pg a base principals)
              , ("an older grouped grant cannot enter the diff", rejectsGrouped principals) ]
    case filter (not . snd) all of
      [] => putStrLn ("grizzle-ddl: callers sharing a projection never share access (" ++ show (length all) ++ " checks)")
      fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
  _ => do putStrLn "FAILED: the test's names"; exitFailure
