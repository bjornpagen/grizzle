||| IR checks: the speller's left inverse over generated objects, the printer's goldens (precedence, quoting,
||| literals, PL/pgSQL bodies) and no isolation but READ COMMITTED in any printed transaction (a login data file's JSON is
||| Emit.LoginData's, over the lowering's ProgramSpec, checked in compiler/test/lower).
||| Run: `../build/tools/grizzle-ir-test` (in compiler/test/ir).
module IrTest

import Grizzle.PgAxiom
import Data.List
import Data.Vect
import Data.Fin
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Ascii
import Grizzle.Regex.Ir
import Grizzle.Regex.Are
import Grizzle.Regex.Automata
import Grizzle.Nfc
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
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
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Schema.Names
import Grizzle.Logical.Expr
import Grizzle.Logical.Computed

%default covering

------------------------------------------------------------------------------------------------------------------------
-- Objects

user : String -> IdentName
user s = case identName s of
  IsIdentName u => u
  NotIdentName _ => fallback
  where
    fallback : IdentName
    fallback = case identName "Fallback" of
      IsIdentName u => u
      NotIdentName _ => fallback

content : ContentKind -> String -> ContentName
content k s = contentOf k (bytesFromUtf8 s)

users : List IdentName
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ", "created_at", "a_b_c", "st", "r", "w"]

edgeNumbers : List Bits32
edgeNumbers = [0, 1, 9, 10, 4294967295]

generatedObjs : List Obj
generatedObjs =
  map Fixed [ FenceFn, DiagnoseFn, HandshakeFn, CacheProbeBumpFn, LeaseBindingFn, RecordPlanVerdictFn, InstallationTable
            , CacheProbeTable, BindingLeaseTable, PlanVerdictTable, BindingManifestTable, MigrationHistoryTable
            , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, ClockHeadColumn, ExtensionsSchema
            , HistoryOrdinal, HistoryFolder, HistoryFile, HistoryDigest, HistoryContract, InstallationId
            , InstallationState, InstallationAdviceMode, LeaseDeployment, MemberColumn, LoginColumn
            , VerdictMode, VerdictStatement, VerdictVerdict, VerdictNotes, GenerationTable, AcceptedContractTable
            , TransitionFn, TransitionConstraint, ContractTable, ContractMemberTable, LocalKeys, LocalTwice, LocalDiscard
            , LocalConstraint, LocalLock, LocalC, LocalV, LocalK, LocalL, LocalE, LocalId, LocalX, LocalD, LocalA, LocalR
            , LocalN, LocalP, LocalT
            , FormatHistoryTable, GenerationOrdinalCol, InstallationLifecycleCol, InstallationInternalsVersion, FormatVersionCol
            , Digest32Domain, NfcIdentDomain, LifecycleTagDomain, StagingArmType, ApplyingArmType, LifecycleCellType
            , InstallationLifecycleDomain, Digest32LenCheck, NfcIdentNfcCheck, LifecycleTagArmCheck, InstallationLifecycleArmsCheck
            , ArmTagCol, ArmStagingCol, ArmApplyingCol, ArmSegmentDigestsCol, ArmPendingNoTxCol, ArmStage2CountCol
            , ArmRetirementSetCol, ArmRevokedLoginsCol
            , AdvanceStagingFn, EnterApplyingFn, AdvanceApplyingFn, FinishApplyingFn ]
  ++ map (Fixed . FixedHelper) allHelpers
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
  ++ concatMap (\u => [UserSchema u, InternalsSchema u, ReaderSchema u, PublishedSchema u, ImportsSchema u])
       (user "extensions" :: user "shared" :: users)
  ++ concatMap (\u => [UserRelation u, UserColumn u, UserFunction u, LoginRole u u,
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u, HubRole u]) users
  ++ concatMap (\u => [LoginRole (user "qti") u, ReadRole (user "qti") u, WriterRole (user "Q2") u]) users
  ++ concatMap (\u => [PsqlLoginRole u u, PsqlLoginRole (user "qti") u, ReaderOwnerRole u, ReaderEntry u (user "Item")]) users
  ++ concatMap (\k => map (\s => Content k (content k s)) ["", "a", "align", "items"])
       (the (List ContentKind) [WriteFn, ApplyFn, CompositeType, StagingTable, StoredTable, Statement, VerifyPrepared,
                                ParameterDomain, ParameterCheck, IndexContent, JudgeFn, MaintainCallFn, SourceContent, BarrierContent,
                                RankTable, RankFunction, PolicyReaderFn])
  ++ concatMap (\n => [Alias n, SubplanName n, Variable n, ParamName n, FenceColumn n, LowerAlias n, OutColumn n, PlannerPlan SublinkPlan n, PlannerPlan SetopPlan n]) edgeNumbers
  ++ [BindingColumn 0 0, BindingColumn 0 1, BindingColumn 12 345, BindingColumn 4294967296 0]
  ++ [UnnamedSubquery]
  ++ [ Derived PrimaryKeyName (OnUser (user "Item") []), Derived UniqueName (OnUser (user "Item") [user "standard", user "x"])
     , Derived PrimaryKeyName (OnUser (user "Item_standard") []), Derived UniqueName (OnUser (user "Item") [user "standard_x"])
     , Derived IndexName (OnUser (user "Item") [user "standard"]), Derived ExclusionName (OnUser (user "a1") [user "ZZ"])
     -- a table named i with no column's index, `i__idx`, beside an index named by content, `i__<digest>`: two segments
     -- against a fixed-width digest, never one name; and an index storing a column descending, read back as itself
     , Derived IndexName (OnUser (user "i") []), Content IndexContent (content IndexContent "i")
     , Derived IndexName (indexOn (user "Item") [(user "standard", False), (user "x", True)])
     , TableConstraint (user "Alignment") (DeclaredConstraint (user "Item")), TableConstraint (user "Q2") (DeclaredConstraint (user "x"))
     , TableConstraint (user "Item") (NotNullOf (user "standard")), TableConstraint (user "Q2") (NotNullOf (user "x"))
     , TableConstraint (user "Item") (ColumnCheck (user "standard") (user "nfc")), TableConstraint (user "Item") (DomainCheck (user "nfc"))
     , TableConstraint (user "Item") (NotNullOf (user "check")), TableConstraint (user "Item") (DeclaredConstraint (user "standard_nfc"))
     , TableConstraint (user "Item") (PolicyOf (user "author") (user "select"))
     , TableConstraint (user "Alignment") (PolicyOf (user "author") (user "delete"))
     , UserRelation (user "installation"), UserFunction (user "fence"), UserColumn (user "n")
     , ClaimAccessor ReaderClaims (user "Session") (user "sub"), ClaimAccessor WriterClaims (user "Session") (user "org")
     , ClaimDomain (user "Session") (user "sub"), ClaimDomain (user "Org") (user "id")
     , ChangeTable (user "Qti") (user "Item"), ChangeTableKey (user "Qti") (user "Item")
     , ChangeTable (user "Ops") (user "Item"), ChangeTableKey (user "Ops") (user "Item")
     , ChangeTable (user "Qti") (user "a_b_c"), ChangeTableKey (user "Qti") (user "ZZ")
     , ChangeNotNull (user "Qti") (user "Item") ChangeXactColumn, ChangeNotNull (user "Qti") (user "Item") (ChangeRouteColumn (user "tag"))
     , ChangeTable (user "Qti") (user "installation"), ChangeTable (user "cd") (user "Session")
     , ClockHead (GroupClockKey (user "Qti") (user "TimebackKey")), ClockStamp (GroupClockKey (user "Qti") (user "TimebackKey"))
     , ClockHead (ColumnClockKey (user "Qti") (user "Change") (user "at")), ClockStamp (ColumnClockKey (user "Qti") (user "g") (user "c")), ClockHeadKey (GroupClockKey (user "Qti") (user "TimebackKey"))
     , ClockHeadNotNull (GroupClockKey (user "Qti") (user "TimebackKey")) (HeadKeyColumn (user "identifier"))
     , ClockHeadNotNull (GroupClockKey (user "Qti") (user "TimebackKey")) HeadValueColumn
     , ClockHeadNotNull (ColumnClockKey (user "Qti") (user "Change") (user "at")) HeadXactColumn
     , Founding (user "Qti") (user "Package"), FoundingKey (user "Qti") (user "Package")
     , FoundingNotNull (user "Qti") (user "Package") (FoundingKeyColumn (user "package"))
     , FoundingNotNull (user "Qti") (user "Package") FoundingFounderColumn
     , ClaimDomain (user "Session") (user "changed")
     , ReadRole (user "qti") (user "reader"), ReaderOwnerRole (user "reader"), MaintainerRole (user "reader")
     , PsqlLoginRole (user "qti") (user "maintainer"), UserSchema (user "read"), ReaderSchema (user "grizzle") ]

roundTrips : Obj -> Bool
roundTrips o = case leftInverse o of
  DoesRoundTrip _ => True
  NoRoundTrip _ => False

raises : List InternalRaise
raises = [FenceRefused, TransitionRefused, LargeObjectStored]

nameChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
nameChecks pg =
  [ ("every generated object reads back as itself", all roundTrips generatedObjs)
  , ("every generated object's spelling begins with its lead", all leadHolds generatedObjs)
  , ("the generated objects' names are distinct and fit", namesHold generatedObjs)
  , ("the 63-byte limit includes schema affixes and the reader owner's suffix", all rootFits [1..63])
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
  , ("the fence, the transition and the psql surface's large-object guard raise under their own SQLSTATE and constraint",
      andB (map (pack . sqlstateChars . raiseSqlstate) raises == ["GZ001", "GZ002", "GZ003"])
           (map (identText . spell . Fixed . raiseConstraint) raises
              == ["grizzle__fence", "grizzle__transition", "grizzle__large_object"]))
  , ("the handshake's result columns are its facts' settings names, in their own namespace beside plan_verdict's mode",
      andB (map (identText . spell . HandshakeColumn) (forget allHandshakeFacts)
              == [ "mode", "recorded", "server_version_num", "plan_cache_mode", "jit", "geqo", "geqo_threshold"
                 , "join_collapse_limit", "from_collapse_limit", "stash", "max_locks_per_transaction" ])
           (case (checkNames (axiomHolds pg AxNameDataLen)) [Fixed VerdictMode, HandshakeColumn HandshakeMode] of { NamesOk _ => True; _ => False }))
  , ("one column's NOT NULL in two internals tables is two names (each table's own namespace)",
      case (checkNames (axiomHolds pg AxNameDataLen)) [ InternalConstraint TableInstallation (InternalNotNull ColId)
                      , InternalConstraint TablePlanVerdict (InternalNotNull ColId) ] of { NamesOk _ => True; _ => False })
  , ("a derived name past 63 bytes is refused",
      case (checkNames (axiomHolds pg AxNameDataLen)) [Derived IndexName (OnUser (user (pack (replicate 40 'A'))) [user (pack (replicate 30 'b'))])] of
        NameTooLong _ => True
        _ => False)
  , ("a primary key's name fits at 63 bytes and is refused at 64 (the door's primaryKeyName)",
      andB (case (checkNames (axiomHolds pg AxNameDataLen)) [Derived PrimaryKeyName (OnUser (user (pack (replicate 57 'P'))) [])] of
              NamesOk _ => True
              _ => False)
           (case (checkNames (axiomHolds pg AxNameDataLen)) [Derived PrimaryKeyName (OnUser (user (pack (replicate 58 'P'))) [])] of
              NameTooLong _ => True
              _ => False))
  , ("a domain CHECK's name fits at 63 bytes and is refused at 64 (the door's domainCheckName)",
      andB (case (checkNames (axiomHolds pg AxNameDataLen)) [TableConstraint (user "D") (DomainCheck (user (pack (replicate 56 'c'))))] of
              NamesOk _ => True
              _ => False)
           (case (checkNames (axiomHolds pg AxNameDataLen)) [TableConstraint (user "D") (DomainCheck (user (pack (replicate 57 'c'))))] of
              NameTooLong _ => True
              _ => False))
  , ("a planned index whose name by its columns passes 63 bytes is named by its definition, which fits",
      case plannedIndexName (OnUser (user (pack (replicate 40 'A'))) [user (pack (replicate 30 'b'))]) (bytesFromUtf8 "t") of
        Found n => case (plannedObj n, checkNames (axiomHolds pg AxNameDataLen) [plannedObj n]) of
          (Content IndexContent _, NamesOk _) => True
          _ => False
        Missing => False)
  , ("a planned index whose name by its columns fits is named by them",
      case plannedIndexName (OnUser (user "Item") [user "standard"]) (bytesFromUtf8 "t") of
        Found n => plannedObj n == Derived IndexName (OnUser (user "Item") [user "standard"])
        Missing => False)
  , ("single underscores make a name", case identName "created_at" of { IsIdentName _ => True; NotIdentName _ => False })
  , ("a doubled underscore is no name", case identName "created__at" of { NotIdentName NameUnderscoreMisplaced => True; _ => False })
  , ("a trailing underscore is no name", case identName "created_" of { NotIdentName NameUnderscoreMisplaced => True; _ => False })
  , ("a leading underscore is no name", case identName "_at" of { NotIdentName (NameNotLetterFirst _) => True; _ => False })
  , ("64 bytes is no name PostgreSQL holds", case identName (pack (replicate 64 'a')) of { NotIdentName (NameTooManyBytes 64) => True; _ => False })
  , ("a query's name takes the rule without the byte bound", case nameRule (pack (replicate 80 'a')) of { FollowsNameRule => True; _ => False })
  , ("content names are a prefix, __ and 52 base32 characters", length (identText (spell (Content Statement (content Statement "x")))) == 55)
  , ("a text holding U+0000 is no literal", case textLit "a\0b" of { TextHasNul => True; IsTextLit _ => False }) ]
  where
    -- Whether objects' names are distinct and fit, the list a variable here: a case on `checkNames` of the list
    -- itself unifies its index with the list written out, which the elaborator normalises in full.
    namesHold : List Obj -> Bool
    namesHold objs = case checkNames (axiomHolds pg AxNameDataLen) objs of { NamesOk _ => True; _ => False }

    rootFits : Nat -> Bool
    rootFits n =
      let root = user (pack (replicate n 'a'))
          objs = the (List Obj) [InternalsSchema root, ReaderSchema root, ImportsSchema root, PublishedSchema root, ReaderOwnerRole root] in
      map (\o => namesHold [o]) objs == [n <= 52, n <= 46, n <= 43, n <= 41, n <= 49]

------------------------------------------------------------------------------------------------------------------------
-- Printer goldens

col : {0 ar : Nat} -> Bits32 -> String -> SqlExpr ar NotNull
col a c = ECol (spell (Alias a)) (spell (UserColumn (user c)))

-- The goldens' statement: three parameters, $1 .. $3.
p : Fin 3 -> SqlExpr 3 NotNull
p = EParam

printE : SqlExpr 3 NotNull -> String
printE = printExpr

printO : Outcome (SqlExpr 3 NotNull) -> String
printO (Done e) = printExpr e
printO _ = "no sql"

printS : SqlStmt 3 -> String
printS = printSql

-- No user type: the empty roster, its slots spelt by number (none is read).

spellR : RosterSpell EmptyRoster
spellR = emptySpell

qtiNames : SqlNames
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item"))) (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement

printerGoldens : List (String, String, String)
printerGoldens =
  [ ("a shard frames each argument and reads its digest",
      printO (scalarSql spellR ({ site := InDefinition } qtiNames) (FnShard 4 Refl (SendText ::: [SendInt4])) [ELit (LitText (pgText "a")), ELit (LitInt 7)]),
      "\"__grizzle__qti\".shard_of(4, pg_catalog.sha256(pg_catalog.int8send(pg_catalog.octet_length(\"__grizzle__qti\".utf8_bytes(E'a'))::int8) || \"__grizzle__qti\".utf8_bytes(E'a') || (pg_catalog.int8send(pg_catalog.octet_length(pg_catalog.int4send(7))::int8) || pg_catalog.int4send(7))))")
  , ("a digest frames each argument's binary send form, never its text: numeric by trim_scale, a timestamp by its send",
      printO (scalarSql spellR qtiNames (FnFramedSha256 (SendNumeric NumericAny ::: [SendTimestamp])) [p 0, p 1]),
      "pg_catalog.sha256(pg_catalog.int8send(pg_catalog.octet_length(pg_catalog.numeric_send(pg_catalog.trim_scale($1)))::int8) || pg_catalog.numeric_send(pg_catalog.trim_scale($1)) || (pg_catalog.int8send(pg_catalog.octet_length(pg_catalog.timestamptz_send($2))::int8) || pg_catalog.timestamptz_send($2)))")
  , ("pgvector's type and operator are qualified by their schema",
      printE (EBinOp OpCosineDistance (ECast (p 0) (TyVector 3)) (ECast (p 1) (TyVector 3))),
      "$1::__grizzle__shared__extensions.vector(3) OPERATOR(__grizzle__shared__extensions.<=>) $2::__grizzle__shared__extensions.vector(3)")
  , ("in a definition, a text digest reads the UTF-8 bytes through the installed IMMUTABLE helper",
      printO (scalarSql spellR ({ site := InDefinition } qtiNames) (FnText Sha256Text) (the (Vect 1 (SqlExpr 3 NotNull)) [ELit (LitText (pgText "a"))])),
      "pg_catalog.sha256(\"__grizzle__qti\".utf8_bytes(E'a'))")
  , ("in a statement, a text digest reads the UTF-8 bytes by convert_to, inside the statement's plan",
      printO (scalarSql spellR qtiNames (FnText Sha256Text) (the (Vect 1 (SqlExpr 3 NotNull)) [ELit (LitText (pgText "a"))])),
      "pg_catalog.sha256(pg_catalog.convert_to(E'a', E'UTF8'))")
  , ("hex over bytea prints pg_catalog.encode(..., E'hex')",
      printO (scalarSql spellR qtiNames (FnText HexBytes) (the (Vect 1 (SqlExpr 3 NotNull)) [p 0])),
      "pg_catalog.encode($1, E'hex')")
  , ("hex over sha256 prints pg_catalog.encode(..., E'hex')",
      printO (scalarSql spellR qtiNames (FnText HexSha256) (the (Vect 1 (SqlExpr 3 NotNull)) [p 0])),
      "pg_catalog.encode($1, E'hex')")
  , ("OR under AND", printE (EBinOp OpAnd (EBinOp OpOr (col 0 "a1") (col 0 "x")) (col 0 "ZZ")), "(g__0.\"a1\" OR g__0.\"x\") AND g__0.\"ZZ\"")
  , ("AND under OR", printE (EBinOp OpOr (EBinOp OpAnd (col 0 "a1") (col 0 "x")) (col 0 "ZZ")), "g__0.\"a1\" AND g__0.\"x\" OR g__0.\"ZZ\"")
  , ("right subtraction", printE (EBinOp OpSub (p 0) (EBinOp OpSub (p 1) (p 2))), "$1 - ($2 - $3)")
  , ("left subtraction", printE (EBinOp OpSub (EBinOp OpSub (p 0) (p 1)) (p 2)), "$1 - $2 - $3")
  , ("comparison of comparisons", printE (EBinOp OpEq (EBinOp OpLt (p 0) (p 1)) (p 2)), "($1 < $2) = $3")
  , ("NOT over a comparison", printE (EUnOp OpNot (EBinOp OpEq (p 0) (p 1))), "NOT $1 = $2")
  , ("minus over a sum", printE (EUnOp OpNeg (EBinOp OpAdd (p 0) (p 1))), "-($1 + $2)")
  , ("minus of a negative literal", printE (EUnOp OpNeg (ELit (LitInt (-5)))), "-(-5)")
  , ("cast of a sum", printE (ECast (EBinOp OpAdd (p 0) (p 1)) (TyBuiltin TInt8)), "($1 + $2)::int8")
  , ("concatenation under equality", printE (EBinOp OpEq (EBinOp OpConcat (p 0) (p 1)) (p 2)), "$1 || $2 = $3")
  , ("multiplication over addition", printE (EBinOp OpMul (EBinOp OpAdd (p 0) (p 1)) (p 2)), "($1 + $2) * $3")
  , ("text literal escaping", printE (ELit (LitText (pgText "it's a \\ test"))), "E'it''s a \\\\ test'")
  , ("quoted identifier", printQual (spellIn (UserSchema (user "qti")) (UserRelation (user "Item"))), "\"qti\".\"Item\"")
  , ("internals schema", printIdent (spell (InternalsSchema (user "qti"))), "\"__grizzle__qti\"")
  , ("reader schema", printIdent (spell (ReaderSchema (user "qti"))), "\"__grizzle__qti__read\"")
  , ("reader owner", printIdent (spell (ReaderOwnerRole (user "qti"))), "\"qti__reader_owner\"")
  , ("reader principal", printIdent (spell (ReadRole (user "qti") (user "reader"))), "\"r__qti__reader\"")
  , ("imports schema", printIdent (spell (ImportsSchema (user "qti"))), "\"__grizzle__qti__imports\"")
  , ("published schema", printIdent (spell (PublishedSchema (user "qti"))), "\"__grizzle__qti__published\"")
  , ("shared extensions schema", printIdent (spell (Fixed ExtensionsSchema)), "__grizzle__shared__extensions")
  , ("total CASE", printE (ECase ((p 0, p 1) ::: []) (p 2)), "CASE WHEN $1 THEN $2 ELSE $3 END")
  , ("empty array", printE (EArray (TyBuiltin TText) []), "'{}'::text[]")
  , ("coalesce of a missing-ok setting",
      printE (ECoalesce (ECurrentSettingMissingOk StashName) (ELit (LitText (pgText "")))),
      "coalesce(current_setting(E'pg_stash_advice.stash_name', true), E'')")
  , ("a negative decimal", printE (ELit (LitNumeric True 1205 3)), "(-1.205)")
  , ("a decimal below one", printE (ELit (LitNumeric False 5 3)), "0.005")
  , ("a whole numeric", printE (EBinOp OpDiv (ELit (LitNumeric False 5 0)) (ELit (LitInt 2))), "5::numeric / 2")
  , ("IS NFC NORMALIZED of a concatenation", printE (EIsNfc (EBinOp OpConcat (p 0) (p 1))), "$1 || $2 IS NFC NORMALIZED")
  , ("unnest WITH ORDINALITY names its ordinal last",
      printS (StmtSelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
        [FromUnnest (p 0 ::: [p 1]) (spell (Alias 0))
           (FnColsOrdinal (spell (UserColumn (user "item")) ::: [spell (UserColumn (user "rank"))]) (spell (UserColumn (user "ord"))))]
        NoWhere [] NoHaving)) [] NoLimit NoOffset)),
      "SELECT * FROM unnest($1, $2) WITH ORDINALITY AS g__0(\"item\", \"rank\", \"ord\")")
  , ("a snapshot's in-progress ids are a FROM item, its xmax a catalog call",
      printS (StmtSelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
        (SelectExpr (EFnCall (Catalog FnPgSnapshotXmax) [EFnCall (Catalog FnPgCurrentSnapshot) []]) DerivedLabel ::: [])
        [FromSnapshotXip (EFnCall (Catalog FnPgCurrentSnapshot) []) (spell (Alias 0)) (spell (UserColumn (user "xid")))]
        NoWhere [] NoHaving)) [] NoLimit NoOffset)),
      "SELECT pg_catalog.pg_snapshot_xmax(pg_catalog.pg_current_snapshot()) FROM pg_catalog.pg_snapshot_xip(pg_catalog.pg_current_snapshot()) AS g__0(\"xid\")")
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
  , ("a positive occurrence parses", case parseAdvice "SEQ_SCAN(g_0#2)" of { AdviceParsed [ParsedSeqScan (MkParsedTarget _ 2 ParsedOutermost)] => True; _ => False })
  , ("occurrence zero is unreadable", case parseAdvice "SEQ_SCAN(g_0#0)" of { AdviceUnreadable _ => True; AdviceParsed _ => False }) ]

-- A pattern's ARE as the printer writes it: each code point an escape, counts past DUPMAX nested, an alternation
-- grouped inside a concatenation, the empty language the bracket of what no text holds.
areChecks : List (String, Bool)
areChecks =
  let x = Chars (csSingle 0x78)
      are = \r => pack (map character (printAre r)) in
  [ ("ARE: a chain at the stack floor", are (Seq [Bol, Repeat x 1847 (UpTo 1847), Eol]) == "^(?:\\u0078{255}){7}\\u0078{62}$")
  , ("ARE: the empty language", are Never == "[^\\u0001-\\uD7FF\\uE000-\\U0010FFFF]")
  , ("ARE: the empty string", are Eps == "(?:)")
  , ("ARE: an astral code point", are (Chars (csSingle 0x1F600)) == "\\U0001F600")
  , ("ARE: a range", are (Chars (csRange 0x61 0x7A)) == "[\\u0061-\\u007A]")
  , ("ARE: a star", are (Repeat x 0 NoLimit) == "\\u0078*")
  , ("ARE: at least past DUPMAX", are (Repeat x 300 NoLimit) == "(?:\\u0078{255})\\u0078{45}\\u0078*")
  , ("ARE: a bounded range", are (Repeat x 2 (UpTo 5)) == "\\u0078{2,5}")
  , ("ARE: at most past DUPMAX", are (Repeat x 0 (UpTo 600)) == "(?:\\u0078{0,255}){2}\\u0078{0,90}")
  , ("ARE: an alternation in a concatenation", are (Seq [Bol, Alt [Chars (csSingle 0x61), Seq [Chars (csSingle 0x62), Chars (csSingle 0x63)]]]) == "^(?:\\u0061|\\u0062\\u0063)")
  , ("ARE: an anchor repeated", are (Repeat Bol 2 (UpTo 2)) == "(?:^){2}") ]

-- A refused pattern's construct is its source as written, from the fault's offset and span: never respelled (an
-- escaped range's endpoints stood as their first characters, `\-\`).
faultChecks : List (String, Bool)
faultChecks =
  [ ("fault: an escaped range out of order", refusedAs "[\\x7A-\\x61]" 1 "\\x7A-\\x61" (\r => case r of { ClassRangeOutOfOrder => True; _ => False }))
  , ("fault: a class escape bounding a range", refusedAs "[a-\\d]" 1 "a-\\d" (\r => case r of { ClassRangeOfSet => True; _ => False }))
  , ("fault: a quantifier out of order", refusedAs "a{3,2}" 1 "{3,2}" (\r => case r of { QuantifierOutOfOrder => True; _ => False }))
  , ("fault: a lazy quantifier", refusedAs "a{2}?" 1 "{2}?" (\r => case r of { LazyQuantifier => True; _ => False }))
  , ("fault: nothing to repeat", refusedAs "+a" 0 "+" (\r => case r of { NothingToRepeat => True; _ => False }))
  , ("fault: a lookbehind", refusedAs "(?<=a)b" 0 "(?<=" (\r => case r of { Lookbehind => True; _ => False }))
  , ("fault: an escaped NUL", refusedAs "a\\x00" 1 "\\x" (\r => case r of { NulCharacter => True; _ => False }))
  , ("fault: an unterminated group", refusedAs "(ab" 0 "(" (\r => case r of { UnterminatedGroup => True; _ => False })) ]
  where
    refusedAs : String -> Nat -> String -> (PatternReason -> Bool) -> Bool
    refusedAs src off construct isReason = case parseRegex (MkPatternFlags False) src of
      RefusedPattern (MkPatternFault o n r) => o == off && substr o n src == construct && isReason r
      ParsedRegex _ => False

-- A text type's patterns prove its texts NFC when every code point they admit is Quick_Check Yes and of at most one
-- non-zero combining class; a search (unanchored) or no pattern proves nothing.
nfcChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
nfcChecks pg =
  let 0 ax = axiomHolds pg AxIsNormalizedUAX15
      lower = Seq [Bol, Repeat (Chars (csRange 0x61 0x7A)) 1 NoLimit, Eol]
      anyText = Seq [Bol, Repeat (Chars textUniverse) 0 NoLimit, Eol]
      closed = \rs => case decideNfc ax rs of { IsNfcClosed _ => True; NeedsNfcCheck => False } in
  [ ("nfc: an ASCII-letter pattern proves NFC", closed [lower])
  , ("nfc: any text proves nothing", not (closed [anyText]))
  , ("nfc: an unanchored pattern proves nothing", not (closed [Repeat (Chars (csRange 0x61 0x7A)) 1 NoLimit]))
  , ("nfc: no pattern proves nothing", not (closed []))
  , ("nfc: one closed pattern among others proves the intersection NFC", closed [anyText, lower]) ]

-- A decision's witness is a text of code points, and a difference names the pattern that alone matches it.
witnessChecks : List (String, Bool)
witnessChecks =
  let a = Chars (csSingle 0x61)
      b = Chars (csSingle 0x62)
      ab = Alt [a, b] in
  [ ("witness: a shared text", case overlap ab b of { Shared t => t == [0x62]; _ => False })
  , ("witness: a text only the second matches", case sameLanguage a ab of { Differ OnlyInSecond t => t == [0x62]; _ => False })
  , ("witness: a text only the first matches", case sameLanguage ab a of { Differ OnlyInFirst t => t == [0x62]; _ => False }) ]

isolationChecks : List (String, Bool)
isolationChecks =
  [ ("no printed transaction names another isolation",
      all (\t => not (isInfixOf "SERIALIZABLE" t) && not (isInfixOf "REPEATABLE" t)) isolationText) ]

observes : ScalarFn EmptyRoster -> Bool
observes f = case fnCongruence f of
  ObservesRepresentation => True
  Congruent => False

-- 1.0 = 1.00 but their texts differ; -0 = 0 but 1 / -0 and 1 / 0 differ; integers' `=` is their value.
-- A body with one relation parameter, one array of its row type: its guard comes before any statement.
guardedBody : String
guardedBody =
  printFnBody AdviceOn (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") (userNameLit "align"))) 0)
    (MkFnBody [] [] [MkRowsGuard (spell (ParamName 0))] [] [] (MkLockStatement [] 3 noAdvice ()) [] []
      (ReturnsOut [])))

guardChecks : List (String, Bool)
guardChecks =
  [ ("a relation parameter's row array is checked one-dimensional",
      isInfixOf "IF coalesce(array_ndims(p__0), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's row array holds no NULL row nor a row with a NULL column",
      isInfixOf "IF EXISTS (SELECT FROM pg_catalog.unnest(p__0) AS __e WHERE NOT (__e IS NOT NULL)) THEN" guardedBody)
  , ("the guard raises 22023", isInfixOf "ERRCODE = '22023'" guardedBody) ]

-- A body checking a scalar pattern (case-insensitive) and a relation parameter's pattern column (dot-all) before its lock.
patternedBody : String
patternedBody =
  printFnBody AdviceOn (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") (userNameLit "filter"))) 0)
    (MkFnBody [] [] [] [ MkPatternGuard (spell (ParamName 0)) OneSource (MkMatchMode True False) (pgText "pattern like")
                       , MkPatternGuard (spell (ParamName 1)) (EachSource (spell (attrColumn (Authored (user "title"))))) (MkMatchMode False True) (pgText "pattern clauses.title") ]
      [] (MkLockStatement [] 3 noAdvice ()) [] [] (ReturnsOut [])))

patternChecks : List (String, Bool)
patternChecks =
  [ ("a pattern restating its options is refused 23514 under its parameter",
      isInfixOf "IF starts_with(p__0, E'***') OR starts_with(p__0, E'(?') THEN" patternedBody)
  , ("a pattern is compiled once under its mode, ARE's refusal caught", isInfixOf "PERFORM E'' ~ (E'(?ip)' || p__0);" patternedBody
      && isInfixOf "EXCEPTION WHEN invalid_regular_expression THEN" patternedBody)
  , ("a pattern column checks each source", isInfixOf "FOR __x IN SELECT __e.\"title\" FROM pg_catalog.unnest(p__1) AS __e LOOP" patternedBody
      && isInfixOf "PERFORM E'' ~ (E'(?cs)' || __x);" patternedBody)
  , ("the refusal names the parameter and the column", isInfixOf "CONSTRAINT = E'pattern like'" patternedBody
      && isInfixOf "CONSTRAINT = E'pattern clauses.title'" patternedBody && isInfixOf "ERRCODE = '23514'" patternedBody) ]

-- A body whose lock statement takes one key per element of its one int8 array parameter (`unnest(p__0)`), exclusive.
lockedBody : String
lockedBody =
  printFnBody AdviceOn (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") (userNameLit "load"))) 0)
    (MkFnBody [] [] [] [] [] (MkLockStatement [MkLockKey LockTierBase 0 LockExclusive keys] 3 noAdvice ()) [] [] (ReturnsOut [])))
  where
    keys : SelectStmt 0
    keys = MkSelectStmt []
      (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol (spell (Alias 0)) (spell (Fixed LocalV))) DerivedLabel ::: [])
        [FromUnnest (EVar (spell (ParamName 0)) ::: []) (spell (Alias 0)) (FnCols [spell (Fixed LocalV)])] NoWhere [] NoHaving))
      [] NoLimit NoOffset

-- The same body printed under AdviceOff emits zero pg_plan_advice.advice SET LOCAL statements.
lockedBodyAdviceOff : String
lockedBodyAdviceOff =
  printFnBody AdviceOff (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") (userNameLit "load"))) 0)
    (MkFnBody [] [] [] [] [] (MkLockStatement [] 3 noAdvice ()) [] [] (ReturnsOut [])))

lockChecks : List (String, Bool)
lockChecks =
  [ ("a lock statement counts its distinct ids before its first lock",
      isInfixOf "count(*) OVER () AS __ns" lockedBody)
  , ("a lock statement past its transaction's share of the lock table is refused GZ005 before any lock",
      isInfixOf "IF __lock.__ns + 3 > current_setting('max_locks_per_transaction')::int4 THEN" lockedBody
        && isInfixOf "ERRCODE = 'GZ005'" lockedBody)
  , ("AdviceOff emits no pg_plan_advice.advice in PL/pgSQL bodies",
      not (isInfixOf "pg_plan_advice.advice" lockedBodyAdviceOff)) ]

congruenceChecks : List (String, Bool)
congruenceChecks =
  [ ("a numeric's text observes its display scale", observes (FnCast (TyNumeric NumericAny) TyText))
  , ("a float's text observes a zero's sign", observes (FnCast TyFloat8 TyText))
  , ("a float's bits observe a zero's sign", observes FnFloatBits)
  , ("a numeric division's precision follows its operands' scale", observes (FnArith Div (TyNumeric NumericAny)))
  , ("an integer's text is congruent", not (observes (FnCast TyInt4 TyText)))
  , ("numeric addition is congruent", not (observes (FnArith Add (TyNumeric NumericAny))))
  , ("integer division is congruent", not (observes (FnArith Div TyInt8)))
  , ("hex over bytea is congruent", not (observes (FnText HexBytes)))
  , ("hex over sha256 is congruent", not (observes (FnText HexSha256))) ]

-- numeric.c's result rules on numeric(p, s) operands (Scalar.Registry fixedResult, AxNumericResultScale's probes on
-- PostgreSQL 19 hold the same facts): the result's values are exactly those of the numeric(p', s') it states.
fixedResultChecks : List (String, Bool)
fixedResultChecks =
  [ ("numeric(4, 2) + numeric(4, 2) is numeric(5, 2)", at Add (NumericFixed 4 2 Refl) == TyNumeric (NumericFixed 5 2 Refl))
  , ("numeric(4, 2) - numeric(4, 2) is numeric(5, 2)", at Sub (NumericFixed 4 2 Refl) == TyNumeric (NumericFixed 5 2 Refl))
  , ("numeric(4, 2) * numeric(4, 2) is numeric(8, 4)", at Mul (NumericFixed 4 2 Refl) == TyNumeric (NumericFixed 8 4 Refl))
  , ("numeric(5, -2) * numeric(5, -2) is numeric(10, -4)", at Mul (NumericFixed 5 (-2) Refl) == TyNumeric (NumericFixed 10 (-4) Refl))
  , ("abs keeps numeric(4, 2)", at Abs (NumericFixed 4 2 Refl) == TyNumeric (NumericFixed 4 2 Refl))
  , ("% keeps numeric(4, 2)", at Mod (NumericFixed 4 2 Refl) == TyNumeric (NumericFixed 4 2 Refl))
  , ("floor of numeric(4, 2) is numeric(3, 0)", at Floor (NumericFixed 4 2 Refl) == TyNumeric (NumericFixed 3 0 Refl))
  , ("ceil of numeric(5, -2) keeps it", at Ceil (NumericFixed 5 (-2) Refl) == TyNumeric (NumericFixed 5 (-2) Refl))
  , ("a division's scale its operands' values decide: numeric of no typmod", at Div (NumericFixed 4 2 Refl) == TyNumeric NumericAny)
  , ("past the typmod bounds: numeric(1000, 0) + numeric(1000, 0) is numeric of no typmod", at Add (NumericFixed 1000 0 Refl) == TyNumeric NumericAny)
  , ("past the typmod bounds: numeric(600, 600) * numeric(600, 600) is numeric of no typmod", at Mul (NumericFixed 600 600 Refl) == TyNumeric NumericAny)
  , ("numeric of no typmod stays so", at Add NumericAny == TyNumeric NumericAny)
  , ("numeric(4, 2) fits numeric(5, 3) unrounded", numericFits (NumericFixed 4 2 Refl) (NumericFixed 5 3 Refl))
  , ("numeric(4, 2) + numeric(4, 2) fits numeric(5, 2), the sum's own", numericFits (NumericFixed 5 2 Refl) (NumericFixed 5 2 Refl))
  , ("numeric(5, 2) does not fit numeric(4, 2): a value of 1000.00 is refused 22003", not (numericFits (NumericFixed 5 2 Refl) (NumericFixed 4 2 Refl)))
  , ("numeric(5, 3) does not fit numeric(5, 2): 1.005 would round", not (numericFits (NumericFixed 5 3 Refl) (NumericFixed 5 2 Refl)))
  , ("numeric of no typmod fits no typmod", not (numericFits NumericAny (NumericFixed 1000 0 Refl)))
  , ("numeric(5, -2) fits an integral numeric", numericFits (NumericFixed 5 (-2) Refl) NumericIntegral)
  , ("numeric(5, 1) does not fit an integral numeric", not (numericFits (NumericFixed 5 1 Refl) NumericIntegral))
  , ("everything fits numeric of no typmod", numericFits NumericIntegral NumericAny)
  , ("integral numeric + keeps NumericIntegral", at Add NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric - keeps NumericIntegral", at Sub NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric * keeps NumericIntegral", at Mul NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric neg keeps NumericIntegral", at Neg NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric abs keeps NumericIntegral", at Abs NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric % keeps NumericIntegral", at Mod NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric gcd keeps NumericIntegral", at Gcd NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric lcm keeps NumericIntegral", at Lcm NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric ceil keeps NumericIntegral", at Ceil NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric floor keeps NumericIntegral", at Floor NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric sign keeps NumericIntegral", at Sign NumericIntegral == TyNumeric NumericIntegral)
  , ("integral numeric / widens to NumericAny", at Div NumericIntegral == TyNumeric NumericAny)
  , ("integral numeric power widens to NumericAny", at Power NumericIntegral == TyNumeric NumericAny)
  , ("integral numeric sqrt widens to NumericAny", at Sqrt NumericIntegral == TyNumeric NumericAny)
  , ("integral numeric round widens to NumericAny", at Round NumericIntegral == TyNumeric NumericAny)
  , ("integral numeric trunc widens to NumericAny", at Trunc NumericIntegral == TyNumeric NumericAny)
  , ("integral numeric quot is int8", at Quot NumericIntegral == TyInt8)
  , ("int8 widens to NumericIntegral", isFound (widens {r = EmptyRoster} TyInt8 (TyNumeric NumericIntegral)))
  , ("natural widens to NumericIntegral", isFound (widens {r = EmptyRoster} TyNatural (TyNumeric NumericIntegral)))
  , ("int4 widens to NumericIntegral", isFound (widens {r = EmptyRoster} TyInt4 (TyNumeric NumericIntegral)))
  , ("int2 widens to NumericIntegral", isFound (widens {r = EmptyRoster} TyInt2 (TyNumeric NumericIntegral)))
  , ("int8 does not widen to numeric(10, 0)", not (isFound (widens {r = EmptyRoster} TyInt8 (TyNumeric (NumericFixed 10 0 Refl)))))
  , ("NumericAny does not widen to NumericIntegral", not (isFound (widens {r = EmptyRoster} (TyNumeric NumericAny) (TyNumeric NumericIntegral))))
  , ("join(int8, NumericIntegral) is NumericIntegral", joinedTy TyInt8 (TyNumeric NumericIntegral) == Found (TyNumeric NumericIntegral))
  , ("join(NumericIntegral, int8) is NumericIntegral", joinedTy (TyNumeric NumericIntegral) TyInt8 == Found (TyNumeric NumericIntegral))
  , ("join(natural, NumericIntegral) is NumericIntegral", joinedTy TyNatural (TyNumeric NumericIntegral) == Found (TyNumeric NumericIntegral))
  , ("join(int8, numeric(20, 0)) is NumericIntegral", joinedTy TyInt8 (TyNumeric (NumericFixed 20 0 Refl)) == Found (TyNumeric NumericIntegral))
  , ("join(NumericIntegral, NumericAny) is NumericAny", joinedTy (TyNumeric NumericIntegral) (TyNumeric NumericAny) == Found (TyNumeric NumericAny))
  , ("join(NumericIntegral, numeric(5, 2)) is NumericAny", joinedTy (TyNumeric NumericIntegral) (TyNumeric (NumericFixed 5 2 Refl)) == Found (TyNumeric NumericAny))
  , ("cast int8 -> NumericIntegral is total", castTotal TyInt8 (TyNumeric NumericIntegral))
  , ("cast natural -> NumericIntegral is total", castTotal TyNatural (TyNumeric NumericIntegral))
  , ("cast NumericIntegral -> NumericAny is total", castTotal (TyNumeric NumericIntegral) (TyNumeric NumericAny))
  , ("cast numeric(20, 0) -> NumericIntegral is total", castTotal (TyNumeric (NumericFixed 20 0 Refl)) (TyNumeric NumericIntegral))
  , ("cast NumericAny -> NumericIntegral is not total", not (castTotal (TyNumeric NumericAny) (TyNumeric NumericIntegral))) ]
  where
    at : ArithOp -> NumericPrecision -> ScalarTy EmptyRoster
    at op p = arithResult op (TyNumeric p)
    joinedTy : ScalarTy EmptyRoster -> ScalarTy EmptyRoster -> Lookup (ScalarTy EmptyRoster)
    joinedTy a b = mapLookup (\(JoinAt t _ _) => t) (joinOf a b)
    castTotal : (from, to : ScalarTy EmptyRoster) -> Bool
    castTotal from to = isNil (unprovedOf (EApply (FnCast from to) (ArgCons (EParam {ctx = []} "x" from) ArgNil)))

------------------------------------------------------------------------------------------------------------------------
-- The web fixture

qti : IdentName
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

itemCol : {0 ar : Nat} -> String -> SqlExpr ar NotNull
itemCol n = ECol g0 (c n)

select : {0 ar : Nat} -> List1 (SelectItem ar) -> List (FromItem ar) -> WhereClause ar -> List (OrderItem ar) -> LimitClause ar -> SelectStmt ar
select is fr wh os l = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll is fr wh [] NoHaving)) os l NoOffset

item : {0 ar : Nat} -> String -> SelectItem ar
item n = SelectExpr (itemCol n) DerivedLabel

noGather : Advice
noGather = MkAdvice [NoGatherItem (MkAdviceTarget g0 Outermost)]

------------------------------------------------------------------------------------------------------------------------
-- SQLSTATEs: the list packages/run's SqlStateCode is tested against (its TypeScript test reads golden/sqlstates.tsv)

sqlstatesTsv : String
sqlstatesTsv =
  unlines ("code\tcondition\trefusal"
    :: map (\s => pack (sqlstateChars s) ++ "\t" ++ pack (conditionChars s) ++ "\t" ++ (if isRefusalState s then "yes" else "no"))
           allSqlStates)

||| golden/sqlstates.tsv is what `grizzle-ir-test sqlstates` prints.
checkSqlstatesGolden : IO Nat
checkSqlstatesGolden = do
  Right golden <- readFile "golden/sqlstates.tsv"
    | Left _ => do putStrLn "FAIL golden/sqlstates.tsv is unreadable (run from compiler/test/ir)"; pure 1
  if golden == sqlstatesTsv
    then pure 0
    else do
      putStrLn "FAIL golden/sqlstates.tsv is not what `sqlstates` prints (regenerate: ../build/tools/grizzle-ir-test sqlstates > golden/sqlstates.tsv)"
      pure 1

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
  pg <- assumePg19
  n1 <- report (nameChecks pg)
  n2 <- report (map (\(n, got, want) => (n ++ ": " ++ got, got == want)) printerGoldens)
  n3 <- report (nfcChecks pg ++ areChecks ++ faultChecks ++ witnessChecks ++ isolationChecks ++ adviceChecks ++ congruenceChecks ++ fixedResultChecks ++ guardChecks ++ patternChecks ++ lockChecks)
  n4 <- checkSqlstatesGolden
  finish (n1 + n2 + n3 + n4)

main : IO ()
main = do
  args <- getArgs
  case drop 1 args of
    ["sqlstates"] => putStr sqlstatesTsv
    ["lockbody"] => putStr lockedBody
    _ => runChecks
