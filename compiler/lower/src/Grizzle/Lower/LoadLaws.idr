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
  StagedSum : (cell : SqlExpr 0 NotNull) -> (checks : List (SqlIdent, SqlExpr 0 NotNull)) -> StagedAttr

||| One relation input's stage as its laws read it (Lower.LoadStage's): its table, how a term over one of its rows under
||| an alias is spelled (attribute i of the input's row its staged attribute's cell; a parameter, a claim and the
||| transaction time as the load's function binds them), and each input attribute as it is staged, in heading order.
public export
record Stage (0 r : Roster) where
  constructor MkStage
  table : QualIdent
  row : SqlIdent -> StatementSpelling r 0
  attrs : SqlIdent -> List StagedAttr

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

||| What a refused document reports, exactly as the per-call write's error for the same violation: its SQLSTATE and its
||| CONSTRAINT (the constraint's spelled name, the message too). Its DETAIL is the document's keys, gathered by the pass.
public export
record Witness where
  constructor MkWitness
  state : SqlState
  constraint : SqlIdent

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
  FromTable : (table : QualIdent) -> (bh : Heading r) -> (keep : List (Expr {r} [bh] TyBool)) -> (cols : Proj {r} [bh] (attributes h))
           -> Source r h
  FromWriter : (hw : Heading r) -> (w : LoadInsert {r} hw) -> (keep : List (Expr {r} [hw] TyBool)) -> (cols : Proj {r} [hw] (attributes h))
            -> Source r h

||| The rows a load adds of a relation: its sources' staged ones.
arrivalsOf : List (Source r h) -> List (Source r h)
arrivalsOf = filter staged
  where
    staged : Source r h -> Bool
    staged (FromWriter _ _ _ _) = True
    staged (FromTable _ _ _ _) = False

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
public export
data LawShape : (0 r : Roster) -> Type where
  RowRule : (h : Heading r) -> (ins : LoadInsert {r} h) -> (fails : Expr {r} [h] TyBool) -> LawShape r
  Included : (ch : Heading r) -> (children : List (Source r ch)) -> (childKey : NonEmpty Nat) -> (ph : Heading r)
          -> (parents : List (Source r ph)) -> (pairs : NonEmpty (Nat, Nat)) -> LawShape r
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
||| write's order.
public export
record LoadProgram (0 r : Roster) where
  constructor MkLoadProgram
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
  mapOutcome (\ws => FromTable (cat.catTable a.base) a.baseHeading a.keep a.cols :: ws) (gatherAll onWriter (writersOf a.base ins))
  where
    onWriter : Ins r -> Outcome (Source r h)
    onWriter (hw ** w) = mapOutcome (\sigma => FromWriter hw w (map (substExpr sigma) a.keep) (substProj sigma a.cols)) (throughRow hw w a.baseHeading)

-- A relation's own rows as one arm of itself.
tableArm : QualName -> (h : Heading r) -> LoadArm {r} h
tableArm q h = MkLoadArm q h [] (identityProj {ctx = []} h)

-- Each partial key of a relation: its constraint, its columns and its condition.
partialKeysOf : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation)
             -> List (Decl (envOf cs) KConstraint, NonEmpty (Column cs rg), TupleCheck (heading (envOf cs) rg))
partialKeysOf cs rg = concatMap one (declarations (envOf cs) KConstraint)
  where
    one : Decl (envOf cs) KConstraint -> List (Decl (envOf cs) KConstraint, NonEmpty (Column cs rg), TupleCheck (heading (envOf cs) rg))
    one k = case constraintRole cs k of
      PartialKeyOf r cols t => case decEqDecl r rg of
        Yes Refl => [(k, cols, t)]
        No _ => []
      _ => []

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
    rule h w (SuppliedComputed a, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (RowRule h w e)) (computedCheckIdent w.target a)
    rule h w (TupleRule c, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (RowRule h w e)) (constraintRefIdent cs c)

    -- a foreign key: the insert's rows sought in the parent's table and the load's staged parent rows
    foreignKey : Ins R -> LoadFk R -> Outcome (Law R)
    foreignKey (hw ** w) fk = case relationNamed cs fk.parent of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation fk.parent)))
      Found p =>
        let ph = heading (envOf cs) p in
        andThen (constraintRefIdent cs fk.constraint) $ \n =>
        mapOutcome (\parents => MkLaw (MkWitness SqlForeignKeyViolation n) True OwnGroup
                                  (Included w.targetHeading [FromWriter hw w [] w.full] w.key ph parents fk.pairs))
          (armSources cat ins (tableArm fk.parent ph))

    grouped : List (Law R) -> List (Law R)
    grouped [] = []
    grouped (l :: ls) = l :: map (\m => { grouping := WithPrevious } m) ls

    keyLaw : (hw : Heading R) -> (w : LoadInsert {r = R} hw) -> NonEmpty SqlIdent -> SqlIdent -> List (Expr {r = R} [w.targetHeading] TyBool) -> NonEmpty Nat -> Outcome (Law R)
    keyLaw hw w ks n keep cols =
      mapOutcome (\ucols => MkLaw (MkWitness SqlUniqueViolation n) False OwnGroup
                              (UniqueKey (hw ** w) w.targetHeading keep cols (cat.catTable w.target) ucols ks (writersOf w.target ins)))
        (tableCols cat w.target w.targetHeading cols)

    -- an insert's UNIQUE keys, then its partial keys, in the order their indexes are created (the table's UNIQUEs,
    -- then the partial keys' indexes), one group: a unique violation PostgreSQL raises itself, 23505 under the index's
    -- name, its DETAIL withheld (the table is row-secured)
    uniqueLaws : Ins R -> Outcome (List (Law R))
    uniqueLaws (hw ** w) = case relationNamed cs w.target of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation w.target)))
      Found rg => case decEq (heading (envOf cs) rg) w.targetHeading of
        No _ => ice (Mistyping (TwoHeadings (SubjectRelation w.target)))
        Yes prf =>
          andThen (tableCols cat w.target w.targetHeading w.key) $ \ks =>
          andThen (gatherAll (\u => andThen (uniqueOf cs rg u) (\n => keyLaw hw w ks n [] (neMap columnPos u.columns))) (relationUniques cs rg)) $ \us =>
          mapOutcome (\ps => grouped (us ++ ps))
            (gatherAll (\(k, cols, t) => andThen (partialKeyIdent cs rg k) (\n =>
                          keyLaw hw w ks n [rewrite sym prf in tupleCheckPred t] (neMap columnPos cols)))
                       (partialKeysOf cs rg))

    atInsert : Ins R -> Outcome (List (Law R))
    atInsert w = case w of
      (h ** i) => mapOutcome (\(rs, us, fs) => rs ++ us ++ fs)
                    (both (gatherAll (rule h i) i.inputChecks) (both (uniqueLaws w) (gatherAll (foreignKey w) i.inclusions)))

    replay : Ins R -> Outcome (List (Law R))
    replay w = case w of
      (_ ** i) => case i.replayed of
        [] => Done []
        (q :: qs) =>
          andThen (constraintRefIdent cs (PrimaryKeyOf i.target)) $ \n =>
          andThen (tableCols cat i.target i.targetHeading i.key) $ \ks =>
          mapOutcome (\qcols => [MkLaw (MkWitness SqlUniqueViolation n) True OwnGroup (KeyReplay w (MkNonEmpty q qs) (cat.catTable i.target) ks qcols (writersOf i.target ins))])
            (tableCols cat i.target i.targetHeading (MkNonEmpty q qs))

    sources : List1 (LoadArm {r = R} h) -> Outcome (List (Source R h))
    sources arms = mapOutcome concat (gatherAll (armSources cat ins) (forget arms))

    -- a commit-time probe, as the per-call write runs it: 23514 under its constraint's name
    probe : LoadProbe R -> Outcome (Law R)
    probe p = case p of
      ProbeIncludes ref ch child key ph parent pairs =>
        andThen (constraintRefIdent cs ref) $ \n =>
        andThen (sources child) $ \cs' =>
        mapOutcome (\ps => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (Included ch (arrivalsOf cs') key ph ps pairs)) (sources parent)
      ProbeRejects ref dh arms key rejects =>
        andThen (constraintRefIdent cs ref) $ \n =>
        mapOutcome (\ss => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (Rejected dh (arrivalsOf ss) key rejects)) (sources arms)
      ProbeKeyHeld ref dh arms key others => case others of
        -- a key that is the whole row: no row agrees on it and differs elsewhere, so nothing to judge, as a probe of no
        -- column finds nothing
        [] => andThen (constraintRefIdent cs ref) (\n => Done (MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (Rejected dh [] key (ELit TyBool (LitBool False)))))
        (o :: os) =>
          andThen (constraintRefIdent cs ref) $ \n =>
          mapOutcome (\ss => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (KeyHeld dh ss key (MkNonEmpty o os))) (sources arms)

||| A load program: each of its changes an insert over one of its relation inputs (Plan.Catalogue.loadInsertOf, in
||| change order), its commit-time probes (Plan.Catalogue.loadProbesOf over the installation's set-wise checks), and
||| their laws (loadLaws). A load writing nothing, or reading back, is refused NotImplemented (LoadWrite) at its node.
export
programLaws : (ls : LogicalSet) -> CatalogRender (SetRoster ls) -> List (SetWiseCheck (schemaOf ls)) -> WriteIR (SetRoster ls)
           -> Outcome (LoadProgram (SetRoster ls))
programLaws ls cat checks w =
  andThen (gatherAll (\(i, c) => loadInsertOf (schemaOf ls) w.at i c) (numbered 0 (writeChanges w))) $ \ins => case (inputs w.params, ins, w.readBacks) of
    -- a load answers its refused documents, never a read-back: one is refused, never dropped (what a load added is
    -- read back by N-ADDED's form)
    (n :: ns, i :: is, []) =>
      andThen (loadProbesOf ls checks w) $ \probes =>
      mapOutcome (MkLoadProgram (n ::: ns) (i ::: is)) (loadLaws (schemaOf ls) cat ins probes)
    _ => Refused (MkNonEmpty (MkRefusal (InDescription w.at) (NotImplemented LoadWrite)) [])
  where
    inputs : List (ParamSpec (SetRoster ls)) -> List String
    inputs [] = []
    inputs (RowsParam n _ :: ps) = n :: inputs ps
    inputs (ScalarParam _ _ :: ps) = inputs ps
    numbered : Nat -> List a -> List (Nat, a)
    numbered _ [] = []
    numbered n (x :: xs) = (n, x) :: numbered (S n) xs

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

-- The holder of a primary key before a row (z), and each document's first rank and first law (m2, m3).
aliasZ, aliasM2, aliasM3 : SqlIdent
aliasZ = spell (LowerAlias 9)
aliasM2 = spell (LowerAlias 30)
aliasM3 = spell (LowerAlias 31)

settleAlias : Nat -> SqlIdent
settleAlias i = spell (LowerAlias (20 + cast i))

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

int4 : Nat -> SqlExpr 0 NotNull
int4 k = ECast (ELit (LitInt (natToInteger k))) (TyBuiltin TInt4)

-- A key row's text, as the per-call write names a violating row in DETAIL (`ROW(k, …)::text`).
keyText : NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
keyText ks = ECast (rowOf ks) (TyBuiltin TText)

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
  mapOutcome (\sel => MkStaged st (FromTable (Named st.table) a) (Holds (thisXact a) :: map Holds sel))
    (gatherAll (exprSql (render sts st a)) w.selection)

------------------------------------------------------------------------------------------------------------------------
-- One law's rows: (document, group, rank, law, key, certain)

-- One core of a law's rows: the judged row x's document, its law's group and its rank there (its place in its
-- statement's order, for a law met row by row; 0 for every other), the law's place, the key's text and whether it is
-- certain, over x's staged rows (unsettled ones: a settled document is judged no more) and the core's own conjuncts.
coreOf : Stages r -> (grp : Nat) -> (rank : SqlExpr 0 NotNull) -> Nat -> Bool -> SqlExpr 0 NotNull -> FromItem 0 -> List (Conjunct 0) -> List (Conjunct 0) -> SelectCore 0
coreOf sts grp rank law certain key from keeps more =
  MkSelectCore SelectAll
    ( SelectExpr (col aliasX sts.document) (Labelled docLabel)
    ::: [ SelectExpr (int4 grp) (Labelled groupLabel), SelectExpr rank (Labelled rankLabel), SelectExpr (int4 law) (Labelled lawLabel)
        , SelectExpr key (Labelled keyLabel), SelectExpr (ELit (LitBool certain)) (Labelled certainLabel) ])
    [from]
    (WhereExpr (Holds (notE (col aliasX sts.settled)) ::: keeps ++ more))
    [] NoHaving

-- No rank: a law met over the whole statement.
unranked : SqlExpr 0 NotNull
unranked = ECast (ELit (LitInt 0)) (TyBuiltin TInt8)

-- A competitor's or a parent's staged rows among the documents up to x's, by where they stand: any staged one, a
-- settled one or x's own, an unsettled earlier one, a settled earlier one, x's own.
data Among = UpToOwn | SettledOrOwn | UnsettledEarlier | SettledEarlier | OwnDocument

amongOf : Stages r -> Among -> List (Conjunct 0)
amongOf sts among =
  let dx = col aliasX sts.document
      dy = col aliasY sts.document
      sy = col aliasY sts.settled in
  case among of
    UpToOwn => [Holds (lte dy dx)]
    SettledOrOwn => [Holds (lte dy dx), Holds (EBinOp OpOr sy (eq dy dx))]
    UnsettledEarlier => [Holds (lt dy dx), Holds (notE sy)]
    SettledEarlier => [Holds (lt dy dx), Holds sy]
    OwnDocument => [Holds (eq dy dx)]

-- A table's row under an alias: attribute i of its heading its column; it reads no parameter, claim or time (a source's
-- keep and columns are a stored relation's, row-local).
tableRow : CatalogRender r -> Heading r -> SqlIdent -> StatementSpelling r 0
tableRow cat bh a = MkStatementSpelling column (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
                      (\_ => ice (Missed (LookupMember MBinding WholeInstallation))) (ice (Missed (LookupMember MBinding WholeInstallation)))
  where
    column : Nat -> Nat -> Outcome (SqlExpr 0 NotNull)
    column Z i = mapOutcome (\at => ECol a (cat.catAttribute at.attributeName)) (atPos WholeInstallation bh.attributes i)
    column (S _) _ = ice (PastItsEnd MColumn WholeInstallation)

||| A source's rows under an alias: its FROM item, the conjuncts keeping them (this transaction's staged rows its region
||| keeps, then the source's keep), each column's term, and whether they are staged (a document condition applies).
record Read where
  constructor MkRead
  from : FromItem 0
  keeps : List (Conjunct 0)
  cols : List (SqlExpr 0 NotNull)
  isStaged : Bool

readSource : Stages r -> SqlIdent -> Source r h -> Outcome Read
readSource sts a (FromTable t bh keep cols) =
  let rd = MkSqlRender sts.catalogue (tableRow sts.catalogue bh a) in
  mapOutcome (\(ks, cs) => MkRead (FromTable (Named t) a) (map Holds ks) cs False) (both (gatherAll (exprSql rd) keep) (projSql rd cols))
readSource sts a (FromWriter hw w keep cols) =
  andThen (stagedRows sts a (hw ** w)) $ \x =>
  let rd = render sts x.stage a in
  mapOutcome (\(ks, cs) => MkRead x.from (x.keeps ++ map Holds ks) cs True) (both (gatherAll (exprSql rd) keep) (projSql rd cols))

-- A read's columns at positions.
readAt : Read -> NonEmpty Nat -> Outcome (NonEmpty (SqlExpr 0 NotNull))
readAt rd ps = atEach WholeInstallation rd.cols ps

-- A source's rows (under y) holding `vals` at positions `ps`: a table's whatever the documents, a staged one's among x's.
holding : Stages r -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull) -> Among -> Source r h -> Outcome (SelectStmt 0)
holding sts ps vals among src =
  andThen (readSource sts aliasY src) $ \y =>
  mapOutcome (\yv => oneWhere [y.from] (y.keeps ++ equalAll yv vals ++ (if y.isStaged then amongOf sts among else []))) (readAt y ps)

-- A source's rows (under y) holding `ks` at the key with another row at `others` (x's there: `qs`): a table's
-- whatever the documents, a staged one's among x's.
otherwise : Stages r -> NonEmpty Nat -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> Among -> Source r h
         -> Outcome (SelectStmt 0)
otherwise sts key others ks qs among src =
  andThen (readSource sts aliasY src) $ \y =>
  andThen (readAt y key) $ \yk =>
  mapOutcome (\yq => oneWhere [y.from] (y.keeps ++ equalAll yk ks ++ [Holds (ne (rowOf yq) (rowOf qs))] ++ (if y.isStaged then amongOf sts among else [])))
    (readAt y others)

-- Writer y's staged rows holding x's key `ks` with another row at the compared positions `qps` (x's there: `qs`),
-- among x's documents.
differing : Stages r -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> Among -> Ins r -> Outcome (SelectStmt 0)
differing sts qps ks qs among y =
  andThen (stagedRows sts aliasY y) $ \sy =>
  andThen (rowAt sts sy.stage aliasY y Stored (insKey y)) $ \yk =>
  mapOutcome (\yq => oneWhere [sy.from] (sy.keeps ++ equalAll yk ks ++ [Holds (ne (rowOf yq) (rowOf qs))] ++ amongOf sts among))
    (rowAt sts sy.stage aliasY y Stored qps)

-- An insert's staged rows, each beside its rank among its document's rows in the insert's primary-key order (the
-- order the per-call insert writes them in): `(SELECT x.*, count(*) OVER (PARTITION BY x.doc ORDER BY <key>) AS rank
-- FROM <stage> x WHERE <keeps> AND NOT x.settled) AS x`.
rankedRows : Stages r -> Ins r -> Outcome (Staged r)
rankedRows sts w =
  andThen (stagedRows sts aliasX w) $ \x =>
  mapOutcome (\(MkNonEmpty k ks) =>
      let ranked = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                     (SelectStar ::: [SelectExpr (ERunning RunCount [col aliasX sts.document] (map (\e => MkOrderItem e SortAsc) (k ::: ks))) (Labelled rankLabel)])
                     [x.from] (WhereExpr (Holds (notE (col aliasX sts.settled)) ::: x.keeps)) [] NoHaving)) [] NoLimit NoOffset in
      MkStaged x.stage (FromSubquery NonLateral ranked aliasX) [])
    (rowAt sts x.stage aliasX w Stored (insKey w))

-- The rows holding the primary key `pk` before the row of `a` (its document `doc`): the table's, and each writer's
-- staged rows of an earlier document (a settled one alone, when `settledOnly`), each as a NOT EXISTS: so `a`'s row is
-- inserted, its key held nowhere before it (certainly, or as far as the settled documents say).
heldNowhereBefore : Stages r -> QualIdent -> NonEmpty SqlIdent -> List (Ins r) -> SqlExpr 0 NotNull -> NonEmpty (SqlExpr 0 NotNull) -> Bool
                 -> Outcome (List (Conjunct 0))
heldNowhereBefore sts table kcols writers doc pk settledOnly =
  mapOutcome (\zs => NotExistsIn (oneWhere [FromTable (Named table) aliasT] (equalAll (neMap (col aliasT) kcols) pk)) :: map NotExistsIn zs)
    (gatherAll held writers)
  where
    held : Ins r -> Outcome (SelectStmt 0)
    held z =
      andThen (stagedRows sts aliasZ z) $ \sz =>
      mapOutcome (\zk => oneWhere [sz.from] (sz.keeps ++ equalAll zk pk ++ [Holds (lt (col aliasZ sts.document) doc)]
                                              ++ (if settledOnly then [Holds (col aliasZ sts.settled)] else [])))
        (rowAt sts sz.stage aliasZ z Stored (insKey z))

-- Where a UNIQUE's other holder stands: a settled earlier document, x's own document before x in key order, or
-- any document up to x.
data UniqueHolder = Settled | Before | UpTo

-- A key's condition over an insert's row (under alias a), through its stored row: none for a UNIQUE, a partial key's.
keptOver : Stages r -> Stage r -> SqlIdent -> Ins r -> (th : Heading r) -> List (Expr {r} [th] TyBool) -> Outcome (List (Conjunct 0))
keptOver _ _ _ _ _ [] = Done []
keptOver sts st a (hw ** w) th keep =
  andThen (throughRow hw w th) $ \sigma => mapOutcome (map Holds) (gatherAll (exprSql (render sts st a) . substExpr sigma) keep)

isWriter : Source r h -> Bool
isWriter (FromWriter _ _ _ _) = True
isWriter (FromTable _ _ _ _) = False

-- An inclusion's cores for one arriving child source: each of its rows no parent row holds. Certain where no table
-- row and no staged row up to its document does; lower where none does in the table, a settled document up to its own
-- or its own, but an unsettled earlier one may.
includedCores : Stages r -> Nat -> Nat -> List (Conjunct 0) -> NonEmpty Nat -> List (Source r ph) -> NonEmpty (Nat, Nat) -> Source r ch
             -> Outcome (List (SelectCore 0))
includedCores sts law grp docsIn childKey parents pairs c =
  andThen (readSource sts aliasX c) $ \x =>
  andThen (readAt x childKey) $ \ks =>
  andThen (readAt x (neMap fst pairs)) $ \vals =>
  let at = holding sts (neMap snd pairs) vals
      tablesIn = filter (not . isWriter) parents
      writersIn = filter isWriter parents in
  andThen (gatherAll (at UpToOwn) tablesIn) $ \inTables =>
  andThen (gatherAll (at UpToOwn) writersIn) $ \none =>
  andThen (gatherAll (at SettledOrOwn) writersIn) $ \lowNone =>
  andThen (gatherAll (at UnsettledEarlier) writersIn) $ \awaited =>
  let tables = map NotExistsIn inTables in
  Done (coreOf sts grp unranked law True (keyText ks) x.from x.keeps (docsIn ++ tables ++ map NotExistsIn none)
        :: map (\a => coreOf sts grp unranked law False (keyText ks) x.from x.keeps (docsIn ++ tables ++ map NotExistsIn lowNone ++ [ExistsIn a])) awaited)

-- A probed tuple constraint's core for one arriving source: each of its rows the constraint rejects, certain.
rejectedCores : Stages r -> Nat -> Nat -> List (Conjunct 0) -> NonEmpty Nat -> Expr {r} [dh] TyBool -> Source r dh -> Outcome (List (SelectCore 0))
rejectedCores sts law grp docsIn key rejects (FromWriter hw w keep cols) =
  andThen (readSource sts aliasX (FromWriter hw w keep cols)) $ \x =>
  andThen (readAt x key) $ \ks =>
  andThen (stagedRows sts aliasX (hw ** w)) $ \st =>
  mapOutcome (\f => [coreOf sts grp unranked law True (keyText ks) x.from x.keeps (docsIn ++ [Holds f])])
    (exprSql (render sts st.stage aliasX) (substExpr (SubstRow cols (SubstThin (Drop ThinId))) rejects))
-- no stored row arrives
rejectedCores _ _ _ _ _ _ (FromTable _ _ _ _) = Done []

||| A law's rows over the stages, one SELECT core per case it is broken in (`docsIn` restricting the judged documents,
||| the key step's): each judged row violating it under the lower bound, its key and whether it is certain.
lawCores : Stages r -> (law : Nat) -> (grp : Nat) -> Law r -> List (Conjunct 0) -> Outcome (List (SelectCore 0))
lawCores sts law grp (MkLaw _ _ _ shape) docsIn = case shape of
  RowRule h w fails =>
    andThen (stagedRows sts aliasX (h ** w)) $ \x =>
    andThen (rowAt sts x.stage aliasX (h ** w) Given w.key) $ \ks =>
    mapOutcome (\f => [coreOf sts grp unranked law True (keyText ks) x.from x.keeps (docsIn ++ [Holds f])]) (exprSql (render sts x.stage aliasX) fails)
  -- each arriving child row no parent row holds: certain where no table row and no staged row up to its document
  -- does; lower where none does in the table, a settled document up to its own or its own, but an unsettled earlier
  -- one may
  Included ch children childKey ph parents pairs => mapOutcome concat (gatherAll (includedCores sts law grp docsIn childKey parents pairs) children)
  -- each arriving row the constraint rejects: certain
  Rejected dh arrivals key rejects => mapOutcome concat (gatherAll (rejectedCores sts law grp docsIn key rejects) arrivals)
  -- each arriving row another row of the relation agrees with on the key and differs from elsewhere: certain against a
  -- table's row, a settled earlier document's or its own document's; lower against an unsettled earlier one's
  KeyHeld dh rows key others =>
    mapOutcome concat (gatherAll (\c =>
      andThen (readSource sts aliasX c) $ \x =>
      andThen (readAt x key) $ \ks =>
      andThen (readAt x others) $ \qs =>
      let differs = otherwise sts key others ks qs in
      andThen (gatherAll (differs OwnDocument) (filter (not . isWriter) rows)) $ \inTables =>
      andThen (gatherAll (differs OwnDocument) (filter isWriter rows)) $ \own =>
      andThen (gatherAll (differs SettledEarlier) (filter isWriter rows)) $ \settledBefore =>
      andThen (gatherAll (differs UnsettledEarlier) (filter isWriter rows)) $ \awaited =>
      Done (map (\d => coreOf sts grp unranked law True (keyText ks) x.from x.keeps (docsIn ++ [ExistsIn d])) (inTables ++ own ++ settledBefore)
            ++ map (\d => coreOf sts grp unranked law False (keyText ks) x.from x.keeps (docsIn ++ [ExistsIn d])) awaited))
      (arrivalsOf rows))
  KeyReplay ins replayed table kcols qcols writers =>
    andThen (stagedRows sts aliasX ins) $ \x =>
    andThen (rowAt sts x.stage aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (rowAt sts x.stage aliasX ins Stored replayed) $ \qs =>
    let tKey = equalAll (neMap (col aliasT) kcols) ks
        tDiffers = ExistsIn (oneWhere [FromTable (Named table) aliasT] (tKey ++ [Holds (ne (rowOf (neMap (col aliasT) qcols)) (rowOf qs))]))
        tNone = NotExistsIn (oneWhere [FromTable (Named table) aliasT] tKey)
        others = differing sts replayed ks qs in
    andThen (gatherAll (others OwnDocument) writers) $ \own =>
    andThen (gatherAll (others SettledEarlier) writers) $ \settledBefore =>
    andThen (gatherAll (others UnsettledEarlier) writers) $ \awaited =>
    Done (coreOf sts grp unranked law True (keyText ks) x.from x.keeps (docsIn ++ [tDiffers])
          :: map (\c => coreOf sts grp unranked law True (keyText ks) x.from x.keeps (docsIn ++ [tNone, ExistsIn c])) (own ++ settledBefore)
          ++ map (\c => coreOf sts grp unranked law False (keyText ks) x.from x.keeps (docsIn ++ [tNone, ExistsIn c])) awaited)
  -- x is inserted where its primary key is held nowhere before it; it breaks the key where the table, or a row
  -- inserted before it, holds the key's value under another primary key (each row one the key's condition keeps).
  -- Certain: x certainly inserted, and the holder the table, a settled earlier document's inserted row, or its own
  -- document's row before it in key order, certainly inserted. Lower: x inserted as far as the settled documents say,
  -- and any such holder up to x.
  UniqueKey ins th keep cols table ucols kcols writers =>
    andThen (rankedRows sts ins) $ \x =>
    andThen (rowAt sts x.stage aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (rowAt sts x.stage aliasX ins Stored cols) $ \us =>
    andThen (keptOver sts x.stage aliasX ins th keep) $ \xKept =>
    andThen (mapOutcome (map Holds) (gatherAll (exprSql (MkSqlRender sts.catalogue (tableRow sts.catalogue th aliasT))) keep)) $ \tKept =>
    let dx = col aliasX sts.document
        rank = col aliasX rankLabel
        tHolds = ExistsIn (oneWhere [FromTable (Named table) aliasT]
                             (equalAll (neMap (col aliasT) ucols) us ++ [Holds (ne (rowOf (neMap (col aliasT) kcols)) (rowOf ks))] ++ tKept)) in
    andThen (heldNowhereBefore sts table kcols writers dx ks False) $ \xCertain =>
    andThen (heldNowhereBefore sts table kcols writers dx ks True) $ \xLower =>
    andThen (gatherAll (holder th keep cols table kcols writers us ks Settled) writers) $ \settledBefore =>
    andThen (gatherAll (holder th keep cols table kcols writers us ks Before) writers) $ \ownBefore =>
    andThen (gatherAll (holder th keep cols table kcols writers us ks UpTo) writers) $ \upTo =>
    Done (coreOf sts grp rank law True noDetail x.from x.keeps (docsIn ++ xKept ++ xCertain ++ [tHolds])
          :: coreOf sts grp rank law False noDetail x.from x.keeps (docsIn ++ xKept ++ xLower ++ [tHolds])
          :: map (\c => coreOf sts grp rank law True noDetail x.from x.keeps (docsIn ++ xKept ++ xCertain ++ [ExistsIn c])) (settledBefore ++ ownBefore)
          ++ map (\c => coreOf sts grp rank law False noDetail x.from x.keeps (docsIn ++ xKept ++ xLower ++ [ExistsIn c])) upTo)
  where
    -- writer y's staged rows holding the key's value `us` under another primary key than x's (`ks`), kept by its
    -- condition, inserted, at `at`: a settled earlier document's (certainly inserted), x's own document's before x in
    -- key order (certainly inserted), or any document's up to x (inserted as far as the settled documents say)
    holder : (th : Heading r) -> List (Expr {r} [th] TyBool) -> NonEmpty Nat -> QualIdent -> NonEmpty SqlIdent -> List (Ins r)
          -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> UniqueHolder -> Ins r -> Outcome (SelectStmt 0)
    holder th keep cols table kcols writers us ks at y =
      andThen (stagedRows sts aliasY y) $ \sy =>
      andThen (rowAt sts sy.stage aliasY y Stored cols) $ \yu =>
      andThen (rowAt sts sy.stage aliasY y Stored (insKey y)) $ \yk =>
      andThen (keptOver sts sy.stage aliasY y th keep) $ \yKept =>
      let dy = col aliasY sts.document
          dx = col aliasX sts.document
          before = EBinOp OpLt (rowOf yk) (rowOf ks)
          place = case at of
            Settled => [Holds (lt dy dx), Holds (col aliasY sts.settled)]
            Before => [Holds (eq dy dx), Holds before]
            UpTo => [Holds (EBinOp OpOr (lt dy dx) (EBinOp OpAnd (eq dy dx) before))] in
      mapOutcome (\inserted => oneWhere [sy.from] (sy.keeps ++ yKept ++ equalAll yu us ++ [Holds (ne (rowOf yk) (rowOf ks))] ++ place ++ inserted))
        (heldNowhereBefore sts table kcols writers dy yk (case at of { UpTo => True; _ => False }))

------------------------------------------------------------------------------------------------------------------------
-- A pass

-- Every law's rows, one UNION ALL (law k its place in the list, g its group's): a relation of (document, group, rank,
-- law, key, certain). With no law, no row (an empty SELECT of those columns), so every unsettled document settles.
lawRows : Stages r -> List (Nat, Nat, Law r) -> (Nat -> List (Conjunct 0)) -> Outcome (SelectStmt 0)
lawRows sts laws docsIn = mapOutcome (\cs => MkSelectStmt [] (body (concat cs)) [] NoLimit NoOffset) (gatherAll one laws)
  where
    one : (Nat, Nat, Law r) -> Outcome (List (SelectCore 0))
    one (k, g, l) = lawCores sts k g l (docsIn k)
    none : SelectCore 0
    none = MkSelectCore SelectAll
      ( SelectExpr (int4 0) (Labelled docLabel)
      ::: [ SelectExpr (int4 0) (Labelled groupLabel), SelectExpr unranked (Labelled rankLabel), SelectExpr (int4 0) (Labelled lawLabel)
          , SelectExpr noDetail (Labelled keyLabel), SelectExpr (ELit (LitBool True)) (Labelled certainLabel) ])
      [] (whereHolds (ELit (LitBool False))) [] NoHaving
    body : List (SelectCore 0) -> SelectBody 0
    body [] = BodySingle none
    body [c] = BodySingle c
    body (c :: d :: ds) = BodyUnion UnionAll c (d ::: ds)

selectOver : List1 (SelectItem 0) -> List (FromItem 0) -> WhereClause 0 -> List (SqlExpr 0 NotNull) -> HavingClause 0 -> SelectStmt 0
selectOver items from w groups having = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items from w groups having)) [] NoLimit NoOffset

aggOf : AggOp -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
aggOf op e = EAggOfGroup (AggUnary op AggAll e [])

-- The law rows judged by key: each (document, group, rank, law, key) once, certain when any of its rows is (`w`).
byKey : SelectStmt 0
byKey =
  let c = col aliasV
      cols = [docLabel, groupLabel, rankLabel, lawLabel, keyLabel] in
  selectOver
    (SelectExpr (c docLabel) (Labelled docLabel)
     ::: map (\l => SelectExpr (c l) (Labelled l)) [groupLabel, rankLabel, lawLabel, keyLabel]
     ++ [SelectExpr (aggOf AggBoolOr (c certainLabel)) (Labelled certainLabel)])
    [FromCte aliasV aliasV] NoWhere (map c cols) NoHaving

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

||| The PL/pgSQL variables a pass reads, the load's function's: the documents awaiting a key and each one's first law
||| (two int4 arrays, row for row, the judge's fourth and fifth columns), and the documents the pass refused (the
||| judge's and the key step's first columns).
public export
record PassVars where
  constructor MkPassVars
  keyedDocs : SqlIdent
  keyedLaws : SqlIdent
  refusedDocs : SqlIdent

||| A load's pass, as N-SUMS2's apply function runs it until no unsettled document is left, each statement one row
||| its function reads with SELECT … INTO at top level (the judge settles through data-modifying WITH entries, which
||| PostgreSQL runs only in a statement's outermost WITH):
||| - `prepass`, once before the first pass (counted in it): judges every staged value's domain checks over its staged
|||   base columns, and refuses each document at the check the per-call write's coercion meets first, element-major:
|||   its first parameter (in parameter order) with a failing element, that parameter's first failing element (by
|||   `ordinal`), that element's first failing check (its base domain's first, then its own by name); it answers three
|||   arrays: the refused documents, each one's law and DETAIL (empty, as a coercion error's); they leave every stage by
|||   `dropRefused` before the loop, so no later statement casts a bad value into its domain;
||| - `judge` settles every unsettled document no law row names, in every stage, and answers five arrays, row for row
|||   in document order: the refused documents, each one's law and DETAIL, then the documents whose first broken law is
|||   a key (awaiting the key step) and that law;
||| - `keyStep` (reading `keyedDocs` and `keyedLaws`) answers three arrays: those it refuses against the documents the
|||   judge just settled, each one's law and DETAIL;
||| - `dropRefused` deletes the documents of `refusedDocs` from every stage, a statement a stage;
||| - `unsettled` answers a row while an unsettled document is left in any stage (the loop's exit).
||| A refused document's witness is `witnesses`' at its law; its DETAIL the array's text beside it.
public export
record LoadPass (0 r : Roster) where
  constructor MkLoadPass
  witnesses : List Witness
  prepass : SelectStmt 0
  judge : SelectStmt 0
  keyStep : SelectStmt 0
  dropRefused : List1 (DeleteStmt 0)
  unsettled : SelectStmt 0

-- A key law: one the key step judges again against the documents just settled (a replay, a UNIQUE).
isKey : Law r -> Bool
isKey (MkLaw _ _ _ (KeyReplay _ _ _ _ _ _)) = True
isKey (MkLaw _ _ _ (UniqueKey _ _ _ _ _ _ _ _)) = True
isKey _ = False

numberedFrom : Nat -> List a -> List (Nat, a)
numberedFrom _ [] = []
numberedFrom n (x :: xs) = (n, x) :: numberedFrom (S n) xs

-- Each law with its place k and its group's (the place of the first law of its group).
grouped : Nat -> List (Law r) -> List (Nat, Nat, Law r)
grouped k laws = go k k laws
  where
    go : Nat -> Nat -> List (Law r) -> List (Nat, Nat, Law r)
    go _ _ [] = []
    go n g (l :: ls) = let g' = (case l.grouping of { OwnGroup => n; WithPrevious => g }) in (n, g', l) :: go (S n) g' ls

-- The key step's documents, at the key law k each awaits.
keyedAt : Stages r -> PassVars -> Nat -> List (Conjunct 0)
keyedAt sts vars k =
  [ExistsIn (oneWhere [FromUnnest (EVar vars.keyedDocs ::: [EVar vars.keyedLaws]) aliasK (FnCols [docLabel, lawLabel])]
                      [Holds (eq (col aliasK docLabel) (col aliasX sts.document)), Holds (eq (col aliasK lawLabel) (int4 k))])]

-- `w` joined to a first-law relation on the document and `cols`.
joinedOn : (SqlIdent -> SqlExpr 0 NotNull) -> (SqlIdent -> SqlExpr 0 NotNull) -> List SqlIdent -> FromItem 0 -> FromItem 0
joinedOn w m cols rhs = FromJoin (InnerJoin (foldl (EBinOp OpAnd) (eq (w docLabel) (m docLabel)) (map (\l => eq (w l) (m l)) cols))) (FromCte aliasW aliasW) rhs

-- Each document's first broken law, in the per-call write's order: its least group, then at that group its least
-- rank (the first row its statement meets), then at that rank its least law (`m1`, `m2`, `m3` over `w`); and its
-- verdict there (`j`): refused when every row of it is certain, its DETAIL that law's keys, or none for a law
-- PostgreSQL raises without one (`silent`), kept where `keep` holds.
firstLaws : List Nat -> (SqlExpr 0 NotNull -> SqlExpr 0 NotNull) -> List (Cte 0)
firstLaws silent keep =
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
      verdict = selectOver (verdictItems detail) [on m3 [groupLabel, rankLabel, lawLabel] (FromCte aliasM3 aliasM3)] NoWhere [w docLabel, w lawLabel]
                  (HavingExpr (keep (aggOf AggBoolAnd (w certainLabel)))) in
  [ MkCte aliasW [] CteDefault (BodySelect byKey)
  , MkCte aliasM [] CteDefault (BodySelect firstGroup)
  , MkCte aliasM2 [] CteDefault (BodySelect firstRank)
  , MkCte aliasM3 [] CteDefault (BodySelect firstLaw)
  , MkCte aliasJ [] CteDefault (BodySelect verdict) ]

-- A stage's settle, the i-th WITH entry of its own: its unsettled rows of this transaction whose document no law row
-- names.
settleOf : Stages r -> (Nat, Stage r) -> Cte 0
settleOf sts (i, st) =
  MkCte (settleAlias i) [] CteDefault (BodyUpdate (MkUpdateStmt [] (Named st.table) aliasX (MkSetAssign sts.settled (ELit (LitBool True)) ::: []) []
    (DmlWhereExpr (Holds (thisXact aliasX) ::: [ Holds (notE (col aliasX sts.settled))
                                               , NotExistsIn (oneWhere [FromCte aliasV aliasV] [Holds (eq (col aliasV docLabel) (col aliasX sts.document))]) ]))
    NoReturning))

-- The judge: every first broken law refused at, or a key's, kept; every document no law row names settled.
judgeOf : Stages r -> List Nat -> List Nat -> SelectStmt 0 -> List1 (Stage r) -> SelectStmt 0
judgeOf sts silent keyLaws rows stages =
  let refusedOrKeyed = \refused => case keyLaws of
        [] => refused
        (k :: ks) => EBinOp OpOr refused (EInList (col aliasW lawLabel) (map int4 (k ::: ks))) in
  MkSelectStmt
    (MkCte aliasV [] CteDefault (BodySelect rows) :: firstLaws silent refusedOrKeyed ++ map (settleOf sts) (numberedFrom 0 (forget stages)))
    (BodySingle (MkSelectCore SelectAll (appendl refusedArrays [verdictArray False docLabel, verdictArray False lawLabel]) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset

keyStepOf : List Nat -> SelectStmt 0 -> SelectStmt 0
keyStepOf silent rows =
  MkSelectStmt (MkCte aliasV [] CteDefault (BodySelect rows) :: firstLaws silent id)
    (BodySingle (MkSelectCore SelectAll refusedArrays [] NoWhere [] NoHaving))
    [] NoLimit NoOffset

dropOf : Stages r -> PassVars -> Stage r -> DeleteStmt 0
dropOf sts vars st = MkDeleteStmt [] (Named st.table) aliasX []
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
    unsettledIn st = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [FromTable (Named st.table) aliasX]
                       (WhereExpr (Holds (thisXact aliasX) ::: [Holds (notE (col aliasX sts.settled))])) [] NoHaving

------------------------------------------------------------------------------------------------------------------------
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
domainChecks : List DomainObj -> Nat -> QualIdent -> List NamedCheck
domainChecks _ Z _ = []
domainChecks doms (S fuel) q = case findFirst (\d => d.name == q) doms of
  Missing => []
  Found d => (case d.base of { TyNamed b => domainChecks doms fuel b; _ => [] })
             ++ sortBy (\a, b => compare (identText a.name) (identText b.name)) d.checks

-- Each domain-typed attribute's checks (under the judged row's alias), one list a parameter, in heading order; a
-- built-in attribute is no parameter a coercion checks.
stageParams : List DomainObj -> Stage r -> List (List (Witness, SqlExpr 0 NotNull))
stageParams doms st = concatMap one (st.attrs aliasX)
  where
    one : StagedAttr -> List (List (Witness, SqlExpr 0 NotNull))
    one (StagedBuiltin _) = []
    one (StagedDomain cell q) = [map (\c => (MkWitness SqlCheckViolation c.name, checkExpr cell c.pred)) (domainChecks doms (length doms) q)]
    one (StagedSum _ checks) = [map (\(n, h) => (MkWitness SqlCheckViolation n, h)) checks]

-- Every domain law, its parameter numbered across the stages (in parameter order), law k its place in the list.
domainLawsOf : List DomainObj -> List (Stage r) -> List (DomainLaw r)
domainLawsOf doms stages =
  concatMap (\(p, (st, checks)) => map (\(w, h) => MkDomainLaw w p st h) checks)
    (numberedFrom 0 (concatMap (\st => map (\cs => (st, cs)) (stageParams doms st)) stages))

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
        [FromTable (Named l.stage.table) aliasX]
        (WhereExpr (Holds (thisXact aliasX) ::: [Holds (notE (col aliasX sts.settled)), Holds (notE l.holds)]))
        [] NoHaving
    none : SelectCore 0
    none = MkSelectCore SelectAll (items (int4 0) (int4 0) (ECast (ELit (LitInt 0)) (TyBuiltin TInt8)) (int4 0)) [] (whereHolds (ELit (LitBool False))) [] NoHaving
    body : List (SelectCore 0) -> SelectBody 0
    body [] = BodySingle none
    body [c] = BodySingle c
    body (c :: d :: ds) = BodyUnion UnionAll c (d ::: ds)

||| A load's pass over its stages, from its program (programLaws) and the installation's domains (Ddl.Objects'
||| SchemaObjects' `domains`): its laws numbered domain checks first (in its inputs' parameter order), then the
||| program's, so a refused document's law indexes `witnesses`.
export
loadPass : Stages r -> List DomainObj -> PassVars -> LoadProgram r -> Outcome (LoadPass r)
loadPass sts doms vars prog =
  andThen (both (sts.stageOf (head prog.inputs)) (gatherAll sts.stageOf (tail prog.inputs))) $ \(s, ss) =>
  let stages = s ::: ss
      domainLaws = domainLawsOf doms (forget stages)
      numbered = grouped (length domainLaws) prog.laws
      keyLaws = map fst (filter (\(_, _, l) => isKey l) numbered)
      silent = map fst (filter (\(_, _, l) => not l.detailed) numbered) in
  andThen (lawRows sts numbered (const [])) $ \rows =>
  andThen (lawRows sts (filter (\(_, _, l) => isKey l) numbered) (keyedAt sts vars)) $ \keyRows =>
  Done (MkLoadPass (map (.witness) domainLaws ++ map (.witness) prog.laws) (prepassOf sts (numberedFrom 0 domainLaws))
          (judgeOf sts silent keyLaws rows stages) (keyStepOf silent keyRows) (map (dropOf sts vars) stages) (unsettledOf sts stages))
