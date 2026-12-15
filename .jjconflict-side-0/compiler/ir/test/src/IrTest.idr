||| grizzle-ir's checks: the speller's left inverse over generated objects, the printer's goldens (precedence, quoting,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| literals, PL/pgSQL bodies), no isolation but READ COMMITTED in any printed transaction, and the Program JSON
||| of the web fixture against compiler/ir/test/golden/web.program.json.
||| Run: `idris2 --build grizzle-ir-test.ipkg && build/exec/grizzle-ir-test` (in compiler/ir/test); with the argument
||| `write` it writes the golden instead of comparing.
module IrTest

import Data.List
import Data.Vect
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| literals, PL/pgSQL bodies) and no isolation but READ COMMITTED in any printed transaction (a login data file's JSON is
||| Emit.LoginData's, over the lowering's ProgramSpec, checked in compiler/lower/test).
||| Run: `idris2 --build grizzle-ir-test.ipkg && build/exec/grizzle-ir-test` (in compiler/ir/test).
module IrTest

import Grizzle.PgAxiom
import Data.List
import Data.Vect
import Data.Fin
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Bytes
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Ascii
import Grizzle.Regex.Ir
import Grizzle.Regex.Are
import Grizzle.Regex.Automata
import Grizzle.Nfc
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Scalar.Sql
=======
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Schema.Names
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Schema.Names
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Schema.Names
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Schema.Names
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ"]
=======
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ", "created_at", "a_b_c", "st", "r", "w"]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ", "created_at", "a_b_c", "st", "r", "w"]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ", "created_at", "a_b_c", "st", "r", "w"]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
users = map user ["Item", "qti", "Q2", "a1", "Alignment", "x", "standard", "ZZ", "created_at", "a_b_c", "st", "r", "w"]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

edgeNumbers : List Bits32
edgeNumbers = [0, 1, 9, 10, 4294967295]

generatedObjs : List Obj
generatedObjs =
  map Fixed [ FenceFn, DiagnoseFn, HandshakeFn, CacheProbeBumpFn, LeaseBindingFn, RecordPlanVerdictFn, InstallationTable
            , CacheProbeTable, BindingLeaseTable, PlanVerdictTable, BindingManifestTable, MigrationHistoryTable
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, HelperCollapse
            , HelperResolveReference, HelperIsXsdPattern, HelperUtf16Length, HelperCutBefore, HelperCutFrom, HelperAllen
            , HelperWall, HelperSetUnion, HelperSetIntersection, HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text
            , HelperFrame, HelperShardOf, HelperPlusMillis, HelperUtcHour, ExtensionsSchema ]
  ++ concatMap (\u => [UserSchema u, InternalsSchema u, UserRelation u, UserColumn u, UserFunction u, LoginRole u u,
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u]) users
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, ClockHeadColumn, ExtensionsSchema
            , HistoryOrdinal, HistoryFolder, HistoryFile, HistoryDigest, HistoryContract, InstallationId
            , InstallationState, InstallationAdviceMode, LeaseDeployment, MemberColumn, LoginColumn
            , VerdictMode, VerdictStatement, VerdictVerdict, VerdictNotes, GenerationTable, AcceptedContractTable
            , TransitionFn, TransitionConstraint, ContractTable, ContractMemberTable, LocalKeys, LocalTwice, LocalDiscard
            , LocalConstraint, LocalLock, LocalC, LocalV, LocalK, LocalL, LocalE, LocalId, LocalX, LocalD, LocalA, LocalR
            , LocalN, LocalP, LocalT ]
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u]) users
=======
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u, HubRole u]) users
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u, HubRole u]) users
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                       ReadRole u u, WriterRole u u, MaintainerRole u, PolicyReaderRole u, InternalsRole u, HubRole u]) users
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ concatMap (\u => [LoginRole (user "qti") u, ReadRole (user "qti") u, WriterRole (user "Q2") u]) users
  ++ concatMap (\u => [PsqlLoginRole u u, PsqlLoginRole (user "qti") u, ReaderOwnerRole u, ReaderEntry u (user "Item")]) users
  ++ concatMap (\k => map (\s => Content k (content k s)) ["", "a", "align", "items"])
       (the (List ContentKind) [WriteFn, ApplyFn, CompositeType, StagingTable, StoredTable, Statement, VerifyPrepared,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                                ParameterDomain, ParameterCheck, IndexContent, JudgeFn])
=======
                                ParameterDomain, ParameterCheck, IndexContent, JudgeFn, BarrierContent])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                                ParameterDomain, ParameterCheck, IndexContent, JudgeFn, BarrierContent])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                                ParameterDomain, ParameterCheck, IndexContent, JudgeFn, BarrierContent])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
     , ChangeTable (user "Qti") (user "Item"), ChangeTableIndex (user "Qti") (user "Item")
     , ChangeTable (user "Ops") (user "Item"), ChangeTableIndex (user "Ops") (user "Item")
     , ChangeTable (user "Qti") (user "a_b_c"), ChangeTableIndex (user "Qti") (user "ZZ")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     , ChangeTable (user "Qti") (user "Item"), ChangeTableKey (user "Qti") (user "Item")
     , ChangeTable (user "Ops") (user "Item"), ChangeTableKey (user "Ops") (user "Item")
     , ChangeTable (user "Qti") (user "a_b_c"), ChangeTableKey (user "Qti") (user "ZZ")
     , ChangeNotNull (user "Qti") (user "Item") ChangeXactColumn, ChangeNotNull (user "Qti") (user "Item") (ChangeRouteColumn (user "tag"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

roundTrips : Obj -> Bool
roundTrips o = case leftInverse o of
  DoesRoundTrip _ => True
  NoRoundTrip _ => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  , ("a text holding U+0000 is no literal", case textLit "a\0b" of { TextHasNul => True; IsTextLit _ => False }) ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  , ("single underscores make a name", case userName "created_at" of { IsUserName _ => True; NotUserName _ _ => False })
  , ("a doubled underscore is no name", case userName "created__at" of { NotUserName _ NameUnderscoreMisplaced => True; _ => False })
  , ("a trailing underscore is no name", case userName "created_" of { NotUserName _ NameUnderscoreMisplaced => True; _ => False })
  , ("a leading underscore is no name", case userName "_at" of { NotUserName _ (NameNotLetterFirst _) => True; _ => False })
  , ("64 bytes is no name PostgreSQL holds", case userName (pack (replicate 64 'a')) of { NotUserName _ (NameTooManyBytes 64) => True; _ => False })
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Printer goldens

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
col : Bits32 -> String -> SqlExpr NotNull
col a c = ECol (spell (Alias a)) (spell (UserColumn (user c)))

p : Nat -> SqlExpr NotNull
p = EParam

qtiNames : SqlNames
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item")))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item"))) (\_, _ => Missing)
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item"))) (\_, _ => Missing) InStatement
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
qtiNames = MkSqlNames (user "qti") (\_ => spellIn (UserSchema (user "qti")) (UserRelation (user "Item"))) (\_, _ => Missing)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

printerGoldens : List (String, String, String)
printerGoldens =
  [ ("a shard frames each argument and reads its digest",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
      printO (scalarSql spellR qtiNames (FnShard 4 Refl (SendText ::: [SendInt4])) [ELit (LitText (pgText "a")), ELit (LitInt 7)]),
=======
      printO (scalarSql spellR ({ site := InDefinition } qtiNames) (FnShard 4 Refl (SendText ::: [SendInt4])) [ELit (LitText (pgText "a")), ELit (LitInt 7)]),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      printO (scalarSql spellR qtiNames (FnShard 4 Refl (SendText ::: [SendInt4])) [ELit (LitText (pgText "a")), ELit (LitInt 7)]),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      "\"__grizzle__qti\".shard_of(4, pg_catalog.sha256(pg_catalog.int8send(pg_catalog.octet_length(\"__grizzle__qti\".utf8_bytes(E'a'))::int8) || \"__grizzle__qti\".utf8_bytes(E'a') || (pg_catalog.int8send(pg_catalog.octet_length(pg_catalog.int4send(7))::int8) || pg_catalog.int4send(7))))")
  , ("a digest frames each argument's binary send form, never its text: numeric by trim_scale, a timestamp by its send",
      printO (scalarSql spellR qtiNames (FnFramedSha256 (SendNumeric NumericAny ::: [SendTimestamp])) [p 0, p 1]),
      "pg_catalog.sha256(pg_catalog.int8send(pg_catalog.octet_length(pg_catalog.numeric_send(pg_catalog.trim_scale($1)))::int8) || pg_catalog.numeric_send(pg_catalog.trim_scale($1)) || (pg_catalog.int8send(pg_catalog.octet_length(pg_catalog.timestamptz_send($2))::int8) || pg_catalog.timestamptz_send($2)))")
  , ("pgvector's type and operator are qualified by their schema",
      printE (EBinOp OpCosineDistance (ECast (p 0) (TyVector 3)) (ECast (p 1) (TyVector 3))),
      "$1::__grizzle__shared__extensions.vector(3) OPERATOR(__grizzle__shared__extensions.<=>) $2::__grizzle__shared__extensions.vector(3)")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  , ("a text digest reads the UTF-8 bytes through the installed helper",
      printO (scalarSql spellR qtiNames (FnText Sha256Text) (the (Vect 1 (SqlExpr 3 NotNull)) [ELit (LitText (pgText "a"))])),
      "pg_catalog.sha256(\"__grizzle__qti\".utf8_bytes(E'a'))")
=======
  , ("in a definition, a text digest reads the UTF-8 bytes through the installed IMMUTABLE helper",
      printO (scalarSql spellR ({ site := InDefinition } qtiNames) (FnText Sha256Text) (the (Vect 1 (SqlExpr 3 NotNull)) [ELit (LitText (pgText "a"))])),
      "pg_catalog.sha256(\"__grizzle__qti\".utf8_bytes(E'a'))")
  , ("in a statement, a text digest reads the UTF-8 bytes by convert_to, inside the statement's plan",
      printO (scalarSql spellR qtiNames (FnText Sha256Text) (the (Vect 1 (SqlExpr 3 NotNull)) [ELit (LitText (pgText "a"))])),
      "pg_catalog.sha256(pg_catalog.convert_to(E'a', E'UTF8'))")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , ("a text digest reads the UTF-8 bytes through the installed helper",
      printO (scalarSql spellR qtiNames (FnText Sha256Text) (the (Vect 1 (SqlExpr 3 NotNull)) [ELit (LitText (pgText "a"))])),
      "pg_catalog.sha256(\"__grizzle__qti\".utf8_bytes(E'a'))")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isolationChecks : List (String, Bool)
isolationChecks =
  [ ("no printed transaction names another isolation",
      all (\t => not (isInfixOf "SERIALIZABLE" t) && not (isInfixOf "REPEATABLE" t)) isolationText) ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
observes : ScalarFn -> Bool
=======
observes : ScalarFn EmptyRoster -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
observes : ScalarFn EmptyRoster -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
observes : ScalarFn EmptyRoster -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
observes : ScalarFn EmptyRoster -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
observes f = case fnCongruence f of
  ObservesRepresentation => True
  Congruent => False

-- 1.0 = 1.00 but their texts differ; -0 = 0 but 1 / -0 and 1 / 0 differ; integers' `=` is their value.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- A body with one relation parameter of two attribute arrays: its guard comes before any statement.
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
NoProof : DeclPath -> List LockKey -> Type
NoProof _ _ = ()

guardedBody : String
guardedBody =
  printFnBody (the (FnBody NoProof (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")))
    (MkFnBody [] [MkRowsGuard (spell (ParamName 0) ::: [spell (ParamName 1)])] [] (MkLockStatement [] () noAdvice) [] []
      ReturnsNothing))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
guardedBody : String
guardedBody =
  printFnBody (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")) 0)
    (MkFnBody [] [] [MkRowsGuard (spell (ParamName 0) ::: [spell (ParamName 1)])] [] [] (MkLockStatement [] 3 noAdvice ()) [] []
      (ReturnsOut [])))
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

guardChecks : List (String, Bool)
guardChecks =
  [ ("a relation parameter's arrays are checked one-dimensional",
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      isInfixOf "IF coalesce(array_ndims(p_1), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's arrays are checked against the first's cardinality and for NULLs",
      isInfixOf "IF cardinality(p_1) <> cardinality(p_0) OR array_position(p_1, NULL) IS NOT NULL THEN" guardedBody)
  , ("the guard raises 22023", isInfixOf "ERRCODE = '22023'" guardedBody) ]

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
      isInfixOf "IF coalesce(array_ndims(p__1), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's arrays are checked against the first's cardinality and for NULLs",
      isInfixOf "IF cardinality(p__1) <> cardinality(p__0) OR EXISTS (SELECT FROM pg_catalog.unnest(p__1) AS __e(__v) WHERE __e.__v IS NULL) THEN" guardedBody)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A body with one relation parameter, one array of its row type: its guard comes before any statement.
guardedBody : String
guardedBody =
  printFnBody (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "align")) 0)
    (MkFnBody [] [] [MkRowsGuard (spell (ParamName 0))] [] [] (MkLockStatement [] 3 noAdvice ()) [] []
      (ReturnsOut [])))

guardChecks : List (String, Bool)
guardChecks =
  [ ("a relation parameter's row array is checked one-dimensional",
      isInfixOf "IF coalesce(array_ndims(p__0), 1) <> 1 THEN" guardedBody)
  , ("a relation parameter's row array holds no NULL row nor a row with a NULL column",
      isInfixOf "IF EXISTS (SELECT FROM pg_catalog.unnest(p__0) AS __e WHERE NOT (__e IS NOT NULL)) THEN" guardedBody)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("the guard raises 22023", isInfixOf "ERRCODE = '22023'" guardedBody) ]

-- A body checking a scalar pattern (case-insensitive) and a relation parameter's pattern column (dot-all) before its lock.
patternedBody : String
patternedBody =
  printFnBody (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "filter")) 0)
    (MkFnBody [] [] [] [ MkPatternGuard (spell (ParamName 0)) OneSource (MkMatchMode True False) (pgText "pattern like")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                       , MkPatternGuard (spell (ParamName 1)) EachSource (MkMatchMode False True) (pgText "pattern clauses.title") ]
=======
                       , MkPatternGuard (spell (ParamName 1)) (EachSource (spell (attrColumn (Authored (userNameLit "title"))))) (MkMatchMode False True) (pgText "pattern clauses.title") ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                       , MkPatternGuard (spell (ParamName 1)) (EachSource (spell (attrColumn (Authored (userNameLit "title"))))) (MkMatchMode False True) (pgText "pattern clauses.title") ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      [] (MkLockStatement [] 3 noAdvice ()) [] [] (ReturnsOut [])))

patternChecks : List (String, Bool)
patternChecks =
  [ ("a pattern restating its options is refused 23514 under its parameter",
      isInfixOf "IF starts_with(p__0, E'***') OR starts_with(p__0, E'(?') THEN" patternedBody)
  , ("a pattern is compiled once under its mode, ARE's refusal caught", isInfixOf "PERFORM E'' ~ (E'(?ip)' || p__0);" patternedBody
      && isInfixOf "EXCEPTION WHEN invalid_regular_expression THEN" patternedBody)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  , ("a pattern column checks each source", isInfixOf "FOREACH __x IN ARRAY p__1 LOOP" patternedBody
=======
  , ("a pattern column checks each source", isInfixOf "FOR __x IN SELECT __e.\"title\" FROM pg_catalog.unnest(p__1) AS __e LOOP" patternedBody
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , ("a pattern column checks each source", isInfixOf "FOR __x IN SELECT __e.\"title\" FROM pg_catalog.unnest(p__1) AS __e LOOP" patternedBody
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      && isInfixOf "PERFORM E'' ~ (E'(?cs)' || __x);" patternedBody)
  , ("the refusal names the parameter and the column", isInfixOf "CONSTRAINT = E'pattern like'" patternedBody
      && isInfixOf "CONSTRAINT = E'pattern clauses.title'" patternedBody && isInfixOf "ERRCODE = '23514'" patternedBody) ]

-- A body whose lock statement takes one key per element of its one int8 array parameter (`unnest(p__0)`), exclusive.
lockedBody : String
lockedBody =
  printFnBody (the (Vect 0 (BodyParam 0)) []) (the (FnBody NoBodies (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "qti") "load")) 0)
    (MkFnBody [] [] [] [] [] (MkLockStatement [MkLockKey 0 LockExclusive keys] 3 noAdvice ()) [] [] (ReturnsOut [])))
  where
    keys : SelectStmt 0
    keys = MkSelectStmt []
      (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol (spell (Alias 0)) (spell (Fixed LocalV))) DerivedLabel ::: [])
        [FromUnnest (EVar (spell (ParamName 0)) ::: []) (spell (Alias 0)) (FnCols [spell (Fixed LocalV)])] NoWhere [] NoHaving))
      [] NoLimit NoOffset

lockChecks : List (String, Bool)
lockChecks =
  [ ("a lock statement counts its distinct ids before its first lock",
      isInfixOf "count(*) OVER () AS __ns" lockedBody)
  , ("a lock statement past its transaction's share of the lock table is refused GZ005 before any lock",
      isInfixOf "IF __lock.__ns + 3 > current_setting('max_locks_per_transaction')::int4 THEN" lockedBody
        && isInfixOf "ERRCODE = 'GZ005'" lockedBody) ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
congruenceChecks : List (String, Bool)
congruenceChecks =
  [ ("a numeric's text observes its display scale", observes (FnCast (TyNumeric NumericAny) TyText))
  , ("a float's text observes a zero's sign", observes (FnCast TyFloat8 TyText))
  , ("a float's bits observe a zero's sign", observes FnFloatBits)
  , ("a numeric division's precision follows its operands' scale", observes (FnArith Div (TyNumeric NumericAny)))
  , ("an integer's text is congruent", not (observes (FnCast TyInt4 TyText)))
  , ("numeric addition is congruent", not (observes (FnArith Add (TyNumeric NumericAny))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , ("integer division is congruent", not (observes (FnArith Div TyInt8)))
  , ("a dollar tag never closes across the body's end", dollarTag "x $g" == "$g1$")
  , ("a dollar tag skips one the body holds", dollarTag "a $g$ b" == "$g1$")
  , ("a plain body takes the first tag", dollarTag "BEGIN END" == "$g$") ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("integer division is congruent", not (observes (FnArith Div TyInt8))) ]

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
  , ("everything fits numeric of no typmod", numericFits NumericIntegral NumericAny) ]
  where
    at : ArithOp -> NumericPrecision -> ScalarTy EmptyRoster
    at op p = arithResult op (TyNumeric p)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
itemCol : String -> SqlExpr NotNull
itemCol n = ECol g0 (c n)

select : List1 SelectItem -> List FromItem -> WhereClause -> List OrderItem -> LimitClause -> SelectStmt
select is fr wh os l = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll is fr wh [] NoHaving)) os l NoOffset NoRowLock

item : String -> SelectItem
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
itemCol : {0 ar : Nat} -> String -> SqlExpr ar NotNull
itemCol n = ECol g0 (c n)

select : {0 ar : Nat} -> List1 (SelectItem ar) -> List (FromItem ar) -> WhereClause ar -> List (OrderItem ar) -> LimitClause ar -> SelectStmt ar
select is fr wh os l = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll is fr wh [] NoHaving)) os l NoOffset

item : {0 ar : Nat} -> String -> SelectItem ar
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
item n = SelectExpr (itemCol n) DerivedLabel

noGather : Advice
noGather = MkAdvice [NoGatherItem (MkAdviceTarget g0 Outermost)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

webCase : List VerifyCase
webCase = case verifyCase titles [LitText "S.1" Refl] of
  CaseOk vc => [vc]
  ArgumentsDiffer _ _ => []

webLogin : Login
webLogin =
  mkLogin qti
    (MkLoginDecl (user "web") "f_1" (sha256 (bytesFromUtf8 "web contract")) 2 1 2000 86400000 7368
      [ MkDomainCheck (spell (Derived CheckName (OnUser (user "ItemId") []))) (spell (UserRelation (user "ItemId")))
      , MkDomainCheck (spell (Derived CheckName (OnUser (user "StandardId") []))) (spell (UserRelation (user "StandardId"))) ]
      webCase [user "author"])

webJson : String
webJson =
  printJson (moduleJson webLogin
    [ MkAnyProgram _ testIr CapRead titlesProgram, MkAnyProgram _ testIr CapWrite align
    , MkAnyProgram _ testIr CapPage itemsPage, MkAnyProgram _ testIr CapLoad loadItems ])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
    | Left _ => do putStrLn "FAIL golden/sqlstates.tsv is unreadable (run from compiler/ir/test)"; pure 1
  if golden == sqlstatesTsv
    then pure 0
    else do
      putStrLn "FAIL golden/sqlstates.tsv is not what `sqlstates` prints (regenerate: build/exec/grizzle-ir-test sqlstates > golden/sqlstates.tsv)"
      pure 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Running

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
goldenPath : String
goldenPath = "golden/web.program.json"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
report : List (String, Bool) -> IO Nat
report cs = do
  let failed = filter (not . snd) cs
  traverse_ (\(n, _) => putStrLn ("FAIL " ++ n)) failed
  pure (length failed)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
writeGolden : IO ()
writeGolden = do
  r <- writeFile goldenPath (webJson ++ "\n")
  case r of
    Right () => putStrLn ("wrote " ++ goldenPath)
    Left e => die (show e)

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
finish : Nat -> IO ()
finish Z = putStrLn "grizzle-ir: every check holds"
finish n = die (show n ++ " checks failed")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
runChecks : IO ()
runChecks = do
  pg <- assumePg19
  n1 <- report (nameChecks pg)
  n2 <- report (map (\(n, got, want) => (n ++ ": " ++ got, got == want)) printerGoldens)
  n3 <- report (nfcChecks pg ++ areChecks ++ faultChecks ++ witnessChecks ++ isolationChecks ++ adviceChecks ++ congruenceChecks ++ fixedResultChecks ++ guardChecks ++ patternChecks ++ lockChecks)
  n4 <- checkSqlstatesGolden
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  finish (n1 + n2 + n3 + n4)

main : IO ()
main = do
  args <- getArgs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  if drop 1 args == ["write"] then writeGolden else runChecks
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case drop 1 args of
    ["sqlstates"] => putStr sqlstatesTsv
    ["lockbody"] => putStr lockedBody
    _ => runChecks
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
