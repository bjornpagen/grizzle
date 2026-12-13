||| grizzle-ir's checks: the speller's left inverse over generated objects, the printer's goldens (precedence, quoting,
||| literals, PL/pgSQL bodies), and no isolation but READ COMMITTED in any printed transaction.
||| Run: `idris2 --build grizzle-ir-test.ipkg && build/exec/grizzle-ir-test` (in compiler/ir/test).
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
  ++ concatMap (\u => [UserSchema u, InternalsSchema u, UserRelation u, UserColumn u, UserFunction u, LoginRole u u,
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u, Publication u,
                       ReplicationSlot u]) users
  ++ concatMap (\u => [LoginRole (user "qti") u, ReadRole (user "qti") u, WriterRole (user "Q2") u]) users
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
     , Derived PrimaryKeyName (OnContent StoredTableOf (content StoredTable "d") 0)
     , Derived IndexName (OnContent StagingTableOf (content StagingTable "st") 99)
     , UserRelation (user "installation"), UserFunction (user "fence"), UserColumn (user "n")
     , ClaimAccessor ReaderClaims (user "Session") (user "sub"), ClaimAccessor WriterClaims (user "Session") (user "org") ]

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
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item")))

printerGoldens : List (String, String, String)
printerGoldens =
  [ ("a shard frames each argument and reads its digest",
      printExpr (scalarSql qtiNames (FnShard 4 (TyText ::: [TyInt4])) [ELit (LitText "a" Refl), ELit (LitInt 7)]),
      "\"__grizzle_qti\".shard_of(4, pg_catalog.sha256(\"__grizzle_qti\".frame(E'a') || \"__grizzle_qti\".frame(7)))")
  , ("pgvector's type and operator are qualified by their schema",
      printExpr (EBinOp OpCosineDistance (ECast (p 0) (TyVector 3)) (ECast (p 1) (TyVector 3))),
      "$1::grizzle_extensions.vector(3) OPERATOR(grizzle_extensions.<=>) $2::grizzle_extensions.vector(3)")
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
  , ("internals schema", printIdent (spell (InternalsSchema (user "qti"))), "\"__grizzle_qti\"")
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
      isInfixOf "IF coalesce(array_ndims(p_1), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's arrays are checked against the first's cardinality and for NULLs",
      isInfixOf "IF cardinality(p_1) <> cardinality(p_0) OR array_position(p_1, NULL) IS NOT NULL THEN" guardedBody)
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
-- Running

report : List (String, Bool) -> IO Nat
report cs = do
  let failed = filter (not . snd) cs
  traverse_ (\(n, _) => putStrLn ("FAIL " ++ n)) failed
  pure (length failed)

finish : Nat -> IO ()
finish Z = putStrLn "grizzle-ir: every check holds"
finish n = die (show n ++ " checks failed")

runChecks : IO ()
runChecks = do
  n1 <- report nameChecks
  n2 <- report (map (\(n, got, want) => (n ++ ": " ++ got, got == want)) printerGoldens)
  n3 <- report (isolationChecks ++ adviceChecks ++ congruenceChecks ++ guardChecks)
  finish (n1 + n2 + n3)

main : IO ()
main = runChecks
