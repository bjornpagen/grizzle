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
-- from (Emit.Codecs). Function members (encoders, decoders) are not here: they are printed beside this data.

------------------------------------------------------------------------------------------------------------------------
-- Wire layouts

||| A scalar's wire form: its PostgreSQL type's text input and output. `WSha256` is a bytea of exactly 32 bytes. A
||| numeric carries its column's typmod, so the encoder refuses a value past the column's precision or scale rather
||| than letting PostgreSQL's cast round it.
public export
data WireScalar
  = WBool | WInt2 | WInt4 | WInt8 | WFloat4 | WFloat8 | WNumeric NumericPrecision | WTimestamp | WDate | WUuid
  | WInet | WCidr | WMoney | WSha256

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
  ||| A composite: its `"schema"."type"` and its fields in order.
  Record : String -> List (String, Wire) -> Wire
  Array : Wire -> Wire
  ||| A sum type: each arm's tag and fields.
  Sum : List1 (String, List (String, Wire)) -> Wire

||| A page statement's own parameters: the size plus one, a part of the cursor's key, or a positioned page's
||| position (the schema's first position on First, the cursor's on After).
public export
data PageParam = LimitPlusOne | CursorPart Nat Wire | PositionFrom Int64

||| Where a `$n` comes from: one member of the input (its path), a relation input (the composite-array text of
||| `"schema"."t_…"`), the page's size, cursor or position, or a watch refresh's changed keys (the array literal of
||| their key fields' values).
public export
data ParamSource
  = FromField (List String) Wire
  | FromRows (List String) String (List (String, Wire))
  | FromPage PageParam
  | FromLiveKeys (List (String, Wire))

||| How a result's columns become the output: one member per column, or nested results in Record and Array cells.
public export
data Shape = Cells (List (String, Wire)) | Nest (List (String, Wire))

||| What the codecs of one program are printed from. `params` holds one list per statement, in `programStmts` order
||| (a page's statements bind different parameters, each role's call binds the same inputs to its own function, a
||| ReadAfter refusal's statement its own); `violatingKeys` one list of key columns per ReadAfter refusal, in order.
public export
record ProgramLayout where
  constructor MkProgramLayout
  input : List (String, Wire)
  params : List (List ParamSource)
  output : Shape
  maxInputBytes : Bits64
  cursorKey : List String
  liveKey : List String
  refusalIds : List String
  violatingKeys : List (List (String, Wire))

------------------------------------------------------------------------------------------------------------------------
-- The Program JSON

jstr : String -> Json
jstr = JString

jnat : Nat -> Json
jnat n = JInt (natToInteger n)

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

stagingTableJson : StagingTableCopy -> Json
stagingTableJson st =
  JObject
    [ ("copy", jstr (copyText st))
    , ("columns", JArray (map (\(c, t) => JObject [("name", jstr (identText c)), ("type", jstr (wireTypeText t))]) (forget (columns st))))
    ]

qualText : QualIdent -> String
qualText (MkQualIdent s n) = identText s ++ "." ++ identText n

liveJson : LiveSpec -> Json
liveJson l =
  JObject
    [ ("relation", jstr (qualText (relation l))), ("key", JArray (map jnat (key l))), ("refresh", prepared (refresh l)) ]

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
programJson (WatchProgram m s l) = JObject (header "Watch" m ++ [("snapshot", prepared s), ("live", liveJson l)])

||| A case's advice as the runtime's `CaseAdvice` reads it.
export
caseAdviceJson : CaseAdvice -> Json
caseAdviceJson (Advised t) = JObject [("tag", jstr "Advised"), ("text", jstr t)]
caseAdviceJson Unadvised = JObject [("tag", jstr "Unadvised")]

caseJson : VerifyCase -> Json
caseJson c =
  JObject
    [ ("statement", jstr (identText (caseStatement c))), ("role", jstr (identText (caseRole c)))
    , ("advice", caseAdviceJson (caseAdvice c)), ("prepare", jstr (casePrepare c)), ("explain", jstr (caseExplain c)) ]

||| The fence's SQLSTATE and constraint, which the prologue's fence raises.
export
fenceSqlstate : String
fenceSqlstate = "GZ001"

||| A login's JSON.
export
loginJson : Login -> Json
loginJson l =
  JObject
    [ ("name", jstr (identText (name l)))
    , ("bindingFormatVersion", JInt 1)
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
    , ("verifier", JObject
        [ ("lockKey", jstr (show (verifierLockKey l))), ("record", statementJson (recordVerdict l))
        , ("cases", JArray (map caseJson (cases l))) ])
    , ("live", JObject [("slot", jstr (identText (liveSlot l))), ("publication", jstr (identText (livePublication l)))])
    , ("roles", JObject (map (\r => (userNameText (role r), JObject [("name", jstr (userNameText (role r))), ("dbRole", jstr (identText (dbRole r)))])) (roles l)))
    ]

||| A program of any capability, for a module's list.
public export
data AnyProgram : Type where
  MkAnyProgram : (path : DeclPath) -> (0 irDigest : Digest) -> (cap : Cap) -> Program path irDigest cap -> AnyProgram

||| A generated module's data: its login and its programs (the JSON fixture form, packages/run/test/fixtures).
export
moduleJson : Login -> List AnyProgram -> Json
moduleJson l ps = JObject [("login", loginJson l), ("programs", JArray (map (\(MkAnyProgram _ _ _ p) => programJson p) ps))]
