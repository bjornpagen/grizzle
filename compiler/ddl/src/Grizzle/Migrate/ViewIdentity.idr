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

-- The map key is the current name. The destination is fixed by the two snapshots and the explicit rename bindings.
data Destination = Keep ObjKey ObjKey | Retire ObjKey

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

-- Whole-set applicability handles exchanges of names. A failed rename of an old view is never permission to retire it.
renamed : TotalMap ObjKey StoredObject -> TotalMap ObjKey ObjKey -> BindingUse RelationRename ->
          Either ViewFailure (TotalMap ObjKey ObjKey)
renamed olds m binding = case binding of
  Applied r => Right (insertMap (typeRelKey r.fromRelation) (typeRelKey r.toRelation) m)
  Unmatched r => refuseView r
  Conflicting r => refuseView r
  where
    refuseView : RelationRename -> Either ViewFailure (TotalMap ObjKey ObjKey)
    refuseView r = case lookupMap (typeRelKey r.fromRelation) olds of
      Found o => if isView o then Left (InvalidViewRename r) else Right m
      Missing => Right m

destinations : List StoredObject -> List StoredObject -> Renames -> Either ViewFailure Live
destinations old new rs = do
  olds <- byKey old
  news <- byKey new
  moves <- foldlM (renamed olds) emptyMap (fst (renameUses rs old new))
  Right (mapFromList [(o.key, destination moves news o.key) | o <- old, isView o])
  where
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

-- CREATE cannot overwrite a tracked object. CREATE OR REPLACE preserves a view's identity.
advanceView : Live -> DdlChange lockEv -> Either ViewFailure Live
advanceView live (DropStored o) = case lookupMap o.key live of
  Found (Keep origin _) => Left (DroppedRetainedView origin o.key)
  Found (Retire _) => if isView o then Right (deleteMap o.key live) else Left (WrongDropKind o.key)
  Missing => Right live
advanceView live (RenameTable q name) = move live (typeRelKey q) (renamedKey q name)
advanceView live (MoveToSchema q s) = move live (typeRelKey q) (movedKey q s)
advanceView live (Create o _) =
  if memberMap (objKey o) live then Left (OccupiedViewName (objKey o)) else Right live
advanceView live (ReplaceView _) = Right live
advanceView live (AddNotValid _) = Right live
advanceView live (ValidateConstraint _) = Right live
advanceView live (DropConstraint _ _) = Right live
advanceView live (CreateKeyIndex _ _ _ _) = Right live
advanceView live (AddKeyUsingIndex _ _ _ _) = Right live
advanceView live (CreateIndexConcurrently _) = Right live
advanceView live (AddColumn _ _ _ _ _) = Right live
advanceView live (DropDefault _ _) = Right live
advanceView live (DropColumn _ _) = Right live
advanceView live (RenameColumn _ _ _) = Right live
advanceView live (ReplaceFunction _) = Right live
advanceView live (RevokeExecute _ _) = Right live
advanceView live (AlterPolicy _) = Right live
advanceView live (PublicationTables _ _) = Right live
advanceView live (AlterDomainAddNotValid _ _) = Right live
advanceView live (AlterDomainValidate _ _) = Right live
advanceView live (AlterDomainDropCheck _ _) = Right live

finish : List (ObjKey, Destination) -> Either ViewFailure ()
finish [] = Right ()
finish ((_, Retire origin) :: _) = Left (ViewNotRetired origin)
finish ((at, Keep origin expected) :: rest) =
  if at == expected then finish rest else Left (WrongViewDestination origin at expected)

-- No successful prefix of the trace can contain a DROP of a retained view, even if a later CREATE restores its name.
data Trace : Live -> List (DdlChange lockEv) -> Type where
  Complete : (0 final : finish (mapToList live) = Right ()) -> Trace live []
  Advance : {0 next : Live} -> (0 change : advanceView live c = Right next) ->
            (0 rest : Trace next cs) -> Trace live (c :: cs)

0 cannotDrop : {0 live : Live} -> {0 o : StoredObject} -> {0 origin, target : ObjKey} ->
               {0 rest : List (DdlChange lockEv)} ->
               (0 kept : lookupMap o.key live = Found (Keep origin target)) ->
               Trace live (DropStored o :: rest) -> Void
cannotDrop {live} {o} kept (Advance ok _) = disjoint (trans (sym blocked) ok)
  where
    0 blocked : advanceView {lockEv} live (DropStored o) = Left (DroppedRetainedView origin o.key)
    blocked = rewrite kept in Refl

    0 disjoint : the (Either ViewFailure Live) (Left e) = Right m -> Void
    disjoint Refl impossible

data WalkResult : Live -> List (DdlChange lockEv) -> Type where
  Walked : (0 ok : Trace live cs) -> WalkResult live cs
  Failed : ViewFailure -> WalkResult live cs

walkViews : (live : Live) -> (cs : List (DdlChange lockEv)) -> WalkResult live cs
walkViews live [] with (finish (mapToList live)) proof final
  _ | Left err = Failed err
  _ | Right () = Walked (Complete final)
walkViews live (c :: cs) with (advanceView live c) proof change
  _ | Left err = Failed err
  _ | Right next = case walkViews next cs of
    Failed err => Failed err
    Walked rest => Walked (Advance change rest)

export
data ViewSafe : List StoredObject -> List StoredObject -> Renames -> List (Transaction lockEv) -> Type where
  Safe : {0 live : Live} -> {0 txs : List (Transaction lockEv)} ->
         (0 intents : destinations old new rs = Right live) ->
         (0 ok : Trace live (concatMap Gate.changesOf txs)) -> ViewSafe old new rs txs

public export
data ViewDecision : List StoredObject -> List StoredObject -> Renames -> List (Transaction lockEv) -> Type where
  ViewsPass : (0 ok : ViewSafe old new rs txs) -> ViewDecision old new rs txs
  ViewsFail : ViewFailure -> ViewDecision old new rs txs

export
decideViews : (previous, target : List StoredObject) -> (bindings : Renames) ->
              (txs : List (Transaction lockEv)) -> ViewDecision previous target bindings txs
decideViews old new rs txs with (destinations old new rs) proof intents
  _ | Left err = ViewsFail err
  _ | Right live = case walkViews live (concatMap changesOf txs) of
    Failed err => ViewsFail err
    Walked ok => ViewsPass (Safe intents ok)
