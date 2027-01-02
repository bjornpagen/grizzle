||| The two-way diff of an installation's previous snapshot and its next one, both as stored objects (Ddl.Codec's
||| `StoredObject`: key, kind, dependencies, the printer's statements, structured parts), split by how an object is
||| named.
|||
||| A nominal object (a schema, role, table, domain, view, key, foreign key, index, policy, grant, publication, a
||| schema's own function) is named by its author: between two snapshots it is created, dropped, or changed under its
||| key, and an object whose kind changes under one key is dropped and created. A content-addressed object (a table,
||| view, composite type or function in the installation's internals schema whose name is a content name, SHA-256 of its
||| whole definition, and every object attached to one: its grants, indexes, policies) is never changed: a new one is
||| installed beside the old, and an old one no longer in the next snapshot is `Unreferenced`, never a drop of the
||| diff's: the drafter drops it in the folder whose next snapshot stops keeping it (Migrate.Draft's `releasedOf`).
|||
||| Two objects are the same exactly when their printed statements are (Ddl.Print is the only producer of that text,
||| and the previous snapshot's was printed by it too). Renames are not guessed: the caller renames the next plan's
||| objects back to the previous names with the applied bindings (Ddl.Graph's structural renames, inverted) before it
||| stores and diffs them; `renameUses` decides which bindings apply, over the binding set as a whole.
|||
||| What a well-formed pair of snapshots cannot hold (a key twice in one snapshot, a key that is nominal in one and
||| content-addressed in the other, a content-addressed key whose definition differs) is reported in `faults`, which
||| the caller turns into an internal compiler error: the engine's own output is malformed.
|||
||| Cost: O((n + m) log (n + m)) for n previous and m next objects, plus O((r + k) log (n + m + r)) for r relation and
||| k column bindings (each looked up in key maps), plus k times a table's columns.
module Grizzle.Migrate.Graph

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec

%default total

-- Rename bindings

||| A relation renamed (or moved to another schema) by a migration's binding: its previous and next name.
public export
record RelationRename where
  constructor MkRelationRename
  fromRelation : QualIdent
  toRelation   : QualIdent

||| A column renamed by a binding, on the table named as in the next snapshot.
public export
record ColumnRename where
  constructor MkColumnRename
  table      : QualIdent
  fromColumn : SqlIdent
  toColumn   : SqlIdent

||| The rename bindings of one migration.
public export
record Renames where
  constructor MkRenames
  relationRenames : List RelationRename
  columnRenames   : List ColumnRename

public export
noRenames : Renames
noRenames = MkRenames [] []

||| What a binding matched in the two snapshots.
public export
data BindingUse : Type -> Type where
  ||| Applied: one of an injective set of bindings, each from a name of the previous snapshot to one of the next.
  Applied     : b -> BindingUse b
  ||| Its names are not such a pair (a name missing, of another kind, or content-addressed): never applied.
  Unmatched   : b -> BindingUse b
  ||| It shares its `from` or its `to` with another binding (a fan-in, a fan-out, a duplicate): never applied.
  Conflicting : b -> BindingUse b

public export
applied : List (BindingUse b) -> List b
applied [] = []
applied (Applied x :: us) = x :: applied us
applied (_ :: us) = applied us

-- Addressing

||| How an object is named.
public export
data Addressing = Nominal | ContentAddressed

isInternalsSchema : String -> Bool
isInternalsSchema s =
  case parse SchemaSpace s of
    Found (InternalsSchema _) => True
    _ => False

isPublishedSchema : String -> Bool
isPublishedSchema s =
  case parse SchemaSpace s of
    Found (PublishedSchema _) => True
    _ => False

contentIn : Space -> CatalogName -> Bool
contentIn sp n =
  case parse sp (catalogText n) of
    Found o => isContentAddressed o
    Missing => False

||| An object named by content itself: a table, view, domain, composite type or function of the internals schema whose
||| own name is a content name in that kind's space, or a publisher's source view in its published schema
||| (`PublishedSchema` / `PublishedSpace`, whose name hashes the publication definition; a consumer's barrier view in
||| `ImportsSchema` keeps its name across source-view updates and stays nominal so `ReplaceView` updates it in place).
export
ownContent : StoredObject -> Bool
ownContent o =
  case (o.kind, o.key) of
    (KTable, TypeRelKey q)          => named InternalRelationSpace q
    (KView, TypeRelKey q)           => named InternalRelationSpace q
                                       || (isPublishedSchema (catalogText q.schema) && contentIn PublishedSpace q.name)
    (KDomain, TypeRelKey q)         => named InternalRelationSpace q
    (KComposite, TypeRelKey q)      => named InternalRelationSpace q
    (KFunction, FunctionKey q)      => named InternalFunctionSpace q
    (KWriteFunction, FunctionKey q) => named InternalFunctionSpace q
    _ => False
  where
    named : Space -> QualCatalog -> Bool
    named sp q = isInternalsSchema (catalogText q.schema) && contentIn sp q.name

||| The keys of the objects named by content, in one snapshot.
contentKeys : List StoredObject -> TotalMap ObjKey ()
contentKeys os = mapFromList (map (\o => (o.key, ())) (filter ownContent os))

||| Whether an object is attached to one of these (its stored owner: a foreign key's, index's, policy's or row
||| security's table, a grant's target); an object that is its own is attached to none.
export
ownerIn : TotalMap ObjKey () -> StoredObject -> Bool
ownerIn m o = case o.owner of
  OwnedBy _ k => memberMap k m
  OwnObject _ => False

||| Content-addressed when named by content, or attached to an object that is (its owner, `ownerIn`): it lives and goes
||| with that object. A view, policy or publication that merely reads a content table stays nominal.
addressingIn : TotalMap ObjKey () -> StoredObject -> Addressing
addressingIn cs o =
  if ownContent o then ContentAddressed
  else if ownerIn cs o then ContentAddressed else Nominal

export
addressingOf : List StoredObject -> StoredObject -> Addressing
addressingOf snapshot = addressingIn (contentKeys snapshot)

||| A snapshot's content-addressed objects (named by content, or attached to one), in one pass.
export
contentObjects : List StoredObject -> List StoredObject
contentObjects os =
  let cs = contentKeys os in
  filter (\o => case addressingIn cs o of { ContentAddressed => True; Nominal => False }) os

-- The diff

||| A nominal object's change between the two snapshots.
public export
data NominalChange : Type where
  ||| In the next snapshot only (or its kind changed under a previous key).
  Created : (next : StoredObject) -> NominalChange
  ||| In the previous snapshot only (or its kind changed under a next key).
  Dropped : (previous : StoredObject) -> NominalChange
  ||| In both under one key and of one kind, with different statements (the next one already renamed back).
  Changed : (previous : StoredObject) -> (next : StoredObject) -> NominalChange

||| A content-addressed object's change: installed, or no longer in the next snapshot. Never a drop.
public export
data ContentChange : Type where
  Install      : (next : StoredObject) -> ContentChange
  Unreferenced : (previous : StoredObject) -> ContentChange

||| What a well-formed pair of snapshots cannot hold.
public export
data GraphFault : Type where
  ||| One snapshot holds two objects under one key.
  KeyTwice : ObjKey -> GraphFault
  ||| A key is nominal in one snapshot and content-addressed in the other.
  AddressingChanged : ObjKey -> GraphFault
  ||| A content-addressed key holds two different definitions.
  ContentDiffers : ObjKey -> GraphFault

||| The diff of two snapshots, or what makes the pair malformed (never both).
public export
data GraphDiff : Type where
  Diffed : (nominalChanges : List NominalChange) -> (contentChanges : List ContentChange) -> GraphDiff
  Malformed : (faults : NonEmpty GraphFault) -> GraphDiff

kindTag : ObjKind -> String
kindTag = kindText

ownerKey : {0 k : ObjKind} -> StoredOwner k -> Lookup ObjKey
ownerKey (OwnObject _) = Missing
ownerKey (OwnedBy _ p) = Found p

sameObject : StoredObject -> StoredObject -> Bool
sameObject a b =
  neToList a.statements == neToList b.statements
    && a.deps == b.deps && a.drop == b.drop && ownerKey a.owner == ownerKey b.owner

isSortedByKey : List StoredObject -> Bool
isSortedByKey (a :: rest@(b :: _)) = case compare a.key b.key of
  GT => False
  _ => isSortedByKey rest
isSortedByKey _ = True

keyed : List StoredObject -> List StoredObject
keyed os = if isSortedByKey os then os else sortBy (\a, b => compare a.key b.key) os

||| Keys appearing twice in a key-sorted list.
twiceIn : List StoredObject -> List GraphFault
twiceIn (a :: b :: rest) = (if a.key == b.key then [KeyTwice a.key] else []) ++ twiceIn (b :: rest)
twiceIn _ = []

mergeNominal : List StoredObject -> List StoredObject -> List NominalChange
mergeNominal [] news = map Created news
mergeNominal olds [] = map Dropped olds
mergeNominal (o :: olds) (n :: news) =
  case compare o.key n.key of
    LT => Dropped o :: mergeNominal olds (n :: news)
    GT => Created n :: mergeNominal (o :: olds) news
    EQ => if kindTag o.kind /= kindTag n.kind then Dropped o :: Created n :: mergeNominal olds news
          else if sameObject o n then mergeNominal olds news
          else Changed o n :: mergeNominal olds news

isPublishedSourceView : StoredObject -> Bool
isPublishedSourceView o = case (o.kind, o.key) of
  (KView, TypeRelKey q) => isPublishedSchema (catalogText q.schema) && contentIn PublishedSpace q.name
  _ => False

-- Strip ` WITH (security_barrier = true)` immediately before the view header's ` AS ` in a `CREATE VIEW ` statement.
-- Stops at the first ` AS ` so a SQL string literal inside the view's SELECT body can never be rewritten.
stripBarrierOpt : String -> String
stripBarrierOpt s = case stripPrefixChars (unpack "CREATE VIEW ") (unpack s) of
  Nothing => s
  Just rest => "CREATE VIEW " ++ pack (go rest)
  where
    stripPrefixChars : List Char -> List Char -> Maybe (List Char)
    stripPrefixChars [] ys = Just ys
    stripPrefixChars (_ :: _) [] = Nothing
    stripPrefixChars (x :: xs) (y :: ys) = if x == y then stripPrefixChars xs ys else Nothing

    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) =
      case stripPrefixChars (unpack " WITH (security_barrier = true) AS ") cs of
        Just after => unpack " AS " ++ after
        Nothing =>
          case stripPrefixChars (unpack " AS ") cs of
            Just _ => cs
            Nothing => c :: go rest

||| True iff `a` and `b` are the same `KView` (identical key, deps, drop, and owner) differing solely in the presence
||| of `WITH (security_barrier = true)` on the `CREATE VIEW` header.
export
onlyBarrierOptionChanged : StoredObject -> StoredObject -> Bool
onlyBarrierOptionChanged a b =
  case (a.kind, b.kind) of
    (KView, KView) =>
      a.key == b.key
        && a.deps == b.deps
        && a.drop == b.drop
        && ownerKey a.owner == ownerKey b.owner
        && neToList a.statements /= neToList b.statements
        && map stripBarrierOpt (neToList a.statements) == map stripBarrierOpt (neToList b.statements)
    _ => False

filledTableKeys : List StoredObject -> TotalMap ObjKey ()
filledTableKeys = foldl (\m, o => case o of
  MkStoredObject k KTable _ _ _ (TableParts _ _ _ _ (TableFilled _)) _ _ _ => insertMap k () m
  _ => m) emptyMap

mergeContent : Bool -> TotalMap ObjKey () -> List StoredObject -> List StoredObject -> (List NominalChange, List ContentChange, List GraphFault)
mergeContent _ _ [] news = ([], map Install news, [])
mergeContent _ _ olds [] = ([], map Unreferenced olds, [])
mergeContent allowMovedSourceViews filled (o :: olds) (n :: news) =
  case compare o.key n.key of
    LT => let (vs, cs, fs) = mergeContent allowMovedSourceViews filled olds (n :: news) in (vs, Unreferenced o :: cs, fs)
    GT => let (vs, cs, fs) = mergeContent allowMovedSourceViews filled (o :: olds) news in (vs, Install n :: cs, fs)
    EQ => let (vs, cs, fs) = mergeContent allowMovedSourceViews filled olds news in
          if sameObject o n && kindTag o.kind == kindTag n.kind then (vs, cs, fs)
          else if isPublishedSourceView o && isPublishedSourceView n
                  && (allowMovedSourceViews || readsFilled o || readsFilled n || onlyBarrierOptionChanged o n)
            then (Changed o n :: vs, cs, fs)
          else (vs, cs, ContentDiffers o.key :: fs)
  where
    readsFilled : StoredObject -> Bool
    readsFilled x = any (\d => memberMap d filled) x.deps

split : TotalMap ObjKey () -> List StoredObject -> (List StoredObject, List StoredObject)
split cs [] = ([], [])
split cs (o :: os) =
  let (ns, ct) = split cs os in
  case addressingIn cs o of
    Nominal          => (o :: ns, ct)
    ContentAddressed => (ns, o :: ct)

||| The diff of the previous snapshot's objects and the next plan's, stored after being renamed back. When
||| `allowMovedSourceViews` is true (a migration containing schema moves), or when a `PublishedSchema` source view
||| switches to or from a `TableFilled` stored derived table, that source view keeps its content-addressed name and
||| emits a nominal `Changed` entry so `ReplaceView` refreshes it in place while preserving consumer imports.
export
diffStoredWith : (allowMovedSourceViews : Bool) -> (previous : List StoredObject) -> (nextRenamedBack : List StoredObject) -> GraphDiff
diffStoredWith allowMovedSourceViews olds news =
  let oldCs = contentKeys olds
      newCs = contentKeys news
      sortedOlds = keyed olds
      sortedNews = keyed news
      filled = filledTableKeys (sortedOlds ++ sortedNews)
      (oldN, oldC) = split oldCs sortedOlds
      (newN, newC) = split newCs sortedNews
      newKeysN = mapFromList (map (\o => (o.key, ())) newN)
      newKeysC = mapFromList (map (\o => (o.key, ())) newC)
      crossed = map (\o => AddressingChanged o.key)
                    (filter (\o => memberMap o.key newKeysC) oldN ++ filter (\o => memberMap o.key newKeysN) oldC)
      (movedSourceViews, contentCs, contentFaults) = mergeContent allowMovedSourceViews filled oldC newC in
  case twiceIn sortedOlds ++ twiceIn sortedNews ++ crossed ++ contentFaults of
    [] => Diffed (mergeNominal oldN newN ++ movedSourceViews) contentCs
    (f :: fs) => Malformed (MkNonEmpty f fs)

||| The diff of the previous snapshot's objects and the next plan's, stored after being renamed back.
export
diffStored : (previous : List StoredObject) -> (nextRenamedBack : List StoredObject) -> GraphDiff
diffStored = diffStoredWith False

-- Which bindings apply

-- Two relation names one in the catalog (their characters, the quoting a statement spells them with apart).
sameRelation : QualIdent -> QualIdent -> Bool
sameRelation a b = catalogQual a == catalogQual b

relationKind : ObjKind -> Bool
relationKind KTable = True
relationKind KView  = True
relationKind _      = False

||| The previous name of a relation an applied binding renamed to `t`, when one did.
export
previousName : List RelationRename -> QualIdent -> Lookup QualIdent
previousName rs t =
  case filter (\r => sameRelation r.toRelation t) rs of
    (r :: _) => Found r.fromRelation
    []       => Missing

||| How many bindings name each relation (or column) as their `from` and as their `to`.
counts : Ord k => List k -> TotalMap k Nat
counts = foldl (\m, x => insertWithMap (+) x 1 m) emptyMap

once : Ord k => TotalMap k Nat -> k -> Bool
once m x = case lookupMap x m of
  Found 1 => True
  _       => False


||| A relation binding's own conditions: no other binding shares its `from` or `to`, it renames to another name, both
||| ends are tables (or both views) of one kind, neither content-addressed, the previous snapshot holds its `from`
||| and the next its `to`.
locallyApplicable : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> TotalMap ObjKey ()
                 -> TotalMap ObjKey () -> TotalMap QualCatalog Nat -> TotalMap QualCatalog Nat -> RelationRename -> BindingUse RelationRename
locallyApplicable olds news oldCs newCs froms tos r =
  let f = typeRelKey r.fromRelation
      t = typeRelKey r.toRelation in
  if not (once froms (catalogQual r.fromRelation) && once tos (catalogQual r.toRelation)) then Conflicting r
  else if sameRelation r.fromRelation r.toRelation then Unmatched r
  else case (lookupMap f olds, lookupMap t news) of
    (Found o, Found n) =>
      if relationKind o.kind && kindText o.kind == kindText n.kind
           && not (memberMap f oldCs) && not (memberMap t newCs)
         then Applied r else Unmatched r
    _ => Unmatched r

||| Whether an applied binding's names are free in the set `kept`: its `to` stands in the previous snapshot only if a
||| kept binding renames that name away, its `from` in the next only if a kept binding renames into it.
freeIn : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> List RelationRename -> RelationRename -> Bool
freeIn olds news kept r =
  (not (memberMap (typeRelKey r.toRelation) olds) || any (\k => sameRelation k.fromRelation r.toRelation) kept)
    && (not (memberMap (typeRelKey r.fromRelation) news) || any (\k => sameRelation k.toRelation r.fromRelation) kept)

||| The greatest set of bindings closed under `freeIn`: drop every binding whose names rest on one not kept, until
||| none does (each round keeps fewer, so at most one round per binding).
greatest : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> Nat -> List RelationRename
        -> List RelationRename
greatest _ _ Z kept = kept
greatest olds news (S fuel) kept =
  let kept' = filter (freeIn olds news kept) kept in
  if length kept' == length kept then kept else greatest olds news fuel kept'

relationUses : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> TotalMap ObjKey () -> TotalMap ObjKey ()
            -> List RelationRename -> List (BindingUse RelationRename)
relationUses olds news oldCs newCs rs =
  let froms = counts (map (\r => catalogQual r.fromRelation) rs)
      tos   = counts (map (\r => catalogQual r.toRelation) rs)
      local = map (locallyApplicable olds news oldCs newCs froms tos) rs
      kept  = greatest olds news (length rs) (applied local) in
  map (\u => case u of
               Applied r => if any (\k => sameRelation k.fromRelation r.fromRelation) kept
                               then Applied r else Unmatched r
               other => other) local

columnsOf : Lookup StoredObject -> Lookup (List CatalogName)
columnsOf (Found (MkStoredObject _ KTable _ _ _ (TableParts _ cs _ _ _) _ _ _)) = Found (map (\c => c.name) (neToList cs))
columnsOf _ = Missing

columnUses : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> List RelationRename
          -> List ColumnRename -> List (BindingUse ColumnRename)
columnUses olds news rels cs =
  let keyOf = \c => (catalogQual c.table, catalogName c.fromColumn)
      keyTo = \c => (catalogQual c.table, catalogName c.toColumn)
      froms = counts (map keyOf cs)
      tos   = counts (map keyTo cs) in
  map (\c =>
    if not (once froms (keyOf c) && once tos (keyTo c)) then Conflicting c else
    let prevTable = case previousName rels c.table of
                      Found p => p
                      Missing => c.table in
    case (columnsOf (lookupMap (typeRelKey prevTable) olds), columnsOf (lookupMap (typeRelKey c.table) news)) of
      (Found old, Found new) =>
        let f = catalogName c.fromColumn
            t = catalogName c.toColumn in
        if any (== f) old && not (any (== t) old) && any (== t) new && not (any (== f) new)
           then Applied c else Unmatched c
      _ => Unmatched c) cs

byKey : List StoredObject -> TotalMap ObjKey StoredObject
byKey os = mapFromList (map (\o => (o.key, o)) os)

||| Which bindings apply, decided over the whole binding set, read off the previous snapshot and the next one as
||| planned (not renamed back). A relation binding applies when no other binding shares its `from` or its `to`, both
||| name tables (or both views) of one kind, neither is content-addressed, the previous snapshot holds its `from` and
||| the next its `to`, and its `to` stands in the previous snapshot (or its `from` in the next) only when another
||| binding renames that name away (or into it), so swaps and chains apply. A column binding (its table named as in
||| the next snapshot) applies when its table's previous columns hold `from` and not `to` and its next ones the reverse.
export
renameUses : Renames -> (previous : List StoredObject) -> (next : List StoredObject)
          -> (List (BindingUse RelationRename), List (BindingUse ColumnRename))
renameUses (MkRenames [] []) _ _ = ([], [])
renameUses rs olds news =
  let ob = byKey olds
      nb = byKey news
      relUses = relationUses ob nb (contentKeys olds) (contentKeys news) rs.relationRenames in
  (relUses, columnUses ob nb (applied relUses) rs.columnRenames)
