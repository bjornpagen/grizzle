||| Inclusion implication, indexed by the boundary it is asked at.
|||
||| `implies (premisesFor b decls) goal` answers whether the inclusion dependency `goal` holds at boundary `b` (the end of every
||| statement, or the end of the transaction) in every state where the declarations due at `b` hold: an
||| `Immediate` one is due at both boundaries, one enforced `AtCommit` only at the transaction's end. A `Premise b`
||| carries that proof (`Due`), so a path for a statement-time goal cannot hold a deferred declaration: the type has
||| no value for it.
|||
||| The search runs backwards. A declaration's target positions are distinct (a referenced key, checked by
||| `mkInclusion`), so pulling the goal's whole target sequence back through one incoming declaration has one
||| preimage or none, every repeated source position kept; the forward direction would carry a repeated source to
||| every image, k^k sequences at width k. The incoming declarations due at `b` are indexed once, before the search,
||| and passed to it; states are keyed by (qualified relation, ordered column sequence) and enqueued once. Each
||| declaration composes projection, permutation and repetition of columns and transitivity (Casanova, Fagin and
||| Papadimitriou 1984: complete for inclusion dependencies whose sides have distinct columns; with a repeated column
||| on a goal's side or a declaration's source, sound, and completeness is not claimed).
|||
||| Cost: the index is O(P log n) for declarations of total width P; a question pops each of its S states once, scans
||| the premises into its relation (a pullback stops at the first column no target holds) and files each new state
||| in a map keyed by (relation, k columns): O(S log R + E k log S) for E pullbacks tried, and the replay O(L (W log W))
||| for a path of L hops of width W. The bound counts states, never declarations alone: a relation many declarations
||| enter is scanned whole at each of its states.
|||
||| A path the search returns is replayed forward by `replayPath`, a separate small checker, against the live
||| declarations; only a replayed path becomes an `Implication`. `NotProved` means not proved, never false.
module Grizzle.Analysis.Cover

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Env
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Schema.Env
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Schema.Env
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Schema.Env
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Refusal

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Dependencies

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What one relation declares: its columns' names (in heading order), its keys (the primary key first, so never none),
||| and its columns whose values have no byte bound (a text no btree entry holds).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Where a relation's rows are: a table of this installation, whose seeks its own indexes serve; or another
||| installation's publication, read through a barrier view, whose seeks its publisher's key indexes serve.
public export
data RelStorage = OwnTable | PublishedRows

||| What one relation declares: its columns' names (in heading order), its keys (the primary key first, so never none),
||| its columns whose values have no byte bound (a text no btree entry holds), and where its rows are.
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
public export
record RelDeps where
  constructor MkRelDeps
  columnNames : List String
  relKeys : NonEmpty (NonEmpty Bits32)
  noByteBound : List Bits32
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  storage : RelStorage
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  storage : RelStorage
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  storage : RelStorage
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  storage : RelStorage
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A relation's column count.
export
relArity : RelDeps -> Bits32
relArity rd = cast (length rd.columnNames)

||| A inclusion dependency `from[f1, f2, ..] ⊆ to[t1, t2, ..]`, its column pairs `(f_i, t_i)` in order (one list, so the two
||| sides have one length by construction; a column may repeat on either side).
public export
record InclusionDep where
  constructor MkInclusionDep
  from : QualName
  to : QualName
  pairs : NonEmpty (Bits32, Bits32)

export
fromCols : InclusionDep -> List Bits32
fromCols c = map fst (neToList c.pairs)

export
toCols : InclusionDep -> List Bits32
toCols c = map snd (neToList c.pairs)

export
Eq InclusionDep where
  MkInclusionDep a b ps == MkInclusionDep c d qs = a == c && b == d && neToList ps == neToList qs

||| Whether no target position repeats.
public export
distinctTargets : NonEmpty (Bits32, Bits32) -> Bool
distinctTargets ps = go (map snd (neToList ps)) emptyMap
  where
    go : List Bits32 -> TotalMap Bits32 () -> Bool
    go [] _ = True
    go (t :: ts) seen = if memberMap t seen then False else go ts (insertMap t () seen)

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
||| Where a inclusion dependency must hold: at the end of every statement, or at the end of the transaction.
public export
data Boundary = StatementEnd | TransactionEnd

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
||| A declared inclusion dependency: its constraint's path, its inclusion dependency, when it is enforced and what deleting a
||| referenced row does. Its target positions are distinct (a referenced key is a permutation of distinct columns).
public export
record Inclusion where
  constructor MkInclusion
  incPath : DeclPath
  incDep : InclusionDep
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  incEnforcement : InclusionEnforcement
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The boundary it is enforced at: each statement's end for a native foreign key (the catalogue's Immediate), the
  ||| transaction's end for a commit-time probe (AtCommit); projected once from the catalogue's nativeEnforcement.
  incBoundary : Boundary
  ||| What deleting a referenced row does (the catalogue's nativeAction).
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
  incAction : InclusionAction
  0 targetsDistinct : distinctTargets (pairs incDep) = True

public export
data InclusionCheck = IsInclusion Inclusion | TargetRepeats

||| An inclusion dependency, or the refusal of one whose target positions repeat.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
mkInclusion : DeclPath -> (c : InclusionDep) -> InclusionEnforcement -> InclusionAction -> InclusionCheck
=======
mkInclusion : DeclPath -> (c : InclusionDep) -> Boundary -> InclusionAction -> InclusionCheck
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
mkInclusion : DeclPath -> (c : InclusionDep) -> Boundary -> InclusionAction -> InclusionCheck
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
mkInclusion : DeclPath -> (c : InclusionDep) -> Boundary -> InclusionAction -> InclusionCheck
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
mkInclusion : DeclPath -> (c : InclusionDep) -> Boundary -> InclusionAction -> InclusionCheck
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mkInclusion p c e a with (distinctTargets (pairs c)) proof distinct
  _ | True = IsInclusion (MkInclusion p c e a distinct)
  _ | False = TargetRepeats

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
enforcementTag : InclusionEnforcement -> Nat
enforcementTag Immediate = 0
enforcementTag AtCommit = 1
=======
enforcementTag : Boundary -> Nat
enforcementTag StatementEnd = 0
enforcementTag TransactionEnd = 1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
enforcementTag : Boundary -> Nat
enforcementTag StatementEnd = 0
enforcementTag TransactionEnd = 1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
enforcementTag : Boundary -> Nat
enforcementTag StatementEnd = 0
enforcementTag TransactionEnd = 1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
enforcementTag : Boundary -> Nat
enforcementTag StatementEnd = 0
enforcementTag TransactionEnd = 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

actionTag : InclusionAction -> Nat
actionTag RestrictChildren = 0
actionTag CascadeChildren = 1

export
Eq Inclusion where
  a == b = a.incPath == b.incPath && a.incDep == b.incDep
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
           && enforcementTag a.incEnforcement == enforcementTag b.incEnforcement
=======
           && enforcementTag a.incBoundary == enforcementTag b.incBoundary
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
           && enforcementTag a.incBoundary == enforcementTag b.incBoundary
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
           && enforcementTag a.incBoundary == enforcementTag b.incBoundary
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
           && enforcementTag a.incBoundary == enforcementTag b.incBoundary
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           && actionTag a.incAction == actionTag b.incAction

||| The schema's dependencies: each relation's, and the declared inclusion dependencies.
public export
record Dependencies where
  constructor MkDependencies
  relations : TotalMap QualName RelDeps
  inclusions : List Inclusion

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The dependencies a checked schema declares: each relation's columns, keys (its primary key, then each declared
||| key) and columns of no byte bound, and its inclusion dependencies as Check.Schema resolved them (positions,
||| enforcement and delete action, never looked up again). A
||| computed attribute states no functional dependency: inputs equal under PostgreSQL's `=` need not give equal outputs
||| (numeric 1.0 = 1.00, yet their text differs). Every name a key states resolves (Check.Schema checked it), so one
||| that does not, or a referenced side whose positions repeat, is an internal compiler error, never a dependency
||| quietly dropped.
export
dependenciesOf : CheckedSchema -> Outcome Dependencies
dependenciesOf c =
  let rels = concatMap (\sd => map (\r => MkQualName (MkSchemaName sd.name.text) r.name.text) sd.relations)
                       (neToList (checkedDesc c).schemas)
   in andThen (gatherAll (\q => mapOutcome (\rd => (q, rd)) (relDeps q)) rels) (\entries =>
        mapOutcome (MkDependencies (mapFromList entries)) (gatherAll inclusionOf (resolvedInclusions c)))
  where
    ice : String -> Outcome a
    ice what = Internal (MkIce ("Analysis.Cover.dependenciesOf: " ++ what))

    position : List String -> String -> Lookup Bits32
    position names n = go 0 names
      where
        go : Bits32 -> List String -> Lookup Bits32
        go _ [] = Missing
        go i (m :: ms) = if m == n then Found i else go (i + 1) ms

    positions : QualName -> List String -> List String -> Outcome (NonEmpty Bits32)
    positions q names cols =
      andThen (gatherAll (\n => case position names n of
                                  Found p => Done p
                                  Missing => ice (q.name ++ "." ++ n ++ " is no column")) cols)
              (\ps => case neFromList ps of
                        HasElements k => Done k
                        EmptyList => ice ("a constraint of " ++ q.name ++ " names no column"))

    keysOf : QualName -> List String -> List SchemaConstraint -> Outcome (List (NonEmpty Bits32))
    keysOf q names cs = gatherAll (\cols => positions q names cols) (concatMap keyCols cs)
      where
        keyCols : SchemaConstraint -> List (List String)
        keyCols (KeyOf _ cols) = [cols]
        keyCols _ = []

    -- each column of no byte bound; a column Check.Schema does not know is an internal error
    unbounded : QualName -> List String -> Outcome (List Bits32)
    unbounded q names = mapOutcome concat (gatherAll one (zip (positionsFrom 0 names) names))
      where
        positionsFrom : Bits32 -> List String -> List Bits32
        positionsFrom _ [] = []
        positionsFrom i (_ :: rest) = i :: positionsFrom (i + 1) rest

        one : (Bits32, String) -> Outcome (List Bits32)
        one (i, n) = case textBoundOf c q n of
          Found NoByteBound => Done [i]
          Found _ => Done []
          Missing => ice (q.name ++ "." ++ n ++ " has no type")

    relDeps : QualName -> Outcome RelDeps
    relDeps q =
      let names = columnNamesOf c q in
      andThen (keysOf q names (relationConstraints c q)) (\ks =>
      andThen (unbounded q names) (\texts =>
        case ks of
          [] => ice (q.name ++ " has no primary key")
          (k :: rest) => Done (MkRelDeps names (MkNonEmpty k rest) texts)))

    -- Check.Schema's resolved inclusion, as it is: positions, enforcement and action decided once there
    inclusionOf : ResolvedInclusion -> Outcome Inclusion
    inclusionOf r = case mkInclusion r.path (MkInclusionDep r.child r.parent r.pairs) r.enforcement r.action of
      IsInclusion inc => Done inc
      TargetRepeats => ice ("an inclusion dependency of " ++ r.child.name ++ " references a column twice")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The dependencies a checked schema declares, read from its catalogue: each relation's columns (in heading order,
||| the one position space), keys (its primary key, then each declared key) and columns of no byte bound, and its
||| native inclusion dependencies as the catalogue resolved them (column pairs, enforcement), never looked up again. A
||| computed attribute states no functional dependency: inputs equal under PostgreSQL's `=` need not give equal outputs
||| (numeric 1.0 = 1.00, yet their text differs). A referenced side whose positions repeat is an internal compiler error,
||| never a dependency quietly dropped. Each inclusion's boundary and delete action are the catalogue's, decided once by
||| the check.
export
dependenciesOf : CheckedSchema -> Outcome Dependencies
dependenciesOf c =
  let rels = declarations (envOf c) KRelation in
  mapOutcome (MkDependencies (mapFromList (map (\r => (declName (envOf c) r, relDeps r)) rels)))
    (gatherAll inclusionOf (concatMap natives rels))
  where
    pos : Column c r -> Bits32
    pos col = cast (columnPos col)

    -- Whether a column holds a text: a text type, or a refinement whose base is one. Only a text can lack a byte bound;
    -- a byte string, a digest and every fixed-width type bound themselves.
    isText : ScalarTy (rosterOf (envOf c)) -> Bool
    isText TyText = True
    isText (TyRefinement d) = case refinementBaseTy c (MkDecl d) of { TyText => True; _ => False }
    isText _ = False

    relDeps : Decl (envOf c) KRelation -> RelDeps
    relDeps r =
      let cols = neToList (columns c r) in
      MkRelDeps (map (userNameText . columnName c) cols) (neMap (\k => neMap pos (keyColumns k)) (keys c r))
                (map pos (filter (\col => andB (isText (columnType c col)) (case columnBytes c col of { NoByteBound => True; AtMostBytes _ => False })) cols))
                (case definition c r of { ImportedFrom _ => PublishedRows; _ => OwnTable })

    natives : Decl (envOf c) KRelation -> List (ResolvedInclusion c)
    natives r = concatMap one (inclusionsOut c r)
      where
        one : CheckedInclusion c -> List (ResolvedInclusion c)
        one (NativeInclusion i) = [i]
        one (SetWise _) = []

    boundaryOfEnforcement : Enforcement c p -> Boundary
    boundaryOfEnforcement (Immediate _) = StatementEnd
    boundaryOfEnforcement AtCommit = TransactionEnd

    -- the catalogue's resolved inclusion, as it is: positions, enforcement and action decided once there
    inclusionOf : ResolvedInclusion c -> Outcome Inclusion
    inclusionOf i =
      let dep = MkInclusionDep (declName (envOf c) (nativeChild i)) (declName (envOf c) (nativeParent i))
                  (neMap (\pr => (pos pr.childColumn, pos pr.parentColumn)) (nativePairs i)) in
      case mkInclusion (declPath (envOf c) (nativePath i)) dep (boundaryOfEnforcement (nativeEnforcement i)) (nativeAction i) of
        IsInclusion inc => Done inc
        TargetRepeats => Internal (MkIce InAnalysisCover (TwoWhereOne TwiceColumn (SubjectDecl (declPath (envOf c) (nativePath i)))))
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
-- Boundaries and premises

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Where a inclusion dependency must hold: at the end of every statement, or at the end of the transaction.
public export
data Boundary = StatementEnd | TransactionEnd

||| The boundary a declaration enforced so is checked at.
public export
boundaryOf : InclusionEnforcement -> Boundary
boundaryOf Immediate = StatementEnd
boundaryOf AtCommit = TransactionEnd
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A declaration enforced `e` is a premise at boundary `b`: an immediate one at either boundary, one checked at commit
||| only at the transaction's end (inside a transaction it may be violated).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Due : InclusionEnforcement -> Boundary -> Type where
  DueImmediate : Due Immediate b
  DueAtCommit : Due AtCommit TransactionEnd

export
Uninhabited (Due AtCommit StatementEnd) where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Due : Boundary -> Boundary -> Type where
  DueImmediate : Due StatementEnd b
  DueAtCommit : Due TransactionEnd TransactionEnd

export
Uninhabited (Due TransactionEnd StatementEnd) where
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
  uninhabited DueImmediate impossible
  uninhabited DueAtCommit impossible

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data DueCheck : InclusionEnforcement -> Boundary -> Type where
=======
data DueCheck : Boundary -> Boundary -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data DueCheck : Boundary -> Boundary -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data DueCheck : Boundary -> Boundary -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data DueCheck : Boundary -> Boundary -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  IsDue : Due e b -> DueCheck e b
  NotDue : (Due e b -> Void) -> DueCheck e b

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
dueAt : (e : InclusionEnforcement) -> (b : Boundary) -> DueCheck e b
dueAt Immediate _ = IsDue DueImmediate
dueAt AtCommit TransactionEnd = IsDue DueAtCommit
dueAt AtCommit StatementEnd = NotDue absurd
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
dueAt : (e : Boundary) -> (b : Boundary) -> DueCheck e b
dueAt StatementEnd _ = IsDue DueImmediate
dueAt TransactionEnd TransactionEnd = IsDue DueAtCommit
dueAt TransactionEnd StatementEnd = NotDue absurd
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

||| A declaration due at `b`.
public export
record Premise (b : Boundary) where
  constructor MkPremise
  decl : Inclusion
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  0 due : Due (incEnforcement decl) b
=======
  0 due : Due (incBoundary decl) b
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  0 due : Due (incBoundary decl) b
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  0 due : Due (incBoundary decl) b
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  0 due : Due (incBoundary decl) b
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data PremiseCheck : Boundary -> Type where
  IsPremise : Premise b -> PremiseCheck b
  ||| A declaration enforced only at commit, asked at a statement's end.
  NotDueAt : (d : Inclusion) -> PremiseCheck b

||| The declaration as a premise at `b`, or why it is none there.
export
premiseAt : (b : Boundary) -> Inclusion -> PremiseCheck b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
premiseAt b d = case dueAt (incEnforcement d) b of
=======
premiseAt b d = case dueAt (incBoundary d) b of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
premiseAt b d = case dueAt (incBoundary d) b of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
premiseAt b d = case dueAt (incBoundary d) b of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
premiseAt b d = case dueAt (incBoundary d) b of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  IsDue prf => IsPremise (MkPremise d prf)
  NotDue _ => NotDueAt d

||| One hop of a path: a premise, and for each position of the sequence entering it, the index of the premise's pair
||| that carries it (so the hop's ordered pair mapping is explicit and replayable).
public export
record Hop (b : Boundary) where
  constructor MkHop
  premise : Premise b
  picks : List Nat


-- ---------------------------------------------------------------------------------------------------------------
-- The checker

||| The premises due at `b`, by their constraint's path.
public export
PremiseLive : Boundary -> Type
PremiseLive b = TotalMap DeclPath (Premise b)

||| The declarations of `ds` due at `b`, by path (a later declaration of one path replaces an earlier one).
export
liveAt : (b : Boundary) -> List Inclusion -> PremiseLive b
liveAt b = foldl (\m, d => case premiseAt b d of { IsPremise p => insertMap d.incPath p m; NotDueAt _ => m }) emptyMap

||| Replays `hops` forward from `goal`'s left side: each hop's declaration is the one `live` holds under its path (so
||| due at `b`, the boundary `live` and the hops share), leaves the current relation, and each pick names a pair whose
||| left column is the current one; the hop lands on the picked pairs' right columns. The path holds when it ends on
||| `goal`'s right side. Independent of the search: it reads no index of it.
export
replayPath : PremiseLive b -> InclusionDep -> List (Hop b) -> Bool
replayPath live goal = go goal.from (fromCols goal)
  where
    carried : TotalMap Nat (Bits32, Bits32) -> List Bits32 -> List Nat -> Lookup (List Bits32)
    carried _ [] [] = Found []
    carried ps (x :: xs) (p :: rest) = case lookupMap p ps of
      Found (f, t) => if f == x then mapLookup (t ::) (carried ps xs rest) else Missing
      Missing => Missing
    carried _ _ _ = Missing

    numbered : Nat -> List (Bits32, Bits32) -> List (Nat, (Bits32, Bits32))
    numbered _ [] = []
    numbered i (x :: xs) = (i, x) :: numbered (S i) xs

    isLive : Inclusion -> Bool
    isLive d = case lookupMap d.incPath live of
      Found p => p.decl == d
      Missing => False

    go : QualName -> List Bits32 -> List (Hop b) -> Bool
    go rel cols [] = rel == goal.to && cols == toCols goal
    go rel cols (s :: ss) =
      let d = s.premise.decl in
      if isLive d && d.incDep.from == rel
        then case carried (mapFromList (numbered 0 (neToList d.incDep.pairs))) cols s.picks of
               Found next => go d.incDep.to next ss
               Missing => False
        else False

-- ---------------------------------------------------------------------------------------------------------------
-- The premise index

targetIndex : Inclusion -> TotalMap Bits32 (Nat, Bits32)
targetIndex d = go 0 (neToList d.incDep.pairs) emptyMap
  where
    go : Nat -> List (Bits32, Bits32) -> TotalMap Bits32 (Nat, Bits32) -> TotalMap Bits32 (Nat, Bits32)
    go _ [] m = m
    go i ((f, t) :: rest) m = go (S i) rest (insertMap t (i, f) m)

||| The declarations due at `b`, indexed once, each held once under its path: the live premises (what the replay
||| reads), each relation's incoming paths with their target index (target position to the index and source position
||| of its pair, one pair per target), and the relations and columns any of them names (the search's state bound;
||| dropping a declaration only shrinks the true count, so the bound stays one).
export
record Premises (b : Boundary) where
  constructor MkPremises
  live : PremiseLive b
  incoming : TotalMap QualName (TotalMap DeclPath (TotalMap Bits32 (Nat, Bits32)))
  relationsNamed : TotalMap QualName ()
  columnsNamed : TotalMap Bits32 ()

||| The premises without the declaration of `path`.
export
dropPremise : DeclPath -> Premises b -> Premises b
dropPremise path ps = case lookupMap path ps.live of
  Missing => ps
  Found p =>
    let to = p.decl.incDep.to in
    case lookupMap to ps.incoming of
      Found paths => { live := deleteMap path ps.live, incoming := insertMap to (deleteMap path paths) ps.incoming } ps
      Missing => { live := deleteMap path ps.live } ps

||| The declarations of `ds` due at `b`, indexed (a later declaration of one path replaces an earlier one everywhere).
export
premisesFor : (b : Boundary) -> List Inclusion -> Premises b
premisesFor b = foldl add (MkPremises emptyMap emptyMap emptyMap emptyMap)
  where
    add : Premises b -> Inclusion -> Premises b
    add ps0 d = case premiseAt b d of
      NotDueAt _ => ps0
      IsPremise p =>
        let ps = dropPremise d.incPath ps0
            c = d.incDep
            into = case lookupMap c.to ps.incoming of { Found m => m; Missing => emptyMap }
         in MkPremises (insertMap d.incPath p ps.live)
                       (insertMap c.to (insertMap d.incPath (targetIndex d) into) ps.incoming)
                       (insertMap c.from () (insertMap c.to () ps.relationsNamed))
                       (foldl (\m, x => insertMap x () m) ps.columnsNamed (fromCols c ++ toCols c))

||| The live premises.
export
premiseLive : Premises b -> PremiseLive b
premiseLive = live

||| A proof that `goal` holds at `b` whenever the premises `ps` do: a path of them that replays forward against their
||| live set (empty: the goal is reflexive), the replay's verdict carried in the type. Minted only by `implies`.
export
data Implication : {0 b : Boundary} -> Premises b -> InclusionDep -> Type where
  Implied : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> (path : List (Hop b))
         -> (0 replayed : replayPath (premiseLive ps) goal path = True) -> Implication ps goal

||| The hops an implication composes, in order from the goal's left side to its right.
export
implicationPath : {0 b : Boundary} -> {0 ps : Premises b} -> Implication ps goal -> List (Hop b)
implicationPath (Implied p _) = p

||| The declarations an implication rests on (its surviving assumption set), in path order.
export
premisesOf : {0 b : Boundary} -> {0 ps : Premises b} -> Implication ps goal -> List Inclusion
premisesOf (Implied p _) = map (\s => s.premise.decl) p

-- ---------------------------------------------------------------------------------------------------------------
-- The search

||| A search state: a relation and an ordered column sequence of it.
State : Type
State = (QualName, List Bits32)

||| How a state was reached: it is the goal's right side, or it hops forward to `next` by a hop.
data Pred : Boundary -> Type where
  Origin : Pred b
  Via : (next : State) -> Hop b -> Pred b

||| The premises into `rel`, each with its target index (none: no declaration due at the boundary targets it).
incomingInto : Premises b -> QualName -> List (Premise b, TotalMap Bits32 (Nat, Bits32))
incomingInto ps rel = case lookupMap rel ps.incoming of
  Missing => []
  Found paths => concatMap (\(path, idx) => case lookupMap path ps.live of
                                              Found p => [(p, idx)]
                                              Missing => []) (mapToList paths)

data Pullback = Preimage (List Bits32) (List Nat) | NoTarget Bits32

||| The one preimage of a target sequence through a declaration's target index, with each position's pair, or the first
||| column of the sequence that is no target of it.
pullback : TotalMap Bits32 (Nat, Bits32) -> List Bits32 -> Pullback
pullback _ [] = Preimage [] []
pullback idx (y :: ys) = case lookupMap y idx of
  Missing => NoTarget y
  Found (p, x) => case pullback idx ys of
    NoTarget z => NoTarget z
    Preimage xs picks => Preimage (x :: xs) (p :: picks)

record Queue a where
  constructor MkQueue
  front : List a
  back : List a

pop : Queue a -> Lookup (a, Queue a)
pop (MkQueue (x :: xs) back) = Found (x, MkQueue xs back)
pop (MkQueue [] back) = case reverse back of
                          [] => Missing
                          (x :: xs) => Found (x, MkQueue xs [])

pushAll : List a -> Queue a -> Queue a
pushAll xs (MkQueue f b) = MkQueue f (reverse xs ++ b)

||| The unvisited preimages of `st` through every premise into its relation, each recorded with its hop.
expand : State -> List (Premise b, TotalMap Bits32 (Nat, Bits32)) -> TotalMap State (Pred b) -> List State
      -> (List State, TotalMap State (Pred b))
expand _ [] seen acc = (reverse acc, seen)
expand st ((p, idx) :: rest) seen acc = case pullback idx (snd st) of
  NoTarget _ => expand st rest seen acc
  Preimage xs picks =>
    let pre = (p.decl.incDep.from, xs) in
    if memberMap pre seen then expand st rest seen acc
      else expand st rest (insertMap pre (Via st (MkHop p picks)) seen) (pre :: acc)

data Search : Boundary -> Type where
  Reached : TotalMap State (Pred b) -> Search b
  Exhausted : Search b
  ||| The bound ran out first: the bound is wrong, the engine's own fault, never "not implied".
  OutOfFuel : Search b

||| Breadth-first from the goal's right side until `source` (its left side) is popped. The premise index is an
||| argument, built before the question and never per state. Each state is enqueued once and popped once, and `fuel`
||| exceeds the number of states (the start, and relations named times columns named to the goal's width), so it
||| never runs out first.
bfs : Premises b -> (source : State) -> (fuel : Nat) -> Queue State -> TotalMap State (Pred b) -> Search b
bfs _ _ Z _ _ = OutOfFuel
bfs ps source (S k) queue seen = case pop queue of
  Missing => Exhausted
  Found (st, rest) =>
    if st == source then Reached seen
      else let (next, seen') = expand st (incomingInto ps (fst st)) seen [] in
           bfs ps source k (pushAll next rest) seen'

||| The path from `st` forward to the goal's right side, by predecessor links (at most one per visited state).
walk : TotalMap State (Pred b) -> (fuel : Nat) -> State -> Lookup (List (Hop b))
walk _ Z _ = Missing
walk seen (S k) st = case lookupMap st seen of
  Missing => Missing
  Found Origin => Found []
  Found (Via next hop) => mapLookup (hop ::) (walk seen k next)

natPow : Nat -> Nat -> Nat
natPow _ Z = 1
natPow b (S e) = b * natPow b e

||| Every state but the start names a relation and columns some premise names: the start, plus R * C^k, plus the
||| final empty pop.
stateBound : Premises b -> InclusionDep -> Nat
stateBound ps goal = S (S (mapSize ps.relationsNamed * natPow (mapSize ps.columnsNamed) (length (neToList goal.pairs))))

||| The answer to an implication question.
public export
data Answer : {0 b : Boundary} -> Premises b -> InclusionDep -> Type where
  Proved : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Implication ps goal -> Answer ps goal
  NotProved : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Answer ps goal
  ||| The search produced a path the replay refuses: the engine's own fault, never a proof.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Malformed : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> String -> Answer ps goal
=======
  Malformed : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Ice -> Answer ps goal
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  Malformed : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Ice -> Answer ps goal
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Malformed : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Ice -> Answer ps goal
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Malformed : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Ice -> Answer ps goal
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether `goal` holds at `b` whenever the premises `ps` hold.
export
implies : {b : Boundary} -> (ps : Premises b) -> (goal : InclusionDep) -> Answer ps goal
implies ps goal =
  let source = (goal.from, fromCols goal)
      start = (goal.to, toCols goal)
   in if start == source then checked [] else
        case bfs ps source (stateBound ps goal) (MkQueue [start] []) (singletonMap start Origin) of
          Exhausted => NotProved
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          OutOfFuel => Malformed "Analysis.Cover.implies: the state bound ran out before the search"
          Reached seen => case walk seen (S (mapSize seen)) source of
            Found path => checked path
            Missing => Malformed "Analysis.Cover.implies: a reached state with no path back"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          OutOfFuel => Malformed (MkIce InAnalysisCover (FuelRanOut FuelImplicationStates))
          Reached seen => case walk seen (S (mapSize seen)) source of
            Found path => checked path
            Missing => Malformed (MkIce InAnalysisCover (Missed (LookupMember MDependency WholeInstallation)))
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
    checked : List (Hop b) -> Answer ps goal
    checked path with (replayPath (premiseLive ps) goal path) proof replayed
      _ | True = Proved (Implied path replayed)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      _ | False = Malformed "Analysis.Cover.implies: a search path the replay refuses"
=======
      _ | False = Malformed (MkIce InAnalysisCover (Rejected ImplicationReplayRefused WholeInstallation))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      _ | False = Malformed (MkIce InAnalysisCover (Rejected ImplicationReplayRefused WholeInstallation))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      _ | False = Malformed (MkIce InAnalysisCover (Rejected ImplicationReplayRefused WholeInstallation))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      _ | False = Malformed (MkIce InAnalysisCover (Rejected ImplicationReplayRefused WholeInstallation))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
