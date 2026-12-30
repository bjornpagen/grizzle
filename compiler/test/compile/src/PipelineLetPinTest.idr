||| End-to-end compiler pipeline tests for post-Opt materialized `Let` raising-bound pin enforcement
||| (`Access.Terms.TermJudged` = `AsEmitted`, `Plan.Catalogue` refusal-vs-ICE construction):
|||
||| 1. Hole read schema (`HoleRead`): `Doc(grp, owner, id, seq, body)` keyed `(grp, owner, id, seq)`, policy
|||    `owner = Sess.user`, unparameterized aggregating `qDiv` bounded by constant `grp = 1` projecting
|||    `max(100 / body)`, read once via `qDiv.bind({})` with reader pin `owner = Sess.user`:
|||    - `GroupPush` sees 0 unbound scans and leaves `qDiv` unpinned as a `MATERIALIZED` CTE.
|||    - `Pipeline.answer` (`ReqGenerate`) returns `AnswerRefused` (never `AnswerIce`, never `AnswerGenerated`)
|||      with code `GZ0701` at `readDiv`'s exact site, `ReadOutsideView Doc (MissingConditions InRaisingBound _)`,
|||      naming `Doc` and stating that the bound must state the pin itself.
||| 2. Hole write schema (`HoleWrite`): update program `writeDiv` inserting into `Audit` from the same unpinned
|||    raising `qDiv.bind({})` with `owner = Sess.user` outside:
|||    - `Pipeline.answer` (`ReqGenerate`) returns `AnswerRefused` (never `AnswerIce`, never `AnswerGenerated`)
|||      with code `GZ0701` at `writeDiv`'s exact site, naming `Doc` and that the bound must state the pin itself.
||| 3. Metis shape (`MetisPin`): unbound `.bind({})` aggregating let `docScore` projecting `max(100 / body)` over
|||    `Doc(owner, id, seq, body)` (policy `owner = Sess.user`), read through nested child `scores` of `readSession`:
|||    - `GroupPush` pushes the parent correlation's `owner` pin into `docScore`'s `MATERIALIZED` CTE.
|||    - `Pipeline.answer` (`ReqGenerate`) returns `AnswerGenerated` (0 refusals, 0 ICE).
|||    - Structural `SelectStmt` AST inspection over `planCatalogue` (root + nested children, never substring search)
|||      proves at least one CTE scans `"Doc"` and EVERY CTE scanning `"Doc"` pins `"owner"` inside its own WHERE.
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
import Grizzle.Access.Endpoint
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Dml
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
qDivBounded : QueryDesc
qDivBounded = MkQuery (nm "qDiv") Many []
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
holeReadSchema : (SemanticDesc, EmitMap)
holeReadSchema =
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
metisShapeSchema =
  let sessionRel = MkRelation (nm "Session")
        (DefinitionBase
          (MkNonEmpty (nm "owner") [nm "id"])
          (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "owner") userIdTy WritingCaller)
            [ MkBaseAttribute (nm "id") int8Ty WritingCaller ]))
      docRel = MkRelation (nm "Doc")
        (DefinitionBase
          (MkNonEmpty (nm "owner") [nm "id", nm "seq"])
          (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "owner") userIdTy WritingCaller)
            [ MkBaseAttribute (nm "id") int8Ty WritingCaller
            , MkBaseAttribute (nm "seq") int8Ty WritingCaller
            , MkBaseAttribute (nm "body") int8Ty WritingCaller ]))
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
      readSession = MkQuery (nm "readSession") Many [MkParam (nm "i") (ParamScalar int8Ty)]
        (RelNest parentBody (nm "scores") Many childBody)
        [] [] PremiseNone
      modPath = pp "metis-pin.schema.ts"
      desc = oneLayer (MkSchema
        (nm "MetisPin") noNames [userIdRef] [] [] [sessionRel, docRel] [] [] [] [sessClaims]
        [ownerPolicy (nm "reader") (nm "Session"), ownerPolicy (nm "reader") (nm "Doc")]
        [docScore, readSession] [] []
        [MkPrincipal (nm "reader") [nm "Sess"] [nm "readSession"] [] [] [] [] [] []]
        [MkLoginRole (nm "app") (MkNonEmpty (nm "reader") []) pos4 pos1000]
        [] [] [] [] [])
      exports = [ MkExport DeclQuery Refl (nm "readSession") modPath (nm "readSession")
                , MkExport DeclLoginRole Refl (nm "app") modPath (nm "app") ]
   in (desc, MkEmitMap exports)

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
checkMetisShape : (0 pg : Pg19Assumed) -> List String
checkMetisShape pg =
  let schemaPair@(desc, _) = metisShapeSchema
      genErr = case runReq pg (generateBytes schemaPair) of
        Left err => ["MetisPin generate: " ++ err]
        Right (AnswerGenerated _) => []
        Right (AnswerRefused rs) =>
          ["MetisPin refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))]
        Right (AnswerIce ice) => ["MetisPin ICE: " ++ renderDoc (iceDoc ice)]
        Right _ => ["MetisPin: unexpected answer kind"]
      astErr = case checkInstallation pg Fresh authorsOnly (unspanned desc (MkEmitMap [])) of
        Refused rs => ["MetisPin checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
        Internal ice => ["MetisPin checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
        Done ci =>
          let ls = installationLogical ci in
          case entailConstraints (schemaOf ls) ls of
            Refused _ => ["MetisPin entailConstraints refused"]
            Internal _ => ["MetisPin entailConstraints ICE"]
            Done cpl => case proveAccess cpl (storagePlanOf ls) ls of
              Refused rs => ["MetisPin proveAccess refused: " ++ joinBy "," (map refusalCode (neToList rs))]
              Internal _ => ["MetisPin proveAccess ICE"]
              Done proofs => case renderNamed (schemaOf ls) of
                Done cat => case watchedOf ci cat.catTable of
                  Done watched => case planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
                                         (noImports (schemaRoot (envOf (schemaOf ls)))) [] of
                    Refused rs => ["MetisPin planCatalogue refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                    Internal ice => ["MetisPin planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                    Done (pc ** _) =>
                      let (docCtes, errs) = foldl (\(an, ae), rd =>
                            let (n1, e1) = checkCtePinsInStmt "Doc" "owner" (readPrinted rd).statement
                                (n2, e2) = checkChildrenCtePins "Doc" "owner" (readChildren rd) in
                            (an + n1 + n2, ae ++ e1 ++ e2)) (0, []) (plannedReads pc) in
                      (if docCtes >= 1 then [] else ["MetisPin: expected >= 1 CTE scanning Doc, found 0"])
                      ++ errs
                  _ => ["MetisPin watchedOf failed"]
                _ => ["MetisPin renderNamed failed"] in
  genErr ++ astErr

covering
main : IO ()
main = do
  pg <- assumePg19
  let failures =
        checkHoleRefused pg "HoleRead" holeReadSchema (nm "HoleRead")
          [AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 1]
        ++ checkHoleRefused pg "HoleWrite" holeWriteSchema (nm "HoleWrite")
          [AtKey "schemas", AtIndex 0, AtKey "updatePrograms", AtIndex 0]
        ++ checkMetisShape pg
  traverse_ (\e => putStrLn ("FAIL: " ++ e)) failures
  putStrLn ("pipeline-let-pin: 3 scenarios (read hole GZ0701, write hole GZ0701, Metis nested CTE AST pin), "
            ++ show (length failures) ++ " failures")
  if null failures then pure () else exitFailure
