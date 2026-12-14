||| Generate complete routes through temporary names and schemas. At every point inject a drop and recreation,
||| which leaves exactly the same final names and definitions but breaks identity.
module ViewIdentityTest

import System
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Graph
import Grizzle.Migrate.ViewIdentity

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

view : QualIdent -> Bool -> ViewObj
view n b =
  let item = SelectExpr (ELit (LitBool b)) (Labelled (spell (Alias 0)))
      body = MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving in
  MkViewObj n (MkSelectStmt False [] (BodySingle body) [] NoLimit NoOffset NoRowLock)

stored : QualIdent -> Bool -> StoredObject
stored n b = storedOf {lockEv = Ev} (DbView (view n b))

Step : Type
Step = (DdlChange Ev, QualIdent)

hops : QualIdent -> QualIdent -> List Step
hops a b =
  let middle = MkQualIdent a.schema b.name in
  (if a == middle then [] else [(RenameTable a b.name, middle)]) ++
  (if b == middle then [] else [(MoveToSchema middle b.schema, b)])

groupings : NonEmpty (DdlChange Ev) -> List (List (Transaction Ev))
groupings cs = [[InOne cs], map (InOne . neSingleton) (neToList cs)]

binding : QualIdent -> QualIdent -> Renames
binding a b = if a == b then noRenames else MkRenames [MkRelationRename a b] []

-- The binding names only the original and final view. Any intermediate name must be followed by identity.
path : QualIdent -> QualIdent -> QualIdent -> Bool
path a via b =
  let steps = hops a via ++ hops via b
      valid = neSnoc (MkNonEmpty (ReplaceView (view a True)) (map fst steps)) (ReplaceView (view b False)) in
  all passes (groupings valid) && checkPoints a [] steps
  where
    plan : (txs : List (Transaction Ev)) -> ViewDecision [stored a True] [stored b False] (binding a b) txs
    plan = decideViews [stored a True] [stored b False] (binding a b)

    passes : List (Transaction Ev) -> Bool
    passes txs = case plan txs of
      ViewsPass _ => True
      _ => False

    blocked : QualIdent -> List (Transaction Ev) -> Bool
    blocked n txs = case plan txs of
      ViewsFail (DroppedRetainedView origin at) => origin == typeRelKey a && at == typeRelKey n
      _ => False

    checkPoints : QualIdent -> List (DdlChange Ev) -> List Step -> Bool
    checkPoints at done rest =
      let corrupt = \recreate => MkNonEmpty (ReplaceView (view a True))
                (done ++ [DropStored (stored at True), recreate] ++ map fst rest ++ [ReplaceView (view b False)]) in
      all (\c => all (blocked at) (groupings (corrupt c)))
          [Create (DbView (view at True)) Refl, ReplaceView (view at True)] &&
      case rest of
        [] => True
        ((op, next) :: more) => checkPoints next (done ++ [op]) more

-- A deliberate retirement removes its view while leaving an unrelated live one alone. An explicit rename
-- of that very view instead requires a matching destination and an actual move.
retirement : QualIdent -> QualIdent -> Bool
retirement a b =
  let original = stored a True
      other = stored b True
      drop : List (Transaction Ev) = [InOne (neSingleton (DropStored original))]
      rename = MkRenames [MkRelationRename a b] [] in
  (case decideViews [original, other] [other] noRenames drop of
     ViewsPass _ => True
     _ => False) &&
  (case decideViews {lockEv = Ev} [original] [] noRenames [] of
     ViewsFail (ViewNotRetired k) => k == typeRelKey a
     _ => False) &&
  (case decideViews [original] [] rename drop of
     ViewsFail (InvalidViewRename _) => True
     _ => False) &&
  (case decideViews {lockEv = Ev} [original] [other] rename [] of
     ViewsFail (WrongViewDestination origin at goal) => origin == typeRelKey a && at == origin && goal == typeRelKey b
     _ => False)

export
checkViewIdentity : IO ()
checkViewIdentity = case (userName "LiveOwner", userName "Analytics") of
  (IsUserName live, IsUserName root) =>
    let schemas = [UserSchema root, InternalsSchema root]
        names = [UserRelation live, Content StoredTable (contentNameOf (sha256Utf8 "published"))]
        objects = [spellIn s n | s <- schemas, n <- names] in
    if not (all id [path a via b | a <- objects, via <- objects, b <- objects])
      then die "FAILED: a retained view lost its identity during a migration"
      else if not (all id [retirement a b | a <- objects, b <- objects, a /= b])
        then die "FAILED: retiring a view and renaming it were confused"
        else putStrLn "grizzle-ddl: retained views preserve their identity across every change"
  _ => die "FAILED: bad schema or view name"

main : IO ()
main = checkViewIdentity
