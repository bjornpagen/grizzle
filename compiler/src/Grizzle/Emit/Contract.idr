module Grizzle.Emit.Contract

import Grizzle.PgAxiom
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Emit.TsAst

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
  | WInt4Range | WInt8Range | WDateRange | WTstzRange
  | WUuid | WInet | WCidr | WMoney | WSha256

||| Whether an encoder checks a text's NFC form (NFC quick check, ASCII fast path) or the compile proved it.
public export
data NfcFacts = CheckNfc | ProvedNfc

||| What a text is to its program: a value, or a caller pattern's source (a regular expression the program compiles
||| under its mode, refused as the call's input where PostgreSQL's ARE refuses it, the generated module stating which
||| input is one).
public export
data TextRole = PlainText | PatternSource

||| A text's facts the encoder checks: its byte bound and its NFC form, and what it is to its program.
public export
record TextFacts where
  constructor MkTextFacts
  maxBytes : Bits64
  nfc : NfcFacts
  role : TextRole

||| A domain's pattern, the source text common to ECMAScript and PostgreSQL (its TypeScript type is arkregex's), or
||| none. PostgreSQL's domain CHECK alone checks values.
public export
data DomainPattern = Pattern String | NoPattern

||| The proven integer bounds of a refinement type's predicate, stated in JSON Schema as `minimum` / `maximum` so MCP
||| and OpenAPI clients see the refinement's narrowed range instead of only the underlying PostgreSQL type's range.
public export
data DomainBounds
  = NoBounds
  | AtLeastBound Integer
  | AtMostBound Integer
  | BetweenBounds Integer Integer

public export
record DomainRef where
  constructor MkDomainRef
  decl : QualName
  pattern : DomainPattern
  bounds : DomainBounds

||| Whether a vector wire must satisfy `NonZeroVectors` (at least one non-zero binary32 component, as `cosineDistance`
||| requires) or may be any finite binary32 vector of its dimensions.
public export
data VectorNorm = AnyVector | NonZeroVector

||| A value's wire layout.
public export
data Wire : Type where
  Scalar : WireScalar -> Wire
  Text : TextFacts -> Wire
  ||| A bytea keeps its byte content contract through parameters, literals and COPY.
  Bytea : (maxBytes : Bits64) -> ByteContent -> Wire
  ||| A pgvector `vector(dimensions)` within pgvector's bound (`1..16000`), and whether `NonZeroVectors` holds on it.
  Vector : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> VectorNorm -> Wire
  Domain : DomainRef -> Wire -> Wire
  ||| A composite: its fields in order.
  Record : List (PropKey, Wire) -> Wire
  Array : Wire -> Wire
  ||| A sum type: its tags enumeration's live handles, each with its code (the cell's tag holds an arm's code), its
  ||| physical cell slots (each slot listing the arm handles that share it in composite column order), and each arm's
  ||| tag and fields.
  Sum : (tags : List1 (Nat, PropKey)) -> (slots : List (List PropKey)) -> List1 (PropKey, List (PropKey, Wire)) -> Wire
  ||| An enumeration's value: its handle on the wire, its enumeration code (a smallint of the enumerated type's domain, `"schema"."name"`)
  ||| in the database; each live handle with its code (Grizzle.Check.Codebook's Codebook).
  EnumCodes : (domain : String) -> (handles : List (Nat, PropKey)) -> Wire
  ||| A set of an enumeration's values: distinct handles on the wire, a canonical ascending array of its enumeration codes
  ||| (`"schema"."name"[]`) in the database; each live handle with its code.
  EnumSet : (domain : String) -> (handles : List (Nat, PropKey)) -> Wire

------------------------------------------------------------------------------------------------------------------------
-- The Program JSON

jstr : String -> Json
jstr = JString

jbits32 : Bits32 -> Json
jbits32 n = JInt (cast n)

export
statementJson : Stmt ev -> Json
statementJson s =
  JObject
    [ ("name", jstr (identText (stmtName s)))
    , ("text", jstr (stmtText s))
    , ("advice", jstr (printAdvice (stmtAdvice s)))
    , ("params", JArray (map (jstr . wireTypeText) (stmtParams s)))
    , ("columns", JArray (map (\c => JObject [("name", jstr (name c)), ("type", jstr (wireTypeText (type c)))]) (stmtColumns s)))
    ]

||| A staging table's columns as the contract states them: each name and type, in the COPY's order.
export
stagingTableColumnsJson : StagingTableCopy -> Json
stagingTableColumnsJson st =
  JArray (map (\(c, t) => JObject [("name", jstr (identText c)), ("type", jstr (wireTypeText t))]) (forget (columns st)))

caseJson : VerifyCase -> Json
caseJson c =
  JObject
    [ ("statement", jstr (identText (statement c))), ("prepare", jstr (prepare c))
    , ("explain", JObject [("Off", jstr (explainOff c)), ("On", jstr (explainOn c))]), ("expected", expected c) ]

||| A login's members as the contract states them, in its order: every member but `name`, `verifier` and `roles`, which a
||| login's printers state themselves (Emit.Js prints these as they are).
export
loginMembers : Login -> List (String, Json)
loginMembers l =
    [ ("bindingFormatVersion", JInt 1)
    , ("fingerprint", jstr (fingerprint l))
    , ("contractId", jstr (digestHex (contractId l)))
    , ("connections", JInt (connections l).value)
    , ("loadConnections", jbits32 (loadConnections l))
    , ("slaMillis", JInt (slaMillis l).value)
    , ("fence", JObject
        [ ("sqlstate", jstr (pack (sqlstateChars (raiseSqlstate FenceRefused)))), ("constraint", jstr (identText (spell (Fixed (raiseConstraint FenceRefused)))))
        , ("diagnose", statementJson (diagnose l)) ])
    , ("domains", JArray (map (\d => JObject [("schema", jstr (identText (schema d))), ("constraint", jstr (identText (constraint d))), ("domain", jstr (identText (domain d)))]) (domains l)))
    , ("callGate", JObject [("utility", jstr (printSql (callGate l)))])
    , ("prologue", statementJson (prologue l))
    , ("handshake", statementJson (handshake l))
    , ("cacheProbe", JObject [("read", statementJson (cacheProbeRead l)), ("bump", statementJson (cacheProbeBump l))])
    , ("lease", statementJson (lease l))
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
    , ("roles", JObject (map (\r => (identNameText (role r), JObject [("name", jstr (identNameText (role r))), ("dbRole", jstr (identText (dbRole r)))])) (roles l)))
    ])

