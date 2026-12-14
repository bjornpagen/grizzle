module PublishedTest

import Grizzle.PgAxiom
import Data.List
import Data.List1
import System
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published

%default total

-- All projections retaining the primary key. Dropping an earlier column changes its position.
projections : List (List Attribute, Nat)
projections = [(a ++ [MkAttribute "id" TyInt4] ++ b, length a)
              | a <- [[], [MkAttribute "extra" TyDate]], b <- [[], [MkAttribute "label" TyText]]]

-- Every demand occurs twice, as in a self-join. Distinct projections must survive coalescing.
world : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> Digest -> Predecessor -> Predecessor -> Either String (List Binding)
world pg publisher consumer who policy source reader =
  let q = MkQualName (MkSchemaName "qti") "Item"
      offered = MkHeading q [MkAttribute "extra" TyDate, MkAttribute "id" TyInt4, MkAttribute "label" TyText] Refl
      project = \h, i => Publish consumer who policy (MkRelRef q h (neSingleton (neSingleton i)))
      demand = \(cols, i) => case mkHeading q cols of
        AttributeTwice n => Left ("repeated test attribute " ++ n)
        HeadingOk h => Right (Reads publisher (project h i)) in do
  reqs <- traverse demand projections
  let contract = case reader of
        Initial _ => sha256Utf8 "reader"
        Following _ => sha256Utf8 "new reader"
      p = MkGeneration source (sha256Utf8 "export") [project offered 1] []
      c = MkGeneration reader contract [] (reqs ++ reverse reqs)
  case admit [p, c] of
    Left _ => Left "projection refused"
    Right candidate => case (bindings (axiomHolds pg AxNameDataLen)) candidate of
      Left _ => Left "binding refused"
      Right bs => Right bs

-- The query must name the selected columns. A star would silently widen the import.
named : {0 ar : Nat} -> SqlIdent -> SqlIdent -> SelectItem ar -> Bool
named a col (SelectExpr (ECol b x) label) =
  a == b && x == col && case label of
    DerivedLabel => True
    Labelled n => n == col
named _ _ _ = False

projects : {0 ar : Nat} -> QualIdent -> List SqlIdent -> SelectStmt ar -> Bool
projects source cols (MkSelectStmt [] (BodySingle
    (MkSelectCore SelectAll items [FromTable t a] NoWhere [] NoHaving)) [] NoLimit _) =
  t == source && length cols == length (forget items) && all id (zipWith (named a) cols (forget items))
projects _ _ _ = False

selects : SqlIdent -> QualIdent -> List SqlIdent -> NonEmpty (GrantObj ReadRole) -> Bool
selects reader target cols grants = map selection (neToList grants) == map (\c => [(reader, target, c)]) cols
  where
    selection : GrantObj ReadRole -> List (SqlIdent, QualIdent, SqlIdent)
    selection (GrantSelect t c r) = [(roleIdent r, t, c)]
    selection _ = []

correct : RootName -> RootName -> UserName -> Binding -> Bool
correct publisher consumer who b =
  let src = sourceName b
      dest = importName b
      reader = spell (Grizzle.Name.ReadRole consumer who)
      cols = neToList (readColumns b)
      view = importView b
      stored = storedOf {lockEv = \_, _ => ()} (DbView view) in
  src.schema == spell (InternalsSchema publisher) && dest.schema == spell (InternalsSchema consumer) &&
  src.name == dest.name && roleIdent (readerRole b) == reader &&
  selects reader src cols (sourceGrants b) && selects reader dest cols (importGrants b) &&
  view.name == dest && projects src cols view.query &&
  stored.key == typeRelKey dest && sort stored.deps == sort [schemaKey dest.schema, typeRelKey src]

-- The same read survives a consumer redeploy. A new recipient, principal, policy or projection must produce another
-- physical name, leaving the old one intact.
names : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> Digest -> Predecessor -> Either String (List SqlIdent)
names pg publisher consumer who policy source = do
  let install = (world pg) publisher consumer who policy source
  old <- install (Initial consumer)
  new <- install (Following (MkVersion consumer 0 (sha256Utf8 "reader")))
  let expected = sort (map (map attributeName . fst) projections)
      actual = \b => map identText (neToList (readColumns b))
      pairs = \bs => sort (map (\b => (actual b, (importName b).name)) bs)
  if sort (map actual old) /= expected then Left "missing, widened or repeated projection" else
    if not (all (correct publisher consumer who) (old ++ new)) then Left "incorrect projection, dependency or grant" else
      if pairs old /= pairs new then Left "consumer redeploy changed a view name" else Right (map snd (pairs old))

-- A publisher redeploy that changes no projection keeps every name (ruling 1: the name is the projection alone).
stable : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> Digest -> Either String (List SqlIdent)
stable pg publisher consumer who policy = do
  first <- (names pg) publisher consumer who policy (Initial publisher)
  later <- (names pg) publisher consumer who policy (Following (MkVersion publisher 0 (sha256Utf8 "export")))
  if first == later then Right first else Left "a publisher redeploy renamed a publication"

search : (0 pg : Pg19Assumed) -> Either String (List SqlIdent)
search pg = case (userName "qti", userName "analytics", userName "metis", userName "read", userName "audit") of
  (IsUserName p, IsUserName c, IsUserName other, IsUserName r, IsUserName audit) =>
    map concat (sequence [(stable pg) p consumer who (sha256Utf8 policy)
       | consumer <- [c, other], who <- [r, audit], policy <- ["first", "second"]])
  _ => Left "invalid test names"

export
checkPublished : (0 pg : Pg19Assumed) -> IO ()
checkPublished pg = case (search pg) of
  Left err => die ("FAILED: " ++ err)
  Right ns => if length (nub ns) == length ns
    then putStrLn ("grizzle-ddl: " ++ show (length ns) ++ " distinct projected reads survive consumer redeploy")
    else die "FAILED: different publications shared a name"
