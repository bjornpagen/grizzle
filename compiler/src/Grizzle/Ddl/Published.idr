||| An installation's cross-installation objects, read off its checked publications and the bundle's import contracts
||| (Neon barrier-1 verdicts Q1-Q3, Q5): a publisher reads its own relation through a source view its publisher role
||| owns, one per publication in its published schema; a consumer's import role is offered SELECT on the source view of
||| each publication it imports (the imported columns alone), and the consumer reads it through one barrier view per
||| principal and import in its imports schema, owned by its import role and read by that principal's read role alone.
||| No role of one installation holds a privilege on another installation's relation, and no principal holds one on
||| another principal's view.
|||
||| For external consumers not migrated in the same bundle (`not (elem recRoot bundleRoots)`), the publisher emits a
||| per-(publisher, consumer) NOLOGIN offer role `o__<publisher>__<consumer>` holding `USAGE WITH GRANT OPTION` on its
||| published schema, `SELECT (<cols>) WITH GRANT OPTION` on each source view offered to that consumer, and (for closed
||| insert-only base tables only) `USAGE` + `REFERENCES (<pk>)` so an independent consumer installer inheriting the
||| offer role can grant its own importer role and lay native cross-installation foreign keys without touching the
||| publisher's role or migration history. Conversely, a consumer importing from an external catalog issues plain
||| `GRANT SELECT` (`GrantExternalSelect`, no `actingFor <publisher>__publisher`) through its inherited offer role.
module Grizzle.Ddl.Published

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Sql
import Grizzle.Logical.Rel
import Grizzle.Logical.SumCell
import Grizzle.Logical.Build
import Grizzle.Analysis.Storage
import Grizzle.Check.Catalogue
import Grizzle.Check.Program
import Grizzle.Check.Codebook
import Grizzle.Check.Installation
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.ExternalCatalog
import Grizzle.Check.Published
import Grizzle.Desc.Interface
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Outcomes
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName

%default total

-- Where a name is read from: a relation's layer or its own name (or a publication's), or an imported relation's
-- attribute, each named under the relation it belongs to. A publication's columns are the checked catalogue's, names
-- by construction.
data NameSource : Type where
  LayerOf : QualName -> NameSource
  NameOf : QualName -> NameSource
  AttributeOf : QualName -> PublishedColumn -> NameSource

-- The name rule's verdict on a name read under relation `q`: an author's name, or an internal error.
verdict : QualName -> IdentNameCheck -> Outcome IdentName
verdict _ (IsIdentName u) = Done u
verdict q (NotIdentName _) = Internal (MkIce InDdlPublished (Unadmitted (AdmittedName (SubjectRelation q))))

-- A name the checker admitted as an author's; one that is none reaching DDL is an internal error.
admitted : NameSource -> Outcome IdentName
admitted (LayerOf q) = verdict q (identName q.schema.schemaText)
admitted (NameOf q) = verdict q (identName q.name.userNameText)
admitted (AttributeOf q a) = verdict q (identName (attrNameText a.columnName))

-- A view reading `columns` of `source`, aliased `g`, as themselves, each by its own name.
projecting : SqlIdent -> QualIdent -> NonEmpty IdentName -> SelectStmt 0
projecting g source columns =
  let item = \c => SelectExpr (ECol g (spell (UserColumn c))) (Labelled (spell (UserColumn c)))
      MkNonEmpty c cs = columns in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item c ::: map item cs) [FromTable (Named source) g] NoWhere [] NoHaving))
    [] NoLimit NoOffset

-- An installation's SqlNames for spelling declared types and reading enumeration codes in barrier view conversions.
sqlNamesFor : SchemaEnv -> (QualName -> Lookup PriorSumLayout) -> RootName -> Codebook -> SqlNames
sqlNamesFor env priorSums r cb = MkSqlNames r named (enumCodeOf cb) priorSums (\_, _ => Missing) InStatement
  where
    named : QualName -> QualIdent
    named q = case (pgSchemaFor env q.schema, identName q.name.userNameText) of
      (Found l, IsIdentName n) => spellIn (UserSchema l) (UserRelation n)
      _ => MkQualIdent (spell (Variable 4294967295)) (spell (Variable 4294967295))

-- A non-empty list split into its elements before the last, and its last.
initLast : a -> List a -> (List a, a)
initLast x [] = ([], x)
initLast x (y :: ys) = case initLast y ys of
  (i, l) => (x :: i, l)

-- Elements numbered from 0.
numbered : List a -> List (Nat, a)
numbered = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go i (x :: xs) = (i, x) :: go (S i) xs

-- Deduplicate schema identifiers while keeping first-seen order.
nubIdents : List SqlIdent -> List SqlIdent -> List SqlIdent
nubIdents _ [] = []
nubIdents seen (s :: ss) = if elem s seen then nubIdents seen ss else s :: nubIdents (s :: seen) ss

-- Live handles and their integer codes from a slot list, in code order.
liveHandlesOf : List Slot -> List (Nat, String)
liveHandlesOf = go 0
  where
    go : Nat -> List Slot -> List (Nat, String)
    go _ [] = []
    go k (Live h :: rest) = (k, h) :: go (S k) rest
    go k (Retired :: rest) = go (S k) rest

||| Extract the boundary physical layout (`ExternalColLayout`) of a publisher scalar type for cross-installation
||| barrier-view conversion and `grizzle.interface` export.
export
layoutOfScalar : (pubS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf pubS))) -> Nat
              -> ScalarTy (rosterOf (envOf pubS)) -> Outcome ExternalColLayout
layoutOfScalar _ _ _ Z _ = Internal (MkIce InDdlPublished (FuelRanOut FuelDerivedDepth))
layoutOfScalar pubS pubCb pubCells (S fuel) (TyEnum pEn) =
  let pQual = (spellerOf (rosterNames (envOf pubS))).slotName pEn in
  case enumCodesOf pubCb pQual of
    Found pc => Done (ExtColEnum pc.slots)
    Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration pQual)))))
layoutOfScalar pubS pubCb pubCells (S fuel) (TySet pEn) =
  let pQual = (spellerOf (rosterNames (envOf pubS))).slotName pEn in
  case enumCodesOf pubCb pQual of
    Found pc => Done (ExtColEnum pc.slots)
    Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration pQual)))))
layoutOfScalar pubS pubCb pubCells (S fuel) (TyRefinement pRef) =
  layoutOfScalar pubS pubCb pubCells fuel (refinementBaseTy pubS (MkDecl pRef))
layoutOfScalar pubS pubCb pubCells (S fuel) (TySum pSlot) =
  let pQual = (spellerOf (rosterNames (envOf pubS))).slotName pSlot in
  case findFirst (\c => c.sumSlot == pSlot) pubCells of
    Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclSum pQual))))
    Found pubCell => mapOutcome ExtColSum (traverseO (armLayout pQual) (neToList pubCell.arms))
  where
    armLayout : QualName -> ArmCell (rosterOf (envOf pubS)) -> Outcome ExternalArmLayout
    armLayout _ (Fieldless tag) = Done (MkExternalArmLayout tag.handle.text tag.code ExtFieldless)
    armLayout q (Slotted tag own) = case identObj own.slot of
      FenceColumn k =>
        mapOutcome (\fs => MkExternalArmLayout tag.handle.text tag.code (ExtSlotted (cast k) fs))
          (traverseO (\(fn, fty) => mapOutcome (MkPair fn.text) (layoutOfScalar pubS pubCb pubCells fuel fty.ty)) (neToList own.fields))
      _ => Internal (MkIce InDdlPublished (Unadmitted (AdmittedName (SubjectDecl (MkDeclPath DeclSum q)))))
layoutOfScalar _ _ _ _ _ = Done ExtColPlain

-- Pair every live handle of the publisher's enumeration slots with its live code in the consumer's codebook.
codePairs : QualName -> List Slot -> EnumCodes -> Outcome (List (Nat, Nat))
codePairs conEnum pubSlots conCodes = traverseO (\(pc, h) => pair pc (codeOf conCodes h)) (liveHandlesOf pubSlots)
  where
    pair : Nat -> Lookup Nat -> Outcome (Nat, Nat)
    pair pc code = case code of
      Found cc => Done (pc, cc)
      Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration conEnum)))))

-- Convert an enumeration expression of `pubSlots` into the consumer's domain `conQual` (`conCodes`), preserving
-- handles even when publisher and consumer codebooks diverge due to retired slots.
-- When `bareColumn` is True and all live codes match, returns `expr` uncast (preserving B-tree index pushdown on
-- enum keys); inside a sum arm composite (`bareColumn = False`), always casts to `conQual` so the consumer's arm
-- composite has exact type `conQual`.
convertEnum : Bool -> QualName -> List Slot -> EnumCodes -> QualIdent -> SqlExpr 0 NotNull
           -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
convertEnum bareColumn conEnum pubSlots conCodes conQual expr =
  andThen (codePairs conEnum pubSlots conCodes) (\pairs =>
    if all (\(a, b) => a == b) pairs
      then if bareColumn
             then Done (expr, [])
             else Done (ECast (ECast expr (TyBuiltin TInt2)) (TyNamed conQual), [conQual.schema])
      else Done (enumCase pairs, [conQual.schema]))
  where
    enumCase : List (Nat, Nat) -> SqlExpr 0 NotNull
    enumCase [] = ECast (ECast expr (TyBuiltin TInt2)) (TyNamed conQual)
    enumCase ((_, c0) :: []) = ECast (ELit (LitInt (natToInteger c0))) (TyNamed conQual)
    enumCase (p0 :: p1 :: ps) =
      let (ws, (_, lastCon)) = initLast p0 (p1 :: ps)
          subj = ECast expr (TyBuiltin TInt2)
          toWhen = \(pc, cc) => (ECast (ELit (LitInt (natToInteger pc))) (TyBuiltin TInt2),
                                 ECast (ELit (LitInt (natToInteger cc))) (TyNamed conQual))
          els = ECast (ELit (LitInt (natToInteger lastCon))) (TyNamed conQual) in
      case map toWhen ws of
        [] => els
        (w :: more) => ECaseSimple subj (w ::: more) els

-- Convert a set expression of `pubSlots` (`"Pub"."E"[]`) into the consumer's set type `"Con"."E"[]` (`conQual[]`).
-- PostgreSQL's `array_eq` / `<@` / `&&` require identical element type OIDs on both operands, so even when live codes
-- match we cast `(expr::int2[])::"Con"."E"[]`; when codebooks diverge we recode each element through `CASE` and sort
-- ascending in the consumer's codebook order so the canonical set invariant holds across non-order-preserving histories.
convertSet : QualName -> List Slot -> EnumCodes -> QualIdent -> SqlExpr 0 NotNull
          -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
convertSet conEnum pubSlots conCodes conQual expr =
  andThen (codePairs conEnum pubSlots conCodes) (\pairs =>
    let int2s = TyArray (TyBuiltin TInt2)
        target = TyArray (TyNamed conQual) in
    if all (\(a, b) => a == b) pairs
      then Done (ECast (ECast expr int2s) target, [conQual.schema])
      else
        let item = spell (Fixed LocalA)
            col = spell (Fixed LocalX)
            x = ECol item col
            mapped = mappedInt2 x pairs
            orderBy = case pairs of
                        (_ :: _ :: _) => [MkOrderItem mapped SortAsc]
                        _ => []
            recoded = EArraySubquery
                        (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr mapped DerivedLabel))
                                                       [FromUnnest (singleton (ECast expr int2s)) item (FnCols [col])] NoWhere [] NoHaving))
                           orderBy NoLimit NoOffset) in
        Done (ECast recoded target, [conQual.schema]))
  where
    mappedInt2 : SqlExpr 0 NotNull -> List (Nat, Nat) -> SqlExpr 0 NotNull
    mappedInt2 x [] = x
    mappedInt2 _ ((_, c0) :: []) = ECast (ELit (LitInt (natToInteger c0))) (TyBuiltin TInt2)
    mappedInt2 x (p0 :: p1 :: ps) =
      let (ws, (_, lastCon)) = initLast p0 (p1 :: ps)
          toWhen = \(pc, cc) => (ECast (ELit (LitInt (natToInteger pc))) (TyBuiltin TInt2),
                                 ECast (ELit (LitInt (natToInteger cc))) (TyBuiltin TInt2))
          els = ECast (ELit (LitInt (natToInteger lastCon))) (TyBuiltin TInt2) in
      case map toWhen ws of
        [] => els
        (w :: more) => ECaseSimple x (w ::: more) els

-- Convert a publisher `TySum` expression (described by `pubArms : List ExternalArmLayout`) into the consumer's `TySum`
-- domain by reconstructing each arm's composite cell in native binary SQL (`CASE ((v).c_0)::int2 WHEN <pubCode>::int2
-- THEN ROW(<conCode>::<conTag>, ...)::<conSum> ... END`). Works uniformly for both same-bundle publishers and external
-- published catalogs.
convertSumLayout : (conS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf conS))) -> SqlNames
                -> Nat -> List ExternalArmLayout -> Slot (rosterOf (envOf conS)) KSum
                -> SqlExpr 0 NotNull -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
convertSumLayout _ _ _ _ Z _ _ _ =
  Internal (MkIce InDdlPublished (FuelRanOut FuelDerivedDepth))
convertSumLayout conS conCb conCells conNs (S fuel) pubArms conSlot expr =
  let conQual = (spellerOf (rosterNames (envOf conS))).slotName conSlot in
  case findFirst (\c => c.sumSlot == conSlot) conCells of
    Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclSum conQual))))
    Found conCell =>
      andThen (traverseO (buildArm conCell) (neToList conCell.arms)) (\branches =>
        case branches of
          [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MArm) (SubjectDecl (MkDeclPath DeclSum conQual))))
          [(_, armExpr, armSchemas)] => Done (armExpr, armSchemas)
          (b0 :: b1 :: bs) =>
            let (ws, (_, lastExpr, lastSchemas)) = initLast b0 (b1 :: bs)
                subj = ECast (cellTag expr) (TyBuiltin TInt2)
                toWhen = \(pc, v, _) => (ECast (ELit (LitInt (natToInteger pc))) (TyBuiltin TInt2), v)
                allSchemas = concatMap (\(_, _, scs) => scs) (b0 :: b1 :: bs) in
            case map toWhen ws of
              [] => Done (lastExpr, lastSchemas)
              (w :: more) => Done (ECaseSimple subj (w ::: more) lastExpr, allSchemas))
  where
    convertEnumField : List Slot -> Slot (rosterOf (envOf conS)) KEnum -> SqlExpr 0 NotNull
                    -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
    convertEnumField pSlots cEn val =
      let cQual = (spellerOf (rosterNames (envOf conS))).slotName cEn in
      case enumCodesOf conCb cQual of
        Found cc => convertEnum False cQual pSlots cc (conNs.namedType cQual) val
        Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))

    convertSetField : List Slot -> Slot (rosterOf (envOf conS)) KEnum -> SqlExpr 0 NotNull
                   -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
    convertSetField pSlots cEn val =
      let cQual = (spellerOf (rosterNames (envOf conS))).slotName cEn in
      case enumCodesOf conCb cQual of
        Found cc => convertSet cQual pSlots cc (conNs.namedType cQual) val
        Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))

    convertField : ExternalColLayout -> ScalarTy (rosterOf (envOf conS)) -> SqlExpr 0 NotNull
                -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
    convertField (ExtColSum pSubArms) (TySum cSub) val =
      convertSumLayout conS conCb conCells conNs fuel pSubArms cSub val
    convertField (ExtColEnum pSlots) (TyEnum cEn) val = convertEnumField pSlots cEn val
    convertField (ExtColEnum pSlots) (TySet cEn) val = convertSetField pSlots cEn val
    convertField (ExtColEnum pSlots) (TyRefinement cRef) val =
      case refinementBaseTy conS (MkDecl cRef) of
        TyEnum cEn => convertEnumField pSlots cEn val
        TySet cEn => convertSetField pSlots cEn val
        _ => Done (val, [])
    convertField _ _ val = Done (val, [])

    buildSlot : SumCell (rosterOf (envOf conS)) -> ExternalArmLayout -> ArmCell (rosterOf (envOf conS))
             -> CellSlot -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
    buildSlot conCell pubArm conArm sl = case conArm of
      Fieldless _ => Done (EArray (TyNamed sl.composite) [], [sl.composite.schema])
      Slotted _ ownCon =>
        if ownCon.slot /= sl.slot
          then Done (EArray (TyNamed sl.composite) [], [sl.composite.schema])
          else case pubArm.fields of
            ExtFieldless => Internal (MkIce InDdlPublished (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum conCell.sum)))))
            ExtSlotted pubSlot pubFieldList =>
              let pubFields = numbered pubFieldList in
              andThen (traverseO (fieldOf pubFields pubSlot) (neToList ownCon.fields)) (\converted =>
                case converted of
                  [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MField) (SubjectDecl (MkDeclPath DeclSum conCell.sum))))
                  ((e0, sc0) :: rest) =>
                    let row = ECast (ERow (e0 ::: map fst rest)) (TyNamed sl.composite) in
                    Done (EArray (TyNamed sl.composite) [row], sl.composite.schema :: sc0 ++ concatMap snd rest))
      where
        fieldOf : List (Nat, (String, ExternalColLayout)) -> Nat
               -> (Name, Typed (rosterOf (envOf conS))) -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
        fieldOf pubFields pubSlot (fName, fCon) =
          case findFirst (\(_, (pn, _)) => pn == fName.text) pubFields of
            Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum conCell.sum)))))
            Found (pubIdx, (_, pLay)) =>
              convertField pLay fCon.ty (EFieldAccess (ESumArm expr (cellColumn pubSlot)) (cellColumn pubIdx))

    buildArm : SumCell (rosterOf (envOf conS)) -> ArmCell (rosterOf (envOf conS))
            -> Outcome (Nat, SqlExpr 0 NotNull, List SqlIdent)
    buildArm conCell conArm =
      let handle = (armHandle conArm).text in
      case findFirst (\pa => pa.handle == handle) pubArms of
        Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum conCell.sum)))))
        Found pubArm =>
          let tagExpr = tagSql conCell (armTag conArm) in
          mapOutcome (\slotPairs =>
            let rowExpr = ECast (ERow (tagExpr ::: map fst slotPairs)) (TyNamed conCell.domain)
                schemas = conCell.domain.schema :: conCell.tagDomain.schema :: concatMap snd slotPairs in
            (pubArm.code, rowExpr, schemas))
            (traverseO (buildSlot conCell pubArm conArm) conCell.cellSlots)

-- Whether a scalar type may need cross-installation conversion in a ConsumerBarrierView (a sum's composite OID,
-- an enumeration or set whose publisher/consumer codebooks or domain OIDs may diverge, or a refinement over one).
needsBoundaryCheck : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> Bool
needsBoundaryCheck _ (TySum _) = True
needsBoundaryCheck _ (TyEnum _) = True
needsBoundaryCheck _ (TySet _) = True
needsBoundaryCheck s (TyRefinement d) = case refinementBaseTy s (MkDecl d) of
  TyEnum _ => True
  TySet _ => True
  _ => False
needsBoundaryCheck _ _ = False

-- Resolve a published column's physical layout from either a same-bundle `CheckedInstallation` or an `ExternalCatalog`.
resolvePubLayouts : (RootName -> QualName -> Lookup PriorSumLayout) -> List (RootName, CheckedInstallation) -> List ExternalCatalog
                 -> ImportContract -> Outcome (String -> Outcome ExternalColLayout)
resolvePubLayouts priorSumsFor publishers externals k =
  case findFirst (\m => fst m == contractPublisher k) publishers of
    Found (_, pubInst) =>
      let pubS = installationSchema pubInst
          pubCb = installationCodebook pubInst
          pubNs = sqlNamesFor (envOf pubS) (priorSumsFor (contractPublisher k)) (contractPublisher k) pubCb in
      case findFirst (\p => declName (envOf pubS) p == contractPublication k) (declarations (envOf pubS) KPublication) of
        Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
        Found pubDecl =>
          let pubAttrs = attributes (heading (envOf pubS) (publicationRelation pubS pubDecl)) in
          mapOutcome (\pubCells => \colName =>
            case findFirst (\a => attrNameText a.attributeName == colName) pubAttrs of
              Found pa => layoutOfScalar pubS pubCb pubCells (S (length pubCells + declarationCount (envOf pubS) KRefinement)) pa.attributeTy
              Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MAttribute (SubjectRelation (contractRelation k))))))
            (sumCells pubNs pubS)
    Missing => case findFirst (\ext => ext.root == contractPublisher k) externals of
      Found ext => Done (\colName =>
        case externalColumnLayout (contractPublication k) colName ext of
          Found lay => Done lay
          Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MAttribute (SubjectRelation (contractRelation k))))))
      Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MInstallation WholeInstallation)))

-- A ConsumerBarrierView's projected select list and the consumer type schemas its expressions reference: non-sum
-- columns (and code-aligned bare enums) project directly as bare column references for full B-tree index pushdown;
-- `TySum` columns (and codebook-diverging `TyEnum` / `TySet` columns) are converted into the consumer's exact domain and
-- codebook.
projectBarrier : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation
              -> List (RootName, CheckedInstallation) -> List ExternalCatalog
              -> ImportContract -> SqlIdent -> QualIdent -> NonEmpty IdentName
              -> Outcome (SelectStmt 0, List SqlIdent)
projectBarrier priorSumsFor consumerRoot consumerInst publishers externals k alias source columns =
  let conS = installationSchema consumerInst
      conCb = installationCodebook consumerInst in
  case relationNamed conS (contractRelation k) of
    Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclRelation (contractRelation k)))))
    Found conRel =>
      let conAttrs = attributes (heading (envOf conS) conRel)
          hasChecked = any (\c => case findFirst (\a => attrNameText a.attributeName == identNameText c) conAttrs of
                                    Found a => needsBoundaryCheck conS a.attributeTy
                                    Missing => False) (neToList columns) in
      if not hasChecked
        then Done (projecting alias source columns, [])
        else
          let conNs = sqlNamesFor (envOf conS) (priorSumsFor consumerRoot) consumerRoot conCb in
          andThen (resolvePubLayouts priorSumsFor publishers externals k) (\pubLayoutOf =>
          andThen (sumCells conNs conS) (\conCells =>
          andThen (traverseO (projectOne conS conCb conCells conNs pubLayoutOf conAttrs) (neToList columns)) (\items =>
            case items of
              [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
              ((i0, sc0) :: rest) =>
                let stmt = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (i0 ::: map fst rest) [FromTable (Named source) alias] NoWhere [] NoHaving))
                                        [] NoLimit NoOffset in
                Done (stmt, nubIdents [] (sc0 ++ concatMap snd rest)))))
  where
    projectOne : (conS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf conS))) -> SqlNames
              -> (String -> Outcome ExternalColLayout) -> List (Attribute (rosterOf (envOf conS)))
              -> IdentName -> Outcome (SelectItem 0, List SqlIdent)
    projectOne conS conCb conCells conNs pubLayoutOf conAttrs col =
      let ident = spell (UserColumn col)
          raw = ECol alias ident
          name = identNameText col in
      case findFirst (\a => attrNameText a.attributeName == name) conAttrs of
        Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MAttribute (SubjectRelation (contractRelation k)))))
        Found ca => case ca.attributeTy of
          TySum cSlot =>
            andThen (pubLayoutOf name) (\lay => case lay of
              ExtColSum pubArms =>
                mapOutcome (\(e, scs) => (SelectExpr e (Labelled ident), scs))
                  (convertSumLayout conS conCb conCells conNs (S (length conCells)) pubArms cSlot raw)
              _ => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclSum (contractRelation k))))))
          TyEnum cSlot =>
            let cQual = (spellerOf (rosterNames (envOf conS))).slotName cSlot in
            andThen (pubLayoutOf name) (\lay => case (lay, enumCodesOf conCb cQual) of
              (ExtColEnum pubSlots, Found cc) =>
                mapOutcome (\(e, scs) => (SelectExpr e (Labelled ident), scs))
                  (convertEnum True cQual pubSlots cc (conNs.namedType cQual) raw)
              (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))
              _ => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual))))))
          TySet cSlot =>
            let cQual = (spellerOf (rosterNames (envOf conS))).slotName cSlot in
            andThen (pubLayoutOf name) (\lay => case (lay, enumCodesOf conCb cQual) of
              (ExtColEnum pubSlots, Found cc) =>
                mapOutcome (\(e, scs) => (SelectExpr e (Labelled ident), scs))
                  (convertSet cQual pubSlots cc (conNs.namedType cQual) raw)
              (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))
              _ => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual))))))
          TyRefinement cRef =>
            let conRefQual = conNs.namedType ((spellerOf (rosterNames (envOf conS))).slotName cRef) in
            case refinementBaseTy conS (MkDecl cRef) of
              TySet cSlot =>
                let cQual = (spellerOf (rosterNames (envOf conS))).slotName cSlot in
                andThen (pubLayoutOf name) (\lay => case (lay, enumCodesOf conCb cQual) of
                  (ExtColEnum pubSlots, Found cc) =>
                    mapOutcome (\(e, scs) => (SelectExpr (ECast e (TyNamed conRefQual)) (Labelled ident), conRefQual.schema :: scs))
                      (convertSet cQual pubSlots cc (conNs.namedType cQual) raw)
                  (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))
                  _ => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual))))))
              TyEnum cSlot =>
                let cQual = (spellerOf (rosterNames (envOf conS))).slotName cSlot in
                andThen (pubLayoutOf name) (\lay => case (lay, enumCodesOf conCb cQual) of
                  (ExtColEnum pubSlots, Found cc) =>
                    mapOutcome (\(e, scs) => (SelectExpr (ECast e (TyNamed conRefQual)) (Labelled ident), conRefQual.schema :: scs))
                      (convertEnum False cQual pubSlots cc (conNs.namedType cQual) raw)
                  (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))
                  _ => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual))))))
              _ => Done (SelectExpr raw (Labelled ident), [])
          _ => Done (SelectExpr raw (Labelled ident), [])

-- SELECT on each of a relation's columns, and USAGE on its schema, to one role. A role reading several relations of
-- one schema is given its USAGE once (`onceEach`).
reading : QualIdent -> NonEmpty IdentName -> RoleRef k -> List (GrantObj k)
reading q columns r =
  GrantUsage q.schema r :: map (\c => GrantSelect q (spell (UserColumn c)) r) (neToList columns)

-- Same as `reading`, for an independent consumer reading an external publisher's source view via an inherited offer
-- role (no `actingFor <publisher>__publisher`).
readingExternal : QualIdent -> NonEmpty IdentName -> RoleRef ImportRole -> List (GrantObj ImportRole)
readingExternal q columns r =
  GrantUsage q.schema r :: map (\c => GrantExternalSelect q (spell (UserColumn c)) r) (neToList columns)

-- Grants as objects.
granted : {k : RoleKind} -> List (GrantObj k) -> List (DbObject ev)
granted = map (DbGrant k)

-- A phase's objects deduplicated: each role once, USAGE once per (schema, role), column SELECT/REFERENCES once per
-- (table, column, role), and an RLS policy once per (table, policy name) when multiple publications share an underlying
-- table.
onceEach : List (DbObject ev) -> List (DbObject ev)
onceEach = go emptyMap emptyMap emptyMap emptyMap emptyMap
  where
    go : TotalMap SqlIdent () -> TotalMap (SqlIdent, SqlIdent) () -> TotalMap (QualIdent, SqlIdent, SqlIdent) ()
      -> TotalMap (QualIdent, SqlIdent, SqlIdent) () -> TotalMap (QualIdent, SqlIdent) ()
      -> List (DbObject ev) -> List (DbObject ev)
    go _ _ _ _ _ [] = []
    go seenR seenU seenS seenRef seenP (o@(DbRole r) :: rest) =
      if memberMap r.name seenR then go seenR seenU seenS seenRef seenP rest
      else o :: go (insertMap r.name () seenR) seenU seenS seenRef seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbGrant _ (GrantUsage s r)) :: rest) =
      let key = (s, roleIdent r) in
      if memberMap key seenU then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR (insertMap key () seenU) seenS seenRef seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbGrant _ (GrantUsageOption s r)) :: rest) =
      let key = (s, roleIdent r) in
      if memberMap key seenU then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR (insertMap key () seenU) seenS seenRef seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbGrant _ (GrantSelect q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if memberMap key seenS then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR seenU (insertMap key () seenS) seenRef seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbGrant _ (GrantSelectOption q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if memberMap key seenS then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR seenU (insertMap key () seenS) seenRef seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbGrant _ (GrantExternalSelect q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if memberMap key seenS then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR seenU (insertMap key () seenS) seenRef seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbGrant _ (GrantReferences q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if memberMap key seenRef then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR seenU seenS (insertMap key () seenRef) seenP rest
    go seenR seenU seenS seenRef seenP (o@(DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) :: rest) =
      let key = (t, n) in
      if memberMap key seenP then go seenR seenU seenS seenRef seenP rest
      else o :: go seenR seenU seenS seenRef (insertMap key () seenP) rest
    go seenR seenU seenS seenRef seenP (o :: rest) = o :: go seenR seenU seenS seenRef seenP rest

-- The publisher role's FOR SELECT RLS policy on a table a source view reads: <root>__publisher is NOBYPASSRLS, so
-- without an explicit policy PostgreSQL's RLS default-deny hides every row of an RLS-enabled table from cross-root
-- reads. Named `publisher__published__policy` in the table's constraint namespace (principals use program operations,
-- never `published`).
publisherPolicy : IdentName -> QualIdent -> RoleRef PublisherRole -> DbObject ev
publisherPolicy table base owner =
  DbRlsPolicy (MkRlsPolicyObj
    (spell (TableConstraint table (PolicyOf (identLit (userNameLit "publisher")) (identLit (userNameLit "published")))))
    base ForSelect PublisherRole ReadsAsPublisher owner (SelectUsing (ELit (LitBool True))))

||| A publication of a derived relation as its source view reads it: the derived relation's every row read as its owner
||| (Plan.Catalogue's planned publication read, its statement and the attributes it reads of each relation). Its statement
||| selects the relation's whole heading, ordered as planned (PostgreSQL 19 flattens it into the barrier view's body subplan
||| all the same, its relations there under their own aliases, so its advice re-roots there); the importer's grant is on the
||| published columns alone.
public export
record DerivedSource where
  constructor MkDerivedSource
  publication : QualName
  body : SelectStmt 0
  reads : List (QualName, List AttrName)

admittedPgLayer : SchemaEnv -> QualName -> Outcome IdentName
admittedPgLayer env q = case pgSchemaFor env q.schema of
  Found u => Done u
  Missing => admitted (LayerOf q)

-- The publisher role's grants and RLS read policy on one table a derived publication's body reads.
readsOf : SchemaEnv -> RoleRef PublisherRole -> (QualName, List AttrName) -> Outcome (List (GrantObj PublisherRole), List (DbObject ev))
readsOf env owner (q, as) =
  andThen (admittedPgLayer env q) (\layer =>
  andThen (admitted (NameOf q)) (\table =>
  case concatMap (\a => case a of { Authored u => [u]; Positional _ _ => [] }) as of
    [] => Done ([], [])
    c :: cs =>
      let base = spellIn (UserSchema layer) (UserRelation table) in
      Done (reading base (MkNonEmpty c cs) owner, [publisherPolicy table base owner])))

-- Deduplicate RootNames while preserving first-seen order.
nubRoots : List RootName -> List RootName -> List RootName
nubRoots _ [] = []
nubRoots seen (r :: rs) = if elem r seen then nubRoots seen rs else r :: nubRoots (r :: seen) rs

-- Independent consumer offer objects for one publication: for every recipient installation NOT in `bundleRoots`,
-- create `o__<publisher>__<consumer>` (deduplicated by `onceEach`), grant `USAGE WITH GRANT OPTION` on the published
-- schema and `SELECT (<col>) WITH GRANT OPTION` on `view`, plus (only when `maybeBasePk` is `Just (base, pkCols)` for
-- a `closedBasePublished` table) `USAGE` on the base table's schema and `REFERENCES (<pkCol>)` on its primary key.
externalOffersOf : RootName -> List RootName -> QualIdent -> NonEmpty IdentName
                -> Maybe (QualIdent, NonEmpty IdentName) -> NonEmpty (RootName, IdentName) -> List (DbObject ev)
externalOffersOf root bundleRoots view columns maybeBasePk recipients =
  let extConsumers = nubRoots [] (filter (\r => not (elem r bundleRoots)) (map fst (neToList recipients))) in
  concatMap oneConsumer extConsumers
  where
    oneConsumer : RootName -> List (DbObject ev)
    oneConsumer recRoot =
      let offRole = offerRole root recRoot
          viewGrants : List (GrantObj OfferRole)
          viewGrants =
            GrantUsageOption (spell (PublishedSchema root)) offRole
              :: map (\c => GrantSelectOption view (spell (UserColumn c)) offRole) (neToList columns)
          refGrants : List (GrantObj OfferRole)
          refGrants = case maybeBasePk of
            Nothing => []
            Just (base, pkCols) =>
              GrantUsage base.schema offRole
                :: map (\c => GrantReferences base (spell (UserColumn c)) offRole) (neToList pkCols) in
      DbRole (offerRoleObj root recRoot) :: granted (viewGrants ++ refGrants)

-- Construct a `ViewObj` as `Barrierless` when `want == Barrierless` and `allowsBarrierless sec query = True`;
-- otherwise construct it as `Barriered`.
mkPublishedView : QualIdent -> (sec : ViewSecurity) -> (want : ViewBarrier) -> ViewOwner sec -> SelectStmt 0 -> ViewObj
mkPublishedView name sec Barrierless owner query = case checkBool (allowsBarrierless sec query) of
  IsTrue prf => MkViewObj name sec Barrierless owner query (\_ => prf)
  IsFalse _  => MkViewObj name sec Barriered owner query absurd
mkPublishedView name sec Barriered owner query = MkViewObj name sec Barriered owner query absurd

-- Whether the publisher's source view for `k` is `Barrierless` (base table or stored derived relation in a same-bundle
-- publisher, or `extPub.barrier` in an external catalog) or `Barriered`.
publisherBarrier : List (RootName, CheckedInstallation) -> List ExternalCatalog -> ImportContract -> ViewBarrier
publisherBarrier publishers externals k =
  case findFirst (\m => fst m == contractPublisher k) publishers of
    Found (_, pubInst) =>
      let pubLs = installationLogical pubInst
          pubS = schemaOf pubLs
          pubSp = storagePlanOf pubLs in
      case findFirst (\p => declName (envOf pubS) p == contractPublication k) (declarations (envOf pubS) KPublication) of
        Missing => Barriered
        Found pubDecl =>
          let r = publicationRelation pubS pubDecl
              rel = declName (envOf pubS) r in
          case definition pubS r of
            DerivedBody _ =>
              if isStored pubSp rel then
                case relationGates pubS r of
                  [] => Barrierless
                  _ :: _ => Barriered
              else Barriered
            _ => Barrierless
    Missing => case findFirst (\ext => ext.root == contractPublisher k) externals of
      Found ext => case findExternalPublication (contractPublication k) ext of
        Found extPub => extPub.barrier
        Missing => Barriered
      Missing => Barriered

-- One publication's source view at its current definition (named by its content: Check.Published.sourceViewName), in
-- its publisher's published schema, the publisher role's grants that the view's creation reads through (on its relation's
-- published columns, a stored derived table's columns, or a non-stored derived relation's underlying read tables), its
-- FOR SELECT RLS policy on each table read, and per-consumer offer roles & grants for every external recipient not in
-- `bundleRoots`.
sourceOf : RootName -> List RootName -> (s : CheckedSchema) -> StoragePlan -> List DerivedSource -> Decl (envOf s) KPublication -> Outcome (List (DbObject ev))
sourceOf root bundleRoots s sp derived p =
  let r = publicationRelation s p
      rel = declName (envOf s) r
      pub = declName (envOf s) p
      columns = neMap (Grizzle.Check.Catalogue.columnName s) (publicationColumns s p)
      owner = publisherRole root
      recs = publicationRecipients s p in
  let view = spellIn (PublishedSchema root) (Content SourceContent (sourceViewName root pub (publicationDefinition s p))) in
  case definition s r of
    DerivedBody _ =>
      if isStored sp rel then
        case relationGates s r of
          _ :: _ => Refused (neSingleton (MkRefusal (InDescription []) (NotImplemented PublicationOfGated)))
          [] =>
            andThen (admittedPgLayer (envOf s) rel) (\layer =>
            andThen (admitted (NameOf rel)) (\table =>
            -- Project the stored derived relation's whole heading (matching non-stored derived source views so
            -- CREATE OR REPLACE VIEW upgrades cleanly in place between inline and stored backing with zero 42P16),
            -- while offering SELECT only on the published columns (`columns`) and zero REFERENCES grants
            -- (`closedBasePublished` is always False for derived relations).
            let allCols = neMap (Grizzle.Check.Catalogue.columnName s) (Grizzle.Check.Catalogue.columns s r)
                base = spellIn (UserSchema layer) (UserRelation table)
                reach = reading base allCols owner
                offers = externalOffersOf root bundleRoots view columns Nothing recs
                stmt = projecting (spell (Alias 0)) base allCols in
            Done (granted reach ++ [publisherPolicy table base owner, DbView (mkPublishedView view SourceBarrierView Barrierless (PublisherOwns owner reach) stmt)] ++ offers)))
      else case findFirst (\d => d.publication == pub) derived of
        Found d =>
          andThen (mapOutcome (\xs => (concatMap Builtin.fst xs, concatMap Builtin.snd xs)) (traverseO (readsOf (envOf s) owner) d.reads)) (\(reach, policies) =>
            let offers = externalOffersOf root bundleRoots view columns Nothing recs in
            Done (granted reach ++ policies ++ [DbView (MkViewObj view SourceBarrierView Barriered (PublisherOwns owner reach) d.body absurd)] ++ offers))
        Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclPublication pub))))
    _ =>
      andThen (admittedPgLayer (envOf s) rel) (\layer =>
      andThen (admitted (NameOf rel)) (\table =>
      let base = spellIn (UserSchema layer) (UserRelation table)
          reach = reading base columns owner
          pkCols = neMap (Grizzle.Check.Catalogue.columnName s) (primaryKey s r)
          pubColNames = map identNameText (neToList columns)
          basePk = if closedBasePublished s r && all (\c => elem (identNameText c) pubColNames) (neToList pkCols)
                     then Just (base, pkCols)
                     else Nothing
          offers = externalOffersOf root bundleRoots view columns basePk recs
          stmt = projecting (spell (Alias 0)) base columns in
      Done (granted reach ++ [publisherPolicy table base owner, DbView (mkPublishedView view SourceBarrierView Barrierless (PublisherOwns owner reach) stmt)] ++ offers)))

-- One import's offer and barrier views: its import role's USAGE and SELECT on the imported columns of its publisher's
-- source view (plain `GrantExternalSelect` without `actingFor <publisher>__publisher` when the publisher is an
-- `ExternalCatalog`, or `GrantSelect` when in the same bundle), plus USAGE on any consumer type schemas named when
-- converting imported `TySum` or codebook-diverging `TyEnum` columns into the consumer's own domains and codebooks,
-- and one barrier view per principal it is offered to, named by its read edge (Check.Published.readViewName), plus its
-- law barrier view when any consumer law reads the import.
bindingsOf : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation
          -> List (RootName, CheckedInstallation) -> List ExternalCatalog -> ImportContract -> Outcome (List (DbObject ev))
bindingsOf priorSumsFor consumerRoot consumerInst publishers externals k =
  let views = barrierViews k
      isExternal = any (\ext => ext.root == contractPublisher k) externals
      pubBarrier = publisherBarrier publishers externals k in
  andThen (traverseO (admitted . AttributeOf (contractRelation k)) (contractHeading k)) (\cols =>
  case cols of
    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
    c :: cs =>
      let columns = MkNonEmpty c cs
          source = contractSource k
          owner = importRole (contractConsumer k)
          offer = if isExternal then readingExternal source columns owner else reading source columns owner in
      andThen (traverseO (oneView pubBarrier columns source owner offer) views) (\perView =>
      mapOutcome (\(lawSchemas, lawObjs) =>
        let extraUsage = map (\sc => GrantUsage sc owner) (nubIdents [] (concatMap Builtin.fst perView ++ lawSchemas)) in
        granted (offer ++ extraUsage) ++ concatMap Builtin.snd perView ++ lawObjs)
        (lawView pubBarrier columns source owner offer)))
  where
    oneView : ViewBarrier -> NonEmpty IdentName -> QualIdent -> RoleRef ImportRole -> List (GrantObj ImportRole)
           -> (u ** BarrierViewRef u k) -> Outcome (List SqlIdent, List (DbObject ev))
    oneView pubBarrier columns source owner offer (u ** v) =
      mapOutcome (\(stmt, typeSchemas) =>
        let reach = offer ++ map (\sc => GrantUsage sc owner) typeSchemas in
        (typeSchemas,
         DbView (mkPublishedView (barrierViewName v) ConsumerBarrierView pubBarrier (ImporterOwns owner reach) stmt)
         :: granted (reading (barrierViewName v) columns (principalRole (principalRead (contractConsumer k) u)))))
        (projectBarrier priorSumsFor consumerRoot consumerInst publishers externals k (barrierViewName v).name source columns)

    lawView : ViewBarrier -> NonEmpty IdentName -> QualIdent -> RoleRef ImportRole -> List (GrantObj ImportRole)
           -> Outcome (List SqlIdent, List (DbObject ev))
    lawView pubBarrier columns source owner offer = case contractLawView k of
      Nothing => Done ([], [])
      Just lv =>
        mapOutcome (\(stmt, typeSchemas) =>
          let reach = offer ++ map (\sc => GrantUsage sc owner) typeSchemas in
          (typeSchemas, [DbView (mkPublishedView lv ConsumerBarrierView pubBarrier (ImporterOwns owner reach) stmt)]))
          (projectBarrier priorSumsFor consumerRoot consumerInst publishers externals k lv.name source columns)

-- One inclusion into an import's key as its foreign key: on the child's table, named by its constraint as a native
-- inclusion's is (ConstraintName.foreignKeyIdent), onto the publisher's relation's primary key, NO ACTION, so
-- PostgreSQL refuses a child row naming no published row and a DELETE (or key change) of a published row a child names,
-- whoever runs it (23503), and a DROP of a referenced column (2BP01). Resolves the target's physical PostgreSQL schema
-- from same-bundle `publishers` or external catalogs `externals` (handling `pgSchemas` consolidation such as QTI).
referenceOf : CheckedSchema -> List (RootName, CheckedInstallation) -> List ExternalCatalog -> BundleReference -> Outcome (DbObject ev)
referenceOf consumerSchema publishers externals b =
  let target = referenceTarget b
      pubRoot = referencePublisher b
      pubLayer = case findFirst (\(r, _) => r == pubRoot) publishers of
        Found (_, pi) => admittedPgLayer (envOf (installationSchema pi)) target
        Missing => case findFirst (\ext => ext.root == pubRoot) externals of
          Found ext => case findFirst (matchesTarget target) (neToList ext.publications) of
            Found p => case p.backing of
              ExtBase _ rel _ ixs => case externalBasePgSchema rel ixs of
                Found u => Done u
                Missing => admitted (LayerOf target)
              _ => admitted (LayerOf target)
            Missing => admitted (LayerOf target)
          Missing => case findFirst (\(_, pi) => isFound (relationNamed (installationSchema pi) target)) publishers of
            Found (_, pi) => admittedPgLayer (envOf (installationSchema pi)) target
            Missing => admitted (LayerOf target) in
  andThen (admittedPgLayer (envOf consumerSchema) (referenceChild b)) (\cl =>
  andThen (admitted (NameOf (referenceChild b))) (\cn =>
  andThen pubLayer (\pl =>
  andThen (admitted (NameOf target)) (\pn =>
  andThen (admitted (NameOf (referenceConstraint b))) (\kn =>
  andThen (pairsShape (neMap (\(c, p) => (spell (UserColumn c), spell (UserColumn p))) (referencePairs b)) NoAction) (\shape =>
    Done (DbForeignKey (MkForeignKeyObj (foreignKeyIdent cn kn) (spellIn (UserSchema cl) (UserRelation cn))
                          (spellIn (UserSchema pl) (UserRelation pn)) shape))))))))
  where
    matchesTarget : QualName -> ExternalPublication -> Bool
    matchesTarget t p = case p.backing of
      ExtBase _ rel _ _ => rel == t
      ExtDerived _ _ _ => False

||| An installation's cross-installation objects, given the full set of same-bundle roots (`bundleRoots`) and external
||| published catalogs (`externals`): its publications' source views (with its publisher role, published schema, and
||| per-consumer offer roles for recipients outside `bundleRoots`), for the bundle's contracts it consumes its import
||| role, imports schema, offers (`GrantExternalSelect` for external publishers, `GrantSelect` for same-bundle
||| publishers) and barrier views, and its cross-installation foreign keys.
export
publishedObjectsWithExternal : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation
                            -> List RootName -> List (RootName, CheckedInstallation) -> List ExternalCatalog
                            -> List DerivedSource -> List ImportContract -> List BundleReference
                            -> Outcome (List (DbObject ev))
publishedObjectsWithExternal priorSumsFor root inst bundleRoots publishers externals derived contracts references =
  let ls = installationLogical inst
      s = schemaOf ls
      sp = storagePlanOf ls
      mine = filter (\k => contractConsumer k == root) contracts in
  andThen (traverseO (sourceOf root bundleRoots s sp derived) (declarations (envOf s) KPublication)) (\sources =>
  andThen (traverseO (referenceOf s publishers externals) (filter (\b => referenceConsumer b == root) references)) (\keys =>
  andThen (traverseO (bindingsOf priorSumsFor root inst publishers externals) mine) (\bound =>
  let publisher = case sources of
        [] => []
        _ :: _ => [DbRole (publisherRoleObj root), DbSchema (spell (PublishedSchema root))] ++ concat sources
      importer = case mine of
        [] => []
        _ :: _ => [DbRole (importRoleObj root), DbSchema (spell (ImportsSchema root))] ++ concat bound
  in Done (onceEach (publisher ++ importer ++ keys)))))

||| Backward-compatible same-bundle wrapper (every member in `publishers` is treated as a same-bundle root, no external
||| catalogs): produces byte-identical DDL for coordinated bundles.
export
publishedObjectsWith : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation
                    -> List (RootName, CheckedInstallation) -> List DerivedSource
                    -> List ImportContract -> List BundleReference -> Outcome (List (DbObject ev))
publishedObjectsWith priorSumsFor root inst publishers derived contracts references =
  publishedObjectsWithExternal priorSumsFor root inst (map fst publishers) publishers [] derived contracts references

export
publishedObjects : RootName -> CheckedInstallation -> List (RootName, CheckedInstallation) -> List DerivedSource
                -> List ImportContract -> List BundleReference -> Outcome (List (DbObject ev))
publishedObjects = publishedObjectsWith (\_, _ => Missing)
