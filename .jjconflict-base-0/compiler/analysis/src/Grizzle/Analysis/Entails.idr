||| The constraint kernel: per (write program, integrity constraint), `Checked` or `Proved`.
|||
||| A constraint is `Proved` for a write when the write cannot violate it, by one of three proofs (`Implied`, minted
||| only here):
|||
|||   - `BySmallerKey`: a key whose columns strictly contain another enforced key of its relation. Never the primary
|||     key, and never a key an inclusion dependency references (PostgreSQL needs a unique index on exactly a foreign
|||     key's referenced columns).
|||   - `ByInclusions`: an inclusion dependency implied (Cover's `implies`) at its own boundary by declarations due
|||     there: a statement-time one by immediate ones alone. Only a dependency whose delete action restricts: a cascade
|||     is an effect, not only a check.
|||   - `Untouched`: the write's complete effects reach none of what the constraint reads (AHV ch. 15). An inclusion
|||     `R[X] ⊆ S[Y]` is reached by inserts into R, deletes from S, and updates of X or Y; a key or tuple constraint by
|||     inserts into its relation and updates of its columns; a denial constraint by inserts into (deletes from) the
|||     relations its violation query reads positively (negated), and updates of the columns it reads.
|||
||| The first two do not depend on the write: `eliminate` decides them once, in the constraints' order, each from the
||| constraints not yet eliminated, and `checkEliminations` re-checks the result independently: each implication path
||| replays against premises that stay enforced or are eliminated strictly later. That order is the acyclic dependency
||| proof: two constraints that imply each other never both go unchecked. `Untouched` needs no premise.
|||
||| A write's effects (`effectsOf`) are derived, never declared: every change's site (a put both inserts and updates
||| its set columns), the deletes its cascades set off, and every derived relation a changed relation feeds (inserted,
||| deleted and updated on every column). Nothing here drops a constraint object: a `Proved` plan only tells a write
||| function that a check of its own would be redundant.
module Grizzle.Analysis.Entails

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Analysis.Cover
import Grizzle.Check.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Env
import Grizzle.Logical.Tuple
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Schema.Env
import Grizzle.Logical.Tuple
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Schema.Env
import Grizzle.Logical.Tuple
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Schema.Env
import Grizzle.Logical.Tuple
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Constraints

||| How a denial constraint's violation query reads one relation: positively (more rows can only add violations), negated
||| (fewer rows can only add violations), or under a non-monotone operator such as an aggregate (either can).
public export
data ReadMode : Type where
  MonotoneRead : ReadMode
  AntitoneRead : ReadMode
  NonMonotoneRead : ReadMode

||| One relation a denial constraint's violation query reads: its mode and the columns it reads.
public export
record DenialRead where
  constructor MkDenialRead
  readRel : QualName
  readMode : ReadMode
  readCols : List Bits32

||| What a constraint states: a key, an inclusion dependency, a tuple constraint over some columns of one relation, or a
||| denial constraint by the atoms of its violation query (relation, polarity, columns read).
public export
data ConstraintBody : Type where
  KeyConstraint : QualName -> NonEmpty Bits32 -> ConstraintBody
  InclusionConstraint : Inclusion -> ConstraintBody
  TupleConstraint : QualName -> List Bits32 -> ConstraintBody
  DenialConstraint : List DenialRead -> ConstraintBody

public export
record DeclaredConstraint where
  constructor MkDeclaredConstraint
  constraintPath : DeclPath
  body : ConstraintBody

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ice : String -> Outcome a
ice what = Internal (MkIce ("Analysis.Entails: " ++ what))
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InAnalysisEntails f)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InAnalysisEntails f)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InAnalysisEntails f)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ice : Fault -> Outcome a
ice f = Internal (MkIce InAnalysisEntails f)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

allColumns : Dependencies -> QualName -> Outcome (List Bits32)
allColumns deps q = case lookupMap q deps.relations of
  Found rd => Done (upFrom 0 rd.columnNames)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Missing => ice (q.name ++ " is no relation of the dependencies")
=======
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    upFrom : Bits32 -> List String -> List Bits32
    upFrom _ [] = []
    upFrom i (_ :: rest) = i :: upFrom (i + 1) rest

positionsOf : Dependencies -> QualName -> List String -> Outcome (List Bits32)
positionsOf deps q names = case lookupMap q deps.relations of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Missing => ice (q.name ++ " is no relation of the dependencies")
  Found rd => gatherAll (\n => case position 0 rd.columnNames n of
                                 Found p => Done p
                                 Missing => ice (q.name ++ "." ++ n ++ " is no column")) names
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
  Found rd => gatherAll (\n => case position 0 rd.columnNames n of
                                 Found p => Done p
                                 Missing => ice (Missed (LookupMember MColumn (SubjectRelation q)))) names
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
  where
    position : Bits32 -> List String -> String -> Lookup Bits32
    position _ [] _ = Missing
    position i (m :: ms) n = if m == n then Found i else position (i + 1) ms n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The constraints a checked schema declares, each relation's in its listing order: its keys (the primary key first),
||| its outgoing inclusion dependencies (as the dependencies resolved them, by path), and its dense sequences and tuple
||| constraints over all its columns (the widest reach, so never under-reached).
export
declaredConstraints : CheckedSchema -> Dependencies -> Outcome (List DeclaredConstraint)
declaredConstraints c deps = mapOutcome concat (gatherAll ofRelation (mapKeys deps.relations))
  where
    ofRelation : QualName -> Outcome (List DeclaredConstraint)
    ofRelation q = mapOutcome concat (gatherAll one (relationConstraints c q))
      where
        one : SchemaConstraint -> Outcome (List DeclaredConstraint)
        one (KeyOf path cols) = andThen (positionsOf deps q cols) (\ps => case neFromList ps of
          HasElements k => Done [MkDeclaredConstraint path (KeyConstraint q k)]
          EmptyList => ice ("a key of " ++ q.name ++ " of no column"))
        one (InclusionOut path _ _) = case findFirst (\d => d.incPath == path) deps.inclusions of
          Found d => Done [MkDeclaredConstraint path (InclusionConstraint d)]
          Missing => ice ("an inclusion dependency of " ++ q.name ++ " the dependencies do not hold")
        one (InclusionIn _ _ _ _) = Done []
        one (DenseSequenceOf path _) = mapOutcome (\cs => [MkDeclaredConstraint path (DenialConstraint [MkDenialRead q NonMonotoneRead cs])]) (allColumns deps q)
        one (TupleOf path) = mapOutcome (\cs => [MkDeclaredConstraint path (TupleConstraint q cs)]) (allColumns deps q)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The constraints a checked schema declares, read from its catalogue, each relation's in its listing order: its keys
||| (the primary key first, at the relation's path, then each declared key at its constraint's), its outgoing native
||| inclusion dependencies (as the dependencies resolved them, by path), and its tuple constraints over all its columns
||| (the widest reach, so never under-reached).
export
declaredConstraints : CheckedSchema -> Dependencies -> List DeclaredConstraint
declaredConstraints c deps = concatMap ofRelation (declarations (envOf c) KRelation)
  where
    pos : Column c r -> Bits32
    pos col = cast (columnPos col)

    declaredKeys : (r : Decl (envOf c) KRelation) -> List (DeclPath, NonEmpty Bits32)
    declaredKeys r = concatMap one (declarations (envOf c) KConstraint)
      where
        one : Decl (envOf c) KConstraint -> List (DeclPath, NonEmpty Bits32)
        one d = case constraintRole c d of
          KeyOf r' k => case decEqDecl r' r of
            Yes Refl => [(declPath (envOf c) d, neMap pos (keyColumns k))]
            No _ => []
          ProbedKeyOf r' k => case decEqDecl r' r of
            Yes Refl => [(declPath (envOf c) d, neMap pos (keyColumns k))]
            No _ => []
          _ => []

    ofRelation : Decl (envOf c) KRelation -> List DeclaredConstraint
    ofRelation r =
      let q = declName (envOf c) r
          cs = map pos (neToList (columns c r))
          primary = MkDeclaredConstraint (declPath (envOf c) r) (KeyConstraint q (neMap pos (primaryKey c r)))
          keyCs = map (\(path, cols) => MkDeclaredConstraint path (KeyConstraint q cols)) (declaredKeys r)
          incCs = map (\d => MkDeclaredConstraint d.incPath (InclusionConstraint d)) (filter (\d => d.incDep.from == q) deps.inclusions) in
      primary :: keyCs ++ incCs ++ map (\(d, _) => MkDeclaredConstraint (declPath (envOf c) d) (TupleConstraint q cs)) (tupleConstraints c r)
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

-- ---------------------------------------------------------------------------------------------------------------
-- Effects

||| What a write does to one relation.
public export
data Effect : Type where
  Inserts : QualName -> Effect
  Deletes : QualName -> Effect
  Updates : QualName -> (cols : List Bits32) -> Effect

||| A write program's complete effects: built only by `effectsOf`.
export
record WriteEffects where
  constructor MkWriteEffects
  writePath : DeclPath
  effects : List Effect

export
effectsPath : WriteEffects -> DeclPath
effectsPath = writePath

export
effectList : WriteEffects -> List Effect
effectList = effects

||| Each derived relation and the relations its definition reads.
public export
Derivations : Type
Derivations = List (QualName, List QualName)

export
derivationsOf : LogicalSet -> Derivations
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
derivationsOf s = map (\r => (relName r, readsOf (relDefinition r))) (derivedRelations s)
  where
    readsOf : Definition h -> List QualName
    readsOf (Intensional q) = relationsRead q
    readsOf (Extensional _) = []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
derivationsOf s = map (\r => (relationName r, readsOf (relDefinition r))) (derivedRelations s)
  where
    readsOf : Definition h -> List QualName
    readsOf (Intensional q) = relationsRead q
    readsOf (Extensional _ _) = []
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

effectRel : Effect -> QualName
effectRel (Inserts q) = q
effectRel (Deletes q) = q
effectRel (Updates q _) = q

relSet : List QualName -> TotalMap QualName ()
relSet qs = mapFromList (map (\q => (q, ())) qs)

||| The relations a cascade deletes once `start` loses rows: every child of a deleted relation whose inclusion cascades,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| transitively. Each relation enters once, so the inclusions' count of rounds suffices.
cascades : List Inclusion -> List QualName -> List QualName
cascades incs start = mapKeys (go (S (length incs)) start (relSet start))
  where
    go : Nat -> List QualName -> TotalMap QualName () -> TotalMap QualName ()
    go Z _ seen = seen
    go _ [] seen = seen
    go (S k) (r :: rest) seen =
      let children = map (\d => d.incDep.from)
                         (filter (\d => d.incDep.to == r && isCascade d.incAction) incs)
          new = filter (\q => not (memberMap q seen)) children
       in go k (rest ++ new) (foldl (\m, q => insertMap q () m) seen new)
      where
        isCascade : InclusionAction -> Bool
        isCascade CascadeChildren = True
        isCascade RestrictChildren = False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| transitively. A round fires every pending cascading inclusion whose parent is deleted, deleting its child, and drops
||| it from the pending ones; a round that fires none is the fixpoint. Every round before it fires at least one, so the
||| cascading inclusions' count of rounds reaches it whatever `start` holds.
cascades : List Inclusion -> List QualName -> List QualName
cascades incs start = mapKeys (rounds (length cascading) cascading (relSet start))
  where
    cascading : List Inclusion
    cascading = filter (\d => case d.incAction of { CascadeChildren => True; RestrictChildren => False }) incs

    rounds : Nat -> List Inclusion -> TotalMap QualName () -> TotalMap QualName ()
    rounds Z _ deleted = deleted
    rounds (S k) pending deleted = case partition (\d => memberMap d.incDep.to deleted) pending of
      ([], _) => deleted
      (fired, rest) => rounds k rest (foldl (\m, d => insertMap d.incDep.from () m) deleted fired)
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

||| The derived relations a change to `changed` reaches, transitively.
derivedReached : Derivations -> List QualName -> List QualName
derivedReached ds changed = go (S (length ds)) (relSet changed) []
  where
    go : Nat -> TotalMap QualName () -> List QualName -> List QualName
    go Z _ acc = acc
    go (S k) seen acc =
      let new = filter (\(d, rs) => not (memberMap d seen) && any (\r => memberMap r seen) rs) ds in
      case new of
        [] => acc
        _ => go k (foldl (\m, (d, _) => insertMap d () m) seen new) (acc ++ map fst new)

||| A write's complete effects: each site's own, the deletes its cascades set off, and every derived relation a changed
||| relation feeds, which may gain, lose and change rows on every column. A column or relation the dependencies do
||| not hold is an internal error, never an effect dropped.
export
effectsOf : Dependencies -> Derivations -> DeclPath -> List WriteSite -> Outcome WriteEffects
effectsOf deps ds w sites =
  andThen (mapOutcome concat (gatherAll siteEffects sites)) (\own =>
    let deleted = cascades deps.inclusions (concatMap deletedRel own)
        cascaded = map Deletes (filter (\q => not (elem q (concatMap deletedRel own))) deleted)
        changed = map effectRel own ++ deleted
     in andThen (mapOutcome concat (gatherAll derivedEffects (derivedReached ds changed))) (\derived =>
          Done (MkWriteEffects w (own ++ cascaded ++ derived))))
  where
    deletedRel : Effect -> List QualName
    deletedRel (Deletes q) = [q]
    deletedRel _ = []

    siteEffects : WriteSite -> Outcome (List Effect)
    siteEffects (InsertSite q) = Done [Inserts q]
    siteEffects (InsertOrSelectSite q _) = Done [Inserts q]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    siteEffects (PutSite q _ set) = mapOutcome (\cs => [Inserts q, Updates q cs]) (positionsOf deps q set)
    siteEffects (UpdateSite q set _) = mapOutcome (\cs => [Updates q cs]) (positionsOf deps q set)
=======
    siteEffects (PutSite q _ set) = mapOutcome (\cs => [Inserts q, Updates q cs]) (positionsOf deps q (map attrNameText set))
    siteEffects (UpdateSite q set _) = mapOutcome (\cs => [Updates q cs]) (positionsOf deps q (map attrNameText set))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    siteEffects (PutSite q _ set) = mapOutcome (\cs => [Inserts q, Updates q cs]) (positionsOf deps q (map attrNameText set))
    siteEffects (UpdateSite q set _) = mapOutcome (\cs => [Updates q cs]) (positionsOf deps q (map attrNameText set))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    siteEffects (PutSite q _ set) = mapOutcome (\cs => [Inserts q, Updates q cs]) (positionsOf deps q (map attrNameText set))
    siteEffects (UpdateSite q set _) = mapOutcome (\cs => [Updates q cs]) (positionsOf deps q (map attrNameText set))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    siteEffects (PutSite q _ set) = mapOutcome (\cs => [Inserts q, Updates q cs]) (positionsOf deps q (map attrNameText set))
    siteEffects (UpdateSite q set _) = mapOutcome (\cs => [Updates q cs]) (positionsOf deps q (map attrNameText set))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    siteEffects (DeleteSite q _) = Done [Deletes q]

    derivedEffects : QualName -> Outcome (List Effect)
    derivedEffects d = mapOutcome (\cs => [Inserts d, Deletes d, Updates d cs]) (allColumns deps d)

-- ---------------------------------------------------------------------------------------------------------------
-- Reach

meets : List Bits32 -> List Bits32 -> Bool
meets xs ys = any (\x => elem x ys) xs

||| Whether one effect reaches a constraint.
export
reaches : ConstraintBody -> Effect -> Bool
reaches (KeyConstraint rel _) (Inserts r) = r == rel
reaches (KeyConstraint rel k) (Updates r cs) = r == rel && meets cs (neToList k)
reaches (KeyConstraint _ _) (Deletes _) = False
reaches (InclusionConstraint i) (Inserts r) = r == i.incDep.from
reaches (InclusionConstraint i) (Deletes r) = r == i.incDep.to
reaches (InclusionConstraint i) (Updates r cs) =
  (r == i.incDep.from && meets cs (fromCols i.incDep))
  || (r == i.incDep.to && meets cs (toCols i.incDep))
reaches (TupleConstraint rel _) (Inserts r) = r == rel
reaches (TupleConstraint rel cols) (Updates r cs) = r == rel && meets cs cols
reaches (TupleConstraint _ _) (Deletes _) = False
reaches (DenialConstraint reads) e = any (readReached e) reads
  where
    readReached : Effect -> DenialRead -> Bool
    readReached (Inserts r) (MkDenialRead rel MonotoneRead _) = r == rel
    readReached (Inserts r) (MkDenialRead rel NonMonotoneRead _) = r == rel
    readReached (Inserts _) (MkDenialRead _ AntitoneRead _) = False
    readReached (Deletes r) (MkDenialRead rel AntitoneRead _) = r == rel
    readReached (Deletes r) (MkDenialRead rel NonMonotoneRead _) = r == rel
    readReached (Deletes _) (MkDenialRead _ MonotoneRead _) = False
    readReached (Updates r cs) (MkDenialRead rel _ cols) = r == rel && meets cs cols

-- ---------------------------------------------------------------------------------------------------------------
-- Eliminations: implication independent of the write

||| Why a constraint needs no check in any write.
public export
data Elimination : Type where
  ||| The key `constraint` strictly contains the enforced key `smaller` of its relation.
  BySmallerKey : (constraint : DeclPath) -> (smaller : DeclPath) -> (key : NonEmpty Bits32) -> Elimination
  ||| The inclusion dependency `constraint` follows at its own boundary along `path`.
  ByImplication : (constraint : DeclPath) -> (b : Boundary) -> (path : List (Hop b)) -> Elimination

eliminated : Elimination -> DeclPath
eliminated (BySmallerKey c _ _) = c
eliminated (ByImplication c _ _) = c

strictSubset : List Bits32 -> List Bits32 -> Bool
strictSubset xs ys = all (\x => elem x ys) xs && any (\y => not (elem y xs)) ys

isPrimaryKey : DeclPath -> Bool
isPrimaryKey (MkDeclPath DeclRelation _) = True
isPrimaryKey _ = False

||| Whether some inclusion dependency references exactly these columns of `rel` (in any order).
referenced : List Inclusion -> QualName -> List Bits32 -> Bool
referenced incs rel k =
  any (\d => d.incDep.to == rel && sameSet (toCols d.incDep) k) incs
  where
    sameSet : List Bits32 -> List Bits32 -> Bool
    sameSet a b = all (\x => elem x b) a && all (\x => elem x a) b

restricts : InclusionAction -> Bool
restricts RestrictChildren = True
restricts CascadeChildren = False

||| Decides the eliminations in the constraints' order. Keys: one strictly containing a key that is never eliminated
||| itself (a minimal one: strict inclusion is well founded). Inclusions: each implied by the inclusions still live
||| without it, at its own boundary; once eliminated it leaves the live set, so a later one never rests on it.
export
eliminate : Dependencies -> List DeclaredConstraint -> Outcome (List Elimination)
eliminate deps cs = go (premisesFor StatementEnd incs) (premisesFor TransactionEnd incs) cs []
  where
    incs : List Inclusion
    incs = concatMap (\c => case c.body of { InclusionConstraint d => [d]; _ => [] }) cs

    keysOf : QualName -> List (DeclPath, NonEmpty Bits32)
    keysOf rel = concatMap (\c => case c.body of
                                     KeyConstraint r k => if r == rel then [(c.constraintPath, k)] else []
                                     _ => []) cs

    -- a key no other key of its relation sits strictly inside: never eliminated
    minimal : QualName -> NonEmpty Bits32 -> Bool
    minimal rel k = not (any (\(_, k') => strictSubset (neToList k') (neToList k)) (keysOf rel))

    keyElimination : DeclPath -> QualName -> NonEmpty Bits32 -> List Elimination
    keyElimination path rel k =
      if isPrimaryKey path || referenced deps.inclusions rel (neToList k) then []
        else case findFirst (\(_, k') => minimal rel k' && strictSubset (neToList k') (neToList k)) (keysOf rel) of
               Found (p', k') => [BySmallerKey path p' k']
               Missing => []

    go : Premises StatementEnd -> Premises TransactionEnd -> List DeclaredConstraint -> List Elimination
      -> Outcome (List Elimination)
    go _ _ [] acc = Done (reverse acc)
    go st tx (c :: rest) acc = case c.body of
      KeyConstraint rel k => go st tx rest (keyElimination c.constraintPath rel k ++ acc)
      InclusionConstraint d =>
        if not (restricts d.incAction) then go st tx rest acc else
          let st' = dropPremise d.incPath st
              tx' = dropPremise d.incPath tx
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
           in case d.incEnforcement of
                Immediate => case implies st' d.incDep of
                  Proved prf => go st' tx' rest (ByImplication c.constraintPath StatementEnd (implicationPath prf) :: acc)
                  NotProved => go st tx rest acc
                  Malformed why => ice why
                AtCommit => case implies tx' d.incDep of
                  Proved prf => go st' tx' rest (ByImplication c.constraintPath TransactionEnd (implicationPath prf) :: acc)
                  NotProved => go st tx rest acc
                  Malformed why => ice why
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           in case d.incBoundary of
                StatementEnd => case implies st' d.incDep of
                  Proved prf => go st' tx' rest (ByImplication c.constraintPath StatementEnd (implicationPath prf) :: acc)
                  NotProved => go st tx rest acc
                  Malformed i => Internal i
                TransactionEnd => case implies tx' d.incDep of
                  Proved prf => go st' tx' rest (ByImplication c.constraintPath TransactionEnd (implicationPath prf) :: acc)
                  NotProved => go st tx rest acc
                  Malformed i => Internal i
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
      _ => go st tx rest acc

||| The eliminations, checked: built only by `checkEliminations`.
export
record CheckedEliminations where
  constructor MkCheckedEliminations
  checkedPaths : List DeclPath

||| The independent check of an elimination order. Each constraint is eliminated at most once and is a declared one;
||| a key names a declared key of its relation, strictly inside it, that stays enforced, and is neither the primary key
||| nor referenced; an inclusion restricts, and its path replays (Cover's `replayPath`) at its own boundary against the
||| inclusions that stay enforced or are eliminated strictly after it, never itself. Walked from the last elimination
||| back, so each live set is the one after it plus what it eliminates: one map, grown once per elimination.
||| The inclusions an elimination may rest on, at each boundary: those enforced, and those eliminated after it.
record Live where
  constructor MkLive
  atStatement : PremiseLive StatementEnd
  atCommit : PremiseLive TransactionEnd

export
checkEliminations : List DeclaredConstraint -> List Elimination -> Outcome CheckedEliminations
checkEliminations cs es =
  let gone = map eliminated es
      goneSet = mapFromList (map (\p => (p, ())) gone)
      allIncs = concatMap (\c => case c.body of { InclusionConstraint d => [d]; _ => [] }) cs
      enforced = filter (\d => not (memberMap d.incPath goneSet)) allIncs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
   in if mapSize goneSet /= length gone then ice "a constraint eliminated twice"
=======
   in if mapSize goneSet /= length gone then ice (TwoWhereOne TwiceElimination WholeInstallation)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
   in if mapSize goneSet /= length gone then ice (TwoWhereOne TwiceElimination WholeInstallation)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
   in if mapSize goneSet /= length gone then ice (TwoWhereOne TwiceElimination WholeInstallation)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
   in if mapSize goneSet /= length gone then ice (TwoWhereOne TwiceElimination WholeInstallation)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        else mapOutcome (\_ => MkCheckedEliminations gone)
               (back allIncs goneSet (MkLive (liveAt StatementEnd enforced) (liveAt TransactionEnd enforced)) (reverse es))
  where
    admit : Inclusion -> Live -> Live
    admit d (MkLive st tx) =
      MkLive (case premiseAt StatementEnd d of { IsPremise p => insertMap d.incPath p st; NotDueAt _ => st })
             (case premiseAt TransactionEnd d of { IsPremise p => insertMap d.incPath p tx; NotDueAt _ => tx })

    declared : DeclPath -> Lookup ConstraintBody
    declared p = mapLookup (.body) (findFirst (\c => c.constraintPath == p) cs)

    replays : Live -> (b : Boundary) -> InclusionDep -> List (Hop b) -> Bool
    replays live StatementEnd goal hops = replayPath live.atStatement goal hops
    replays live TransactionEnd goal hops = replayPath live.atCommit goal hops

    sameBoundary : Boundary -> Boundary -> Bool
    sameBoundary StatementEnd StatementEnd = True
    sameBoundary TransactionEnd TransactionEnd = True
    sameBoundary _ _ = False

    one : List Inclusion -> TotalMap DeclPath () -> Live -> Elimination -> Outcome Live
    one allIncs goneSet live (BySmallerKey path smaller k') =
      case (declared path, declared smaller) of
        (Found (KeyConstraint rel k), Found (KeyConstraint rel' k2)) =>
          if rel == rel' && neToList k2 == neToList k' && strictSubset (neToList k') (neToList k)
             && not (isPrimaryKey path) && not (referenced allIncs rel (neToList k)) && not (memberMap smaller goneSet)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            then Done live else ice "a key elimination the check refuses"
        _ => ice "a key elimination of no declared key"
    one _ _ live (ByImplication path b hops) =
      case declared path of
        Found (InclusionConstraint d) =>
          if restricts d.incAction && not (memberMap d.incPath live.atCommit) && sameBoundary b (boundaryOf d.incEnforcement)
             && replays live b d.incDep hops
            then Done (admit d live) else ice "an inclusion elimination the check refuses"
        _ => ice "an inclusion elimination of no declared inclusion dependency"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            then Done live else ice (Rejected (EliminationRefused MKey) (SubjectDecl path))
        _ => ice (Rejected (EliminationUndeclared MKey) (SubjectDecl path))
    one _ _ live (ByImplication path b hops) =
      case declared path of
        Found (InclusionConstraint d) =>
          if restricts d.incAction && not (memberMap d.incPath live.atCommit) && sameBoundary b d.incBoundary
             && replays live b d.incDep hops
            then Done (admit d live) else ice (Rejected (EliminationRefused MInclusion) (SubjectDecl path))
        _ => ice (Rejected (EliminationUndeclared MInclusion) (SubjectDecl path))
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

    back : List Inclusion -> TotalMap DeclPath () -> Live -> List Elimination -> Outcome ()
    back _ _ _ [] = Done ()
    back allIncs goneSet live (e :: rest) = andThen (one allIncs goneSet live e) (\live' => back allIncs goneSet live' rest)

-- ---------------------------------------------------------------------------------------------------------------
-- Proofs and plans

||| Proof that the write `w` cannot violate the constraint `c`. Minted only here.
export
data Implied : DeclaredConstraint -> (w : DeclPath) -> Type where
  BySmallerKeyProof : Implied c w
  ByInclusionsProof : Implied c w
  Untouched : Implied c w

||| Whether a write must check a constraint: `Checked` (enforced by PostgreSQL's own constraint or a constraint check
||| in the write function), or `Proved` (the write cannot violate it).
public export
data ConstraintPlan : Type where
  Checked : ConstraintPlan
  Proved : {0 c : DeclaredConstraint} -> {0 w : DeclPath} -> (0 ok : Implied c w) -> ConstraintPlan

||| The installation's decisions, one for every (write, constraint) pair.
public export
record ConstraintPlans where
  constructor MkConstraintPlans
  entries : TotalMap (DeclPath, DeclPath) ConstraintPlan

planOne : (c : DeclaredConstraint) -> List Elimination -> (w : WriteEffects) -> ConstraintPlan
planOne c es w = case findFirst (\e => eliminated e == c.constraintPath) es of
  Found (BySmallerKey _ _ _) => Proved {c} {w = w.writePath} BySmallerKeyProof
  Found (ByImplication _ _ _) => Proved {c} {w = w.writePath} ByInclusionsProof
  Missing => if any (reaches c.body) w.effects then Checked else Proved {c} {w = w.writePath} Untouched

||| Decides every (write, constraint) pair: the eliminations, checked, then each write's complete effects.
export
constraintPlans : Dependencies -> List DeclaredConstraint -> List WriteEffects -> Outcome ConstraintPlans
constraintPlans deps cs writes =
  andThen (eliminate deps cs) (\es => andThen (checkEliminations cs es) (\_ =>
    Done (MkConstraintPlans (mapFromList (concatMap (\w => map (\c => ((w.writePath, c.constraintPath), planOne c es w)) cs) writes)))))

||| The pass the pipeline runs on the optimized programs: the schema's dependencies and constraints, and every write
||| program's effects read off its changes.
export
entailConstraints : CheckedSchema -> LogicalSet -> Outcome ConstraintPlans
entailConstraints c logical =
  andThen (dependenciesOf c) (\deps =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  andThen (declaredConstraints c deps) (\cs =>
  andThen (gatherAll (\w => effectsOf deps (derivationsOf logical) (path w) (writeSites w)) (writePrograms logical)) (\ws =>
    constraintPlans deps cs ws)))
=======
  andThen (gatherAll (\w => effectsOf deps (derivationsOf logical) (path w) (writeSites w)) (writePrograms logical)) (\ws =>
    constraintPlans deps (declaredConstraints c deps) ws))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  andThen (gatherAll (\w => effectsOf deps (derivationsOf logical) (path w) (writeSites w)) (writePrograms logical)) (\ws =>
    constraintPlans deps (declaredConstraints c deps) ws))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (gatherAll (\w => effectsOf deps (derivationsOf logical) (path w) (writeSites w)) (writePrograms logical)) (\ws =>
    constraintPlans deps (declaredConstraints c deps) ws))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (gatherAll (\w => effectsOf deps (derivationsOf logical) (path w) (writeSites w)) (writePrograms logical)) (\ws =>
    constraintPlans deps (declaredConstraints c deps) ws))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The decision for one write and one constraint. A pair the plans do not hold is no write program's or no declared
||| constraint's, and nothing was proved for it: `Checked`.
export
constraintPlanOf : ConstraintPlans -> (write : DeclPath) -> (constraint : DeclPath) -> ConstraintPlan
constraintPlanOf plans w c = case lookupMap (w, c) plans.entries of
  Found p => p
  Missing => Checked

||| Whether a decision emits a check.
export
isChecked : ConstraintPlan -> Bool
isChecked Checked = True
isChecked (Proved _) = False
