||| Name resolution, the elaborator's alone: each declared name of each slotted kind to its declaration, built beside the
||| env in the check's first pass. Only the check (Check.*) holds a NameTable (the admission token carries it to the
||| admission passes); the checked schema never stores one, so no pass below the check resolves a name: it reads the
||| declarations it was handed.
module Grizzle.Check.Resolve

import Data.Fin
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Schema.Env
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Place

%default total

||| Each slotted kind's names, each to its declaration of the env `e`: one map a kind, built once by `nameTableOf` in one
||| pass over the check's index, so a lookup is one map lookup, O(log N), never a fold over the schema's names.
export
record NameTable (0 e : SchemaEnv) where
  constructor MkNameTable
  ofLayer : TotalMap String (Decl e KLayer)
  ofRefinement : TotalMap String (Decl e KRefinement)
  ofEnum : TotalMap String (Decl e KEnum)
  ofSum : TotalMap String (Decl e KSum)
  ofRelation : TotalMap String (Decl e KRelation)
  ofConstraint : TotalMap String (Decl e KConstraint)
  ofLockGroup : TotalMap String (Decl e KLockGroup)
  ofFunction : TotalMap String (Decl e KFunction)
  ofClaims : TotalMap String (Decl e KClaims)
  ofQuery : TotalMap String (Decl e KQuery)
  ofUpdate : TotalMap String (Decl e KUpdate)
  ofPrincipal : TotalMap String (Decl e KPrincipal)
  ofLogin : TotalMap String (Decl e KLogin)
  ofEndpoint : TotalMap String (Decl e KEndpoint)
  ofFlow : TotalMap String (Decl e KFlow)
  ofPsqlLogin : TotalMap String (Decl e KPsqlLogin)
  ofWatch : TotalMap String (Decl e KWatch)
  ofPublication : TotalMap String (Decl e KPublication)
  ofSnapshot : TotalMap String (Decl e KSnapshot)

||| The names of one slotted kind: the table's map for it.
slots : NameTable e -> (k : SlotKind) -> TotalMap String (Decl e k)
slots t KLayer = t.ofLayer
slots t KRefinement = t.ofRefinement
slots t KEnum = t.ofEnum
slots t KSum = t.ofSum
slots t KRelation = t.ofRelation
slots t KConstraint = t.ofConstraint
slots t KLockGroup = t.ofLockGroup
slots t KFunction = t.ofFunction
slots t KClaims = t.ofClaims
slots t KQuery = t.ofQuery
slots t KUpdate = t.ofUpdate
slots t KPrincipal = t.ofPrincipal
slots t KLogin = t.ofLogin
slots t KEndpoint = t.ofEndpoint
slots t KFlow = t.ofFlow
slots t KPsqlLogin = t.ofPsqlLogin
slots t KWatch = t.ofWatch
slots t KPublication = t.ofPublication
slots t KSnapshot = t.ofSnapshot

||| The table with `n` naming `d` among its kind's names.
withName : NameTable e -> (k : SlotKind) -> String -> Decl e k -> NameTable e
withName t KLayer n d = { ofLayer $= insertMap n d } t
withName t KRefinement n d = { ofRefinement $= insertMap n d } t
withName t KEnum n d = { ofEnum $= insertMap n d } t
withName t KSum n d = { ofSum $= insertMap n d } t
withName t KRelation n d = { ofRelation $= insertMap n d } t
withName t KConstraint n d = { ofConstraint $= insertMap n d } t
withName t KLockGroup n d = { ofLockGroup $= insertMap n d } t
withName t KFunction n d = { ofFunction $= insertMap n d } t
withName t KClaims n d = { ofClaims $= insertMap n d } t
withName t KQuery n d = { ofQuery $= insertMap n d } t
withName t KUpdate n d = { ofUpdate $= insertMap n d } t
withName t KPrincipal n d = { ofPrincipal $= insertMap n d } t
withName t KLogin n d = { ofLogin $= insertMap n d } t
withName t KEndpoint n d = { ofEndpoint $= insertMap n d } t
withName t KFlow n d = { ofFlow $= insertMap n d } t
withName t KPsqlLogin n d = { ofPsqlLogin $= insertMap n d } t
withName t KWatch n d = { ofWatch $= insertMap n d } t
withName t KPublication n d = { ofPublication $= insertMap n d } t
withName t KSnapshot n d = { ofSnapshot $= insertMap n d } t

||| The table of no name.
noNames : NameTable e
noNames = MkNameTable emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap

||| The name table of an env, from the check's index of (declaration kind, name, slot number): one pass over the index,
||| each entry put in its kind's map; an entry past its kind's count names no declaration of the env and is dropped (the
||| check's own index built both), a policy has no slot.
export
nameTableOf : (e : SchemaEnv) -> List ((DeclKind, String), Nat) -> NameTable e
nameTableOf e entries = foldl add noNames entries
  where
    add : NameTable e -> ((DeclKind, String), Nat) -> NameTable e
    add t ((dk, n), i) = case slotOf dk of
      Slotted k => case natToFin i (countOf (rosterOf e).counts k) of
        Just f => withName t k n (MkDecl (MkSlot f))
        Nothing => t
      Unslotted => t

||| A declaration of a kind by its name, or Missing where the env declares none.
export
lookupName : NameTable e -> (k : SlotKind) -> String -> Lookup (Decl e k)
lookupName t k n = lookupMap n (slots t k)

||| A declaration of a kind by its name, refused at the name's place `p` as an unknown declaration where the env declares
||| none.
export
resolve : NameTable e -> (k : SlotKind) -> TermAt x -> String -> Outcome (Decl e k)
resolve t k p n = case lookupName t k n of
  Found d => Done d
  Missing => Refused (MkNonEmpty (refuseTerm p (UnknownDeclaration (slotDeclKind k) n NoNearest)) [])
