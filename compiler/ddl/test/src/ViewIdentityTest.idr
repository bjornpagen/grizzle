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

-- The binding names only the original and final view. Any intermediate name must be followed by identity. A
-- content-addressed original is never renamed: whatever the route, its changed definition makes it recreated (named in
-- the decision), corruptions included. A nominal view renamed onto a content name is an invalid rename.
path : (QualIdent -> Bool) -> QualIdent -> QualIdent -> QualIdent -> Bool
path content a via b =
  let steps = hops a via ++ hops via b
      valid = neSnoc (MkNonEmpty (ReplaceView (view a True)) (map fst steps)) (ReplaceView (view b False)) in
  if content a then all recreates (groupings valid) && recreatedAlong a [] steps
  else if content b && a /= b then all invalid (groupings valid)
  else all passes (groupings valid) && checkPoints a [] steps
  where
    plan : (txs : List (Transaction Ev)) -> ViewDecision [stored a True] [stored b False] (binding a b) txs
    plan = decideViews [stored a True] [stored b False] (binding a b)

    passes : List (Transaction Ev) -> Bool
    passes txs = case plan txs of
      ViewsPass [] _ => True
      _ => False

    recreates : List (Transaction Ev) -> Bool
    recreates txs = case plan txs of
      ViewsPass ks _ => ks == [typeRelKey a]
      _ => False

    invalid : List (Transaction Ev) -> Bool
    invalid txs = case plan txs of
      ViewsFail (InvalidViewRename _) => True
      _ => False

    recreatedAlong : QualIdent -> List (DdlChange Ev) -> List Step -> Bool
    recreatedAlong at done rest =
      let corrupt = \recreate => MkNonEmpty (ReplaceView (view a True))
                (done ++ [DropStored (stored at True), recreate] ++ map fst rest ++ [ReplaceView (view b False)]) in
      all (\c => all recreates (groupings (corrupt c))) [Create (DbView (view at True)) Refl, ReplaceView (view at True)] &&
      case rest of
        [] => True
        ((op, next) :: more) => recreatedAlong next (done ++ [op]) more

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
-- of that very view instead requires a matching destination and an actual move. A content-addressed view is recreated
-- in every case: never retired by name, never renamed.
retirement : (QualIdent -> Bool) -> QualIdent -> QualIdent -> Bool
retirement content a b = if content a then contentCases else

  let original = stored a True
      other = stored b True
      drop : List (Transaction Ev) = [InOne (neSingleton (DropStored original))]
      rename = MkRenames [MkRelationRename a b] [] in
  (case decideViews [original, other] [other] noRenames drop of
     ViewsPass [] _ => True
     _ => False) &&
  (case decideViews {lockEv = Ev} [original] [] noRenames [] of
     ViewsFail (ViewNotRetired k) => k == typeRelKey a
     _ => False) &&
  (case decideViews [original] [] rename drop of
     ViewsFail (InvalidViewRename _) => True
     _ => False) &&
  (case decideViews {lockEv = Ev} [original] [other] rename [] of
     ViewsFail (WrongViewDestination origin at goal) => not (content b) && origin == typeRelKey a && at == origin && goal == typeRelKey b
     ViewsFail (InvalidViewRename _) => content b
     _ => False)
  where
    recreated : ViewDecision {lockEv = Ev} old new rs txs -> Bool
    recreated (ViewsPass ks _) = ks == [typeRelKey a]
    recreated _ = False

    contentCases : Bool
    contentCases =
      let original = stored a True
          other = stored b True
          drop : List (Transaction Ev) = [InOne (neSingleton (DropStored original))]
          rename = MkRenames [MkRelationRename a b] [] in
      recreated (decideViews [original, other] [other] noRenames drop)
        && recreated (decideViews {lockEv = Ev} [original] [] noRenames [])
        && recreated (decideViews [original] [] rename drop)
        && recreated (decideViews {lockEv = Ev} [original] [other] rename [])

export
checkViewIdentity : IO ()
checkViewIdentity = case (userName "LiveOwner", userName "Analytics") of
  (IsUserName live, IsUserName root) =>
    let schemas = [UserSchema root, InternalsSchema root]
        names = [UserRelation live, Content StoredTable (contentNameOf (sha256Utf8 "published"))]
        objects = [spellIn s n | s <- schemas, n <- names]
        content = \q => q == spellIn (InternalsSchema root) (Content StoredTable (contentNameOf (sha256Utf8 "published"))) in
    if not (all id [path content a via b | a <- objects, via <- objects, b <- objects])
      then die "FAILED: a retained view lost its identity during a migration"
      else if not (all id [retirement content a b | a <- objects, b <- objects, a /= b])
        then die "FAILED: retiring a view and renaming it were confused"
        else putStrLn "grizzle-ddl: retained views preserve their identity across every change; content-addressed views are recreated"
  _ => die "FAILED: bad schema or view name"

main : IO ()
main = checkViewIdentity
