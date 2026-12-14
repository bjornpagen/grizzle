||| grizzle-ir's checks: the speller's left inverse over generated objects, the printer's goldens (precedence, quoting,
||| literals, PL/pgSQL bodies), no isolation but READ COMMITTED in any printed transaction, and the Program JSON
||| of the web fixture against compiler/ir/test/golden/web.program.json.
||| Run: `idris2 --build grizzle-ir-test.ipkg && build/exec/grizzle-ir-test` (in compiler/ir/test); with the argument
||| `write` it writes the golden instead of comparing.
module IrTest

import Data.List
import Data.Vect
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Emit.Contract
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Sql

%default covering

------------------------------------------------------------------------------------------------------------------------
-- Objects

user : String -> UserName
user s = case userName s of
  IsUserName u => u
  NotUserName _ _ => fallback
  where
    fallback : UserName
    fallback = case userName "Fallback" of
      IsUserName u => u
      NotUserName _ _ => fallback

rootNamed : String -> RootName
rootNamed s = case rootName (user s) of
  IsRootName r => r
  RootTooLong _ => fallback
  where
    fallback : RootName
    fallback = case rootName (user "Fallback") of
      IsRootName r => r
      RootTooLong _ => fallback

ord : Bits32 -> Ordinal
ord v = case mkBelow32 v 1000 of
  FitsBelow32 o => o
  ExceedsBelow32 _ _ => ord 0

content : ContentKind -> String -> ContentName
content k s = contentOf k (bytesFromUtf8 s)

users : List UserName
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ"]

edgeNumbers : List Bits32
edgeNumbers = [0, 1, 9, 10, 4294967295]

generatedObjs : List Obj
generatedObjs =
  map Fixed [ FenceFn, DiagnoseFn, HandshakeFn, CacheProbeBumpFn, LeaseBindingFn, RecordPlanVerdictFn, InstallationTable
            , CacheProbeTable, BindingLeaseTable, PlanVerdictTable, BindingManifestTable, MigrationHistoryTable
            , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, HelperCollapse
            , HelperResolveReference, HelperIsXsdPattern, HelperUtf16Length, HelperCutBefore, HelperCutFrom, HelperAllen
            , HelperWall, HelperSetUnion, HelperSetIntersection, HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text
            , HelperFrame, HelperShardOf, HelperPlusMillis, HelperUtcHour, ExtensionsSchema ]
  ++ concatMap (\u => [UserSchema u, UserRelation u, UserColumn u, UserFunction u]) users
  ++ concatMap (\r => [InternalsSchema r, MaintainerRole r, PolicyReaderRole r, InternalsRole r, Publication r,
                       ReplicationSlot r]) (map rootNamed (the (List String) ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ"]))
  ++ concatMap (\u => [LoginRole (rootNamed "qti") u, ReadRole (rootNamed "qti") u, WriterRole (rootNamed "Q2") u]) users
  ++ concatMap (\k => map (\s => Content k (content k s)) ["", "a", "align", "items"])
       (the (List ContentKind) [WriteFn, ApplyFn, CompositeType, StagingTable, StoredTable, Statement, VerifyPrepared])
  ++ concatMap (\n => [Alias n, SubplanName n, Variable n, ParamName n, FenceColumn n, LowerAlias n, DeltaOf DeltaMinus n,
                       DeltaOf DeltaPlus n]) edgeNumbers
  ++ [ Derived PrimaryKeyName (OnUser (user "Item") []), Derived UniqueName (OnUser (user "Item") [user "standard", user "x"])
     , Derived ForeignKeyName (OnUser (user "Alignment") [user "Item"]), Derived CheckName (OnUser (user "Q2") [])
     , Derived IndexName (OnUser (user "Item") [user "standard"]), Derived ExclusionName (OnUser (user "a1") [user "ZZ"])
     , Derived NotNullName (OnUser (user "Item") [user "standard"]), Derived NotNullName (OnUser (user "Q2") [user "x"])
     , Derived CheckName (OnUser (user "Item") [user "standard", user "nfc"])
     , Derived PolicyName (OnUser (user "Item") [user "author", user "select"])
     , Derived PolicyName (OnUser (user "Alignment") [user "author", user "delete"])
     , PartOf StoredTableOf (content StoredTable "d") PartPrimaryKey
     , PartOf StoredTableOf (content StoredTable "d") (PartIndex (ord 7))
     , PartOf StagingTableOf (content StagingTable "st") PartXactIndex
     , PartOf StagingTableOf (content StagingTable "st") (PartNotNull (ord 999))
     , PartOf StagingTableOf (content StagingTable "st") (PartCheck (ord 999) BytesCheck)
     , PartOf StagingTableOf (content StagingTable "st") (PartCheck (ord 0) NfcCheck)
     ]
  ++ (case exportName (user "Items") 7 of { IsExportName v => [ExportView v]; ExportNameTooLong _ => [] })
  ++ (case pinName (user "qti") (user "Items") 4294967295 of { IsPinName q => [ImportPin q]; PinNameTooLong _ => [] })
  ++ (case sumArmName (user "Item") (user "status") (user "key") of { IsSumArmName m => [SumArm m]; SumArmNameTooLong _ => [] })
  ++ (case sumArmName (user "Item") (user "status") (user "Draft") of { IsSumArmName m => [SumArm m]; SumArmNameTooLong _ => [] })
  ++ [ UserRelation (user "Items")
     , UserRelation (user "installation"), UserFunction (user "fence"), UserColumn (user "n")
     , ClaimAccessor ReaderClaims (user "Session") (user "sub"), ClaimAccessor WriterClaims (user "Session") (user "org") ]

isView : Obj -> Bool
isView (ExportView _) = True
isView (ImportPin _) = True
isView (SumArm _) = True
isView _ = False

roundTrips : Obj -> Bool
roundTrips o = case leftInverse o of
  DoesRoundTrip _ => True
  NoRoundTrip _ => False

nameChecks : List (String, Bool)
nameChecks =
  [ ("every generated object reads back as itself", all roundTrips generatedObjs)
  , ("the generated objects' names are distinct and fit", case checkNames generatedObjs of { NamesOk _ => True; _ => False })
  , ("a derived name past 63 bytes is refused",
      case checkNames [Derived IndexName (OnUser (user (pack (replicate 40 'A'))) [user (pack (replicate 30 'b'))])] of
        NameTooLong _ => True
        _ => False)
  , ("an underscore is no author's name", case userName "created_at" of { NotUserName _ _ => True; IsUserName _ => False })
  , ("a content prefix is no author's name", case userName "st" of { NotUserName _ _ => True; IsUserName _ => False })
  , ("a root past 49 bytes is no root", case rootName (user (pack (replicate 50 'a'))) of
      RootTooLong _ => True
      IsRootName _ => False)
  , ("a root whose lowered form passes 55 bytes is no root", case rootName (user (pack (replicate 30 'A'))) of
      RootTooLong _ => True
      IsRootName _ => False)
  , ("an export view whose name passes 63 bytes is refused", case exportName (user (pack (replicate 61 'e'))) 7 of
      ExportNameTooLong _ => True
      IsExportName _ => False)
  , ("an export view, an import pin and two sum arms are built", length (filter isView generatedObjs) == 4)
  , ("a part ordinal past 999 does not read back", case parse ConstraintSpace (identText (spell (Content StagingTable (content StagingTable "st"))) ++ "_1000_nn") of
      Missing => True
      Found _ => False)
  , ("a role prefix is no author's name", case userName "r" of { NotUserName _ _ => True; IsUserName _ => False })
  , ("content names are 52 base32 characters", length (identText (spell (Content Statement (content Statement "x")))) == 54)
  , ("only a lowered root reads back as a slot", case parse SlotSpace "grizzle_Qti" of { Missing => True; Found _ => False })
  , ("a text holding U+0000 is no literal", case textLit "a\0b" of { TextHasNul => True; IsTextLit _ => False }) ]

------------------------------------------------------------------------------------------------------------------------
-- Printer goldens

col : Bits32 -> String -> SqlExpr NotNull
col a c = ECol (spell (Alias a)) (spell (UserColumn (user c)))

p : Nat -> SqlExpr NotNull
p = EParam

qtiNames : SqlNames
qtiNames = MkSqlNames (rootNamed "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item")))

printerGoldens : List (String, String, String)
printerGoldens =
  [ ("a shard frames each argument and reads its digest",
      printExpr (scalarSql qtiNames (FnShard 4 (TyText ::: [TyInt4])) [ELit (LitText "a" Refl), ELit (LitInt 7)]),
      "\"__grizzle_qti\".shard_of(4, pg_catalog.sha256(\"__grizzle_qti\".frame(E'a') || \"__grizzle_qti\".frame(7)))")
  , ("pgvector's type and operator are qualified by their schema",
      printExpr (EBinOp OpCosineDistance (ECast (p 0) (TyVector 3)) (ECast (p 1) (TyVector 3))),
      "$1::grizzle_extensions.vector(3) OPERATOR(grizzle_extensions.<=>) $2::grizzle_extensions.vector(3)")
  , ("a zone's wall clock passes the zone's text to timezone, with no lookup",
      printExpr (scalarSql qtiNames (FnWallIn (MkQualName (MkSchemaName "qti") "SchoolZone")) (the (Vect 2 (SqlExpr NotNull)) [p 0, p 1])),
      "pg_catalog.timezone(E'UTC', pg_catalog.timezone($2, $1))")
  , ("a text digest reads the UTF-8 bytes through the installed helper",
      printExpr (scalarSql qtiNames (FnText Sha256Text) (the (Vect 1 (SqlExpr NotNull)) [ELit (LitText "a" Refl)])),
      "pg_catalog.sha256(\"__grizzle_qti\".utf8_bytes(E'a'))")
  , ("OR under AND", printExpr (EBinOp OpAnd (EBinOp OpOr (col 0 "a1") (col 0 "x")) (col 0 "ZZ")), "(g_0.\"a1\" OR g_0.\"x\") AND g_0.\"ZZ\"")
  , ("AND under OR", printExpr (EBinOp OpOr (EBinOp OpAnd (col 0 "a1") (col 0 "x")) (col 0 "ZZ")), "g_0.\"a1\" AND g_0.\"x\" OR g_0.\"ZZ\"")
  , ("right subtraction", printExpr (EBinOp OpSub (p 0) (EBinOp OpSub (p 1) (p 2))), "$1 - ($2 - $3)")
  , ("left subtraction", printExpr (EBinOp OpSub (EBinOp OpSub (p 0) (p 1)) (p 2)), "$1 - $2 - $3")
  , ("comparison of comparisons", printExpr (EBinOp OpEq (EBinOp OpLt (p 0) (p 1)) (p 2)), "($1 < $2) = $3")
  , ("NOT over a comparison", printExpr (EUnOp OpNot (EBinOp OpEq (p 0) (p 1))), "NOT $1 = $2")
  , ("minus over a sum", printExpr (EUnOp OpNeg (EBinOp OpAdd (p 0) (p 1))), "-($1 + $2)")
  , ("minus of a negative literal", printExpr (EUnOp OpNeg (ELit (LitInt (-5)))), "-(-5)")
  , ("cast of a sum", printExpr (ECast (EBinOp OpAdd (p 0) (p 1)) (TyBuiltin TInt8)), "($1 + $2)::int8")
  , ("concatenation under equality", printExpr (EBinOp OpEq (EBinOp OpConcat (p 0) (p 1)) (p 2)), "$1 || $2 = $3")
  , ("multiplication over addition", printExpr (EBinOp OpMul (EBinOp OpAdd (p 0) (p 1)) (p 2)), "($1 + $2) * $3")
  , ("text literal escaping", printExpr (ELit (LitText "it's a \\ test" Refl)), "E'it''s a \\\\ test'")
  , ("quoted identifier", printQual (spellIn (UserSchema (user "qti")) (UserRelation (user "Item"))), "\"qti\".\"Item\"")
  , ("internals schema", printIdent (spell (InternalsSchema (rootNamed "qti"))), "\"__grizzle_qti\"")
  , ("total CASE", printExpr (ECase ((p 0, p 1) ::: []) (p 2)), "CASE WHEN $1 THEN $2 ELSE $3 END")
  , ("empty array", printExpr (EArray (TyBuiltin TText) []), "'{}'::text[]")
  , ("coalesce of a missing-ok setting",
      printExpr (ECoalesce (ECurrentSettingMissingOk StashName) (ELit (LitText "" Refl))),
      "coalesce(current_setting(E'pg_stash_advice.stash_name', true), E'')")
  , ("a negative decimal", printExpr (ELit (LitNumeric True 1205 3)), "(-1.205)")
  , ("a decimal below one", printExpr (ELit (LitNumeric False 5 3)), "0.005")
  , ("a whole numeric", printExpr (EBinOp OpDiv (ELit (LitNumeric False 5 0)) (ELit (LitInt 2))), "5::numeric / 2")
  , ("IS NFC NORMALIZED of a concatenation", printExpr (EIsNfc (EBinOp OpConcat (p 0) (p 1))), "$1 || $2 IS NFC NORMALIZED")
  , ("advice", printAdvice (MkAdvice [ IndexScanItem (MkAdviceTarget (spell (Alias 0)) Outermost) (spellIn (UserSchema (user "qti")) (Derived IndexName (OnUser (user "Item") [user "standard"])))
                                     , NoGatherItem (MkAdviceTarget (spell (Alias 0)) Outermost) ]),
      "INDEX_SCAN(g_0 \"qti\".\"Item_standard_idx\") NO_GATHER(g_0)") ]

isolationText : List String
isolationText = map printSql [StmtBegin ReadCommitted ReadOnly, StmtBegin ReadCommitted ReadWrite, StmtCommit, StmtRollback]

adviceChecks : List (String, Bool)
adviceChecks =
  let advice = MkAdvice [ IndexScanItem (MkAdviceTarget (spell (Alias 0)) Outermost) (spellIn (UserSchema (user "qti")) (Derived IndexName (OnUser (user "Item") [user "standard"])))
                        , JoinOrder (OrderRel (MkAdviceTarget (spell (Alias 0)) Outermost) ::: [OrderFree (MkAdviceTarget (spell (Alias 1)) (Subplan (spell (SubplanName 2))) ::: [])])
                        , JoinMethodItem HashJoinTag (InnerSet (MkAdviceTarget (spell (Alias 1)) Outermost ::: [])), NoGatherItem (MkAdviceTarget (spell (Alias 0)) Outermost) ] in
  [ ("printed advice parses to one decision per item", case parseAdvice (printAdvice advice) of { AdviceParsed is => length is == 4; AdviceUnreadable _ => False })
  , ("an empty item is unreadable", case parseAdvice "SEQ_SCAN()" of { AdviceUnreadable _ => True; AdviceParsed _ => False })
  , ("a later occurrence is unreadable", case parseAdvice "SEQ_SCAN(g_0#2)" of { AdviceUnreadable _ => True; AdviceParsed _ => False }) ]

isolationChecks : List (String, Bool)
isolationChecks =
  [ ("no printed transaction names another isolation",
      all (\t => not (isInfixOf "SERIALIZABLE" t) && not (isInfixOf "REPEATABLE" t)) isolationText) ]

observes : ScalarFn -> Bool
observes f = case fnCongruence f of
  ObservesRepresentation => True
  Congruent => False

-- 1.0 = 1.00 but their texts differ; -0 = 0 but 1 / -0 and 1 / 0 differ; integers' `=` is their value.
congruenceChecks : List (String, Bool)
congruenceChecks =
  [ ("a numeric's text observes its display scale", observes (FnCast (TyNumeric NumericAny) TyText))
  , ("a float's text observes a zero's sign", observes (FnCast TyFloat8 TyText))
  , ("a float's bits observe a zero's sign", observes FnFloatBits)
  , ("a numeric division's precision follows its operands' scale", observes (FnArith Div (TyNumeric NumericAny)))
  , ("an integer's text is congruent", not (observes (FnCast TyInt4 TyText)))
  , ("numeric addition is congruent", not (observes (FnArith Add (TyNumeric NumericAny))))
  , ("integer division is congruent", not (observes (FnArith Div TyInt8)))
  , ("a zone's wall clock is stable, never immutable", case fnVolatility (FnWallIn (MkQualName (MkSchemaName "qti") "SchoolZone")) of
      Stable => True
      Immutable => False)
  , ("a dollar tag never closes across the body's end", dollarTag "x $g" == "$g1$")
  , ("a dollar tag skips one the body holds", dollarTag "a $g$ b" == "$g1$")
  , ("a plain body takes the first tag", dollarTag "BEGIN END" == "$g$") ]

------------------------------------------------------------------------------------------------------------------------
-- The web fixture

qti : UserName
qti = user "qti"

table : String -> QualIdent
table t = spellIn (UserSchema qti) (UserRelation (user t))

domainType : String -> SqlType
domainType d = TyNamed (table d)

g0 : SqlIdent
g0 = spell (Alias 0)

c : String -> SqlIdent
c = spell . UserColumn . user

text : SqlType
text = TyBuiltin TText

itemCol : String -> SqlExpr NotNull
itemCol n = ECol g0 (c n)

select : List1 SelectItem -> List FromItem -> WhereClause -> List OrderItem -> LimitClause -> SelectStmt
select is fr wh os l = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll is fr wh [] NoHaving)) os l NoOffset NoRowLock

item : String -> SelectItem
item n = SelectExpr (itemCol n) DerivedLabel

-- A body with one relation parameter of two attribute arrays: its guard comes before any statement.
NoProof : DeclPath -> List LockKey -> Type
NoProof _ _ = ()

guardedBody : String
guardedBody =
  printFnBody (the (FnBody NoProof (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")))
    (MkFnBody [] [MkRowsGuard (spell (ParamName 0) ::: [spell (ParamName 1)])] [] (MkLockStatement [] () noAdvice) []
      [MkCheckSpec (spell (Derived CheckName (OnUser (user "Item") []))) (spell (UserColumn (user "id")) ::: [])
        (select (item "id" ::: []) [FromTable (table "Item") g0] NoWhere [] NoLimit) noAdvice]
      ReturnsNothing))

guardChecks : List (String, Bool)
guardChecks =
  [ ("a relation parameter's arrays are checked one-dimensional",
      isInfixOf "IF coalesce(array_ndims(p_1), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's arrays are checked against the first's cardinality and for NULLs",
      isInfixOf "IF cardinality(p_1) <> cardinality(p_0) OR EXISTS (SELECT FROM pg_catalog.unnest(p_1) AS __e(v) WHERE v IS NULL) THEN" guardedBody)
  , ("the guard raises 22023", isInfixOf "ERRCODE = '22023'" guardedBody)
  , ("a set-wise check's DETAIL is its keys' array literal", isInfixOf "DETAIL = __keys::text;" guardedBody) ]


noGather : Advice
noGather = MkAdvice [NoGatherItem (MkAdviceTarget g0 Outermost)]

meta : String -> ProgramMeta
meta n = MkProgramMeta n (user "author" ::: []) 65536

titles : Stmt
titles =
  mkStmt (select (item "title" ::: []) [FromTable (table "Item") g0]
           (WhereExpr (EBinOp OpEq (itemCol "standard") (ECast (p 0) (domainType "StandardId"))))
           [MkOrderItem (itemCol "id") SortAsc] NoLimit)
    noGather [domainType "StandardId"] [MkColumn "title" text]

internal : FixedObj -> QualIdent
internal f = spellIn (InternalsSchema (rootNamed "qti")) (Fixed f)

fnIn : ContentKind -> String -> QualIdent
fnIn k s = spellIn (InternalsSchema (rootNamed "qti")) (Content k (content k s))

callOf : QualIdent -> List (SqlExpr NotNull) -> List SqlType -> List Column -> Stmt
callOf f as ps cs =
  mkStmt (select (SelectStar ::: []) [FromFn False (InstalledRows f) as g0 []] NoWhere [] NoLimit) noAdvice ps cs

-- The logical IR digest the test's programs are indexed by (one for all: the test builds no IR).
testIr : Digest
testIr = sha256 emptyBytes

align : Program (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")) testIr CapWrite
align =
  WriteProgram (meta "align")
    (MkRoleCall (user "author") (callOf (fnIn WriteFn "align") [ECast (p 0) (TyArray (TyNamed (fnIn CompositeType "alignRow")))]
       [TyArray (TyNamed (fnIn CompositeType "alignRow"))] [MkColumn "item" (domainType "ItemId"), MkColumn "standard" (domainType "StandardId")]) ::: [])
    [ MkRefusalEntry "23505" (spell (Derived PrimaryKeyName (OnUser (user "Alignment") []))) "Alignment.key" InDetail
    , MkRefusalEntry "23503" (spell (Derived ForeignKeyName (OnUser (user "Alignment") [user "item"]))) "Alignment.item"
        (ReadAfter (mkStmt (select (item "item" ::: []) [FromTable (table "Alignment") g0]
                              (WhereExpr (EBinOp OpEq (itemCol "item") (ECast (p 0) (domainType "ItemId")))) [] NoLimit)
                      noAdvice [domainType "ItemId"] [MkColumn "item" (domainType "ItemId")])) ]

titlesProgram : Program (MkDeclPath DeclQuery (MkQualName (MkSchemaName "qti") "titles")) testIr CapRead
titlesProgram = ReadProgram (meta "titles") titles Many

pageOf : WhereClause -> LimitClause -> List SqlType -> Stmt
pageOf wh l ps =
  mkStmt (select (item "id" ::: [item "title"]) [FromTable (table "Item") g0] wh [MkOrderItem (itemCol "id") SortAsc] l)
    noGather ps [MkColumn "id" (domainType "ItemId"), MkColumn "title" text]

itemsPage : Program (MkDeclPath DeclQuery (MkQualName (MkSchemaName "qti") "itemsPage")) testIr CapPage
itemsPage =
  PageProgram (meta "itemsPage")
    (Keyset (pageOf NoWhere (LimitExpr (ECast (p 0) (TyBuiltin TInt8))) [TyBuiltin TInt8])
            (pageOf (WhereExpr (EBinOp OpGt (itemCol "id") (ECast (p 0) (domainType "ItemId"))))
                    (LimitExpr (ECast (p 1) (TyBuiltin TInt8))) [domainType "ItemId", TyBuiltin TInt8]))

loadItems : Program (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "loadItems")) testIr CapLoad
loadItems =
  LoadProgram (meta "loadItems")
    (MkStagingTableCopy (fnIn StagingTable "items") ((c "id", text) ::: [(c "title", text), (c "standard", text)]) ::: [])
    (MkRoleCall (user "author")
       (mkStmt (select (SelectExpr (EFnCall (Installed (fnIn ApplyFn "items")) []) DerivedLabel ::: []) [] NoWhere [] NoLimit)
          noAdvice [] [MkColumn (identText (QualIdent.name (fnIn ApplyFn "items"))) (TyBuiltin TInt8)]) ::: [])
    [MkRefusalEntry "23505" (spell (Derived PrimaryKeyName (OnUser (user "Item") []))) "Item.key" InDetail]

itemsLive : Program (MkDeclPath DeclQuery (MkQualName (MkSchemaName "qti") "itemsLive")) testIr CapWatch
itemsLive =
  WatchProgram (meta "itemsLive")
    (mkStmt (select (item "id" ::: [item "title"]) [FromTable (table "Item") g0] NoWhere [MkOrderItem (itemCol "id") SortAsc] NoLimit)
      noAdvice [] [MkColumn "id" (domainType "ItemId"), MkColumn "title" text])
    (MkLiveSpec (table "Item") [0]
      (mkStmt (select (item "id" ::: [item "title"]) [FromTable (table "Item") g0]
                 (WhereExpr (EEqAny (itemCol "id") (ECast (p 0) (TyArray (domainType "ItemId")))))
                 [MkOrderItem (itemCol "id") SortAsc] NoLimit)
        noAdvice [TyArray (domainType "ItemId")] [MkColumn "id" (domainType "ItemId"), MkColumn "title" text]))

webCase : List VerifyCase
webCase = case verifyCase titles [LitText "S.1" Refl] of
  CaseOk vc => [vc]
  ArgumentsDiffer _ _ => []

webLogin : Login
webLogin =
  mkLogin (rootNamed "qti")
    (MkLoginDecl (user "web") "f_1" (sha256 (bytesFromUtf8 "web contract")) 2 1 2000 86400000 7368
      [ MkDomainCheck (spell (Derived CheckName (OnUser (user "ItemId") []))) (spell (UserRelation (user "ItemId")))
      , MkDomainCheck (spell (Derived CheckName (OnUser (user "StandardId") []))) (spell (UserRelation (user "StandardId"))) ]
      webCase [user "author"])

webJson : String
webJson =
  printJson (moduleJson webLogin
    [ MkAnyProgram _ testIr CapRead titlesProgram, MkAnyProgram _ testIr CapWrite align
    , MkAnyProgram _ testIr CapPage itemsPage, MkAnyProgram _ testIr CapLoad loadItems
    , MkAnyProgram _ testIr CapWatch itemsLive ])

------------------------------------------------------------------------------------------------------------------------
-- Running

goldenPath : String
goldenPath = "golden/web.program.json"

report : List (String, Bool) -> IO Nat
report cs = do
  let failed = filter (not . snd) cs
  traverse_ (\(n, _) => putStrLn ("FAIL " ++ n)) failed
  pure (length failed)

writeGolden : IO ()
writeGolden = do
  r <- writeFile goldenPath (webJson ++ "\n")
  case r of
    Right () => putStrLn ("wrote " ++ goldenPath)
    Left e => die (show e)

finish : Nat -> IO ()
finish Z = putStrLn "grizzle-ir: every check holds"
finish n = die (show n ++ " checks failed")

goldenCheck : Either FileError String -> IO Nat
goldenCheck (Right golden) = report [("web.program.json matches the golden", golden == webJson ++ "\n")]
goldenCheck (Left e) = do
  putStrLn ("FAIL reading " ++ goldenPath ++ ": " ++ show e)
  pure 1

runChecks : IO ()
runChecks = do
  n1 <- report nameChecks
  n2 <- report (map (\(n, got, want) => (n ++ ": " ++ got, got == want)) printerGoldens)
  n3 <- report (isolationChecks ++ adviceChecks ++ congruenceChecks ++ guardChecks)
  r <- readFile goldenPath
  n4 <- goldenCheck r
  finish (n1 + n2 + n3 + n4)

main : IO ()
main = do
  args <- getArgs
  if drop 1 args == ["write"] then writeGolden else runChecks
