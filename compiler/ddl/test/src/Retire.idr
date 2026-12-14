module Retire

import Grizzle.PgAxiom
import System
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published

%default total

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

-- A typed view of the synthetic source, for graph identity alone. No owner SQL is emitted by this probe.
publisher : QualIdent -> Binding -> List StoredObject
publisher base b =
  let a = spell (Alias 0)
      item = \col => SelectExpr (ECol a col) (Labelled col)
      MkNonEmpty first rest = readColumns b
      select = MkSelectCore SelectAll (item first ::: map item rest) [FromTable base a] NoWhere [] NoHaving
      view = MkViewObj (sourceName b) (MkSelectStmt [] (BodySingle select) [] NoLimit NoOffset) in
  store (DbView view) :: map (store . DbGrant ReadRole) (neToList (sourceGrants b))

nom : NominalChange -> String
nom (Created o) = "create " ++ kindText o.kind
nom (Dropped o) = "drop " ++ kindText o.kind
nom (Changed _ o) = "replace " ++ kindText o.kind

addr : ContentChange -> String
addr (Install o) = "install " ++ kindText o.kind
addr (Unreferenced o) = "unreferenced " ++ kindText o.kind

report : String -> List StoredObject -> List StoredObject -> IO ()
report what old new =
  case diffStored old new of
    Diffed ns cs => putStrLn (what ++ ": " ++ show (map nom ns ++ map addr cs))
    Malformed (MkNonEmpty (ContentDiffers _) _) => putStrLn (what ++ ": ContentDiffers")
    Malformed _ => die ("unexpected malformed graph: " ++ what)

main : IO ()
main = do
  pg <- assumePg19
  let (IsUserName q, IsUserName a, IsUserName r, IsUserName item) =
        (userName "qti",userName "analytics",userName "read",userName "Item") | _ => exitFailure
  let initial = world q a r (Initial a) "v1"
      later = world q a r (Following (MkVersion a 0 (sha256Utf8 "v1"))) "v2"
  let Right old = initial (MkAttribute "label" TyText) | _ => exitFailure
  let Right next = later (MkAttribute "issued" TyDate) | _ => exitFailure
  let Right other = later (MkAttribute "label" TyText) | _ => exitFailure
  let Right t = checkTransition old next | _ => exitFailure
  let Right [first] = (bindings (axiomHolds pg AxNameDataLen)) (before t) | _ => exitFailure
  let Right [second] = (bindings (axiomHolds pg AxNameDataLen)) (after t) | _ => exitFailure
  let Right [same] = (bindings (axiomHolds pg AxNameDataLen)) other | _ => exitFailure
  let base = spellIn (UserSchema q) (UserRelation item)
      a1 = consumer first
      a2 = consumer second
      p1 = publisher base first
      p2 = publisher base second
      orphan = store (DbGrant ReadRole (neHead (sourceGrants first)))
      usage = store (DbGrant ReadRole (GrantUsage (importName first).schema (readerRole first)))
      changed = store (DbView (MkViewObj (importName first) (importView second).query))
      ordinary = store (DbView (MkViewObj base (importView first).query))
  report "consumer switch" a1 a2
  report "publisher switch" p1 p2
  report "reader only redeploy" a1 (consumer same)
  report "consumer overlap starts" a1 (a1 ++ a2)
  report "consumer overlap ends" (a1 ++ a2) a2
  report "publisher overlap starts" p1 (p1 ++ p2)
  report "publisher overlap ends" (p1 ++ p2) p2
  report "grant no longer requested, view kept" p1 (take 1 p1)
  report "wrong snapshot for source grant" (orphan :: a1) a1
  report "last reader incl schema usage" (usage :: a1) []
  report "changed digest body" (take 1 a1) [changed]
  report "ordinary dependent view" [ordinary] []
  let (uses,_) = renameUses (MkRenames [MkRelationRename (importName first) (importName second)] []) a1 a2
  putStrLn ("digest renames applied: " ++ show (length (applied uses)))
