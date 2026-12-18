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
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql
import Grizzle.Logical.Write
import Grizzle.Logical.Tuple
import Grizzle.Logical.Build
import Grizzle.Logical.SetWiseCheck
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Keys
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Analysis.Catalogue
import Grizzle.Plan.Catalogue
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
  stageOf : String -> Outcome (Stage r)
  params : ParamsStage r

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

insRows : Ins r -> String
insRows (_ ** w) = w.rows

insKey : Ins r -> NonEmpty Nat
insKey (_ ** w) = w.key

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

public export
data LawShape : (0 r : Roster) -> Type where
  RowRule : (h : Heading r) -> (ins : LoadInsert {r} h) -> (fails : Expr {r} [h] TyBool) -> LawShape r
  Included : (ch : Heading r) -> (children : List (Source r ch)) -> (childKey : NonEmpty Nat) -> (ph : Heading r)
          -> (parents : List (Source r ph)) -> (pairs : NonEmpty (Nat, Nat)) -> (judged : Judged) -> LawShape r
  Rejected : (dh : Heading r) -> (arrivals : List (Source r dh)) -> (key : NonEmpty Nat) -> (rejects : Expr {r} [dh] TyBool) -> LawShape r
  KeyHeld : (dh : Heading r) -> (rows : List (Source r dh)) -> (key : NonEmpty Nat) -> (others : NonEmpty Nat) -> LawShape r
  KeyReplay : (ins : Ins r) -> (replayed : NonEmpty Nat) -> (table : QualIdent) -> (keyCols : NonEmpty SqlIdent)
           -> (replayedCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r
  UniqueKey : (ins : Ins r) -> (th : Heading r) -> (keep : List (Expr {r} [th] TyBool)) -> (cols : NonEmpty Nat) -> (table : QualIdent)
           -> (uniqueCols : NonEmpty SqlIdent) -> (keyCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r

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
  inputs : List1 String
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

||| An arm's sources: its table's rows, then each insert of the load into its base, the arm read through the insert's
||| stored row.
armSources : CatalogRender r -> List (Ins r) -> LoadArm {r} h -> Outcome (List (Source r h))
armSources cat ins a =
  mapOutcome (\ws => FromTable a.base (cat.catTable a.base) a.baseHeading a.keep a.cols :: ws) (gatherAll onWriter (writersOf a.base ins))
  where
    onWriter : Ins r -> Outcome (Source r h)
    onWriter (hw ** w) = mapOutcome (\sigma => FromWriter hw w (map (substExpr sigma) a.keep) (substProj sigma a.cols)) (throughRow hw w a.baseHeading)

-- A relation's own rows as one arm of itself.
tableArm : QualName -> (h : Heading r) -> LoadArm {r} h
tableArm q h = MkLoadArm q h [] (identityProj {ctx = []} h)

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
                                  (Included w.targetHeading [FromWriter hw w [] w.full] w.key ph parents fk.pairs (AtInsertOf w.change)))
          (armSources cat ins (tableArm fk.parent ph))

    grouped : List (Law R) -> List (Law R)
    grouped [] = []
    grouped (l :: ls) = l :: map (\m => { grouping := WithPrevious } m) ls

    keyLaw : (hw : Heading R) -> (w : LoadInsert {r = R} hw) -> NonEmpty SqlIdent -> SqlIdent -> List (Expr {r = R} [w.targetHeading] TyBool) -> NonEmpty Nat -> Outcome (Law R)
    keyLaw hw w ks n keep cols =
      mapOutcome (\ucols => MkLaw (MkWitness SqlUniqueViolation (ConstraintTarget n)) True OwnGroup
                              (UniqueKey (hw ** w) w.targetHeading keep cols (cat.catTable w.target) ucols ks (writersOf w.target ins)))
        (tableCols cat w.target w.targetHeading cols)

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
        oneIndex : (rg : Decl (envOf cs) KRelation) -> heading (envOf cs) rg = w.targetHeading -> NonEmpty SqlIdent
                -> UniqueIndex cs rg -> Outcome (List (Law R))
        oneIndex rg prf ks ix = case ix.origin of
          UniquePrimary => Done []
          UniqueImplied _ => Done []
          UniqueDeclared _ u =>
            let cols = neMap columnPos u.columns in
            if coversPrimary w.key cols then Done []
            else andThen (uniqueOf cs rg u) (\n => mapOutcome (\l => [l]) (keyLaw hw w ks n [] cols))
          UniqueSelected k =>
            let plainCols : List Nat
                plainCols = concatMap (\kt => case kt of { KeyCol col => [columnPos col]; KeySumField _ _ _ => [] }) (neToList ix.terms) in
            if all (\pk => elem pk plainCols) (neToList w.key) then Done []
            else case allPlainKeyTerms ix.terms of
              Missing => Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented LoadWrite)) [])
              Found cols =>
                let colPos = neMap columnPos cols in
                case ix.rows of
                  UniqueOverEvery =>
                    andThen (declaredKeyIdent cs rg k) (\n => mapOutcome (\l => [l]) (keyLaw hw w ks n [] colPos))
                  UniqueOverSelected t =>
                    andThen (declaredKeyIdent cs rg k) (\n => mapOutcome (\l => [l]) (keyLaw hw w ks n [rewrite sym prf in tupleCheckPred t] colPos))

    atInsert : Ins R -> Outcome (List (Law R))
    atInsert w = case w of
      (h ** i) => mapOutcome (\(rs, fs, us) => rs ++ fs ++ us)
                    (both (gatherAll (rule h i) i.inputChecks) (both (mapOutcome grouped (gatherAll (foreignKey w) i.inclusions)) (uniqueLaws w)))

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
        andThen (sources child) $ \cs' =>
        mapOutcome (\ps => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (Included ch (arrivalsOf cs') key ph ps pairs AtCommit)) (sources parent)
      ProbeRejects ref dh arms key rejects =>
        andThen (constraintRefIdent cs ref) $ \n =>
        mapOutcome (\ss => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (Rejected dh (arrivalsOf ss) key rejects)) (sources arms)
      ProbeKeyHeld ref dh arms key others => case others of
        -- a key that is the whole row: no row agrees on it and differs elsewhere, so nothing to judge, as a probe of no
        -- column finds nothing
        [] => andThen (constraintRefIdent cs ref) (\n => Done (MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (Rejected dh [] key (ELit TyBool (LitBool False)))))
        (o :: os) =>
          andThen (constraintRefIdent cs ref) $ \n =>
          mapOutcome (\ss => MkLaw (MkWitness SqlCheckViolation (ConstraintTarget n)) True OwnGroup (KeyHeld dh ss key (MkNonEmpty o os))) (sources arms)

||| Whether a guard of the program reads the load's parameters alone (OverParameters): its apply function then fills the
||| parameter stage (Lower.LoadStage), which those guards' seeks read.
export
guardsOverParams : LoadProgram r -> Bool
guardsOverParams prog = any (\(_ ** i) => any (\g => case g.scope of { OverParameters => True; OverInputRow => False }) i.guards) (forget prog.inserts)

-- The relations a law reads (its sources' and the insert it judges), and whether it judges rows a load stages (a
-- commit-time probe over relations no insert of the load writes judges none).
lawRelations : Law r -> (Bool, List QualName)
lawRelations (MkLaw _ _ _ shape) = case shape of
  RowRule _ w _ => (True, [w.target])
  Included _ children _ _ parents _ _ => (any isStaged children, map sourceName children ++ map sourceName parents)
  Rejected _ arrivals _ _ => (any isStaged arrivals, map sourceName arrivals)
  KeyHeld _ rows _ _ => (any isStaged rows, map sourceName rows)
  KeyReplay ins _ _ _ _ _ => (True, [insTarget ins])
  UniqueKey ins _ _ _ _ _ _ _ => (True, [insTarget ins])
  where
    sourceName : Source r h -> QualName
    sourceName (FromTable base _ _ _ _) = base
    sourceName (FromWriter _ w _ _) = w.target
    isStaged : Source r h -> Bool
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
  case (inputs w.params, ins, w.readBacks) of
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
    inputs : List (ParamSpec (SetRoster ls)) -> List String
    inputs [] = []
    inputs (RowsParam n _ :: ps) = n :: inputs ps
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
    judged l = case lawRelations l of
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

||| A probe of a law's statement before the plan seeks it: a user table's rows, bound at columns of its relation (the
||| seek its demand asks of the index plan) and filtered by `residual`; or a stage's rows of this transaction filtered
||| by `conj`, holding probes of its own over its rows (never over x's, so its sub-join is built once). Its alias is
||| unique in its statement (`aliasAt` of its path), as pg_plan_advice targets it.
public export
data Need : CheckedSchema -> Type where
  TableNeed : LawAsk -> (rg : Decl (envOf cs) KRelation) -> (table : QualIdent) -> (alias : SqlIdent)
           -> (bound : List (Column cs rg, SqlExpr 0 NotNull)) -> (residual : List (SqlExpr 0 NotNull)) -> Need cs
  StageNeed : LawAsk -> (stage : Stage (rosterOf (envOf cs))) -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull))
           -> (below : List (Need cs)) -> Need cs

||| One statement of a law: its judged staged rows (x, of `stage`, kept by `keeps`), each its `needs` hold of answered as
||| (document, group, rank, law, key, certain): the law's group, the row's rank there (its ordinal, for a law met row by
||| row, which the judge ranks in its statement's order; 0 for every other), the law's place, the key's text and
||| whether the row is certain.
public export
record Core (cs : CheckedSchema) where
  constructor MkCore
  grp : Nat
  rank : SqlExpr 0 NotNull
  law : Nat
  certain : Bool
  key : SqlExpr 0 NotNull
  stage : Stage (rosterOf (envOf cs))
  keeps : List (SqlExpr 0 NotNull)
  needs : List (Need cs)

-- A probe's alias, by its path in its statement (each step's place, 1-based, so no path spells x's l_0).
aliasAt : List Nat -> SqlIdent
aliasAt path = spell (LowerAlias (cast (foldl (\acc, n => acc * 100 + n + 1) (the Nat 0) path)))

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

-- A source's rows at `path` holding `vals` at positions `ps`: a table's whatever the documents, a staged one's among x's
-- (whose document is `dx`).
holdingNeed : (cs : CheckedSchema) -> {0 h : Heading (rosterOf (envOf cs))} -> Stages (rosterOf (envOf cs)) -> List Nat -> LawAsk -> SqlExpr 0 NotNull -> Among -> NonEmpty Nat
           -> NonEmpty (SqlExpr 0 NotNull) -> Source (rosterOf (envOf cs)) h -> Outcome (Need cs)
holdingNeed cs sts path k dx among ps vals src =
  let a = aliasAt path in
  andThen (sourceAt sts a src) $ \s => case s of
    TableAt q t keep _ plain => andThen (plain ps) (\pp => tableNeed cs k q t a pp vals keep)
    StagedAt st keeps cols y =>
      andThen (guardNeeds cs sts path a y) $ \gs =>
      mapOutcome (\yv => StageNeed k st a (keeps ++ eqAll yv vals ++ amongOf sts a dx among) gs) (atEach WholeInstallation cols ps)
  where
    eqAll : NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull)
    eqAll (MkNonEmpty a as) (MkNonEmpty b bs) = eq a b :: zipWith eq as bs

-- A source's rows at `path` holding `ks` at the key with another row at `others` (x's there: `qs`): a table's whatever
-- the documents, a staged one's among x's.
otherNeed : (cs : CheckedSchema) -> {h : Heading (rosterOf (envOf cs))} -> Stages (rosterOf (envOf cs)) -> List Nat -> SqlExpr 0 NotNull -> Among -> NonEmpty Nat -> NonEmpty Nat
         -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> Source (rosterOf (envOf cs)) h -> Outcome (Need cs)
otherNeed cs {h} sts path dx among key others ks qs src =
  let a = aliasAt path in
  andThen (sourceAt sts a src) $ \s => case s of
    TableAt q t keep cols plain =>
      andThen (plain key) $ \pk => andThen (atEach WholeInstallation cols others) $ \tq =>
      tableNeed cs Holding q t a pk ks (keep ++ [rowDiffers cs h others tq qs])
    StagedAt st keeps cols y =>
      andThen (guardNeeds cs sts path a y) $ \gs =>
      andThen (atEach WholeInstallation cols key) $ \yk => mapOutcome (\yq =>
        StageNeed Holding st a (keeps ++ eqAll yk ks ++ [rowDiffers cs h others yq qs] ++ amongOf sts a dx among) gs)
        (atEach WholeInstallation cols others)
  where
    eqAll : NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull)
    eqAll (MkNonEmpty a as) (MkNonEmpty b bs) = eq a b :: zipWith eq as bs

eqs : NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> List (SqlExpr 0 NotNull)
eqs (MkNonEmpty a as) (MkNonEmpty b bs) = eq a b :: zipWith eq as bs

-- An insert's rows at `path` (a writer of x's relation) holding x's key `ks` with another row at `qps` (x's: `qs`),
-- among x's documents.
differingNeed : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> List Nat -> SqlExpr 0 NotNull -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull)
             -> NonEmpty (SqlExpr 0 NotNull) -> Among -> Ins (rosterOf (envOf cs)) -> Outcome (Need cs)
differingNeed cs sts path dx qps ks qs among y =
  let a = aliasAt path
      th = targetHeading cs (insTarget y) in
  andThen (stagedRows sts a y) $ \sy =>
  andThen (guardNeeds cs sts path a y) $ \gs =>
  andThen (rowAt sts sy.stage a y Stored (insKey y)) $ \yk =>
  mapOutcome (\yq => StageNeed Holding sy.stage a (map holdsOf sy.keeps ++ eqs yk ks ++ [rowDiffers cs th qps yq qs] ++ amongOf sts a dx among) gs)
    (rowAt sts sy.stage a y Stored qps)
  where
    holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
    holdsOf (Holds e) = e
    holdsOf _ = ELit (LitBool True)

-- The rows holding the primary key `pk` before a row (its document `doc`), each lacking: the table's, and each
-- writer's staged rows of an earlier document (a settled one alone, when `settledOnly`), so the row is inserted, its
-- key held nowhere before it (certainly, or as far as the settled documents say).
heldNowhereBefore : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> List Nat -> QualName -> QualIdent -> NonEmpty Nat -> List (Ins (rosterOf (envOf cs)))
                 -> SqlExpr 0 NotNull -> NonEmpty (SqlExpr 0 NotNull) -> Bool -> Outcome (List (Need cs))
heldNowhereBefore cs sts path q table keyPos writers doc pk settledOnly =
  andThen (tableNeed cs Lacking q table (aliasAt (path ++ [0])) keyPos pk []) $ \t =>
  mapOutcome (t ::) (gatherAll held (numberedFrom 1 writers))
  where
    held : (Nat, Ins (rosterOf (envOf cs))) -> Outcome (Need cs)
    held (i, z) =
      let a = aliasAt (path ++ [i]) in
      andThen (stagedRows sts a z) $ \sz =>
      andThen (guardNeeds cs sts (path ++ [i]) a z) $ \gs =>
      mapOutcome (\zk => StageNeed Lacking sz.stage a (map holdsOf sz.keeps ++ eqs zk pk ++ [lt (col a sts.document) doc]
                                                         ++ (if settledOnly then [col a sts.settled] else [])) gs)
        (rowAt sts sz.stage a z Stored (insKey z))
      where
        holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
        holdsOf (Holds e) = e
        holdsOf _ = ELit (LitBool True)

-- Where a UNIQUE's other holder stands: a settled earlier document, x's own document before x in key order, or
-- any document up to x.
data UniqueHolder = Settled | Before | UpTo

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

||| A law's statements over the stages, one core per case it is broken in: each judged row violating it under the
||| lower bound, its key and whether it is certain.
lawCores : (cs : CheckedSchema) -> Stages (rosterOf (envOf cs)) -> (law : Nat) -> (grp : Nat) -> Law (rosterOf (envOf cs)) -> Outcome (List (Core cs))
lawCores cs sts law grp (MkLaw _ _ _ shape) = case shape of
  RowRule h w fails => andThen (guardsOf (h ** w)) $ \gs => mapOutcome (map (withNeeds gs)) $
    andThen (xOf sts (h ** w)) $ \(st, keeps) =>
    andThen (rowAt sts st aliasX (h ** w) Given w.key) $ \ks =>
    mapOutcome (\f => [MkCore grp unranked law True (keyText w.key ks) st (keeps ++ [f]) []]) (exprSql (render sts st aliasX) fails)
  -- each arriving child row no parent row holds: certain where no table row and no staged row up to its document
  -- does; lower where none does in the table, a settled document up to its own or its own, but an unsettled earlier
  -- one may
  Included _ children childKey _ parents pairs _ => mapOutcome concat (gatherAll (\c => andThen (child c) (guardedBy c)) children)
  -- each arriving row the constraint rejects: certain
  Rejected dh arrivals key rejects => mapOutcome concat (gatherAll (\c => andThen (rejected dh key rejects c) (guardedBy c)) arrivals)
  -- each arriving row another row of the relation agrees with on the key and differs from elsewhere: certain against a
  -- table's row, a settled earlier document's or its own document's; lower against an unsettled earlier one's
  KeyHeld dh rows key others => mapOutcome concat (gatherAll (\c => andThen (keyHeld dh rows key others c) (guardedBy c)) (arrivalsOf rows))
  KeyReplay ins replayed table kcols qcols writers => andThen (guardsOf ins) $ \gs => mapOutcome (map (withNeeds gs)) $
    andThen (xOf sts ins) $ \(st, keeps) =>
    andThen (rowAt sts st aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (rowAt sts st aliasX ins Stored replayed) $ \qs =>
    let dx = col aliasX sts.document
        q = insTarget ins
        th = targetHeading cs q in
    andThen (tableNeed cs Holding q table (aliasAt [1]) (insKey ins) ks [rowDiffers cs th replayed (neMap (col (aliasAt [1])) qcols) qs]) $ \tDiffers =>
    andThen (tableNeed cs Lacking q table (aliasAt [2]) (insKey ins) ks []) $ \tNone =>
    andThen (gatherAll (\(i, y) => differingNeed cs sts [3, i] dx replayed ks qs OwnDocument y) (numberedFrom 0 writers)) $ \own =>
    andThen (gatherAll (\(i, y) => differingNeed cs sts [4, i] dx replayed ks qs SettledEarlier y) (numberedFrom 0 writers)) $ \settledBefore =>
    andThen (gatherAll (\(i, y) => differingNeed cs sts [5, i] dx replayed ks qs UnsettledEarlier y) (numberedFrom 0 writers)) $ \awaited =>
    Done (MkCore grp unranked law True (keyText (insKey ins) ks) st keeps [tDiffers]
          :: map (\n => MkCore grp unranked law True (keyText (insKey ins) ks) st keeps [tNone, n]) (own ++ settledBefore)
          ++ map (\n => MkCore grp unranked law False (keyText (insKey ins) ks) st keeps [tNone, n]) awaited)
  -- UniqueKey matches Program.idr's UniqueCheck (`ON CONFLICT DO NOTHING` + post-insert probe, 23505 with DETAIL):
  -- every submitted row x kept by the index fails where a stored row, a settled earlier document's inserted row, or
  -- an earlier row of x's own document in PK order (when neither the table nor any settled earlier document already
  -- holds x's unique value) holds x's unique value under another PK.
  UniqueKey ins th keep cols table ucols kcols writers => andThen (guardsOf ins) $ \gs => mapOutcome (map (withNeeds gs)) $
    andThen (xOf sts ins) $ \(st, keeps) =>
    andThen (rowAt sts st aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (rowAt sts st aliasX ins Stored cols) $ \us =>
    andThen (keptOver sts st aliasX ins th keep) $ \xKept =>
    let t = aliasAt [1]
        q = insTarget ins
        dx = col aliasX sts.document
        key = keyText (insKey ins) ks in
    andThen (gatherAll (exprSql (MkSqlRender sts.catalogue (tableRow sts.catalogue th t))) keep) $ \tKept =>
    andThen (tableNeed cs Holding q table t cols us ([ne (rowOf (neMap (col t) kcols)) (rowOf ks)] ++ tKept)) $ \tHolds =>
    andThen (uniqueLackingBefore [2] q th keep cols table writers dx us) $ \uLacking =>
    andThen (gatherAll (\(i, y) => holder q th keep cols table writers us ks Settled [3, i] y) (numberedFrom 0 writers)) $ \settledBefore =>
    andThen (gatherAll (\(i, y) => holder q th keep cols table writers us ks Before [4, i] y) (numberedFrom 0 writers)) $ \ownBefore =>
    andThen (gatherAll (\(i, y) => holder q th keep cols table writers us ks UpTo [5, i] y) (numberedFrom 0 writers)) $ \upTo =>
    let kept = keeps ++ xKept in
    Done (MkCore grp unranked law True key st kept [tHolds]
          :: map (\n => MkCore grp unranked law True key st kept [n]) settledBefore
          ++ map (\n => MkCore grp unranked law True key st kept (uLacking ++ [n])) ownBefore
          ++ map (\n => MkCore grp unranked law False key st kept (uLacking ++ [n])) upTo)
  where
    -- The table and every settled earlier document lack x's unique value `us` (under `keep`), so an earlier row of
    -- x's own document (or an unsettled earlier document) is not blocked from inserting `us`.
    uniqueLackingBefore : List Nat -> QualName -> (th : Heading (rosterOf (envOf cs))) -> List (Expr {r = rosterOf (envOf cs)} [th] TyBool)
                       -> NonEmpty Nat -> QualIdent -> List (Ins (rosterOf (envOf cs))) -> SqlExpr 0 NotNull -> NonEmpty (SqlExpr 0 NotNull) -> Outcome (List (Need cs))
    uniqueLackingBefore path q th keep cols table writers dx us =
      let t0 = aliasAt (path ++ [0]) in
      andThen (gatherAll (exprSql (MkSqlRender sts.catalogue (tableRow sts.catalogue th t0))) keep) $ \t0Kept =>
      andThen (tableNeed cs Lacking q table t0 cols us t0Kept) $ \tNone =>
      mapOutcome (tNone ::) (gatherAll settledHeld (numberedFrom 1 writers))
      where
        settledHeld : (Nat, Ins (rosterOf (envOf cs))) -> Outcome (Need cs)
        settledHeld (i, z) =
          let a = aliasAt (path ++ [i]) in
          andThen (stagedRows sts a z) $ \sz =>
          andThen (guardNeeds cs sts (path ++ [i]) a z) $ \gs =>
          andThen (keptOver sts sz.stage a z th keep) $ \zKept =>
          mapOutcome (\zu => StageNeed Lacking sz.stage a (map holdsOf sz.keeps ++ zKept ++ eqs zu us ++ [lt (col a sts.document) dx, col a sts.settled]) gs)
            (rowAt sts sz.stage a z Stored cols)
          where
            holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
            holdsOf (Holds e) = e
            holdsOf _ = ELit (LitBool True)
    -- the judged row x's guards (guardNeeds), needs of every statement judging it
    guardsOf : Ins (rosterOf (envOf cs)) -> Outcome (List (Need cs))
    guardsOf = guardNeeds cs sts [70] aliasX
    withNeeds : List (Need cs) -> Core cs -> Core cs
    withNeeds gs c = { needs $= (++ gs) } c
    guardedBy : Source (rosterOf (envOf cs)) h -> List (Core cs) -> Outcome (List (Core cs))
    guardedBy (FromWriter hw w _ _) cores = mapOutcome (\gs => map (withNeeds gs) cores) (guardsOf (hw ** w))
    guardedBy (FromTable _ _ _ _ _) cores = Done cores
    child : Source (rosterOf (envOf cs)) ch -> Outcome (List (Core cs))
    child c = case shape of
      Included _ _ childKey _ parents pairs judged =>
        andThen (sourceAt sts aliasX c) $ \s => case s of
          TableAt _ _ _ _ _ => Done []
          StagedAt st keeps cols _ =>
            andThen (atEach WholeInstallation cols childKey) $ \ks =>
            andThen (atEach WholeInstallation cols (neMap fst pairs)) $ \vals =>
            let dx = col aliasX sts.document
                tables = filter (not . isWriter) parents
                writersIn = filter isWriter parents in
            andThen (gatherAll (\(i, p) => holdingNeed cs sts [1, i] Lacking dx UpToOwn (neMap snd pairs) vals p) (numberedFrom 0 tables)) $ \inTables =>
            andThen (gatherAll (\(i, p) => holdingNeed cs sts [2, i] Lacking dx (if ownCounts judged p then UpToOwn else Earlier) (neMap snd pairs) vals p) (numberedFrom 0 writersIn)) $ \none =>
            andThen (gatherAll (\(i, p) => holdingNeed cs sts [3, i] Lacking dx (if ownCounts judged p then SettledOrOwn else SettledEarlier) (neMap snd pairs) vals p) (numberedFrom 0 writersIn)) $ \lowNone =>
            andThen (gatherAll (\(i, p) => holdingNeed cs sts [4, i] Holding dx UnsettledEarlier (neMap snd pairs) vals p) (numberedFrom 0 writersIn)) $ \awaited =>
            let rank = (case judged of { AtInsertOf _ => col aliasX sts.ordinal; AtCommit => unranked }) in
            Done (MkCore grp rank law True (keyText childKey ks) st keeps (inTables ++ none)
                  :: map (\a => MkCore grp rank law False (keyText childKey ks) st keeps (inTables ++ lowNone ++ [a])) awaited)
      _ => Done []
    rejected : (dh : Heading (rosterOf (envOf cs))) -> NonEmpty Nat -> Expr {r = rosterOf (envOf cs)} [dh] TyBool -> Source (rosterOf (envOf cs)) dh -> Outcome (List (Core cs))
    rejected dh key rejects (FromWriter hw w keep cols) =
        andThen (sourceAt sts aliasX (FromWriter hw w keep cols)) $ \s => case s of
          StagedAt st keeps cs' _ =>
            andThen (atEach WholeInstallation cs' key) $ \ks =>
            mapOutcome (\f => [MkCore grp unranked law True (keyText key ks) st (keeps ++ [f]) []])
              (exprSql (render sts st aliasX) (substExpr (SubstRow cols (SubstThin (Drop ThinId))) rejects))
          TableAt _ _ _ _ _ => Done []
    rejected _ _ _ (FromTable _ _ _ _ _) = Done []
    keyHeld : (dh : Heading (rosterOf (envOf cs))) -> List (Source (rosterOf (envOf cs)) dh) -> NonEmpty Nat -> NonEmpty Nat -> Source (rosterOf (envOf cs)) dh -> Outcome (List (Core cs))
    keyHeld dh rows key others c =
      andThen (sourceAt sts aliasX c) $ \s => case s of
        TableAt _ _ _ _ _ => Done []
        StagedAt st keeps cols _ =>
          andThen (atEach WholeInstallation cols key) $ \ks =>
          andThen (atEach WholeInstallation cols others) $ \qs =>
          let dx = col aliasX sts.document in
          andThen (gatherAll (\(i, src) => otherNeed cs {h = dh} sts [1, i] dx OwnDocument key others ks qs src) (numberedFrom 0 (filter (not . isWriter) rows))) $ \inTables =>
          andThen (gatherAll (\(i, src) => otherNeed cs {h = dh} sts [2, i] dx OwnDocument key others ks qs src) (numberedFrom 0 (filter isWriter rows))) $ \own =>
          andThen (gatherAll (\(i, src) => otherNeed cs {h = dh} sts [3, i] dx SettledEarlier key others ks qs src) (numberedFrom 0 (filter isWriter rows))) $ \settledBefore =>
          andThen (gatherAll (\(i, src) => otherNeed cs {h = dh} sts [4, i] dx UnsettledEarlier key others ks qs src) (numberedFrom 0 (filter isWriter rows))) $ \awaited =>
          Done (map (\n => MkCore grp unranked law True (keyText key ks) st keeps [n]) (inTables ++ own ++ settledBefore)
                ++ map (\n => MkCore grp unranked law False (keyText key ks) st keeps [n]) awaited)
    -- writer y's staged rows (at `path`) holding the key's value `us` under another primary key than x's (`ks`), kept
    -- by its condition, inserted, at `at`: a settled earlier document's (certainly inserted), x's own document's before
    -- x in key order (certainly inserted), or any document's up to x (inserted as far as the settled documents say)
    holder : QualName -> (th : Heading (rosterOf (envOf cs))) -> List (Expr {r = rosterOf (envOf cs)} [th] TyBool) -> NonEmpty Nat -> QualIdent
          -> List (Ins (rosterOf (envOf cs))) -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> UniqueHolder -> List Nat
          -> Ins (rosterOf (envOf cs)) -> Outcome (Need cs)
    holder q th keep cols table writers us ks at path y =
      let a = aliasAt path in
      andThen (stagedRows sts a y) $ \sy =>
      andThen (rowAt sts sy.stage a y Stored cols) $ \yu =>
      andThen (rowAt sts sy.stage a y Stored (insKey y)) $ \yk =>
      andThen (keptOver sts sy.stage a y th keep) $ \yKept =>
      let dy = col a sts.document
          dx = col aliasX sts.document
          before = EBinOp OpLt (rowOf yk) (rowOf ks)
          place = case at of
            Settled => [lt dy dx, col a sts.settled]
            Before => [eq dy dx, before]
            UpTo => [EBinOp OpOr (lt dy dx) (EBinOp OpAnd (eq dy dx) before)] in
      andThen (guardNeeds cs sts path a y) $ \gs =>
      mapOutcome (\inserted => StageNeed Holding sy.stage a (map holdsOf sy.keeps ++ yKept ++ eqs yu us ++ [ne (rowOf yk) (rowOf ks)] ++ place) (inserted ++ gs))
        (heldNowhereBefore cs sts (path ++ [9]) q table (insKey y) writers dy yk (case at of { UpTo => True; _ => False }))
      where
        holdsOf : Conjunct 0 -> SqlExpr 0 NotNull
        holdsOf (Holds e) = e
        holdsOf _ = ELit (LitBool True)

------------------------------------------------------------------------------------------------------------------------
-- Seeks: a law statement's table probes as demands of the index plan, and back

-- The fetch a probe's demand asks: an existence test of its rows, reading no column beyond its bound ones.
probeFetch : Fetch
probeFetch = ReadsColumns (MkReadProbe 0 0 BoundAlone []) []

||| Each table probe of `needs` as a demand of the index plan, in the order its statement states them (a stage's probes
||| before the probes after it), asked by the load program at `origin` (its node `at`).
export
needDemands : DeclPath -> JsonPath -> List (Need cs) -> List (SeekDemand cs)
needDemands _ _ [] = []
needDemands o at (TableNeed _ rg _ _ bound _ :: ns) = MkSeekDemand rg (map fst bound) NoRange [] probeFetch o at [] BtreeSeek :: needDemands o at ns
needDemands o at (StageNeed _ _ _ _ below :: ns) = needDemands o at below ++ needDemands o at ns

||| Every table probe of a load's law statements, as the demands of the index plan they ask (its seeks, Seeks, come
||| back in this order).
export
coresDemands : DeclPath -> JsonPath -> List (Core cs) -> List (SeekDemand cs)
coresDemands _ _ [] = []
coresDemands o at (c :: cs) = needDemands o at c.needs ++ coresDemands o at cs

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
bindNeeds cat names o at (StageNeed k st a conj below :: ns) sks =
  let (b, rest) = splitSeeks {xs = needDemands o at below} sks in
  andThen (bindNeeds cat names o at below b) $ \probes =>
  mapOutcome (StageProbe k st.table st.keyIndex a conj probes ::) (bindNeeds cat names o at ns rest)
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

-- A key law: one the key step judges again against the documents just settled (a replay, a UNIQUE).
isKey : Law r -> Bool
isKey (MkLaw _ _ _ (KeyReplay _ _ _ _ _ _)) = True
isKey (MkLaw _ _ _ (UniqueKey _ _ _ _ _ _ _ _)) = True
isKey _ = False

-- Each law with its place k and its group's (the place of the first law of its group).
grouped : Nat -> List (Law r) -> List (Nat, Nat, Law r)
grouped k laws = go k k laws
  where
    go : Nat -> Nat -> List (Law r) -> List (Nat, Nat, Law r)
    go _ _ [] = []
    go n g (l :: ls) = let g' = (case l.grouping of { OwnGroup => n; WithPrevious => g }) in (n, g', l) :: go (S n) g' ls

-- `w` joined to a first-law relation on the document and `cols`.
joinedOn : (SqlIdent -> SqlExpr 0 NotNull) -> (SqlIdent -> SqlExpr 0 NotNull) -> List SqlIdent -> FromItem 0 -> FromItem 0
joinedOn w m cols rhs = FromJoin (InnerJoin (foldl (EBinOp OpAnd) (eq (w docLabel) (m docLabel)) (map (\l => eq (w l) (m l)) cols))) (FromCte aliasW aliasW) rhs

-- Each document's first broken law, in the per-call write's order: its least group, then at that group its least
-- rank (the first row its statement meets), then at that rank its least law (`m1`, `m2`, `m3` over `w`); and its
-- verdict on that law (`j`, over every row of the document it names, at any rank, as the per-call error names every
-- one): refused when every row of it is certain, its DETAIL that law's keys, or none for a law
-- PostgreSQL raises without one (`silent`), kept where `keep` holds.
firstLaws : SqlIdent -> List Nat -> (SqlExpr 0 NotNull -> SqlExpr 0 NotNull) -> List (Cte 0)
firstLaws src silent keep =
  let w = col aliasW
      m1 = col aliasM
      m2 = col aliasM2
      m3 = col aliasM3
      on = joinedOn w
      firstGroup = selectOver (SelectExpr (w docLabel) (Labelled docLabel) ::: [SelectExpr (aggOf AggMin (w groupLabel)) (Labelled groupLabel)])
                     [FromCte aliasW aliasW] NoWhere [w docLabel] NoHaving
      firstRank = selectOver (SelectExpr (w docLabel) (Labelled docLabel) ::: [SelectExpr (w groupLabel) (Labelled groupLabel), SelectExpr (aggOf AggMin (w rankLabel)) (Labelled rankLabel)])
                    [on m1 [groupLabel] (FromCte aliasM aliasM)] NoWhere [w docLabel, w groupLabel] NoHaving
      firstLaw = selectOver (SelectExpr (w docLabel) (Labelled docLabel)
                             ::: [SelectExpr (w groupLabel) (Labelled groupLabel), SelectExpr (w rankLabel) (Labelled rankLabel), SelectExpr (aggOf AggMin (w lawLabel)) (Labelled lawLabel)])
                   [on m2 [groupLabel, rankLabel] (FromCte aliasM2 aliasM2)] NoWhere [w docLabel, w groupLabel, w rankLabel] NoHaving
      detail = case silent of
        [] => keysDetail
        (s :: ss) => ECase ((EInList (w lawLabel) (map int4 (s ::: ss)), noDetail) ::: []) keysDetail
      verdict = selectOver (verdictItems detail) [on m3 [lawLabel] (FromCte aliasM3 aliasM3)] NoWhere [w docLabel, w lawLabel]
                  (HavingExpr (keep (aggOf AggBoolAnd (w certainLabel)))) in
  [ MkCte aliasW [] CteDefault (BodySelect (byKey src))
  , MkCte aliasM [] CteDefault (BodySelect firstGroup)
  , MkCte aliasM2 [] CteDefault (BodySelect firstRank)
  , MkCte aliasM3 [] CteDefault (BodySelect firstLaw)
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
-- in its insert's primary-key order.
rankedOf : Stages r -> (Nat, RowGroup r) -> Outcome (Cte 0)
rankedOf sts (i, g) =
  andThen (stagedRows sts aliasX g.ins) $ \x =>
  mapOutcome (\(MkNonEmpty k ks) =>
      MkCte (rankAlias i) [] CteDefault (BodySelect (selectOver
        (SelectExpr (col aliasX sts.document) (Labelled docLabel)
         ::: [ SelectExpr (col aliasX sts.ordinal) (Labelled ordinalLabel)
             , SelectExpr (ERunning RunCount [col aliasX sts.document] (map (\e => MkOrderItem e SortAsc) (k ::: ks))) (Labelled rankLabel) ])
        [x.from] (WhereExpr (Holds (notE (col aliasX sts.settled)) ::: x.keeps)) [] NoHaving)))
    (rowAt sts x.stage aliasX g.ins Stored (insKey g.ins))

-- The law rows (`v`): the gathered rows, each row of a row group ranked by its insert's primary key (its gathered rank
-- its ordinal), every other one as gathered.
lawRowsOf : List (Nat, RowGroup r) -> SelectStmt 0
lawRowsOf groups =
  let u = col aliasU
      as = \rank => SelectExpr (u docLabel) (Labelled docLabel)
                    ::: [ SelectExpr (u groupLabel) (Labelled groupLabel), SelectExpr rank (Labelled rankLabel), SelectExpr (u lawLabel) (Labelled lawLabel)
                        , SelectExpr (u keyLabel) (Labelled keyLabel), SelectExpr (u certainLabel) (Labelled certainLabel) ]
      plain = MkSelectCore SelectAll (as (u rankLabel)) [FromCte aliasU aliasU]
                (case groups of
                   [] => NoWhere
                   (g :: gs) => whereHolds (notE (EInList (u groupLabel) (map (\(_, x) => int4 x.grp) (g ::: gs)))))
                [] NoHaving
      ranked = \(i, g) => let r = col (rankAlias i) in
        MkSelectCore SelectAll (as (r rankLabel))
          [FromJoin (InnerJoin (EBinOp OpAnd (eq (u docLabel) (r docLabel)) (eq (u rankLabel) (r ordinalLabel)))) (FromCte aliasU aliasU) (FromCte (rankAlias i) (rankAlias i))]
          (whereHolds (eq (u groupLabel) (int4 g.grp))) [] NoHaving in
  MkSelectStmt [] (case map ranked groups of { [] => BodySingle plain; (c :: cs) => BodyUnion UnionAll plain (c ::: cs) }) [] NoLimit NoOffset

-- The WITH entries reading the gathered rows: `u`, each row group's ranks, and the law rows `v`.
gatheredCtes : Stages r -> PassVars -> List (Nat, RowGroup r) -> Outcome (List (Cte 0))
gatheredCtes sts vars groups =
  let u = MkCte aliasU [] CteDefault (BodySelect (selectOver (SelectStar ::: []) [gatheredRows vars] NoWhere [] NoHaving)) in
  mapOutcome (\rs => u :: rs ++ [MkCte aliasV [] CteDefault (BodySelect (lawRowsOf groups))]) (gatherAll (rankedOf sts) groups)

-- A stage's settle, the i-th WITH entry of its own: its unsettled rows of this transaction whose document no law row
-- names.
settleOf : Stages r -> (Nat, Stage r) -> Cte 0
settleOf sts (i, st) =
  MkCte (settleAlias i) [] CteDefault (BodyUpdate (MkUpdateStmt [] st.table aliasX (MkSetAssign sts.settled (ELit (LitBool True)) ::: []) []
    (DmlWhereExpr (Holds (thisXact aliasX) ::: [ Holds (notE (col aliasX sts.settled))
                                               , NotExistsIn (oneWhere [FromCte aliasV aliasV] [Holds (eq (col aliasV docLabel) (col aliasX sts.document))]) ]))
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
-- all certain.
keyJudgeOf : Stages r -> PassVars -> List Nat -> List (Nat, RowGroup r) -> Outcome (SelectStmt 0)
keyJudgeOf sts vars silent groups =
  let v = col aliasV
      k = col aliasK
      awaiting = MkCte aliasK [] CteDefault (BodySelect (selectOver (SelectStar ::: [])
                   [FromUnnest (EVar vars.keyedDocs ::: [EVar vars.keyedLaws]) aliasK (FnCols [docLabel, lawLabel])] NoWhere [] NoHaving))
      -- the law rows `v` kept at the awaited (document, law)
      kept = MkCte aliasT [] CteDefault (BodySelect (selectOver
               (SelectExpr (v docLabel) (Labelled docLabel) ::: map (\l => SelectExpr (v l) (Labelled l)) [groupLabel, rankLabel, lawLabel, keyLabel, certainLabel])
               [FromJoin (InnerJoin (EBinOp OpAnd (eq (v docLabel) (k docLabel)) (eq (v lawLabel) (k lawLabel)))) (FromCte aliasV aliasV) (FromCte aliasK aliasK)]
               NoWhere [] NoHaving)) in
  mapOutcome (\gathered => MkSelectStmt (awaiting :: gathered ++ kept :: firstLaws aliasT silent id)
    (BodySingle (MkSelectCore SelectAll refusedArrays [] NoWhere [] NoHaving))
    [] NoLimit NoOffset)
    (gatheredCtes sts vars groups)

dropOf : Stages r -> PassVars -> Stage r -> DeleteStmt 0
dropOf sts vars st = MkDeleteStmt [] st.table aliasX []
  (DmlWhereExpr (Holds (thisXact aliasX)
    ::: [ExistsIn (oneWhere [FromUnnest (EVar vars.refusedDocs ::: []) aliasD (FnCols [docLabel])]
                            [Holds (eq (col aliasD docLabel) (col aliasX sts.document))])]))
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

-- Each core with its probes' seeks, in order.
bindCores : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> CatalogRender (rosterOf (envOf cs)) -> IndexNames ip.indexes -> (o : DeclPath) -> (at : JsonPath)
         -> (cores : List (Bool, Core cs)) -> Seeks ip (coresDemands o at (coresOnly cores)) -> Outcome (List (Bool, Core cs, List (LawProbe ip)))
bindCores _ _ _ _ [] _ = Done []
bindCores cat names o at ((k, c) :: rest) sks =
  let (mine, others) = splitSeeks {xs = needDemands o at c.needs} sks in
  andThen (bindNeeds cat names o at c.needs mine) $ \probes =>
  mapOutcome ((k, c, probes) ::) (bindCores cat names o at rest others)

-- A law statement printed with its plan's advice: its rows appended to the pass's six row arrays.
printCore : {cs : CheckedSchema} -> {ip : IndexPlan cs} -> Stages (rosterOf (envOf cs)) -> PassVars -> (Core cs, List (LawProbe ip)) -> PrintedSelect 0
printCore sts vars (c, probes) =
  let items = appended vars.rowDocs (col aliasX sts.document) TInt4
              ::: [ appended vars.rowGroups (int4 c.grp) TInt4, appended vars.rowRanks c.rank TInt8, appended vars.rowLaws (int4 c.law) TInt4
                  , appended vars.rowKeys c.key TText, appended vars.rowCertain (ELit (LitBool c.certain)) TBool ] in
  projectLawCore items c.stage.table c.stage.keyIndex aliasX (notE (col aliasX sts.settled) :: c.keeps) probes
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
-- failing element (its ordinal), that element's first failing check; the refused documents' three arrays (DETAIL
-- empty).
prepassOf : Stages r -> List (Nat, DomainLaw r) -> SelectStmt 0
prepassOf sts laws =
  let v = col aliasV
      m = col aliasM
      k = col aliasK
      w = col aliasW
      byDoc = \c => selectOver (SelectExpr (v docLabel) (Labelled docLabel) ::: [SelectExpr (aggOf AggMin (v c)) (Labelled c)])
                               [FromCte aliasV aliasV] NoWhere [v docLabel] NoHaving
      -- each document's first failing parameter (m), then its first failing element there (k), then that element's
      -- first failing check (w)
      firstParam = byDoc paramLabel
      firstElement = selectOver (SelectExpr (v docLabel) (Labelled docLabel) ::: [SelectExpr (v paramLabel) (Labelled paramLabel), SelectExpr (aggOf AggMin (v sts.ordinal)) (Labelled sts.ordinal)])
                       [FromJoin (InnerJoin (EBinOp OpAnd (eq (v docLabel) (m docLabel)) (eq (v paramLabel) (m paramLabel)))) (FromCte aliasV aliasV) (FromCte aliasM aliasM)]
                       NoWhere [v docLabel, v paramLabel] NoHaving
      firstCheck = selectOver (SelectExpr (v docLabel) (Labelled docLabel)
                               ::: [ SelectExpr (aggOf AggMin (v lawLabel)) (Labelled lawLabel), SelectExpr (ELit (LitBool True)) (Labelled refusedLabel)
                                   , SelectExpr noDetail (Labelled detailLabel) ])
                     [FromJoin (InnerJoin (EBinOp OpAnd (eq (v docLabel) (k docLabel))
                                            (EBinOp OpAnd (eq (v paramLabel) (k paramLabel)) (eq (v sts.ordinal) (k sts.ordinal)))))
                               (FromCte aliasV aliasV) (FromCte aliasK aliasK)]
                     NoWhere [v docLabel] NoHaving in
  MkSelectStmt
    [ MkCte aliasV [] CteDefault (BodySelect (MkSelectStmt [] (body (map core laws)) [] NoLimit NoOffset))
    , MkCte aliasM [] CteDefault (BodySelect firstParam)
    , MkCte aliasK [] CteDefault (BodySelect firstElement)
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
    (gatherAll (\(k, g, l) => mapOutcome (map (\c => (isKey l, c))) (lawCores cs sts k g l)) (numberedLaws doms stages prog))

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
  let printed = map (\(k, c, ps) => (k, printCore sts vars (c, ps))) bound in
  andThen (judgeOf sts vars silent keyLaws groups stages) $ \judge =>
  andThen (keyJudgeOf sts vars silent groups) $ \keyJudge =>
  Done (MkLoadPass (map (.witness) domainLaws ++ map (.witness) prog.laws) (prepassOf sts (numberedFrom 0 domainLaws))
          (map snd printed) judge (map snd (filter fst printed)) keyJudge (map (dropOf sts vars) stages) (unsettledOf sts stages))
