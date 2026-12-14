||| An inclusion dependency's target: the key its target attributes are, or hold, if any. Owner N-KEYS.
|||
||| Contract with Check.Schema: for an inclusion dependency between two plain sides of insert-only base relations,
||| `inclusionTarget` decides its target from every admitted declared key. A target that is a key (the primary key, or
||| an admitted declared key holding everywhere) or a superkey of one is enforced Immediate, a native FOREIGN KEY; an
||| unkeyed target is checked AtCommit by probing an index that leads with its attributes, or refused as
||| InclusionDependencyUnindexed when none can exist. `uniqueSetsOf` is every UNIQUE constraint a relation needs.
|||
||| PostgreSQL references only a set of columns some unique constraint holds exactly (42830), in any order. A target
||| exactly a key's columns references that key's constraint. A target holding a key's columns and more (a superkey, as
||| a child carrying a parent's kind beside its key references) is unique wherever the key is, so it is referenced by a
||| UNIQUE constraint on exactly the target's columns: a real index, one btree insert more per write of the parent,
||| PostgreSQL's price for checking the reference at each statement.
module Grizzle.Check.Schema.Inclusion

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.KeySize
import Grizzle.Check.Schema.Keys

%default total

||| What an inclusion's target attributes are in their relation: exactly its primary key's or a declared key's (in any
||| order); the attributes of one of them and more (`key`: the first such, the primary key's relation path or the
||| declared key's constraint); or no key's.
public export
data InclusionTarget : Type where
  TargetPrimaryKey : InclusionTarget
  TargetDeclaredKey : (key : DeclPath) -> InclusionTarget
  TargetSuperkey : (key : DeclPath) -> InclusionTarget
  TargetUnkeyed : InclusionTarget

-- Whether no attribute repeats (a reference naming a parent attribute twice is no constraint PostgreSQL can state).
noRepeats : List String -> Bool
noRepeats [] = True
noRepeats (x :: xs) = andB (not (elem x xs)) (noRepeats xs)

-- Whether every name of the first is one of the second.
inside : List String -> List String -> Bool
inside a b = all (\x => elem x b) a

||| The target of the side `to`, given every admitted declared key. A superkey is a target only where its UNIQUE can be
||| built: at most 32 columns (54011 past them) whose btree entry fits (KeySize.probeIndexFits); else it is unkeyed.
export
inclusionTarget : (refinements : List RefinementDesc) -> (declared : List DeclaredKey) -> (to : ResolvedSide) -> InclusionTarget
inclusionTarget rs declared to =
  let names = map (.attribute) (neToList to.columns)
      pk = map (.text) (neToList to.desc.key)
      ownKeys = concatMap (\k => if k.side.relation == to.relation
                                   then (case everywhereKey k of
                                           Found _ => [(k.path, map (.attribute) (neToList k.side.columns))]
                                           Missing => [])
                                   else []) declared
      keys = (MkDeclPath DeclRelation to.relation, pk) :: ownKeys
      exact = \ks => andB (length ks == length names) (inside names ks)
  in if not (andB (plainSide to) (noRepeats names)) then TargetUnkeyed
     else if exact pk then TargetPrimaryKey
     else case findFirst (\(_, ks) => exact ks) ownKeys of
       Found (p, _) => TargetDeclaredKey p
       Missing => case findFirst (\(_, ks) => inside ks names) keys of
         Found (p, _) => if andB (cast (length names) <= pgIndexMaxKeys) (probeIndexFits rs (map (.type) (neToList to.columns)))
                           then TargetSuperkey p else TargetUnkeyed
         Missing => TargetUnkeyed

||| Why a UNIQUE constraint exists: an unconditional declared key that needs its own index (Keys.indexedKeys), or a
||| native FOREIGN KEY referencing exactly its columns. An implied declared key a FOREIGN KEY references is no source of
||| the UNIQUE built for that reference: a duplicate of its columns is a duplicate of its implying key's, whose index was
||| created first and is the one PostgreSQL reports, so the error channel names the implying key's constraint.
public export
data UniqueSource : Type where
  DeclaredUnique : (key : DeclPath) -> UniqueSource
  ReferencedUnique : (inclusion : DeclPath) -> UniqueSource

||| A UNIQUE constraint a relation needs beside its primary key: its columns by heading position, in its first source's
||| order (a declared key's own order, else its first reference's target order), and every source, declared keys first.
||| Two sources of one column set are one constraint.
public export
record UniqueSet where
  constructor MkUniqueSet
  uniqueRelation : QualName
  uniqueColumns : NonEmpty Bits32
  uniqueSources : NonEmpty UniqueSource

||| A relation's UNIQUE constraints beside its primary key: each declared key Keys.indexedKeys keeps, then each target a
||| native FOREIGN KEY references (`references`: each such inclusion onto the relation, with its target positions in
||| its pairs' order), merged by column set, none on the primary key's set (its own constraint).
export
uniqueSetsOf : (primary : ResolvedKey) -> (declared : List ResolvedKey) -> (references : List (DeclPath, NonEmpty Bits32))
            -> List UniqueSet
uniqueSetsOf pk declared references =
  let indexed = neToList (indexedKeys (MkNonEmpty pk.keyColumns (map (.keyColumns) declared)))
      ownIndexed = filter (\k => any (\c => sameColumns c k.keyColumns) indexed) declared
      fromKeys = map (\k => (k.keyColumns, DeclaredUnique k.keyPath)) ownIndexed
      fromRefs = map (\(p, cs) => (cs, ReferencedUnique p)) references
  in foldl add [] (filter (\(cs, _) => not (sameColumns cs pk.keyColumns)) (fromKeys ++ fromRefs))
  where
    -- the first occurrence of each column set, with every source of that set in order
    add : List UniqueSet -> (NonEmpty Bits32, UniqueSource) -> List UniqueSet
    add [] (cs, s) = [MkUniqueSet pk.keyRelation cs (MkNonEmpty s [])]
    add (u :: us) (cs, s) =
      if sameColumns u.uniqueColumns cs
        then { uniqueSources := MkNonEmpty u.uniqueSources.neHead (u.uniqueSources.neTail ++ [s]) } u :: us
        else u :: add us (cs, s)
