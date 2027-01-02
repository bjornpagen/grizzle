module Grizzle.Lower.LoadLaws

-- A load's laws, judged over its stages document by document (Bjorn's 13 Dec set-based COPY load; lane LOAD-LAWS for
-- N-SUMS2's LOAD-STAGE, which owns the stages, the apply function and its loop).
--
-- The oracle is the per-call write applying each document on its own, in document order: a document is Applied when
-- every law its rows meet holds over the table and the documents Applied before it, else Refused with the per-call
-- error of the first law, in the order the per-call write runs them, that it breaks. A load stages each relation input
-- in a stage of its own, every stage's rows carrying their document; a document's rows may lie in several. Every law of
-- every relation the load writes is one SELECT of anti-joins over the stages (`lawCores`), never a call per row, and
-- each document is decided in the first pass where its outcome no longer depends on an undecided earlier document:
--
-- - A law's rows are the rows violating it under the LOWER bound: an inclusion met only by the table, the documents
--   already settled up to its own and its own; a key that a staged earlier document, settled or not, holds with another
--   row (a table row is rank 0: equal, the key is met; different, it is broken). A row is `certain` when it violates
--   under the UPPER bound too: no parent in the table nor in any staged document up to its own; the key held with
--   another row by the table, a settled earlier document or its own document. Settling only widens the lower bound and
--   refusing only narrows the upper one, so a certain row stays violating and a document with no row is clean.
-- - A pass (`judge`): every unsettled document with no row settles, in every stage; one whose first broken law (the
--   least law with a row) has only certain rows is refused with that law's witness, its DETAIL that law's keys of the
--   document, as the per-call write gathers them (Print's keysInto: the key rows' texts, distinct, sorted). Every other
--   document waits. Its key step (`keyStep`), right after the settle, judges again the documents whose first broken law
--   is a key, now against the documents just settled, so k clashes on one key take one pass (the first settles, the rest
--   are refused against it). Refused documents leave every stage (`dropRefused`).
-- - Sound: a document is refused only on certain rows of its first law, every earlier law lower-clean; settled only
--   when lower-clean. Progressive: the earliest unsettled document's bounds coincide (every earlier document is
--   decided), so each pass decides it.
-- - The bound: a law is one anti-join over the stages, each of its probes a keyed seek of a table's key index or a hash
--   join over this transaction's staged rows, O(s log n) for s staged rows over n stored ones; a pass is O(laws · s log n)
--   and a load O(passes · laws · s log n), its passes the longest chain of cross-document dependence plus one (an
--   inclusion met only by an earlier undecided document; a key an earlier undecided document holds otherwise), never a
--   function of s: independent documents, however many, decide in one pass.

import Data.List
import Data.List1
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Ast as Desc
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Sql
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Write
import Grizzle.Logical.Tuple
import Grizzle.Logical.Build
import Grizzle.Logical.SetWiseCheck
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Computed
import Grizzle.Check.Schema.Keys
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Cover
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Rel
import Grizzle.Plan.Dml
import Grizzle.Analysis.Index
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print

%default total

------------------------------------------------------------------------------------------------------------------------
-- The stages and the witnesses

||| How one input attribute is staged (Lower.LoadStage's), under an alias: a built-in value its staged column; a
||| refinement's or an enumeration's value over a built-in base, staged at that base, with its domain (whose checks the
||| prepass judges, Ddl.Object's DomainObj); a sum's cell, rebuilt from its staged tag and arm arrays, with its domain's
||| checks in PostgreSQL's order (a nested sum's inner domain first), each over the staged base columns alone. No
||| staged term casts into a domain, so judging a bad value raises nothing.
public export
data StagedAttr : Type where
  StagedBuiltin : (cell : SqlExpr 0 NotNull) -> StagedAttr
  StagedDomain : (cell : SqlExpr 0 NotNull) -> (domain : QualIdent) -> StagedAttr
  StagedSum : (cell : SqlExpr 0 NotNull) -> (checks : List (QualIdent, SqlIdent, SqlExpr 0 NotNull)) -> StagedAttr

||| One relation input's stage as its laws read it (Lower.LoadStage's): its table (an internals table), its key index (led by
||| the transaction, so this transaction's rows are one seek), how a term over one of its rows under an alias is spelled (attribute i of the input's row its staged attribute's cell; a parameter, a claim and the
||| transaction time as the load's function binds them), and each input attribute as it is staged, in heading order.
public export
record Stage (0 r : Roster) where
  constructor MkStage
  table : ObjRef
  keyIndex : QualIdent
  row : SqlIdent -> StatementSpelling r 0
  attrs : SqlIdent -> List StagedAttr

||| The load's parameters as the guards reading them alone read them (Plan.Catalogue's LoadGuard, OverParameters):
||| unstaged, where no insert of the load has such a guard; or the parameter stage (Lower.LoadStage), which the apply
||| function fills with one row of this transaction, a column a parameter, so each such guard's seek is correlated with
||| that row (an uncorrelated EXISTS would be no join of its statement's plan).
public export
data ParamsStage : (0 r : Roster) -> Type where
  NoParamsStage : ParamsStage r
  ParamsRow : Stage r -> ParamsStage r

||| A load's stages: one a relation input, by its parameter's name (Lower.LoadStage's stageOf: a name no input holds is
||| an internal error), every one holding a row's document, its place among its document's rows of that input (`ordinal`,
||| the element of the per-call write's parameter arrays it is) and its settled flag in the same three columns, and its
||| transaction in Fixed XactColumn; and the installation's catalogue spelling (a relation's table and columns).
public export
record Stages (0 r : Roster) where
  constructor MkStages
  document : SqlIdent
  ordinal : SqlIdent
  settled : SqlIdent
  catalogue : CatalogRender r
  stageOf : Desc.Name -> Outcome (Stage r)
  params : ParamsStage r
  lawImports : TotalMap QualName ImportTarget

||| What a refused document's witness names: a table/program constraint (no domain), or a domain's CHECK
||| identified by its qualified domain (schema and domain name) and constraint name, matching PostgreSQL's
||| ErrorResponse fields (SCHEMA_NAME, DATATYPE_NAME, CONSTRAINT_NAME).
public export
data WitnessTarget
  = ConstraintTarget SqlIdent
  | DomainTarget QualIdent SqlIdent

||| What a refused document reports, exactly as the per-call write's error for the same violation: its SQLSTATE and
||| its target (a table constraint, or a domain's schema, domain and constraint). Its DETAIL is the document's keys,
||| gathered by the pass.
public export
record Witness where
  constructor MkWitness
  state : SqlState
  target : WitnessTarget

||| A load's insert over the relation input it reads (Plan.Catalogue.loadInsertOf), whatever that input's heading.
public export
Ins : (0 r : Roster) -> Type
Ins r = (h : Heading r ** LoadInsert {r} h)

insTarget : Ins r -> QualName
insTarget (_ ** w) = w.target

insRows : Ins r -> Desc.Name
insRows (_ ** w) = w.rows

insKey : Ins r -> NonEmpty Nat
insKey (_ ** w) = w.key

insChange : Ins r -> Nat
insChange (_ ** w) = w.change

------------------------------------------------------------------------------------------------------------------------
-- The laws

||| One source of a relation's (h) rows a law reads: the stored rows of a table that `keep` holds of, each read through
||| `cols` (a table's own rows, or one arm of a derived relation over it, Plan.Catalogue's LoadArm); or a load insert's
||| staged rows `keep` holds of, read through `cols` over its input row (the rows the load adds).
public export
data Source : (0 r : Roster) -> Heading r -> Type where
  FromTable : (base : QualName) -> (table : QualIdent) -> (bh : Heading r) -> (keep : List (Expr {r} [bh] TyBool)) -> (cols : Proj {r} [bh] (attributes h))
           -> Source r h
  FromWriter : (hw : Heading r) -> (w : LoadInsert {r} hw) -> (keep : List (Expr {r} [hw] TyBool)) -> (cols : Proj {r} [hw] (attributes h))
            -> Source r h

||| The rows a load adds of a relation: its sources' staged ones.
arrivalsOf : List (Source r h) -> List (Source r h)
arrivalsOf = filter staged
  where
    staged : Source r h -> Bool
    staged (FromWriter _ _ _ _) = True
    staged (FromTable _ _ _ _ _) = False

||| What a law judges, over one staged row of a load's insert:
||| - a row rule: an input check of the insert (a computed value given, a tuple constraint), its failure over the row;
||| - an inclusion `child ⊆ parent` at its (child, parent) position pairs: each arriving child row (of `children`, the
|||   load's staged sources of the child) that no parent row holds (of `parents`: the parent's stored rows and the
|||   load's staged ones), named by its `childKey`: a foreign key PostgreSQL checks at an insert (the insert's rows its
|||   children), or an inclusion probed at commit, set-wise or native, over tables or derived relations' arms;
||| - a probed tuple constraint over a derived relation: each arriving row of it that `rejects`, named by its key;
||| - a derived relation's probed key: each arriving row another row of it (stored, or staged) agrees with on the key and
|||   differs from at `others`, named by the key;
||| - the insert's key, replayed with `replayed` compared (at least one: a key that is the whole row replays identically
|||   by its key), its table, the table's key and compared columns, its competitors every staged row of `writers` (the
|||   load's inserts into its relation, itself among them);
||| - a UNIQUE key beside the primary key, or a partial key (its rows those `keep` holds of; none for a UNIQUE), its
|||   columns' positions, its table, the table's columns of it and of the primary key, broken where a row its insert
|||   does not skip (its primary key held nowhere before it) holds the key's value with another primary key, in the
|||   table or in a row inserted before it (an earlier document's, or its own earlier in the insert's primary-key order),
|||   its competitors every staged row of `writers`.
||| When an inclusion is judged, as the per-call write judges it: at the insert of its child's change (a FOREIGN KEY,
||| PostgreSQL's, at its statement's end), so its own document's parent rows count only from changes up to that one;
||| or at commit (a probe), every change of its own document before it.
public export
data Judged = AtInsertOf Nat | AtCommit

||| One term of a `UniqueKey` index: a plain column of the relation, or a field extracted from one arm of a sum column
||| (`KeySumField`, enforced by a partial unique expression index `Ddl.Objects.partialKeyIndex`).
public export
data UniqueTerm : (0 r : Roster) -> Type where
  UniquePlain : (pos : Nat) -> (col : SqlIdent) -> UniqueTerm r
  UniqueSum   : (pos : Nat) -> (col : SqlIdent) -> (sumTy : ScalarTy r) -> (tag : Desc.Name) -> (field : Desc.Name) -> UniqueTerm r

public export
data LawShape : (0 r : Roster) -> Type where
  RowRule : (h : Heading r) -> (ins : LoadInsert {r} h) -> (fails : Expr {r} [h] TyBool) -> LawShape r
  Included : (ch : Heading r) -> (children : List (Source r ch)) -> (childKey : NonEmpty Nat) -> (ph : Heading r)
          -> (parents : List (Source r ph)) -> (pairs : NonEmpty ProbePair) -> (judged : Judged) -> LawShape r
  Rejected : (dh : Heading r) -> (arrivals : List (Source r dh)) -> (key : NonEmpty Nat) -> (rejects : Expr {r} [dh] TyBool) -> LawShape r
  KeyHeld : (dh : Heading r) -> (rows : List (Source r dh)) -> (key : NonEmpty Nat) -> (others : NonEmpty Nat) -> LawShape r
  MultiIncluded : (ch : Heading r) -> (child : List1 (LoadArm {r} ch)) -> (childKey : NonEmpty Nat) -> (ph : Heading r)
               -> (parent : List1 (LoadArm {r} ph)) -> (pairs : NonEmpty (Nat, Nat)) -> (writers : List (Ins r)) -> LawShape r
  MultiRejected : (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
               -> (rejects : Expr {r} [dh] TyBool) -> (writers : List (Ins r)) -> LawShape r
  AccRejected : (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
             -> (rejects : Expr {r} [dh] TyBool) -> (trigger : AccTrigger) -> (writers : List (Ins r)) -> LawShape r
  MultiKeyHeld : (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
              -> (others : NonEmpty Nat) -> (writers : List (Ins r)) -> LawShape r
  KeyReplay : (ins : Ins r) -> (replayed : NonEmpty Nat) -> (table : QualIdent) -> (keyCols : NonEmpty SqlIdent)
           -> (replayedCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r
  UniqueKey : (ins : Ins r) -> (th : Heading r) -> (keep : List (Expr {r} [th] TyBool)) -> (terms : NonEmpty (UniqueTerm r))
           -> (table : QualIdent) -> (indexIdent : QualIdent) -> (keyCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r
  OverlapKey : (ins : Ins r) -> (equal : List Nat) -> (period : Nat) -> (table : QualIdent) -> (exclIndex : QualIdent)
            -> (equalCols : List SqlIdent) -> (periodCol : SqlIdent) -> (keyCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r
  SequencePositions : (ins : Ins r) -> (owner : QualName) -> (ownerTable : QualIdent) -> (ownerHeading : Heading r)
                   -> (group : NonEmpty (Nat, Nat)) -> (posCol : Nat) -> (countCol : SqlIdent)
                   -> (writers : List (Ins r)) -> (ownerWriters : List (Ins r)) -> LawShape r

||| Where a law stands in the per-call write's order: on its own, or beside the law before it, both met row by row in
||| one statement (an insert's UNIQUE and partial keys: PostgreSQL checks each row's keys in index order as it inserts
||| the rows in primary-key order, so the first broken row's first broken key raises).
public export
data Grouping = OwnGroup | WithPrevious

||| One law of a load, with the per-call witness its violation raises, its DETAIL its keys (a check's, a foreign key's,
||| a replay's, a probe's) or none (PostgreSQL's own unique violation, whose DETAIL a row-secured table withholds), and
||| its grouping.
public export
record Law (0 r : Roster) where
  constructor MkLaw
  witness : Witness
  detailed : Bool
  grouping : Grouping
  shape : LawShape r

||| A load program as its pass reads it: its relation inputs, by parameter name in its parameters' order (the order
||| the per-call write binds and coerces them), its inserts (at least one), in change order, and its laws, in the per-call
||| write's order; and its declaration and node (what its index demands are asked by).
public export
record LoadProgram (0 r : Roster) where
  constructor MkLoadProgram
  origin : DeclPath
  at : JsonPath
  inputs : List1 Desc.Name
  inserts : List1 (Ins r)
  laws : List (Law r)

-- Each failure here is the pipeline's defect: a position past its heading, a relation the checked schema lacks.
ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerProgram f)

atPos : Subject -> List a -> Nat -> Outcome a
atPos s xs n = case indexList n xs of
  Found x => Done x
  Missing => ice (PastItsEnd MColumn s)
  where
    indexList : Nat -> List a -> Lookup a
    indexList _ [] = Missing
    indexList Z (y :: _) = Found y
    indexList (S k) (_ :: ys) = indexList k ys

atEach : Subject -> List a -> NonEmpty Nat -> Outcome (NonEmpty a)
atEach s xs (MkNonEmpty p ps) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (atPos s xs p) (gatherAll (atPos s xs) ps))

-- A relation's table columns at positions of its heading.
tableCols : CatalogRender r -> QualName -> Heading r -> NonEmpty Nat -> Outcome (NonEmpty SqlIdent)
tableCols cat q hd ps = mapOutcome (neMap (\a => cat.catAttribute a.attributeName)) (atEach (SubjectRelation q) hd.attributes ps)

-- Each element beside its place, from n.
numberedFrom : Nat -> List a -> List (Nat, a)
numberedFrom _ [] = []
numberedFrom n (x :: xs) = (n, x) :: numberedFrom (S n) xs

-- The load's inserts into a relation, in change order.
writersOf : QualName -> List (Ins r) -> List (Ins r)
writersOf q = filter (\w => insTarget w == q)

-- A term over a relation's row (`th`) read over an insert's input row, through its stored row (the insert's target
-- is that relation, so its heading is `th`).
throughRow : (hw : Heading r) -> LoadInsert {r} hw -> (th : Heading r) -> Outcome (Subst {r} [th] [hw])
throughRow hw w th = case decEq w.targetHeading th of
  Yes prf => Done (SubstRow (rewrite sym prf in w.full) (SubstThin (Drop ThinId)))
  No _ => ice (Mistyping (TwoHeadings (SubjectRelation w.target)))

isSingleArm : LoadArm {r} h -> Bool
isSingleArm (SingleArm _ _ _ _) = True
isSingleArm (MultiArm _ _ _ _) = False

baseAtomsNames : BaseAtoms r cenv out -> List QualName
baseAtomsNames BaseNil = []
baseAtomsNames (BaseSnoc rest q _) = q :: baseAtomsNames rest

armPositiveNames : LoadArm {r} h -> List QualName
armPositiveNames (SingleArm base _ _ _) = [base]
armPositiveNames (MultiArm atoms _ _ _) = baseAtomsNames atoms

armAllNames : LoadArm {r} h -> List QualName
armAllNames (SingleArm base _ _ _) = [base]
armAllNames (MultiArm atoms _ antis _) = baseAtomsNames atoms ++ concatMap (\(MkLoadAnti a _) => baseAtomsNames a) antis

||| A single-table arm's sources: its table's rows, then each insert of the load into its base, the arm read through the
||| insert's stored row.
armSources : CatalogRender r -> List (Ins r) -> LoadArm {r} h -> Outcome (List (Source r h))
armSources cat ins (SingleArm base bh keep cols) =
  mapOutcome (\ws => FromTable base (cat.catTable base) bh keep cols :: ws) (gatherAll onWriter (writersOf base ins))
  where
    onWriter : Ins r -> Outcome (Source r h)
    onWriter (hw ** w) = mapOutcome (\sigma => FromWriter hw w (map (substExpr sigma) keep) (substProj sigma cols)) (throughRow hw w bh)
armSources _ _ (MultiArm _ _ _ _) = ice (Unproduced ShapeNotProjecting WholeInstallation)

-- A relation's own rows as one arm of itself.
tableArm : QualName -> (h : Heading r) -> LoadArm {r} h
tableArm q h = SingleArm q h [] (identityProj {ctx = []} h)

||| A load's laws, in the order the per-call write runs them: each insert's input checks, its UNIQUE and partial keys
||| and the foreign keys PostgreSQL checks at it (in the order its table's foreign keys are created, inclusionsOut's),
||| in change order; then each insert's key replay; then the commit-time probes (Plan.Catalogue.loadProbesOf, the
||| per-call write's own, in its order). Each witness is the per-call error's: an input check 23514 under its rule's
||| name, a UNIQUE or partial key 23505 under its index's, no DETAIL, a foreign key 23503 under its own name, a key
||| replay 23505 under the primary key's, a commit-time probe 23514 under its constraint's.
export
loadLaws : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List (Ins (rosterOf (envOf cs))) -> List (LoadProbe (rosterOf (envOf cs)))
        -> Outcome (List (Law (rosterOf (envOf cs))))
loadLaws cs cat ins probes =
  andThen (gatherAll atInsert ins) $ \early =>
  andThen (gatherAll replay ins) $ \replays =>
  mapOutcome (\late => concat early ++ concat replays ++ late) (gatherAll probe probes)
  where
    0 R : Roster
    R = rosterOf (envOf cs)

    rule : (h : Heading R) -> LoadInsert {r = R} h -> (InputRule, Expr {r = R} [h] TyBool) -> Outcome (Law R)
    rule h w (SuppliedComputed a, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (RowRule h w e)) (computedCheckIdent w.target a)
    rule h w (TupleRule c, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (RowRule h w e)) (constraintRefIdent cs c)

    -- a foreign key: the insert's rows sought in the parent's table and the load's staged parent rows
    foreignKey : Ins R -> LoadFk R -> Outcome (Law R)
    foreignKey (hw ** w) fk = case relationNamed cs fk.parent of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation fk.parent)))
      Found p =>
        let ph = heading (envOf cs) p in
        andThen (constraintRefIdent cs fk.constraint) $ \n =>
        mapOutcome (\parents => MkLaw (MkWitness SqlForeignKeyViolation (ConstraintTarget n)) True OwnGroup
                                  (Included w.targetHeading [FromWriter hw w [] w.full] w.key ph parents
                                     (neMap (\(c, p) => MkProbePair c AsValue p AsValue) fk.pairs) (AtInsertOf w.change)))
          (armSources cat ins (tableArm fk.parent ph))

    grouped : List (Law R) -> List (Law R)
    grouped [] = []
    grouped (l :: ls) = l :: map (\m => { grouping := WithPrevious } m) ls

    keyLaw : (hw : Heading R) -> (w : LoadInsert {r = R} hw) -> NonEmpty SqlIdent -> SqlIdent
          -> List (Expr {r = R} [w.targetHeading] TyBool) -> NonEmpty (UniqueTerm R) -> Law R
    keyLaw hw w ks n keep terms =
      let tbl = cat.catTable w.target in
      MkLaw (MkWitness SqlUniqueViolation (ConstraintTarget n)) True OwnGroup
        (UniqueKey (hw ** w) w.targetHeading keep terms tbl (MkQualIdent tbl.schema n) ks (writersOf w.target ins))

    -- Whether `cols` covers every column of the insert's primary key (`w.key`): since every Grizzle column is NOT NULL
    -- and every key column has reflexive value equality (Check.Schema.KeySize refuses floats), equal `cols` implies
    -- equal primary key, so `cols1 = cols2 ∧ pk1 ≠ pk2` is tautologically FALSE.
    coversPrimary : NonEmpty Nat -> NonEmpty Nat -> Bool
    coversPrimary pk cols = all (\k => elem k (neToList cols)) (neToList pk)

    -- an insert's UNIQUE keys, then its partial keys, in the order their indexes are created (Check.Catalogue's
    -- uniqueIndexesOf: each declared UNIQUE, then each partial unique index), skipping the primary key (KeyReplay),
    -- every reference-implied UNIQUE (whose columns cover the primary key or an earlier declared UNIQUE, as
    -- Plan.Catalogue's uniqueChecks skips them), and any key whose columns cover the primary key (tautologically FALSE),
    -- each its own set-wise UniqueCheck (23505 under the index's name, DETAIL the violating rows' primary keys),
    -- matching Program.idr's UniqueCheck right after the insert
    uniqueLaws : Ins R -> Outcome (List (Law R))
    uniqueLaws (hw ** w) = case relationNamed cs w.target of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation w.target)))
      Found rg => case decEq (heading (envOf cs) rg) w.targetHeading of
        No _ => ice (Mistyping (TwoHeadings (SubjectRelation w.target)))
        Yes prf =>
          andThen (tableCols cat w.target w.targetHeading w.key) $ \ks =>
          mapOutcome concat (gatherAll (oneIndex rg prf ks) (uniqueIndexesOf cs rg))
      where
        toTerm : (rg : Decl (envOf cs) KRelation) -> KeyTerm cs rg -> UniqueTerm R
        toTerm _ (KeyCol col) = UniquePlain (columnPos col) (cat.catAttribute (Authored (columnName cs col)))
        toTerm _ (KeySumField col tg fl) = UniqueSum (columnPos col) (cat.catAttribute (Authored (columnName cs col))) (columnType cs col) tg fl

        oneIndex : (rg : Decl (envOf cs) KRelation) -> heading (envOf cs) rg = w.targetHeading -> NonEmpty SqlIdent
                -> UniqueIndex cs rg -> Outcome (List (Law R))
        oneIndex rg prf ks ix = case ix.origin of
          UniquePrimary => Done []
          UniqueImplied _ => Done []
          UniqueDeclared _ u =>
            let cols = neMap columnPos u.columns
                terms = neMap (\col => UniquePlain (columnPos col) (cat.catAttribute (Authored (columnName cs col)))) u.columns in
            if coversPrimary w.key cols then Done []
            else mapOutcome (\n => [keyLaw hw w ks n [] terms]) (uniqueOf cs rg u)
          UniqueSelected k =>
            let plainCols : List Nat
                plainCols = concatMap (\kt => case kt of { KeyCol col => [columnPos col]; KeySumField _ _ _ => [] }) (neToList ix.terms)
                terms = neMap (toTerm rg) ix.terms in
            if all (\pk => elem pk plainCols) (neToList w.key) then Done []
            else case ix.rows of
              UniqueOverEvery =>
                mapOutcome (\n => [keyLaw hw w ks n [] terms]) (declaredKeyIdent cs rg k)
              UniqueOverSelected t =>
                mapOutcome (\n => [keyLaw hw w ks n [rewrite sym prf in tupleCheckPred t] terms]) (declaredKeyIdent cs rg k)

    seqLaws : Ins R -> Outcome (List (Law R))
    seqLaws w@(_ ** i) = case relationNamed cs i.target of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.target)))
      Found rg => mapOutcome concat (gatherAll oneSeq (memberSequences cs rg))
      where
        oneSeq : CheckedSequence cs -> Outcome (List (Law R))
        oneSeq sq = case sq.ordering of
          Unpositioned => Done []
          PositionedAt pos =>
            andThen (constraintRefIdent cs (declaredRef cs (nativePath sq.inclusion))) $ \n =>
            let ownerName = declName (envOf cs) sq.owner
                ownerTable = cat.catTable ownerName
                ownerHd = heading (envOf cs) sq.owner
                pairs = neMap (\p => (childPos p, parentPos p)) (nativePairs sq.inclusion)
                countIdent = cat.catAttribute (Authored (columnName cs sq.count)) in
            Done [MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup
                    (SequencePositions w ownerName ownerTable ownerHd pairs (columnPos pos) countIdent
                      (writersOf i.target ins) (writersOf ownerName ins))]

    overlapLaws : Ins R -> Outcome (List (Law R))
    overlapLaws w@(_ ** i) = case relationNamed cs i.target of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.target)))
      Found rg =>
        andThen (tableCols cat i.target i.targetHeading i.key) $ \ks =>
        mapOutcome concat (gatherAll (oneOverlap rg ks) (overlapKeys cs rg))
      where
        oneOverlap : (rg : Decl (envOf cs) KRelation) -> NonEmpty SqlIdent -> OverlapKeyEntry cs rg -> Outcome (List (Law R))
        oneOverlap rg ks k =
          let eqPos = map columnPos k.equal in
          if all (\pk => elem pk eqPos) (neToList i.key) then Done []
          else andThen (overlapKeyIdent cs rg k) $ \exclName =>
               let tbl = cat.catTable i.target
                   exclIdx = MkQualIdent tbl.schema exclName
                   eqCols = map (\c => cat.catAttribute (Authored (columnName cs c))) k.equal
                   pCol = cat.catAttribute (Authored (columnName cs k.period)) in
               Done [MkLaw (MkWitness SqlExclusionViolation (ConstraintTarget exclName)) True OwnGroup
                       (OverlapKey w eqPos (columnPos k.period) tbl exclIdx eqCols pCol ks (writersOf i.target ins))]

    fkLawKey : Law R -> String
    fkLawKey l = case l.witness.target of
      ConstraintTarget n => identText n
      DomainTarget _ n => identText n

    cmpFkLaw : Law R -> Law R -> Ordering
    cmpFkLaw a b = compare (fkLawKey a) (fkLawKey b)

    atInsert : Ins R -> Outcome (List (Law R))
    atInsert w = case w of
      (h ** i) =>
        andThen (seqLaws w) $ \sqs =>
        andThen (gatherAll (rule h i) i.inputChecks) $ \rs =>
        -- Order local and imported native FKs by constraint catalog name, matching Migrate.Draft's
        -- DbForeignKey objKey creation order (= PostgreSQL RI_ConstraintTrigger OID firing order).
        andThen (mapOutcome (grouped . sortBy cmpFkLaw) (gatherAll (foreignKey w) i.inclusions)) $ \fs =>
        andThen (uniqueLaws w) $ \us =>
        mapOutcome (\ovs => sqs ++ rs ++ fs ++ us ++ ovs) (overlapLaws w)

    replay : Ins R -> Outcome (List (Law R))
    replay w = case w of
      (_ ** i) => case i.replayed of
        [] => Done []
        (q :: qs) =>
          andThen (constraintRefIdent cs (PrimaryKeyOf i.target)) $ \n =>
          andThen (tableCols cat i.target i.targetHeading i.key) $ \ks =>
          mapOutcome (\qcols => [MkLaw (MkWitness SqlUniqueViolation (ConstraintTarget n)) True OwnGroup (KeyReplay w (MkNonEmpty q qs) (cat.catTable i.target) ks qcols (writersOf i.target ins))])
            (tableCols cat i.target i.targetHeading (MkNonEmpty q qs))

    sources : List1 (LoadArm {r = R} h) -> Outcome (List (Source R h))
    sources arms = mapOutcome concat (gatherAll (armSources cat ins) (forget arms))

    -- a commit-time probe, as the per-call write runs it: 23514 under its constraint's name
    probe : LoadProbe R -> Outcome (Law R)
    probe p = case p of
      ProbeIncludes ref ch child key ph parent pairs =>
        andThen (constraintRefIdent cs ref) $ \n =>
        if all isSingleArm (forget child) && all isSingleArm (forget parent)
          then andThen (sources child) $ \cs' =>
               mapOutcome (\ps => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (Included ch (arrivalsOf cs') key ph ps pairs AtCommit)) (sources parent)
          else if all (\pp => case (pp.childRead, pp.parentRead) of { (AsValue, AsValue) => True; _ => False }) (neToList pairs)
            then Done (MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (MultiIncluded ch child key ph parent (neMap (\pp => (pp.childAt, pp.parentAt)) pairs) ins))
            else ice (Unproduced ShapeNotProjecting WholeInstallation)
      ProbeRejects ref dh arms key rejects =>
        andThen (constraintRefIdent cs ref) $ \n =>
        if all isSingleArm (forget arms)
          then mapOutcome (\ss => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (Rejected dh (arrivalsOf ss) key rejects)) (sources arms)
          else Done (MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (MultiRejected dh arms key rejects ins))
      ProbeAccRejects ref dh arms key rejects trigger =>
        andThen (constraintRefIdent cs ref) $ \n =>
        Done (MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (AccRejected dh arms key rejects trigger ins))
      ProbeKeyHeld ref dh arms key others => case others of
        -- a key that is the whole row: no row agrees on it and differs elsewhere, so nothing to judge, as a probe of no
        -- column finds nothing
        [] => andThen (constraintRefIdent cs ref) (\n => Done (MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (Rejected dh [] key (ELit TyBool (LitBool False)))))
        (o :: os) =>
          andThen (constraintRefIdent cs ref) $ \n =>
          if all isSingleArm (forget arms)
            then mapOutcome (\ss => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (KeyHeld dh ss key (MkNonEmpty o os))) (sources arms)
            else Done (MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (MultiKeyHeld dh arms key (MkNonEmpty o os) ins))

||| Whether a guard of the program reads the load's parameters alone (OverParameters): its apply function then fills the
||| parameter stage (Lower.LoadStage), which those guards' seeks read.
export
guardsOverParams : LoadProgram r -> Bool
guardsOverParams prog = any (\(_ ** i) => any (\g => case g.scope of { OverParameters => True; OverInputRow => False }) i.guards) (forget prog.inserts)

-- Every sequence / counted family owned by relation `rg`.
ownerSequences : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List (CheckedSequence cs)
ownerSequences cs rg = filter (\sq => sq.owner == rg) (checkedSequences cs)

-- The relations a law reads (its sources' and the insert it judges), and whether it judges rows a load stages (a
-- commit-time probe over relations no insert of the load writes judges none).
lawRelations : (cs : CheckedSchema) -> Law (rosterOf (envOf cs)) -> (Bool, List QualName)
lawRelations cs (MkLaw _ _ _ shape) = case shape of
  RowRule _ w _ => (True, [w.target])
  Included _ children _ _ parents _ _ => (any isStaged children, map sourceName children ++ map sourceName parents)
  Rejected _ arrivals _ _ => (any isStaged arrivals, map sourceName arrivals)
  KeyHeld _ rows _ _ => (any isStaged rows, map sourceName rows)
  MultiIncluded _ child _ _ parent _ writers =>
    (any (\q => not (null (writersOf q writers))) (concatMap armPositiveNames (forget child)),
     concatMap armAllNames (forget child) ++ concatMap armAllNames (forget parent))
  MultiRejected _ arms _ _ writers =>
    (any (\q => not (null (writersOf q writers))) (concatMap armPositiveNames (forget arms)),
     concatMap armAllNames (forget arms))
  AccRejected _ arms _ _ _ writers =>
    let baseNames = concatMap armAllNames (forget arms)
        memNames = concatMap (\q => case relationNamed cs q of
          Found rg => map (\sq => declName (envOf cs) sq.member) (ownerSequences cs rg)
          Missing => []) baseNames
        allNames = nub (baseNames ++ memNames) in
    (any (\q => not (null (writersOf q writers))) allNames, allNames)
  MultiKeyHeld _ arms _ _ writers =>
    (any (\q => not (null (writersOf q writers))) (concatMap armPositiveNames (forget arms)),
     concatMap armAllNames (forget arms))
  KeyReplay ins _ _ _ _ _ => (True, [insTarget ins])
  UniqueKey ins _ _ _ _ _ _ _ => (True, [insTarget ins])
  OverlapKey ins _ _ _ _ _ _ _ _ => (True, [insTarget ins])
  SequencePositions ins owner _ _ _ _ _ _ _ => (True, [insTarget ins, owner])
  where
    sourceName : Source (rosterOf (envOf cs)) h -> QualName
    sourceName (FromTable base _ _ _ _) = base
    sourceName (FromWriter _ w _ _) = w.target
    isStaged : Source (rosterOf (envOf cs)) h -> Bool
    isStaged (FromWriter _ _ _ _) = True
    isStaged (FromTable _ _ _ _ _) = False

||| A load program: each change reading a relation input an insert over it (Plan.Catalogue.loadChangeOf, in change
||| order), each reading none the load's once (run by the write function as a call's), its commit-time probes
||| (Plan.Catalogue.loadProbesOf over the installation's set-wise checks), and their laws (loadLaws). Its guards are read
||| in the state before the load, as its write function's one stratum reads them, so they are the same for every
||| document: a guard reading a relation an insert over a relation input writes, a guarded insert of a later stratum,
||| and a law judging a relation a change of the load's once writes are refused NotImplemented (LoadRead) at its node,
||| as is a load inserting over no relation input, or reading back (LoadWrite).
export
programLaws : (ls : LogicalSet) -> CatalogRender (SetRoster ls) -> List (SetWiseCheck (schemaOf ls)) -> WriteIR (SetRoster ls)
           -> Outcome (LoadProgram (SetRoster ls))
programLaws ls cat checks w =
  andThen (gatherAll (\(i, c) => loadChangeOf (schemaOf ls) w.at i c) (numbered 0 (writeChanges w))) $ \changes =>
  let ins = concatMap staged changes
      once = concatMap onceTarget changes
      guarded = concatMap (\(_ ** i) => map (.relation) i.guards) ins in
  andThen (inputs w.params) $ \inputNames =>
  case (inputNames, ins, w.readBacks) of
    -- a load answers its refused documents, never a read-back: one is refused, never dropped (what a load added is
    -- read back by N-ADDED's form)
    (n :: ns, i :: is, []) => case (findFirst (\q => any (\(_ ** x) => x.target == q) ins) guarded, guarded, w.strata) of
      (Found q, _, _) => loadRefused (ReadOfStagedWrite q)
      (Missing, _ :: _, _ :: _ :: _) => loadRefused ReadAfterFirstStratum
      _ =>
        andThen (loadProbesOf ls (map (\(_ ** x) => x.target) ins) checks w) $ \probes =>
        andThen (loadLaws (schemaOf ls) cat ins probes) $ \laws =>
        case findFirst (\q => elem q once) (concatMap judged laws) of
          Found q => loadRefused (LawOverLoadWrite q)
          Missing => Done (MkLoadProgram w.path w.at (n ::: ns) (i ::: is) laws)
    _ => Refused (MkNonEmpty (MkRefusal (InDescription w.at) (NotImplemented LoadWrite)) [])
  where
    inputs : List (ParamSpec (SetRoster ls)) -> Outcome (List Desc.Name)
    inputs [] = Done []
    inputs (RowsParam n _ :: ps) = case Desc.mkName n of
      IsName key => mapOutcome (key ::) (inputs ps)
      EmptyName => ice (Missed (LookupMember MParameter WholeInstallation))
    inputs (ScalarParam _ _ :: ps) = inputs ps
    numbered : Nat -> List a -> List (Nat, a)
    numbered _ [] = []
    numbered n (x :: xs) = (n, x) :: numbered (S n) xs
    staged : {0 r : Roster} -> LoadChange r -> List (Ins r)
    staged (StagedInsert h i) = [(h ** i)]
    staged (OnceALoad _) = []
    onceTarget : {0 r : Roster} -> LoadChange r -> List QualName
    onceTarget (OnceALoad q) = [q]
    onceTarget (StagedInsert _ _) = []
    judged : Law (SetRoster ls) -> List QualName
    judged l = case lawRelations (schemaOf ls) l of
      (True, qs) => qs
      (False, _) => []
    loadRefused : LoadReadFault -> Outcome a
    loadRefused f = Refused (MkNonEmpty (MkRefusal (InDescription w.at) (NotImplemented (LoadRead f))) [])

------------------------------------------------------------------------------------------------------------------------
-- Spelling over the stages

||| The aliases and labels the pass statements use: the judged staged row (x), a competitor's or a parent's staged row
||| (y), a table row (t), the law rows (v), their keys judged (w), each document's first law (m), the key step's
||| documents (k), the refused documents (d), the verdicts (j); each stage's settle is a WITH entry of its own.
aliasX, aliasY, aliasT, aliasV, aliasW, aliasM, aliasK, aliasD, aliasJ : SqlIdent
aliasX = spell (LowerAlias 0)
aliasY = spell (LowerAlias 1)
aliasT = spell (LowerAlias 2)
aliasV = spell (LowerAlias 3)
aliasW = spell (LowerAlias 4)
aliasM = spell (LowerAlias 5)
aliasK = spell (LowerAlias 6)
aliasD = spell (LowerAlias 7)
aliasJ = spell (LowerAlias 8)

-- The gathered law rows (u), each row group's ranks (r_i).
aliasU : SqlIdent
aliasU = spell (LowerAlias 32)

rankAlias : Nat -> SqlIdent
rankAlias i = spell (LowerAlias (100 + 2 * cast i))

-- The holder of a primary key before a row (z), and each document's first rank and first law (m2, m3).
aliasZ, aliasM2, aliasM3 : SqlIdent
aliasZ = spell (LowerAlias 9)
aliasM2 = spell (LowerAlias 30)
aliasM3 = spell (LowerAlias 31)

-- Each stage's settling CTE alias: odd numbers >= 101, disjoint from fixed CTE aliases (30..32) and rankAlias (even >= 100)
-- for any number of stages.
settleAlias : Nat -> SqlIdent
settleAlias i = spell (LowerAlias (101 + 2 * cast i))

||| The columns of a law's rows and of a document's verdict: its document, its law (its place in the law list), a key
||| row's text and whether it is certain; refused (every row of its first law certain) and DETAIL (that law's keys of the
||| document).
export
docLabel, lawLabel, refusedLabel, detailLabel, keyLabel, certainLabel, paramLabel, groupLabel, rankLabel : SqlIdent
docLabel = spell (LowerAlias 10)
lawLabel = spell (LowerAlias 11)
refusedLabel = spell (LowerAlias 12)
detailLabel = spell (LowerAlias 13)
keyLabel = spell (LowerAlias 14)
certainLabel = spell (LowerAlias 15)
paramLabel = spell (LowerAlias 16)
groupLabel = spell (LowerAlias 17)
rankLabel = spell (LowerAlias 18)

-- A staged row's ordinal, as a row group's ranks name it.
ordinalLabel : SqlIdent
ordinalLabel = spell (LowerAlias 19)

render : Stages r -> Stage r -> SqlIdent -> SqlRender r 0
render sts st a = MkSqlRender sts.catalogue (st.row a)

projSql : SqlRender r 0 -> Proj {r} ctx fs -> Outcome (List (SqlExpr 0 NotNull))
projSql _ ProjNil = Done []
projSql rd (ProjCons e rest) = mapOutcome (\(x, xs) => x :: xs) (both (exprSql rd e) (projSql rd rest))

||| Which row of an insert a term reads: the row its relation stores (a computed column its term), or the row as the
||| caller gave it (the keys an input check names).
data Side = Stored | Given

-- An insert's row's terms under an alias of its stage, at positions.
rowAt : Stages r -> Stage r -> SqlIdent -> Ins r -> Side -> NonEmpty Nat -> Outcome (NonEmpty (SqlExpr 0 NotNull))
rowAt sts st a (_ ** w) side ps =
  andThen (projSql (render sts st a) (case side of { Stored => w.full; Given => w.given })) (\xs => atEach (SubjectRelation w.target) xs ps)

col : SqlIdent -> SqlIdent -> SqlExpr 0 NotNull
col = ECol

eq, ne, lte, lt : SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
eq = EBinOp OpEq
ne = EBinOp OpNeq
lte = EBinOp OpLte
lt = EBinOp OpLt

notE : SqlExpr 0 NotNull -> SqlExpr 0 NotNull
notE = EUnOp OpNot

rowOf : NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
rowOf (MkNonEmpty e es) = ERow (e ::: es)

baseScalar : (cs : CheckedSchema) -> ScalarTy (rosterOf (envOf cs)) -> ScalarTy (rosterOf (envOf cs))
baseScalar cs (TyRefinement d) = refinementBaseTy cs (MkDecl d)
baseScalar _ t = t

-- Whether two tuples of columns at positions `ps` of heading `h` differ: column-wise with
-- `OPERATOR(__grizzle__shared__extensions.<>)` when any column is a vector (whose `<>` lives in
-- `__grizzle__shared__extensions`, so `ROW(...) <> ROW(...)` under `search_path = pg_catalog` fails 42883),
-- else `ROW(a_1, ...) <> ROW(b_1, ...)`.
rowDiffers : (cs : CheckedSchema) -> Heading (rosterOf (envOf cs)) -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
rowDiffers cs h ps as bs =
  let ts = neMap (\p => case indexList p h.attributes of { Found a => baseScalar cs a.attributeTy; Missing => TyBool }) ps in
  if any isVec (neToList ts)
    then disj (zipWith3 cmp (neToList ts) (neToList as) (neToList bs))
    else ne (rowOf as) (rowOf bs)
  where
    isVec : ScalarTy (rosterOf (envOf cs)) -> Bool
    isVec (TyVector _ _) = True
    isVec _ = False
    cmp : ScalarTy (rosterOf (envOf cs)) -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    cmp (TyVector _ _) a b = EBinOp OpVectorNeq a b
    cmp _ a b = ne a b
    disj : List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
    disj [] = ELit (LitBool False)
    disj (x :: xs) = foldl (EBinOp OpOr) x xs

targetHeading : (cs : CheckedSchema) -> QualName -> Heading (rosterOf (envOf cs))
targetHeading cs q = case relationNamed cs q of
  Found r => heading (envOf cs) r
  Missing => MkHeading [] Refl

int4 : Nat -> SqlExpr 0 NotNull
int4 k = ECast (ELit (LitInt (natToInteger k))) (TyBuiltin TInt4)

-- A key row's text, as the per-call write names a violating row in DETAIL (`ROW(k, …)::text`): its columns (at `ps`,
-- their terms `ks`) in its heading's order, as the per-call probe's key heading holds them (Plan.Catalogue's keyHeadOf
-- builds a Heading of the key's attributes, which a heading keeps in name order, its relation's own: ascending
-- position), never the key's declared order.
keyText : NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
keyText (MkNonEmpty p ps) (MkNonEmpty k ks) = let MkNonEmpty x xs = foldl insert (MkNonEmpty (p, k) []) (zip ps ks) in ECast (ERow (snd x ::: map snd xs)) (TyBuiltin TText)
  where
    into : List (Nat, SqlExpr 0 NotNull) -> (Nat, SqlExpr 0 NotNull) -> List (Nat, SqlExpr 0 NotNull)
    into [] x = [x]
    into (y :: ys) x = if fst x < fst y then x :: y :: ys else y :: into ys x
    insert : NonEmpty (Nat, SqlExpr 0 NotNull) -> (Nat, SqlExpr 0 NotNull) -> NonEmpty (Nat, SqlExpr 0 NotNull)
    insert (MkNonEmpty y ys) x = if fst x < fst y then MkNonEmpty x (y :: ys) else MkNonEmpty y (into ys x)

-- A DETAIL as the per-call write raises it: a law's keys of the document, distinct and sorted, as one array's text
-- (Print's keysInto); a domain's coercion error and PostgreSQL's own unique violation on a row-secured table have none
-- (the empty text).
keysDetail, noDetail : SqlExpr 0 NotNull
keysDetail = ECast (EAggOfGroup (AggUnary AggArray AggDistinct (col aliasW keyLabel) [MkOrderItem (col aliasW keyLabel) SortAsc])) (TyBuiltin TText)
noDetail = ECast (ELit (LitText (pgText ""))) (TyBuiltin TText)

-- Each pair equal.
equalAll : NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> List (Conjunct 0)
equalAll (MkNonEmpty a as) (MkNonEmpty b bs) = Holds (eq a b) :: zipWith (\x, y => Holds (eq x y)) as bs

whereOf : List (Conjunct 0) -> WhereClause 0
whereOf [] = NoWhere
whereOf (c :: rest) = WhereExpr (c ::: rest)

-- `SELECT 1 FROM <items> WHERE <conjuncts>`: a sublink's body.
oneWhere : List (FromItem 0) -> List (Conjunct 0) -> SelectStmt 0
oneWhere items cs = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) items (whereOf cs) [] NoHaving))
                      [] NoLimit NoOffset

-- This transaction's staged rows.
thisXact : SqlIdent -> SqlExpr 0 NotNull
thisXact a = eq (col a (spell (Fixed XactColumn))) (EFnCall (Catalog FnPgCurrentXactId) [])

||| An insert's staged rows under an alias: its stage, and this transaction's rows of it its region keeps.
record Staged (0 r : Roster) where
  constructor MkStaged
  stage : Stage r
  from : FromItem 0
  keeps : List (Conjunct 0)

stagedRows : Stages r -> SqlIdent -> Ins r -> Outcome (Staged r)
stagedRows sts a (_ ** w) =
  andThen (sts.stageOf w.rows) $ \st =>
  mapOutcome (\sel => MkStaged st (FromTable st.table a) (Holds (thisXact a) :: map Holds sel))
    (gatherAll (exprSql (render sts st a)) w.selection)

------------------------------------------------------------------------------------------------------------------------
-- A law's statements: each one core over the judged staged row x, with probes of tables and stages

||| One relation inner-joined onto a load law statement's outer anchor (or inside a multi-table sublink), before the
||| index plan seeks its tables.
public export
data JoinNeed : CheckedSchema -> Type where
  JoinTableNeed : (rg : Decl (envOf cs) KRelation) -> (table : QualIdent) -> (alias : SqlIdent)
               -> (bound : List (Column cs rg, SqlExpr 0 NotNull)) -> (residual : List (SqlExpr 0 NotNull)) -> JoinNeed cs
  JoinStageNeed : (stage : Stage (rosterOf (envOf cs))) -> (alias : SqlIdent) -> (equiJoin : Bool)
               -> (onConds : List (SqlExpr 0 NotNull)) -> JoinNeed cs

||| A probe of a law's statement before the plan seeks it: a user table's rows, bound at columns of its relation (the
||| seek its demand asks of the index plan) and filtered by `residual`; a stage's rows of this transaction filtered by
||| `conj`, holding probes of its own over its rows (never over x's, so its sub-join is built once); or a multi-relation
||| sublink (`GroupNeed`) joining `lead` and `partners` in FROM under `whereConds` and `below`. Its alias is unique in
||| its statement, as pg_plan_advice targets it.
public export
data Need : CheckedSchema -> Type where
  TableNeed : LawAsk -> (rg : Decl (envOf cs) KRelation) -> (table : QualIdent) -> (alias : SqlIdent)
           -> (bound : List (Column cs rg, SqlExpr 0 NotNull)) -> (residual : List (SqlExpr 0 NotNull)) -> Need cs
  GistTableNeed : LawAsk -> (rg : Decl (envOf cs) KRelation) -> (table : QualIdent) -> (indexIdent : QualIdent)
               -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull)) -> Need cs
  ImportNeed : LawAsk -> (rel : QualName) -> (view : QualIdent) -> (pubIndex : QualIdent)
            -> (alias : SqlIdent) -> (fenceAlias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull))
            -> (barrier : ViewBarrier) -> Need cs
  StageNeed : LawAsk -> (stage : Stage (rosterOf (envOf cs))) -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull))
           -> (below : List (Need cs)) -> Need cs
  GroupNeed : LawAsk -> (lead : JoinNeed cs) -> (partners : List (JoinNeed cs)) -> (outerMethod : JoinMethodTag)
           -> (whereConds : List (SqlExpr 0 NotNull)) -> (below : List (Need cs)) -> Need cs

||| One MATERIALIZED (or recursive) CTE of a windowed load-law statement before its index plan binds its table probes.
public export
data CteNeed : CheckedSchema -> Type where
  StageArmNeed : (name : SqlIdent) -> (items : List1 (SelectItem 0)) -> (stage : Stage (rosterOf (envOf cs)))
              -> (alias : SqlIdent) -> (keeps : List (SqlExpr 0 NotNull)) -> (needs : List (Need cs)) -> CteNeed cs
  CteProbeNeed : (name : SqlIdent) -> (items : List1 (SelectItem 0)) -> (source : SqlIdent)
              -> (alias : SqlIdent) -> (keeps : List (SqlExpr 0 NotNull)) -> (needs : List (Need cs)) -> CteNeed cs
  CteJoinNeed : (name : SqlIdent) -> (items : List1 (SelectItem 0)) -> (source : SqlIdent)
             -> (alias : SqlIdent) -> (joins : List (JoinNeed cs)) -> (keeps : List (SqlExpr 0 NotNull)) -> (needs : List (Need cs)) -> CteNeed cs
  PlainCteNeed : (name : SqlIdent) -> (query : SelectStmt 0) -> CteNeed cs
  RecursiveCteNeed : (name : SqlIdent) -> (cols : List SqlIdent) -> (base : SelectCore 0) -> (step : SelectCore 0) -> CteNeed cs

||| One statement of a law: either a direct scan over one stage (`DirectCore`, optionally inner-joined with `joins` for
||| multi-table derived arms, holding table probes and at most the 1-row parameter stage) or a windowed multi-CTE
||| statement (`WindowCore`, replacing every single-table multi-row stage-to-stage comparison with Sort + WindowAgg so
||| O(s^2) nested loops are unrepresentable even under planAdvice "off" and force_generic_plan).
public export
data Core : CheckedSchema -> Type where
  DirectCore : (grp : Nat) -> (rank : SqlExpr 0 NotNull) -> (law : Nat) -> (certain : Bool) -> (key : SqlExpr 0 NotNull)
            -> (stage : Stage (rosterOf (envOf cs))) -> (keeps : List (SqlExpr 0 NotNull))
            -> (joins : List (JoinNeed cs)) -> (needs : List (Need cs)) -> Core cs
  WindowCore : (grp : Nat) -> (law : Nat) -> (ctes : List (CteNeed cs)) -> (source : SqlIdent)
            -> (doc : SqlExpr 0 NotNull) -> (rank : SqlExpr 0 NotNull) -> (key : SqlExpr 0 NotNull) -> (certain : SqlExpr 0 NotNull)
            -> (keeps : List (SqlExpr 0 NotNull)) -> (needs : List (Need cs)) -> Core cs

plainCore : Nat -> SqlExpr 0 NotNull -> Nat -> Bool -> SqlExpr 0 NotNull -> Stage (rosterOf (envOf cs))
         -> List (SqlExpr 0 NotNull) -> List (Need cs) -> Core cs
plainCore grp rank law cert key st keeps needs = DirectCore grp rank law cert key st keeps [] needs

-- A probe's alias, by its path in its statement (each step's place, 1-based, so no path spells x's l_0).
aliasAt : List Nat -> SqlIdent
aliasAt path = spell (LowerAlias (cast (foldl (\acc, n => acc * 100 + n + 1) (the Nat 0) path)))

-- WindowCore CTE and subquery aliases (disjoint from l__0..l__95, rankAlias/settleAlias, and aliasAt paths).
armCteAlias : Nat -> SqlIdent
armCteAlias i = spell (LowerAlias (2000 + cast i))

winCteAlias : Nat -> SqlIdent
winCteAlias i = spell (LowerAlias (3000 + cast i))

winSubAlias : Nat -> SqlIdent
winSubAlias i = spell (LowerAlias (3010 + cast i))

-- Positional column labels inside WindowCore CTEs and internal window subqueries.
fcol : Nat -> SqlIdent
fcol i = spell (FenceColumn (cast i))

int8 : Integer -> SqlExpr 0 NotNull
int8 n = ECast (ELit (LitInt n)) (TyBuiltin TInt8)

asInt8 : SqlExpr 0 NotNull -> SqlExpr 0 NotNull
asInt8 e = ECast e (TyBuiltin TInt8)

-- Sentinels strictly outside every int4 value (INT4_MIN = -2147483648, INT4_MAX = 2147483647).
minDocSentinel, maxDocSentinel : SqlExpr 0 NotNull
minDocSentinel = int8 (-2147483649)
maxDocSentinel = int8 2147483648

andAll : List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
andAll [] = ELit (LitBool True)
andAll (x :: xs) = foldl (EBinOp OpAnd) x xs

private
NE : Type -> Type
NE = Grizzle.Base.Prelude.NonEmpty

colsFrom : Nat -> NE a -> NE SqlIdent
colsFrom start (MkNonEmpty _ xs) = MkNonEmpty (fcol start) (go (S start) xs)
  where
    go : Nat -> List a -> List SqlIdent
    go _ [] = []
    go k (_ :: ys) = fcol k :: go (S k) ys

listColsFrom : Nat -> List a -> List SqlIdent
listColsFrom _ [] = []
listColsFrom k (_ :: xs) = fcol k :: listColsFrom (S k) xs

neLen : NE a -> Nat
neLen (MkNonEmpty _ xs) = S (length xs)

selectAs : SqlExpr 0 NotNull -> SqlIdent -> SelectItem 0
selectAs e l = SelectExpr e (Labelled l)

selectList : NE (SqlExpr 0 NotNull) -> NE SqlIdent -> List (SelectItem 0)
selectList es ls = zipWith selectAs (neToList es) (neToList ls)

selectListL : List (SqlExpr 0 NotNull) -> List SqlIdent -> List (SelectItem 0)
selectListL es ls = zipWith selectAs es ls

neCols : SqlIdent -> NE SqlIdent -> NE (SqlExpr 0 NotNull)
neCols a = neMap (col a)

selectSelf : SqlIdent -> SqlIdent -> SelectItem 0
selectSelf a c = selectAs (col a c) c

selectSelves : SqlIdent -> List SqlIdent -> List (SelectItem 0)
selectSelves a = map (selectSelf a)

selectSelvesNE : SqlIdent -> NE SqlIdent -> List (SelectItem 0)
selectSelvesNE a ls = selectSelves a (neToList ls)

emptyTextLit : SqlExpr 0 NotNull
emptyTextLit = ECast (ELit (LitText (pgText ""))) (TyBuiltin TText)

plainSel : List1 (SelectItem 0) -> FromItem 0 -> WhereClause 0 -> SelectStmt 0
plainSel items from wh = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items [from] wh [] NoHaving)) [] NoLimit NoOffset

flagOrder : SqlExpr 0 NotNull -> List (OrderItem 0) -> List1 (OrderItem 0)
flagOrder cond rest = MkOrderItem (ECase ((cond, int4 0) ::: []) (int4 1)) SortAsc ::: rest

firstCols : SqlIdent -> List (SqlExpr 0 NotNull) -> List1 (OrderItem 0) -> NE SqlIdent -> NE SqlIdent -> List (SelectItem 0)
firstCols a part ord srcLs dstLs =
  zipWith (\s, d => selectAs (ERunning (RunFirst (col a s)) part ord) d) (neToList srcLs) (neToList dstLs)

rowWithDoc : SqlExpr 0 NotNull -> NE (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
rowWithDoc d ps = rowOf (MkNonEmpty d (neToList ps))

unionBody : List1 (SelectCore 0) -> SelectBody 0
unionBody (c ::: []) = BodySingle c
unionBody (c ::: (d :: ds)) = BodyUnion UnionAll c (d ::: ds)

unionSelect : List1 (SelectCore 0) -> SelectStmt 0
unionSelect cs = MkSelectStmt [] (unionBody cs) [] NoLimit NoOffset

-- No rank: a law met over the whole statement.
unranked : SqlExpr 0 NotNull
unranked = ECast (ELit (LitInt 0)) (TyBuiltin TInt8)

-- A competitor's or a parent's staged rows (under y) among the documents up to x's, by where they stand: any staged
-- one, a settled one or x's own, an unsettled earlier one, a settled earlier one, x's own.
data Among = UpToOwn | Earlier | SettledOrOwn | UnsettledEarlier | SettledEarlier | OwnDocument

amongOf : Stages r -> SqlIdent -> SqlExpr 0 NotNull -> Among -> List (SqlExpr 0 NotNull)
amongOf sts y dx among =
  let dy = col y sts.document
      sy = col y sts.settled in
  case among of
    UpToOwn => [lte dy dx]
    Earlier => [lt dy dx]
    SettledOrOwn => [lte dy dx, EBinOp OpOr sy (eq dy dx)]
    UnsettledEarlier => [lt dy dx, notE sy]
    SettledEarlier => [lt dy dx, sy]
    OwnDocument => [eq dy dx]

-- A table's row under an alias: attribute i of its heading its column; it reads no parameter, claim or time (a source's
-- keep and columns are a stored relation's, row-local).
tableRow : CatalogRender r -> Heading r -> SqlIdent -> StatementSpelling r 0
tableRow cat bh a = MkStmtSpelling column
                      (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
                      (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
                      (\_ => ice (Missed (LookupMember MParameter WholeInstallation)))
                      (\_ => ice (Missed (LookupMember MBinding WholeInstallation)))
                      (ice (Missed (LookupMember MBinding WholeInstallation)))
  where
    column : Nat -> Nat -> Outcome (SqlExpr 0 NotNull)
    column Z i = mapOutcome (\at => ECol a (cat.catAttribute at.attributeName)) (atPos WholeInstallation bh.attributes i)
    column (S _) _ = ice (PastItsEnd MColumn WholeInstallation)

-- A relation's column at a position of its heading.
columnAtPos : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation) -> Nat -> Outcome (Column cs rg)
columnAtPos cs rg p = atPos (SubjectRelation (declName (envOf cs) rg)) (neToList (columns cs rg)) p

-- A projection's term: a column of its row (its position), or a computed term.
data ProjTerm = PlainColumn Nat | ComputedTerm

-- The positions a projection reads plainly at `ps` (each a column of its one row): a seek binds columns, never a term.
plainAt : Proj {r} [bh] fs -> NonEmpty Nat -> Outcome (NonEmpty Nat)
plainAt cols (MkNonEmpty p ps) = mapOutcome (\(q, qs) => MkNonEmpty q qs) (both (one p) (gatherAll one ps))
  where
    terms : Proj {r} [bh] gs -> List ProjTerm
    terms ProjNil = []
    terms (ProjCons (ECol _ c) rest) = PlainColumn (colPos c) :: terms rest
    terms (ProjCons _ rest) = ComputedTerm :: terms rest
    one : Nat -> Outcome Nat
    one q = andThen (atPos WholeInstallation (terms cols) q) $ \t => case t of
      PlainColumn c => Done c
      ComputedTerm => Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented LoadWrite)) [])

-- A source's rows (under `a`) and its columns' terms: a table's as a table need's relation, bound columns' positions
-- and keep; a staged one's as its stage, keeps and terms.
data SourceAt : (0 r : Roster) -> Type where
  TableAt : (base : QualName) -> (table : QualIdent) -> (keep : List (SqlExpr 0 NotNull)) -> (cols : List (SqlExpr 0 NotNull))
         -> (plain : NonEmpty Nat -> Outcome (NonEmpty Nat)) -> SourceAt r
  StagedAt : (stage : Stage r) -> (keeps : List (SqlExpr 0 NotNull)) -> (cols : List (SqlExpr 0 NotNull)) -> (writer : Ins r) -> SourceAt r

sourceAt : Stages r -> SqlIdent -> Source r h -> Outcome (SourceAt r)
sourceAt sts a (FromTable q t bh keep cols) =
  let rd = MkSqlRender sts.catalogue (tableRow sts.catalogue bh a) in
  mapOutcome (\(ks, cs) => TableAt q t ks cs (plainAt cols)) (both (gatherAll (exprSql rd) keep) (projSql rd cols))
sourceAt sts a (FromWriter hw w keep cols) =
  andThen (stagedRows sts a (hw ** w)) $ \x =>
  let rd = render sts x.stage a in
  mapOutcome (\(ks, cs) => StagedAt x.stage (map holdsOf x.keeps ++ ks) cs (hw ** w)) (both (gatherAll (exprSql rd) keep) (projSql rd cols))
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)

-- A guard term's spelling: its probed row the guarded relation's table row under `probe`, the input row (or a binding
-- row's input column) the staged row `input` spells, every parameter, claim and the transaction time as `over` spells
-- them (the staged row's spelling for a guard over the input row, the parameter stage's for one over the parameters).
guardRender : Stages r -> (over : StatementSpelling r 0) -> (input : StatementSpelling r 0) -> SqlIdent -> Heading r -> List GuardRow -> SqlRender r 0
guardRender sts over input probe ph rows =
  MkSqlRender sts.catalogue (MkStmtSpelling column over.stmtScalarParam over.stmtRowsParam over.stmtPageParam over.stmtClaim over.stmtTransactionTime)
  where
    column : Nat -> Nat -> Outcome (SqlExpr 0 NotNull)
    column row j = case indexList row rows of
      Found ProbedRow => mapOutcome (\a => ECol probe (sts.catalogue.catAttribute a.attributeName)) (atPos WholeInstallation ph.attributes j)
      Found InputRow => input.stmtColumn 0 j
      Found (BindingRow cols) => case indexList j cols of
        Found (InputColumn k) => input.stmtColumn 0 k
        Found ReadColumn => ice (Missed (LookupMember MColumn WholeInstallation))
        Missing => ice (PastItsEnd MColumn WholeInstallation)
      Found UnreadRow => ice (PastItsEnd MRow WholeInstallation)
      Missing => ice (PastItsEnd MRow WholeInstallation)

-- A guard as a table need under `probe`: its relation sought by its bound key columns, kept by its residual.
guardNeed : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> (over, input : StatementSpelling (rosterOf (envOf cs)) 0) -> SqlIdent
         -> LoadGuard (rosterOf (envOf cs)) -> Outcome (Need cs)
guardNeed cs sts over input probe g = case relationNamed cs g.relation of
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation g.relation)))
  Found rg =>
    let rd = guardRender sts over input probe g.heading g.rows in
    andThen (gatherAll (\(p, MkAnyExpr _ e) => both (columnAtPos cs rg p) (exprSql rd e)) (neToList g.bound)) $ \bound =>
    mapOutcome (\res => TableNeed g.ask rg (sts.catalogue.catTable g.relation) probe bound res) (gatherAll (exprSql rd) g.residual)

||| The guards of an insert's staged row under `a` (Plan.Catalogue's LoadGuard), as the needs of the statement reading
||| that row: each over the input row a table need sought by the row's terms; those over the load's parameters below
||| one need of the parameter stage's row of this transaction (aliases from `path`), each sought by that row's columns,
||| so every seek is a join of the statement's plan. An unguarded insert's rows need none.
guardNeeds : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> List Nat -> SqlIdent -> Ins (rosterOf (envOf cs)) -> Outcome (List (Need cs))
guardNeeds cs sts path a (_ ** w) = case w.guards of
  [] => Done []
  gs@(_ :: _) =>
    andThen (sts.stageOf w.rows) $ \st =>
    let input = st.row a
        overRow = filter (\g => case g.scope of { OverInputRow => True; OverParameters => False }) gs
        overParams = filter (\g => case g.scope of { OverInputRow => False; OverParameters => True }) gs in
    andThen (gatherAll (\(i, g) => guardNeed cs sts input input (aliasAt (path ++ [70 + i])) g) (numberedFrom 0 overRow)) $ \rows =>
    case (overParams, sts.params) of
      ([], _) => Done rows
      (_ :: _, NoParamsStage) => ice (Missed (LookupMember MParameter WholeInstallation))
      (_ :: _, ParamsRow ps) =>
        let s = aliasAt (path ++ [80])
            xact = spell (Fixed XactColumn) in
        mapOutcome (\below => rows ++ [StageNeed Holding ps s [eq (col s xact) (col a xact)] below])
          (gatherAll (\(i, g) => guardNeed cs sts (ps.row s) input (aliasAt (path ++ [80, i])) g) (numberedFrom 0 overParams))

-- A table need of relation `q` at an alias: its key columns at positions bound to `vals`, then `residual`.
tableNeed : (cs : CheckedSchema) -> LawAsk -> QualName -> QualIdent -> SqlIdent -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull)
         -> List (SqlExpr 0 NotNull) -> Outcome (Need cs)
tableNeed cs k q t a ps vals residual = case relationNamed cs q of
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
  Found rg => mapOutcome (\cs' => TableNeed k rg t a (zip cs' (neToList vals)) residual) (gatherAll (columnAtPos cs rg) (neToList ps))

-- A table source's rows at `path` holding `vals` at `pairs`'s parent readings. Plain parent columns become `TableNeed`
-- seek bindings (`bound`) or `ImportNeed` key equalities; any parent-side `AsSumField` pair becomes a residual equality
-- (the parent arm-tag guard is already in `keep`). An inclusion whose parent side reads ONLY `AsSumField` columns has no
-- B-tree seek column and is refused cleanly (`NotImplemented LoadWrite`).
tableHoldingNeed : (cs : CheckedSchema) -> {0 h : Heading (rosterOf (envOf cs))} -> Stages (rosterOf (envOf cs))
                -> JsonPath -> (ph : Heading (rosterOf (envOf cs))) -> List Nat -> LawAsk
                -> NonEmpty ProbePair -> NonEmpty (SqlExpr 0 NotNull) -> Source (rosterOf (envOf cs)) h -> Outcome (Need cs)
tableHoldingNeed cs sts at ph path k pairs vals src =
  let a = aliasAt path
      paired = zip (neToList pairs) (neToList vals)
      plainPaired = concatMap pickPlain paired
      sumPaired = concatMap pickSum paired in
  case plainPaired of
    [] => Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented LoadWrite)) [])
    ((p0, v0) :: pRest) =>
      let pPos = MkNonEmpty p0 (map fst pRest)
          pVals = MkNonEmpty v0 (map snd pRest) in
      andThen (sourceAt sts a src) $ \s => case s of
        TableAt q t keep _ plain =>
          andThen (plain pPos) $ \pp =>
          case relationNamed cs q of
            Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
            Found rg =>
              andThen (gatherAll (sumEq rg plain) sumPaired) $ \sumEqs =>
              let resKeep = keep ++ sumEqs in
              case definition cs rg of
                ImportedFrom _ => case lookupMap q sts.lawImports of
                  Found (MkImportTarget view (SeeksKey pubIx _) barrier) =>
                    andThen (gatherAll (columnAtPos cs rg) (neToList pp)) $ \cols =>
                    let eqs = zipWith (\c, v => eq (ECol a (sts.catalogue.catAttribute (Authored (columnName cs c)))) v) cols (neToList pVals)
                        fence = aliasAt (path ++ [90]) in
                    Done (ImportNeed k q view pubIx a fence (eqs ++ resKeep) barrier)
                  _ => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
                _ => tableNeed cs k q t a pp pVals resKeep
        StagedAt _ _ _ _ => ice (Unproduced ShapeNotProjecting WholeInstallation)
  where
    pickPlain : (ProbePair, SqlExpr 0 NotNull) -> List (Nat, SqlExpr 0 NotNull)
    pickPlain (pp, v) = case pp.parentRead of
      AsSumField _ _ => []
      _ => [(pp.parentAt, v)]

    pickSum : (ProbePair, SqlExpr 0 NotNull) -> List (Nat, Desc.Name, Desc.Name, SqlExpr 0 NotNull)
    pickSum (pp, v) = case pp.parentRead of
      AsSumField tg fl => [(pp.parentAt, tg, fl, v)]
      _ => []

    sumEq : (rg : Decl (envOf cs) KRelation) -> (NonEmpty Nat -> Outcome (NonEmpty Nat))
         -> (Nat, Desc.Name, Desc.Name, SqlExpr 0 NotNull) -> Outcome (SqlExpr 0 NotNull)
    sumEq rg plain (pos, tg, fl, v) =
      andThen (plain (MkNonEmpty pos [])) $ \pp =>
      andThen (columnAtPos cs rg (neHead pp)) $ \c =>
      andThen (atPos WholeInstallation ph.attributes pos) $ \att =>
      mapOutcome (\pf => eq pf v)
        (sts.catalogue.catSums.sumField att.attributeTy (ECol (aliasAt path) (sts.catalogue.catAttribute (Authored (columnName cs c)))) tg fl)

-- A table source's rows at `path` holding `ks` at the key with another row at `others` (x's there: `qs`).
tableOtherNeed : (cs : CheckedSchema) -> {h : Heading (rosterOf (envOf cs))} -> Stages (rosterOf (envOf cs)) -> List Nat -> NonEmpty Nat -> NonEmpty Nat
              -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> Source (rosterOf (envOf cs)) h -> Outcome (Need cs)
tableOtherNeed cs {h} sts path key others ks qs src =
  let a = aliasAt path in
  andThen (sourceAt sts a src) $ \s => case s of
    TableAt q t keep cols plain =>
      andThen (plain key) $ \pk => andThen (atEach WholeInstallation cols others) $ \tq =>
      tableNeed cs Holding q t a pk ks (keep ++ [rowDiffers cs h others tq qs])
    StagedAt _ _ _ _ => ice (Unproduced ShapeNotProjecting WholeInstallation)

-- A key's condition over an insert's row (under alias a), through its stored row: none for a UNIQUE, a partial key's.
keptOver : Stages r -> Stage r -> SqlIdent -> Ins r -> (th : Heading r) -> List (Expr {r} [th] TyBool) -> Outcome (List (SqlExpr 0 NotNull))
keptOver _ _ _ _ _ [] = Done []
keptOver sts st a (hw ** w) th keep =
  andThen (throughRow hw w th) $ \sigma => gatherAll (exprSql (render sts st a) . substExpr sigma) keep

-- Whether a parent source's rows of the child's own document count, as the per-call write judges the inclusion: at
-- commit every change's, at an insert only those of changes up to the child's.
ownCounts : Judged -> Source r h -> Bool
ownCounts AtCommit _ = True
ownCounts (AtInsertOf c) (FromWriter _ w _ _) = w.change <= c
ownCounts (AtInsertOf _) (FromTable _ _ _ _ _) = True

isWriter : Source r h -> Bool
isWriter (FromWriter _ _ _ _) = True
isWriter (FromTable _ _ _ _ _) = False

-- x's staged rows of an insert: its stage and the conditions keeping them.
xOf : Stages r -> Ins r -> Outcome (Stage r, List (SqlExpr 0 NotNull))
xOf sts w = mapOutcome (\x => (x.stage, map holdsOf x.keeps)) (stagedRows sts aliasX w)
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)

------------------------------------------------------------------------------------------------------------------------
-- Multi-table derived arms: join ordering, sublinks and multi-document bounds

record NormArm (0 r : Roster) (h : Heading r) where
  constructor MkNormArm
  {0 out : List (Heading r)}
  atoms : BaseAtoms r [] out
  keep : List (Expr {r} out TyBool)
  antis : List (LoadAnti r out)
  cols : Proj {r} out (attributes h)

normArm : LoadArm {r} h -> NormArm r h
normArm (SingleArm base bh keep cols) = MkNormArm (BaseSnoc BaseNil base bh) keep [] cols
normArm (MultiArm atoms keep antis cols) = MkNormArm atoms keep antis cols

record AtomInfo (0 r : Roster) where
  constructor MkAtomInfo
  rowIdx : Nat
  base : QualName
  heading : Heading r

baseAtomList : BaseAtoms r cenv out -> List (AtomInfo r)
baseAtomList = go 0
  where
    go : {0 mid : List (Heading r)} -> Nat -> BaseAtoms r cenv mid -> List (AtomInfo r)
    go _ BaseNil = []
    go i (BaseSnoc rest q h) = MkAtomInfo i q h :: go (S i) rest

data AtomSrc : (0 r : Roster) -> Type where
  SrcTable : (base : QualName) -> (hd : Heading r) -> AtomSrc r
  SrcWriter : (writer : Ins r) -> AtomSrc r

isSrcWriter : AtomSrc r -> Bool
isSrcWriter (SrcWriter _) = True
isSrcWriter (SrcTable _ _) = False

atomAssignments : List (Ins r) -> List (AtomInfo r) -> List (List (Nat, AtomSrc r))
atomAssignments _ [] = [[]]
atomAssignments ins (a :: rest) =
  let choices = SrcTable a.base a.heading :: map SrcWriter (writersOf a.base ins)
      tails = atomAssignments ins rest in
  concatMap (\c => map (\t => (a.rowIdx, c) :: t) tails) choices

multiAlias : Nat -> SqlIdent
multiAlias n = spell (LowerAlias (cast n))

multiHoldsOf : Conjunct 0 -> SqlExpr 0 NotNull
multiHoldsOf (Holds e) = e
multiHoldsOf _ = ELit (LitBool True)

multiGuardNeeds : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> Nat -> SqlIdent -> Ins (rosterOf (envOf cs))
               -> Outcome (List (Need cs), Nat)
multiGuardNeeds cs sts next a (_ ** w) = case w.guards of
  [] => Done ([], next)
  gs@(_ :: _) =>
    andThen (sts.stageOf w.rows) $ \st =>
    let input = st.row a
        overRow = filter (\g => case g.scope of { OverInputRow => True; OverParameters => False }) gs
        overParams = filter (\g => case g.scope of { OverInputRow => False; OverParameters => True }) gs in
    andThen (goGuards input input next overRow) $ \(rows, n1) =>
    case (overParams, sts.params) of
      ([], _) => Done (rows, n1)
      (_ :: _, NoParamsStage) => ice (Missed (LookupMember MParameter WholeInstallation))
      (_ :: _, ParamsRow ps) =>
        let s = multiAlias n1
            xact = spell (Fixed XactColumn) in
        mapOutcome (\(below, n2) => (rows ++ [StageNeed Holding ps s [eq (col s xact) (col a xact)] below], n2))
          (goGuards (ps.row s) input (S n1) overParams)
  where
    goGuards : StatementSpelling (rosterOf (envOf cs)) 0 -> StatementSpelling (rosterOf (envOf cs)) 0 -> Nat
            -> List (LoadGuard (rosterOf (envOf cs))) -> Outcome (List (Need cs), Nat)
    goGuards _ _ n [] = Done ([], n)
    goGuards over input n (g :: rest) =
      andThen (guardNeed cs sts over input (multiAlias n) g) $ \gd =>
      mapOutcome (\(more, n') => (gd :: more, n')) (goGuards over input (S n) rest)

multiRowSpelling : List (List (SqlExpr 0 NotNull)) -> StatementSpelling r 0
multiRowSpelling rows = MkStmtSpelling column
                          (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
                          (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
                          (\_ => ice (Missed (LookupMember MParameter WholeInstallation)))
                          (\_ => ice (Missed (LookupMember MBinding WholeInstallation)))
                          (ice (Missed (LookupMember MBinding WholeInstallation)))
  where
    column : Nat -> Nat -> Outcome (SqlExpr 0 NotNull)
    column r c = andThen (atPos WholeInstallation rows r) (\cs => atPos WholeInstallation cs c)

record BoundAtom (cs : CheckedSchema) where
  constructor MkBoundAtom
  rowIdx : Nat
  alias : SqlIdent
  src : AtomSrc (rosterOf (envOf cs))
  rowCols : List (SqlExpr 0 NotNull)
  stageKeeps : List (SqlExpr 0 NotNull)
  stageRef : Maybe (Stage (rosterOf (envOf cs)))
  guards : List (Need cs)

bindOneAtom : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> Nat -> SqlIdent -> Maybe (SqlExpr 0 NotNull, Among)
           -> (Nat, AtomSrc (rosterOf (envOf cs))) -> Outcome (BoundAtom cs, Nat)
bindOneAtom cs sts next a _ (idx, s@(SrcTable _ hd)) =
  let cols = map (\at => ECol a (sts.catalogue.catAttribute at.attributeName)) hd.attributes in
  Done (MkBoundAtom idx a s cols [] Nothing [], next)
bindOneAtom cs sts next a maybeAmong (idx, s@(SrcWriter w@(hw ** ins))) =
  andThen (stagedRows sts a w) $ \sr =>
  andThen (projSql (render sts sr.stage a) ins.full) $ \cols =>
  andThen (multiGuardNeeds cs sts next a w) $ \(gs, next') =>
  let amConds = case maybeAmong of
        Nothing => []
        Just (dx, am) => amongOf sts a dx am in
  Done (MkBoundAtom idx a s cols (map multiHoldsOf sr.keeps ++ amConds) (Just sr.stage) gs, next')

record EqSide where
  constructor MkEqSide
  sideRows : List Nat
  plainCol : Maybe (Nat, Nat)
  sideSql : SqlExpr 0 NotNull

record AnalyzedPred where
  constructor MkAnalyzedPred
  mentions : List Nat
  eqSides : Maybe (EqSide, EqSide)
  sql : SqlExpr 0 NotNull

shiftSide : Nat -> EqSide -> EqSide
shiftSide k s = MkEqSide (map (+ k) s.sideRows) (map (\(r, c) => (r + k, c)) s.plainCol) s.sideSql

shiftPred : Nat -> AnalyzedPred -> AnalyzedPred
shiftPred k p = MkAnalyzedPred (map (+ k) p.mentions) (map (\(a, b) => (shiftSide k a, shiftSide k b)) p.eqSides) p.sql

mutual
  flattenAnd : Expr {r} ctx TyBool -> List (Expr {r} ctx TyBool)
  flattenAnd (EAnd a b rs) = flattenAnd a ++ flattenAnd b ++ flattenAndList rs
  flattenAnd e = [e]

  flattenAndList : List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool)
  flattenAndList [] = []
  flattenAndList (x :: xs) = flattenAnd x ++ flattenAndList xs

maskRows : ThinMask -> Nat -> List Nat
maskRows m n = go 0 n
  where
    go : Nat -> Nat -> List Nat
    go _ Z = []
    go i (S k) = if maskHas m i then i :: go (S i) k else go (S i) k

plainColOf : Expr {r} ctx t -> Maybe (Nat, Nat)
plainColOf (ECol r c) = Just (rowPos r, colPos c)
plainColOf _ = Nothing

hashableEqTy : ScalarTy r -> Bool
hashableEqTy (TyVector _ _) = False
hashableEqTy (TySearch _) = False
hashableEqTy (TyPattern _) = False
hashableEqTy (TySet _) = True
hashableEqTy _ = True

analyzeExpr : Nat -> SqlRender r 0 -> Expr {r} ctx TyBool -> Outcome AnalyzedPred
analyzeExpr totalRows rd e =
  let ms = maskRows (exprMask e) totalRows in
  andThen (exprSql rd e) $ \s => case equalityRead e of
    EqualityOf lhs rhs =>
      if hashableEqTy (exprTy lhs)
        then andThen (exprSql rd lhs) $ \ls =>
             mapOutcome (\rs => MkAnalyzedPred ms (Just (MkEqSide (maskRows (exprMask lhs) totalRows) (plainColOf lhs) ls,
                                                         MkEqSide (maskRows (exprMask rhs) totalRows) (plainColOf rhs) rs)) s)
               (exprSql rd rhs)
        else Done (MkAnalyzedPred ms Nothing s)
    NotAnEquality => Done (MkAnalyzedPred ms Nothing s)

analyzeExprs : Nat -> SqlRender r 0 -> List (Expr {r} ctx TyBool) -> Outcome (List AnalyzedPred)
analyzeExprs totalRows rd es = gatherAll (analyzeExpr totalRows rd) (concatMap flattenAnd es)

projAtPos : (h : Heading r) -> Proj {r} ctx (attributes h) -> Nat -> Lookup (AnyExpr {r} ctx)
projAtPos h p pos = case lookupColAt h pos of
  ColFound t (MkColIx pos' _ prf) => Found (MkAnyExpr t (projAt p pos' prf))
  ColMissing => Missing

isHashJoinEq : List Nat -> List Nat -> AnalyzedPred -> Bool
isHashJoinEq inner outer p = case p.eqSides of
  Nothing => False
  Just (s1, s2) =>
    let oneWay = \a, b =>
          not (null a.sideRows) && all (\i => elem i inner) a.sideRows
          && not (null b.sideRows) && all (\i => elem i outer) b.sideRows
    in oneWay s1 s2 || oneWay s2 s1

isPredReady : Nat -> List Nat -> AnalyzedPred -> Bool
isPredReady r avail p = elem r p.mentions && all (\i => elem i (r :: avail)) p.mentions

extractTableBound : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation) -> Nat -> List Nat -> List AnalyzedPred
                 -> Outcome (List (Column cs rg, SqlExpr 0 NotNull), List (SqlExpr 0 NotNull), Bool)
extractTableBound cs rg r avail preds = go [] [] False preds
  where
    tryBind : List (Column cs rg, SqlExpr 0 NotNull) -> Nat -> EqSide -> Outcome (Maybe (Column cs rg, SqlExpr 0 NotNull, Bool))
    tryBind acc cPos other =
      if all (\i => i /= r && elem i avail) other.sideRows
        then andThen (columnAtPos cs rg cPos) $ \col =>
             if not (elem col (map fst acc)) && columnsFitBtree cs (col :: map fst acc)
               then Done (Just (col, other.sideSql, not (null other.sideRows)))
               else Done Nothing
        else Done Nothing
    go : List (Column cs rg, SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull) -> Bool -> List AnalyzedPred
      -> Outcome (List (Column cs rg, SqlExpr 0 NotNull), List (SqlExpr 0 NotNull), Bool)
    go accB accR hasAvail [] = Done (reverse accB, reverse accR, hasAvail)
    go accB accR hasAvail (p :: ps) = case p.eqSides of
      Just (s1, s2) =>
        let try1 = case s1.plainCol of
              Just (r', cPos) => if r' == r then tryBind accB cPos s2 else Done Nothing
              Nothing => Done Nothing in
        andThen try1 $ \res1 => case res1 of
          Just (col, val, usesAvail) => go ((col, val) :: accB) accR (hasAvail || usesAvail) ps
          Nothing =>
            let try2 = case s2.plainCol of
                  Just (r', cPos) => if r' == r then tryBind accB cPos s1 else Done Nothing
                  Nothing => Done Nothing in
            andThen try2 $ \res2 => case res2 of
              Just (col, val, usesAvail) => go ((col, val) :: accB) accR (hasAvail || usesAvail) ps
              Nothing => go accB (p.sql :: accR) hasAvail ps
      Nothing => go accB (p.sql :: accR) hasAvail ps

-- Candidate placement priority: 0 = table bound by `avail` or stage equi-joined to `placed`; 1 = table bound by
-- literal or stage non-equi; 2 = unbound table (cannot be placed yet).
evalCandidate : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> List Nat -> List Nat -> List AnalyzedPred -> BoundAtom cs
             -> Outcome (Nat, Maybe (JoinNeed cs, List AnalyzedPred))
evalCandidate cs sts avail placed preds atom =
  let (ready, rest) = partition (isPredReady atom.rowIdx avail) preds in
  case atom.src of
    SrcTable q _ => case relationNamed cs q of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
      Found rg =>
        andThen (extractTableBound cs rg atom.rowIdx avail ready) $ \(bound, res, usesAvail) =>
        case bound of
          [] => Done (2, Nothing)
          (_ :: _) =>
            let prio = if usesAvail then 0 else 1 in
            Done (prio, Just (JoinTableNeed rg (sts.catalogue.catTable q) atom.alias bound res, rest))
    SrcWriter _ => case atom.stageRef of
      Nothing => ice (Unproduced ShapeNotProjecting WholeInstallation)
      Just st =>
        let equi = any (isHashJoinEq [atom.rowIdx] placed) ready
            prio = if equi then 0 else 1 in
        Done (prio, Just (JoinStageNeed st atom.alias equi (atom.stageKeeps ++ map (.sql) ready), rest))

loadWriteRefused : JsonPath -> Outcome a
loadWriteRefused at = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented LoadWrite)) [])

-- Greedily order `remaining` atoms so every base table is bound by at least one B-tree-fitting equality and staged
-- partners prefer equi-joins (`HASH_JOIN`) over `NESTED_LOOP_MATERIALIZE`.
planJoinOrder : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> (avail : List Nat) -> (placed : List Nat)
             -> List (BoundAtom cs) -> List AnalyzedPred -> Outcome (List (JoinNeed cs), List AnalyzedPred)
planJoinOrder cs sts at avail0 placed0 atoms0 preds0 = go (length atoms0) avail0 placed0 atoms0 preds0
  where
    pickBest : List Nat -> List Nat -> List AnalyzedPred -> List (BoundAtom cs)
            -> Outcome (Maybe (BoundAtom cs, JoinNeed cs, List AnalyzedPred))
    pickBest _ _ _ [] = Done Nothing
    pickBest av pl ps xs =
      andThen (gatherAll (\a => mapOutcome (\r => (a, r)) (evalCandidate cs sts av pl ps a)) xs) $ \scored =>
      let bestOf = \target => findFirst (\(_, (pr, j)) => pr == target && isJust j) scored in
      case bestOf 0 of
        Found (a, (_, Just (jn, rest))) => Done (Just (a, jn, rest))
        _ => case bestOf 1 of
          Found (a, (_, Just (jn, rest))) => Done (Just (a, jn, rest))
          _ => Done Nothing
      where
        isJust : Maybe a -> Bool
        isJust (Just _) = True
        isJust Nothing = False

    go : Nat -> List Nat -> List Nat -> List (BoundAtom cs) -> List AnalyzedPred
      -> Outcome (List (JoinNeed cs), List AnalyzedPred)
    go _ _ _ [] preds = Done ([], preds)
    go Z _ _ (_ :: _) _ = loadWriteRefused at
    go (S fuel) av pl rem preds =
      andThen (pickBest av pl preds rem) $ \picked => case picked of
        Nothing => loadWriteRefused at
        Just (atom, jn, restPreds) =>
          let rem' = filter (\x => x.rowIdx /= atom.rowIdx) rem in
          mapOutcome (\(more, left) => (jn :: more, left))
            (go fuel (atom.rowIdx :: av) (atom.rowIdx :: pl) rem' restPreds)

-- Build one `[NOT] EXISTS` multi-relation sublink (`GroupNeed`) for `innerAtoms` (row indices `0 .. m-1`) against
-- outer row indices `outerIdxs`, with predicates `preds` and nested probes `extraBelow`.
planSublink : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> LawAsk
           -> List (BoundAtom cs) -> List Nat -> List AnalyzedPred -> List (Need cs) -> Outcome (Need cs)
planSublink cs sts at ask innerAtoms outerIdxs preds extraBelow =
  let hasStaged = any (\a => isSrcWriter a.src) innerAtoms
      innerIdxs = map (.rowIdx) innerAtoms
      stageGuards = concatMap (.guards) innerAtoms in
  if hasStaged
    then case findFirst (\a => isSrcWriter a.src) innerAtoms of
      Missing => ice (Unproduced ShapeNotProjecting WholeInstallation)
      Found leadAtom => case leadAtom.stageRef of
        Nothing => ice (Unproduced ShapeNotProjecting WholeInstallation)
        Just st =>
          let (localLead, rest0) = partition (\p => all (\i => i == leadAtom.rowIdx) p.mentions) preds
              leadJoin = JoinStageNeed st leadAtom.alias False (leadAtom.stageKeeps ++ map (.sql) localLead)
              remAtoms = filter (\a => a.rowIdx /= leadAtom.rowIdx) innerAtoms in
          andThen (planJoinOrder cs sts at [leadAtom.rowIdx] [leadAtom.rowIdx] remAtoms rest0) $ \(partners, outerPreds) =>
          let method = if any (isHashJoinEq innerIdxs outerIdxs) outerPreds then HashJoinTag else NestedLoopMaterializeTag in
          Done (GroupNeed ask leadJoin partners method (map (.sql) outerPreds) (stageGuards ++ extraBelow))
    else
      -- Pure base-table sublink: must correlate with at least one outer row so PostgreSQL pulls it up into the join tree.
      if not (any (\p => any (\i => elem i outerIdxs) p.mentions) preds)
        then loadWriteRefused at
        else
          andThen (planJoinOrder cs sts at outerIdxs [] innerAtoms preds) $ \(joins, remPreds) => case joins of
            [] => loadWriteRefused at
            (leadJoin :: partnerJoins) =>
              Done (GroupNeed ask leadJoin partnerJoins NestedLoopPlainTag (map (.sql) remPreds) extraBelow)

bindInnerAtoms : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> Nat -> Maybe (SqlExpr 0 NotNull, Among)
              -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Outcome (List (BoundAtom cs), Nat)
bindInnerAtoms _ _ next _ [] = Done ([], next)
bindInnerAtoms cs sts next among (x :: xs) =
  andThen (bindOneAtom cs sts (S next) (multiAlias next) among x) $ \(ba, n1) =>
  mapOutcome (\(rest, n2) => (ba :: rest, n2)) (bindInnerAtoms cs sts n1 among xs)

-- Build all `Lacking` sublink needs for a list of antijoins `antis` over `outerRowCols`, using `antiAmong` for any
-- staged antijoin table (or forbidding staged antijoin tables when `forbidStaged` holds, as inside a parent sublink).
buildAntiNeeds : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> List (Ins (rosterOf (envOf cs)))
              -> Nat -> SqlExpr 0 NotNull -> Among -> Bool -> List (List (SqlExpr 0 NotNull))
              -> {0 outer : List (Heading (rosterOf (envOf cs)))} -> List (LoadAnti (rosterOf (envOf cs)) outer) -> Outcome (List (Need cs), Nat)
buildAntiNeeds _ _ _ _ next _ _ _ _ [] = Done ([], next)
buildAntiNeeds cs sts at ins next dx antiAmong forbidStaged outerRowCols (MkLoadAnti antiAtoms antiSel :: rest) =
  let infos = baseAtomList antiAtoms
      asgns = atomAssignments ins infos in
  if forbidStaged && any (\i => not (null (writersOf i.base ins))) infos
    then loadWriteRefused at
    else andThen (goAsgns next asgns) $ \(ns, n1) =>
         mapOutcome (\(more, n2) => (ns ++ more, n2)) (buildAntiNeeds cs sts at ins n1 dx antiAmong forbidStaged outerRowCols rest)
  where
    kOuter : Nat
    kOuter = length outerRowCols
    goAsgns : Nat -> List (List (Nat, AtomSrc (rosterOf (envOf cs)))) -> Outcome (List (Need cs), Nat)
    goAsgns n [] = Done ([], n)
    goAsgns n (asgn :: as) =
      andThen (bindInnerAtoms cs sts n (Just (dx, antiAmong)) asgn) $ \(boundAtoms, n1) =>
      let m = length boundAtoms
          rd = MkSqlRender sts.catalogue (multiRowSpelling (map (.rowCols) boundAtoms ++ outerRowCols))
          outerIdxs = map (+ m) (take kOuter (iterateN kOuter S 0)) in
      andThen (analyzeExprs (m + kOuter) rd antiSel) $ \preds =>
      andThen (planSublink cs sts at Lacking boundAtoms outerIdxs preds []) $ \need =>
      mapOutcome (\(more, n2) => (need :: more, n2)) (goAsgns n1 as)
      where
        iterateN : Nat -> (Nat -> Nat) -> Nat -> List Nat
        iterateN Z _ _ = []
        iterateN (S j) f x = x :: iterateN j f (f x)

-- Bind the atoms of an arriving `NormArm` with `anchorIdx` bound to `aliasX` (`l__0`), and every other staged atom
-- given `SettledOrOwn`/`SettledEarlier` (`certain = True`) or `UpToOwn`/`Earlier` (`certain = False`).
bindAnchoredAtoms : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> Nat -> Nat -> Bool -> SqlExpr 0 NotNull
                 -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Outcome (List (BoundAtom cs), Nat)
bindAnchoredAtoms _ _ next _ _ _ [] = Done ([], next)
bindAnchoredAtoms cs sts next anchorIdx cert dx ((idx, src) :: rest) =
  if idx == anchorIdx
    then andThen (bindOneAtom cs sts next aliasX Nothing (idx, src)) $ \(ba, n1) =>
         mapOutcome (\(more, n2) => (ba :: more, n2)) (bindAnchoredAtoms cs sts n1 anchorIdx cert dx rest)
    else let am = if idx < anchorIdx
                    then (if cert then SettledOrOwn else UpToOwn)
                    else (if cert then SettledEarlier else Earlier) in
         andThen (bindOneAtom cs sts (S next) (multiAlias next) (Just (dx, am)) (idx, src)) $ \(ba, n1) =>
         mapOutcome (\(more, n2) => (ba :: more, n2)) (bindAnchoredAtoms cs sts n1 anchorIdx cert dx rest)

armHasStagedAnti : List (Ins r) -> NormArm r h -> Bool
armHasStagedAnti ins arm =
  any (\(MkLoadAnti a _) => any (\q => not (null (writersOf q ins))) (baseAtomsNames a)) arm.antis

armHasAnyStaged : List (Ins r) -> NormArm r h -> Bool
armHasAnyStaged ins arm =
  any (\q => not (null (writersOf q ins))) (baseAtomsNames arm.atoms) || armHasStagedAnti ins arm

-- Build one anchored outer `FROM` (`stage`, `keeps`, `joins`, `guards`) + rendered heading columns `headCols`, row
-- columns `rowCols`, and updated alias counter for an arriving assignment at `anchorIdx`.
record AnchoredOuter (cs : CheckedSchema) where
  constructor MkAnchoredOuter
  stage : Stage (rosterOf (envOf cs))
  keeps : List (SqlExpr 0 NotNull)
  joins : List (JoinNeed cs)
  guards : List (Need cs)
  rowCols : List (List (SqlExpr 0 NotNull))
  headCols : List (SqlExpr 0 NotNull)
  nextAlias : Nat

buildAnchoredOuter : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> (h : Heading (rosterOf (envOf cs)))
                  -> NormArm (rosterOf (envOf cs)) h -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Nat -> Bool -> Nat
                  -> Outcome (AnchoredOuter cs)
buildAnchoredOuter cs sts at h arm asgn anchorIdx cert next0 =
  let dx = col aliasX sts.document in
  andThen (bindAnchoredAtoms cs sts next0 anchorIdx cert dx asgn) $ \(boundAtoms, n1) =>
  case findFirst (\a => a.rowIdx == anchorIdx) boundAtoms of
    Missing => ice (Unproduced ShapeNotProjecting WholeInstallation)
    Found anchorAtom => case anchorAtom.stageRef of
      Nothing => ice (Unproduced ShapeNotProjecting WholeInstallation)
      Just st =>
        let rCols = map (.rowCols) boundAtoms
            rd = MkSqlRender sts.catalogue (multiRowSpelling rCols)
            k = length boundAtoms in
        andThen (analyzeExprs k rd arm.keep) $ \preds =>
        andThen (projSql rd arm.cols) $ \hCols =>
        let (localAnchor, restPreds) = partition (\p => all (\i => i == anchorIdx) p.mentions) preds
            partners = filter (\a => a.rowIdx /= anchorIdx) boundAtoms in
        andThen (planJoinOrder cs sts at [anchorIdx] [anchorIdx] partners restPreds) $ \(joins, leftPreds) =>
        Done (MkAnchoredOuter st (anchorAtom.stageKeeps ++ map (.sql) localAnchor ++ map (.sql) leftPreds)
                joins (concatMap (.guards) boundAtoms) rCols hCols n1)

isLiteralTrue : Expr {r} ctx TyBool -> Bool
isLiteralTrue (ELit TyBool (LitBool True)) = True
isLiteralTrue _ = False

multiRejectedCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> Nat -> Nat
                  -> (dh : Heading (rosterOf (envOf cs))) -> List1 (LoadArm {r = rosterOf (envOf cs)} dh) -> NonEmpty Nat
                  -> Expr {r = rosterOf (envOf cs)} [dh] TyBool -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
multiRejectedCores cs sts at law grp dh arms key rejects ins =
  mapOutcome concat (gatherAll (onArm . normArm) (forget arms))
  where
    dx : SqlExpr 0 NotNull
    dx = col aliasX sts.document

    oneCore : NormArm (rosterOf (envOf cs)) dh -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Nat -> Bool -> Outcome (Core cs)
    oneCore arm asgn anchorIdx cert =
      andThen (buildAnchoredOuter cs sts at dh arm asgn anchorIdx cert 200) $ \o =>
      andThen (atEach WholeInstallation o.headCols key) $ \ks =>
      andThen (if isLiteralTrue rejects then Done [] else mapOutcome (\e => [e]) (exprSql (MkSqlRender sts.catalogue (multiRowSpelling [o.headCols])) rejects)) $ \rej =>
      andThen (buildAntiNeeds cs sts at ins o.nextAlias dx (if cert then UpToOwn else SettledOrOwn) False o.rowCols arm.antis) $ \(antiNs, _) =>
      Done (DirectCore grp unranked law cert (keyText key ks) o.stage (o.keeps ++ rej) o.joins (o.guards ++ antiNs))

    onArm : NormArm (rosterOf (envOf cs)) dh -> Outcome (List (Core cs))
    onArm arm =
      let infos = baseAtomList arm.atoms
          asgns = filter (any (isSrcWriter . snd)) (atomAssignments ins infos)
          stagedAnti = armHasStagedAnti ins arm in
      mapOutcome concat $ gatherAll (\asgn =>
        let stagedIdxs = map fst (filter (isSrcWriter . snd) asgn)
            needsUncertain = length stagedIdxs > 1 || stagedAnti in
        mapOutcome concat $ gatherAll (\p =>
          if needsUncertain
            then mapOutcome (\(c1, c2) => [c1, c2]) (both (oneCore arm asgn p True) (oneCore arm asgn p False))
            else mapOutcome (\c => [c]) (oneCore arm asgn p True)) stagedIdxs) asgns

-- Build all `Lacking` parent sublink needs for a list of parent `NormArm`s at `parentAmong` (`UpToOwn` for
-- `certain = True`, `SettledOrOwn` for `certain = False`), matching `childCols` at `pairs`.
buildParentNeeds : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> List (Ins (rosterOf (envOf cs)))
                -> Nat -> SqlExpr 0 NotNull -> Among -> (ph : Heading (rosterOf (envOf cs)))
                -> List (NormArm (rosterOf (envOf cs)) ph) -> NonEmpty (Nat, Nat) -> List (SqlExpr 0 NotNull)
                -> Outcome (List (Need cs), Nat)
buildParentNeeds _ _ _ _ next _ _ _ [] _ _ = Done ([], next)
buildParentNeeds cs sts at ins next dx parentAmong ph (pArm :: rest) pairs childCols =
  let infos = baseAtomList pArm.atoms
      asgns = atomAssignments ins infos in
  andThen (goAsgns next asgns) $ \(ns, n1) =>
  mapOutcome (\(more, n2) => (ns ++ more, n2)) (buildParentNeeds cs sts at ins n1 dx parentAmong ph rest pairs childCols)
  where
    pairPred : Nat -> SqlRender (rosterOf (envOf cs)) 0 -> (Nat, Nat) -> Outcome AnalyzedPred
    pairPred m rd (cPos, pPos) =
      andThen (atPos WholeInstallation childCols cPos) $ \cSql =>
      case projAtPos ph pArm.cols pPos of
        Missing => ice (PastItsEnd MColumn WholeInstallation)
        Found (MkAnyExpr t pExpr) =>
          andThen (exprSql rd pExpr) $ \pSql =>
          let pRows = maskRows (exprMask pExpr) m
              eqS = if hashableEqTy t
                      then Just (MkEqSide pRows (plainColOf pExpr) pSql, MkEqSide [m] Nothing cSql)
                      else Nothing in
          Done (MkAnalyzedPred (nub (pRows ++ [m])) eqS (eq pSql cSql))

    goAsgns : Nat -> List (List (Nat, AtomSrc (rosterOf (envOf cs)))) -> Outcome (List (Need cs), Nat)
    goAsgns n [] = Done ([], n)
    goAsgns n (asgn :: as) =
      andThen (bindInnerAtoms cs sts n (Just (dx, parentAmong)) asgn) $ \(boundAtoms, n1) =>
      let m = length boundAtoms
          pRowCols = map (.rowCols) boundAtoms
          rd = MkSqlRender sts.catalogue (multiRowSpelling pRowCols) in
      andThen (analyzeExprs m rd pArm.keep) $ \keepPreds =>
      andThen (gatherAll (pairPred m rd) (neToList pairs)) $ \pairPreds =>
      andThen (buildAntiNeeds cs sts at ins n1 dx parentAmong True pRowCols pArm.antis) $ \(antiNs, n2) =>
      andThen (planSublink cs sts at Lacking boundAtoms [m] (keepPreds ++ pairPreds) antiNs) $ \need =>
      mapOutcome (\(more, n3) => (need :: more, n3)) (goAsgns n2 as)

multiIncludedCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> Nat -> Nat
                  -> (ch : Heading (rosterOf (envOf cs))) -> List1 (LoadArm {r = rosterOf (envOf cs)} ch) -> NonEmpty Nat
                  -> (ph : Heading (rosterOf (envOf cs))) -> List1 (LoadArm {r = rosterOf (envOf cs)} ph) -> NonEmpty (Nat, Nat)
                  -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
multiIncludedCores cs sts at law grp ch childArms childKey ph parentArms pairs ins =
  let pNorms = map normArm (forget parentArms)
      parentHasStaged = any (armHasAnyStaged ins) pNorms in
  mapOutcome concat (gatherAll (\ca => onChildArm pNorms parentHasStaged (normArm ca)) (forget childArms))
  where
    dx : SqlExpr 0 NotNull
    dx = col aliasX sts.document

    oneCore : List (NormArm (rosterOf (envOf cs)) ph) -> NormArm (rosterOf (envOf cs)) ch
           -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Nat -> Bool -> Outcome (Core cs)
    oneCore pNorms cArm asgn anchorIdx cert =
      andThen (buildAnchoredOuter cs sts at ch cArm asgn anchorIdx cert 200) $ \o =>
      andThen (atEach WholeInstallation o.headCols childKey) $ \ks =>
      andThen (buildAntiNeeds cs sts at ins o.nextAlias dx (if cert then UpToOwn else SettledOrOwn) False o.rowCols cArm.antis) $ \(antiNs, n1) =>
      andThen (buildParentNeeds cs sts at ins n1 dx (if cert then UpToOwn else SettledOrOwn) ph pNorms pairs o.headCols) $ \(parentNs, _) =>
      Done (DirectCore grp unranked law cert (keyText childKey ks) o.stage o.keeps o.joins (o.guards ++ antiNs ++ parentNs))

    onChildArm : List (NormArm (rosterOf (envOf cs)) ph) -> Bool -> NormArm (rosterOf (envOf cs)) ch -> Outcome (List (Core cs))
    onChildArm pNorms parentHasStaged cArm =
      let infos = baseAtomList cArm.atoms
          asgns = filter (any (isSrcWriter . snd)) (atomAssignments ins infos)
          childStagedAnti = armHasStagedAnti ins cArm in
      mapOutcome concat $ gatherAll (\asgn =>
        let stagedIdxs = map fst (filter (isSrcWriter . snd) asgn)
            needsUncertain = length stagedIdxs > 1 || childStagedAnti || parentHasStaged in
        mapOutcome concat $ gatherAll (\p =>
          if needsUncertain
            then mapOutcome (\(c1, c2) => [c1, c2]) (both (oneCore pNorms cArm asgn p True) (oneCore pNorms cArm asgn p False))
            else mapOutcome (\c => [c]) (oneCore pNorms cArm asgn p True)) stagedIdxs) asgns

multiKeyHeldCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> Nat -> Nat
                 -> (dh : Heading (rosterOf (envOf cs))) -> List1 (LoadArm {r = rosterOf (envOf cs)} dh)
                 -> NonEmpty Nat -> NonEmpty Nat -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
multiKeyHeldCores cs sts at law grp dh arms key others ins =
  let norms = map normArm (forget arms) in
  mapOutcome concat (gatherAll (\xArm => mapOutcome concat (gatherAll (onPair xArm) norms)) norms)
  where
    dx : SqlExpr 0 NotNull
    dx = col aliasX sts.document

    iterateN : Nat -> (Nat -> Nat) -> Nat -> List Nat
    iterateN Z _ _ = []
    iterateN (S j) f x = x :: iterateN j f (f x)

    keyEqPred : Nat -> Nat -> SqlRender (rosterOf (envOf cs)) 0 -> NormArm (rosterOf (envOf cs)) dh -> List (SqlExpr 0 NotNull) -> Nat -> Outcome AnalyzedPred
    keyEqPred kx ky yRd yArm xCols kPos =
      andThen (atPos WholeInstallation xCols kPos) $ \xSql =>
      case projAtPos dh yArm.cols kPos of
        Missing => ice (PastItsEnd MColumn WholeInstallation)
        Found (MkAnyExpr t yExpr) =>
          andThen (exprSql yRd yExpr) $ \ySql =>
          let yRows = map (+ kx) (maskRows (exprMask yExpr) ky)
              yPlain = map (\(r, c) => (r + kx, c)) (plainColOf yExpr)
              xIdxs = iterateN kx S 0
              eqS = if hashableEqTy t
                      then Just (MkEqSide yRows yPlain ySql, MkEqSide xIdxs Nothing xSql)
                      else Nothing in
          Done (MkAnalyzedPred (nub (yRows ++ xIdxs)) eqS (eq ySql xSql))

    oneCore : NormArm (rosterOf (envOf cs)) dh -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Nat
           -> NormArm (rosterOf (envOf cs)) dh -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> Bool -> Outcome (Core cs)
    oneCore xArm xAsgn anchorIdx yArm yAsgn cert =
      andThen (buildAnchoredOuter cs sts at dh xArm xAsgn anchorIdx cert 200) $ \ox =>
      andThen (atEach WholeInstallation ox.headCols key) $ \xKs =>
      andThen (atEach WholeInstallation ox.headCols others) $ \xOs =>
      andThen (bindInnerAtoms cs sts ox.nextAlias (Just (dx, if cert then SettledOrOwn else UpToOwn)) yAsgn) $ \(yBoundRaw, n1) =>
      let kx = length ox.rowCols
          ky = length yBoundRaw
          yBound = map (\b => { rowIdx $= (+ kx) } b) yBoundRaw
          yRowCols = map (.rowCols) yBoundRaw
          yRd = MkSqlRender sts.catalogue (multiRowSpelling yRowCols) in
      andThen (analyzeExprs ky yRd yArm.keep) $ \yKeepRaw =>
      andThen (projSql yRd yArm.cols) $ \yHeadCols =>
      andThen (atEach WholeInstallation yHeadCols others) $ \yOs =>
      andThen (gatherAll (keyEqPred kx ky yRd yArm ox.headCols) (neToList key)) $ \keyPreds =>
      let xPlaced = iterateN kx S 0
          yPreds = map (shiftPred kx) yKeepRaw ++ keyPreds in
      andThen (planJoinOrder cs sts at xPlaced xPlaced yBound yPreds) $ \(yJoins, yLeft) =>
      let antiAmong = if cert then UpToOwn else SettledOrOwn in
      andThen (buildAntiNeeds cs sts at ins n1 dx antiAmong False ox.rowCols xArm.antis) $ \(xAntis, n2) =>
      andThen (buildAntiNeeds cs sts at ins n2 dx antiAmong False yRowCols yArm.antis) $ \(yAntis, _) =>
      let diff = rowDiffers cs dh others yOs xOs
          yGuards = concatMap (.guards) yBound in
      Done (DirectCore grp unranked law cert (keyText key xKs) ox.stage
              (ox.keeps ++ map (.sql) yLeft ++ [diff]) (ox.joins ++ yJoins)
              (ox.guards ++ yGuards ++ xAntis ++ yAntis))

    onPair : NormArm (rosterOf (envOf cs)) dh -> NormArm (rosterOf (envOf cs)) dh -> Outcome (List (Core cs))
    onPair xArm yArm =
      let xAsgns = filter (any (isSrcWriter . snd)) (atomAssignments ins (baseAtomList xArm.atoms))
          yAsgns = atomAssignments ins (baseAtomList yArm.atoms)
          xStagedAnti = armHasStagedAnti ins xArm
          yStagedAnti = armHasStagedAnti ins yArm in
      mapOutcome concat $ gatherAll (\xAsgn =>
        let stagedIdxs = map fst (filter (isSrcWriter . snd) xAsgn) in
        mapOutcome concat $ gatherAll (\p =>
          mapOutcome concat $ gatherAll (\yAsgn =>
            let yHasStaged = any (isSrcWriter . snd) yAsgn
                needsUncertain = length stagedIdxs > 1 || xStagedAnti || yHasStaged || yStagedAnti in
            if needsUncertain
              then mapOutcome (\(c1, c2) => [c1, c2]) (both (oneCore xArm xAsgn p yArm yAsgn True) (oneCore xArm xAsgn p yArm yAsgn False))
              else mapOutcome (\c => [c]) (oneCore xArm xAsgn p yArm yAsgn True)) yAsgns) stagedIdxs) xAsgns

-- One arm of a windowed key-conflict check (KeyReplay or KeyHeld), over its own stage and guards.
record DiffArm (cs : CheckedSchema) where
  constructor MkDiffArm
  stage : Stage (rosterOf (envOf cs))
  keeps : List (SqlExpr 0 NotNull)
  guards : List (Need cs)
  isTarget : SqlExpr 0 NotNull
  pkExprs : NonEmpty (SqlExpr 0 NotNull)
  diffExprs : NonEmpty (SqlExpr 0 NotNull)
  keyTextExpr : SqlExpr 0 NotNull

-- Pure SQL builders for windowed KeyReplay / KeyHeld CTEs (small top-level definitions for fast Idris elaboration).
diffArmSelect : SqlIdent -> NE SqlIdent -> NE SqlIdent -> SelectCore 0
diffArmSelect c pkLs qLs =
  MkSelectCore SelectAll
    (selectSelf c (fcol 0) ::: selectSelves c [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5]
     ++ selectSelvesNE c pkLs ++ selectSelvesNE c qLs)
    [FromCte c c] NoWhere [] NoHaving

diffPkCntQuery : List SqlIdent -> NE SqlIdent -> NE SqlIdent -> Nat -> SelectStmt 0
diffPkCntQuery armNames pkLs qLs base =
  let u0 = winSubAlias 0
      w0 = winSubAlias 1
      cntCol = fcol base
      unionArms = case armNames of
        [] => diffArmSelect (armCteAlias 0) pkLs qLs ::: []
        (n :: ns) => diffArmSelect n pkLs qLs ::: map (\m => diffArmSelect m pkLs qLs) ns
      s0 = plainSel
             (selectSelf u0 (fcol 0) ::: selectSelves u0 [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5]
              ++ selectSelvesNE u0 pkLs ++ selectSelvesNE u0 qLs
              ++ [selectAs (EWindow PartCount (neToList (neCols u0 pkLs))) cntCol])
             (FromSubquery NonLateral (unionSelect unionArms) u0) NoWhere in
  plainSel
    (selectSelf w0 (fcol 0) ::: selectSelves w0 [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5]
     ++ selectSelvesNE w0 pkLs ++ selectSelvesNE w0 qLs)
    (FromSubquery NonLateral s0 w0)
    (whereHolds (EBinOp OpGt (col w0 cntCol) (ELit (LitInt 1))))

diffW1Query : NE SqlIdent -> NE SqlIdent -> NE SqlIdent -> SqlIdent -> NE SqlIdent -> SqlIdent -> NE SqlIdent -> SelectStmt 0
diffW1Query pkLs qLs ownRLs setMinL setRLs unsMinL unsRLs =
  let u = winSubAlias 0
      pks = neToList (neCols u pkLs)
      src = col u (fcol 0)
      doc = col u (fcol 2)
      ord = col u (fcol 3)
      settled = col u (fcol 4)
      ownOrd = MkOrderItem src SortAsc ::: [MkOrderItem ord SortAsc]
      setOrd = flagOrder settled [MkOrderItem doc SortAsc, MkOrderItem src SortAsc, MkOrderItem ord SortAsc]
      unsOrd = flagOrder (notE settled) [MkOrderItem doc SortAsc, MkOrderItem src SortAsc, MkOrderItem ord SortAsc] in
  plainSel
    (selectSelf u (fcol 1) ::: selectSelves u [fcol 2, fcol 4, fcol 5]
     ++ selectSelvesNE u pkLs ++ selectSelvesNE u qLs
     ++ firstCols u (pks ++ [doc]) ownOrd qLs ownRLs
     ++ [selectAs (EWindow (PartMin (ECase ((settled, asInt8 doc) ::: []) maxDocSentinel)) pks) setMinL]
     ++ firstCols u pks setOrd qLs setRLs
     ++ [selectAs (EWindow (PartMin (ECase ((notE settled, asInt8 doc) ::: []) maxDocSentinel)) pks) unsMinL]
     ++ firstCols u pks unsOrd qLs unsRLs)
    (FromCte (winCteAlias 0) u) NoWhere

diffW2Query : (NE (SqlExpr 0 NotNull) -> NE (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull)
           -> NE SqlIdent -> NE SqlIdent -> NE SqlIdent -> SqlIdent -> NE SqlIdent -> SqlIdent -> NE SqlIdent -> Nat -> SelectStmt 0
diffW2Query differs pkLs qLs ownRLs setMinL setRLs unsMinL unsRLs base =
  let u = winSubAlias 0
      w = winSubAlias 1
      pks = neToList (neCols u pkLs)
      qs = neCols u qLs
      doc = col u (fcol 2)
      settled = col u (fcol 4)
      ownDiffC = fcol base
      setDiffC = fcol (base + 1)
      unsDiffC = fcol (base + 2)
      dOwn = differs qs (neCols u ownRLs)
      dSet = differs qs (neCols u setRLs)
      dUns = differs qs (neCols u unsRLs)
      setSec = EWindow (PartMin (ECase ((EBinOp OpAnd settled dSet, asInt8 doc) ::: []) maxDocSentinel)) pks
      unsSec = EWindow (PartMin (ECase ((EBinOp OpAnd (notE settled) dUns, asInt8 doc) ::: []) maxDocSentinel)) pks
      inner = plainSel
                (selectSelf u (fcol 1) ::: selectSelves u [fcol 2, fcol 5] ++ selectSelvesNE u pkLs
                 ++ [ selectAs (EWindow (PartBoolOr dOwn) (pks ++ [doc])) ownDiffC
                    , selectAs (EBinOp OpAnd (lt (col u setMinL) (asInt8 doc)) (EBinOp OpOr (lt setSec (asInt8 doc)) dSet)) setDiffC
                    , selectAs (EBinOp OpAnd (lt (col u unsMinL) (asInt8 doc)) (EBinOp OpOr (lt unsSec (asInt8 doc)) dUns)) unsDiffC ])
                (FromCte (winCteAlias 1) u) NoWhere in
  plainSel
    (selectSelf w (fcol 2)
     ::: [ selectSelf w (fcol 5), selectAs (EBinOp OpOr (col w ownDiffC) (col w setDiffC)) (fcol 1) ]
     ++ selectSelvesNE w pkLs)
    (FromSubquery NonLateral inner w)
    (WhereExpr (Holds (col w (fcol 1)) ::: [Holds (EBinOp OpOr (col w ownDiffC) (EBinOp OpOr (col w setDiffC) (col w unsDiffC)))]))

-- Windowed check for KeyReplay (staged competitors) and KeyHeld (staged sources): finds every target row whose key
-- matches another staged row in its own document (certain), a settled earlier document (certain), or an unsettled
-- earlier document (uncertain) with differing payload columns (using the First-Witness principle so O(s^2) self-joins
-- are unrepresentable and vector columns never enter ORDER BY or ROW(...)).
diffWindow : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> (grp, law : Nat) -> Heading (rosterOf (envOf cs))
          -> NE Nat -> NE Nat -> List1 (DiffArm cs)
          -> (NE (SqlExpr 0 NotNull) -> Outcome (List (Need cs))) -> Outcome (Core cs)
diffWindow cs sts grp law th keyPos diffPos arms outerNeeds =
  let a = neLen keyPos
      b = neLen diffPos
      pkLs = colsFrom 6 keyPos
      qLs = colsFrom (6 + a) diffPos
      base = 6 + a + b
      ownRLs = colsFrom base diffPos
      setMinL = fcol (base + b)
      setRLs = colsFrom (base + b + 1) diffPos
      unsMinL = fcol (base + 2 * b + 1)
      unsRLs = colsFrom (base + 2 * b + 2) diffPos
      numbered = numberedFrom 0 (forget arms)
      armCtes = map (buildArm pkLs qLs) numbered
      armNames = map (\(i, _) => armCteAlias i) numbered
      pkCntCte = PlainCteNeed (winCteAlias 0) (diffPkCntQuery armNames pkLs qLs base)
      w1Cte = PlainCteNeed (winCteAlias 1) (diffW1Query pkLs qLs ownRLs setMinL setRLs unsMinL unsRLs)
      w2Cte = PlainCteNeed (winCteAlias 2) (diffW2Query (rowDiffers cs th diffPos) pkLs qLs ownRLs setMinL setRLs unsMinL unsRLs base) in
  mapOutcome (\ns => WindowCore grp law (armCtes ++ [pkCntCte, w1Cte, w2Cte]) (winCteAlias 2)
                       (col aliasX (fcol 2)) unranked (col aliasX (fcol 5)) (col aliasX (fcol 1)) [] ns)
    (outerNeeds (neCols aliasX pkLs))
  where
    buildArm : NE SqlIdent -> NE SqlIdent -> (Nat, DiffArm cs) -> CteNeed cs
    buildArm pkLs qLs (i, arm) =
      StageArmNeed (armCteAlias i)
        (selectAs (int4 i) (fcol 0)
         ::: [ selectAs arm.isTarget (fcol 1), selectAs (col aliasX sts.document) (fcol 2)
             , selectAs (col aliasX sts.ordinal) (fcol 3), selectAs (col aliasX sts.settled) (fcol 4)
             , selectAs arm.keyTextExpr (fcol 5) ]
         ++ selectList arm.pkExprs pkLs ++ selectList arm.diffExprs qLs)
        arm.stage aliasX arm.keeps arm.guards

-- Pure SQL builders for windowed UniqueKey CTEs (small top-level definitions for fast Idris elaboration).
uniqArmSelect : SqlIdent -> NE SqlIdent -> NE SqlIdent -> SelectCore 0
uniqArmSelect c pkLs uLs =
  MkSelectCore SelectAll
    (selectSelf c (fcol 0) ::: selectSelves c [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
     ++ selectSelvesNE c pkLs ++ selectSelvesNE c uLs)
    [FromCte c c] NoWhere [] NoHaving

uniqPkWinQuery : List SqlIdent -> NE SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> SqlIdent -> SelectStmt 0
uniqPkWinQuery armNames pkLs uLs pkMinDocC pkMinSetC uCntC =
  let u0 = winSubAlias 0
      s1A = winSubAlias 1
      s2A = winSubAlias 2
      unionArms = case armNames of
        [] => uniqArmSelect (armCteAlias 0) pkLs uLs ::: []
        (n :: ns) => uniqArmSelect n pkLs uLs ::: map (\m => uniqArmSelect m pkLs uLs) ns
      pks0 = neToList (neCols u0 pkLs)
      s1 = plainSel
             (selectSelf u0 (fcol 0) ::: selectSelves u0 [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE u0 pkLs ++ selectSelvesNE u0 uLs
              ++ [ selectAs (EWindow (PartMin (asInt8 (col u0 (fcol 1)))) pks0) pkMinDocC
                 , selectAs (EWindow (PartMin (ECase ((col u0 (fcol 3), asInt8 (col u0 (fcol 1))) ::: []) maxDocSentinel)) pks0) pkMinSetC ])
             (FromSubquery NonLateral (unionSelect unionArms) u0) NoWhere
      s2 = plainSel
             (selectSelf s1A (fcol 0) ::: selectSelves s1A [fcol 1, fcol 2, fcol 3, fcol 5, fcol 6]
              ++ selectSelvesNE s1A pkLs ++ selectSelvesNE s1A uLs
              ++ [ selectSelf s1A pkMinDocC, selectSelf s1A pkMinSetC
                 , selectAs (EWindow PartCount (neToList (neCols s1A uLs))) uCntC ])
             (FromSubquery NonLateral s1 s1A) (whereHolds (col s1A (fcol 4))) in
  plainSel
    (selectSelf s2A (fcol 0) ::: selectSelves s2A [fcol 1, fcol 2, fcol 3, fcol 5, fcol 6]
     ++ selectSelvesNE s2A pkLs ++ selectSelvesNE s2A uLs
     ++ [selectSelf s2A pkMinDocC, selectSelf s2A pkMinSetC])
    (FromSubquery NonLateral s2 s2A) (whereHolds (EBinOp OpGt (col s2A uCntC) (ELit (LitInt 1))))

uniqSettledInQuery : NE SqlIdent -> NE SqlIdent -> SqlIdent -> SelectStmt 0
uniqSettledInQuery pkLs uLs roleC =
  let c0 = winCteAlias 0
      c1 = winCteAlias 1
      arm0 = MkSelectCore SelectAll
               (selectAs (int4 0) roleC ::: selectSelves c1 [fcol 0, fcol 1, fcol 2]
                ++ [selectAs emptyTextLit (fcol 6)] ++ selectSelvesNE c1 pkLs ++ selectSelvesNE c1 uLs)
               [FromCte c1 c1] NoWhere [] NoHaving
      arm1 = MkSelectCore SelectAll
               (selectAs (int4 1) roleC ::: selectSelves c0 [fcol 0, fcol 1, fcol 2, fcol 6]
                ++ selectSelvesNE c0 pkLs ++ selectSelvesNE c0 uLs)
               [FromCte c0 c0] (whereHolds (col c0 (fcol 5))) [] NoHaving in
  unionSelect (arm0 ::: [arm1])

uniqSettledP1Query : NE SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> NE SqlIdent -> SelectStmt 0
uniqSettledP1Query pkLs uLs roleC minDocC rPkLs =
  let u = winSubAlias 0
      us = neToList (neCols u uLs)
      is0 = eq (col u roleC) (int4 0)
      ord = flagOrder is0 [MkOrderItem (col u (fcol 1)) SortAsc, MkOrderItem (col u (fcol 0)) SortAsc, MkOrderItem (col u (fcol 2)) SortAsc] in
  plainSel
    (selectSelf u roleC ::: selectSelves u [fcol 1, fcol 6]
     ++ selectSelvesNE u pkLs ++ selectSelvesNE u uLs
     ++ [selectAs (EWindow (PartMin (ECase ((is0, asInt8 (col u (fcol 1))) ::: []) maxDocSentinel)) us) minDocC]
     ++ firstCols u us ord pkLs rPkLs)
    (FromCte (winCteAlias 2) u) NoWhere

uniqSettledP2Query : NE SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> NE SqlIdent -> SqlIdent -> SelectStmt 0
uniqSettledP2Query pkLs uLs roleC minDocC rPkLs secDocC =
  let u = winSubAlias 0
      w = winSubAlias 1
      us = neToList (neCols u uLs)
      pks = neCols u pkLs
      rpks = neCols u rPkLs
      isOther = EBinOp OpAnd (eq (col u roleC) (int4 0)) (ne (rowOf pks) (rowOf rpks))
      inner = plainSel
                (selectSelf u roleC ::: selectSelves u [fcol 1, fcol 6, minDocC]
                 ++ selectSelvesNE u pkLs ++ selectSelvesNE u rPkLs
                 ++ [selectAs (EWindow (PartMin (ECase ((isOther, asInt8 (col u (fcol 1))) ::: []) maxDocSentinel)) us) secDocC])
                (FromCte (winCteAlias 3) u) NoWhere in
  plainSel
    (selectSelf w (fcol 1) ::: [selectSelf w (fcol 6)])
    (FromSubquery NonLateral inner w)
    (WhereExpr (Holds (eq (col w roleC) (int4 1))
      ::: [ Holds (lt (col w minDocC) (asInt8 (col w (fcol 1))))
          , Holds (EBinOp OpOr (lt (col w secDocC) (asInt8 (col w (fcol 1))))
                     (ne (rowOf (neCols w pkLs)) (rowOf (neCols w rPkLs)))) ]))

uniqUpToInQuery : NE SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> SelectStmt 0
uniqUpToInQuery pkLs uLs isStrictC roleC =
  let c0 = winCteAlias 0
      c1 = winCteAlias 1
      arm0 = MkSelectCore SelectAll
               (selectAs (int4 0) roleC ::: [selectSelf c1 (fcol 1), selectSelf c1 isStrictC, selectAs emptyTextLit (fcol 6)]
                ++ selectSelvesNE c1 pkLs ++ selectSelvesNE c1 uLs)
               [FromCte c1 c1] NoWhere [] NoHaving
      arm1 = MkSelectCore SelectAll
               (selectAs (int4 1) roleC ::: [selectSelf c0 (fcol 1), selectAs (ELit (LitBool False)) isStrictC, selectSelf c0 (fcol 6)]
                ++ selectSelvesNE c0 pkLs ++ selectSelvesNE c0 uLs)
               [FromCte c0 c0] (whereHolds (col c0 (fcol 5))) [] NoHaving
      arm2 = MkSelectCore SelectAll
               (selectAs (int4 2) roleC ::: [selectSelf c0 (fcol 1), selectAs (ELit (LitBool False)) isStrictC, selectAs emptyTextLit (fcol 6)]
                ++ selectSelvesNE c0 pkLs ++ selectSelvesNE c0 uLs)
               [FromCte c0 c0] (whereHolds (col c0 (fcol 3))) [] NoHaving in
  unionSelect (arm0 ::: [arm1, arm2])

uniqUpToP1Query : NE SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> SqlIdent -> SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> NE SqlIdent -> SelectStmt 0
uniqUpToP1Query pkLs uLs isStrictC roleC minSetC bHasC bMinPkLs uHas1C uD1C uPk1Ls =
  let u = winSubAlias 0
      us = neToList (neCols u uLs)
      doc = col u (fcol 1)
      pkOrds = map (\e => MkOrderItem e SortAsc) (neToList (neCols u pkLs))
      is0 = eq (col u roleC) (int4 0)
      is0Strict = EBinOp OpAnd is0 (col u isStrictC)
      bOrd = flagOrder is0Strict pkOrds
      u1Ord = flagOrder is0 (MkOrderItem doc SortAsc :: pkOrds) in
  plainSel
    (selectSelf u roleC ::: selectSelves u [fcol 1, fcol 6]
     ++ selectSelvesNE u pkLs ++ selectSelvesNE u uLs
     ++ [ selectAs (EWindow (PartMin (ECase ((eq (col u roleC) (int4 2), asInt8 doc) ::: []) maxDocSentinel)) us) minSetC
        , selectAs (EWindow (PartBoolOr is0Strict) (us ++ [doc])) bHasC ]
     ++ firstCols u (us ++ [doc]) bOrd pkLs bMinPkLs
     ++ [ selectAs (EWindow (PartBoolOr is0) us) uHas1C
        , selectAs (ERunning (RunFirst doc) us u1Ord) uD1C ]
     ++ firstCols u us u1Ord pkLs uPk1Ls)
    (FromCte (winCteAlias 2) u) NoWhere

uniqUpToP2Query : NE SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> SqlIdent -> NE SqlIdent -> SqlIdent -> SqlIdent -> NE SqlIdent
               -> SqlIdent -> SqlIdent -> NE SqlIdent -> SqlIdent -> SelectStmt 0
uniqUpToP2Query pkLs uLs roleC minSetC bHasC bMinPkLs uHas1C uD1C uPk1Ls uHas2C uD2C uPk2Ls hitBeforeC =
  let u = winSubAlias 0
      w = winSubAlias 1
      us = neToList (neCols u uLs)
      doc = col u (fcol 1)
      pks = neCols u pkLs
      pk1s = neCols u uPk1Ls
      is2 = EBinOp OpAnd (eq (col u roleC) (int4 0)) (ne (rowOf pks) (rowOf pk1s))
      u2Ord = flagOrder is2 (MkOrderItem doc SortAsc :: map (\e => MkOrderItem e SortAsc) (neToList pks))
      inner = plainSel
                (selectSelf u roleC ::: selectSelves u [fcol 1, fcol 6, minSetC, bHasC, uHas1C, uD1C]
                 ++ selectSelvesNE u pkLs ++ selectSelvesNE u uLs
                 ++ selectSelvesNE u bMinPkLs ++ selectSelvesNE u uPk1Ls
                 ++ [ selectAs (EWindow (PartBoolOr is2) us) uHas2C
                    , selectAs (ERunning (RunFirst doc) us u2Ord) uD2C ]
                 ++ firstCols u us u2Ord pkLs uPk2Ls)
                (FromCte (winCteAlias 3) u) NoWhere
      wDoc = col w (fcol 1)
      wPks = neCols w pkLs
      wPk1s = neCols w uPk1Ls
      wPk2s = neCols w uPk2Ls
      hitB = EBinOp OpAnd (col w bHasC) (lt (rowOf (neCols w bMinPkLs)) (rowOf wPks))
      hitU = EBinOp OpOr
               (EBinOp OpAnd (col w uHas1C) (EBinOp OpAnd (ne (rowOf wPk1s) (rowOf wPks)) (lt (rowWithDoc (col w uD1C) wPk1s) (rowWithDoc wDoc wPks))))
               (EBinOp OpAnd (col w uHas2C) (lt (rowWithDoc (col w uD2C) wPk2s) (rowWithDoc wDoc wPks))) in
  plainSel
    (selectSelf w (fcol 1) ::: [selectSelf w (fcol 6), selectAs hitB hitBeforeC] ++ selectSelvesNE w uLs)
    (FromSubquery NonLateral inner w)
    (WhereExpr (Holds (eq (col w roleC) (int4 1))
      ::: [ Holds (EBinOp OpGte (col w minSetC) (asInt8 wDoc)), Holds (EBinOp OpOr hitB hitU) ]))

allUniquePlain : NonEmpty (UniqueTerm r) -> Lookup (NonEmpty Nat)
allUniquePlain (MkNonEmpty t ts) = case (one t, go ts) of
    (Found p, Found ps) => Found (MkNonEmpty p ps)
    _ => Missing
  where
    one : UniqueTerm r -> Lookup Nat
    one (UniquePlain p _) = Found p
    one (UniqueSum _ _ _ _ _) = Missing
    go : List (UniqueTerm r) -> Lookup (List Nat)
    go [] = Found []
    go (x :: xs) = case (one x, go xs) of { (Found p, Found ps) => Found (p :: ps); _ => Missing }

gatherAllNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherAllNE f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

uniqueTermsOverStaged : Stages r -> Stage r -> SqlIdent -> Ins r -> NonEmpty (UniqueTerm r) -> Outcome (NonEmpty (SqlExpr 0 NotNull))
uniqueTermsOverStaged sts st a (_ ** w) ts =
  andThen (projSql (render sts st a) w.full) $ \xs =>
  gatherAllNE (one xs) ts
  where
    one : List (SqlExpr 0 NotNull) -> UniqueTerm r -> Outcome (SqlExpr 0 NotNull)
    one xs (UniquePlain p _) = atPos (SubjectRelation w.target) xs p
    one xs (UniqueSum p _ sumTy tg fl) =
      andThen (atPos (SubjectRelation w.target) xs p) $ \cell =>
      sts.catalogue.catSums.sumField sumTy cell tg fl

uniqueTermOverTable : CatalogRender r -> SqlIdent -> UniqueTerm r -> Outcome (SqlExpr 0 NotNull)
uniqueTermOverTable _ t (UniquePlain _ c) = Done (ECol t c)
uniqueTermOverTable cat t (UniqueSum _ c sumTy tg fl) = cat.catSums.sumField sumTy (ECol t c) tg fl

-- Table probe for a UniqueKey: plain-column keys continue using `tableNeed` (preserving existing index plans and
-- goldens), while keys containing any `KeySumField` probe the declared partial expression unique index directly
-- with `definitional` predicate rendering so PostgreSQL 19 matches `INDEX_SCAN` under both `planAdvice: "on"` and `"off"`.
uniqueTableNeed : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> LawAsk -> QualName -> QualIdent
               -> (th : Heading (rosterOf (envOf cs))) -> SqlIdent -> QualIdent -> List (Expr {r = rosterOf (envOf cs)} [th] TyBool)
               -> NonEmpty (UniqueTerm (rosterOf (envOf cs))) -> NonEmpty (SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull) -> Outcome (Need cs)
uniqueTableNeed cs sts ask q table th t indexIdent keep terms vals extra = case allUniquePlain terms of
  Found cols =>
    andThen (gatherAll (exprSql (MkSqlRender sts.catalogue (tableRow sts.catalogue th t))) keep) $ \tKept =>
    tableNeed cs ask q table t cols vals (extra ++ tKept)
  Missing => case relationNamed cs q of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
    Found rg =>
      let defCat = definitional sts.catalogue in
      andThen (gatherAllNE (uniqueTermOverTable defCat t) terms) $ \tTerms =>
      andThen (gatherAll (exprSql (MkSqlRender defCat (tableRow defCat th t))) keep) $ \tKept =>
      let eqs = zipWith eq (neToList tTerms) (neToList vals) in
      Done (GistTableNeed ask rg table indexIdent t (eqs ++ extra ++ tKept))

-- Windowed check for UniqueKey's staged competitors (Statement 2: settledBefore; Statement 3: ownBefore + upTo).
uniqueWindows : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> (grp, law : Nat) -> Ins (rosterOf (envOf cs))
             -> (th : Heading (rosterOf (envOf cs))) -> List (Expr {r = rosterOf (envOf cs)} [th] TyBool)
             -> NE (UniqueTerm (rosterOf (envOf cs))) -> QualIdent -> QualIdent -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
uniqueWindows _ _ _ _ _ _ _ _ _ _ [] = Done []
uniqueWindows cs sts grp law ins th keep terms table indexIdent writers@(_ :: _) =
  let q = insTarget ins
      a = neLen (insKey ins)
      c = neLen terms
      pkLs = colsFrom 7 (insKey ins)
      uLs = colsFrom (7 + a) terms
      base = 7 + a + c
      pkMinDocC = fcol base
      pkMinSetC = fcol (base + 1)
      uCntC = fcol (base + 2) in
  andThen (gatherAll (buildArm pkLs uLs) (numberedFrom 0 writers)) $ \armCtes =>
  andThen (tableNeed cs Lacking q table (aliasAt [2, 0]) (insKey ins) (neCols aliasX pkLs) []) $ \pkTableNone =>
  andThen (uniqueTableNeed cs sts Lacking q table th (aliasAt [2, 0]) indexIdent keep terms (neCols aliasX uLs) []) $ \uTableNone =>
  let armNames = map (\(i, _) => armCteAlias i) (numberedFrom 0 writers)
      pkWin = PlainCteNeed (winCteAlias 0) (uniqPkWinQuery armNames pkLs uLs pkMinDocC pkMinSetC uCntC)
      settledCore = mkSettledCore pkLs uLs base pkMinDocC pkWin armCtes pkTableNone
      upToCore = mkUpToCore pkLs uLs a base pkMinDocC pkMinSetC pkWin armCtes pkTableNone uTableNone in
  Done [settledCore, upToCore]
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)
    buildArm : NE SqlIdent -> NE SqlIdent -> (Nat, Ins (rosterOf (envOf cs))) -> Outcome (CteNeed cs)
    buildArm pkLs uLs (i, z) =
      andThen (stagedRows sts aliasX z) $ \sz =>
      andThen (guardNeeds cs sts [50] aliasX z) $ \gs =>
      andThen (rowAt sts sz.stage aliasX z Stored (insKey z)) $ \zk =>
      andThen (uniqueTermsOverStaged sts sz.stage aliasX z terms) $ \zu =>
      mapOutcome (\zKept =>
        let keptFlag = andAll zKept
            isTgt = if insChange z == insChange ins then EBinOp OpAnd (notE (col aliasX sts.settled)) keptFlag else ELit (LitBool False) in
        StageArmNeed (armCteAlias i)
          (selectAs (int4 i) (fcol 0)
           ::: [ selectAs (col aliasX sts.document) (fcol 1), selectAs (col aliasX sts.ordinal) (fcol 2)
               , selectAs (col aliasX sts.settled) (fcol 3), selectAs keptFlag (fcol 4)
               , selectAs isTgt (fcol 5), selectAs (keyText (insKey z) zk) (fcol 6) ]
           ++ selectList zk pkLs ++ selectList zu uLs)
          sz.stage aliasX (map holdsOf sz.keeps) gs)
        (keptOver sts sz.stage aliasX z th keep)
    mkSettledCore : NE SqlIdent -> NE SqlIdent -> Nat -> SqlIdent -> CteNeed cs -> List (CteNeed cs) -> Need cs -> Core cs
    mkSettledCore pkLs uLs base pkMinDocC pkWin armCtes pkTableNone =
      let roleC = fcol (base + 3)
          minDocC = fcol (base + 4)
          rPkLs = colsFrom (base + 5) (insKey ins)
          secDocC = fcol (base + 5 + neLen (insKey ins))
          fresh = CteProbeNeed (winCteAlias 1)
                    (selectSelf aliasX (fcol 0) ::: selectSelves aliasX [fcol 1, fcol 2] ++ selectSelvesNE aliasX pkLs ++ selectSelvesNE aliasX uLs)
                    (winCteAlias 0) aliasX
                    [col aliasX (fcol 3), EBinOp OpGte (col aliasX pkMinDocC) (asInt8 (col aliasX (fcol 1)))]
                    [pkTableNone]
          c2 = PlainCteNeed (winCteAlias 2) (uniqSettledInQuery pkLs uLs roleC)
          c3 = PlainCteNeed (winCteAlias 3) (uniqSettledP1Query pkLs uLs roleC minDocC rPkLs)
          c4 = PlainCteNeed (winCteAlias 4) (uniqSettledP2Query pkLs uLs roleC minDocC rPkLs secDocC) in
      WindowCore grp law (armCtes ++ [pkWin, fresh, c2, c3, c4]) (winCteAlias 4)
        (col aliasX (fcol 1)) unranked (col aliasX (fcol 6)) (ELit (LitBool True)) [] []
    mkUpToCore : NE SqlIdent -> NE SqlIdent -> Nat -> Nat -> SqlIdent -> SqlIdent -> CteNeed cs -> List (CteNeed cs) -> Need cs -> Need cs -> Core cs
    mkUpToCore pkLs uLs a base pkMinDocC pkMinSetC pkWin armCtes pkTableNone uTableNone =
      let isStrictC = fcol (base + 3)
          roleC = fcol (base + 4)
          p1 = base + 5
          minSetC = fcol p1
          bHasC = fcol (p1 + 1)
          bMinPkLs = colsFrom (p1 + 2) (insKey ins)
          uHas1C = fcol (p1 + 2 + a)
          uD1C = fcol (p1 + 3 + a)
          uPk1Ls = colsFrom (p1 + 4 + a) (insKey ins)
          p2 = p1 + 4 + 2 * a
          uHas2C = fcol p2
          uD2C = fcol (p2 + 1)
          uPk2Ls = colsFrom (p2 + 2) (insKey ins)
          hitBeforeC = fcol (p2 + 2 + a)
          fresh = CteProbeNeed (winCteAlias 1)
                    (selectSelf aliasX (fcol 0)
                     ::: [ selectSelf aliasX (fcol 1), selectSelf aliasX (fcol 2)
                         , selectAs (EBinOp OpGte (col aliasX pkMinDocC) (asInt8 (col aliasX (fcol 1)))) isStrictC ]
                     ++ selectSelvesNE aliasX pkLs ++ selectSelvesNE aliasX uLs)
                    (winCteAlias 0) aliasX
                    [EBinOp OpGte (col aliasX pkMinSetC) (asInt8 (col aliasX (fcol 1)))]
                    [pkTableNone]
          c2 = PlainCteNeed (winCteAlias 2) (uniqUpToInQuery pkLs uLs isStrictC roleC)
          c3 = PlainCteNeed (winCteAlias 3) (uniqUpToP1Query pkLs uLs isStrictC roleC minSetC bHasC bMinPkLs uHas1C uD1C uPk1Ls)
          c4 = PlainCteNeed (winCteAlias 4) (uniqUpToP2Query pkLs uLs roleC minSetC bHasC bMinPkLs uHas1C uD1C uPk1Ls uHas2C uD2C uPk2Ls hitBeforeC) in
      WindowCore grp law (armCtes ++ [pkWin, fresh, c2, c3, c4]) (winCteAlias 4)
        (col aliasX (fcol 1)) unranked (col aliasX (fcol 6)) (col aliasX hitBeforeC) [] [uTableNone]

-- Pure SQL builders for windowed OverlapKey CTEs (small top-level definitions for fast Idris elaboration).
ovArmSelect : SqlIdent -> NE SqlIdent -> List SqlIdent -> SelectCore 0
ovArmSelect c pkLs eqLs =
  MkSelectCore SelectAll
    (selectSelf c (fcol 0) ::: selectSelves c [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
     ++ selectSelvesNE c pkLs ++ selectSelves c eqLs)
    [FromCte c c] NoWhere [] NoHaving

ovPkWinQuery : List SqlIdent -> NE SqlIdent -> List SqlIdent -> Nat -> SelectStmt 0
ovPkWinQuery armNames pkLs eqLs base =
  let u = winSubAlias 0
      v = winSubAlias 1
      w = winSubAlias 2
      unionArms = case armNames of
        [] => ovArmSelect (armCteAlias 0) pkLs eqLs ::: []
        (n :: ns) => ovArmSelect n pkLs eqLs ::: map (\m => ovArmSelect m pkLs eqLs) ns
      pks = neToList (neCols u pkLs)
      doc = col u (fcol 1)
      pkCntC = fcol base
      minDocC = fcol (base + 1)
      minSetC = fcol (base + 2)
      unsPkC = fcol base
      dupDocC = fcol (base + 1)
      s0 = plainSel
             (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE u pkLs ++ selectSelves u eqLs
              ++ [ selectAs (EWindow PartCount (doc :: pks)) pkCntC
                 , selectAs (EWindow (PartMin (asInt8 doc)) pks) minDocC
                 , selectAs (EWindow (PartMin (ECase ((col u (fcol 3), asInt8 doc) ::: []) maxDocSentinel)) pks) minSetC ])
             (FromSubquery NonLateral (unionSelect unionArms) u) NoWhere
      s1 = plainSel
             (selectSelf v (fcol 0) ::: selectSelves v [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE v pkLs ++ selectSelves v eqLs
              ++ [ selectAs (lt (col v minDocC) (asInt8 (col v (fcol 1)))) unsPkC
                 , selectAs (EBinOp OpGt (EWindow (PartMax (col v pkCntC)) [col v (fcol 1)]) (int8 1)) dupDocC ])
             (FromSubquery NonLateral s0 v)
             (whereHolds (EBinOp OpGte (col v minSetC) (asInt8 (col v (fcol 1))))) in
  plainSel
    (selectSelf w (fcol 0) ::: selectSelves w [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
     ++ selectSelvesNE w pkLs ++ selectSelves w eqLs
     ++ [selectSelf w unsPkC, selectSelf w dupDocC])
    (FromSubquery NonLateral s1 w) NoWhere

ovWithTableHitQuery : NE SqlIdent -> List SqlIdent -> Nat -> SelectStmt 0
ovWithTableHitQuery pkLs eqLs base =
  let c1 = winCteAlias 1
      c2 = winCteAlias 2
      u = winSubAlias 0
      w = winSubAlias 1
      unsPkC = fcol base
      dupDocC = fcol (base + 1)
      tagC = fcol (base + 2)
      hitC = fcol (base + 3)
      arm0 = MkSelectCore SelectAll
               (selectAs (int4 0) tagC ::: selectSelves c2 [fcol 0, fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
                ++ selectSelvesNE c2 pkLs ++ selectSelves c2 eqLs ++ [selectSelf c2 unsPkC, selectSelf c2 dupDocC])
               [FromCte c2 c2] NoWhere [] NoHaving
      arm1 = MkSelectCore SelectAll
               (selectAs (int4 1) tagC ::: selectSelves c1 [fcol 0, fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
                ++ selectSelvesNE c1 pkLs ++ selectSelves c1 eqLs ++ [selectSelf c1 unsPkC, selectSelf c1 dupDocC])
               [FromCte c1 c1] NoWhere [] NoHaving
      s0 = plainSel
             (selectSelf u tagC ::: selectSelves u [fcol 0, fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE u pkLs ++ selectSelves u eqLs ++ [selectSelf u unsPkC, selectSelf u dupDocC]
              ++ [selectAs (eq (EWindow (PartMax (ECase ((eq (col u tagC) (int4 0), int4 1) ::: []) (int4 0)))
                                  [col u (fcol 0), col u (fcol 1), col u (fcol 2)]) (int4 1)) hitC])
             (FromSubquery NonLateral (unionSelect (arm0 ::: [arm1])) u) NoWhere in
  plainSel
    (selectSelf w (fcol 0) ::: selectSelves w [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
     ++ selectSelvesNE w pkLs ++ selectSelves w eqLs
     ++ [selectSelf w unsPkC, selectSelf w dupDocC, selectAs (col w hitC) (fcol (base + 2))])
    (FromSubquery NonLateral s0 w) (whereHolds (eq (col w tagC) (int4 1)))

ovClusteredQuery : NE SqlIdent -> List SqlIdent -> Nat -> SelectStmt 0
ovClusteredQuery pkLs eqLs base =
  let u = winSubAlias 0
      v = winSubAlias 1
      w = winSubAlias 2
      z = winSubAlias 3
      unsPkC = fcol base
      dupDocC = fcol (base + 1)
      hitTblC = fcol (base + 2)
      hitsPrevC = fcol (base + 3)
      cidC = fcol (base + 3)
      cszC = fcol (base + 4)
      docCszC = fcol (base + 5)
      eqPartU = map (col u) eqLs
      ordU = MkOrderItem (col u (fcol 6)) SortAsc ::: [MkOrderItem (col u (fcol 1)) SortAsc, MkOrderItem (col u (fcol 2)) SortAsc]
      p = col u (fcol 6)
      lo = EFnCall (Catalog FnLowerBound) [p]
      hi = EFnCall (Catalog FnUpperBound) [p]
      loInc = EFnCall (Catalog FnLowerInc) [p]
      hiInc = EFnCall (Catalog FnUpperInc) [p]
      mAll = ECoalesce (ERunningBefore (RunMax hi) eqPartU ordU) lo
      hasInc = eq (ECoalesce (ERunningBefore (RunMax (ECase ((hiInc, int4 1) ::: []) (int4 0))) eqPartU ordU) (int4 0)) (int4 1)
      mInc = ECoalesce (ERunningBefore (RunMaxWhere hi hiInc) eqPartU ordU) lo
      hitsPrev = EBinOp OpOr (lt lo mAll) (EBinOp OpAnd loInc (EBinOp OpAnd hasInc (lte lo mInc)))
      s0 = plainSel
             (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE u pkLs ++ selectSelves u eqLs
              ++ [selectSelf u unsPkC, selectSelf u dupDocC, selectSelf u hitTblC, selectAs hitsPrev hitsPrevC])
             (FromCte (winCteAlias 3) u) NoWhere
      eqPartV = map (col v) eqLs
      ordV = MkOrderItem (col v (fcol 6)) SortAsc ::: [MkOrderItem (col v (fcol 1)) SortAsc, MkOrderItem (col v (fcol 2)) SortAsc]
      s1 = plainSel
             (selectSelf v (fcol 0) ::: selectSelves v [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE v pkLs ++ selectSelves v eqLs
              ++ [ selectSelf v unsPkC, selectSelf v dupDocC, selectSelf v hitTblC
                 , selectAs (ERunning (RunSum (ECase ((col v hitsPrevC, int4 0) ::: []) (int4 1))) eqPartV ordV) cidC ])
             (FromSubquery NonLateral s0 v) NoWhere
      eqPartW = map (col w) eqLs
      s2 = plainSel
             (selectSelf w (fcol 0) ::: selectSelves w [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
              ++ selectSelvesNE w pkLs ++ selectSelves w eqLs
              ++ [ selectSelf w unsPkC, selectSelf w dupDocC, selectSelf w hitTblC, selectSelf w cidC
                 , selectAs (EWindow PartCount (eqPartW ++ [col w cidC])) cszC
                 , selectAs (EWindow PartCount (eqPartW ++ [col w cidC, col w (fcol 1)])) docCszC ])
             (FromSubquery NonLateral s1 w) NoWhere in
  plainSel
    (selectSelf z (fcol 0) ::: selectSelves z [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
     ++ selectSelvesNE z pkLs ++ selectSelves z eqLs
     ++ [selectSelf z unsPkC, selectSelf z dupDocC, selectSelf z hitTblC, selectSelf z cidC, selectSelf z cszC, selectSelf z docCszC])
    (FromSubquery NonLateral s2 z)
    (whereHolds (EBinOp OpOr (EBinOp OpGt (col z cszC) (int8 1))
                   (EBinOp OpAnd (col z (fcol 4)) (EBinOp OpOr (col z hitTblC) (col z dupDocC)))))

ovDocPrevQuery : List SqlIdent -> Nat -> SelectStmt 0
ovDocPrevQuery eqLs base =
  let u = winSubAlias 0
      v = winSubAlias 1
      dupDocC = fcol (base + 1)
      cidC = fcol (base + 3)
      cszC = fcol (base + 4)
      emptyMrC = fcol (base + 6)
      setMrC = fcol (base + 7)
      unsMrC = fcol (base + 8)
      allMr = EAggOfGroup (AggUnary AggRangeAgg AggAll (col u (fcol 6)) [])
      emptyMr = EBinOp OpSub allMr allMr
      isSet = EAggOfGroup (AggUnary AggBoolOr AggAll (col u (fcol 3)) [])
      perDoc = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                 (selectSelf u (fcol 1) ::: [selectSelf u cidC] ++ selectSelves u eqLs
                  ++ [ selectAs emptyMr emptyMrC
                     , selectAs (ECase ((isSet, allMr) ::: []) emptyMr) setMrC
                     , selectAs (ECase ((isSet, emptyMr) ::: []) allMr) unsMrC ])
                 [FromCte (winCteAlias 4) u]
                 (whereHolds (EBinOp OpOr (EBinOp OpGt (col u cszC) (int8 1)) (EBinOp OpAnd (col u (fcol 4)) (col u dupDocC))))
                 (map (col u) (eqLs ++ [cidC, fcol 1])) NoHaving)) [] NoLimit NoOffset
      grpPart = map (col v) (eqLs ++ [cidC])
      docOrd = MkOrderItem (col v (fcol 1)) SortAsc ::: [] in
  plainSel
    (selectSelf v (fcol 1) ::: [selectSelf v cidC] ++ selectSelves v eqLs
     ++ [ selectAs (ECoalesce (ERunningBefore (RunRangeAgg (col v setMrC)) grpPart docOrd) (col v emptyMrC)) (fcol (base + 6))
        , selectAs (ECoalesce (ERunningBefore (RunRangeAgg (col v unsMrC)) grpPart docOrd) (col v emptyMrC)) (fcol (base + 7)) ])
    (FromSubquery NonLateral perDoc v) NoWhere

ovEnrichedQuery : NE SqlIdent -> List SqlIdent -> Nat -> SelectStmt 0
ovEnrichedQuery pkLs eqLs base =
  let u = winSubAlias 0
      w = winSubAlias 1
      v = winSubAlias 2
      z = winSubAlias 3
      q = winSubAlias 4
      unsPkC = fcol base
      dupDocC = fcol (base + 1)
      hitTblC = fcol (base + 2)
      cidC = fcol (base + 3)
      cszC = fcol (base + 4)
      docCszC = fcol (base + 5)
      prevSetMrC = fcol (base + 6)
      prevUnsMrC = fcol (base + 7)
      effCidC = fcol (base + 3)
      effDocCszC = fcol (base + 5)
      blockedCertC = fcol (base + 6)
      blockedUncC = fcol (base + 7)
      rnC = fcol (base + 8)
      clRnC = fcol (base + 9)
      pkOrdC = fcol (base + 10)
      minLeadC = fcol (base + 11)
      maxLeadSentinel = ECast (ELit (LitInt 9223372036854775807)) (TyBuiltin TInt8)
      joinCond = andAll (map (\c => eq (col u c) (col w c)) (eqLs ++ [cidC, fcol 1]))
      uPkOrd = case neMap (\c => MkOrderItem (col u c) SortAsc) pkLs of
                 MkNonEmpty o os => o ::: (os ++ [MkOrderItem (col u (fcol 0)) SortAsc, MkOrderItem (col u (fcol 2)) SortAsc])
      uArmOrd = MkOrderItem (col u (fcol 0)) SortAsc ::: [MkOrderItem (col u (fcol 2)) SortAsc]
      s0 = plainSel
             (selectSelf u (fcol 0)
              ::: [ selectSelf u (fcol 1), selectSelf u (fcol 2), selectSelf u (fcol 5), selectSelf u (fcol 6)
                  , selectSelf u dupDocC
                  , selectAs (ECase ((col u dupDocC, int8 0) ::: []) (col u cidC)) effCidC
                  , selectSelf u docCszC
                  , selectAs (EBinOp OpOr (col u hitTblC) (EBinOp OpOverlaps (col u (fcol 6)) (col w prevSetMrC))) blockedCertC
                  , selectAs (EBinOp OpOr (EBinOp OpOverlaps (col u (fcol 6)) (col w prevUnsMrC)) (col u unsPkC)) blockedUncC
                  , selectAs (ERunning RunCount (map (col u) (eqLs ++ [cidC, fcol 1])) uPkOrd) clRnC
                  , selectAs (ERunning RunCount (col u (fcol 1) :: neToList (neCols u pkLs)) uArmOrd) pkOrdC ]
              ++ selectSelvesNE u pkLs ++ selectSelves u eqLs)
             (FromJoin (InnerJoin joinCond) (FromCte (winCteAlias 4) u) (FromCte (winCteAlias 5) w))
             (WhereExpr (Holds (EBinOp OpOr (EBinOp OpGt (col u cszC) (int8 1)) (col u dupDocC)) ::: [Holds (col u (fcol 4))]))
      s1 = plainSel
             (selectSelf z (fcol 0)
              ::: [ selectSelf z (fcol 1), selectSelf z (fcol 2), selectSelf z (fcol 5), selectSelf z (fcol 6)
                  , selectSelf z dupDocC, selectSelf z effCidC, selectSelf z docCszC
                  , selectSelf z blockedCertC, selectSelf z blockedUncC, selectSelf z pkOrdC
                  , selectAs (EWindow (PartMin (ECase ((EBinOp OpAnd (notE (col z blockedCertC))
                                                          (EBinOp OpAnd (notE (col z blockedUncC)) (eq (col z clRnC) (int8 1))), col z pkOrdC) ::: [])
                                                       maxLeadSentinel))
                                (col z (fcol 1) :: neToList (neCols z pkLs))) minLeadC ]
              ++ selectSelvesNE z pkLs ++ selectSelves z eqLs)
             (FromSubquery NonLateral s0 z) NoWhere
      s2 = plainSel
             (selectSelf q (fcol 0)
              ::: [ selectSelf q (fcol 1), selectSelf q (fcol 2), selectSelf q (fcol 5), selectSelf q (fcol 6)
                  , selectSelf q dupDocC, selectSelf q effCidC
                  , selectAs (ECase ((col q dupDocC, EWindow PartCount (map (col q) eqLs ++ [col q (fcol 1)])) ::: []) (col q docCszC)) effDocCszC
                  , selectSelf q blockedCertC, selectSelf q blockedUncC ]
              ++ selectSelvesNE q pkLs ++ selectSelves q eqLs)
             (FromSubquery NonLateral s1 q)
             (whereHolds (EBinOp OpOr (notE (col q dupDocC)) (lte (col q pkOrdC) (col q minLeadC))))
      pkOrd = case neMap (\c => MkOrderItem (col v c) SortAsc) pkLs of
                MkNonEmpty o os => o ::: (os ++ [MkOrderItem (col v (fcol 0)) SortAsc, MkOrderItem (col v (fcol 2)) SortAsc]) in
  plainSel
    (selectSelf v (fcol 1)
     ::: [ selectSelf v (fcol 5), selectSelf v (fcol 6), selectSelf v dupDocC, selectSelf v effCidC, selectSelf v effDocCszC
         , selectSelf v blockedCertC, selectSelf v blockedUncC
         , selectAs (ERunning RunCount (map (col v) (eqLs ++ [effCidC, fcol 1])) pkOrd) rnC ]
     ++ selectSelves v eqLs)
    (FromSubquery NonLateral s2 v) NoWhere

ovRecCte : List SqlIdent -> Nat -> CteNeed cs
ovRecCte eqLs base =
  let u = winSubAlias 0
      w = winSubAlias 1
      dupDocC = fcol (base + 1)
      effCidC = fcol (base + 3)
      effDocCszC = fcol (base + 5)
      blockedCertC = fcol (base + 6)
      blockedUncC = fcol (base + 7)
      rnC = fcol (base + 8)
      recEqLs = listColsFrom 10 eqLs
      recCols = [fcol 0, fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6, fcol 7, fcol 8, fcol 9] ++ recEqLs
      mrBase = EFnCall (Catalog FnMultirange) [col u (fcol 6)]
      keptBase = notE (col u blockedCertC)
      accMrBase = ECase ((keptBase, mrBase) ::: []) (EBinOp OpSub mrBase mrBase)
      baseCore = MkSelectCore SelectAll
                   (selectAs (col u (fcol 1)) (fcol 0)
                    ::: [ selectAs (col u (fcol 5)) (fcol 1)
                        , selectAs (col u effCidC) (fcol 2)
                        , selectAs (col u rnC) (fcol 3)
                        , selectAs keptBase (fcol 4)
                        , selectAs accMrBase (fcol 5)
                        , selectAs (EBinOp OpAnd keptBase (col u blockedUncC)) (fcol 6)
                        , selectAs (EBinOp OpOr (col u blockedCertC) (col u blockedUncC)) (fcol 7)
                        , selectAs (EBinOp OpAnd (col u blockedCertC) (notE (col u blockedUncC))) (fcol 8)
                        , selectAs keptBase (fcol 9) ]
                    ++ zipWith (\s, d => selectAs (col u s) d) eqLs recEqLs)
                   [FromCte (winCteAlias 6) u]
                   (WhereExpr (Holds (EBinOp OpGt (col u effDocCszC) (int8 1)) ::: [Holds (eq (col u rnC) (int8 1))]))
                   [] NoHaving
      stepOn = andAll ([ eq (col w effCidC) (col u (fcol 2))
                       , eq (col w (fcol 1)) (col u (fcol 0))
                       , eq (col w rnC) (EBinOp OpAdd (col u (fcol 3)) (int8 1)) ]
                       ++ zipWith (\c6, c7 => eq (col w c6) (col u c7)) eqLs recEqLs)
      pkAlreadyKept = EBinOp OpAnd (eq (col w (fcol 5)) (col u (fcol 1))) (col u (fcol 9))
      hitsPrev = EBinOp OpOverlaps (col w (fcol 6)) (col u (fcol 5))
      keptStep = EBinOp OpAnd (notE (col w blockedCertC)) (EBinOp OpAnd (notE hitsPrev) (notE pkAlreadyKept))
      accMrStep = ECase ((keptStep, EBinOp OpAdd (col u (fcol 5)) (EFnCall (Catalog FnMultirange) [col w (fcol 6)])) ::: []) (col u (fcol 5))
      samePkKeptStep = EBinOp OpOr pkAlreadyKept keptStep
      uncNow = EBinOp OpOr (col w blockedUncC) (col u (fcol 6))
      blockedOvStep = EBinOp OpAnd (notE keptStep) (notE pkAlreadyKept)
      anyUncStep = EBinOp OpOr (col u (fcol 6)) (EBinOp OpAnd keptStep (col w blockedUncC))
      emitsStep = EBinOp OpOr blockedOvStep (EBinOp OpOr (col w blockedUncC) (EBinOp OpAnd (col w dupDocC) uncNow))
      settledStep = EBinOp OpAnd blockedOvStep (notE uncNow)
      stepCore = MkSelectCore SelectAll
                   (selectAs (col w (fcol 1)) (fcol 0)
                    ::: [ selectAs (col w (fcol 5)) (fcol 1)
                        , selectAs (col w effCidC) (fcol 2)
                        , selectAs (col w rnC) (fcol 3)
                        , selectAs keptStep (fcol 4)
                        , selectAs accMrStep (fcol 5)
                        , selectAs anyUncStep (fcol 6)
                        , selectAs emitsStep (fcol 7)
                        , selectAs settledStep (fcol 8)
                        , selectAs samePkKeptStep (fcol 9) ]
                    ++ zipWith (\s, d => selectAs (col w s) d) eqLs recEqLs)
                   [FromJoin (InnerJoin stepOn) (FromCte (winCteAlias 7) u) (FromCte (winCteAlias 6) w)]
                   (whereHolds (EBinOp OpGt (col w effDocCszC) (int8 1)))
                   [] NoHaving in
  RecursiveCteNeed (winCteAlias 7) recCols baseCore stepCore

ovOutQuery : Nat -> SelectStmt 0
ovOutQuery base =
  let u = winSubAlias 0
      v = winSubAlias 1
      unsPkC = fcol base
      dupDocC = fcol (base + 1)
      hitTblC = fcol (base + 2)
      cszC = fcol (base + 4)
      effDocCszC = fcol (base + 5)
      blockedCertC = fcol (base + 6)
      blockedUncC = fcol (base + 7)
      -- Each arm yields (doc, pkText, rowKept, rowBlocked, rowUnc) across all clusters of (doc, pkText);
      -- outer GROUP BY (doc, pkText) matches ExclusionCheck's `NOT EXISTS (SELECT 1 FROM T WHERE T.pk = x.pk)`:
      -- a PK is refused for OverlapKey iff no row of (doc, pk) is certainly kept and at least one is blocked.
      arm1 = MkSelectCore SelectAll
               (selectAs (col u (fcol 1)) (fcol 0)
                ::: [ selectAs (col u (fcol 5)) (fcol 1)
                    , selectAs (ELit (LitBool False)) (fcol 2)
                    , selectAs (ELit (LitBool True)) (fcol 3)
                    , selectAs (col u unsPkC) (fcol 4) ])
               [FromCte (winCteAlias 4) u]
               (WhereExpr (Holds (eq (col u cszC) (int8 1)) ::: [Holds (notE (col u dupDocC)), Holds (col u (fcol 4)), Holds (col u hitTblC)]))
               [] NoHaving
      arm2 = MkSelectCore SelectAll
               (selectAs (col u (fcol 1)) (fcol 0)
                ::: [ selectAs (col u (fcol 5)) (fcol 1)
                    , selectAs (notE (col u blockedCertC)) (fcol 2)
                    , selectAs (EBinOp OpOr (col u blockedCertC) (col u blockedUncC)) (fcol 3)
                    , selectAs (col u blockedUncC) (fcol 4) ])
               [FromCte (winCteAlias 6) u]
               (WhereExpr (Holds (eq (col u effDocCszC) (int8 1))
                           ::: [Holds (EBinOp OpOr (col u blockedCertC) (EBinOp OpOr (col u blockedUncC) (col u dupDocC)))]))
               [] NoHaving
      arm3 = MkSelectCore SelectAll
               (selectAs (col u (fcol 0)) (fcol 0)
                ::: [ selectAs (col u (fcol 1)) (fcol 1)
                    , selectAs (col u (fcol 4)) (fcol 2)
                    , selectAs (col u (fcol 7)) (fcol 3)
                    , selectAs (EBinOp OpAnd (col u (fcol 7)) (notE (col u (fcol 8)))) (fcol 4) ])
               [FromCte (winCteAlias 7) u]
               NoWhere [] NoHaving
      anyKeptCertain = EAggOfGroup (AggUnary AggBoolOr AggAll (EBinOp OpAnd (col v (fcol 2)) (notE (col v (fcol 4)))) [])
      anyKept = EAggOfGroup (AggUnary AggBoolOr AggAll (col v (fcol 2)) [])
      anyBlocked = EAggOfGroup (AggUnary AggBoolOr AggAll (col v (fcol 3)) [])
      anyUnc = EAggOfGroup (AggUnary AggBoolOr AggAll (col v (fcol 4)) []) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
    (selectAs (col v (fcol 0)) (fcol 0)
     ::: [ selectAs (col v (fcol 1)) (fcol 1)
         , selectAs (EBinOp OpAnd (notE anyUnc) (notE anyKept)) (fcol 2) ])
    [FromSubquery NonLateral (unionSelect (arm1 ::: [arm2, arm3])) v]
    NoWhere
    [col v (fcol 0), col v (fcol 1)]
    (HavingExpr (EBinOp OpAnd (notE anyKeptCertain) anyBlocked)))) [] NoLimit NoOffset

-- Windowed + connected-component sweep-line check for OverlapKey (WITHOUT OVERLAPS / EXCLUDE USING gist):
-- probes the existing table via its GiST exclusion index (O(s log n)), sweeps staged rows in O(s log s) to discard
-- singleton non-overlapping clusters, computes running settled/unsettled multiranges per cluster, and simulates
-- g.call's exact PK-order greedy insertion on within-document overlap chains via RecursiveCteNeed.
overlapWindow : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> (grp, law : Nat) -> Ins (rosterOf (envOf cs))
             -> List Nat -> Nat -> QualIdent -> QualIdent -> List SqlIdent -> SqlIdent -> NE SqlIdent
             -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
overlapWindow _ _ _ _ _ _ _ _ _ _ _ _ [] = Done []
overlapWindow cs sts grp law ins equal period table exclIndex eqCols periodCol keyCols writers@(_ :: _) =
  let q = insTarget ins
      a = neLen (insKey ins)
      e = length equal
      pkLs = colsFrom 7 (insKey ins)
      eqLs = listColsFrom (7 + a) equal
      base = 7 + a + e
      armNames = map (\(i, _) => armCteAlias i) (numberedFrom 0 writers) in
  case relationNamed cs q of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
    Found rg =>
      andThen (gatherAll (buildArm pkLs eqLs) (numberedFrom 0 writers)) $ \armCtes =>
      andThen (tableNeed cs Lacking q table (aliasAt [2, 0]) (insKey ins) (neCols aliasX pkLs) []) $ \pkTableNone =>
      let gAlias = aliasAt [3, 0]
          eqConds = zipWith (\tc, sc => eq (col gAlias tc) (col aliasX sc)) eqCols eqLs
          gistConds = eqConds ++ [ EBinOp OpOverlaps (col gAlias periodCol) (col aliasX (fcol 6))
                                 , ne (rowOf (neMap (col gAlias) keyCols)) (rowOf (neCols aliasX pkLs)) ]
          gistHit = GistTableNeed Holding rg table exclIndex gAlias gistConds
          c0 = PlainCteNeed (winCteAlias 0) (ovPkWinQuery armNames pkLs eqLs base)
          c1 = CteProbeNeed (winCteAlias 1)
                 (selectSelf aliasX (fcol 0) ::: selectSelves aliasX [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
                  ++ selectSelvesNE aliasX pkLs ++ selectSelves aliasX eqLs ++ [selectSelf aliasX (fcol base), selectSelf aliasX (fcol (base + 1))])
                 (winCteAlias 0) aliasX [] [pkTableNone]
          c2 = CteProbeNeed (winCteAlias 2)
                 (selectSelf aliasX (fcol 0) ::: selectSelves aliasX [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6]
                  ++ selectSelvesNE aliasX pkLs ++ selectSelves aliasX eqLs ++ [selectSelf aliasX (fcol base), selectSelf aliasX (fcol (base + 1))])
                 (winCteAlias 1) aliasX [col aliasX (fcol 4)] [gistHit]
          c3 = PlainCteNeed (winCteAlias 3) (ovWithTableHitQuery pkLs eqLs base)
          c4 = PlainCteNeed (winCteAlias 4) (ovClusteredQuery pkLs eqLs base)
          c5 = PlainCteNeed (winCteAlias 5) (ovDocPrevQuery eqLs base)
          c6 = PlainCteNeed (winCteAlias 6) (ovEnrichedQuery pkLs eqLs base)
          c7 = ovRecCte eqLs base
          c8 = PlainCteNeed (winCteAlias 8) (ovOutQuery base) in
      Done [WindowCore grp law (armCtes ++ [c0, c1, c2, c3, c4, c5, c6, c7, c8]) (winCteAlias 8)
              (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (col aliasX (fcol 2)) [] []]
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)
    rowAtList : Stage (rosterOf (envOf cs)) -> SqlIdent -> Ins (rosterOf (envOf cs)) -> List Nat -> Outcome (List (SqlExpr 0 NotNull))
    rowAtList st a (_ ** w) ps =
      andThen (projSql (render sts st a) w.full) (\xs => gatherAll (atPos (SubjectRelation w.target) xs) ps)
    rowAtOne : Stage (rosterOf (envOf cs)) -> SqlIdent -> Ins (rosterOf (envOf cs)) -> Nat -> Outcome (SqlExpr 0 NotNull)
    rowAtOne st a (_ ** w) p =
      andThen (projSql (render sts st a) w.full) (\xs => atPos (SubjectRelation w.target) xs p)
    buildArm : NE SqlIdent -> List SqlIdent -> (Nat, Ins (rosterOf (envOf cs))) -> Outcome (CteNeed cs)
    buildArm pkLs eqLs (i, z) =
      andThen (stagedRows sts aliasX z) $ \sz =>
      andThen (guardNeeds cs sts [50] aliasX z) $ \gs =>
      andThen (rowAt sts sz.stage aliasX z Stored (insKey z)) $ \zk =>
      andThen (rowAtList sz.stage aliasX z equal) $ \zeq =>
      mapOutcome (\zp =>
        let isTgt = if insChange z == insChange ins then notE (col aliasX sts.settled) else ELit (LitBool False) in
        StageArmNeed (armCteAlias i)
          (selectAs (int4 i) (fcol 0)
           ::: [ selectAs (col aliasX sts.document) (fcol 1), selectAs (col aliasX sts.ordinal) (fcol 2)
               , selectAs (col aliasX sts.settled) (fcol 3), selectAs isTgt (fcol 4)
               , selectAs (keyText (insKey z) zk) (fcol 5), selectAs zp (fcol 6) ]
           ++ selectList zk pkLs ++ selectListL zeq eqLs)
          sz.stage aliasX (map holdsOf sz.keeps) gs)
        (rowAtOne sz.stage aliasX z period)

-- Pure SQL builders for windowed SequencePositions CTEs (small top-level definitions for fast Idris elaboration).
seqMArmSelect : SqlIdent -> NE SqlIdent -> NE SqlIdent -> SelectCore 0
seqMArmSelect c pkLs grpLs =
  MkSelectCore SelectAll
    (selectSelf c (fcol 0) ::: selectSelves c [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6, fcol 7]
     ++ selectSelvesNE c pkLs ++ selectSelvesNE c grpLs)
    [FromCte c c] NoWhere [] NoHaving

seqMAllQuery : List SqlIdent -> NE SqlIdent -> NE SqlIdent -> SelectStmt 0
seqMAllQuery armNames pkLs grpLs =
  let arms = case armNames of
        [] => seqMArmSelect (armCteAlias 0) pkLs grpLs ::: []
        (n :: ns) => seqMArmSelect n pkLs grpLs ::: map (\m => seqMArmSelect m pkLs grpLs) ns in
  unionSelect arms

seqMStatsQuery : Nat -> NE SqlIdent -> NE SqlIdent -> NE SqlIdent -> Nat -> SelectStmt 0
seqMStatsQuery targetChg pkLs grpLs outGrpLs base =
  let u = winSubAlias 0
      v = winSubAlias 1
      w = winSubAlias 2
      z = winSubAlias 3
      pksU = neToList (neCols u pkLs)
      docU = col u (fcol 1)
      setU = col u (fcol 3)
      chgU = col u (fcol 5)
      pkMinSetC = fcol base
      pkMinDocChgC = fcol (base + 1)
      rnPkC = fcol (base + 2)
      rnDocPkC = fcol (base + 3)
      rnPkOrd = flagOrder setU [MkOrderItem docU SortAsc, MkOrderItem chgU SortAsc, MkOrderItem (col u (fcol 0)) SortAsc, MkOrderItem (col u (fcol 2)) SortAsc]
      rnDocOrd = MkOrderItem chgU SortAsc ::: [MkOrderItem (col u (fcol 0)) SortAsc, MkOrderItem (col u (fcol 2)) SortAsc]
      s0 = plainSel
             (selectSelf u (fcol 1) ::: selectSelves u [fcol 3, fcol 4, fcol 5, fcol 6, fcol 7]
              ++ selectSelvesNE u grpLs
              ++ [ selectAs (EWindow (PartMin (ECase ((setU, asInt8 docU) ::: []) maxDocSentinel)) pksU) pkMinSetC
                 , selectAs (EWindow (PartMin chgU) (pksU ++ [docU])) pkMinDocChgC
                 , selectAs (ERunning RunCount pksU rnPkOrd) rnPkC
                 , selectAs (ERunning RunCount (pksU ++ [docU]) rnDocOrd) rnDocPkC ])
             (FromCte (winCteAlias 1) u) NoWhere
      isFirstSetC = fcol base
      isUnsFreshC = fcol (base + 1)
      isSameEarlierC = fcol (base + 2)
      isTgtFreshC = fcol (base + 3)
      vDoc = col v (fcol 1)
      vSet = col v (fcol 3)
      vChg = col v (fcol 5)
      freshNotSet = EBinOp OpGte (col v pkMinSetC) (asInt8 vDoc)
      s1 = plainSel
             (selectSelf v (fcol 1) ::: selectSelves v [fcol 6, fcol 7] ++ selectSelvesNE v grpLs
              ++ [ selectAs (EBinOp OpAnd vSet (eq (col v rnPkC) (int8 1))) isFirstSetC
                 , selectAs (EBinOp OpAnd (notE vSet) freshNotSet) isUnsFreshC
                 , selectAs (EBinOp OpAnd (notE vSet) (EBinOp OpAnd freshNotSet (EBinOp OpAnd (lt vChg (int4 targetChg)) (eq (col v rnDocPkC) (int8 1))))) isSameEarlierC
                 , selectAs (EBinOp OpAnd (col v (fcol 4)) (EBinOp OpAnd freshNotSet (EBinOp OpGte (col v pkMinDocChgC) vChg))) isTgtFreshC ])
             (FromSubquery NonLateral s0 v) NoWhere
      grpsW = neToList (neCols w grpLs)
      wDoc = col w (fcol 1)
      minUnsC = fcol base
      setAddC = fcol (base + 1)
      sameAddC = fcol (base + 2)
      nDC = fcol (base + 4)
      s2 = plainSel
             (selectSelf w (fcol 1) ::: selectSelves w [fcol 6, fcol 7, isTgtFreshC] ++ selectSelvesNE w grpLs
              ++ [ selectAs (EWindow (PartMin (ECase ((col w isUnsFreshC, asInt8 wDoc) ::: []) maxDocSentinel)) grpsW) minUnsC
                 , selectAs (ERunning (RunSum (ECase ((col w isFirstSetC, int4 1) ::: []) (int4 0))) grpsW (MkOrderItem wDoc SortAsc ::: [])) setAddC
                 , selectAs (EWindow (PartSum (ECase ((col w isSameEarlierC, int4 1) ::: []) (int4 0))) (grpsW ++ [wDoc])) sameAddC
                 , selectAs (EWindow (PartSum (ECase ((col w isTgtFreshC, int4 1) ::: []) (int4 0))) (grpsW ++ [wDoc])) nDC ])
             (FromSubquery NonLateral s1 w) NoWhere in
  plainSel
    (selectAs (col z (fcol 1)) (fcol 0)
     ::: [ selectAs (col z (fcol 6)) (fcol 1), selectAs (col z (fcol 7)) (fcol 2)
         , selectAs (col z minUnsC) (fcol 3), selectAs (col z setAddC) (fcol 4)
         , selectAs (col z sameAddC) (fcol 5), selectAs (col z nDC) (fcol 6) ]
     ++ zipWith (\s, d => selectAs (col z s) d) (neToList grpLs) (neToList outGrpLs))
    (FromSubquery NonLateral s2 z) (whereHolds (col z isTgtFreshC))

seqDistinctGrpsQuery : NE SqlIdent -> SelectStmt 0
seqDistinctGrpsQuery outGrpLs =
  let u = winSubAlias 0
      MkNonEmpty g0 gs = outGrpLs in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll
    (selectSelf u g0 ::: selectSelves u gs) [FromCte (winCteAlias 2) u] NoWhere [] NoHaving)) [] NoLimit NoOffset

seqFinalQuery : Nat -> List SqlIdent -> NE SqlIdent -> SelectStmt 0
seqFinalQuery targetChg ownerArmNames outGrpLs =
  let u = winSubAlias 0
      w = winSubAlias 1
      g = neLen outGrpLs
      uGrpLs = colsFrom 12 outGrpLs
      oGrpLs = colsFrom 3 outGrpLs
      base = 12 + g
      grpInTblC = fcol base
      grpTblCntC = fcol (base + 1)
      oMinSetC = fcol (base + 2)
      oMinUnsC = fcol (base + 3)
      oHasOwnC = fcol (base + 4)
      ownArm = \nm => MkSelectCore SelectAll
                        (selectAs (int4 0) (fcol 0)
                         ::: [ selectAs (int4 0) (fcol 1), selectAs (ELit (LitBool False)) (fcol 2), selectAs (int4 0) (fcol 3)
                             , selectAs (col nm (fcol 0)) (fcol 4), selectAs (col nm (fcol 1)) (fcol 5)
                             , selectAs emptyTextLit (fcol 6), selectAs (int8 0) (fcol 7)
                             , selectAs maxDocSentinel (fcol 8), selectAs (int8 0) (fcol 9)
                             , selectAs (int8 0) (fcol 10), selectAs (int8 0) (fcol 11) ]
                         ++ zipWith (\s, d => selectAs (col nm s) d) (neToList outGrpLs) (neToList uGrpLs))
                        [FromCte nm nm] NoWhere [] NoHaving
      oWriterArm = \nm => MkSelectCore SelectAll
                            (selectAs (int4 1) (fcol 0)
                             ::: [ selectAs (col nm (fcol 0)) (fcol 1), selectAs (col nm (fcol 1)) (fcol 2), selectAs (col nm (fcol 2)) (fcol 3)
                                 , selectAs (ELit (LitBool False)) (fcol 4), selectAs (int8 0) (fcol 5)
                                 , selectAs emptyTextLit (fcol 6), selectAs (int8 0) (fcol 7)
                                 , selectAs maxDocSentinel (fcol 8), selectAs (int8 0) (fcol 9)
                                 , selectAs (int8 0) (fcol 10), selectAs (int8 0) (fcol 11) ]
                             ++ zipWith (\s, d => selectAs (col nm s) d) (neToList oGrpLs) (neToList uGrpLs))
                            [FromCte nm nm] NoWhere [] NoHaving
      tgtArm = MkSelectCore SelectAll
                 (selectAs (int4 2) (fcol 0)
                  ::: [ selectAs (col (winCteAlias 2) (fcol 0)) (fcol 1), selectAs (ELit (LitBool False)) (fcol 2), selectAs (int4 0) (fcol 3)
                      , selectAs (ELit (LitBool False)) (fcol 4), selectAs (int8 0) (fcol 5)
                      , selectAs (col (winCteAlias 2) (fcol 1)) (fcol 6), selectAs (col (winCteAlias 2) (fcol 2)) (fcol 7)
                      , selectAs (col (winCteAlias 2) (fcol 3)) (fcol 8), selectAs (col (winCteAlias 2) (fcol 4)) (fcol 9)
                      , selectAs (col (winCteAlias 2) (fcol 5)) (fcol 10), selectAs (col (winCteAlias 2) (fcol 6)) (fcol 11) ]
                  ++ zipWith (\s, d => selectAs (col (winCteAlias 2) s) d) (neToList outGrpLs) (neToList uGrpLs))
                 [FromCte (winCteAlias 2) (winCteAlias 2)] NoWhere [] NoHaving
      grpsU = neToList (neCols u uGrpLs)
      is0 = eq (col u (fcol 0)) (int4 0)
      is1 = eq (col u (fcol 0)) (int4 1)
      s0 = plainSel
             (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 6, fcol 7, fcol 8, fcol 9, fcol 10, fcol 11]
              ++ [ selectAs (EWindow (PartBoolOr (EBinOp OpAnd is0 (col u (fcol 4)))) grpsU) grpInTblC
                 , selectAs (EWindow (PartMax (ECase ((is0, col u (fcol 5)) ::: []) (int8 0))) grpsU) grpTblCntC
                 , selectAs (EWindow (PartMin (ECase ((EBinOp OpAnd is1 (col u (fcol 2)), asInt8 (col u (fcol 1))) ::: []) maxDocSentinel)) grpsU) oMinSetC
                 , selectAs (EWindow (PartMin (ECase ((EBinOp OpAnd is1 (notE (col u (fcol 2))), asInt8 (col u (fcol 1))) ::: []) maxDocSentinel)) grpsU) oMinUnsC
                 , selectAs (EWindow (PartBoolOr (EBinOp OpAnd is1 (lt (col u (fcol 3)) (int4 targetChg)))) (grpsU ++ [col u (fcol 1)])) oHasOwnC ])
             (FromSubquery NonLateral (unionSelect (ownArm (winCteAlias 4) ::: (ownArm (winCteAlias 5) :: map oWriterArm ownerArmNames ++ [tgtArm]))) u)
             NoWhere
      wDoc = col w (fcol 1)
      settledOwn = EBinOp OpOr (col w grpInTblC) (EBinOp OpOr (lt (col w oMinSetC) (asInt8 wDoc)) (col w oHasOwnC))
      unsOwn = EBinOp OpAnd (notE settledOwn) (lt (col w oMinUnsC) (asInt8 wDoc))
      hasUns = EBinOp OpOr (lt (col w (fcol 8)) (asInt8 wDoc)) unsOwn
      baseCnt = EBinOp OpAdd (col w grpTblCntC) (EBinOp OpAdd (col w (fcol 9)) (col w (fcol 10)))
      badPos = EBinOp OpOr (notE settledOwn) (EBinOp OpOr (lt (col w (fcol 7)) baseCnt) (EBinOp OpGte (col w (fcol 7)) (EBinOp OpAdd baseCnt (col w (fcol 11))))) in
  plainSel
    (selectAs wDoc (fcol 0) ::: [selectAs (col w (fcol 6)) (fcol 1), selectAs (notE hasUns) (fcol 2)])
    (FromSubquery NonLateral s0 w)
    (WhereExpr (Holds (eq (col w (fcol 0)) (int4 2)) ::: [Holds (EBinOp OpOr hasUns badPos)]))

-- Windowed check for SequencePositions (positioned g.sequence): validates that each document's fresh member positions
-- per owner form a contiguous run starting at the owner's current count (stored + settled earlier docs + earlier
-- same-doc changes) and that the owner exists (in table, settled earlier doc, or earlier same-doc change), matching
-- DmlAppendCheck (`23514`, DETAIL in exact `(group..., position)` order).
sequenceWindow : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> (grp, law : Nat) -> Ins (rosterOf (envOf cs))
              -> QualName -> QualIdent -> Heading (rosterOf (envOf cs)) -> NE (Nat, Nat) -> Nat -> SqlIdent
              -> List (Ins (rosterOf (envOf cs))) -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
sequenceWindow _ _ _ _ _ _ _ _ _ _ _ [] _ = Done []
sequenceWindow cs sts grp law ins owner ownerTable _ group posCol countCol writers@(_ :: _) ownerWriters =
  let q = insTarget ins
      a = neLen (insKey ins)
      g = neLen group
      pkLs = colsFrom 8 (insKey ins)
      grpLs = colsFrom (8 + a) group
      base = 8 + a + g
      outGrpLs = colsFrom 7 group
      oGrpLs = colsFrom 3 group
      mNum = numberedFrom 0 writers
      km = length writers
      oNum = numberedFrom km ownerWriters
      mArmNames = map (\(i, _) => armCteAlias i) mNum
      oArmNames = map (\(i, _) => armCteAlias i) oNum in
  case relationNamed cs owner of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation owner)))
    Found ownerRg =>
      andThen (gatherAll (buildMArm pkLs grpLs) mNum) $ \mArms =>
      andThen (gatherAll (buildOArm oGrpLs) oNum) $ \oArms =>
      andThen (tableNeed cs Lacking q (sts.catalogue.catTable q) (aliasAt [2, 0]) (insKey ins) (neCols aliasX pkLs) []) $ \pkTableNone =>
      andThen (gatherAll (columnAtPos cs ownerRg) (neToList (neMap snd group))) $ \oCols =>
      let oJoinAlias = aliasAt [4, 0]
          oJoinBound = zip oCols (neToList (neCols aliasX outGrpLs))
          oJoin = JoinTableNeed ownerRg ownerTable oJoinAlias oJoinBound [] in
      andThen (tableNeed cs Lacking owner ownerTable (aliasAt [5, 0]) (neMap snd group) (neCols aliasX outGrpLs) []) $ \ownMiss =>
      let c0 = PlainCteNeed (winCteAlias 0) (seqMAllQuery mArmNames pkLs grpLs)
          c1 = CteProbeNeed (winCteAlias 1)
                 (selectSelf aliasX (fcol 0) ::: selectSelves aliasX [fcol 1, fcol 2, fcol 3, fcol 4, fcol 5, fcol 6, fcol 7]
                  ++ selectSelvesNE aliasX pkLs ++ selectSelvesNE aliasX grpLs)
                 (winCteAlias 0) aliasX [] [pkTableNone]
          c2 = PlainCteNeed (winCteAlias 2) (seqMStatsQuery (insChange ins) pkLs grpLs outGrpLs base)
          c3 = PlainCteNeed (winCteAlias 3) (seqDistinctGrpsQuery outGrpLs)
          c4 = CteJoinNeed (winCteAlias 4)
                 (selectAs (ELit (LitBool True)) (fcol 0)
                  ::: [selectAs (ECast (col oJoinAlias countCol) (TyBuiltin TInt8)) (fcol 1)]
                  ++ selectSelvesNE aliasX outGrpLs)
                 (winCteAlias 3) aliasX [oJoin] [] []
          c5 = CteProbeNeed (winCteAlias 5)
                 (selectAs (ELit (LitBool False)) (fcol 0)
                  ::: [selectAs (int8 0) (fcol 1)]
                  ++ selectSelvesNE aliasX outGrpLs)
                 (winCteAlias 3) aliasX [] [ownMiss]
          c6 = PlainCteNeed (winCteAlias 6) (seqFinalQuery (insChange ins) oArmNames outGrpLs) in
      Done [WindowCore grp law (mArms ++ oArms ++ [c0, c1, c2, c3, c4, c5, c6]) (winCteAlias 6)
              (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (col aliasX (fcol 2)) [] []]
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)
    rowAtOne : Stage (rosterOf (envOf cs)) -> SqlIdent -> Ins (rosterOf (envOf cs)) -> Nat -> Outcome (SqlExpr 0 NotNull)
    rowAtOne st a (_ ** w) p =
      andThen (projSql (render sts st a) w.full) (\xs => atPos (SubjectRelation w.target) xs p)
    seqKeyText : NE (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
    seqKeyText (MkNonEmpty g0 gs) posE = ECast (ERow (g0 ::: (gs ++ [posE]))) (TyBuiltin TText)
    buildMArm : NE SqlIdent -> NE SqlIdent -> (Nat, Ins (rosterOf (envOf cs))) -> Outcome (CteNeed cs)
    buildMArm pkLs grpLs (i, z) =
      andThen (stagedRows sts aliasX z) $ \sz =>
      andThen (guardNeeds cs sts [50] aliasX z) $ \gs =>
      andThen (rowAt sts sz.stage aliasX z Stored (insKey z)) $ \zk =>
      andThen (rowAt sts sz.stage aliasX z Stored (neMap fst group)) $ \zg =>
      mapOutcome (\zp =>
        let isTgt = if insChange z == insChange ins then notE (col aliasX sts.settled) else ELit (LitBool False) in
        StageArmNeed (armCteAlias i)
          (selectAs (int4 i) (fcol 0)
           ::: [ selectAs (col aliasX sts.document) (fcol 1), selectAs (col aliasX sts.ordinal) (fcol 2)
               , selectAs (col aliasX sts.settled) (fcol 3), selectAs isTgt (fcol 4)
               , selectAs (int4 (insChange z)) (fcol 5), selectAs (seqKeyText zg zp) (fcol 6)
               , selectAs (ECast zp (TyBuiltin TInt8)) (fcol 7) ]
           ++ selectList zk pkLs ++ selectList zg grpLs)
          sz.stage aliasX (map holdsOf sz.keeps) gs)
        (rowAtOne sz.stage aliasX z posCol)
    buildOArm : NE SqlIdent -> (Nat, Ins (rosterOf (envOf cs))) -> Outcome (CteNeed cs)
    buildOArm oGrpLs (i, ow) =
      andThen (stagedRows sts aliasX ow) $ \so =>
      andThen (guardNeeds cs sts [50] aliasX ow) $ \gs =>
      mapOutcome (\og =>
        StageArmNeed (armCteAlias i)
          (selectAs (col aliasX sts.document) (fcol 0)
           ::: [selectAs (col aliasX sts.settled) (fcol 1), selectAs (int4 (insChange ow)) (fcol 2)]
           ++ selectList og oGrpLs)
          so.stage aliasX (map holdsOf so.keeps) gs)
        (rowAt sts so.stage aliasX ow Stored (neMap snd group))

-- Accumulator-aware commit-time checks (`AccRejected`: `AccumulatedTupleProbe` and `DenialProbe`/`DerivedTupleProbe`
-- over owners with `g.counted` / `g.sequence` / `g.fold` accumulators).
--
-- Computes exact post-document owner rows `O_eff(doc, pk_O)` across base-table rows, settled earlier documents,
-- own-document owner inserts, and deduplicated fresh member inserts across all active families (Count, Sum, Max,
-- filtered folds, sum-arm field folds, and computed columns reading accumulators), deferring any document where an
-- earlier unsettled document touches the same owner key (`certain = false`) so the earliest unsettled document per
-- owner always decides in O(s log n) with exact `g.call` parity.

accCteAlias : Nat -> SqlIdent
accCteAlias i = spell (LowerAlias (5000 + cast i))

accProbeAlias : Nat -> SqlIdent
accProbeAlias i = spell (LowerAlias (6000 + cast i))

accJoinAlias : Nat -> SqlIdent
accJoinAlias i = spell (LowerAlias (7000 + cast i))

record AccColSpec (cs : CheckedSchema) where
  constructor MkAccColSpec
  colPos : Nat
  colIdent : SqlIdent
  colSqlTy : SqlType
  identVal : Integer

record FamEndSpec (cs : CheckedSchema) where
  constructor MkFamEndSpec
  ownerColPos : Nat
  monoid : MonoidDesc
  identVal : Integer
  step : StepSpell cs
  flt : Maybe (m : Decl (envOf cs) KRelation ** TupleCheck (heading (envOf cs) m))

record ActiveFam (cs : CheckedSchema) where
  constructor MkActiveFam
  memberName : QualName
  memberTable : QualIdent
  memberWriters : List1 (Ins (rosterOf (envOf cs)))
  memberGrpPos : NonEmpty Nat
  ends : List1 (FamEndSpec cs)

record BuiltFam (cs : CheckedSchema) where
  constructor MkBuiltFam
  memDocCte : SqlIdent
  cumCte : SqlIdent
  ends : List (Nat, MonoidDesc, Integer)

record OwnerPipeline (cs : CheckedSchema) where
  constructor MkOwnerPipeline
  ownerRg : Decl (envOf cs) KRelation
  ownerName : QualName
  ownerTable : QualIdent
  oh : Heading (rosterOf (envOf cs))
  pkPos : NonEmpty Nat
  nonAccPos : List Nat
  accSpecs : List (AccColSpec cs)
  hasOwnerWriters : Bool
  hasActiveFams : Bool
  ctes : List (CteNeed cs)
  effCte : SqlIdent
  settledCte : SqlIdent
  touchedCte : SqlIdent
  nextCte : Nat
  nextProbe : Nat

accMemAllQuery : List SqlIdent -> NE SqlIdent -> NE SqlIdent -> List SqlIdent -> SelectStmt 0
accMemAllQuery armNames mPkLs grpLs endLs =
  let one = \c => MkSelectCore SelectAll
                    (selectSelf c (fcol 0) ::: selectSelves c [fcol 1, fcol 2, fcol 3, fcol 4]
                     ++ selectSelvesNE c mPkLs ++ selectSelvesNE c grpLs ++ selectSelves c endLs)
                    [FromCte c c] NoWhere [] NoHaving in
  case armNames of
    [] => unionSelect (one (accCteAlias 0) ::: [])
    (n :: ns) => unionSelect (one n ::: map one ns)

accMemDocQuery : SqlIdent -> NE SqlIdent -> NE SqlIdent -> List (SqlIdent, MonoidDesc, Integer) -> Nat -> SelectStmt 0
accMemDocQuery freshCte mPkLs grpLs ends base =
  let u = winSubAlias 0
      v = winSubAlias 1
      mPksU = neToList (neCols u mPkLs)
      docU = col u (fcol 1)
      ordU = col u (fcol 2)
      setU = col u (fcol 3)
      chgU = col u (fcol 4)
      armU = col u (fcol 0)
      pkMinSetC = fcol base
      pkMinUnsC = fcol (base + 1)
      rnPkSetC = fcol (base + 2)
      rnDocPkC = fcol (base + 3)
      rnSetOrd = flagOrder setU [MkOrderItem docU SortAsc, MkOrderItem chgU SortAsc, MkOrderItem armU SortAsc, MkOrderItem ordU SortAsc]
      rnDocOrd = MkOrderItem chgU SortAsc ::: [MkOrderItem armU SortAsc, MkOrderItem ordU SortAsc]
      s0 = plainSel
             (selectSelf u (fcol 1) ::: selectSelves u [fcol 3] ++ selectSelvesNE u grpLs
              ++ selectSelves u (map fst ends)
              ++ [ selectAs (EWindow (PartMin (ECase ((setU, asInt8 docU) ::: []) maxDocSentinel)) mPksU) pkMinSetC
                 , selectAs (EWindow (PartMin (ECase ((notE setU, asInt8 docU) ::: []) maxDocSentinel)) mPksU) pkMinUnsC
                 , selectAs (ERunning RunCount mPksU rnSetOrd) rnPkSetC
                 , selectAs (ERunning RunCount (mPksU ++ [docU]) rnDocOrd) rnDocPkC ])
             (FromCte freshCte u) NoWhere
      vDoc = col v (fcol 1)
      vSet = col v (fcol 3)
      freshNotSet = EBinOp OpGte (col v pkMinSetC) (asInt8 vDoc)
      isSetRow = EBinOp OpAnd vSet (eq (col v rnPkSetC) (int8 1))
      isUnsFresh = EBinOp OpAnd (notE vSet) freshNotSet
      isOwnRow = EBinOp OpAnd isUnsFresh (eq (col v rnDocPkC) (int8 1))
      hasUnsPk = EBinOp OpAnd isOwnRow (lt (col v pkMinUnsC) (asInt8 vDoc))
      gLen = neLen grpLs
      outGrpLs = colsFrom 4 grpLs
      stepAgg : (Nat, (SqlIdent, MonoidDesc, Integer)) -> List (SelectItem 0)
      stepAgg (idx, (el, mo, idv)) =
        let setL = fcol (4 + gLen + 2 * idx)
            ownL = fcol (4 + gLen + 2 * idx + 1)
            vE = col v el in
        case mo of
          MonoidMax =>
            [ selectAs (EAggOfGroup (AggUnary AggMax AggAll (ECase ((isSetRow, vE) ::: []) (int8 idv)) [])) setL
            , selectAs (EAggOfGroup (AggUnary AggMax AggAll (ECase ((isOwnRow, vE) ::: []) (int8 idv)) [])) ownL ]
          _ =>
            [ selectAs (ECast (EAggOfGroup (AggUnary AggSum AggAll (ECase ((isSetRow, vE) ::: []) (int8 0)) [])) (TyBuiltin TInt8)) setL
            , selectAs (ECast (EAggOfGroup (AggUnary AggSum AggAll (ECase ((isOwnRow, vE) ::: []) (int8 0)) [])) (TyBuiltin TInt8)) ownL ] in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
    (selectAs vDoc (fcol 0)
     ::: [ selectAs (EAggOfGroup (AggUnary AggBoolOr AggAll isUnsFresh [])) (fcol 1)
         , selectAs (EAggOfGroup (AggUnary AggBoolOr AggAll hasUnsPk [])) (fcol 2)
         , selectAs (EAggOfGroup (AggUnary AggBoolOr AggAll vSet [])) (fcol 3) ]
     ++ zipWith (\s, d => selectAs (col v s) d) (neToList grpLs) (neToList outGrpLs)
     ++ concatMap stepAgg (numberedFrom 0 ends))
    [FromSubquery NonLateral s0 v]
    NoWhere
    (vDoc :: neToList (neCols v grpLs))
    NoHaving)) [] NoLimit NoOffset

accTouchedPairsQuery : List SqlIdent -> List SqlIdent -> NE SqlIdent -> SelectStmt 0
accTouchedPairsQuery ownArms memDocs pkLs =
  let u = winSubAlias 0
      outPkLs = colsFrom 4 pkLs
      ownArm = \nm => MkSelectCore SelectAll
                        (selectAs (col nm (fcol 0)) (fcol 0)
                         ::: [ selectAs (notE (col nm (fcol 1))) (fcol 1)
                             , selectAs (ELit (LitBool False)) (fcol 2)
                             , selectAs (col nm (fcol 1)) (fcol 3) ]
                         ++ zipWith (\s, d => selectAs (col nm s) d) (neToList (colsFrom 4 pkLs)) (neToList outPkLs))
                        [FromCte nm nm] NoWhere [] NoHaving
      memArm = \nm => MkSelectCore SelectAll
                        (selectAs (col nm (fcol 0)) (fcol 0)
                         ::: [ selectAs (ELit (LitBool False)) (fcol 1)
                             , selectAs (col nm (fcol 1)) (fcol 2)
                             , selectAs (col nm (fcol 3)) (fcol 3) ]
                         ++ zipWith (\s, d => selectAs (col nm s) d) (neToList (colsFrom 4 pkLs)) (neToList outPkLs))
                        [FromCte nm nm] NoWhere [] NoHaving
      arms = map ownArm ownArms ++ map memArm memDocs
      uBody = case arms of
        [] => unionSelect (MkSelectCore SelectAll
                (selectAs (int4 0) (fcol 0)
                 ::: [ selectAs (ELit (LitBool False)) (fcol 1), selectAs (ELit (LitBool False)) (fcol 2), selectAs (ELit (LitBool False)) (fcol 3) ]
                 ++ map (\l => selectAs (int4 0) l) (neToList outPkLs))
                [] (whereHolds (ELit (LitBool False))) [] NoHaving ::: [])
        (a :: as) => unionSelect (a ::: as) in
  let b1 = EAggOfGroup (AggUnary AggBoolOr AggAll (col u (fcol 1)) [])
      b2 = EAggOfGroup (AggUnary AggBoolOr AggAll (col u (fcol 2)) [])
      b3 = EAggOfGroup (AggUnary AggBoolOr AggAll (col u (fcol 3)) []) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
    (selectSelf u (fcol 0)
     ::: [ selectAs b1 (fcol 1)
         , selectAs b2 (fcol 2)
         , selectAs b3 (fcol 3) ]
     ++ selectSelvesNE u outPkLs)
    [FromSubquery NonLateral uBody u]
    NoWhere
    (col u (fcol 0) :: neToList (neCols u outPkLs))
    (HavingExpr (EBinOp OpOr b1 (EBinOp OpOr b2 b3))))) [] NoLimit NoOffset

accDistinctKeysQuery' : SqlIdent -> NE SqlIdent -> SelectStmt 0
accDistinctKeysQuery' touchedCte pkLs =
  let u = winSubAlias 0
      srcPkLs = colsFrom 4 pkLs
      dstPkLs = colsFrom 0 pkLs
      MkNonEmpty s0 ss = srcPkLs
      MkNonEmpty d0 ds = dstPkLs in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll
    (selectAs (col u s0) d0 ::: zipWith (\s, d => selectAs (col u s) d) ss ds)
    [FromCte touchedCte u] NoWhere [] NoHaving)) [] NoLimit NoOffset

accOwnerSourcesQuery : SqlIdent -> List SqlIdent -> NE SqlIdent -> List SqlIdent -> List Integer -> SelectStmt 0
accOwnerSourcesQuery tblCte ownArms pkLs nonAccLs accIdents =
  let a = neLen pkLs
      b = length nonAccLs
      outPkLs = colsFrom 5 pkLs
      outNonLs = listColsFrom (5 + a) nonAccLs
      outAccLs = listColsFrom (5 + a + b) accIdents
      tblPkLs = colsFrom 0 pkLs
      tblNonLs = listColsFrom a nonAccLs
      tblAccLs = listColsFrom (a + b) accIdents
      ownPkLs = colsFrom 4 pkLs
      ownNonLs = listColsFrom (4 + a) nonAccLs
      tblArm = MkSelectCore SelectAll
                 (selectAs (int4 0) (fcol 0)
                  ::: [ selectAs (int4 0) (fcol 1), selectAs (ELit (LitBool True)) (fcol 2)
                      , selectAs (int4 0) (fcol 3), selectAs (int8 0) (fcol 4) ]
                  ++ zipWith (\s, d => selectAs (col tblCte s) d) (neToList tblPkLs) (neToList outPkLs)
                  ++ zipWith (\s, d => selectAs (col tblCte s) d) tblNonLs outNonLs
                  ++ zipWith (\s, d => selectAs (col tblCte s) d) tblAccLs outAccLs)
                 [FromCte tblCte tblCte] NoWhere [] NoHaving
      ownArm = \nm => MkSelectCore SelectAll
                        (selectAs (int4 1) (fcol 0)
                         ::: [ selectAs (col nm (fcol 0)) (fcol 1), selectAs (col nm (fcol 1)) (fcol 2)
                             , selectAs (col nm (fcol 2)) (fcol 3), selectAs (col nm (fcol 3)) (fcol 4) ]
                         ++ zipWith (\s, d => selectAs (col nm s) d) (neToList ownPkLs) (neToList outPkLs)
                         ++ zipWith (\s, d => selectAs (col nm s) d) ownNonLs outNonLs
                         ++ zipWith (\idv, d => selectAs (int8 idv) d) accIdents outAccLs)
                        [FromCte nm nm] NoWhere [] NoHaving in
  unionSelect (tblArm ::: map ownArm ownArms)

accOwnerRankedQuery : SqlIdent -> NE SqlIdent -> List SqlIdent -> List Integer -> SelectStmt 0
accOwnerRankedQuery srcCte pkLs nonAccLs accIdents =
  let u = winSubAlias 0
      a = neLen pkLs
      b = length nonAccLs
      m = length accIdents
      srcPkLs = colsFrom 5 pkLs
      srcNonLs = listColsFrom (5 + a) nonAccLs
      srcAccLs = listColsFrom (5 + a + b) accIdents
      base = 5 + a + b + m
      inTblC = fcol base
      minSetC = fcol (base + 1)
      minUnsC = fcol (base + 2)
      rnPreC = fcol (base + 3)
      rnOwnC = fcol (base + 4)
      roleU = col u (fcol 0)
      docU = col u (fcol 1)
      setU = col u (fcol 2)
      armU = col u (fcol 3)
      ordU = col u (fcol 4)
      pksU = neToList (neCols u srcPkLs)
      isTbl = eq roleU (int4 0)
      isOwnSet = EBinOp OpAnd (eq roleU (int4 1)) setU
      isOwnUns = EBinOp OpAnd (eq roleU (int4 1)) (notE setU)
      prio = ECase ((isTbl, int4 0) ::: [(setU, int4 1)]) (int4 2)
      preOrd = MkOrderItem prio SortAsc ::: [MkOrderItem docU SortAsc, MkOrderItem armU SortAsc, MkOrderItem ordU SortAsc]
      ownOrd = MkOrderItem armU SortAsc ::: [MkOrderItem ordU SortAsc] in
  plainSel
    (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 2]
     ++ selectSelvesNE u srcPkLs ++ selectSelves u srcNonLs ++ selectSelves u srcAccLs
     ++ [ selectAs (EWindow (PartBoolOr isTbl) pksU) inTblC
        , selectAs (EWindow (PartMin (ECase ((isOwnSet, asInt8 docU) ::: []) maxDocSentinel)) pksU) minSetC
        , selectAs (EWindow (PartMin (ECase ((isOwnUns, asInt8 docU) ::: []) maxDocSentinel)) pksU) minUnsC
        , selectAs (ERunning RunCount pksU preOrd) rnPreC
        , selectAs (ERunning RunCount (pksU ++ [docU]) ownOrd) rnOwnC ])
    (FromCte srcCte u) NoWhere

accOwnerForDocQuery : SqlIdent -> SqlIdent -> Bool -> NE SqlIdent -> List SqlIdent -> List Integer -> SelectStmt 0
accOwnerForDocQuery rankedCte touchedCte hasOwners pkLs nonAccLs accIdents =
  let p = winSubAlias 0
      t = winSubAlias 1
      a = neLen pkLs
      b = length nonAccLs
      m = length accIdents
      rPkLs = colsFrom 5 pkLs
      rNonLs = listColsFrom (5 + a) nonAccLs
      rAccLs = listColsFrom (5 + a + b) accIdents
      base = 5 + a + b + m
      inTblC = fcol base
      minSetC = fcol (base + 1)
      minUnsC = fcol (base + 2)
      rnPreC = fcol (base + 3)
      rnOwnC = fcol (base + 4)
      tPkLs = colsFrom 4 pkLs
      outPkLs = colsFrom 4 pkLs
      outNonLs = listColsFrom (4 + a) nonAccLs
      outAccLs = listColsFrom (4 + a + b) accIdents
      pkEq = andAll (zipWith (\rc, tc => eq (col p rc) (col t tc)) (neToList rPkLs) (neToList tPkLs))
      isUnsettledTarget = EBinOp OpOr (col t (fcol 1)) (col t (fcol 2))
      preCond = andAll [ eq (col p rnPreC) (int8 1)
                       , EBinOp OpOr (col p inTblC) (lt (col p minSetC) (asInt8 (col t (fcol 0))))
                       , EBinOp OpOr (eq (col p (fcol 0)) (int4 0)) (col p (fcol 2))
                       , isUnsettledTarget ]
      preOwnerUns = EBinOp OpAnd (notE (col p inTblC)) (lt (col p minUnsC) (asInt8 (col t (fcol 0))))
      armPre = MkSelectCore SelectAll
                 (selectAs (col t (fcol 0)) (fcol 0)
                  ::: [ selectAs (col t (fcol 1)) (fcol 1)
                      , selectAs (col t (fcol 2)) (fcol 2)
                      , selectAs preOwnerUns (fcol 3) ]
                  ++ zipWith (\s, d => selectAs (col p s) d) (neToList rPkLs) (neToList outPkLs)
                  ++ zipWith (\s, d => selectAs (col p s) d) rNonLs outNonLs
                  ++ zipWith (\s, d => selectAs (col p s) d) rAccLs outAccLs)
                 [FromJoin (InnerJoin pkEq) (FromCte rankedCte p) (FromCte touchedCte t)]
                 (whereHolds preCond) [] NoHaving
      newEq = EBinOp OpAnd pkEq (eq (col p (fcol 1)) (col t (fcol 0)))
      newCond = andAll [ eq (col p (fcol 0)) (int4 1)
                       , notE (col p (fcol 2))
                       , notE (col p inTblC)
                       , EBinOp OpGte (col p minSetC) (asInt8 (col t (fcol 0)))
                       , eq (col p rnOwnC) (int8 1)
                       , isUnsettledTarget ]
      newOwnerUns = lt (col p minUnsC) (asInt8 (col t (fcol 0)))
      armNew = MkSelectCore SelectAll
                 (selectAs (col t (fcol 0)) (fcol 0)
                  ::: [ selectAs (col t (fcol 1)) (fcol 1)
                      , selectAs (col t (fcol 2)) (fcol 2)
                      , selectAs newOwnerUns (fcol 3) ]
                  ++ zipWith (\s, d => selectAs (col p s) d) (neToList rPkLs) (neToList outPkLs)
                  ++ zipWith (\s, d => selectAs (col p s) d) rNonLs outNonLs
                  ++ zipWith (\s, d => selectAs (col p s) d) rAccLs outAccLs)
                 [FromJoin (InnerJoin newEq) (FromCte rankedCte p) (FromCte touchedCte t)]
                 (whereHolds newCond) [] NoHaving in
  if hasOwners then unionSelect (armPre ::: [armNew]) else unionSelect (armPre ::: [])

accFamCumQuery : SqlIdent -> SqlIdent -> NE SqlIdent -> List (Nat, MonoidDesc, Integer) -> SelectStmt 0
accFamCumQuery touchedCte memDocCte pkLs ends =
  let u = winSubAlias 0
      v = winSubAlias 1
      a = neLen pkLs
      tPkLs = colsFrom 4 pkLs
      mPkLs = colsFrom 4 pkLs
      uPkLs = colsFrom 3 pkLs
      identSteps : (Nat, (Nat, MonoidDesc, Integer)) -> List (SelectItem 0)
      identSteps (idx, (_, mo, idv)) =
        let val = case mo of { MonoidMax => int8 idv; _ => int8 0 } in
        [ selectAs val (fcol (3 + a + 2 * idx)), selectAs val (fcol (3 + a + 2 * idx + 1)) ]
      memSteps : (Nat, (Nat, MonoidDesc, Integer)) -> List (SelectItem 0)
      memSteps (idx, _) =
        [ selectAs (col memDocCte (fcol (4 + a + 2 * idx))) (fcol (3 + a + 2 * idx))
        , selectAs (col memDocCte (fcol (4 + a + 2 * idx + 1))) (fcol (3 + a + 2 * idx + 1)) ]
      arm0 = MkSelectCore SelectAll
               (selectAs (col touchedCte (fcol 0)) (fcol 0)
                ::: [ selectAs (ELit (LitBool False)) (fcol 1), selectAs (ELit (LitBool False)) (fcol 2) ]
                ++ zipWith (\s, d => selectAs (col touchedCte s) d) (neToList tPkLs) (neToList uPkLs)
                ++ concatMap identSteps (numberedFrom 0 ends))
               [FromCte touchedCte touchedCte] NoWhere [] NoHaving
      arm1 = MkSelectCore SelectAll
               (selectAs (col memDocCte (fcol 0)) (fcol 0)
                ::: [ selectAs (col memDocCte (fcol 1)) (fcol 1), selectAs (col memDocCte (fcol 2)) (fcol 2) ]
                ++ zipWith (\s, d => selectAs (col memDocCte s) d) (neToList mPkLs) (neToList uPkLs)
                ++ concatMap memSteps (numberedFrom 0 ends))
               [FromCte memDocCte memDocCte] NoWhere [] NoHaving
      grpStep : (Nat, (Nat, MonoidDesc, Integer)) -> List (SelectItem 0)
      grpStep (idx, (_, mo, _)) =
        let sl = fcol (3 + a + 2 * idx)
            ol = fcol (3 + a + 2 * idx + 1) in
        case mo of
          MonoidMax =>
            [ selectAs (EAggOfGroup (AggUnary AggMax AggAll (col u sl) [])) sl
            , selectAs (EAggOfGroup (AggUnary AggMax AggAll (col u ol) [])) ol ]
          _ =>
            [ selectAs (ECast (EAggOfGroup (AggUnary AggSum AggAll (col u sl) [])) (TyBuiltin TInt8)) sl
            , selectAs (ECast (EAggOfGroup (AggUnary AggSum AggAll (col u ol) [])) (TyBuiltin TInt8)) ol ]
      groupedCore = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                      (selectSelf u (fcol 0)
                       ::: [ selectAs (EAggOfGroup (AggUnary AggBoolOr AggAll (col u (fcol 1)) [])) (fcol 1)
                           , selectAs (EAggOfGroup (AggUnary AggBoolOr AggAll (col u (fcol 2)) [])) (fcol 2) ]
                       ++ selectSelvesNE u uPkLs
                       ++ concatMap grpStep (numberedFrom 0 ends))
                      [FromSubquery NonLateral (unionSelect (arm0 ::: [arm1])) u]
                      NoWhere
                      (col u (fcol 0) :: neToList (neCols u uPkLs))
                      NoHaving)) [] NoLimit NoOffset
      pksV = neToList (neCols v uPkLs)
      docV = col v (fcol 0)
      minUnsE = EWindow (PartMin (ECase ((col v (fcol 1), asInt8 docV) ::: []) maxDocSentinel)) pksV
      hasUnsE = EBinOp OpOr (lt minUnsE (asInt8 docV)) (col v (fcol 2))
      docOrd = MkOrderItem docV SortAsc ::: []
      cumStep : (Nat, (Nat, MonoidDesc, Integer)) -> List (SelectItem 0)
      cumStep (idx, (_, mo, _)) =
        let sl = fcol (3 + a + 2 * idx)
            ol = fcol (3 + a + 2 * idx + 1) in
        case mo of
          MonoidMax =>
            let setCum = ERunning (RunMax (col v sl)) pksV docOrd in
            [ selectAs setCum sl
            , selectAs (EFnCall (Catalog FnGreatest) [setCum, col v ol]) ol ]
          _ =>
            let setCum = ECast (ERunning (RunSum (col v sl)) pksV docOrd) (TyBuiltin TInt8) in
            [ selectAs setCum sl
            , selectAs (EBinOp OpAdd setCum (col v ol)) ol ] in
  plainSel
    (selectAs docV (fcol 0)
     ::: [ selectAs minUnsE (fcol 1), selectAs hasUnsE (fcol 2) ]
     ++ selectSelvesNE v uPkLs
     ++ concatMap cumStep (numberedFrom 0 ends))
    (FromSubquery NonLateral groupedCore v) NoWhere

accFindEnd : Nat -> List (Nat, BuiltFam cs) -> Lookup (Nat, Nat, MonoidDesc)
accFindEnd pos [] = Missing
accFindEnd pos ((fi, bf) :: rest) =
  case findFirst (\(_, (p, _, _)) => p == pos) (numberedFrom 0 bf.ends) of
    Found (ei, (_, mo, _)) => Found (fi, ei, mo)
    Missing => accFindEnd pos rest

accOwnerEffQuery : SqlIdent -> List (BuiltFam cs) -> NE SqlIdent -> List SqlIdent -> List (AccColSpec cs) -> SelectStmt 0
accOwnerEffQuery forDocCte fams pkLs nonAccLs accSpecs =
  let o0 = accJoinAlias 0
      a = neLen pkLs
      b = length nonAccLs
      oPkLs = colsFrom 4 pkLs
      oNonLs = listColsFrom (4 + a) nonAccLs
      oAccLs = listColsFrom (4 + a + b) accSpecs
      fPkLs = colsFrom 3 pkLs
      numberedFams = numberedFrom 0 fams
      joinFam : FromItem 0 -> (Nat, BuiltFam cs) -> FromItem 0
      joinFam acc (fi, bf) =
        let fa = accJoinAlias (S fi)
            cond = andAll (eq (col o0 (fcol 0)) (col fa (fcol 0))
                           :: zipWith (\oc, fc => eq (col o0 oc) (col fa fc)) (neToList oPkLs) (neToList fPkLs)) in
        FromJoin (InnerJoin cond) acc (FromCte bf.cumCte fa)
      fromItem = foldl joinFam (FromCte forDocCte o0) numberedFams
      hasUnsExpr = foldl (\acc, (fi, _) => EBinOp OpOr acc (col (accJoinAlias (S fi)) (fcol 2)))
                         (col o0 (fcol 3)) numberedFams
      effAccItem : (Nat, AccColSpec cs) -> SelectItem 0
      effAccItem (k, sp) =
        let dst = fcol (4 + a + b + k)
            baseE = col o0 dst in
        case accFindEnd sp.colPos numberedFams of
          Missing => selectAs baseE dst
          Found (fi, ei, mo) =>
            let fa = accJoinAlias (S fi)
                cumCol = fcol (3 + a + 2 * ei + 1) in
            case mo of
              MonoidMax => selectAs (EFnCall (Catalog FnGreatest) [baseE, col fa cumCol]) dst
              _ => selectAs (EBinOp OpAdd baseE (col fa cumCol)) dst in
  plainSel
    (selectSelf o0 (fcol 0)
     ::: [ selectSelf o0 (fcol 1), selectSelf o0 (fcol 2), selectAs hasUnsExpr (fcol 3) ]
     ++ selectSelvesNE o0 oPkLs ++ selectSelves o0 oNonLs
     ++ map effAccItem (numberedFrom 0 accSpecs))
    fromItem NoWhere

accFamUnsAllQuery : SqlIdent -> List (BuiltFam cs) -> NE SqlIdent -> List SqlIdent -> List Integer -> SelectStmt 0
accFamUnsAllQuery rankedCte fams pkLs nonAccLs accIdents =
  let u = winSubAlias 0
      a = neLen pkLs
      b = length nonAccLs
      m = length accIdents
      rPkLs = colsFrom 5 pkLs
      minUnsC = fcol (5 + a + b + m + 2)
      fPkLs = colsFrom 3 pkLs
      outPkLs = colsFrom 1 pkLs
      rArm = MkSelectCore SelectAll
               (selectAs (col rankedCte minUnsC) (fcol 0)
                ::: zipWith (\s, d => selectAs (col rankedCte s) d) (neToList rPkLs) (neToList outPkLs))
               [FromCte rankedCte rankedCte] NoWhere [] NoHaving
      fArm = \bf => MkSelectCore SelectAll
                      (selectAs (col bf.cumCte (fcol 1)) (fcol 0)
                       ::: zipWith (\s, d => selectAs (col bf.cumCte s) d) (neToList fPkLs) (neToList outPkLs))
                      [FromCte bf.cumCte bf.cumCte] NoWhere [] NoHaving in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
    (selectAs (EAggOfGroup (AggUnary AggMin AggAll (col u (fcol 0)) [])) (fcol 0)
     ::: selectSelvesNE u outPkLs)
    [FromSubquery NonLateral (unionSelect (rArm ::: map fArm fams)) u]
    NoWhere
    (neToList (neCols u outPkLs))
    NoHaving)) [] NoLimit NoOffset

accOwnerSettledQuery : SqlIdent -> SqlIdent -> SqlIdent -> List (BuiltFam cs) -> Bool
                    -> NE SqlIdent -> List SqlIdent -> List (AccColSpec cs) -> SelectStmt 0
accOwnerSettledQuery rankedCte touchedCte unsAllCte fams hasOwners pkLs nonAccLs accSpecs =
  let r = accJoinAlias 0
      u = accJoinAlias 1
      t = accJoinAlias 2
      a = neLen pkLs
      b = length nonAccLs
      m = length accSpecs
      rPkLs = colsFrom 5 pkLs
      rNonLs = listColsFrom (5 + a) nonAccLs
      rAccLs = listColsFrom (5 + a + b) accSpecs
      base = 5 + a + b + m
      inTblC = fcol base
      minSetC = fcol (base + 1)
      rnPreC = fcol (base + 3)
      uPkLs = colsFrom 1 pkLs
      tPkLs = colsFrom 4 pkLs
      fPkLs = colsFrom 3 pkLs
      outPkLs = colsFrom 3 pkLs
      outNonLs = listColsFrom (3 + a) nonAccLs
      outAccLs = listColsFrom (3 + a + b) accSpecs
      numberedFams = numberedFrom 0 fams
      ruEq = andAll (zipWith (\rc, uc => eq (col r rc) (col u uc)) (neToList rPkLs) (neToList uPkLs))
      rtEq = andAll (zipWith (\rc, tc => eq (col r rc) (col t tc)) (neToList rPkLs) (neToList tPkLs))
      armTbl = MkSelectCore SelectAll
                 (selectAs (ELit (LitBool True)) (fcol 0)
                  ::: [ selectAs (int8 0) (fcol 1), selectAs (col u (fcol 0)) (fcol 2) ]
                  ++ zipWith (\s, d => selectAs (col r s) d) (neToList rPkLs) (neToList outPkLs)
                  ++ zipWith (\s, d => selectAs (col r s) d) rNonLs outNonLs
                  ++ zipWith (\s, d => selectAs (col r s) d) rAccLs outAccLs)
                 [FromJoin (InnerJoin ruEq) (FromCte rankedCte r) (FromCte unsAllCte u)]
                 (whereHolds (eq (col r (fcol 0)) (int4 0))) [] NoHaving
      joinFam : FromItem 0 -> (Nat, BuiltFam cs) -> FromItem 0
      joinFam acc (fi, bf) =
        let fa = accJoinAlias (3 + fi)
            cond = andAll (eq (col t (fcol 0)) (col fa (fcol 0))
                           :: zipWith (\rc, fc => eq (col r rc) (col fa fc)) (neToList rPkLs) (neToList fPkLs)) in
        FromJoin (InnerJoin cond) acc (FromCte bf.cumCte fa)
      setFrom = foldl joinFam
                  (FromJoin (InnerJoin rtEq)
                     (FromJoin (InnerJoin ruEq) (FromCte rankedCte r) (FromCte unsAllCte u))
                     (FromCte touchedCte t))
                  numberedFams
      setAccItem : (Nat, AccColSpec cs) -> SelectItem 0
      setAccItem (k, sp) =
        let srcC = fcol (5 + a + b + k)
            dstC = fcol (3 + a + b + k)
            baseE = col r srcC in
        case accFindEnd sp.colPos numberedFams of
          Missing => selectAs baseE dstC
          Found (fi, ei, mo) =>
            let fa = accJoinAlias (3 + fi)
                setCumCol = fcol (3 + a + 2 * ei) in
            case mo of
              MonoidMax => selectAs (EFnCall (Catalog FnGreatest) [baseE, col fa setCumCol]) dstC
              _ => selectAs (EBinOp OpAdd baseE (col fa setCumCol)) dstC
      setCond = andAll [ eq (col r rnPreC) (int8 1)
                       , EBinOp OpOr (eq (col r (fcol 0)) (int4 0)) (col r (fcol 2))
                       , col t (fcol 3)
                       , EBinOp OpOr (col r inTblC) (lte (col r minSetC) (asInt8 (col t (fcol 0)))) ]
      armSet = MkSelectCore SelectAll
                 (selectAs (ELit (LitBool True)) (fcol 0)
                  ::: [ selectAs (asInt8 (col t (fcol 0))) (fcol 1), selectAs (col u (fcol 0)) (fcol 2) ]
                  ++ zipWith (\s, d => selectAs (col r s) d) (neToList rPkLs) (neToList outPkLs)
                  ++ zipWith (\s, d => selectAs (col r s) d) rNonLs outNonLs
                  ++ map setAccItem (numberedFrom 0 accSpecs))
                 [setFrom]
                 (whereHolds setCond) [] NoHaving
      armUnsOnly = MkSelectCore SelectAll
                     (selectAs (ELit (LitBool False)) (fcol 0)
                      ::: [ selectAs (int8 (-1)) (fcol 1), selectAs (asInt8 (col r (fcol 1))) (fcol 2) ]
                      ++ zipWith (\s, d => selectAs (col r s) d) (neToList rPkLs) (neToList outPkLs)
                      ++ zipWith (\s, d => selectAs (col r s) d) rNonLs outNonLs
                      ++ zipWith (\s, d => selectAs (col r s) d) rAccLs outAccLs)
                     [FromCte rankedCte r]
                     (whereHolds (andAll [ notE (col r inTblC), eq (col r (fcol 0)) (int4 1), notE (col r (fcol 2)) ]))
                     [] NoHaving in
  if hasOwners then unionSelect (armTbl ::: [armSet, armUnsOnly]) else unionSelect (armTbl ::: [armSet])

accAntiTouchedQuery : SqlIdent -> SqlIdent -> NE SqlIdent -> SelectStmt 0
accAntiTouchedQuery touchedCte tblCte pkLs =
  let u = winSubAlias 0
      w = winSubAlias 1
      a = neLen pkLs
      tPkLs = colsFrom 4 pkLs
      cPkLs = colsFrom 2 pkLs
      uPkLs = colsFrom 3 pkLs
      minTchC = fcol (3 + a)
      arm0 = MkSelectCore SelectAll
               (selectAs (int4 0) (fcol 0)
                ::: [ selectAs (col touchedCte (fcol 0)) (fcol 1), selectAs emptyTextLit (fcol 2) ]
                ++ zipWith (\s, d => selectAs (col touchedCte s) d) (neToList tPkLs) (neToList uPkLs))
               [FromCte touchedCte touchedCte] NoWhere [] NoHaving
      arm1 = MkSelectCore SelectAll
               (selectAs (int4 1) (fcol 0)
                ::: [ selectAs (col tblCte (fcol 0)) (fcol 1), selectAs (col tblCte (fcol 1)) (fcol 2) ]
                ++ zipWith (\s, d => selectAs (col tblCte s) d) (neToList cPkLs) (neToList uPkLs))
               [FromCte tblCte tblCte] NoWhere [] NoHaving
      pksU = neToList (neCols u uPkLs)
      s0 = plainSel
             (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 2]
              ++ [ selectAs (EWindow (PartMin (ECase ((eq (col u (fcol 0)) (int4 0), asInt8 (col u (fcol 1))) ::: []) maxDocSentinel)) pksU) minTchC ])
             (FromSubquery NonLateral (unionSelect (arm0 ::: [arm1])) u) NoWhere in
  plainSel
    (selectAs (col w (fcol 1)) (fcol 0) ::: [selectAs (col w (fcol 2)) (fcol 1)])
    (FromSubquery NonLateral s0 w)
    (WhereExpr (Holds (eq (col w (fcol 0)) (int4 1)) ::: [Holds (EBinOp OpGt (col w minTchC) (asInt8 (col w (fcol 1))))]))

accMaxSetQuery : SqlIdent -> SqlIdent -> NE SqlIdent -> List SqlIdent -> List SqlIdent -> List SqlIdent -> SelectStmt 0
accMaxSetQuery matchCte touchedCte oPkLs oNonLs oAccLs bColLs =
  let u = winSubAlias 0
      w = winSubAlias 1
      t = winSubAlias 2
      a = neLen oPkLs
      b = length oNonLs
      m = length oAccLs
      k = length bColLs
      base = 5 + a + b + m + k
      maxSetC = fcol base
      tPkLs = colsFrom 4 oPkLs
      partU = col u (fcol 0) :: col u (fcol 1) :: neToList (neCols u oPkLs)
      s0 = plainSel
             (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 2, fcol 3, fcol 4]
              ++ selectSelvesNE u oPkLs ++ selectSelves u oNonLs ++ selectSelves u oAccLs ++ selectSelves u bColLs
              ++ [selectAs (EWindow (PartMax (col u (fcol 3))) partU) maxSetC])
             (FromCte matchCte u) NoWhere
      notSelfTouched = NotExistsIn (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                         (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                         [FromCte touchedCte t]
                         (WhereExpr (Holds (eq (col t (fcol 0)) (col w (fcol 0)))
                                     ::: zipWith (\tc, wc => Holds (eq (col t tc) (col w wc))) (neToList tPkLs) (neToList oPkLs)))
                         [] NoHaving)) [] NoLimit NoOffset) in
  plainSel
    (selectSelf w (fcol 0) ::: selectSelves w [fcol 1, fcol 2, fcol 3, fcol 4]
     ++ selectSelvesNE w oPkLs ++ selectSelves w oNonLs ++ selectSelves w oAccLs ++ selectSelves w bColLs)
    (FromSubquery NonLateral s0 w)
    (WhereExpr (Holds (eq (col w (fcol 3)) (col w maxSetC)) ::: [notSelfTouched]))

-- Build the `OwnerPipeline` CTEs for one owner relation `ownerName` with needed columns `usedCols`.
buildOwnerPipeline : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> QualName
                  -> List Nat -> List (Ins (rosterOf (envOf cs))) -> Bool -> Nat -> Nat
                  -> Outcome (OwnerPipeline cs)
buildOwnerPipeline cs sts at ownerName usedCols ins needSettled nextCte0 nextProbe0 =
  case relationNamed cs ownerName of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation ownerName)))
    Found ownerRg =>
      let oh = heading (envOf cs) ownerRg
          pkPos = (keyPositions cs ownerRg).neHead
          ownerTable = sts.catalogue.catTable ownerName
          allCols = neToList (columns cs ownerRg)
          expandOne : Nat -> List Nat
          expandOne p = case findFirst (\c => columnPos c == p) allCols of
            Missing => [p]
            Found c => case columnRole cs c of
              Computed rt =>
                concatMap (\nm => case findFirst (\sc => identNameText (columnName cs sc) == nm) allCols of
                                    Found sc => [columnPos sc]
                                    Missing => []) (computedInputs rt)
              _ => [p]
          storedNeeded = nub (neToList pkPos ++ concatMap expandOne usedCols)
          isAccCol : Nat -> Bool
          isAccCol p = case findFirst (\c => columnPos c == p) allCols of
            Found c => case columnRole cs c of { Accumulated => True; _ => False }
            Missing => False
          nonAccPos = filter (\p => not (elem p (neToList pkPos)) && not (isAccCol p)) storedNeeded
          accPositions = filter isAccCol storedNeeded
          mkAccSpec : Nat -> Outcome (AccColSpec cs)
          mkAccSpec p = case findFirst (\c => columnPos c == p) allCols of
            Missing => ice (PastItsEnd MColumn (SubjectRelation ownerName))
            Found c => case accumulatorAt cs c of
              Found (OwnerAccumulator idv) =>
                let ty = columnType cs c in
                Done (MkAccColSpec p (sts.catalogue.catAttribute (Authored (columnName cs c)))
                        (sqlTypeOf sts.catalogue.catSpell sts.catalogue.sqlNames ty) idv)
              _ => loadWriteRefused at
          ownerWriters = writersOf ownerName ins
          aLen = neLen pkPos
          bLen = length nonAccPos
          pkLs = colsFrom 4 pkPos
          nonAccLs = listColsFrom (4 + aLen) nonAccPos in
      andThen (gatherAll mkAccSpec accPositions) $ \accSpecs =>
      andThen (buildActiveFams ownerRg pkPos accPositions) $ \activeFams =>
      andThen (buildOwnArms ownerWriters pkPos nonAccPos nextCte0 nextProbe0) $ \(ownArmCtes, ownArmNames, nc1, np1) =>
      andThen (buildFams activeFams pkPos nc1 np1) $ \(famPreCtes, famMeta, nc2, np2) =>
      let touchedCte = accCteAlias nc2
          distCte = accCteAlias (nc2 + 1)
          tblCte = accCteAlias (nc2 + 2)
          srcCte = accCteAlias (nc2 + 3)
          rankedCte = accCteAlias (nc2 + 4)
          forDocCte = accCteAlias (nc2 + 5)
          nc3 = nc2 + 6
          touchedCteNeed = PlainCteNeed touchedCte (accTouchedPairsQuery ownArmNames (map fst famMeta) pkLs)
          distCteNeed = PlainCteNeed distCte (accDistinctKeysQuery' touchedCte pkLs) in
      andThen (gatherAll (columnAtPos cs ownerRg) (neToList pkPos)) $ \oPkCols =>
      andThen (gatherAll (\p => mapOutcome (\c => sts.catalogue.catAttribute (Authored (columnName cs c))) (columnAtPos cs ownerRg p)) nonAccPos) $ \oNonIdents =>
      let oJoinAl = accProbeAlias np2
          np3 = S np2
          oJoinBound = zip oPkCols (neToList (neCols aliasX (colsFrom 0 pkPos)))
          oJoin = JoinTableNeed ownerRg ownerTable oJoinAl oJoinBound []
          tblPkLs = colsFrom 0 pkPos
          tblNonLs = listColsFrom aLen nonAccPos
          tblAccLs = listColsFrom (aLen + bLen) accSpecs
          tblItems = case (selectSelvesNE aliasX tblPkLs) of
                       [] => selectAs (int4 0) (fcol 0) ::: []
                       (i0 :: is) => i0 ::: (is ++ zipWith (\c, l => selectAs (col oJoinAl c) l) oNonIdents tblNonLs
                                                ++ zipWith (\sp, l => selectAs (ECast (col oJoinAl sp.colIdent) (TyBuiltin TInt8)) l) accSpecs tblAccLs)
          tblCteNeed = CteJoinNeed tblCte tblItems distCte aliasX [oJoin] [] []
          accIdents = map (.identVal) accSpecs
          srcCteNeed = PlainCteNeed srcCte (accOwnerSourcesQuery tblCte ownArmNames pkLs nonAccLs accIdents)
          rankedCteNeed = PlainCteNeed rankedCte (accOwnerRankedQuery srcCte pkLs nonAccLs accIdents)
          forDocCteNeed = PlainCteNeed forDocCte (accOwnerForDocQuery rankedCte touchedCte (not (null ownerWriters)) pkLs nonAccLs accIdents)
          (famCumCtes, builtFams, nc4) = buildFamCums touchedCte pkLs famMeta nc3
          effCte = accCteAlias nc4
          effCteNeed = PlainCteNeed effCte (accOwnerEffQuery forDocCte builtFams pkLs nonAccLs accSpecs)
          (setCtes, settledCte, nc5) =
            if needSettled
              then let unsCte = accCteAlias (nc4 + 1)
                       sCte = accCteAlias (nc4 + 2) in
                   ( [ PlainCteNeed unsCte (accFamUnsAllQuery rankedCte builtFams pkLs nonAccLs accIdents)
                     , PlainCteNeed sCte (accOwnerSettledQuery rankedCte touchedCte unsCte builtFams (not (null ownerWriters)) pkLs nonAccLs accSpecs) ]
                   , sCte, nc4 + 3)
              else ([], effCte, nc4 + 1) in
      Done (MkOwnerPipeline ownerRg ownerName ownerTable oh pkPos nonAccPos accSpecs
              (not (null ownerWriters)) (not (null activeFams))
              (ownArmCtes ++ famPreCtes ++ [touchedCteNeed, distCteNeed, tblCteNeed, srcCteNeed, rankedCteNeed, forDocCteNeed]
               ++ famCumCtes ++ [effCteNeed] ++ setCtes)
              effCte settledCte touchedCte nc5 np3)
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)

    rowAtList : Stage (rosterOf (envOf cs)) -> SqlIdent -> Ins (rosterOf (envOf cs)) -> List Nat -> Outcome (List (SqlExpr 0 NotNull))
    rowAtList st a (_ ** w) ps =
      andThen (projSql (render sts st a) w.full) (\xs => gatherAll (atPos (SubjectRelation w.target) xs) ps)

    buildActiveFams : Decl (envOf cs) KRelation -> NE Nat -> List Nat -> Outcome (List (ActiveFam cs))
    buildActiveFams ownerRg pkPos accPositions =
      mapOutcome concat (gatherAll oneSeq (ownerSequences cs ownerRg))
      where
        oneFold : CheckedFold cs -> Outcome (List (FamEndSpec cs))
        oneFold f =
          let p = columnPos f.end in
          if not (elem p accPositions) then Done []
          else case accumulatorAt cs f.end of
            Found (OwnerAccumulator idv) =>
              Done [MkFamEndSpec p f.monoid idv (stepSpellOf cs f.step) (map (\flt => (f.member ** flt)) f.filter)]
            _ => loadWriteRefused at

        oneSeq : CheckedSequence cs -> Outcome (List (ActiveFam cs))
        oneSeq sq =
          let mName = declName (envOf cs) sq.member
              mWs = writersOf mName ins in
          case mWs of
            [] => Done []
            (w0 :: ws) =>
              let cntEnd = if elem (columnPos sq.count) accPositions
                             then [MkFamEndSpec (columnPos sq.count) MonoidCount 0 StepCounted Nothing]
                             else [] in
              andThen (mapOutcome concat (gatherAll oneFold (foldsOver cs sq))) $ \fEnds =>
              case cntEnd ++ fEnds of
                [] => Done []
                (e0 :: es) =>
                  let pairs = map (\pr => (parentPos pr, childPos pr)) (neToList (nativePairs sq.inclusion))
                      findAll : List Nat -> Lookup (List Nat)
                      findAll [] = Found []
                      findAll (op :: ops) = case (lookupAssoc op pairs, findAll ops) of
                        (Found mp, Found mps) => Found (mp :: mps)
                        _ => Missing in
                  case findAll (neToList pkPos) of
                    Found (g0 :: gs) =>
                      Done [MkActiveFam mName (sts.catalogue.catTable mName) (w0 ::: ws) (MkNonEmpty g0 gs) (e0 ::: es)]
                    _ => loadWriteRefused at

    buildOwnArms : List (Ins (rosterOf (envOf cs))) -> NE Nat -> List Nat -> Nat -> Nat
                -> Outcome (List (CteNeed cs), List SqlIdent, Nat, Nat)
    buildOwnArms [] _ _ nc np = Done ([], [], nc, np)
    buildOwnArms ows pkPos nonAccPos nc0 np0 = go 0 nc0 np0 ows
      where
        go : Nat -> Nat -> Nat -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (CteNeed cs), List SqlIdent, Nat, Nat)
        go _ nc np [] = Done ([], [], nc, np)
        go idx nc np (ow :: rest) =
          let aLen = neLen pkPos
              pkLs = colsFrom 4 pkPos
              nonLs = listColsFrom (4 + aLen) nonAccPos
              cteNm = accCteAlias nc in
          andThen (stagedRows sts aliasX ow) $ \so =>
          andThen (multiGuardNeeds cs sts (6500 + np * 10) aliasX ow) $ \(gs, _) =>
          andThen (rowAt sts so.stage aliasX ow Stored pkPos) $ \pkE =>
          andThen (rowAtList so.stage aliasX ow nonAccPos) $ \nonE =>
          let cte = StageArmNeed cteNm
                      (selectAs (col aliasX sts.document) (fcol 0)
                       ::: [ selectAs (col aliasX sts.settled) (fcol 1)
                           , selectAs (int4 idx) (fcol 2)
                           , selectAs (col aliasX sts.ordinal) (fcol 3) ]
                       ++ selectList pkE pkLs ++ selectListL nonE nonLs)
                      so.stage aliasX (map holdsOf so.keeps) gs in
          mapOutcome (\(cs', nms, nc', np') => (cte :: cs', cteNm :: nms, nc', np')) (go (S idx) (S nc) (S np) rest)

    evalEndStep : Stage (rosterOf (envOf cs)) -> SqlIdent -> Ins (rosterOf (envOf cs)) -> FamEndSpec cs -> Outcome (SqlExpr 0 NotNull)
    evalEndStep st a (hw ** w) e =
      andThen (projSql (render sts st a) w.full) $ \fullSql =>
      andThen (case e.flt of
                 Nothing => Done Nothing
                 Just (m ** flt) =>
                   andThen (throughRow hw w (heading (envOf cs) m)) $ \sigma =>
                   mapOutcome Just (exprSql (render sts st a) (substExpr sigma (tupleCheckPred flt)))) $ \fltSql =>
      let colByName : IdentName -> Outcome (SqlExpr 0 NotNull)
          colByName nm = case indexWhere (\att => isAuthored nm att.attributeName) w.targetHeading.attributes of
            Found p => atPos (SubjectRelation w.target) fullSql p
            Missing => ice (Missed (LookupMember MColumn (SubjectRelation w.target)))
          zeroOrId : SqlExpr 0 NotNull
          zeroOrId = case e.monoid of { MonoidMax => int8 e.identVal; _ => int8 0 } in
      case e.step of
        StepCounted => Done (case fltSql of { Nothing => int8 1; Just flt => ECase ((flt, int8 1) ::: []) (int8 0) })
        StepValued nm =>
          mapOutcome (\v => let v8 = ECast v (TyBuiltin TInt8) in
                            case fltSql of { Nothing => v8; Just flt => ECase ((flt, v8) ::: []) zeroOrId })
            (colByName nm)
        StepArmValued nm sumTy tag fld =>
          andThen (colByName nm) $ \cellSql =>
          andThen (sts.catalogue.catSums.sumField sumTy cellSql tag fld) $ \valSql =>
          mapOutcome (\tagLit =>
            let tagGuard = eq (sts.catalogue.catSums.sumTag cellSql) tagLit
                guard = case fltSql of { Nothing => tagGuard; Just flt => EBinOp OpAnd tagGuard flt }
                v8 = ECast valSql (TyBuiltin TInt8) in
            ECase ((guard, v8) ::: []) zeroOrId)
            (sts.catalogue.catSums.sumTagOf sumTy tag)

    buildFams : List (ActiveFam cs) -> NE Nat -> Nat -> Nat
             -> Outcome (List (CteNeed cs), List (SqlIdent, List (Nat, MonoidDesc, Integer)), Nat, Nat)
    buildFams [] _ nc np = Done ([], [], nc, np)
    buildFams (fam :: rest) pkPos nc0 np0 =
      let mWs = forget fam.memberWriters
          mw0 = head fam.memberWriters
          endsList = forget fam.ends
          aPk = neLen (insKey mw0)
          aGrp = neLen fam.memberGrpPos
          mPkLs = colsFrom 5 (insKey mw0)
          grpLs = colsFrom (5 + aPk) fam.memberGrpPos
          endLs = listColsFrom (5 + aPk + aGrp) endsList
          base = 5 + aPk + aGrp + length endsList in
      andThen (goMemArms 0 nc0 np0 mWs mPkLs grpLs endLs endsList) $ \(armCtes, armNames, nc1, np1) =>
      let (allCtes, allCteNm, nc2) = the (List (CteNeed cs), SqlIdent, Nat) (case armNames of
            [single] => ([], single, nc1)
            _ => let nm = accCteAlias nc1 in ([PlainCteNeed nm (accMemAllQuery armNames mPkLs grpLs endLs)], nm, S nc1))
          freshCte = accCteAlias nc2
          docCte = accCteAlias (S nc2)
          nc3 = nc2 + 2
          probeAl = accProbeAlias np1
          np2 = S np1 in
      andThen (tableNeed cs Lacking fam.memberName fam.memberTable probeAl (insKey mw0) (neCols aliasX mPkLs) []) $ \mPkNone =>
      let freshCteNeed = CteProbeNeed freshCte
                           (selectSelf aliasX (fcol 0) ::: selectSelves aliasX [fcol 1, fcol 2, fcol 3, fcol 4]
                            ++ selectSelvesNE aliasX mPkLs ++ selectSelvesNE aliasX grpLs ++ selectSelves aliasX endLs)
                           allCteNm aliasX [] [mPkNone]
          endTriples = zipWith (\l, e => (l, e.monoid, e.identVal)) endLs endsList
          docCteNeed = PlainCteNeed docCte (accMemDocQuery freshCte mPkLs grpLs endTriples base)
          meta = (docCte, map (\e => (e.ownerColPos, e.monoid, e.identVal)) endsList) in
      mapOutcome (\(moreCtes, moreMeta, nc4, np3) => (armCtes ++ allCtes ++ [freshCteNeed, docCteNeed] ++ moreCtes, meta :: moreMeta, nc4, np3))
        (buildFams rest pkPos nc3 np2)
      where
        goMemArms : Nat -> Nat -> Nat -> List (Ins (rosterOf (envOf cs))) -> NE SqlIdent -> NE SqlIdent -> List SqlIdent
                 -> List (FamEndSpec cs) -> Outcome (List (CteNeed cs), List SqlIdent, Nat, Nat)
        goMemArms _ nc np [] _ _ _ _ = Done ([], [], nc, np)
        goMemArms idx nc np (mw :: mrest) mPkLs grpLs endLs es =
          let cteNm = accCteAlias nc in
          andThen (stagedRows sts aliasX mw) $ \sm =>
          andThen (multiGuardNeeds cs sts (6500 + np * 10) aliasX mw) $ \(gs, _) =>
          andThen (rowAt sts sm.stage aliasX mw Stored (insKey mw)) $ \pkE =>
          andThen (rowAt sts sm.stage aliasX mw Stored fam.memberGrpPos) $ \grpE =>
          andThen (gatherAll (evalEndStep sm.stage aliasX mw) es) $ \endEs =>
          let cte = StageArmNeed cteNm
                      (selectAs (int4 idx) (fcol 0)
                       ::: [ selectAs (col aliasX sts.document) (fcol 1)
                           , selectAs (col aliasX sts.ordinal) (fcol 2)
                           , selectAs (col aliasX sts.settled) (fcol 3)
                           , selectAs (int4 (insChange mw)) (fcol 4) ]
                       ++ selectList pkE mPkLs ++ selectList grpE grpLs ++ selectListL endEs endLs)
                      sm.stage aliasX (map holdsOf sm.keeps) gs in
          mapOutcome (\(cs', nms, nc', np') => (cte :: cs', cteNm :: nms, nc', np'))
            (goMemArms (S idx) (S nc) (S np) mrest mPkLs grpLs endLs es)

    buildFamCums : SqlIdent -> NE SqlIdent -> List (SqlIdent, List (Nat, MonoidDesc, Integer)) -> Nat
                -> (List (CteNeed cs), List (BuiltFam cs), Nat)
    buildFamCums _ _ [] nc = ([], [], nc)
    buildFamCums touchedCte pkLs ((docCte, es) :: rest) nc =
      let cNm = accCteAlias nc
          cte = PlainCteNeed cNm (accFamCumQuery touchedCte docCte pkLs es)
          bf = MkBuiltFam docCte cNm es
          (moreCtes, moreBfs, nc') = buildFamCums touchedCte pkLs rest (S nc) in
      (cte :: moreCtes, bf :: moreBfs, nc')

-- Spell every heading position `0 .. n-1` of `pipe.ownerRg` under CTE alias `a` where `pkLs` start at `colStart`
-- (`4` for `pipe.effCte`, `3` for `pipe.settledCte`), recomputing any `Computed` column over the effective stored and
-- accumulated columns so computed columns reading accumulators see exact post-advance values.
spellOwnerPipeCols : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> OwnerPipeline cs -> SqlIdent -> Nat
                  -> Outcome (List (SqlExpr 0 NotNull))
spellOwnerPipeCols cs sts pipe a colStart =
  let aLen = neLen pipe.pkPos
      bLen = length pipe.nonAccPos
      allCols = neToList (columns cs pipe.ownerRg)
      (_ ** compTerms) = computedTerms cs pipe.ownerRg pipe.oh
      pkList = numberedFrom 0 (neToList pipe.pkPos)
      nonList = numberedFrom 0 pipe.nonAccPos
      accList = numberedFrom 0 pipe.accSpecs
      storedAtPos : Nat -> Lookup (SqlExpr 0 NotNull)
      storedAtPos p = case findFirst (\(_, q) => q == p) pkList of
        Found (i, _) => Found (col a (fcol (colStart + i)))
        Missing => case findFirst (\(_, q) => q == p) nonList of
          Found (i, _) => Found (col a (fcol (colStart + aLen + i)))
          Missing => case findFirst (\(_, sp) => sp.colPos == p) accList of
            Found (i, sp) =>
              let raw = col a (fcol (colStart + aLen + bLen + i)) in
              Found (case sp.colSqlTy of { TyBuiltin TInt8 => raw; other => ECast raw other })
            Missing => Missing
      computedReady : Nat -> Bool
      computedReady p = case findFirst (\c => columnPos c == p) allCols of
        Found c => case columnRole cs c of
          Computed rt =>
            all (\nm => case findFirst (\sc => identNameText (columnName cs sc) == nm) allCols of
                          Found sc => case storedAtPos (columnPos sc) of { Found _ => True; Missing => False }
                          Missing => False) (computedInputs rt)
          _ => False
        Missing => False
      lookupBySqlIdent : SqlIdent -> Outcome (SqlExpr 0 NotNull)
      lookupBySqlIdent idt =
        case findFirst (\c => sts.catalogue.catAttribute (Authored (columnName cs c)) == idt) allCols of
          Missing => ice (Missed (LookupMember MColumn (SubjectRelation pipe.ownerName)))
          Found c => case storedAtPos (columnPos c) of
            Found e => Done e
            Missing => ice (Missed (LookupMember MColumn (SubjectRelation pipe.ownerName)))
      onePos : (Nat, Attribute (rosterOf (envOf cs))) -> Outcome (SqlExpr 0 NotNull)
      onePos (p, att) = case storedAtPos p of
        Found e => Done e
        Missing => case findFirst (\(nm, _, _) => isAuthored nm att.attributeName) compTerms of
          Found (_, _, MkSpellOver spOver) =>
            if computedReady p then spOver sts.catalogue lookupBySqlIdent else Done (int4 0)
          Missing => Done (int4 0) in
  gatherAll onePos (numberedFrom 0 pipe.oh.attributes)

projColsOf : Proj {r} ctx fs -> List (Nat, Nat)
projColsOf ProjNil = []
projColsOf (ProjCons e rest) = exprCols e ++ projColsOf rest

accRejectedCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> Nat -> Nat
                -> (dh : Heading (rosterOf (envOf cs))) -> List1 (LoadArm {r = rosterOf (envOf cs)} dh)
                -> NonEmpty Nat -> Expr {r = rosterOf (envOf cs)} [dh] TyBool -> AccTrigger
                -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Core cs))
accRejectedCores cs sts at law grp dh arms key rejects trigger ins =
  mapOutcome concat (gatherAll onArm (forget arms))
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)

    iterateN : Nat -> (Nat -> Nat) -> Nat -> List Nat
    iterateN Z _ _ = []
    iterateN (S j) f x = x :: iterateN j f (f x)

    -- Columns of `arm`'s outer atoms referenced by `arm.keep`, `arm.cols` (at `headUsed`), and `arm.antis`.
    armAtomUsedCols : NormArm (rosterOf (envOf cs)) dh -> List (Nat, Nat)
    armAtomUsedCols arm =
      let headUsed = if isLiteralTrue rejects then neToList key else nub (neToList key ++ map snd (exprCols rejects))
          fromKeep = concatMap exprCols arm.keep
          fromHead = concatMap (\p => case projAtPos dh arm.cols p of
                                        Found (MkAnyExpr _ e) => exprCols e
                                        Missing => []) headUsed
          fromAnti : LoadAnti (rosterOf (envOf cs)) arm.out -> List (Nat, Nat)
          fromAnti (MkLoadAnti aAtoms aSel) =
            let m = baseAtomsCount aAtoms in
            concatMap (\(r, c) => if r >= m then [(minus r m, c)] else []) (concatMap exprCols aSel)
      in nub (fromKeep ++ fromHead ++ concatMap fromAnti arm.antis)

    antiReadsAdvanced : List (LoadAnti (rosterOf (envOf cs)) out) -> Bool
    antiReadsAdvanced = any oneAnti
      where
        oneAnti : LoadAnti (rosterOf (envOf cs)) out -> Bool
        oneAnti (MkLoadAnti aAtoms aSel) =
          let infos = baseAtomList aAtoms
              used = concatMap exprCols aSel in
          any (\info => case relationNamed cs info.base of
                Missing => False
                Found rg =>
                  let hasMem = any (\sq => not (null (writersOf (declName (envOf cs) sq.member) ins))) (ownerSequences cs rg)
                      accs = accumulatedColumnsOf cs rg
                      rUsed = map snd (filter (\(r, _) => r == info.rowIdx) used) in
                  hasMem && any (\p => elem p accs) rUsed) infos

    ownerIsAccTarget : List (Nat, Nat) -> AtomInfo (rosterOf (envOf cs)) -> Bool
    ownerIsAccTarget used info = case relationNamed cs info.base of
      Missing => False
      Found rg =>
        let accs = accumulatedColumnsOf cs rg
            rUsed = map snd (filter (\(r, _) => r == info.rowIdx) used) in
        not (isNil accs) && any (\p => elem p accs) rUsed

    -- Build cores for a single-atom arm over an accumulated owner (`O`, optionally with `arm.antis`).
    singleAtomCores : NormArm (rosterOf (envOf cs)) dh -> OwnerPipeline cs -> Outcome (List (Core cs))
    singleAtomCores arm pipe =
      let hasUns = col aliasX (fcol 3)
          trigCond = case trigger of
            TriggerBoth => []
            TriggerDirectOnly => [col aliasX (fcol 1)]
            TriggerAdvancedOnly => [col aliasX (fcol 2)] in
      andThen (spellOwnerPipeCols cs sts pipe aliasX 4) $ \oCols =>
      let rd = MkSqlRender sts.catalogue (multiRowSpelling [oCols]) in
      andThen (gatherAll (exprSql rd) arm.keep) $ \keepSqls =>
      andThen (projSql rd arm.cols) $ \hCols =>
      andThen (atEach WholeInstallation hCols key) $ \ks =>
      andThen (if isLiteralTrue rejects then Done [] else mapOutcome (\e => [e]) (exprSql (MkSqlRender sts.catalogue (multiRowSpelling [hCols])) rejects)) $ \rejSqls =>
      case arm.antis of
        [] =>
          let viol = andAll (keepSqls ++ rejSqls)
              filterE = ECase ((hasUns, ELit (LitBool True)) ::: []) viol
              keyE = ECase ((hasUns, emptyTextLit) ::: []) (keyText key ks)
              outCte = accCteAlias pipe.nextCte
              outNeed = PlainCteNeed outCte
                          (plainSel
                            (selectAs (col aliasX (fcol 0)) (fcol 0)
                             ::: [ selectAs keyE (fcol 1), selectAs (notE hasUns) (fcol 2) ])
                            (FromCte pipe.effCte aliasX)
                            (whereOf (map Holds (trigCond ++ [filterE])))) in
          Done [WindowCore grp law (pipe.ctes ++ [outNeed]) outCte
                  (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (col aliasX (fcol 2)) [] []]
        (_ :: _) =>
          let waitCte = accCteAlias pipe.nextCte
              waitNeed = PlainCteNeed waitCte
                           (plainSel
                             (selectAs (col aliasX (fcol 0)) (fcol 0) ::: [selectAs emptyTextLit (fcol 1)])
                             (FromCte pipe.effCte aliasX)
                             (whereOf (map Holds (trigCond ++ [hasUns]))))
              waitCore = WindowCore grp law (pipe.ctes ++ [waitNeed]) waitCte
                           (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool False)) [] []
              stagedAnti = armHasStagedAnti ins arm
              certs = if stagedAnti then [True, False] else [True]
              evalOne : Bool -> Outcome (Core cs)
              evalOne cert =
                let evalCte = accCteAlias (S pipe.nextCte) in
                andThen (buildAntiNeeds cs sts at ins 200 (col aliasX (fcol 0)) (if cert then UpToOwn else SettledOrOwn) False [oCols] arm.antis) $ \(antiNs, _) =>
                let evalNeed = CteProbeNeed evalCte
                                 (selectAs (col aliasX (fcol 0)) (fcol 0) ::: [selectAs (keyText key ks) (fcol 1)])
                                 pipe.effCte aliasX
                                 (trigCond ++ [notE hasUns] ++ keepSqls ++ rejSqls)
                                 antiNs in
                Done (WindowCore grp law (pipe.ctes ++ [evalNeed]) evalCte
                        (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool cert)) [] []) in
          mapOutcome (\cs' => waitCore :: cs') (gatherAll evalOne certs)

    -- Anchor on `pipe.effCte` for a multi-atom arm (`O ⋈ B ... [▷ A ...]`).
    ownerAnchoredMulti : NormArm (rosterOf (envOf cs)) dh -> OwnerPipeline cs -> Nat -> List (AtomInfo (rosterOf (envOf cs))) -> Outcome (List (Core cs))
    ownerAnchoredMulti arm pipe oIdx infos =
      let partners = filter (\i => i.rowIdx /= oIdx) infos
          pAsgns = atomAssignments ins partners
          stagedAnti = armHasStagedAnti ins arm
          hasUns = col aliasX (fcol 3)
          anyPartnerStaged = any (\i => not (null (writersOf i.base ins))) partners
          waitCond = case trigger of
            TriggerBoth => [hasUns]
            TriggerAdvancedOnly => [col aliasX (fcol 2), hasUns]
            TriggerDirectOnly =>
              if anyPartnerStaged then [hasUns] else [col aliasX (fcol 1), hasUns]
          waitCte = accCteAlias pipe.nextCte
          waitNeed = PlainCteNeed waitCte
                       (plainSel
                         (selectAs (col aliasX (fcol 0)) (fcol 0) ::: [selectAs emptyTextLit (fcol 1)])
                         (FromCte pipe.effCte aliasX)
                         (whereOf (map Holds waitCond)))
          waitCore = WindowCore grp law (pipe.ctes ++ [waitNeed]) waitCte
                       (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool False)) [] []
          dx = col aliasX (fcol 0)
          oneCase : List (Nat, AtomSrc (rosterOf (envOf cs))) -> Bool -> Outcome (Core cs)
          oneCase pAsgn cert =
            andThen (spellOwnerPipeCols cs sts pipe aliasX 4) $ \oCols =>
            andThen (bindInnerAtoms cs sts 200 (Just (dx, if cert then SettledOrOwn else UpToOwn)) pAsgn) $ \(pBound, n1) =>
            let oBound = MkBoundAtom oIdx aliasX (SrcTable pipe.ownerName pipe.oh) oCols [] Nothing []
                allBound = sortBy (\x, y => compare x.rowIdx y.rowIdx) (oBound :: pBound)
                rCols = map (.rowCols) allBound
                rd = MkSqlRender sts.catalogue (multiRowSpelling rCols)
                k = length allBound in
            andThen (analyzeExprs k rd arm.keep) $ \preds =>
            andThen (projSql rd arm.cols) $ \hCols =>
            andThen (atEach WholeInstallation hCols key) $ \ks =>
            andThen (if isLiteralTrue rejects then Done [] else mapOutcome (\e => [e]) (exprSql (MkSqlRender sts.catalogue (multiRowSpelling [hCols])) rejects)) $ \rejSqls =>
            let (localO, restPreds) = partition (\p => all (\i => i == oIdx) p.mentions) preds in
            andThen (planJoinOrder cs sts at [oIdx] [oIdx] pBound restPreds) $ \(joins, leftPreds) =>
            andThen (buildAntiNeeds cs sts at ins n1 dx (if cert then UpToOwn else SettledOrOwn) False rCols arm.antis) $ \(antiNs, _) =>
            let stagedPartnerDocs = map (\ba => eq (col ba.alias sts.document) dx) (filter (\ba => isSrcWriter ba.src) pBound)
                trigKeep = case trigger of
                  TriggerBoth => []
                  TriggerAdvancedOnly => [col aliasX (fcol 2)]
                  TriggerDirectOnly => case stagedPartnerDocs of
                    [] => [col aliasX (fcol 1)]
                    (d0 :: ds) => [EBinOp OpOr (col aliasX (fcol 1)) (EBinOp OpAnd (col aliasX (fcol 2)) (foldl (EBinOp OpOr) d0 ds))]
                evalCte = accCteAlias (S pipe.nextCte)
                evalNeed = CteJoinNeed evalCte
                             (selectAs dx (fcol 0) ::: [selectAs (keyText key ks) (fcol 1)])
                             pipe.effCte aliasX joins
                             (trigKeep ++ [notE hasUns] ++ map (.sql) localO ++ map (.sql) leftPreds ++ rejSqls)
                             (concatMap (.guards) pBound ++ antiNs) in
            Done (WindowCore grp law (pipe.ctes ++ [evalNeed]) evalCte
                    (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool cert)) [] []) in
      mapOutcome (\cs' => waitCore :: concat cs') $
        gatherAll (\pAsgn =>
          let needsUnc = any (isSrcWriter . snd) pAsgn || stagedAnti in
          if needsUnc
            then mapOutcome (\(c1, c2) => [c1, c2]) (both (oneCase pAsgn True) (oneCase pAsgn False))
            else mapOutcome (\c => [c]) (oneCase pAsgn True)) pAsgns

    -- Anchor on a staged partner atom `bIdx` (`SrcWriter bw`) against `pipe.settledCte` (settled earlier / unsettled
    -- earlier touches on `O`) AND against `pipe.ownerTable` filtered to rows untouched up to `b.doc`.
    partnerAnchoredMulti : NormArm (rosterOf (envOf cs)) dh -> OwnerPipeline cs -> Nat -> List (AtomInfo (rosterOf (envOf cs)))
                        -> Outcome (List (Core cs))
    partnerAnchoredMulti arm pipe oIdx infos =
      let partners = filter (\i => i.rowIdx /= oIdx) infos
          pAsgns = filter (any (isSrcWriter . snd)) (atomAssignments ins partners)
          stagedAnti = armHasStagedAnti ins arm
          oAccPos = accumulatedColumnsOf cs pipe.ownerRg
          aLen = neLen pipe.pkPos
          bLen = length pipe.nonAccPos
          mLen = length pipe.accSpecs
          oPkLs = colsFrom 3 pipe.pkPos
          oNonLs = listColsFrom (3 + aLen) pipe.nonAccPos
          oAccLs = listColsFrom (3 + aLen + bLen) pipe.accSpecs
          predReadsOAcc : Expr {r = rosterOf (envOf cs)} arm.out TyBool -> Bool
          predReadsOAcc e = any (\(r, c) => r == oIdx && elem c oAccPos) (exprCols e) in
      mapOutcome concat $ gatherAll (\pAsgn =>
        let stagedPartnerIdxs = map fst (filter (isSrcWriter . snd) pAsgn) in
        mapOutcome concat $ gatherAll (\bIdx =>
          let restPartners = filter (\(i, _) => i /= bIdx) pAsgn
              hasOtherStaged = any (isSrcWriter . snd) restPartners
              needsUnc = hasOtherStaged || stagedAnti
              certs = if needsUnc then [True, False] else [True] in
          andThen (untouchedCores pAsgn bIdx certs) $ \untouched =>
          mapOutcome (\settled => untouched ++ settled) (settledCores pAsgn bIdx restPartners certs)) stagedPartnerIdxs) pAsgns
      where
        -- Sub-core 2B-2: staged `bIdx` joined to `ownerTable` (`O` untouched by any staged doc <= b.doc).
        untouchedCores : List (Nat, AtomSrc (rosterOf (envOf cs))) -> Nat -> List Bool -> Outcome (List (Core cs))
        untouchedCores pAsgn bIdx certs =
          let fullAsgn = sortBy (\x, y => compare (fst x) (fst y)) ((oIdx, SrcTable pipe.ownerName pipe.oh) :: pAsgn) in
          gatherAll (\cert =>
            let stageCte = accCteAlias pipe.nextCte
                tblCte = accCteAlias (pipe.nextCte + 1)
                outCte = accCteAlias (pipe.nextCte + 2)
                cPkLs = colsFrom 2 pipe.pkPos
                bInfo = findFirst (\(i, _) => i == bIdx) pAsgn in
            case bInfo of
              Found (_, SrcWriter bw@(_ ** bins)) =>
                andThen (stagedRows sts aliasX bw) $ \sb =>
                andThen (multiGuardNeeds cs sts 6800 aliasX bw) $ \(bgs, _) =>
                andThen (projSql (render sts sb.stage aliasX) bins.full) $ \bFull =>
                let bLs = listColsFrom 2 bFull
                    bArmNeed = StageArmNeed stageCte
                                 (selectAs (col aliasX sts.document) (fcol 0)
                                  ::: [selectAs (col aliasX sts.ordinal) (fcol 1)]
                                  ++ selectListL bFull bLs)
                                 sb.stage aliasX (notE (col aliasX sts.settled) :: map holdsOf sb.keeps) bgs
                    bCteRow = map (col aliasX) bLs
                    dxB = col aliasX (fcol 0)
                    otherAsgn = filter (\(i, _) => i /= bIdx) fullAsgn in
                andThen (bindInnerAtoms cs sts 200 (Just (dxB, if cert then SettledOrOwn else UpToOwn)) otherAsgn) $ \(otherBound, n1) =>
                let bBound = MkBoundAtom bIdx aliasX (SrcTable (insTarget bw) bins.targetHeading) bCteRow [] Nothing []
                    allB = sortBy (\x, y => compare x.rowIdx y.rowIdx) (bBound :: otherBound)
                    rCols = map (.rowCols) allB
                    rd = MkSqlRender sts.catalogue (multiRowSpelling rCols)
                    k = length allB in
                andThen (analyzeExprs k rd arm.keep) $ \preds =>
                andThen (projSql rd arm.cols) $ \hCols =>
                andThen (atEach WholeInstallation hCols key) $ \ks2 =>
                andThen (if isLiteralTrue rejects then Done [] else mapOutcome (\e => [e]) (exprSql (MkSqlRender sts.catalogue (multiRowSpelling [hCols])) rejects)) $ \rej2 =>
                let (localB, restP) = partition (\p => all (\i => i == bIdx) p.mentions) preds in
                andThen (planJoinOrder cs sts at [bIdx] [bIdx] otherBound restP) $ \(joins2, leftP) =>
                andThen (buildAntiNeeds cs sts at ins n1 dxB (if cert then UpToOwn else SettledOrOwn) False rCols arm.antis) $ \(antiNs2, _) =>
                andThen (atPos WholeInstallation rCols oIdx) $ \oRow2 =>
                andThen (atEach (SubjectRelation pipe.ownerName) oRow2 pipe.pkPos) $ \oPk2 =>
                let tblNeed = CteJoinNeed tblCte
                                (selectAs dxB (fcol 0) ::: [selectAs (keyText key ks2) (fcol 1)] ++ selectList oPk2 cPkLs)
                                stageCte aliasX joins2
                                (map (.sql) localB ++ map (.sql) leftP ++ rej2)
                                (concatMap (.guards) otherBound ++ antiNs2)
                    antiNeed = PlainCteNeed outCte (accAntiTouchedQuery pipe.touchedCte tblCte cPkLs) in
                Done (WindowCore grp law (pipe.ctes ++ [bArmNeed, tblNeed, antiNeed]) outCte
                        (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool cert)) [] [])
              _ => ice (Unproduced ShapeNotProjecting WholeInstallation)) certs

        -- Sub-core 2B-1: staged `bIdx` joined to `pipe.settledCte` (latest settled `setDoc < b.doc` and `minUnsDoc < b.doc` wait).
        settledCores : List (Nat, AtomSrc (rosterOf (envOf cs))) -> Nat -> List (Nat, AtomSrc (rosterOf (envOf cs))) -> List Bool -> Outcome (List (Core cs))
        settledCores pAsgn bIdx restPartners certs =
          case findFirst (\(i, _) => i == bIdx) pAsgn of
            Found (_, SrcWriter bw@(_ ** bins)) =>
              let bAl = accJoinAlias 20
                  oPkLs = colsFrom 3 pipe.pkPos
                  aLen = neLen pipe.pkPos
                  bLen = length pipe.nonAccPos
                  mLen = length pipe.accSpecs
                  oNonLs = listColsFrom (3 + aLen) pipe.nonAccPos
                  oAccLs = listColsFrom (3 + aLen + bLen) pipe.accSpecs
                  oAccPos = accumulatedColumnsOf cs pipe.ownerRg in
              andThen (stagedRows sts bAl bw) $ \sb =>
              andThen (multiGuardNeeds cs sts 6900 bAl bw) $ \(bgs, _) =>
              andThen (projSql (render sts sb.stage bAl) bins.full) $ \bFull =>
              andThen (spellOwnerPipeCols cs sts pipe aliasX 3) $ \oCols =>
              let bColLs = listColsFrom (5 + aLen + bLen + mLen) bFull
                  mPkLs = colsFrom 5 pipe.pkPos
                  mNonLs = listColsFrom (5 + aLen) pipe.nonAccPos
                  mAccLs = listColsFrom (5 + aLen + bLen) pipe.accSpecs
                  -- Find plain non-accumulated join equalities between `oIdx` and `bIdx` for `matchCte` HASH_JOIN.
                  dummyRow = \h => map (\_ => int4 0) h.attributes
                  rowsForOB = map (\info => if info.rowIdx == oIdx then oCols else if info.rowIdx == bIdx then bFull else dummyRow info.heading) infos
                  rdOB = MkSqlRender sts.catalogue (multiRowSpelling rowsForOB)
                  onlyOBPlain : Expr {r = rosterOf (envOf cs)} arm.out TyBool -> Bool
                  onlyOBPlain e =
                    let cs' = exprCols e in
                    all (\(r, _) => r == oIdx || r == bIdx) cs'
                    && not (any (\(r, c) => r == oIdx && elem c oAccPos) cs')
                  obExprs = filter onlyOBPlain (concatMap flattenAnd arm.keep) in
              andThen (analyzeExprs (length infos) rdOB obExprs) $ \obPreds =>
              let obEq = any (isHashJoinEq [bIdx] [oIdx]) obPreds
                  bJoin = JoinStageNeed sb.stage bAl obEq
                            (map holdsOf sb.keeps ++ [notE (col bAl sts.settled), lt (col aliasX (fcol 1)) (asInt8 (col bAl sts.document))]
                             ++ map (.sql) obPreds)
                  matchCte = accCteAlias pipe.nextCte
                  maxCte = accCteAlias (pipe.nextCte + 1)
                  waitCte = accCteAlias (pipe.nextCte + 2)
                  matchNeed = CteJoinNeed matchCte
                                (selectAs (col bAl sts.document) (fcol 0)
                                 ::: [ selectAs (col bAl sts.ordinal) (fcol 1)
                                     , selectAs (col aliasX (fcol 0)) (fcol 2)
                                     , selectAs (col aliasX (fcol 1)) (fcol 3)
                                     , selectAs (col aliasX (fcol 2)) (fcol 4) ]
                                 ++ zipWith (\s, d => selectAs (col aliasX s) d) (neToList oPkLs) (neToList mPkLs)
                                 ++ zipWith (\s, d => selectAs (col aliasX s) d) oNonLs mNonLs
                                 ++ zipWith (\s, d => selectAs (col aliasX s) d) oAccLs mAccLs
                                 ++ selectListL bFull bColLs)
                                pipe.settledCte aliasX [bJoin] [] bgs
                  maxNeed = PlainCteNeed maxCte (accMaxSetQuery matchCte pipe.touchedCte mPkLs mNonLs mAccLs bColLs)
                  waitNeed = PlainCteNeed waitCte
                               (plainSel
                                 (selectAs (col aliasX (fcol 0)) (fcol 0) ::: [selectAs emptyTextLit (fcol 1)])
                                 (FromCte maxCte aliasX)
                                 (whereHolds (lt (col aliasX (fcol 4)) (asInt8 (col aliasX (fcol 0))))))
                  waitCore = WindowCore grp law (pipe.ctes ++ [matchNeed, maxNeed, waitNeed]) waitCte
                               (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool False)) [] []
                  evalOne : Bool -> Outcome (Core cs)
                  evalOne cert =
                    let dx = col aliasX (fcol 0)
                        bRowE = map (col aliasX) bColLs in
                    andThen (spellOwnerPipeCols cs sts pipe aliasX 5) $ \oColsM =>
                    andThen (bindInnerAtoms cs sts 200 (Just (dx, if cert then SettledOrOwn else UpToOwn)) restPartners) $ \(cBound, n1) =>
                    let oBound = MkBoundAtom oIdx aliasX (SrcTable pipe.ownerName pipe.oh) oColsM [] Nothing []
                        bBound = MkBoundAtom bIdx aliasX (SrcTable (insTarget bw) bins.targetHeading) bRowE [] Nothing []
                        allB = sortBy (\x, y => compare x.rowIdx y.rowIdx) (oBound :: bBound :: cBound)
                        rCols = map (.rowCols) allB
                        rd = MkSqlRender sts.catalogue (multiRowSpelling rCols)
                        k = length allB in
                    andThen (analyzeExprs k rd arm.keep) $ \preds =>
                    andThen (projSql rd arm.cols) $ \hCols =>
                    andThen (atEach WholeInstallation hCols key) $ \ks =>
                    andThen (if isLiteralTrue rejects then Done [] else mapOutcome (\e => [e]) (exprSql (MkSqlRender sts.catalogue (multiRowSpelling [hCols])) rejects)) $ \rej =>
                    let (localOB, restP) = partition (\p => all (\i => i == oIdx || i == bIdx) p.mentions) preds in
                    andThen (planJoinOrder cs sts at [oIdx, bIdx] [oIdx, bIdx] cBound restP) $ \(cJoins, leftP) =>
                    andThen (buildAntiNeeds cs sts at ins n1 dx (if cert then UpToOwn else SettledOrOwn) False rCols arm.antis) $ \(antiNs, _) =>
                    let evalCte = accCteAlias (pipe.nextCte + 3)
                        evalNeed = CteJoinNeed evalCte
                                     (selectAs dx (fcol 0) ::: [selectAs (keyText key ks) (fcol 1)])
                                     maxCte aliasX cJoins
                                     ([col aliasX (fcol 2), EBinOp OpGte (col aliasX (fcol 4)) (asInt8 dx)]
                                      ++ map (.sql) localOB ++ map (.sql) leftP ++ rej)
                                     (concatMap (.guards) cBound ++ antiNs) in
                    Done (WindowCore grp law (pipe.ctes ++ [matchNeed, maxNeed, evalNeed]) evalCte
                            (col aliasX (fcol 0)) unranked (col aliasX (fcol 1)) (ELit (LitBool cert)) [] []) in
              mapOutcome (\es => waitCore :: es) (gatherAll evalOne certs)
            _ => ice (Unproduced ShapeNotProjecting WholeInstallation)

    onArm : LoadArm {r = rosterOf (envOf cs)} dh -> Outcome (List (Core cs))
    onArm rawArm =
      let arm = normArm rawArm
          infos = baseAtomList arm.atoms
          used = armAtomUsedCols arm in
      if antiReadsAdvanced arm.antis
        then loadWriteRefused at
        else
          let accInfos = filter (ownerIsAccTarget used) infos in
          case accInfos of
            [] => case trigger of
              TriggerAdvancedOnly => Done []
              _ => multiRejectedCores cs sts at law grp dh (rawArm ::: []) key rejects ins
            [oInfo] =>
              let usedForO = map snd (filter (\(r, _) => r == oInfo.rowIdx) used)
                  partners = filter (\i => i.rowIdx /= oInfo.rowIdx) infos
                  anyPartnerStaged = any (\i => not (null (writersOf i.base ins))) partners
                  needSettled = length infos > 1 && anyPartnerStaged && trigger /= TriggerAdvancedOnly in
              andThen (buildOwnerPipeline cs sts at oInfo.base usedForO ins needSettled 0 0) $ \pipe =>
              if not pipe.hasOwnerWriters && not pipe.hasActiveFams
                then case trigger of
                  TriggerAdvancedOnly => Done []
                  _ => multiRejectedCores cs sts at law grp dh (rawArm ::: []) key rejects ins
                else if length infos == 1
                  then singleAtomCores arm pipe
                  else
                    andThen (ownerAnchoredMulti arm pipe oInfo.rowIdx infos) $ \oCores =>
                    if trigger == TriggerAdvancedOnly || not anyPartnerStaged
                      then Done oCores
                      else mapOutcome (oCores ++) (partnerAnchoredMulti arm pipe oInfo.rowIdx infos)
            (_ :: _ :: _) => loadWriteRefused at

-- Annotates every unsettled staged child row from `srcCte` with whether it is a candidate to trigger a PostgreSQL
-- native FK (`candTrig = rn = 1 AND minSet >= doc`: not already skipped by an earlier row of the same doc or earlier
-- settled doc) and whether an earlier unsettled doc holds the same child PK (`unsPk = minUns < doc`).
fkFreshFromQuery : SqlIdent -> NE SqlIdent -> NE SqlIdent -> Nat -> SelectStmt 0
fkFreshFromQuery srcCte pkLs valLs base =
  let u = winSubAlias 0
      w = winSubAlias 1
      pks = neToList (neCols u pkLs)
      doc = col u (fcol 0)
      rnC = fcol base
      minSetC = fcol (base + 1)
      minUnsC = fcol (base + 2)
      s0 = plainSel
             (selectSelf u (fcol 0) ::: selectSelves u [fcol 1, fcol 2, fcol 3]
              ++ selectSelvesNE u pkLs ++ selectSelvesNE u valLs
              ++ [ selectAs (ERunning RunCount (doc :: pks) (MkOrderItem (col u (fcol 2)) SortAsc ::: [])) rnC
                 , selectAs (EWindow (PartMin (ECase ((col u (fcol 1), asInt8 doc) ::: []) maxDocSentinel)) pks) minSetC
                 , selectAs (EWindow (PartMin (ECase ((notE (col u (fcol 1)), asInt8 doc) ::: []) maxDocSentinel)) pks) minUnsC ])
             (FromCte srcCte u) NoWhere
      candTrig = EBinOp OpAnd (eq (col w rnC) (int8 1)) (EBinOp OpGte (col w minSetC) (asInt8 (col w (fcol 0))))
      unsPk = lt (col w minUnsC) (asInt8 (col w (fcol 0))) in
  plainSel
    (selectSelf w (fcol 0) ::: [selectAs candTrig (fcol 1), selectSelf w (fcol 2), selectSelf w (fcol 3), selectAs unsPk (fcol 4)]
     ++ selectSelvesNE w pkLs ++ selectSelvesNE w valLs)
    (FromSubquery NonLateral s0 w)
    (whereHolds (notE (col w (fcol 1))))

-- Combines FK-violating rows (`violCte`: doc(0), parentCert(1), ord(2), keyText(3), unsPk(4)) with the subset of
-- `candTrig` violating rows whose child PK is absent from the base table (`trigCte`: doc(0), ord(2)). A document is
-- refused for the native FK iff at least one violating row can trigger PostgreSQL's AFTER INSERT FK trigger (`hasAnyTrig`),
-- reporting ALL violating rows of that document (matching g.call's EXCEPTION handler probe over unnest($1)) with
-- `cert = parentCert AND hasCertTrig` (deferring when every triggering row depends on an earlier unsettled child PK).
fkDocTriggerQuery : SqlIdent -> SqlIdent -> SelectStmt 0
fkDocTriggerQuery violCte trigCte =
  let u = winSubAlias 0
      v = winSubAlias 1
      w = winSubAlias 2
      maxOrdSentinel = ECast (ELit (LitInt 9223372036854775807)) (TyBuiltin TInt8)
      arm0 = MkSelectCore SelectAll
               (selectAs (int4 0) (fcol 5)
                ::: [ selectSelf trigCte (fcol 0), selectAs (ELit (LitBool False)) (fcol 1), selectSelf trigCte (fcol 2)
                    , selectAs emptyTextLit (fcol 3), selectAs (ELit (LitBool False)) (fcol 4) ])
               [FromCte trigCte trigCte] NoWhere [] NoHaving
      arm1 = MkSelectCore SelectAll
               (selectAs (int4 1) (fcol 5) ::: selectSelves violCte [fcol 0, fcol 1, fcol 2, fcol 3, fcol 4])
               [FromCte violCte violCte] NoWhere [] NoHaving
      s0 = plainSel
             (selectSelf u (fcol 5) ::: selectSelves u [fcol 0, fcol 1, fcol 2, fcol 3, fcol 4]
              ++ [selectAs (eq (EWindow (PartMax (ECase ((eq (col u (fcol 5)) (int4 0), int4 1) ::: []) (int4 0)))
                                  [col u (fcol 0), col u (fcol 2)]) (int4 1)) (fcol 6)])
             (FromSubquery NonLateral (unionSelect (arm0 ::: [arm1])) u) NoWhere
      s1 = plainSel
             (selectSelf v (fcol 0) ::: selectSelves v [fcol 1, fcol 2, fcol 3, fcol 6]
              ++ [ selectAs (EWindow (PartBoolOr (col v (fcol 6))) [col v (fcol 0)]) (fcol 7)
                 , selectAs (EWindow (PartBoolOr (EBinOp OpAnd (col v (fcol 6)) (notE (col v (fcol 4))))) [col v (fcol 0)]) (fcol 8)
                 , selectAs (EWindow (PartMin (ECase ((col v (fcol 6), col v (fcol 2)) ::: []) maxOrdSentinel)) [col v (fcol 0)]) (fcol 9) ])
             (FromSubquery NonLateral s0 v) (whereHolds (eq (col v (fcol 5)) (int4 1))) in
  plainSel
    (selectSelf w (fcol 0)
     ::: [ selectAs (EBinOp OpAnd (col w (fcol 1)) (col w (fcol 8))) (fcol 1)
         , selectAs (ECase ((col w (fcol 6), col w (fcol 2)) ::: []) (col w (fcol 9))) (fcol 2)
         , selectSelf w (fcol 3) ])
    (FromSubquery NonLateral s1 w) (whereHolds (col w (fcol 7)))

-- Attaches `candTrig` (fcol 5), `unsPk` (fcol 4), and `pkLs` from `freshCte` onto parent-violating rows in `violCte`
-- via an inner join on `(doc, ord)` (`violCte` is empty on clean documents).
fkMergeFreshQuery : SqlIdent -> SqlIdent -> NE SqlIdent -> SelectStmt 0
fkMergeFreshQuery freshCte violCte pkLs =
  let u = winSubAlias 0
      w = winSubAlias 1
      joinCond = EBinOp OpAnd (eq (col u (fcol 0)) (col w (fcol 0))) (eq (col u (fcol 2)) (col w (fcol 2))) in
  plainSel
    (selectSelf u (fcol 0)
     ::: [ selectAs (col w (fcol 1)) (fcol 1), selectSelf u (fcol 2), selectSelf u (fcol 3)
         , selectSelf u (fcol 4), selectAs (col u (fcol 1)) (fcol 5) ]
     ++ selectSelvesNE u pkLs)
    (FromJoin (InnerJoin joinCond) (FromCte freshCte u) (FromCte violCte w)) NoWhere

-- Extract one pair's child-side SQL expression (applying `AsSumField` extraction and any `AsPredecessor` shift so the
-- parent column stays unshifted for B-tree index seeks).
childPairValue : Stages r -> Heading r -> List (SqlExpr 0 NotNull) -> ProbePair -> Outcome (SqlExpr 0 NotNull)
childPairValue sts ch cols pp =
  andThen (atPos WholeInstallation cols pp.childAt) $ \raw =>
  andThen (atPos WholeInstallation ch.attributes pp.childAt) $ \att =>
  andThen (case pp.childRead of
             AsSumField tg fl => sts.catalogue.catSums.sumField att.attributeTy raw tg fl
             _ => Done raw) $ \v =>
  case (pp.childRead, pp.parentRead) of
    (AsPredecessor, AsValue) => Done (EBinOp OpSub v (ELit (LitInt 1)))
    (AsPredecessor, AsSumField _ _) => Done (EBinOp OpSub v (ELit (LitInt 1)))
    (AsValue, AsPredecessor) => Done (EBinOp OpAdd v (ELit (LitInt 1)))
    (AsSumField _ _, AsPredecessor) => Done (EBinOp OpAdd v (ELit (LitInt 1)))
    _ => Done v

-- Extract one pair's staged parent-side SQL expression (`AsSumField` extracts the arm field; `AsPredecessor` is shifted
-- on the child side by `childPairValue`).
parentPairValue : Stages r -> Heading r -> List (SqlExpr 0 NotNull) -> ProbePair -> Outcome (SqlExpr 0 NotNull)
parentPairValue sts ph cols pp =
  andThen (atPos WholeInstallation cols pp.parentAt) $ \raw =>
  andThen (atPos WholeInstallation ph.attributes pp.parentAt) $ \att =>
  case pp.parentRead of
    AsSumField tg fl => sts.catalogue.catSums.sumField att.attributeTy raw tg fl
    _ => Done raw

-- Pure SQL builder for windowed Included CTE (small top-level definition for fast Idris elaboration).
inclWinQuery : List (Nat, Bool) -> NE SqlIdent -> Nat -> SelectStmt 0
inclWinQuery parentMeta kLs m =
  let u = winSubAlias 0
      w = winSubAlias 1
      tagC = fcol (4 + m)
      hasAnyC = fcol (5 + m)
      hasSetC = fcol (6 + m)
      maxOwnC = fcol (7 + m)
      armSel = \nm, tg => MkSelectCore SelectAll
                            (selectAs tg tagC ::: selectSelves nm [fcol 0, fcol 1, fcol 2, fcol 3] ++ selectSelvesNE nm kLs)
                            [FromCte nm nm] NoWhere [] NoHaving
      childU = armSel (armCteAlias 0) (int4 1)
      parentUs = map (\(i, own) => armSel (armCteAlias i) (if own then int4 0 else int4 2)) parentMeta
      part = neToList (neCols u kLs)
      ord = MkOrderItem (col u (fcol 0)) SortAsc ::: [MkOrderItem (col u tagC) SortAsc]
      isParent = ne (col u tagC) (int4 1)
      inner = plainSel
                (selectSelf u tagC ::: selectSelves u [fcol 0, fcol 2, fcol 3] ++ selectSelvesNE u kLs
                 ++ [ selectAs (ERunning (RunMax (ECase ((isParent, int4 1) ::: []) (int4 0))) part ord) hasAnyC
                    , selectAs (ERunning (RunMax (ECase ((EBinOp OpAnd isParent (col u (fcol 1)), int4 1) ::: []) (int4 0))) part ord) hasSetC
                    , selectAs (ERunning (RunMax (ECase ((eq (col u tagC) (int4 0), asInt8 (col u (fcol 0))) ::: []) minDocSentinel)) part ord) maxOwnC ])
                (FromSubquery NonLateral (unionSelect (childU ::: parentUs)) u) NoWhere in
  plainSel
    (selectSelf w (fcol 0) ::: [selectSelf w (fcol 2), selectSelf w (fcol 3), selectAs (eq (col w hasAnyC) (int4 0)) (fcol 1)] ++ selectSelvesNE w kLs)
    (FromSubquery NonLateral inner w)
    (WhereExpr (Holds (eq (col w tagC) (int4 1))
      ::: [ Holds (eq (col w hasSetC) (int4 0)), Holds (ne (col w maxOwnC) (asInt8 (col w (fcol 0)))) ]))

||| A law's statements over the stages, one core per case it is broken in: each judged row violating it under the
||| lower bound, its key and whether it is certain.
lawCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> JsonPath -> (law : Nat) -> (grp : Nat) -> Law (rosterOf (envOf cs)) -> Outcome (List (Core cs))
lawCores cs sts at law grp (MkLaw _ _ _ shape) = case shape of
  RowRule h w fails => andThen (guardsOf (h ** w)) $ \gs => mapOutcome (map (withNeeds gs)) $
    andThen (xOf sts (h ** w)) $ \(st, keeps) =>
    andThen (rowAt sts st aliasX (h ** w) Given w.key) $ \ks =>
    mapOutcome (\f => [plainCore grp unranked law True (keyText w.key ks) st (keeps ++ [f]) []]) (exprSql (render sts st aliasX) fails)
  -- each arriving child row no parent row holds: certain where no table row and no staged row up to its document
  -- does; lower where none does in the table, a settled document up to its own or its own, but an unsettled earlier
  -- one may
  Included _ children childKey _ parents pairs _ => mapOutcome concat (gatherAll child children)
  -- each arriving row the constraint rejects: certain
  Rejected dh arrivals key rejects => mapOutcome concat (gatherAll (\c => andThen (rejected dh key rejects c) (guardedBy c)) arrivals)
  -- each arriving row another row of the relation agrees with on the key and differs from elsewhere: certain against a
  -- table's row, a settled earlier document's or its own document's; lower against an unsettled earlier one's
  KeyHeld dh rows key others => keyHeldAll dh rows key others
  MultiIncluded ch childArms childKey ph parentArms pairs writers =>
    multiIncludedCores cs sts at law grp ch childArms childKey ph parentArms pairs writers
  MultiRejected dh arms key rejects writers =>
    multiRejectedCores cs sts at law grp dh arms key rejects writers
  AccRejected dh arms key rejects trigger writers =>
    accRejectedCores cs sts at law grp dh arms key rejects trigger writers
  MultiKeyHeld dh arms key others writers =>
    multiKeyHeldCores cs sts at law grp dh arms key others writers
  KeyReplay ins replayed table kcols qcols writers =>
    andThen (guardsOf ins) $ \gs =>
    andThen (xOf sts ins) $ \(st, keeps) =>
    andThen (rowAt sts st aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (rowAt sts st aliasX ins Stored replayed) $ \qs =>
    let q = insTarget ins
        th = targetHeading cs q in
    andThen (tableNeed cs Holding q table (aliasAt [1]) (insKey ins) ks [rowDiffers cs th replayed (neMap (col (aliasAt [1])) qcols) qs]) $ \tDiffers =>
    let direct = plainCore grp unranked law True (keyText (insKey ins) ks) st keeps (tDiffers :: gs) in
    case writers of
      [] => Done [direct]
      (w0 :: ws) =>
        andThen (gatherAll (replayArm ins replayed) (w0 :: ws)) $ \arms =>
        case arms of
          [] => Done [direct]
          (a0 :: as) =>
            mapOutcome (\win => [direct, win])
              (diffWindow cs sts grp law th (insKey ins) replayed (a0 ::: as)
                (\pkCols => mapOutcome (\n => [n]) (tableNeed cs Lacking q table (aliasAt [2]) (insKey ins) pkCols [])))
  -- UniqueKey matches Program.idr's UniqueCheck (`ON CONFLICT DO NOTHING` + post-insert probe, 23505 with DETAIL):
  -- every submitted row x kept by the index fails where a stored row, a settled earlier document's inserted row, or
  -- an earlier row of x's own document in PK order (when neither the table nor any settled earlier document already
  -- holds x's unique value) holds x's unique value under another PK.
  UniqueKey ins th keep terms table indexIdent kcols writers =>
    andThen (guardsOf ins) $ \gs =>
    andThen (xOf sts ins) $ \(st, keeps) =>
    andThen (rowAt sts st aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (uniqueTermsOverStaged sts st aliasX ins terms) $ \us =>
    andThen (keptOver sts st aliasX ins th keep) $ \xKept =>
    let t = aliasAt [1]
        q = insTarget ins
        key = keyText (insKey ins) ks in
    andThen (uniqueTableNeed cs sts Holding q table th t indexIdent keep terms us [ne (rowOf (neMap (col t) kcols)) (rowOf ks)]) $ \tHolds =>
    mapOutcome (\staged => plainCore grp unranked law True key st (keeps ++ xKept) (tHolds :: gs) :: staged)
      (uniqueWindows cs sts grp law ins th keep terms table indexIdent writers)
  OverlapKey ins equal period table exclIndex eqCols periodCol kcols writers =>
    overlapWindow cs sts grp law ins equal period table exclIndex eqCols periodCol kcols writers
  SequencePositions ins owner ownerTable ownerHd group posCol countCol writers ownerWriters =>
    sequenceWindow cs sts grp law ins owner ownerTable ownerHd group posCol countCol writers ownerWriters
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)
    replayArm : Ins (rosterOf (envOf cs)) -> NonEmpty Nat -> Ins (rosterOf (envOf cs)) -> Outcome (DiffArm cs)
    replayArm ins replayed y =
      andThen (stagedRows sts aliasX y) $ \sy =>
      andThen (guardNeeds cs sts [50] aliasX y) $ \ygs =>
      andThen (rowAt sts sy.stage aliasX y Stored (insKey y)) $ \yk =>
      mapOutcome (\yq =>
        let isTgt = if insChange y == insChange ins then notE (col aliasX sts.settled) else ELit (LitBool False) in
        MkDiffArm sy.stage (map holdsOf sy.keeps) ygs isTgt yk yq (keyText (insKey y) yk))
        (rowAt sts sy.stage aliasX y Stored replayed)
    -- the judged row x's guards (guardNeeds), needs of every DirectCore judging it
    guardsOf : Ins (rosterOf (envOf cs)) -> Outcome (List (Need cs))
    guardsOf = guardNeeds cs sts [70] aliasX
    withNeeds : List (Need cs) -> Core cs -> Core cs
    withNeeds gs (DirectCore g r l cert k st ks js ns) = DirectCore g r l cert k st ks js (ns ++ gs)
    withNeeds gs (WindowCore g l cs' src d r k cert ks ns) = WindowCore g l cs' src d r k cert ks (ns ++ gs)
    guardedBy : Source (rosterOf (envOf cs)) h -> List (Core cs) -> Outcome (List (Core cs))
    guardedBy (FromWriter hw w _ _) cores = mapOutcome (\gs => map (withNeeds gs) cores) (guardsOf (hw ** w))
    guardedBy (FromTable _ _ _ _ _) cores = Done cores
    child : Source (rosterOf (envOf cs)) ch -> Outcome (List (Core cs))
    child c = case shape of
      Included ch' _ childKey ph parents pairs judged =>
        andThen (sourceAt sts aliasX c) $ \s => case s of
          TableAt _ _ _ _ _ => Done []
          StagedAt st keeps cols childWriter =>
            andThen (atEach WholeInstallation cols childKey) $ \ks =>
            andThen (gatherAllNE (childPairValue sts ch' cols) pairs) $ \vals =>
            let tables = filter (not . isWriter) parents
                writersIn = filter isWriter parents
                rank = (case judged of { AtInsertOf _ => col aliasX sts.ordinal; AtCommit => unranked })
                hasSumChild = any (\pp => case pp.childRead of { AsSumField _ _ => True; _ => False }) (neToList pairs) in
            case (judged, writersIn) of
              (AtCommit, []) =>
                if hasSumChild
                  then let kLabels = colsFrom 4 pairs in
                       andThen (guardNeeds cs sts [50] aliasX childWriter) $ \cgs =>
                       andThen (gatherAll (\(i, p) => tableHoldingNeed cs sts at ph [1, i] Lacking pairs (neCols aliasX kLabels) p) (numberedFrom 0 tables)) $ \inTables =>
                       let arm0 = StageArmNeed (armCteAlias 0)
                                    (selectAs (col aliasX sts.document) (fcol 0)
                                     ::: [ selectAs (ELit (LitBool True)) (fcol 1), selectAs rank (fcol 2)
                                         , selectAs (keyText childKey ks) (fcol 3) ]
                                     ++ selectList vals kLabels)
                                    st aliasX (notE (col aliasX sts.settled) :: keeps) cgs in
                       Done [WindowCore grp law [arm0] (armCteAlias 0)
                               (col aliasX (fcol 0)) (col aliasX (fcol 2)) (col aliasX (fcol 3)) (col aliasX (fcol 1)) [] inTables]
                  else andThen (guardsOf childWriter) $ \gs =>
                       andThen (gatherAll (\(i, p) => tableHoldingNeed cs sts at ph [1, i] Lacking pairs vals p) (numberedFrom 0 tables)) $ \inTables =>
                       Done [plainCore grp rank law True (keyText childKey ks) st keeps (inTables ++ gs)]
              (AtInsertOf _, []) =>
                let cq = insTarget childWriter
                    a = neLen (insKey childWriter)
                    m = neLen pairs
                    pkLs = colsFrom 6 (insKey childWriter)
                    valLs = colsFrom (6 + a) pairs in
                andThen (guardNeeds cs sts [50] aliasX childWriter) $ \cgs =>
                andThen (gatherAll (\(i, p) => tableHoldingNeed cs sts at ph [1, i] Lacking pairs (neCols aliasX valLs) p) (numberedFrom 0 tables)) $ \inTables =>
                andThen (tableNeed cs Lacking cq (sts.catalogue.catTable cq) (aliasAt [2, 0]) (insKey childWriter) (neCols aliasX pkLs) []) $ \pkTableNone =>
                let arm0 = StageArmNeed (armCteAlias 0)
                             (selectAs (col aliasX sts.document) (fcol 0)
                              ::: [ selectAs (col aliasX sts.settled) (fcol 1), selectAs rank (fcol 2)
                                  , selectAs (keyText childKey ks) (fcol 3) ]
                              ++ selectList ks pkLs ++ selectList vals valLs)
                             st aliasX keeps cgs
                    c0 = PlainCteNeed (winCteAlias 0) (fkFreshFromQuery (armCteAlias 0) pkLs valLs (6 + a + m))
                    c1 = CteProbeNeed (winCteAlias 1)
                           (selectSelf aliasX (fcol 0)
                            ::: [ selectAs (ELit (LitBool True)) (fcol 1), selectSelf aliasX (fcol 2)
                                , selectSelf aliasX (fcol 3), selectSelf aliasX (fcol 4), selectAs (col aliasX (fcol 1)) (fcol 5) ]
                            ++ selectSelvesNE aliasX pkLs)
                           (winCteAlias 0) aliasX [] inTables
                    c2 = CteProbeNeed (winCteAlias 2)
                           (selectSelf aliasX (fcol 0) ::: [selectSelf aliasX (fcol 2)])
                           (winCteAlias 1) aliasX [col aliasX (fcol 5)] [pkTableNone]
                    c3 = PlainCteNeed (winCteAlias 3) (fkDocTriggerQuery (winCteAlias 1) (winCteAlias 2)) in
                Done [WindowCore grp law [arm0, c0, c1, c2, c3] (winCteAlias 3)
                        (col aliasX (fcol 0)) (col aliasX (fcol 2)) (col aliasX (fcol 3)) (col aliasX (fcol 1)) [] []]
              (AtCommit, _ :: _) =>
                let m = neLen pairs
                    kLabels = colsFrom 4 pairs in
                andThen (guardNeeds cs sts [50] aliasX childWriter) $ \cgs =>
                let arm0 = StageArmNeed (armCteAlias 0)
                             (selectAs (col aliasX sts.document) (fcol 0)
                              ::: [ selectAs (col aliasX sts.settled) (fcol 1), selectAs rank (fcol 2)
                                  , selectAs (keyText childKey ks) (fcol 3) ]
                              ++ selectList vals kLabels)
                             st aliasX (notE (col aliasX sts.settled) :: keeps) cgs in
                andThen (gatherAll (parentArm ph kLabels pairs) (numberedFrom 1 writersIn)) $ \pArms =>
                let meta = map (\(i, p) => (i, ownCounts judged p)) (numberedFrom 1 writersIn)
                    winCte = PlainCteNeed (winCteAlias 0) (inclWinQuery meta kLabels m) in
                mapOutcome (\inTables => [WindowCore grp law (arm0 :: pArms ++ [winCte]) (winCteAlias 0)
                                            (col aliasX (fcol 0)) (col aliasX (fcol 2)) (col aliasX (fcol 3)) (col aliasX (fcol 1)) [] inTables])
                  (gatherAll (\(i, p) => tableHoldingNeed cs sts at ph [1, i] Lacking pairs (neCols aliasX kLabels) p) (numberedFrom 0 tables))
              (AtInsertOf _, _ :: _) =>
                let cq = insTarget childWriter
                    a = neLen (insKey childWriter)
                    m = neLen pairs
                    pkLs = colsFrom 6 (insKey childWriter)
                    kLabels = colsFrom 4 pairs
                    valLs = colsFrom (6 + a) pairs
                    kArm0 = S (length writersIn) in
                andThen (guardNeeds cs sts [50] aliasX childWriter) $ \cgs =>
                andThen (gatherAll (parentArm ph kLabels pairs) (numberedFrom 1 writersIn)) $ \pArms =>
                andThen (gatherAll (\(i, p) => tableHoldingNeed cs sts at ph [1, i] Lacking pairs (neCols aliasX kLabels) p) (numberedFrom 0 tables)) $ \inTables =>
                andThen (tableNeed cs Lacking cq (sts.catalogue.catTable cq) (aliasAt [2, 0]) (insKey childWriter) (neCols aliasX pkLs) []) $ \pkTableNone =>
                let arm0 = StageArmNeed (armCteAlias 0)
                             (selectAs (col aliasX sts.document) (fcol 0)
                              ::: [ selectAs (col aliasX sts.settled) (fcol 1), selectAs rank (fcol 2)
                                  , selectAs (keyText childKey ks) (fcol 3) ]
                              ++ selectList vals kLabels)
                             st aliasX (notE (col aliasX sts.settled) :: keeps) cgs
                    armFull = StageArmNeed (armCteAlias kArm0)
                                (selectAs (col aliasX sts.document) (fcol 0)
                                 ::: [ selectAs (col aliasX sts.settled) (fcol 1), selectAs rank (fcol 2)
                                     , selectAs (keyText childKey ks) (fcol 3) ]
                                 ++ selectList ks pkLs ++ selectList vals valLs)
                                st aliasX keeps cgs
                    meta = map (\(i, p) => (i, ownCounts judged p)) (numberedFrom 1 writersIn)
                    cIncl = PlainCteNeed (winCteAlias 0) (inclWinQuery meta kLabels m)
                    cViol = CteProbeNeed (winCteAlias 1)
                              (selectSelf aliasX (fcol 0) ::: selectSelves aliasX [fcol 1, fcol 2])
                              (winCteAlias 0) aliasX [] inTables
                    cFresh = PlainCteNeed (winCteAlias 2) (fkFreshFromQuery (armCteAlias kArm0) pkLs valLs (6 + a + m))
                    cMerged = PlainCteNeed (winCteAlias 3) (fkMergeFreshQuery (winCteAlias 2) (winCteAlias 1) pkLs)
                    cTrig = CteProbeNeed (winCteAlias 4)
                              (selectSelf aliasX (fcol 0) ::: [selectSelf aliasX (fcol 2)])
                              (winCteAlias 3) aliasX [col aliasX (fcol 5)] [pkTableNone]
                    cOut = PlainCteNeed (winCteAlias 5) (fkDocTriggerQuery (winCteAlias 3) (winCteAlias 4)) in
                Done [WindowCore grp law (arm0 :: pArms ++ [armFull, cIncl, cViol, cFresh, cMerged, cTrig, cOut]) (winCteAlias 5)
                        (col aliasX (fcol 0)) (col aliasX (fcol 2)) (col aliasX (fcol 3)) (col aliasX (fcol 1)) [] []]
      _ => Done []
      where
        parentArm : (ph' : Heading (rosterOf (envOf cs))) -> NonEmpty SqlIdent -> NonEmpty ProbePair -> (Nat, Source (rosterOf (envOf cs)) ph') -> Outcome (CteNeed cs)
        parentArm ph' kLs pps (i, p) =
          andThen (sourceAt sts aliasX p) $ \sp => case sp of
            TableAt _ _ _ _ _ => ice (Unproduced ShapeNotProjecting WholeInstallation)
            StagedAt pst pkeeps pcols py =>
              andThen (guardNeeds cs sts [50] aliasX py) $ \pgs =>
              mapOutcome (\yv =>
                StageArmNeed (armCteAlias i)
                  (selectAs (col aliasX sts.document) (fcol 0)
                   ::: [ selectAs (col aliasX sts.settled) (fcol 1), selectAs unranked (fcol 2)
                       , selectAs (ECast (ELit (LitText (pgText ""))) (TyBuiltin TText)) (fcol 3) ]
                   ++ selectList yv kLs)
                  pst aliasX pkeeps pgs)
                (gatherAllNE (parentPairValue sts ph' pcols) pps)
    rejected : (dh : Heading (rosterOf (envOf cs))) -> NonEmpty Nat -> Expr {r = rosterOf (envOf cs)} [dh] TyBool -> Source (rosterOf (envOf cs)) dh -> Outcome (List (Core cs))
    rejected dh key rejects (FromWriter hw w keep cols) =
        andThen (sourceAt sts aliasX (FromWriter hw w keep cols)) $ \s => case s of
          StagedAt st keeps cs' _ =>
            andThen (atEach WholeInstallation cs' key) $ \ks =>
            mapOutcome (\f => [plainCore grp unranked law True (keyText key ks) st (keeps ++ [f]) []])
              (exprSql (render sts st aliasX) (substExpr (SubstRow cols (SubstThin (Drop ThinId))) rejects))
          TableAt _ _ _ _ _ => Done []
    rejected _ _ _ (FromTable _ _ _ _ _) = Done []
    keyHeldAll : (dh : Heading (rosterOf (envOf cs))) -> List (Source (rosterOf (envOf cs)) dh) -> NonEmpty Nat -> NonEmpty Nat -> Outcome (List (Core cs))
    keyHeldAll dh rows key others =
      let tables = filter (not . isWriter) rows
          staged = arrivalsOf rows in
      case staged of
        [] => Done []
        (_ :: _) =>
          andThen (mapOutcome concat (gatherAll (\c => andThen (keyHeldTables dh tables key others c) (guardedBy c)) staged)) $ \tCores =>
          andThen (gatherAll (keyHeldArm key others) staged) $ \arms =>
          case arms of
            [] => Done tCores
            (a0 :: as) => mapOutcome (\win => tCores ++ [win]) (diffWindow cs sts grp law dh key others (a0 ::: as) (\_ => Done []))
      where
        keyHeldTables : (dh : Heading (rosterOf (envOf cs))) -> List (Source (rosterOf (envOf cs)) dh) -> NonEmpty Nat -> NonEmpty Nat
                     -> Source (rosterOf (envOf cs)) dh -> Outcome (List (Core cs))
        keyHeldTables dh' ts key' others' c =
          andThen (sourceAt sts aliasX c) $ \s => case s of
            TableAt _ _ _ _ _ => Done []
            StagedAt st keeps cols _ =>
              andThen (atEach WholeInstallation cols key') $ \ks =>
              andThen (atEach WholeInstallation cols others') $ \qs =>
              mapOutcome (map (\n => plainCore grp unranked law True (keyText key' ks) st keeps [n]))
                (gatherAll (\(i, src) => tableOtherNeed cs {h = dh'} sts [1, i] key' others' ks qs src) (numberedFrom 0 ts))
        keyHeldArm : NonEmpty Nat -> NonEmpty Nat -> Source (rosterOf (envOf cs)) dh -> Outcome (DiffArm cs)
        keyHeldArm key' others' src =
          andThen (sourceAt sts aliasX src) $ \s => case s of
            TableAt _ _ _ _ _ => ice (Unproduced ShapeNotProjecting WholeInstallation)
            StagedAt st keeps cols y =>
              andThen (guardNeeds cs sts [50] aliasX y) $ \ygs =>
              andThen (atEach WholeInstallation cols key') $ \ks =>
              mapOutcome (\qs => MkDiffArm st keeps ygs (notE (col aliasX sts.settled)) ks qs (keyText key' ks))
                (atEach WholeInstallation cols others')

------------------------------------------------------------------------------------------------------------------------
-- Seeks: a law statement's table probes as demands of the index plan, and back

-- The fetch a probe's demand asks: an existence test of its rows, reading no column beyond its bound ones.
probeFetch : Fetch
probeFetch = ReadsColumns (MkReadProbe 0 0 BoundAlone []) []

export
joinDemand : DeclPath -> JsonPath -> JoinNeed cs -> List (SeekDemand cs)
joinDemand o at (JoinTableNeed rg _ _ bound _) = [MkSeekDemand rg (map fst bound) NoRange [] probeFetch o at [] BtreeSeek]
joinDemand _ _ (JoinStageNeed _ _ _ _) = []

export
joinsDemands : DeclPath -> JsonPath -> List (JoinNeed cs) -> List (SeekDemand cs)
joinsDemands _ _ [] = []
joinsDemands o at (j :: js) = joinDemand o at j ++ joinsDemands o at js

||| Each table probe of `needs` as a demand of the index plan, in the order its statement states them (a stage's probes
||| before the probes after it), asked by the load program at `origin` (its node `at`).
export
needDemands : DeclPath -> JsonPath -> List (Need cs) -> List (SeekDemand cs)
needDemands _ _ [] = []
needDemands o at (TableNeed _ rg _ _ bound _ :: ns) = MkSeekDemand rg (map fst bound) NoRange [] probeFetch o at [] BtreeSeek :: needDemands o at ns
needDemands o at (GistTableNeed _ _ _ _ _ _ :: ns) = needDemands o at ns
needDemands o at (ImportNeed _ _ _ _ _ _ _ _ :: ns) = needDemands o at ns
needDemands o at (StageNeed _ _ _ _ below :: ns) = needDemands o at below ++ needDemands o at ns
needDemands o at (GroupNeed _ lead partners _ _ below :: ns) =
  joinDemand o at lead ++ (joinsDemands o at partners ++ (needDemands o at below ++ needDemands o at ns))

cteNeedDemands : DeclPath -> JsonPath -> CteNeed cs -> List (SeekDemand cs)
cteNeedDemands o at (StageArmNeed _ _ _ _ _ ns) = needDemands o at ns
cteNeedDemands o at (CteProbeNeed _ _ _ _ _ ns) = needDemands o at ns
cteNeedDemands o at (CteJoinNeed _ _ _ _ js _ ns) = joinsDemands o at js ++ needDemands o at ns
cteNeedDemands _ _ (PlainCteNeed _ _) = []
cteNeedDemands _ _ (RecursiveCteNeed _ _ _ _) = []

ctesDemands : DeclPath -> JsonPath -> List (CteNeed cs) -> List (SeekDemand cs)
ctesDemands _ _ [] = []
ctesDemands o at (c :: cs') = cteNeedDemands o at c ++ ctesDemands o at cs'

coreDemands : DeclPath -> JsonPath -> Core cs -> List (SeekDemand cs)
coreDemands o at (DirectCore _ _ _ _ _ _ _ js ns) = joinsDemands o at js ++ needDemands o at ns
coreDemands o at (WindowCore _ _ cs' _ _ _ _ _ _ ns) = ctesDemands o at cs' ++ needDemands o at ns

||| Every table probe of a load's law statements, as the demands of the index plan they ask (its seeks, Seeks, come
||| back in this order).
export
coresDemands : DeclPath -> JsonPath -> List (Core cs) -> List (SeekDemand cs)
coresDemands _ _ [] = []
coresDemands o at (c :: cs) = coreDemands o at c ++ coresDemands o at cs

bindJoin : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> (cat : CatalogRender (rosterOf (envOf cs))) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
        -> (j : JoinNeed cs) -> Seeks ip (joinDemand o at j) -> Outcome (LawJoin ip)
bindJoin cat names _ _ (JoinTableNeed rg t a bound residual) (sk :: []) =
  Done (JoinTable t sk (nameAt names (seekIndex sk) (seekMember sk)) a
          (map (\(c, v) => eq (ECol a (cat.catAttribute (Authored (columnName cs c)))) v) bound ++ residual))
bindJoin _ _ o _ (JoinTableNeed _ _ _ _ _) (Lost _) = Internal (MkIce InLowerProgram (Disagreed SeekPruned (SubjectDecl o)))
bindJoin _ _ _ _ (JoinStageNeed st a equi onConds) [] = Done (JoinStage st.table st.keyIndex a equi onConds)

bindJoins : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> (cat : CatalogRender (rosterOf (envOf cs))) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
         -> (js : List (JoinNeed cs)) -> Seeks ip (joinsDemands o at js) -> Outcome (List (LawJoin ip))
bindJoins _ _ _ _ [] [] = Done []
bindJoins cat names o at (j :: js) sks =
  let (sj, rest) = splitSeeks {xs = joinDemand o at j} sks in
  andThen (bindJoin cat names o at j sj) $ \lj =>
  mapOutcome (lj ::) (bindJoins cat names o at js rest)

-- Each need with its seek: a table need the plan's seek of its demand (the index named by its place in the plan), a
-- stage's with its own probes'. A law probe is its statement's own seek, never a candidate: one the pruned plan lost
-- (Analysis.Index.reseek) is the usage walk's miss, an internal error.
bindNeeds : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> (cat : CatalogRender (rosterOf (envOf cs))) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
         -> (ns : List (Need cs)) -> Seeks ip (needDemands o at ns) -> Outcome (List (LawProbe ip))
bindNeeds _ _ _ _ [] [] = Done []
bindNeeds cat names o at (TableNeed k rg t a bound residual :: ns) (sk :: sks) =
  mapOutcome (TableProbe k t sk (nameAt names (seekIndex sk) (seekMember sk)) a (map (\(c, v) => eq (ECol a (cat.catAttribute (Authored (columnNameOf c)))) v) bound ++ residual) ::)
    (bindNeeds cat names o at ns sks)
  where
    columnNameOf : Column cs rg -> IdentName
    columnNameOf c = columnName cs c
bindNeeds _ _ o _ (TableNeed _ _ _ _ _ _ :: _) (Lost _) = Internal (MkIce InLowerProgram (Disagreed SeekPruned (SubjectDecl o)))
bindNeeds cat names o at (GistTableNeed k _ t ix a conj :: ns) sks =
  mapOutcome (GistTableProbe k t ix a conj ::) (bindNeeds cat names o at ns sks)
bindNeeds cat names o at (ImportNeed k _ v pubIx a fence conj barrier :: ns) sks =
  mapOutcome (ImportProbe k v pubIx a fence conj barrier ::) (bindNeeds cat names o at ns sks)
bindNeeds cat names o at (StageNeed k st a conj below :: ns) sks =
  let (b, rest) = splitSeeks {xs = needDemands o at below} sks in
  andThen (bindNeeds cat names o at below b) $ \probes =>
  mapOutcome (StageProbe k st.table st.keyIndex a conj probes ::) (bindNeeds cat names o at ns rest)
bindNeeds cat names o at (GroupNeed k lead partners method whereConds below :: ns) sks =
  let (sLead, r1) = splitSeeks {xs = joinDemand o at lead} sks
      (sPartners, r2) = splitSeeks {xs = joinsDemands o at partners} r1
      (sBelow, rest) = splitSeeks {xs = needDemands o at below} r2 in
  andThen (bindJoin cat names o at lead sLead) $ \leadJ =>
  andThen (bindJoins cat names o at partners sPartners) $ \partnerJs =>
  andThen (bindNeeds cat names o at below sBelow) $ \belowPs =>
  mapOutcome (GroupProbe k leadJ partnerJs method whereConds belowPs ::) (bindNeeds cat names o at ns rest)

bindCteNeed : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> CatalogRender (rosterOf (envOf cs)) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
           -> (c : CteNeed cs) -> Seeks ip (cteNeedDemands o at c) -> Outcome (LawCte ip)
bindCteNeed cat names o at (StageArmNeed nm items st a keeps ns) sks =
  mapOutcome (StageArmCte nm items st.table st.keyIndex a keeps) (bindNeeds cat names o at ns sks)
bindCteNeed cat names o at (CteProbeNeed nm items src a keeps ns) sks =
  mapOutcome (CteProbeCte nm items src a keeps) (bindNeeds cat names o at ns sks)
bindCteNeed cat names o at (CteJoinNeed nm items src a js keeps ns) sks =
  let (jsks, nsks) = splitSeeks {xs = joinsDemands o at js} sks in
  andThen (bindJoins cat names o at js jsks) $ \ljs =>
  mapOutcome (CteJoinCte nm items src a ljs keeps) (bindNeeds cat names o at ns nsks)
bindCteNeed _ _ _ _ (PlainCteNeed nm q) [] = Done (PlainCte nm q)
bindCteNeed _ _ _ _ (RecursiveCteNeed nm cols base step) [] = Done (RecursiveCte nm cols base step)

bindCteNeeds : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> CatalogRender (rosterOf (envOf cs)) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
            -> (cs' : List (CteNeed cs)) -> Seeks ip (ctesDemands o at cs') -> Outcome (List (LawCte ip))
bindCteNeeds _ _ _ _ [] [] = Done []
bindCteNeeds cat names o at (c :: rest) sks =
  let (mine, others) = splitSeeks {xs = cteNeedDemands o at c} sks in
  andThen (bindCteNeed cat names o at c mine) $ \lc =>
  mapOutcome (lc ::) (bindCteNeeds cat names o at rest others)

data BoundCore : {0 cs : CheckedSchema} -> (ip : IndexPlan cs) -> Type where
  BoundDirect : (grp : Nat) -> (rank : SqlExpr 0 NotNull) -> (law : Nat) -> (certain : Bool) -> (key : SqlExpr 0 NotNull)
             -> (stage : Stage (rosterOf (envOf cs))) -> (keeps : List (SqlExpr 0 NotNull))
             -> List (LawJoin ip) -> List (LawProbe ip) -> BoundCore ip
  BoundWindow : (grp : Nat) -> (law : Nat) -> List (LawCte ip) -> (source : SqlIdent)
             -> (doc, rank, key, certain : SqlExpr 0 NotNull) -> (keeps : List (SqlExpr 0 NotNull)) -> List (LawProbe ip) -> BoundCore ip

bindOneCore : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> CatalogRender (rosterOf (envOf cs)) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
           -> (c : Core cs) -> Seeks ip (coreDemands o at c) -> Outcome (BoundCore ip)
bindOneCore cat names o at (DirectCore g r l cert k st ks js ns) sks =
  let (jsks, nsks) = splitSeeks {xs = joinsDemands o at js} sks in
  andThen (bindJoins cat names o at js jsks) $ \ljs =>
  mapOutcome (BoundDirect g r l cert k st ks ljs) (bindNeeds cat names o at ns nsks)
bindOneCore cat names o at (WindowCore g l cs' src d r k cert ks ns) sks =
  let (csks, nsks) = splitSeeks {xs = ctesDemands o at cs'} sks in
  andThen (bindCteNeeds cat names o at cs' csks) $ \lcs =>
  mapOutcome (BoundWindow g l lcs src d r k cert ks) (bindNeeds cat names o at ns nsks)
------------------------------------------------------------------------------------------------------------------------
-- A pass

selectOver : List1 (SelectItem 0) -> List (FromItem 0) -> WhereClause 0 -> List (SqlExpr 0 NotNull) -> HavingClause 0 -> SelectStmt 0
selectOver items from w groups having = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items from w groups having)) [] NoLimit NoOffset

aggOf : AggOp -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
aggOf op e = EAggOfGroup (AggUnary op AggAll e [])

-- The law rows (of `src`) judged by key: each (document, group, rank, law, key) once, certain when any of its rows is
-- (`w`).
byKey : SqlIdent -> SelectStmt 0
byKey src =
  let c = col src
      cols = [docLabel, groupLabel, rankLabel, lawLabel, keyLabel] in
  selectOver
    (SelectExpr (c docLabel) (Labelled docLabel)
     ::: map (\l => SelectExpr (c l) (Labelled l)) [groupLabel, rankLabel, lawLabel, keyLabel]
     ++ [SelectExpr (aggOf AggBoolOr (c certainLabel)) (Labelled certainLabel)])
    [FromCte src src] NoWhere (map c cols) NoHaving

-- A document's verdict at its law (`j`): refused when every key of the law is certain, and its DETAIL.
verdictItems : SqlExpr 0 NotNull -> List1 (SelectItem 0)
verdictItems detail =
  let c = col aliasW in
  SelectExpr (c docLabel) (Labelled docLabel)
  ::: [ SelectExpr (c lawLabel) (Labelled lawLabel)
      , SelectExpr (aggOf AggBoolAnd (c certainLabel)) (Labelled refusedLabel)
      , SelectExpr detail (Labelled detailLabel) ]

-- One column of the verdicts `j` whose refused flag is `refused`, as an array in document order (each array of a
-- statement row for row with the others): `ARRAY(SELECT j.<c> FROM j WHERE [NOT] j.refused ORDER BY j.doc)`.
verdictArray : Bool -> SqlIdent -> SelectItem 0
verdictArray refused c =
  let j = col aliasJ
      flag = if refused then j refusedLabel else notE (j refusedLabel) in
  SelectExpr (EArraySubquery (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (j c) DerivedLabel ::: [])
                                                             [FromCte aliasJ aliasJ] (whereHolds flag) [] NoHaving))
                                           [MkOrderItem (j docLabel) SortAsc] NoLimit NoOffset))
             DerivedLabel

-- The refused verdicts' documents, laws and DETAILs, three arrays row for row.
refusedArrays : List1 (SelectItem 0)
refusedArrays = verdictArray True docLabel ::: [verdictArray True lawLabel, verdictArray True detailLabel]

||| The PL/pgSQL variables a pass reads and writes, the load's function's: the law rows its probes gather, six arrays
||| row for row (each row's document, group, rank, law, key and certainty: int4, int4, int8, int4, text, bool; emptied
||| before the probes and before the key step's probes), the documents awaiting a key and each one's first law (two int4
||| arrays, the judge's fourth and fifth columns), and the documents the pass refused (the judges' first columns).
public export
record PassVars where
  constructor MkPassVars
  rowDocs : SqlIdent
  rowGroups : SqlIdent
  rowRanks : SqlIdent
  rowLaws : SqlIdent
  rowKeys : SqlIdent
  rowCertain : SqlIdent
  keyedDocs : SqlIdent
  keyedLaws : SqlIdent
  refusedDocs : SqlIdent

-- The law rows the probes gathered (`u`): `unnest(<six arrays>) AS u(doc, grp, rank, law, key, certain)`.
gatheredRows : PassVars -> FromItem 0
gatheredRows vars =
  FromUnnest (EVar vars.rowDocs ::: map EVar [vars.rowGroups, vars.rowRanks, vars.rowLaws, vars.rowKeys, vars.rowCertain]) aliasU
    (FnCols [docLabel, groupLabel, rankLabel, lawLabel, keyLabel, certainLabel])

||| A load's pass, as N-SUMS2's apply function runs it until no unsettled document is left, each statement one row
||| its function reads with SELECT … INTO at top level (a judge settles through data-modifying WITH entries, which
||| PostgreSQL runs only in a statement's outermost WITH):
||| - `prepass`, once before the first pass (counted in it): judges every staged value's domain checks over its staged
|||   base columns, and refuses each document at the check the per-call write's coercion meets first, element-major:
|||   its first parameter (in parameter order) with a failing element, that parameter's first failing element (by
|||   `ordinal`), that element's first failing check (its base domain's first, then its own by name); it answers three
|||   arrays: the refused documents, each one's law and DETAIL (empty, as a coercion error's); they leave every stage by
|||   `dropRefused` before the loop, so no later statement casts a bad value into its domain;
||| - `probes`, with the six row arrays emptied: each a law's statement (a table its probes read sought by the index the
|||   plan planned for its demand, its advice the plan's: Plan.Dml's projectLawCore), appending its rows to them;
||| - `judge` settles every unsettled document no law row names, in every stage, and answers five arrays, row for row
|||   in document order: the refused documents, each one's law and DETAIL, then the documents whose first broken law is
|||   a key (awaiting the key step) and that law;
||| - `keyProbes`, with the six row arrays emptied again: the key laws' statements, now against the documents just
|||   settled;
||| - `keyJudge` (reading `keyedDocs` and `keyedLaws`) answers three arrays: those it refuses, each one's law and DETAIL;
||| - `dropRefused` deletes the documents of `refusedDocs` from every stage, a statement a stage;
||| - `unsettled` answers a row while an unsettled document is left in any stage (the loop's exit).
||| Every statement but the probes names the installation's internals alone (the stages, the function's arrays): its
||| advice is none by form (PlPgSql's Internal). A refused document's witness is `witnesses`' at its law; its DETAIL
||| the array's text beside it.
public export
record LoadPass {0 cs : CheckedSchema} (ip : IndexPlan cs) where
  constructor MkLoadPass
  witnesses : List Witness
  prepass : SelectStmt 0
  probes : List (PrintedSelect 0)
  judge : SelectStmt 0
  keyProbes : List (PrintedSelect 0)
  keyJudge : SelectStmt 0
  dropRefused : List1 (DeleteStmt 0)
  unsettled : SelectStmt 0

-- A key law: one the key step judges again against the documents just settled (a replay, a UNIQUE, an overlap key, or a sequence).
isKey : Law r -> Bool
isKey (MkLaw _ _ _ (KeyReplay _ _ _ _ _ _)) = True
isKey (MkLaw _ _ _ (UniqueKey _ _ _ _ _ _ _ _)) = True
isKey (MkLaw _ _ _ (OverlapKey _ _ _ _ _ _ _ _ _)) = True
isKey (MkLaw _ _ _ (SequencePositions _ _ _ _ _ _ _ _ _)) = True
isKey _ = False

-- Each law with its place k and its group's (the place of the first law of its group).
grouped : Nat -> List (Law r) -> List (Nat, Nat, Law r)
grouped k laws = go k k laws
  where
    go : Nat -> Nat -> List (Law r) -> List (Nat, Nat, Law r)
    go _ _ [] = []
    go n g (l :: ls) = let g' = (case l.grouping of { OwnGroup => n; WithPrevious => g }) in (n, g', l) :: go (S n) g' ls

-- Each document's first broken law, in the per-call write's order: its least (group, rank, law) found by one window
-- pass (`m` over `w`, zero self-joins); and its verdict on that law (`j`, over every row of the document it names, at
-- any rank, as the per-call error names every one): refused when every row of it is certain, its DETAIL that law's
-- keys, or none for a law PostgreSQL raises without one (`silent`), kept where `keep` holds.
firstLaws : SqlIdent -> List Nat -> (SqlExpr 0 NotNull -> SqlExpr 0 NotNull) -> List (Cte 0)
firstLaws src silent keep =
  let w = col aliasW
      firstLawOrd = MkOrderItem (w groupLabel) SortAsc ::: [MkOrderItem (w rankLabel) SortAsc, MkOrderItem (w lawLabel) SortAsc]
      withFirst = selectOver
                    (SelectExpr (w docLabel) (Labelled docLabel)
                     ::: [ SelectExpr (w lawLabel) (Labelled lawLabel)
                         , SelectExpr (w keyLabel) (Labelled keyLabel)
                         , SelectExpr (w certainLabel) (Labelled certainLabel)
                         , SelectExpr (ERunning (RunFirst (w lawLabel)) [w docLabel] firstLawOrd) (Labelled paramLabel) ])
                    [FromCte aliasW aliasW] NoWhere [] NoHaving
      detail = case silent of
        [] => keysDetail
        (s :: ss) => ECase ((EInList (w lawLabel) (map int4 (s ::: ss)), noDetail) ::: []) keysDetail
      verdict = selectOver (verdictItems detail) [FromCte aliasM aliasW] (whereHolds (eq (w lawLabel) (w paramLabel)))
                  [w docLabel, w lawLabel] (HavingExpr (keep (aggOf AggBoolAnd (w certainLabel)))) in
  [ MkCte aliasW [] CteDefault (BodySelect (byKey src))
  , MkCte aliasM [] CteDefault (BodySelect withFirst)
  , MkCte aliasJ [] CteDefault (BodySelect verdict) ]

||| A group of laws met row by row (an insert's UNIQUE and partial keys, met as it inserts each row; its foreign keys,
||| whose triggers fire row by row in its order, each row's in the keys' order): its group, and its insert, whose staged rows
||| its rows' ranks order (each row ranked in the insert's primary-key order, the per-call insert's).
record RowGroup (0 r : Roster) where
  constructor MkRowGroup
  grp : Nat
  ins : Ins r

-- Each group of laws met row by row, once, in law order.
rowGroups : List (Nat, Nat, Law r) -> List (RowGroup r)
rowGroups [] = []
rowGroups ((_, g, MkLaw _ _ _ (Included _ (FromWriter hw w _ _ :: _) _ _ _ _ (AtInsertOf _))) :: ls) =
  let rest = rowGroups ls in if any (\x => x.grp == g) rest then rest else MkRowGroup g (hw ** w) :: rest
rowGroups (_ :: ls) = rowGroups ls

-- The ranks of a row group's staged rows (`r_i`): each row's document, ordinal, and its rank among its document's rows
-- in its insert's primary-key order, gated on `u` holding at least one row in group `g` (an uncorrelated InitPlan so a
-- clean pass scans zero rows of the stage).
rankedOf : Stages r -> (Nat, RowGroup r) -> Outcome (Cte 0)
rankedOf sts (i, g) =
  andThen (stagedRows sts aliasX g.ins) $ \x =>
  let needed = ExistsIn (oneWhere [FromCte aliasU aliasU] [Holds (eq (col aliasU groupLabel) (int4 g.grp))]) in
  mapOutcome (\(MkNonEmpty k ks) =>
      MkCte (rankAlias i) [] CteDefault (BodySelect (selectOver
        (SelectExpr (col aliasX sts.document) (Labelled docLabel)
         ::: [ SelectExpr (col aliasX sts.ordinal) (Labelled ordinalLabel)
             , SelectExpr (ERunning RunCount [col aliasX sts.document] (map (\e => MkOrderItem e SortAsc) (k ::: ks))) (Labelled rankLabel) ])
        [x.from] (WhereExpr (Holds (notE (col aliasX sts.settled)) ::: (x.keeps ++ [needed]))) [] NoHaving)))
    (rowAt sts x.stage aliasX g.ins Stored (insKey g.ins))

-- The law rows (`v`): the gathered rows, each row of a row group ranked by its insert's primary key via a window
-- partition over (doc, ordinal) (zero unindexed CTE joins), every other one as gathered.
lawRowsOf : List (Nat, RowGroup r) -> SelectStmt 0
lawRowsOf groups =
  let u = col aliasU
      as = \c, rank => SelectExpr (c docLabel) (Labelled docLabel)
                         ::: [ SelectExpr (c groupLabel) (Labelled groupLabel), SelectExpr rank (Labelled rankLabel), SelectExpr (c lawLabel) (Labelled lawLabel)
                             , SelectExpr (c keyLabel) (Labelled keyLabel), SelectExpr (c certainLabel) (Labelled certainLabel) ]
      plain = MkSelectCore SelectAll (as u (u rankLabel)) [FromCte aliasU aliasU]
                (case groups of
                   [] => NoWhere
                   (g :: gs) => whereHolds (notE (EInList (u groupLabel) (map (\(_, x) => int4 x.grp) (g ::: gs)))))
                [] NoHaving
      ranked = \(i, g) =>
        let r = col (rankAlias i)
            s = winSubAlias 0
            w = winSubAlias 1
            tagCol = fcol 0
            pkRankCol = fcol 1
            rankArm = MkSelectCore SelectAll
                        (selectAs (int4 0) tagCol
                         ::: [ selectAs (r docLabel) docLabel, selectAs (int4 0) groupLabel
                             , selectAs (r ordinalLabel) ordinalLabel, selectAs (r rankLabel) rankLabel
                             , selectAs (int4 0) lawLabel, selectAs (ECast (ELit (LitText (pgText ""))) (TyBuiltin TText)) keyLabel
                             , selectAs (ELit (LitBool False)) certainLabel ])
                        [FromCte (rankAlias i) (rankAlias i)] NoWhere [] NoHaving
            rowArm = MkSelectCore SelectAll
                       (selectAs (int4 1) tagCol
                        ::: [ selectAs (u docLabel) docLabel, selectAs (u groupLabel) groupLabel
                            , selectAs (u rankLabel) ordinalLabel, selectAs unranked rankLabel
                            , selectAs (u lawLabel) lawLabel, selectAs (u keyLabel) keyLabel
                            , selectAs (u certainLabel) certainLabel ])
                       [FromCte aliasU aliasU] (whereHolds (eq (u groupLabel) (int4 g.grp))) [] NoHaving
            winInner = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                         (selectAs (col s tagCol) tagCol
                          ::: [ selectAs (col s docLabel) docLabel, selectAs (col s groupLabel) groupLabel
                              , selectAs (col s lawLabel) lawLabel, selectAs (col s keyLabel) keyLabel
                              , selectAs (col s certainLabel) certainLabel
                              , selectAs (EWindow (PartMax (ECase ((eq (col s tagCol) (int4 0), col s rankLabel) ::: []) unranked))
                                            [col s docLabel, col s ordinalLabel]) pkRankCol ])
                         [FromSubquery NonLateral (unionSelect (rankArm ::: [rowArm])) s] NoWhere [] NoHaving)) [] NoLimit NoOffset in
        MkSelectCore SelectAll (as (col w) (col w pkRankCol)) [FromSubquery NonLateral winInner w]
          (whereHolds (eq (col w tagCol) (int4 1))) [] NoHaving in
  MkSelectStmt [] (case map ranked groups of { [] => BodySingle plain; (c :: cs) => BodyUnion UnionAll plain (c ::: cs) }) [] NoLimit NoOffset

-- The WITH entries reading the gathered rows: `u`, each row group's ranks, and the law rows `v`.
gatheredCtes : Stages r -> PassVars -> List (Nat, RowGroup r) -> Outcome (List (Cte 0))
gatheredCtes sts vars groups =
  let u = MkCte aliasU [] CteDefault (BodySelect (selectOver (SelectStar ::: []) [gatheredRows vars] NoWhere [] NoHaving)) in
  mapOutcome (\rs => u :: rs ++ [MkCte aliasV [] CteDefault (BodySelect (lawRowsOf groups))]) (gatherAll (rankedOf sts) groups)

-- A stage's settle, the i-th WITH entry of its own: its unsettled rows of this transaction whose document no law row
-- names, identified by a window partition over document and updated via a single SAOP B-tree scan on (__xact, __o)
-- (zero joins in the UPDATE plan, so O(s^2) nested loops are unrepresentable).
settleOf : Stages r -> (Nat, Stage r) -> Cte 0
settleOf sts (i, st) =
  let s = winSubAlias 0
      w = winSubAlias 1
      tagCol = fcol 0
      ordCol = fcol 1
      hasCol = fcol 2
      failArm = MkSelectCore SelectAll
                  (selectAs (int4 0) tagCol ::: [selectAs (col aliasV docLabel) docLabel, selectAs unranked ordCol])
                  [FromCte aliasV aliasV] NoWhere [] NoHaving
      stageArm = MkSelectCore SelectAll
                   (selectAs (int4 1) tagCol ::: [selectAs (col aliasY sts.document) docLabel, selectAs (col aliasY sts.ordinal) ordCol])
                   [FromTable st.table aliasY]
                   (WhereExpr (Holds (thisXact aliasY) ::: [Holds (notE (col aliasY sts.settled))])) [] NoHaving
      winInner = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                   (selectAs (col s tagCol) tagCol
                    ::: [ selectAs (col s ordCol) ordCol
                        , selectAs (EWindow (PartMax (ECase ((eq (col s tagCol) (int4 0), int4 1) ::: []) (int4 0))) [col s docLabel]) hasCol ])
                   [FromSubquery NonLateral (unionSelect (failArm ::: [stageArm])) s] NoWhere [] NoHaving)) [] NoLimit NoOffset
      ords = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
               (selectAs (col w ordCol) ordCol ::: [])
               [FromSubquery NonLateral winInner w]
               (WhereExpr (Holds (eq (col w tagCol) (int4 1)) ::: [Holds (eq (col w hasCol) (int4 0))])) [] NoHaving)) [] NoLimit NoOffset in
  MkCte (settleAlias i) [] CteDefault (BodyUpdate (MkUpdateStmt [] st.table aliasX (MkSetAssign sts.settled (ELit (LitBool True)) ::: []) []
    (DmlWhereExpr (Holds (thisXact aliasX) ::: [Holds (EEqAny (col aliasX sts.ordinal) (EArraySubquery ords))]))
    NoReturning))

-- The judge: every first broken law refused at, or a key's, kept; every document no law row names settled.
judgeOf : Stages r -> PassVars -> List Nat -> List Nat -> List (Nat, RowGroup r) -> List1 (Stage r) -> Outcome (SelectStmt 0)
judgeOf sts vars silent keyLaws groups stages =
  let refusedOrKeyed = \refused => case keyLaws of
        [] => refused
        (k :: ks) => EBinOp OpOr refused (EInList (col aliasW lawLabel) (map int4 (k ::: ks))) in
  mapOutcome (\gathered => MkSelectStmt
    (gathered ++ firstLaws aliasV silent refusedOrKeyed ++ map (settleOf sts) (numberedFrom 0 (forget stages)))
    (BodySingle (MkSelectCore SelectAll (appendl refusedArrays [verdictArray False docLabel, verdictArray False lawLabel]) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset)
    (gatheredCtes sts vars groups)

-- The key step's judge: the key laws' rows of the documents awaiting a key, at the law each awaits, refused where
-- all certain (filtered by a window partition over (doc, law), zero unindexed CTE joins).
keyJudgeOf : Stages r -> PassVars -> List Nat -> List (Nat, RowGroup r) -> Outcome (SelectStmt 0)
keyJudgeOf sts vars silent groups =
  let v = col aliasV
      k = col aliasK
      s = winSubAlias 0
      w = winSubAlias 1
      tagCol = fcol 0
      hasCol = fcol 1
      awaiting = MkCte aliasK [] CteDefault (BodySelect (selectOver (SelectStar ::: [])
                   [FromUnnest (EVar vars.keyedDocs ::: [EVar vars.keyedLaws]) aliasK (FnCols [docLabel, lawLabel])] NoWhere [] NoHaving))
      kArm = MkSelectCore SelectAll
               (selectAs (int4 0) tagCol
                ::: [ selectAs (k docLabel) docLabel, selectAs (int4 0) groupLabel, selectAs unranked rankLabel
                    , selectAs (k lawLabel) lawLabel, selectAs (ECast (ELit (LitText (pgText ""))) (TyBuiltin TText)) keyLabel
                    , selectAs (ELit (LitBool False)) certainLabel ])
               [FromCte aliasK aliasK] NoWhere [] NoHaving
      vArm = MkSelectCore SelectAll
               (selectAs (int4 1) tagCol
                ::: [ selectAs (v docLabel) docLabel, selectAs (v groupLabel) groupLabel, selectAs (v rankLabel) rankLabel
                    , selectAs (v lawLabel) lawLabel, selectAs (v keyLabel) keyLabel, selectAs (v certainLabel) certainLabel ])
               [FromCte aliasV aliasV] NoWhere [] NoHaving
      winInner = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                   (selectAs (col s tagCol) tagCol
                    ::: [ selectAs (col s docLabel) docLabel, selectAs (col s groupLabel) groupLabel, selectAs (col s rankLabel) rankLabel
                        , selectAs (col s lawLabel) lawLabel, selectAs (col s keyLabel) keyLabel, selectAs (col s certainLabel) certainLabel
                        , selectAs (EWindow (PartMax (ECase ((eq (col s tagCol) (int4 0), int4 1) ::: []) (int4 0))) [col s docLabel, col s lawLabel]) hasCol ])
                   [FromSubquery NonLateral (unionSelect (kArm ::: [vArm])) s] NoWhere [] NoHaving)) [] NoLimit NoOffset
      kept = MkCte aliasT [] CteDefault (BodySelect (selectOver
               (SelectExpr (col w docLabel) (Labelled docLabel) ::: map (\l => SelectExpr (col w l) (Labelled l)) [groupLabel, rankLabel, lawLabel, keyLabel, certainLabel])
               [FromSubquery NonLateral winInner w]
               (WhereExpr (Holds (eq (col w tagCol) (int4 1)) ::: [Holds (eq (col w hasCol) (int4 1))])) [] NoHaving)) in
  mapOutcome (\gathered => MkSelectStmt (awaiting :: gathered ++ kept :: firstLaws aliasT silent id)
    (BodySingle (MkSelectCore SelectAll refusedArrays [] NoWhere [] NoHaving))
    [] NoLimit NoOffset)
    (gatheredCtes sts vars groups)

-- Drops every refused document's rows from a stage, identified by a window partition over document (gated on
-- cardinality(refusedDocs) > 0 so a clean pass scans zero rows) and deleted via a single SAOP B-tree scan on
-- (__xact, __o) (zero joins in the DELETE plan, so O(s^2) nested loops are unrepresentable).
dropOf : Stages r -> PassVars -> Stage r -> DeleteStmt 0
dropOf sts vars st =
  let s = winSubAlias 0
      w = winSubAlias 1
      tagCol = fcol 0
      ordCol = fcol 1
      hasCol = fcol 2
      refArm = MkSelectCore SelectAll
                 (selectAs (int4 0) tagCol ::: [selectAs (col aliasD docLabel) docLabel, selectAs unranked ordCol])
                 [FromUnnest (EVar vars.refusedDocs ::: []) aliasD (FnCols [docLabel])] NoWhere [] NoHaving
      stageArm = MkSelectCore SelectAll
                   (selectAs (int4 1) tagCol ::: [selectAs (col aliasY sts.document) docLabel, selectAs (col aliasY sts.ordinal) ordCol])
                   [FromTable st.table aliasY]
                   (WhereExpr (Holds (thisXact aliasY) ::: [Holds (EBinOp OpGt (EFnCall (Catalog FnCardinality) [EVar vars.refusedDocs]) (ELit (LitInt 0)))])) [] NoHaving
      winInner = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                   (selectAs (col s tagCol) tagCol
                    ::: [ selectAs (col s ordCol) ordCol
                        , selectAs (EWindow (PartMax (ECase ((eq (col s tagCol) (int4 0), int4 1) ::: []) (int4 0))) [col s docLabel]) hasCol ])
                   [FromSubquery NonLateral (unionSelect (refArm ::: [stageArm])) s] NoWhere [] NoHaving)) [] NoLimit NoOffset
      ords = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
               (selectAs (col w ordCol) ordCol ::: [])
               [FromSubquery NonLateral winInner w]
               (WhereExpr (Holds (eq (col w tagCol) (int4 1)) ::: [Holds (eq (col w hasCol) (int4 1))])) [] NoHaving)) [] NoLimit NoOffset in
  MkDeleteStmt [] st.table aliasX []
    (DmlWhereExpr (Holds (thisXact aliasX) ::: [Holds (EEqAny (col aliasX sts.ordinal) (EArraySubquery ords))]))
    NoRowsReturned

unsettledOf : Stages r -> List1 (Stage r) -> SelectStmt 0
unsettledOf sts (s ::: ss) =
  MkSelectStmt [] (case map unsettledIn ss of { [] => BodySingle (unsettledIn s); (c :: cs) => BodyUnion UnionAll (unsettledIn s) (c ::: cs) })
    [] (LimitExpr (ELit (LitInt 1))) NoOffset
  where
    unsettledIn : Stage r -> SelectCore 0
    unsettledIn st = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [FromTable st.table aliasX]
                       (WhereExpr (Holds (thisXact aliasX) ::: [Holds (notE (col aliasX sts.settled))])) [] NoHaving

||| A load's law statements before the plan seeks their tables (loadLawCores): each core of each law, in law order,
||| beside whether its law is a key law (the key step runs it again), and the program's declaration and node (what its
||| demands are asked by).
public export
record LawCores (cs : CheckedSchema) where
  constructor MkLawCores
  origin : DeclPath
  at : JsonPath
  cores : List (Bool, Core cs)

-- The cores alone.
public export
coresOnly : List (Bool, Core cs) -> List (Core cs)
coresOnly [] = []
coresOnly ((_, c) :: rest) = c :: coresOnly rest

||| The demands of a load's law statements, in their order: the index plan the planner plans covers each (Seeks).
public export
lawDemands : LawCores cs -> List (SeekDemand cs)
lawDemands lc = coresDemands lc.origin lc.at (coresOnly lc.cores)

joinTables : {cs : CheckedSchema} -> JoinNeed cs -> List QualName
joinTables (JoinTableNeed rg _ _ _ _) = [declName (envOf cs) rg]
joinTables (JoinStageNeed _ _ _ _) = []

needTables : {cs : CheckedSchema} -> List (Need cs) -> List QualName
needTables [] = []
needTables (TableNeed _ rg _ _ _ _ :: ns) = declName (envOf cs) rg :: needTables ns
needTables (GistTableNeed _ rg _ _ _ _ :: ns) = declName (envOf cs) rg :: needTables ns
needTables (ImportNeed _ _ _ _ _ _ _ _ :: ns) = needTables ns
needTables (StageNeed _ _ _ _ below :: ns) = needTables below ++ needTables ns
needTables (GroupNeed _ lead partners _ _ below :: ns) =
  joinTables lead ++ concatMap joinTables partners ++ needTables below ++ needTables ns

cteTables : {cs : CheckedSchema} -> CteNeed cs -> List QualName
cteTables (StageArmNeed _ _ _ _ _ ns) = needTables ns
cteTables (CteProbeNeed _ _ _ _ _ ns) = needTables ns
cteTables (CteJoinNeed _ _ _ _ js _ ns) = concatMap joinTables js ++ needTables ns
cteTables (PlainCteNeed _ _) = []
cteTables (RecursiveCteNeed _ _ _ _) = []

coreTables : {cs : CheckedSchema} -> Core cs -> List QualName
coreTables (DirectCore _ _ _ _ _ _ _ js ns) = concatMap joinTables js ++ needTables ns
coreTables (WindowCore _ _ cs' _ _ _ _ _ _ ns) = concatMap cteTables cs' ++ needTables ns

||| Every base table any law statement of `lc` reads directly in its joins, CTEs or probes (distinct).
export
coresTables : {cs : CheckedSchema} -> LawCores cs -> List QualName
coresTables lc = nub (concatMap coreTables (coresOnly lc.cores))

needImportTables : List (Need cs) -> List (QualName, QualIdent)
needImportTables [] = []
needImportTables (ImportNeed _ q v _ _ _ _ _ :: ns) = (q, v) :: needImportTables ns
needImportTables (StageNeed _ _ _ _ below :: ns) = needImportTables below ++ needImportTables ns
needImportTables (GroupNeed _ _ _ _ _ below :: ns) = needImportTables below ++ needImportTables ns
needImportTables (_ :: ns) = needImportTables ns

cteImportTables : CteNeed cs -> List (QualName, QualIdent)
cteImportTables (StageArmNeed _ _ _ _ _ ns) = needImportTables ns
cteImportTables (CteProbeNeed _ _ _ _ _ ns) = needImportTables ns
cteImportTables (CteJoinNeed _ _ _ _ _ _ ns) = needImportTables ns
cteImportTables (PlainCteNeed _ _) = []
cteImportTables (RecursiveCteNeed _ _ _ _) = []

coreImportTables : Core cs -> List (QualName, QualIdent)
coreImportTables (DirectCore _ _ _ _ _ _ _ _ ns) = needImportTables ns
coreImportTables (WindowCore _ _ cs' _ _ _ _ _ _ ns) = concatMap cteImportTables cs' ++ needImportTables ns

||| Every imported relation's law barrier view read by any law statement of `lc` (distinct).
export
coresImportTables : LawCores cs -> List (QualName, QualIdent)
coresImportTables lc = nub (concatMap coreImportTables (coresOnly lc.cores))

-- Each core with its joins' and probes' seeks, in order.
bindCores : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> CatalogRender (rosterOf (envOf cs)) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
         -> (cores : List (Bool, Core cs)) -> Seeks ip (coresDemands o at (coresOnly cores)) -> Outcome (List (Bool, BoundCore ip))
bindCores _ _ _ _ [] _ = Done []
bindCores cat names o at ((k, c) :: rest) sks =
  let (mine, others) = splitSeeks {xs = coreDemands o at c} sks in
  andThen (bindOneCore cat names o at c mine) $ \bc =>
  mapOutcome ((k, bc) ::) (bindCores cat names o at rest others)

-- A law statement printed with its plan's advice: its rows appended to the pass's six row arrays.
printCore : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> Stages (rosterOf (envOf cs)) -> PassVars -> BoundCore ip -> PrintedSelect 0
printCore sts vars (BoundDirect grp rank law cert key st keeps joins probes) =
  let items = appended vars.rowDocs (col aliasX sts.document) TInt4
              ::: [ appended vars.rowGroups (int4 grp) TInt4, appended vars.rowRanks rank TInt8, appended vars.rowLaws (int4 law) TInt4
                  , appended vars.rowKeys key TText, appended vars.rowCertain (ELit (LitBool cert)) TBool ] in
  projectLawCoreJoined items st.table st.keyIndex aliasX (notE (col aliasX sts.settled) :: keeps) joins probes
  where
    appended : SqlIdent -> SqlExpr 0 NotNull -> BuiltinType -> SelectItem 0
    appended var e t = SelectExpr (EBinOp OpConcat (EVar var) (ECoalesce (EAggNullable (AggUnary AggArray AggAll e [])) (ELit (LitEmptyArray (TyBuiltin t))))) DerivedLabel
printCore _ vars (BoundWindow grp law ctes src doc rank key cert keeps probes) =
  let items = appended vars.rowDocs doc TInt4
              ::: [ appended vars.rowGroups (int4 grp) TInt4, appended vars.rowRanks rank TInt8, appended vars.rowLaws (int4 law) TInt4
                  , appended vars.rowKeys key TText, appended vars.rowCertain cert TBool ] in
  projectLawWindow ctes items src aliasX keeps probes
  where
    appended : SqlIdent -> SqlExpr 0 NotNull -> BuiltinType -> SelectItem 0
    appended var e t = SelectExpr (EBinOp OpConcat (EVar var) (ECoalesce (EAggNullable (AggUnary AggArray AggAll e [])) (ELit (LitEmptyArray (TyBuiltin t))))) DerivedLabel
-- The domain prepass

||| One domain check of one staged value, as the per-call write's coercion of its parameter raises it (23514 under the
||| check's name, no DETAIL): the parameter it is a check of (`param`, its place among the load's domain-typed
||| attributes in parameter order), its relation input's stage and the check's holding over the staged base columns.
record DomainLaw (0 r : Roster) where
  constructor MkDomainLaw
  witness : Witness
  param : Nat
  stage : Stage r
  holds : SqlExpr 0 NotNull

-- A domain's checks in the order PostgreSQL runs them (typcache's load_domaintype_info): its base domain's first, then
-- its own sorted by name. A refinement over a refinement is not built (Ddl.Objects refuses it), so the chain is short;
-- `fuel`, the domains' count, bounds it all the same.
domainChecks : List DomainObj -> Nat -> QualIdent -> List (QualIdent, NamedCheck)
domainChecks _ Z _ = []
domainChecks doms (S fuel) q = case findFirst (\d => d.name == q) doms of
  Missing => []
  Found d => (case d.base of { TyNamed b => domainChecks doms fuel b; _ => [] })
             ++ map (\c => (d.name, c)) (sortBy (\a, b => compare (identText a.name) (identText b.name)) d.checks)

-- Each domain-typed attribute's checks (under the judged row's alias), one list a parameter, in heading order; a
-- built-in attribute is no parameter a coercion checks.
stageParams : List DomainObj -> Stage r -> List (List (Witness, SqlExpr 0 NotNull))
stageParams doms st = concatMap one (st.attrs aliasX)
  where
    one : StagedAttr -> List (List (Witness, SqlExpr 0 NotNull))
    one (StagedBuiltin _) = []
    one (StagedDomain cell q) = [map (\(dom, c) => (MkWitness SqlCheckViolation (DomainTarget dom c.name), checkExpr cell c.pred)) (domainChecks doms (length doms) q)]
    one (StagedSum _ checks) = [map (\(dom, n, h) => (MkWitness SqlCheckViolation (DomainTarget dom n), h)) checks]

-- Every domain law, its parameter numbered per stage (one ROW-ABI composite-array parameter per relation input,
-- validated row by row in ordinal order, then attribute/check order within each row), law k its place in the list.
domainLawsOf : List DomainObj -> List (Stage r) -> List (DomainLaw r)
domainLawsOf doms stages =
  concatMap (\(p, st) => map (\(w, h) => MkDomainLaw w p st h) (concat (stageParams doms st)))
    (numberedFrom 0 stages)

-- The prepass: every staged row's failing domain checks (law k its place), and each document's first refusal as the
-- per-call coercion meets it, element-major: its first parameter with a failing element, that parameter's first
-- failing element (its ordinal), that element's first failing check — picked by one window sort (zero self-joins);
-- the refused documents' three arrays (DETAIL empty).
prepassOf : Stages r -> List (Nat, DomainLaw r) -> SelectStmt 0
prepassOf sts laws =
  let v = col aliasV
      m = col aliasM
      rnOrd = MkOrderItem (v paramLabel) SortAsc ::: [MkOrderItem (v sts.ordinal) SortAsc, MkOrderItem (v lawLabel) SortAsc]
      ranked = selectOver
                 (SelectExpr (v docLabel) (Labelled docLabel)
                  ::: [ SelectExpr (v lawLabel) (Labelled lawLabel)
                      , SelectExpr (ERunning RunCount [v docLabel] rnOrd) (Labelled rankLabel) ])
                 [FromCte aliasV aliasV] NoWhere [] NoHaving
      firstCheck = selectOver
                     (SelectExpr (m docLabel) (Labelled docLabel)
                      ::: [ SelectExpr (m lawLabel) (Labelled lawLabel)
                          , SelectExpr (ELit (LitBool True)) (Labelled refusedLabel)
                          , SelectExpr noDetail (Labelled detailLabel) ])
                     [FromCte aliasM aliasM] (whereHolds (eq (m rankLabel) (ELit (LitInt 1)))) [] NoHaving in
  MkSelectStmt
    [ MkCte aliasV [] CteDefault (BodySelect (MkSelectStmt [] (body (map core laws)) [] NoLimit NoOffset))
    , MkCte aliasM [] CteDefault (BodySelect ranked)
    , MkCte aliasJ [] CteDefault (BodySelect firstCheck) ]
    (BodySingle (MkSelectCore SelectAll refusedArrays [] NoWhere [] NoHaving))
    [] NoLimit NoOffset
  where
    items : SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> List1 (SelectItem 0)
    items d p o l = SelectExpr d (Labelled docLabel) ::: [SelectExpr p (Labelled paramLabel), SelectExpr o (Labelled sts.ordinal), SelectExpr l (Labelled lawLabel)]
    core : (Nat, DomainLaw r) -> SelectCore 0
    core (k, l) =
      MkSelectCore SelectAll (items (col aliasX sts.document) (int4 l.param) (col aliasX sts.ordinal) (int4 k))
        [FromTable l.stage.table aliasX]
        (WhereExpr (Holds (thisXact aliasX) ::: [Holds (notE (col aliasX sts.settled)), Holds (notE l.holds)]))
        [] NoHaving
    none : SelectCore 0
    none = MkSelectCore SelectAll (items (int4 0) (int4 0) (ECast (ELit (LitInt 0)) (TyBuiltin TInt8)) (int4 0)) [] (whereHolds (ELit (LitBool False))) [] NoHaving
    body : List (SelectCore 0) -> SelectBody 0
    body [] = BodySingle none
    body [c] = BodySingle c
    body (c :: d :: ds) = BodyUnion UnionAll c (d ::: ds)

-- A load's stages, in its inputs' parameter order.
stagesOf : Stages r -> LoadProgram r -> Outcome (List1 (Stage r))
stagesOf sts prog = mapOutcome (\(s, ss) => s ::: ss) (both (sts.stageOf (head prog.inputs)) (gatherAll sts.stageOf (tail prog.inputs)))

-- The program's laws, numbered after its domain checks (each with its place and its group's).
numberedLaws : List DomainObj -> List1 (Stage r) -> LoadProgram r -> List (Nat, Nat, Law r)
numberedLaws doms stages prog = grouped (length (domainLawsOf doms (forget stages))) prog.laws

||| A load's law statements before the plan seeks their tables: each law's cores (lawCores), in law order, their laws
||| numbered after the load's domain checks. Their demands (lawDemands) are the load program's, beside the per-call
||| writes', in the index plan the planner plans.
export
loadLawCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> List DomainObj -> LoadProgram (rosterOf (envOf cs)) -> Outcome (LawCores cs)
loadLawCores cs sts doms prog =
  andThen (stagesOf sts prog) $ \stages =>
  mapOutcome (\css => MkLawCores prog.origin prog.at (concat css))
    (gatherAll (\(k, g, l) => mapOutcome (map (\c => (isKey l, c))) (lawCores cs sts prog.at k g l)) (numberedLaws doms stages prog))

||| A load's pass over its stages, from its program (programLaws), its law statements (loadLawCores) and the seeks the
||| planner planned for their demands (lawDemands, in the installation's index plan `ip`, its indexes named by
||| `names`), and the installation's domains (Ddl.Objects' SchemaObjects' `domains`): its laws numbered domain checks
||| first (in its inputs' parameter order), then the program's, so a refused document's law indexes `witnesses`.
export
loadPass : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> Stages (rosterOf (envOf cs)) -> List DomainObj -> PassVars -> IndexNames ip.indexes
        -> LoadProgram (rosterOf (envOf cs)) -> (lc : LawCores cs) -> Seeks ip (lawDemands lc) -> Outcome (LoadPass ip)
loadPass sts doms vars names prog lc seeks =
  andThen (stagesOf sts prog) $ \stages =>
  let domainLaws = domainLawsOf doms (forget stages)
      numbered = numberedLaws doms stages prog
      keyLaws = map fst (filter (\(_, _, l) => isKey l) numbered)
      silent = map fst (filter (\(_, _, l) => not l.detailed) numbered)
      groups = numberedFrom 0 (rowGroups numbered) in
  andThen (bindCores sts.catalogue names lc.origin lc.at lc.cores seeks) $ \bound =>
  let printed = map (\(k, bc) => (k, printCore sts vars bc)) bound in
  andThen (judgeOf sts vars silent keyLaws groups stages) $ \judge =>
  andThen (keyJudgeOf sts vars silent groups) $ \keyJudge =>
  Done (MkLoadPass (map (.witness) domainLaws ++ map (.witness) prog.laws) (prepassOf sts (numberedFrom 0 domainLaws))
          (map snd printed) judge (map snd (filter fst printed)) keyJudge (map (dropOf sts vars) stages) (unsettledOf sts stages))
