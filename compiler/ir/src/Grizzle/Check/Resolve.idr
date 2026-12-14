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

%default total

||| Each slotted kind's names, each to its declaration of the env `e`.
export
record NameTable (0 e : SchemaEnv) where
  constructor MkNameTable
  slots : (k : SlotKind) -> TotalMap String (Decl e k)

||| The declarations of one kind among (declaration kind, name, slot number) entries, each slot bounded by the kind's
||| count (an entry past it names no declaration of the env and is dropped: the check's own index built both).
kindSlots : (e : SchemaEnv) -> (k : SlotKind) -> List ((DeclKind, String), Nat) -> TotalMap String (Decl e k)
kindSlots e k entries = foldl add emptyMap entries
  where
    add : TotalMap String (Decl e k) -> ((DeclKind, String), Nat) -> TotalMap String (Decl e k)
    add m ((dk, n), i) =
      if dk == slotDeclKind k
        then case natToFin i (countOf (rosterOf e).counts k) of
          Just f => insertMap n (MkDecl (MkSlot f)) m
          Nothing => m
        else m

||| The name table of an env, from the check's index of (declaration kind, name) to slot number.
export
nameTableOf : (e : SchemaEnv) -> List ((DeclKind, String), Nat) -> NameTable e
nameTableOf e entries = MkNameTable (\k => kindSlots e k entries)

||| A declaration of a kind by its name, or Missing where the env declares none.
export
lookupName : NameTable e -> (k : SlotKind) -> String -> Lookup (Decl e k)
lookupName t k n = lookupMap n (t.slots k)

||| A declaration of a kind by its name, refused at `p` as an unknown declaration where the env declares none.
export
resolve : NameTable e -> (k : SlotKind) -> JsonPath -> String -> Outcome (Decl e k)
resolve t k p n = case lookupName t k n of
  Found d => Done d
  Missing => Refused (MkNonEmpty (refuseAt p (UnknownDeclaration (slotDeclKind k) n NoNearest)) [])
