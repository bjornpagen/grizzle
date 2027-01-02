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
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Sql
import Grizzle.Logical.Sql
import Grizzle.Logical.Claim
import Grizzle.Logical.Write
import Grizzle.Logical.SumCell
import Grizzle.Check.Catalogue
import Grizzle.Schema.Names
import Grizzle.Schema.Env
import Grizzle.Program
import Grizzle.Plan.Rel
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.ConstraintName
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

||| One attribute of a relation input as it is staged: its columns (name and base type, in COPY order), how a row
||| of the stage under an alias reads it back (Lower.LoadLaws' StagedAttr, its cell and its domain's checks), and how
||| the load's lock statement frames it (Lower.Locks' StagedLockField).
public export
record StagedColumns (0 r : Roster) where
  constructor MkStagedColumns
  columns : List (SqlIdent, SqlType)
  attr : SqlIdent -> StagedAttr
  lockField : StagedLockField r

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
  staged : List (StagedColumns r)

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

-- Whether a staged scalar type has a binary COPY form on CopyCheck (only money has none; inet and cidr stream via
-- PostgreSQL's network_recv binary format, a root-level vector streams via CopyCheck's binary vector writer, and a sum
-- arm's vector stages as text[] cast back to vector(d)).
checkCopyBinary : JsonPath -> CatalogRender r -> SqlIdent -> ScalarTy r -> Outcome ()
checkCopyBinary at render col t = case t of
  TyMoney => refuseNoBinary at render col t
  TySearch _ => refuseNoBinary at render col t
  _ => Done ()

-- Recursive staging layout for a sum type (1-level or nested arbitrarily deep):
-- - DirectArmField col sqlTy fieldTy: staged as `sqlTy[]` (fixed built-in element OID), read straight as `u.c__<i>`;
-- - VectorArmField col d: staged as `text[]` (fixed built-in TEXTOID = 25, because pgvector's `vector` is an extension
--   type without a fixed built-in element OID for binary array COPY), read back as
--   `(u.c__<i>)::__grizzle__shared__extensions.vector(d)` via PostgreSQL's explicit I/O cast (`vector_in`, exact
--   IEEE-754 binary32 round-trip);
-- - SetArmField col enumDomain fieldTy: staged as `text[]` (fixed built-in TEXTOID = 25), cast back to `enumDomain[]`;
-- - NestedSumField nested: a nested sum recursively flattened into flat 1-D arrays (`int2[]` for its tag followed by
--   each slotted arm's flattened field arrays), rebuilt inside its enclosing arm's composite.
mutual
  data StagedArmField : (0 r : Roster) -> Type where
    DirectArmField : (col : SqlIdent) -> (sqlTy : SqlType) -> (fieldTy : ScalarTy r) -> StagedArmField r
    VectorArmField : (col : SqlIdent) -> (dimensions : Bits32) -> (fieldTy : ScalarTy r) -> StagedArmField r
    SetArmField    : (col : SqlIdent) -> (enumDomain : QualIdent) -> (fieldTy : ScalarTy r) -> StagedArmField r
    NestedSumField : (nested : StagedSumTree r) -> StagedArmField r

  record StagedArm (0 r : Roster) where
    constructor MkStagedArm
    code : Nat
    slot : SqlIdent
    composite : QualIdent
    fields : List (StagedArmField r)

  record StagedSumTree (0 r : Roster) where
    constructor MkStagedSumTree
    cell : SumCell r
    tagCol : SqlIdent
    arms : List (StagedArm r)

isNestedArmField : StagedArmField r -> Bool
isNestedArmField (NestedSumField _) = True
isNestedArmField _ = False

fieldLeadCol : StagedArmField r -> SqlIdent
fieldLeadCol (DirectArmField col _ _) = col
fieldLeadCol (VectorArmField col _ _) = col
fieldLeadCol (SetArmField col _ _) = col
fieldLeadCol (NestedSumField inner) = inner.tagCol

mutual
  sumTreeHasNested : StagedSumTree r -> Bool
  sumTreeHasNested (MkStagedSumTree _ _ arms) = armsHaveNested arms

  armsHaveNested : List (StagedArm r) -> Bool
  armsHaveNested [] = False
  armsHaveNested (MkStagedArm _ _ _ fs :: as) = fieldsHaveNested fs || armsHaveNested as

  fieldsHaveNested : List (StagedArmField r) -> Bool
  fieldsHaveNested [] = False
  fieldsHaveNested (NestedSumField _ :: _) = True
  fieldsHaveNested (_ :: fs) = fieldsHaveNested fs

mutual
  sumTreeColumns : Bool -> StagedSumTree r -> List (SqlIdent, SqlType)
  sumTreeColumns isNested (MkStagedSumTree _ tagCol arms) =
    (tagCol, if isNested then TyArray (TyBuiltin TInt2) else TyBuiltin TInt2) :: armsColumns arms

  armsColumns : List (StagedArm r) -> List (SqlIdent, SqlType)
  armsColumns [] = []
  armsColumns (MkStagedArm _ _ _ fs :: as) = fieldsColumns fs ++ armsColumns as

  fieldsColumns : List (StagedArmField r) -> List (SqlIdent, SqlType)
  fieldsColumns [] = []
  fieldsColumns (DirectArmField col sqlTy _ :: fs) = (col, TyArray sqlTy) :: fieldsColumns fs
  fieldsColumns (VectorArmField col _ _ :: fs) = (col, TyArray (TyBuiltin TText)) :: fieldsColumns fs
  fieldsColumns (SetArmField col _ _ :: fs) = (col, TyArray (TyBuiltin TText)) :: fieldsColumns fs
  fieldsColumns (NestedSumField inner :: fs) = sumTreeColumns True inner ++ fieldsColumns fs

mutual
  armAllArrayCols : StagedArm r -> List SqlIdent
  armAllArrayCols (MkStagedArm _ _ _ fs) = fieldsArrayCols fs

  armsArrayCols : List (StagedArm r) -> List SqlIdent
  armsArrayCols [] = []
  armsArrayCols (a :: as) = armAllArrayCols a ++ armsArrayCols as

  fieldsArrayCols : List (StagedArmField r) -> List SqlIdent
  fieldsArrayCols [] = []
  fieldsArrayCols (DirectArmField col _ _ :: fs) = col :: fieldsArrayCols fs
  fieldsArrayCols (VectorArmField col _ _ :: fs) = col :: fieldsArrayCols fs
  fieldsArrayCols (SetArmField col _ _ :: fs) = col :: fieldsArrayCols fs
  fieldsArrayCols (NestedSumField (MkStagedSumTree _ tagCol arms) :: fs) = (tagCol :: armsArrayCols arms) ++ fieldsArrayCols fs

mutual
  sumTreeLockField : StagedSumTree r -> StagedLockField r
  sumTreeLockField (MkStagedSumTree _ tagCol arms) = StagedSumField tagCol (armsLockFields arms)

  armsLockFields : List (StagedArm r) -> List (Nat, List (ScalarTy r, StagedLockField r))
  armsLockFields [] = []
  armsLockFields (MkStagedArm code _ _ fs :: as) = (code, fieldsLockFields fs) :: armsLockFields as

  fieldsLockFields : List (StagedArmField r) -> List (ScalarTy r, StagedLockField r)
  fieldsLockFields [] = []
  fieldsLockFields (DirectArmField col _ fty :: fs) = (fty, StagedScalarField col) :: fieldsLockFields fs
  fieldsLockFields (VectorArmField col _ fty :: fs) = (fty, StagedScalarField col) :: fieldsLockFields fs
  fieldsLockFields (SetArmField col _ fty :: fs) = (fty, StagedScalarField col) :: fieldsLockFields fs
  fieldsLockFields (NestedSumField inner@(MkStagedSumTree c _ _) :: fs) = (TySum c.sumSlot, sumTreeLockField inner) :: fieldsLockFields fs

-- The checks of a named domain, from the installation's objects.
checksOf : List DomainObj -> QualIdent -> List NamedCheck
checksOf ds q = case findFirst (\d => d.name == q) ds of
  Found d => d.checks
  Missing => []

conjAll : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjAll x xs = foldl (EBinOp OpAnd) x xs

singleElemOk : SqlIdent -> SqlIdent -> SqlExpr 0 NotNull
singleElemOk a col =
  let arr = ECol a col in
  EBinOp OpAnd
    (EBinOp OpEq (EFnCall (Catalog FnCardinality) [arr]) (ELit (LitInt 1)))
    (EBinOp OpEq (EFnCall (Catalog FnNumNulls) [EArrayFirst arr]) (ELit (LitInt 0)))

numberedFrom : Nat -> List a -> List (Nat, a)
numberedFrom _ [] = []
numberedFrom k (x :: xs) = (k, x) :: numberedFrom (S k) xs

-- Unnest alias for arm rebuilding: LowerAlias 40 at depth 0 (preserving existing 1-level sum goldens),
-- disjoint LowerAlias (4000 + d) for nested sums so inner and outer unnest aliases never shadow.
armUnnestAlias : Nat -> SqlIdent
armUnnestAlias Z = spell (LowerAlias 40)
armUnnestAlias (S d) = spell (LowerAlias (4000 + cast d))

mutual
  buildSumTree : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List (SumCell (rosterOf (envOf cs)))
              -> JsonPath -> SqlIdent -> Nat -> SumCell (rosterOf (envOf cs)) -> Nat
              -> Outcome (StagedSumTree (rosterOf (envOf cs)), Nat)
  buildSumTree _ _ _ _ _ Z c _ = ice (Missed (LookupDecl (MkDeclPath DeclSum c.sum)))
  buildSumTree cs render cells at name (S fuel) c next =
    let tagCol = spell (FenceColumn (cast next))
        slottedArms = concatMap (\a => case a of { Fieldless _ => []; Slotted t s => [(t.code, s)] }) (neToList c.arms) in
    mapOutcome (\(arms, after) => (MkStagedSumTree c tagCol arms, after))
      (buildArms cs render cells at name fuel (S next) slottedArms)

  buildArms : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List (SumCell (rosterOf (envOf cs)))
           -> JsonPath -> SqlIdent -> Nat -> Nat -> List (Nat, ArmSlot (rosterOf (envOf cs)))
           -> Outcome (List (StagedArm (rosterOf (envOf cs))), Nat)
  buildArms _ _ _ _ _ _ k [] = Done ([], k)
  buildArms cs render cells at name fuel k ((code, s) :: rest) =
    andThen (buildFields cs render cells at name fuel k (neToList s.fields)) (\(fs, k') =>
      mapOutcome (\(more, k'') => (MkStagedArm code s.slot s.composite fs :: more, k''))
        (buildArms cs render cells at name fuel k' rest))

  buildFields : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List (SumCell (rosterOf (envOf cs)))
             -> JsonPath -> SqlIdent -> Nat -> Nat -> List (Name, Typed (rosterOf (envOf cs)))
             -> Outcome (List (StagedArmField (rosterOf (envOf cs))), Nat)
  buildFields _ _ _ _ _ _ j [] = Done ([], j)
  buildFields cs render cells at name fuel j ((_, t) :: more) =
    andThen (buildField cs render cells at name fuel j t.ty) (\(sf, j') =>
      mapOutcome (\(xs, j'') => (sf :: xs, j''))
        (buildFields cs render cells at name fuel j' more))

  buildField : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List (SumCell (rosterOf (envOf cs)))
            -> JsonPath -> SqlIdent -> Nat -> Nat -> ScalarTy (rosterOf (envOf cs))
            -> Outcome (StagedArmField (rosterOf (envOf cs)), Nat)
  buildField cs render cells at name fuel j ty = case ty of
    TyRefinement d => scalarField (refinementBaseTy cs (MkDecl d)) ty
    TyEnum _ => Done (DirectArmField (spell (FenceColumn (cast j))) (TyBuiltin TInt2) ty, S j)
    TySet sl =>
      andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames (TyEnum sl))) (\dom =>
        Done (SetArmField (spell (FenceColumn (cast j))) dom ty, S j))
    TySum d => case findFirst (\c => c.sumSlot == d) cells of
      Found innerC => mapOutcome (\(tree, j') => (NestedSumField tree, j')) (buildSumTree cs render cells at name fuel innerC j)
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclSum (render.catSpell.slotName d))))
    other => scalarField other other
    where
      scalarField : ScalarTy (rosterOf (envOf cs)) -> ScalarTy (rosterOf (envOf cs))
                 -> Outcome (StagedArmField (rosterOf (envOf cs)), Nat)
      scalarField (TyVector d _) origTy = Done (VectorArmField (spell (FenceColumn (cast j))) d origTy, S j)
      scalarField (TySet sl) origTy =
        andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames (TyEnum sl))) (\dom =>
          Done (SetArmField (spell (FenceColumn (cast j))) dom origTy, S j))
      scalarField baseTy origTy =
        andThen (checkCopyBinary at render name baseTy) (\() =>
          Done (DirectArmField (spell (FenceColumn (cast j))) (sqlTypeOf render.catSpell render.sqlNames baseTy) origTy, S j))

mutual
  -- Rebuilds an arm's array from its fields' staged lead arrays zipped; nested sum fields rebuild recursively inside
  -- the SELECT over `u` using their unnested int2 tag column and outer stage alias `a`.
  rebuildArmArray : Nat -> SqlIdent -> QualIdent -> List (StagedArmField r) -> SqlExpr 0 NotNull
  rebuildArmArray _ _ comp [] = EArray (TyNamed comp) []
  rebuildArmArray depth a comp (f0 :: rest) =
    let u = armUnnestAlias depth
        allFs = f0 :: rest
        outs = map (\(i, _) => spell (FenceColumn (cast i))) (numberedFrom 0 allFs)
        row = ECast (ERow (readArmField depth a u 0 f0 ::: readArmFields depth a u 1 rest)) (TyNamed comp) in
    EArraySubquery (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr row DerivedLabel ::: [])
      [FromUnnest (ECol a (fieldLeadCol f0) ::: map (ECol a . fieldLeadCol) rest) u (FnCols outs)] NoWhere [] NoHaving)) [] NoLimit NoOffset)

  readArmField : Nat -> SqlIdent -> SqlIdent -> Nat -> StagedArmField r -> SqlExpr 0 NotNull
  readArmField _ _ u i (DirectArmField _ _ _) = ECol u (spell (FenceColumn (cast i)))
  readArmField _ _ u i (VectorArmField _ d _) = ECast (ECol u (spell (FenceColumn (cast i)))) (TyVector d)
  readArmField _ _ u i (SetArmField _ dom _) = ECast (ECol u (spell (FenceColumn (cast i)))) (TyArray (TyNamed dom))
  readArmField depth a u i (NestedSumField inner) =
    rebuildSumCell (S depth) a (ECol u (spell (FenceColumn (cast i)))) inner

  readArmFields : Nat -> SqlIdent -> SqlIdent -> Nat -> List (StagedArmField r) -> List (SqlExpr 0 NotNull)
  readArmFields _ _ _ _ [] = []
  readArmFields depth a u i (f :: fs) = readArmField depth a u i f :: readArmFields depth a u (S i) fs

  slotMatches : Nat -> SqlIdent -> SqlIdent -> List (StagedArm r) -> List (Integer, SqlExpr 0 NotNull)
  slotMatches _ _ _ [] = []
  slotMatches depth a sl (MkStagedArm code armSlot comp fs :: rest) =
    if armSlot == sl
      then (natToInteger code, rebuildArmArray depth a comp fs) :: slotMatches depth a sl rest
      else slotMatches depth a sl rest

  rebuildCellSlot : Nat -> SqlIdent -> SqlExpr 0 NotNull -> List (StagedArm r) -> CellSlot -> SqlExpr 0 NotNull
  rebuildCellSlot depth a tagged arms csl =
    case slotMatches depth a csl.slot arms of
      [] => EArray (TyNamed csl.composite) []
      [(_, expr)] => expr
      ((c0, e0) :: more) =>
        ECaseSimple tagged ((ELit (LitInt c0), e0) ::: map (\(c, e) => (ELit (LitInt c), e)) more) (EArray (TyNamed csl.composite) [])

  rebuildCellSlots : Nat -> SqlIdent -> SqlExpr 0 NotNull -> List (StagedArm r) -> List CellSlot -> List (SqlExpr 0 NotNull)
  rebuildCellSlots _ _ _ _ [] = []
  rebuildCellSlots depth a tagged arms (csl :: rest) =
    rebuildCellSlot depth a tagged arms csl :: rebuildCellSlots depth a tagged arms rest

  rebuildSumRaw : Nat -> SqlIdent -> SqlExpr 0 NotNull -> StagedSumTree r -> SqlExpr 0 NotNull
  rebuildSumRaw depth a tagged (MkStagedSumTree c _ arms) =
    ECast (ERow (ECast tagged (TyNamed c.tagDomain) ::: rebuildCellSlots depth a tagged arms c.cellSlots))
      (TyNamed c.composite)

  rebuildSumCell : Nat -> SqlIdent -> SqlExpr 0 NotNull -> StagedSumTree r -> SqlExpr 0 NotNull
  rebuildSumCell depth a tagged t@(MkStagedSumTree c _ _) = ECast (rebuildSumRaw depth a tagged t) (TyNamed c.domain)

-- An arm's staged arrays (recursively including nested sums) hold no element unless the tag is the arm's code.
untaggedEmptyArm : SqlIdent -> SqlExpr 0 NotNull -> StagedArm r -> List (SqlExpr 0 NotNull)
untaggedEmptyArm a tagged arm =
  case map (\c => EBinOp OpEq (EFnCall (Catalog FnCardinality) [ECol a c]) (ELit (LitInt 0))) (armAllArrayCols arm) of
    [] => []
    (e :: es) => [EBinOp OpOr (EBinOp OpEq tagged (ELit (LitInt (natToInteger arm.code)))) (conjAll e es)]

-- `untaggedEmptyArm` of each arm of a slot arms share: exactly the arrays `rebuildCellSlot` leaves out of the cell.
sharedUntaggedEmpty : SqlIdent -> SqlExpr 0 NotNull -> List (StagedArm r) -> CellSlot -> List (SqlExpr 0 NotNull)
sharedUntaggedEmpty a tagged arms csl =
  case filter (\arm => arm.slot == csl.slot) arms of
    sharing@(_ :: _ :: _) => concatMap (untaggedEmptyArm a tagged) sharing
    _ => []

-- When an arm containing a nested sum is tagged, each of its lead array columns must hold one non-null element at [1]
-- so rebuilding never casts NULL into an inner sum's NOT NULL domain.
armNestedPresent : SqlIdent -> SqlExpr 0 NotNull -> StagedArm r -> List (SqlExpr 0 NotNull)
armNestedPresent a tagged arm =
  if any isNestedArmField arm.fields
    then case map (singleElemOk a . fieldLeadCol) arm.fields of
      [] => []
      (e :: es) => [EBinOp OpOr (EBinOp OpNeq tagged (ELit (LitInt (natToInteger arm.code)))) (conjAll e es)]
    else []

mutual
  -- Domain checks for a staged sum tree in PostgreSQL's check order (tag domain, nested sums' domains, then own arms
  -- check), paired with a summary predicate asserting every check of this tree holds (so an enclosing sum's guard stays
  -- linear in nesting depth while guaranteeing no invalid inner sum ever reaches an unguarded domain cast).
  sumTreeChecks : List DomainObj -> List SumObject -> (isRoot : Bool) -> (depth : Nat)
               -> (active : SqlExpr 0 NotNull) -> (a : SqlIdent) -> (tagged : SqlExpr 0 NotNull)
               -> StagedSumTree r
               -> (List (QualIdent, SqlIdent, SqlExpr 0 NotNull), SqlExpr 0 NotNull)
  sumTreeChecks domains sumObjs isRoot depth active a tagged t@(MkStagedSumTree c _ arms) =
    let tagChecks = checksOf domains c.tagDomain
        armsChecks = concatMap (\o => case o of { SumDomain d => if d.name == c.domain then d.checks else []; _ => [] }) sumObjs
        ownTags = if isRoot
          then map (\k => (c.tagDomain, k.name, checkExpr tagged k.pred)) tagChecks
          else map (\k => (c.tagDomain, k.name, ECase ((active, checkExpr tagged k.pred) ::: []) (ELit (LitBool True)))) tagChecks
        (childChecks, childOks) = armsNestedChecks domains sumObjs isRoot depth active a tagged arms
        raw = rebuildSumRaw depth a tagged t
        tagOk = map (\k => checkExpr tagged k.pred) tagChecks in
    if isRoot && not (sumTreeHasNested t)
      then
        let guard = case tagOk of { [] => ELit (LitBool True); (x :: xs) => conjAll x xs }
            own = map (\k => (c.domain, k.name, ECase ((guard, conjAll (checkExpr raw k.pred) (concatMap (sharedUntaggedEmpty a tagged arms) c.cellSlots)) ::: []) (ELit (LitBool False)))) armsChecks
            summary = case map (\(_, _, p) => p) own of { [] => guard; (x :: xs) => conjAll x xs } in
        (ownTags ++ own, summary)
      else
        let guardTerms = tagOk ++ concatMap (untaggedEmptyArm a tagged) arms ++ concatMap (armNestedPresent a tagged) arms ++ childOks
            guard = case guardTerms of { [] => ELit (LitBool True); (x :: xs) => conjAll x xs }
            own = map (\k =>
                    let checked = ECase ((guard, checkExpr raw k.pred) ::: []) (ELit (LitBool False)) in
                    (c.domain, k.name, if isRoot then checked else ECase ((active, checked) ::: []) (ELit (LitBool True)))) armsChecks
            summary = case map (\(_, _, p) => p) own of
              [] => if isRoot then guard else ECase ((active, guard) ::: []) (ELit (LitBool True))
              (x :: xs) => conjAll x xs in
        (ownTags ++ childChecks ++ own, summary)

  armsNestedChecks : List DomainObj -> List SumObject -> Bool -> Nat -> SqlExpr 0 NotNull -> SqlIdent -> SqlExpr 0 NotNull
                  -> List (StagedArm r)
                  -> (List (QualIdent, SqlIdent, SqlExpr 0 NotNull), List (SqlExpr 0 NotNull))
  armsNestedChecks _ _ _ _ _ _ _ [] = ([], [])
  armsNestedChecks domains sumObjs isRoot depth active a tagged (MkStagedArm code _ _ fs :: rest) =
    let (cs1, ok1) = fieldsNestedChecks domains sumObjs isRoot depth active a tagged code fs
        (cs2, ok2) = armsNestedChecks domains sumObjs isRoot depth active a tagged rest in
    (cs1 ++ cs2, ok1 ++ ok2)

  fieldsNestedChecks : List DomainObj -> List SumObject -> Bool -> Nat -> SqlExpr 0 NotNull -> SqlIdent -> SqlExpr 0 NotNull
                    -> Nat -> List (StagedArmField r)
                    -> (List (QualIdent, SqlIdent, SqlExpr 0 NotNull), List (SqlExpr 0 NotNull))
  fieldsNestedChecks _ _ _ _ _ _ _ _ [] = ([], [])
  fieldsNestedChecks domains sumObjs isRoot depth active a tagged armCode (NestedSumField inner@(MkStagedSumTree _ innerTagCol _) :: fs) =
    let baseActive = conjAll (EBinOp OpEq tagged (ELit (LitInt (natToInteger armCode)))) [singleElemOk a innerTagCol]
        innerActive = if isRoot then baseActive else ECase ((active, baseActive) ::: []) (ELit (LitBool False))
        (cs1, ok1) = sumTreeChecks domains sumObjs False (S depth) innerActive a (EArrayFirst (ECol a innerTagCol)) inner
        (cs2, ok2) = fieldsNestedChecks domains sumObjs isRoot depth active a tagged armCode fs in
    (cs1 ++ cs2, ok1 :: ok2)
  fieldsNestedChecks domains sumObjs isRoot depth active a tagged armCode (_ :: fs) =
    fieldsNestedChecks domains sumObjs isRoot depth active a tagged armCode fs

-- A staged sum (1-level or arbitrarily nested): its tag column, then for each arm with fields one array column per
-- leaf field (`c__<n>` from `next`, recursively flattening nested sums into `int2[]` tags and 1-D arm field arrays),
-- the rebuilt cell, its prepass domain checks (never casting into an unvalidated domain), and its lock field descriptor.
sumStaged : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List DomainObj -> List SumObject
         -> List (SumCell (rosterOf (envOf cs))) -> JsonPath -> SqlIdent -> SumCell (rosterOf (envOf cs)) -> Nat
         -> Outcome (StagedColumns (rosterOf (envOf cs)), Nat)
sumStaged cs render domains sumObjs cells at name c next =
  andThen (buildSumTree cs render cells at name (S (length cells)) c next) (\(tree, after) =>
    let columns = sumTreeColumns False tree
        lockF = sumTreeLockField tree
        attr = \a =>
          let tagged = ECol a tree.tagCol
              cell = rebuildSumCell 0 a tagged tree
              (checks, _) = sumTreeChecks domains sumObjs True 0 (ELit (LitBool True)) a tagged tree in
          StagedSum cell checks in
    Done (MkStagedColumns columns attr lockF, after))

-- Checks that every element of a staged `int2[]` set column satisfies its enumeration domain's live-codes check
-- (no NULL element, every code live in the enumeration's codebook): `raw <@ ARRAY[<live codes>]::int2[]`.
setElementChecks : List DomainObj -> QualIdent -> SqlExpr 0 NotNull -> List (QualIdent, SqlIdent, SqlExpr 0 NotNull)
setElementChecks domains enumDom raw = concatMap one (checksOf domains enumDom)
  where
    one : NamedCheck -> List (QualIdent, SqlIdent, SqlExpr 0 NotNull)
    one (MkNamedCheck cname (PredCheck (EEqAny EDomainValue liveArr))) = [(enumDom, cname, EBinOp OpContainedBy raw liveArr)]
    one _ = []

-- One input attribute's staged columns, from column number `next` for a sum's parts.
attrStaged : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List DomainObj -> List SumObject -> List (SumCell (rosterOf (envOf cs)))
          -> JsonPath -> Attribute (rosterOf (envOf cs)) -> Nat -> Outcome (StagedColumns (rosterOf (envOf cs)), Nat)
attrStaged cs render domains sumObjs cells at a next = andThen (attrCol a) (\col => case a.attributeTy of
  TyRefinement d =>
    andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames a.attributeTy)) (\dom =>
      let baseTy = refinementBaseTy cs (MkDecl d) in
      case baseTy of
        TySet sl =>
          andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames (TyEnum sl))) (\enumDom =>
            let attr = \al =>
                  let raw = ECol al col
                      elemChecks = setElementChecks domains enumDom raw
                      casted = ECast raw (TyArray (TyNamed enumDom))
                      elemGuard = case map (\(_, _, h) => h) elemChecks of
                                    [] => ELit (LitBool True)
                                    (x :: xs) => conjAll x xs
                      domChecks = map (\c => (dom, c.name, ECase ((elemGuard, checkExpr casted c.pred) ::: []) (ELit (LitBool False)))) (checksOf domains dom) in
                  StagedSum (ECast casted (TyNamed dom)) (elemChecks ++ domChecks) in
            Done (MkStagedColumns [(col, TyArray (TyBuiltin TInt2))] attr (StagedScalarField col), next))
        _ =>
          andThen (checkCopyBinary at render col baseTy) (\() =>
            let base = sqlTypeOf render.catSpell render.sqlNames baseTy in
            Done (MkStagedColumns [(col, base)] (\al => StagedDomain (ECol al col) dom) (StagedScalarField col), next)))
  TyRange (RangeRefined sl rb _) =>
    andThen (checkCopyBinary at render col a.attributeTy) (\() =>
    andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames (TyRefinement sl))) (\dom =>
    andThen (rangeRefinementCheck cs (MkDecl sl) rb) (\mp =>
      let colTy = TyBuiltin (rangeBuiltin rb) in
      case mp of
        Nothing => Done (MkStagedColumns [(col, colTy)] (\al => StagedBuiltin (ECol al col)) (StagedScalarField col), next)
        Just pr => case identName "predicate" of
          IsIdentName predTag =>
            let predName = domainCheckIdent (declIdent (envOf cs) (MkDecl sl)) predTag in
            Done (MkStagedColumns [(col, colTy)] (\al => StagedSum (ECol al col) [(dom, predName, checkExpr (ECol al col) pr)]) (StagedScalarField col), next)
          NotIdentName _ => ice (Unadmitted (AdmittedName WholeInstallation)))))
  TyEnum _ =>
    andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames a.attributeTy)) (\dom =>
      Done (MkStagedColumns [(col, TyBuiltin TInt2)] (\al => StagedDomain (ECol al col) dom) (StagedScalarField col), next))
  TySet sl =>
    andThen (domainOf (sqlTypeOf render.catSpell render.sqlNames (TyEnum sl))) (\enumDom =>
      let attr = \al =>
            let raw = ECol al col in
            StagedSum (ECast raw (TyArray (TyNamed enumDom))) (setElementChecks domains enumDom raw) in
      Done (MkStagedColumns [(col, TyArray (TyBuiltin TInt2))] attr (StagedScalarField col), next))
  TySum d => case findFirst (\c => c.sumSlot == d) cells of
    Found c => sumStaged cs render domains sumObjs cells at col c next
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclSum (render.catSpell.slotName d))))
  other =>
    andThen (checkCopyBinary at render col other) (\() =>
      Done (MkStagedColumns [(col, sqlTypeOf render.catSpell render.sqlNames other)] (\al => StagedBuiltin (ECol al col)) (StagedScalarField col), next)))

-- Every attribute of a heading staged, in heading order.
headingStaged : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> List DomainObj -> List SumObject -> List (SumCell (rosterOf (envOf cs)))
             -> JsonPath -> List (Attribute (rosterOf (envOf cs))) -> Nat -> Outcome (List (StagedColumns (rosterOf (envOf cs))))
headingStaged _ _ _ _ _ _ [] _ = Done []
headingStaged cs render ds so cells at (a :: as) next =
  andThen (attrStaged cs render ds so cells at a next) (\(sc, next') => mapOutcome (sc ::) (headingStaged cs render ds so cells at as next'))

-- Canonical per-column encoding for content-addressed staging table and key hashes.
stageColsText : List (SqlIdent, SqlType) -> String
stageColsText = concatMap (\(c, ty) => identText c ++ "\t" ++ printType ty ++ "\n")

-- A stage table's name: its content the program, the input it stages, and its staged column definitions.
stageObj : DeclPath -> Name -> List (SqlIdent, SqlType) -> Obj
stageObj p param cols =
  Content StagingTable (contentOf StagingTable (bytesFromUtf8
    ("stage\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n" ++ param.text ++ "\n" ++ stageColsText cols)))

-- A stage's key's name, content-named beside its table (a schema holds one index of a name).
stageKeyObj : DeclPath -> Name -> List (SqlIdent, SqlType) -> Obj
stageKeyObj p param cols =
  Content StagingTable (contentOf StagingTable (bytesFromUtf8
    ("stage-key\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n" ++ param.text ++ "\n" ++ stageColsText cols)))

-- A stage's DDL: UNLOGGED, keyed by (__xact, __o), every column NOT NULL.
stageTable : RootName -> QualIdent -> SqlIdent -> List (StagedColumns r) -> Outcome TableObj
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

-- The parameter stage's name and its key's, content-named by the program and its scalar parameter columns.
paramsObj, paramsKeyObj : DeclPath -> List (SqlIdent, SqlType) -> Obj
paramsObj p cols =
  Content StagingTable (contentOf StagingTable (bytesFromUtf8
    ("params\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n" ++ stageColsText cols)))
paramsKeyObj p cols =
  Content StagingTable (contentOf StagingTable (bytesFromUtf8
    ("params-key\n" ++ schemaText p.declName.schema ++ "\n" ++ p.declName.name.userNameText ++ "\n" ++ stageColsText cols)))

-- The parameter stage: its DDL (UNLOGGED, keyed by its transaction, a NOT NULL column a scalar parameter, of the
-- write function's parameter's type), the stage its guards read (a parameter its column under the alias), and the
-- apply function's fill of its one row.
paramsStageOf : CatalogRender r -> DeclPath -> List (ParamKey, SqlIdent, ScalarTy r) -> (TableObj, Stage r, ParamsFill)
paramsStageOf render p scalars =
  let root = render.sqlNames.root
      cols = map (\(i, (n, v, t)) => (n, v, spell (FenceColumn (cast i)), sqlTypeOf render.catSpell render.sqlNames t)) (numbered 0 scalars)
      colDefs = map (\(_, _, c, ty) => (c, ty)) cols
      table = spellIn (InternalsSchema root) (paramsObj p colDefs)
      ref = Internals root (paramsObj p colDefs)
      key = spellIn (InternalsSchema root) (paramsKeyObj p colDefs)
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
            -> TypeObjects -> TotalMap QualName ImportTarget -> (overParams : Bool) -> WriteIR (rosterOf (envOf cs))
            -> Outcome (LoadStages (rosterOf (envOf cs)))
loadStagesOf cs render rowType objs lawImports overParams w =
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
              stages = MkStages documentCol ordinalCol settledCol render stageOf paramsStage lawImports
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
        let cols = concatMap (.columns) staged
            o = stageObj w.path n cols
            k = stageKeyObj w.path n cols in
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
||| transaction, each attribute paired with its staged lock field (base column for scalars/refinements/enumerations,
||| flattened tag and arm arrays for sums and nested sums).
export
lockInputs : LoadStages r -> List (Name, InputAt r)
lockInputs ls =
  map (\x => (x.param, StagingTableRows x.table (zipWith (\a, sc => (a, sc.lockField)) x.heading.attributes x.staged)))
    (forget ls.inputs)
