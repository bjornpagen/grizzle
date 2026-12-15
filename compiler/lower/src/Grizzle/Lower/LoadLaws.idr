module Grizzle.Lower.LoadLaws

-- A load's laws, judged over its stage document by document (Bjorn's 13 Dec set-based COPY load; lane LOAD-LAWS for
-- N-SUMS2's LOAD-STAGE, which owns the stage, the apply function and its loop).
--
-- The oracle is the per-call write applying each document of the stage on its own, in document order: a document is
-- Applied when every law its rows meet holds over the table and the documents Applied before it, else Refused with the
-- per-call error of the first law, in the order the per-call write runs them, that it breaks. Here every law of every
-- relation the load writes is one SELECT of anti-joins over the stage (`lawCores`), never a call per row, and each
-- document is decided in the first pass where its outcome no longer depends on an undecided earlier document:
--
-- - A law's rows are the rows violating it under the LOWER bound: an inclusion met only by the table, the documents
--   already settled before it and its own; a key that a staged earlier document, settled or not, holds with another row
--   (a table row is rank 0: equal, the key is met; different, it is broken). A row is `certain` when it violates
--   under the UPPER bound too: no parent in the table nor in any staged document up to its own; the key held with
--   another row by the table, a settled earlier document or its own document. Settling only widens the lower bound and
--   refusing only narrows the upper one, so a certain row stays violating and a document with no row is clean.
-- - A pass (`judge`): every unsettled document with no row settles; one whose first broken law (the least law with a
--   row) has only certain rows is refused with that law's witness, its DETAIL that law's keys of the document, as the
--   per-call write gathers them (Print's keysInto: the key rows' texts, distinct, sorted). Every other document waits.
--   Its key step (`keyStep`), right after the settle, judges again the documents whose first broken law is a key, now
--   against the documents just settled, so k clashes on one key take one pass (the first settles, the rest are refused
--   against it). Refused documents leave the stage (`dropRefused`).
-- - Sound: a document is refused only on certain rows of its first law, every earlier law lower-clean; settled only
--   when lower-clean. Progressive: the earliest unsettled document's bounds coincide (every earlier document is
--   decided), so each pass decides it. Passes are the longest chain of cross-document dependence plus one, never the
--   document count; each is O(stage rows · log n): every anti-join is a keyed probe of a table's key index or a hash
--   join over this transaction's stage rows.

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
import Grizzle.Check.Schema
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Analysis.Catalogue
import Grizzle.Plan.Catalogue
import Grizzle.Ddl.ConstraintName

%default total

------------------------------------------------------------------------------------------------------------------------
-- The stage and the witnesses

||| A load's stage as its laws read it (Lower.LoadStage's names): its table, its document column, its settled column,
||| the installation's catalogue spelling (a relation's table and columns), and how a term over one stage row under an
||| alias is spelled (an input attribute its column, a sum its cell rebuilt from its tag and arm arrays; a parameter,
||| a claim and the transaction time as the load's function binds them). Its transaction column is Fixed XactColumn.
public export
record Stage (0 r : Roster) where
  constructor MkStage
  table : QualIdent
  document : SqlIdent
  settled : SqlIdent
  catalogue : CatalogRender r
  row : SqlIdent -> StatementSpelling r 0

||| What a refused document reports, exactly as the per-call write's error for the same violation: its SQLSTATE and its
||| CONSTRAINT (the constraint's spelled name, the message too). Its DETAIL is the document's keys, gathered by the pass.
public export
record Witness where
  constructor MkWitness
  state : SqlState
  constraint : SqlIdent

------------------------------------------------------------------------------------------------------------------------
-- The laws

||| What a law judges, over one stage row of a load's insert (row 0 of `[h]`):
||| - a row rule: an input check of the insert (a computed value given, a tuple constraint), its failure over the row;
||| - an inclusion out of the insert's relation, its parent's table columns at the pairs' parent positions, met by a
|||   table row or by a row of any of `writers` (the load's inserts into the parent);
||| - the insert's key, replayed with `replayed` compared (at least one: a key that is the whole row replays identically
|||   by its key), the table's key and compared columns, its competitors every row of `writers` (the load's inserts
|||   into its relation, itself among them).
public export
data LawShape : (0 r : Roster) -> Heading r -> Type where
  RowRule : (ins : LoadInsert {r} h) -> (fails : Expr {r} [h] TyBool) -> LawShape r h
  Included : (child : LoadInsert {r} h) -> (pairs : NonEmpty (Nat, Nat)) -> (parent : QualIdent) -> (parentCols : NonEmpty SqlIdent)
          -> (writers : List (LoadInsert {r} h)) -> LawShape r h
  KeyReplay : (ins : LoadInsert {r} h) -> (replayed : NonEmpty Nat) -> (table : QualIdent) -> (keyCols : NonEmpty SqlIdent) -> (replayedCols : NonEmpty SqlIdent)
           -> (writers : List (LoadInsert {r} h)) -> LawShape r h

||| One law of a load, with the per-call witness its violation raises.
public export
record Law (0 r : Roster) (h : Heading r) where
  constructor MkLaw
  witness : Witness
  shape : LawShape r h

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
writersOf : QualName -> List (LoadInsert {r} h) -> List (LoadInsert {r} h)
writersOf q = filter (\w => w.target == q)

||| A load's laws, in the order the per-call write runs them: each insert's input checks and the inclusions PostgreSQL
||| checks at its insert, in change order; then each insert's key replay; then the inclusions probed at commit. Each
||| witness is the per-call error's: an input check 23514 under its rule's name, a native inclusion 23503 under its
||| foreign key's, a commit-time inclusion 23514 under the same name, a key replay 23505 under the primary key's.
export
loadLaws : (cs : CheckedSchema) -> {0 h : Heading (rosterOf (envOf cs))} -> CatalogRender (rosterOf (envOf cs)) -> List (LoadInsert {r = rosterOf (envOf cs)} h)
        -> Outcome (List (Law (rosterOf (envOf cs)) h))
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

    rule : LoadInsert {r = R} h -> (InputRule, Expr {r = R} [h] TyBool) -> Outcome (Law R h)
    rule w (SuppliedComputed a, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation n) (RowRule w e)) (computedCheckIdent w.target a)
    rule w (TupleRule c, e) = mapOutcome (\n => MkLaw (MkWitness SqlCheckViolation n) (RowRule w e)) (constraintRefIdent cs c)

    inclusion : LoadInsert {r = R} h -> LoadFk R -> Outcome (Law R h)
    inclusion w fk = case relationNamed cs fk.parent of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation fk.parent)))
      Found p =>
        andThen (constraintRefIdent cs fk.constraint) $ \n =>
        mapOutcome (\cols => MkLaw (MkWitness (case fk.judged of { FkAtInsert => SqlForeignKeyViolation; FkAtCommit => SqlCheckViolation }) n)
                                  (Included w fk.pairs (cat.catTable fk.parent) cols (writersOf fk.parent ins)))
          (tableCols cat fk.parent (heading (envOf cs) p) (neMap snd fk.pairs))

    inclusions : LoadFkAt -> LoadInsert {r = R} h -> Outcome (List (Law R h))
    inclusions at w = gatherAll (inclusion w) (filter (\fk => sameAt fk.judged at) w.inclusions)

    atInsert : LoadInsert {r = R} h -> Outcome (List (Law R h))
    atInsert w = mapOutcome (\(rs, fs) => rs ++ fs) (both (gatherAll (rule w) w.inputChecks) (inclusions FkAtInsert w))

    replay : LoadInsert {r = R} h -> Outcome (List (Law R h))
    replay w = case w.replayed of
      [] => Done []
      (q :: qs) =>
        andThen (constraintRefIdent cs (PrimaryKeyOf w.target)) $ \n =>
        andThen (tableCols cat w.target w.targetHeading w.key) $ \ks =>
        mapOutcome (\qcols => [MkLaw (MkWitness SqlUniqueViolation n) (KeyReplay w (MkNonEmpty q qs) (cat.catTable w.target) ks qcols (writersOf w.target ins))])
          (tableCols cat w.target w.targetHeading (MkNonEmpty q qs))

||| A load program's laws: each of its changes an insert over its one relation input (Plan.Catalogue.loadInsertOf, in
||| change order, every one over the same input heading, which a stage row is a row of), and their laws (loadLaws). A
||| load writing nothing, or reading two relation inputs, is refused NotImplemented (LoadWrite) at its node.
export
programLaws : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> WriteIR (rosterOf (envOf cs))
           -> Outcome (h ** List (Law (rosterOf (envOf cs)) h))
programLaws cs cat w =
  andThen (gatherAll (\(i, c) => loadInsertOf cs w.at i c) (numbered 0 (writeChanges w))) $ \ins => case ins of
    [] => refused
    ((h ** first) :: rest) =>
      andThen (gatherAll (sameInput h) rest) $ \others =>
      mapOutcome (\ls => (h ** ls)) (loadLaws cs cat (first :: others))
  where
    refused : Outcome a
    refused = Refused (MkNonEmpty (MkRefusal (InDescription w.at) (NotImplemented LoadWrite)) [])
    numbered : Nat -> List a -> List (Nat, a)
    numbered _ [] = []
    numbered n (x :: xs) = (n, x) :: numbered (S n) xs
    sameInput : (h : Heading (rosterOf (envOf cs))) -> (h' ** LoadInsert {r = rosterOf (envOf cs)} h') -> Outcome (LoadInsert {r = rosterOf (envOf cs)} h)
    sameInput h (h' ** i) = case decEq h' h of
      Yes Refl => Done i
      No _ => refused

------------------------------------------------------------------------------------------------------------------------
-- Spelling over the stage

||| The aliases and labels the pass statements use: the judged stage row (x), a competitor's or a parent's stage row
||| (y), a table row (t), the law rows (v), their keys judged (w), each document's first law (m), the key step's
||| documents (k), the settle and the refused documents (d), the verdicts (j).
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

||| The columns a pass answers, one row a judged document: its document, its first broken law (its place in the law
||| list), whether it is refused (every row of that law certain), and its DETAIL (that law's keys of the document).
export
docLabel, lawLabel, refusedLabel, detailLabel : SqlIdent
docLabel = spell (LowerAlias 10)
lawLabel = spell (LowerAlias 11)
refusedLabel = spell (LowerAlias 12)
detailLabel = spell (LowerAlias 13)

keyLabel, certainLabel : SqlIdent
keyLabel = spell (LowerAlias 14)
certainLabel = spell (LowerAlias 15)

render : Stage r -> SqlIdent -> SqlRender r 0
render st a = MkSqlRender st.catalogue (st.row a)

projSql : SqlRender r 0 -> Proj {r} ctx fs -> Outcome (List (SqlExpr 0 NotNull))
projSql _ ProjNil = Done []
projSql rd (ProjCons e rest) = mapOutcome (\(x, xs) => x :: xs) (both (exprSql rd e) (projSql rd rest))

-- A stage row's terms of insert `w`'s row (stored or given) under an alias, at positions.
rowAt : Stage r -> SqlIdent -> (w : LoadInsert {r} h) -> Proj {r} [h] (attributes w.targetHeading) -> NonEmpty Nat -> Outcome (NonEmpty (SqlExpr 0 NotNull))
rowAt st a w row ps = andThen (projSql (render st a) row) (\xs => atEach (SubjectRelation w.target) xs ps)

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

-- A key row's text, as the per-call write names a violating row in DETAIL (`ROW(k, …)::text`).
keyText : NonEmpty (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
keyText ks = ECast (rowOf ks) (TyBuiltin TText)

-- Each pair equal.
equalAll : NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> List (Conjunct 0)
equalAll (MkNonEmpty a as) (MkNonEmpty b bs) = Holds (eq a b) :: zipWith (\x, y => Holds (eq x y)) as bs

-- `SELECT 1 FROM <items> WHERE <conjuncts>`: a sublink's body.
oneWhere : List (FromItem 0) -> List (Conjunct 0) -> SelectStmt 0
oneWhere items cs = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                                                  items (whereOf cs) [] NoHaving)) [] NoLimit NoOffset
  where
    whereOf : List (Conjunct 0) -> WhereClause 0
    whereOf [] = NoWhere
    whereOf (c :: rest) = WhereExpr (c ::: rest)

-- This transaction's stage rows.
thisXact : SqlIdent -> SqlExpr 0 NotNull
thisXact a = eq (col a (spell (Fixed XactColumn))) (EFnCall (Catalog FnPgCurrentXactId) [])

-- The stage rows of insert `w` under an alias: the stage, this transaction's rows its region keeps.
rowsOf : Stage r -> SqlIdent -> LoadInsert {r} h -> Outcome (FromItem 0, List (Conjunct 0))
rowsOf st a w = mapOutcome (\sel => (FromTable (Named st.table) a, Holds (thisXact a) :: map Holds sel))
                  (gatherAll (exprSql (render st a)) w.selection)

------------------------------------------------------------------------------------------------------------------------
-- One law's rows: (document, law, key, certain)

-- One core of a law's rows: the judged row x's document, the law's place, the key's text and whether it is certain,
-- over x's stage rows (unsettled ones: a settled document is judged no more) and the core's own conjuncts.
coreOf : Stage r -> Nat -> Bool -> SqlExpr 0 NotNull -> (FromItem 0, List (Conjunct 0)) -> List (Conjunct 0) -> SelectCore 0
coreOf st law certain key (from, subject) more =
  MkSelectCore SelectAll
    ( SelectExpr (col aliasX st.document) (Labelled docLabel)
    ::: [ SelectExpr (ECast (ELit (LitInt (natToInteger law))) (TyBuiltin TInt4)) (Labelled lawLabel)
        , SelectExpr key (Labelled keyLabel)
        , SelectExpr (ELit (LitBool certain)) (Labelled certainLabel) ])
    [from]
    (WhereExpr (Holds (notE (col aliasX st.settled)) ::: subject ++ more))
    [] NoHaving

-- A competitor's or a parent's stage rows among the documents up to x's, by where they stand: any staged one, a
-- settled one or x's own, an unsettled earlier one, a settled earlier one, x's own.
data Among = UpToOwn | SettledOrOwn | UnsettledEarlier | SettledEarlier | OwnDocument

amongOf : Stage r -> Among -> List (Conjunct 0)
amongOf st UpToOwn = [Holds (lte (col aliasY st.document) (col aliasX st.document))]
amongOf st SettledOrOwn =
  [ Holds (lte (col aliasY st.document) (col aliasX st.document))
  , Holds (EBinOp OpOr (col aliasY st.settled) (eq (col aliasY st.document) (col aliasX st.document))) ]
amongOf st UnsettledEarlier = [Holds (lt (col aliasY st.document) (col aliasX st.document)), Holds (notE (col aliasY st.settled))]
amongOf st SettledEarlier = [Holds (lt (col aliasY st.document) (col aliasX st.document)), Holds (col aliasY st.settled)]
amongOf st OwnDocument = [Holds (eq (col aliasY st.document) (col aliasX st.document))]

||| A law's rows over the stage, one SELECT core per case it is broken in (`docsIn` restricting the judged documents,
||| the key step's): each judged row violating it under the lower bound, its key and whether it is certain.
lawCores : {0 r : Roster} -> {0 h : Heading r} -> Stage r -> (law : Nat) -> Law r h -> List (Conjunct 0) -> Outcome (List (SelectCore 0))
lawCores st law (MkLaw _ shape) docsIn = case shape of
  RowRule w fails =>
    andThen (rowsOf st aliasX w) $ \x =>
    andThen (rowAt st aliasX w w.given w.key) $ \ks =>
    mapOutcome (\f => [coreOf st law True (keyText ks) x (docsIn ++ [Holds f])]) (exprSql (render st aliasX) fails)
  Included w pairs parent pcols writers =>
    andThen (rowsOf st aliasX w) $ \x =>
    andThen (rowAt st aliasX w w.full w.key) $ \ks =>
    andThen (rowAt st aliasX w w.full (neMap fst pairs)) $ \vals =>
    let inTable = NotExistsIn (oneWhere [FromTable (Named parent) aliasT] (equalAll (neMap (col aliasT) pcols) vals)) in
    andThen (gatherAll (\y => parentAmong y vals pairs UpToOwn) writers) $ \none =>
    andThen (gatherAll (\y => parentAmong y vals pairs SettledOrOwn) writers) $ \lowNone =>
    andThen (gatherAll (\y => parentAmong y vals pairs UnsettledEarlier) writers) $ \awaited =>
    Done (coreOf st law True (keyText ks) x (docsIn ++ inTable :: map NotExistsIn none)
          :: map (\a => coreOf st law False (keyText ks) x (docsIn ++ inTable :: map NotExistsIn lowNone ++ [ExistsIn a])) awaited)
  KeyReplay w replayed table kcols qcols writers =>
    andThen (rowsOf st aliasX w) $ \x =>
    andThen (rowAt st aliasX w w.full w.key) $ \ks =>
    andThen (rowAt st aliasX w w.full replayed) $ \qs =>
    let tKey = equalAll (neMap (col aliasT) kcols) ks
        tDiffers = ExistsIn (oneWhere [FromTable (Named table) aliasT] (tKey ++ [Holds (ne (rowOf (neMap (col aliasT) qcols)) (rowOf qs))]))
        tNone = NotExistsIn (oneWhere [FromTable (Named table) aliasT] tKey) in
    andThen (gatherAll (\y => differing y ks qs replayed OwnDocument) writers) $ \own =>
    andThen (gatherAll (\y => differing y ks qs replayed SettledEarlier) writers) $ \settledBefore =>
    andThen (gatherAll (\y => differing y ks qs replayed UnsettledEarlier) writers) $ \awaited =>
    Done (coreOf st law True (keyText ks) x (docsIn ++ [tDiffers])
          :: map (\c => coreOf st law True (keyText ks) x (docsIn ++ [tNone, ExistsIn c])) (own ++ settledBefore)
          ++ map (\c => coreOf st law False (keyText ks) x (docsIn ++ [tNone, ExistsIn c])) awaited)
  where
    -- writer y's stage rows holding the parent key `vals` (at the pairs' parent positions), among x's documents
    parentAmong : LoadInsert {r} h -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (Nat, Nat) -> Among -> Outcome (SelectStmt 0)
    parentAmong y vals ps among =
      andThen (rowsOf st aliasY y) $ \(from, conj) =>
      mapOutcome (\pv => oneWhere [from] (conj ++ equalAll pv vals ++ amongOf st among)) (rowAt st aliasY y y.full (neMap snd ps))
    -- writer y's stage rows holding x's key with another replayed row, among x's documents
    differing : LoadInsert {r} h -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty (SqlExpr 0 NotNull) -> NonEmpty Nat -> Among -> Outcome (SelectStmt 0)
    differing y ks qs replayed among =
      andThen (rowsOf st aliasY y) $ \(from, conj) =>
      andThen (rowAt st aliasY y y.full y.key) $ \yk =>
      mapOutcome (\yq => oneWhere [from] (conj ++ equalAll yk ks ++ [Holds (ne (rowOf yq) (rowOf qs))] ++ amongOf st among))
        (rowAt st aliasY y y.full replayed)

------------------------------------------------------------------------------------------------------------------------
-- A pass

-- Every law's rows, one UNION ALL (law k its place in the list): a relation of (document, law, key, certain). With no
-- law, no row (an empty SELECT of those columns), so every unsettled document settles.
lawRows : {0 r : Roster} -> {0 h : Heading r} -> Stage r -> List (Nat, Law r h) -> (Nat -> List (Conjunct 0)) -> Outcome (SelectStmt 0)
lawRows st laws docsIn = mapOutcome (\cs => MkSelectStmt [] (body (concat cs)) [] NoLimit NoOffset) (gatherAll one laws)
  where
    one : (Nat, Law r h) -> Outcome (List (SelectCore 0))
    one (k, l) = lawCores st k l (docsIn k)
    none : SelectCore 0
    none = MkSelectCore SelectAll
      ( SelectExpr (ECast (ELit (LitInt 0)) (TyBuiltin TInt4)) (Labelled docLabel)
      ::: [ SelectExpr (ECast (ELit (LitInt 0)) (TyBuiltin TInt4)) (Labelled lawLabel)
          , SelectExpr (ECast (ELit (LitText (pgText ""))) (TyBuiltin TText)) (Labelled keyLabel)
          , SelectExpr (ELit (LitBool True)) (Labelled certainLabel) ])
      [] (whereHolds (ELit (LitBool False))) [] NoHaving
    body : List (SelectCore 0) -> SelectBody 0
    body [] = BodySingle none
    body [c] = BodySingle c
    body (c :: d :: ds) = BodyUnion UnionAll c (d ::: ds)

-- A CTE's rows read under an alias.
selectOver : List1 (SelectItem 0) -> List (FromItem 0) -> WhereClause 0 -> List (SqlExpr 0 NotNull) -> HavingClause 0 -> SelectStmt 0
selectOver items from w groups having = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items from w groups having)) [] NoLimit NoOffset

aggOf : AggOp -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
aggOf op e = EAggOfGroup (AggUnary op AggAll e [])

-- The law rows judged by key: each (document, law, key) once, certain when any of its rows is (`w`).
byKey : SelectStmt 0
byKey =
  let c = col aliasV in
  selectOver
    ( SelectExpr (c docLabel) (Labelled docLabel)
    ::: [ SelectExpr (c lawLabel) (Labelled lawLabel), SelectExpr (c keyLabel) (Labelled keyLabel)
        , SelectExpr (aggOf AggBoolOr (c certainLabel)) (Labelled certainLabel) ])
    [FromCte aliasV aliasV] NoWhere [c docLabel, c lawLabel, c keyLabel] NoHaving

-- A document's verdict at its law (`j`): refused when every key of the law is certain, and the keys' texts, distinct
-- and sorted, as one array's text (the per-call DETAIL, Print's keysInto).
verdictItems : List1 (SelectItem 0)
verdictItems =
  let c = col aliasW in
  SelectExpr (c docLabel) (Labelled docLabel)
  ::: [ SelectExpr (c lawLabel) (Labelled lawLabel)
      , SelectExpr (aggOf AggBoolAnd (c certainLabel)) (Labelled refusedLabel)
      , SelectExpr (ECast (EAggOfGroup (AggUnary AggArray AggDistinct (c keyLabel) [MkOrderItem (c keyLabel) SortAsc])) (TyBuiltin TText))
                   (Labelled detailLabel) ]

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
||| its function reads with SELECT … INTO:
||| - `judge` settles every unsettled document no law row names (its WITH's UPDATE of the stage) and answers five
|||   arrays, row for row in document order: the refused documents, each one's law and DETAIL, then the documents whose
|||   first broken law is a key (awaiting the key step) and that law;
||| - `keyStep` (reading `keyedDocs` and `keyedLaws`) answers three arrays: those it refuses against the documents the
|||   judge just settled, each one's law and DETAIL;
||| - `dropRefused` deletes the documents of `refusedDocs` from the stage;
||| - `unsettled` answers a row while an unsettled document is left (the loop's exit).
||| A refused document's witness is `witnesses`' at its law; its DETAIL the array's text beside it.
public export
record LoadPass (0 r : Roster) where
  constructor MkLoadPass
  witnesses : List Witness
  judge : SelectStmt 0
  keyStep : SelectStmt 0
  dropRefused : DeleteStmt 0
  unsettled : SelectStmt 0

isKey : Law r h -> Bool
isKey (MkLaw _ (KeyReplay _ _ _ _ _ _)) = True
isKey _ = False

||| A load's pass over its stage, from its laws (loadLaws).
export
loadPass : {0 r : Roster} -> {0 h : Heading r} -> Stage r -> PassVars -> List (Law r h) -> Outcome (LoadPass r)
loadPass st vars laws =
  andThen (lawRows st numbered (const [])) $ \rows =>
  andThen (lawRows st (filter (isKey . snd) numbered) keyed) $ \keyRows =>
  Done (MkLoadPass (map (.witness) laws) (judgeOf rows) (keyStepOf keyRows) dropOf unsettledOf)
  where
    numbered : List (Nat, Law r h)
    numbered = go 0 laws
      where
        go : Nat -> List (Law r h) -> List (Nat, Law r h)
        go _ [] = []
        go n (l :: ls) = (n, l) :: go (S n) ls

    keyLaws : List Nat
    keyLaws = map fst (filter (isKey . snd) numbered)

    lawLit : Nat -> SqlExpr 0 NotNull
    lawLit k = ECast (ELit (LitInt (natToInteger k))) (TyBuiltin TInt4)

    -- the key step's documents, at the key law each awaits
    keyed : Nat -> List (Conjunct 0)
    keyed k = [ExistsIn (oneWhere [FromUnnest (EVar vars.keyedDocs ::: [EVar vars.keyedLaws]) aliasK (FnCols [docLabel, lawLabel])]
                                  [Holds (eq (col aliasK docLabel) (col aliasX st.document)), Holds (eq (col aliasK lawLabel) (lawLit k))])]

    -- each document's verdict at its first law, of those it is refused at or that is a key
    verdicts : SelectStmt 0
    verdicts =
      let w = col aliasW
          m = col aliasM
          refusedOrKeyed = case keyLaws of
            [] => aggOf AggBoolAnd (w certainLabel)
            (k :: ks) => EBinOp OpOr (aggOf AggBoolAnd (w certainLabel)) (EInList (w lawLabel) (map lawLit (k ::: ks))) in
      MkSelectStmt []
        (BodySingle (MkSelectCore SelectAll verdictItems
           [FromJoin (InnerJoin (EBinOp OpAnd (eq (w docLabel) (m docLabel)) (eq (w lawLabel) (m lawLabel))))
                     (FromCte aliasW aliasW) (FromCte aliasM aliasM)]
           NoWhere [w docLabel, w lawLabel] (HavingExpr refusedOrKeyed)))
        [] NoLimit NoOffset

    judgeOf : SelectStmt 0 -> SelectStmt 0
    judgeOf rows =
      let w = col aliasW
          firstLaw = selectOver (SelectExpr (w docLabel) (Labelled docLabel) ::: [SelectExpr (aggOf AggMin (w lawLabel)) (Labelled lawLabel)])
                                [FromCte aliasW aliasW] NoWhere [w docLabel] NoHaving
          settle = MkUpdateStmt [] (Named st.table) aliasX (MkSetAssign st.settled (ELit (LitBool True)) ::: []) []
                     (DmlWhereExpr (Holds (thisXact aliasX) ::: [ Holds (notE (col aliasX st.settled))
                                                                 , NotExistsIn (oneWhere [FromCte aliasV aliasV] [Holds (eq (col aliasV docLabel) (col aliasX st.document))]) ]))
                     NoReturning in
      MkSelectStmt
        [ MkCte aliasV [] CteDefault (BodySelect rows)
        , MkCte aliasW [] CteDefault (BodySelect byKey)
        , MkCte aliasM [] CteDefault (BodySelect firstLaw)
        , MkCte aliasJ [] CteDefault (BodySelect verdicts)
        , MkCte aliasD [] CteDefault (BodyUpdate settle) ]
        (BodySingle (MkSelectCore SelectAll (appendl refusedArrays [verdictArray False docLabel, verdictArray False lawLabel])
                       [] NoWhere [] NoHaving))
        [] NoLimit NoOffset

    keyStepOf : SelectStmt 0 -> SelectStmt 0
    keyStepOf rows =
      let w = col aliasW in
      MkSelectStmt
        [ MkCte aliasV [] CteDefault (BodySelect rows)
        , MkCte aliasW [] CteDefault (BodySelect byKey)
        , MkCte aliasJ [] CteDefault (BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll verdictItems [FromCte aliasW aliasW] NoWhere
                                                                                [w docLabel, w lawLabel] (HavingExpr (aggOf AggBoolAnd (w certainLabel)))))
                                                     [] NoLimit NoOffset)) ]
        (BodySingle (MkSelectCore SelectAll refusedArrays [] NoWhere [] NoHaving))
        [] NoLimit NoOffset
    dropOf : DeleteStmt 0
    dropOf = MkDeleteStmt [] (Named st.table) aliasX []
      (DmlWhereExpr (Holds (thisXact aliasX)
        ::: [ExistsIn (oneWhere [FromUnnest (EVar vars.refusedDocs ::: []) aliasD (FnCols [docLabel])]
                                [Holds (eq (col aliasD docLabel) (col aliasX st.document))])]))
      NoRowsReturned

    unsettledOf : SelectStmt 0
    unsettledOf = MkSelectStmt []
      (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [FromTable (Named st.table) aliasX]
                     (WhereExpr (Holds (thisXact aliasX) ::: [Holds (notE (col aliasX st.settled))])) [] NoHaving))
      [] (LimitExpr (ELit (LitInt 1))) NoOffset
