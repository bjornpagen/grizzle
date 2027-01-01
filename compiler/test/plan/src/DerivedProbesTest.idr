||| Regression tests for derived commit-time probes in Plan.Catalogue:
||| 1. `ProbeDerivedGainsOtherwise`: PutOp / UpdateOp / DeleteOp against derived tuple constraints and derived keys
|||    reading mutable base tables positively or negatively (`ClockCheck`, `ClockOpen`, `ClockActive`, `ClockKeyView`).
||| 2. `ProbeDerivedRowsOtherwise`: DerivedLeavers through nested antijoins (`Valid = Item |> (Hold |> Lift)`) and
|||    multi-atom antijoins (`OpenSnap = Snap |> (Closer >< Item)`), plus `SeekChildrenOfLeavers` over
|||    `ProbeThroughDefinitions` (`TagChild -> Valid` on `UpdateOp` / `PutOp`).
||| 3. `ProbeDerivedKeyArm` & `ProbeUnfusedDerivedArrivals`: derived keys whose arms hold nested antijoins
|||    (`Standing = (Hold |> Lift) U (Event |> (Hold |> Lift)) U (Item |> (Hold |> Lift) |> Event)`) or derived-relation
|||    antijoins (`LimitedAttempt = Attempt |> ExemptMember`, where `ExemptMember` aggregates over `MemberRule`).
||| 4. `GZ0307` on twice-read plain derived joins (`MemberPair` joining `MemberView = BaseMember >< BaseRoot` twice).
||| 5. Negative fail-closed (`fixtures/derived-probes-refused.desc`): antijoin correlating on a modified non-key column
|||    of a `PutOp` table (`Untagged`) MUST remain refused `ProbeDerivedGainsOtherwise`.
||| 6. A law stated over a derived relation is its body's expansion: where a delete, a put or an update makes the
|||    relation gain rows, the law probes as the same law written out over the base relations does, each statement a
|||    seek from the written rows and none a scan: O(k log n) for k written rows over n stored. The statements are the
|||    written-out law's own where the gained rows set into the law's one region, and seek the same indexes where
|||    they are sought first and the law's head read from them (the law joins another relation to the derived one, or
|||    the antijoin reads a column the derived relation's head drops): `fixtures/derived-law-delete.desc` beside
|||    `fixtures/derived-law-delete-written.desc`, one law each way; `fixtures/derived-law-gains.desc`, each law
|||    beside the same law written out: a selection, a relation joined in the law, a relation joined inside the
|||    derived relation, a derived relation read through another, two antijoins, an antijoin on a modified column.
||| 7. Two nested antijoins (`fixtures/derived-probes-two-antijoins.desc`, `fixtures/derived-nested-antijoin.desc`): an
|||    insert into a relation read under two nested antijoins (`Lift` in `Standing`'s arms `Event |> (Hold |> Lift)` and
|||    `Item |> (Hold |> Lift) |> Event`, and both named derived middle `MiddleNamed` and inline query middle
|||    `middleInline` across inclusion child, inclusion parent, derived key, tuple constraint, and denial constraint)
|||    plans pinned O(k log n) probes (0 SEQ_SCAN) and loses 0 rows on a derived parent.
||| 8. Negative fail-closed nested antijoins (`fixtures/derived-nested-antijoin-{unpinned,depth3,agg,parent-delete}.desc`):
|||    unpinned chain (no shared column), 3rd nested antijoin, aggregation in the chain, and deleting under two antijoins
|||    of a derived parent MUST stay refused GZ0090.
module DerivedProbesTest

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Roster
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Endpoint
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Index
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Statement

%default total

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (user "derivedprobes") (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)))

record ProbeSummary where
  constructor MkProbeSummary
  constraint : String
  sql : String
  advice : String

record WriteSummary where
  constructor MkWriteSummary
  writeName : String
  probes : List ProbeSummary

planWrites : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List WriteSummary)
planWrites pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => map writeSummary (plannedWrites pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (schemaRoot (envOf (schemaOf ls)))) []))
  where
    probeSummary : PlannedProbe {r} p ar -> ProbeSummary
    probeSummary pr = MkProbeSummary (identText pr.violation.name) (printBody pr.probe.sql) (printAdvice pr.probe.advice)

    writeSummary : PlannedWrite {r} v p c rp -> WriteSummary
    writeSummary w =
      let nm = case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText in
      MkWriteSummary nm (map probeSummary (writeProbes w))

checkPositive : List WriteSummary -> List String
checkPositive ws =
  -- 1. ProbeDerivedGainsOtherwise: PutOp / UpdateOp / DeleteOp on positive & negative reads + derived key
  checkWrite "putClock" "ClockCheck_ge_lo" 1 ["Anchor__pkey"]
  ++ checkWrite "putClock" "ClockActive_non_neg" 2 ["NOT EXISTS", "Clock__pkey", "Anchor__pkey"]
  ++ checkWrite "putClock" "ClockOpen_non_neg" 0 []
  ++ checkWrite "updClock" "ClockCheck_ge_lo" 1 ["Anchor__pkey"]
  ++ checkWrite "updClock" "ClockActive_non_neg" 2 ["NOT EXISTS", "Clock__pkey", "Anchor__pkey"]
  ++ checkWrite "updClock" "ClockOpen_non_neg" 0 []
  -- ClockKeyView reads only Clock.k (PK), never Clock.(lim, val), so updClock provably cannot gain rows.
  ++ checkWrite "updClock" "ClockKeyView__pkey" 0 []
  ++ checkWrite "delClock" "ClockOpen_non_neg" 1 ["NOT EXISTS", "Anchor__pkey", "Clock__pkey"]
  ++ checkWrite "delClock" "ClockKeyView__pkey" 3 ["NOT EXISTS", "Anchor__pkey", "Item__pkey"]
  -- 2. ProbeDerivedRowsOtherwise: nested & multi-atom & FacetUnion+computed-col DerivedLeavers + SeekChildrenOfLeavers
  ++ checkWrite "addHold" "Event_in_Valid" 1 ["NOT EXISTS", "Event__pkey", "Item__pkey", "Hold__pkey", "Lift__pkey"]
  ++ checkWrite "addHold" "Budget_in_CastLimit" 1 ["NOT EXISTS", "Budget__pkey", "Anchor__pkey"]
  ++ checkWrite "addCloser" "Mark_in_OpenSnap" 1 ["NOT EXISTS", "Mark__pkey", "Snap__pkey"]
  ++ checkWrite "addCloser" "Budget_in_CastLimit" 1 ["NOT EXISTS", "Budget__pkey", "Anchor__pkey"]
  -- TagChild_in_Valid checks TagChild[k] ⊆ Valid[k] (PK only), so updating TagChild.label provably cannot violate it.
  ++ checkWrite "updTagChild" "TagChild_in_Valid" 0 []
  ++ checkWrite "putTagChild" "TagChild_in_Valid" 1 ["NOT EXISTS", "Item__pkey", "Hold__pkey", "Lift__pkey"]
  -- 3. ProbeDerivedKeyArm & ProbeUnfusedDerivedArrivals: Standing + LimitedAttempt
  ++ checkWrite "addHold" "Standing__pkey" 3 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]
  ++ checkWrite "addEvent" "Standing__pkey" 3 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]
  ++ checkWrite "addAttempt" "LimitedAttempt__pkey" 1 ["NOT EXISTS", "Attempt__pkey", "MemberRule__"]
  -- 4. GZ0307 twice-read plain derived Join: MemberPair reading MemberView twice
  ++ checkWrite "addStep" "MemberPair_same_grp" 1 ["BaseMember__pkey", "BaseRoot__pkey"]
  where
    checkWrite : String -> String -> Nat -> List String -> List String
    checkWrite wn cn minCount required = case filter (\w => w.writeName == wn) ws of
      [w] =>
        let ps = filter (\p => p.constraint == cn) w.probes
            combined = concatMap (\p => p.sql ++ " " ++ p.advice ++ "\n") ps in
        (if (minCount == 0 && isNil ps) || (minCount > 0 && length ps >= minCount) then []
         else [wn ++ " has " ++ show (length ps) ++ " probes for " ++ cn ++ ", expected " ++ (if minCount == 0 then "0" else ">= " ++ show minCount)])
        ++ concatMap (\p => if isInfixOf "SEQ_SCAN(" p.advice then [wn ++ "/" ++ cn ++ " advises SEQ_SCAN: " ++ p.advice] else []) ps
        ++ concatMap (\tok => if isInfixOf tok combined then [] else [wn ++ "/" ++ cn ++ " missing " ++ tok ++ " in: " ++ combined]) required
      other => [wn ++ " planned " ++ show (length other) ++ " times, expected 1"]

covering
runPositive : (0 pg : Pg19Assumed) -> IO (List String)
runPositive pg = do
  Right text <- readFile "fixtures/derived-probes.desc"
    | Left e => pure ["positive fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["positive fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done ws => checkPositive ws
      Refused (MkNonEmpty r rs) => map (\x => "positive fixture refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
      Internal ice => ["positive fixture internal: " ++ renderDoc (iceDoc ice)]

covering
runNegative : (0 pg : Pg19Assumed) -> IO (List String)
runNegative pg = do
  Right text <- readFile "fixtures/derived-probes-refused.desc"
    | Left e => pure ["negative fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["negative fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done _ => ["negative fixture planned, expected 1x ProbeDerivedGainsOtherwise"]
      Refused (MkNonEmpty r rs) =>
        let msgs = map (renderDoc . refusalMessage) (r :: rs)
            gains = filter (isInfixOf "planning a probe of the rows a derived relation gains otherwise than by an insert") msgs in
        if length gains == 1 && length msgs == 1 then []
        else ["negative fixture expected 1x ProbeDerivedGainsOtherwise, got: " ++ show msgs]
      Internal ice => ["negative fixture internal: " ++ renderDoc (iceDoc ice)]

checkWriteProbes : List WriteSummary -> String -> String -> Nat -> List String -> List String
checkWriteProbes ws wn cn minCount required = case filter (\w => w.writeName == wn) ws of
  [w] =>
    let ps = filter (\p => p.constraint == cn) w.probes
        combined = concatMap (\p => p.sql ++ " " ++ p.advice ++ "\n") ps in
    (if (minCount == 0 && isNil ps) || (minCount > 0 && length ps >= minCount) then []
     else [wn ++ " has " ++ show (length ps) ++ " probes for " ++ cn ++ ", expected " ++ (if minCount == 0 then "0" else ">= " ++ show minCount)])
    ++ concatMap (\p => if isInfixOf "SEQ_SCAN(" p.advice then [wn ++ "/" ++ cn ++ " advises SEQ_SCAN: " ++ p.advice] else []) ps
    ++ concatMap (\tok => if isInfixOf tok combined then [] else [wn ++ "/" ++ cn ++ " missing " ++ tok ++ " in: " ++ combined]) required
  other => [wn ++ " planned " ++ show (length other) ++ " times, expected 1"]

covering
runTwoAntijoins : (0 pg : Pg19Assumed) -> IO (List String)
runTwoAntijoins pg = do
  Right text <- readFile "fixtures/derived-probes-two-antijoins.desc"
    | Left e => pure ["two-antijoins fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["two-antijoins fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done ws =>
        checkWriteProbes ws "addLift" "Standing__pkey" 2 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]
      Refused (MkNonEmpty r rs) => map (\x => "two-antijoins fixture refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
      Internal ice => ["two-antijoins fixture internal: " ++ renderDoc (iceDoc ice)]

covering
runNestedAntijoinPositive : (0 pg : Pg19Assumed) -> IO (List String)
runNestedAntijoinPositive pg = do
  Right text <- readFile "fixtures/derived-nested-antijoin.desc"
    | Left e => pure ["nested-antijoin fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["nested-antijoin fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Refused (MkNonEmpty r rs) => map (\x => "nested-antijoin fixture refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
      Internal ice => ["nested-antijoin fixture internal: " ++ renderDoc (iceDoc ice)]
      Done ws =>
        -- Named derived middle relation
        checkWriteProbes ws "addLift" "ChildNamedInTarget" 1 ["NOT EXISTS", "Item__pkey", "Target__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "WrappedNamedInTarget" 1 ["NOT EXISTS", "Item__pkey", "Target__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "RequiredInParentNamed" 0 []
        ++ checkWriteProbes ws "addLift" "RequiredInWrappedNamed" 0 []
        ++ checkWriteProbes ws "addLift" "KeyedNamed__pkey" 2 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "ActiveNamedWantPos" 1 ["NOT EXISTS", "Item__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "DenyNamed" 1 ["NOT EXISTS", "Item__pkey", "Denied__pkey", "Hold__pkey", "Lift__pkey"]
        -- Inline query middle
        ++ checkWriteProbes ws "addLift" "ChildInlineInTarget" 1 ["NOT EXISTS", "Item__pkey", "Target__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "RequiredInParentInline" 0 []
        ++ checkWriteProbes ws "addLift" "KeyedInline__pkey" 2 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "ActiveInlineWantPos" 1 ["NOT EXISTS", "Item__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addLift" "DenyInline" 1 ["NOT EXISTS", "Item__pkey", "Denied__pkey", "Hold__pkey", "Lift__pkey"]
        -- Write changing Hold and Lift together: parent loses rows via Hold (pinned), child/key/tuple gain rows via Lift (pinned)
        ++ checkWriteProbes ws "addHoldAndLift" "ChildNamedInTarget" 1 ["NOT EXISTS", "Item__pkey", "Target__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addHoldAndLift" "RequiredInParentNamed" 1 ["NOT EXISTS", "Required__pkey", "Item__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addHoldAndLift" "ChildInlineInTarget" 1 ["NOT EXISTS", "Item__pkey", "Target__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addHoldAndLift" "RequiredInParentInline" 1 ["NOT EXISTS", "Required__pkey", "Item__pkey", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addHoldAndLift" "KeyedNamed__pkey" 2 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]
        ++ checkWriteProbes ws "addHoldAndLift" "KeyedInline__pkey" 2 ["NOT EXISTS", "Hold__pkey", "Lift__pkey"]

covering
expectAllRefusedGZ0090 : (0 pg : Pg19Assumed) -> String -> Nat -> IO (List String)
expectAllRefusedGZ0090 pg name wantCount = do
  Right text <- readFile ("fixtures/" ++ name ++ ".desc")
    | Left e => pure [name ++ " fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => [name ++ " fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done _ => [name ++ " fixture planned, expected " ++ show wantCount ++ "x GZ0090 refusal"]
      Refused (MkNonEmpty r rs) =>
        let msgs = map (renderDoc . refusalMessage) (r :: rs)
            matching = filter (\m => orB (isInfixOf "planning a probe of the rows a derived relation gains otherwise than by an insert" m)
                                         (isInfixOf "planning a probe of the rows a write removes from a derived parent otherwise than by an insert under its antijoin" m)) msgs in
        if length matching == wantCount && length msgs == wantCount then []
        else [name ++ " expected " ++ show wantCount ++ "x GZ0090 probe refusal, got: " ++ show msgs]
      Internal ice => [name ++ " fixture internal: " ++ renderDoc (iceDoc ice)]

covering
runNestedAntijoinNegatives : (0 pg : Pg19Assumed) -> IO (List String)
runNestedAntijoinNegatives pg = do
  u <- expectAllRefusedGZ0090 pg "derived-nested-antijoin-unpinned" 2
  d3 <- expectAllRefusedGZ0090 pg "derived-nested-antijoin-depth3" 3
  ag <- expectAllRefusedGZ0090 pg "derived-nested-antijoin-agg" 2
  pd <- expectAllRefusedGZ0090 pg "derived-nested-antijoin-parent-delete" 1
  pure (u ++ d3 ++ ag ++ pd)

covering
runUnblockDerivedSelfJoin : (0 pg : Pg19Assumed) -> IO (List String)
runUnblockDerivedSelfJoin pg = do
  Right text <- readFile "fixtures/derived-unblock-selfjoin.desc"
    | Left e => pure ["unblock-selfjoin fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["unblock-selfjoin fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Refused (MkNonEmpty r rs) => map (\x => "unblock-selfjoin fixture refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
      Internal ice => ["unblock-selfjoin fixture internal: " ++ renderDoc (iceDoc ice)]
      Done ws => case filter (\w => w.writeName == "removeOwner") ws of
        [w] =>
          let ps = filter (\p => p.constraint == "NoLiveSpecWithoutTwoOwners") w.probes
              combined = concatMap (\p => p.sql ++ " " ++ p.advice ++ "\n") ps
              required = ["NOT EXISTS", "Spec__pkey", "Owner__pkey"] in
          (if length ps == 1 then []
           else ["removeOwner has " ++ show (length ps) ++ " probes for NoLiveSpecWithoutTwoOwners, expected 1"])
          ++ concatMap (\p => if isInfixOf "SEQ_SCAN(" p.advice then ["removeOwner advises SEQ_SCAN: " ++ p.advice] else []) ps
          ++ concatMap (\tok => if isInfixOf tok combined then [] else ["removeOwner missing " ++ tok ++ " in: " ++ combined]) required
        other => ["removeOwner planned " ++ show (length other) ++ " times, expected 1"]

-- A fixture's planned writes, or why it has none.
covering
plannedFixture : (0 pg : Pg19Assumed) -> String -> IO (Either (List String) (List WriteSummary))
plannedFixture pg name = do
  Right text <- readFile ("fixtures/" ++ name ++ ".desc")
    | Left e => pure (Left [name ++ " fixture unreadable: " ++ show e])
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => Left [name ++ " fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done ws => Right ws
      Refused (MkNonEmpty r rs) => Left (map (\x => name ++ " fixture refused: " ++ renderDoc (refusalMessage x)) (r :: rs))
      Internal ice => Left [name ++ " fixture internal: " ++ renderDoc (iceDoc ice)]

-- The statements a write runs for a constraint, each beside its advice, in one order whatever order they were planned in.
probeTexts : List WriteSummary -> String -> String -> Either String (List String)
probeTexts ws wn cn = case filter (\w => w.writeName == wn) ws of
  [w] => Right (sort (map (\p => p.sql ++ " " ++ p.advice) (filter (\p => p.constraint == cn) w.probes)))
  other => Left (wn ++ " planned " ++ show (length other) ++ " times, expected 1")

-- How a law over a derived relation's probes stand to the same law's written out: the statements themselves, or (the
-- rows the relation gains sought first, the law's head read from them) statements seeking the same indexes.
data Standing = SameStatements | SameSeeks

-- A law over a derived relation (`law` of `derived`'s write `wn`) probes as the same law written out does (`law'` of
-- `written`'s): `count` statements each way, none a scan, each naming every one of `required`.
sameProbes : Standing -> List WriteSummary -> List WriteSummary -> String -> String -> String -> Nat -> List String -> List String
sameProbes standing derived written wn law law' count required = case (probeTexts derived wn law, probeTexts written wn law') of
  (Right ds, Right ws) =>
    (case standing of
       SameStatements => if ds == ws then [] else [wn ++ "/" ++ law ++ " runs other statements than " ++ law' ++ ":\n    " ++ show ds ++ "\n    " ++ show ws]
       SameSeeks => [])
    ++ seeks law ds ++ seeks law' ws
  (Left e, _) => [e]
  (_, Left e) => [e]
  where
    seeks : String -> List String -> List String
    seeks l ps =
      (if length ps == count then [] else [wn ++ " has " ++ show (length ps) ++ " probes for " ++ l ++ ", expected " ++ show count ++ ": " ++ show ps])
      ++ concatMap (\p => if isInfixOf "SEQ_SCAN(" p then [wn ++ "/" ++ l ++ " advises SEQ_SCAN: " ++ p] else []) ps
      ++ concatMap (\p => concatMap (\tok => if isInfixOf tok p then [] else [wn ++ "/" ++ l ++ " missing " ++ tok ++ " in: " ++ p]) required) ps

covering
runLawOverDerived : (0 pg : Pg19Assumed) -> IO (List String)
runLawOverDerived pg = do
  Right derived <- plannedFixture pg "derived-law-delete"
    | Left fs => pure fs
  Right written <- plannedFixture pg "derived-law-delete-written"
    | Left fs => pure fs
  Right both <- plannedFixture pg "derived-law-gains"
    | Left fs => pure fs
  let pair : Standing -> String -> String -> Nat -> List String -> List String
      pair standing wn law count required = sameProbes standing both both wn law (law ++ "Written") count required
  pure $
    sameProbes SameStatements derived written "unmark" "NoUnmarked" "NoUnmarked" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey"]
    -- a delete under the antijoin: the law's atom alone, under a selection, joined to a relation, read through another
    -- derived relation, and under two antijoins (each delete unblocks through its own)
    ++ pair SameStatements "unmark" "NoUnmarked" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey"]
    ++ pair SameSeeks "unmark" "NoStrictUnmarked" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"]
    ++ pair SameSeeks "unmark" "NoStrictGroupUnmarked" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"]
    ++ pair SameStatements "unmark" "NoUnsettled" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Waiver__pkey"]
    ++ pair SameStatements "unwaive" "NoUnsettled" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Waiver__pkey"]
    ++ pair SameSeeks "unmark" "NoUnweighed" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"]
    -- the join inside the derived relation, the law its atom alone
    ++ sameProbes SameStatements both both "unmark" "NoMarklessStrict" "NoStrictUnmarkedWritten" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"]
    ++ sameProbes SameSeeks both both "unmark" "NoStrictUnweighed" "NoUnweighedWritten" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"]
    -- a put and an update of a column no antijoin but Unweighed's reads: only Unweighed gains rows
    ++ concatMap (\wn => concatMap (\law => pair SameStatements wn law 0 []) ["NoUnmarked", "NoStrictUnmarked", "NoStrictGroupUnmarked", "NoUnsettled"]
                           ++ sameProbes SameStatements both both wn "NoMarklessStrict" "NoStrictUnmarkedWritten" 0 []
                           ++ pair SameSeeks wn "NoUnweighed" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"]
                           ++ sameProbes SameSeeks both both wn "NoStrictUnweighed" "NoUnweighedWritten" 1 ["NOT EXISTS", "Item__pkey", "Mark__pkey", "Strict__pkey"])
                 ["remark", "reweigh"]
    -- a delete of a relation the law reads under no antijoin makes no relation gain a row
    ++ concatMap (\law => pair SameStatements "unwaive" law 0 []) ["NoUnmarked", "NoStrictUnmarked", "NoStrictGroupUnmarked", "NoUnweighed"]
    ++ sameProbes SameStatements both both "unwaive" "NoMarklessStrict" "NoStrictUnmarkedWritten" 0 []
    ++ sameProbes SameStatements both both "unwaive" "NoStrictUnweighed" "NoUnweighedWritten" 0 []

covering
main : IO ()
main = do
  pg <- assumePg19
  pos <- runPositive pg
  neg <- runNegative pg
  two <- runTwoAntijoins pg
  nestPos <- runNestedAntijoinPositive pg
  nestNeg <- runNestedAntijoinNegatives pg
  unb <- runUnblockDerivedSelfJoin pg
  law <- runLawOverDerived pg
  case pos ++ neg ++ two ++ nestPos ++ nestNeg ++ unb ++ law of
    [] => putStrLn "DerivedProbesTest: PASS (all 4 derived-probe categories + twice-read join + derived-antijoin unblock + nested-antijoin probes + fail-closed negatives + laws over derived relations)"
    fs => do
      putStrLn ("FAIL DerivedProbesTest: " ++ show (length fs) ++ " failures")
      traverse_ (\f => putStrLn ("  " ++ f)) fs
      exitFailure
