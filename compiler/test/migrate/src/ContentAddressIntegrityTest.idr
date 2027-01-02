||| Content-address integrity property across full compiler lowering (`checkInstallation` -> `lower` -> `storedOf` ->
||| `diffStored` -> `Migrate.Draft.draft`) for every content-addressed `FunctionObj` and `WriteFunctionObj` family:
|||
|||   - `MaintainSource` (`w__*` owned by InternalsRole): shrinking inline callers when one writer lifts onto an `m__*`
|||     helper while another stays inline (exact Blocker #4 `Testing` `Ledger.MemberPlace` pattern), plus cascading
|||     stored relations (`StoredView` -> `StoredMirror`) when a callee's inline callers change;
|||   - `JudgeFn` (`j__*`): shrinking and growing shared writer sets, canonical order-independent sorting, and sequential
|||     parameter naming (`p__1`, ...) when two writes share a judge from different outer parameter positions (`$1` vs `$3`);
|||   - `MaintainCallFn` (`m__*`): deduplicated sorted callers and `AdviceMode`;
|||   - `RankFunction` (`rf__*`): growing/shrinking positioned-page reader sets (`RankSelect`/`RankCount`), `RowHook`
|||     `RankApply` rewriting into `MaintainSource`, and `AdviceMode`;
|||   - `WriteFn` (`w__*` owned by WriterRole, including empty-advice inserts): `AdviceMode` (`definerConfig`).
|||
||| Universal property checked across ALL 7 x 7 = 49 pairs of compiled installations:
|||   1. For every content-addressed `o1` in `s1` and `o2` in `s2`:
|||      `o1.key == o2.key` IMPLIES `o1 == o2` AND `printJson (storedJson o1) == printJson (storedJson o2)` (byte-equal!).
|||   2. `diffStored s1 s2` NEVER returns `Malformed` (zero `ContentDiffers`, zero `KeyTwice`, zero `AddressingChanged`).
|||   3. Full `Migrate.Draft.draft` (fresh `v1` -> expand-only `v2` -> `--contract` `v2`) succeeds with zero `GZ0920`.
module ContentAddressIntegrityTest

import Data.List
import Data.List1
import Data.String
import Data.Vect
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Name
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Check.Installation
import Grizzle.Check.Codebook
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Robust
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Draft
import Grizzle.Ddl.Alter

%default total

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

rt : RootName
rt = ident "Cai"

rootNm : Name
rootNm = nm "Cai"

int4Ty : TypeDesc
int4Ty = TypeScalar ScalarInt4

col : Name -> BaseAttributeDesc
col c = MkBaseAttribute c int4Ty WritingCaller

attr : Name -> AttributeDesc
attr c = MkAttribute c int4Ty

baseRel : Name -> NonEmpty Name -> NonEmpty BaseAttributeDesc -> RelationDesc
baseRel n ks as = MkRelation n (DefinitionBase ks (WriteInsertOnly ClockOwnRows) as)

derivedRel : Name -> NonEmpty AttributeDesc -> NonEmpty RuleDesc -> RelationDesc
derivedRel n hd arms = MkRelation n (DefinitionDerived DerivedKeyInferred hd (RelRules arms) [])

a0, a1 : Name -> ExprDesc
a0 c = ExprAttribute (safeNat 0) c
a1 c = ExprAttribute (safeNat 1) c

bucketNm, itemNm, codeNm, idNm, kNm, pad1Nm, pad2Nm, rowsNm, metasNm, blockedNm : Name
bucketNm  = nm "bucket"
itemNm    = nm "item"
codeNm    = nm "code"
idNm      = nm "id"
kNm       = nm "k"
pad1Nm    = nm "pad1"
pad2Nm    = nm "pad2"
rowsNm    = nm "rows"
metasNm   = nm "metas"
blockedNm = nm "blocked"

memberRel, bucketMetaRel, directNoteRel, directMirrorRel, blockedKeyRel, judgedItemRel, plainRowRel : Name
memberRel       = nm "Member"
bucketMetaRel   = nm "BucketMeta"
directNoteRel   = nm "DirectNote"
directMirrorRel = nm "DirectMirror"
blockedKeyRel   = nm "BlockedKey"
judgedItemRel   = nm "JudgedItem"
plainRowRel     = nm "PlainRow"

storedViewRel, storedMirrorRel : Name
storedViewRel   = nm "StoredView"
storedMirrorRel = nm "StoredMirror"

pagedStoredQ, readMirrorQ : Name
pagedStoredQ = nm "pagedStored"
readMirrorQ  = nm "readMirror"

seedSetupW, addMemberW, addBucketMetaAW, addDirectNoteW, addDirectMirrorW, addJudgedW, addJudgedAltW, addPlainW : Name
seedSetupW       = nm "seedSetup"
addMemberW       = nm "addMember"
addBucketMetaAW  = nm "addBucketMetaA"
addDirectNoteW   = nm "addDirectNote"
addDirectMirrorW = nm "addDirectMirror"
addJudgedW       = nm "addJudged"
addJudgedAltW    = nm "addJudgedAlt"
addPlainW        = nm "addPlain"

seederP, writerAP, writerBP, writerCP, readerAP, readerBP, appLogin : Name
seederP  = nm "seeder"
writerAP = nm "writerA"
writerBP = nm "writerB"
writerCP = nm "writerC"
readerAP = nm "readerA"
readerBP = nm "readerB"
appLogin = nm "app"

allRelations : List RelationDesc
allRelations =
  [ baseRel memberRel       (MkNonEmpty bucketNm [itemNm]) (MkNonEmpty (col bucketNm) [col itemNm])
  , baseRel bucketMetaRel   (MkNonEmpty bucketNm [])       (MkNonEmpty (col bucketNm) [col codeNm])
  , baseRel directNoteRel   (MkNonEmpty bucketNm [itemNm]) (MkNonEmpty (col bucketNm) [col itemNm])
  , baseRel directMirrorRel (MkNonEmpty bucketNm [itemNm]) (MkNonEmpty (col bucketNm) [col itemNm])
  , baseRel blockedKeyRel   (MkNonEmpty kNm [])            (MkNonEmpty (col kNm) [])
  , baseRel judgedItemRel   (MkNonEmpty idNm [])           (MkNonEmpty (col idNm) [col kNm])
  , baseRel plainRowRel     (MkNonEmpty idNm [])           (MkNonEmpty (col idNm) [])
  -- StoredView(bucket, item) = (Member ⋈ BucketMeta) ∪ DirectNote
  , derivedRel storedViewRel (MkNonEmpty (attr bucketNm) [attr itemNm])
      (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation memberRel) []
          , MkAtom (SourceRelation bucketMetaRel) [MkBinding bucketNm (a0 bucketNm)] ]
          []
          (MkNonEmpty (MkProjected bucketNm (HeadTerm (a0 bucketNm))) [MkProjected itemNm (HeadTerm (a0 itemNm))]))
        [ MkRule
            [ MkAtom (SourceRelation directNoteRel) [] ]
            []
            (MkNonEmpty (MkProjected bucketNm (HeadTerm (a0 bucketNm))) [MkProjected itemNm (HeadTerm (a0 itemNm))]) ])
  -- StoredMirror(bucket, item) = StoredView ∪ DirectMirror (cascade callee of StoredView!)
  , derivedRel storedMirrorRel (MkNonEmpty (attr bucketNm) [attr itemNm])
      (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation storedViewRel) [] ]
          []
          (MkNonEmpty (MkProjected bucketNm (HeadTerm (a0 bucketNm))) [MkProjected itemNm (HeadTerm (a0 itemNm))]))
        [ MkRule
            [ MkAtom (SourceRelation directMirrorRel) [] ]
            []
            (MkNonEmpty (MkProjected bucketNm (HeadTerm (a0 bucketNm))) [MkProjected itemNm (HeadTerm (a0 itemNm))]) ]) ]

denialLaw : ConstraintDesc
denialLaw =
  MkConstraint (nm "BlockedJudgedKey") Hidden
    (RuleDenial (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation judgedItemRel) []
        , MkAtom (SourceRelation blockedKeyRel) [MkBinding kNm (a0 kNm)] ]
        []
        (MkNonEmpty (MkProjected idNm (HeadTerm (a0 idNm))) [])) [])))

allQueries : List QueryDesc
allQueries =
  [ MkQuery pagedStoredQ Many [MkParam bucketNm (ParamScalar int4Ty)]
      (RelPage
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation storedViewRel) [MkBinding bucketNm (ExprParam bucketNm)] ]
            []
            (MkNonEmpty (MkProjected bucketNm (HeadTerm (ExprParam bucketNm))) [MkProjected itemNm (HeadTerm (a0 itemNm))])) []))
        (MkNonEmpty (MkOrdering itemNm Ascending) [])
        PagePositioned)
      [] [] PremiseNone
  , MkQuery readMirrorQ Many [MkParam bucketNm (ParamScalar int4Ty)]
      (RelTake
        (RelOrder
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation storedMirrorRel) [MkBinding bucketNm (ExprParam bucketNm)] ]
              []
              (MkNonEmpty (MkProjected bucketNm (HeadTerm (ExprParam bucketNm))) [MkProjected itemNm (HeadTerm (a0 itemNm))])) []))
          (MkNonEmpty (MkOrdering itemNm Ascending) []))
        (CountLiteral (MkSafeInt 10 Refl)))
      [] [] PremiseNone ]

insertProg : Name -> Name -> NonEmpty AttributeDesc -> UpdateProgramDesc
insertProg progName relName hd =
  oneStratumProgram progName ModeCall [MkParam rowsNm (ParamRelation hd)]
    (MkNonEmpty (oneBranch ChangeInsert relName (TuplesParam rowsNm) []) []) [] [] []

seedSetupProg, addMemberProg, addBucketMetaAProg, addDirectNoteProg, addDirectMirrorProg, addJudgedProg, addJudgedAltProg, addPlainProg : UpdateProgramDesc
seedSetupProg =
  oneStratumProgram seedSetupW ModeCall
    [ MkParam metasNm (ParamRelation (MkNonEmpty (attr bucketNm) [attr codeNm]))
    , MkParam blockedNm (ParamRelation (MkNonEmpty (attr kNm) [])) ]
    (MkNonEmpty (oneBranch ChangeInsert bucketMetaRel (TuplesParam metasNm) [])
                [oneBranch ChangeInsert blockedKeyRel (TuplesParam blockedNm) []])
    [] [] []
addMemberProg       = insertProg addMemberW       memberRel       (MkNonEmpty (attr bucketNm) [attr itemNm])
addBucketMetaAProg  = insertProg addBucketMetaAW  bucketMetaRel   (MkNonEmpty (attr bucketNm) [attr codeNm])
addDirectNoteProg   = insertProg addDirectNoteW   directNoteRel   (MkNonEmpty (attr bucketNm) [attr itemNm])
addDirectMirrorProg = insertProg addDirectMirrorW directMirrorRel (MkNonEmpty (attr bucketNm) [attr itemNm])
addJudgedProg       = insertProg addJudgedW       judgedItemRel   (MkNonEmpty (attr idNm) [attr kNm])
-- Same judge probe as addJudged, but rows is parameter #3 ($3) instead of #1 ($1)!
addJudgedAltProg =
  oneStratumProgram addJudgedAltW ModeCall
    [ MkParam pad1Nm (ParamScalar int4Ty)
    , MkParam pad2Nm (ParamScalar int4Ty)
    , MkParam rowsNm (ParamRelation (MkNonEmpty (attr idNm) [attr kNm])) ]
    (MkNonEmpty (oneBranch ChangeInsert judgedItemRel (TuplesParam rowsNm) []) []) [] [] []
addPlainProg        = insertProg addPlainW        plainRowRel     (MkNonEmpty (attr idNm) [])

data Variant
  = V1BothInline
  | V2LiftShrinkGrow
  | V3GrowJudgeC
  | V3GrowJudgeCRev
  | V4CascadeCallee

writesOf : Variant -> List UpdateProgramDesc
writesOf V1BothInline     = [seedSetupProg, addMemberProg, addDirectNoteProg, addJudgedProg, addJudgedAltProg, addPlainProg]
writesOf V2LiftShrinkGrow = [seedSetupProg, addMemberProg, addBucketMetaAProg, addDirectNoteProg, addJudgedProg, addPlainProg]
writesOf V3GrowJudgeC     = [seedSetupProg, addMemberProg, addBucketMetaAProg, addDirectNoteProg, addJudgedProg, addPlainProg]
writesOf V3GrowJudgeCRev  = [seedSetupProg, addMemberProg, addBucketMetaAProg, addDirectNoteProg, addJudgedProg, addPlainProg]
writesOf V4CascadeCallee  = [seedSetupProg, addMemberProg, addDirectNoteProg, addDirectMirrorProg, addJudgedProg, addJudgedAltProg, addPlainProg]

mkPrincipals : Variant -> (List PrincipalDesc, List PolicyDesc, NonEmpty Name)
mkPrincipals v =
  let seeder = MkPrincipal seederP [] [] [seedSetupW, addPlainW] [] [] [] [] []
      seederPols = [MkPolicy seederP bucketMetaRel PolicyAll, MkPolicy seederP blockedKeyRel PolicyAll, MkPolicy seederP plainRowRel PolicyAll]
      wA = case v of
        V1BothInline    => MkPrincipal writerAP [] [] [addMemberW, addJudgedW, addJudgedAltW] [] [] [] [] []
        V4CascadeCallee => MkPrincipal writerAP [] [] [addMemberW, addJudgedW, addJudgedAltW] [] [] [] [] []
        _               => MkPrincipal writerAP [] [] [addBucketMetaAW] [] [] [] [] []
      wAPols = case v of
        V1BothInline    => [MkPolicy writerAP memberRel PolicyAll, MkPolicy writerAP judgedItemRel PolicyAll]
        V4CascadeCallee => [MkPolicy writerAP memberRel PolicyAll, MkPolicy writerAP judgedItemRel PolicyAll]
        _               => [MkPolicy writerAP bucketMetaRel PolicyAll]
      wB = case v of
        V1BothInline    => MkPrincipal writerBP [] [] [addMemberW, addDirectNoteW, addJudgedW, addJudgedAltW] [] [] [] [] []
        V4CascadeCallee => MkPrincipal writerBP [] [] [addMemberW, addDirectNoteW, addDirectMirrorW, addJudgedW] [] [] [] [] []
        _               => MkPrincipal writerBP [] [] [addMemberW, addDirectNoteW, addJudgedW] [] [] [] [] []
      wBPols = case v of
        V4CascadeCallee => [MkPolicy writerBP memberRel PolicyAll, MkPolicy writerBP directNoteRel PolicyAll, MkPolicy writerBP directMirrorRel PolicyAll, MkPolicy writerBP judgedItemRel PolicyAll]
        _               => [MkPolicy writerBP memberRel PolicyAll, MkPolicy writerBP directNoteRel PolicyAll, MkPolicy writerBP judgedItemRel PolicyAll]
      wC = MkPrincipal writerCP [] [] [addJudgedW] [] [] [] [] []
      wCPols = [MkPolicy writerCP judgedItemRel PolicyAll]
      rA = MkPrincipal readerAP [] [pagedStoredQ, readMirrorQ] [] [] [] [] [] []
      rAPols = [ MkPolicy readerAP memberRel PolicyAll, MkPolicy readerAP bucketMetaRel PolicyAll
               , MkPolicy readerAP directNoteRel PolicyAll, MkPolicy readerAP directMirrorRel PolicyAll
               , MkPolicy readerAP storedViewRel PolicyAll, MkPolicy readerAP storedMirrorRel PolicyAll ]
      rB = MkPrincipal readerBP [] [pagedStoredQ] [] [] [] [] [] []
      rBPols = [ MkPolicy readerBP memberRel PolicyAll, MkPolicy readerBP bucketMetaRel PolicyAll
               , MkPolicy readerBP directNoteRel PolicyAll, MkPolicy readerBP storedViewRel PolicyAll ]
  in case v of
       V1BothInline    => ([seeder, wA, wB, rA], seederPols ++ wAPols ++ wBPols ++ rAPols, MkNonEmpty seederP [writerAP, writerBP, readerAP])
       V2LiftShrinkGrow => ([seeder, wA, wB, rA, rB], seederPols ++ wAPols ++ wBPols ++ rAPols ++ rBPols, MkNonEmpty seederP [writerAP, writerBP, readerAP, readerBP])
       V3GrowJudgeC    => ([seeder, wA, wB, wC, rA, rB], seederPols ++ wAPols ++ wBPols ++ wCPols ++ rAPols ++ rBPols, MkNonEmpty seederP [writerAP, writerBP, writerCP, readerAP, readerBP])
       V3GrowJudgeCRev => ([rB, rA, wC, wB, wA, seeder], rBPols ++ rAPols ++ wCPols ++ wBPols ++ wAPols ++ seederPols, MkNonEmpty readerBP [readerAP, writerCP, writerBP, writerAP, seederP])
       V4CascadeCallee => ([seeder, wA, wB, rA], seederPols ++ wAPols ++ wBPols ++ rAPols, MkNonEmpty seederP [writerAP, writerBP, readerAP])

descOf : Variant -> SemanticDesc
descOf v =
  let (ps, pols, loginPs) = mkPrincipals v
      login = MkLoginRole appLogin loginPs (MkPositiveInt 4 Refl) (MkPositiveInt 10000 Refl) in
  oneLayer (MkSchema rootNm noNames [] [] [] allRelations [denialLaw] [] [] [] pols allQueries [] (writesOf v) ps [login] [] [] [] [] [])

record Compiled where
  constructor MkCompiled
  label : String
  advice : AdviceMode
  desc : SemanticDesc
  objects : List StoredObject

compileOne : (0 pg : Pg19Assumed) -> String -> AdviceMode -> Variant -> Either String Compiled
compileOne pg lbl adv v =
  let d = descOf v in
  case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
    Refused rs => Left (lbl ++ " checkInstallation refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)))
    Internal ice => Left (lbl ++ " checkInstallation ICE: " ++ renderDoc (iceDoc ice))
    Done ci => case lower BootstrapSuperuser adv ci noBundleImports of
      Refused rs => Left (lbl ++ " lower refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)))
      Internal ice => Left (lbl ++ " lower ICE: " ++ renderDoc (iceDoc ice))
      Done lp => Right (MkCompiled lbl adv d (nub (map storedOf (loweredObjects lp))))

fnNameText : StoredObject -> Maybe String
fnNameText o = case o.key of
  FunctionKey q => Just (catalogText q.name)
  _ => Nothing

isPrefixFn : String -> StoredObject -> Bool
isPrefixFn p o = case fnNameText o of
  Just s => isPrefixOf p s
  Nothing => False

-- MaintainSource functions are KFunction with prefix `w__` (WriteFn are KWriteFunction with prefix `w__`).
maintainKeys : Compiled -> List ObjKey
maintainKeys c = map (.key) (filter (\o => o.kind == KFunction && isPrefixFn "w__" o) c.objects)

judgeKeys : Compiled -> List ObjKey
judgeKeys c = map (.key) (filter (\o => o.kind == KFunction && isPrefixFn "j__" o && any (isInfixOf "\"BlockedKey\"") (neToList o.statements)) c.objects)

maintainCallKeys : Compiled -> List ObjKey
maintainCallKeys c = map (.key) (filter (\o => o.kind == KFunction && isPrefixFn "m__" o) c.objects)

rankKeys : Compiled -> List ObjKey
rankKeys c = map (.key) (filter (\o => o.kind == KFunction && isPrefixFn "rf__" o) c.objects)

-- Write-side rank functions (`RankInsert`/`RankDelete`/`RankApply`) have empty callers (`[]`);
-- read-side rank functions (`RankSelect`/`RankCount`) have non-empty callers.
rankReadKeys : Compiled -> List ObjKey
rankReadKeys c = map (.key) (filter (\o => isPrefixFn "rf__" o && hasCallers o) c.objects)
  where
    hasCallers : StoredObject -> Bool
    hasCallers (MkStoredObject _ KFunction _ _ _ (FunctionParts _ (_ :: _)) _ _ _) = True
    hasCallers _ = False

rankWriteKeys : Compiled -> List ObjKey
rankWriteKeys c = map (.key) (filter (\o => isPrefixFn "rf__" o && noCallers o) c.objects)
  where
    noCallers : StoredObject -> Bool
    noCallers (MkStoredObject _ KFunction _ _ _ (FunctionParts _ []) _ _ _) = True
    noCallers _ = False

plainWriteKeys : Compiled -> List ObjKey
plainWriteKeys c = map (.key) (filter (\o => o.kind == KWriteFunction && any (isInfixOf "\"PlainRow\"") (neToList o.statements)) c.objects)

showKey : ObjKey -> String
showKey k = classText (objClass k) ++ ":" ++ joinBy "." (keyParts k)

-- Pairwise content-address integrity check between two compiled installations:
--   1. Every pair of content-addressed objects with equal ObjKey MUST be structurally equal (`o1 == o2`) AND
--      byte-equal in serialized JSON (`printJson (storedJson o1) == printJson (storedJson o2)`).
--   2. `diffStored c1.objects c2.objects` MUST NEVER return `Malformed` (zero ContentDiffers).
checkPair : Compiled -> Compiled -> List String
checkPair c1 c2 =
  let ca1 = contentObjects c1.objects
      ca2 = contentObjects c2.objects
      map2 = mapFromList (map (\o => (o.key, o)) ca2)
      keyViolations = concatMap (\o1 => case lookupMap o1.key map2 of
        Missing => []
        Found o2 =>
          (if o1 == o2 then [] else [c1.label ++ " vs " ++ c2.label ++ ": content key " ++ showKey o1.key ++ " has o1 /= o2"])
            ++ (if printJson (storedJson o1) == printJson (storedJson o2) then [] else [c1.label ++ " vs " ++ c2.label ++ ": content key " ++ showKey o1.key ++ " has differing storedJson"])) ca1
      diffViolation = case diffStored c1.objects c2.objects of
        Diffed _ _ => []
        Malformed fs => [c1.label ++ " vs " ++ c2.label ++ ": diffStored returned Malformed (" ++ show (length (neToList fs)) ++ " faults)"]
  in keyViolations ++ diffViolation

contractOf : String -> InstallationContract
contractOf lbl =
  let login = catalogName (spell (Grizzle.Name.LoginRole rt (ident "app"))) in
  singleContract (MkMember login (sha256Utf8 lbl))

-- End-to-end Migrate.Draft.draft check: v1Off (fresh) -> v2Off (open-window expand) -> v2Off (--contract).
draftCycleChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
draftCycleChecks pg =
  let d1 = descOf V1BothInline
      d2 = descOf V2LiftShrinkGrow in
  case (checkInstallation pg Fresh authorsOnly (unspanned d1 (MkEmitMap [])),
        checkInstallation pg Fresh authorsOnly (unspanned d2 (MkEmitMap []))) of
    (Done ci1, Done ci2) =>
      case (lower BootstrapSuperuser AdviceOff ci1 noBundleImports,
            lower BootstrapSuperuser AdviceOff ci2 noBundleImports) of
        (Done lp1, Done lp2) =>
          let c1 = contractOf "cai-v1"
              c2 = contractOf "cai-v2"
              t1 = MkTarget rt d1 d1 AdviceOff c1 [] (loweredObjects lp1) (loweredCatalogue lp1) (loweredRobust lp1)
                     (CommittedPlan [] [] emptyMap) (loweredCodebook lp1) [] [] [] in
          case draft pg Fresh t1 noAuthorization of
            Done (Drafted _ _ s1) =>
              let s1Keys = map (.key) (snapshotObjects s1)
                  t2Open = MkTarget rt d2 d2 AdviceOff c2 [c1] (loweredObjects lp2) (loweredCatalogue lp2) (loweredRobust lp2)
                             (CommittedPlan s1Keys [] emptyMap) (loweredCodebook lp2) [] [] [] in
              case draft pg (Installed s1) t2Open noAuthorization of
                Done dOpen@(Drafted _ _ s2) =>
                  let sqlOpen = concatMap folderFileText (draftFiles dOpen)
                      s2Keys = map (.key) (snapshotObjects s2)
                      t2Close = MkTarget rt d2 d2 AdviceOff c2 [] (loweredObjects lp2) (loweredCatalogue lp2) (loweredRobust lp2)
                                  (CommittedPlan [] [] emptyMap) (loweredCodebook lp2) [] [] []
                      closed = draft pg (Installed s2) t2Close ({ contract := True } noAuthorization)
                      v1Maint = map (.key) (filter (\o => o.kind == KFunction && isPrefixFn "w__" o) (snapshotObjects s1))
                      v1Judge = map (.key) (filter (\o => o.kind == KFunction && isPrefixFn "j__" o && any (isInfixOf "\"BlockedKey\"") (neToList o.statements)) (snapshotObjects s1)) in
                  [ ("draft v1 -> v2 open window succeeds with zero GZ0920 and zero DROP FUNCTION",
                      not (isInfixOf "DROP FUNCTION" sqlOpen))
                  , ("draft v1 -> v2 open window retains v1 MaintainSource and JudgeFn alongside new v2 ones",
                      all (\k => elem k s2Keys) v1Maint && all (\k => elem k s2Keys) v1Judge)
                  , ("draft v2 --contract closes window and drops retired v1 MaintainSource and JudgeFn",
                      case closed of
                        Done dClose@(Drafted _ _ s3) =>
                          let sqlClose = concatMap folderFileText (draftFiles dClose)
                              s3Keys = map (.key) (snapshotObjects s3) in
                          isInfixOf "DROP FUNCTION" sqlClose
                            && any (\k => not (elem k s3Keys)) v1Maint
                            && all (\k => not (elem k s3Keys)) v1Judge
                        _ => False) ]
                _ => [("draft v1 -> v2 open window succeeds (no GZ0920)", False)]
            _ => [("draft fresh v1 succeeds", False)]
        _ => [("both v1 and v2 lower cleanly", False)]
    _ => [("both v1 and v2 check cleanly", False)]

-- Content-address integrity & ServesBeside online ADD COLUMN --fill checks for `g.load` staging tables
-- (`Lower.LoadStage`: `stageObj`/`stageKeyObj` and `paramsObj`/`paramsKeyObj`):
--   - `loadV1`: base `LoadItem(id, code)`, `Claim(task, holder)`, `Ended(task, holder)` + `g.load` `loadItems`
--     and guarded `g.load` `commitGuarded` (creating 2 input stages + 1 parameter stage = 3 `st__*` tables).
--   - `loadV1Extra`: identical staged shapes plus an unrelated `Extra` table -> identical `st__*` keys.
--   - `loadV2`: adds `LoadItem.tag`, `Claim.epoch`, `Ended.epoch`, and scalar param `epoch` on `commitGuarded`
--     -> all 3 `st__*` keys differ from `loadV1`, zero `ContentDiffers` across all 9 pairs, and `Migrate.Draft.draft`
--     succeeds under `ServesBeside` keeping `DEFAULT 0` and retaining all 3 v1 `st__*` tables beside the 3 new ones.
loadStageChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
loadStageChecks pg =
  let itemRelN   = nm "LoadItem"
      claimRelN  = nm "LoadClaim"
      endedRelN  = nm "LoadEnded"
      extraRelN  = nm "LoadExtra"
      tagNm      = nm "tag"
      taskNm     = nm "task"
      holderNm   = nm "holder"
      epochNm    = nm "epoch"
      loadItemsW = nm "loadItems"
      commitGW   = nm "commitGuarded"
      loaderP    = nm "loader"
      mkLoadDesc : Bool -> Bool -> SemanticDesc
      mkLoadDesc isV2 withExtra =
        let itemCols  = MkNonEmpty (col idNm) (col codeNm :: (if isV2 then [col tagNm] else []))
            claimCols = MkNonEmpty (col taskNm) (col holderNm :: (if isV2 then [col epochNm] else []))
            endedCols = MkNonEmpty (col taskNm) (col holderNm :: (if isV2 then [col epochNm] else []))
            itemHd    = MkNonEmpty (attr idNm) (attr codeNm :: (if isV2 then [attr tagNm] else []))
            rels      = [ baseRel itemRelN  (MkNonEmpty idNm [])   itemCols
                        , baseRel claimRelN (MkNonEmpty taskNm []) claimCols
                        , baseRel endedRelN (MkNonEmpty taskNm []) endedCols ]
                        ++ (if withExtra then [baseRel extraRelN (MkNonEmpty idNm []) (MkNonEmpty (col idNm) [])] else [])
            loadItemsP =
              oneStratumProgram loadItemsW ModeLoad [MkParam rowsNm (ParamRelation itemHd)]
                (MkNonEmpty (oneBranch ChangeInsert itemRelN (TuplesParam rowsNm) []) []) [] [] []
            claimBinds = [MkBinding taskNm (ExprParam taskNm), MkBinding holderNm (ExprParam holderNm)]
                         ++ (if isV2 then [MkBinding epochNm (ExprParam epochNm)] else [])
            endedProj  = MkNonEmpty (MkProjected taskNm (HeadTerm (ExprParam taskNm)))
                           (MkProjected holderNm (HeadTerm (ExprParam holderNm))
                             :: (if isV2 then [MkProjected epochNm (HeadTerm (ExprParam epochNm))] else []))
            itemProj   = MkNonEmpty (MkProjected idNm (HeadTerm (a0 idNm)))
                           (MkProjected codeNm (HeadTerm (a0 codeNm))
                             :: (if isV2 then [MkProjected tagNm (HeadTerm (a0 tagNm))] else []))
            commitParams =
              [MkParam taskNm (ParamScalar int4Ty), MkParam holderNm (ParamScalar int4Ty)]
                ++ (if isV2 then [MkParam epochNm (ParamScalar int4Ty)] else [])
                ++ [MkParam rowsNm (ParamRelation itemHd)]
            commitGP =
              oneStratumProgram commitGW ModeLoad commitParams
                (MkNonEmpty
                  (oneBranch ChangeInsert endedRelN
                    (TuplesExpr (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation claimRelN) claimBinds]
                              [ExprAntijoin (SourceRelation endedRelN) [MkBinding taskNm (ExprParam taskNm)]]
                              endedProj) []))) [])
                  [ oneBranch ChangeInsert itemRelN
                      (TuplesExpr (RelRules (MkNonEmpty
                        (MkRule [MkAtom (SourceRelationParam rowsNm) [], MkAtom (SourceRelation claimRelN) claimBinds]
                                [ExprAntijoin (SourceRelation endedRelN) [MkBinding taskNm (ExprParam taskNm)]]
                                itemProj) []))) [] ])
                [] [] []
            pols = [ MkPolicy loaderP itemRelN PolicyAll
                   , MkPolicy loaderP claimRelN PolicyAll
                   , MkPolicy loaderP endedRelN PolicyAll ]
            pr   = MkPrincipal loaderP [] [] [loadItemsW, commitGW] [] [] [] [] []
            logR = MkLoginRole appLogin (MkNonEmpty loaderP []) (MkPositiveInt 4 Refl) (MkPositiveInt 10000 Refl) in
        oneLayer (MkSchema rootNm noNames [] [] [] rels [] [] [] [] pols [] [] [loadItemsP, commitGP] [pr] [logR] [] [] [] [] [])
      compileDesc : String -> SemanticDesc -> Either String (Compiled, (ci : CheckedInstallation ** LoweredPrograms ci))
      compileDesc lbl d = case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
        Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
          Done lp => Right (MkCompiled lbl AdviceOff d (nub (map storedOf (loweredObjects lp))), (ci ** lp))
          Refused rs => Left (lbl ++ " lower refused")
          Internal _ => Left (lbl ++ " lower ICE")
        Refused rs => Left (lbl ++ " check refused")
        Internal _ => Left (lbl ++ " check ICE")
      stageKeysOf : Compiled -> List ObjKey
      stageKeysOf c = map (.key) (filter (\o => o.kind == KTable && isStageTbl o) c.objects)
        where
          isStageTbl : StoredObject -> Bool
          isStageTbl o = case o.key of
            TypeRelKey q => isPrefixOf "st__" (catalogText q.name)
            _ => False
      fillEntryAt : Nat -> String -> FillValue -> List FillEntry
      fillEntryAt i colStr val = case parseTarget colStr of
        Found (MkTarget (AttrTarget r c)) => [MkFillEntry [AtKey "fills", AtIndex i] r c val]
        _ => []
      fillsAuth : MigrationAuth
      fillsAuth =
        MkMigrationAuth [] []
          (fillEntryAt 0 "Cai.LoadItem.tag" (FillInteger 0)
            ++ fillEntryAt 1 "Cai.LoadClaim.epoch" (FillInteger 0)
            ++ fillEntryAt 2 "Cai.LoadEnded.epoch" (FillInteger 0))
          [] NoRetirement [] False
  in case (compileDesc "load-v1" (mkLoadDesc False False),
           compileDesc "load-v1-extra" (mkLoadDesc False True),
           compileDesc "load-v2" (mkLoadDesc True False)) of
       (Right (c1, (_ ** lp1)), Right (c1e, _), Right (c2, (_ ** lp2))) =>
         let cs : List Compiled
             cs = [c1, c1e, c2]
             violations = concatMap (\a => concatMap (\b => checkPair a b) cs) cs
             st1  = stageKeysOf c1
             st1e = stageKeysOf c1e
             st2  = stageKeysOf c2
             d1 = c1.desc
             d2 = c2.desc
             ct1 = contractOf "load-v1"
             ct2 = contractOf "load-v2"
             t1 = MkTarget rt d1 d1 AdviceOff ct1 [] (loweredObjects lp1) (loweredCatalogue lp1) (loweredRobust lp1)
                    (CommittedPlan [] [] emptyMap) (loweredCodebook lp1) [] [] []
             draftOk = case draft pg Fresh t1 noAuthorization of
               Done (Drafted _ _ s1) =>
                 let s1Keys = map (.key) (snapshotObjects s1)
                     t2Open = MkTarget rt d2 d2 AdviceOff ct2 [ct1] (loweredObjects lp2) (loweredCatalogue lp2) (loweredRobust lp2)
                                (CommittedPlan s1Keys [] emptyMap) (loweredCodebook lp2) [] [] [] in
                 case draft pg (Installed s1) t2Open fillsAuth of
                   Done dOpen@(Drafted _ _ s2) =>
                     let sqlOpen = concatMap folderFileText (draftFiles dOpen)
                         s2Keys = map (.key) (snapshotObjects s2)
                         t2Close = MkTarget rt d2 d2 AdviceOff ct2 [] (loweredObjects lp2) (loweredCatalogue lp2) (loweredRobust lp2)
                                     (CommittedPlan [] [] emptyMap) (loweredCodebook lp2) [] [] [] in
                     isInfixOf "ADD COLUMN \"tag\" int4 CONSTRAINT \"tag__not_null\" NOT NULL DEFAULT 0" sqlOpen
                       && not (isInfixOf "DROP DEFAULT" sqlOpen)
                       && all (\k => elem k s2Keys) st1
                       && all (\k => elem k s2Keys) st2
                       && case draft pg (Installed s2) t2Close ({ contract := True } noAuthorization) of
                            Done (Drafted _ _ _) => True
                            _ => False
                   _ => False
               _ => False
         in [ ("g.load staging tables: all 9 pairs preserve content-address integrity with zero ContentDiffers",
                isNil violations)
            , ("g.load staging tables: unchanged staged columns keep identical st__* keys (2 input + 1 params)",
                length st1 == 3 && sort st1 == sort st1e)
            , ("g.load staging tables: adding column + scalar param gives 3 fresh st__* keys disjoint from v1",
                length st2 == 3 && all (\k => not (elem k st1)) st2)
            , ("g.load staging tables: Migrate.Draft v1 -> v2 --fill under ServesBeside succeeds with zero GZ0920, keeps DEFAULT, retains v1+v2 st__* tables, and --contract succeeds",
                draftOk) ]
       _ => [("g.load staging table variants compile cleanly", False)]

covering
main : IO ()
main = do
  pg <- assumePg19
  let specs : List (String, AdviceMode, Variant) =
        [ ("v1-off",      AdviceOff, V1BothInline)
        , ("v1-on",       AdviceOn,  V1BothInline)
        , ("v2-off",      AdviceOff, V2LiftShrinkGrow)
        , ("v2-on",       AdviceOn,  V2LiftShrinkGrow)
        , ("v3-off",      AdviceOff, V3GrowJudgeC)
        , ("v3-rev-off",  AdviceOff, V3GrowJudgeCRev)
        , ("v4-casc-off", AdviceOff, V4CascadeCallee) ]
  case traverse (\(l, a, v) => compileOne pg l a v) specs of
    Left err => do putStrLn ("FAIL compile: " ++ err); exitFailure
    Right cs@[v1Off, v1On, v2Off, v2On, v3Off, v3RevOff, v4CascOff] => do
      let pairViolations = concatMap (\c1 => concatMap (\c2 => checkPair c1 c2) cs) cs
          checks : List (String, Bool) =
            [ ("all 49 ordered installation pairs preserve content-address integrity (key equality => o1 == o2 && byte-equal storedJson) and zero diffStored Malformed",
                isNil pairViolations)
            , ("v1-off has 2 MaintainSource functions (StoredView + StoredMirror) and v2-off changes StoredView's key when writerA lifts to m__*",
                length (maintainKeys v1Off) == 2 && length (maintainKeys v2Off) == 2 && maintainKeys v1Off /= maintainKeys v2Off)
            , ("MaintainSource keys change between AdviceOff and AdviceOn",
                maintainKeys v1Off /= maintainKeys v1On)
            , ("cascading MaintainSource: changing callee StoredMirror's callers changes BOTH StoredMirror AND caller StoredView keys",
                length (maintainKeys v4CascOff) == 2
                  && all (\k => not (elem k (maintainKeys v1Off))) (maintainKeys v4CascOff))
            , ("JudgeFn: addJudged ($1) and addJudgedAlt ($3) share 1 JudgeFn in v1-off with strictly dense parameter name p__1",
                length (judgeKeys v1Off) == 1
                  && all (\o => any (isInfixOf "(p__1 ") (neToList o.statements))
                         (filter (\o => o.kind == KFunction && isPrefixFn "j__" o) v1Off.objects))
            , ("JudgeFn keys are pairwise distinct across v1 [A,B], v2 [B], v3 [B,C], and v1-on (AdviceOn)",
                length (judgeKeys v2Off) == 1 && length (judgeKeys v3Off) == 1 && length (judgeKeys v1On) == 1
                  && judgeKeys v1Off /= judgeKeys v2Off
                  && judgeKeys v2Off /= judgeKeys v3Off
                  && judgeKeys v1Off /= judgeKeys v3Off
                  && judgeKeys v1Off /= judgeKeys v1On)
            , ("MaintainCallFn (m__*) is emitted in v2 and its key changes between AdviceOff and AdviceOn",
                not (isNil (maintainCallKeys v2Off)) && not (isNil (maintainCallKeys v2On))
                  && maintainCallKeys v2Off /= maintainCallKeys v2On)
            , ("RankFunction: read-side keys (Select/Count) change when readerB joins (v1 -> v2) while write-side keys (Insert/Delete/Apply) stay identical for same AdviceMode and change across AdviceOff vs AdviceOn",
                length (rankKeys v1Off) == 7 && length (rankKeys v2Off) == 7
                  && length (rankReadKeys v1Off) == 4 && length (rankReadKeys v2Off) == 4
                  && length (rankWriteKeys v1Off) == 3 && length (rankWriteKeys v2Off) == 3
                  && rankReadKeys v1Off /= rankReadKeys v2Off
                  && sort (rankWriteKeys v1Off) == sort (rankWriteKeys v2Off)
                  && rankWriteKeys v1Off /= rankWriteKeys v1On
                  && rankReadKeys v1Off /= rankReadKeys v1On)
            , ("WriteFn: empty-advice PlainRow write function key changes between AdviceOff and AdviceOn",
                length (plainWriteKeys v1Off) == 1 && length (plainWriteKeys v1On) == 1
                  && plainWriteKeys v1Off /= plainWriteKeys v1On)
            , ("canonical caller sorting: reversed principal declaration order produces identical content keys",
                sort (maintainKeys v3Off) == sort (maintainKeys v3RevOff)
                  && sort (judgeKeys v3Off) == sort (judgeKeys v3RevOff)
                  && sort (maintainCallKeys v3Off) == sort (maintainCallKeys v3RevOff)
                  && sort (rankKeys v3Off) == sort (rankKeys v3RevOff)) ]
            ++ draftCycleChecks pg
            ++ loadStageChecks pg
          failures = filter (not . snd) checks
      traverse_ (\v => putStrLn ("FAIL violation: " ++ v)) pairViolations
      traverse_ (\(lbl, _) => putStrLn ("FAIL " ++ lbl)) failures
      if isNil failures
        then putStrLn ("grizzle-migrate-content-integrity: " ++ show (length checks) ++ " checks passed (49 pairs verified)")
        else exitFailure
    Right _ => do putStrLn "FAIL unexpected compiled list length"; exitFailure
