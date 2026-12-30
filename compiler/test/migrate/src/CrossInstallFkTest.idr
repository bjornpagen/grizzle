||| Regression tests for cross-installation and advance-migration foreign keys on both newly created empty tables and
||| already-existing / populated tables (`Grizzle.Migrate.Gate` + `Grizzle.Migrate.Draft` + `Grizzle.Migrate.Coordinated`):
|||
||| - Fresh `1_init` (Blueprint importing already-installed LearningCommons) creating empty `Written` tables with
|||   `AddForeignKeyValid` referencing existing imported tables (`LearningCommonsFacts.{Edition, LeafStandard}`) is
|||   ADMITTED in ONE transaction (both standalone `Draft.draft` and coordinated `Coordinated.coordinate`), including
|||   alongside a `FilledBy []` table (`WatchFloor`-style) and a `FilledBy` derived table reading only newly created
|||   empty tables;
||| - Advance migration adding a brand-new empty `Written` child table referencing an existing parent table (same
|||   installation or imported) is ADMITTED in ONE transaction;
||| - Advance migration adding an FK on an ALREADY-EXISTING child table (`ExistingTable` -> `ExistingTable`, and
|||   `ExistingTable` -> `CreatedEmpty`, and coordinated cross-installation `ExistingTable` -> already-installed
|||   imported parent) is drafted as PG19-safe two-transaction `ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID` +
|||   `-- grizzle: new-transaction` + `VALIDATE CONSTRAINT` and proved through `Migrate.Verified`;
||| - Advance migration adding a brand-new `Written` child table -> `ExistingTable` parent alongside a `CheckLaw`
|||   (touching existing parent alone or touching both new child and existing parent) or a `FilledBy [ExistingTable]`
|||   child -> `ExistingTable` parent is drafted across PG19-safe transaction boundaries and proved through
|||   `Migrate.Verified`;
||| - Direct `Migrate.Gate` online-safety controls remain 100% unweakened: `AddForeignKeyValid` on an existing child
|||   (`existingFkRefused`, `directExistingFails`), on a `FilledBy` child (`filledChildFails`), after `CallProgram`
|||   (`stepBeforeFkFails`), or in the SAME transaction as any existing-table row touch (`stepAfterFkFails`,
|||   `filledExistingSourceSameTxFails`, `checkLawExistingSameTxFails`) is STILL REFUSED (`LockStopsTraffic` /
|||   `StopsTrafficWhileTouchingRows`).
module CrossInstallFkTest

import Data.List
import Data.List1
import Data.String
import Data.Vect as V
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Coordinated

%default total

0 Ev : Evidence
Ev = NoBodies

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

lc : RootName
lc = ident "LearningCommons"

lcFacts : IdentName
lcFacts = ident "LearningCommonsFacts"

bp : RootName
bp = ident "Blueprint"

editionIdent : IdentName
editionIdent = ident "Edition"

leafIdent : IdentName
leafIdent = ident "LeafStandard"

releaseUseIdent : IdentName
releaseUseIdent = ident "ReleaseUse"

cellLeafIdent : IdentName
cellLeafIdent = ident "CellLeaf"

derivedIdent : IdentName
derivedIdent = ident "DerivedSummary"

floorIdent : IdentName
floorIdent = ident "WatchFloor"

auditIdent : IdentName
auditIdent = ident "AuditEntry"

idColIdent : IdentName
idColIdent = ident "id"

editionColIdent : IdentName
editionColIdent = ident "edition"

leafColIdent : IdentName
leafColIdent = ident "leaf"

editionTbl : QualIdent
editionTbl = spellIn (UserSchema lcFacts) (UserRelation editionIdent)

leafTbl : QualIdent
leafTbl = spellIn (UserSchema lcFacts) (UserRelation leafIdent)

releaseUseTbl : QualIdent
releaseUseTbl = spellIn (UserSchema bp) (UserRelation releaseUseIdent)

cellLeafTbl : QualIdent
cellLeafTbl = spellIn (UserSchema bp) (UserRelation cellLeafIdent)

derivedTbl : QualIdent
derivedTbl = spellIn (UserSchema bp) (UserRelation derivedIdent)

floorTbl : QualIdent
floorTbl = spellIn (UserSchema bp) (UserRelation floorIdent)

auditTbl : QualIdent
auditTbl = spellIn (UserSchema bp) (UserRelation auditIdent)

idCol : SqlIdent
idCol = spell (UserColumn idColIdent)

editionCol : SqlIdent
editionCol = spell (UserColumn editionColIdent)

leafCol : SqlIdent
leafCol = spell (UserColumn leafColIdent)

mkTable : IdentName -> QualIdent -> NonEmpty IdentName -> TableFill -> TableObj
mkTable relIdent q cols fill =
  let mkCol = \c => StoredColumn (spell (UserColumn c)) (TyBuiltin TInt4) (spell (TableConstraint relIdent (NotNullOf c))) Supplied
      MkNonEmpty pkCol _ = cols in
  MkTableObj q Logged (neMap mkCol cols)
    (spell (Derived PrimaryKeyName (OnUser relIdent [])), PlainKey (MkNonEmpty (spell (UserColumn pkCol)) []) Refl)
    [] fill FullPages

constSelect : SelectStmt 0
constSelect =
  let item = SelectExpr (ELit (LitInt 0)) (Labelled idCol) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset

copyIdSelect : QualIdent -> SelectStmt 0
copyIdSelect src =
  let alias = spell (Alias 0)
      item = SelectExpr (ECol alias idCol) (Labelled idCol) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item ::: []) [FromTable (Named src) alias] NoWhere [] NoHaving))
    [] NoLimit NoOffset

editionTableObj : TableObj
editionTableObj = mkTable editionIdent editionTbl (MkNonEmpty idColIdent []) Written

leafTableObj : TableObj
leafTableObj = mkTable leafIdent leafTbl (MkNonEmpty idColIdent []) Written

releaseUseTableObj : TableObj
releaseUseTableObj = mkTable releaseUseIdent releaseUseTbl (MkNonEmpty idColIdent [editionColIdent]) Written

cellLeafTableObj : TableObj
cellLeafTableObj = mkTable cellLeafIdent cellLeafTbl (MkNonEmpty idColIdent [leafColIdent]) Written

auditTableObj : TableObj
auditTableObj = mkTable auditIdent auditTbl (MkNonEmpty idColIdent [editionColIdent]) Written

floorTableObj : TableObj
floorTableObj = mkTable floorIdent floorTbl (MkNonEmpty idColIdent []) (FilledBy [] constSelect)

derivedFromNewObj : TableObj
derivedFromNewObj = mkTable derivedIdent derivedTbl (MkNonEmpty idColIdent []) (FilledBy [releaseUseTbl] (copyIdSelect releaseUseTbl))

derivedFromExistingObj : TableObj
derivedFromExistingObj = mkTable derivedIdent derivedTbl (MkNonEmpty idColIdent []) (FilledBy [editionTbl] (copyIdSelect editionTbl))

fkObj : IdentName -> QualIdent -> SqlIdent -> QualIdent -> SqlIdent -> IdentName -> ForeignKeyObj
fkObj childIdent childTbl childCol parentTbl parentCol fkName =
  MkForeignKeyObj (spell (TableConstraint childIdent (DeclaredConstraint fkName)))
    childTbl parentTbl (PlainRef (MkNonEmpty (childCol, parentCol) []) Refl NoAction)

releaseUseEditionFk : ForeignKeyObj
releaseUseEditionFk = fkObj releaseUseIdent releaseUseTbl editionCol editionTbl idCol (ident "releaseUseEdition")

cellLeafStandardFk : ForeignKeyObj
cellLeafStandardFk = fkObj cellLeafIdent cellLeafTbl leafCol leafTbl idCol (ident "cellLeafStandard")

auditEditionFk : ForeignKeyObj
auditEditionFk = fkObj auditIdent auditTbl editionCol editionTbl idCol (ident "auditEdition")

auditReleaseUseFk : ForeignKeyObj
auditReleaseUseFk = fkObj auditIdent auditTbl editionCol releaseUseTbl idCol (ident "auditReleaseUse")

derivedEditionFk : ForeignKeyObj
derivedEditionFk = fkObj derivedIdent derivedTbl idCol editionTbl idCol (ident "derivedEdition")

emptyDesc : SemanticDesc
emptyDesc =
  let layer = MkName "Test" Refl in
  oneLayer (MkSchema layer noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

emptyCat : Catalogue
emptyCat = MkCatalogue [] []

contractOf : RootName -> String -> InstallationContract
contractOf r label =
  let login = catalogName (spell (Grizzle.Name.LoginRole r (ident "app"))) in
  singleContract (MkMember login (sha256Utf8 label))

freshTarget : (cat : Catalogue) -> RobustPlan cat -> RootName -> String -> List (DbObject Ev) -> Target Ev
freshTarget cat rp r label objs =
  MkTarget r emptyDesc emptyDesc AdviceOff (contractOf r label) [] objs cat rp NothingCommitted emptyCodebook [] [] []

nextTarget : (cat : Catalogue) -> RobustPlan cat -> RootName -> String -> List (DbObject Ev) -> Target Ev
nextTarget cat rp r label objs =
  MkTarget r emptyDesc emptyDesc AdviceOff (contractOf r label) [] objs cat rp (CommittedPlan [] [] emptyMap) emptyCodebook [] [] []

oneTx : List (DdlChange Ev) -> List (Transaction Ev)
oneTx = planTransactions

public export
hasLockStopsTrafficOn : ObjKey -> List Unsafety -> Bool
hasLockStopsTrafficOn t = any (\u => case u of { LockStopsTraffic tbl (AddForeignKey Validated) _ => tbl == t; _ => False })

public export
hasStopsWhileTouching : List Unsafety -> Bool
hasStopsWhileTouching = any (\u => case u of { StopsTrafficWhileTouchingRows _ _ => True; _ => False })

public export
twoLockStopsAndTouch : List Unsafety -> Bool
twoLockStopsAndTouch
  [ LockStopsTraffic _ (AddForeignKey Validated) _
  , LockStopsTraffic _ (AddForeignKey Validated) _
  , StopsTrafficWhileTouchingRows _ _ ] = True
twoLockStopsAndTouch _ = False

-- Universal compile-time proof: for ANY foreign key on an existing child table referencing an existing parent table,
-- `AddForeignKeyValid` produces LockStopsTraffic on both tables plus StopsTrafficWhileTouchingRows.
export
0 existingFkRefused : (fk : ForeignKeyObj)
                   -> twoLockStopsAndTouch (planFailures {ev = Ev} [] [] [InOne (MkNonEmpty (AddForeignKeyValid fk) []) [Refl]])
                      = True
existingFkRefused fk = Refl

-- Minimal WriteFunctionObj for CallProgram gate tests.
dummyWriteFn : WriteFunctionObj Ev
dummyWriteFn =
  let editor = ident "editor"
      fnIdent = ident "seedReleaseUse"
      dp = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Blueprint") (userNameLit "seedReleaseUse"))
      fnName = spellIn (InternalsSchema bp) (UserRelation fnIdent)
      lock = MkLockStatement [] 0 noAdvice ()
      body = MkFnBody [] [] [] [] [] lock [] [] (ReturnsOut [])
      spec = MkFnSpec WriteFunction dp fnName V.Nil Refl V.Nil body
      wRef = principalRole (principalWriter bp editor)
      rRef = principalRole (principalRead bp editor) in
  mintWriteFunction spec wRef rRef AdviceOff

zeroArgs : (n : Nat) -> Lookup (V.Vect n PgText)
zeroArgs Z     = Found V.Nil
zeroArgs (S _) = Missing

dummyStep : (writes : List QualIdent) -> (reads : List QualIdent) -> Lookup (DdlChange Ev)
dummyStep ws rs = mapLookup (\args => CallProgram dummyWriteFn (MkPgText "{}" Refl) args ws rs) (zeroArgs (writeSpec dummyWriteFn).arity)

dummyLawOn : QualIdent -> LawCheck
dummyLawOn t = MkLawCheck (spell (TableConstraint editionIdent (DeclaredConstraint (ident "checkEdition"))))
  (PhysicalSide t) (PhysicalSide t) (kw KFalseWord) (kw KFalseWord) Missing (VacuousTable t)

dummyLawBetween : QualIdent -> QualIdent -> LawCheck
dummyLawBetween child parent = MkLawCheck (spell (TableConstraint auditIdent (DeclaredConstraint (ident "checkAuditEdition"))))
  (PhysicalSide child) (PhysicalSide parent) (kw KFalseWord) (kw KFalseWord) Missing (VacuousTable parent)

nextTargetWithLaws : (cat : Catalogue) -> RobustPlan cat -> RootName -> String -> List (DbObject Ev) -> List LawCheck -> Target Ev
nextTargetWithLaws cat rp r label objs ls =
  MkTarget r emptyDesc emptyDesc AdviceOff (contractOf r label) [] objs cat rp (CommittedPlan [] [] emptyMap) emptyCodebook ls [] []

refusedCode : String -> Outcome a -> Bool
refusedCode code (Refused rs) = any (\r => codeText (refusalCodeNumber r.kind) == code) (neToList rs)
refusedCode _ _ = False

checksWith : (0 pg : Pg19Assumed) -> (cat : Catalogue) -> RobustPlan cat -> List (String, Bool)
checksWith pg cat rp =
  let lcObjs : List (DbObject Ev)
      lcObjs = [DbSchema (spell (UserSchema lcFacts)), DbTable editionTableObj, DbTable leafTableObj]

      bpInitObjs : List (DbObject Ev)
      bpInitObjs =
        [ DbSchema (spell (UserSchema bp))
        , DbTable releaseUseTableObj
        , DbTable cellLeafTableObj
        , DbTable floorTableObj
        , DbTable derivedFromNewObj
        , DbForeignKey releaseUseEditionFk
        , DbForeignKey cellLeafStandardFk ]

      -- 0. Direct Gate checks: CreatedEmpty -> ExistingTable passes; ExistingTable -> ExistingTable fails on both tables
      directEmptyPasses =
        ("Gate admits CreatedEmpty -> ExistingTable AddForeignKeyValid (planFailures = [])",
          null (planFailures {ev = Ev} [] []
                  (oneTx [Create (DbTable releaseUseTableObj) Refl, AddForeignKeyValid releaseUseEditionFk])))

      directExistingFails =
        let fs = planFailures {ev = Ev} [] [] (oneTx [AddForeignKeyValid releaseUseEditionFk]) in
        ("Gate refuses ExistingTable -> ExistingTable AddForeignKeyValid on both child and parent",
          hasLockStopsTrafficOn (typeRelKey releaseUseTbl) fs
            && hasLockStopsTrafficOn (typeRelKey editionTbl) fs
            && hasStopsWhileTouching fs)

      -- 1. Fresh 1_init of Blueprint with cross-installation FKs referencing existing LearningCommons tables
      bpFresh = draft pg Fresh (freshTarget cat rp bp "bp-0" bpInitObjs) noAuthorization
      freshChecks : List (String, Bool)
      freshChecks = case bpFresh of
        Done d@(Drafted _ _ sBp0) =>
          let sql = concatMap folderFileText (draftFiles d)
              -- 2. Advance migration adding a brand-new empty child table referencing BOTH existing imported Edition
              --    and existing intra-installation ReleaseUse
              bpAdvObjs = bpInitObjs ++ [DbTable auditTableObj, DbForeignKey auditEditionFk, DbForeignKey auditReleaseUseFk]
              bpAdv = draft pg (Installed sBp0) (nextTarget cat rp bp "bp-1" bpAdvObjs) noAuthorization
              -- 3. Scenario A1: advance migration adding FKs on an ALREADY-EXISTING child table (AuditEntry already
              --    installed without FKs, then adding FKs to existing imported Edition and existing local ReleaseUse)
              --    drafts two verified transactions: ADD CONSTRAINT ... NOT VALID, then -- grizzle: new-transaction VALIDATE CONSTRAINT.
              bpWithAuditNoFk = bpInitObjs ++ [DbTable auditTableObj]
              existingChildTwoStep = case draft pg (Installed sBp0) (nextTarget cat rp bp "bp-a0" bpWithAuditNoFk) noAuthorization of
                Done (Drafted _ _ sWithAudit) =>
                  case draft pg (Installed sWithAudit) (nextTarget cat rp bp "bp-a1" bpAdvObjs) noAuthorization of
                    Done dA1@(Drafted txsA1 _ _) =>
                      let sqlA1 = concatMap folderFileText (draftFiles dA1) in
                      length (neToList txsA1) == 2
                        && isInfixOf "FOREIGN KEY" sqlA1
                        && isInfixOf "NOT VALID;" sqlA1
                        && isInfixOf "-- grizzle: new-transaction\nALTER TABLE \"Blueprint\".\"AuditEntry\" VALIDATE CONSTRAINT " sqlA1
                    _ => False
                _ => False
              -- 4. Scenario A2: existing child table adding FK to a BRAND-NEW parent table drafts two verified
              --    transactions: CREATE TABLE NewParent + ADD CONSTRAINT ... NOT VALID, then -- grizzle: new-transaction VALIDATE CONSTRAINT.
              existingChildToNewParentTwoStep = case draft pg (Installed sBp0) (nextTarget cat rp bp "bp-a0" bpWithAuditNoFk) noAuthorization of
                Done (Drafted _ _ sWithAudit) =>
                  let newParentIdent = ident "NewParent"
                      newParentTbl = spellIn (UserSchema bp) (UserRelation newParentIdent)
                      newParentObj = mkTable newParentIdent newParentTbl (MkNonEmpty idColIdent []) Written
                      fkToNew = fkObj auditIdent auditTbl editionCol newParentTbl idCol (ident "auditNewParent")
                      bpGrow = bpWithAuditNoFk ++ [DbTable newParentObj, DbForeignKey fkToNew] in
                  case draft pg (Installed sWithAudit) (nextTarget cat rp bp "bp-a2" bpGrow) noAuthorization of
                    Done dA2@(Drafted txsA2 _ _) =>
                      let sqlA2 = concatMap folderFileText (draftFiles dA2) in
                      length (neToList txsA2) == 2
                        && isInfixOf "CREATE TABLE \"Blueprint\".\"NewParent\"" sqlA2
                        && isInfixOf "NOT VALID;" sqlA2
                        && isInfixOf "-- grizzle: new-transaction\nALTER TABLE \"Blueprint\".\"AuditEntry\" VALIDATE CONSTRAINT " sqlA2
                    _ => False
                _ => False
              -- 4b. Scenario B1: brand-new empty Written child table -> existing parent + CheckLaw on existing parent
              --     drafts two verified transactions: read-only CheckLaw first, then Create AuditEntry + valid FK (no NOT VALID).
              newChildWithExistingLaw =
                case draft pg (Installed sBp0) (nextTargetWithLaws cat rp bp "bp-b1" bpAdvObjs [dummyLawOn releaseUseTbl]) noAuthorization of
                  Done dB1@(Drafted txsB1 _ _) =>
                    let sqlB1 = concatMap folderFileText (draftFiles dB1) in
                    length (neToList txsB1) == 2
                      && isInfixOf "DO " sqlB1
                      && isInfixOf "-- grizzle: new-transaction\nCREATE TABLE \"Blueprint\".\"AuditEntry\"" sqlB1
                      && isInfixOf "FOREIGN KEY" sqlB1
                      && not (isInfixOf "NOT VALID" sqlB1)
                  _ => False
              -- 4c. Scenario B2a: brand-new empty Written child -> existing parent + non-vacuous CheckLaw referencing BOTH
              --     new child and existing parent drafts 3 verified transactions (Create+CheckLaw, AddNotValid, ValidateConstraint).
              newChildWithJointLaw =
                case draft pg (Installed sBp0) (nextTargetWithLaws cat rp bp "bp-b2a" bpAdvObjs [dummyLawBetween auditTbl releaseUseTbl]) noAuthorization of
                  Done dB2a@(Drafted txsB2a _ _) =>
                    let sqlB2a = concatMap folderFileText (draftFiles dB2a) in
                    length (neToList txsB2a) == 3
                      && isInfixOf "NOT VALID;" sqlB2a
                      && isInfixOf "-- grizzle: new-transaction\nALTER TABLE \"Blueprint\".\"AuditEntry\" VALIDATE CONSTRAINT " sqlB2a
                  _ => False
              -- 4d. Scenario B2b: brand-new FilledBy [existing] child -> existing parent drafts 3 verified transactions
              --     (Create FilledBy, AddNotValid, ValidateConstraint).
              filledChildToExisting =
                let filledIdent = ident "DerivedExisting"
                    filledTbl = spellIn (UserSchema bp) (UserRelation filledIdent)
                    filledObj = mkTable filledIdent filledTbl (MkNonEmpty idColIdent []) (FilledBy [editionTbl] (copyIdSelect editionTbl))
                    filledFk = fkObj filledIdent filledTbl idCol editionTbl idCol (ident "derivedExistingEdition")
                    bpFilled = bpInitObjs ++ [DbTable filledObj, DbForeignKey filledFk] in
                case draft pg (Installed sBp0) (nextTarget cat rp bp "bp-b2b" bpFilled) noAuthorization of
                  Done dB2b@(Drafted txsB2b _ _) =>
                    let sqlB2b = concatMap folderFileText (draftFiles dB2b) in
                    length (neToList txsB2b) == 3
                      && isInfixOf "NOT VALID;" sqlB2b
                      && isInfixOf "-- grizzle: new-transaction\nALTER TABLE \"Blueprint\".\"DerivedExisting\" VALIDATE CONSTRAINT " sqlB2b
                  _ => False
              -- 4e. Bug #13: vacuous law over CreatedEmpty auditTbl joining existing releaseUseTbl alongside
              --     AddForeignKeyValid auditReleaseUseFk is elided cleanly into 1 TX (0 CheckLaw, 0 NOT VALID);
              --     non-vacuous multi-arm, NeverVacuous, and FilledBy laws are NOT elided (CheckLaw kept, 3-TX split).
              mkLaw : IdentName -> List QualIdent -> LawVacuity -> LawCheck
              mkLaw nm reads v =
                MkLawCheck (spell (TableConstraint auditIdent (DeclaredConstraint nm)))
                  (DerivedSide auditTbl reads) (PhysicalSide releaseUseTbl) (kw KFalseWord) (kw KFalseWord) Missing v
              vacuousLaw = mkLaw (ident "vacuousAuditJoin") [auditTbl, releaseUseTbl]
                             (VacuousEither (VacuousTable auditTbl) (VacuousTable releaseUseTbl))
              mixedMultiArmLaw = mkLaw (ident "mixedMultiArm") [auditTbl, releaseUseTbl]
                                   (VacuousBoth (VacuousEither (VacuousTable auditTbl) (VacuousTable releaseUseTbl))
                                                (VacuousTable releaseUseTbl))
              neverVacuousLaw = mkLaw (ident "ungroupedCount") [auditTbl, releaseUseTbl] NeverVacuous
              vacuousLawElided = case draft pg (Installed sBp0) (nextTargetWithLaws cat rp bp "bp-v1" bpAdvObjs [vacuousLaw]) noAuthorization of
                Done d@(Drafted txs _ _) =>
                  let sqlV1 = concatMap folderFileText (draftFiles d) in
                  length (neToList txs) == 1
                    && not (isInfixOf "vacuousAuditJoin" sqlV1)
                    && not (isInfixOf "NOT VALID" sqlV1)
                _ => False
              mixedMultiArmKept = case draft pg (Installed sBp0) (nextTargetWithLaws cat rp bp "bp-v2" bpAdvObjs [mixedMultiArmLaw]) noAuthorization of
                Done d@(Drafted txs _ _) =>
                  let sqlV2 = concatMap folderFileText (draftFiles d) in
                  length (neToList txs) == 3 && isInfixOf "mixedMultiArm" sqlV2
                _ => False
              neverVacuousKept = case draft pg (Installed sBp0) (nextTargetWithLaws cat rp bp "bp-v3" bpAdvObjs [neverVacuousLaw]) noAuthorization of
                Done d@(Drafted txs _ _) =>
                  let sqlV3 = concatMap folderFileText (draftFiles d) in
                  length (neToList txs) == 3 && isInfixOf "ungroupedCount" sqlV3
                _ => False
              filledNewIdent = ident "FilledNew"
              filledNewTbl = spellIn (UserSchema bp) (UserRelation filledNewIdent)
              filledNewObj = mkTable filledNewIdent filledNewTbl (MkNonEmpty idColIdent []) (FilledBy [] constSelect)
              filledLaw = mkLaw (ident "filledNewLaw") [filledNewTbl, releaseUseTbl]
                            (VacuousEither (VacuousTable filledNewTbl) (VacuousTable releaseUseTbl))
              filledNewKept = case draft pg (Installed sBp0) (nextTargetWithLaws cat rp bp "bp-v4" (bpAdvObjs ++ [DbTable filledNewObj]) [filledLaw]) noAuthorization of
                Done d@(Drafted txs _ _) =>
                  let sqlV4 = concatMap folderFileText (draftFiles d) in
                  length (neToList txs) == 3 && isInfixOf "filledNewLaw" sqlV4
                _ => False in
          [ ("fresh 1_init with cross-installation FKs (CreatedEmpty -> ExistingTable) is admitted with valid FOREIGN KEY SQL",
              isInfixOf "FOREIGN KEY" sql && not (isInfixOf "NOT VALID" sql))
          , ("advance migration adding brand-new empty child table referencing existing parents is admitted",
              case bpAdv of { Done (Drafted _ _ _) => True; _ => False })
          , ("advance migration adding FK on existing child -> existing parents drafts verified 2-TX NOT VALID + VALIDATE",
              existingChildTwoStep)
          , ("advance migration adding FK on existing child -> brand-new parent drafts verified 2-TX NOT VALID + VALIDATE",
              existingChildToNewParentTwoStep)
          , ("advance migration adding brand-new empty child -> existing parent + CheckLaw on existing parent drafts verified 2-TX",
              newChildWithExistingLaw)
          , ("advance migration adding brand-new empty child -> existing parent + joint CheckLaw drafts verified 3-TX",
              newChildWithJointLaw)
          , ("advance migration adding FilledBy [existing] child -> existing parent drafts verified 3-TX",
              filledChildToExisting)
          , ("Bug #13: vacuous law joining CreatedEmpty table alongside FK on existing table is elided into 1 TX (0 CheckLaw, 0 NOT VALID)",
              vacuousLawElided)
          , ("Bug #13: multi-arm law with uncovered existing arm is NOT elided (CheckLaw kept, 3-TX split)",
              mixedMultiArmKept)
          , ("Bug #13: NeverVacuous law (ungrouped aggregate) is NOT elided (CheckLaw kept, 3-TX split)",
              neverVacuousKept)
          , ("Bug #13: law over newly created FilledBy table is NOT treated as CreatedEmpty (CheckLaw kept, 3-TX split)",
              filledNewKept) ]
        _ => [("fresh 1_init with cross-installation FKs is admitted", False)]

      -- 5. Coordinated migration: LearningCommons already installed (Unchanged), Blueprint added Fresh with cross-install FKs;
      --    plus coordinated advance adding cross-install FK on already-existing Blueprint.AuditEntry -> LearningCommonsFacts.Edition
      lcTarget0 = freshTarget cat rp lc "lc-0" lcObjs
      lcTargetStay = nextTarget cat rp lc "lc-0" lcObjs
      bpTarget0 = freshTarget cat rp bp "bp-0" bpInitObjs
      gLc0 = MkGeneration (Initial lc) (contractId (contractOf lc "lc-0")) [] []
      gBp0 = MkGeneration (Initial bp) (contractId (contractOf bp "bp-0")) [] []
      coordinatedChecks = the (List (String, Bool)) (case draft pg Fresh lcTarget0 noAuthorization of
        Done (Drafted _ _ sLc0) =>
          let freshCoord = case coordinate pg (MkInventory [lc] [bp]) [gLc0]
                 [ MkRequest (Installed sLc0) gLc0 lcTargetStay noAuthorization
                 , MkRequest Fresh gBp0 bpTarget0 noAuthorization ] of
                Right c => ("coordinated migration adding Fresh Blueprint with FKs to already-installed LearningCommons passes",
                             map fst (folders c) == [bp])
                Left _ => ("coordinated migration adding Fresh Blueprint with FKs to already-installed LearningCommons passes", False)
              existingCoord = case draft pg Fresh (freshTarget cat rp bp "bp-e0" (bpInitObjs ++ [DbTable auditTableObj])) noAuthorization of
                Done (Drafted _ _ sBpE0) =>
                  let gBpE0 = MkGeneration (Initial bp) (contractId (contractOf bp "bp-e0")) [] []
                      gBpE1 = MkGeneration (Following (versionOf gBpE0)) (contractId (contractOf bp "bp-e1")) [] []
                      bpTargetE1 = nextTarget cat rp bp "bp-e1" (bpInitObjs ++ [DbTable auditTableObj, DbForeignKey auditEditionFk]) in
                  case coordinate pg (MkInventory [lc, bp] []) [gLc0, gBpE0]
                         [ MkRequest (Installed sLc0) gLc0 lcTargetStay noAuthorization
                         , MkRequest (Installed sBpE0) gBpE1 bpTargetE1 noAuthorization ] of
                    Right c =>
                      let sqlE1 = concatMap (\(_, fs) => concatMap folderFileText fs) (folders c) in
                      ("coordinated advance adding cross-install FK on existing AuditEntry -> LearningCommons.Edition passes with 2-TX NOT VALID + VALIDATE",
                        map fst (folders c) == [bp]
                          && isInfixOf "NOT VALID;" sqlE1
                          && isInfixOf "-- grizzle: new-transaction\nALTER TABLE \"Blueprint\".\"AuditEntry\" VALIDATE CONSTRAINT " sqlE1)
                    Left _ => ("coordinated advance adding cross-install FK on existing AuditEntry -> LearningCommons.Edition passes with 2-TX NOT VALID + VALIDATE", False)
                _ => ("Blueprint baseline with AuditEntry drafts for coordinated existing-FK check", False) in
          [freshCoord, existingCoord]
        _ => [("fresh LearningCommons baseline drafts for coordinated check", False)])

      -- 6. Gate online-safety controls over non-empty created children & mixed existing-table row touches
      filledChildFails =
        let fs = planFailures {ev = Ev} [] []
                   (oneTx [Create (DbTable derivedFromNewObj) Refl, AddForeignKeyValid derivedEditionFk]) in
        ("FilledBy created child -> existing parent is still refused (LockStopsTraffic on parent + StopsTrafficWhileTouchingRows)",
          hasLockStopsTrafficOn (typeRelKey editionTbl) fs && hasStopsWhileTouching fs)

      stepBeforeFkFails =
        ("Written child populated by CallProgram before FK -> existing parent is still refused (LockStopsTraffic on parent)",
          case dummyStep [releaseUseTbl] [] of
            Found step =>
              let fs = planFailures {ev = Ev} [] []
                         (oneTx [ Create (DbTable releaseUseTableObj) Refl
                                , step
                                , AddForeignKeyValid releaseUseEditionFk ]) in
              hasLockStopsTrafficOn (typeRelKey editionTbl) fs && hasStopsWhileTouching fs
            Missing => False)

      stepAfterFkFails =
        ("Written child -> existing parent followed by CallProgram writing child in same TX is refused (StopsTrafficWhileTouchingRows)",
          case dummyStep [releaseUseTbl] [] of
            Found step =>
              let fs = planFailures {ev = Ev} [] []
                         (oneTx [ Create (DbTable releaseUseTableObj) Refl
                                , AddForeignKeyValid releaseUseEditionFk
                                , step ]) in
              hasStopsWhileTouching fs
            Missing => False)

      filledExistingSourceSameTxFails =
        let fs = planFailures {ev = Ev} [] []
                   (oneTx [ Create (DbTable releaseUseTableObj) Refl
                          , AddForeignKeyValid releaseUseEditionFk
                          , Create (DbTable derivedFromExistingObj) Refl ]) in
        ("CreatedEmpty -> existing parent combined with FilledBy [existing source] in same TX is refused (StopsTrafficWhileTouchingRows)",
          not (hasLockStopsTrafficOn (typeRelKey editionTbl) fs) && hasStopsWhileTouching fs)

      checkLawExistingSameTxFails =
        let fs = planFailures {ev = Ev} [] []
                   (oneTx [ Create (DbTable releaseUseTableObj) Refl
                          , AddForeignKeyValid releaseUseEditionFk
                          , CheckLaw (dummyLawOn editionTbl) ]) in
        ("CreatedEmpty -> existing parent combined with CheckLaw on existing table in same TX is refused (StopsTrafficWhileTouchingRows)",
          not (hasLockStopsTrafficOn (typeRelKey editionTbl) fs) && hasStopsWhileTouching fs) in
  [directEmptyPasses, directExistingFails] ++ freshChecks ++ coordinatedChecks
    ++ [filledChildFails, stepBeforeFkFails, stepAfterFkFails, filledExistingSourceSameTxFails, checkLawExistingSameTxFails]

export
main : IO ()
main = do
  pg <- assumePg19
  let results = case planLocks emptyCat of
        Done rp => checksWith pg emptyCat rp
        _ => [("empty catalogue plans locks", False)]
  let failed = filter (not . snd) results
  traverse_ (\(name, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ name)) results
  if null failed
    then putStrLn ("CrossInstallFkTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
