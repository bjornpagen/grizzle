module Grizzle.Lower.LoadApply

-- A load's apply function (`a_…`, Bjorn's 13 Dec set-based COPY load): what the runtime's Load calls once, after it has
-- COPYed every relation input into its stage. Its body, in the order it runs:
--
-- - the program's own lock statement over the stages (Lower.Locks' StagingTableRows), before any law reads a table, so
--   every parent a law judges is held from its judging to commit;
-- - the domain prepass (pass 1), its refused documents recorded and dropped from every stage;
-- - the passes, to a fixpoint (Lower.LoadLaws): judge (settle the clean documents, refuse the certain ones), key step
--   (judge the key-awaiting documents against the ones just settled), record and drop the refused, and leave when no
--   unsettled document is left in any stage; each pass decides at least one document while one is left, so the loop
--   ends after the longest chain of cross-document dependence plus one passes, never a number of documents;
-- - the pass count into `grizzle_l.passes` (transaction-local);
-- - ONE call of the program's own write function (`w__`), each argument one column of every surviving document's rows,
--   distinct, in heading order (Lower.LoadStage's argsOf): the per-call write's statements, natives, locks and
--   read-backs exactly, run once over the whole load, O(rows);
-- - cleanup of every stage table (each relation input's stage and, if filled, the parameter stage) for this transaction
--   (`__xact = pg_current_xact_id()`), so zero staged rows remain after the load commits;
-- - RETURN QUERY of the refused documents, in document order, each with its pass and the per-call witness of its first
--   broken law (SQLSTATE, constraint, DETAIL).
--
-- So a load costs O(rows) for the apply and O(passes · laws · s log n) for the laws, no call per row.

import Data.List
import Data.List1
import Data.Vect

import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Check.Schema
import Grizzle.Analysis.Index
import Grizzle.Plan.Dml
import Grizzle.Program
import Grizzle.Lower.LoadLaws
import Grizzle.Lower.LoadStage

%default total

------------------------------------------------------------------------------------------------------------------------
-- Advice

ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerProgram f)

||| A statement the compiler writes over the installation's internals alone (a stage, a write function, a variable):
||| no plan has a choice to make, decided over its body by the walk, so it runs under no advice; one naming a relation is
||| the lowering's own error (its advice is its plan's, Plan.Dml's, never none).
export
noRelation : (b : SqlBody ar) -> Outcome (Advised ev b)
noRelation b with (relationsNamed b) proof none
  _ | [] = Done (Internal none)
  _ | (_ :: _) = ice (Unproduced ShapeNotProjecting WholeInstallation)

||| A SELECT of a load's pass with its advice.
public export
record AdvisedSelect (0 ev : Evidence) where
  constructor MkAdvisedSelect
  query : SelectStmt 0
  advice : Advised ev (BodySelect query)

||| A DELETE of a load's pass with its advice.
public export
record AdvisedDelete (0 ev : Evidence) where
  constructor MkAdvisedDelete
  delete : DeleteStmt 0
  advice : Advised ev (BodyDelete delete)

||| A load's pass (LoadLaws' LoadPass), each statement with its advice: the witnesses by law, the prepass, the law
||| statements (their plan's advice), the judge, the key laws' statements, the key step's judge, the drops (a statement a
||| stage) and the exit's read.
public export
record AdvisedPass (0 ev : Evidence) where
  constructor MkAdvisedPass
  witnesses : List Witness
  prepass : AdvisedSelect ev
  probes : List (AdvisedSelect ev)
  judge : AdvisedSelect ev
  keyProbes : List (AdvisedSelect ev)
  keyJudge : AdvisedSelect ev
  dropRefused : List1 (AdvisedDelete ev)
  unsettled : AdvisedSelect ev

-- A pass statement over the stages alone, by its form.
internalSelect : SelectStmt 0 -> Outcome (AdvisedSelect ev)
internalSelect q = mapOutcome (MkAdvisedSelect q) (noRelation (BodySelect q))

internalDelete : DeleteStmt 0 -> Outcome (AdvisedDelete ev)
internalDelete d = mapOutcome (MkAdvisedDelete d) (noRelation (BodyDelete d))

||| A pass with each statement's advice: a law statement its plan's (Plan.Dml's projectLawCore, carried into the
||| function's evidence by `planned`), every other statement, naming the internals alone (the stages, the function's
||| arrays), its form's.
export
advisedPass : {0 ev : Evidence} -> {0 cs : CheckedSchema} -> {0 ip : IndexPlan cs} -> ((s : PrintedSelect 0) -> Advised ev (BodySelect s.statement))
           -> LoadPass ip -> Outcome (AdvisedPass ev)
advisedPass planned p =
  andThen (internalSelect p.prepass) $ \pre =>
  andThen (internalSelect p.judge) $ \j =>
  andThen (internalSelect p.keyJudge) $ \k =>
  andThen (both (internalDelete (head p.dropRefused)) (gatherAll internalDelete (tail p.dropRefused))) $ \(d, ds) =>
  mapOutcome (\u => MkAdvisedPass p.witnesses pre (map lawStatement p.probes) j (map lawStatement p.keyProbes) k (d ::: ds) u)
    (internalSelect p.unsettled)
  where
    lawStatement : PrintedSelect 0 -> AdvisedSelect ev
    lawStatement s = MkAdvisedSelect s.statement (planned s)

------------------------------------------------------------------------------------------------------------------------
-- The function's variables and columns

-- Each a lowering alias past every alias a pass statement uses (LoadLaws': below 60, a probe's path past 200), so no statement of the body names
-- one unqualified, and none is a name of the function's OUT columns.
v : Bits32 -> SqlIdent
v n = spell (LowerAlias n)

-- A step's refused documents, each one's law and DETAIL (the prepass's and the judge's), the documents awaiting the key
-- step and each one's key law, the key step's refused, their laws and DETAILs, the documents a pass drops, the
-- accumulated refusals (document, pass, law, DETAIL), the pass number, and the unsettled documents left (0 or 1).
rDocs, rLaws, rDetails, kDocs, kLaws, sDocs, sLaws, sDetails, dropped, oDocs, oPasses, oLaws, oDetails, passV, leftV,
  lDocs, lGroups, lRanks, lLaws, lKeys, lCertain : SqlIdent
rDocs = v 60
rLaws = v 61
rDetails = v 62
kDocs = v 63
kLaws = v 64
sDocs = v 65
sLaws = v 66
sDetails = v 67
dropped = v 68
oDocs = v 69
oPasses = v 70
oLaws = v 71
oDetails = v 72
passV = v 73
leftV = v 74
-- the law rows the law statements gather (LoadLaws' six row arrays)
lDocs = v 85
lGroups = v 86
lRanks = v 87
lLaws = v 88
lKeys = v 89
lCertain = v 90

-- The result's aliases and columns: the refusals unnested (u), the witnesses unnested (w).
aliasU, aliasW, passCol, stateCol, schemaCol, domainCol, constraintCol : SqlIdent
aliasU = v 75
aliasW = v 76
passCol = v 77
stateCol = v 78
constraintCol = v 79
schemaCol = v 92
domainCol = v 93

||| The variables a load's pass reads (LoadLaws' PassVars), the apply function's own: build the pass with these.
export
applyVars : PassVars
applyVars = MkPassVars lDocs lGroups lRanks lLaws lKeys lCertain kDocs kLaws dropped

int4s, texts : SqlType
int4s = TyArray (TyBuiltin TInt4)
texts = TyArray (TyBuiltin TText)

decls : List (SqlIdent, SqlType)
decls =
  [ (rDocs, int4s), (rLaws, int4s), (rDetails, texts), (kDocs, int4s), (kLaws, int4s), (sDocs, int4s), (sLaws, int4s)
  , (sDetails, texts), (dropped, int4s), (oDocs, int4s), (oPasses, int4s), (oLaws, int4s), (oDetails, texts)
  , (passV, TyBuiltin TInt4), (leftV, TyBuiltin TInt8)
  , (lDocs, int4s), (lGroups, int4s), (lRanks, TyArray (TyBuiltin TInt8)), (lLaws, int4s), (lKeys, texts), (lCertain, TyArray (TyBuiltin TBool)) ]

||| The columns the apply function returns, one row a refused document, NULL-free, which the runtime reads by position:
||| the document, the pass that refused it, the SQLSTATE, the domain schema (empty for a table constraint), the domain
||| name (empty for a table constraint), the constraint and the DETAIL of the per-call write's error for its first
||| broken law. Their names are lowering aliases past every alias and variable of the body, so no statement names
||| one unqualified.
resultColumns : List1 ResultColumn
resultColumns =
  MkResultColumn (v 80) (TyBuiltin TInt4)
  ::: [ MkResultColumn (v 81) (TyBuiltin TInt4), MkResultColumn (v 82) (TyBuiltin TText)
      , MkResultColumn (v 94) (TyBuiltin TText), MkResultColumn (v 95) (TyBuiltin TText)
      , MkResultColumn (v 83) (TyBuiltin TText), MkResultColumn (v 84) (TyBuiltin TText) ]

------------------------------------------------------------------------------------------------------------------------
-- The statements

var : SqlIdent -> SqlExpr 0 NotNull
var = EVar

col : SqlIdent -> SqlIdent -> SqlExpr 0 NotNull
col = ECol

int : Integer -> SqlExpr 0 NotNull
int n = ELit (LitInt n)

plainSelect : List1 (SelectItem 0) -> List (FromItem 0) -> List (OrderItem 0) -> SelectStmt 0
plainSelect items from order = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items from NoWhere [] NoHaving)) order NoLimit NoOffset

-- A pass statement run once, its one row's arrays INTO its variables.
into : AdvisedSelect ev -> List1 SqlIdent -> PlStmt ev 0
into (MkAdvisedSelect q a) vs = PlRun (BodySelect q) a (ExactlyInto vs)

-- `x := x || e`
append : SqlIdent -> SqlExpr 0 NotNull -> PlStmt ev 0
append x e = PlAssign x (EBinOp OpConcat (var x) e)

-- The refusals of one step (the documents in `docs`, their laws and DETAILs) recorded at the current pass, and the
-- documents to drop: `dropped` is these.
recorded : (docs, laws, details : SqlIdent) -> List (PlStmt ev 0)
recorded docs laws details =
  [ PlAssign dropped (var docs)
  , append oDocs (var docs)
  , append oPasses (EArraySubquery (plainSelect (SelectExpr (var passV) DerivedLabel ::: []) [FromUnnest (var docs ::: []) aliasU (FnCols [docLabel])] []))
  , append oLaws (var laws)
  , append oDetails (var details) ]

drops : AdvisedPass ev -> List (PlStmt ev 0)
drops p = map (\(MkAdvisedDelete d a) => PlRun (BodyDelete d) a NoCapture) (forget p.dropRefused)

-- The law rows emptied.
emptied : List1 (PlStmt ev 0)
emptied =
  PlAssign lDocs (ELit (LitEmptyArray (TyBuiltin TInt4))) ::: [PlAssign lGroups (ELit (LitEmptyArray (TyBuiltin TInt4)))
  , PlAssign lRanks (ELit (LitEmptyArray (TyBuiltin TInt8))), PlAssign lLaws (ELit (LitEmptyArray (TyBuiltin TInt4)))
  , PlAssign lKeys (ELit (LitEmptyArray (TyBuiltin TText))), PlAssign lCertain (ELit (LitEmptyArray (TyBuiltin TBool))) ]

-- Each law statement's rows appended to the law rows.
gathered : List (AdvisedSelect ev) -> List (PlStmt ev 0)
gathered = map (\s => into s (lDocs ::: [lGroups, lRanks, lLaws, lKeys, lCertain]))

-- One pass: the law statements and the judge, the key laws' statements and the key step's judge, the two steps'
-- refusals recorded and dropped, then how many unsettled documents are left.
passStmts : AdvisedPass ev -> List1 (PlStmt ev 0)
passStmts p =
  appendl emptied (gathered p.probes ++ [into p.judge (rDocs ::: [rLaws, rDetails, kDocs, kLaws])] ++ forget emptied ++ gathered p.keyProbes ++
    [ into p.keyJudge (sDocs ::: [sLaws, sDetails])
      , append rDocs (var sDocs), append rLaws (var sLaws), append rDetails (var sDetails) ]
      ++ recorded rDocs rLaws rDetails
      ++ drops p
      ++ [PlRun (BodySelect p.unsettled.query) p.unsettled.advice (RowCountInto leftV)])

-- The loop leaves when no unsettled document is left.
noneLeft : LoopExit 0
noneLeft = MkLoopExit (EBinOp OpEq (var leftV) (int 0)) Refl

-- A witness's text (SQLSTATE, schema, domain or constraint name) as a text literal (no U+0000 in any: the lowering's
-- own error).
data WitnessText = StateText SqlState | NameText SqlIdent | EmptyText

textOf : WitnessText -> Outcome (SqlExpr 0 NotNull)
textOf EmptyText = Done (ELit (LitText (pgText "")))
textOf w = case textLit (case w of { StateText s => pack (sqlstateChars s); NameText c => identText c; EmptyText => "" }) of
  IsTextLit l => Done (ELit l)
  TextHasNul => ice (Unadmitted (AdmittedNul WholeInstallation))

witnessSchema : Witness -> WitnessText
witnessSchema w = case w.target of
  ConstraintTarget _ => EmptyText
  DomainTarget d _ => NameText d.schema

witnessDomain : Witness -> WitnessText
witnessDomain w = case w.target of
  ConstraintTarget _ => EmptyText
  DomainTarget d _ => NameText d.name

witnessConstraint : Witness -> WitnessText
witnessConstraint w = case w.target of
  ConstraintTarget c => NameText c
  DomainTarget _ c => NameText c

-- The refusals, each joined to its law's witness, in document order:
-- `SELECT u.doc, u.pass, w.state, w.schema, w.domain, w.constraint, u.detail FROM unnest(docs, passes, laws, details) AS u(…) JOIN
-- unnest(ARRAY[laws], ARRAY[states], ARRAY[schemas], ARRAY[domains], ARRAY[constraints]) AS w(…) ON w.law = u.law ORDER BY u.doc`.
resultQuery : List Witness -> Outcome (SelectStmt 0)
resultQuery ws =
  andThen (gatherAll (\w => textOf (StateText w.state)) ws) $ \states =>
  andThen (gatherAll (\w => textOf (witnessSchema w)) ws) $ \schemas =>
  andThen (gatherAll (\w => textOf (witnessDomain w)) ws) $ \domains =>
  mapOutcome (\constraints =>
    let u = col aliasU
        w = col aliasW
        refusals = FromUnnest (var oDocs ::: [var oPasses, var oLaws, var oDetails]) aliasU (FnCols [docLabel, passCol, lawLabel, detailLabel])
        witnesses = FromUnnest (EArray (TyBuiltin TInt4) (map (int . cast) (indices ws))
                                ::: [ EArray (TyBuiltin TText) states, EArray (TyBuiltin TText) schemas
                                    , EArray (TyBuiltin TText) domains, EArray (TyBuiltin TText) constraints ])
                      aliasW (FnCols [lawLabel, stateCol, schemaCol, domainCol, constraintCol]) in
    plainSelect
      (SelectExpr (u docLabel) DerivedLabel
       ::: [ SelectExpr (u passCol) DerivedLabel, SelectExpr (w stateCol) DerivedLabel
           , SelectExpr (w schemaCol) DerivedLabel, SelectExpr (w domainCol) DerivedLabel
           , SelectExpr (w constraintCol) DerivedLabel, SelectExpr (u detailLabel) DerivedLabel ])
      [FromJoin (InnerJoin (EBinOp OpEq (w lawLabel) (u lawLabel))) refusals witnesses]
      [MkOrderItem (u docLabel) SortAsc])
    (gatherAll (\w => textOf (witnessConstraint w)) ws)
  where
    indices : List a -> List Nat
    indices = go 0
      where
        go : Nat -> List a -> List Nat
        go _ [] = []
        go n (_ :: ys) = n :: go (S n) ys

-- The parameter stage's fill, first of the body (LoadStage's ParamsFill): `INSERT INTO <params> (__xact, c__0, …)
-- VALUES (pg_current_xact_id(), p_k, …)`, over the internals alone.
filled : ParamsFill -> Outcome (List (PlStmt ev 0))
filled NoParamsFill = Done []
filled (FillParams _ ref cols vals) =
  let ins = MkInsertStmt [] ref (v 91) cols (InsertValues (vals ::: [])) NoConflict NoRowsReturned in
  mapOutcome (\adv => [PlRun (BodyInsert ins) adv NoCapture]) (noRelation (BodyInsert ins))

-- One stage's surviving rows of this transaction, after prepass and fixpoint settled them.
stageTableOf : AdvisedDelete ev -> ObjRef
stageTableOf (MkAdvisedDelete (MkDeleteStmt _ tbl _ _ _ _) _) = tbl

survivingIn : ObjRef -> SelectCore 0
survivingIn tbl =
  MkSelectCore SelectAll (SelectExpr (int 1) DerivedLabel ::: []) [FromTable tbl (v 0)]
    (WhereExpr (Holds (EBinOp OpEq (col (v 0) xactCol) (EFnCall (Catalog FnPgCurrentXactId) []))
      ::: [Holds (col (v 0) settledCol)]))
    [] NoHaving

-- True when no document was refused (covers an empty batch `rows: []` where zero rows entered staging and zero failed).
noneRefused : SelectCore 0
noneRefused =
  MkSelectCore SelectAll (SelectExpr (int 1) DerivedLabel ::: []) []
    (WhereExpr (Holds (EBinOp OpEq (EFnCall (Catalog FnCardinality) [var oDocs]) (int 0)) ::: []))
    [] NoHaving

-- True iff zero documents were refused or at least one staged row of this transaction survived prepass and fixpoint,
-- gating `w__` (and any OnceALoad change inside it): an empty batch (`rows: []`) runs `w__` because nothing failed
-- validation, while a non-empty batch whose staged rows were all refused skips `w__` and performs zero write-function
-- effects.
survivingQuery : List1 (AdvisedDelete ev) -> SelectStmt 0
survivingQuery (d ::: ds) =
  MkSelectStmt []
    (BodyUnion UnionAll noneRefused (survivingIn (stageTableOf d) ::: map (survivingIn . stageTableOf) ds))
    [] (LimitExpr (int 1)) NoOffset

-- One stage's rows of this transaction deleted after `w__` finishes: `DELETE FROM <stage> AS l__0 WHERE l__0.__xact =
-- pg_catalog.pg_current_xact_id()`, over the internals alone, using the stage's primary key (`(__xact, __o)` or
-- `(__xact)`), so zero staged rows accumulate across calls.
clearStage : ObjRef -> Outcome (PlStmt ev 0)
clearStage tbl =
  let del = MkDeleteStmt [] tbl (v 0) []
              (DmlWhereExpr (Holds (EBinOp OpEq (col (v 0) xactCol) (EFnCall (Catalog FnPgCurrentXactId) [])) ::: []))
              NoRowsReturned in
  mapOutcome (\(MkAdvisedDelete d a) => PlRun (BodyDelete d) a NoCapture) (internalDelete del)

-- Every stage table of this load (each relation input's stage, and the parameter stage when `fills` populated one)
-- cleared of this transaction's rows.
clearedStages : ParamsFill -> List1 (AdvisedDelete ev) -> Outcome (List (PlStmt ev 0))
clearedStages fill ds =
  let tables = map stageTableOf (forget ds) ++ (case fill of { NoParamsFill => []; FillParams _ ref _ _ => [ref] }) in
  gatherAll clearStage tables

||| A load's apply function's body: its gates, the program's lock statement over the stages, the prepass and the passes
||| (`pass`, built over `applyVars`), the pass count, the one call of the program's write function `write` with the
||| stages' arguments (`args`, LoadStage's argsOf) gated on zero refused documents or at least one surviving staged row,
||| cleanup of this transaction's rows from every stage table (and the parameter stage if filled), and the refusals
||| returned (resultColumns).
export
applyBody : (gates : List (SqlExpr 0 NotNull)) -> (lock : LockStatement ev dp) -> (fill : ParamsFill) -> (pass : AdvisedPass ev) -> (write : FnRef)
         -> (args : List (SqlExpr 0 NotNull)) -> Outcome (FnBody ev dp 0)
applyBody gates lock fill p write args =
  let callW = MkSelectStmt []
                (BodySingle (MkSelectCore SelectAll (SelectExpr (EFnCall write args) DerivedLabel ::: []) []
                  (WhereExpr (ExistsIn (survivingQuery p.dropRefused) ::: [])) [] NoHaving))
                [] NoLimit NoOffset
      passes = plainSelect (SelectExpr (ESetConfig LoadPasses AssignLoadPasses (ECast (var passV) (TyBuiltin TText))) DerivedLabel ::: []) [] [] in
  andThen (noRelation (BodySelect callW)) $ \callAdvice =>
  andThen (noRelation (BodySelect passes)) $ \passesAdvice =>
  andThen (resultQuery p.witnesses) $ \out =>
  andThen (filled fill) $ \fills =>
  andThen (clearedStages fill p.dropRefused) $ \clears =>
  mapOutcome (\outAdvice =>
    MkFnBody decls gates [] [] [] lock
      (fills ++ [PlAssign passV (int 1), into p.prepass (rDocs ::: [rLaws, rDetails])]
       ++ recorded rDocs rLaws rDetails
       ++ drops p
       ++ [ PlLoop (passStmts p) noneLeft [PlAssign passV (EBinOp OpAdd (var passV) (int 1))]
          , PlRun (BodySelect passes) passesAdvice NoCapture
          , PlRun (BodySelect callW) callAdvice NoCapture ]
       ++ clears)
      []
      (ReturnsTable resultColumns out outAdvice))
    (noRelation (BodySelect out))

||| A load's apply function's object in the internals schema: named by its content, its advice mode (`definerConfig`),
||| the write function it calls (by its name, which already hashes its writer and read roles), its body under its advice
||| mode and its parameters' types.
export
applyObj : AdviceMode -> (params : List FnParam) -> (write : SqlIdent) -> FnBody ev path 0 -> Obj
applyObj advice params write body =
  Content ApplyFn (contentOf ApplyFn (bytesFromUtf8 (adviceModeText advice ++ "\n" ++ identText write ++ "\n" ++ printFnBody advice {args = 0} [] body ++ concatMap (\p => "\n" ++ identText p.name ++ ":" ++ printType p.type) params)))

||| A load's apply function (`fn`, applyObj's), in the internals schema of `root`, its parameters the load's scalar
||| parameters (`params`, the write function's of those names, each statement reading one by its name): its rows are the
||| stages' of this transaction.
export
applySpec : {n : Nat} -> (root : RootName) -> (path : DeclPath) -> (fn : Obj) -> (params : Vect n FnParam) -> (0 fits : (n <= 100) = True) -> FnBody ev path 0 -> FnSpec ev
applySpec root path fn params fits body = MkFnSpec ApplyFunction path (spellIn (InternalsSchema root) fn) params fits [] body

||| A load's call of its apply function, after its COPYs: `SELECT * FROM "<internals>".a__…($1, …) AS l(…)`, its seven
||| columns the refused documents' (resultColumns), binding the load's scalar parameters (of `types`, in parameter order).
export
applyCall : {n : Nat} -> RootName -> (fn : Obj) -> Vect n SqlType -> Outcome (Stmt ev)
applyCall root fn types =
  let cols = forget resultColumns
      q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
            [FromInstalled (Internals root fn) (map EParam (toList (Data.Vect.allFins n))) aliasU (FnCols (map (.name) cols))] NoWhere [] NoHaving)) [] NoLimit NoOffset in
  mapOutcome (\adv => mkStmt q adv types (map (\c => MkColumn (identText c.name) c.type) cols)) (noRelation (BodySelect q))
