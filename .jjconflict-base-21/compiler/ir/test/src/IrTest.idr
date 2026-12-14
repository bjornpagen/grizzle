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
import Grizzle.Refusal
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

content : ContentKind -> String -> ContentName
content k s = contentOf k (bytesFromUtf8 s)

users : List UserName
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ", "created_at", "a_b_c", "st", "r", "w"]

edgeNumbers : List Bits32
edgeNumbers = [0, 1, 9, 10, 4294967295]

generatedObjs : List Obj
generatedObjs =
  map Fixed [ FenceFn, DiagnoseFn, HandshakeFn, CacheProbeBumpFn, LeaseBindingFn, RecordPlanVerdictFn, InstallationTable
            , CacheProbeTable, BindingLeaseTable, PlanVerdictTable, BindingManifestTable, MigrationHistoryTable
            , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, HelperCollapse
            , HelperResolveReference, HelperIsXsdPattern, HelperUtf16Length, HelperCutBefore, HelperCutFrom, HelperAllen
            , HelperWall, HelperSetUnion, HelperSetIntersection, HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text
            , HelperFrame, HelperShardOf, HelperPlusMillis, HelperUtcHour, ExtensionsSchema
            , HistoryOrdinal, HistoryFolder, HistoryFile, HistoryDigest, HistoryContract, InstallationId
            , InstallationState, InstallationAdviceMode, LeaseDeployment, MemberColumn, LoginColumn
            , VerdictMode, VerdictStatement, VerdictVerdict, VerdictNotes, GenerationTable, AcceptedContractTable
            , TransitionFn, TransitionConstraint, ContractTable, ContractMemberTable ]
  ++ concatMap (\t => InternalConstraint t InternalPrimaryKey
                      :: map (InternalConstraint t . InternalNotNull) allInternalColumns
                      ++ map (InternalConstraint t . InternalCheck) allInternalColumns)
       allInternalTables
  ++ [ InternalConstraint TableGeneration (InternalUnique (MkNonEmpty ColOrdinal []))
     , InternalConstraint TableGeneration (InternalUnique (MkNonEmpty ColFolder [ColContract]))
     , InternalConstraint TableMigrationHistory (InternalForeignKey (MkNonEmpty ColFolder []))
     , InternalConstraint TableAcceptedContract (InternalForeignKey (MkNonEmpty ColContract []))
     , InternalConstraint TableGeneration (InternalForeignKey (MkNonEmpty ColFolder [ColContract])) ]
  ++ map HandshakeColumn (forget allHandshakeFacts)
  ++ concatMap (\u => [UserSchema u, InternalsSchema u, UserRelation u, UserColumn u, UserFunction u, LoginRole u u,
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u]) users
  ++ concatMap (\u => [LoginRole (user "qti") u, ReadRole (user "qti") u, WriterRole (user "Q2") u]) users
  ++ concatMap (\k => map (\s => Content k (content k s)) ["", "a", "align", "items"])
       (the (List ContentKind) [WriteFn, ApplyFn, CompositeType, StagingTable, StoredTable, Statement, VerifyPrepared])
  ++ concatMap (\n => [Alias n, SubplanName n, Variable n, ParamName n, FenceColumn n, LowerAlias n, DeltaOf DeltaMinus n,
                       DeltaOf DeltaPlus n]) edgeNumbers
  ++ [ Derived PrimaryKeyName (OnUser (user "Item") []), Derived UniqueName (OnUser (user "Item") [user "standard", user "x"])
     , Derived PrimaryKeyName (OnUser (user "Item_standard") []), Derived UniqueName (OnUser (user "Item") [user "standard_x"])
     , Derived IndexName (OnUser (user "Item") [user "standard"]), Derived ExclusionName (OnUser (user "a1") [user "ZZ"])
     , TableConstraint (user "Alignment") (DeclaredConstraint (user "Item")), TableConstraint (user "Q2") (DeclaredConstraint (user "x"))
     , TableConstraint (user "Item") (NotNullOf (user "standard")), TableConstraint (user "Q2") (NotNullOf (user "x"))
     , TableConstraint (user "Item") (ColumnCheck (user "standard") (user "nfc")), TableConstraint (user "Item") (DomainCheck (user "nfc"))
     , TableConstraint (user "Item") (NotNullOf (user "check")), TableConstraint (user "Item") (DeclaredConstraint (user "standard_nfc"))
     , TableConstraint (user "Item") (PolicyOf (user "author") (user "select"))
     , TableConstraint (user "Alignment") (PolicyOf (user "author") (user "delete"))
     , UserRelation (user "installation"), UserFunction (user "fence"), UserColumn (user "n")
     , ClaimAccessor ReaderClaims (user "Session") (user "sub"), ClaimAccessor WriterClaims (user "Session") (user "org") ]

roundTrips : Obj -> Bool
roundTrips o = case leftInverse o of
  DoesRoundTrip _ => True
  NoRoundTrip _ => False

raises : List InternalRaise
raises = [FenceRefused, TransitionRefused]

nameChecks : List (String, Bool)
nameChecks =
  [ ("every generated object reads back as itself", all roundTrips generatedObjs)
  , ("the generated objects' names are distinct and fit", case checkNames generatedObjs of { NamesOk _ => True; _ => False })
  , ("an internals table's key and a NOT NULL spell as a user table's",
      andB (identText (spell (InternalConstraint TableMigrationHistory InternalPrimaryKey)) == "migration_history__pkey")
           (identText (spell (InternalConstraint TableInstallation (InternalNotNull ColAdviceMode))) == "advice_mode__not_null"))
  , ("an internals UNIQUE spells its table, columns and key",
      identText (spell (InternalConstraint TableGeneration (InternalUnique (MkNonEmpty ColFolder [ColContract]))))
        == "generation__folder__contract__key")
  , ("an internals CHECK and FOREIGN KEY spell their table, columns and kind",
      andB (identText (spell (InternalConstraint TableInstallation (InternalCheck ColId))) == "installation__id__check")
           (identText (spell (InternalConstraint TableAcceptedContract (InternalForeignKey (MkNonEmpty ColContract []))))
              == "accepted_contract__contract__fkey"))
  , ("the fence and the transition raise under their own SQLSTATE and constraint",
      andB (map raiseSqlstate raises == ["GZ001", "GZ002"])
           (map (identText . spell . Fixed . raiseConstraint) raises
              == ["grizzle__fence", "grizzle__transition"]))
  , ("the handshake's result columns are its facts' settings names, in their own namespace beside plan_verdict's mode",
      andB (map (identText . spell . HandshakeColumn) (forget allHandshakeFacts)
              == [ "mode", "recorded", "server_version_num", "plan_cache_mode", "jit", "geqo", "geqo_threshold"
                 , "join_collapse_limit", "from_collapse_limit", "stash" ])
           (case checkNames [Fixed VerdictMode, HandshakeColumn HandshakeMode] of { NamesOk _ => True; _ => False }))
  , ("one column's NOT NULL in two internals tables is two names (each table's own namespace)",
      case checkNames [ InternalConstraint TableInstallation (InternalNotNull ColId)
                      , InternalConstraint TablePlanVerdict (InternalNotNull ColId) ] of { NamesOk _ => True; _ => False })
  , ("a derived name past 63 bytes is refused",
      case checkNames [Derived IndexName (OnUser (user (pack (replicate 40 'A'))) [user (pack (replicate 30 'b'))])] of
        NameTooLong _ => True
        _ => False)
  , ("single underscores make a name", case userName "created_at" of { IsUserName _ => True; NotUserName _ _ => False })
  , ("a doubled underscore is no name", case userName "created__at" of { NotUserName _ NameUnderscoreMisplaced => True; _ => False })
  , ("a trailing underscore is no name", case userName "created_" of { NotUserName _ NameUnderscoreMisplaced => True; _ => False })
  , ("a leading underscore is no name", case userName "_at" of { NotUserName _ (NameNotLetterFirst _) => True; _ => False })
  , ("64 bytes is no name PostgreSQL holds", case userName (pack (replicate 64 'a')) of { NotUserName _ (NameTooManyBytes 64) => True; _ => False })
  , ("a query's name takes the rule without the byte bound", case nameRule (pack (replicate 80 'a')) of { FollowsNameRule => True; _ => False })
  , ("content names are a prefix, __ and 52 base32 characters", length (identText (spell (Content Statement (content Statement "x")))) == 55)
  , ("a text holding U+0000 is no literal", case textLit "a\0b" of { TextHasNul => True; IsTextLit _ => False }) ]

------------------------------------------------------------------------------------------------------------------------
-- Printer goldens

col : Bits32 -> String -> SqlExpr NotNull
col a c = ECol (spell (Alias a)) (spell (UserColumn (user c)))

p : Nat -> SqlExpr NotNull
p = EParam

qtiNames : SqlNames
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item")))

printerGoldens : List (String, String, String)
printerGoldens =
  [ ("a shard frames each argument and reads its digest",
      printExpr (scalarSql qtiNames (FnShard 4 Refl (TyText ::: [TyInt4])) [ELit (LitText "a" Refl), ELit (LitInt 7)]),
      "\"__grizzle__qti\".shard_of(4, pg_catalog.sha256(\"__grizzle__qti\".frame(E'a') || \"__grizzle__qti\".frame(7)))")
  , ("pgvector's type and operator are qualified by their schema",
      printExpr (EBinOp OpCosineDistance (ECast (p 0) (TyVector 3)) (ECast (p 1) (TyVector 3))),
      "$1::grizzle__extensions.vector(3) OPERATOR(grizzle__extensions.<=>) $2::grizzle__extensions.vector(3)")
  , ("a text digest reads the UTF-8 bytes through the installed helper",
      printExpr (scalarSql qtiNames (FnText Sha256Text) (the (Vect 1 (SqlExpr NotNull)) [ELit (LitText "a" Refl)])),
      "pg_catalog.sha256(\"__grizzle__qti\".utf8_bytes(E'a'))")
  , ("OR under AND", printExpr (EBinOp OpAnd (EBinOp OpOr (col 0 "a1") (col 0 "x")) (col 0 "ZZ")), "(g__0.\"a1\" OR g__0.\"x\") AND g__0.\"ZZ\"")
  , ("AND under OR", printExpr (EBinOp OpOr (EBinOp OpAnd (col 0 "a1") (col 0 "x")) (col 0 "ZZ")), "g__0.\"a1\" AND g__0.\"x\" OR g__0.\"ZZ\"")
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
  , ("internals schema", printIdent (spell (InternalsSchema (user "qti"))), "\"__grizzle__qti\"")
  , ("total CASE", printExpr (ECase ((p 0, p 1) ::: []) (p 2)), "CASE WHEN $1 THEN $2 ELSE $3 END")
  , ("empty array", printExpr (EArray (TyBuiltin TText) []), "'{}'::text[]")
  , ("coalesce of a missing-ok setting",
      printExpr (ECoalesce (ECurrentSettingMissingOk StashName) (ELit (LitText "" Refl))),
      "coalesce(current_setting(E'pg_stash_advice.stash_name', true), E'')")
  , ("a negative decimal", printExpr (ELit (LitNumeric True 1205 3)), "(-1.205)")
  , ("a decimal below one", printExpr (ELit (LitNumeric False 5 3)), "0.005")
  , ("a whole numeric", printExpr (EBinOp OpDiv (ELit (LitNumeric False 5 0)) (ELit (LitInt 2))), "5::numeric / 2")
  , ("IS NFC NORMALIZED of a concatenation", printExpr (EIsNfc (EBinOp OpConcat (p 0) (p 1))), "$1 || $2 IS NFC NORMALIZED")
  , ("row_number over a partition in an order",
      printExpr (EWindow WinRowNumber [col 0 "package", col 0 "path"] (MkOrderItem (col 0 "ord") SortAsc ::: [])),
      "row_number() OVER (PARTITION BY g__0.\"package\", g__0.\"path\" ORDER BY g__0.\"ord\")")
  , ("row_number over the whole result", printExpr (EWindow WinRowNumber [] (MkOrderItem (p 0) SortDesc ::: [])),
      "row_number() OVER (ORDER BY $1 DESC)")
  , ("unnest WITH ORDINALITY names its ordinal last",
      printSql (StmtSelect (MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
        [FromFn False SrfUnnest [p 0, p 1] (spell (Alias 0))
           (FnColsOrdinal (spell (UserColumn (user "item")) ::: [spell (UserColumn (user "rank"))]) (spell (UserColumn (user "ord"))))]
        NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock)),
      "SELECT * FROM unnest($1, $2) WITH ORDINALITY AS g__0(\"item\", \"rank\", \"ord\")")
  , ("advice", printAdvice (MkAdvice [ IndexScanItem (MkAdviceTarget (spell (Alias 0)) Outermost) (spellIn (UserSchema (user "qti")) (Derived IndexName (OnUser (user "Item") [user "standard"])))
                                     , NoGatherItem (MkAdviceTarget (spell (Alias 0)) Outermost) ]),
      "INDEX_SCAN(g__0 \"qti\".\"Item__standard__idx\") NO_GATHER(g__0)") ]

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
-- A body with one relation parameter of two attribute arrays: its guard comes before any statement.
NoProof : DeclPath -> List LockKey -> Type
NoProof _ _ = ()

guardedBody : String
guardedBody =
  printFnBody (the (FnBody NoProof (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")))
    (MkFnBody [] [MkRowsGuard (spell (ParamName 0) ::: [spell (ParamName 1)])] [] (MkLockStatement [] () noAdvice) [] []
      ReturnsNothing))

guardChecks : List (String, Bool)
guardChecks =
  [ ("a relation parameter's arrays are checked one-dimensional",
      isInfixOf "IF coalesce(array_ndims(p__1), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's arrays are checked against the first's cardinality and for NULLs",
      isInfixOf "IF cardinality(p__1) <> cardinality(p__0) OR array_position(p__1, NULL) IS NOT NULL THEN" guardedBody)
  , ("the guard raises 22023", isInfixOf "ERRCODE = '22023'" guardedBody) ]

congruenceChecks : List (String, Bool)
congruenceChecks =
  [ ("a numeric's text observes its display scale", observes (FnCast (TyNumeric NumericAny) TyText))
  , ("a float's text observes a zero's sign", observes (FnCast TyFloat8 TyText))
  , ("a float's bits observe a zero's sign", observes FnFloatBits)
  , ("a numeric division's precision follows its operands' scale", observes (FnArith Div (TyNumeric NumericAny)))
  , ("an integer's text is congruent", not (observes (FnCast TyInt4 TyText)))
  , ("numeric addition is congruent", not (observes (FnArith Add (TyNumeric NumericAny))))
  , ("integer division is congruent", not (observes (FnArith Div TyInt8)))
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
internal f = spellIn (InternalsSchema qti) (Fixed f)

fnIn : ContentKind -> String -> QualIdent
fnIn k s = spellIn (InternalsSchema qti) (Content k (content k s))

callOf : QualIdent -> List (SqlExpr NotNull) -> List SqlType -> List Column -> Stmt
callOf f as ps cs =
  mkStmt (select (SelectStar ::: []) [FromFn False (InstalledRows f) as g0 (FnCols [])] NoWhere [] NoLimit) noAdvice ps cs

-- The logical IR digest the test's programs are indexed by (one for all: the test builds no IR).
testIr : Digest
testIr = sha256 emptyBytes

align : Program (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")) testIr CapWrite
align =
  WriteProgram (meta "align")
    (MkRoleCall (user "author") (callOf (fnIn WriteFn "align") [ECast (p 0) (TyArray (TyNamed (fnIn CompositeType "alignRow")))]
       [TyArray (TyNamed (fnIn CompositeType "alignRow"))] [MkColumn "item" (domainType "ItemId"), MkColumn "standard" (domainType "StandardId")]) ::: [])
    [ MkRefusalEntry "23505" (spell (Derived PrimaryKeyName (OnUser (user "Alignment") []))) "Alignment.key" InDetail
    , MkRefusalEntry "23503" (spell (TableConstraint (user "Alignment") (DeclaredConstraint (user "item")))) "Alignment.item"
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

webCase : List VerifyCase
webCase = case verifyCase titles [LitText "S.1" Refl] of
  CaseOk vc => [vc]
  ArgumentsDiffer _ _ => []

webLogin : Login
webLogin =
  mkLogin qti
    (MkLoginDecl (user "web") "f_1" (sha256 (bytesFromUtf8 "web contract")) 2 1 2000 7368
      [ MkDomainCheck (spell (TableConstraint (user "ItemId") (DomainCheck (user "pattern")))) (spell (UserRelation (user "ItemId")))
      , MkDomainCheck (spell (TableConstraint (user "StandardId") (DomainCheck (user "pattern")))) (spell (UserRelation (user "StandardId"))) ]
      webCase [user "author"])

webJson : String
webJson =
  printJson (moduleJson webLogin
    [ MkAnyProgram _ testIr CapRead titlesProgram, MkAnyProgram _ testIr CapWrite align
    , MkAnyProgram _ testIr CapPage itemsPage, MkAnyProgram _ testIr CapLoad loadItems ])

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
