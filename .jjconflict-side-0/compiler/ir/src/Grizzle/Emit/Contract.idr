module Grizzle.Emit.Contract

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.PgAxiom
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.PgAxiom
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.PgAxiom
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.PgAxiom
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Sql.Advice
import Grizzle.Program
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Emit.TsAst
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

%default total

-- The generated-module ABI: the Program data as the JSON of the contract (docs/generated-module.md; its TypeScript
-- form is packages/run/src/program.ts, whose member names this prints), and the wire layouts the codecs are printed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- from (Emit.Codecs). Function members (encoders, decoders) are not here: they are printed beside this data.
=======
-- from (Emit.Codecs, whose ProgramSpec states where each parameter comes from). Function members (encoders, decoders) are not here: they are printed beside this data.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- from (Emit.Codecs, whose ProgramSpec states where each parameter comes from). Function members (encoders, decoders) are not here: they are printed beside this data.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- from (Emit.Codecs, whose ProgramSpec states where each parameter comes from). Function members (encoders, decoders) are not here: they are printed beside this data.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- from (Emit.Codecs, whose ProgramSpec states where each parameter comes from). Function members (encoders, decoders) are not here: they are printed beside this data.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Wire layouts

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A scalar's wire form: its PostgreSQL type's text input and output. `WSha256` is a bytea of exactly 32 bytes. A
||| numeric carries its column's typmod, so the encoder refuses a value past the column's precision or scale rather
||| than letting PostgreSQL's cast round it.
public export
data WireScalar
  = WBool | WInt2 | WInt4 | WInt8 | WFloat4 | WFloat8 | WNumeric NumericPrecision | WTimestamp | WDate | WUuid
  | WInet | WCidr | WMoney | WSha256
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A scalar's wire form: its PostgreSQL type's text input and output. `WSha256` is a bytea of exactly 32 bytes and
||| `WNatural` an int8 of at least 0, each its column's CHECK stated by the encoder before any call. A numeric carries
||| its column's typmod, so the encoder refuses a value past the column's precision or scale rather than letting
||| PostgreSQL's cast round it.
public export
data WireScalar
  = WBool | WInt2 | WInt4 | WInt8 | WNatural | WFloat4 | WFloat8 | WNumeric NumericPrecision | WTimestamp | WDate
  | WUuid | WInet | WCidr | WMoney | WSha256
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

||| Whether an encoder checks a text's NFC form (NFC quick check, ASCII fast path) or the compile proved it.
public export
data NfcFacts = CheckNfc | ProvedNfc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A text's facts the encoder checks: its byte bound and its NFC form.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a text is to its program: a value, or a caller pattern's source (a regular expression the program compiles
||| under its mode, refused as the call's input where PostgreSQL's ARE refuses it, the generated module stating which
||| input is one).
public export
data TextRole = PlainText | PatternSource

||| A text's facts the encoder checks: its byte bound and its NFC form, and what it is to its program.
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
public export
record TextFacts where
  constructor MkTextFacts
  maxBytes : Bits64
  nfc : NfcFacts
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  role : TextRole
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  role : TextRole
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  role : TextRole
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  role : TextRole
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A domain's pattern, the source text common to ECMAScript and PostgreSQL (its TypeScript type is arkregex's), or
||| none. PostgreSQL's domain CHECK alone checks values.
public export
data DomainPattern = Pattern String | NoPattern

public export
record DomainRef where
  constructor MkDomainRef
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  schema : String
  name : String
=======
  decl : QualName
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  decl : QualName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  decl : QualName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  decl : QualName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  pattern : DomainPattern

||| A value's wire layout.
public export
data Wire : Type where
  Scalar : WireScalar -> Wire
  Text : TextFacts -> Wire
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
||| `"schema"."t_…"`), or the page's size, cursor or position.
public export
data ParamSource
  = FromField (List String) Wire
  | FromRows (List String) String (List (String, Wire))
  | FromPage PageParam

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
  refusalIds : List String
  violatingKeys : List (List (String, Wire))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A bytea keeps its byte content contract through parameters, literals and COPY.
  Bytea : (maxBytes : Bits64) -> ByteContent -> Wire
  Domain : DomainRef -> Wire -> Wire
  ||| A composite: its fields in order.
  Record : List (PropKey, Wire) -> Wire
  Array : Wire -> Wire
  ||| A sum type: its tags enumeration's live handles, each with its code (the cell's tag holds an arm's code), and each
  ||| arm's tag and fields.
  Sum : (tags : List1 (Nat, PropKey)) -> List1 (PropKey, List (PropKey, Wire)) -> Wire
  ||| An enumeration's value: its handle on the wire, its enumeration code (a smallint of the enumerated type's domain, `"schema"."name"`)
  ||| in the database; each live handle with its code (Grizzle.Check.Codebook's Codebook).
  EnumCodes : (domain : String) -> (handles : List1 (Nat, PropKey)) -> Wire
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
-- The Program JSON

jstr : String -> Json
jstr = JString

jbits32 : Bits32 -> Json
jbits32 n = JInt (cast n)

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
statementJson : Stmt -> Json
=======
statementJson : Stmt ev -> Json
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
statementJson : Stmt ev -> Json
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
statementJson : Stmt ev -> Json
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
statementJson : Stmt ev -> Json
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
statementJson s =
  JObject
    [ ("name", jstr (identText (stmtName s)))
    , ("text", jstr (stmtText s))
    , ("advice", jstr (printAdvice (stmtAdvice s)))
    , ("params", JArray (map (jstr . wireTypeText) (stmtParams s)))
    , ("columns", JArray (map (\c => JObject [("name", jstr (name c)), ("type", jstr (wireTypeText (type c)))]) (stmtColumns s)))
    ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A staging table's columns as the contract states them: each name and type, in the COPY's order.
export
stagingTableColumnsJson : StagingTableCopy -> Json
stagingTableColumnsJson st =
  JArray (map (\(c, t) => JObject [("name", jstr (identText c)), ("type", jstr (wireTypeText t))]) (forget (columns st)))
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

caseJson : VerifyCase -> Json
caseJson c =
  JObject
    [ ("statement", jstr (identText (statement c))), ("prepare", jstr (prepare c))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , ("explain", JObject [("Off", jstr (explainOff c)), ("On", jstr (explainOn c))]) ]

||| The fence's SQLSTATE and constraint, which the prologue's fence raises.
export
fenceSqlstate : String
fenceSqlstate = "GZ001"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    , ("callGate", JObject [("utility", jstr (callGate l))])
=======
    , ("callGate", JObject [("utility", jstr (printSql (callGate l)))])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , ("callGate", JObject [("utility", jstr (printSql (callGate l)))])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , ("callGate", JObject [("utility", jstr (printSql (callGate l)))])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , ("prologue", statementJson (prologue l))
    , ("handshake", statementJson (handshake l))
    , ("cacheProbe", JObject [("read", statementJson (cacheProbeRead l)), ("bump", statementJson (cacheProbeBump l))])
    , ("lease", statementJson (lease l))
    ]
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

||| A login's JSON.
export
loginJson : Login -> Json
loginJson l =
  JObject
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ([ ("name", jstr (identText (name l))) ] ++ loginMembers l ++
    [ ("verifier", JObject
        [ ("lockKey", jstr (show (verifierLockKey l))), ("record", statementJson (recordVerdict l))
        , ("cases", JArray (map caseJson (cases l))) ])
    , ("roles", JObject (map (\r => (userNameText (role r), JObject [("name", jstr (userNameText (role r))), ("dbRole", jstr (identText (dbRole r)))])) (roles l)))
    ])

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
