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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql
import Grizzle.Logical.Write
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

||| What a law judges, over one staged row of a load's insert:
||| - a row rule: an input check of the insert (a computed value given, a tuple constraint), its failure over the row;
||| - an inclusion out of the insert's relation (its (child, parent) position pairs), its parent's table and the parent
|||   columns the pairs land on, met by a table row or by a staged row of any of `writers` (the load's inserts into the
|||   parent);
||| - the insert's key, replayed with `replayed` compared (at least one: a key that is the whole row replays identically
|||   by its key), its table, the table's key and compared columns, its competitors every staged row of `writers` (the
|||   load's inserts into its relation, itself among them).
||| - a UNIQUE key beside the primary key (its columns' positions, its table, the table's columns of it and of the primary
|||   key), broken where a row its insert does not skip (its primary key held nowhere before it) holds the key's value
|||   with another primary key, in the table or in a row inserted before it (an earlier document's, or its own earlier in
|||   the insert's primary-key order), its competitors every staged row of `writers`.
public export
data LawShape : (0 r : Roster) -> Type where
  RowRule : (h : Heading r) -> (ins : LoadInsert {r} h) -> (fails : Expr {r} [h] TyBool) -> LawShape r
  Included : (child : Ins r) -> (pairs : NonEmpty (Nat, Nat)) -> (parent : QualIdent) -> (parentCols : NonEmpty SqlIdent)
          -> (writers : List (Ins r)) -> LawShape r
  KeyReplay : (ins : Ins r) -> (replayed : NonEmpty Nat) -> (table : QualIdent) -> (keyCols : NonEmpty SqlIdent)
           -> (replayedCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r
  UniqueKey : (ins : Ins r) -> (cols : NonEmpty Nat) -> (table : QualIdent) -> (uniqueCols : NonEmpty SqlIdent)
           -> (keyCols : NonEmpty SqlIdent) -> (writers : List (Ins r)) -> LawShape r

||| Where a law stands in the per-call write's order: on its own, or beside the law before it, both met row by row in
||| one statement (an insert's UNIQUE keys: PostgreSQL checks each row's keys in index order as it inserts the rows in
||| primary-key order, so the first broken row's first broken key raises).
public export
data Grouping = OwnGroup | WithPrevious

||| One law of a load, with the per-call witness its violation raises, its DETAIL its keys (a check's, a foreign key's,
||| a replay's) or none (PostgreSQL's own unique violation, whose DETAIL a row-secured table withholds), and its
||| grouping.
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

||| A load's laws, in the order the per-call write runs them: each insert's input checks and the inclusions PostgreSQL
||| checks at its insert (in the order its table's foreign keys are created, inclusionsOut's), in change order; then each
||| insert's key replay; then the inclusions probed at commit. Each witness is the per-call error's: an input check 23514
||| under its rule's name, a native inclusion 23503 under its foreign key's, a commit-time inclusion 23514 under the
||| same name, a key replay 23505 under the primary key's.
export
loadLaws : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List (Ins (rosterOf (envOf cs))) -> Outcome (List (Law (rosterOf (envOf cs))))
loadLaws cs cat ins =
  andThen (gatherAll atInsert ins) $ \early =>
  andThen (gatherAll replay ins) $ \replays =>
  mapOutcome (\late => concat early ++ concat replays ++ concat late) (gatherAll (inclusions FkAtCommit) ins)
  where
    0 R : Roster
    R = rosterOf (envOf cs)

    sameAt : LoadFkAt -> LoadFkAt -> Bool
    sameAt FkAtInsert FkAtInsert = True
    sameAt FkAtCommit FkAtCommit = True
    sameAt _ _ = False

    rule : (h : Heading R) -> LoadInsert {r = R} h -> (InputRule, Expr {r = R} [h] TyBool) -> Outcome (Law R)
    rule h w (SuppliedComputed a, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (RowRule h w e)) (computedCheckIdent w.target a)
    rule h w (TupleRule c, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation n) True OwnGroup (RowRule h w e)) (constraintRefIdent cs c)

    inclusion : Ins R -> LoadFk R -> Outcome (Law R)
    inclusion w fk = case relationNamed cs fk.parent of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation fk.parent)))
      Found p =>
        andThen (constraintRefIdent cs fk.constraint) $ \n =>
        mapOutcome (\cols => MkLaw (MkWitness (case fk.judged of { FkAtInsert => SqlForeignKeyViolation; FkAtCommit => SqlCheckViolation }) n) True OwnGroup
                                  (Included w fk.pairs (cat.catTable fk.parent) cols (writersOf fk.parent ins)))
          (tableCols cat fk.parent (heading (envOf cs) p) (neMap snd fk.pairs))

    inclusions : LoadFkAt -> Ins R -> Outcome (List (Law R))
    inclusions at w = case w of
      (_ ** i) => gatherAll (inclusion w) (filter (\fk => sameAt fk.judged at) i.inclusions)

    grouped : List (Law R) -> List (Law R)
    grouped [] = []
    grouped (l :: ls) = l :: map (\m => { grouping := WithPrevious } m) ls
    unique : (rg : Decl (envOf cs) KRelation) -> NonEmpty SqlIdent -> Ins R -> UniqueEntry (Column cs rg) (Decl (envOf cs) KConstraint) -> Outcome (Law R)
    unique rg ks w@(_ ** i) u =
      let cols = neMap columnPos u.columns in
      andThen (uniqueOf cs rg u) $ \n =>
      mapOutcome (\ucols => MkLaw (MkWitness SqlUniqueViolation n) False OwnGroup (UniqueKey w cols (cat.catTable i.target) ucols ks (writersOf i.target ins)))
        (tableCols cat i.target i.targetHeading cols)
    -- an insert's UNIQUE keys, in the order their indexes are created (relationUniques'), one group: a unique violation
    -- PostgreSQL raises itself, 23505 under the UNIQUE's name, its DETAIL withheld (the table is row-secured)
    uniqueLaws : Ins R -> Outcome (List (Law R))
    uniqueLaws w = case w of
      (_ ** i) => case relationNamed cs i.target of
        Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.target)))
        Found rg =>
          andThen (tableCols cat i.target i.targetHeading i.key) $ \ks =>
          mapOutcome grouped (gatherAll (unique rg ks w) (relationUniques cs rg))

    atInsert : Ins R -> Outcome (List (Law R))
    atInsert w = case w of
      (h ** i) => mapOutcome (\(rs, us, fs) => rs ++ us ++ fs) (both (gatherAll (rule h i) i.inputChecks) (both (uniqueLaws w) (inclusions FkAtInsert w)))


    replay : Ins R -> Outcome (List (Law R))
    replay w = case w of
      (_ ** i) => case i.replayed of
        [] => Done []
        (q :: qs) =>
          andThen (constraintRefIdent cs (PrimaryKeyOf i.target)) $ \n =>
          andThen (tableCols cat i.target i.targetHeading i.key) $ \ks =>
          mapOutcome (\qcols => [MkLaw (MkWitness SqlUniqueViolation n) True OwnGroup (KeyReplay w (MkNonEmpty q qs) (cat.catTable i.target) ks qcols (writersOf i.target ins))])
            (tableCols cat i.target i.targetHeading (MkNonEmpty q qs))

||| A load program: each of its changes an insert over one of its relation inputs (Plan.Catalogue.loadInsertOf, in
||| change order), and their laws (loadLaws). A load writing nothing is refused NotImplemented (LoadWrite) at its node.
export
programLaws : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> WriteIR (rosterOf (envOf cs)) -> Outcome (LoadProgram (rosterOf (envOf cs)))
programLaws cs cat w =
  andThen (gatherAll (\(i, c) => loadInsertOf cs w.at i c) (numbered 0 (writeChanges w))) $ \ins => case (inputs w.params, ins, w.readBacks) of
    -- a load answers its refused documents, never a read-back: one is refused, never dropped (what a load added is
    -- read back by N-ADDED's form)
    (n :: ns, i :: is, []) => mapOutcome (MkLoadProgram (n ::: ns) (i ::: is)) (loadLaws cs cat ins)
    _ => Refused (MkNonEmpty (MkRefusal (InDescription w.at) (NotImplemented LoadWrite)) [])
  where
    inputs : List (ParamSpec (rosterOf (envOf cs))) -> List String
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
coreOf : Stages r -> (grp : Nat) -> (rank : SqlExpr 0 NotNull) -> Nat -> Bool -> SqlExpr 0 NotNull -> Staged r -> List (Conjunct 0) -> SelectCore 0
coreOf sts grp rank law certain key x more =
  MkSelectCore SelectAll
    ( SelectExpr (col aliasX sts.document) (Labelled docLabel)
    ::: [ SelectExpr (int4 grp) (Labelled groupLabel), SelectExpr rank (Labelled rankLabel), SelectExpr (int4 law) (Labelled lawLabel)
        , SelectExpr key (Labelled keyLabel), SelectExpr (ELit (LitBool certain)) (Labelled certainLabel) ])
    [x.from]
    (WhereExpr (Holds (notE (col aliasX sts.settled)) ::: x.keeps ++ more))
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

-- Writer y's staged rows holding the parent key `vals` at the parent positions `ps`, among x's documents.
parentAmong : Stages r -> NonEmpty Nat -> NonEmpty (SqlExpr 0 NotNull) -> Among -> Ins r -> Outcome (SelectStmt 0)
parentAmong sts ps vals among y =
  andThen (stagedRows sts aliasY y) $ \sy =>
  mapOutcome (\pv => oneWhere [sy.from] (sy.keeps ++ equalAll pv vals ++ amongOf sts among)) (rowAt sts sy.stage aliasY y Stored ps)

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

||| A law's rows over the stages, one SELECT core per case it is broken in (`docsIn` restricting the judged documents,
||| the key step's): each judged row violating it under the lower bound, its key and whether it is certain.
lawCores : Stages r -> (law : Nat) -> (grp : Nat) -> Law r -> List (Conjunct 0) -> Outcome (List (SelectCore 0))
lawCores sts law grp (MkLaw _ _ _ shape) docsIn = case shape of
  RowRule h w fails =>
    andThen (stagedRows sts aliasX (h ** w)) $ \x =>
    andThen (rowAt sts x.stage aliasX (h ** w) Given w.key) $ \ks =>
    mapOutcome (\f => [coreOf sts grp unranked law True (keyText ks) x (docsIn ++ [Holds f])]) (exprSql (render sts x.stage aliasX) fails)
  Included child pairs parent pcols writers =>
    andThen (stagedRows sts aliasX child) $ \x =>
    andThen (rowAt sts x.stage aliasX child Stored (insKey child)) $ \ks =>
    andThen (rowAt sts x.stage aliasX child Stored (neMap fst pairs)) $ \vals =>
    let inTable = NotExistsIn (oneWhere [FromTable (Named parent) aliasT] (equalAll (neMap (col aliasT) pcols) vals))
        parents = parentAmong sts (neMap snd pairs) vals in
    andThen (gatherAll (parents UpToOwn) writers) $ \none =>
    andThen (gatherAll (parents SettledOrOwn) writers) $ \lowNone =>
    andThen (gatherAll (parents UnsettledEarlier) writers) $ \awaited =>
    Done (coreOf sts grp unranked law True (keyText ks) x (docsIn ++ inTable :: map NotExistsIn none)
          :: map (\a => coreOf sts grp unranked law False (keyText ks) x (docsIn ++ inTable :: map NotExistsIn lowNone ++ [ExistsIn a])) awaited)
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
    Done (coreOf sts grp unranked law True (keyText ks) x (docsIn ++ [tDiffers])
          :: map (\c => coreOf sts grp unranked law True (keyText ks) x (docsIn ++ [tNone, ExistsIn c])) (own ++ settledBefore)
          ++ map (\c => coreOf sts grp unranked law False (keyText ks) x (docsIn ++ [tNone, ExistsIn c])) awaited)
  -- x is inserted where its primary key is held nowhere before it; it breaks the UNIQUE where the table, or a row
  -- inserted before it, holds the UNIQUE's value under another primary key. Certain: x certainly inserted, and the
  -- holder the table, a settled earlier document's inserted row, or its own document's row before it in key order,
  -- certainly inserted. Lower: x inserted as far as the settled documents say, and any such holder up to x.
  UniqueKey ins cols table ucols kcols writers =>
    andThen (rankedRows sts ins) $ \x =>
    andThen (rowAt sts x.stage aliasX ins Stored (insKey ins)) $ \ks =>
    andThen (rowAt sts x.stage aliasX ins Stored cols) $ \us =>
    let dx = col aliasX sts.document
        rank = col aliasX rankLabel
        tHolds = ExistsIn (oneWhere [FromTable (Named table) aliasT]
                             (equalAll (neMap (col aliasT) ucols) us ++ [Holds (ne (rowOf (neMap (col aliasT) kcols)) (rowOf ks))])) in
    andThen (heldNowhereBefore sts table kcols writers dx ks False) $ \xCertain =>
    andThen (heldNowhereBefore sts table kcols writers dx ks True) $ \xLower =>
    andThen (gatherAll (holder ins cols table kcols writers us ks Settled) writers) $ \settledBefore =>
    andThen (gatherAll (holder ins cols table kcols writers us ks Before) writers) $ \ownBefore =>
    andThen (gatherAll (holder ins cols table kcols writers us ks UpTo) writers) $ \upTo =>
    Done (coreOf sts grp rank law True noDetail x (docsIn ++ xCertain ++ [tHolds])
          :: coreOf sts grp rank law False noDetail x (docsIn ++ xLower ++ [tHolds])
          :: map (\c => coreOf sts grp rank law True noDetail x (docsIn ++ xCertain ++ [ExistsIn c])) (settledBefore ++ ownBefore)
          ++ map (\c => coreOf sts grp rank law False noDetail x (docsIn ++ xLower ++ [ExistsIn c])) upTo)
  where
    -- writer y's staged rows holding the UNIQUE's value `us` under another primary key than x's (`ks`), inserted, at
    -- `at`: a settled earlier document's (certainly inserted), x's own document's before x in key order (certainly
    -- inserted), or any document's up to x (inserted as far as the settled documents say)
    holder : Ins r -> NonEmpty Nat -> QualIdent -> NonEmpty SqlIdent -> List (Ins r) -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull)
          -> UniqueHolder -> Ins r -> Outcome (SelectStmt 0)
    holder _ cols table kcols writers us ks at y =
      andThen (stagedRows sts aliasY y) $ \sy =>
      andThen (rowAt sts sy.stage aliasY y Stored cols) $ \yu =>
      andThen (rowAt sts sy.stage aliasY y Stored (insKey y)) $ \yk =>
      let dy = col aliasY sts.document
          dx = col aliasX sts.document
          before = EBinOp OpLt (rowOf yk) (rowOf ks)
          place = case at of
            Settled => [Holds (lt dy dx), Holds (col aliasY sts.settled)]
            Before => [Holds (eq dy dx), Holds before]
            UpTo => [Holds (EBinOp OpOr (lt dy dx) (EBinOp OpAnd (eq dy dx) before))] in
      mapOutcome (\inserted => oneWhere [sy.from] (sy.keeps ++ equalAll yu us ++ [Holds (ne (rowOf yk) (rowOf ks))] ++ place ++ inserted))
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
isKey (MkLaw _ _ _ (UniqueKey _ _ _ _ _ _)) = True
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
