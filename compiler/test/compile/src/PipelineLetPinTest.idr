||| End-to-end compiler pipeline tests for post-Opt materialized `Let` raising-bound pin enforcement
||| (`Access.Terms.TermJudged` = `AsEmitted`, `Plan.Catalogue` refusal-vs-ICE construction):
|||
||| 1. Parameter-bounded hole read (`HoleReadParam`): `Doc(grp, owner, id, seq, body)` keyed `(grp, owner, id, seq)`,
|||    policy `owner = Sess.user`, aggregating `qDiv(k)` dynamically pinned by parameter `grp = k` projecting
|||    `max(100 / body)`, read once via `qDiv.bind({ k })` with reader pin `owner = Sess.user`:
|||    - `GroupPush` sees 0 unbound and 0 unpinned base-table scans and leaves `qDiv` unpinned as a `MATERIALIZED` CTE.
|||    - `Pipeline.answer` (`ReqGenerate`) returns `AnswerRefused` (never `AnswerIce`, never `AnswerGenerated`)
|||      with code `GZ0701` at `readDiv`'s exact site, `ReadOutsideView Doc (MissingConditions InRaisingBound _)`,
|||      naming `Doc` and stating that the bound must state the pin itself.
||| 2. Parameter-bounded hole write (`HoleWriteParam`): update program `writeDiv` inserting into `Audit` from the same
|||    parameter-bounded raising `qDiv.bind({ k })` with `owner = Sess.user` outside -> refused `GZ0701` (`InRaisingBound`).
||| 3. Constant-bounded read (`HoleReadConst` — original `grp = 1` shape restored beside `grp = k`):
|||    - `GroupPush` sees `grp = 1` is not dynamically pinned (`unpinnedTableCountIn = 1`) and pushes the read's total
|||      grouping-key filters `id = $i` and `owner = Sess.user` into `qDiv`'s `MATERIALIZED` CTE.
|||    - `Pipeline.answer` returns `AnswerGenerated`, and AST inspection proves `>= 1` CTE scans `"Doc"` and EVERY CTE
|||      scanning `"Doc"` pins BOTH `"owner"` and `"id"` inside its own `WHERE`.
||| 4. Constant-bounded write (`HoleWriteConst` — original `grp = 1` write shape restored beside `grp = k`):
|||    - `GroupPush` pushes `id = $i` and `owner = Sess.user` into `qDiv`'s `MATERIALIZED` CTE inside `writeDiv`'s
|||      split read. `Pipeline.answer` returns `AnswerGenerated`, and AST inspection over `writeSplitReads` proves
|||      `>= 1` CTE scans `"Doc"` and EVERY CTE scanning `"Doc"` pins BOTH `"owner"` and `"id"` inside its own `WHERE`.
||| 5. No-policy constant-bounded read/write (`NoPolicyConst`): on a table with no row policy (`PolicyAll`), `GroupPush`
|||    likewise pushes the caller's total `id = $i` filter into `qDiv`'s `MATERIALIZED` CTE (`grp = 1`, `max(100 / body)`),
|||    eliminating spurious `22012` from unrelated rows outside the query's selection.
||| 6. Metis shape (`MetisPin`): unbound `.bind({})` aggregating let `docScore` projecting `max(100 / body)` over
|||    `Doc(owner, id, seq, body)` (policy `owner = Sess.user`), read through nested child `scores` of `readSession`.
module PipelineLetPinTest

import Data.List
import Data.List1
import Data.String
import Decidable.Equality
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Name
import Grizzle.UserName.Literal
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Registry
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Check.Codebook
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Views
import Grizzle.Access.Endpoint
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Dml
import Grizzle.Plan.Statement
import Grizzle.Plan.Catalogue
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

pp : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
pp s {ok} = MkProjectPath s ok

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

pos4 : PositiveInt
pos4 = MkPositiveInt 4 Refl

pos64 : PositiveInt
pos64 = MkPositiveInt 64 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

covering
intText : Integer -> IntegerText
intText i = let s = show i in case decEq (isIntegerText s) True of
  Yes ok => MkIntegerText s ok
  No _ => intText 0

covering
intLit : Integer -> ExprDesc
intLit i = ExprLiteral (ValueInteger (intText i))

userIdRef : RefinementDesc
userIdRef = MkRefinement (nm "UserId") (TypeText [] (BytesAtMost (MkSafeInt 64 Refl))) CheckNone

userIdTy : TypeDesc
userIdTy = TypeRefinement (nm "UserId")

sessClaims : ClaimsDesc
sessClaims = MkClaims (nm "Sess")
  (MkNonEmpty (MkAttribute (nm "user") userIdTy) [])
  ClaimsProduct
  (SourceToken AtPayload)

ownerPolicy : Name -> Name -> PolicyDesc
ownerPolicy prin rel =
  MkPolicy prin rel
    (PolicyWhere (ExprCompare CompareEq (ExprField (nm "owner")) (ExprClaim (nm "Sess") (nm "user"))))

docWithGrpRel : RelationDesc
docWithGrpRel = MkRelation (nm "Doc")
  (DefinitionBase
    (MkNonEmpty (nm "grp") [nm "owner", nm "id", nm "seq"])
    (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute (nm "grp") int8Ty WritingCaller)
      [ MkBaseAttribute (nm "owner") userIdTy WritingCaller
      , MkBaseAttribute (nm "id") int8Ty WritingCaller
      , MkBaseAttribute (nm "seq") int8Ty WritingCaller
      , MkBaseAttribute (nm "body") int8Ty WritingCaller ]))

covering
qDivConstBounded : QueryDesc
qDivConstBounded = MkQuery (nm "qDiv") Many []
  (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelation (nm "Doc")) [MkBinding (nm "grp") (intLit 1)] ]
      []
      (MkNonEmpty
        (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
        [ MkProjected (nm "owner") (HeadTerm (ExprAttribute (safeNat 0) (nm "owner")))
        , MkProjected (nm "x") (HeadAggregate AggregateMax
            (ExprCompute FnDiv [intLit 100, ExprAttribute (safeNat 0) (nm "body")])) ]))
    []))
  [] [] PremiseNone

covering
holeReadConstSchema : (SemanticDesc, EmitMap)
holeReadConstSchema =
  let readDiv = MkQuery (nm "readDiv") Many [MkParam (nm "i") (ParamScalar int8Ty)]
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceQuery (nm "qDiv") [] [])
                [ MkBinding (nm "id") (ExprParam (nm "i"))
                , MkBinding (nm "owner") (ExprClaim (nm "Sess") (nm "user")) ] ]
            []
            (MkNonEmpty
              (MkProjected (nm "id") (HeadTerm (ExprParam (nm "i"))))
              [ MkProjected (nm "x") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ]))
          []))
        [] [] PremiseNone
      modPath = pp "hole-read-const.schema.ts"
      desc = oneLayer (MkSchema
        (nm "HoleReadConst") noNames [userIdRef] [] [] [docWithGrpRel] [] [] [] [sessClaims]
        [ownerPolicy (nm "reader") (nm "Doc")]
        [qDivConstBounded, readDiv] [] []
        [MkPrincipal (nm "reader") [nm "Sess"] [nm "readDiv"] [] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "reader") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclQuery Refl (nm "readDiv") modPath (nm "readDiv")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

covering
holeReadConstDiffPolicySchema : (SemanticDesc, EmitMap)
holeReadConstDiffPolicySchema =
  let teamSess = MkClaims (nm "Sess")
        (MkNonEmpty (MkAttribute (nm "user") userIdTy) [MkAttribute (nm "team") int8Ty])
        ClaimsProduct
        (SourceToken AtPayload)
      teamPolicy = MkPolicy (nm "teamReader") (nm "Doc")
        (PolicyWhere (ExprCompare CompareEq (ExprField (nm "grp")) (ExprClaim (nm "Sess") (nm "team"))))
      readDiv = MkQuery (nm "readDiv") Many [MkParam (nm "i") (ParamScalar int8Ty)]
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceQuery (nm "qDiv") [] [])
                [ MkBinding (nm "id") (ExprParam (nm "i"))
                , MkBinding (nm "owner") (ExprClaim (nm "Sess") (nm "user")) ] ]
            []
            (MkNonEmpty
              (MkProjected (nm "id") (HeadTerm (ExprParam (nm "i"))))
              [ MkProjected (nm "x") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ]))
          []))
        [] [] PremiseNone
      modPath = pp "hole-read-const-diff-pol.schema.ts"
      desc = oneLayer (MkSchema
        (nm "HoleReadConstDiffPolicy") noNames [userIdRef] [] [] [docWithGrpRel] [] [] [] [teamSess]
        [teamPolicy]
        [qDivConstBounded, readDiv] [] []
        [MkPrincipal (nm "teamReader") [nm "Sess"] [nm "readDiv"] [] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "teamReader") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclQuery Refl (nm "readDiv") modPath (nm "readDiv")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

covering
holeWriteConstSchema : (SemanticDesc, EmitMap)
holeWriteConstSchema =
  let auditRel = MkRelation (nm "Audit")
        (DefinitionBase
          (MkNonEmpty (nm "owner") [nm "id"])
          (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "owner") userIdTy WritingCaller)
            [ MkBaseAttribute (nm "id") int8Ty WritingCaller
            , MkBaseAttribute (nm "score") int8Ty WritingCaller ]))
      insertRule = MkRule
        [ MkAtom (SourceQuery (nm "qDiv") [] [])
            [ MkBinding (nm "id") (ExprParam (nm "i"))
            , MkBinding (nm "owner") (ExprClaim (nm "Sess") (nm "user")) ] ]
        []
        (MkNonEmpty
          (MkProjected (nm "owner") (HeadTerm (ExprClaim (nm "Sess") (nm "user"))))
          [ MkProjected (nm "id") (HeadTerm (ExprParam (nm "i")))
          , MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ])
      writeDiv = oneStratumProgram (nm "writeDiv") ModeCall [MkParam (nm "i") (ParamScalar int8Ty)]
        (MkNonEmpty (oneBranch ChangeInsert (nm "Audit") (TuplesExpr (RelRules (MkNonEmpty insertRule []))) []) [])
        [] [] []
      modPath = pp "hole-write-const.schema.ts"
      desc = oneLayer (MkSchema
        (nm "HoleWriteConst") noNames [userIdRef] [] [] [docWithGrpRel, auditRel] [] [] [] [sessClaims]
        [ownerPolicy (nm "writer") (nm "Doc"), ownerPolicy (nm "writer") (nm "Audit")]
        [qDivConstBounded] [] [writeDiv]
        [MkPrincipal (nm "writer") [nm "Sess"] [] [nm "writeDiv"] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "writer") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclUpdateProgram Refl (nm "writeDiv") modPath (nm "writeDiv")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

covering
noPolicyConstSchema : (SemanticDesc, EmitMap)
noPolicyConstSchema =
  let auditRel = MkRelation (nm "Audit")
        (DefinitionBase
          (MkNonEmpty (nm "id") [])
          (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "score") int8Ty WritingCaller ]))
      readDiv = MkQuery (nm "readDiv") Many [MkParam (nm "i") (ParamScalar int8Ty)]
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceQuery (nm "qDiv") [] []) [MkBinding (nm "id") (ExprParam (nm "i"))] ]
            []
            (MkNonEmpty
              (MkProjected (nm "id") (HeadTerm (ExprParam (nm "i"))))
              [ MkProjected (nm "x") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ]))
          []))
        [] [] PremiseNone
      insertRule = MkRule
        [ MkAtom (SourceQuery (nm "qDiv") [] []) [MkBinding (nm "id") (ExprParam (nm "i"))] ]
        []
        (MkNonEmpty
          (MkProjected (nm "id") (HeadTerm (ExprParam (nm "i"))))
          [ MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ])
      writeDiv = oneStratumProgram (nm "writeDiv") ModeCall [MkParam (nm "i") (ParamScalar int8Ty)]
        (MkNonEmpty (oneBranch ChangeInsert (nm "Audit") (TuplesExpr (RelRules (MkNonEmpty insertRule []))) []) [])
        [] [] []
      modPath = pp "no-policy-const.schema.ts"
      desc = oneLayer (MkSchema
        (nm "NoPolicyConst") noNames [userIdRef] [] [] [docWithGrpRel, auditRel] [] [] [] []
        [MkPolicy (nm "user") (nm "Doc") PolicyAll, MkPolicy (nm "user") (nm "Audit") PolicyAll]
        [qDivConstBounded, readDiv] [] [writeDiv]
        [MkPrincipal (nm "user") [] [nm "readDiv"] [nm "writeDiv"] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "user") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclQuery Refl (nm "readDiv") modPath (nm "readDiv")
                , MkExport DeclUpdateProgram Refl (nm "writeDiv") modPath (nm "writeDiv")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

covering
qDivBounded : QueryDesc
qDivBounded = MkQuery (nm "qDiv") Many [MkParam (nm "k") (ParamScalar int8Ty)]
  (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelation (nm "Doc")) [MkBinding (nm "grp") (ExprParam (nm "k"))] ]
      []
      (MkNonEmpty
        (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
        [ MkProjected (nm "owner") (HeadTerm (ExprAttribute (safeNat 0) (nm "owner")))
        , MkProjected (nm "x") (HeadAggregate AggregateMax
            (ExprCompute FnDiv [intLit 100, ExprAttribute (safeNat 0) (nm "body")])) ]))
    []))
  [] [] PremiseNone

covering
holeReadSchema : (SemanticDesc, EmitMap)
holeReadSchema =
  let readDiv = MkQuery (nm "readDiv") Many [MkParam (nm "k") (ParamScalar int8Ty), MkParam (nm "i") (ParamScalar int8Ty)]
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceQuery (nm "qDiv") [MkArgument (nm "k") (ExprParam (nm "k"))] [])
                [ MkBinding (nm "id") (ExprParam (nm "i"))
                , MkBinding (nm "owner") (ExprClaim (nm "Sess") (nm "user")) ] ]
            []
            (MkNonEmpty
              (MkProjected (nm "id") (HeadTerm (ExprParam (nm "i"))))
              [ MkProjected (nm "x") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ]))
          []))
        [] [] PremiseNone
      modPath = pp "hole-read.schema.ts"
      desc = oneLayer (MkSchema
        (nm "HoleRead") noNames [userIdRef] [] [] [docWithGrpRel] [] [] [] [sessClaims]
        [ownerPolicy (nm "reader") (nm "Doc")]
        [qDivBounded, readDiv] [] []
        [MkPrincipal (nm "reader") [nm "Sess"] [nm "readDiv"] [] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "reader") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclQuery Refl (nm "readDiv") modPath (nm "readDiv")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

covering
holeWriteSchema : (SemanticDesc, EmitMap)
holeWriteSchema =
  let auditRel = MkRelation (nm "Audit")
        (DefinitionBase
          (MkNonEmpty (nm "owner") [nm "id"])
          (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "owner") userIdTy WritingCaller)
            [ MkBaseAttribute (nm "id") int8Ty WritingCaller
            , MkBaseAttribute (nm "score") int8Ty WritingCaller ]))
      insertRule = MkRule
        [ MkAtom (SourceQuery (nm "qDiv") [MkArgument (nm "k") (ExprParam (nm "k"))] [])
            [ MkBinding (nm "id") (ExprParam (nm "i"))
            , MkBinding (nm "owner") (ExprClaim (nm "Sess") (nm "user")) ] ]
        []
        (MkNonEmpty
          (MkProjected (nm "owner") (HeadTerm (ExprClaim (nm "Sess") (nm "user"))))
          [ MkProjected (nm "id") (HeadTerm (ExprParam (nm "i")))
          , MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))) ])
      writeDiv = oneStratumProgram (nm "writeDiv") ModeCall [MkParam (nm "k") (ParamScalar int8Ty), MkParam (nm "i") (ParamScalar int8Ty)]
        (MkNonEmpty (oneBranch ChangeInsert (nm "Audit") (TuplesExpr (RelRules (MkNonEmpty insertRule []))) []) [])
        [] [] []
      modPath = pp "hole-write.schema.ts"
      desc = oneLayer (MkSchema
        (nm "HoleWrite") noNames [userIdRef] [] [] [docWithGrpRel, auditRel] [] [] [] [sessClaims]
        [ownerPolicy (nm "writer") (nm "Doc"), ownerPolicy (nm "writer") (nm "Audit")]
        [qDivBounded] [] [writeDiv]
        [MkPrincipal (nm "writer") [nm "Sess"] [] [nm "writeDiv"] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "writer") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclUpdateProgram Refl (nm "writeDiv") modPath (nm "writeDiv")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

covering
metisShapeSchema : (SemanticDesc, EmitMap)
metisShapeSchema = (desc, MkEmitMap exports)
  where
    sessionRel : RelationDesc
    sessionRel = MkRelation (nm "Session")
      (DefinitionBase
        (MkNonEmpty (nm "owner") [nm "id"])
        (WriteInsertOnly ClockOwnRows)
        (MkNonEmpty (MkBaseAttribute (nm "owner") userIdTy WritingCaller)
          [ MkBaseAttribute (nm "id") int8Ty WritingCaller ]))

    docRel : RelationDesc
    docRel = MkRelation (nm "Doc")
      (DefinitionBase
        (MkNonEmpty (nm "owner") [nm "id", nm "seq"])
        (WriteInsertOnly ClockOwnRows)
        (MkNonEmpty (MkBaseAttribute (nm "owner") userIdTy WritingCaller)
          [ MkBaseAttribute (nm "id") int8Ty WritingCaller
          , MkBaseAttribute (nm "seq") int8Ty WritingCaller
          , MkBaseAttribute (nm "body") int8Ty WritingCaller ]))

    docScore : QueryDesc
    docScore = MkQuery (nm "docScore") Many []
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation (nm "Doc")) [] ]
          []
          (MkNonEmpty
            (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
            [ MkProjected (nm "owner") (HeadTerm (ExprAttribute (safeNat 0) (nm "owner")))
            , MkProjected (nm "x") (HeadAggregate AggregateMax
                (ExprCompute FnDiv [intLit 100, ExprAttribute (safeNat 0) (nm "body")])) ]))
        []))
      [] [] PremiseNone

    parentBody : RelationExprDesc
    parentBody = RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Session"))
            [ MkBinding (nm "owner") (ExprClaim (nm "Sess") (nm "user"))
            , MkBinding (nm "id") (ExprParam (nm "i")) ] ]
        []
        (MkNonEmpty
          (MkProjected (nm "id") (HeadTerm (ExprParam (nm "i"))))
          [ MkProjected (nm "owner") (HeadTerm (ExprClaim (nm "Sess") (nm "user"))) ]))
      [])

    childBody : RelationExprDesc
    childBody = RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceQuery (nm "docScore") [] [])
            [ MkBinding (nm "owner") (ExprOuter (nm "owner"))
            , MkBinding (nm "id") (ExprOuter (nm "id")) ] ]
        []
        (MkNonEmpty
          (MkProjected (nm "x") (HeadTerm (ExprAttribute (safeNat 0) (nm "x"))))
          []))
      [])

    readSession : QueryDesc
    readSession = MkQuery (nm "readSession") Many [MkParam (nm "i") (ParamScalar int8Ty)]
      (RelNest parentBody (nm "scores") Many childBody)
      [] [] PremiseNone

    modPath : ProjectPath
    modPath = pp "metis-pin.schema.ts"

    desc : SemanticDesc
    desc = oneLayer (MkSchema
      (nm "MetisPin") noNames [userIdRef] [] [] [sessionRel, docRel] [] [] [] [sessClaims]
      [ownerPolicy (nm "reader") (nm "Session"), ownerPolicy (nm "reader") (nm "Doc")]
      [docScore, readSession] [] []
      [MkPrincipal (nm "reader") [nm "Sess"] [nm "readSession"] [] [] [] [] [] []]
      [MkLoginRole (nm "app") (MkNonEmpty (nm "reader") []) pos4 pos1000]
      [] [] [] [] [])

    exports : List Export
    exports = [ MkExport DeclQuery Refl (nm "readSession") modPath (nm "readSession")
              , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]

-- ---------------------------------------------------------------------------------------------------------------
-- Pipeline request helpers

envelopeOf : Json -> Bytes
envelopeOf body =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", body)
    , ("version", JInt 2) ]))

generateBytes : (SemanticDesc, EmitMap) -> Bytes
generateBytes (d, em) =
  envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "bootstrapSuperuser")
            , ("planAdvice", JString "on") ] ])
    , ("kind", JString "generate") ])

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

-- ---------------------------------------------------------------------------------------------------------------
-- AST-level CTE pin checker over planned `SelectStmt`s (no substring matching on SQL)

tableAliasesInFrom : String -> FromItem ar -> List SqlIdent
tableAliasesInFrom tbl (FromTable (Named qid) alias) =
  if identText qid.name == tbl then [alias] else []
tableAliasesInFrom tbl (FromJoin _ l r) =
  tableAliasesInFrom tbl l ++ tableAliasesInFrom tbl r
tableAliasesInFrom _ _ = []

exprPinsAliasCol : SqlIdent -> String -> SqlExpr ar NotNull -> Bool
exprPinsAliasCol alias col (EBinOp OpAnd l r) =
  exprPinsAliasCol alias col l || exprPinsAliasCol alias col r
exprPinsAliasCol alias col (EBinOp OpEq (ECol a c) _) =
  a == alias && identText c == col
exprPinsAliasCol alias col (EBinOp OpEq _ (ECol a c)) =
  a == alias && identText c == col
exprPinsAliasCol _ _ _ = False

wherePinsAliasCol : SqlIdent -> String -> WhereClause ar -> Bool
wherePinsAliasCol _ _ NoWhere = False
wherePinsAliasCol alias col (WhereExpr (c ::: cs)) =
  any one (c :: cs)
  where
    one : Conjunct ar -> Bool
    one (Holds e) = exprPinsAliasCol alias col e
    one _ = False

-- Walk a `SelectStmt` AST and inspect every `Cte` (outer and nested inside subqueries/sublinks).
-- Returns `(docCteScanCount, unpinnedErrors)`.
mutual
  covering
  checkCtePinsInStmt : String -> String -> SelectStmt ar -> (Nat, List String)
  checkCtePinsInStmt tbl col (MkSelectStmt cs body _ _ _) =
    let (n1, e1) = checkCtes tbl col cs
        (n2, e2) = checkBody tbl col body in
    (n1 + n2, e1 ++ e2)

  covering
  checkCoreOwnPin : String -> String -> SqlIdent -> SelectCore ar -> (Nat, List String)
  checkCoreOwnPin tbl col cteNm (MkSelectCore _ (i ::: is) fr wh _ _) =
    let aliases = concatMap (tableAliasesInFrom tbl) fr
        unpinned = concatMap (\a =>
          if wherePinsAliasCol a col wh then []
          else ["CTE " ++ identText cteNm ++ " scans " ++ tbl ++ " as " ++ identText a ++ " without " ++ col ++ " pin in its own WHERE"])
          aliases
        (nSub, eSub) = checkFroms tbl col fr
        (nW, eW) = checkWhere tbl col wh
        (nI, eI) = checkItems tbl col (i :: is) in
    (length aliases + nSub + nW + nI, unpinned ++ eSub ++ eW ++ eI)

  covering
  checkCteBody : String -> String -> SqlIdent -> SelectStmt ar -> (Nat, List String)
  checkCteBody tbl col cteNm (MkSelectStmt innerCs innerBody _ _ _) =
    let (n1, e1) = checkCtes tbl col innerCs
        (n2, e2) = case innerBody of
          BodySingle c => checkCoreOwnPin tbl col cteNm c
          BodyUnion _ c0 (c1 ::: more) =>
            foldl (\(an, ae), c => let (cn, ce) = checkCoreOwnPin tbl col cteNm c in (an + cn, ae ++ ce))
                  (0, []) (c0 :: c1 :: more) in
    (n1 + n2, e1 ++ e2)

  covering
  checkCtes : String -> String -> List (Cte ar) -> (Nat, List String)
  checkCtes _ _ [] = (0, [])
  checkCtes tbl col (MkCte nm _ _ (BodySelect sq) :: rest) =
    let (n1, e1) = checkCteBody tbl col nm sq
        (n2, e2) = checkCtes tbl col rest in
    (n1 + n2, e1 ++ e2)
  checkCtes tbl col (MkLockCte nm _ fr wh _ _ _ :: rest) =
    let aliases = concatMap (tableAliasesInFrom tbl) fr
        unpinned = concatMap (\a =>
          if wherePinsAliasCol a col wh then []
          else ["Lock CTE " ++ identText nm ++ " scans " ++ tbl ++ " without " ++ col ++ " pin"])
          aliases
        (n2, e2) = checkCtes tbl col rest in
    (length aliases + n2, unpinned ++ e2)
  checkCtes tbl col (MkRecursiveCte _ _ b s :: rest) =
    let (n1, e1) = checkCore tbl col b
        (n2, e2) = checkCore tbl col s
        (n3, e3) = checkCtes tbl col rest in
    (n1 + n2 + n3, e1 ++ e2 ++ e3)
  checkCtes tbl col (MkCte _ _ _ _ :: rest) = checkCtes tbl col rest

  covering
  checkBody : String -> String -> SelectBody ar -> (Nat, List String)
  checkBody tbl col (BodySingle c) = checkCore tbl col c
  checkBody tbl col (BodyUnion _ c0 (c1 ::: more)) =
    foldl (\(an, ae), c => let (cn, ce) = checkCore tbl col c in (an + cn, ae ++ ce))
          (0, []) (c0 :: c1 :: more)

  covering
  checkCore : String -> String -> SelectCore ar -> (Nat, List String)
  checkCore tbl col (MkSelectCore _ (i ::: is) fr wh _ _) =
    let (n1, e1) = checkItems tbl col (i :: is)
        (n2, e2) = checkFroms tbl col fr
        (n3, e3) = checkWhere tbl col wh in
    (n1 + n2 + n3, e1 ++ e2 ++ e3)

  covering
  checkItems : String -> String -> List (SelectItem ar) -> (Nat, List String)
  checkItems _ _ [] = (0, [])
  checkItems tbl col (SelectTerm it _ :: rest) =
    let (n1, e1) = checkItemExpr tbl col it
        (n2, e2) = checkItems tbl col rest in
    (n1 + n2, e1 ++ e2)
  checkItems tbl col (_ :: rest) = checkItems tbl col rest

  covering
  checkItemExpr : String -> String -> ItemExpr ar -> (Nat, List String)
  checkItemExpr tbl col (ItemMark sq) = checkCtePinsInStmt tbl col sq
  checkItemExpr tbl col (ItemNot x) = checkItemExpr tbl col x
  checkItemExpr tbl col (ItemAnd a b) = let (n1, e1) = checkItemExpr tbl col a; (n2, e2) = checkItemExpr tbl col b in (n1 + n2, e1 ++ e2)
  checkItemExpr tbl col (ItemOr a b) = let (n1, e1) = checkItemExpr tbl col a; (n2, e2) = checkItemExpr tbl col b in (n1 + n2, e1 ++ e2)
  checkItemExpr tbl col (ItemCase ((w, t) ::: ws) el) =
    let (n0, e0) = checkItemExpr tbl col w
        (n1, e1) = checkItemExpr tbl col t
        (n2, e2) = foldl (\(an, ae), (a, b) =>
                     let (na, ea) = checkItemExpr tbl col a; (nb, eb) = checkItemExpr tbl col b in (an + na + nb, ae ++ ea ++ eb))
                     (0, []) ws
        (n3, e3) = checkItemExpr tbl col el in
    (n0 + n1 + n2 + n3, e0 ++ e1 ++ e2 ++ e3)
  checkItemExpr _ _ _ = (0, [])

  covering
  checkFroms : String -> String -> List (FromItem ar) -> (Nat, List String)
  checkFroms _ _ [] = (0, [])
  checkFroms tbl col (f :: fs) =
    let (n1, e1) = checkFrom tbl col f
        (n2, e2) = checkFroms tbl col fs in
    (n1 + n2, e1 ++ e2)

  covering
  checkFrom : String -> String -> FromItem ar -> (Nat, List String)
  checkFrom tbl col (FromSubquery _ sq _) = checkCtePinsInStmt tbl col sq
  checkFrom tbl col (FromJoin _ l r) =
    let (n1, e1) = checkFrom tbl col l
        (n2, e2) = checkFrom tbl col r in
    (n1 + n2, e1 ++ e2)
  checkFrom _ _ _ = (0, [])

  covering
  checkWhere : String -> String -> WhereClause ar -> (Nat, List String)
  checkWhere _ _ NoWhere = (0, [])
  checkWhere tbl col (WhereExpr (c ::: cs)) =
    foldl (\(an, ae), x => let (cn, ce) = checkConj tbl col x in (an + cn, ae ++ ce))
          (0, []) (c :: cs)

  covering
  checkConj : String -> String -> Conjunct ar -> (Nat, List String)
  checkConj tbl col (ExistsIn sq) = checkCtePinsInStmt tbl col sq
  checkConj tbl col (NotExistsIn sq) = checkCtePinsInStmt tbl col sq
  checkConj tbl col (AtOrPast _ _ sq) = checkCtePinsInStmt tbl col sq
  checkConj _ _ _ = (0, [])

covering
checkChildrenCtePins : String -> String -> List (PlannedChild {r} p) -> (Nat, List String)
checkChildrenCtePins _ _ [] = (0, [])
checkChildrenCtePins tbl col (c :: cs) =
  let (n1, e1) = checkCtePinsInStmt tbl col c.printed.statement
      (n2, e2) = checkChildrenCtePins tbl col c.children
      (n3, e3) = checkChildrenCtePins tbl col cs in
  (n1 + n2 + n3, e1 ++ e2 ++ e3)

covering
userIdent : String -> IdentName
userIdent s = case identName s of
  IsIdentName u => u
  NotIdentName _ => userIdent "fallback"

covering
renderNamed : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderNamed cs =
  let root = schemaRoot (envOf cs)
      named : QualName -> QualIdent
      named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
        (IsIdentName sc, IsIdentName n) => spellIn (UserSchema sc) (UserRelation n)
        _ => spellIn (UserSchema root) (UserRelation root) in
  andThen (nextCodebook emptyCodebook cs) $ \book =>
  baseRender cs (MkSqlNames root named (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)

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

-- ---------------------------------------------------------------------------------------------------------------
-- Checks

covering
checkHoleRefused : (0 pg : Pg19Assumed) -> String -> (SemanticDesc, EmitMap) -> Name -> JsonPath -> List String
checkHoleRefused pg label input rootName wantPath = case runReq pg (generateBytes input) of
  Left err => [label ++ ": " ++ err]
  Right (AnswerGenerated _) => [label ++ ": unexpectedly generated (expected GZ0701 refusal)"]
  Right (AnswerIce ice) => [label ++ ": returned ICE instead of GZ0701: " ++ renderDoc (iceDoc ice)]
  Right (AnswerRefused (MkNonEmpty loc rest)) =>
    let code = refusalCode loc.refusal
        msg = renderDoc (refusalMessage loc.refusal)
        codeErr = if code == "GZ0701" then [] else [label ++ ": expected GZ0701, got " ++ code ++ " (" ++ msg ++ ")"]
        siteErr = case (loc.at, loc.refusal.at) of
          (AtNode r _, InDescription path) =>
            (if r == rootName then [] else [label ++ ": wrong refusal root " ++ r.text])
            ++ (if path == wantPath then [] else [label ++ ": expected site " ++ printJsonPath wantPath ++ ", got " ++ printJsonPath path])
          _ => [label ++ ": unexpected refusal location"]
        kindErr = case loc.refusal.kind of
          AccessRefused _ _ (ReadOutsideView q (MissingConditions InRaisingBound _) _) =>
            if q.name.userNameText == "Doc" then []
            else [label ++ ": expected relation Doc, got " ++ q.name.userNameText]
          _ => [label ++ ": expected ReadOutsideView MissingConditions InRaisingBound"]
        msgErr = (if isInfixOf "Doc" msg then [] else [label ++ ": message must name Doc: " ++ msg])
                 ++ (if isInfixOf "state the pin inside the bound itself" msg then []
                     else [label ++ ": message must direct author to state the pin inside the bound itself: " ++ msg]) in
    codeErr ++ siteErr ++ kindErr ++ msgErr
  Right _ => [label ++ ": unexpected answer kind"]

covering
checkAcceptedWithCtePins : (0 pg : Pg19Assumed) -> String -> (SemanticDesc, EmitMap) -> Bool -> List String -> List String
checkAcceptedWithCtePins pg label schemaPair@(desc, _) checkWrites cols =
  let genErr = case runReq pg (generateBytes schemaPair) of
        Left err => [label ++ " generate: " ++ err]
        Right (AnswerGenerated _) => []
        Right (AnswerRefused rs) =>
          [label ++ " refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))]
        Right (AnswerIce ice) => [label ++ " ICE: " ++ renderDoc (iceDoc ice)]
        Right _ => [label ++ ": unexpected answer kind"]
      astErr = case checkInstallation pg Fresh authorsOnly (unspanned desc (MkEmitMap [])) of
        Refused rs => [label ++ " checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
        Internal ice => [label ++ " checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
        Done ci =>
          let ls = installationLogical ci in
          case entailConstraints (schemaOf ls) ls of
            Refused _ => [label ++ " entailConstraints refused"]
            Internal _ => [label ++ " entailConstraints ICE"]
            Done cpl => case proveAccess cpl (storagePlanOf ls) ls of
              Refused rs => [label ++ " proveAccess refused: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => [label ++ " proveAccess ICE"]
              Done proofs => case renderNamed (schemaOf ls) of
                Done cat => case watchedOf ci cat.catTable of
                  Done watched => case planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
                                         (noImports (schemaRoot (envOf (schemaOf ls)))) [] of
                    Refused rs => [label ++ " planCatalogue refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                    Internal ice => [label ++ " planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                    Done (pc ** _) =>
                      concatMap (\col =>
                        let (rFound, rCtes, rErrs) = collectReads col (plannedReads pc)
                            (wCtes, wErrs) = if checkWrites then collectWrites col (plannedWrites pc) else (0, [])
                            readMissing = if rFound && rCtes == 0
                                            then [label ++ ": expected >= 1 read CTE scanning Doc for pin " ++ col ++ ", found 0"]
                                            else []
                            writeMissing = if checkWrites && wCtes == 0
                                             then [label ++ ": expected >= 1 write split-read CTE scanning Doc for pin " ++ col ++ ", found 0"]
                                             else [] in
                        readMissing ++ writeMissing ++ map (\e => label ++ ": " ++ e) (rErrs ++ wErrs)) cols
                  _ => [label ++ " watchedOf failed"]
                _ => [label ++ " renderNamed failed"] in
  genErr ++ astErr
  where
    collectReads : {0 r0 : Roster} -> {0 s0 : CheckedSchema} -> {0 v0 : PolicyViews r0} -> {0 p0 : IndexPlan s0}
                -> String -> List (PlannedRead {r = r0} v0 p0) -> (Bool, Nat, List String)
    collectReads _ [] = (False, 0, [])
    collectReads col (rd :: rest) =
      let (n1, e1) = checkCtePinsInStmt "Doc" col (readPrinted rd).statement
          (n2, e2) = checkChildrenCtePins "Doc" col (readChildren rd)
          (_, nr, er) = collectReads col rest in
      (True, n1 + n2 + nr, e1 ++ e2 ++ er)
    collectSplits : {0 r0 : Roster} -> {0 s0 : CheckedSchema} -> {0 p0 : IndexPlan s0} -> {0 ar0 : Nat}
                 -> String -> List (SplitRead {r = r0} p0 ar0) -> (Nat, List String)
    collectSplits _ [] = (0, [])
    collectSplits col (sr :: rest) =
      let (n1, e1) = case sr.stmt.sql of
            BodySelect sq => checkCtePinsInStmt "Doc" col sq
            _ => (0, [])
          (nr, er) = collectSplits col rest in
      (n1 + nr, e1 ++ er)
    collectWrites : {0 r0 : Roster} -> {0 s0 : CheckedSchema} -> {0 v0 : PolicyViews r0} -> {0 p0 : IndexPlan s0}
                 -> {0 c0 : Grizzle.Analysis.Catalogue.Catalogue} -> {0 rp0 : Grizzle.Analysis.Robust.RobustPlan c0}
                 -> String -> List (PlannedWrite {r = r0} v0 p0 c0 rp0) -> (Nat, List String)
    collectWrites _ [] = (0, [])
    collectWrites col (wr :: rest) =
      let (n1, e1) = collectSplits col (writeSplitReads wr)
          (nr, er) = collectWrites col rest in
      (n1 + nr, e1 ++ er)

covering
checkMetisShape : (0 pg : Pg19Assumed) -> List String
checkMetisShape pg = checkAcceptedWithCtePins pg "MetisPin" metisShapeSchema False ["owner"]

covering
checkDiffPolicyRefused : (0 pg : Pg19Assumed) -> String -> (SemanticDesc, EmitMap) -> Name -> JsonPath -> List String
checkDiffPolicyRefused pg label input rootName wantPath =
  case runReq pg (generateBytes input) of
    Left err => [label ++ ": " ++ err]
    Right (AnswerRefused rs) =>
      let hits = neToList rs in
      if any (\l => (case l.refusal.at of { InDescription p => p == wantPath; _ => False })
                 && refusalCode l.refusal == "GZ0701"
                 && isInfixOf "Doc" (renderDoc (refusalMessage l.refusal))
                 && isInfixOf "grp = Sess.team" (renderDoc (refusalMessage l.refusal))) hits
        then []
        else [label ++ ": expected GZ0701 naming Doc and grp = Sess.team at " ++ printJsonPath wantPath
              ++ ", got: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) hits)]
    Right (AnswerIce ice) => [label ++ ": returned AnswerIce instead of GZ0701: " ++ renderDoc (iceDoc ice)]
    Right _ => [label ++ ": unexpectedly accepted instead of GZ0701"]

covering
main : IO ()
main = do
  pg <- assumePg19
  let failures =
        checkHoleRefused pg "HoleReadParam" holeReadSchema (nm "HoleRead")
          [AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 1]
        ++ checkHoleRefused pg "HoleWriteParam" holeWriteSchema (nm "HoleWrite")
          [AtKey "schemas", AtIndex 0, AtKey "updatePrograms", AtIndex 0]
        ++ checkAcceptedWithCtePins pg "HoleReadConst" holeReadConstSchema False ["owner", "id"]
        ++ checkDiffPolicyRefused pg "HoleReadConstDiffPolicy" holeReadConstDiffPolicySchema (nm "HoleReadConstDiffPolicy")
             [AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 1]
        ++ checkAcceptedWithCtePins pg "HoleWriteConst" holeWriteConstSchema True ["owner", "id"]
        ++ checkAcceptedWithCtePins pg "NoPolicyConst" noPolicyConstSchema True ["id"]
        ++ checkMetisShape pg
  traverse_ (\e => putStrLn ("FAIL: " ++ e)) failures
  putStrLn ("pipeline-let-pin: 7 scenarios (param read/write GZ0701, const read/write CTE pins, const diff-policy GZ0701, no-policy const CTE pin, Metis nested CTE AST pin), "
            ++ show (length failures) ++ " failures")
  if null failures then pure () else exitFailure
