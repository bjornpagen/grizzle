||| The two-way diff of an installation's previous snapshot and its next one, both as stored objects (Ddl.Codec's
||| `StoredObject`: key, kind, dependencies, the printer's statements, structured parts), split by how an object is
||| named.
|||
||| A nominal object (a schema, role, table, domain, view, key, foreign key, index, policy, grant, publication, a
||| schema's own function) is named by its author: between two snapshots it is created, dropped, or changed under its
||| key, and an object whose kind changes under one key is dropped and created. A content-addressed object (a table,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| composite type or function in the installation's internals schema whose name is a content name, SHA-256 of its
=======
||| view, composite type or function in the installation's internals schema whose name is a content name, SHA-256 of its
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| view, composite type or function in the installation's internals schema whose name is a content name, SHA-256 of its
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| view, composite type or function in the installation's internals schema whose name is a content name, SHA-256 of its
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| view, composite type or function in the installation's internals schema whose name is a content name, SHA-256 of its
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| whole definition, and every object attached to one: its grants, indexes, policies) is never changed: a new one is
||| installed beside the old, and an old one no longer in the next snapshot is left to `grizzle gc`, which drops it
||| once no live binding leases it; so the diff never drops one.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Types
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Types
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Types
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Types
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

contentIn : Space -> String -> Bool
contentIn sp n =
  case parse sp n of
    Found o => isContentAddressed o
    Missing => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An object named by content itself: a table, composite type or function of the internals schema whose own name is a
||| content name in that kind's space.
ownContent : StoredObject -> Bool
ownContent o =
  case o.key.parts of
    [s, n] => isInternalsSchema s
                && (case o.kind of
                      KTable         => contentIn InternalRelationSpace n
                      KComposite     => contentIn InternalRelationSpace n
                      KFunction      => contentIn InternalFunctionSpace n
                      KWriteFunction => contentIn InternalFunctionSpace n
                      _              => False)
    _ => False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An object named by content itself: a table, view, composite type or function of the internals schema whose own name is a
||| content name in that kind's space.
ownContent : StoredObject -> Bool
ownContent o =
  case (o.kind, o.key) of
    (KTable, TypeRelKey q)          => named InternalRelationSpace q
    (KView, TypeRelKey q)           => named InternalRelationSpace q
    (KComposite, TypeRelKey q)      => named InternalRelationSpace q
    (KFunction, FunctionKey q)      => named InternalFunctionSpace q
    (KWriteFunction, FunctionKey q) => named InternalFunctionSpace q
    _ => False
  where
    named : Space -> QualCatalog -> Bool
    named sp q = isInternalsSchema (catalogText q.schema) && contentIn sp (catalogText q.name)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The keys of the objects named by content, in one snapshot.
contentKeys : List StoredObject -> TotalMap ObjKey ()
contentKeys os = mapFromList (map (\o => (o.key, ())) (filter ownContent os))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
take2 : List String -> List String
take2 (a :: b :: _) = [a, b]
take2 xs = xs

isRole : ObjKey -> Bool
isRole k = case k.objClass of
  KeyRole => True
  _       => False

||| The object an attached object lives and goes with: a foreign key's, a policy's or row security's table (the first
||| two parts of its key), a grant's target (its dependency that is not its grantee role), an index's table (a
||| relation it depends on). Every other object is its own.
ownerOf : StoredObject -> Lookup ObjKey
ownerOf o = case o.kind of
  KForeignKey => Found (MkObjKey KeyTypeRel (take2 o.key.parts))
  KPolicy     => Found (MkObjKey KeyTypeRel (take2 o.key.parts))
  KRlsEnable  => Found (MkObjKey KeyTypeRel o.key.parts)
  KGrant      => case filter (not . isRole) o.deps of
                   (k :: _) => Found k
                   []       => Missing
  KIndex      => case filter (\k => case k.objClass of { KeyTypeRel => True; _ => False }) o.deps of
                   (k :: _) => Found k
                   []       => Missing
  _ => Missing

||| Content-addressed when named by content, or attached to an object that is (its owner, `ownerOf`): it lives and goes
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether an object is attached to one of these (its stored owner: a foreign key's, index's, policy's or row
||| security's table, a grant's target); an object that is its own is attached to none.
export
ownerIn : TotalMap ObjKey () -> StoredObject -> Bool
ownerIn m o = case o.owner of
  OwnedBy _ k => memberMap k m
  OwnObject _ => False

||| Content-addressed when named by content, or attached to an object that is (its owner, `ownerIn`): it lives and goes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| with that object. A view, policy or publication that merely reads a content table stays nominal.
addressingIn : TotalMap ObjKey () -> StoredObject -> Addressing
addressingIn cs o =
  if ownContent o then ContentAddressed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  else case ownerOf o of
         Found k => if memberMap k cs then ContentAddressed else Nominal
         Missing => Nominal
=======
  else if ownerIn cs o then ContentAddressed else Nominal
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  else if ownerIn cs o then ContentAddressed else Nominal
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  else if ownerIn cs o then ContentAddressed else Nominal
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  else if ownerIn cs o then ContentAddressed else Nominal
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
addressingOf : List StoredObject -> StoredObject -> Addressing
addressingOf snapshot = addressingIn (contentKeys snapshot)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A snapshot's content-addressed objects (named by content, or attached to one), in one pass.
export
contentObjects : List StoredObject -> List StoredObject
contentObjects os =
  let cs = contentKeys os in
  filter (\o => case addressingIn cs o of { ContentAddressed => True; Nominal => False }) os

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| A content-addressed object's change: installed, or left for `gc`. Never a drop.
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

sameObject : StoredObject -> StoredObject -> Bool
sameObject a b = neToList a.statements == neToList b.statements

keyed : List StoredObject -> List StoredObject
keyed = sortBy (\a, b => compare a.key b.key)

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

mergeContent : List StoredObject -> List StoredObject -> (List ContentChange, List GraphFault)
mergeContent [] news = (map Install news, [])
mergeContent olds [] = (map Unreferenced olds, [])
mergeContent (o :: olds) (n :: news) =
  case compare o.key n.key of
    LT => let (cs, fs) = mergeContent olds (n :: news) in (Unreferenced o :: cs, fs)
    GT => let (cs, fs) = mergeContent (o :: olds) news in (Install n :: cs, fs)
    EQ => let (cs, fs) = mergeContent olds news in
          if sameObject o n && kindTag o.kind == kindTag n.kind then (cs, fs) else (cs, ContentDiffers o.key :: fs)

split : TotalMap ObjKey () -> List StoredObject -> (List StoredObject, List StoredObject)
split cs [] = ([], [])
split cs (o :: os) =
  let (ns, ct) = split cs os in
  case addressingIn cs o of
    Nominal          => (o :: ns, ct)
    ContentAddressed => (ns, o :: ct)

||| The diff of the previous snapshot's objects and the next plan's, stored after being renamed back.
export
diffStored : (previous : List StoredObject) -> (nextRenamedBack : List StoredObject) -> GraphDiff
diffStored olds news =
  let oldCs = contentKeys olds
      newCs = contentKeys news
      (oldN, oldC) = split oldCs (keyed olds)
      (newN, newC) = split newCs (keyed news)
      newKeysN = mapFromList (map (\o => (o.key, ())) newN)
      newKeysC = mapFromList (map (\o => (o.key, ())) newC)
      crossed = map (\o => AddressingChanged o.key)
                    (filter (\o => memberMap o.key newKeysC) oldN ++ filter (\o => memberMap o.key newKeysN) oldC)
      (contentCs, contentFaults) = mergeContent oldC newC in
  case twiceIn (keyed olds) ++ twiceIn (keyed news) ++ crossed ++ contentFaults of
    [] => Diffed (mergeNominal oldN newN) contentCs
    (f :: fs) => Malformed (MkNonEmpty f fs)

-- Which bindings apply

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
qualText : QualIdent -> String
qualText q = identText q.schema ++ "." ++ identText q.name
=======
-- Two relation names one in the catalog (their characters, the quoting a statement spells them with apart).
sameRelation : QualIdent -> QualIdent -> Bool
sameRelation a b = catalogQual a == catalogQual b
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- Two relation names one in the catalog (their characters, the quoting a statement spells them with apart).
sameRelation : QualIdent -> QualIdent -> Bool
sameRelation a b = catalogQual a == catalogQual b
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- Two relation names one in the catalog (their characters, the quoting a statement spells them with apart).
sameRelation : QualIdent -> QualIdent -> Bool
sameRelation a b = catalogQual a == catalogQual b
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- Two relation names one in the catalog (their characters, the quoting a statement spells them with apart).
sameRelation : QualIdent -> QualIdent -> Bool
sameRelation a b = catalogQual a == catalogQual b
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

relationKind : ObjKind -> Bool
relationKind KTable = True
relationKind KView  = True
relationKind _      = False

||| The previous name of a relation an applied binding renamed to `t`, when one did.
export
previousName : List RelationRename -> QualIdent -> Lookup QualIdent
previousName rs t =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  case filter (\r => qualText r.toRelation == qualText t) rs of
    (r :: _) => Found r.fromRelation
    []       => Missing

||| How many bindings name each text as their `from` and as their `to`.
counts : List String -> TotalMap String Nat
counts = foldl (\m, x => insertWithMap (+) x 1 m) emptyMap

once : TotalMap String Nat -> String -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case filter (\r => sameRelation r.toRelation t) rs of
    (r :: _) => Found r.fromRelation
    []       => Missing

||| How many bindings name each relation (or column) as their `from` and as their `to`.
counts : Ord k => List k -> TotalMap k Nat
counts = foldl (\m, x => insertWithMap (+) x 1 m) emptyMap

once : Ord k => TotalMap k Nat -> k -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
once m x = case lookupMap x m of
  Found 1 => True
  _       => False


||| A relation binding's own conditions: no other binding shares its `from` or `to`, it renames to another name, both
||| ends are tables (or both views) of one kind, neither content-addressed, the previous snapshot holds its `from`
||| and the next its `to`.
locallyApplicable : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> TotalMap ObjKey ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                 -> TotalMap ObjKey () -> TotalMap String Nat -> TotalMap String Nat -> RelationRename -> BindingUse RelationRename
locallyApplicable olds news oldCs newCs froms tos r =
  let f = typeRelKey r.fromRelation
      t = typeRelKey r.toRelation in
  if not (once froms (qualText r.fromRelation) && once tos (qualText r.toRelation)) then Conflicting r
  else if qualText r.fromRelation == qualText r.toRelation then Unmatched r
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 -> TotalMap ObjKey () -> TotalMap QualCatalog Nat -> TotalMap QualCatalog Nat -> RelationRename -> BindingUse RelationRename
locallyApplicable olds news oldCs newCs froms tos r =
  let f = typeRelKey r.fromRelation
      t = typeRelKey r.toRelation in
  if not (once froms (catalogQual r.fromRelation) && once tos (catalogQual r.toRelation)) then Conflicting r
  else if sameRelation r.fromRelation r.toRelation then Unmatched r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  (not (memberMap (typeRelKey r.toRelation) olds) || any (\k => qualText k.fromRelation == qualText r.toRelation) kept)
    && (not (memberMap (typeRelKey r.fromRelation) news) || any (\k => qualText k.toRelation == qualText r.fromRelation) kept)
=======
  (not (memberMap (typeRelKey r.toRelation) olds) || any (\k => sameRelation k.fromRelation r.toRelation) kept)
    && (not (memberMap (typeRelKey r.fromRelation) news) || any (\k => sameRelation k.toRelation r.fromRelation) kept)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  (not (memberMap (typeRelKey r.toRelation) olds) || any (\k => sameRelation k.fromRelation r.toRelation) kept)
    && (not (memberMap (typeRelKey r.fromRelation) news) || any (\k => sameRelation k.toRelation r.fromRelation) kept)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  (not (memberMap (typeRelKey r.toRelation) olds) || any (\k => sameRelation k.fromRelation r.toRelation) kept)
    && (not (memberMap (typeRelKey r.fromRelation) news) || any (\k => sameRelation k.toRelation r.fromRelation) kept)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  (not (memberMap (typeRelKey r.toRelation) olds) || any (\k => sameRelation k.fromRelation r.toRelation) kept)
    && (not (memberMap (typeRelKey r.fromRelation) news) || any (\k => sameRelation k.toRelation r.fromRelation) kept)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let froms = counts (map (\r => qualText r.fromRelation) rs)
      tos   = counts (map (\r => qualText r.toRelation) rs)
      local = map (locallyApplicable olds news oldCs newCs froms tos) rs
      kept  = greatest olds news (length rs) (applied local) in
  map (\u => case u of
               Applied r => if any (\k => qualText k.fromRelation == qualText r.fromRelation) kept
                               then Applied r else Unmatched r
               other => other) local

columnsOf : Lookup StoredObject -> Lookup (List String)
columnsOf (Found o) = case o.parts of
  TableParts _ cs _ _ => Found (map (\c => c.name) (neToList cs))
  _ => Missing
columnsOf Missing = Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

columnUses : TotalMap ObjKey StoredObject -> TotalMap ObjKey StoredObject -> List RelationRename
          -> List ColumnRename -> List (BindingUse ColumnRename)
columnUses olds news rels cs =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let keyOf = \c => qualText c.table ++ "." ++ identText c.fromColumn
      keyTo = \c => qualText c.table ++ "." ++ identText c.toColumn
=======
  let keyOf = \c => (catalogQual c.table, catalogName c.fromColumn)
      keyTo = \c => (catalogQual c.table, catalogName c.toColumn)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let keyOf = \c => (catalogQual c.table, catalogName c.fromColumn)
      keyTo = \c => (catalogQual c.table, catalogName c.toColumn)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let keyOf = \c => (catalogQual c.table, catalogName c.fromColumn)
      keyTo = \c => (catalogQual c.table, catalogName c.toColumn)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let keyOf = \c => (catalogQual c.table, catalogName c.fromColumn)
      keyTo = \c => (catalogQual c.table, catalogName c.toColumn)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      froms = counts (map keyOf cs)
      tos   = counts (map keyTo cs) in
  map (\c =>
    if not (once froms (keyOf c) && once tos (keyTo c)) then Conflicting c else
    let prevTable = case previousName rels c.table of
                      Found p => p
                      Missing => c.table in
    case (columnsOf (lookupMap (typeRelKey prevTable) olds), columnsOf (lookupMap (typeRelKey c.table) news)) of
      (Found old, Found new) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        let f = identText c.fromColumn
            t = identText c.toColumn in
=======
        let f = catalogName c.fromColumn
            t = catalogName c.toColumn in
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        let f = catalogName c.fromColumn
            t = catalogName c.toColumn in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        let f = catalogName c.fromColumn
            t = catalogName c.toColumn in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        let f = catalogName c.fromColumn
            t = catalogName c.toColumn in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
renameUses rs olds news =
  let ob = byKey olds
      nb = byKey news
      relUses = relationUses ob nb (contentKeys olds) (contentKeys news) rs.relationRenames in
  (relUses, columnUses ob nb (applied relUses) rs.columnRenames)
