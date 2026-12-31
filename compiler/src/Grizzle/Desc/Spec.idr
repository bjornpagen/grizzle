||| The schema description's wire specification: every node of Grizzle.Desc.Ast as a spec (Grizzle.Desc.Wire.Spec),
||| the one statement of its members, arm tags, sets and sequences and closed vocabularies. The decoder reads every node
||| from it; the encoder writes the description's recursive nodes by hand-written structural recursion, the others from
||| their specs, and the hand-written encoders are tied to the specs by proof.
module Grizzle.Desc.Spec

import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Order
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Encoding.Sha256

%default total
%unbound_implicits off

------------------------------------------------------------------------------------------------------------------------
-- Closed vocabularies
------------------------------------------------------------------------------------------------------------------------

||| A vocabulary's word for a value: its text on the wire.
public export
wireWord : {0 a : Type} -> Words a -> a -> String
wireWord w x = w.text x

||| The value of a vocabulary whose wire text is `s`, or `Missing` when no word matches.
public export
readWord : {0 a : Type} -> Words a -> String -> Lookup a
readWord w = findWord w.text w.cases

||| SearchConfig's words.
public export
searchWords : Words SearchConfig
searchWords =
  MkWords (descTs "SearchConfiguration" []) (descTsName "searchConfigurations") [SearchSimple, SearchEnglish]
    (\x => case x of
       SearchSimple => "simple"
       SearchEnglish => "english"
    )
    (\x => case x of
       SearchSimple => Refl
       SearchEnglish => Refl
    )

||| MatchFlag's words.
public export
matchFlagWords : Words MatchFlag
matchFlagWords =
  MkWords
    (descTs "MatchFlag"
      [ "A caller pattern's match flags (a set): `i` matches case-insensitively, `s` lets `.` and a negated bracket match a"
      , "line break. A pattern always reads code points (PostgreSQL's ARE in a UTF-8 database), so no flag states it. `i`"
      , "compares each code point with its other case under the database's C.UTF-8 ctype, one code point for one, never a"
      , "multi-character mapping (`ß` never matches `ss`)." ])
    (descTsName "matchFlags")
    [MatchCaseless, MatchDotAll]
    (\x => case x of
       MatchCaseless => "i"
       MatchDotAll => "s"
    )
    (\x => case x of
       MatchCaseless => Refl
       MatchDotAll => Refl
    )

||| CompareOp's words.
public export
compareWords : Words CompareOp
compareWords =
  MkWords (descTs "CompareOp" []) (descTsName "compareOps") compareOps
    (\x => case x of
       CompareEq => "eq"
       CompareNe => "ne"
       CompareLt => "lt"
       CompareLe => "le"
       CompareGt => "gt"
       CompareGe => "ge"
    )
    (\x => case x of
       CompareEq => Refl
       CompareNe => Refl
       CompareLt => Refl
       CompareLe => Refl
       CompareGt => Refl
       CompareGe => Refl
    )

||| ComputeFn's words.
public export
computeWords : Words ComputeFn
computeWords =
  MkWords
    (descTs "ComputeFn"
      [ "The scalar catalogue: each a function of PostgreSQL's or grizzle's, typed by the engine's registry, taking its"
      , "arguments positionally. `round` and `trunc` take the scale as their second argument and `allen` its mask between its"
      , "two ranges (int4 literals). `rangeOf(lo, hi)` is the range [lo, hi) of its endpoints' type, never empty: lo below hi"
      , "is proved where the term stands (a conjunct `lt(lo, hi)` of its rule's selection or of the condition a `cond` arm is"
      , "taken under, each side seen through casts to its base, or hi `add(lo, k)` of an integer literal k of at least 1),"
      , "else it is refused. `plusMillis(timestamp, int8)` is a timestamp that many milliseconds later;"
      , "`utcHour(timestamp)` its UTC hour, an int4. `framedSha256(a1, ..., an)` is a sha256: the SHA-256 of the"
      , "concatenation, in argument order and with no separator, of each argument's frame, its canonical text's UTF-8 byte"
      , "length as an 8-byte big-endian unsigned integer and then that text in UTF-8; an argument's canonical text is"
      , "PostgreSQL's `::text` of it under DateStyle `ISO, YMD`, IntervalStyle `postgres`, TimeZone `UTC`,"
      , "extra_float_digits 1 and bytea_output `hex` (a text is itself, an integer its decimal digits). It is an explicit"
      , "digest the schema states, never one the engine derives. `shard(s, a1, ..., an)` is the int4 in [0, s) that is the"
      , "first eight bytes of framedSha256(a1, ..., an), read big-endian and unsigned, modulo `s`, an int4 literal of at"
      , "least 1: a shard the schema declares, its count stated. `sumDigest(cell)` is a sha256, a sum value's identity"
      , "image: the SHA-256 of its arm's handle's SHA-256, then each of the arm's fields' images in declared order, each"
      , "of the one width its type fixes (a boolean 1 byte; int2, int4, int8 and a natural their big-endian bytes; a float"
      , "its binary64 bits, a real widened, every NaN 0x7ff8000000000000; a text, an integral numeric's decimal text, any"
      , "other numeric's trimmed text, an inet's and a cidr's text the SHA-256 of its UTF-8; a sha256 its 32 bytes; an"
      , "enumeration's handle its SHA-256; a uuid its 16 bytes; a date its days from 2000-01-01 as 4 bytes; a set the"
      , "SHA-256 of its members' handles' SHA-256s in code point order; no other type has an image, so a sum holding one"
      , "has no sumDigest), so two values have one image exactly where they are of one arm and every field is one value."
      , "`hmacSha256(key, message)` is a bytea, RFC 2104's HMAC-SHA256 of the message under the key, each a bytea or a"
      , "text (its UTF-8): the SHA-256 of the key padded to 64 bytes (a key of more than 64 bytes its SHA-256 first) XOR"
      , "0x5c repeated, then the SHA-256 of that key XOR 0x36 repeated and the message, 32 bytes. `hex(bytes)` is a text,"
      , "the lowercase hexadecimal encoding of a bytea or a sha256 (`pg_catalog.encode(bytes, 'hex')`), independent of"
      , "the session's `bytea_output`." ])
    (descTsName "computeFns")
    computeFns
    (\x => case x of
       FnAdd => "add"
       FnSub => "sub"
       FnMul => "mul"
       FnDiv => "div"
       FnMod => "mod"
       FnNeg => "neg"
       FnQuot => "quot"
       FnAbs => "abs"
       FnSign => "sign"
       FnRound => "round"
       FnTrunc => "trunc"
       FnCeil => "ceil"
       FnFloor => "floor"
       FnGcd => "gcd"
       FnLcm => "lcm"
       FnPower => "power"
       FnSqrt => "sqrt"
       FnLeast => "least"
       FnGreatest => "greatest"
       FnWidthBucket => "widthBucket"
       FnMinScale => "minScale"
       FnLower => "lower"
       FnUpper => "upper"
       FnWidth => "width"
       FnCharLength => "charLength"
       FnOctetLength => "octetLength"
       FnUtf16Length => "utf16Length"
       FnConcat => "concat"
       FnStartsWith => "startsWith"
       FnEndsWith => "endsWith"
       FnContains => "contains"
       FnMatches => "matches"
       FnTranslate => "translate"
       FnLowerAscii => "lowerAscii"
       FnLowercase => "lowercase"
       FnCollapse => "collapse"
       FnResolveReference => "resolveReference"
       FnCutBefore => "cutBefore"
       FnCutFrom => "cutFrom"
       FnTrim => "trim"
       FnReplace => "replace"
       FnIsXsdPattern => "isXsdPattern"
       FnParseFloat8 => "parseFloat8"
       FnParseNumeric => "parseNumeric"
       FnSha256 => "sha256"
       FnUtf8Text => "utf8Text"
       FnFromBase64 => "fromBase64"
       FnFloatBits => "floatBits"
       FnCosineDistance => "cosineDistance"
       FnTextDocument => "textDocument"
       FnWebsearchMatches => "websearchMatches"
       FnPlainMatches => "plainMatches"
       FnWebsearchRank => "websearchRank"
       FnPlainRank => "plainRank"
       FnWebsearchRankCd => "websearchRankCd"
       FnPlainRankCd => "plainRankCd"
       FnUnion => "union"
       FnIntersection => "intersection"
       FnDifference => "difference"
       FnCardinality => "cardinality"
       FnSubset => "subset"
       FnDisjoint => "disjoint"
       FnSingleton => "singleton"
       FnNetWithin => "netWithin"
       FnNetStrictlyWithin => "netStrictlyWithin"
       FnNetContains => "netContains"
       FnNetStrictlyContains => "netStrictlyContains"
       FnNetOverlaps => "netOverlaps"
       FnWall => "wall"
       FnEpochDay => "epochDay"
       FnDateOfEpochDay => "dateOfEpochDay"
       FnEpoch ResolutionMicros => "epochMicros"
       FnEpoch ResolutionMillis => "epochMillis"
       FnPointIn => "pointIn"
       FnAllen => "allen"
       FnRangeOf => "rangeOf"
       FnPlusMillis => "plusMillis"
       FnUtcHour => "utcHour"
       FnFramedSha256 => "framedSha256"
       FnShard => "shard"
       FnSumDigest => "sumDigest"
       FnHmacSha256 => "hmacSha256"
       FnHex => "hex"
    )
    (\x => case x of
       FnAdd => Refl
       FnSub => Refl
       FnMul => Refl
       FnDiv => Refl
       FnMod => Refl
       FnNeg => Refl
       FnQuot => Refl
       FnAbs => Refl
       FnSign => Refl
       FnRound => Refl
       FnTrunc => Refl
       FnCeil => Refl
       FnFloor => Refl
       FnGcd => Refl
       FnLcm => Refl
       FnPower => Refl
       FnSqrt => Refl
       FnLeast => Refl
       FnGreatest => Refl
       FnWidthBucket => Refl
       FnMinScale => Refl
       FnLower => Refl
       FnUpper => Refl
       FnWidth => Refl
       FnCharLength => Refl
       FnOctetLength => Refl
       FnUtf16Length => Refl
       FnConcat => Refl
       FnStartsWith => Refl
       FnEndsWith => Refl
       FnContains => Refl
       FnMatches => Refl
       FnTranslate => Refl
       FnLowerAscii => Refl
       FnLowercase => Refl
       FnCollapse => Refl
       FnResolveReference => Refl
       FnCutBefore => Refl
       FnCutFrom => Refl
       FnTrim => Refl
       FnReplace => Refl
       FnIsXsdPattern => Refl
       FnParseFloat8 => Refl
       FnParseNumeric => Refl
       FnSha256 => Refl
       FnUtf8Text => Refl
       FnFromBase64 => Refl
       FnFloatBits => Refl
       FnCosineDistance => Refl
       FnTextDocument => Refl
       FnWebsearchMatches => Refl
       FnPlainMatches => Refl
       FnWebsearchRank => Refl
       FnPlainRank => Refl
       FnWebsearchRankCd => Refl
       FnPlainRankCd => Refl
       FnUnion => Refl
       FnIntersection => Refl
       FnDifference => Refl
       FnCardinality => Refl
       FnSubset => Refl
       FnDisjoint => Refl
       FnSingleton => Refl
       FnNetWithin => Refl
       FnNetStrictlyWithin => Refl
       FnNetContains => Refl
       FnNetStrictlyContains => Refl
       FnNetOverlaps => Refl
       FnWall => Refl
       FnEpochDay => Refl
       FnDateOfEpochDay => Refl
       FnEpoch ResolutionMicros => Refl
       FnEpoch ResolutionMillis => Refl
       FnPointIn => Refl
       FnAllen => Refl
       FnRangeOf => Refl
       FnPlusMillis => Refl
       FnUtcHour => Refl
       FnFramedSha256 => Refl
       FnShard => Refl
       FnSumDigest => Refl
       FnHmacSha256 => Refl
       FnHex => Refl
    )

||| AggregateFn's words.
public export
aggregateWords : Words AggregateFn
aggregateWords =
  MkWords (descTs "AggregateFn" []) (descTsName "aggregateFns") [AggregateSum, AggregateMean, AggregateMin, AggregateMax]
    (\x => case x of
       AggregateSum => "sum"
       AggregateMean => "mean"
       AggregateMin => "min"
       AggregateMax => "max"
    )
    (\x => case x of
       AggregateSum => Refl
       AggregateMean => Refl
       AggregateMin => Refl
       AggregateMax => Refl
    )

||| Direction's words.
public export
directionWords : Words Direction
directionWords =
  MkWords (descTs "Direction" []) (descTsName "directions") [Ascending, Descending]
    (\x => case x of
       Ascending => "asc"
       Descending => "desc"
    )
    (\x => case x of
       Ascending => Refl
       Descending => Refl
    )

||| PageForm's words.
public export
pageFormWords : Words PageForm
pageFormWords =
  MkWords (descTs "PageForm" []) (descTsName "pageForms") [PageKeyset, PageBidirectional, PagePositioned]
    (\x => case x of
       PageKeyset => "keyset"
       PageBidirectional => "bidirectional"
       PagePositioned => "positioned"
    )
    (\x => case x of
       PageKeyset => Refl
       PageBidirectional => Refl
       PagePositioned => Refl
    )

||| Cardinality's words.
public export
cardinalityWords : Words Cardinality
cardinalityWords =
  MkWords
    (descTs "Cardinality"
      [ "How many tuples a read answers: `many`, any number; `nonEmpty`, at least one; `one`, exactly one. `nonEmpty` and"
      , "`one` are proved where the read is compiled, never checked when it runs: at least one by a chain of inclusion laws"
      , "from a driver row whose existence the call's own structure premises (a den task's input row) to every atom the"
      , "read reads, and at most one by keys its parameters and the driver bind. A read not so proved is refused." ])
    (descTsName "cardinalities")
    [Many, AtLeastOne, One]
    (\x => case x of
       Many => "many"
       One => "one"
       AtLeastOne => "nonEmpty"
    )
    (\x => case x of
       Many => Refl
       One => Refl
       AtLeastOne => Refl
    )

||| Disclosure's words.
public export
disclosureWords : Words Disclosure
disclosureWords =
  MkWords (descTs "Disclosure" []) (descTsName "disclosures") [Hidden, Disclosed]
    (\x => case x of
       Hidden => "hidden"
       Disclosed => "disclosed"
    )
    (\x => case x of
       Hidden => Refl
       Disclosed => Refl
    )

||| MonoidDesc's words.
public export
monoidWords : Words MonoidDesc
monoidWords =
  MkWords
    (descTs "Monoid" ["The closed monoids a fold combines by: count adds one per member, sum its value, max keeps the greater."])
    (descTsName "monoids")
    [MonoidCount, MonoidSum, MonoidMax]
    (\x => case x of
       MonoidCount => "count"
       MonoidSum => "sum"
       MonoidMax => "max"
    )
    (\x => case x of
       MonoidCount => Refl
       MonoidSum => Refl
       MonoidMax => Refl
    )

||| MaxGrowthDesc's words.
public export
maxGrowthWords : Words MaxGrowthDesc
maxGrowthWords =
  MkWords
    (descTs "MaxGrowth"
      [ "The asymptotic growth class ceiling declared by an action budget (`g.actionBudget`):"
      , "`const`, `log`, `outputSeek`, `linear`, `logLinear`, or `superLinear`." ])
    (descTsName "maxGrowths")
    [BudgetConst, BudgetLog, BudgetOutputSeek, BudgetLinear, BudgetLogLinear, BudgetSuperLinear]
    (\x => case x of
       BudgetConst => "const"
       BudgetLog => "log"
       BudgetOutputSeek => "outputSeek"
       BudgetLinear => "linear"
       BudgetLogLinear => "logLinear"
       BudgetSuperLinear => "superLinear"
    )
    (\x => case x of
       BudgetConst => Refl
       BudgetLog => Refl
       BudgetOutputSeek => Refl
       BudgetLinear => Refl
       BudgetLogLinear => Refl
       BudgetSuperLinear => Refl
    )

||| LockScopeDesc's words.
public export
lockScopeWords : Words LockScopeDesc
lockScopeWords =
  MkWords
    (descTs "LockScope"
      [ "The advisory lock scope ceiling declared by an action budget (`g.actionBudget`):"
      , "`keyedOnly` forbids any whole-table `RelationLock` in `RobustPlan`; `allowWholeRelation` permits one." ])
    (descTsName "lockScopes")
    [LockKeyedOnly, LockAllowWholeRelation]
    (\x => case x of
       LockKeyedOnly => "keyedOnly"
       LockAllowWholeRelation => "allowWholeRelation"
    )
    (\x => case x of
       LockKeyedOnly => Refl
       LockAllowWholeRelation => Refl
    )

||| FirstInsert's words.
public export
firstInsertWords : Words FirstInsert
firstInsertWords =
  MkWords (descTs "FirstInsert" []) (descTsName "firstInserts") [FirstInsertWriteOnce, FirstInsertAny]
    (\x => case x of
       FirstInsertWriteOnce => "writeOnce"
       FirstInsertAny => "any"
    )
    (\x => case x of
       FirstInsertWriteOnce => Refl
       FirstInsertAny => Refl
    )

||| Language's words.
public export
languageWords : Words Language
languageWords =
  MkWords (descTs "Language" []) (descTsName "languages") [LanguageSql, LanguagePlpgsql]
    (\x => case x of
       LanguageSql => "sql"
       LanguagePlpgsql => "plpgsql"
    )
    (\x => case x of
       LanguageSql => Refl
       LanguagePlpgsql => Refl
    )

||| Volatility's words.
public export
volatilityWords : Words Volatility
volatilityWords =
  MkWords (descTs "Volatility" []) (descTsName "volatilities") [VolatilityImmutable, VolatilityStable, VolatilityVolatile]
    (\x => case x of
       VolatilityImmutable => "immutable"
       VolatilityStable => "stable"
       VolatilityVolatile => "volatile"
    )
    (\x => case x of
       VolatilityImmutable => Refl
       VolatilityStable => Refl
       VolatilityVolatile => Refl
    )

||| ChangeOp's words.
public export
changeOpWords : Words ChangeOp
changeOpWords =
  MkWords (descTs "ChangeOp" []) (descTsName "changeOps") [ChangeInsert, ChangePut, ChangeUpdate, ChangeDelete]
    (\x => case x of
       ChangeInsert => "insert"
       ChangePut => "put"
       ChangeUpdate => "update"
       ChangeDelete => "delete"
    )
    (\x => case x of
       ChangeInsert => Refl
       ChangePut => Refl
       ChangeUpdate => Refl
       ChangeDelete => Refl
    )

||| ProgramMode's words.
public export
programModeWords : Words ProgramMode
programModeWords =
  MkWords (descTs "ProgramMode" []) (descTsName "programModes") [ModeCall, ModeLoad]
    (\x => case x of
       ModeCall => "call"
       ModeLoad => "load"
    )
    (\x => case x of
       ModeCall => Refl
       ModeLoad => Refl
    )

||| ExpectedStatus's words.
public export
expectedStatusWords : Words ExpectedStatus
expectedStatusWords =
  MkWords
    (descTs "ExpectedStatus"
      [ "The HTTP status an endpoint answers when an expected constraint fires: \"200\" for a regular outcome arm"
      , "(`{ tag: \"<arm>\" }`), or a 4xx refusal status (`{ _tag: \"ExpectedRefusal\", code, constraint }`)." ])
    (descTsName "expectedStatuses")
    [ExpectedOk, ExpectedForbidden, ExpectedNotFound, ExpectedConflict, ExpectedPreconditionFailed, ExpectedUnprocessable]
    (\x => case x of
       ExpectedOk => "200"
       ExpectedForbidden => "403"
       ExpectedNotFound => "404"
       ExpectedConflict => "409"
       ExpectedPreconditionFailed => "412"
       ExpectedUnprocessable => "422"
    )
    (\x => case x of
       ExpectedOk => Refl
       ExpectedForbidden => Refl
       ExpectedNotFound => Refl
       ExpectedConflict => Refl
       ExpectedPreconditionFailed => Refl
       ExpectedUnprocessable => Refl
    )

||| ArmPolarity's words.
public export
armPolarityWords : Words ArmPolarity
armPolarityWords =
  MkWords
    (descTs "ArmPolarity"
      [ "When a pre-state outcome arm fires: \"present\" when its body yields a tuple, \"absent\" when it yields none." ])
    (descTsName "armPolarities")
    [WhenPresent, WhenAbsent]
    (\x => case x of
       WhenPresent => "present"
       WhenAbsent => "absent"
    )
    (\x => case x of
       WhenPresent => Refl
       WhenAbsent => Refl
    )

||| RefusalStatus's words.
public export
refusalStatusWords : Words RefusalStatus
refusalStatusWords =
  MkWords
    (descTs "RefusalStatus"
      [ "The HTTP 4xx refusal status a refused outcome arm answers on an endpoint." ])
    (descTsName "refusalStatuses")
    [RefusalForbidden, RefusalNotFound, RefusalConflict, RefusalPreconditionFailed, RefusalUnprocessable]
    (\x => case x of
       RefusalForbidden => "403"
       RefusalNotFound => "404"
       RefusalConflict => "409"
       RefusalPreconditionFailed => "412"
       RefusalUnprocessable => "422"
    )
    (\x => case x of
       RefusalForbidden => Refl
       RefusalNotFound => Refl
       RefusalConflict => Refl
       RefusalPreconditionFailed => Refl
       RefusalUnprocessable => Refl
    )

||| Visibility's words.
public export
visibilityWords : Words Visibility
visibilityWords =
  MkWords (descTs "Visibility" ["Who may call a tool: the model, the views, or both."]) (descTsName "visibilities")
    [VisibleModel, VisibleApp, VisibleBoth]
    (\x => case x of
       VisibleModel => "model"
       VisibleApp => "app"
       VisibleBoth => "both"
    )
    (\x => case x of
       VisibleModel => Refl
       VisibleApp => Refl
       VisibleBoth => Refl
    )

||| Border's words.
public export
borderWords : Words Border
borderWords =
  MkWords (descTs "Border" []) (descTsName "borders") [BorderPrefers, BorderNone]
    (\x => case x of
       BorderPrefers => "prefers"
       BorderNone => "none"
    )
    (\x => case x of
       BorderPrefers => Refl
       BorderNone => Refl
    )

||| Apps's words.
public export
appsWords : Words Apps
appsWords =
  MkWords (descTs "Apps" []) (descTsName "appsModes") [AppsReads, AppsReadsAndWrites]
    (\x => case x of
       AppsReads => "reads"
       AppsReadsAndWrites => "readsAndWrites"
    )
    (\x => case x of
       AppsReads => Refl
       AppsReadsAndWrites => Refl
    )

||| Method's words.
public export
methodWords : Words Method
methodWords =
  MkWords (descTs "Method" []) (descTsName "methods") [MethodGet, MethodPost, MethodPut, MethodPatch, MethodDelete]
    (\x => case x of
       MethodGet => "GET"
       MethodPost => "POST"
       MethodPut => "PUT"
       MethodPatch => "PATCH"
       MethodDelete => "DELETE"
    )
    (\x => case x of
       MethodGet => Refl
       MethodPost => Refl
       MethodPut => Refl
       MethodPatch => Refl
       MethodDelete => Refl
    )

||| SuccessStatus's words.
public export
successStatusWords : Words SuccessStatus
successStatusWords =
  MkWords (descTs "SuccessStatus" []) (descTsName "successStatuses") [Status200, Status201, Status202, Status204]
    (\x => case x of
       Status200 => "200"
       Status201 => "201"
       Status202 => "202"
       Status204 => "204"
    )
    (\x => case x of
       Status200 => Refl
       Status201 => Refl
       Status202 => Refl
       Status204 => Refl
    )

||| Resolution's words.
public export
resolutionWords : Words Resolution
resolutionWords =
  MkWords (descTs "Resolution" []) (descTsName "resolutions") [ResolutionMillis, ResolutionMicros]
    (\x => case x of
       ResolutionMillis => "millis"
       ResolutionMicros => "micros"
    )
    (\x => case x of
       ResolutionMillis => Refl
       ResolutionMicros => Refl
    )

||| ConflictEnd's words.
public export
conflictEndWords : Words ConflictEnd
conflictEndWords =
  MkWords (descTs "ConflictEnd" []) (descTsName "conflictEnds") [ConflictDone, ConflictFailed]
    (\x => case x of
       ConflictDone => "done"
       ConflictFailed => "failed"
    )
    (\x => case x of
       ConflictDone => Refl
       ConflictFailed => Refl
    )

||| SpawnOf's words.
public export
spawnOfWords : Words SpawnOf
spawnOfWords =
  MkWords (descTs "SpawnOf" []) (descTsName "spawnOfs") [OfInput, OfOutput]
    (\x => case x of
       OfInput => "input"
       OfOutput => "output"
    )
    (\x => case x of
       OfInput => Refl
       OfOutput => Refl
    )

||| Contended's words.
public export
contendedWords : Words Contended
contendedWords =
  MkWords (descTs "Contended" []) (descTsName "contentions") [ContendedSkip, ContendedWait]
    (\x => case x of
       ContendedSkip => "skip"
       ContendedWait => "wait"
    )
    (\x => case x of
       ContendedSkip => Refl
       ContendedWait => Refl
    )

------------------------------------------------------------------------------------------------------------------------
-- Spec shorthands
------------------------------------------------------------------------------------------------------------------------

public export
nameS : {v : Stratum} -> Spec v Name
nameS = SLeaf LName

public export
textS : {v : Stratum} -> Spec v String
textS = SLeaf LText

public export
pgTextS : {v : Stratum} -> Spec v PgText
pgTextS = SLeaf LPgText

public export
wordingS : {v : Stratum} -> Spec v Wording
wordingS = SLeaf LWording

public export
intS : {v : Stratum} -> Spec v SafeInt
intS = SLeaf LSafeInt

public export
positiveS : {v : Stratum} -> Spec v PositiveInt
positiveS = SLeaf LPositive

public export
safeNatS : {v : Stratum} -> Spec v SafeNat
safeNatS = SLeaf LSafeNat

public export
word : {v : Stratum} -> {a : Type} -> Words a -> Spec v a
word w = SLeaf (LWord w)

public export
knot : {v : Stratum} -> (k : Knot) -> Spec v (KnotTy k)
knot k = SKnot k

public export
setOf : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (List a)
setOf = SList Set

public export
seqOf : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (List a)
seqOf = SList Sequence

public export
set1 : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (NonEmpty a)
set1 = SList1 Set

public export
seq1 : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (NonEmpty a)
seq1 = SList1 Sequence

||| The arm's `kind`, then the members after it.
public export
kind : {v : Stratum} -> {ts : List Type} -> Fields v NoKind ts -> Fields v WithKind ts
kind = FKind

public export
none : {v : Stratum} -> Fields v NoKind []
none = FNil

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Types (knots)
------------------------------------------------------------------------------------------------------------------------

public export
precisionAnyA : ArmSpec Inner NumericPrecisionDesc []
precisionAnyA = arm "any" (kind none) (\[] => PrecisionAny)

public export
precisionIntegralA : ArmSpec Inner NumericPrecisionDesc []
precisionIntegralA = arm "integral" (kind none) (\[] => PrecisionIntegral)

public export
precisionFixedA : ArmSpec Inner NumericPrecisionDesc [SafeInt, SafeInt]
precisionFixedA = arm "fixed" (kind $ member "precision" intS $ member "scale" intS none) (\[p, s] => PrecisionFixed p s)

public export
bytesUnboundedA : ArmSpec Inner ByteBoundDesc []
bytesUnboundedA = arm "unbounded" (kind none) (\[] => BytesUnbounded)

public export
bytesAtMostA : ArmSpec Inner ByteBoundDesc [SafeInt]
bytesAtMostA = arm "atMost" (member "bytes" intS $ kind none) (\[b] => BytesAtMost b)

||| keyTextBytes: the bytes a B-tree entry leaves beside `fields`, an ordered list (a field may repeat).
public export
bytesBesideA : ArmSpec Inner ByteBoundDesc [NonEmpty TypeDesc]
bytesBesideA = arm "beside" (member "fields" (seq1 (knot KType)) $ kind none) (\[fs] => BytesBeside fs)

public export
contentOpaqueA : ArmSpec Inner ByteContent []
contentOpaqueA = arm "opaque" (kind none) (\[] => ContentOpaque)

public export
contentUtf8A : ArmSpec Inner ByteContent []
contentUtf8A = arm "utf8" (kind none) (\[] => ContentUtf8)

public export
subsetEveryA : ArmSpec Inner EnumSubsetDesc []
subsetEveryA = arm "every" (kind none) (\[] => SubsetEvery)

public export
subsetSomeA : ArmSpec Inner EnumSubsetDesc [NonEmpty Name]
subsetSomeA = arm "some" (kind $ member "values" (set1 nameS) none) (\[vs] => SubsetSome vs)

public export
patternF : Fields Inner NoKind [PatternFlags, PatternSource]
patternF = member "flags" (SLeaf LPatternFlags) $ member "source" (SLeaf LPatternSource) none

||| A scalar kind's arm: its text is its tag.
public export
scalarWire : ScalarKind -> WireName
scalarWire ScalarBool = wire "bool"
scalarWire ScalarInt2 = wire "int2"
scalarWire ScalarInt4 = wire "int4"
scalarWire ScalarInt8 = wire "int8"
scalarWire ScalarNatural = wire "natural"
scalarWire ScalarFloat4 = wire "float4"
scalarWire ScalarFloat8 = wire "float8"
scalarWire ScalarMoney = wire "money"
scalarWire ScalarDate = wire "date"
scalarWire ScalarTimestamp = wire "timestamp"
scalarWire ScalarUuid = wire "uuid"
scalarWire ScalarSha256 = wire "sha256"
scalarWire ScalarInet = wire "inet"
scalarWire ScalarCidr = wire "cidr"

||| The scalar types' arms, written in the TypeScript statement as one arm whose `kind` is a ScalarKind.
public export
scalarKindGroup : ArmGroup
scalarKindGroup = TagGroup (descTs "ScalarKind" []) (descTsName "scalarKinds")

||| A scalar type's arm: its tag, no member beside `kind`, for every scalar alike.
public export
scalarA : (k : ScalarKind) -> ArmSpec Inner TypeDesc []
scalarA k = MkArm (scalarWire k) (kind none) (\[] => TypeScalar k) (InGroup scalarKindGroup)

public export
typeNumericA : ArmSpec Inner TypeDesc [NumericPrecisionDesc]
typeNumericA = arm "numeric" (kind $ member "precision" (knot KNumericPrecision) none) (\[p] => TypeNumeric p)

public export
typeTextA : ArmSpec Inner TypeDesc [ByteBoundDesc, List PatternDesc]
typeTextA = arm "text" (member "bytes" (knot KByteBound) $ kind $ member "patterns" (setOf (knot KPattern)) none)
  (\[b, ps] => TypeText ps b)

public export
typeRangeA : ArmSpec Inner TypeDesc [TypeDesc]
typeRangeA = arm "range" (member "endpoint" (knot KType) $ kind none) (\[e] => TypeRange e)

public export
typeVectorA : ArmSpec Inner TypeDesc [SafeInt]
typeVectorA = arm "vector" (member "dimensions" intS $ kind none) (\[d] => TypeVector d)

public export
typeByteaA : ArmSpec Inner TypeDesc [ByteBoundDesc, ByteContent]
typeByteaA = arm "bytea" (member "bytes" (knot KByteBound) $ member "content" (knot KByteContent) $ kind none)
  (\[b, c] => TypeBytea b c)

public export
typeSearchA : ArmSpec Inner TypeDesc [SearchConfig]
typeSearchA = arm "search" (member "configuration" (word searchWords) $ kind none) (\[c] => TypeSearch c)

public export
typeRefinementA : ArmSpec Inner TypeDesc [Name]
typeRefinementA = arm "refinement" (kind $ member "name" nameS none) (\[n] => TypeRefinement n)

public export
typeSumA : ArmSpec Inner TypeDesc [Name]
typeSumA = arm "sum" (kind $ member "name" nameS none) (\[n] => TypeSum n)

public export
typeEnumA : ArmSpec Inner TypeDesc [Name, EnumSubsetDesc]
typeEnumA = arm "enum" (kind $ member "name" nameS $ member "only" (knot KEnumSubset) none) (\[n, o] => TypeEnum n o)

public export
typeSetA : ArmSpec Inner TypeDesc [Name]
typeSetA = arm "set" (member "enumeration" nameS $ kind none) (\[e] => TypeSet e)

public export
typePatternA : ArmSpec Inner TypeDesc [List MatchFlag]
typePatternA = arm "pattern" (member "flags" (setOf (word matchFlagWords)) $ kind none) (\[f] => TypePattern f)

public export
typeInferredA : ArmSpec Inner TypeDesc []
typeInferredA = arm "inferred" (kind none) (\[] => TypeInferred)

public export
attributeF : Fields Inner NoKind [Name, TypeDesc]
attributeF = member "name" nameS $ member "type" (knot KType) none

------------------------------------------------------------------------------------------------------------------------
-- 2.5 Expressions (knots)
------------------------------------------------------------------------------------------------------------------------

public export
valueTextA : ArmSpec Inner ValueDesc [PgText]
valueTextA = arm "text" (kind $ member "text" pgTextS none) (\[t] => ValueText t)

public export
valueIntegerA : ArmSpec Inner ValueDesc [IntegerText]
valueIntegerA = arm "integer" (member "integer" (SLeaf LIntegerText) $ kind none) (\[i] => ValueInteger i)

public export
valueDecimalA : ArmSpec Inner ValueDesc [DecimalText]
valueDecimalA = arm "decimal" (member "decimal" (SLeaf LDecimalText) $ kind none) (\[d] => ValueDecimal d)

public export
valueBooleanA : ArmSpec Inner ValueDesc [Bool]
valueBooleanA = arm "boolean" (member "boolean" (SLeaf LBool) $ kind none) (\[b] => ValueBoolean b)

public export
valueTypedA : ArmSpec Inner ValueDesc [String, TypeDesc]
valueTypedA = arm "typed" (kind $ member "text" textS $ member "type" (knot KType) none) (\[x, t] => ValueTyped t x)

||| An expression arm of one attribute name.
public export
attributeOnly : {a : Type} -> (s : String) -> {auto 0 ok : isWireName s = True} -> (Name -> a) -> ArmSpec Inner a [Name]
attributeOnly s f = arm s (member "attribute" nameS $ kind none) (\[n] => f n)

public export
exprAttributeA : ArmSpec Inner ExprDesc [SafeNat, Name]
exprAttributeA = arm "attribute" (member "atom" (SLeaf LSafeNat) $ member "attribute" nameS $ kind none)
  (\[a, n] => ExprAttribute a n)

public export
exprOuterA : ArmSpec Inner ExprDesc [Name]
exprOuterA = attributeOnly "outer" ExprOuter

public export
exprParamA : ArmSpec Inner ExprDesc [Name]
exprParamA = arm "param" (kind $ member "name" nameS none) (\[n] => ExprParam n)

public export
exprClaimA : ArmSpec Inner ExprDesc [Name, Name]
exprClaimA = arm "claim" (member "attribute" nameS $ member "claims" nameS $ kind none) (\[a, c] => ExprClaim c a)

public export
exprValueA : ArmSpec Inner ExprDesc []
exprValueA = arm "value" (kind none) (\[] => ExprValue)

public export
exprFieldA : ArmSpec Inner ExprDesc [Name]
exprFieldA = attributeOnly "field" ExprField

public export
exprRowA : ArmSpec Inner ExprDesc [Name]
exprRowA = attributeOnly "row" ExprRow

public export
exprInputA : ArmSpec Inner ExprDesc [Name]
exprInputA = attributeOnly "input" ExprInput

public export
exprOutputA : ArmSpec Inner ExprDesc [Name]
exprOutputA = attributeOnly "output" ExprOutput

public export
exprElementA : ArmSpec Inner ExprDesc []
exprElementA = arm "element" (kind none) (\[] => ExprElement)

public export
exprElementAttributeA : ArmSpec Inner ExprDesc [Name]
exprElementAttributeA = attributeOnly "elementAttribute" ExprElementAttribute

public export
exprTransactionTimeA : ArmSpec Inner ExprDesc []
exprTransactionTimeA = arm "transactionTime" (kind none) (\[] => ExprTransactionTime)

public export
exprLiteralA : ArmSpec Inner ExprDesc [ValueDesc]
exprLiteralA = arm "literal" (kind $ member "value" (knot KValue) none) (\[v] => ExprLiteral v)

public export
exprComputeA : ArmSpec Inner ExprDesc [List ExprDesc, ComputeFn]
exprComputeA = arm "compute" (member "args" (seqOf (knot KExpr)) $ member "fn" (word computeWords) $ kind none)
  (\[as, f] => ExprCompute f as)

public export
exprCompareA : ArmSpec Inner ExprDesc [ExprDesc, CompareOp, ExprDesc]
exprCompareA = arm "compare" (kind $ member "left" (knot KExpr) $ member "op" (word compareWords) $ member "right" (knot KExpr) none)
  (\[l, o, r] => ExprCompare o l r)

public export
exprAndA : ArmSpec Inner ExprDesc [NonEmpty ExprDesc]
exprAndA = arm "and" (member "args" (set1 (knot KExpr)) $ kind none) (\[as] => ExprAnd as)

public export
exprOrA : ArmSpec Inner ExprDesc [NonEmpty ExprDesc]
exprOrA = arm "or" (member "args" (set1 (knot KExpr)) $ kind none) (\[as] => ExprOr as)

public export
exprNotA : ArmSpec Inner ExprDesc [ExprDesc]
exprNotA = arm "not" (member "arg" (knot KExpr) $ kind none) (\[a] => ExprNot a)

public export
exprCondA : ArmSpec Inner ExprDesc [ExprDesc, ExprDesc, ExprDesc]
exprCondA = arm "cond" (kind $ member "pred" (knot KExpr) $ member "whenFalse" (knot KExpr) $ member "whenTrue" (knot KExpr) none)
  (\[p, f, t] => ExprCond p t f)

public export
exprBetweenA : ArmSpec Inner ExprDesc [ExprDesc, ExprDesc, ExprDesc]
exprBetweenA = arm "between" (member "arg" (knot KExpr) $ member "high" (knot KExpr) $ kind $ member "low" (knot KExpr) none)
  (\[a, h, l] => ExprBetween a l h)

public export
exprInA : ArmSpec Inner ExprDesc [ExprDesc, NonEmpty ValueDesc]
exprInA = arm "in" (member "arg" (knot KExpr) $ kind $ member "values" (set1 (knot KValue)) none) (\[a, vs] => ExprIn a vs)

public export
exprCastA : ArmSpec Inner ExprDesc [ExprDesc, TypeDesc]
exprCastA = arm "cast" (member "arg" (knot KExpr) $ kind $ member "to" (knot KType) none) (\[a, t] => ExprCast t a)

public export
exprSemijoinA : ArmSpec Inner ExprDesc [List BindingDesc, SourceDesc]
exprSemijoinA = arm "semijoin" (member "bindings" (setOf (knot KBinding)) $ kind $ member "source" (knot KSource) none)
  (\[bs, s] => ExprSemijoin s bs)

public export
exprAntijoinA : ArmSpec Inner ExprDesc [List BindingDesc, SourceDesc]
exprAntijoinA = arm "antijoin" (member "bindings" (setOf (knot KBinding)) $ kind $ member "source" (knot KSource) none)
  (\[bs, s] => ExprAntijoin s bs)

public export
exprCallA : ArmSpec Inner ExprDesc [List ArgumentDesc, Name]
exprCallA = arm "call" (member "args" (setOf (knot KArgument)) $ member "function" nameS $ kind none)
  (\[as, f] => ExprCall f as)

public export
exprConstantAtA : ArmSpec Inner ExprDesc [Name, NonEmpty ExprDesc, Name]
exprConstantAtA =
  arm "constantAt" (member "attribute" nameS $ member "key" (seq1 (knot KExpr)) $ kind $ member "relation" nameS none)
    (\[a, k, r] => ExprConstantAt r a k)

public export
exprConstantHasA : ArmSpec Inner ExprDesc [NonEmpty ExprDesc, Name]
exprConstantHasA = arm "constantHas" (member "key" (seq1 (knot KExpr)) $ kind $ member "relation" nameS none)
  (\[k, r] => ExprConstantHas r k)

public export
exprSumTagA : ArmSpec Inner ExprDesc [ExprDesc]
exprSumTagA = arm "sumTag" (member "arg" (knot KExpr) $ kind none) (\[a] => ExprSumTag a)

public export
exprSumAttributeA : ArmSpec Inner ExprDesc [ExprDesc, Name, Name]
exprSumAttributeA = arm "sumAttribute" (member "arg" (knot KExpr) $ member "attribute" nameS $ kind $ member "tag" nameS none)
  (\[a, n, t] => ExprSumAttribute a t n)

public export
exprSumMakeA : ArmSpec Inner ExprDesc [List ArgumentDesc, Name, Name]
exprSumMakeA = arm "sumMake" (member "attributes" (setOf (knot KArgument)) $ kind $ member "sum" nameS $ member "tag" nameS none)
  (\[as, s, t] => ExprSumMake s t as)

public export
exprCasesA : ArmSpec Inner ExprDesc [NonEmpty CaseArmDesc, ExprDesc]
exprCasesA = arm "cases" (member "arms" (set1 (knot KCaseArm)) $ kind $ member "subject" (knot KExpr) none)
  (\[as, s] => ExprCases s as)

public export
bindingF : Fields Inner NoKind [Name, ExprDesc]
bindingF = member "attribute" nameS $ member "value" (knot KExpr) none

public export
argumentF : Fields Inner NoKind [Name, ExprDesc]
argumentF = member "name" nameS $ member "value" (knot KExpr) none

public export
caseArmF : Fields Inner NoKind [Name, ExprDesc]
caseArmF = member "tag" nameS $ member "value" (knot KExpr) none

public export
rowsArgumentF : Fields Inner NoKind [Name, RelationExprDesc]
rowsArgumentF = member "name" nameS $ member "value" (knot KRelation) none

public export
sourceRelationA : ArmSpec Inner SourceDesc [Name]
sourceRelationA = arm "relation" (kind $ member "name" nameS none) (\[n] => SourceRelation n)

public export
sourceQueryA : ArmSpec Inner SourceDesc [List ArgumentDesc, Name, List RowsArgumentDesc]
sourceQueryA =
  arm "query" (member "bind" (setOf (knot KArgument)) $ kind $ member "name" nameS $ member "rows" (setOf (knot KRowsArgument)) none)
    (\[bs, n, rs] => SourceQuery n bs rs)

public export
sourceRelationParamA : ArmSpec Inner SourceDesc [Name]
sourceRelationParamA = arm "relationParam" (kind $ member "name" nameS none) (\[n] => SourceRelationParam n)

public export
sourceLetA : ArmSpec Inner SourceDesc [Name]
sourceLetA = arm "let" (kind $ member "name" nameS none) (\[n] => SourceLet n)

public export
sourceSelfA : ArmSpec Inner SourceDesc []
sourceSelfA = arm "self" (kind none) (\[] => SourceSelf)

public export
sourceCallA : ArmSpec Inner SourceDesc [List ArgumentDesc, Name]
sourceCallA = arm "call" (member "args" (setOf (knot KArgument)) $ member "function" nameS $ kind none)
  (\[as, f] => SourceCall f as)

public export
separatorS : {v : Stratum} -> Spec v Separator
separatorS = SLeaf LSeparator

||| The set-returning builtins' arms, written in the TypeScript statement as a union of their own.
public export
builtinSourceGroup : ArmGroup
builtinSourceGroup = UnionGroup $ descTs "BuiltinSource"
  [ "A set-returning builtin, its heading its PostgreSQL function's row type (`at` an int8 place from 0, a piece of text"
  , "a text), each argument a term over the atoms before it: `rest` {rest}, `split` {at, piece}, `splitLast` {before,"
  , "after}, `tokens` {at, token}, `series` {at}. A separator is one Unicode scalar value but U+0000." ]

public export
sourceRestA : ArmSpec Inner SourceDesc [ExprDesc, ExprDesc]
sourceRestA = armIn builtinSourceGroup "rest" (kind $ member "prefix" (knot KExpr) $ member "text" (knot KExpr) none)
  (\[p, t] => SourceBuiltin (BuiltinRest t p))

public export
sourceSeriesA : ArmSpec Inner SourceDesc [ExprDesc, ExprDesc]
sourceSeriesA = armIn builtinSourceGroup "series" (member "high" (knot KExpr) $ kind $ member "low" (knot KExpr) none)
  (\[h, l] => SourceBuiltin (BuiltinSeries l h))

public export
sourceSplitA : ArmSpec Inner SourceDesc [Separator, ExprDesc]
sourceSplitA = armIn builtinSourceGroup "split" (kind $ member "separator" separatorS $ member "text" (knot KExpr) none)
  (\[s, t] => SourceBuiltin (BuiltinSplit t s))

public export
sourceSplitLastA : ArmSpec Inner SourceDesc [Separator, ExprDesc]
sourceSplitLastA = armIn builtinSourceGroup "splitLast" (kind $ member "separator" separatorS $ member "text" (knot KExpr) none)
  (\[s, t] => SourceBuiltin (BuiltinSplitLast t s))

public export
sourceTokensA : ArmSpec Inner SourceDesc [ExprDesc]
sourceTokensA = armIn builtinSourceGroup "tokens" (kind $ member "text" (knot KExpr) none) (\[t] => SourceBuiltin (BuiltinTokens t))

public export
sourceAddedA : ArmSpec Inner SourceDesc [Name]
sourceAddedA = armDoc "added"
  [ "The tuples of `relation` now that were not in it before the call: in a stratum's changes and lets, now is the"
  , "state the strata before it left; in a read-back, the state after the last." ]
  (kind $ member "relation" nameS none) (\[r] => SourceAdded r)

public export
sourceSumArmA : ArmSpec Inner SourceDesc [ExprDesc, Name]
sourceSumArmA = armDoc "sumArm"
  [ "One arm of a sum cell read as rows: the arm's fields, one row where `cell` (a term over the atoms before it) is in"
  , "the arm `tag`, none where it is in another." ]
  (member "cell" (knot KExpr) $ kind $ member "tag" nameS none) (\[c, t] => SourceSumArm c t)

public export
sourceRequestA : ArmSpec Inner SourceDesc [Name]
sourceRequestA = armDoc "request"
  [ "A den root's request relation, by the root itself: den's expansion resolves it, in the reader's layer, to the"
  , "relation of the one flow declaring the root." ]
  (kind $ member "root" nameS none) (\[r] => SourceRequest r)

public export
sourceRequestSequenceA : ArmSpec Inner SourceDesc [Name, Name]
sourceRequestSequenceA = armDoc "requestSequence"
  [ "A den root's request sequence relation of its input sequence field `field`, by the root itself (den's expansion"
  , "resolves it)." ]
  (member "field" nameS $ kind $ member "root" nameS none) (\[f, r] => SourceRequestSequence r f)

------------------------------------------------------------------------------------------------------------------------
-- 2.6 Relation expressions (knots)
------------------------------------------------------------------------------------------------------------------------

public export
headTermA : ArmSpec Inner HeadDesc [ExprDesc]
headTermA = arm "term" (kind $ member "value" (knot KExpr) none) (\[v] => HeadTerm v)

public export
headCountA : ArmSpec Inner HeadDesc []
headCountA = arm "count" (kind none) (\[] => HeadCount)

public export
headCountNaturalA : ArmSpec Inner HeadDesc []
headCountNaturalA = arm "countNatural" (kind none) (\[] => HeadCountNatural)

public export
headAggregateA : ArmSpec Inner HeadDesc [ExprDesc, AggregateFn]
headAggregateA = arm "aggregate" (member "arg" (knot KExpr) $ member "fn" (word aggregateWords) $ kind none)
  (\[a, f] => HeadAggregate f a)

public export
projectedF : Fields Inner NoKind [HeadDesc, Name]
projectedF = member "head" (knot KHead) $ member "name" nameS none

public export
atomF : Fields Inner NoKind [List BindingDesc, SourceDesc]
atomF = member "bindings" (setOf (knot KBinding)) $ member "source" (knot KSource) none

public export
ruleF : Fields Inner NoKind [List AtomDesc, NonEmpty ProjectedDesc, List ExprDesc]
ruleF = member "atoms" (seqOf (knot KAtom)) $ member "projection" (set1 (knot KProjected)) $
        member "selection" (setOf (knot KExpr)) none

public export
orderingF : Fields Inner NoKind [Name, Direction]
orderingF = member "attribute" nameS $ member "direction" (word directionWords) none

public export
countLiteralA : ArmSpec Inner CountDesc [SafeInt]
countLiteralA = arm "literal" (member "count" intS $ kind none) (\[n] => CountLiteral n)

public export
countParamA : ArmSpec Inner CountDesc [Name]
countParamA = arm "param" (kind $ member "name" nameS none) (\[n] => CountParam n)

public export
relRulesA : ArmSpec Inner RelationExprDesc [NonEmpty RuleDesc]
relRulesA = arm "rules" (member "arms" (set1 (knot KRule)) $ kind none) (\[rs] => RelRules rs)

||| A constant relation: its heading a set, each tuple's values in the heading's canonical order.
public export
relValuesA : ArmSpec Inner RelationExprDesc [ValuesBody]
relValuesA = arm "values" FValues (\[MkValuesBody h ok ts] => RelValues h ok ts)

public export
relRecursiveA : ArmSpec Inner RelationExprDesc [NonEmpty RuleDesc, NonEmpty AttributeDesc, NonEmpty RuleDesc]
relRecursiveA =
  arm "recursive" (member "base" (set1 (knot KRule)) $ member "heading" (set1 (knot KAttribute)) $
                   member "inductive" (set1 (knot KRule)) $ kind none)
    (\[b, h, i] => RelRecursive h b i)

public export
relNestA : ArmSpec Inner RelationExprDesc [Cardinality, RelationExprDesc, RelationExprDesc, Name]
relNestA =
  arm "nest" (member "cardinality" (word cardinalityWords) $ member "child" (knot KRelation) $
              member "input" (knot KRelation) $ kind $ member "name" nameS none)
    (\[c, ch, i, n] => RelNest i n c ch)

public export
relOrderA : ArmSpec Inner RelationExprDesc [NonEmpty OrderingDesc, RelationExprDesc]
relOrderA = arm "order" (member "by" (seq1 (knot KOrdering)) $ member "input" (knot KRelation) $ kind none)
  (\[by, i] => RelOrder i by)

public export
relTakeA : ArmSpec Inner RelationExprDesc [CountDesc, RelationExprDesc]
relTakeA = arm "take" (member "count" (knot KCount) $ member "input" (knot KRelation) $ kind none)
  (\[c, i] => RelTake i c)

public export
relNearestA : ArmSpec Inner RelationExprDesc [Name, CountDesc, RelationExprDesc]
relNearestA = arm "nearest" (member "by" nameS $ member "count" (knot KCount) $ member "input" (knot KRelation) $ kind none)
  (\[by, c, i] => RelNearest i by c)

public export
relPageA : ArmSpec Inner RelationExprDesc [NonEmpty OrderingDesc, PageForm, RelationExprDesc]
relPageA =
  arm "page" (member "by" (seq1 (knot KOrdering)) $ member "form" (word pageFormWords) $
              member "input" (knot KRelation) $ kind none)
    (\[by, f, i] => RelPage i by f)

------------------------------------------------------------------------------------------------------------------------
-- 2.10 Spawns (knots)
------------------------------------------------------------------------------------------------------------------------

public export
spawnOneA : ArmSpec Inner SpawnDesc [List ArgumentDesc, Name]
spawnOneA = arm "one" (member "input" (setOf (knot KArgument)) $ kind $ member "target" nameS none)
  (\[i, t] => SpawnOne t i)

public export
spawnEachA : ArmSpec Inner SpawnDesc [List ArgumentDesc, SpawnOf, Name, Name]
spawnEachA =
  arm "each" (member "input" (setOf (knot KArgument)) $ kind $ member "of" (word spawnOfWords) $
              member "sequence" nameS $ member "target" nameS none)
    (\[i, o, s, t] => SpawnEach o s t i)

public export
spawnByArmA : ArmSpec Inner SpawnDesc [NonEmpty ArmSpawnsDesc, Name]
spawnByArmA = arm "byArm" (member "arms" (set1 (knot KArmSpawns)) $ member "attribute" nameS $ kind none)
  (\[as, a] => SpawnByArm a as)

public export
armSpawnsF : Fields Inner NoKind [List SpawnDesc, Name]
armSpawnsF = member "spawns" (seqOf (knot KSpawn)) $ member "tag" nameS none

------------------------------------------------------------------------------------------------------------------------
-- The knots' shapes
------------------------------------------------------------------------------------------------------------------------

public export
KnotArms : Knot -> List (List Type)
KnotArms KType =
  [ [], [], [], [], [], [], [], [], [], [], [], [], [], []
  , [NumericPrecisionDesc], [ByteBoundDesc, List PatternDesc], [TypeDesc], [SafeInt], [ByteBoundDesc, ByteContent]
  , [SearchConfig], [Name], [Name], [Name, EnumSubsetDesc], [Name], [List MatchFlag], [] ]
KnotArms KNumericPrecision = [[], [], [SafeInt, SafeInt]]
KnotArms KByteBound = [[], [SafeInt], [NonEmpty TypeDesc]]
KnotArms KByteContent = [[], []]
KnotArms KEnumSubset = [[], [NonEmpty Name]]
KnotArms KPattern = [[PatternFlags, PatternSource]]
KnotArms KAttribute = [[Name, TypeDesc]]
KnotArms KValue = [[PgText], [IntegerText], [DecimalText], [Bool], [String, TypeDesc]]
KnotArms KExpr =
  [ [SafeNat, Name], [Name], [Name], [Name, Name], [], [Name], [Name], [Name], [Name], [], [Name], [], [ValueDesc]
  , [List ExprDesc, ComputeFn], [ExprDesc, CompareOp, ExprDesc], [NonEmpty ExprDesc], [NonEmpty ExprDesc], [ExprDesc]
  , [ExprDesc, ExprDesc, ExprDesc], [ExprDesc, ExprDesc, ExprDesc], [ExprDesc, NonEmpty ValueDesc], [ExprDesc, TypeDesc]
  , [List BindingDesc, SourceDesc], [List BindingDesc, SourceDesc], [List ArgumentDesc, Name]
  , [Name, NonEmpty ExprDesc, Name], [NonEmpty ExprDesc, Name], [ExprDesc], [ExprDesc, Name, Name]
  , [List ArgumentDesc, Name, Name], [NonEmpty CaseArmDesc, ExprDesc] ]
KnotArms KBinding = [[Name, ExprDesc]]
KnotArms KArgument = [[Name, ExprDesc]]
KnotArms KRowsArgument = [[Name, RelationExprDesc]]
KnotArms KCaseArm = [[Name, ExprDesc]]
KnotArms KSource =
  [ [Name], [List ArgumentDesc, Name, List RowsArgumentDesc], [Name], [Name], [], [List ArgumentDesc, Name], [ExprDesc, ExprDesc], [ExprDesc, ExprDesc]
  , [Separator, ExprDesc], [Separator, ExprDesc], [ExprDesc], [Name], [ExprDesc, Name], [Name], [Name, Name] ]
KnotArms KRelation =
  [ [NonEmpty RuleDesc], [ValuesBody]
  , [NonEmpty RuleDesc, NonEmpty AttributeDesc, NonEmpty RuleDesc], [Cardinality, RelationExprDesc, RelationExprDesc, Name]
  , [NonEmpty OrderingDesc, RelationExprDesc], [CountDesc, RelationExprDesc], [Name, CountDesc, RelationExprDesc]
  , [NonEmpty OrderingDesc, PageForm, RelationExprDesc] ]
KnotArms KRule = [[List AtomDesc, NonEmpty ProjectedDesc, List ExprDesc]]
KnotArms KAtom = [[List BindingDesc, SourceDesc]]
KnotArms KProjected = [[HeadDesc, Name]]
KnotArms KHead = [[ExprDesc], [], [], [ExprDesc, AggregateFn]]
KnotArms KOrdering = [[Name, Direction]]
KnotArms KCount = [[SafeInt], [Name]]
KnotArms KSpawn = [[List ArgumentDesc, Name], [List ArgumentDesc, SpawnOf, Name, Name], [NonEmpty ArmSpawnsDesc, Name]]
KnotArms KArmSpawns = [[List SpawnDesc, Name]]

public export
knotShape : (k : Knot) -> Shape Inner (KnotTy k) (KnotArms k)
knotShape KType = Sum $
  ACons (scalarA ScalarBool) $ ACons (scalarA ScalarInt2) $ ACons (scalarA ScalarInt4) $ ACons (scalarA ScalarInt8) $
  ACons (scalarA ScalarNatural) $ ACons (scalarA ScalarFloat4) $ ACons (scalarA ScalarFloat8) $
  ACons (scalarA ScalarMoney) $ ACons (scalarA ScalarDate) $ ACons (scalarA ScalarTimestamp) $
  ACons (scalarA ScalarUuid) $ ACons (scalarA ScalarSha256) $ ACons (scalarA ScalarInet) $ ACons (scalarA ScalarCidr) $
  ACons typeNumericA $ ACons typeTextA $ ACons typeRangeA $ ACons typeVectorA $ ACons typeByteaA $ ACons typeSearchA $
  ACons typeRefinementA $ ACons typeSumA $ ACons typeEnumA $ ACons typeSetA $ ACons typePatternA $ ALast typeInferredA
knotShape KNumericPrecision = Sum $ ACons precisionAnyA $ ACons precisionIntegralA $ ALast precisionFixedA
knotShape KByteBound = Sum $ ACons bytesUnboundedA $ ACons bytesAtMostA $ ALast bytesBesideA
knotShape KByteContent = Sum $ ACons contentOpaqueA $ ALast contentUtf8A
knotShape KEnumSubset = Sum $ ACons subsetEveryA $ ALast subsetSomeA
knotShape KPattern = Record patternF (\[f, s] => MkPattern s f)
knotShape KAttribute = Record attributeF (\[n, t] => MkAttribute n t)
knotShape KValue = Sum $ ACons valueTextA $ ACons valueIntegerA $ ACons valueDecimalA $ ACons valueBooleanA $ ALast valueTypedA
knotShape KExpr = Sum $
  ACons exprAttributeA $ ACons exprOuterA $ ACons exprParamA $ ACons exprClaimA $ ACons exprValueA $ ACons exprFieldA $
  ACons exprRowA $ ACons exprInputA $ ACons exprOutputA $ ACons exprElementA $ ACons exprElementAttributeA $
  ACons exprTransactionTimeA $ ACons exprLiteralA $ ACons exprComputeA $ ACons exprCompareA $ ACons exprAndA $
  ACons exprOrA $ ACons exprNotA $ ACons exprCondA $ ACons exprBetweenA $ ACons exprInA $ ACons exprCastA $
  ACons exprSemijoinA $ ACons exprAntijoinA $ ACons exprCallA $ ACons exprConstantAtA $ ACons exprConstantHasA $
  ACons exprSumTagA $ ACons exprSumAttributeA $ ACons exprSumMakeA $ ALast exprCasesA
knotShape KBinding = Record bindingF (\[a, v] => MkBinding a v)
knotShape KArgument = Record argumentF (\[n, v] => MkArgument n v)
knotShape KRowsArgument = Record rowsArgumentF (\[n, v] => MkRowsArgument n v)
knotShape KCaseArm = Record caseArmF (\[t, v] => MkCaseArm t v)
knotShape KSource = Sum $
  ACons sourceRelationA $ ACons sourceQueryA $ ACons sourceRelationParamA $ ACons sourceLetA $ ACons sourceSelfA $ ACons sourceCallA $
  ACons sourceRestA $ ACons sourceSeriesA $ ACons sourceSplitA $ ACons sourceSplitLastA $ ACons sourceTokensA $ ACons sourceAddedA $ ACons sourceSumArmA $ ACons sourceRequestA $ ALast sourceRequestSequenceA
knotShape KRelation = Sum $
  ACons relRulesA $ ACons relValuesA $ ACons relRecursiveA $ ACons relNestA $ ACons relOrderA $ ACons relTakeA $
  ACons relNearestA $ ALast relPageA
knotShape KRule = Record ruleF (\[a, p, s] => MkRule a s p)
knotShape KAtom = Record atomF (\[b, s] => MkAtom s b)
knotShape KProjected = Record projectedF (\[h, n] => MkProjected n h)
knotShape KHead = Sum $ ACons headTermA $ ACons headCountA $ ACons headCountNaturalA $ ALast headAggregateA
knotShape KOrdering = Record orderingF (\[a, d] => MkOrdering a d)
knotShape KCount = Sum $ ACons countLiteralA $ ALast countParamA
knotShape KSpawn = Sum $ ACons spawnOneA $ ACons spawnEachA $ ALast spawnByArmA
knotShape KArmSpawns = Record armSpawnsF (\[ss, t] => MkArmSpawns t ss)

||| Every knot's member names ascend and its tags are distinct: decided on the literals when this module compiles.
export
0 knotsAscend : (k : Knot) -> shapeAscends (knotShape k) = True
knotsAscend KType = Refl
knotsAscend KNumericPrecision = Refl
knotsAscend KByteBound = Refl
knotsAscend KByteContent = Refl
knotsAscend KEnumSubset = Refl
knotsAscend KPattern = Refl
knotsAscend KAttribute = Refl
knotsAscend KValue = Refl
knotsAscend KExpr = Refl
knotsAscend KBinding = Refl
knotsAscend KArgument = Refl
knotsAscend KRowsArgument = Refl
knotsAscend KCaseArm = Refl
knotsAscend KSource = Refl
knotsAscend KRelation = Refl
knotsAscend KRule = Refl
knotsAscend KAtom = Refl
knotsAscend KProjected = Refl
knotsAscend KHead = Refl
knotsAscend KOrdering = Refl
knotsAscend KCount = Refl
knotsAscend KSpawn = Refl
knotsAscend KArmSpawns = Refl

||| Every knot's declaration in the TypeScript statement: its type's name and its prose. Its shape in shape.ts is
||| named by the same name, its first letter lowered.
public export
knotTs : Knot -> DescTsDecl
knotTs KType = descTs "Type"
  [ "The types an attribute, a parameter or a literal has. A scalar kind is PostgreSQL's type of that name, but `natural`"
  , "is an int8 at least 0, `timestamp` a timestamptz in microseconds and `sha256` a 32-byte digest. `text` matches every"
  , "pattern and holds at most `bytes` UTF-8 bytes, NFC always. `bytea` holds at most `bytes` bytes (PostgreSQL's"
  , "octet_length CHECK), stored exactly as given, its content any bytes or valid UTF-8. `range` is a range over its"
  , "endpoint type, `vector` vector(dimensions), `search` a text search document. Named types (refinement, sum, enum, set)"
  , "refer by name: an `enum` is one value of the enumerated type (of `only` its values), a `set` a set of its values."
  , "A `pattern` is a regular expression a caller states (PostgreSQL's ARE), matched by `matches` under `flags`: the type"
  , "of a parameter or of a relation parameter's attribute only, never stored, compared or projected." ]
knotTs KNumericPrecision = descTs "NumericPrecision"
  [ "numeric with no typmod, holding every numeric value; one holding only integers, of any size (PostgreSQL holds it as"
  , "numeric with a CHECK that its scale is 0, so a fraction is refused, never rounded); or numeric(precision, scale)." ]
knotTs KByteBound = descTs "ByteBound"
  [ "The most bytes a value holds: for a text none but its patterns', for a bytea its longest value; or a stated bound." ]
knotTs KByteContent = descTs "ByteContent"
  [ "What a bytea's bytes are: any bytes, or a valid UTF-8 encoding, PostgreSQL's CHECK refusing any other, stored exactly"
  , "as given and never normalized; text functions read its decode." ]
knotTs KEnumSubset = descTs "EnumSubset"
  [ "Which values of an enumerated type a value is one of: every one, or the listed ones (a set)." ]
knotTs KPattern = descTs "Pattern"
  [ "A pattern a text matches: its source and its flags (a set holding `u`, and `s` where `.` matches a newline), as the"
  , "TypeScript API takes it from an arkregex pattern. The engine refuses a construct whose meaning PostgreSQL's ARE does"
  , "not share (a back-reference, a lookaround, a flag of another meaning), naming it, so the type checker's, the"
  , "compiler's and the database's readings of a pattern agree." ]
knotTs KAttribute = descTs "Attribute" ["An attribute of a heading: its name and type."]
knotTs KValue = descTs "Value"
  [ "A value as written: typed by its context (text, integer, decimal, boolean), or by its stated type and text." ]
knotTs KExpr = descTs "Expr"
  [ "A term or predicate. Leaves name what a context binds: `attribute`, an attribute of a rule's atom by its index;"
  , "`outer`, an attribute of the enclosing query's projection (inside a nested relation); `param`, a program's parameter;"
  , "`claim`, an attribute of the caller's claims; `value` and `field`, the checked value and its relation's attributes"
  , "(checks, computed attributes, sides, policies); `row`, an attribute of the tuple a change writes; `input` and"
  , "`output`, a den context's payload attributes; `element` and `elementAttribute`, the sequence element an `each` spawn"
  , "reads (a value, or an attribute of a tuple); `transactionTime`, the writing transaction's timestamp (the database's"
  , "clock, never a host's)." ]
knotTs KBinding = descTs "Binding" ["An attribute of a source equated to a term. A set, by attribute."]
knotTs KArgument = descTs "Argument" ["A named argument of a call, or an attribute of a made value. A set, by name."]
knotTs KRowsArgument = descTs "RowsArgument"
  [ "A bound query's relation parameter `name` bound to rows `value`, a relation expression in the reading rule's scope"
  , "(a reader's own relation parameter is the one-atom rule over it), whose heading is the parameter's, exactly:"
  , "evaluated once per call. A set, by name." ]
knotTs KCaseArm = descTs "CaseArm" ["One arm of a `cases` expression: the sum's tag it answers and its value."]
knotTs KSource = descTs "Source"
  [ "What an atom reads: a relation, a query with its parameters bound, a relation parameter, an update program's let,"
  , "the recursion's own tuples, or a function's." ]
knotTs KRelation = descTs "RelationExpr"
  [ "A relational expression, innermost first: a union of rules, fixed tuples (`values`, a set, each a value per heading"
  , "attribute in the heading's canonical order), or a recursive rule (its least fixpoint); then nested relations, order,"
  , "take, nearest, page. A result leaving the database is ordered by its key ascending unless an `order` or `page`"
  , "expression states otherwise (the canonical result order); a query states no order it does not need." ]
knotTs KRule = descTs "Rule"
  [ "A Datalog rule: its atoms (a sequence; `attribute` leaves index it), its selection (conjuncts), its projection." ]
knotTs KAtom = descTs "Atom" ["An atom of a rule: its source, and its attributes equated to terms."]
knotTs KProjected = descTs "Projected" ["A projected attribute of a rule: its name and its value."]
knotTs KHead = descTs "Head"
  [ "A projected attribute's value: a term (a grouping term where the rule aggregates), or an aggregate." ]
knotTs KOrdering = descTs "Ordering" ["An attribute an order or a page sorts by, and its direction."]
knotTs KCount = descTs "Count" ["How many tuples a take or a nearest keeps: a literal count, or a parameter's."]
knotTs KSpawn = descTs "Spawn"
  [ "A spawn: one task or task group, one per element of a sequence attribute of the context's input or output, or per"
  , "arm of a tagged output attribute. `target` names the spawned task or task group." ]
knotTs KArmSpawns = descTs "ArmSpawns" ["The spawns a `byArm` spawn makes for one arm of its tagged attribute."]

------------------------------------------------------------------------------------------------------------------------
-- The knots' writers: structurally recursive, one clause per constructor, each the arm's node from its members'
-- encodings in the arm's field order
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| A value of a spec inside a knot.
  public export
  encodeIn : {0 a : Type} -> Spec Inner a -> a -> Json
  encodeIn (SLeaf l) x = encodeLeaf l x
  encodeIn (SList Sequence s) xs = JArray (encodeInList s xs)
  encodeIn (SList Set s) xs = setJson (encodeInList s xs)
  encodeIn (SList1 Sequence s) (MkNonEmpty x xs) = JArray (encodeIn s x :: encodeInList s xs)
  encodeIn (SList1 Set s) (MkNonEmpty x xs) = setJson (encodeIn s x :: encodeInList s xs)
  encodeIn (SKnot k) x = encodeKnot k x
  encodeIn (SObj _) _ impossible

  public export
  encodeInList : {0 a : Type} -> Spec Inner a -> List a -> List Json
  encodeInList _ [] = []
  encodeInList s (x :: xs) = encodeIn s x :: encodeInList s xs

  public export
  encodeKnot : (k : Knot) -> KnotTy k -> Json
  encodeKnot KType x = encodeType x
  encodeKnot KNumericPrecision x = encodeNumericPrecision x
  encodeKnot KByteBound x = encodeByteBound x
  encodeKnot KByteContent x = encodeByteContent x
  encodeKnot KEnumSubset x = encodeEnumSubset x
  encodeKnot KPattern x = encodePattern x
  encodeKnot KAttribute x = encodeAttribute x
  encodeKnot KValue x = encodeValue x
  encodeKnot KExpr x = encodeExpr x
  encodeKnot KBinding x = encodeBinding x
  encodeKnot KArgument x = encodeArgument x
  encodeKnot KRowsArgument x = encodeRowsArgument x
  encodeKnot KCaseArm x = encodeCaseArm x
  encodeKnot KSource x = encodeSource x
  encodeKnot KRelation x = encodeRelation x
  encodeKnot KRule x = encodeRule x
  encodeKnot KAtom x = encodeAtom x
  encodeKnot KProjected x = encodeProjected x
  encodeKnot KHead x = encodeHead x
  encodeKnot KOrdering x = encodeOrdering x
  encodeKnot KCount x = encodeCount x
  encodeKnot KSpawn x = encodeSpawn x
  encodeKnot KArmSpawns x = encodeArmSpawns x

  public export
  encodeNumericPrecision : NumericPrecisionDesc -> Json
  encodeNumericPrecision PrecisionAny = armNode precisionAnyA []
  encodeNumericPrecision PrecisionIntegral = armNode precisionIntegralA []
  encodeNumericPrecision (PrecisionFixed p s) = armNode precisionFixedA [encodeIn intS p, encodeIn intS s]

  public export
  encodeByteBound : ByteBoundDesc -> Json
  encodeByteBound BytesUnbounded = armNode bytesUnboundedA []
  encodeByteBound (BytesAtMost b) = armNode bytesAtMostA [encodeIn intS b]
  encodeByteBound (BytesBeside fs) = armNode bytesBesideA [encodeIn (seq1 (knot KType)) fs]

  public export
  encodeByteContent : ByteContent -> Json
  encodeByteContent ContentOpaque = armNode contentOpaqueA []
  encodeByteContent ContentUtf8 = armNode contentUtf8A []

  public export
  encodeEnumSubset : EnumSubsetDesc -> Json
  encodeEnumSubset SubsetEvery = armNode subsetEveryA []
  encodeEnumSubset (SubsetSome vs) = armNode subsetSomeA [encodeIn (set1 nameS) vs]

  public export
  encodePattern : PatternDesc -> Json
  encodePattern (MkPattern s f) = recordNode patternF [encodeIn (SLeaf LPatternFlags) f, encodeIn (SLeaf LPatternSource) s]

  public export
  encodeType : TypeDesc -> Json
  encodeType (TypeScalar k) = armNode (scalarA k) []
  encodeType (TypeNumeric p) = armNode typeNumericA [encodeNumericPrecision p]
  encodeType (TypeText ps b) = armNode typeTextA [encodeByteBound b, encodeIn (setOf (knot KPattern)) ps]
  encodeType (TypeRange e) = armNode typeRangeA [encodeType e]
  encodeType (TypeVector d) = armNode typeVectorA [encodeIn intS d]
  encodeType (TypeBytea b c) = armNode typeByteaA [encodeByteBound b, encodeByteContent c]
  encodeType (TypeSearch c) = armNode typeSearchA [encodeIn (word searchWords) c]
  encodeType (TypeRefinement n) = armNode typeRefinementA [encodeIn nameS n]
  encodeType (TypeSum n) = armNode typeSumA [encodeIn nameS n]
  encodeType (TypeEnum n o) = armNode typeEnumA [encodeIn nameS n, encodeEnumSubset o]
  encodeType (TypeSet e) = armNode typeSetA [encodeIn nameS e]
  encodeType (TypePattern f) = armNode typePatternA [encodeIn (setOf (word matchFlagWords)) f]
  encodeType TypeInferred = armNode typeInferredA []

  public export
  encodeAttribute : AttributeDesc -> Json
  encodeAttribute (MkAttribute n t) = recordNode attributeF [encodeIn nameS n, encodeType t]

  ||| A constant relation's heading after its first attribute, as built.
  public export
  encodeHeading : List AttributeDesc -> List Json
  encodeHeading [] = []
  encodeHeading (a :: as) = encodeAttribute a :: encodeHeading as

  ||| A constant relation's tuples, each as long as its heading.
  public export
  encodeTuples : {0 n : Nat} -> List (Vect n ValueDesc) -> List (Vect n Json)
  encodeTuples [] = []
  encodeTuples (t :: ts) = encodeTuple t :: encodeTuples ts

  public export
  encodeTuple : {0 n : Nat} -> Vect n ValueDesc -> Vect n Json
  encodeTuple [] = []
  encodeTuple (v :: vs) = encodeValue v :: encodeTuple vs

  public export
  encodeValue : ValueDesc -> Json
  encodeValue (ValueText t) = armNode valueTextA [encodeIn pgTextS t]
  encodeValue (ValueInteger i) = armNode valueIntegerA [encodeIn (SLeaf LIntegerText) i]
  encodeValue (ValueDecimal d) = armNode valueDecimalA [encodeIn (SLeaf LDecimalText) d]
  encodeValue (ValueBoolean b) = armNode valueBooleanA [encodeIn (SLeaf LBool) b]
  encodeValue (ValueTyped t x) = armNode valueTypedA [encodeIn textS x, encodeType t]

  public export
  encodeExpr : ExprDesc -> Json
  encodeExpr (ExprAttribute a n) = armNode exprAttributeA [encodeIn (SLeaf LSafeNat) a, encodeIn nameS n]
  encodeExpr (ExprOuter n) = armNode exprOuterA [encodeIn nameS n]
  encodeExpr (ExprParam n) = armNode exprParamA [encodeIn nameS n]
  encodeExpr (ExprClaim c a) = armNode exprClaimA [encodeIn nameS a, encodeIn nameS c]
  encodeExpr ExprValue = armNode exprValueA []
  encodeExpr (ExprField n) = armNode exprFieldA [encodeIn nameS n]
  encodeExpr (ExprRow n) = armNode exprRowA [encodeIn nameS n]
  encodeExpr (ExprInput n) = armNode exprInputA [encodeIn nameS n]
  encodeExpr (ExprOutput n) = armNode exprOutputA [encodeIn nameS n]
  encodeExpr ExprElement = armNode exprElementA []
  encodeExpr (ExprElementAttribute n) = armNode exprElementAttributeA [encodeIn nameS n]
  encodeExpr ExprTransactionTime = armNode exprTransactionTimeA []
  encodeExpr (ExprLiteral v) = armNode exprLiteralA [encodeValue v]
  encodeExpr (ExprCompute f as) = armNode exprComputeA [encodeIn (seqOf (knot KExpr)) as, encodeIn (word computeWords) f]
  encodeExpr (ExprCompare o l r) = armNode exprCompareA [encodeExpr l, encodeIn (word compareWords) o, encodeExpr r]
  encodeExpr (ExprAnd as) = armNode exprAndA [encodeIn (set1 (knot KExpr)) as]
  encodeExpr (ExprOr as) = armNode exprOrA [encodeIn (set1 (knot KExpr)) as]
  encodeExpr (ExprNot a) = armNode exprNotA [encodeExpr a]
  encodeExpr (ExprCond p t f) = armNode exprCondA [encodeExpr p, encodeExpr f, encodeExpr t]
  encodeExpr (ExprBetween a l h) = armNode exprBetweenA [encodeExpr a, encodeExpr h, encodeExpr l]
  encodeExpr (ExprIn a vs) = armNode exprInA [encodeExpr a, encodeIn (set1 (knot KValue)) vs]
  encodeExpr (ExprCast t a) = armNode exprCastA [encodeExpr a, encodeType t]
  encodeExpr (ExprSemijoin s bs) = armNode exprSemijoinA [encodeIn (setOf (knot KBinding)) bs, encodeSource s]
  encodeExpr (ExprAntijoin s bs) = armNode exprAntijoinA [encodeIn (setOf (knot KBinding)) bs, encodeSource s]
  encodeExpr (ExprCall f as) = armNode exprCallA [encodeIn (setOf (knot KArgument)) as, encodeIn nameS f]
  encodeExpr (ExprConstantAt r a k) =
    armNode exprConstantAtA [encodeIn nameS a, encodeIn (seq1 (knot KExpr)) k, encodeIn nameS r]
  encodeExpr (ExprConstantHas r k) = armNode exprConstantHasA [encodeIn (seq1 (knot KExpr)) k, encodeIn nameS r]
  encodeExpr (ExprSumTag a) = armNode exprSumTagA [encodeExpr a]
  encodeExpr (ExprSumAttribute a t n) = armNode exprSumAttributeA [encodeExpr a, encodeIn nameS n, encodeIn nameS t]
  encodeExpr (ExprSumMake s t as) =
    armNode exprSumMakeA [encodeIn (setOf (knot KArgument)) as, encodeIn nameS s, encodeIn nameS t]
  encodeExpr (ExprCases s as) = armNode exprCasesA [encodeIn (set1 (knot KCaseArm)) as, encodeExpr s]

  public export
  encodeBinding : BindingDesc -> Json
  encodeBinding (MkBinding a v) = recordNode bindingF [encodeIn nameS a, encodeExpr v]

  public export
  encodeArgument : ArgumentDesc -> Json
  encodeArgument (MkArgument n v) = recordNode argumentF [encodeIn nameS n, encodeExpr v]

  public export
  encodeRowsArgument : RowsArgumentDesc -> Json
  encodeRowsArgument (MkRowsArgument n v) = recordNode rowsArgumentF [encodeIn nameS n, encodeRelation v]

  public export
  encodeCaseArm : CaseArmDesc -> Json
  encodeCaseArm (MkCaseArm t v) = recordNode caseArmF [encodeIn nameS t, encodeExpr v]

  public export
  encodeSource : SourceDesc -> Json
  encodeSource (SourceRelation n) = armNode sourceRelationA [encodeIn nameS n]
  encodeSource (SourceQuery n bs rs) =
    armNode sourceQueryA [encodeIn (setOf (knot KArgument)) bs, encodeIn nameS n, encodeIn (setOf (knot KRowsArgument)) rs]
  encodeSource (SourceRelationParam n) = armNode sourceRelationParamA [encodeIn nameS n]
  encodeSource (SourceLet n) = armNode sourceLetA [encodeIn nameS n]
  encodeSource (SourceAdded r) = armNode sourceAddedA [encodeIn nameS r]
  encodeSource (SourceSumArm c t) = armNode sourceSumArmA [encodeExpr c, encodeIn nameS t]
  encodeSource (SourceRequest r) = armNode sourceRequestA [encodeIn nameS r]
  encodeSource (SourceRequestSequence r f) = armNode sourceRequestSequenceA [encodeIn nameS f, encodeIn nameS r]
  encodeSource SourceSelf = armNode sourceSelfA []
  encodeSource (SourceCall f as) = armNode sourceCallA [encodeIn (setOf (knot KArgument)) as, encodeIn nameS f]
  encodeSource (SourceBuiltin (BuiltinRest t p)) = armNode sourceRestA [encodeExpr p, encodeExpr t]
  encodeSource (SourceBuiltin (BuiltinSeries l h)) = armNode sourceSeriesA [encodeExpr h, encodeExpr l]
  encodeSource (SourceBuiltin (BuiltinSplit t s)) = armNode sourceSplitA [encodeIn separatorS s, encodeExpr t]
  encodeSource (SourceBuiltin (BuiltinSplitLast t s)) = armNode sourceSplitLastA [encodeIn separatorS s, encodeExpr t]
  encodeSource (SourceBuiltin (BuiltinTokens t)) = armNode sourceTokensA [encodeExpr t]

  public export
  encodeHead : HeadDesc -> Json
  encodeHead (HeadTerm v) = armNode headTermA [encodeExpr v]
  encodeHead HeadCount = armNode headCountA []
  encodeHead HeadCountNatural = armNode headCountNaturalA []
  encodeHead (HeadAggregate f a) = armNode headAggregateA [encodeExpr a, encodeIn (word aggregateWords) f]

  public export
  encodeProjected : ProjectedDesc -> Json
  encodeProjected (MkProjected n h) = recordNode projectedF [encodeHead h, encodeIn nameS n]

  public export
  encodeAtom : AtomDesc -> Json
  encodeAtom (MkAtom s bs) = recordNode atomF [encodeIn (setOf (knot KBinding)) bs, encodeSource s]

  public export
  encodeRule : RuleDesc -> Json
  encodeRule (MkRule as s p) =
    recordNode ruleF [encodeIn (seqOf (knot KAtom)) as, encodeIn (set1 (knot KProjected)) p, encodeIn (setOf (knot KExpr)) s]

  public export
  encodeOrdering : OrderingDesc -> Json
  encodeOrdering (MkOrdering a d) = recordNode orderingF [encodeIn nameS a, encodeIn (word directionWords) d]

  public export
  encodeCount : CountDesc -> Json
  encodeCount (CountLiteral n) = armNode countLiteralA [encodeIn intS n]
  encodeCount (CountParam n) = armNode countParamA [encodeIn nameS n]

  ||| A constant relation's heading is written as built: it holds its one order by construction.
  public export
  encodeRelation : RelationExprDesc -> Json
  encodeRelation (RelRules rs) = armNode relRulesA [encodeIn (set1 (knot KRule)) rs]
  encodeRelation (RelValues (MkNonEmpty a as) _ ts) =
    armNode relValuesA (valuesMembers (encodeAttribute a :: encodeHeading as) (encodeTuples ts))
  encodeRelation (RelRecursive h b i) =
    armNode relRecursiveA [encodeIn (set1 (knot KRule)) b, encodeIn (set1 (knot KAttribute)) h, encodeIn (set1 (knot KRule)) i]
  encodeRelation (RelNest i n c ch) =
    armNode relNestA [encodeIn (word cardinalityWords) c, encodeRelation ch, encodeRelation i, encodeIn nameS n]
  encodeRelation (RelOrder i by) = armNode relOrderA [encodeIn (seq1 (knot KOrdering)) by, encodeRelation i]
  encodeRelation (RelTake i c) = armNode relTakeA [encodeCount c, encodeRelation i]
  encodeRelation (RelNearest i by c) = armNode relNearestA [encodeIn nameS by, encodeCount c, encodeRelation i]
  encodeRelation (RelPage i by f) =
    armNode relPageA [encodeIn (seq1 (knot KOrdering)) by, encodeIn (word pageFormWords) f, encodeRelation i]

  public export
  encodeSpawn : SpawnDesc -> Json
  encodeSpawn (SpawnOne t i) = armNode spawnOneA [encodeIn (setOf (knot KArgument)) i, encodeIn nameS t]
  encodeSpawn (SpawnEach o s t i) =
    armNode spawnEachA [encodeIn (setOf (knot KArgument)) i, encodeIn (word spawnOfWords) o, encodeIn nameS s, encodeIn nameS t]
  encodeSpawn (SpawnByArm a as) = armNode spawnByArmA [encodeIn (set1 (knot KArmSpawns)) as, encodeIn nameS a]

  public export
  encodeArmSpawns : ArmSpawnsDesc -> Json
  encodeArmSpawns (MkArmSpawns t ss) = recordNode armSpawnsF [encodeIn (seqOf (knot KSpawn)) ss, encodeIn nameS t]

------------------------------------------------------------------------------------------------------------------------
-- The nodes outside every knot: their declarations in the TypeScript statement
------------------------------------------------------------------------------------------------------------------------

public export
descriptionTs : DescTsDecl
descriptionTs = descTs "SemanticDesc"
  [ "One installation: its root schema layer's name, every layer the root reaches, each once, each after all its"
  , "bases, the root last (among layers that may come next, the least name first), and — when any layer targets a"
  , "shared PostgreSQL schema other than its own name — its non-empty `pgSchemas` mapping. Hashed: no span, path or module." ]

public export
pgSchemaBindingTs : DescTsDecl
pgSchemaBindingTs = descTs "PgSchemaBinding"
  [ "One logical schema layer mapped to a shared PostgreSQL schema named differently from the layer." ]

public export
mappedDescriptionTs : DescTsDecl
mappedDescriptionTs = descTs "MappedSemanticDesc"
  [ "A semantic description with one or more logical layers mapped to shared PostgreSQL schemas." ]

public export
schemaTs : DescTsDecl
schemaTs = descTs "Schema"
  [ "A schema layer: its name, the layers it extends (a set, by name; none for a root layer), and its declarations (each a"
  , "set). A declaration belongs to the layer its author declared it on. Names are unique per kind across the whole"
  , "description; relations, queries and update programs share one namespace (a principal names each by name)." ]

public export
checkTs : DescTsDecl
checkTs = descTs "Check"
  [ "A check on a value: none, or a predicate whose leaves read the checked value (`value`) or its attributes (`field`)." ]

public export
refinementTs : DescTsDecl
refinementTs = descTs "Refinement" ["A refinement type `{ x : base | check }`."]

public export
enumValuesTs : DescTsDecl
enumValuesTs = descTs "EnumValues" []

public export
enumerationTs : DescTsDecl
enumerationTs = descTs "Enumeration"
  [ "An enumerated type: its values in declared order (their comparison order, a sequence), or unordered (a set)." ]

public export
sumArmTs : DescTsDecl
sumArmTs = descTs "SumArm" []

public export
sumTypeTs : DescTsDecl
sumTypeTs = descTs "SumType"
  [ "A sum type: its tags, an enumeration each of whose values tags exactly one arm (its order the sum's), and its arms"
  , "(a set, one per value), each tagged and with its attributes." ]

public export
paramTypeTs : DescTsDecl
paramTypeTs = descTs "ParamType" []

public export
paramTs : DescTsDecl
paramTs = descTs "Param" []

public export
premiseTs : DescTsDecl
premiseTs = descTs "Premise"
  [ "What a call guarantees exists, the premise a read's proof of at least one row rests on: nothing (every parameter is"
  , "the caller's), or a row of `relation` the call holds, read by the query's atom 0 at its key, which its parameters"
  , "bind (a den task's read, inside the transaction holding its task's claim). Only den's lowering states one." ]

public export
queryTs : DescTsDecl
queryTs = descTs "Query" ["A query: its tuples of its cardinality."]

public export
snapshotBodyTs : DescTsDecl
snapshotBodyTs = descTs "SnapshotBody"
  [ "One body of a snapshot: its field of the snapshot's result, its cardinality and its read over the snapshot's"
  , "parameters." ]

public export
snapshotTs : DescTsDecl
snapshotTs = descTs "Snapshot"
  [ "A snapshot: named bodies over shared parameters, every body read at one snapshot of the database (one READ ONLY"
  , "REPEATABLE READ transaction), its result a record of the bodies' results. Its name is in the queries' namespace, and"
  , "a principal reads it as it reads a query. Its parameters and its bodies are sets." ]

public export
relationTs : DescTsDecl
relationTs = descTs "Relation"
  [ "A relation, base or derived alike, with its key. A base relation's tuples are written by update programs: its"
  , "attributes, each with how it is written, and its write mode, insert-only or mutable within a lock group. A derived"
  , "relation's tuples are its body's (a constant relation's body is a `values` expression); whether it is computed,"
  , "stored or elided is the engine's decision with proof, never the author's. Keys beyond `key` are `key` constraints." ]

public export
definitionTs : DescTsDecl
definitionTs = descTs "Definition"
  [ "A relation's definition, each arm stating its key: a base relation's attributes and write mode, its key declared; a"
  , "derived relation's body, its heading the body's projection and its key the one the engine proves of the body, or"
  , "the author's (which the engine checks the body proves)." ]

public export
derivedKeyTs : DescTsDecl
derivedKeyTs = descTs "DerivedKey"
  [ "A derived relation's key: the one minimal key the engine proves of its body, or the author's, a sequence." ]

public export
importPinTs : DescTsDecl
importPinTs = descTs "ImportPin"
  [ "The definition an import binds: the one its publisher's publication resolves to in this build (the publisher is an"
  , "installation of the same request), or a digest the author pinned, 64 lowercase hexadecimal digits (a released"
  , "definition: a publisher whose publication now digests otherwise is refused, never rebound)." ]

public export
importSourceTs : DescTsDecl
importSourceTs = descTs "ImportSource"
  [ "Where an imported relation's rows come from: the publication of the installation whose root is `installation`." ]

public export
writeModeTs : DescTsDecl
writeModeTs = descTs "WriteMode"
  [ "Insert-only, keeping its clock, or mutable within its lock group (whose key the relation's key leads with)." ]

public export
clockingTs : DescTsDecl
clockingTs = descTs "Clock"
  [ "An insert-only relation's clock: its own rows', or its lock group's (whose key the relation's key leads with), so its"
  , "stamps share the group's head." ]

public export
baseAttributeTs : DescTsDecl
baseAttributeTs = descTs "BaseAttribute" []

public export
writingTs : DescTsDecl
writingTs = descTs "Writing"
  [ "How a base attribute is written: by the update program's caller; as the transaction-time timestamp; as a stamp (the"
  , "call's time on its clock, microseconds since the Unix epoch); computed from the tuple's own attributes;"
  , "as a position, one past its group's greatest, by the insert that adds the tuple; or as an accumulator of the one"
  , "sequence or fold that names it, from `start` (its monoid's identity), by the program appending the family's members." ]

public export
positionOrderTs : DescTsDecl
positionOrderTs = descTs "PositionOrder"
  [ "How a migration that adds positions numbers the tuples it finds in each group: none may share one, or by an"
  , "attribute." ]

public export
sideTs : DescTsDecl
sideTs = descTs "Side"
  [ "One side of a key or inclusion dependency: a relation's terms, over its tuples meeting every `where` conjunct." ]

public export
termTs : DescTsDecl
termTs = descTs "Term"
  [ "A side's term: an attribute; a range attribute read for overlap (a temporal key or dependency); or a natural"
  , "attribute's predecessor, its value less one, defined only above zero, so a tuple whose attribute is 0 is no tuple of"
  , "the side." ]

public export
slotsTs : DescTsDecl
slotsTs = descTs "Slots"
  [ "A sequence's or hierarchy's owner: the owner relation, and its attribute holding the members' count." ]

public export
foreignRootTargetTs : DescTsDecl
foreignRootTargetTs = descTs "ForeignRootTarget"
  [ "What a root isolation constraint (`g.noForeignRoot`) targets: a single named program (`Query`, `Snapshot`, or"
  , "`UpdateProgram`) or a declared `Principal` (checking every program served by that principal)." ]

public export
constraintTs : DescTsDecl
constraintTs = descTs "Constraint"
  [ "An integrity constraint: its name, whether a write refused by it may disclose that a tuple the caller cannot read"
  , "exists (`disclosed`, which its author declares) or may not (`hidden`, which the engine proves of every write it"
  , "compiles), and its rule." ]

public export
constraintRuleTs : DescTsDecl
constraintRuleTs = descTs "ConstraintRule"
  [ "A constraint's rule: a key; an inclusion dependency; a tuple constraint; a denial constraint (its violations, a"
  , "relational expression, are empty); a first-writer-wins key; a dense sequence (an attribute numbering 0, 1, 2, ..."
  , "with no gap); a sequence (each owner's members at positions 0 ... n-1); a hierarchy; a fold (the"
  , "members of a sequence combined by a monoid in slot order: its step over the member, its group then its value, none"
  , "for count, then none or one (before, after) pair; its end over the owner, its key then one accumulated attribute)." ]

public export
sequenceWritingTs : DescTsDecl
sequenceWritingTs = descTs "SequenceWriting"
  [ "How a dense sequence's, a sequence's or a hierarchy's positions are written: by the caller (the constraint checks"
  , "them), or as a position attribute the constraint owns (Writing `position`), with how a migration that adds it"
  , "numbers the tuples it finds in each group. A position attribute has exactly one owning constraint." ]

public export
lockGroupTs : DescTsDecl
lockGroupTs = descTs "LockGroup"
  [ "A lock group: the tuples of every relation whose key leads with `key`'s attributes, taken as one per key value. A"
  , "relation is mutable only within one (WriteMode `mutable`)." ]

public export
lockingTs : DescTsDecl
lockingTs = descTs "Locking"
  [ "How a lock group's writers lock it: `keyed`, one lock per key a write holds; `bulk`, one lock per value of its grain"
  , "`by` (a non-empty set of the group key's attributes), which a batch write takes exclusively in place of its rows' keys"
  , "and a write of single keys takes shared beside each key's own." ]

public export
retentionTs : DescTsDecl
retentionTs = descTs "Retention"
  [ "Whether a lock group's rows are ever erased: kept for ever, or erasable at a key of the group by its one generated"
  , "erase program, which the principal `by` alone may call. `identity` names the refinement typing one column of the"
  , "group's key: every column of that type, in any relation, holds the group's key, so it belongs to the group." ]

public export
fnTs : DescTsDecl
fnTs = descTs "Fn"
  [ "A declared PostgreSQL function: its typed signature, volatility and body, the author's trusted text. A function"
  , "returning a relation states `rows`, the most tuples one call returns (at least 1): the optimizer keeps a correlated"
  , "call under a proved outer cap by it, and a call that returns more is an error at run time." ]

public export
returnsTs : DescTsDecl
returnsTs = descTs "FnReturns" []

public export
tuplesTs : DescTsDecl
tuplesTs = descTs "Tuples" ["A change's tuples: a relation parameter of the update program, or a relational expression's."]

public export
branchTs : DescTsDecl
branchTs = descTs "Branch"
  [ "One branch of a change: its tuples and its guards over each `row` (the call is refused unless every guard holds of"
  , "every tuple of the branch). A set." ]

public export
changeTargetTs : DescTsDecl
changeTargetTs = descTs "ChangeTarget"
  [ "What a change writes: a relation, or a den root's request relation or one of its request sequences, each by the root"
  , "itself (den's expansion resolves it to the relation)." ]

public export
changeTs : DescTsDecl
changeTs = descTs "Change"
  [ "One change of a stratum: its operation on a relation, written as one statement over the union of its branches'"
  , "tuples, each branch keeping its own guards (a union of two programs' changes of one operation on one relation, whose"
  , "guards differ). A stratum's changes are a set: the engine orders their statements, and refuses two changes over one"
  , "relation's key." ]

public export
letTs : DescTsDecl
letTs = descTs "Let"
  [ "A let: a relation, named, evaluated once at its stratum's start (after every earlier stratum's changes), which the"
  , "stratum's and every later stratum's changes, lets after it and read-backs read by its name (a `let` source or"
  , "tuples), its value fixed though later changes write what it read. A relation parameter bound by `bind`." ]

public export
stratumTs : DescTsDecl
stratumTs = descTs "Stratum"
  [ "A stratum: its lets, in order, each reading the lets before it, then its changes, a set, each reading the state the"
  , "strata before it left (never another change of its own stratum)." ]

public export
readBackTs : DescTsDecl
readBackTs = descTs "ReadBack" []

public export
expectedTs : DescTsDecl
expectedTs = descTs "Expected"
  [ "A declared schema constraint the program can name, which one of its changes can raise, answered as the named arm"
  , "`arm` beside the call's refusals, with HTTP `status` (\"200\" for a regular outcome arm, or a 4xx refusal status)."
  , "Every other constraint the program can raise is a refusal." ]

public export
updateProgramTs : DescTsDecl
updateProgramTs = descTs "UpdateProgram"
  [ "An update program: one SECURITY DEFINER PL/pgSQL function, called once (`call`), or its relation parameters copied"
  , "by COPY into tables of its own and applied in one call (`load`). Its strata run in order, each a transition from the"
  , "state the one before it left; its read-backs read the state after the last, and every let. Its parameters,"
  , "read-backs, expected constraints and gates are sets; no two expected entries share an arm or a constraint; a let's"
  , "name is no parameter's and no other let's." ]

public export
tokenAtTs : DescTsDecl
tokenAtTs = descTs "TokenAt" []

public export
claimsSourceTs : DescTsDecl
claimsSourceTs = descTs "ClaimsSource"
  [ "Where a claims record's facts come from: a verified Clerk token (its whole payload, or one claim's object), or the"
  , "server's attestation." ]

public export
claimArmTs : DescTsDecl
claimArmTs = descTs "ClaimArm" ["One arm of a claims sum: its name and the attributes it carries, each one of the declaration's (a set)."]

public export
claimsShapeTs : DescTsDecl
claimsShapeTs = descTs "ClaimsShape"
  [ "How a token's claims hold the declaration's attributes: every one (`product`), or exactly one arm's (`sum`): the"
  , "first arm in the sequence whose every attribute decodes, decided once per call. An attribute of some arms only is"
  , "read only as one side of an `=` conjunct, false outside its arms." ]

public export
claimsTs : DescTsDecl
claimsTs = descTs "Claims" ["A principal's typed claims: one tuple, its attributes typed. `claim` leaves read them."]

public export
policyTuplesTs : DescTsDecl
policyTuplesTs = descTs "PolicyTuples"
  [ "What a policy states of its relation: the tuples it admits, every tuple or those meeting a predicate (leaves: `field`,"
  , "`claim`; joins by semijoins); or a write admission, `admitsWrites`: every write of the principal is refused"
  , "(NotPermitted), before its lock and any statement, unless the relation holds the tuple the predicate names, a"
  , "conjunction of claim and constant equalities covering the relation's primary key. An admission reaches no tuple of the"
  , "relation, and stands beside the principal's policy over it." ]

public export
policyTs : DescTsDecl
policyTs = descTs "Policy"
  [ "A policy: the rows of one relation one principal reaches, every tuple or those meeting a predicate. It states rows"
  , "alone: the operations and attributes the principal's roles hold are derived from the programs its logins serve, under"
  , "the policy's rows. A (principal, relation) no policy names is no access; a policy over a relation no program of its"
  , "principal touches is refused as dead. The engine proves every program inside its principal's policies and emits RLS"
  , "and grants from the policies' rows and the programs' proved touches." ]

public export
releaseTs : DescTsDecl
releaseTs = descTs "Release" []

||| A release's arms: their tags are the release's kind.
public export
releaseKindGroup : ArmGroup
releaseKindGroup = TagGroup (descTs "ReleaseKind" []) (descTsName "releaseKinds")

public export
principalTs : DescTsDecl
principalTs = descTs "Principal"
  [ "A principal: the claims its callers bring (none for an anonymous one), the programs it may call, each proved inside"
  , "its policies, its releases of derived relations, and its hidden reads. Sets." ]

public export
scopeTs : DescTsDecl
scopeTs = descTs "Scope"
  [ "A scope rule of a principal: every base relation with an attribute of the refinement `refinement` that the principal's"
  , "programs touch is reached only in its rows whose every such attribute equals the claim `claims.attribute`. The"
  , "refinement is nominal. A policy of the principal over a relation a scope rule covers is refused." ]

public export
loginRoleTs : DescTsDecl
loginRoleTs = descTs "LoginRole"
  [ "A login role: the principals it serves (a set), its most connections, and its calls' deadline." ]

public export
psqlLoginTs : DescTsDecl
psqlLoginTs = descTs "PsqlLogin"
  [ "A psql login: a login role a person (or an MCP endpoint's SQL tool) reads through, holding the reads of its"
  , "principals (a set), the most sessions it opens at once (its role's CONNECTION LIMIT, a positive safe integer),"
  , "and the statement timeout PostgreSQL enforces on its sessions in milliseconds (`statement_timeout`)." ]

public export
recipientTs : DescTsDecl
recipientTs = descTs "Recipient" []

public export
publicationTs : DescTsDecl
publicationTs = descTs "Publication"
  [ "A publication: a projection of one of this installation's relations (`attributes`, a set holding one of its keys)"
  , "offered to its recipients (a set), each an installation's root and one of its principals." ]

public export
watchTs : DescTsDecl
watchTs = descTs "Watch"
  [ "A watch: a declared query its readers re-read at most every `freshnessMillis` milliseconds (a positive count)." ]

public export
endpointTs : DescTsDecl
endpointTs = descTs "Endpoint"
  [ "An endpoint: an MCP door (its title, description, tools and resources; under `apps: \"reads\"`, an app-visible tool"
  , "whose program writes is refused), each tool run on every login whose principal serves its program, the caller's"
  , "claims choosing one; or HTTP routes serving one principal under one login role." ]

public export
sqlToolTs : DescTsDecl
sqlToolTs = descTs "SqlTool"
  [ "An MCP endpoint's read-only SQL tool, named by its psql login `login` (a login that is a member of no role, so SET"
  , "ROLE and RESET ROLE reach no grant it lacks), which is no other tool's name of the endpoint: an agent's statements,"
  , "each opened as a NO SCROLL cursor in a READ ONLY transaction under that login, its answer the rows that fit `budget`"
  , "characters of their JSON texts (a positive safe integer) and a count of the rest. Before any statement opens, its"
  , "`audit` (an update program of the endpoint's principal, its one parameter a relation of one text"
  , "attribute) is committed with the call's statements under the caller's claims; an audit refused reads nothing. A set." ]

public export
toolTs : DescTsDecl
toolTs = descTs "Tool"
  [ "An MCP tool: a program of the endpoint's principal, and the view it shows (an MCP App resource), or none. A set." ]

public export
toolUiTs : DescTsDecl
toolUiTs = descTs "ToolUi" []

public export
confirmTs : DescTsDecl
confirmTs = descTs "Confirm"
  [ "Whether a person confirms each call of a tool before it runs: `none`; or `elicit`, a write's alone, over MCP's form"
  , "elicitation: the form states `message` and the call's arguments, and asks `fields`, in order." ]

public export
confirmFieldTs : DescTsDecl
confirmFieldTs = descTs "ConfirmField"
  [ "A field a confirmation form asks, every one required: a yes or no, a text, or one of its options, in order." ]

public export
confirmOptionTs : DescTsDecl
confirmOptionTs = descTs "ConfirmOption" ["One option of a choice field: the value it answers and its title."]

public export
resourceTs : DescTsDecl
resourceTs = descTs "McpResource"
  [ "An MCP resource: a text, or an MCP App view (SEP-1865), its HTML document and its content security policy." ]

public export
cspTs : DescTsDecl
cspTs = descTs "Csp" ["An app's CSP: each list a set of origins, and each `*Settings` list a set of setting names bound at deploy."]

public export
routeTs : DescTsDecl
routeTs = descTs "Route"
  [ "An HTTP route: its cache policy, `If-Match` header binding (`none` or `param`), method, path, the program it calls,"
  , "its URL query parameters (a set), and its declared HTTP success status (`200`, `201`, `202` or `204`). A set. A path"
  , "is its segments in order, each a literal text or a scalar parameter of the program the segment's text binds; a GET"
  , "binds every parameter of its program across its path, query and validator header, each once, and a write method binds"
  , "the rest by its body." ]

public export
validatorTargetTs : DescTsDecl
validatorTargetTs = descTs "ValidatorTarget"
  [ "Where a conditional GET validator reads its stamp and matched flag: a `One` read's row (`row`), or a named `One` body of a snapshot (`body`)." ]

public export
routeCacheTs : DescTsDecl
routeCacheTs = descTs "RouteCache"
  [ "Declarative HTTP caching policy of a route (`noStore`, `noCache`, `privateMaxAge`, `immutable`, or 1-RTT `validator`)." ]

public export
ifMatchTs : DescTsDecl
ifMatchTs = descTs "IfMatch"
  [ "Whether a write route binds the HTTP `If-Match` header into one of its scalar parameters (`param`), refusing 428 when absent, or reads no `If-Match` header (`none`)." ]

public export
pathSegmentTs : DescTsDecl
pathSegmentTs = descTs "PathSegment"
  [ "A segment of a route's path: a literal text, or a parameter of the route's program, by its name." ]

public export
queryPresenceTs : DescTsDecl
queryPresenceTs = descTs "QueryPresence"
  [ "Whether a route's URL query parameter is required on the request or carries a declared default text when absent." ]

public export
queryParamTs : DescTsDecl
queryParamTs = descTs "QueryParam"
  [ "A URL query parameter of an HTTP route: its URL key (`name`), the scalar program parameter it binds (`param`),"
  , "and its presence (`required` or `defaulted`)." ]

public export
flowTs : DescTsDecl
flowTs = descTs "Flow"
  [ "A den flow: its writer principal, its task, task group and root kinds, edges, resources and pause handles (sets)." ]

public export
flowTypeTs : DescTsDecl
flowTypeTs = descTs "FlowType"
  [ "A den flow attribute's type: a type of the description, or a literal union of values (den derives its enumeration)." ]

public export
flowAttributeTs : DescTsDecl
flowAttributeTs = descTs "FlowAttribute" []

public export
payloadTs : DescTsDecl
payloadTs = descTs "Payload" ["A task's or task group's payload: its attributes (a set; none is the empty tuple)."]

public export
payloadAttributeTs : DescTsDecl
payloadAttributeTs = descTs "PayloadAttribute"
  [ "A payload attribute: a flat one, an ordered sequence (positions from 0), or a tagged one of arms." ]

public export
elementTs : DescTsDecl
elementTs = descTs "PayloadElement" []

public export
taggedArmTs : DescTsDecl
taggedArmTs = descTs "TaggedArm" []

public export
errorPayloadTs : DescTsDecl
errorPayloadTs = descTs "ErrorPayload" []

public export
againTs : DescTsDecl
againTs = descTs "Again" ["Whether a failed or waiting task runs again until it settles, or once."]

public export
dueTs : DescTsDecl
dueTs = descTs "Due"
  [ "When a task is due: when spawned, a fixed time after, or at a timestamp attribute of its input." ]

public export
commitTs : DescTsDecl
commitTs = descTs "Commit"
  [ "What a task's ending commits: nothing, or a call of an update program of the flow's writer, its clock parameters"
  , "stated." ]

public export
clockEntryTs : DescTsDecl
clockEntryTs = descTs "ClockEntry" []

public export
conflictTs : DescTsDecl
conflictTs = descTs "Conflict"
  [ "An expected conflict of a commit's update program, by its arm, and the end of the kind it maps to: its done end"
  , "(den's own, in its next transaction, without the app's rows) or its typed fail end." ]

public export
flowReadTs : DescTsDecl
flowReadTs = descTs "FlowRead"
  [ "A declared read of a task: a query, its scalar parameters bound from the task's `input`, its relation parameters"
  , "to rows of the input's sequences." ]

public export
flowRowsTs : DescTsDecl
flowRowsTs = descTs "FlowRows"
  [ "A relation parameter of a task read bound to the rows of a sequence attribute of the task's input: one row an"
  , "element, each attribute of the parameter by a term over the element and the input." ]

public export
keyedRowTs : DescTsDecl
keyedRowTs = descTs "KeyedRow"
  [ "A relation's tuple at a key, each key attribute bound from the task's input: a fact the task awaits, or one its"
  , "input is founded on (the input included in the relation)." ]

public export
taskTs : DescTsDecl
taskTs = descTs "Task" []

public export
finishTs : DescTsDecl
finishTs = descTs "Finish"
  [ "How a task group or root finishes, once all its children have: what it reads, outputs, and commits." ]

public export
taskGroupTs : DescTsDecl
taskGroupTs = descTs "TaskGroup" []

public export
cronFieldTs : DescTsDecl
cronFieldTs = descTs "CronField"
  [ "A cron field (UTC): every value, or the listed ones (the writer expands every range and stride)." ]

public export
cronTs : DescTsDecl
cronTs = descTs "Cron" []

public export
triggerTs : DescTsDecl
triggerTs = descTs "Trigger" []

public export
rootSourceTs : DescTsDecl
rootSourceTs = descTs "RootSource" []

public export
exclusiveTs : DescTsDecl
exclusiveTs = descTs "Exclusive" []

public export
windowTs : DescTsDecl
windowTs = descTs "Window" []

public export
preconditionTs : DescTsDecl
preconditionTs = descTs "Precondition" []

public export
rootTs : DescTsDecl
rootTs = descTs "Root" []

public export
edgeTs : DescTsDecl
edgeTs = descTs "Edge"
  [ "An edge: from a task or task group kind to another (never a root), and the spawns it makes. A start's context is its"
  , "task group's or root's input; an edge's the `from` kind's input and output." ]

public export
flowResourceTs : DescTsDecl
flowResourceTs = descTs "FlowResource" ["A resource of a flow: a pool of seats, each held by one task at a time."]

public export
emitMapTs : DescTsDecl
emitMapTs = descTs "EmitMap" ["Which module exports each exported declaration, by its kind and name (a set)."]

public export
exportTs : DescTsDecl
exportTs = descTs "Export" []

||| An export's arms: their tags are the kinds of declaration a module exports.
public export
declKindGroup : ArmGroup
declKindGroup = TagGroup (descTs "DeclKind" []) (descTsName "declKinds")

------------------------------------------------------------------------------------------------------------------------
-- The nodes outside every knot: records and sums, each with its decomposition
------------------------------------------------------------------------------------------------------------------------

public export
obj : {a : Type} -> Obj a -> Spec Outer a
obj o = SObj o

-- 2.2 Refinement, enumerated and sum types

-- 2.2 Refinement, enumerated and sum types

public export
checkArms : Arms Outer CheckDesc [[], [ExprDesc]]
checkArms = ACons (arm "none" (kind none) (\[] => CheckNone))
          $ ALast (arm "check" (kind $ member "predicate" (knot KExpr) none) (\[p] => CheckPredicate p))

public export
checkFrom : CheckDesc -> Choice [[], [ExprDesc]]
checkFrom CheckNone = Here []
checkFrom (CheckPredicate p) = There (Here [p])

0 checkInj : (c : Choice [[], [ExprDesc]]) -> checkFrom (injectArms checkArms c) = c
checkInj (Here []) = Refl
checkInj (There (Here [p])) = Refl

0 checkCovers : (x : CheckDesc) -> injectArms checkArms (checkFrom x) = x
checkCovers CheckNone = Refl
checkCovers (CheckPredicate _) = Refl

public export
checkObj : Obj CheckDesc
checkObj = sumObj checkTs checkArms checkFrom checkInj checkCovers Refl

public export
refinementObj : Obj RefinementDesc
refinementObj = recordObj refinementTs (member "base" (knot KType) $ member "check" (obj checkObj) $ member "name" nameS none)
  (\[b, c, n] => MkRefinement n b c) (\(MkRefinement n b c) => [b, c, n]) (\[_, _, _] => Refl) (\(MkRefinement _ _ _) => Refl) Refl

public export
enumValuesArms : Arms Outer EnumValuesDesc [[List Name], [List Name]]
enumValuesArms = ACons (arm "ordered" (kind $ member "values" (seqOf nameS) none) (\[vs] => ValuesOrdered vs))
               $ ALast (arm "unordered" (kind $ member "values" (setOf nameS) none) (\[vs] => ValuesUnordered vs))

public export
enumValuesFrom : EnumValuesDesc -> Choice [[List Name], [List Name]]
enumValuesFrom (ValuesOrdered vs) = Here [vs]
enumValuesFrom (ValuesUnordered vs) = There (Here [vs])

0 enumValuesInj : (c : Choice [[List Name], [List Name]]) -> enumValuesFrom (injectArms enumValuesArms c) = c
enumValuesInj (Here [_]) = Refl
enumValuesInj (There (Here [_])) = Refl

0 enumValuesCovers : (x : EnumValuesDesc) -> injectArms enumValuesArms (enumValuesFrom x) = x
enumValuesCovers (ValuesOrdered _) = Refl
enumValuesCovers (ValuesUnordered _) = Refl

public export
enumerationObj : Obj EnumerationDesc
enumerationObj =
  recordObj enumerationTs (member "name" nameS $ member "values" (obj (sumObj enumValuesTs enumValuesArms enumValuesFrom enumValuesInj enumValuesCovers Refl)) none)
    (\[n, v] => MkEnumeration n v) (\(MkEnumeration n v) => [n, v]) (\[_, _] => Refl) (\(MkEnumeration _ _) => Refl) Refl

public export
sumArmObj : Obj SumArmDesc
sumArmObj =
  recordObj sumArmTs (member "attributes" (setOf (knot KAttribute)) $ member "check" (obj checkObj) $ member "tag" nameS none)
    (\[as, c, t] => MkSumArm t as c) (\(MkSumArm t as c) => [as, c, t]) (\[_, _, _] => Refl) (\(MkSumArm _ _ _) => Refl) Refl

public export
sumTypeObj : Obj SumTypeDesc
sumTypeObj = recordObj sumTypeTs (member "arms" (set1 (obj sumArmObj)) $ member "name" nameS $ member "tags" nameS none)
  (\[as, n, t] => MkSumType n t as) (\(MkSumType n t as) => [as, n, t]) (\[_, _, _] => Refl) (\(MkSumType _ _ _) => Refl) Refl

-- 2.6 Queries

public export
paramTypeArms : Arms Outer ParamTypeDesc [[TypeDesc], [NonEmpty AttributeDesc]]
paramTypeArms = ACons (arm "scalar" (kind $ member "type" (knot KType) none) (\[t] => ParamScalar t))
              $ ALast (arm "relation" (member "heading" (set1 (knot KAttribute)) $ kind none) (\[h] => ParamRelation h))

public export
paramTypeFrom : ParamTypeDesc -> Choice [[TypeDesc], [NonEmpty AttributeDesc]]
paramTypeFrom (ParamScalar t) = Here [t]
paramTypeFrom (ParamRelation h) = There (Here [h])

0 paramTypeInj : (c : Choice [[TypeDesc], [NonEmpty AttributeDesc]]) -> paramTypeFrom (injectArms paramTypeArms c) = c
paramTypeInj (Here [_]) = Refl
paramTypeInj (There (Here [_])) = Refl

0 paramTypeCovers : (x : ParamTypeDesc) -> injectArms paramTypeArms (paramTypeFrom x) = x
paramTypeCovers (ParamScalar _) = Refl
paramTypeCovers (ParamRelation _) = Refl

public export
paramObj : Obj ParamDesc
paramObj =
  recordObj paramTs (member "name" nameS $ member "type" (obj (sumObj paramTypeTs paramTypeArms paramTypeFrom paramTypeInj paramTypeCovers Refl)) none)
    (\[n, t] => MkParam n t) (\(MkParam n t) => [n, t]) (\[_, _] => Refl) (\(MkParam _ _) => Refl) Refl

public export
premiseArms : Arms Outer PremiseDesc [[Name], []]
premiseArms = ACons (arm "held" (kind $ member "relation" nameS none) (\[r] => PremiseHeld r))
            $ ALast (arm "none" (kind none) (\[] => PremiseNone))
  -- (arms in their order of `kind`: held, none)

public export
premiseFrom : PremiseDesc -> Choice [[Name], []]
premiseFrom (PremiseHeld r) = Here [r]
premiseFrom PremiseNone = There (Here [])

0 premiseInj : (c : Choice [[Name], []]) -> premiseFrom (injectArms premiseArms c) = c
premiseInj (Here [_]) = Refl
premiseInj (There (Here [])) = Refl

0 premiseCovers : (x : PremiseDesc) -> injectArms premiseArms (premiseFrom x) = x
premiseCovers (PremiseHeld _) = Refl
premiseCovers PremiseNone = Refl

public export
queryObj : Obj QueryDesc
queryObj =
  recordObj queryTs (member "body" (knot KRelation) $ member "cardinality" (word cardinalityWords) $ memberDoc "gates" ["Predicates over the caller's claims and literals every call meets before the read runs, else it is refused (NotPermitted), never answered fewer rows; none for a read every bound caller may make."] (setOf (knot KExpr)) $
             member "name" nameS $ member "params" (setOf (obj paramObj)) $
             memberDoc "premise" ["What the call itself guarantees exists (Premise)."] (obj (sumObj premiseTs premiseArms premiseFrom premiseInj premiseCovers Refl)) $ memberDoc "scans" ["A set: the relations the query reads whole, binding no column of them (no key, no index prefix), each a read of", "every row the query states it pays. A whole read of a relation this set does not name is refused (GZ0307)."] (setOf nameS) none)
    (\[b, c, g, n, ps, pr, sc] => MkQuery n c ps b g sc pr) (\(MkQuery n c ps b g sc pr) => [b, c, g, n, ps, pr, sc])
    (\[_, _, _, _, _, _, _] => Refl) (\(MkQuery _ _ _ _ _ _ _) => Refl) Refl

public export
snapshotBodyObj : Obj SnapshotBodyDesc
snapshotBodyObj =
  recordObj snapshotBodyTs (member "body" (knot KRelation) $ member "cardinality" (word cardinalityWords) $ member "name" nameS $ memberDoc "scans" ["A set: the relations the body reads whole, as a query's scans: a whole read it does not name is refused (GZ0307)."] (setOf nameS) none)
    (\[b, c, n, sc] => MkSnapshotBody n c b sc) (\(MkSnapshotBody n c b sc) => [b, c, n, sc]) (\[_, _, _, _] => Refl)
    (\(MkSnapshotBody _ _ _ _) => Refl) Refl

public export
snapshotObj : Obj SnapshotDesc
snapshotObj =
  recordObj snapshotTs (member "bodies" (set1 (obj snapshotBodyObj)) $ member "name" nameS $ member "params" (setOf (obj paramObj)) none)
    (\[bs, n, ps] => MkSnapshot n ps bs) (\(MkSnapshot n ps bs) => [bs, n, ps]) (\[_, _, _] => Refl)
    (\(MkSnapshot _ _ _) => Refl) Refl

-- 2.3 Relations

public export
clockingArms : Arms Outer ClockingDesc [[], [Name]]
clockingArms = ACons (arm "own" (kind none) (\[] => ClockOwnRows))
             $ ALast (arm "group" (kind $ member "lockGroup" nameS none) (\[g] => ClockUnderGroup g))

public export
clockingFrom : ClockingDesc -> Choice [[], [Name]]
clockingFrom ClockOwnRows = Here []
clockingFrom (ClockUnderGroup g) = There (Here [g])

0 clockingInj : (c : Choice [[], [Name]]) -> clockingFrom (injectArms clockingArms c) = c
clockingInj (Here []) = Refl
clockingInj (There (Here [_])) = Refl

0 clockingCovers : (x : ClockingDesc) -> injectArms clockingArms (clockingFrom x) = x
clockingCovers ClockOwnRows = Refl
clockingCovers (ClockUnderGroup _) = Refl

public export
writeModeArms : Arms Outer WriteModeDesc [[ClockingDesc], [Name]]
writeModeArms =
  ACons (arm "insertOnly" (member "clock" (obj (sumObj clockingTs clockingArms clockingFrom clockingInj clockingCovers Refl)) $ kind none)
          (\[c] => WriteInsertOnly c))
  $ ALast (arm "mutable" (kind $ member "lockGroup" nameS none) (\[g] => WriteMutable g))

public export
writeModeFrom : WriteModeDesc -> Choice [[ClockingDesc], [Name]]
writeModeFrom (WriteInsertOnly c) = Here [c]
writeModeFrom (WriteMutable g) = There (Here [g])

0 writeModeInj : (c : Choice [[ClockingDesc], [Name]]) -> writeModeFrom (injectArms writeModeArms c) = c
writeModeInj (Here [_]) = Refl
writeModeInj (There (Here [_])) = Refl

0 writeModeCovers : (x : WriteModeDesc) -> injectArms writeModeArms (writeModeFrom x) = x
writeModeCovers (WriteInsertOnly _) = Refl
writeModeCovers (WriteMutable _) = Refl

public export
positionOrderArms : Arms Outer PositionOrderDesc [[], [Name]]
positionOrderArms = ACons (arm "unordered" (kind none) (\[] => PositionUnordered))
                  $ ALast (arm "by" (member "attribute" nameS $ kind none) (\[a] => PositionBy a))

public export
positionOrderFrom : PositionOrderDesc -> Choice [[], [Name]]
positionOrderFrom PositionUnordered = Here []
positionOrderFrom (PositionBy a) = There (Here [a])

0 positionOrderInj : (c : Choice [[], [Name]]) -> positionOrderFrom (injectArms positionOrderArms c) = c
positionOrderInj (Here []) = Refl
positionOrderInj (There (Here [_])) = Refl

0 positionOrderCovers : (x : PositionOrderDesc) -> injectArms positionOrderArms (positionOrderFrom x) = x
positionOrderCovers PositionUnordered = Refl
positionOrderCovers (PositionBy _) = Refl

public export
writingArms : Arms Outer WritingDesc [[], [], [], [ExprDesc], [], [ValueDesc]]
writingArms = ACons (arm "caller" (kind none) (\[] => WritingCaller))
            $ ACons (arm "transactionTime" (kind none) (\[] => WritingTransactionTime))
            $ ACons (arm "stamp" (kind none) (\[] => WritingStamp))
            $ ACons (arm "computed" (member "expr" (knot KExpr) $ kind none) (\[e] => WritingComputed e))
            $ ACons (arm "position" (kind none) (\[] => WritingPosition))
            $ ALast (arm "accumulated" (kind $ member "start" (knot KValue) none) (\[v] => WritingAccumulated v))

public export
writingFrom : WritingDesc -> Choice [[], [], [], [ExprDesc], [], [ValueDesc]]
writingFrom WritingCaller = Here []
writingFrom WritingTransactionTime = There (Here [])
writingFrom WritingStamp = There (There (Here []))
writingFrom (WritingComputed e) = There (There (There (Here [e])))
writingFrom WritingPosition = There (There (There (There (Here []))))
writingFrom (WritingAccumulated v) = There (There (There (There (There (Here [v])))))

0 writingInj : (c : Choice [[], [], [], [ExprDesc], [], [ValueDesc]]) -> writingFrom (injectArms writingArms c) = c
writingInj (Here []) = Refl
writingInj (There (Here [])) = Refl
writingInj (There (There (Here []))) = Refl
writingInj (There (There (There (Here [_])))) = Refl
writingInj (There (There (There (There (Here []))))) = Refl
writingInj (There (There (There (There (There (Here [_])))))) = Refl

0 writingCovers : (x : WritingDesc) -> injectArms writingArms (writingFrom x) = x
writingCovers WritingCaller = Refl
writingCovers WritingTransactionTime = Refl
writingCovers WritingStamp = Refl
writingCovers (WritingComputed _) = Refl
writingCovers WritingPosition = Refl
writingCovers (WritingAccumulated _) = Refl

public export
sequenceWritingArms : Arms Outer SequenceWritingDesc [[], [PositionOrderDesc]]
sequenceWritingArms =
  ACons (arm "caller" (kind none) (\[] => SequenceCaller))
  $ ALast (arm "position"
             (kind $ member "order" (obj (sumObj positionOrderTs positionOrderArms positionOrderFrom positionOrderInj positionOrderCovers Refl)) none)
             (\[o] => SequencePosition o))

public export
sequenceWritingFrom : SequenceWritingDesc -> Choice [[], [PositionOrderDesc]]
sequenceWritingFrom SequenceCaller = Here []
sequenceWritingFrom (SequencePosition o) = There (Here [o])

0 sequenceWritingInj : (c : Choice [[], [PositionOrderDesc]]) -> sequenceWritingFrom (injectArms sequenceWritingArms c) = c
sequenceWritingInj (Here []) = Refl
sequenceWritingInj (There (Here [_])) = Refl

0 sequenceWritingCovers : (x : SequenceWritingDesc) -> injectArms sequenceWritingArms (sequenceWritingFrom x) = x
sequenceWritingCovers SequenceCaller = Refl
sequenceWritingCovers (SequencePosition _) = Refl

||| A sequence constraint's `writing` member.
public export
sequenceWritingS : Spec Outer SequenceWritingDesc
sequenceWritingS = obj (sumObj sequenceWritingTs sequenceWritingArms sequenceWritingFrom sequenceWritingInj sequenceWritingCovers Refl)

public export
baseAttributeObj : Obj BaseAttributeDesc
baseAttributeObj =
  recordObj baseAttributeTs (member "name" nameS $ member "type" (knot KType) $
             member "writing" (obj (sumObj writingTs writingArms writingFrom writingInj writingCovers Refl)) none)
    (\[n, t, w] => MkBaseAttribute n t w) (\(MkBaseAttribute n t w) => [n, t, w]) (\[_, _, _] => Refl)
    (\(MkBaseAttribute _ _ _) => Refl) Refl

public export
importPinArms : Arms Outer ImportPinDesc [[], [Digest]]
importPinArms = ACons (arm "sameBundle" (kind none) (\[] => SameBundle))
              $ ALast (arm "pinnedDigest" (member "digest" (SLeaf LDigest) $ kind none) (\[d] => PinnedDigest d))

public export
importPinFrom : ImportPinDesc -> Choice [[], [Digest]]
importPinFrom SameBundle = Here []
importPinFrom (PinnedDigest d) = There (Here [d])

0 importPinInj : (c : Choice [[], [Digest]]) -> importPinFrom (injectArms importPinArms c) = c
importPinInj (Here []) = Refl
importPinInj (There (Here [_])) = Refl

0 importPinCovers : (x : ImportPinDesc) -> injectArms importPinArms (importPinFrom x) = x
importPinCovers SameBundle = Refl
importPinCovers (PinnedDigest _) = Refl

public export
importSourceObj : Obj ImportSourceDesc
importSourceObj =
  recordObj importSourceTs (member "definition" (obj (sumObj importPinTs importPinArms importPinFrom importPinInj importPinCovers Refl)) $ member "installation" nameS $ member "publication" nameS $
             member "publicationSchema" nameS none)
    (\[d, i, p, s] => MkImportSource i s p d) (\(MkImportSource i s p d) => [d, i, p, s]) (\[_, _, _, _] => Refl)
    (\(MkImportSource _ _ _ _) => Refl) Refl

public export
derivedKeyArms : Arms Outer DerivedKeyDesc [[], [NonEmpty Name]]
derivedKeyArms = ACons (arm "inferred" (kind none) (\[] => DerivedKeyInferred))
               $ ALast (arm "declared" (member "attributes" (seq1 nameS) $ kind none) (\[as] => DerivedKeyDeclared as))

public export
derivedKeyFrom : DerivedKeyDesc -> Choice [[], [NonEmpty Name]]
derivedKeyFrom DerivedKeyInferred = Here []
derivedKeyFrom (DerivedKeyDeclared as) = There (Here [as])

0 derivedKeyInj : (c : Choice [[], [NonEmpty Name]]) -> derivedKeyFrom (injectArms derivedKeyArms c) = c
derivedKeyInj (Here []) = Refl
derivedKeyInj (There (Here [_])) = Refl

0 derivedKeyCovers : (x : DerivedKeyDesc) -> injectArms derivedKeyArms (derivedKeyFrom x) = x
derivedKeyCovers DerivedKeyInferred = Refl
derivedKeyCovers (DerivedKeyDeclared _) = Refl

public export
DefinitionArms : List (List Type)
DefinitionArms =
  [ [NonEmpty BaseAttributeDesc, NonEmpty Name, WriteModeDesc], [RelationExprDesc, List ExprDesc, NonEmpty AttributeDesc, DerivedKeyDesc]
  , [NonEmpty AttributeDesc, NonEmpty Name, ImportSourceDesc] ]

public export
definitionArms : Arms Outer DefinitionDesc DefinitionArms
definitionArms =
  ACons (arm "base" (member "attributes" (set1 (obj baseAttributeObj)) $ member "key" (seq1 nameS) $ kind $
                     member "writeMode" (obj (sumObj writeModeTs writeModeArms writeModeFrom writeModeInj writeModeCovers Refl)) none)
          (\[as, k, m] => DefinitionBase k m as))
  $ ACons (arm "derived" (member "body" (knot KRelation) $ memberDoc "gates" ["Predicates over the caller's claims and literals that every program reading the relation (directly or through another derived relation) meets before its statements run, else it is refused (NotPermitted), never answered fewer rows."] (setOf (knot KExpr)) $ member "heading" (set1 (knot KAttribute)) $
                          member "key" (obj (sumObj derivedKeyTs derivedKeyArms derivedKeyFrom derivedKeyInj derivedKeyCovers Refl)) $ kind none)
            (\[b, g, h, k] => DefinitionDerived k h b g))
  $ ALast (arm "imported" (member "heading" (set1 (knot KAttribute)) $ member "key" (seq1 nameS) $ kind $
                           member "source" (obj importSourceObj) none)
            (\[h, k, s] => DefinitionImported k s h))

public export
definitionFrom : DefinitionDesc -> Choice DefinitionArms
definitionFrom (DefinitionBase k m as) = Here [as, k, m]
definitionFrom (DefinitionDerived k h b g) = There (Here [b, g, h, k])
definitionFrom (DefinitionImported k s h) = There (There (Here [h, k, s]))

0 definitionInj : (c : Choice DefinitionArms) -> definitionFrom (injectArms definitionArms c) = c
definitionInj (Here [_, _, _]) = Refl
definitionInj (There (Here [_, _, _, _])) = Refl
definitionInj (There (There (Here [_, _, _]))) = Refl

0 definitionCovers : (x : DefinitionDesc) -> injectArms definitionArms (definitionFrom x) = x
definitionCovers (DefinitionBase _ _ _) = Refl
definitionCovers (DefinitionDerived _ _ _ _) = Refl
definitionCovers (DefinitionImported _ _ _) = Refl

public export
relationObj : Obj RelationDesc
relationObj =
  recordObj relationTs (member "definition" (obj (sumObj definitionTs definitionArms definitionFrom definitionInj definitionCovers Refl)) $
             member "name" nameS none)
    (\[d, n] => MkRelation n d) (\(MkRelation n d) => [d, n]) (\[_, _] => Refl) (\(MkRelation _ _) => Refl) Refl

-- 2.4 Constraints, lock groups, functions

public export
termArms : Arms Outer TermDesc [[Name], [Name], [Name], [Name, Name, Name]]
termArms = ACons (arm "attribute" (member "attribute" nameS $ kind none) (\[a] => TermAttribute a))
         $ ACons (arm "overlap" (member "attribute" nameS $ kind none) (\[a] => TermOverlap a))
         $ ACons (arm "pred" (member "attribute" nameS $ kind none) (\[a] => TermPred a))
         $ ALast (arm "sumField" (member "attribute" nameS $ member "field" nameS $ kind $ member "tag" nameS none) (\[a, f, t] => TermSumField a t f))

public export
termFrom : TermDesc -> Choice [[Name], [Name], [Name], [Name, Name, Name]]
termFrom (TermAttribute a) = Here [a]
termFrom (TermOverlap a) = There (Here [a])
termFrom (TermPred a) = There (There (Here [a]))
termFrom (TermSumField a t f) = There (There (There (Here [a, f, t])))

0 termInj : (c : Choice [[Name], [Name], [Name], [Name, Name, Name]]) -> termFrom (injectArms termArms c) = c
termInj (Here [_]) = Refl
termInj (There (Here [_])) = Refl
termInj (There (There (Here [_]))) = Refl
termInj (There (There (There (Here [_, _, _])))) = Refl

0 termCovers : (x : TermDesc) -> injectArms termArms (termFrom x) = x
termCovers (TermAttribute _) = Refl
termCovers (TermOverlap _) = Refl
termCovers (TermPred _) = Refl
termCovers (TermSumField _ _ _) = Refl

public export
sideObj : Obj SideDesc
sideObj =
  recordObj sideTs (member "relation" nameS $ member "terms" (seq1 (obj (sumObj termTs termArms termFrom termInj termCovers Refl))) $
             member "where" (setOf (knot KExpr)) none)
    (\[r, t, w] => MkSide r t w) (\(MkSide r t w) => [r, t, w]) (\[_, _, _] => Refl) (\(MkSide _ _ _) => Refl) Refl

public export
slotsObj : Obj SlotsDesc
slotsObj = recordObj slotsTs (member "count" nameS $ member "owner" nameS none)
  (\[c, o] => MkSlots o c) (\(MkSlots o c) => [c, o]) (\[_, _] => Refl) (\(MkSlots _ _) => Refl) Refl

public export
foreignRootTargetArms : Arms Outer ForeignRootTargetDesc [[Name], [Name]]
foreignRootTargetArms =
  ACons (arm "program" (kind $ member "program" nameS none) (\[p] => ForeignRootProgram p))
  $ ALast (arm "principal" (kind $ member "principal" nameS none) (\[p] => ForeignRootPrincipal p))

public export
foreignRootTargetFrom : ForeignRootTargetDesc -> Choice [[Name], [Name]]
foreignRootTargetFrom (ForeignRootProgram p) = Here [p]
foreignRootTargetFrom (ForeignRootPrincipal p) = There (Here [p])

0 foreignRootTargetInj : (c : Choice [[Name], [Name]]) -> foreignRootTargetFrom (injectArms foreignRootTargetArms c) = c
foreignRootTargetInj (Here [_]) = Refl
foreignRootTargetInj (There (Here [_])) = Refl

0 foreignRootTargetCovers : (x : ForeignRootTargetDesc) -> injectArms foreignRootTargetArms (foreignRootTargetFrom x) = x
foreignRootTargetCovers (ForeignRootProgram _) = Refl
foreignRootTargetCovers (ForeignRootPrincipal _) = Refl

public export
foreignRootTargetObj : Obj ForeignRootTargetDesc
foreignRootTargetObj = sumObj foreignRootTargetTs foreignRootTargetArms foreignRootTargetFrom foreignRootTargetInj foreignRootTargetCovers Refl

public export
ConstraintRuleArms : List (List Type)
ConstraintRuleArms =
  [ [SideDesc], [SideDesc, SideDesc], [ExprDesc, Name], [RelationExprDesc], [Name], [Name, Name, SequenceWritingDesc]
  , [SideDesc, SlotsDesc, SequenceWritingDesc], [SideDesc, NonEmpty Name, SlotsDesc, SequenceWritingDesc]
  , [SideDesc, Name, MonoidDesc, SideDesc], [SideDesc, SlotsDesc], [NonEmpty Name, Name, Name], [SideDesc, Name]
  , [LockScopeDesc, MaxGrowthDesc, SafeNat, SafeNat, SafeNat, SafeNat, SafeNat, SafeNat, Name]
  , [ForeignRootTargetDesc] ]

public export
constraintRuleArms : Arms Outer ConstraintRuleDesc ConstraintRuleArms
constraintRuleArms =
  ACons (arm "key" (kind $ member "side" (obj sideObj) none) (\[s] => RuleKey s))
  $ ACons (arm "inclusion" (member "from" (obj sideObj) $ kind $ member "to" (obj sideObj) none) (\[f, t] => RuleInclusion f t))
  $ ACons (arm "tuple" (kind $ member "predicate" (knot KExpr) $ member "relation" nameS none) (\[p, r] => RuleTuple r p))
  $ ACons (arm "denial" (kind $ member "violations" (knot KRelation) none) (\[v] => RuleDenial v))
  $ ACons (arm "firstWriterWinsKey" (kind $ member "relation" nameS none) (\[r] => RuleFirstWriterWinsKey r))
  $ ACons (arm "denseSequence" (member "attribute" nameS $ kind $ member "relation" nameS $ member "writing" sequenceWritingS none)
            (\[a, r, w] => RuleDenseSequence r a w))
  $ ACons (arm "sequence" (kind $ member "member" (obj sideObj) $ member "slots" (obj slotsObj) $ member "writing" sequenceWritingS none)
            (\[m, s, w] => RuleSequence m s w))
  $ ACons (arm "hierarchy" (kind $ member "member" (obj sideObj) $ member "root" (seq1 nameS) $ member "slots" (obj slotsObj) $
                            member "writing" sequenceWritingS none)
            (\[m, r, s, w] => RuleHierarchy m s r w))
  $ ACons (arm "fold" (member "end" (obj sideObj) $ member "family" nameS $ kind $ member "monoid" (word monoidWords) $
                       member "step" (obj sideObj) none)
            (\[e, f, m, s] => RuleFold f m s e))
  $ ACons (arm "counted" (kind $ member "member" (obj sideObj) $ member "slots" (obj slotsObj) none) (\[m, s] => RuleCounted m s))
  $ ACons (arm "erasableLink" (member "columns" (seq1 nameS) $ kind $ member "lockGroup" nameS $ member "relation" nameS none)
            (\[c, g, r] => RuleErasableLink g r c))
  $ ACons (arm "eraseGuard" (member "blocker" (obj sideObj) $ kind $ member "lockGroup" nameS none) (\[b, g] => RuleEraseGuard g b))
  $ ACons (arm "actionBudget"
            (kind $ member "lockScope" (word lockScopeWords) $ member "maxGrowth" (word maxGrowthWords)
             $ member "maxHeapFetches" safeNatS $ member "maxIndexSeeks" safeNatS $ member "maxMaterializations" safeNatS
             $ member "maxStatements" safeNatS $ member "maxTrips" safeNatS $ member "maxUnboundedPasses" safeNatS
             $ member "program" nameS none)
            (\[ls, mg, mh, mi, mm, ms, mt, mu, p] => RuleActionBudget p mt mi mh mg mu mm ms ls))
  $ ALast (arm "noForeignRoot" (kind $ member "target" (obj foreignRootTargetObj) none) (\[t] => RuleNoForeignRoot t))

public export
constraintRuleFrom : ConstraintRuleDesc -> Choice ConstraintRuleArms
constraintRuleFrom (RuleKey s) = Here [s]
constraintRuleFrom (RuleInclusion f t) = There (Here [f, t])
constraintRuleFrom (RuleTuple r p) = There (There (Here [p, r]))
constraintRuleFrom (RuleDenial v) = There (There (There (Here [v])))
constraintRuleFrom (RuleFirstWriterWinsKey r) = There (There (There (There (Here [r]))))
constraintRuleFrom (RuleDenseSequence r a w) = There (There (There (There (There (Here [a, r, w])))))
constraintRuleFrom (RuleSequence m s w) = There (There (There (There (There (There (Here [m, s, w]))))))
constraintRuleFrom (RuleHierarchy m s r w) = There (There (There (There (There (There (There (Here [m, r, s, w])))))))
constraintRuleFrom (RuleFold f m s e) = There (There (There (There (There (There (There (There (Here [e, f, m, s]))))))))
constraintRuleFrom (RuleCounted m s) = There (There (There (There (There (There (There (There (There (Here [m, s])))))))))
constraintRuleFrom (RuleErasableLink g r c) = There (There (There (There (There (There (There (There (There (There (Here [c, g, r]))))))))))
constraintRuleFrom (RuleEraseGuard g b) = There (There (There (There (There (There (There (There (There (There (There (Here [b, g])))))))))))
constraintRuleFrom (RuleActionBudget p mt mi mh mg mu mm ms ls) =
  There (There (There (There (There (There (There (There (There (There (There (There (Here [ls, mg, mh, mi, mm, ms, mt, mu, p]))))))))))))
constraintRuleFrom (RuleNoForeignRoot t) =
  There (There (There (There (There (There (There (There (There (There (There (There (There (Here [t])))))))))))))

0 constraintRuleInj : (c : Choice ConstraintRuleArms) -> constraintRuleFrom (injectArms constraintRuleArms c) = c
constraintRuleInj (Here [_]) = Refl
constraintRuleInj (There (Here [_, _])) = Refl
constraintRuleInj (There (There (Here [_, _]))) = Refl
constraintRuleInj (There (There (There (Here [_])))) = Refl
constraintRuleInj (There (There (There (There (Here [_]))))) = Refl
constraintRuleInj (There (There (There (There (There (Here [_, _, _])))))) = Refl
constraintRuleInj (There (There (There (There (There (There (Here [_, _, _]))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (Here [_, _, _, _])))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (Here [_, _, _, _]))))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (There (Here [_, _])))))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (There (There (There (Here [_, _])))))))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _, _, _, _, _, _, _]))))))))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [_])))))))))))))) = Refl

0 constraintRuleCovers : (x : ConstraintRuleDesc) -> injectArms constraintRuleArms (constraintRuleFrom x) = x
constraintRuleCovers (RuleKey _) = Refl
constraintRuleCovers (RuleInclusion _ _) = Refl
constraintRuleCovers (RuleTuple _ _) = Refl
constraintRuleCovers (RuleDenial _) = Refl
constraintRuleCovers (RuleFirstWriterWinsKey _) = Refl
constraintRuleCovers (RuleDenseSequence _ _ _) = Refl
constraintRuleCovers (RuleSequence _ _ _) = Refl
constraintRuleCovers (RuleHierarchy _ _ _ _) = Refl
constraintRuleCovers (RuleFold _ _ _ _) = Refl
constraintRuleCovers (RuleCounted _ _) = Refl
constraintRuleCovers (RuleErasableLink _ _ _) = Refl
constraintRuleCovers (RuleEraseGuard _ _) = Refl
constraintRuleCovers (RuleActionBudget _ _ _ _ _ _ _ _ _) = Refl
constraintRuleCovers (RuleNoForeignRoot _) = Refl

public export
constraintObj : Obj ConstraintDesc
constraintObj =
  recordObj constraintTs (member "disclosure" (word disclosureWords) $ member "name" nameS $
             member "rule" (obj (sumObj constraintRuleTs constraintRuleArms constraintRuleFrom constraintRuleInj constraintRuleCovers Refl)) none)
    (\[d, n, r] => MkConstraint n d r) (\(MkConstraint n d r) => [d, n, r]) (\[_, _, _] => Refl) (\(MkConstraint _ _ _) => Refl) Refl

public export
retentionArms : Arms Outer RetentionDesc [[], [Name, Name]]
retentionArms = ACons (arm "kept" (kind none) (\[] => RetentionKept))
              $ ALast (arm "erasable" (member "by" nameS $ member "identity" nameS $ kind none) (\[b, i] => RetentionErasable i b))

public export
retentionFrom : RetentionDesc -> Choice [[], [Name, Name]]
retentionFrom RetentionKept = Here []
retentionFrom (RetentionErasable i b) = There (Here [b, i])

0 retentionInj : (c : Choice [[], [Name, Name]]) -> retentionFrom (injectArms retentionArms c) = c
retentionInj (Here []) = Refl
retentionInj (There (Here [_, _])) = Refl

0 retentionCovers : (x : RetentionDesc) -> injectArms retentionArms (retentionFrom x) = x
retentionCovers RetentionKept = Refl
retentionCovers (RetentionErasable _ _) = Refl

public export
lockingArms : Arms Outer Locking [[], [NonEmpty Name]]
lockingArms = ACons (arm "keyed" (kind none) (\[] => LockingKeyed))
            $ ALast (arm "bulk" (member "by" (seq1 nameS) $ kind none) (\[b] => LockingBulk b))

public export
lockingFrom : Locking -> Choice [[], [NonEmpty Name]]
lockingFrom LockingKeyed = Here []
lockingFrom (LockingBulk b) = There (Here [b])

0 lockingInj : (c : Choice [[], [NonEmpty Name]]) -> lockingFrom (injectArms lockingArms c) = c
lockingInj (Here []) = Refl
lockingInj (There (Here [_])) = Refl

0 lockingCovers : (x : Locking) -> injectArms lockingArms (lockingFrom x) = x
lockingCovers LockingKeyed = Refl
lockingCovers (LockingBulk _) = Refl

public export
lockGroupObj : Obj LockGroupDesc
lockGroupObj =
  recordObj lockGroupTs (member "firstInsert" (word firstInsertWords) $ member "key" (seq1 (knot KAttribute)) $
             member "locking" (obj (sumObj lockingTs lockingArms lockingFrom lockingInj lockingCovers Refl)) $ member "name" nameS $
             member "retention" (obj (sumObj retentionTs retentionArms retentionFrom retentionInj retentionCovers Refl)) none)
    (\[f, k, l, n, r] => MkLockGroup n k f l r) (\(MkLockGroup n k f l r) => [f, k, l, n, r]) (\[_, _, _, _, _] => Refl)
    (\(MkLockGroup _ _ _ _ _) => Refl) Refl

public export
returnsArms : Arms Outer FnReturnsDesc [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]
returnsArms = ACons (arm "scalar" (kind $ member "type" (knot KType) none) (\[t] => ReturnsScalar t))
            $ ALast (arm "relation" (member "heading" (seq1 (knot KAttribute)) $ kind $ member "rows" positiveS none)
                      (\[h, r] => ReturnsRelation h r))

public export
returnsFrom : FnReturnsDesc -> Choice [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]
returnsFrom (ReturnsScalar t) = Here [t]
returnsFrom (ReturnsRelation h r) = There (Here [h, r])

0 returnsInj : (c : Choice [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]) -> returnsFrom (injectArms returnsArms c) = c
returnsInj (Here [_]) = Refl
returnsInj (There (Here [_, _])) = Refl

0 returnsCovers : (x : FnReturnsDesc) -> injectArms returnsArms (returnsFrom x) = x
returnsCovers (ReturnsScalar _) = Refl
returnsCovers (ReturnsRelation _ _) = Refl

public export
fnObj : Obj FnDesc
fnObj =
  recordObj fnTs (member "args" (seqOf (knot KAttribute)) $ member "body" pgTextS $ member "language" (word languageWords) $
             member "name" nameS $ member "returns" (obj (sumObj returnsTs returnsArms returnsFrom returnsInj returnsCovers Refl)) $
             member "volatility" (word volatilityWords) none)
    (\[a, b, l, n, r, v] => MkFn n a r l v b) (\(MkFn n a r l v b) => [a, b, l, n, r, v]) (\[_, _, _, _, _, _] => Refl)
    (\(MkFn _ _ _ _ _ _) => Refl) Refl

-- 2.7 Update programs

public export
tuplesArms : Arms Outer TuplesDesc [[Name], [Name], [RelationExprDesc]]
tuplesArms = ACons (arm "param" (kind $ member "name" nameS none) (\[n] => TuplesParam n))
           $ ACons (arm "let" (kind $ member "name" nameS none) (\[n] => TuplesLet n))
           $ ALast (arm "expr" (member "body" (knot KRelation) $ kind none) (\[b] => TuplesExpr b))

public export
tuplesFrom : TuplesDesc -> Choice [[Name], [Name], [RelationExprDesc]]
tuplesFrom (TuplesParam n) = Here [n]
tuplesFrom (TuplesLet n) = There (Here [n])
tuplesFrom (TuplesExpr b) = There (There (Here [b]))

0 tuplesInj : (c : Choice [[Name], [Name], [RelationExprDesc]]) -> tuplesFrom (injectArms tuplesArms c) = c
tuplesInj (Here [_]) = Refl
tuplesInj (There (Here [_])) = Refl
tuplesInj (There (There (Here [_]))) = Refl

0 tuplesCovers : (x : TuplesDesc) -> injectArms tuplesArms (tuplesFrom x) = x
tuplesCovers (TuplesParam _) = Refl
tuplesCovers (TuplesLet _) = Refl
tuplesCovers (TuplesExpr _) = Refl

public export
branchObj : Obj BranchDesc
branchObj =
  recordObj branchTs (member "guards" (setOf (knot KExpr)) $
             member "tuples" (obj (sumObj tuplesTs tuplesArms tuplesFrom tuplesInj tuplesCovers Refl)) none)
    (\[g, t] => MkBranchDesc t g) (\(MkBranchDesc t g) => [g, t]) (\[_, _] => Refl) (\(MkBranchDesc _ _) => Refl) Refl

public export
ChangeTargetArms : List (List Type)
ChangeTargetArms = [[Name], [Name], [Name, Name]]

||| A change's target: a relation, or a den root's request or request sequence, by the root itself.
public export
changeTargetArms : Arms Outer ChangeTarget ChangeTargetArms
changeTargetArms =
  ACons (arm "relation" (kind $ member "name" nameS none) (\[n] => TargetRelation n))
  $ ACons (arm "request" (kind $ member "root" nameS none) (\[r] => TargetRequest r))
  $ ALast (arm "requestSequence" (member "field" nameS $ kind $ member "root" nameS none) (\[f, r] => TargetRequestSequence r f))

public export
changeTargetFrom : ChangeTarget -> Choice ChangeTargetArms
changeTargetFrom (TargetRelation n) = Here [n]
changeTargetFrom (TargetRequest r) = There (Here [r])
changeTargetFrom (TargetRequestSequence r f) = There (There (Here [f, r]))

0 changeTargetInj : (c : Choice ChangeTargetArms) -> changeTargetFrom (injectArms changeTargetArms c) = c
changeTargetInj (Here [_]) = Refl
changeTargetInj (There (Here [_])) = Refl
changeTargetInj (There (There (Here [_, _]))) = Refl

0 changeTargetCovers : (x : ChangeTarget) -> injectArms changeTargetArms (changeTargetFrom x) = x
changeTargetCovers (TargetRelation _) = Refl
changeTargetCovers (TargetRequest _) = Refl
changeTargetCovers (TargetRequestSequence _ _) = Refl

public export
changeObj : Obj ChangeDesc
changeObj =
  recordObj changeTs (member "branches" (set1 (obj branchObj)) $ member "op" (word changeOpWords) $
             member "target" (obj (sumObj changeTargetTs changeTargetArms changeTargetFrom changeTargetInj changeTargetCovers Refl)) none)
    (\[b, o, t] => MkChange o t b) (\(MkChange o t b) => [b, o, t]) (\[_, _, _] => Refl)
    (\(MkChange _ _ _) => Refl) Refl

public export
letObj : Obj LetDesc
letObj = recordObj letTs (member "body" (knot KRelation) $ member "name" nameS none)
  (\[b, n] => MkLetDesc n b) (\(MkLetDesc n b) => [b, n]) (\[_, _] => Refl) (\(MkLetDesc _ _) => Refl) Refl

public export
stratumObj : Obj StratumDesc
stratumObj = recordObj stratumTs (member "changes" (set1 (obj changeObj)) $ member "lets" (seqOf (obj letObj)) none)
  (\[c, l] => MkStratumDesc l c) (\(MkStratumDesc l c) => [c, l]) (\[_, _] => Refl) (\(MkStratumDesc _ _) => Refl) Refl

public export
readBackObj : Obj ReadBackDesc
readBackObj = recordObj readBackTs (member "body" (knot KRelation) $ member "name" nameS none)
  (\[b, n] => MkReadBack n b) (\(MkReadBack n b) => [b, n]) (\[_, _] => Refl) (\(MkReadBack _ _) => Refl) Refl

public export
expectedObj : Obj ExpectedDesc
expectedObj = recordObj expectedTs
  (member "arm" nameS $ member "constraint" nameS $ member "status" (word expectedStatusWords) none)
  (\[a, c, s] => MkExpected c a s) (\(MkExpected c a s) => [a, c, s]) (\[_, _, _] => Refl) (\(MkExpected _ _ _) => Refl) Refl

public export
outcomeArmKindTs : DescTsDecl
outcomeArmKindTs = descTs "OutcomeArmKind"
  [ "Whether an outcome arm is a post-state committed arm, a pre-state 4xx refused arm, or a pre-state 200 unchanged arm." ]

public export
outcomeArmKindArms : Arms Outer OutcomeArmKindDesc [[], [ArmPolarity, RefusalStatus], [ArmPolarity]]
outcomeArmKindArms =
  ACons (arm "committed" (kind none) (\[] => ArmCommitted))
  $ ACons (arm "refused" (kind $ member "polarity" (word armPolarityWords) $ member "status" (word refusalStatusWords) none) (\[p, s] => ArmRefused p s))
  $ ALast (arm "unchanged" (kind $ member "polarity" (word armPolarityWords) none) (\[p] => ArmUnchanged p))

public export
outcomeArmKindFrom : OutcomeArmKindDesc -> Choice [[], [ArmPolarity, RefusalStatus], [ArmPolarity]]
outcomeArmKindFrom ArmCommitted = Here []
outcomeArmKindFrom (ArmRefused p s) = There (Here [p, s])
outcomeArmKindFrom (ArmUnchanged p) = There (There (Here [p]))

public export
0 outcomeArmKindInj : (c : Choice [[], [ArmPolarity, RefusalStatus], [ArmPolarity]]) -> outcomeArmKindFrom (injectArms outcomeArmKindArms c) = c
outcomeArmKindInj (Here []) = Refl
outcomeArmKindInj (There (Here [_, _])) = Refl
outcomeArmKindInj (There (There (Here [_]))) = Refl

public export
0 outcomeArmKindCovers : (x : OutcomeArmKindDesc) -> injectArms outcomeArmKindArms (outcomeArmKindFrom x) = x
outcomeArmKindCovers ArmCommitted = Refl
outcomeArmKindCovers (ArmRefused _ _) = Refl
outcomeArmKindCovers (ArmUnchanged _) = Refl

public export
outcomeArmTs : DescTsDecl
outcomeArmTs = descTs "OutcomeArm"
  [ "One arm of an update program's outcome: its name, its body, and its kind (committed, refused, or unchanged)." ]

public export
outcomeArmObj : Obj OutcomeArmDesc
outcomeArmObj =
  recordObj outcomeArmTs
    (member "arm" nameS $ member "body" (knot KRelation) $
     member "form" (obj (sumObj outcomeArmKindTs outcomeArmKindArms outcomeArmKindFrom outcomeArmKindInj outcomeArmKindCovers Refl)) none)
    (\[a, b, k] => MkOutcomeArm a b k) (\(MkOutcomeArm a b k) => [a, b, k]) (\[_, _, _] => Refl) (\(MkOutcomeArm _ _ _) => Refl) Refl

public export
updateProgramObj : Obj UpdateProgramDesc
updateProgramObj =
  recordObj updateProgramTs (member "expected" (setOf (obj expectedObj)) $
             memberDoc "gates" ["Predicates over the caller's claims and literals every call must meet before any statement, else it is refused (NotPermitted); none for a program every bound caller may call."] (setOf (knot KExpr)) $ member "mode" (word programModeWords) $ member "name" nameS $
             memberDoc "outcome" ["A sequence: the call's outcome, the first arm whose body yields a tuple in the call's final state, the last arm's body total; none for a program whose result is its commit and read-backs alone."] (seqOf (obj outcomeArmObj)) $
             member "params" (setOf (obj paramObj)) $
             member "reads" (setOf (obj readBackObj)) $ member "strata" (seq1 (obj stratumObj)) none)
    (\[e, g, m, n, o, p, r, c] => MkUpdateProgram n m p c r e g o) (\(MkUpdateProgram n m p c r e g o) => [e, g, m, n, o, p, r, c])
    (\[_, _, _, _, _, _, _, _] => Refl) (\(MkUpdateProgram _ _ _ _ _ _ _ _) => Refl) Refl

-- 2.8 Access

public export
tokenAtArms : Arms Outer TokenAtDesc [[], [Name]]
tokenAtArms = ACons (arm "payload" (kind none) (\[] => AtPayload))
            $ ALast (arm "claim" (member "claim" nameS $ kind none) (\[c] => AtClaim c))

public export
tokenAtFrom : TokenAtDesc -> Choice [[], [Name]]
tokenAtFrom AtPayload = Here []
tokenAtFrom (AtClaim c) = There (Here [c])

0 tokenAtInj : (c : Choice [[], [Name]]) -> tokenAtFrom (injectArms tokenAtArms c) = c
tokenAtInj (Here []) = Refl
tokenAtInj (There (Here [_])) = Refl

0 tokenAtCovers : (x : TokenAtDesc) -> injectArms tokenAtArms (tokenAtFrom x) = x
tokenAtCovers AtPayload = Refl
tokenAtCovers (AtClaim _) = Refl

public export
claimsSourceArms : Arms Outer ClaimsSourceDesc [[TokenAtDesc], []]
claimsSourceArms =
  ACons (arm "token" (member "at" (obj (sumObj tokenAtTs tokenAtArms tokenAtFrom tokenAtInj tokenAtCovers Refl)) $ kind none) (\[a] => SourceToken a))
  $ ALast (arm "attested" (kind none) (\[] => SourceAttested))

public export
claimsSourceFrom : ClaimsSourceDesc -> Choice [[TokenAtDesc], []]
claimsSourceFrom (SourceToken a) = Here [a]
claimsSourceFrom SourceAttested = There (Here [])

0 claimsSourceInj : (c : Choice [[TokenAtDesc], []]) -> claimsSourceFrom (injectArms claimsSourceArms c) = c
claimsSourceInj (Here [_]) = Refl
claimsSourceInj (There (Here [])) = Refl

0 claimsSourceCovers : (x : ClaimsSourceDesc) -> injectArms claimsSourceArms (claimsSourceFrom x) = x
claimsSourceCovers (SourceToken _) = Refl
claimsSourceCovers SourceAttested = Refl

public export
claimArmObj : Obj ClaimArmDesc
claimArmObj = recordObj claimArmTs (member "attributes" (set1 nameS) $ member "name" nameS none)
  (\[a, n] => MkClaimArm n a) (\(MkClaimArm n a) => [a, n]) (\[_, _] => Refl) (\(MkClaimArm _ _) => Refl) Refl

public export
claimsShapeArms : Arms Outer ClaimsShapeDesc [[], [NonEmpty ClaimArmDesc]]
claimsShapeArms = ACons (arm "product" (kind none) (\[] => ClaimsProduct))
                $ ALast (arm "sum" (member "arms" (seq1 (obj claimArmObj)) $ kind none) (\[xs] => ClaimsSum xs))

public export
claimsShapeFrom : ClaimsShapeDesc -> Choice [[], [NonEmpty ClaimArmDesc]]
claimsShapeFrom ClaimsProduct = Here []
claimsShapeFrom (ClaimsSum xs) = There (Here [xs])

0 claimsShapeInj : (c : Choice [[], [NonEmpty ClaimArmDesc]]) -> claimsShapeFrom (injectArms claimsShapeArms c) = c
claimsShapeInj (Here []) = Refl
claimsShapeInj (There (Here [_])) = Refl

0 claimsShapeCovers : (x : ClaimsShapeDesc) -> injectArms claimsShapeArms (claimsShapeFrom x) = x
claimsShapeCovers ClaimsProduct = Refl
claimsShapeCovers (ClaimsSum _) = Refl

public export
claimsObj : Obj ClaimsDesc
claimsObj =
  recordObj claimsTs (member "attributes" (set1 (knot KAttribute)) $ member "name" nameS $
             member "shape" (obj (sumObj claimsShapeTs claimsShapeArms claimsShapeFrom claimsShapeInj claimsShapeCovers Refl)) $
             member "source" (obj (sumObj claimsSourceTs claimsSourceArms claimsSourceFrom claimsSourceInj claimsSourceCovers Refl)) none)
    (\[a, n, h, s] => MkClaims n a h s) (\(MkClaims n a h s) => [a, n, h, s]) (\[_, _, _, _] => Refl) (\(MkClaims _ _ _ _) => Refl) Refl

public export
policyTuplesArms : Arms Outer PolicyTuplesDesc [[ExprDesc], [], [ExprDesc]]
policyTuplesArms = ACons (arm "admitsWrites" (kind $ member "predicate" (knot KExpr) none) (\[p] => PolicyAdmitsWrites p))
                 $ ACons (arm "all" (kind none) (\[] => PolicyAll))
                 $ ALast (arm "where" (kind $ member "predicate" (knot KExpr) none) (\[p] => PolicyWhere p))

public export
policyTuplesFrom : PolicyTuplesDesc -> Choice [[ExprDesc], [], [ExprDesc]]
policyTuplesFrom (PolicyAdmitsWrites p) = Here [p]
policyTuplesFrom PolicyAll = There (Here [])
policyTuplesFrom (PolicyWhere p) = There (There (Here [p]))

0 policyTuplesInj : (c : Choice [[ExprDesc], [], [ExprDesc]]) -> policyTuplesFrom (injectArms policyTuplesArms c) = c
policyTuplesInj (Here [_]) = Refl
policyTuplesInj (There (Here [])) = Refl
policyTuplesInj (There (There (Here [_]))) = Refl

0 policyTuplesCovers : (x : PolicyTuplesDesc) -> injectArms policyTuplesArms (policyTuplesFrom x) = x
policyTuplesCovers (PolicyAdmitsWrites _) = Refl
policyTuplesCovers PolicyAll = Refl
policyTuplesCovers (PolicyWhere _) = Refl

public export
policyTuplesObj : Obj PolicyTuplesDesc
policyTuplesObj = sumObj policyTuplesTs policyTuplesArms policyTuplesFrom policyTuplesInj policyTuplesCovers Refl

public export
policyObj : Obj PolicyDesc
policyObj =
  recordObj policyTs (member "principal" nameS $ member "relation" nameS $
             member "rows" (obj policyTuplesObj) none)
    (\[p, r, u] => MkPolicy p r u) (\(MkPolicy p r u) => [p, r, u]) (\[_, _, _] => Refl) (\(MkPolicy _ _ _) => Refl) Refl

||| A release: its kind is its tag, so the node is a sum over the release kinds.
public export
releaseArms : Arms Outer ReleaseDesc [[Name], [Name]]
releaseArms = ACons (armIn releaseKindGroup "guarded" (kind $ member "relation" nameS none) (\[r] => MkRelease r ReleaseGuarded))
            $ ALast (armIn releaseKindGroup "interactive" (kind $ member "relation" nameS none) (\[r] => MkRelease r ReleaseInteractive))

public export
releaseFrom : ReleaseDesc -> Choice [[Name], [Name]]
releaseFrom (MkRelease r ReleaseGuarded) = Here [r]
releaseFrom (MkRelease r ReleaseInteractive) = There (Here [r])

0 releaseInj : (c : Choice [[Name], [Name]]) -> releaseFrom (injectArms releaseArms c) = c
releaseInj (Here [_]) = Refl
releaseInj (There (Here [_])) = Refl

0 releaseCovers : (x : ReleaseDesc) -> injectArms releaseArms (releaseFrom x) = x
releaseCovers (MkRelease _ ReleaseGuarded) = Refl
releaseCovers (MkRelease _ ReleaseInteractive) = Refl

public export
scopeThroughTs : DescTsDecl
scopeThroughTs = descTs "ScopeThrough"
  [ "How a scope's claim reaches its refinement's values: `claim`, the claim is the value; `mapping`, the `target` of the"
  , "one row of `relation` whose `source`, its key, equals the claim." ]

public export
scopeThroughArms : Arms Outer ScopeThroughDesc [[], [Name, Name, Name]]
scopeThroughArms = ACons (arm "claim" (kind none) (\[] => ThroughClaim))
                 $ ALast (arm "mapping" (kind $ member "relation" nameS $ member "source" nameS $ member "target" nameS none)
                            (\[r, s, t] => ThroughMapping r s t))

public export
scopeThroughFrom : ScopeThroughDesc -> Choice [[], [Name, Name, Name]]
scopeThroughFrom ThroughClaim = Here []
scopeThroughFrom (ThroughMapping r s t) = There (Here [r, s, t])

0 scopeThroughInj : (c : Choice [[], [Name, Name, Name]]) -> scopeThroughFrom (injectArms scopeThroughArms c) = c
scopeThroughInj (Here []) = Refl
scopeThroughInj (There (Here [_, _, _])) = Refl

0 scopeThroughCovers : (x : ScopeThroughDesc) -> injectArms scopeThroughArms (scopeThroughFrom x) = x
scopeThroughCovers ThroughClaim = Refl
scopeThroughCovers (ThroughMapping _ _ _) = Refl

public export
scopeThroughObj : Obj ScopeThroughDesc
scopeThroughObj = sumObj scopeThroughTs scopeThroughArms scopeThroughFrom scopeThroughInj scopeThroughCovers Refl

public export
scopeObj : Obj ScopeDesc
scopeObj =
  recordObj scopeTs (member "attribute" nameS $ member "claims" nameS $ member "refinement" nameS $
                     member "through" (obj scopeThroughObj) none)
    (\[a, c, r, t] => MkScope r c a t) (\(MkScope r c a t) => [a, c, r, t]) (\[_, _, _, _] => Refl) (\(MkScope _ _ _ _) => Refl) Refl

public export
principalObj : Obj PrincipalDesc
principalObj =
  recordObj principalTs (memberDoc "claims" ["The Claims declarations it reads, by name; none for an anonymous principal. A Claims whose source a request lacks holds no tuple."] (setOf nameS) $ memberDoc "hiddenReads" ["The relations its policies read outside its own read policies (through the policy reader's lookups)."] (setOf nameS) $ member "name" nameS $
             memberDoc "opens" ["The layers it opens: a relation of one, which its programs touch and no scope rule or policy of it covers, is reached at every tuple."] (setOf nameS) $
             member "reads" (setOf nameS) $
             memberDoc "releases" ["The derived relations it may read beyond its policies' views, each released guarded or interactive."] (setOf (obj (sumObj releaseTs releaseArms releaseFrom releaseInj releaseCovers Refl))) $
             memberDoc "requests" ["The root kinds whose request it may write, by name; den resolves each to the one flow of the principal's layer declaring that root and grants the principal its request program and relation."] (setOf nameS) $
             memberDoc "scopes" ["Its scope rules, at most one a refinement."] (setOf (obj scopeObj)) $
             member "updates" (setOf nameS) none)
    (\[c, h, n, o, r, l, q, sc, u] => MkPrincipal n c r u l h q sc o) (\(MkPrincipal n c r u l h q sc o) => [c, h, n, o, r, l, q, sc, u])
    (\[_, _, _, _, _, _, _, _, _] => Refl) (\(MkPrincipal _ _ _ _ _ _ _ _ _) => Refl) Refl

public export
loginRoleObj : Obj LoginRoleDesc
loginRoleObj =
  recordObj loginRoleTs (member "connections" positiveS $ member "name" nameS $ member "principals" (set1 nameS) $
             member "slaMillis" positiveS none)
    (\[c, n, p, s] => MkLoginRole n p c s) (\(MkLoginRole n p c s) => [c, n, p, s]) (\[_, _, _, _] => Refl)
    (\(MkLoginRole _ _ _ _) => Refl) Refl

public export
psqlLoginObj : Obj PsqlLoginDesc
psqlLoginObj =
  recordObj psqlLoginTs (member "connections" positiveS $ member "name" nameS $ member "principals" (set1 nameS) $
             member "statementTimeoutMillis" positiveS none)
    (\[c, n, p, t] => MkPsqlLogin n p c t) (\(MkPsqlLogin n p c t) => [c, n, p, t]) (\[_, _, _, _] => Refl)
    (\(MkPsqlLogin _ _ _ _) => Refl) Refl

public export
recipientObj : Obj RecipientDesc
recipientObj = recordObj recipientTs (member "installation" nameS $ member "principal" nameS none)
  (\[i, p] => MkRecipient i p) (\(MkRecipient i p) => [i, p]) (\[_, _] => Refl) (\(MkRecipient _ _) => Refl) Refl

public export
publicationObj : Obj PublicationDesc
publicationObj =
  recordObj publicationTs (member "attributes" (set1 nameS) $ member "name" nameS $ member "recipients" (set1 (obj recipientObj)) $
             member "relation" nameS none)
    (\[a, n, rs, r] => MkPublication n r a rs) (\(MkPublication n r a rs) => [a, n, rs, r]) (\[_, _, _, _] => Refl)
    (\(MkPublication _ _ _ _) => Refl) Refl

public export
watchObj : Obj WatchDesc
watchObj = recordObj watchTs (member "freshnessMillis" intS $ member "name" nameS $ member "query" nameS none)
  (\[f, n, q] => MkWatch n q f) (\(MkWatch n q f) => [f, n, q]) (\[_, _, _] => Refl) (\(MkWatch _ _ _) => Refl) Refl

-- 2.9 Endpoints

public export
toolUiArms : Arms Outer ToolUiDesc [[], [Name, Visibility], [Visibility]]
toolUiArms = ACons (arm "none" (kind none) (\[] => UiNone))
           $ ACons (arm "app" (kind $ member "resource" nameS $ member "visibility" (word visibilityWords) none) (\[r, v] => UiApp r v))
           $ ALast (arm "viewless" (kind $ member "visibility" (word visibilityWords) none) (\[v] => UiViewless v))

public export
toolUiFrom : ToolUiDesc -> Choice [[], [Name, Visibility], [Visibility]]
toolUiFrom UiNone = Here []
toolUiFrom (UiApp r v) = There (Here [r, v])
toolUiFrom (UiViewless v) = There (There (Here [v]))

0 toolUiInj : (c : Choice [[], [Name, Visibility], [Visibility]]) -> toolUiFrom (injectArms toolUiArms c) = c
toolUiInj (Here []) = Refl
toolUiInj (There (Here [_, _])) = Refl
toolUiInj (There (There (Here [_]))) = Refl

0 toolUiCovers : (x : ToolUiDesc) -> injectArms toolUiArms (toolUiFrom x) = x
toolUiCovers UiNone = Refl
toolUiCovers (UiApp _ _) = Refl
toolUiCovers (UiViewless _) = Refl

public export
confirmOptionObj : Obj ConfirmOptionDesc
confirmOptionObj = recordObj confirmOptionTs (member "title" wordingS $ member "value" pgTextS none)
  (\[t, v] => MkConfirmOption v t) (\(MkConfirmOption v t) => [t, v]) (\[_, _] => Refl) (\(MkConfirmOption _ _) => Refl) Refl

public export
ConfirmFieldArms : List (List Type)
ConfirmFieldArms = [[Wording, Name, Wording], [Wording, Name, Wording], [Wording, Name, NonEmpty ConfirmOptionDesc, Wording]]

public export
confirmFieldArms : Arms Outer ConfirmFieldDesc ConfirmFieldArms
confirmFieldArms =
  ACons (arm "boolean" (member "description" wordingS $ kind $ member "name" nameS $ member "title" wordingS none)
          (\[d, n, t] => FieldBoolean n t d))
  $ ACons (arm "text" (member "description" wordingS $ kind $ member "name" nameS $ member "title" wordingS none)
            (\[d, n, t] => FieldText n t d))
  $ ALast (arm "choice" (member "description" wordingS $ kind $ member "name" nameS $
                         member "options" (seq1 (obj confirmOptionObj)) $ member "title" wordingS none)
            (\[d, n, o, t] => FieldChoice n t d o))

public export
confirmFieldFrom : ConfirmFieldDesc -> Choice ConfirmFieldArms
confirmFieldFrom (FieldBoolean n t d) = Here [d, n, t]
confirmFieldFrom (FieldText n t d) = There (Here [d, n, t])
confirmFieldFrom (FieldChoice n t d o) = There (There (Here [d, n, o, t]))

0 confirmFieldInj : (c : Choice ConfirmFieldArms) -> confirmFieldFrom (injectArms confirmFieldArms c) = c
confirmFieldInj (Here [_, _, _]) = Refl
confirmFieldInj (There (Here [_, _, _])) = Refl
confirmFieldInj (There (There (Here [_, _, _, _]))) = Refl

0 confirmFieldCovers : (x : ConfirmFieldDesc) -> injectArms confirmFieldArms (confirmFieldFrom x) = x
confirmFieldCovers (FieldBoolean _ _ _) = Refl
confirmFieldCovers (FieldText _ _ _) = Refl
confirmFieldCovers (FieldChoice _ _ _ _) = Refl

public export
confirmArms : Arms Outer ConfirmDesc [[], [List ConfirmFieldDesc, Wording]]
confirmArms =
  ACons (arm "none" (kind none) (\[] => ConfirmNone))
  $ ALast (arm "elicit" (member "fields" (seqOf (obj (sumObj confirmFieldTs confirmFieldArms confirmFieldFrom confirmFieldInj confirmFieldCovers Refl))) $
                         kind $ member "message" wordingS none)
            (\[fs, m] => ConfirmElicit m fs))

public export
confirmFrom : ConfirmDesc -> Choice [[], [List ConfirmFieldDesc, Wording]]
confirmFrom ConfirmNone = Here []
confirmFrom (ConfirmElicit m fs) = There (Here [fs, m])

0 confirmInj : (c : Choice [[], [List ConfirmFieldDesc, Wording]]) -> confirmFrom (injectArms confirmArms c) = c
confirmInj (Here []) = Refl
confirmInj (There (Here [_, _])) = Refl

0 confirmCovers : (x : ConfirmDesc) -> injectArms confirmArms (confirmFrom x) = x
confirmCovers ConfirmNone = Refl
confirmCovers (ConfirmElicit _ _) = Refl

public export
toolObj : Obj ToolDesc
toolObj =
  recordObj toolTs (member "confirm" (obj (sumObj confirmTs confirmArms confirmFrom confirmInj confirmCovers Refl)) $
             member "program" nameS $ member "title" wordingS $
             member "ui" (obj (sumObj toolUiTs toolUiArms toolUiFrom toolUiInj toolUiCovers Refl)) none)
    (\[c, p, t, u] => MkTool p t c u) (\(MkTool p t c u) => [c, p, t, u]) (\[_, _, _, _] => Refl) (\(MkTool _ _ _ _) => Refl) Refl

public export
sqlToolObj : Obj SqlToolDesc
sqlToolObj =
  recordObj sqlToolTs (member "audit" nameS $ member "budget" positiveS $ member "login" nameS none)
    (\[a, b, l] => MkSqlTool l b a) (\(MkSqlTool l b a) => [a, b, l]) (\[_, _, _] => Refl) (\(MkSqlTool _ _ _) => Refl) Refl

public export
cspObj : Obj CspDesc
cspObj =
  recordObj cspTs
    (member "baseUri" (setOf textS) $ member "baseUriSettings" (setOf nameS) $
     member "connect" (setOf textS) $ member "connectSettings" (setOf nameS) $
     member "frame" (setOf textS) $ member "frameSettings" (setOf nameS) $
     member "resource" (setOf textS) $ member "resourceSettings" (setOf nameS) none)
    (\[b, bs, c, cs, f, fs, r, rs] => MkCsp c r f b cs rs fs bs)
    (\(MkCsp c r f b cs rs fs bs) => [b, bs, c, cs, f, fs, r, rs])
    (\[_, _, _, _, _, _, _, _] => Refl) (\(MkCsp _ _ _ _ _ _ _ _) => Refl) Refl

public export
resourceArms : Arms Outer McpResourceDesc [[Name, PgText], [Border, CspDesc, Document, Name]]
resourceArms =
  ACons (arm "text" (kind $ member "name" nameS $ member "text" pgTextS none) (\[n, t] => ResourceText n t))
  $ ALast (arm "app" (member "border" (word borderWords) $ member "csp" (obj cspObj) $ memberDoc "html" ["The HTML document as its build wrote it: its bytes in their one padded base64 spelling (RFC 4648 section 4),", "well-formed UTF-8, with no normalization asked; the edge serves exactly these bytes."] (SLeaf LDocument) $ kind $
                      member "name" nameS none)
            (\[b, c, h, n] => ResourceApp n h c b))

public export
resourceFrom : McpResourceDesc -> Choice [[Name, PgText], [Border, CspDesc, Document, Name]]
resourceFrom (ResourceText n t) = Here [n, t]
resourceFrom (ResourceApp n h c b) = There (Here [b, c, h, n])

0 resourceInj : (c : Choice [[Name, PgText], [Border, CspDesc, Document, Name]]) -> resourceFrom (injectArms resourceArms c) = c
resourceInj (Here [_, _]) = Refl
resourceInj (There (Here [_, _, _, _])) = Refl

0 resourceCovers : (x : McpResourceDesc) -> injectArms resourceArms (resourceFrom x) = x
resourceCovers (ResourceText _ _) = Refl
resourceCovers (ResourceApp _ _ _ _) = Refl

public export
pathSegmentArms : Arms Outer PathSegmentDesc [[Name], [Name]]
pathSegmentArms = ACons (arm "literal" (kind $ member "text" nameS none) (\[t] => PathLiteral t))
                $ ALast (arm "param" (kind $ member "name" nameS none) (\[n] => PathParam n))

public export
pathSegmentFrom : PathSegmentDesc -> Choice [[Name], [Name]]
pathSegmentFrom (PathLiteral t) = Here [t]
pathSegmentFrom (PathParam n) = There (Here [n])

0 pathSegmentInj : (c : Choice [[Name], [Name]]) -> pathSegmentFrom (injectArms pathSegmentArms c) = c
pathSegmentInj (Here [_]) = Refl
pathSegmentInj (There (Here [_])) = Refl

0 pathSegmentCovers : (x : PathSegmentDesc) -> injectArms pathSegmentArms (pathSegmentFrom x) = x
pathSegmentCovers (PathLiteral _) = Refl
pathSegmentCovers (PathParam _) = Refl

public export
queryPresenceArms : Arms Outer QueryPresenceDesc [[], [PgText]]
queryPresenceArms = ACons (arm "required" (kind none) (\[] => QueryRequired))
                  $ ALast (arm "defaulted" (kind $ member "value" pgTextS none) (\[v] => QueryDefaulted v))

public export
queryPresenceFrom : QueryPresenceDesc -> Choice [[], [PgText]]
queryPresenceFrom QueryRequired = Here []
queryPresenceFrom (QueryDefaulted v) = There (Here [v])

0 queryPresenceInj : (c : Choice [[], [PgText]]) -> queryPresenceFrom (injectArms queryPresenceArms c) = c
queryPresenceInj (Here []) = Refl
queryPresenceInj (There (Here [_])) = Refl

0 queryPresenceCovers : (x : QueryPresenceDesc) -> injectArms queryPresenceArms (queryPresenceFrom x) = x
queryPresenceCovers QueryRequired = Refl
queryPresenceCovers (QueryDefaulted _) = Refl

public export
queryParamObj : Obj QueryParamDesc
queryParamObj =
  recordObj queryParamTs
    (member "name" nameS $ member "param" nameS $
     member "presence" (obj (sumObj queryPresenceTs queryPresenceArms queryPresenceFrom queryPresenceInj queryPresenceCovers Refl)) none)
    (\[n, p, pr] => MkQueryParam n p pr) (\(MkQueryParam n p pr) => [n, p, pr]) (\[_, _, _] => Refl) (\(MkQueryParam _ _ _) => Refl) Refl

public export
validatorTargetArms : Arms Outer ValidatorTargetDesc [[], [Name]]
validatorTargetArms = ACons (arm "row" (kind none) (\[] => ValidatorRow))
                    $ ALast (arm "body" (member "body" nameS $ kind none) (\[b] => ValidatorBody b))

public export
validatorTargetFrom : ValidatorTargetDesc -> Choice [[], [Name]]
validatorTargetFrom ValidatorRow = Here []
validatorTargetFrom (ValidatorBody b) = There (Here [b])

0 validatorTargetInj : (c : Choice [[], [Name]]) -> validatorTargetFrom (injectArms validatorTargetArms c) = c
validatorTargetInj (Here []) = Refl
validatorTargetInj (There (Here [_])) = Refl

0 validatorTargetCovers : (x : ValidatorTargetDesc) -> injectArms validatorTargetArms (validatorTargetFrom x) = x
validatorTargetCovers ValidatorRow = Refl
validatorTargetCovers (ValidatorBody _) = Refl

public export
validatorTargetObj : Obj ValidatorTargetDesc
validatorTargetObj = sumObj validatorTargetTs validatorTargetArms validatorTargetFrom validatorTargetInj validatorTargetCovers Refl

public export
RouteCacheArms : List (List Type)
RouteCacheArms = [[], [], [PositiveInt], [], [Name, Name, Name, ValidatorTargetDesc]]

public export
routeCacheArms : Arms Outer RouteCacheDesc RouteCacheArms
routeCacheArms =
    ACons (arm "noStore" (kind none) (\[] => CacheNoStore))
  $ ACons (arm "noCache" (kind none) (\[] => CacheNoCache))
  $ ACons (arm "privateMaxAge" (kind $ member "seconds" positiveS none) (\[s] => CachePrivateMaxAge s))
  $ ACons (arm "immutable" (kind none) (\[] => CacheImmutable))
  $ ALast (arm "validator" (member "ifNoneMatchParam" nameS $ kind $ member "matchedField" nameS $
                            member "stampField" nameS $ member "target" (obj validatorTargetObj) none)
            (\[p, mf, sf, t] => CacheValidator p t sf mf))

public export
routeCacheFrom : RouteCacheDesc -> Choice RouteCacheArms
routeCacheFrom CacheNoStore = Here []
routeCacheFrom CacheNoCache = There (Here [])
routeCacheFrom (CachePrivateMaxAge s) = There (There (Here [s]))
routeCacheFrom CacheImmutable = There (There (There (Here [])))
routeCacheFrom (CacheValidator p t sf mf) = There (There (There (There (Here [p, mf, sf, t]))))

0 routeCacheInj : (c : Choice RouteCacheArms) -> routeCacheFrom (injectArms routeCacheArms c) = c
routeCacheInj (Here []) = Refl
routeCacheInj (There (Here [])) = Refl
routeCacheInj (There (There (Here [_]))) = Refl
routeCacheInj (There (There (There (Here [])))) = Refl
routeCacheInj (There (There (There (There (Here [_, _, _, _]))))) = Refl

0 routeCacheCovers : (x : RouteCacheDesc) -> injectArms routeCacheArms (routeCacheFrom x) = x
routeCacheCovers CacheNoStore = Refl
routeCacheCovers CacheNoCache = Refl
routeCacheCovers (CachePrivateMaxAge _) = Refl
routeCacheCovers CacheImmutable = Refl
routeCacheCovers (CacheValidator _ _ _ _) = Refl

public export
routeCacheObj : Obj RouteCacheDesc
routeCacheObj = sumObj routeCacheTs routeCacheArms routeCacheFrom routeCacheInj routeCacheCovers Refl

public export
ifMatchArms : Arms Outer IfMatchDesc [[], [Name]]
ifMatchArms = ACons (arm "none" (kind none) (\[] => IfMatchNone))
            $ ALast (arm "param" (kind $ member "name" nameS none) (\[n] => IfMatchParam n))

public export
ifMatchFrom : IfMatchDesc -> Choice [[], [Name]]
ifMatchFrom IfMatchNone = Here []
ifMatchFrom (IfMatchParam n) = There (Here [n])

0 ifMatchInj : (c : Choice [[], [Name]]) -> ifMatchFrom (injectArms ifMatchArms c) = c
ifMatchInj (Here []) = Refl
ifMatchInj (There (Here [_])) = Refl

0 ifMatchCovers : (x : IfMatchDesc) -> injectArms ifMatchArms (ifMatchFrom x) = x
ifMatchCovers IfMatchNone = Refl
ifMatchCovers (IfMatchParam _) = Refl

public export
ifMatchObj : Obj IfMatchDesc
ifMatchObj = sumObj ifMatchTs ifMatchArms ifMatchFrom ifMatchInj ifMatchCovers Refl

public export
routeObj : Obj RouteDesc
routeObj =
  recordObj routeTs (member "cache" (obj routeCacheObj) $
             member "ifMatch" (obj ifMatchObj) $
             member "method" (word methodWords) $
             member "path" (seq1 (obj (sumObj pathSegmentTs pathSegmentArms pathSegmentFrom pathSegmentInj pathSegmentCovers Refl))) $
             member "program" nameS $
             member "query" (setOf (obj queryParamObj)) $
             member "status" (word successStatusWords) none)
  (\[c, im, m, pa, pr, q, s] => MkRoute c im m pa pr q s) (\(MkRoute c im m pa pr q s) => [c, im, m, pa, pr, q, s]) (\[_, _, _, _, _, _, _] => Refl) (\(MkRoute _ _ _ _ _ _ _) => Refl) Refl

public export
EndpointArms : List (List Type)
EndpointArms =
  [ [Apps, Wording, Name, List McpResourceDesc, List SqlToolDesc, Wording, List ToolDesc]
  , [Name, Name, Name, NonEmpty RouteDesc] ]

public export
endpointArms : Arms Outer EndpointDesc EndpointArms
endpointArms =
  ACons (arm "mcp" (member "apps" (word appsWords) $ member "description" wordingS $ kind $
                    member "name" nameS $
                    member "resources" (setOf (obj (sumObj resourceTs resourceArms resourceFrom resourceInj resourceCovers Refl))) $
                    member "sqlTools" (setOf (obj sqlToolObj)) $
                    member "title" wordingS $ member "tools" (setOf (obj toolObj)) none)
          (\[a, d, n, rs, qs, t, ts] => EndpointMcp n t d a ts qs rs))
  $ ALast (arm "http" (kind $ member "loginRole" nameS $ member "name" nameS $ member "principal" nameS $
                       member "routes" (set1 (obj routeObj)) none)
            (\[l, n, p, rs] => EndpointHttp n l p rs))

public export
endpointFrom : EndpointDesc -> Choice EndpointArms
endpointFrom (EndpointMcp n t d a ts qs rs) = Here [a, d, n, rs, qs, t, ts]
endpointFrom (EndpointHttp n l p rs) = There (Here [l, n, p, rs])

0 endpointInj : (c : Choice EndpointArms) -> endpointFrom (injectArms endpointArms c) = c
endpointInj (Here [_, _, _, _, _, _, _]) = Refl
endpointInj (There (Here [_, _, _, _])) = Refl

0 endpointCovers : (x : EndpointDesc) -> injectArms endpointArms (endpointFrom x) = x
endpointCovers (EndpointMcp _ _ _ _ _ _ _) = Refl
endpointCovers (EndpointHttp _ _ _ _) = Refl

public export
endpointObj : Obj EndpointDesc
endpointObj = sumObj endpointTs endpointArms endpointFrom endpointInj endpointCovers Refl

-- 2.10 den flows

public export
flowTypeArms : Arms Outer FlowTypeDesc [[TypeDesc], [NonEmpty Name]]
flowTypeArms = ACons (arm "type" (kind $ member "type" (knot KType) none) (\[t] => FlowTypeOf t))
             $ ALast (arm "values" (kind $ member "values" (seq1 nameS) none) (\[vs] => FlowTypeValues vs))

public export
flowTypeFrom : FlowTypeDesc -> Choice [[TypeDesc], [NonEmpty Name]]
flowTypeFrom (FlowTypeOf t) = Here [t]
flowTypeFrom (FlowTypeValues vs) = There (Here [vs])

0 flowTypeInj : (c : Choice [[TypeDesc], [NonEmpty Name]]) -> flowTypeFrom (injectArms flowTypeArms c) = c
flowTypeInj (Here [_]) = Refl
flowTypeInj (There (Here [_])) = Refl

0 flowTypeCovers : (x : FlowTypeDesc) -> injectArms flowTypeArms (flowTypeFrom x) = x
flowTypeCovers (FlowTypeOf _) = Refl
flowTypeCovers (FlowTypeValues _) = Refl

public export
flowTypeObj : Obj FlowTypeDesc
flowTypeObj = sumObj flowTypeTs flowTypeArms flowTypeFrom flowTypeInj flowTypeCovers Refl

public export
flowAttributeObj : Obj FlowAttributeDesc
flowAttributeObj = recordObj flowAttributeTs (member "name" nameS $ member "type" (obj flowTypeObj) none)
  (\[n, t] => MkFlowAttribute n t) (\(MkFlowAttribute n t) => [n, t]) (\[_, _] => Refl) (\(MkFlowAttribute _ _) => Refl) Refl

public export
elementArms : Arms Outer ElementDesc [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]
elementArms = ACons (arm "value" (kind $ member "type" (obj flowTypeObj) none) (\[t] => ElementValue t))
            $ ALast (arm "tuple" (member "attributes" (set1 (obj flowAttributeObj)) $ kind none) (\[as] => ElementTuple as))

public export
elementFrom : ElementDesc -> Choice [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]
elementFrom (ElementValue t) = Here [t]
elementFrom (ElementTuple as) = There (Here [as])

0 elementInj : (c : Choice [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]) -> elementFrom (injectArms elementArms c) = c
elementInj (Here [_]) = Refl
elementInj (There (Here [_])) = Refl

0 elementCovers : (x : ElementDesc) -> injectArms elementArms (elementFrom x) = x
elementCovers (ElementValue _) = Refl
elementCovers (ElementTuple _) = Refl

public export
taggedArmObj : Obj TaggedArmDesc
taggedArmObj = recordObj taggedArmTs (member "attributes" (setOf (obj flowAttributeObj)) $ member "tag" nameS none)
  (\[as, t] => MkTaggedArm t as) (\(MkTaggedArm t as) => [as, t]) (\[_, _] => Refl) (\(MkTaggedArm _ _) => Refl) Refl

public export
payloadAttributeArms : Arms Outer PayloadAttributeDesc [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]]
payloadAttributeArms =
  ACons (arm "flat" (kind $ member "name" nameS $ member "type" (obj flowTypeObj) none) (\[n, t] => PayloadFlat n t))
  $ ACons (arm "sequence" (member "element" (obj (sumObj elementTs elementArms elementFrom elementInj elementCovers Refl)) $ kind $
                           member "name" nameS none)
            (\[e, n] => PayloadSequence n e))
  $ ALast (arm "tagged" (member "arms" (seq1 (obj taggedArmObj)) $ kind $ member "name" nameS none) (\[as, n] => PayloadTagged n as))

public export
payloadAttributeFrom : PayloadAttributeDesc -> Choice [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]]
payloadAttributeFrom (PayloadFlat n t) = Here [n, t]
payloadAttributeFrom (PayloadSequence n e) = There (Here [e, n])
payloadAttributeFrom (PayloadTagged n as) = There (There (Here [as, n]))

0 payloadAttributeInj : (c : Choice [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]])
                     -> payloadAttributeFrom (injectArms payloadAttributeArms c) = c
payloadAttributeInj (Here [_, _]) = Refl
payloadAttributeInj (There (Here [_, _])) = Refl
payloadAttributeInj (There (There (Here [_, _]))) = Refl

0 payloadAttributeCovers : (x : PayloadAttributeDesc) -> injectArms payloadAttributeArms (payloadAttributeFrom x) = x
payloadAttributeCovers (PayloadFlat _ _) = Refl
payloadAttributeCovers (PayloadSequence _ _) = Refl
payloadAttributeCovers (PayloadTagged _ _) = Refl

public export
payloadObj : Obj PayloadDesc
payloadObj =
  recordObj payloadTs (member "attributes" (setOf (obj (sumObj payloadAttributeTs payloadAttributeArms payloadAttributeFrom payloadAttributeInj payloadAttributeCovers Refl))) none)
    (\[as] => MkPayload as) (\(MkPayload as) => [as]) (\[_] => Refl) (\(MkPayload _) => Refl) Refl

public export
errorPayloadArms : Arms Outer ErrorPayloadDesc [[], [PayloadDesc]]
errorPayloadArms = ACons (arm "never" (kind none) (\[] => ErrorNever))
                 $ ALast (arm "payload" (kind $ member "payload" (obj payloadObj) none) (\[p] => ErrorPayload p))

public export
errorPayloadFrom : ErrorPayloadDesc -> Choice [[], [PayloadDesc]]
errorPayloadFrom ErrorNever = Here []
errorPayloadFrom (ErrorPayload p) = There (Here [p])

0 errorPayloadInj : (c : Choice [[], [PayloadDesc]]) -> errorPayloadFrom (injectArms errorPayloadArms c) = c
errorPayloadInj (Here []) = Refl
errorPayloadInj (There (Here [_])) = Refl

0 errorPayloadCovers : (x : ErrorPayloadDesc) -> injectArms errorPayloadArms (errorPayloadFrom x) = x
errorPayloadCovers ErrorNever = Refl
errorPayloadCovers (ErrorPayload _) = Refl

public export
errorPayloadObj : Obj ErrorPayloadDesc
errorPayloadObj = sumObj errorPayloadTs errorPayloadArms errorPayloadFrom errorPayloadInj errorPayloadCovers Refl

public export
againArms : Arms Outer AgainDesc [[], []]
againArms = ACons (arm "untilSettled" (kind none) (\[] => AgainUntilSettled)) $ ALast (arm "once" (kind none) (\[] => AgainOnce))

public export
againFrom : AgainDesc -> Choice [[], []]
againFrom AgainUntilSettled = Here []
againFrom AgainOnce = There (Here [])

0 againInj : (c : Choice [[], []]) -> againFrom (injectArms againArms c) = c
againInj (Here []) = Refl
againInj (There (Here [])) = Refl

0 againCovers : (x : AgainDesc) -> injectArms againArms (againFrom x) = x
againCovers AgainUntilSettled = Refl
againCovers AgainOnce = Refl

public export
againObj : Obj AgainDesc
againObj = sumObj againTs againArms againFrom againInj againCovers Refl

public export
dueArms : Arms Outer DueDesc [[], [SafeInt], [Name]]
dueArms = ACons (arm "spawned" (kind none) (\[] => DueSpawned))
        $ ACons (arm "after" (kind $ member "millis" intS none) (\[m] => DueAfter m))
        $ ALast (arm "at" (member "attribute" nameS $ kind none) (\[a] => DueAt a))

public export
dueFrom : DueDesc -> Choice [[], [SafeInt], [Name]]
dueFrom DueSpawned = Here []
dueFrom (DueAfter m) = There (Here [m])
dueFrom (DueAt a) = There (There (Here [a]))

0 dueInj : (c : Choice [[], [SafeInt], [Name]]) -> dueFrom (injectArms dueArms c) = c
dueInj (Here []) = Refl
dueInj (There (Here [_])) = Refl
dueInj (There (There (Here [_]))) = Refl

0 dueCovers : (x : DueDesc) -> injectArms dueArms (dueFrom x) = x
dueCovers DueSpawned = Refl
dueCovers (DueAfter _) = Refl
dueCovers (DueAt _) = Refl

public export
clockEntryObj : Obj ClockEntryDesc
clockEntryObj = recordObj clockEntryTs (member "param" nameS $ member "resolution" (word resolutionWords) none)
  (\[p, r] => MkClockEntry p r) (\(MkClockEntry p r) => [p, r]) (\[_, _] => Refl) (\(MkClockEntry _ _) => Refl) Refl

public export
conflictObj : Obj ConflictDesc
conflictObj = recordObj conflictTs (member "arm" nameS $ member "end" (word conflictEndWords) none)
  (\[a, e] => MkConflict a e) (\(MkConflict a e) => [a, e]) (\[_, _] => Refl) (\(MkConflict _ _) => Refl) Refl

public export
commitArms : Arms Outer CommitDesc [[], [List ClockEntryDesc, List ConflictDesc, Name]]
commitArms = ACons (arm "nothing" (kind none) (\[] => CommitNothing))
           $ ALast (arm "through" (member "clock" (setOf (obj clockEntryObj)) $ member "conflicts" (setOf (obj conflictObj)) $
                                   kind $ member "updateProgram" nameS none)
                     (\[c, cf, u] => CommitThrough u c cf))

public export
commitFrom : CommitDesc -> Choice [[], [List ClockEntryDesc, List ConflictDesc, Name]]
commitFrom CommitNothing = Here []
commitFrom (CommitThrough u c cf) = There (Here [c, cf, u])

0 commitInj : (c : Choice [[], [List ClockEntryDesc, List ConflictDesc, Name]]) -> commitFrom (injectArms commitArms c) = c
commitInj (Here []) = Refl
commitInj (There (Here [_, _, _])) = Refl

0 commitCovers : (x : CommitDesc) -> injectArms commitArms (commitFrom x) = x
commitCovers CommitNothing = Refl
commitCovers (CommitThrough _ _ _) = Refl

public export
commitObj : Obj CommitDesc
commitObj = sumObj commitTs commitArms commitFrom commitInj commitCovers Refl

public export
flowRowsObj : Obj FlowRowsDesc
flowRowsObj = recordObj flowRowsTs (member "param" nameS $ member "sequence" nameS $ member "tuple" (set1 (knot KArgument)) none)
  (\[p, s, t] => MkFlowRows p s t) (\(MkFlowRows p s t) => [p, s, t]) (\[_, _, _] => Refl) (\(MkFlowRows _ _ _) => Refl) Refl

public export
flowReadObj : Obj FlowReadDesc
flowReadObj =
  recordObj flowReadTs (member "bind" (setOf (knot KArgument)) $ member "name" nameS $ member "query" nameS $
             member "rows" (setOf (obj flowRowsObj)) none)
    (\[b, n, q, rs] => MkFlowRead n q b rs) (\(MkFlowRead n q b rs) => [b, n, q, rs]) (\[_, _, _, _] => Refl)
    (\(MkFlowRead _ _ _ _) => Refl) Refl

public export
keyedRowObj : Obj KeyedRowDesc
keyedRowObj = recordObj keyedRowTs (member "key" (set1 (knot KBinding)) $ member "relation" nameS none)
  (\[k, r] => MkKeyedRow r k) (\(MkKeyedRow r k) => [k, r]) (\[_, _] => Refl) (\(MkKeyedRow _ _) => Refl) Refl

public export
taskObj : Obj TaskDesc
taskObj =
  recordObj taskTs (member "awaits" (setOf (obj keyedRowObj)) $ member "commit" (obj commitObj) $
             member "due" (obj (sumObj dueTs dueArms dueFrom dueInj dueCovers Refl)) $ member "error" (obj errorPayloadObj) $
             member "founded" (setOf (obj keyedRowObj)) $
             member "input" (obj payloadObj) $ member "name" nameS $ member "output" (obj payloadObj) $
             member "reads" (setOf (obj flowReadObj)) $ member "retry" (obj againObj) $ memberDoc "uses" ["The resources and pause handles it takes, in the order it takes them."] (seqOf nameS) $
             member "waits" (obj againObj) none)
    (\[aw, c, d, e, fo, i, n, o, r, re, u, w] => MkTask n i o e r aw fo u re w d c)
    (\(MkTask n i o e r aw fo u re w d c) => [aw, c, d, e, fo, i, n, o, r, re, u, w])
    (\[_, _, _, _, _, _, _, _, _, _, _, _] => Refl) (\(MkTask _ _ _ _ _ _ _ _ _ _ _ _) => Refl) Refl

public export
finishObj : Obj FinishDesc
finishObj =
  recordObj finishTs (member "commit" (obj commitObj) $ member "error" (obj errorPayloadObj) $ member "output" (obj payloadObj) $
             member "reads" (setOf nameS) $ member "retry" (obj againObj) $ member "uses" (seqOf nameS) $
             member "waits" (obj againObj) none)
    (\[c, e, o, r, re, u, w] => MkFinish r o e u re w c) (\(MkFinish r o e u re w c) => [c, e, o, r, re, u, w])
    (\[_, _, _, _, _, _, _] => Refl) (\(MkFinish _ _ _ _ _ _ _) => Refl) Refl

public export
taskGroupObj : Obj TaskGroupDesc
taskGroupObj =
  recordObj taskGroupTs (member "finish" (obj finishObj) $ member "input" (obj payloadObj) $ member "name" nameS $
             member "start" (seqOf (knot KSpawn)) none)
    (\[f, i, n, s] => MkTaskGroup n i s f) (\(MkTaskGroup n i s f) => [f, i, n, s]) (\[_, _, _, _] => Refl)
    (\(MkTaskGroup _ _ _ _) => Refl) Refl

public export
cronFieldArms : Arms Outer CronFieldDesc [[], [NonEmpty SafeInt]]
cronFieldArms = ACons (arm "every" (kind none) (\[] => CronEvery))
              $ ALast (arm "at" (kind $ member "values" (set1 intS) none) (\[vs] => CronAt vs))

public export
cronFieldFrom : CronFieldDesc -> Choice [[], [NonEmpty SafeInt]]
cronFieldFrom CronEvery = Here []
cronFieldFrom (CronAt vs) = There (Here [vs])

0 cronFieldInj : (c : Choice [[], [NonEmpty SafeInt]]) -> cronFieldFrom (injectArms cronFieldArms c) = c
cronFieldInj (Here []) = Refl
cronFieldInj (There (Here [_])) = Refl

0 cronFieldCovers : (x : CronFieldDesc) -> injectArms cronFieldArms (cronFieldFrom x) = x
cronFieldCovers CronEvery = Refl
cronFieldCovers (CronAt _) = Refl

public export
cronFieldObj : Obj CronFieldDesc
cronFieldObj = sumObj cronFieldTs cronFieldArms cronFieldFrom cronFieldInj cronFieldCovers Refl

public export
cronObj : Obj CronDesc
cronObj =
  recordObj cronTs (member "dayOfMonth" (obj cronFieldObj) $ member "dayOfWeek" (obj cronFieldObj) $ member "hour" (obj cronFieldObj) $
             member "minute" (obj cronFieldObj) $ member "month" (obj cronFieldObj) none)
    (\[dm, dw, h, mi, mo] => MkCron mi h dm mo dw) (\(MkCron mi h dm mo dw) => [dm, dw, h, mi, mo])
    (\[_, _, _, _, _] => Refl) (\(MkCron _ _ _ _ _) => Refl) Refl

public export
triggerArms : Arms Outer TriggerDesc [[CronDesc, NonEmpty Name], []]
triggerArms = ACons (arm "schedule" (member "cron" (obj cronObj) $ kind $ member "members" (set1 nameS) none) (\[c, m] => TriggerSchedule c m))
            $ ALast (arm "commanded" (kind none) (\[] => TriggerCommanded))

public export
triggerFrom : TriggerDesc -> Choice [[CronDesc, NonEmpty Name], []]
triggerFrom (TriggerSchedule c m) = Here [c, m]
triggerFrom TriggerCommanded = There (Here [])

0 triggerInj : (c : Choice [[CronDesc, NonEmpty Name], []]) -> triggerFrom (injectArms triggerArms c) = c
triggerInj (Here [_, _]) = Refl
triggerInj (There (Here [])) = Refl

0 triggerCovers : (x : TriggerDesc) -> injectArms triggerArms (triggerFrom x) = x
triggerCovers (TriggerSchedule _ _) = Refl
triggerCovers TriggerCommanded = Refl

public export
rootSourceArms : Arms Outer RootSourceDesc [[], [NonEmpty FlowAttributeDesc, Name]]
rootSourceArms = ACons (arm "given" (kind none) (\[] => RootGiven))
               $ ALast (arm "derived" (member "key" (set1 (obj flowAttributeObj)) $ kind $ member "query" nameS none)
                         (\[k, q] => RootDerived k q))

public export
rootSourceFrom : RootSourceDesc -> Choice [[], [NonEmpty FlowAttributeDesc, Name]]
rootSourceFrom RootGiven = Here []
rootSourceFrom (RootDerived k q) = There (Here [k, q])

0 rootSourceInj : (c : Choice [[], [NonEmpty FlowAttributeDesc, Name]]) -> rootSourceFrom (injectArms rootSourceArms c) = c
rootSourceInj (Here []) = Refl
rootSourceInj (There (Here [_, _])) = Refl

0 rootSourceCovers : (x : RootSourceDesc) -> injectArms rootSourceArms (rootSourceFrom x) = x
rootSourceCovers RootGiven = Refl
rootSourceCovers (RootDerived _ _) = Refl

public export
exclusiveArms : Arms Outer ExclusiveDesc [[], [Contended, ExprDesc]]
exclusiveArms = ACons (arm "shared" (kind none) (\[] => Shared))
              $ ALast (arm "exclusive" (member "contended" (word contendedWords) $ member "key" (knot KExpr) $ kind none)
                        (\[c, k] => Exclusive k c))

public export
exclusiveFrom : ExclusiveDesc -> Choice [[], [Contended, ExprDesc]]
exclusiveFrom Shared = Here []
exclusiveFrom (Exclusive k c) = There (Here [c, k])

0 exclusiveInj : (c : Choice [[], [Contended, ExprDesc]]) -> exclusiveFrom (injectArms exclusiveArms c) = c
exclusiveInj (Here []) = Refl
exclusiveInj (There (Here [_, _])) = Refl

0 exclusiveCovers : (x : ExclusiveDesc) -> injectArms exclusiveArms (exclusiveFrom x) = x
exclusiveCovers Shared = Refl
exclusiveCovers (Exclusive _ _) = Refl

public export
windowArms : Arms Outer WindowDesc [[], [SafeInt, SafeInt]]
windowArms = ACons (arm "always" (kind none) (\[] => WindowAlways))
           $ ALast (arm "utcHours" (member "closes" intS $ kind $ member "opens" intS none) (\[c, o] => WindowUtcHours o c))

public export
windowFrom : WindowDesc -> Choice [[], [SafeInt, SafeInt]]
windowFrom WindowAlways = Here []
windowFrom (WindowUtcHours o c) = There (Here [c, o])

0 windowInj : (c : Choice [[], [SafeInt, SafeInt]]) -> windowFrom (injectArms windowArms c) = c
windowInj (Here []) = Refl
windowInj (There (Here [_, _])) = Refl

0 windowCovers : (x : WindowDesc) -> injectArms windowArms (windowFrom x) = x
windowCovers WindowAlways = Refl
windowCovers (WindowUtcHours _ _) = Refl

public export
preconditionArms : Arms Outer PreconditionDesc [[], [NonEmpty Name]]
preconditionArms = ACons (arm "none" (kind none) (\[] => PreconditionNone))
                 $ ALast (arm "idle" (member "flows" (set1 nameS) $ kind none) (\[fs] => PreconditionIdle fs))

public export
preconditionFrom : PreconditionDesc -> Choice [[], [NonEmpty Name]]
preconditionFrom PreconditionNone = Here []
preconditionFrom (PreconditionIdle fs) = There (Here [fs])

0 preconditionInj : (c : Choice [[], [NonEmpty Name]]) -> preconditionFrom (injectArms preconditionArms c) = c
preconditionInj (Here []) = Refl
preconditionInj (There (Here [_])) = Refl

0 preconditionCovers : (x : PreconditionDesc) -> injectArms preconditionArms (preconditionFrom x) = x
preconditionCovers PreconditionNone = Refl
preconditionCovers (PreconditionIdle _) = Refl

public export
rootObj : Obj RootDesc
rootObj =
  recordObj rootTs (member "exclusive" (obj (sumObj exclusiveTs exclusiveArms exclusiveFrom exclusiveInj exclusiveCovers Refl)) $
             member "finish" (obj finishObj) $ member "input" (obj payloadObj) $ member "name" nameS $
             member "precondition" (obj (sumObj preconditionTs preconditionArms preconditionFrom preconditionInj preconditionCovers Refl)) $
             member "source" (obj (sumObj rootSourceTs rootSourceArms rootSourceFrom rootSourceInj rootSourceCovers Refl)) $
             member "start" (seqOf (knot KSpawn)) $
             member "trigger" (obj (sumObj triggerTs triggerArms triggerFrom triggerInj triggerCovers Refl)) $
             member "window" (obj (sumObj windowTs windowArms windowFrom windowInj windowCovers Refl)) none)
    (\[e, f, i, n, p, s, st, t, w] => MkRoot n t s i st f e w p) (\(MkRoot n t s i st f e w p) => [e, f, i, n, p, s, st, t, w])
    (\[_, _, _, _, _, _, _, _, _] => Refl) (\(MkRoot _ _ _ _ _ _ _ _ _) => Refl) Refl

public export
edgeObj : Obj EdgeDesc
edgeObj =
  recordObj edgeTs (member "from" nameS $ member "name" nameS $ member "spawns" (seqOf (knot KSpawn)) $ member "to" nameS none)
    (\[f, n, s, t] => MkEdge n f t s) (\(MkEdge n f t s) => [f, n, s, t]) (\[_, _, _, _] => Refl) (\(MkEdge _ _ _ _) => Refl) Refl

public export
flowResourceObj : Obj FlowResourceDesc
flowResourceObj = recordObj flowResourceTs (member "name" nameS $ member "seats" intS none)
  (\[n, s] => MkFlowResource n s) (\(MkFlowResource n s) => [n, s]) (\[_, _] => Refl) (\(MkFlowResource _ _) => Refl) Refl

public export
flowObj : Obj FlowDesc
flowObj =
  recordObj flowTs (member "edges" (setOf (obj edgeObj)) $ member "groups" (setOf (obj taskGroupObj)) $ member "name" nameS $
             member "pauseHandles" (setOf nameS) $ member "resources" (setOf (obj flowResourceObj)) $
             member "roots" (setOf (obj rootObj)) $ member "tasks" (setOf (obj taskObj)) $ member "writer" nameS none)
    (\[e, g, n, p, r, ro, t, w] => MkFlow n w t g ro e r p) (\(MkFlow n w t g ro e r p) => [e, g, n, p, r, ro, t, w])
    (\[_, _, _, _, _, _, _, _] => Refl) (\(MkFlow _ _ _ _ _ _ _ _) => Refl) Refl

-- 2.1 The schema layers

public export
schemaObj : Obj SchemaDesc
schemaObj =
  recordObj schemaTs (member "bases" (SLeaf LNameSet) $ member "claims" (setOf (obj claimsObj)) $
             member "constraints" (setOf (obj constraintObj)) $ member "endpoints" (setOf (obj endpointObj)) $
             member "enumerations" (setOf (obj enumerationObj)) $ member "flows" (setOf (obj flowObj)) $
             member "functions" (setOf (obj fnObj)) $ member "lockGroups" (setOf (obj lockGroupObj)) $
             member "loginRoles" (setOf (obj loginRoleObj)) $ member "name" nameS $ member "policies" (setOf (obj policyObj)) $
             member "principals" (setOf (obj principalObj)) $ member "psqlLogins" (setOf (obj psqlLoginObj)) $
             member "publications" (setOf (obj publicationObj)) $ member "queries" (setOf (obj queryObj)) $
             member "refinements" (setOf (obj refinementObj)) $ member "relations" (setOf (obj relationObj)) $
             member "snapshots" (setOf (obj snapshotObj)) $
             member "sums" (setOf (obj sumTypeObj)) $ member "updatePrograms" (setOf (obj updateProgramObj)) $
             member "watches" (setOf (obj watchObj)) none)
    (\[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] =>
       MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w)
    (\(MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w) =>
       [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (\[_, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _] => Refl)
    (\(MkSchema _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _) => Refl) Refl

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input's sidecars
------------------------------------------------------------------------------------------------------------------------

||| An export's members: the arm's tag is its declaration's kind, one arm per kind the emit map names.
public export
ExportArms : List (List Type)
ExportArms = [[Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name]]

||| An export's members, the same in every arm: its identifier, its module, and its declaration's name.
public export
exportFields : Fields Outer WithKind [Name, ProjectPath, Name]
exportFields = memberDoc "export" ["The export's identifier in that module."] nameS $ kind $
               memberDoc "module" ["The schema module, by its path from the project root."] (SLeaf LProjectPath) $
               member "name" nameS none

public export
exportArms : Arms Outer Export ExportArms
exportArms =
  ACons (armIn declKindGroup "schema" exportFields (\[e, m, n] => MkExport DeclSchema Refl n m e)) $
  ACons (armIn declKindGroup "refinement" exportFields (\[e, m, n] => MkExport DeclRefinement Refl n m e)) $
  ACons (armIn declKindGroup "enumeration" exportFields (\[e, m, n] => MkExport DeclEnumeration Refl n m e)) $
  ACons (armIn declKindGroup "sum" exportFields (\[e, m, n] => MkExport DeclSum Refl n m e)) $
  ACons (armIn declKindGroup "relation" exportFields (\[e, m, n] => MkExport DeclRelation Refl n m e)) $
  ACons (armIn declKindGroup "lockGroup" exportFields (\[e, m, n] => MkExport DeclLockGroup Refl n m e)) $
  ACons (armIn declKindGroup "function" exportFields (\[e, m, n] => MkExport DeclFunction Refl n m e)) $
  ACons (armIn declKindGroup "claims" exportFields (\[e, m, n] => MkExport DeclClaims Refl n m e)) $
  ACons (armIn declKindGroup "query" exportFields (\[e, m, n] => MkExport DeclQuery Refl n m e)) $
  ACons (armIn declKindGroup "updateProgram" exportFields (\[e, m, n] => MkExport DeclUpdateProgram Refl n m e)) $
  ACons (armIn declKindGroup "principal" exportFields (\[e, m, n] => MkExport DeclPrincipal Refl n m e)) $
  ACons (armIn declKindGroup "loginRole" exportFields (\[e, m, n] => MkExport DeclLoginRole Refl n m e)) $
  ACons (armIn declKindGroup "endpoint" exportFields (\[e, m, n] => MkExport DeclEndpoint Refl n m e)) $
  ACons (armIn declKindGroup "flow" exportFields (\[e, m, n] => MkExport DeclFlow Refl n m e)) $
  ALast (armIn declKindGroup "snapshot" exportFields (\[e, m, n] => MkExport DeclSnapshot Refl n m e))

public export
exportFrom : Export -> Choice ExportArms
exportFrom (MkExport DeclSchema _ n m e) = Here [e, m, n]
exportFrom (MkExport DeclRefinement _ n m e) = There (Here [e, m, n])
exportFrom (MkExport DeclEnumeration _ n m e) = There (There (Here [e, m, n]))
exportFrom (MkExport DeclSum _ n m e) = There (There (There (Here [e, m, n])))
exportFrom (MkExport DeclRelation _ n m e) = There (There (There (There (Here [e, m, n]))))
exportFrom (MkExport DeclLockGroup _ n m e) = There (There (There (There (There (Here [e, m, n])))))
exportFrom (MkExport DeclFunction _ n m e) = There (There (There (There (There (There (Here [e, m, n]))))))
exportFrom (MkExport DeclClaims _ n m e) = There (There (There (There (There (There (There (Here [e, m, n])))))))
exportFrom (MkExport DeclQuery _ n m e) = There (There (There (There (There (There (There (There (Here [e, m, n]))))))))
exportFrom (MkExport DeclUpdateProgram _ n m e) = There (There (There (There (There (There (There (There (There (Here [e, m, n])))))))))
exportFrom (MkExport DeclPrincipal _ n m e) = There (There (There (There (There (There (There (There (There (There (Here [e, m, n]))))))))))
exportFrom (MkExport DeclLoginRole _ n m e) = There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n])))))))))))
exportFrom (MkExport DeclEndpoint _ n m e) = There (There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n]))))))))))))
exportFrom (MkExport DeclFlow _ n m e) = There (There (There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n])))))))))))))
exportFrom (MkExport DeclSnapshot _ n m e) = There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n]))))))))))))))
exportFrom (MkExport DeclConstraint Refl _ _ _) impossible
exportFrom (MkExport DeclPolicy Refl _ _ _) impossible
exportFrom (MkExport DeclPsqlLogin Refl _ _ _) impossible
exportFrom (MkExport DeclWatch Refl _ _ _) impossible

0 exportInj : (c : Choice ExportArms) -> exportFrom (injectArms exportArms c) = c
exportInj (Here [_, _, _]) = Refl
exportInj (There (Here [_, _, _])) = Refl
exportInj (There (There (Here [_, _, _]))) = Refl
exportInj (There (There (There (Here [_, _, _])))) = Refl
exportInj (There (There (There (There (Here [_, _, _]))))) = Refl
exportInj (There (There (There (There (There (Here [_, _, _])))))) = Refl
exportInj (There (There (There (There (There (There (Here [_, _, _]))))))) = Refl
exportInj (There (There (There (There (There (There (There (Here [_, _, _])))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (Here [_, _, _])))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _])))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _])))))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))))))) = Refl

0 exportCovers : (x : Export) -> injectArms exportArms (exportFrom x) = x
exportCovers (MkExport DeclSchema Refl _ _ _) = Refl
exportCovers (MkExport DeclRefinement Refl _ _ _) = Refl
exportCovers (MkExport DeclEnumeration Refl _ _ _) = Refl
exportCovers (MkExport DeclSum Refl _ _ _) = Refl
exportCovers (MkExport DeclRelation Refl _ _ _) = Refl
exportCovers (MkExport DeclLockGroup Refl _ _ _) = Refl
exportCovers (MkExport DeclFunction Refl _ _ _) = Refl
exportCovers (MkExport DeclClaims Refl _ _ _) = Refl
exportCovers (MkExport DeclQuery Refl _ _ _) = Refl
exportCovers (MkExport DeclUpdateProgram Refl _ _ _) = Refl
exportCovers (MkExport DeclPrincipal Refl _ _ _) = Refl
exportCovers (MkExport DeclLoginRole Refl _ _ _) = Refl
exportCovers (MkExport DeclEndpoint Refl _ _ _) = Refl
exportCovers (MkExport DeclFlow Refl _ _ _) = Refl
exportCovers (MkExport DeclSnapshot Refl _ _ _) = Refl
exportCovers (MkExport DeclConstraint Refl _ _ _) impossible
exportCovers (MkExport DeclPolicy Refl _ _ _) impossible
exportCovers (MkExport DeclPsqlLogin Refl _ _ _) impossible
exportCovers (MkExport DeclWatch Refl _ _ _) impossible

public export
emitMapObj : Obj EmitMap
emitMapObj = recordObj emitMapTs (member "exports" (setOf (obj (sumObj exportTs exportArms exportFrom exportInj exportCovers Refl))) none)
  (\[es] => MkEmitMap es) (\(MkEmitMap es) => [es]) (\[_] => Refl) (\(MkEmitMap _) => Refl) Refl

||| A single layer -> shared PostgreSQL schema override on the wire.
public export
pgSchemaBindingObj : Obj PgSchemaBinding
pgSchemaBindingObj = recordObj pgSchemaBindingTs (member "layer" nameS $ member "pgSchema" nameS none)
  (\[l, p] => MkPgSchemaBinding l p) (\(MkPgSchemaBinding l p) => [l, p]) (\[_, _] => Refl) (\(MkPgSchemaBinding _ _) => Refl) Refl

||| The description as written when every layer uses its own PostgreSQL schema: its root's name and its layers, in order.
public export
record RawDesc where
  constructor MkRawDesc
  root : Name
  schemas : NonEmpty SchemaDesc

||| The description as written when one or more layers map to a shared PostgreSQL schema: the non-empty canonical set
||| of overrides (`pgSchemas`), its root's name, and its layers, in order.
public export
record MappedRawDesc where
  constructor MkMappedRawDesc
  pgSchemas : NonEmpty PgSchemaBinding
  root : Name
  schemas : NonEmpty SchemaDesc

||| Either wire form of a semantic description: plain (every layer in its own PostgreSQL schema, byte-identical to
||| single-layer-per-schema v44 descriptions) or mapped (with a non-empty `pgSchemas` set).
public export
data RawDescForm : Type where
  RawOwn : RawDesc -> RawDescForm
  RawMapped : MappedRawDesc -> RawDescForm

||| A description as written: its root's name, the last layer's, and its layers in their one order.
public export
toRaw : SemanticDesc -> RawDesc
toRaw d = MkRawDesc (rootLayer d).name (layerList d)

||| A description in its exact wire form (plain when `OwnPgSchemas`, mapped when `MappedPgSchemas`).
public export
toRawForm : SemanticDesc -> RawDescForm
toRawForm d = case pgLayout d of
  OwnPgSchemas => RawOwn (MkRawDesc (rootLayer d).name (layerList d))
  MappedPgSchemas bs => RawMapped (MkMappedRawDesc bs (rootLayer d).name (layerList d))

||| The description (default layout: every layer in its own PostgreSQL schema): its root's name and its layers, in their
||| one order (stacked by the reader beside the spec).
public export
descriptionObj : Obj RawDesc
descriptionObj = recordObj descriptionTs (member "root" nameS $ member "schemas" (seq1 (obj schemaObj)) none)
  (\[r, ss] => MkRawDesc r ss) (\(MkRawDesc r ss) => [r, ss]) (\[_, _] => Refl) (\(MkRawDesc _ _) => Refl) Refl

||| The description with explicit shared PostgreSQL schema mappings: `pgSchemas` (a non-empty canonical set), `root`,
||| and `schemas`.
public export
mappedDescriptionObj : Obj MappedRawDesc
mappedDescriptionObj = recordObj mappedDescriptionTs
  (member "pgSchemas" (set1 (obj pgSchemaBindingObj)) $ member "root" nameS $ member "schemas" (seq1 (obj schemaObj)) none)
  (\[pg, r, ss] => MkMappedRawDesc pg r ss) (\(MkMappedRawDesc pg r ss) => [pg, r, ss])
  (\[_, _, _] => Refl) (\(MkMappedRawDesc _ _ _) => Refl) Refl

------------------------------------------------------------------------------------------------------------------------
-- The knots' writers agree with their specs
------------------------------------------------------------------------------------------------------------------------

||| An object's members as its spec writes them: each value by its member's spec, the arm's `kind` at its place.
public export
encodeFieldsIn : {0 h : HasKind} -> {0 ts : List Type} -> Fields Inner h ts -> String -> All ts -> List (String, Json)
encodeFieldsIn FNil _ [] = []
encodeFieldsIn (FMember n _ s fs) tag (x :: xs) = (n.text, encodeIn s x) :: encodeFieldsIn fs tag xs
encodeFieldsIn (FKind fs) tag xs = ("kind", JString tag) :: encodeFieldsIn fs tag xs
encodeFieldsIn FValues tag [MkValuesBody (MkNonEmpty a as) _ ts] =
  membersOf {v = Inner} FValues tag (valuesMembers (encodeAttribute a :: encodeHeading as) (encodeTuples ts))

||| A writer agrees with a sum's arms: on every arm's values, it writes the arm's members.
public export
data ArmsAgree : {0 a : Type} -> {0 tss : List (List Type)} -> (a -> Json) -> Arms Inner a tss -> Type where
  AgreeLast : {0 a : Type} -> {0 ts : List Type} -> {0 enc : a -> Json} -> {0 arm : ArmSpec Inner a ts}
           -> ((hs : All ts) -> enc (arm.inject hs) = JObject (encodeFieldsIn arm.fields arm.tag.text hs))
           -> ArmsAgree enc (ALast arm)
  AgreeCons : {0 a : Type} -> {0 ts : List Type} -> {0 tss : List (List Type)} -> {0 enc : a -> Json} -> {0 arm : ArmSpec Inner a ts} -> {0 rest : Arms Inner a tss}
           -> ((hs : All ts) -> enc (arm.inject hs) = JObject (encodeFieldsIn arm.fields arm.tag.text hs))
           -> ArmsAgree enc rest -> ArmsAgree enc (ACons arm rest)

||| A knot's writer agrees with its shape.
public export
data ShapeAgrees : {0 a : Type} -> {0 tss : List (List Type)} -> (a -> Json) -> Shape Inner a tss -> Type where
  AgreeRecord : {0 a : Type} -> {0 ts : List Type} -> {0 enc : a -> Json} -> {0 fs : Fields Inner NoKind ts} -> {0 build : All ts -> a}
             -> ((hs : All ts) -> enc (build hs) = JObject (encodeFieldsIn fs "" hs)) -> ShapeAgrees enc (Record fs build)
  AgreeSum : {0 a : Type} -> {0 tss : List (List Type)} -> {0 enc : a -> Json} -> {0 as : Arms Inner a tss} -> ArmsAgree enc as -> ShapeAgrees enc (Sum as)

||| Every knot's hand-written writer writes exactly what its spec states, arm by arm: a tag, a member, a field's
||| place or a value's writer that differed would not reduce to the same node, so this fails to compile.
public export
agree : (k : Knot) -> ShapeAgrees (encodeKnot k) (knotShape k)
agree KType = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[] => Refl)
agree KNumericPrecision = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KByteBound = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1] => Refl)
agree KByteContent = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeLast (\[] => Refl)
agree KEnumSubset = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1] => Refl)
agree KPattern = AgreeRecord (\[x1, x2] => Refl)
agree KAttribute = AgreeRecord (\[x1, x2] => Refl)
agree KValue = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KExpr = AgreeSum $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KBinding = AgreeRecord (\[x1, x2] => Refl)
agree KArgument = AgreeRecord (\[x1, x2] => Refl)
agree KRowsArgument = AgreeRecord (\[x1, x2] => Refl)
agree KCaseArm = AgreeRecord (\[x1, x2] => Refl)
agree KSource = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KRelation = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[MkValuesBody (MkNonEmpty a as) _ ts] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2, x3, x4] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeLast (\[x1, x2, x3] => Refl)
agree KRule = AgreeRecord (\[x1, x2, x3] => Refl)
agree KAtom = AgreeRecord (\[x1, x2] => Refl)
agree KProjected = AgreeRecord (\[x1, x2] => Refl)
agree KHead = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KOrdering = AgreeRecord (\[x1, x2] => Refl)
agree KCount = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1] => Refl)
agree KSpawn = AgreeSum $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3, x4] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KArmSpawns = AgreeRecord (\[x1, x2] => Refl)

------------------------------------------------------------------------------------------------------------------------
-- The TypeScript statement's own prose: its opening rules, the envelope's declarations, and shape.ts's opening
------------------------------------------------------------------------------------------------------------------------

||| desc.ts's opening prose: the format's normative rules.
public export
descTsDoc : DescTsDoc
descTsDoc = MkDescTsDoc
  [ "The schema description: the description of one installation, the one input of grizzle's engine (`grizzle-compile`)"
  , "and the contract between the two APIs that write it (this TypeScript API and the Idris API, `grizzle`) and the"
  , "engine that reads it (`Grizzle.Desc.Decode.decodeDesc`; `Grizzle.Desc.Encode.encodeDesc` and `descDigest` write it"
  , "back and hash it). This file is its normative statement: these types, member for member, with shape.ts (which marks"
  , "every array a set or a sequence, and every NonEmpty one), and the rules below. Its names are the semantic vocabulary:"
  , "base and derived relations, keys, inclusion dependencies, tuple constraints, refinement, sum and enumerated types,"
  , "Datalog rules of atoms, selections and projections, semijoins and antijoins, nested relations, update programs,"
  , "principals and policies over claims."
  , ""
  , "The semantic description holds no span, path or module, so one schema written in TypeScript and in Idris is one text"
  , "and one digest; where each node was built, and which module exports each declaration, ride beside it in the compile"
  , "input's two sidecars (SpanTable, EmitMap), so every refusal of the engine still names a line of the author's code."
  , ""
  , "Its one wire format is canonical JSON, UTF-8, with no byte order mark and no trailing newline:"
  , "1. Values: objects, arrays, strings, booleans and integers; no null, no fraction, no exponent, no number outside"
  , "   [-(2^53 - 1), 2^53 - 1], and -0 is no number of the format. Exact values of any size (an int8, a numeric) are"
  , "   strings inside Value nodes, never JSON numbers."
  , "2. Every member present, no other member: nothing is optional and nothing is null; an absence is an arm of a sum that"
  , "   names it (`{\"kind\":\"none\"}`, `{\"kind\":\"unbounded\"}`), or an empty array where an array may be empty."
  , "3. Member names are ASCII, and an object's members are written sorted by the bytes of their names."
  , "4. No whitespace outside strings."
  , "5. Strings are NFC with no lone surrogate, written as ECMAScript's JSON.stringify writes them: `\"` and `\\` escaped,"
  , "   U+0008, U+0009, U+000A, U+000C and U+000D as `\\b \\t \\n \\f \\r`, every other code point below U+0020 as `\\u00xx`"
  , "   (lowercase hex), every other code point as itself."
  , "6. Integers in decimal, a leading `-` for a negative one, no leading zero (but 0 itself)."
  , "7. Every array is a set or a sequence (shape.ts says which, member by member). A sequence is written in its order,"
  , "   which is meaning (a key's attributes, a rule's atoms, a function's parameters). A set is written sorted ascending by the"
  , "   bytes of each element's canonical text, and holds no two equal elements. A NonEmpty array holds at least one."
  , "8. An installation's identity is descDigest, the lowercase hexadecimal SHA-256 of the bytes `grizzle.desc.v<version>`,"
  , "   one 0x00 byte, then the canonical text of `description`. The sidecars are never hashed: a description moved to"
  , "   other lines, files or modules has the same digest, and one whose sets were built in another order has the same"
  , "   text and digest."
  , "9. Member names are ASCII and every number a safe integer, so the canonical text is the JCS (RFC 8785) text of the"
  , "   same value: any JCS writer writes it."
  , "10. The nodes of `description` are its JSON objects, numbered 0, 1, 2, ... in the order their `{` occurs in its"
  , "   canonical text (`description` itself is 0). A NodeSpan names a node by that number; a node with no span is"
  , "   located by its nearest spanned ancestor and its path from it."
  , ""
  , "Reading: a reader (wire.ts decodeInput) accepts a text exactly when it is the canonical text of a compile input of"
  , "this version: it parses the JSON, checks every node against these types and shape.ts, writes the canonical text of"
  , "what it read, and requires it byte-identical to its input (GZ0001). It refuses, naming the JSON path of the first"
  , "offending node, a text that is not JSON of this form; an unknown format or version (GZ0002); a missing, extra or"
  , "mistyped member; an unknown kind; an empty NonEmpty array; a set out of order or holding a duplicate; members out of"
  , "order; whitespace; a string not NFC; a NodeSpan naming no node of `description` or no file. Every such refusal is a"
  , "writer's bug, never the author's: an author's mistakes are refused by the writers and the engine's checker, at the"
  , "author's span."
  , ""
  , "A name is a non-empty string; its admissible spelling (an identifier PostgreSQL holds) is the checker's to refuse, at"
  , "the node's span. A path is `/`-separated, from the directory of `grizzle.config.ts`, with no `.` segment and `..`"
  , "segments only first."
  , ""
  , "The TypeScript writer spans every declaration (schema layer, refinement, enumerated and sum type, relation,"
  , "constraint, lock group, function, claims, policy, query, update program, principal, login role, endpoint, flow,"
  , "task, task group, root), every rule, atom and selection conjunct of a query, every change and read-back of an update"
  , "program, and every edge and spawn of a flow: the calls an author writes. An expression inside them is located by its"
  , "spanned ancestor and its path. The Idris writer spans declarations alone."
  ]

||| The prose of the format's name and version.
public export
descFormatTsDoc : DescTsDoc
descFormatTsDoc = MkDescTsDoc
  [ "The format's name and version. Any change to a node (a member, an arm, a set or sequence ruling) is a new version,"
  , "in the same change; a reader reads exactly its own version. No installation holds a description: every"
  , "`grizzle generate` writes it afresh from the schema modules, so the writer of a new version is its whole format"
  , "migration."
  ]

||| The compile input's declaration: the envelope Grizzle.Desc.Decode reads by hand around the description.
public export
compileInputTs : DescTsDecl
compileInputTs = descTs "CompileInput"
  [ "The compile input the command line hands the engine for one installation: the semantic description, which alone is"
  , "hashed and snapshotted, and two sidecars, never hashed: where each spanned node of it was built (SpanTable), and"
  , "which schema module exports each declaration (EmitMap). Its canonical JSON text is the wire form."
  ]

||| The span table's declaration.
public export
spanTableTs : DescTsDecl
spanTableTs = descTs "SpanTable"
  [ "The spans of the description's spanned nodes: `files`, every file a span names (a set), and `spans`, one per spanned"
  , "node by its preorder index (the index of its `{` among every object's in the description's canonical text), in that"
  , "order."
  ]

||| shape.ts's opening prose.
public export
shapeTsDoc : DescTsDoc
shapeTsDoc = MkDescTsDoc
  [ "The schema description's shape as data: every node of desc.ts, member by member, each array a set or a"
  , "sequence. The one statement of the format the reader checks against (wire.ts decodeInput) and the writer"
  , "normalizes by (wire.ts encodeInput, sortDesc), so the two cannot disagree on a member or on which arrays are sets."
  ]

||| The pattern flags leaf's declaration in the TypeScript statement (Wire.Spec LPatternFlags): its type and its
||| array, whose words are every flag Ast.patternFlagTexts writes.
public export
patternFlagsTs : DescTsDecl
patternFlagsTs = descTs "PatternFlag" []

public export
patternFlagsPlural : DescTsName
patternFlagsPlural = descTsName "patternFlags"

||| Every pattern flag: the texts of the flags holding each one.
public export
patternFlagWords : List String
patternFlagWords = patternFlagTexts (MkPatternFlags True)
