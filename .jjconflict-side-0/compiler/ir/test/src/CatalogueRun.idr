||| The one checked catalogue: the e2e fixture checked and read through its slots, edits of it refused at their nodes,
||| and the negative controls, each a `failing` block the type checker must refuse.
module CatalogueRun

import Grizzle.UserName.Literal
import Grizzle.PgAxiom
import Data.List
import Data.Nat
import Data.String
import Decidable.Equality
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Decode
import Grizzle.Json
import Data.Fin
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Catalogue
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Predecessor
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Predecessor
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Predecessor
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Regex.Ir
import Grizzle.Regex.Are
import Grizzle.Nfc
import Grizzle.Check.Schema.KeySize
import Grizzle.Check.Codebook
import Grizzle.Check.Installation
import Grizzle.Desc.History
import Grizzle.Name
import Grizzle.Encoding.Sha256

%default total

--------------------------------------------------------------------------------
-- Negative controls: each must fail to elaborate
--------------------------------------------------------------------------------

-- A declaration needs a bounded slot. An arbitrary checked schema need not have a first relation.
failing "Can't solve constraint between: S"
  forged : (s : CheckedSchema) -> Decl (envOf s) KRelation
  forged s = MkDecl (MkSlot FZ)

-- The slot must belong to the right declaration kind even where both kinds have the same count.
failing "Mismatch between: KConstraint and KRelation"
  otherKind : (s : CheckedSchema) -> Slot (rosterOf (envOf s)) KConstraint -> Decl (envOf s) KRelation
  otherKind s slot = MkDecl slot

-- A catalogue built outside the checker.
failing "MkCheckedSchema"
  forgedSchema : CheckedSchema
  forgedSchema = MkCheckedSchema

-- Control: a pattern fitted under the entry's assumption that PostgreSQL 19.0 runs.
fittedUnderAssumption : (0 pg : Pg19Assumed) -> AreFit
fittedUnderAssumption pg = areFit (axiomHolds pg AxAreCompileLimits) Eps

-- bug B28 (control fittedUnderAssumption): a reliance on PostgreSQL's regex compile limits taken without its axiom
-- (areFit took no witness, so nothing showed which PostgreSQL behaviour a pattern's admission assumed); a Holds is
-- minted only from the entry's Pg19Assumed.
failing "MkHolds"
  fittedUnassumed : AreFit
  fittedUnassumed = areFit MkHolds Eps

-- Control: a probe index judged under the entry's btree limits.
probeUnderAssumption : (0 pg : Pg19Assumed) -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
probeUnderAssumption pg = probeIndexFits (keyLimits pg) [] []
=======
probeUnderAssumption pg = probeIndexFits (keyLimits pg) (MkKeyTypes [] []) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
probeUnderAssumption pg = probeIndexFits (keyLimits pg) (MkKeyTypes [] []) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
probeUnderAssumption pg = probeIndexFits (keyLimits pg) (MkKeyTypes [] []) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B28 (control probeUnderAssumption): a key or probe index sized against PostgreSQL's btree limits without their
-- axioms (KeySize read pgBtreeMaxItemBytes and pgIndexMaxKeys with no witness that PostgreSQL holds them).
failing "MkHolds"
  probeUnassumed : Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  probeUnassumed = probeIndexFits (MkKeyLimits MkHolds MkHolds) [] []
=======
  probeUnassumed = probeIndexFits (MkKeyLimits MkHolds MkHolds) (MkKeyTypes [] []) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  probeUnassumed = probeIndexFits (MkKeyLimits MkHolds MkHolds) (MkKeyTypes [] []) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  probeUnassumed = probeIndexFits (MkKeyLimits MkHolds MkHolds) (MkKeyTypes [] []) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Control: names checked under the entry's NAMEDATALEN axiom.
namesUnderAssumption : (0 pg : Pg19Assumed) -> NamesCheck []
namesUnderAssumption pg = checkNames (axiomHolds pg AxNameDataLen) []

-- bug B28 (control namesUnderAssumption): identifiers held to 63 bytes with no witness that PostgreSQL truncates past
-- NAMEDATALEN - 1 (Name.checkNames read pgMaxIdentifierBytes bare).
failing "MkHolds"
  namesUnassumed : NamesCheck []
  namesUnassumed = checkNames MkHolds []

-- Control: a vector type admitted under the entry's type-limit axiom.
vectorUnderAssumption : (0 pg : Pg19Assumed) -> Outcome (ScalarTy r)
vectorUnderAssumption pg = vectorAt (axiomHolds pg AxTypeLimits) [] 3

-- bug B28 (control vectorUnderAssumption): a declared numeric typmod or vector dimension admitted against PostgreSQL's
-- and pgvector's bounds with no witness that they hold (fixedAt and vectorAt read 1000 and 16000 as bare literals).
failing "MkHolds"
  vectorUnassumed : Outcome (ScalarTy r)
  vectorUnassumed = vectorAt MkHolds [] 3

-- Control: patterns proved NFC under the entry's axiom that is_normalized is UAX #15.
nfcUnderAssumption : (0 pg : Pg19Assumed) -> NfcDecision []
nfcUnderAssumption pg = decideNfc (axiomHolds pg AxIsNormalizedUAX15) []

-- bug B28 (control nfcUnderAssumption): a text's NFC CHECK dropped on a proof that its patterns admit only NFC texts,
-- with no witness that PostgreSQL's is_normalized decides UAX #15 as grizzle's tables do.
failing "MkHolds"
  nfcUnassumed : NfcDecision []
  nfcUnassumed = decideNfc MkHolds []

-- A column of another relation is another type.
failing "Mismatch between: r1 and r2"
  otherColumn : (r1, r2 : Decl (envOf s) KRelation) -> Column s r1 -> Column s r2
  otherColumn r1 r2 c = c

-- A transaction time is a timestamp by construction: a bool one is ill-typed.
failing "Mismatch between: TyTimestamp and TyBool"
  boolTransactionTime : ColumnRole s r TyBool
  boolTransactionTime = AtTransactionTime

-- A slot of one catalogue is no slot of another.
failing "Mismatch between: s1 and s2"
  otherCatalogue : (s1, s2 : CheckedSchema) -> Decl (envOf s1) KRelation -> Decl (envOf s2) KRelation
  otherCatalogue s1 s2 d = d

-- Control: a sum fold's removed member is undone by its inverse, in O(1).
sumRemoval : Maintains MonoidSum RemoveMember
sumRemoval = ByInverse SumIsGroup

-- bug F01 (control sumRemoval): a member removed from a max fold, whose monoid has no inverse: its end cannot be
-- maintained without reading the family again, so no removal of one is maintained.
failing "Mismatch between: MonoidSum and MonoidMax"
  maxRemoval : Maintains MonoidMax RemoveMember
  maxRemoval = ByInverse SumIsGroup

-- bug F01 (control sumRemoval): nor by any group's inverse: max is no group.
failing "Mismatch between: MonoidCount and MonoidMax"
  maxRemovalByCount : Maintains MonoidMax RemoveMember
  maxRemovalByCount = ByInverse CountIsGroup

||| The control of the controls: the same column, relation and catalogue elaborate.
sameColumn : (r : Decl (envOf s) KRelation) -> Column s r -> Column s r
sameColumn _ c = c

--------------------------------------------------------------------------------
-- Cases
--------------------------------------------------------------------------------

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

shownRefusals : NonEmpty Refusal -> String
shownRefusals rs = joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))

pathsOf : NonEmpty Refusal -> List (JsonPath, String)
pathsOf rs = map (\r => case r of
  MkRefusal (InDescription p) _ => (p, refusalCode r)
  MkRefusal _ _ => ([], refusalCode r)) (neToList rs)

checked : (0 pg : Pg19Assumed) -> String -> Either String (s : CheckedSchema ** Admission s)
checked pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => Left ("the description does not decode: " ++ u.message)
  Decoded i => case (checkSchema pg) i of
    Done sa => Right sa
    Refused rs => Left ("refused: " ++ shownRefusals rs)
    Internal m => Left ("internal: " ++ (renderDoc (iceDoc m)))

refusedAt : (0 pg : Pg19Assumed) -> String -> Either String (List (JsonPath, String))
refusedAt pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "the description does not decode"
  Decoded i => case (checkSchema pg) i of
    Done _ => Left "admitted"
    Refused rs => Right (pathsOf rs)
    Internal m => Left ("internal: " ++ (renderDoc (iceDoc m)))

-- Every column of a relation resolves by its own name to itself (resolvesExactly, decided on the real catalogue).
resolvesExactly : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Bool
resolvesExactly s r = all (\c => case column s r (columnName s c) of
                                  Found c' => c' == c
                                  Missing => False) (neToList (columns s r))

roleText : ColumnRole s r t -> String
roleText ByCaller = "caller"
roleText AtTransactionTime = "transactionTime"
roleText (AtTransactionMicros _) = "transactionMicros"
roleText (ClockStamp MicrosInt8) = "stamp int8"
roleText (ClockStamp (MicrosRefined _ _)) = "stamp refined"
roleText (Computed _) = "computed"
roleText (Position _) = "position"
roleText Accumulated = "accumulated"
roleText Maintained = "maintained"
roleText ReadFromPublisher = "from its publisher"

roleOfColumn : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UserName -> String
roleOfColumn s r n = case column s r n of
  Found c => roleText (columnRole s c)
  Missing => "missing"

-- The e2e fixture's one login, site: 10 connections, a 1000 ms deadline.
loginFacts : List (Integer, Integer)
loginFacts = [(10, 1000)]

-- The fixture read through its slots.
fixtureChecks : (s : CheckedSchema) -> Admission s -> List (String, Bool)
fixtureChecks s adm =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  case (lookupName (admissionNames adm) KRelation (MkName "Item" Refl), lookupName (admissionNames adm) KRelation (MkName "Tag" Refl), lookupName (admissionNames adm) KConstraint (MkName "taggedItem" Refl)) of
=======
  case (lookupName (admissionNames adm) KRelation "Item", lookupName (admissionNames adm) KRelation "Tag", lookupName (admissionNames adm) KConstraint "taggedItem") of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  case (lookupName (admissionNames adm) KRelation "Item", lookupName (admissionNames adm) KRelation "Tag", lookupName (admissionNames adm) KConstraint "taggedItem") of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  case (lookupName (admissionNames adm) KRelation "Item", lookupName (admissionNames adm) KRelation "Tag", lookupName (admissionNames adm) KConstraint "taggedItem") of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (Found item, Found tag, Found inc) =>
      [ ("Tag's columns are its heading's, by name", map (columnName s) (neToList (columns s tag)) == ["item", "tag"])
      , ("each column's position is its heading slot", map columnPos (neToList (columns s tag)) == [0, 1])
      , ("every column resolves by its name to itself", andB (resolvesExactly s item) (resolvesExactly s tag))
      , ("Item's keys: its primary key (id) first, by the primary index",
          case keys s item of
            MkNonEmpty k [] => andB (map (columnName s) (neToList (keyColumns k)) == ["id"])
                                    (case keyEnforcer k of { PrimaryIndex => True; _ => False })
            _ => False)
      , ("taggedItem is Tag's native inclusion onto Item's primary key, enforced by its index",
          case constraintRole s inc of
            InclusionOf child (NativeInclusion i) =>
              andB (declName (envOf s) child == declName (envOf s) tag)
                   (andB (case nativeTarget i of { TargetPrimary => True; _ => False })
                         (case nativeEnforcement i of { Immediate OnPrimaryIndex => True; _ => False }))
            _ => False)
      , ("Tag's inclusions out are taggedItem; Item's in are taggedItem",
          andB (length (inclusionsOut s tag) == 1) (length (inclusionsIn s item) == 1))
      , ("the emit map's eight exports each name a slot", length (exports s) == 8)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      , ("a name of another kind is no relation", isMissing (lookupName (admissionNames adm) KRelation (MkName "itemsByTag" Refl)))
=======
      , ("a name of another kind is no relation", isMissing (lookupName (admissionNames adm) KRelation "itemsByTag"))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      , ("a name of another kind is no relation", isMissing (lookupName (admissionNames adm) KRelation "itemsByTag"))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      , ("a name of another kind is no relation", isMissing (lookupName (admissionNames adm) KRelation "itemsByTag"))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      , ("Tag's columns are written by their callers", roleOfColumn s tag "item" == "caller")
      , ("each login holds its declared connections and deadline",
          map (\l => ((loginConnections s l).value, (loginSlaMillis s l).value)) (declarations (envOf s) KLogin) == loginFacts) ]
    _ => [("the fixture's Item, Tag and taggedItem have slots", False)]

-- Item's attributes as the description opens them, and the same with an attribute `at` of the given type and writing
-- put first (`at` sorts before `id`).
itemAttributes : String
itemAttributes = "\"definition\":{\"attributes\":[{\"name\":\"id\""

withAttr : String -> String -> String -> String
withAttr name ty writing =
  "\"definition\":{\"attributes\":[{\"name\":\"" ++ name ++ "\",\"type\":" ++ ty ++ ",\"writing\":{\"kind\":\"" ++ writing ++ "\"}},{\"name\":\"id\""

withAt : String -> String -> String
withAt ty writing =
  "\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":" ++ ty ++ ",\"writing\":{\"kind\":\"" ++ writing ++ "\"}},{\"name\":\"id\""

atAttribute : JsonPath
atAttribute = [AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 0, AtKey "definition", AtKey "attributes", AtIndex 0]

roleOfAt : (0 pg : Pg19Assumed) -> String -> String
roleOfAt pg text = case (checked pg) text of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation (MkName "Item" Refl) of
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation "Item" of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation "Item" of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation "Item" of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found item => roleOfColumn s item "at"
    Missing => "no Item"
  Left e => e

-- taggedItem made a reference from Tag (item, tag) onto Item (id, title), which holds Item's primary key; and Item's
-- title made unbounded, so no UNIQUE on (id, title) can be built.
onSuperkey : String -> String
onSuperkey = replaceFirst "\"from\":{\"relation\":\"Tag\",\"terms\":[{\"attribute\":\"item\",\"kind\":\"attribute\"}]"
                          "\"from\":{\"relation\":\"Tag\",\"terms\":[{\"attribute\":\"item\",\"kind\":\"attribute\"},{\"attribute\":\"tag\",\"kind\":\"attribute\"}]"
           . replaceFirst "\"to\":{\"relation\":\"Item\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}]"
                          "\"to\":{\"relation\":\"Item\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"title\",\"kind\":\"attribute\"}]"

unboundedTitle : String -> String
unboundedTitle = replaceFirst "{\"bytes\":{\"bytes\":200,\"kind\":\"atMost\"},\"kind\":\"text\""
                              "{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\""

taggedTo : JsonPath
taggedTo = [AtKey "schemas", AtIndex 0, AtKey "constraints", AtIndex 0, AtKey "rule", AtKey "to"]

-- How taggedItem is enforced, as the catalogue decided it.
taggedEnforcement : (0 pg : Pg19Assumed) -> String -> String
taggedEnforcement pg text = case (checked pg) text of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Right (s ** adm) => case lookupName (admissionNames adm) KConstraint (MkName "taggedItem" Refl) of
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KConstraint "taggedItem" of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KConstraint "taggedItem" of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KConstraint "taggedItem" of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found inc => case constraintRole s inc of
      InclusionOf _ (NativeInclusion i) =>
        (case nativeTarget i of { TargetHoldsPrimary => "holds primary"; _ => "other target" }) ++ ", " ++
        (case nativeEnforcement i of { Immediate (OnUniqueIndex _) => "on its unique"; Immediate OnPrimaryIndex => "on the primary"; AtCommit => "at commit" })
      _ => "not native"
    Missing => "no taggedItem"
  Left e => e

-- A principal reading an enumeration by name: refused at that read, its refusal never lost to an internal error.
principalReadsEnum : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4:.jjconflict-side-0/compiler/ir/test/src/CatalogueRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ir/test/src/CatalogueRun.idr
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ir/test/src/CatalogueRun.idr
=======
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60:compiler/ir/test/src/CatalogueRun.idr
=======
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
principalReadsEnum = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"Item\",\"Mode\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"draft\"}}},\"name\":\"mode\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}}],\"key\":{\"attributes\":[\"id\",\"mode\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"Drafts\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Child (id, kind) onto Parent (id, kind), kind an enumeration of handles a and b: Child's kind admits both, Parent's
-- only a. With the child side selected to kind = 'a' the pairing holds; without it Child's b has no parent.
childSelectedOntoNarrowParent : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4:.jjconflict-side-0/compiler/ir/test/src/CatalogueRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ir/test/src/CatalogueRun.idr
childSelectedOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"kind\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"a\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"

childWholeOntoNarrowParent : String
childWholeOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
childSelectedOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"kind\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"a\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

childWholeOntoNarrowParent : String
childWholeOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ir/test/src/CatalogueRun.idr
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
childSelectedOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"kind\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"a\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"

childWholeOntoNarrowParent : String
childWholeOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
childSelectedOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"kind\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"a\"}}}]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

childWholeOntoNarrowParent : String
childWholeOntoNarrowParent = "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"childInParent\",\"rule\":{\"from\":{\"relation\":\"Child\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Parent\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"},{\"attribute\":\"kind\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[{\"name\":\"Kind\",\"values\":{\"kind\":\"unordered\",\"values\":[\"a\",\"b\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Child\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"kind\",\"type\":{\"kind\":\"enum\",\"name\":\"Kind\",\"only\":{\"kind\":\"some\",\"values\":[\"a\"]}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"kind\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Parent\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60:compiler/ir/test/src/CatalogueRun.idr
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

admitted : (0 pg : Pg19Assumed) -> String -> Bool
admitted pg text = case (checked pg) text of
  Right _ => True
  Left _ => False

-- The e2e fixture with one psql login and one watch, each as given.
withPsql : String -> String -> String
withPsql principal = replaceFirst "\"psqlLogins\":[],\"publications\":[]" ("\"psqlLogins\":[{\"connections\":2,\"name\":\"ops\",\"principals\":[\"" ++ principal ++ "\"]}],\"publications\":[]")

-- The e2e fixture with an enumeration Mode of two handles, so its codebook holds codes.
withMode : String -> String
withMode = replaceFirst "\"enumerations\":[]" "\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\"]}}]"

-- The checked installation's codebook, from a history.
codebookFrom : (0 pg : Pg19Assumed) -> History Codebook -> String -> Lookup Codebook
codebookFrom pg h text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Missing
  Decoded i => case (checkInstallation pg) h authorsOnly i of
    Done c => Found (installationCodebook c)
    _ => Missing

-- The installation's codebook is its history's codes carried to this version: fresh, nextCodebook over no codes;
-- installed, nextCodebook over the history's own codebook, which it holds unchanged when the enumerations are.
codebookCarried : (0 pg : Pg19Assumed) -> String -> Bool
codebookCarried pg text = case ((codebookFrom pg) Fresh text, (checked pg) text) of
  (Found fresh, Right (s ** _)) => case (nextCodebook emptyCodebook s, nextCodebook fresh s, (codebookFrom pg) (Installed fresh) text) of
    (Done first, Done again, Found installed) =>
      andB (not (null (codebookEnums fresh))) (andB (fresh == first) (andB (installed == again) (installed == fresh)))
    _ => False
  _ => False

withWatch : String -> String -> String -> String
withWatch query millis = replaceFirst "\"watches\":[]" ("\"watches\":[{\"freshnessMillis\":" ++ millis ++ ",\"name\":\"fresh\",\"query\":\"" ++ query ++ "\"}]")

-- The e2e fixture publishing `relation`'s `attributes` (a set, written sorted) to `installation`'s `reader`.
withPublication : String -> String -> String -> String -> String
withPublication relation attributes installation =
  replaceFirst "\"publications\":[]"
    ("\"publications\":[{\"attributes\":[" ++ attributes ++ "],\"name\":\"items\",\"recipients\":[{\"installation\":\""
      ++ installation ++ "\",\"principal\":\"reader\"}],\"relation\":\"" ++ relation ++ "\"}]")

-- The one publication's relation, projected columns, keys and recipients, as the catalogue holds them.
publicationOfText : (0 pg : Pg19Assumed) -> String -> String
publicationOfText pg text = case (checked pg) text of
  Right (s ** _) => case declarations (envOf s) KPublication of
    [p] => (declName (envOf s) (publicationRelation s p)).name
           ++ " " ++ joinBy "," (map (userNameText . columnName s) (neToList (publicationColumns s p)))
           ++ " " ++ joinBy ";" (map (\k => joinBy "," (map (userNameText . columnName s) (neToList k))) (neToList (publicationKeys s p)))
           ++ " " ++ joinBy "," (map (\(r, u) => userNameText r ++ "." ++ userNameText u) (neToList (publicationRecipients s p)))
    _ => "not one publication"
  Left e => e

-- The e2e fixture importing `Zone` (id int4, keyed by `key`) from `installation`'s publication Qti.items.
withImport : String -> String -> String -> String
withImport installation key =
  replaceFirst "\"name\":\"Tag\"}],\"snapshots\":[],\"sums\":"
    ("\"name\":\"Tag\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"" ++ key ++ "\"],\"kind\":\"imported\","
      ++ "\"source\":{\"definition\":{\"digest\":\"62bf8397d69e5277b89dc54e976d0819aca1ee7695197733088bc1b651e1c26b\",\"kind\":\"pinnedDigest\"},\"installation\":\"" ++ installation ++ "\",\"publication\":\"items\",\"publicationSchema\":\"Qti\"}},"
      ++ "\"name\":\"Zone\"}],\"snapshots\":[],\"sums\":")

-- The imported relation's source and its column's role, as the catalogue holds them.
importOfText : (0 pg : Pg19Assumed) -> String -> String
importOfText pg text = case (checked pg) text of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation (MkName "Zone" Refl) of
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation "Zone" of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation "Zone" of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Right (s ** adm) => case lookupName (admissionNames adm) KRelation "Zone" of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found r => case definition s r of
      ImportedFrom src => userNameText src.installation ++ " " ++ src.publication.schema.schemaText ++ "." ++ src.publication.name
                          ++ " " ++ joinBy "," (map (\c => userNameText (columnName s c) ++ " " ++ roleText (columnRole s c)) (neToList (columns s r)))
      _ => "not imported"
    Missing => "no Zone"
  Left e => e

-- The one publication's digest, or the refusal.
digestOfText : (0 pg : Pg19Assumed) -> String -> String
digestOfText pg text = case (checked pg) text of
  Right (s ** _) => case declarations (envOf s) KPublication of
    [p] => digestHex (publicationDefinition s p)
    _ => "not one publication"
  Left e => e

-- The psql login's principals and the watch's query and freshness, as the catalogue holds them.
psqlAndWatch : (0 pg : Pg19Assumed) -> String -> String
psqlAndWatch pg text = case (checked pg) text of
  Right (s ** _) => case (declarations (envOf s) KPsqlLogin, declarations (envOf s) KWatch) of
    ([l], [w]) => joinBy "," (map (\d => (declName (envOf s) d).name) (neToList (psqlLoginPrincipals s l))) ++ " " ++ (declName (envOf s) (watchQuery s w)).name
                  ++ " " ++ show (fst (watchFreshnessMillis s w))
    _ => "not one psql login and one watch"
  Left e => e

webAt : String -> Nat -> JsonPath
webAt member j = [AtKey "schemas", AtIndex 0, AtKey member, AtIndex j]

-- The e2e fixture with Item mutable under a lock group Items keyed by id, whose first insert is `first` (writeOnce or any).
withItemsGroup : String -> String -> String
withItemsGroup first =
  replaceFirst "\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}" "\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"Items\"}"
  . replaceFirst "\"lockGroups\":[]" ("\"lockGroups\":[{\"firstInsert\":\"" ++ first ++ "\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"Items\",\"retention\":{\"kind\":\"kept\"}}]")

-- The e2e fixture with a refinement named Item, as its relation Item is: both would print the type "Web"."Item".
withRefinementItem : String -> String
withRefinementItem = replaceFirst "\"name\":\"ItemId\"}]" "\"name\":\"ItemId\"},{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"none\"},\"name\":\"Item\"}]"

-- The e2e fixture with a second refinement Other, an int8, typing no key column.
withRefinementOther : String -> String
withRefinementOther = replaceFirst "\"name\":\"ItemId\"}]" "\"name\":\"ItemId\"},{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"none\"},\"name\":\"Other\"}]"

-- The e2e fixture with an enumeration named Tag, as its relation Tag is.
withEnumerationTag : String -> String
withEnumerationTag = replaceFirst "\"enumerations\":[]" "\"enumerations\":[{\"name\":\"Tag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"a\",\"b\"]}}]"

-- The e2e fixture with a relation Step (item, n), its natural n written `n` (position or caller), before Tag.
withStep : String -> String -> String
withStep writing = replaceFirst ",{\"definition\":{\"attributes\":[{\"name\":\"item\""
  (",{\"definition\":{\"attributes\":[{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\""
   ++ writing ++ "\"}}],\"key\":[\"item\",\"n\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Step\"},{\"definition\":{\"attributes\":[{\"name\":\"item\"")

-- The fixture's constraints with a dense sequence over Step.n written as its position, named `name`, first.
withDense : String -> String -> String
withDense name = replaceFirst "\"constraints\":["
  ("\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"" ++ name
   ++ "\",\"rule\":{\"attribute\":\"n\",\"kind\":\"denseSequence\",\"relation\":\"Step\",\"writing\":{\"kind\":\"position\",\"order\":{\"kind\":\"unordered\"}}}},")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 8feb11c3432ea1c8162209581eb9c7547e25c443:.jjconflict-side-0/compiler/ir/test/src/CatalogueRun.idr
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The fixture's constraints with a dense sequence over Step.n its caller writes, named `name`, first.
withCallerDense : String -> String -> String
withCallerDense name = replaceFirst "\"constraints\":["
  ("\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"" ++ name
   ++ "\",\"rule\":{\"attribute\":\"n\",\"kind\":\"denseSequence\",\"relation\":\"Step\",\"writing\":{\"kind\":\"caller\"}}},")

-- The fixture with a refinement No over natural, typing Step's n.
nAsRefinement : String -> String
nAsRefinement = replaceFirst "{\"name\":\"n\",\"type\":{\"kind\":\"natural\"}" "{\"name\":\"n\",\"type\":{\"kind\":\"refinement\",\"name\":\"No\"}"
  . replaceFirst "\"name\":\"ItemId\"}]" "\"name\":\"ItemId\"},{\"base\":{\"kind\":\"natural\"},\"check\":{\"kind\":\"none\"},\"name\":\"No\"}]"

-- Step keyed by n alone (withStep keys it by item then n).
keyedByN : String -> String
keyedByN = replaceFirst "\"key\":[\"item\",\"n\"]" "\"key\":[\"n\"]"

-- How the constraint `name` is checked: a dense sequence its caller writes is the set-wise inclusion of its relation
-- into itself, each number's predecessor sought by the relation's own key (no native FOREIGN KEY can state `n - 1`).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
denseCheckOf : (0 pg : Pg19Assumed) -> Name -> String -> String
=======
denseCheckOf : (0 pg : Pg19Assumed) -> String -> String -> String
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
denseCheckOf : (0 pg : Pg19Assumed) -> String -> String -> String
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
denseCheckOf : (0 pg : Pg19Assumed) -> String -> String -> String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
denseCheckOf pg name text = case (checked pg) text of
  Right (s ** adm) => case lookupName (admissionNames adm) KConstraint name of
    Found k => case constraintRole s k of
      InclusionOf _ (SetWise sw) =>
        sw.child.name ++ " into " ++ sw.parent.name ++ " "
          ++ joinBy "," (map (\p => p.childAttribute ++ readWord p.childRead ++ "=" ++ p.parentAttribute ++ readWord p.parentRead) (neToList sw.columns))
          ++ (case sw.probes of { ProbeArrivals d => " arrivals by " ++ show (map (\b => the Nat (cast b)) (neToList d.leading)); _ => " other probes" })
      DenseSequenceOf _ _ => "owned position"
      _ => "another role"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    Missing => "no " ++ name.text
=======
    Missing => "no " ++ name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    Missing => "no " ++ name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Missing => "no " ++ name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Left e => e
  where
    readWord : SideRead -> String
    readWord AsValue = ""
    readWord AsPredecessor = "-1"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> b4aef9bfd302022de33e977a7b46a446b5aefd9f:compiler/ir/test/src/CatalogueRun.idr
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The e2e fixture with an insert-only Outline (at, its count children written as `children` gives, item, parent, start;
-- keyed by `key`), a tree of each item's rows: the first relation, the relations being a set in their bytes' order.
withOutline : String -> String -> String -> String
withOutline children key = replaceFirst "\"relations\":["
  ("\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"children\",\"type\":{\"kind\":\"natural\"},\"writing\":"
   ++ children ++ "},{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"},\"writing\":{\"kind\":\"caller\"}},"
   ++ "{\"name\":\"parent\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":"
   ++ key ++ ",\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Outline\"},")

-- The fixture's constraints with a hierarchy over Outline (its member terms parent then at, its slots Outline's children,
-- its root item), written as `writing` states, named `name`, first.
withHierarchy : String -> String -> String -> String
withHierarchy name writing = replaceFirst "\"constraints\":["
  ("\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"" ++ name
   ++ "\",\"rule\":{\"kind\":\"hierarchy\",\"member\":{\"relation\":\"Outline\",\"terms\":[{\"attribute\":\"parent\",\"kind\":\"attribute\"},{\"attribute\":\"at\",\"kind\":\"attribute\"}],\"where\":[]},"
   ++ "\"root\":[\"item\"],\"slots\":{\"count\":\"children\",\"owner\":\"Outline\"},\"writing\":" ++ writing ++ "}},")

-- How the hierarchy `name` is checked: its relation's slots' key (heading positions), then each set-wise law's pairs
-- (child=parent, a predecessor read -1) and its probes' leading positions.
hierarchyCheckOf : (0 pg : Pg19Assumed) -> String -> String -> String
hierarchyCheckOf pg name text = case (checked pg) text of
  Right (s ** adm) => case lookupName (admissionNames adm) KConstraint name of
    Found k => case constraintRole s k of
      HierarchyOf q =>
        "slots " ++ show (map columnPos (neToList q.slots)) ++ "; " ++ law q.parentLaw ++ "; " ++ law q.gapless
      _ => "another role"
    Missing => "no " ++ name
  Left e => e
  where
    readWord : SideRead -> String
    readWord AsValue = ""
    readWord AsPredecessor = "-1"
    law : SetWiseInclusion -> String
    law sw = joinBy "," (map (\p => p.childAttribute ++ readWord p.childRead ++ "=" ++ p.parentAttribute ++ readWord p.parentRead) (neToList sw.columns))
      ++ (case sw.probes of { ProbeArrivals d => " arrivals by " ++ show (map (\b => the Nat (cast b)) (neToList d.leading)); _ => " other probes" })

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Step's attribute n's writing node, Step being the fixture's second relation.
stepWriting : JsonPath
stepWriting = webAt "relations" 1 ++ [AtKey "definition", AtKey "attributes", AtIndex 1, AtKey "writing"]

-- An accumulated writing from `start`, an integer.
accumulated : String -> String
accumulated start = "{\"kind\":\"accumulated\",\"start\":{\"integer\":\"" ++ start ++ "\",\"kind\":\"integer\"}}"

-- The e2e fixture with a member Line (item, at, its weight w and its running before and after, accumulated from
-- `start`; its at written `atW`) and an owner Bag (item; its count n from 0 and its total from `start`), in the
-- relations' canonical order: Line, Item, Bag, Tag.
withFamily : (start : String) -> (atW : String) -> String -> String
withFamily start atW = replaceFirst ",{\"definition\":{\"attributes\":[{\"name\":\"item\""
    (",{\"definition\":{\"attributes\":[{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"},\"writing\":{\"kind\":\"caller\"}}"
     ++ ",{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":" ++ accumulated "0"
     ++ "},{\"name\":\"total\",\"type\":{\"kind\":\"int4\"},\"writing\":" ++ accumulated start
     ++ "}],\"key\":[\"item\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Bag\"}"
     ++ ",{\"definition\":{\"attributes\":[{\"name\":\"item\"")
  . replaceFirst "\"relations\":[{"
    ("\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"after\",\"type\":{\"kind\":\"int4\"},\"writing\":" ++ accumulated start
     ++ "},{\"name\":\"at\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"" ++ atW ++ "\"}}"
     ++ ",{\"name\":\"before\",\"type\":{\"kind\":\"int4\"},\"writing\":" ++ accumulated start
     ++ "},{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"},\"writing\":{\"kind\":\"caller\"}}"
     ++ ",{\"name\":\"w\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"item\",\"at\"],\"kind\":\"base\""
     ++ ",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Line\"},{")

-- A side over `relation` naming `attributes`.
sideOf : String -> List String -> String
sideOf relation attributes =
  "{\"relation\":\"" ++ relation ++ "\",\"terms\":[" ++ joinBy "," (map (\a => "{\"attribute\":\"" ++ a ++ "\",\"kind\":\"attribute\"}") attributes)
  ++ "],\"where\":[]}"

-- The fixture's constraints with the fold lineSum by `monoid` stepping over `step` into Bag's `end`, and the sequence
-- lines (Line's item then at, owned by Bag counting in n), first.
withFold : (monoid : String) -> (step : List String) -> (end : String) -> String -> String
withFold monoid step end = replaceFirst "\"constraints\":["
  ("\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"lineSum\",\"rule\":{\"end\":" ++ sideOf "Bag" ["item", end]
   ++ ",\"family\":\"lines\",\"kind\":\"fold\",\"monoid\":\"" ++ monoid ++ "\",\"step\":" ++ sideOf "Line" ("item" :: step) ++ "}}"
   ++ ",{\"disclosure\":\"hidden\",\"name\":\"lines\",\"rule\":{\"kind\":\"sequence\",\"member\":" ++ sideOf "Line" ["item", "at"]
   ++ ",\"slots\":{\"count\":\"n\",\"owner\":\"Bag\"},\"writing\":{\"kind\":\"position\",\"order\":{\"kind\":\"unordered\"}}}},")

-- A family's ordering, as text: its position, or `-` for a counted family.
orderingText : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> FamilyOrdering s r -> String
orderingText s (PositionedAt c) = userNameText (columnName s c)
orderingText _ Unpositioned = "-"

-- A fold's step, as text.
stepText : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> FoldStep s r m -> String
stepText _ StepOneEach = "one"
stepText s (StepOf _ c) = userNameText (columnName s c)

-- The fold lineSum's and the sequence lines' checked roles, as text.
familyOfText : (0 pg : Pg19Assumed) -> String -> String
familyOfText pg text = case (checked pg) text of
  Left e => e
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Right (s ** adm) => case (lookupName (admissionNames adm) KConstraint (MkName "lines" Refl), lookupName (admissionNames adm) KConstraint (MkName "lineSum" Refl)) of
=======
  Right (s ** adm) => case (lookupName (admissionNames adm) KConstraint "lines", lookupName (admissionNames adm) KConstraint "lineSum") of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Right (s ** adm) => case (lookupName (admissionNames adm) KConstraint "lines", lookupName (admissionNames adm) KConstraint "lineSum") of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Right (s ** adm) => case (lookupName (admissionNames adm) KConstraint "lines", lookupName (admissionNames adm) KConstraint "lineSum") of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (Found l, Found f) => case (constraintRole s l, constraintRole s f) of
      (SequenceOf q, FoldOf fd) =>
        joinBy " " [ (declName (envOf s) q.member).name, (declName (envOf s) q.owner).name, orderingText s q.ordering, userNameText (columnName s q.count)
                   , (declName (envOf s) fd.family).name, (monoidWords.text fd.monoid), show (identity fd.admits)
                   , stepText s fd.step
                   , case fd.pair of { NoRunning => "-"; Running b a => userNameText (columnName s b) ++ "," ++ userNameText (columnName s a) }
                   , userNameText (columnName s fd.end)
                   , show (length (checkedFolds s)), show (length (checkedSequences s))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                   , case lookupName (admissionNames adm) KRelation (MkName "Line" Refl) of
=======
                   , case lookupName (admissionNames adm) KRelation "Line" of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                   , case lookupName (admissionNames adm) KRelation "Line" of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                   , case lookupName (admissionNames adm) KRelation "Line" of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                       Found r => show (length (inclusionsOut s r))
                       Missing => "?" ]
      _ => "not a sequence and a fold"
    _ => "no lines or lineSum"

-- The fold lineSum's rule node, the first constraint.
foldRule : JsonPath
foldRule = webAt "constraints" 0 ++ [AtKey "rule"]

-- Every occurrence replaced.
replaceAll : String -> String -> String -> String
replaceAll old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ go (assert_smaller cs (drop (length pre) cs)) else c :: go rest

-- The family's int4 accumulators made naturals (a count's plane).
asNaturals : String -> String
asNaturals = replaceAll "\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"accumulated\"" "\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"accumulated\""

-- Refused, every refusal at `p` with `code`.
refusedOnlyAt : (0 pg : Pg19Assumed) -> String -> JsonPath -> String -> Bool
refusedOnlyAt pg text p code = case (refusedAt pg) text of
  Right rs@(_ :: _) => all (\(q, c) => andB (q == p) (c == code)) rs
  _ => False

-- Refused, one refusal at `p` with `code`.
refusesAt : (0 pg : Pg19Assumed) -> String -> JsonPath -> String -> Bool
refusesAt pg text p code = case (refusedAt pg) text of
  Right rs => any (\(q, c) => andB (q == p) (c == code)) rs
  _ => False

refusedOnce : (0 pg : Pg19Assumed) -> String -> JsonPath -> String -> Bool
refusedOnce pg text p code = case (refusedAt pg) text of
  Right [(q, c)] => andB (q == p) (c == code)
  _ => False

-- Refused, every refusal at `p`.
allRefusedAt : (0 pg : Pg19Assumed) -> String -> JsonPath -> Bool
allRefusedAt pg text p = case (refusedAt pg) text of
  Right qs@(_ :: _) => all (\(q, _) => q == p) qs
  _ => False

-- Some refusal of `code` at `p`, among others.
refusedWith : (0 pg : Pg19Assumed) -> String -> JsonPath -> String -> Bool
refusedWith pg text p code = case (refusedAt pg) text of
  Right rs => any (\(q, c) => andB (q == p) (c == code)) rs
  _ => False

-- Some refusal of `code` at a path under `p`.
refusedUnder : (0 pg : Pg19Assumed) -> String -> JsonPath -> String -> Bool
refusedUnder pg text p code = case (refusedAt pg) text of
  Right rs => any (\(q, c) => andB (take (length p) q == p) (c == code)) rs
  _ => False

-- The e2e fixture with a lock group Items keyed by an ItemId `item`, its retention as given (erasure, N-KEYS).
withItems : String -> String -> String -> String
withItems firstInsert retention = replaceFirst "\"lockGroups\":[]"
  ("\"lockGroups\":[{\"firstInsert\":\"" ++ firstInsert ++ "\",\"key\":[{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"ItemId\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"Items\",\"retention\":" ++ retention ++ "}]")

erasableBy : String -> String
erasableBy identity = "{\"by\":\"visitor\",\"identity\":\"" ++ identity ++ "\",\"kind\":\"erasable\"}"

-- Item's id and Tag's item, each an ItemId.
itemIdAt : JsonPath
itemIdAt = webAt "relations" 0 ++ [AtKey "definition", AtKey "attributes", AtIndex 0]

tagItemAt : JsonPath
tagItemAt = webAt "relations" 1 ++ [AtKey "definition", AtKey "attributes", AtIndex 0]

covering
main : IO ()
main = do
  pg <- assumePg19
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  Right learning <- readFile "../../lower/test/fixtures/erase.desc"
    | Left e => do putStrLn ("FAIL the erase fixture is unreadable: " ++ show e); exitFailure
  -- the erase fixture with Note gaining `copy`, a text computed as its learner cast to the LearnerId's base: the
  -- identity widened, so its value would outlive its learner's erase (Note sorts first among its relations)
  Right widened <- readFile "erasure/learner-widened.desc"
    | Left e => do putStrLn ("FAIL the widened erase fixture is unreadable: " ++ show e); exitFailure
  -- Outer reads Middle reads Inner, each head inferred, and Inner's head refused (`not` of a text): each heading is
  -- inferred at its own relation's node, so the refusal stands at Inner's term, never under a source reading it (qti-pie's
  -- ClockReach: a path under `source.body`, which no producer makes, was an internal error)
  Right nested <- readFile "derived/nested-inferred.desc"
    | Left e => do putStrLn ("FAIL the nested inferred fixture is unreadable: " ++ show e); exitFailure
  let fixture = case (checked pg) text of
        Right (s ** adm) => fixtureChecks s adm
        Left e => [("the e2e fixture is admitted (" ++ e ++ ")", False)]
      edits =
        [ ("a refusal in a derived relation's inferred head that other inferred heads read stands at its own term, wherever it is read",
            allRefusedAt pg (trim nested) (webAt "relations" 3 ++ [AtKey "definition", AtKey "body", AtKey "arms", AtIndex 0, AtKey "projection", AtIndex 0, AtKey "head", AtKey "value", AtKey "arg"]))
        , ("a bool written as the transaction time is refused GZ0216 at its attribute",
            (refusedOnce pg) (replaceFirst itemAttributes (withAt "{\"kind\":\"bool\"}" "transactionTime") text) atAttribute "GZ0216")
        , ("a timestamp written as the transaction time is its transaction time",
            (roleOfAt pg) (replaceFirst itemAttributes (withAt "{\"kind\":\"timestamp\"}" "transactionTime") text) == "transactionTime")
        , ("an int8 written as a stamp is a stamp of microseconds",
            (roleOfAt pg) (replaceFirst itemAttributes (withAt "{\"kind\":\"int8\"}" "stamp") text) == "stamp int8")
        , ("a text written as a stamp is refused GZ0217 at its attribute",
            (refusedOnce pg) (replaceFirst itemAttributes (withAt "{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}" "stamp") text) atAttribute "GZ0217")
        , ("an attribute named ctid, a PostgreSQL system column, is refused GZ0107 at its attribute",
            (refusedOnce pg) (replaceFirst itemAttributes (withAttr "ctid" "{\"kind\":\"int8\"}" "caller") text) atAttribute "GZ0107")
        , ("a mutable relation under a write-once lock group is refused GZ0405 at its writeMode's group",
            (refusedOnce pg) (withItemsGroup "writeOnce" text) (webAt "relations" 0 ++ [AtKey "definition", AtKey "writeMode", AtKey "lockGroup"]) "GZ0405")
        , ("control: the same relation under a lock group whose first insert is any is admitted",
            (admitted pg) (withItemsGroup "any" text))
        , ("an attribute named ctids, no system column, is admitted",
            (refusedAt pg) (replaceFirst itemAttributes (withAttr "ctids" "{\"kind\":\"int8\"}" "caller") text) == Left "admitted")
        , ("a reference onto a superkey whose UNIQUE fits lands on that UNIQUE",
            (taggedEnforcement pg) (onSuperkey text) == "holds primary, on its unique")
        , ("a reference onto a superkey whose UNIQUE cannot be built, with no index to probe, is refused GZ0401 at its target",
            (refusedOnce pg) (unboundedTitle (onSuperkey text)) taggedTo "GZ0401")
        , ("a principal reading an enumeration is refused at that read, never an internal error",
            (refusedOnce pg) principalReadsEnum [AtKey "schemas", AtIndex 0, AtKey "principals", AtIndex 0, AtKey "reads", AtIndex 1] "GZ0105")
        , ("a child side selected to one handle pairs it with a parent subset holding that handle",
            (admitted pg) childSelectedOntoNarrowParent)
        , ("a whole child side wider than its parent's subset is refused GZ0402 at the rule",
            (refusedOnce pg) childWholeOntoNarrowParent [AtKey "schemas", AtIndex 0, AtKey "constraints", AtIndex 0, AtKey "rule"] "GZ0402")
        , ("a psql login holds its principals and a watch its query and freshness, by their slots",
            (psqlAndWatch pg) (withWatch "itemsByTag" "250" (withPsql "visitor" text)) == "visitor itemsByTag 250")
        , ("a psql login naming no principal is refused at that principal",
            (refusedOnce pg) (withPsql "nobody" text) (webAt "psqlLogins" 0 ++ [AtKey "principals", AtIndex 0]) "GZ0105")
        , ("a watch naming no query is refused at its query",
            (refusedOnce pg) (withWatch "nothing" "250" text) (webAt "watches" 0 ++ [AtKey "query"]) "GZ0105")
        , ("the checked installation's codebook is its history's codes carried, fresh or installed",
            (codebookCarried pg) (withMode text))
        , ("a refinement named as a relation of its layer is refused GZ0120 at the refinement (one PostgreSQL type name)",
            (refusedOnce pg) (withRefinementItem text) (webAt "refinements" 1) "GZ0120")
        , ("an enumeration named as a relation of its layer is refused GZ0120 at the enumeration",
            (refusedOnce pg) (withEnumerationTag text) (webAt "enumerations" 0) "GZ0120")
        , ("a position attribute no constraint owns is refused GZ0236 at its writing",
            (refusedOnce pg) (withStep "position" text) stepWriting "GZ0236")
        , ("a position attribute two dense sequences own is refused GZ0236 at its writing",
            (refusedOnce pg) (withDense "denseN" (withDense "denseN2" (withStep "position" text))) stepWriting "GZ0236")
        , ("a dense sequence written as a position over a caller-written attribute is refused GZ0236 at its writing",
            (refusedOnce pg) (withDense "denseN" (withStep "caller" text)) (webAt "constraints" 0 ++ [AtKey "rule", AtKey "writing"]) "GZ0236")
        , ("a sequence with drawn slots and a sum fold with a running pair over it hold their typed columns",
            (familyOfText pg) (withFold "sum" ["w", "before", "after"] "total" (withFamily "0" "position" text))
              == "Line Bag at n lines sum 0 w before,after total 1 1 1")
        , ("a count fold steps one per member, its accumulators naturals",
            (familyOfText pg) (withFold "count" ["before", "after"] "total" (asNaturals (withFamily "0" "position" text)))
              == "Line Bag at n lines count 0 one before,after total 1 1 1")
        , ("a max fold over an int4 starts at the least int4",
            (familyOfText pg) (withFold "max" ["w", "before", "after"] "total" (withFamily "-2147483648" "position" text))
              == "Line Bag at n lines max -2147483648 w before,after total 1 1 1")
        , ("a max fold over an int4 starting at 0 is refused GZ0252 at the fold, at each accumulator",
            (refusedOnlyAt pg) (withFold "max" ["w", "before", "after"] "total" (withFamily "0" "position" text)) foldRule "GZ0252")
        , ("a sum fold starting at 1 is refused GZ0252 at the fold",
            (refusedOnlyAt pg) (withFold "sum" ["w", "before", "after"] "total" (withFamily "1" "position" text)) foldRule "GZ0252")
        , ("a count fold naming a step value is refused GZ0252 at the fold",
            (refusedOnce pg) (withFold "count" ["w", "before", "after"] "total" (withFamily "0" "position" text)) foldRule "GZ0252")
        , ("a fold whose step does not lead with the family's group is refused GZ0252 at the fold",
            (refusedOnce pg) (replaceFirst "\"step\":{\"relation\":\"Line\",\"terms\":[{\"attribute\":\"item\"" "\"step\":{\"relation\":\"Line\",\"terms\":[{\"attribute\":\"at\""
                                (withFold "sum" ["w", "before", "after"] "total" (withFamily "0" "position" text))) foldRule "GZ0252")
        , ("a fold whose family is no sequence is refused GZ0252 at its family",
            (refusedOnce pg) (replaceFirst "\"family\":\"lines\"" "\"family\":\"taggedItem\"" (withFold "sum" ["w", "before", "after"] "total" (withFamily "0" "position" text)))
                        (foldRule ++ [AtKey "family"]) "GZ0252")
        , ("accumulated attributes no fold names are refused GZ0251, each at its writing",
            (refusedAt pg) (withFold "sum" ["w"] "total" (withFamily "0" "position" text))
              == Right [ (webAt "relations" 0 ++ [AtKey "definition", AtKey "attributes", AtIndex 0, AtKey "writing"], "GZ0251")
                       , (webAt "relations" 0 ++ [AtKey "definition", AtKey "attributes", AtIndex 2, AtKey "writing"], "GZ0251") ])
        , ("an accumulator a sequence and a fold both name is refused GZ0251 at its writing",
            (refusesAt pg) (withFold "count" ["before", "after"] "n" (asNaturals (withFamily "0" "position" text)))
                        (webAt "relations" 2 ++ [AtKey "definition", AtKey "attributes", AtIndex 1, AtKey "writing"]) "GZ0251")
        , ("a sequence whose caller writes its positions holds them as its caller's",
            (familyOfText pg) (replaceFirst "\"writing\":{\"kind\":\"position\",\"order\":{\"kind\":\"unordered\"}}}}," "\"writing\":{\"kind\":\"caller\"}}},"
                                (withFold "sum" ["w", "before", "after"] "total" (withFamily "0" "caller" text)))
              == "Line Bag at n lines sum 0 w before,after total 1 1 1")
        , ("a sequence drawing its positions over a caller-written position is refused GZ0252 at its rule, its fold at its family",
            (refusedAt pg) (withFold "sum" ["w", "before", "after"] "total" (withFamily "0" "caller" text))
              == Right [(webAt "constraints" 0 ++ [AtKey "rule", AtKey "family"], "GZ0252"), (webAt "constraints" 1 ++ [AtKey "rule"], "GZ0252")])
        , ("control: a position attribute one dense sequence owns is admitted",
            (admitted pg) (withDense "denseN" (withStep "position" text)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 8feb11c3432ea1c8162209581eb9c7547e25c443:.jjconflict-side-0/compiler/ir/test/src/CatalogueRun.idr
=======
        , ("a dense sequence its caller writes, its attribute the key alone, is its relation's set-wise inclusion into itself by each number's predecessor, sought by the key",
            (denseCheckOf pg (MkName "denseN" Refl)) (withCallerDense "denseN" (keyedByN (withStep "caller" text))) == "Step into Step n-1=n arrivals by [1]")
        , ("a dense sequence its caller writes over a refinement over natural, keyed alone, is the same inclusion, compared at the refinement's base",
            (denseCheckOf pg (MkName "denseN" Refl)) (nAsRefinement (withCallerDense "denseN" (keyedByN (withStep "caller" text)))) == "Step into Step n-1=n arrivals by [1]")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("a dense sequence its caller writes, its attribute the key alone, is its relation's set-wise inclusion into itself by each number's predecessor, sought by the key",
            (denseCheckOf pg "denseN") (withCallerDense "denseN" (keyedByN (withStep "caller" text))) == "Step into Step n-1=n arrivals by [1]")
        , ("a dense sequence its caller writes over a refinement over natural, keyed alone, is the same inclusion, compared at the refinement's base",
            (denseCheckOf pg "denseN") (nAsRefinement (withCallerDense "denseN" (keyedByN (withStep "caller" text)))) == "Step into Step n-1=n arrivals by [1]")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("a dense sequence its caller writes over an attribute no key holds alone is refused GZ0252 at its attribute",
            (refusedOnce pg) (withCallerDense "denseN" (withStep "caller" text)) (webAt "constraints" 0 ++ [AtKey "rule", AtKey "attribute"]) "GZ0252")
        , ("a dense sequence its caller writes over an int8 is refused GZ0252 at its attribute",
            (refusedOnce pg) (replaceFirst "{\"name\":\"n\",\"type\":{\"kind\":\"natural\"}" "{\"name\":\"n\",\"type\":{\"kind\":\"int8\"}"
                                (withCallerDense "denseN" (keyedByN (withStep "caller" text))))
                        (webAt "constraints" 0 ++ [AtKey "rule", AtKey "attribute"]) "GZ0252")
        , ("a dense sequence its caller writes over a position attribute is refused GZ0252 at its attribute",
            (refusedWith pg) (withCallerDense "denseN" (keyedByN (withStep "position" text))) (webAt "constraints" 0 ++ [AtKey "rule", AtKey "attribute"]) "GZ0252")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> b4aef9bfd302022de33e977a7b46a446b5aefd9f:compiler/ir/test/src/CatalogueRun.idr
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("a hierarchy its caller positions, its count accumulated from 0, is its slots' key over its members, its parent law sought by the relation's key and its gapless law by the slots' key",
            (hierarchyCheckOf pg "aTree") (withHierarchy "aTree" "{\"kind\":\"caller\"}" (withOutline (accumulated "0") "[\"item\",\"start\"]" text))
              == "slots [2, 3, 0]; item=item,parent=start arrivals by [2, 4]; item=item,parent=parent,at-1=at arrivals by [0, 2, 3]")
        , ("a hierarchy whose count its caller writes is refused GZ0252 at its slots",
            (refusedWith pg) (withHierarchy "aTree" "{\"kind\":\"caller\"}" (withOutline "{\"kind\":\"caller\"}" "[\"item\",\"start\"]" text))
                             (webAt "constraints" 0 ++ [AtKey "rule", AtKey "slots"]) "GZ0252")
        , ("a hierarchy whose relation is keyed by more than its root and its start is refused GZ0252 at its root",
            (refusedOnce pg) (withHierarchy "aTree" "{\"kind\":\"caller\"}" (withOutline (accumulated "0") "[\"item\",\"start\",\"at\"]" text))
                             (webAt "constraints" 0 ++ [AtKey "rule", AtKey "root"]) "GZ0252")
        , ("a hierarchy owning its positions is refused GZ0090 at its writing",
            (refusedOnce pg) (withHierarchy "aTree" "{\"kind\":\"position\",\"order\":{\"kind\":\"unordered\"}}" (withOutline (accumulated "0") "[\"item\",\"start\"]" text))
                             (webAt "constraints" 0 ++ [AtKey "rule", AtKey "writing"]) "GZ0090")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("a watch fresh every 0 milliseconds is refused GZ0230 at its freshness",
            (refusedOnce pg) (withWatch "itemsByTag" "0" text) (webAt "watches" 0 ++ [AtKey "freshnessMillis"]) "GZ0230")
        , ("a publication holds its relation, its projection, the keys it projects whole and its recipients",
            (publicationOfText pg) (withPublication "Item" "\"id\",\"title\"" "Other" text) == "Item id,title id Other.reader")
        , ("a publication projecting no key of its relation is refused GZ1105 at its attributes",
            (refusedOnce pg) (withPublication "Item" "\"title\"" "Other" text) (webAt "publications" 0 ++ [AtKey "attributes"]) "GZ1105")
        , ("a publication to its own installation is refused GZ1107 at that recipient's installation",
            (refusedOnce pg) (withPublication "Item" "\"id\"" "Web" text) (webAt "publications" 0 ++ [AtKey "recipients", AtIndex 0, AtKey "installation"]) "GZ1107")
        , ("a publication of no relation is refused at its relation",
            (refusedOnce pg) (withPublication "Nothing" "\"id\"" "Other" text) (webAt "publications" 0 ++ [AtKey "relation"]) "GZ0105")
        , ("a publication of an attribute its relation does not hold is refused at that attribute",
            (refusedOnce pg) (withPublication "Item" "\"id\",\"nothing\"" "Other" text) (webAt "publications" 0 ++ [AtKey "attributes", AtIndex 1]) "GZ0103")
        , ("a publication's digest changes with its projection",
            let one = (digestOfText pg) (withPublication "Item" "\"id\"" "Other" text)
                two = (digestOfText pg) (withPublication "Item" "\"id\",\"title\"" "Other" text)
            in andB (length one == 64) (andB (length two == 64) (one /= two)))
        , ("a publication's digest does not depend on its recipients",
            (digestOfText pg) (withPublication "Item" "\"id\"" "Other" text) == (digestOfText pg) (withPublication "Item" "\"id\"" "Third" text))
        , ("an imported relation holds its source publication, its columns its publisher's",
            (importOfText pg) (withImport "Qti" "id" text) == "Qti Qti.items id from its publisher")
        , ("an import from its own installation is refused GZ1107 at its source's installation",
            (refusedOnce pg) (withImport "Web" "id" text) (webAt "relations" 2 ++ [AtKey "definition", AtKey "source", AtKey "installation"]) "GZ1107")
        , ("an import keyed outside its heading is refused at that key attribute",
            (refusedOnce pg) (withImport "Qti" "nothing" text) (webAt "relations" 2 ++ [AtKey "definition", AtKey "key", AtIndex 0]) "GZ0103")
        , ("an inclusion onto an imported relation is refused GZ1108 at that side",
            (refusedOnce pg) (replaceFirst "\"to\":{\"relation\":\"Item\"" "\"to\":{\"relation\":\"Zone\"" (withImport "Qti" "id" text))
                        (webAt "constraints" 0 ++ [AtKey "rule", AtKey "to", AtKey "relation"]) "GZ1108")
        , ("a principal's direct read of an imported relation is refused until the barrier views land",
            (refusedOnce pg) (replaceFirst "\"reads\":[\"itemsByTag\"]" "\"reads\":[\"Zone\",\"itemsByTag\"]" (withImport "Qti" "id" text))
                        (webAt "principals" 0 ++ [AtKey "reads", AtIndex 0]) "GZ0090")
        , ("a publication of an imported relation is refused GZ1106 at its relation",
            (refusedOnce pg) (withPublication "Zone" "\"id\"" "Other" (withImport "Qti" "id" text))
                        (webAt "publications" 0 ++ [AtKey "relation"]) "GZ1106")
        , ("a publication of a derived relation is admitted: its rows are its definition's, read through its publisher's source view",
            (admitted pg) (withPublication "Drafts" "\"id\",\"mode\"" "Other"
                           (replaceFirst "\"reads\":[\"Item\",\"Mode\"]" "\"reads\":[\"Item\"]" principalReadsEnum))) ]
      erasure =
        [ ("a learner's key held by a kept relation, outside its erasable group, is refused GZ0408 at that attribute",
            (refusedWith pg) (withItems "any" (erasableBy "ItemId") text) itemIdAt "GZ0408")
        , ("an erasable group's identity held by a relation on its own clock is refused GZ0408 at that attribute",
            (refusedWith pg) (withItems "any" (erasableBy "ItemId") text) tagItemAt "GZ0408")
        , ("an erasable group written once is refused GZ0408 at its retention",
            (refusedWith pg) (withItems "writeOnce" (erasableBy "ItemId") text) (webAt "lockGroups" 0 ++ [AtKey "retention"]) "GZ0408")
        , ("an erasable group's identity typing no column of its key is refused GZ0408 at its retention",
            (refusedWith pg) (withItems "any" (erasableBy "Other") (withRefinementOther text)) (webAt "lockGroups" 0 ++ [AtKey "retention"]) "GZ0408")
        , ("an erasable group naming no declared principal is refused at its eraser",
            (refusedWith pg) (withItems "any" "{\"by\":\"nobody\",\"identity\":\"ItemId\",\"kind\":\"erasable\"}" text)
                         (webAt "lockGroups" 0 ++ [AtKey "retention", AtKey "by"]) "GZ0105")
        , ("an erasable group's identity cast to its base in a computed attribute is refused GZ0408 at its term",
            (refusedUnder pg) widened (webAt "relations" 0) "GZ0408")
        , ("control: the erase fixture holding no widening is admitted",
            (admitted pg) learning)
        , ("control: a kept group holding the same key refuses nothing of erasure",
            not ((refusedWith pg) (withItems "any" "{\"kind\":\"kept\"}" text) itemIdAt "GZ0408")) ]
      results = fixture ++ edits ++ erasure
  traverse_ (\(l, ok) => putStrLn ((if ok then "ok   " else "FAIL ") ++ l)) results
  if all snd results then putStrLn (show (length results) ++ " catalogue checks hold") else exitFailure
