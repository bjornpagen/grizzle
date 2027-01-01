module Grizzle.Lower.Locks

-- The lock statement of a write or apply function (architecture v6 sections 2.3 and 2.14).
--
-- Analysis.Robust proved the catalogue robust against READ COMMITTED under its lock plan and gives, per program, the
-- lock takes of that plan: one per lock group, each in one mode, either a whole relation or a keyed group whose keys
-- are made of terms (a parameter, a relation input's field, a claim, a typed constant, or a column of a read split out
-- before the lock). This module writes, for each take,
-- the SELECT that answers its lock ids inside the function (`takeSql`); Robust's `orderLocks` builds every LockKey
-- from those SELECTs itself and mints the proof, indexed by the robust plan and the function's own path, so no lock
-- statement carries wrong ids or another program's proof.
--
-- A lock id is the first 8 bytes of the SHA-256 of the lock group's 32-byte tag followed by each key term's framed
-- binary value (a variable-width form length-framed by int4send, a fixed-width one as itself), cast to int8
-- (PostgreSQL 18+ casts bytea to int8, big-endian). Binary send forms make the id independent of every setting
-- (TimeZone, DateStyle, client_encoding) and injective per type: text as its UTF-8 bytes (equality under C.UTF-8 is
-- bytewise), numeric through trim_scale (1.0 and 1.00 are one key, one lock), timestamptz as its microseconds; a key
-- constant goes through its slot's form, so it locks the same key as the equal run-time value. A whole-relation
-- lock's id is its tag's first 8 bytes, a constant. Two keys whose ids collide share a lock: a false wait, never a
-- lost one. The statement takes each id once, in its strongest mode, in ascending id order alone, the one order every
-- call shares.
--
-- Upstream surface (the owning lanes' names): Analysis.Robust and Analysis.LockId (C-LOCKS): RobustPlan, ProgramIx cat dp, LockTake,
-- TakeTarget, TakeSql, orderLocks, InstallationLocks, lockPointOf. Analysis.Catalogue: LockGroupRef, GroupId,
-- ConstraintRef, RelRef, GroupKey and its slot-typed KeyTerm (`KeyParam | KeyBatchField | KeyClaim | KeyConst PgText | KeyFromRead Nat
-- String`). Analysis.SummaryGraph: LockMode. Sql.PlPgSql (C-DATA): LockKey, LockStatement ev dp { keys, 0
-- ordered, advice }. Sql.Ast: the catalog functions the lock ids call. Name: Alias, UserColumn, Fixed
-- XactColumn, identName.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Desc.Interface
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import public Grizzle.Plan.Dml
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.LockTable
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Send
import Grizzle.Schema.Names

%default total

------------------------------------------------------------------------------------------------------------------------
-- Where a function receives its inputs

||| How a staging table's attribute is read by a lock statement:
||| - StagedScalarField col: a built-in, refinement or enumeration column staged directly at its base type under `col`;
||| - StagedSumField tagCol arms: a sum staged as its int2 tag (`tagCol`, scalar at root or 1-element array when nested)
|||   and its slotted arms (each arm's tag code and its fields' types and staged array representations).
public export
data StagedLockField : (0 r : Roster) -> Type where
  StagedScalarField : (col : SqlIdent) -> StagedLockField r
  StagedSumField    : (tagCol : SqlIdent) -> (arms : List (Nat, List (ScalarTy r, StagedLockField r))) -> StagedLockField r

||| How a write or apply function receives one input of its program, as Lower.Program lays its signature out: a scalar
||| input is one parameter; a call's relation input is one parameter, an array of its heading's row type (ROW-ABI, `rows`
||| its attributes in the row type's order); a load's relation input is a staging table whose rows of this transaction are
||| the input, each attribute paired with its staged lock field.
public export
data InputAt : (0 r : Roster) -> Type where
  ScalarParam : (param : SqlIdent) -> (ty : ScalarTy r) -> InputAt r
  RowsArray : (param : SqlIdent) -> (fields : List1 (Attribute r)) -> InputAt r
  StagingTableRows : (table : QualIdent) -> (fields : List (Attribute r, StagedLockField r)) -> InputAt r

||| The function's signature as the lock statement reads it: each program input by name, and each claim's type. Claims
||| are no parameters: the prologue set them, the function copied them into `grizzle_w.claims`, and a claim's value is
||| its accessor's.
public export
record Signature (0 r : Roster) where
  constructor MkSignature
  inputs : List (String, InputAt r)
  ||| Each claim by name: its STABLE fail-closed accessor over `grizzle_w.claims` (Name's `ClaimAccessor WriterClaims`,
  ||| spelled in the internals schema) and its type.
  claims : List (String, (QualIdent, ScalarTy r))
  ||| A refinement type's base type, its declaration's (Schema.Env's refinementSig): every slot has one.
  refinedBase : Slot r KRefinement -> ScalarTy r
  ||| A lock key slot's type, from its spelling (the analysis catalogue holds a key's slot types as spellings, as it
  ||| reads them back from JSON): the installation's type of that spelling, or none.
  slotType : TypeSpelling -> Lookup (ScalarTy r)
  ||| The installation's sums' cell layouts, which a sum-typed value's binary form reads (Scalar.Send).
  layout : SumLayout r
  ||| The installation's speller: a type's names, for its SQL spelling and an internal error's payload.
  speller : RosterSpell r
  ||| The installation's names: a type's SQL spelling (Scalar.Sql's sqlTypeOf) for a key constant's typed literal,
  ||| which goes through the same frame as a run-time value of the slot, so both lock one key, and the helpers a frame
  ||| calls (a text's utf8_bytes).
  names : SqlNames
  ||| The split reads filled before the lock point, by their place among the write's split reads: each column its
  ||| field and the local array it is filled into, in its heading's order. A key term computed by a read
  ||| (`KeyFromRead n col`) reads split read n's rows here, its locals unnested together.
  reads : List (Nat, List1 (Attribute r, SqlIdent))
  ||| Resolves `(constraint, rel, guardGroup)` for a Tier-2 `UniqueExisting` take: the relation's SQL table name,
  ||| the guard group's lead columns `(colIdent, ty)` on `rel` in group-key order, and the secondary unique index's
  ||| columns `(colIdent, ty)` on `rel` in key order.
  uniqueLookup : ConstraintRef -> QualName -> QualName
              -> Lookup (QualIdent, NonEmpty (SqlIdent, ScalarTy r), NonEmpty (SqlIdent, ScalarTy r))

------------------------------------------------------------------------------------------------------------------------
-- Lock ids (canonical implementation in Grizzle.Analysis.LockId)

||| The 32-byte tag of a lock group (re-exported from Analysis.LockId so all lock id hashing has one owner).
export
groupTag : LockGroupRef -> Digest
groupTag = Grizzle.Analysis.LockId.groupTag

-- Each failure here is the pipeline's defect (Robust named an input, field or claim the signature does not hold, a
-- key mixed two relation inputs, or a key term's type has no binary key form): an ICE naming the lock group.
lockIce : LockGroupRef -> (Subject -> Fault) -> Ice
lockIce ref fault = MkIce InLowerLocks (fault (groupSubject ref))
  where
    groupSubject : LockGroupRef -> Subject
    groupSubject (KeyedGroup (Declared q)) = SubjectDecl (MkDeclPath DeclLockGroup q)
    groupSubject (KeyedGroup (ConstraintKey _)) = WholeInstallation
    groupSubject (KeyedGroup (GrainOf q _)) = SubjectDecl (MkDeclPath DeclLockGroup q)
    groupSubject (KeyedGroup (StoredKey q)) = SubjectRelation q
    groupSubject (KeyedGroup (UniqueKey _)) = WholeInstallation
    groupSubject (KeyedGroup (UniqueExisting _ q _)) = SubjectRelation q
    groupSubject (WholeRelation (MkRelRef q)) = SubjectRelation q

||| A value's frame as a lock key holds it: Scalar.Sql's frameSql, the one frame every digest of a value reads (its
||| binary form, Scalar.Send, after its length as an 8-byte big-endian word), so a lock key and a framedSha256 of one
||| value frame it alike. A refinement type keys by its base type (the signature's `refinedBase`); a type with no binary
||| form has none, and a lock key over it is an ICE (Robust keys lock groups by keys, whose types the checker admits).
keyFrame : Signature r -> ScalarTy r -> SqlExpr 0 NotNull -> Lookup (SqlExpr 0 NotNull)
keyFrame sig (TyRefinement d) e = mapLookup (\s => frameSql sig.speller sig.names s e) (sendTyOf sig.layout (sig.refinedBase d))
keyFrame sig ty e = mapLookup (\s => frameSql sig.speller sig.names s e) (sendTyOf sig.layout ty)

------------------------------------------------------------------------------------------------------------------------
-- One key binding's SELECT

export
rowsAlias : SqlIdent
rowsAlias = spell (Alias 0)

||| The rows a key binding reads its terms from (Analysis.LockId.keySourceOf, the one its footprint counts), or the
||| internal error of a key over two sources.
export
keyFromOf : LockGroupRef -> GroupKey -> Either Ice KeyFrom
keyFromOf ref k = case keySourceOf k of
  KeyAlong f => Right f
  KeyMixes _ _ => Left (lockIce ref (Rejected KeyFromMixedSources))

colIdent : LockGroupRef -> AttrName -> Either Ice SqlIdent
colIdent _ c = Right (spell (attrColumn c))

||| A key slot's type, from its spelling: one the installation has none of is the pipeline's defect.
slotTypeOf : LockGroupRef -> Signature r -> TypeSpelling -> Either Ice (ScalarTy r)
slotTypeOf ref sig t = case sig.slotType t of
  Found ty => Right ty
  Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm t)))

||| A key term's value, of its key slot's type: a parameter, a field or a claim of another type is refused here.
export
keyValueExpr : {p : Nat} -> LockGroupRef -> Signature r -> (t : TypeSpelling) -> KeyTerm t -> Either Ice (SqlExpr p NotNull)
keyValueExpr ref sig t term = case term of
  KeyConst lit => slotTypeOf ref sig t >>= \ty => case ty of
    TyEnum d => case sig.names.enumCode (sig.speller.slotName d) lit.raw of
      Found n => Right (ECast (ELit (LitInt (natToInteger n))) (sqlTypeOf sig.speller sig.names ty))
      Missing => Left (lockIce ref (Missed . LookupMember MCodebookEntry))
    _ => Right (ELit (LitTyped (sqlTypeOf sig.speller sig.names ty) lit))
  KeyParam name => case lookupAssoc name sig.inputs of
    Found (ScalarParam p pty) => slot pty (EVar p)
    Found _ => Left (lockIce ref (Missed . LookupMember MParameter))
    Missing => Left (lockIce ref (Missed . LookupMember MParameter))
  KeyClaim name => case lookupAssoc name sig.claims of
    Found (accessor, cty) => slot cty (EFnCall (Installed (Named accessor)) [])
    Missing => Left (lockIce ref (Missed . LookupMember MBinding))
  KeyFromRead n col => case lookupAssoc n sig.reads of
    Found fs => fieldTerm (map fst (forget fs)) col
    Missing => Left (lockIce ref (Missed . LookupMember MRead))
  KeyTxUtcDate => slot TyDate txUtcDateSql
  KeyBatchField input field => case lookupAssoc input sig.inputs of
    Found (RowsArray _ fs) => fieldTerm (forget fs) field
    Found (StagingTableRows _ fs) => case findFirst (\(a, _) => attrNameText a.attributeName == field) fs of
      Found (spec, StagedScalarField col) => slot spec.attributeTy (ECol rowsAlias col)
      Found _ => Left (lockIce ref (Missed . LookupMember MField))
      Missing => Left (lockIce ref (Missed . LookupMember MField))
    Found (ScalarParam _ _) => Left (lockIce ref (Missed . LookupMember MParameter))
    Missing => Left (lockIce ref (Missed . LookupMember MParameter))
  where
    slot : ScalarTy r -> SqlExpr p NotNull -> Either Ice (SqlExpr p NotNull)
    slot found e = let f = spellIn sig.speller found in
      if f == t then Right e else Left (lockIce ref (\_ => Mistyping (TermType t f)))
    fieldTerm : List (Attribute r) -> String -> Either Ice (SqlExpr p NotNull)
    fieldTerm fs field = case findFirst (\a => attrNameText a.attributeName == field) fs of
      Found spec => do
        c <- colIdent ref spec.attributeName
        slot spec.attributeTy (ECol rowsAlias c)
      Missing => Left (lockIce ref (Missed . LookupMember MField))

-- Length-frames a bytea expression `b` as `int8send(octet_length(b)::int8) || b`, matching Scalar.Sql.frameSql.
lengthFrame : SqlExpr 0 NotNull -> SqlExpr 0 NotNull
lengthFrame b =
  EBinOp OpConcat
    (EFnCall (Catalog FnInt8Send) [ECast (EFnCall (Catalog FnOctetLength) [b]) (TyBuiltin TInt8)])
    b

-- Guards that a staged array column holds one non-null element at index 1.
arraySingleOk : SqlIdent -> SqlIdent -> SqlExpr 0 NotNull
arraySingleOk alias col =
  let arr = ECol alias col in
  EBinOp OpAnd
    (EBinOp OpEq (EFnCall (Catalog FnCardinality) [arr]) (ELit (LitInt 1)))
    (EBinOp OpEq (EFnCall (Catalog FnNumNulls) [EArrayFirst arr]) (ELit (LitInt 0)))

stagedFieldLeadCol : StagedLockField r -> SqlIdent
stagedFieldLeadCol (StagedScalarField col) = col
stagedFieldLeadCol (StagedSumField tagCol _) = tagCol

conjAll : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjAll x xs = foldl (EBinOp OpAnd) x xs

-- Frames a staged sum (top-level when `nested = False`, inside an arm array when `nested = True`) directly from its
-- staged base columns without casting into any domain, producing bytes identical to Scalar.Sql.frameSql on every valid
-- sum value while never raising a domain CHECK violation or evaluating to NULL on invalid staged rows before prepass.
mutual
  frameStagedField : Signature r -> SqlIdent -> ScalarTy r -> StagedLockField r -> Lookup (SqlExpr 0 NotNull)
  frameStagedField sig alias ty (StagedScalarField col) =
    keyFrame sig ty (EArrayFirst (ECol alias col))
  frameStagedField sig alias _ (StagedSumField tagCol arms) =
    frameStagedSum sig alias True tagCol arms

  frameStagedArmFields : Signature r -> SqlIdent -> List (ScalarTy r, StagedLockField r) -> Lookup (List (SqlExpr 0 NotNull))
  frameStagedArmFields _ _ [] = Found []
  frameStagedArmFields sig alias ((ty, sf) :: rest) =
    case (frameStagedField sig alias ty sf, frameStagedArmFields sig alias rest) of
      (Found e, Found es) => Found (e :: es)
      _ => Missing

  frameStagedArms : Signature r -> SqlIdent -> List (Nat, List (ScalarTy r, StagedLockField r))
                 -> Lookup (List (SqlExpr 0 NotNull, SqlExpr 0 NotNull))
  frameStagedArms _ _ [] = Found []
  frameStagedArms sig alias ((code, fs) :: rest) =
    case (frameStagedArmFields sig alias fs, frameStagedArms sig alias rest) of
      (Found es, Found more) =>
        let payload = case (es, map (arraySingleOk alias . stagedFieldLeadCol . snd) fs) of
              (e :: esRest, g :: gsRest) =>
                ECase ((conjAll g gsRest, foldl (EBinOp OpConcat) e esRest) ::: []) (ELit (LitBytes emptyBytes))
              _ => ELit (LitBytes emptyBytes) in
        Found ((ELit (LitInt (natToInteger code)), payload) :: more)
      _ => Missing

  frameStagedSum : Signature r -> SqlIdent -> (nested : Bool) -> SqlIdent
                -> List (Nat, List (ScalarTy r, StagedLockField r)) -> Lookup (SqlExpr 0 NotNull)
  frameStagedSum sig alias nested tagCol arms =
    let tagExpr = if nested then EArrayFirst (ECol alias tagCol) else ECol alias tagCol
        tagBytes = EFnCall (Catalog FnInt2Send) [tagExpr] in
    case frameStagedArms sig alias arms of
      Missing => Missing
      Found [] => Found (lengthFrame tagBytes)
      Found (w :: ws) =>
        Found (lengthFrame (EBinOp OpConcat tagBytes (ECaseSimple tagExpr (w ::: ws) (ELit (LitBytes emptyBytes)))))

-- A term's framed binary value, framed by its key slot's type: a parameter, a field or a claim of another type is
-- refused here, never framed by its own type into another lock id. A staged sum attribute frames directly from its
-- staged tag and arm arrays, matching Scalar.Sql.frameSql byte for byte without casting into any domain before prepass.
termExpr : LockGroupRef -> Signature r -> (t : TypeSpelling) -> KeyTerm t -> Either Ice (SqlExpr 0 NotNull)
termExpr ref sig t term@(KeyBatchField input field) = case lookupAssoc input sig.inputs of
  Found (StagingTableRows _ fs) =>
    slotTypeOf ref sig t >>= \ty =>
    case findFirst (\(a, _) => attrNameText a.attributeName == field) fs of
      Found (spec, sf) =>
        let f = spellIn sig.speller spec.attributeTy in
        if f /= t then Left (lockIce ref (\_ => Mistyping (TermType t f)))
        else case sf of
          StagedScalarField col => case keyFrame sig ty (ECol rowsAlias col) of
            Found b => Right b
            Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))
          StagedSumField tagCol arms => case sendTyOf sig.layout ty of
            Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))
            Found _ => case frameStagedSum sig rowsAlias False tagCol arms of
              Found b => Right b
              Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))
      Missing => Left (lockIce ref (Missed . LookupMember MField))
  _ => slotTypeOf ref sig t >>= \ty => keyValueExpr ref sig t term >>= \e => case keyFrame sig ty e of
    Found b => Right b
    Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))
termExpr ref sig t term = slotTypeOf ref sig t >>= \ty => keyValueExpr ref sig t term >>= \e => case keyFrame sig ty e of
  Found b => Right b
  Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))

-- `unnest(p__1) AS g__0(f1, …)`, a relation input's row array unnested into its columns, or the staging table's rows of this
-- transaction.
export
keyFromItems : {p : Nat} -> LockGroupRef -> Signature r -> KeyFrom -> Either Ice (List (FromItem p), (WhereClause p))
keyFromItems _ _ NoRows = Right ([], NoWhere)
keyFromItems ref sig (RowsOf input) = case lookupAssoc input sig.inputs of
  Found (RowsArray p fs) => do
    cols <- traverse (\f => colIdent ref f.attributeName) (forget fs)
    Right ([FromUnnest (EVar p ::: []) rowsAlias (FnCols cols)], NoWhere)
  Found (StagingTableRows t _) =>
    Right ( [FromTable (Named t) rowsAlias]
          , whereHolds (EBinOp OpEq (ECol rowsAlias (spell (Fixed XactColumn)))
                                   (EFnCall (Catalog FnPgCurrentXactId) [])) )
  _ => Left (lockIce ref (Missed . LookupMember MParameter))
keyFromItems ref sig (ReadOf n) = case lookupAssoc n sig.reads of
  Found fs => do
    cols <- traverse (\(f, _) => colIdent ref f.attributeName) (forget fs)
    Right ([FromUnnest (map (\(_, v) => EVar v) fs) rowsAlias (FnCols cols)], NoWhere)
  Missing => Left (lockIce ref (Missed . LookupMember MRead))

-- One binding: `SELECT <id> [FROM <rows>]`.
bindingCore : LockGroupRef -> Digest -> Signature r -> GroupKey -> Either Ice (SelectCore 0)
bindingCore ref tag sig key@(MkGroupKey (MkNonEmpty k0 ks) (t0 :& rest)) = do
  from <- keyFromOf ref key
  p <- termExpr ref sig k0 t0
  ps <- traverse (\(k ** t) => termExpr ref sig k t) (keyTermsOf rest)
  let parts = MkNonEmpty p ps
  (items, filter) <- keyFromItems ref sig from
  Right (MkSelectCore SelectAll (SelectExpr (lockIdExpr tag parts) DerivedLabel ::: []) items filter [] NoHaving)

addWhere : WhereClause p -> SqlExpr p NotNull -> WhereClause p
addWhere NoWhere e = whereHolds e
addWhere (WhereExpr (t ::: ts)) e = WhereExpr (t ::: (ts ++ [Holds e]))

-- Existing secondary-unique values under a held Tier-1 declared lock group:
-- `SELECT <lockIdExpr tag uCols> FROM [rows,] <rel> AS g__1 WHERE [fromFilter AND] g__1.<lead_i> = <val_i>`.
existingBindingCore : LockGroupRef -> Digest -> Signature r -> ConstraintRef -> QualName -> QualName -> GroupKey -> Either Ice (SelectCore 0)
existingBindingCore ref tag sig con rel g key = do
  (tblQual, leadCols, uCols) <- case sig.uniqueLookup con rel g of
    Found x => Right x
    Missing => Left (lockIce ref (\_ => Missed (LookupDecl (MkDeclPath DeclRelation rel))))
  from <- keyFromOf ref key
  gVals <- traverse (\(k ** t) => keyValueExpr ref sig k t) (keyTermsOf key.terms)
  let tblAlias = spell (Alias 1)
  uParts <- traverse (\(col, ty) => case keyFrame sig ty (ECol tblAlias col) of
              Found b => Right b
              Missing => Left (lockIce ref (\_ => Mistyping (NoBinaryForm (spellIn sig.speller ty))))) (neToList uCols)
  uPartsNe <- case neFromList uParts of
    HasElements ne => Right ne
    EmptyList => Left (lockIce ref (LengthsDiffer PairArguments))
  let leadList = neToList leadCols
  if length leadList /= length gVals
    then Left (lockIce ref (LengthsDiffer PairArguments))
    else do
      let eqs = zipWith (\(col, _), v => EBinOp OpEq (ECol tblAlias col) v) leadList gVals
      (items, filter0) <- keyFromItems ref sig from
      let combinedWhere = foldl addWhere filter0 eqs
      Right (MkSelectCore SelectAll (SelectExpr (lockIdExpr tag uPartsNe) DerivedLabel ::: [])
               (items ++ [FromTable (Named tblQual) tblAlias]) combinedWhere [] NoHaving)

selectOf : SelectBody 0 -> SelectStmt 0
selectOf body = MkSelectStmt [] body [] NoLimit NoOffset

||| The SELECT answering one take's lock ids: a whole-relation lock's constant id, or one row per key binding (UNION
||| ALL), a row per input row for a key over a relation input. A take that cannot be bound under the signature is
||| unresolved (Robust's `orderLocks` turns it into `LockUnresolved`, an ICE here).
takeSql : Signature r -> LockTake -> TakeSql
takeSql sig take = case go take.target of
    Left (MkIce _ fault) => TakeUnresolved fault
    Right sel => TakeSelect sel
  where
    go : TakeTarget -> Either Ice (SelectStmt 0)
    go (RelationTake r) =
      Right (selectOf (BodySingle (MkSelectCore SelectAll
        (SelectExpr (ECast (ELit (LitInt (firstInt8 (Grizzle.Analysis.LockId.groupTag (WholeRelation r))))) (TyBuiltin TInt8)) DerivedLabel
          ::: [])
        [] NoWhere [] NoHaving)))
    go (GroupTake g@(UniqueExisting con rel guardGrp) bindings) = do
      let ref = KeyedGroup g
      let tys = bindings.neHead.keyTys
      if all (\b => b.keyTys == tys) (neToList bindings) then Right () else
        Left (lockIce ref (LengthsDiffer PairArguments))
      let tag = Grizzle.Analysis.LockId.groupTag ref
      c <- existingBindingCore ref tag sig con rel guardGrp bindings.neHead
      cs <- traverse (existingBindingCore ref tag sig con rel guardGrp) bindings.neTail
      Right (selectOf (case cs of
        [] => BodySingle c
        (d :: ds) => BodyUnion UnionAll c (d ::: ds)))
    go (GroupTake g bindings) = do
      let ref = KeyedGroup g
      -- every key of one group at one list of slot types, so the unframed fixed-width parts stay injective
      let tys = bindings.neHead.keyTys
      if all (\b => b.keyTys == tys) (neToList bindings) then Right () else
        Left (lockIce ref (LengthsDiffer PairArguments))
      c <- bindingCore ref (Grizzle.Analysis.LockId.groupTag ref) sig bindings.neHead
      cs <- traverse (bindingCore ref (Grizzle.Analysis.LockId.groupTag ref) sig) bindings.neTail
      Right (selectOf (case cs of
        [] => BodySingle c
        (d :: ds) => BodyUnion UnionAll c (d ::: ds)))

------------------------------------------------------------------------------------------------------------------------
-- The lock statement

||| The installation's evidence, the one every program leaving the compiler is typed by: its lock statements are the
||| robust plan's order for each program, run under no advice (each key SELECT reads only constants, parameters and the
||| function's own variables: no relation, so nothing for a plan to choose), and every other statement's advice is its
||| plan's (Plan.Dml.PlanAdvised, minted only by the planner's projections; bug class B10).
public export
installationEvidence : RobustPlan cat -> Evidence
installationEvidence rp = MkEvidence (\dp, ks, a => (InstallationLocks rp dp ks, a = noAdvice)) PlanAdvised

||| A bundle's evidence (Compile.Pipeline's coordinated migration): every write function of its installations ordered by
||| its own installation's robust plan (Analysis.LockId's BundleLocks), its lock statements under no advice, and its
||| statements' advice each one's plan's (Plan.Dml.PlanAdvised), as in each installation.
public export
bundleEvidence : Evidence
bundleEvidence = MkEvidence (\dp, ks, a => (BundleLocks dp ks, a = noAdvice)) PlanAdvised

||| An installation's evidence carried to its bundle's: each lock proof kept as its own plan's.
export
toBundle : (0 rp : RobustPlan cat) -> Carry (installationEvidence rp) Grizzle.Lower.Locks.bundleEvidence
toBundle rp = MkCarry (\(o, none) => (OwnPlan o, none)) (\u => u)

||| A program's lock statement. Robust's `orderLocks` builds every LockKey itself from this module's SELECT for exactly
||| that take (`takeSql`), so a key list with the wrong ids cannot be built, and mints the proof indexed by the robust
||| plan and this function's own path. The printed statement takes each lock id once, in its strongest mode, in
||| ascending id order alone: one global order for every call, so no advisory wait cycle exists whatever the ranks or
||| id collisions (a collision costs a false wait). Every write and apply function has one; its keys are empty when the
||| plan needs no lock for the program. An unresolved take is an ICE.
export
lockStatement : (rp : RobustPlan cat) -> {dp : DeclPath} -> (ix : ProgramIx cat dp) -> Signature r
             -> Either Ice (PlPgSql.LockStatement (installationEvidence rp) dp)
lockStatement rp ix sig =
  if all (\r => fst r < lockPointOf rp ix) sig.reads
    then case orderLocks rp ix (takeSql sig) of
      LocksOrdered keys ordered => Right (MkLockStatement keys ownEntries noAdvice (ordered, Refl))
      LockUnresolved at fault => Left (MkIce InLowerLocks fault)
    else Left (MkIce InLowerLocks (Rejected KeyReadAfterLock (SubjectDecl dp)))
