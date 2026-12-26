||| Grizzle.Lower.LoadStage: a load's stages (lane N-SUMS2, the set-based load path, Bjorn's 13 Dec COPY order). A load
||| is an update program declared in mode "load" (WriteIR's LoadMode); each of its relation inputs is staged in an
||| UNLOGGED table of the installation's internals schema, which the client COPYs (FORMAT binary) into, then calls the
||| load's apply function (Lower.LoadApply) in the same transaction. A staged row is
|||
|||   (__xact xid8 DEFAULT pg_current_xact_id(), __o int8, __document int4, __settled bool, <staged columns>)
|||
||| `__o` its place in the COPY stream (unique in its stage and transaction, a document's rows before the next's),
||| `__document` its document, `__settled` set by the law passes (Lower.LoadLaws), and every input attribute at a BASE
||| type, so COPY judges no domain and needs only built-in type OIDs: a built-in value its own column; a refinement's or
||| an enumeration's value its base's (an enumeration's code, int2); a sum's value its tag's code (int2) and, for each arm
||| with fields, one array per field of that field's base type, holding one element in the value's own arm and none in
||| another. The laws judge each value's domain before anything casts into one (LoadLaws' prepass, over StagedAttr);
||| after them the surviving documents are applied by ONE call of the program's own write function, its parameter
||| arrays read from the stage (`argsOf`), so the per-call statements, locks and read-backs apply unchanged.
module Grizzle.Lower.LoadStage

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Logical.Sql
import Grizzle.Logical.Claim
import Grizzle.Logical.Write
import Grizzle.Logical.SumCell
import Grizzle.Check.Catalogue
import Grizzle.Schema.Names
import Grizzle.Schema.Env
import Grizzle.Program
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Print
import Grizzle.Lower.LoadLaws
import Grizzle.Lower.Locks

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerProgram f)

||| The fixed columns of every stage.
export
xactCol, ordinalCol, documentCol, settledCol : SqlIdent
xactCol = spell (Fixed XactColumn)
ordinalCol = spell (Fixed LoadOrdinal)
documentCol = spell (Fixed LoadDocument)
settledCol = spell (Fixed LoadSettled)

||| One attribute of a relation input as it is staged: its columns (name and base type, in COPY order) and how a row
||| of the stage under an alias reads it back (Lower.LoadLaws' StagedAttr, its cell and its domain's checks).
public export
record StagedColumns where
  constructor MkStagedColumns
  columns : List (SqlIdent, SqlType)
  attr : SqlIdent -> StagedAttr

||| One relation input's stage.
public export
record InputStage (0 r : Roster) where
  constructor MkInputStage
  param : Name
  heading : Heading r
  table : QualIdent
  tableRef : ObjRef
  ||| Its primary key (__xact, __o) and that key's index: a stage's rows of one transaction are one seek.
  keyIndex : QualIdent
  staged : List StagedColumns

||| What the apply function writes into the parameter stage before its passes: nothing, where no guard reads the load's
||| parameters alone; or its one row of this transaction, each column a parameter, the function's own parameter of
||| that name (LoadLaws' ParamsStage, which its guards read).
public export
data ParamsFill : Type where
  NoParamsFill : ParamsFill
  FillParams : (table : QualIdent) -> (ref : ObjRef) -> (columns : List1 SqlIdent) -> (values : List1 (SqlExpr 0 NotNull)) -> ParamsFill

||| A load's stages: LoadLaws' Stages value, each input's table (its DDL) and its COPY, and the write function's
||| arguments read from the stage (one an input attribute, in the write function's parameter order).
public export
record LoadStages (0 r : Roster) where
  constructor MkLoadStages
  stages : Stages r
  inputs : List1 (InputStage r)
  tables : List1 TableObj
  copies : List1 StagingTableCopy
  argsOf : List (SqlExpr 0 NotNull)
  ||| The apply function's parameters: the load's scalar parameters, each its write function's parameter of that name
  ||| and type, in parameter order.
  params : List FnParam
  paramsFill : ParamsFill

-- A user attribute's column.
attrCol : Attribute r -> Outcome SqlIdent
attrCol a = case a.attributeName of
  Authored u => Done (spell (UserColumn u))
  Positional _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- The domain a named SQL type is.
domainOf : SqlType -> Outcome QualIdent
domainOf (TyNamed q) = Done q
domainOf _ = ice (Unadmitted (AdmittedName WholeInstallation))

-- Refusal for a staged COPY column whose type has no binary COPY form on CopyCheck.
refuseNoBinary : JsonPath -> CatalogRender r -> SqlIdent -> ScalarTy r -> Outcome a
refuseNoBinary at render col t =
  let colNames = case mkName (identText col) of { IsName n => [n]; EmptyName => [] } in
  Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented (CopiedWithoutBinaryForm (Grizzle.Schema.Names.spellIn render.catSpell t) colNames))) [])

-- Whether a staged scalar type has a binary COPY form on CopyCheck (inet, cidr and money have none; a root-level
-- vector streams via CopyCheck's binary vector writer, and a sum arm's vector stages as text[] cast back to vector(d)).
checkCopyBinary : JsonPath -> CatalogRender r -> SqlIdent -> ScalarTy r -> Outcome ()
checkCopyBinary at render col t = case t of
  TyInet => refuseNoBinary at render col t
  TyCidr => refuseNoBinary at render col t
  TyMoney => refuseNoBinary at render col t
  _ => Done ()

-- How one field of a sum arm is staged in its array column and read back into the arm's composite:
-- - DirectArmField t: staged as `t[]` (fixed built-in element OID), read straight as `u.c__<i>`;
-- - VectorArmField d: staged as `text[]` (fixed built-in TEXTOID = 25, because pgvector's `vector` is an extension
--   type without a fixed built-in element OID for binary array COPY), read back as
--   `(u.c__<i>)::__grizzle__shared__extensions.vector(d)` via PostgreSQL's explicit I/O cast (`vector_in`, exact
--   IEEE-754 binary32 round-trip).
data StagedArmField : Type where
  DirectArmField : SqlType -> StagedArmField
  VectorArmField : (dimensions : Bits32) -> StagedArmField

stagedElementType : StagedArmField -> SqlType
stagedElementType (DirectArmField t) = t
stagedElementType (VectorArmField _) = TyBuiltin TText

readArmElement : SqlIdent -> SqlIdent -> StagedArmField -> SqlExpr 0 NotNull
readArmElement u col (DirectArmField _) = ECol u col
readArmElement u col (VectorArmField d) = ECast (ECol u col) (TyVector d)

-- How a sum field is staged: a refinement at its base, an enumeration at its int2 code, a vector (bare or refined) as
-- text[] cast back to vector(d); a sum nested in an arm, or a type without a binary COPY form, is refused here.
fieldStaging : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> JsonPath -> SqlIdent
            -> ScalarTy (rosterOf (envOf cs)) -> Outcome StagedArmField
fieldStaging cs render at col t = case t of
  TyRefinement d => scalarStaging (refinementBaseTy cs (MkDecl d))
  TyEnum _ => Done (DirectArmField (TyBuiltin TInt2))
  TySum _ => Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented (CopiedNonScalar WireNestedSum (identText col)))) [])
  other => scalarStaging other
  where
    scalarStaging : ScalarTy (rosterOf (envOf cs)) -> Outcome StagedArmField
    scalarStaging (TyVector d _) = Done (VectorArmField d)
    scalarStaging s = andThen (checkCopyBinary at render col s) (\() => Done (DirectArmField (sqlTypeOf render.catSpell render.sqlNames s)))

-- The checks of a named domain, from the installation's objects.
checksOf : List DomainObj -> QualIdent -> List NamedCheck
checksOf ds q = case findFirst (\d => d.name == q) ds of
  Found d => d.checks
  Missing => []

conjAll : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjAll x xs = foldl (EBinOp OpAnd) x xs

-- A staged sum: its tag column, then for each arm with fields one array column per field (`c__<n>` from `next`), the
-- rebuilt cell, and its checks over the staged base columns: its tags domain's checks over the tag, then its own
-- `arms` check over the rebuilt composite (never cast into the sum's domain), guarded by the tag's (a CASE: a bad code
-- never reaches the tag's cast). A slot arms share is rebuilt from the tagged arm's arrays alone, so the rebuilt
-- composite never shows what another of its arms staged: of such a slot the `arms` check holds only together with
-- each of its arms' staged arrays being empty unless the tag is that arm's code, and a row staging another arm's
-- payload there is refused as `arms`, as it is where the arm has a slot of its own.
sumStaged : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List DomainObj -> List SumObject -> JsonPath -> SqlIdent -> SumCell (rosterOf (envOf cs)) -> Nat
         -> Outcome (StagedColumns, Nat)
sumStaged cs render domains sumObjs at name c next =
  let tagCol = spell (FenceColumn (cast next))
      slottedArms = concatMap (\a => case a of { Fieldless _ => []; Slotted t s => [(t.code, s)] }) (neToList c.arms) in
  andThen (slotsFrom (S next) slottedArms) (\(armCols, after) =>
    let columns = (tagCol, TyBuiltin TInt2) :: concatMap (\(_, _, _, fs) => map (\(n, sf, _) => (n, TyArray (stagedElementType sf))) fs) armCols
        tagChecks = checksOf domains c.tagDomain
        armsChecks = concatMap (\o => case o of { SumDomain d => if d.name == c.domain then d.checks else []; _ => [] }) sumObjs
        attr = \a =>
          let tagged = ECol a tagCol
              raw = ECast (ERow (ECast tagged (TyNamed c.tagDomain) ::: map (cellSlotExpr a tagged armCols) c.cellSlots)) (TyNamed c.composite)
              tagOk = map (\k => checkExpr tagged k.pred) tagChecks
              guard = case tagOk of { [] => ELit (LitBool True); (x :: xs) => conjAll x xs }
              own = map (\k => (c.domain, k.name, ECase ((guard, conjAll (checkExpr raw k.pred) (concatMap (sharedUntaggedEmpty a tagged armCols) c.cellSlots)) ::: []) (ELit (LitBool False)))) armsChecks
          in StagedSum (ECast raw (TyNamed c.domain)) (map (\k => (c.tagDomain, k.name, checkExpr tagged k.pred)) tagChecks ++ own)
    in Done (MkStagedColumns columns attr, after))
  where
    -- each arm with fields: its tag code, physical slot, composite, and fields' staged columns (name, staging, field index)
    slotsFrom : Nat -> List (Nat, ArmSlot (rosterOf (envOf cs))) -> Outcome (List (Nat, SqlIdent, QualIdent, List (SqlIdent, StagedArmField, Nat)), Nat)
    slotsFrom k [] = Done ([], k)
    slotsFrom k ((code, s) :: rest) =
      andThen (fieldsFrom k 0 (neToList s.fields)) (\(fs, k') =>
        mapOutcome (\(more, k'') => ((code, s.slot, s.composite, fs) :: more, k'')) (slotsFrom k' rest))
      where
        fieldsFrom : Nat -> Nat -> List (Name, Typed (rosterOf (envOf cs))) -> Outcome (List (SqlIdent, StagedArmField, Nat), Nat)
        fieldsFrom j _ [] = Done ([], j)
        fieldsFrom j i ((_, t) :: more) =
          andThen (fieldStaging cs render at name t.ty) (\sf =>
            mapOutcome (\(xs, j') => ((spell (FenceColumn (cast j)), sf, i) :: xs, j')) (fieldsFrom (S j) (S i) more))
    -- an arm's array, rebuilt from its fields' staged arrays zipped (unnest pads the shorter with NULL, so the arm's
    -- check sees every element count and every absent field): ARRAY(SELECT ROW(u.c__0, …)::<arm> FROM unnest(…) AS u)
    armArray : SqlIdent -> QualIdent -> List (SqlIdent, StagedArmField, Nat) -> SqlExpr 0 NotNull
    armArray a comp fs = case fs of
      [] => EArray (TyNamed comp) []
      ((n0, sf0, i0) :: rest) =>
        let u = spell (LowerAlias 40)
            outs = map (\(_, _, i) => spell (FenceColumn (cast i))) fs
            readAt = \(_, sf, i) => readArmElement u (spell (FenceColumn (cast i))) sf
            row = ECast (ERow (readArmElement u (spell (FenceColumn (cast i0))) sf0 ::: map readAt rest)) (TyNamed comp)
        in EArraySubquery (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr row DerivedLabel ::: [])
             [FromUnnest (ECol a n0 ::: map (\(n, _, _) => ECol a n) rest) u (FnCols outs)] NoWhere [] NoHaving)) [] NoLimit NoOffset)
    -- an arm's staged arrays hold no element unless the tag is the arm's code (a stage's columns are NOT NULL, so
    -- no cardinality is NULL)
    untaggedEmpty : SqlIdent -> SqlExpr 0 NotNull -> (Nat, SqlIdent, QualIdent, List (SqlIdent, StagedArmField, Nat)) -> List (SqlExpr 0 NotNull)
    untaggedEmpty a tagged (code, _, _, fs) = case map (\(n, _, _) => EBinOp OpEq (EFnCall (Catalog FnCardinality) [ECol a n]) (ELit (LitInt 0))) fs of
      [] => []
      (e :: es) => [EBinOp OpOr (EBinOp OpEq tagged (ELit (LitInt (natToInteger code)))) (conjAll e es)]
    -- `untaggedEmpty` of each arm of a slot arms share: exactly the arrays `cellSlotExpr` leaves out of the cell.
    sharedUntaggedEmpty : SqlIdent -> SqlExpr 0 NotNull -> List (Nat, SqlIdent, QualIdent, List (SqlIdent, StagedArmField, Nat)) -> CellSlot -> List (SqlExpr 0 NotNull)
    sharedUntaggedEmpty a tagged armCols csl =
      case filter (\(_, sl, _, _) => sl == csl.slot) armCols of
        sharing@(_ :: _ :: _) => concatMap (untaggedEmpty a tagged) sharing
        _ => []
    -- one physical cell slot's array expression: direct armArray when unshared, or CASE tagged when shared across arms.
    cellSlotExpr : SqlIdent -> SqlExpr 0 NotNull -> List (Nat, SqlIdent, QualIdent, List (SqlIdent, StagedArmField, Nat)) -> CellSlot -> SqlExpr 0 NotNull
    cellSlotExpr a tagged armCols csl =
      case filter (\(_, sl, _, _) => sl == csl.slot) armCols of
        [] => EArray (TyNamed csl.composite) []
        [(_, _, comp, fs)] => armArray a comp fs
        ((code0, _, comp0, fs0) :: more) =>
          let w0 = (ELit (LitInt (natToInteger code0)), armArray a comp0 fs0)
              ws = map (\(code, _, comp, fs) => (ELit (LitInt (natToInteger code)), armArray a comp fs)) more in
          ECaseSimple tagged (w0 ::: ws) (EArray (TyNamed csl.composite) [])

-- One input attribute's staged columns, from column number `next` for a sum's parts.
attrStaged : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List DomainObj -> List SumObject -> List (SumCell (rosterOf (envOf cs)))
          -> JsonPath -> Attribute (rosterOf (envOf cs)) -> Nat -> Outcome (StagedColumns, Nat)
attrStaged cs render domains sumObjs cells at a next = andThen (attrCol a) (\col => case a.attributeTy of
  TyRefinement d =>
    andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames a.attributeTy)) (\dom =>
      let baseTy = refinementBaseTy cs (MkDecl d) in
      andThen (checkCopyBinary at render col baseTy) (\() =>
        let base = sqlTypeOf render.catSpell render.sqlNames baseTy in
        Done (MkStagedColumns [(col, base)] (\al => StagedDomain (ECol al col) dom), next)))
  TyEnum _ =>
    andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames a.attributeTy)) (\dom =>
      Done (MkStagedColumns [(col, TyBuiltin TInt2)] (\al => StagedDomain (ECol al col) dom), next))
  TySum d => case findFirst (\c => c.sumSlot == d) cells of
    Found c => sumStaged cs render domains sumObjs at col c next
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclSum (render.catSpell.slotName d))))
  other =>
    andThen (checkCopyBinary at render col other) (\() =>
      Done (MkStagedColumns [(col, sqlTypeOf render.catSpell render.sqlNames other)] (\al => StagedBuiltin (ECol al col)), next)))

-- Every attribute of a heading staged, in heading order.
headingStaged : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List DomainObj -> List SumObject -> List (SumCell (rosterOf (envOf cs)))
             -> JsonPath -> List (Attribute (rosterOf (envOf cs))) -> Nat -> Outcome (List StagedColumns)
headingStaged _ _ _ _ _ _ [] _ = Done []
headingStaged cs render ds so cells at (a :: as) next =
  andThen (attrStaged cs render ds so cells at a next) (\(sc, next') => mapOutcome (sc ::) (headingStaged cs render ds so cells at as next'))

-- A stage table's name: its content the program and the input it stages.
stageObj : DeclPath -> Name -> Obj
stageObj p param =
  Content StagingTable (contentOf StagingTable (bytesFromUtf8 ("stage\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n" ++ param.text ++ "\n")))

-- A stage's key's name, content-named beside its table (a schema holds one index of a name).
stageKeyObj : DeclPath -> Name -> Obj
stageKeyObj p param =
  Content StagingTable (contentOf StagingTable (bytesFromUtf8 ("stage-key\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n" ++ param.text ++ "\n")))

-- A stage's DDL: UNLOGGED, keyed by (__xact, __o), every column NOT NULL.
stageTable : RootName -> QualIdent -> SqlIdent -> List StagedColumns -> Outcome TableObj
stageTable root t stageKeyName staged =
  -- each column's NOT NULL named by its place (a stage is internal: no refusal names one)
  let cols = [(ordinalCol, TyBuiltin TInt8), (documentCol, TyBuiltin TInt4), (settledCol, TyBuiltin TBool)] ++ concatMap (.columns) staged
      own = zipWith (\i, (n, ty) => StoredColumn n ty (spell (LowerAlias (cast (S i)))) Supplied) (natsFrom 0 (length cols)) cols in
  Done (MkTableObj t Unlogged (MkNonEmpty (XactColumn xactCol (spell (LowerAlias 0))) own) (stageKeyName, PlainKey (MkNonEmpty xactCol [ordinalCol]) Refl) [] Written FullPages)
  where
    natsFrom : Nat -> Nat -> List Nat
    natsFrom _ Z = []
    natsFrom k (S n) = k :: natsFrom (S k) n

-- The write function's argument for a staged input under ROW-ABI: one array of its composite row type `rowTy`, over
-- this transaction's surviving rows, distinct as tuples, in one deterministic order:
--   ARRAY(SELECT ROW(s.c_0, ...)::rowTy FROM (SELECT DISTINCT <cells> FROM st AS g
--         WHERE g.__xact = pg_current_xact_id()) AS s ORDER BY s.c_0, ...),
-- never NULL (an empty stage gives an empty `rowTy[]`).
argsOfInput : QualIdent -> InputStage r -> Outcome (List (SqlExpr 0 NotNull))
argsOfInput rowTy inp =
  let g = spell (LowerAlias 41)
      s = spell (LowerAlias 42)
      cells = map (\sc => cellOf (sc.attr g)) inp.staged
      labels = map (\i => spell (FenceColumn (cast i))) (natsBelow (length cells))
      xact = EBinOp OpEq (ECol g xactCol) (EFnCall (Catalog FnPgCurrentXactId) [])
      inner = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (items cells labels) [FromTable inp.tableRef g]
                (WhereExpr (Holds xact ::: [])) [] NoHaving)) [] NoLimit NoOffset
      order = map (\l => MkOrderItem (ECol s l) SortAsc) labels in
  case map (ECol s) labels of
    [] => ice (WasEmpty (EmptyOf MAttribute) WholeInstallation)
    (c :: cs) => Done [EArraySubquery (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                   (SelectExpr (ECast (ERow (c ::: cs)) (TyNamed rowTy)) DerivedLabel ::: [])
                   [FromSubquery NonLateral inner s] NoWhere [] NoHaving)) order NoLimit NoOffset)]
  where
    cellOf : StagedAttr -> SqlExpr 0 NotNull
    cellOf (StagedBuiltin x) = x
    cellOf (StagedDomain x d) = ECast x (TyNamed d)
    cellOf (StagedSum x _) = x
    natsBelow : Nat -> List Nat
    natsBelow Z = []
    natsBelow (S k) = natsBelow k ++ [k]
    items : List (SqlExpr 0 NotNull) -> List SqlIdent -> List1 (SelectItem 0)
    items (x :: xs) (l :: ls) = SelectExpr x (Labelled l) ::: zipWith (\y, m => SelectExpr y (Labelled m)) xs ls
    items _ _ = SelectExpr (ELit (LitBool True)) DerivedLabel ::: []

-- Each scalar parameter of a write, by its name, with its function parameter's name (`p_k`, k its place among the
-- write's statement parameters under ROW-ABI: a scalar parameter one, a relation parameter one composite row array, so
-- it is the write function's own parameter of that name) and its type.
scalarParams : List (ParamSpec r) -> List (ParamKey, SqlIdent, ScalarTy r)
scalarParams = go 0
  where
    go : Nat -> List (ParamSpec r) -> List (ParamKey, SqlIdent, ScalarTy r)
    go _ [] = []
    go k (ScalarParam n t :: ps) = (ByName n, spell (ParamName (cast (S k))), t) :: go (S k) ps
    go k (RowsParam _ _ :: ps) = go (S k) ps

-- The parameter stage's name and its key's, content-named by the program.
paramsObj, paramsKeyObj : DeclPath -> Obj
paramsObj p = Content StagingTable (contentOf StagingTable (bytesFromUtf8 ("params\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n")))
paramsKeyObj p = Content StagingTable (contentOf StagingTable (bytesFromUtf8 ("params-key\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n")))

-- The parameter stage: its DDL (UNLOGGED, keyed by its transaction, a NOT NULL column a scalar parameter, of the
-- write function's parameter's type), the stage its guards read (a parameter its column under the alias), and the
-- apply function's fill of its one row.
paramsStageOf : CatalogRender r -> DeclPath -> List (ParamKey, SqlIdent, ScalarTy r) -> (TableObj, Stage r, ParamsFill)
paramsStageOf render p scalars =
  let root = render.sqlNames.root
      table = spellIn (InternalsSchema root) (paramsObj p)
      ref = Internals root (paramsObj p)
      key = spellIn (InternalsSchema root) (paramsKeyObj p)
      cols = map (\(i, (n, v, t)) => (n, v, spell (FenceColumn (cast i)), sqlTypeOf render.catSpell render.sqlNames t)) (numbered 0 scalars)
      own = map (\(i, (_, _, c, ty)) => StoredColumn c ty (spell (LowerAlias (cast (S i)))) Supplied) (numbered 0 cols)
      tobj = MkTableObj table Unlogged (MkNonEmpty (XactColumn xactCol (spell (LowerAlias 0))) own) (key.name, PlainKey (MkNonEmpty xactCol []) Refl) [] Written FullPages
      spelling = \a => MkStmtSpelling
                         (\_, _ => ice (PastItsEnd MAttribute WholeInstallation))
                         (\n, _ => case findFirst (\(m, _, _, _) => m == ByName n) cols of
                                     Found (_, _, c, _) => Done (ECol a c)
                                     Missing => ice (Missed (LookupMember MParameter WholeInstallation)))
                         (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
                         (\_ => ice (Missed (LookupMember MParameter WholeInstallation)))
                         (\_ => ice (Missed (LookupMember MClaim WholeInstallation)))
                         (Done (EFnCall (Catalog FnNow) []))
      fill = FillParams table ref (xactCol ::: map (\(_, _, c, _) => c) cols)
               (EFnCall (Catalog FnPgCurrentXactId) [] ::: map (\(_, v, _, _) => EVar v) cols) in
  (tobj, MkStage ref key spelling (\_ => []), fill)
  where
    numbered : Nat -> List a -> List (Nat, a)
    numbered _ [] = []
    numbered k (x :: xs) = (k, x) :: numbered (S k) xs

||| A load's stages, from its write and the installation's types' objects (TypeObjects: its domains' and sums' checks):
||| one stage a relation input, in parameter order; its scalar parameters the apply function's, spelled by their names
||| wherever a law reads one; and, where a guard reads its parameters alone (`overParams`, LoadLaws' ParamsStage), the
||| parameter stage the apply function fills with them. The write function's arguments are read in its parameter
||| order: a scalar parameter the apply function's own, a relation input's field its stage's column.
export
loadStagesOf : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> (Heading (rosterOf (envOf cs)) -> QualIdent)
            -> TypeObjects -> (overParams : Bool) -> WriteIR (rosterOf (envOf cs))
            -> Outcome (LoadStages (rosterOf (envOf cs)))
loadStagesOf cs render rowType objs overParams w =
  let scalars = scalarParams w.params in
  andThen (sumCells render.sqlNames cs) (\cells =>
  andThen (mapOutcome concat (gatherAll (inputOf cells) w.params)) (\inps => case inps of
    [] => Refused (MkNonEmpty (MkRefusal (InDescription w.at) (NotImplemented LoadWrite)) [])
    (i :: is) =>
      andThen (gatherAll (\x => stageTable render.sqlNames.root x.table x.keyIndex.name x.staged) (i :: is)) (\tabs => case tabs of
        [] => ice (WasEmpty (EmptyOf MParameter) WholeInstallation)
        (t :: ts) =>
          let inputs = i ::: is
              stageOf = \p => case findFirst (\x => x.param == p) (i :: is) of
                Found x => Done (MkStage x.tableRef x.keyIndex (rowSpelling scalars x) (\a => map (\sc => sc.attr a) x.staged))
                Missing => ice (Missed (LookupMember MParameter WholeInstallation))
              (paramTables, paramsStage, fill) =
                the (List TableObj, ParamsStage (rosterOf (envOf cs)), ParamsFill)
                  (if overParams then (let (pt, ps, f) = paramsStageOf render w.path scalars in ([pt], ParamsRow ps, f)) else ([], NoParamsStage, NoParamsFill))
              stages = MkStages documentCol ordinalCol settledCol render stageOf paramsStage
              copies = map (\x => MkStagingTableCopy x.table ((ordinalCol, TyBuiltin TInt8) ::: ((documentCol, TyBuiltin TInt4) :: (settledCol, TyBuiltin TBool) :: concatMap (.columns) x.staged))) inputs
              fnParams = map (\(_, v, ty) => MkFnParam v (sqlTypeOf render.catSpell render.sqlNames ty)) scalars
          in mapOutcome (\args => MkLoadStages stages inputs (t ::: (ts ++ paramTables)) copies (concat args) fnParams fill)
               (gatherAll (argsOfParam scalars (i :: is)) w.params))))
  where
    inputOf : List (SumCell (rosterOf (envOf cs))) -> ParamSpec (rosterOf (envOf cs)) -> Outcome (List (InputStage (rosterOf (envOf cs))))
    inputOf _ (ScalarParam _ _) = Done []
    inputOf cells (RowsParam key h) =
      andThen (case mkName key of
                 IsName n => Done n
                 EmptyName => ice (Missed (LookupMember MParameter WholeInstallation))) $ \n =>
      andThen (headingStaged cs render objs.domains objs.sums cells w.at h.attributes 0) (\staged =>
        let o = stageObj w.path n
            k = stageKeyObj w.path n in
        Done [MkInputStage n h (spellIn (InternalsSchema render.sqlNames.root) o) (Internals render.sqlNames.root o) (spellIn (InternalsSchema render.sqlNames.root) k) staged])
    -- the write function's arguments of one parameter: a scalar's the apply function's own, a relation input's its
    -- stage's columns (argsOfInput)
    argsOfParam : List (ParamKey, SqlIdent, ScalarTy (rosterOf (envOf cs))) -> List (InputStage (rosterOf (envOf cs))) -> ParamSpec (rosterOf (envOf cs))
               -> Outcome (List (SqlExpr 0 NotNull))
    argsOfParam scalars _ (ScalarParam n _) = case findFirst (\(m, _, _) => m == ByName n) scalars of
      Found (_, v, _) => Done [EVar v]
      Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    argsOfParam _ ins (RowsParam n h) = case findFirst (\x => x.param.text == n) ins of
      Found x => argsOfInput (rowType h) x
      Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    -- a stage row under an alias: attribute i of row 0 its staged cell, a scalar parameter the apply function's own
    -- (by its name), the transaction time now(); a load's laws read no claim
    rowSpelling : List (ParamKey, SqlIdent, ScalarTy (rosterOf (envOf cs))) -> InputStage (rosterOf (envOf cs)) -> SqlIdent -> StatementSpelling (rosterOf (envOf cs)) 0
    rowSpelling scalars x a =
      MkStmtSpelling
        (\row, i => case (row, drop i x.staged) of
           (Z, sc :: _) => Done (cellOf (sc.attr a))
           _ => ice (PastItsEnd MAttribute WholeInstallation))
        (\n, _ => case findFirst (\(m, _, _) => m == ByName n) scalars of
                    Found (_, v, _) => Done (EVar v)
                    Missing => ice (Missed (LookupMember MParameter WholeInstallation)))
        (\_, _ => ice (Missed (LookupMember MParameter WholeInstallation)))
        (\_ => ice (Missed (LookupMember MParameter WholeInstallation)))
        (\_ => ice (Missed (LookupMember MClaim WholeInstallation)))
        (Done (EFnCall (Catalog FnNow) []))
      where
        cellOf : StagedAttr -> SqlExpr 0 NotNull
        cellOf (StagedBuiltin y) = y
        cellOf (StagedDomain y d) = ECast y (TyNamed d)
        cellOf (StagedSum y _) = y

||| A stage's key index (its primary key on (__xact, __o)): a load's statements read one transaction's rows by it.
export
stageKeyIndex : InputStage r -> QualIdent
stageKeyIndex = (.keyIndex)

||| Each relation input as the program's lock statement reads it (Lower.Locks' InputAt): its stage's rows of this
||| transaction, each attribute its staged column. A sum attribute's parts are staged positionally, so a lock key over
||| one is no column of the stage: Locks refuses it as it refuses a field no input holds.
export
lockInputs : LoadStages r -> List (Name, InputAt r)
lockInputs ls = map (\x => (x.param, StagingTableRows x.table x.heading.attributes)) (forget ls.inputs)
