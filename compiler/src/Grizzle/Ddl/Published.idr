||| An installation's cross-installation objects, read off its checked publications and the bundle's import contracts
||| (Neon barrier-1 verdicts Q1-Q3, Q5): a publisher reads its own relation through a source view its publisher role
||| owns, one per publication in its published schema; a consumer's import role is offered SELECT on the source view of
||| each publication it imports (the imported columns alone), and the consumer reads it through one barrier view per
||| principal and import in its imports schema, owned by its import role and read by that principal's read role alone.
||| No role of one installation holds a privilege on another installation's relation, and no principal holds one on
||| another principal's view.
|||
||| Each installation's objects depend only on its own and its publishers': the offer is the consumer's object (a grant
||| on its publisher's source view to the import role the consumer creates, made only for an import contract the bundle
||| check derived from the publisher's publication), so a bundle installs as every installation's own part, publishers
||| before their readers, in one transaction (Migrate.Coordinated).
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
import Grizzle.Check.Catalogue
import Grizzle.Check.Codebook
import Grizzle.Check.Installation
import Grizzle.Schema.Env
import Grizzle.Schema.Names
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
sqlNamesFor : (QualName -> Lookup PriorSumLayout) -> RootName -> Codebook -> SqlNames
sqlNamesFor priorSums r cb = MkSqlNames r named (enumCodeOf cb) priorSums (\_, _ => Missing) InStatement
  where
    named : QualName -> QualIdent
    named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
      (IsIdentName l, IsIdentName n) => spellIn (UserSchema l) (UserRelation n)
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

-- Pair every live handle of the publisher's enumeration codebook with its live code in the consumer's codebook.
-- Check.Published already verified that both installations declare the same enumeration (identical domainPin), so a
-- missing handle here is an internal error.
codePairs : QualName -> EnumCodes -> EnumCodes -> Outcome (List (Nat, Nat))
codePairs conEnum pubCodes conCodes = traverseO (\(pc, h) => pair pc (codeOf conCodes h)) (liveHandles pubCodes)
  where
    pair : Nat -> Lookup Nat -> Outcome (Nat, Nat)
    pair pc code = case code of
      Found cc => Done (pc, cc)
      Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration conEnum)))))

-- Convert an enumeration expression of `pubCodes` into the consumer's domain `conQual` (`conCodes`), preserving
-- handles even when publisher and consumer codebooks diverge due to retired slots.
-- When `bareColumn` is True and all live codes match, returns `expr` uncast (preserving B-tree index pushdown on
-- enum keys); inside a sum arm composite (`bareColumn = False`), always casts to `conQual` so the consumer's arm
-- composite has exact type `conQual`.
convertEnum : Bool -> QualName -> EnumCodes -> EnumCodes -> QualIdent -> SqlExpr 0 NotNull
           -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
convertEnum bareColumn conEnum pubCodes conCodes conQual expr =
  andThen (codePairs conEnum pubCodes conCodes) (\pairs =>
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

-- Convert a publisher `TySum` expression into the consumer's `TySum` domain by reconstructing each arm's composite
-- cell in native binary SQL (`CASE ((v).c_0)::int2 WHEN <pubCode>::int2 THEN ROW(<conCode>::<conTag>, ...)::<conSum> ... END`).
-- Arms are matched by tag handle and fields by field name, re-coding arm tags and nested enum fields across
-- independent codebooks and recursively converting nested sums, while leaving all scalar/refined fields in native
-- binary representation (zero text roundtrip, O(1) per projected row).
convertSum : (pubS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf pubS)))
          -> (conS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf conS))) -> SqlNames
          -> Nat -> Slot (rosterOf (envOf pubS)) KSum -> Slot (rosterOf (envOf conS)) KSum
          -> SqlExpr 0 NotNull -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
convertSum _ _ _ conS _ _ _ Z _ conSlot _ =
  Internal (MkIce InDdlPublished (FuelRanOut FuelDerivedDepth))
convertSum pubS pubCb pubCells conS conCb conCells conNs (S fuel) pubSlot conSlot expr =
  let conQual = (spellerOf (rosterNames (envOf conS))).slotName conSlot
      pubQual = (spellerOf (rosterNames (envOf pubS))).slotName pubSlot in
  case (findFirst (\c => c.sumSlot == pubSlot) pubCells, findFirst (\c => c.sumSlot == conSlot) conCells) of
    (Found pubCell, Found conCell) =>
      andThen (traverseO (buildArm pubCell conCell) (neToList conCell.arms)) (\branches =>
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
    (Missing, _) => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclSum pubQual))))
    (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclSum conQual))))
  where
    convertField : ScalarTy (rosterOf (envOf pubS)) -> ScalarTy (rosterOf (envOf conS)) -> SqlExpr 0 NotNull
                -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
    convertField (TySum pSub) (TySum cSub) val =
      convertSum pubS pubCb pubCells conS conCb conCells conNs fuel pSub cSub val
    convertField (TyEnum pEn) (TyEnum cEn) val =
      let pQual = (spellerOf (rosterNames (envOf pubS))).slotName pEn
          cQual = (spellerOf (rosterNames (envOf conS))).slotName cEn in
      case (enumCodesOf pubCb pQual, enumCodesOf conCb cQual) of
        (Found pc, Found cc) => convertEnum False cQual pc cc (conNs.namedType cQual) val
        (Missing, _) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration pQual)))))
        (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))
    convertField _ _ val = Done (val, [])

    buildSlot : SumCell (rosterOf (envOf conS)) -> ArmCell (rosterOf (envOf pubS)) -> ArmCell (rosterOf (envOf conS))
             -> CellSlot -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
    buildSlot conCell pubArm conArm sl = case conArm of
      Fieldless _ => Done (EArray (TyNamed sl.composite) [], [sl.composite.schema])
      Slotted _ ownCon =>
        if ownCon.slot /= sl.slot
          then Done (EArray (TyNamed sl.composite) [], [sl.composite.schema])
          else case pubArm of
            Fieldless _ => Internal (MkIce InDdlPublished (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum conCell.sum)))))
            Slotted _ ownPub =>
              let pubFields = numbered (neToList ownPub.fields) in
              andThen (traverseO (fieldOf pubFields ownPub) (neToList ownCon.fields)) (\converted =>
                case converted of
                  [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MField) (SubjectDecl (MkDeclPath DeclSum conCell.sum))))
                  ((e0, sc0) :: rest) =>
                    let row = ECast (ERow (e0 ::: map fst rest)) (TyNamed sl.composite) in
                    Done (EArray (TyNamed sl.composite) [row], sl.composite.schema :: sc0 ++ concatMap snd rest))
      where
        fieldOf : List (Nat, (Name, Typed (rosterOf (envOf pubS)))) -> ArmSlot (rosterOf (envOf pubS))
               -> (Name, Typed (rosterOf (envOf conS))) -> Outcome (SqlExpr 0 NotNull, List SqlIdent)
        fieldOf pubFields ownPub (fName, fCon) =
          case findFirst (\(_, (pn, _)) => pn.text == fName.text) pubFields of
            Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum conCell.sum)))))
            Found (pubIdx, (_, fPub)) =>
              convertField fPub.ty fCon.ty (EFieldAccess (ESumArm expr ownPub.slot) (cellColumn pubIdx))

    buildArm : SumCell (rosterOf (envOf pubS)) -> SumCell (rosterOf (envOf conS))
            -> ArmCell (rosterOf (envOf conS)) -> Outcome (Nat, SqlExpr 0 NotNull, List SqlIdent)
    buildArm pubCell conCell conArm =
      let handle = (armHandle conArm).text in
      case findFirst (\pa => (armHandle pa).text == handle) (neToList pubCell.arms) of
        Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum conCell.sum)))))
        Found pubArm =>
          let pubCode = (armTag pubArm).code
              tagExpr = tagSql conCell (armTag conArm) in
          mapOutcome (\slotPairs =>
            let rowExpr = ECast (ERow (tagExpr ::: map fst slotPairs)) (TyNamed conCell.domain)
                schemas = conCell.domain.schema :: conCell.tagDomain.schema :: concatMap snd slotPairs in
            (pubCode, rowExpr, schemas))
            (traverseO (buildSlot conCell pubArm conArm) conCell.cellSlots)

-- Whether a scalar type may need cross-installation conversion in a ConsumerBarrierView (a sum's composite OID,
-- or an enumeration whose publisher/consumer codebooks may diverge).
needsBoundaryCheck : ScalarTy r -> Bool
needsBoundaryCheck (TySum _) = True
needsBoundaryCheck (TyEnum _) = True
needsBoundaryCheck _ = False

-- A ConsumerBarrierView's projected select list and the consumer type schemas its expressions reference: non-sum
-- columns (and code-aligned bare enums) project directly as bare column references for full B-tree index pushdown;
-- `TySum` columns (and codebook-diverging `TyEnum` columns) are converted into the consumer's exact domain and
-- codebook.
projectBarrier : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation -> List (RootName, CheckedInstallation)
              -> ImportContract -> SqlIdent -> QualIdent -> NonEmpty IdentName
              -> Outcome (SelectStmt 0, List SqlIdent)
projectBarrier priorSumsFor consumerRoot consumerInst publishers k alias source columns =
  let conS = installationSchema consumerInst
      conCb = installationCodebook consumerInst in
  case relationNamed conS (contractRelation k) of
    Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclRelation (contractRelation k)))))
    Found conRel =>
      let conAttrs = attributes (heading (envOf conS) conRel)
          hasChecked = any (\c => case findFirst (\a => attrNameText a.attributeName == identNameText c) conAttrs of
                                    Found a => needsBoundaryCheck a.attributeTy
                                    Missing => False) (neToList columns) in
      if not hasChecked
        then Done (projecting alias source columns, [])
        else case findFirst (\m => fst m == contractPublisher k) publishers of
          Missing => Internal (MkIce InDdlPublished (Missed (LookupMember MInstallation WholeInstallation)))
          Found (_, pubInst) =>
            let pubS = installationSchema pubInst
                pubCb = installationCodebook pubInst
                pubNs = sqlNamesFor (priorSumsFor (contractPublisher k)) (contractPublisher k) pubCb
                conNs = sqlNamesFor (priorSumsFor consumerRoot) consumerRoot conCb in
            case findFirst (\p => declName (envOf pubS) p == contractPublication k) (declarations (envOf pubS) KPublication) of
              Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclPublication (contractPublication k)))))
              Found pubDecl =>
                let pubAttrs = attributes (heading (envOf pubS) (publicationRelation pubS pubDecl)) in
                andThen (sumCells pubNs pubS) (\pubCells =>
                andThen (sumCells conNs conS) (\conCells =>
                andThen (traverseO (projectOne pubS pubCb pubCells conS conCb conCells conNs pubAttrs conAttrs) (neToList columns)) (\items =>
                  case items of
                    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
                    ((i0, sc0) :: rest) =>
                      let stmt = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (i0 ::: map fst rest) [FromTable (Named source) alias] NoWhere [] NoHaving))
                                              [] NoLimit NoOffset in
                      Done (stmt, nubIdents [] (sc0 ++ concatMap snd rest)))))
  where
    projectOne : (pubS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf pubS)))
              -> (conS : CheckedSchema) -> Codebook -> List (SumCell (rosterOf (envOf conS))) -> SqlNames
              -> List (Attribute (rosterOf (envOf pubS))) -> List (Attribute (rosterOf (envOf conS)))
              -> IdentName -> Outcome (SelectItem 0, List SqlIdent)
    projectOne pubS pubCb pubCells conS conCb conCells conNs pubAttrs conAttrs col =
      let ident = spell (UserColumn col)
          raw = ECol alias ident
          name = identNameText col in
      case (findFirst (\a => attrNameText a.attributeName == name) pubAttrs,
            findFirst (\a => attrNameText a.attributeName == name) conAttrs) of
        (Found pa, Found ca) => case (pa.attributeTy, ca.attributeTy) of
          (TySum pSlot, TySum cSlot) =>
            mapOutcome (\(e, scs) => (SelectExpr e (Labelled ident), scs))
              (convertSum pubS pubCb pubCells conS conCb conCells conNs (S (length conCells)) pSlot cSlot raw)
          (TyEnum pSlot, TyEnum cSlot) =>
            let pQual = (spellerOf (rosterNames (envOf pubS))).slotName pSlot
                cQual = (spellerOf (rosterNames (envOf conS))).slotName cSlot in
            case (enumCodesOf pubCb pQual, enumCodesOf conCb cQual) of
              (Found pc, Found cc) =>
                mapOutcome (\(e, scs) => (SelectExpr e (Labelled ident), scs))
                  (convertEnum True cQual pc cc (conNs.namedType cQual) raw)
              (Missing, _) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration pQual)))))
              (_, Missing) => Internal (MkIce InDdlPublished (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration cQual)))))
          _ => Done (SelectExpr raw (Labelled ident), [])
        _ => Internal (MkIce InDdlPublished (Missed (LookupMember MAttribute (SubjectRelation (contractRelation k)))))

-- SELECT on each of a relation's columns, and USAGE on its schema, to one role. A role reading several relations of
-- one schema is given its USAGE once (`onceEach`).
reading : QualIdent -> NonEmpty IdentName -> RoleRef k -> List (GrantObj k)
reading q columns r =
  GrantUsage q.schema r :: map (\c => GrantSelect q (spell (UserColumn c)) r) (neToList columns)

-- Grants as objects.
granted : {k : RoleKind} -> List (GrantObj k) -> List (DbObject ev)
granted = map (DbGrant k)

-- A phase's objects deduplicated: USAGE once per (schema, role), column SELECT once per (table, column, role),
-- and an RLS policy once per (table, policy name) when multiple publications share an underlying table.
onceEach : List (DbObject ev) -> List (DbObject ev)
onceEach = go emptyMap emptyMap emptyMap
  where
    go : TotalMap (SqlIdent, SqlIdent) () -> TotalMap (QualIdent, SqlIdent, SqlIdent) () -> TotalMap (QualIdent, SqlIdent) ()
      -> List (DbObject ev) -> List (DbObject ev)
    go _ _ _ [] = []
    go seenU seenS seenP (o@(DbGrant _ (GrantUsage s r)) :: rest) =
      let key = (s, roleIdent r) in
      if memberMap key seenU then go seenU seenS seenP rest else o :: go (insertMap key () seenU) seenS seenP rest
    go seenU seenS seenP (o@(DbGrant _ (GrantSelect q c r)) :: rest) =
      let key = (q, c, roleIdent r) in
      if memberMap key seenS then go seenU seenS seenP rest else o :: go seenU (insertMap key () seenS) seenP rest
    go seenU seenS seenP (o@(DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) :: rest) =
      let key = (t, n) in
      if memberMap key seenP then go seenU seenS seenP rest else o :: go seenU seenS (insertMap key () seenP) rest
    go seenU seenS seenP (o :: rest) = o :: go seenU seenS seenP rest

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

-- The publisher role's grants and RLS read policy on one table a derived publication's body reads.
readsOf : RoleRef PublisherRole -> (QualName, List AttrName) -> Outcome (List (GrantObj PublisherRole), List (DbObject ev))
readsOf owner (q, as) =
  andThen (admitted (LayerOf q)) (\layer =>
  andThen (admitted (NameOf q)) (\table =>
  case concatMap (\a => case a of { Authored u => [u]; Positional _ _ => [] }) as of
    [] => Done ([], [])
    c :: cs =>
      let base = spellIn (UserSchema layer) (UserRelation table) in
      Done (reading base (MkNonEmpty c cs) owner, [publisherPolicy table base owner])))

-- One publication's source view at its current definition (named by its content: Check.Published.sourceViewName), in
-- its publisher's published schema, the publisher role's grants that the view's creation reads through (on its relation's
-- published columns, or a derived relation's underlying read tables), and its FOR SELECT RLS policy on each table read.
sourceOf : RootName -> (s : CheckedSchema) -> List DerivedSource -> Decl (envOf s) KPublication -> Outcome (List (DbObject ev))
sourceOf root s derived p =
  let r = publicationRelation s p
      rel = declName (envOf s) r
      pub = declName (envOf s) p
      columns = neMap (Grizzle.Check.Catalogue.columnName s) (publicationColumns s p)
      owner = publisherRole root in
  let view = spellIn (PublishedSchema root) (Content SourceContent (sourceViewName root pub (publicationDefinition s p))) in
  case definition s r of
    DerivedBody _ => case findFirst (\d => d.publication == pub) derived of
      Found d =>
        andThen (mapOutcome (\xs => (concatMap Builtin.fst xs, concatMap Builtin.snd xs)) (traverseO (readsOf owner) d.reads)) (\(reach, policies) =>
          Done (granted reach ++ policies ++ [DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) d.body)]))
      Missing => Internal (MkIce InDdlPublished (Missed (LookupDecl (MkDeclPath DeclPublication pub))))
    _ =>
      andThen (admitted (LayerOf rel)) (\layer =>
      andThen (admitted (NameOf rel)) (\table =>
      let base = spellIn (UserSchema layer) (UserRelation table)
          reach = reading base columns owner in
      Done (granted reach ++ [publisherPolicy table base owner, DbView (MkViewObj view SourceBarrierView (PublisherOwns owner reach) (projecting (spell (Alias 0)) base columns))])))

-- One import's offer and barrier views: its import role's USAGE and SELECT on the imported columns of its publisher's
-- source view (plus USAGE on any consumer type schemas named when converting imported `TySum` or codebook-diverging
-- `TyEnum` columns into the consumer's own domains and codebooks), and one barrier view per principal it is offered to,
-- named by its read edge (Check.Published.readViewName: never the import's local name), each read by that principal's
-- read role alone. Each view's body reads the source view aliased by the barrier view's own name, so the subplan
-- PostgreSQL plans the publisher's relation in is named by it (Plan.Project advises that scan as g__0 there).
bindingsOf : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation -> List (RootName, CheckedInstallation) -> ImportContract -> Outcome (List (DbObject ev))
bindingsOf priorSumsFor consumerRoot consumerInst publishers k =
  let views = barrierViews k in
  andThen (traverseO (admitted . AttributeOf (contractRelation k)) (contractHeading k)) (\cols =>
  case cols of
    [] => Internal (MkIce InDdlPublished (WasEmpty (EmptyOf MColumn) (SubjectRelation (contractRelation k))))
    c :: cs =>
      let columns = MkNonEmpty c cs
          source = contractSource k
          owner = importRole (contractConsumer k)
          offer = reading source columns owner in
      andThen (traverseO (oneView columns source owner offer) views) (\perView =>
      mapOutcome (\(lawSchemas, lawObjs) =>
        let extraUsage = map (\sc => GrantUsage sc owner) (nubIdents [] (concatMap Builtin.fst perView ++ lawSchemas)) in
        granted (offer ++ extraUsage) ++ concatMap Builtin.snd perView ++ lawObjs)
        (lawView columns source owner offer)))
  where
    oneView : NonEmpty IdentName -> QualIdent -> RoleRef ImportRole -> List (GrantObj ImportRole)
           -> (u ** BarrierViewRef u k) -> Outcome (List SqlIdent, List (DbObject ev))
    oneView columns source owner offer (u ** v) =
      mapOutcome (\(stmt, typeSchemas) =>
        let reach = offer ++ map (\sc => GrantUsage sc owner) typeSchemas in
        (typeSchemas,
         DbView (MkViewObj (barrierViewName v) ConsumerBarrierView (ImporterOwns owner reach) stmt)
         :: granted (reading (barrierViewName v) columns (principalRole (principalRead (contractConsumer k) u)))))
        (projectBarrier priorSumsFor consumerRoot consumerInst publishers k (barrierViewName v).name source columns)

    lawView : NonEmpty IdentName -> QualIdent -> RoleRef ImportRole -> List (GrantObj ImportRole)
           -> Outcome (List SqlIdent, List (DbObject ev))
    lawView columns source owner offer = case contractLawView k of
      Nothing => Done ([], [])
      Just lv =>
        mapOutcome (\(stmt, typeSchemas) =>
          let reach = offer ++ map (\sc => GrantUsage sc owner) typeSchemas in
          (typeSchemas, [DbView (MkViewObj lv ConsumerBarrierView (ImporterOwns owner reach) stmt)]))
          (projectBarrier priorSumsFor consumerRoot consumerInst publishers k lv.name source columns)

-- One inclusion into an import's key as its foreign key: on the child's table, named by its constraint as a native
-- inclusion's is (ConstraintName.foreignKeyIdent), onto the publisher's relation's primary key, NO ACTION, so
-- PostgreSQL refuses a child row naming no published row and a DELETE (or key change) of a published row a child names,
-- whoever runs it (23503), and a DROP of a referenced column (2BP01).
referenceOf : BundleReference -> Outcome (DbObject ev)
referenceOf b =
  andThen (admitted (LayerOf (referenceChild b))) (\cl =>
  andThen (admitted (NameOf (referenceChild b))) (\cn =>
  andThen (admitted (LayerOf (referenceTarget b))) (\pl =>
  andThen (admitted (NameOf (referenceTarget b))) (\pn =>
  andThen (admitted (NameOf (referenceConstraint b))) (\kn =>
  andThen (pairsShape (neMap (\(c, p) => (spell (UserColumn c), spell (UserColumn p))) (referencePairs b)) NoAction) (\shape =>
    Done (DbForeignKey (MkForeignKeyObj (foreignKeyIdent cn kn) (spellIn (UserSchema cl) (UserRelation cn))
                          (spellIn (UserSchema pl) (UserRelation pn)) shape))))))))

||| An installation's cross-installation objects: its publications' source views (with its publisher role and published
||| schema), for the bundle's contracts it consumes (`contracts`, every contract of the bundle; this installation's
||| are those whose consumer it is) its import role, imports schema, offers and barrier views (converting imported
||| `TySum` and codebook-diverging `TyEnum` columns into the consumer's own domains and codebooks), and the foreign key
||| of each inclusion of its own into an import's key (`references`, the bundle's; this installation's those it
||| consumes). Each USAGE grant once. An installation that neither publishes nor imports has none.
export
publishedObjectsWith : (RootName -> QualName -> Lookup PriorSumLayout) -> RootName -> CheckedInstallation -> List (RootName, CheckedInstallation) -> List DerivedSource
                    -> List ImportContract -> List BundleReference -> Outcome (List (DbObject ev))
publishedObjectsWith priorSumsFor root inst publishers derived contracts references =
  let s = installationSchema inst
      mine = filter (\k => contractConsumer k == root) contracts in
  andThen (traverseO (sourceOf root s derived) (declarations (envOf s) KPublication)) (\sources =>
  andThen (traverseO referenceOf (filter (\b => referenceConsumer b == root) references)) (\keys =>
  andThen (traverseO (bindingsOf priorSumsFor root inst publishers) mine) (\bound =>
  let publisher = case sources of
        [] => []
        _ :: _ => [DbRole (publisherRoleObj root), DbSchema (spell (PublishedSchema root))] ++ concat sources
      importer = case mine of
        [] => []
        _ :: _ => [DbRole (importRoleObj root), DbSchema (spell (ImportsSchema root))] ++ concat bound
  in Done (onceEach (publisher ++ importer ++ keys)))))

export
publishedObjects : RootName -> CheckedInstallation -> List (RootName, CheckedInstallation) -> List DerivedSource
                -> List ImportContract -> List BundleReference -> Outcome (List (DbObject ev))
publishedObjects = publishedObjectsWith (\_, _ => Missing)
