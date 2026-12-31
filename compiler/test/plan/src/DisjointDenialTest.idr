||| Column-disjoint UpdateOp elimination for denial, derived-tuple, derived-key, and derived-inclusion commit-time probes
||| (`Analysis.Catalogue.{probesFor,denialGained,localizedProbeBinds}`, `Plan.Catalogue.{tupleGainsBody,keyGainsOtherwise,derivedRowsOtherwise}`,
||| `Logical.Definitions.transitiveTableDemands`):
|||
||| Positive (column-disjoint updates emit 0 probes for unread denials/derived constraints, while touching updates still emit):
||| 1. `BasicDisjoint`: `T(id, a, b)` with `DenialReadsA` reading `(id, a)` and `DenialReadsB` reading `(id, b)`.
|||    - `updateB` (`UPDATE T SET b`) emits 0 probes for `DenialReadsA` and 1 probe for `DenialReadsB`.
|||    - `updateA` (`UPDATE T SET a`) emits 1 probe for `DenialReadsA` and 0 probes for `DenialReadsB`.
||| 2. `ComputedCol`: `T(id, a, b, c = computed(b + 1))` with `DenialReadsC` reading `(id, c)`.
|||    - `updateB` (`UPDATE T SET b`) MUST STILL emit 1 probe for `DenialReadsC` (soundness positive control).
|||    - `updateA` (`UPDATE T SET a`) emits 0 probes for `DenialReadsC` (`c` does not depend on `a`).
||| 3. `AntijoinDenial`: `P(id, a)` and `T(id, a, b)` with `DenialMissingT` = `P(id, a) ▷ T(id, a)` (`NOT EXISTS`).
|||    - `updateB` (`UPDATE T SET b`) emits 0 probes for `DenialMissingT`.
|||    - `updateA` (`UPDATE T SET a`) emits 1 probe for `DenialMissingT`.
||| 4. `MultiChange`: `T(id, a, b)` + `Child(id, cid, x)` with `DenialChildT` joining `Child` and `T(id, a)` (`x > a`).
|||    - `insertChildAndUpdateB` (`INSERT Child` + `UPDATE T SET b`) emits ONLY 1 probe (`RowsArrive` from `INSERT Child`),
|||      NOT a redundant `RowsGainedOtherwise` probe for `UPDATE T SET b`.
|||    - `updateBThenUpdateA` (Stratum 0 `UPDATE T SET b`, Stratum 1 `UPDATE T SET a`) emits ONLY 1 probe (for `UPDATE T SET a`),
|||      NOT 2 probes.
||| 5. `OpaqueDisjoint` + `OpaqueTouchingNeg`: `T(id, a, b)` with `CountByA = GroupBy a, COUNT(*)` and `DenialCountA` (`cnt > 3`).
|||    - `updateB` (`UPDATE T SET b`) compiles cleanly with 0 refusals and 0 probes for `DenialCountA`.
|||    - `updateA` (`UPDATE T SET a`, separate negative schema) MUST STILL fail closed (`ProbeDerivedGainsOtherwise`).
||| 6. `DerivedConstraints`: `T(id, a, b)` + `Child(id)` + `ViewA(id, a)` projecting only `(id, a)` of `T`,
|||    with derived tuple constraint `ViewA_ok`, derived key `ViewA_key`, and inclusion `Child[id] ⊆ ViewA[id]`.
|||    - `updateB` (`UPDATE T SET b`) emits 0 probes for `ViewA_ok`, `ViewA_key`, and `ChildInViewA`.
|||    - `updateA` (`UPDATE T SET a`) emits probes for `ViewA_ok` and `ViewA_key`.
||| 7. `MemberFoldDisjoint` + `MemberFoldTouchingNeg`: `Owner(id, total)` with `RuleSequence` + `RuleFold MonoidSum` over
|||    `Member(id, seq, amount, note)`; `DenialOwnerTotal` joins `Member(id, seq)` (not reading `amount`/`note`) with `Owner(id, total)`.
|||    - `updateMemberNote` (`UPDATE Member SET note`) compiles cleanly with 0 probes.
|||    - `updateMemberAmount` (`UPDATE Member SET amount`, separate negative schema) MUST STILL fail closed (`ProbeDerivedGainsOtherwise`)
|||      because the update advances `Owner.total` which the denial reads.
module DisjointDenialTest

import Decidable.Equality
import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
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
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Check.Codebook
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Logical.Write as LW
import Grizzle.Logical.Build
import Grizzle.Logical.Definitions
import Grizzle.Logical.SetWiseCheck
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

covering
nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => nm "fallback"

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

covering
posInt : Integer -> PositiveInt
posInt i = case mkPositiveInt i of
  IsPositiveInt p => p
  _ => posInt 1

covering
mkSNat : Nat -> SafeNat
mkSNat n = case mkSafeNat n of
  IsSafeNat s => s
  _ => mkSNat 0

covering
intText : Integer -> IntegerText
intText i = let s = show i in case decEq (isIntegerText s) True of
  Yes ok => MkIntegerText s ok
  No _ => intText 0

covering
litInt : Integer -> ExprDesc
litInt i = ExprLiteral (ValueInteger (intText i))

covering
zeroVal : ValueDesc
zeroVal = ValueInteger (intText 0)

covering
attrAt : Nat -> String -> ExprDesc
attrAt i a = ExprAttribute (mkSNat i) (nm a)

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

int4Ty : TypeDesc
int4Ty = TypeScalar ScalarInt4

natTy : TypeDesc
natTy = TypeScalar ScalarNatural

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
renderOf cs = andThen (user "disjdenial") (\root =>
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
  analysisProbeCount : Nat

planWrites : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List WriteSummary)
planWrites pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      sp = storagePlanOf ls in
  andThen (orderedChecks (schemaOf ls)) $ \ks =>
  let defs = definitionsOf ls
      ds = denialsIR ls
      analysisCounts = map (\w =>
        let wn = (LW.WriteIR.path w).declName.name.userNameText
            ps = commitProbesOf defs ks ds (foundedBy (schemaOf ls) w) w in
        (wn, length ps)) (writePrograms ls) in
  andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => map (writeSummary analysisCounts) (plannedWrites pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (schemaRoot (envOf (schemaOf ls)))) []))
  where
    probeSummary : PlannedProbe {r} p ar -> ProbeSummary
    probeSummary pr = MkProbeSummary (identText pr.violation.name) (printBody pr.probe.sql) (printAdvice pr.probe.advice)

    writeSummary : List (String, Nat) -> PlannedWrite {r} v p c rp -> WriteSummary
    writeSummary acs w =
      let nm' = case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText
          ac = case find (\(k, _) => k == nm') acs of
                 Just (_, n) => n
                 Nothing => 999 in
      MkWriteSummary nm' (map probeSummary (writeProbes w)) ac

covering
sideOf : String -> NonEmpty String -> SideDesc
sideOf rel (MkNonEmpty c cs) = MkSide (nm rel) (MkNonEmpty (TermAttribute (nm c)) (map (TermAttribute . nm) cs)) []

covering
relParam : String -> NonEmpty (String, TypeDesc) -> ParamDesc
relParam pname (MkNonEmpty (a, t) more) =
  MkParam (nm pname) (ParamRelation (MkNonEmpty (MkAttribute (nm a) t) (map (\(x, ty) => MkAttribute (nm x) ty) more)))

covering
simpleWrite : String -> Desc.Ast.ChangeOp -> String -> NonEmpty (String, TypeDesc) -> UpdateProgramDesc
simpleWrite wname op rel attrs =
  oneStratumProgram (nm wname) ModeCall [relParam "rows" attrs]
    (MkNonEmpty (oneBranch op (nm rel) (TuplesParam (nm "rows")) []) [])
    [] [] []

covering
mkSchemaWith : String -> List RelationDesc -> List ConstraintDesc -> List LockGroupDesc -> List String -> List UpdateProgramDesc -> SemanticDesc
mkSchemaWith sname rels constrs groups policyRels writes =
  let policies = map (\r => MkPolicy (nm "writer") (nm r) PolicyAll) policyRels
      principal = MkPrincipal (nm "writer") [] [] (map (.name) writes) [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "writer") []) (posInt 4) (posInt 1000)
  in oneLayer (MkSchema (nm sname) (MkNameSet [] Refl) [] [] [] rels constrs groups [] [] policies [] [] writes [principal] [login] [] [] [] [] [])

-- 1. BasicDisjoint: T(id, a, b) with DenialReadsA (a > 10) and DenialReadsB (b > 10)
covering
basicDisjointDesc : SemanticDesc
basicDisjointDesc =
  let grp = MkLockGroup (nm "TLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      tRel = MkRelation (nm "T")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "TLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller
            , MkBaseAttribute (nm "b") int8Ty WritingCaller ]))
      denialA = MkConstraint (nm "DenialReadsA") Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "T")) []]
            [ExprCompare CompareGt (attrAt 0 "a") (litInt 10)]
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id"))) [])) [])))
      denialB = MkConstraint (nm "DenialReadsB") Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "T")) []]
            [ExprCompare CompareGt (attrAt 0 "b") (litInt 10)]
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id"))) [])) [])))
      writes =
        [ simpleWrite "insertT" ChangeInsert "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty), ("b", int8Ty)])
        , simpleWrite "updateB" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("b", int8Ty)])
        , simpleWrite "updateA" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)]) ]
  in mkSchemaWith "BasicDisjoint" [tRel] [denialA, denialB] [grp] ["T"] writes

-- 2. ComputedCol: T(id, a, b : int4, c : int8 = computed(int8(b) + 1)) with DenialReadsC (c > 10)
covering
computedColDesc : SemanticDesc
computedColDesc =
  let grp = MkLockGroup (nm "TLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      tRel = MkRelation (nm "T")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "TLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller
            , MkBaseAttribute (nm "b") int4Ty WritingCaller
            , MkBaseAttribute (nm "c") int8Ty (WritingComputed (ExprCompute FnAdd [ExprCast int8Ty (ExprRow (nm "b")), litInt 1])) ]))
      denialC = MkConstraint (nm "DenialReadsC") Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "T")) []]
            [ExprCompare CompareGt (attrAt 0 "c") (litInt 10)]
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id"))) [])) [])))
      writes =
        [ simpleWrite "insertT" ChangeInsert "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty), ("b", int4Ty)])
        , simpleWrite "updateB" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("b", int4Ty)])
        , simpleWrite "updateA" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)]) ]
  in mkSchemaWith "ComputedCol" [tRel] [denialC] [grp] ["T"] writes

-- 3. AntijoinDenial: P(id, a) and T(id, a, b) with DenialMissingT = P ▷ T(id, a)
covering
antijoinDenialDesc : SemanticDesc
antijoinDenialDesc =
  let grp = MkLockGroup (nm "TLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      pRel = MkRelation (nm "P")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly (ClockUnderGroup (nm "TLock")))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller ]))
      tRel = MkRelation (nm "T")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "TLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller
            , MkBaseAttribute (nm "b") int8Ty WritingCaller ]))
      denialAnti = MkConstraint (nm "DenialMissingT") Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "P")) []]
            [ExprAntijoin (SourceRelation (nm "T"))
              [ MkBinding (nm "id") (attrAt 0 "id")
              , MkBinding (nm "a") (attrAt 0 "a") ]]
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id"))) [])) [])))
      writes =
        [ simpleWrite "insertT" ChangeInsert "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty), ("b", int8Ty)])
        , simpleWrite "insertP" ChangeInsert "P" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)])
        , simpleWrite "updateB" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("b", int8Ty)])
        , simpleWrite "updateA" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)]) ]
  in mkSchemaWith "AntijoinDenial" [pRel, tRel] [denialAnti] [grp] ["P", "T"] writes

-- 4. MultiChange: T(id, a, b) + Child(id, cid, x) with DenialChildT joining Child and T(id, a) (x > a)
covering
multiChangeDesc : SemanticDesc
multiChangeDesc =
  let grp = MkLockGroup (nm "TLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      tRel = MkRelation (nm "T")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "TLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller
            , MkBaseAttribute (nm "b") int8Ty WritingCaller ]))
      childRel = MkRelation (nm "Child")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "cid"]) (WriteInsertOnly (ClockUnderGroup (nm "TLock")))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "cid") int8Ty WritingCaller
            , MkBaseAttribute (nm "x") int8Ty WritingCaller ]))
      fk = MkConstraint (nm "ChildInT") Hidden
        (RuleInclusion (sideOf "Child" (MkNonEmpty "id" [])) (sideOf "T" (MkNonEmpty "id" [])))
      denialChild = MkConstraint (nm "DenialChildT") Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation (nm "Child")) []
            , MkAtom (SourceRelation (nm "T")) [MkBinding (nm "id") (attrAt 0 "id")] ]
            [ExprCompare CompareGt (attrAt 0 "x") (attrAt 1 "a")]
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
              [MkProjected (nm "cid") (HeadTerm (attrAt 0 "cid"))])) [])))
      insertChildAndUpdateB =
        oneStratumProgram (nm "insertChildAndUpdateB") ModeCall
          [ relParam "children" (MkNonEmpty ("id", int8Ty) [("cid", int8Ty), ("x", int8Ty)])
          , relParam "updates" (MkNonEmpty ("id", int8Ty) [("b", int8Ty)]) ]
          (MkNonEmpty
            (oneBranch ChangeInsert (nm "Child") (TuplesParam (nm "children")) [])
            [oneBranch ChangeUpdate (nm "T") (TuplesParam (nm "updates")) []])
          [] [] []
      updateBThenUpdateA =
        MkUpdateProgram (nm "updateBThenUpdateA") ModeCall
          [ relParam "ub" (MkNonEmpty ("id", int8Ty) [("b", int8Ty)])
          , relParam "ua" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)]) ]
          (MkNonEmpty
            (MkStratumDesc [] (MkNonEmpty (oneBranch ChangeUpdate (nm "T") (TuplesParam (nm "ub")) []) []))
            [MkStratumDesc [] (MkNonEmpty (oneBranch ChangeUpdate (nm "T") (TuplesParam (nm "ua")) []) [])])
          [] [] [] []
      writes =
        [ simpleWrite "insertT" ChangeInsert "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty), ("b", int8Ty)])
        , insertChildAndUpdateB
        , updateBThenUpdateA ]
  in mkSchemaWith "MultiChange" [tRel, childRel] [fk, denialChild] [grp] ["T", "Child"] writes

-- 5a. OpaqueDisjoint: T(id, a, b) with CountByA = GroupBy a, COUNT(*) and DenialCountA (cnt > 3)
covering
opaqueSchema : String -> List UpdateProgramDesc -> SemanticDesc
opaqueSchema sname extraWrites =
  let grp = MkLockGroup (nm "TLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      tRel = MkRelation (nm "T")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "TLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller
            , MkBaseAttribute (nm "b") int8Ty WritingCaller ]))
      countByA = MkRelation (nm "CountByA")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "a") []))
          (MkNonEmpty (MkAttribute (nm "a") int8Ty) [MkAttribute (nm "cnt") natTy])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "T")) []] []
              (MkNonEmpty (MkProjected (nm "a") (HeadTerm (attrAt 0 "a")))
                [MkProjected (nm "cnt") HeadCountNatural])) [])) [])
      denialCnt = MkConstraint (nm "DenialCountA") Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "CountByA")) []]
            [ExprCompare CompareGt (attrAt 0 "cnt") (litInt 3)]
            (MkNonEmpty (MkProjected (nm "a") (HeadTerm (attrAt 0 "a"))) [])) [])))
      writes = simpleWrite "insertT" ChangeInsert "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty), ("b", int8Ty)]) :: extraWrites
  in mkSchemaWith sname [tRel, countByA] [denialCnt] [grp] ["T"] writes

covering
opaqueDisjointDesc : SemanticDesc
opaqueDisjointDesc = opaqueSchema "OpaqueDisj" [simpleWrite "updateB" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("b", int8Ty)])]

covering
opaqueTouchingNegDesc : SemanticDesc
opaqueTouchingNegDesc = opaqueSchema "OpaqueNeg" [simpleWrite "updateA" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)])]

-- 6. DerivedConstraints: ViewA(id, a) over T(id, a, b) with derived tuple constraint, derived key, and derived inclusion
covering
derivedConstraintsDesc : SemanticDesc
derivedConstraintsDesc =
  let grp = MkLockGroup (nm "TLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      tRel = MkRelation (nm "T")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "TLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "a") int8Ty WritingCaller
            , MkBaseAttribute (nm "b") int8Ty WritingCaller ]))
      childRel = MkRelation (nm "Child")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly (ClockUnderGroup (nm "TLock")))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller) []))
      viewA = MkRelation (nm "ViewA")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
          (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "a") int8Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "T")) []]
              [ExprCompare CompareGe (attrAt 0 "a") (litInt 0)]
              (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                [MkProjected (nm "a") (HeadTerm (attrAt 0 "a"))])) [])) [])
      keyA = MkRelation (nm "KeyA")
        (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "a") []))
          (MkNonEmpty (MkAttribute (nm "a") int8Ty) [MkAttribute (nm "id") int8Ty])
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "T")) []]
              []
              (MkNonEmpty (MkProjected (nm "a") (HeadTerm (attrAt 0 "a")))
                [MkProjected (nm "id") (HeadTerm (attrAt 0 "id"))])) [])) [])
      constrs =
        [ MkConstraint (nm "ViewA_ok") Hidden
            (RuleTuple (nm "ViewA") (ExprCompare CompareLe (ExprField (nm "a")) (litInt 100)))
        , MkConstraint (nm "ChildInViewA") Hidden
            (RuleInclusion (sideOf "Child" (MkNonEmpty "id" [])) (sideOf "ViewA" (MkNonEmpty "id" []))) ]
      writes =
        [ simpleWrite "insertT" ChangeInsert "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty), ("b", int8Ty)])
        , simpleWrite "insertChild" ChangeInsert "Child" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "updateB" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("b", int8Ty)])
        , simpleWrite "updateA" ChangeUpdate "T" (MkNonEmpty ("id", int8Ty) [("a", int8Ty)]) ]
  in mkSchemaWith "DerivedConstr" [tRel, childRel, viewA, keyA] constrs [grp] ["T", "Child"] writes

-- 7. MemberFold: Owner(id, total) + Member(id, seq, amount, note); DenialOwnerTotal reads Member(id, seq) and Owner(id, total)
covering
memberFoldSchema : String -> List UpdateProgramDesc -> SemanticDesc
memberFoldSchema sname extraWrites =
  let grp = MkLockGroup (nm "OLock") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept
      owner = MkRelation (nm "Owner")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "OLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "cnt") natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute (nm "total") int4Ty (WritingAccumulated zeroVal) ]))
      member = MkRelation (nm "Member")
        (DefinitionBase (MkNonEmpty (nm "id") [nm "seq"]) (WriteMutable (nm "OLock"))
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "seq") natTy WritingCaller
            , MkBaseAttribute (nm "amount") int4Ty WritingCaller
            , MkBaseAttribute (nm "note") int8Ty WritingCaller ]))
      constrs =
        [ MkConstraint (nm "members") Hidden
            (RuleSequence (sideOf "Member" (MkNonEmpty "id" ["seq"])) (MkSlots (nm "Owner") (nm "cnt")) SequenceCaller)
        , MkConstraint (nm "sumAmount") Hidden
            (RuleFold (nm "members") MonoidSum
              (sideOf "Member" (MkNonEmpty "id" ["amount"]))
              (sideOf "Owner" (MkNonEmpty "id" ["total"])))
        , MkConstraint (nm "DenialOwnerTotal") Hidden
            (RuleDenial (RelRules (MkNonEmpty
              (MkRule
                [ MkAtom (SourceRelation (nm "Member")) []
                , MkAtom (SourceRelation (nm "Owner")) [MkBinding (nm "id") (attrAt 0 "id")] ]
                [ExprCompare CompareGt (attrAt 1 "total") (litInt 100)]
                (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attrAt 0 "id")))
                  [MkProjected (nm "seq") (HeadTerm (attrAt 0 "seq"))])) []))) ]
      writes =
        [ simpleWrite "insertOwner" ChangeInsert "Owner" (MkNonEmpty ("id", int8Ty) [])
        , simpleWrite "insertMember" ChangeInsert "Member" (MkNonEmpty ("id", int8Ty) [("seq", natTy), ("amount", int4Ty), ("note", int8Ty)]) ]
        ++ extraWrites
  in mkSchemaWith sname [owner, member] constrs [grp] ["Owner", "Member"] writes

covering
memberFoldDisjointDesc : SemanticDesc
memberFoldDisjointDesc =
  memberFoldSchema "FoldDisj" [simpleWrite "updateMemberNote" ChangeUpdate "Member" (MkNonEmpty ("id", int8Ty) [("seq", natTy), ("note", int8Ty)])]

covering
memberFoldTouchingNegDesc : SemanticDesc
memberFoldTouchingNegDesc =
  memberFoldSchema "FoldNeg" [simpleWrite "updateMemberAmount" ChangeUpdate "Member" (MkNonEmpty ("id", int8Ty) [("seq", natTy), ("amount", int4Ty)])]

checkNoSeqScan : String -> List WriteSummary -> List String
checkNoSeqScan label ws =
  concatMap (\w => concatMap (\p =>
    if isInfixOf "SEQ_SCAN(" p.advice
      then [label ++ "/" ++ w.writeName ++ "/" ++ p.constraint ++ " advises SEQ_SCAN: " ++ p.advice]
      else []) w.probes) ws

checkProbeCount : String -> List WriteSummary -> String -> String -> Nat -> List String
checkProbeCount label ws wn cn want = case filter (\w => w.writeName == wn) ws of
  [w] =>
    let ps = filter (\p => p.constraint == cn) w.probes in
    if length ps == want then []
    else [label ++ "/" ++ wn ++ " has " ++ show (length ps) ++ " probes for " ++ cn ++ ", expected " ++ show want]
  other => [label ++ "/" ++ wn ++ " planned " ++ show (length other) ++ " times, expected 1"]

checkAnalysisCount : String -> List WriteSummary -> String -> Nat -> List String
checkAnalysisCount label ws wn want = case filter (\w => w.writeName == wn) ws of
  [w] =>
    if w.analysisProbeCount == want then []
    else [label ++ "/" ++ wn ++ " has " ++ show w.analysisProbeCount ++ " Analysis commitProbes, expected " ++ show want]
  other => [label ++ "/" ++ wn ++ " planned " ++ show (length other) ++ " times, expected 1"]

checkPositive : (0 pg : Pg19Assumed) -> String -> SemanticDesc -> (List WriteSummary -> List String) -> List String
checkPositive pg label d extra = case planWrites pg d of
  Done ws => checkNoSeqScan label ws ++ extra ws
  Refused (MkNonEmpty r rs) => map (\x => label ++ " refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
  Internal ice => [label ++ " internal: " ++ renderDoc (iceDoc ice)]

checkRefusedWith : (0 pg : Pg19Assumed) -> String -> SemanticDesc -> String -> List String
checkRefusedWith pg label d expectedSubstr = case planWrites pg d of
  Done _ => [label ++ " planned unexpectedly, expected refusal containing: " ++ expectedSubstr]
  Refused (MkNonEmpty r rs) =>
    let msgs = map (renderDoc . refusalMessage) (r :: rs)
        hits = filter (isInfixOf expectedSubstr) msgs in
    if length hits == 1 && length msgs == 1 then []
    else [label ++ " expected 1x refusal (" ++ expectedSubstr ++ "), got: " ++ show msgs]
  Internal ice => [label ++ " internal: " ++ renderDoc (iceDoc ice)]

gainsMsg : String
gainsMsg = "planning a probe of the rows a derived relation gains otherwise than by an insert"

covering
main : IO ()
main = do
  pg <- assumePg19
  let failures =
        checkPositive pg "BasicDisjoint" basicDisjointDesc (\ws =>
          checkProbeCount "BasicDisjoint" ws "updateB" "DenialReadsA" 0
          ++ checkProbeCount "BasicDisjoint" ws "updateB" "DenialReadsB" 1
          ++ checkAnalysisCount "BasicDisjoint" ws "updateB" 1
          ++ checkProbeCount "BasicDisjoint" ws "updateA" "DenialReadsA" 1
          ++ checkProbeCount "BasicDisjoint" ws "updateA" "DenialReadsB" 0
          ++ checkAnalysisCount "BasicDisjoint" ws "updateA" 1)
        ++ checkPositive pg "ComputedCol" computedColDesc (\ws =>
          checkProbeCount "ComputedCol" ws "updateB" "DenialReadsC" 1
          ++ checkAnalysisCount "ComputedCol" ws "updateB" 1
          ++ checkProbeCount "ComputedCol" ws "updateA" "DenialReadsC" 0
          ++ checkAnalysisCount "ComputedCol" ws "updateA" 0)
        ++ checkPositive pg "AntijoinDenial" antijoinDenialDesc (\ws =>
          checkProbeCount "AntijoinDenial" ws "updateB" "DenialMissingT" 0
          ++ checkAnalysisCount "AntijoinDenial" ws "updateB" 0
          ++ checkProbeCount "AntijoinDenial" ws "updateA" "DenialMissingT" 1
          ++ checkAnalysisCount "AntijoinDenial" ws "updateA" 1)
        ++ checkPositive pg "MultiChange" multiChangeDesc (\ws =>
          checkProbeCount "MultiChange" ws "insertChildAndUpdateB" "DenialChildT" 1
          ++ checkAnalysisCount "MultiChange" ws "insertChildAndUpdateB" 2
          ++ checkProbeCount "MultiChange" ws "updateBThenUpdateA" "DenialChildT" 1
          ++ checkAnalysisCount "MultiChange" ws "updateBThenUpdateA" 1)
        ++ checkPositive pg "OpaqueDisjoint" opaqueDisjointDesc (\ws =>
          checkProbeCount "OpaqueDisjoint" ws "updateB" "DenialCountA" 0
          ++ checkAnalysisCount "OpaqueDisjoint" ws "updateB" 0)
        ++ checkRefusedWith pg "OpaqueTouchingNeg" opaqueTouchingNegDesc gainsMsg
        ++ checkPositive pg "DerivedConstraints" derivedConstraintsDesc (\ws =>
          checkProbeCount "DerivedConstraints" ws "updateB" "ViewA_ok" 0
          ++ checkProbeCount "DerivedConstraints" ws "updateB" "KeyA__pkey" 0
          ++ checkProbeCount "DerivedConstraints" ws "updateB" "ChildInViewA" 0
          ++ checkAnalysisCount "DerivedConstraints" ws "updateB" 0
          ++ checkProbeCount "DerivedConstraints" ws "updateA" "ViewA_ok" 1
          ++ checkProbeCount "DerivedConstraints" ws "updateA" "KeyA__pkey" 1)
        ++ checkPositive pg "MemberFoldDisjoint" memberFoldDisjointDesc (\ws =>
          checkProbeCount "MemberFoldDisjoint" ws "updateMemberNote" "DenialOwnerTotal" 0
          ++ checkAnalysisCount "MemberFoldDisjoint" ws "updateMemberNote" 0)
        ++ checkRefusedWith pg "MemberFoldTouchingNeg" memberFoldTouchingNegDesc gainsMsg
  case failures of
    [] => putStrLn "DisjointDenialTest: PASS (7 positive column-disjoint/computed/antijoin/multi/opaque/derived/fold + 2 fail-closed negatives)"
    fs => do
      putStrLn ("FAIL DisjointDenialTest: " ++ show (length fs) ++ " failures")
      traverse_ (\f => putStrLn ("  " ++ f)) fs
      exitFailure
