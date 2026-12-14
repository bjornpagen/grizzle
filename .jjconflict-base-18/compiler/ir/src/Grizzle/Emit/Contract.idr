module Grizzle.Emit.Contract

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Program

%default total

-- The generated-module ABI: the Program data as the JSON of the contract (docs/generated-module.md; its TypeScript
-- form is packages/run/src/program.ts, whose member names this prints), and the wire layouts the codecs are printed
-- from (Emit.Codecs, whose ProgramSpec states where each parameter comes from). Function members (encoders, decoders) are not here: they are printed beside this data.

------------------------------------------------------------------------------------------------------------------------
-- Wire layouts

||| A scalar's wire form: its PostgreSQL type's text input and output. `WSha256` is a bytea of exactly 32 bytes and
||| `WNatural` an int8 of at least 0, each its column's CHECK stated by the encoder before any call. A numeric carries
||| its column's typmod, so the encoder refuses a value past the column's precision or scale rather than letting
||| PostgreSQL's cast round it.
public export
data WireScalar
  = WBool | WInt2 | WInt4 | WInt8 | WNatural | WFloat4 | WFloat8 | WNumeric NumericPrecision | WTimestamp | WDate
  | WUuid | WInet | WCidr | WMoney | WSha256

||| Whether an encoder checks a text's NFC form (NFC quick check, ASCII fast path) or the compile proved it.
public export
data NfcFacts = CheckNfc | ProvedNfc

||| A text's facts the encoder checks: its byte bound and its NFC form.
public export
record TextFacts where
  constructor MkTextFacts
  maxBytes : Bits64
  nfc : NfcFacts

||| A domain's pattern, the source text common to ECMAScript and PostgreSQL (its TypeScript type is arkregex's), or
||| none. PostgreSQL's domain CHECK alone checks values.
public export
data DomainPattern = Pattern String | NoPattern

public export
record DomainRef where
  constructor MkDomainRef
  schema : String
  name : String
  pattern : DomainPattern

||| A value's wire layout.
public export
data Wire : Type where
  Scalar : WireScalar -> Wire
  Text : TextFacts -> Wire
  ||| bytea with its byte bound.
  Bytea : (maxBytes : Bits64) -> Wire
  Domain : DomainRef -> Wire -> Wire
  ||| A composite: its fields in order.
  Record : List (String, Wire) -> Wire
  Array : Wire -> Wire
  ||| A sum type: each arm's tag and fields.
  Sum : List1 (String, List (String, Wire)) -> Wire
  ||| An enumeration's value: its handle on the wire, its roster code (a smallint of the roster's domain, `"schema"."name"`)
  ||| in the database; each live handle with its code (Ddl.Roster's Codebook).
  Roster : (domain : String) -> (handles : List1 (Nat, String)) -> Wire

------------------------------------------------------------------------------------------------------------------------
-- The Program JSON

jstr : String -> Json
jstr = JString

jbits32 : Bits32 -> Json
jbits32 n = JInt (cast n)

export
statementJson : Stmt -> Json
statementJson s =
  JObject
    [ ("name", jstr (identText (stmtName s)))
    , ("text", jstr (stmtText s))
    , ("advice", jstr (printAdvice (stmtAdvice s)))
    , ("params", JArray (map (jstr . wireTypeText) (stmtParams s)))
    , ("columns", JArray (map (\c => JObject [("name", jstr (name c)), ("type", jstr (wireTypeText (type c)))]) (stmtColumns s)))
    ]

prepared : Stmt -> Json
prepared s = JObject [("statement", statementJson s)]

cardinalityJson : Cardinality -> Json
cardinalityJson One = jstr "One"
cardinalityJson Many = jstr "Many"

rolesJson : List1 UserName -> Json
rolesJson rs = JArray (map (jstr . userNameText) (forget rs))

formJson : PageForm -> Json
formJson (Keyset f a) = JObject [("tag", jstr "Keyset"), ("first", prepared f), ("after", prepared a)]
formJson (Bidirectional f a l b) =
  JObject [("tag", jstr "Bidirectional"), ("first", prepared f), ("after", prepared a), ("last", prepared l), ("before", prepared b)]
formJson (Positioned at) = JObject [("tag", jstr "Positioned"), ("at", prepared at)]

violatingJson : Violating -> Json
violatingJson InDetail = JObject [("tag", jstr "Detail")]
violatingJson (ReadAfter s) = JObject [("tag", jstr "Read"), ("prepared", prepared s)]

refusalJson : RefusalEntry -> Json
refusalJson r =
  JObject
    [ ("sqlstate", jstr (sqlstate r)), ("constraint", jstr (identText (constraint r))), ("id", jstr (constraintId r))
    , ("violating", violatingJson (violating r)) ]

callsJson : List1 RoleCall -> Json
callsJson cs = JObject (map (\c => (userNameText (role c), prepared (call c))) (forget cs))

||| A staging table's columns as the contract states them: each name and type, in the COPY's order.
export
stagingColumnsJson : StagingTableCopy -> Json
stagingColumnsJson st =
  JArray (map (\(c, t) => JObject [("name", jstr (identText c)), ("type", jstr (wireTypeText t))]) (forget (columns st)))

stagingTableJson : StagingTableCopy -> Json
stagingTableJson st = JObject [("copy", jstr (copyText st)), ("columns", stagingColumnsJson st)]

header : String -> ProgramMeta -> List (String, Json)
header tag m = [("tag", jstr tag), ("name", jstr (name m)), ("roles", rolesJson (roles m))]

||| A program's JSON (the data half of its export).
export
programJson : Program p d c -> Json
programJson (ReadProgram m s card) = JObject (header "Read" m ++ [("prepared", prepared s), ("cardinality", cardinalityJson card)])
programJson (PageProgram m f) = JObject (header "Page" m ++ [("form", formJson f)])
programJson (WriteProgram m cs rs) = JObject (header "Write" m ++ [("calls", callsJson cs), ("refusals", JArray (map refusalJson rs))])
programJson (LoadProgram m sts cs rs) =
  JObject (header "Load" m ++
    [("stagingTables", JArray (map stagingTableJson (forget sts))), ("calls", callsJson cs), ("refusals", JArray (map refusalJson rs))])

caseJson : VerifyCase -> Json
caseJson c =
  JObject
    [ ("statement", jstr (identText (statement c))), ("prepare", jstr (prepare c))
    , ("explain", JObject [("Off", jstr (explainOff c)), ("On", jstr (explainOn c))]) ]

||| The fence's SQLSTATE and constraint, which the prologue's fence raises.
export
fenceSqlstate : String
fenceSqlstate = "GZ001"

||| A login's members as the contract states them, in its order: every member but `name`, `verifier` and `roles`, which a
||| login's printers state themselves (Emit.Js prints these as they are).
export
loginMembers : Login -> List (String, Json)
loginMembers l =
    [ ("bindingFormatVersion", JInt 1)
    , ("fingerprint", jstr (fingerprint l))
    , ("contractId", jstr (digestHex (contractId l)))
    , ("connections", jbits32 (connections l))
    , ("loadConnections", jbits32 (loadConnections l))
    , ("slaMillis", jbits32 (slaMillis l))
    , ("fence", JObject
        [ ("sqlstate", jstr fenceSqlstate), ("constraint", jstr (identText (spell (Fixed FenceConstraint))))
        , ("diagnose", statementJson (diagnose l)) ])
    , ("domains", JArray (map (\d => JObject [("constraint", jstr (identText (constraint d))), ("domain", jstr (identText (domain d)))]) (domains l)))
    , ("prologue", statementJson (prologue l))
    , ("handshake", statementJson (handshake l))
    , ("cacheProbe", JObject [("read", statementJson (cacheProbeRead l)), ("bump", statementJson (cacheProbeBump l))])
    , ("lease", JObject [("statement", statementJson (lease l)), ("ttlMillis", jbits32 (leaseTtlMillis l))])
    ]

||| A login's JSON.
export
loginJson : Login -> Json
loginJson l =
  JObject
    ([ ("name", jstr (identText (name l))) ] ++ loginMembers l ++
    [ ("verifier", JObject
        [ ("lockKey", jstr (show (verifierLockKey l))), ("record", statementJson (recordVerdict l))
        , ("cases", JArray (map caseJson (cases l))) ])
    , ("roles", JObject (map (\r => (userNameText (role r), JObject [("name", jstr (userNameText (role r))), ("dbRole", jstr (identText (dbRole r)))])) (roles l)))
    ])

||| A program of any capability, for a module's list.
public export
data AnyProgram : Type where
  MkAnyProgram : (path : DeclPath) -> (0 irDigest : Digest) -> (cap : Cap) -> Program path irDigest cap -> AnyProgram

||| A generated module's data: its login and its programs (the JSON fixture form, packages/run/test/fixtures).
export
moduleJson : Login -> List AnyProgram -> Json
moduleJson l ps = JObject [("login", loginJson l), ("programs", JArray (map (\(MkAnyProgram _ _ _ p) => programJson p) ps))]

||| An installation's served files, one a login: its name (the login's declared name, the file `served/<name>.json`) and
||| its JSON, the login and its programs exactly as a generated module's data (moduleJson).
export
servedFiles : List (Login, List AnyProgram) -> List (String, Json)
servedFiles = map (\(l, ps) => (userNameText (declared l), moduleJson l ps))
