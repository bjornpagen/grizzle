||| Follow a view's identity through every statement of a migration, including temporary names within a transaction.
||| Stored keys describe the printed objects and their DROP statements, as produced by storedOf. The proof is over
||| those typed changes. It neither parses arbitrary SQL nor licenses a changed view definition for an existing reader.
module Grizzle.Migrate.ViewIdentity

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate

%default total

public export
data ViewFailure
  = AmbiguousObject ObjKey
  | InvalidViewRename RelationRename
  | DroppedRetainedView ObjKey ObjKey
  | WrongDropKind ObjKey
  | OccupiedViewName ObjKey
  | WrongViewDestination ObjKey ObjKey ObjKey
  | ViewNotRetired ObjKey
  -- A content-addressed view the migration must recreate left as it was, or dropped and never created again.
  | ViewNotRecreated ObjKey
  -- A content-addressed view dropped when it no longer stands, or created over itself while it stands.
  | RecreatedOutOfOrder ObjKey

-- The map key is the current name. The destination is fixed by the two snapshots and the explicit rename bindings. A
-- content-addressed view (Migrate.Graph) is never renamed: under its unchanged name (its content unchanged) it keeps its
-- identity; once its content changes it is internal code the migration may recreate, so its destination is Recreate.
-- Where a content-addressed view stands in its recreation: as it was, dropped, or created again (or replaced).
data Rebuild = Standing | DroppedForRebuild | Rebuilt

-- A content-addressed view the next snapshot holds with another definition is recreated (it must end Rebuilt); one it
-- no longer holds is released (dropped by the migration).
data Destination = Keep ObjKey ObjKey | Retire ObjKey | Recreate ObjKey Rebuild | Release ObjKey

Live : Type
Live = TotalMap ObjKey Destination

isView : StoredObject -> Bool
isView o = case o.kind of
  KView => True
  _ => False

byKey : List StoredObject -> Either ViewFailure (TotalMap ObjKey StoredObject)
byKey = foldlM add emptyMap
  where
    add : TotalMap ObjKey StoredObject -> StoredObject -> Either ViewFailure (TotalMap ObjKey StoredObject)
    add m o = if memberMap o.key m then Left (AmbiguousObject o.key) else Right (insertMap o.key o m)

-- Whole-set applicability handles exchanges of names. A failed rename of an old view is never permission to retire it;
-- a binding naming a content-addressed view renames nothing (it is recreated).
renamed : TotalMap ObjKey () -> TotalMap ObjKey StoredObject -> TotalMap ObjKey ObjKey -> BindingUse RelationRename ->
          Either ViewFailure (TotalMap ObjKey ObjKey)
renamed content olds m binding = if memberMap (typeRelKey (bindingFrom binding)) content then Right m else case binding of
  Applied r => Right (insertMap (typeRelKey r.fromRelation) (typeRelKey r.toRelation) m)
  Unmatched r => refuseView r
  Conflicting r => refuseView r
  where
    bindingFrom : BindingUse RelationRename -> QualIdent
    bindingFrom (Applied r) = r.fromRelation
    bindingFrom (Unmatched r) = r.fromRelation
    bindingFrom (Conflicting r) = r.fromRelation

    refuseView : RelationRename -> Either ViewFailure (TotalMap ObjKey ObjKey)
    refuseView r = case lookupMap (typeRelKey r.fromRelation) olds of
      Found o => if isView o then Left (InvalidViewRename r) else Right m
      Missing => Right m

isReaderView : StoredObject -> Bool
isReaderView o = case (o.kind, o.key) of
  (KView, TypeRelKey q) => case parse SchemaSpace (catalogText q.schema) of
    Found (ReaderSchema _) => True
    _ => False
  _ => False

destinations : List StoredObject -> List StoredObject -> Renames -> Either ViewFailure Live
destinations old new rs = do
  olds <- byKey old
  news <- byKey new
  moves <- case rs.relationRenames of
    [] => Right emptyMap
    _  => let content = mapFromList (map (\o => (o.key, ())) (contentObjects old)) in
          foldlM (renamed content olds) emptyMap (fst (renameUses rs old new))
  -- A view is always standalone (never attached), so it is content-addressed iff `ownContent o`.
  Right (mapFromList [(o.key, if ownContent o then contentDestination news o else if isReaderView o then readerDestination news o else destination moves news o.key)
                     | o <- old, isView o])
  where
    -- A content-addressed view: kept under its unchanged definition, recreated under another, released when gone.
    contentDestination : TotalMap ObjKey StoredObject -> StoredObject -> Destination
    contentDestination news o = case lookupMap o.key news of
      Found n => if neToList n.statements == neToList o.statements then Keep o.key o.key else Recreate o.key Standing
      Missing => Release o.key

    -- A leaf reader-schema view (`__grizzle__<root>__read`): kept when unchanged, recreated when its definition changes
    -- (e.g. v5 InvokerView over SRF -> v6 ReaderBarrierView over base/import columns), retired when removed.
    readerDestination : TotalMap ObjKey StoredObject -> StoredObject -> Destination
    readerDestination news o = case lookupMap o.key news of
      Found n => if neToList n.statements == neToList o.statements then Keep o.key o.key else Recreate o.key Standing
      Missing => Retire o.key

    destination : TotalMap ObjKey ObjKey -> TotalMap ObjKey StoredObject -> ObjKey -> Destination
    destination moves news k = case lookupMap k moves of
      Found target => Keep k target
      Missing => case lookupMap k news of
        Found o => if isView o then Keep k k else Retire k
        Missing => Retire k

move : Live -> ObjKey -> ObjKey -> Either ViewFailure Live
move live from to =
  if memberMap to live then Left (OccupiedViewName to) else case lookupMap from live of
    Missing => Right live
    Found dest => Right (insertMap to dest (deleteMap from live))

replaceViewIn : Live -> ViewObj -> Either ViewFailure Live
replaceViewIn live v = case lookupMap (typeRelKey v.name) live of
  Found (Recreate k Standing) => Right (insertMap (typeRelKey v.name) (Recreate k Rebuilt) live)
  Found (Recreate k DroppedForRebuild) => Right (insertMap (typeRelKey v.name) (Recreate k Rebuilt) live)
  _ => Right live

-- CREATE cannot overwrite a tracked object. CREATE OR REPLACE preserves a view's identity.
advanceView : Live -> DdlChange ev -> Either ViewFailure Live
advanceView live (DropStored o) = case lookupMap o.key live of
  Found (Keep origin _) => Left (DroppedRetainedView origin o.key)
  Found (Retire _) => if isView o then Right (deleteMap o.key live) else Left (WrongDropKind o.key)
  Found (Recreate k Standing) => if isView o then Right (insertMap o.key (Recreate k DroppedForRebuild) live) else Left (WrongDropKind o.key)
  Found (Recreate k Rebuilt) => if isView o then Right (insertMap o.key (Recreate k DroppedForRebuild) live) else Left (WrongDropKind o.key)
  Found (Recreate k DroppedForRebuild) => Left (RecreatedOutOfOrder k)
  Found (Release _) => if isView o then Right (deleteMap o.key live) else Left (WrongDropKind o.key)
  Missing => Right live
advanceView live (DropIndexOnline _ _) = Right live
advanceView live (RenameTable q name) = move live (typeRelKey q) (renamedKey q name)
advanceView live (MoveToSchema q s) = move live (typeRelKey q) (movedKey q s)
advanceView live (MoveDomainToSchema _ _) = Right live
advanceView live (MoveTypeToSchema _ _) = Right live
advanceView live (SetPageFill _ _) = Right live
advanceView live (Create o _) = case lookupMap (objKey o) live of
  Found (Recreate k DroppedForRebuild) => case o of
    DbView _ => Right (insertMap (objKey o) (Recreate k Rebuilt) live)
    _ => Left (OccupiedViewName (objKey o))
  Found (Recreate k _) => Left (RecreatedOutOfOrder k)
  Found _ => Left (OccupiedViewName (objKey o))
  Missing => Right live
advanceView live (ReplaceView v) = replaceViewIn live v
advanceView live (TransferReplaceView v) = replaceViewIn live v
advanceView live (AlterViewBarrier v) = replaceViewIn live v
advanceView live (AddNotValid _) = Right live
advanceView live (ValidateConstraint _) = Right live
advanceView live (DropConstraint _ _ _) = Right live
advanceView live (AddUniqueUsingIndex _ _) = Right live
advanceView live (CreateIndexPlain _) = Right live
advanceView live (CreateIndexOnline _) = Right live
advanceView live (AddForeignKeyValid _) = Right live
advanceView live (AddColumn _ _ _ _ _ _) = Right live
advanceView live (DropDefault _ _) = Right live
advanceView live (DropColumn _ _ _ _) = Right live
advanceView live (RenameColumn _ _ _ _ _) = Right live
advanceView live (RenameConstraint _ _ _) = Right live
advanceView live (RenameIndex _ _) = Right live
advanceView live (ReplaceFunction _) = Right live
advanceView live (ReplaceGrant _) = Right live
advanceView live (RevokeExecute _ _) = Right live
advanceView live (AlterPolicy _) = Right live
advanceView live (AlterDomainAddNotValid _ _) = Right live
advanceView live (AlterDomainAddWidenedInComposite _ _) = Right live
advanceView live (AlterDomainValidate _ _) = Right live
advanceView live (AlterDomainValidateWidened _ _) = Right live
advanceView live (AlterDomainValidateEmpty _ _ _) = Right live
advanceView live (AlterDomainAddValidated _ _ _) = Right live
advanceView live (AlterDomainDropCheck _ _) = Right live
advanceView live (ReshapeEmptyTable _ _) = Right live
advanceView live (ClearStoredTable _ _) = Right live
advanceView live (RefillStored _ _ _) = Right live
advanceView live (AlterLoginLimit _ _) = Right live
advanceView live (InstallExtensions _) = Right live
advanceView live (CallProgram _ _ _ _ _) = Right live
advanceView live (CheckLaw _) = Right live

finish : List (ObjKey, Destination) -> Either ViewFailure ()
finish [] = Right ()
finish ((_, Retire origin) :: _) = Left (ViewNotRetired origin)
finish ((_, Recreate _ Rebuilt) :: rest) = finish rest
finish ((_, Recreate k _) :: _) = Left (ViewNotRecreated k)
finish ((_, Release _) :: rest) = finish rest
finish ((at, Keep origin expected) :: rest) =
  if at == expected then finish rest else Left (WrongViewDestination origin at expected)

-- No successful prefix of the trace can contain a DROP of a retained view, even if a later CREATE restores its name.
data Trace : Live -> List (DdlChange ev) -> Type where
  Complete : (0 final : finish (mapToList live) = Right ()) -> Trace live []
  Advance : {0 next : Live} -> (0 change : advanceView live c = Right next) ->
            (0 rest : Trace next cs) -> Trace live (c :: cs)

0 cannotDrop : {0 live : Live} -> {0 o : StoredObject} -> {0 origin, target : ObjKey} ->
               {0 rest : List (DdlChange ev)} ->
               (0 kept : lookupMap o.key live = Found (Keep origin target)) ->
               Trace live (DropStored o :: rest) -> Void
cannotDrop {live} {o} kept (Advance ok _) = disjoint (trans (sym blocked) ok)
  where
    0 blocked : advanceView {ev} live (DropStored o) = Left (DroppedRetainedView origin o.key)
    blocked = rewrite kept in Refl

    0 disjoint : the (Either ViewFailure Live) (Left e) = Right m -> Void
    disjoint Refl impossible

data WalkResult : Live -> List (DdlChange ev) -> Type where
  Walked : (0 ok : Trace live cs) -> WalkResult live cs
  Failed : ViewFailure -> WalkResult live cs

walkViews : (live : Live) -> (cs : List (DdlChange ev)) -> WalkResult live cs
walkViews live [] with (finish (mapToList live)) proof final
  _ | Left err = Failed err
  _ | Right () = Walked (Complete final)
walkViews live (c :: cs) with (advanceView live c) proof change
  _ | Left err = Failed err
  _ | Right next = case walkViews next cs of
    Failed err => Failed err
    Walked rest => Walked (Advance change rest)

export
data ViewSafe : List StoredObject -> List StoredObject -> Renames -> List (Transaction ev) -> Type where
  Safe : {0 live : Live} -> {0 txs : List (Transaction ev)} ->
         (0 intents : destinations old new rs = Right live) ->
         (0 ok : Trace live (concatMap Gate.changesOf txs)) -> ViewSafe old new rs txs

public export
data ViewDecision : List StoredObject -> List StoredObject -> Renames -> List (Transaction ev) -> Type where
  ||| The plan keeps every retained view's identity; the content-addressed views it may recreate are named.
  ViewsPass : (recreated : List ObjKey) -> (0 ok : ViewSafe old new rs txs) -> ViewDecision old new rs txs
  ViewsFail : ViewFailure -> ViewDecision old new rs txs

export
decideViews : (previous, target : List StoredObject) -> (bindings : Renames) ->
              (txs : List (Transaction ev)) -> ViewDecision previous target bindings txs
decideViews old new rs txs with (destinations old new rs) proof intents
  _ | Left err = ViewsFail err
  _ | Right live = case walkViews live (concatMap changesOf txs) of
    Failed err => ViewsFail err
    Walked ok => ViewsPass (concatMap (\(_, d) => case d of { Recreate k _ => [k]; Release k => [k]; _ => [] }) (mapToList live)) (Safe intents ok)
