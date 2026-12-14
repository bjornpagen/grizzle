||| The one message text of every refusal and internal compiler error, shared by the engine and the Idris API. A
||| message names the declaration, the attribute and the fix; the code and the location are the caller's to print.
module Grizzle.Refusal.Format

import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.PgAxiom
import Grizzle.Desc.Ast
import Grizzle.Encoding.Sha256

%default total

public export
quoted : String -> String
quoted s = "`" ++ s ++ "`"

public export
qual : QualName -> String
qual (MkQualName (MkSchemaName s) n) = quoted (s ++ "." ++ n)

||| The texts with a separator between each two (pure, so it reduces while Idris type-checks).
public export
joinWith : String -> List String -> String
joinWith _ [] = ""
joinWith sep (x :: xs) = x ++ rest xs
  where
    rest : List String -> String
    rest [] = ""
    rest (y :: ys) = sep ++ y ++ rest ys

public export
quotedNames : NonEmpty String -> String
quotedNames ne = joinWith ", " (map quoted (neToList ne))

public export
hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (n + 48) else chr (n + 87)

public export
hex4 : Int -> List Char
hex4 n = [hexDigit ((n `div` 4096) `mod` 16), hexDigit ((n `div` 256) `mod` 16), hexDigit ((n `div` 16) `mod` 16), hexDigit (n `mod` 16)]

||| An author's text as a message shows it: quoted, ASCII, every character that is not printable ASCII (a control
||| character, NUL, a combining mark, any non-ASCII code point) written as \uXXXX (\u{XXXXXX} past U+FFFF), and
||| `"` and `\` escaped. So a message stays one line of ASCII, and a text that is not NFC shows what it holds.
public export
shown : String -> String
shown t = pack ('"' :: escape (unpack t))
  where
    escape : List Char -> List Char
    escape [] = ['"']
    escape (c :: cs) =
      let n = ord c
       in if c == '"' then '\\' :: '"' :: escape cs
          else if c == '\\' then '\\' :: '\\' :: escape cs
          else if n < 0x20 then '\\' :: 'u' :: hex4 n ++ escape cs
          else if n < 0x7F then c :: escape cs
          else if n <= 0xFFFF then '\\' :: 'u' :: hex4 n ++ escape cs
          else '\\' :: 'u' :: '{' :: hexDigit (n `div` 1048576) :: hexDigit ((n `div` 65536) `mod` 16) :: hex4 (n `mod` 65536) ++ '}' :: escape cs

public export
nearest : Nearest -> String
nearest (NearestName n) = "; did you mean " ++ quoted n ++ "?"
nearest NoNearest = ""

public export
writeWord : WriteOp -> String
writeWord WriteInsert = "insert"
writeWord WriteUpdate = "update"
writeWord WriteDelete = "delete"

public export
decl : DeclPath -> String
decl (MkDeclPath k n) = declKindWord k ++ " " ++ qual n

public export
conditions : NonEmpty String -> String
conditions (MkNonEmpty c []) = "the condition " ++ c
conditions ne = "the conditions " ++ joinWith " and " (neToList ne)

public export
widen : String
widen = "; widen a policy of the role, or narrow the program"

||| What a pattern construct's refusal says.
public export
patternReasonText : PatternReason -> String
patternReasonText UnmatchedClose = "unmatched ')'"
patternReasonText UnterminatedGroup = "unterminated group"
patternReasonText UnterminatedClass = "unterminated character class"
patternReasonText NothingToRepeat = "nothing to repeat"
patternReasonText IncompleteQuantifier = "incomplete quantifier; write a literal { as \\{"
patternReasonText LoneBracket = "a lone ] or } is a syntax error under flag u; write \\] or \\}"
patternReasonText QuantifierOutOfOrder = "numbers out of order in the quantifier"
patternReasonText TrailingBackslash = "\\ at end of pattern"
patternReasonText InvalidEscape = "invalid escape under flag u (only syntax characters and / are escaped as themselves, and - inside a class)"
patternReasonText InvalidUnicodeEscape = "invalid Unicode escape"
patternReasonText InvalidHexEscape = "invalid hexadecimal escape (\\x takes exactly two hex digits)"
patternReasonText InvalidControlEscape = "invalid control escape (\\c takes an ASCII letter)"
patternReasonText InvalidGroup = "invalid group"
patternReasonText ClassRangeOutOfOrder = "range out of order in character class"
patternReasonText ClassRangeOfSet = "a class escape cannot bound a range"
patternReasonText Lookahead = "lookahead assertions are outside grizzle's pattern grammar"
patternReasonText Lookbehind = "lookbehind assertions are outside grizzle's pattern grammar"
patternReasonText NamedGroup = "named groups are outside grizzle's pattern grammar; write (...) or (?:...)"
patternReasonText InlineModifiers = "inline modifiers are outside grizzle's pattern grammar"
patternReasonText LazyQuantifier = "lazy quantifiers are outside grizzle's pattern grammar; a match test means the same with the greedy one"
patternReasonText Backreference = "backreferences are outside grizzle's pattern grammar (no regular language)"
patternReasonText NamedBackreference = "named backreferences are outside grizzle's pattern grammar"
patternReasonText PropertyEscape = "Unicode property escapes are outside grizzle's pattern grammar; write the class's ranges"
patternReasonText WhitespaceClass = "\\s and \\S are outside grizzle's pattern grammar; write the class, e.g. [ \\t\\n]"
patternReasonText WordBoundary = "word-boundary assertions are outside grizzle's pattern grammar"
patternReasonText NulCharacter = "NUL is no admitted text, so a pattern may not spell it"
patternReasonText LoneSurrogate = "a lone surrogate is no admitted text, so a pattern may not spell it"

public export
accessText : AccessReason -> String
accessText (ReadOutsideView r (MissingAttributes cols) branch) =
  "reads " ++ qual r ++ " outside every view: the nearest policy branch (" ++ show branch ++ ") does not show " ++ quotedNames cols ++ widen
accessText (ReadOutsideView r (MissingConditions conds) branch) =
  "reads " ++ qual r ++ " outside every view: for the nearest policy branch (" ++ show branch ++ ") the read lacks " ++ conditions conds ++ widen
accessText (ReadOutsideView r (MissingAttributesAndConditions cols conds) branch) =
  "reads " ++ qual r ++ " outside every view: the nearest policy branch (" ++ show branch ++ ") does not show " ++ quotedNames cols
    ++ ", and the read lacks " ++ conditions conds ++ widen
accessText (NoReadPolicy r) = "reads " ++ qual r ++ ", which no policy of the role lets it read; declare one"
accessText (NoWritePolicy r op) = writeWord op ++ "s " ++ qual r ++ ", which no policy of the role lets it " ++ writeWord op ++ "; declare one"
accessText (ImageOutside r InsertedRow conds) = "inserts rows into " ++ qual r ++ " the policy does not admit: they lack " ++ conditions conds ++ widen
accessText (ImageOutside r DeletedRow conds) = "deletes rows of " ++ qual r ++ " the policy does not let it see: they lack " ++ conditions conds ++ widen
accessText (ImageOutside r (UpdatedRow OldImage) conds) = "updates rows of " ++ qual r ++ " the policy does not let it see before the change: they lack " ++ conditions conds ++ widen
accessText (ImageOutside r (UpdatedRow NewImage) conds) = "updates rows of " ++ qual r ++ " into a state the policy does not admit: it lacks " ++ conditions conds ++ widen
accessText (AttributesOutside r InsertAttributes cols) = "inserts the attributes " ++ quotedNames cols ++ " of " ++ qual r ++ ", which the policy does not cover" ++ widen
accessText (AttributesOutside r UpdateAttributes cols) = "updates the attributes " ++ quotedNames cols ++ " of " ++ qual r ++ ", which the policy does not cover" ++ widen
accessText (ExistenceChannel con r) =
  "would learn whether hidden rows of " ++ qual r ++ " exist when " ++ decl con
    ++ " refuses it; key the relation by a claim-bound attribute, by an explicit SHA-256 digest over a claim, or declare the disclosure"
accessText (ConflictSelectUnsafe con SelectDisclosed) = "reads the conflicting row of " ++ decl con ++ ", which the role may not see; declare the disclosure, or key by a claim-bound attribute"
accessText (ConflictSelectUnsafe con SelectOutsideLockGroup) = "reads the conflicting row of " ++ decl con ++ " outside its lock group; put the relations in one lock group"
accessText (AppToolWrites tool) =
  "writes, and " ++ decl tool ++ " lets its apps call it, but its apps may call only reads; declare apps `readsAndWrites`, or drop the tool from the apps"

||| A flow item's kind, as a message names it.
public export
flowItemText : FlowItemKind -> String
flowItemText ItemFlow = "flow"
flowItemText ItemTask = "task"
flowItemText ItemGroup = "group"
flowItemText ItemRoot = "root"
flowItemText ItemEdge = "edge"
flowItemText ItemResource = "resource"
flowItemText ItemPauseHandle = "pause handle"
flowItemText ItemFinish = "finish"
flowItemText ItemKind = "kind"
flowItemText ItemPauseTarget = "pause target"
flowItemText ItemRead = "read"
flowItemText ItemHandle = "handle"
flowItemText ItemField = "field"
flowItemText ItemTag = "tag"
flowItemText ItemArm = "arm"
flowItemText ItemUse = "use"
flowItemText ItemScheduleMember = "schedule member"
flowItemText ItemInputAttribute = "input attribute"
flowItemText (ItemPayloadAttribute PayloadOutput FlatPart) = "output attribute"
flowItemText (ItemPayloadAttribute PayloadOutput SequencePart) = "output sequence attribute"
flowItemText (ItemPayloadAttribute PayloadOutput ArmPart) = "output arm attribute"
flowItemText (ItemPayloadAttribute PayloadError FlatPart) = "error attribute"
flowItemText (ItemPayloadAttribute PayloadError SequencePart) = "error sequence attribute"
flowItemText (ItemPayloadAttribute PayloadError ArmPart) = "error arm attribute"
flowItemText ItemDenName = "den name"
flowItemText ItemRequestAttribute = "request attribute"

||| Where in a flow a refusal stands, as a message names it.
public export
flowSiteText : FlowSite -> String
flowSiteText (SiteTask t) = "the task " ++ quoted t.text
flowSiteText (SiteEdge e) = "the edge " ++ quoted e.text
flowSiteText (SiteGroupStart g) = "the start of the group " ++ quoted g.text
flowSiteText (SiteGroupFinish g) = "the finish of the group " ++ quoted g.text
flowSiteText (SiteRootStart r) = "the start of the root " ++ quoted r.text
flowSiteText (SiteRootFinish r) = "the finish of the root " ++ quoted r.text
flowSiteText (SiteRootExclusive r) = "the exclusive key of the root " ++ quoted r.text

||| A den flow's refusal: a name a flow declares quoted, a name that resolved to nothing escaped (shown).
public export
flowText : FlowRefusal -> String
flowText (BadName what name) = flowItemText what ++ " " ++ shown name.text ++ " is not a name den lowers (letters and digits, at most 63 bytes)"
flowText (Twice what name) = flowItemText what ++ " " ++ quoted name.text ++ " is declared twice"
flowText NoRoot = "no root starts it: a graph begins only at a root"
flowText (UnknownKind site kind) = flowSiteText site ++ " names " ++ shown kind.text ++ ", which the flow does not declare"
flowText (SpawnsRoot site root) = flowSiteText site ++ " spawns the root " ++ quoted root.text ++ ": only a trigger starts a root"
flowText (StartsItself g) = "the group " ++ quoted g.text ++ " starts itself through its start"
flowText (DeadEdge e) = "the edge " ++ quoted e.text ++ " spawns nothing"
flowText (EdgeSpawnsOther e k) = "the edge " ++ quoted e.text ++ " spawns " ++ quoted k.text ++ ", not the kind it leads to"
flowText (Unowned k) = quoted k.text ++ " has no owning group: no start spawns it and no edge spawns it"
flowText (FinishReadsAlien g k) =
  "the finish of " ++ quoted g.text ++ " reads " ++ quoted k.text ++ ", which " ++ quoted g.text ++ " never holds"
flowText (UnknownUse site u) = flowSiteText site ++ " uses " ++ shown u.text ++ ", no resource or pause handle of the flow"
flowText (NoSeats p) = "the resource " ++ quoted p.text ++ " has no seat"
flowText (BadWindow r WindowHourOutsideDay) = "the window of " ++ quoted r.text ++ " names an hour outside a day's 0 to 24"
flowText (BadWindow r WindowEmpty) = "the window of " ++ quoted r.text ++ " is empty: it opens at or after it closes"
flowText (BadWindow r WindowWholeDay) =
  "the window of " ++ quoted r.text ++ " is the whole day, 0 to 24: a root of no window runs always"
flowText (BadCron r CronMinute) = "the schedule of " ++ quoted r.text ++ " is out of range at minute"
flowText (BadCron r CronHour) = "the schedule of " ++ quoted r.text ++ " is out of range at hour"
flowText (BadCron r CronDayOfMonth) = "the schedule of " ++ quoted r.text ++ " is out of range at dayOfMonth"
flowText (BadCron r CronMonth) = "the schedule of " ++ quoted r.text ++ " is out of range at month"
flowText (BadCron r CronDayOfWeek) = "the schedule of " ++ quoted r.text ++ " is out of range at dayOfWeek"
flowText (BadScheduleMember r m) =
  "the schedule of " ++ quoted r.text ++ " holds the member " ++ shown m.text ++ ", not letters and digits"
flowText (ScheduleNotDerived r) = "the scheduled root " ++ quoted r.text ++ " derives its input from no schedule key (at, member)"
flowText (BadDue t (DueNotTimestamp f)) =
  "the due of " ++ quoted t.text ++ " reads " ++ shown f.text ++ ", no flat timestamp field of its input"
flowText (BadDue t DueNotPositive) = "the due of " ++ quoted t.text ++ " delays less than a millisecond"
flowText (BadDue t DuePastLongestDelay) = "the due of " ++ quoted t.text ++ " passes den's longest delay"
flowText (BadProjection site (NoInputField f)) = flowSiteText site ++ ": its input holds no field " ++ shown f.text
flowText (BadProjection site NoOutput) = flowSiteText site ++ ": it has no output to read"
flowText (BadProjection site (NoOutputField f)) = flowSiteText site ++ ": no output it may read holds a field " ++ shown f.text
flowText (BadProjection site NoValueSequence) = flowSiteText site ++ ": it ranges over no sequence of values"
flowText (BadProjection site NoTupleSequence) = flowSiteText site ++ ": it ranges over no sequence of tuples"
flowText (BadProjection site (NoElementAttribute a)) = flowSiteText site ++ ": its element holds no attribute " ++ shown a.text
flowText (BadProjection site NoArmMatched) = flowSiteText site ++ ": it matches no arm"
flowText (BadProjection site (NoArmAttribute a)) = flowSiteText site ++ ": its arm carries no attribute " ++ shown a.text
flowText (BadProjection site (NoSequenceField f)) = flowSiteText site ++ ": it ranges over no sequence field " ++ shown f.text
flowText (BadProjection site StartRangesOutput) = flowSiteText site ++ ": a start has no output to range over"
flowText (BadProjection site ArmSpawnsMany) = flowSiteText site ++ ": an arm spawns its edge's target once a spawn"
flowText (BadProjection site NotAProjection) =
  flowSiteText site ++ ": a projection is an input, output, element or arm field, a literal or a computation"
flowText (BadArm site (ArmNoTaggedField f)) =
  flowSiteText site ++ " spawns by the arms of " ++ shown f.text ++ ", no tagged output field"
flowText (BadArm site (ArmNoTag f t)) =
  flowSiteText site ++ " spawns by the arm " ++ shown t.text ++ " of " ++ quoted f.text ++ ", no tag of that field"
flowText (BadArm site (ArmSpawnsNothing f t)) =
  flowSiteText site ++ " spawns by the arm " ++ quoted t.text ++ " of " ++ quoted f.text ++ ", which spawns nothing; leave it unlisted"
flowText (BadBind site (BindUnbound t f)) =
  flowSiteText site ++ " spawns " ++ quoted t.text ++ " without binding its input field " ++ quoted f.text
flowText (BadBind site (BindNoField t f)) =
  flowSiteText site ++ " binds " ++ shown f.text ++ ", which the input of " ++ quoted t.text ++ " does not hold"
flowText (BadBind site (BindTwice t f)) =
  flowSiteText site ++ " binds the input field " ++ quoted f.text ++ " of " ++ quoted t.text ++ " twice"
flowText (BadAwait t rel) = quoted t.text ++ " awaits " ++ quoted rel.text ++ " by a key no flat input field binds once"
flowText (StemsMeet a b) = "the flows " ++ quoted a.text ++ " and " ++ quoted b.text ++ " would name one relation alike"
flowText (BadPrecondition r (PreconditionUnknownFlow g)) =
  "the precondition of " ++ quoted r.text ++ " names " ++ shown g.text ++ ", no flow of the installation"
flowText (BadPrecondition r PreconditionOwnFlow) = "the precondition of " ++ quoted r.text ++ " names its own flow"
flowText (BadPrecondition r (PreconditionCycle g)) =
  "the precondition of " ++ quoted r.text ++ " names " ++ quoted g.text ++ ", whose preconditions lead back to it"

public export
stableBuiltin : StableBuiltin -> String
stableBuiltin CastTimestampText = quoted "cast(timestamp as text)"
stableBuiltin CastTextTimestamp = quoted "cast(text as timestamp)"
stableBuiltin CastDateText = quoted "cast(date as text)"
stableBuiltin CastTextDate = quoted "cast(text as date)"
stableBuiltin CastTimestampDate = quoted "cast(timestamp as date)"
stableBuiltin CastDateTimestamp = quoted "cast(date as timestamp)"
stableBuiltin (CastFromMoney t) = quoted ("cast(money as " ++ spellingText t ++ ")")
stableBuiltin (CastToMoney t) = quoted ("cast(" ++ spellingText t ++ " as money)")
stableBuiltin (CastRangeText t) = quoted ("cast(" ++ spellingText t ++ " as text)")
stableBuiltin (CastTextRange t) = quoted ("cast(text as " ++ spellingText t ++ ")")

public export
foreignRead : ForeignRead s -> String
foreignRead ReadsParameter = "a parameter"
foreignRead ReadsClaim = "a claim"
foreignRead ReadsTransactionTime = "the transaction time"
foreignRead ReadsRuleTerm = "a rule's term"
foreignRead ReadsFlowTerm = "a term of another context (a flow's)"
foreignRead ReadsRefinementValue = "a term of another context (a refinement's value)"
foreignRead (CallsFunction f) = "the declared function " ++ qual f
foreignRead (ReadsRelation r) = "the rows of " ++ qual r
foreignRead (CallsStable f) = "the stable function " ++ stableBuiltin f
foreignRead (ReadsComputed a) = "the computed attribute " ++ quoted a
foreignRead (ReadsRowAttribute a) = "the attribute " ++ quoted a ++ " of a row"

||| A migration target as the author writes it, `<schema>.<relation>[.<attribute>]`, as a name `qual` quotes.
public export
targetName : MigrationTarget c -> QualName
targetName (RelTarget q) = q
targetName (AttrTarget (MkQualName sc n) a) = MkQualName sc (n ++ "." ++ a)

public export
anyTargetName : AnyTarget -> QualName
anyTargetName (MkTarget t) = targetName t

||| The target a member's entry names, as any target.
public export
memberTarget : (m : AuthMember) -> AuthMemberTarget m -> AnyTarget
memberTarget AuthRenames t = t
memberTarget AuthDrops t = t
memberTarget AuthFills t = MkTarget t

||| The keys of an authorization's objects: the one table the reader reads them by and the messages name them by.
public export
authKey : AuthKey -> String
authKey KeyRenames = "renames"
authKey KeyDrops = "drops"
authKey KeyFills = "fills"
authKey KeyFrom = "from"
authKey KeyTo = "to"
authKey KeyColumn = "column"
authKey KeyValue = "value"

public export
memberKey : AuthMember -> AuthKey
memberKey AuthRenames = KeyRenames
memberKey AuthDrops = KeyDrops
memberKey AuthFills = KeyFills

||| An authorization entry's string member's key.
public export
fieldKey : AuthField -> AuthKey
fieldKey FieldFrom = KeyFrom
fieldKey FieldTo = KeyTo
fieldKey FieldColumn = KeyColumn

||| An authorization object's members, by its shape, in the shape's order.
public export
shapeKeys : AuthShape -> List AuthKey
shapeKeys ShapeAuthorization = [KeyRenames, KeyDrops, KeyFills]
shapeKeys ShapeRename = [KeyFrom, KeyTo]
shapeKeys ShapeFill = [KeyColumn, KeyValue]

||| A refusal's message, without its location: what Idris's macros report at their call.
public export
formatRefusalKind : RefusalKind -> String
formatRefusalKind (NotImplemented construct) = "this engine does not implement " ++ construct ++ " yet"
formatRefusalKind (NothingGiven what) = "nothing is given for " ++ what ++ "; it needs at least one"
formatRefusalKind (InvalidLiteral what (IntegerOutsideSafeRange v)) =
  "the " ++ what ++ " " ++ show v ++ " is outside the safe integer range -(2^53 - 1) to 2^53 - 1; write it as an exact value"
formatRefusalKind (InvalidLiteral what (NotADecimal t)) =
  "the " ++ what ++ " " ++ shown t ++ " is no decimal: write an optional minus, digits, and an optional point and digits"
formatRefusalKind (InclusionDependencyArity from to) =
  "the sides of this inclusion dependency name " ++ show from ++ " and " ++ show to ++ " attributes; they need one arity"
formatRefusalKind (UnknownDeclaration k n near) = "no " ++ declKindWord k ++ " is named " ++ quoted n ++ nearest near
formatRefusalKind (PartialOperation op NonZero) =
  quoted op ++ " is defined only where the operand is not zero, which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (PartialOperation op NonNegative) =
  quoted op ++ " is defined only where the operand is at least zero, which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (PartialOperation op Positive) =
  quoted op ++ " is defined only where the operand is above zero, which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (PartialOperation op Finite) =
  quoted op ++ " is defined only where the operand is finite, which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (PartialOperation op (Within lo hi)) =
  quoted op ++ " is defined only where the operand is within " ++ lo ++ " and " ++ hi ++ ", which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (PartialOperation op (LexicalForm t)) =
  quoted op ++ " is defined only where the text is of the lexical form of " ++ spellingText t ++ ", which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (NameTooLong n) =
  shown n ++ " is " ++ show (utf8Length n) ++ " bytes; PostgreSQL keeps at most 63 bytes of a name, so shorten it"
formatRefusalKind (ReservedName (GeneratedProgram n)) = quoted n ++ " is the name of a program generated from a policy; rename the declaration"
formatRefusalKind (ReservedName (SystemColumn c)) = quoted (systemColumnName c) ++ " is a PostgreSQL system column's name, which no attribute may take; rename the attribute"
formatRefusalKind (DeclaredTwice k n first) =
  declKindWord k ++ " " ++ qual n ++ " is declared twice: first in schema layer " ++ quoted (schemaText first) ++ "; rename one"
formatRefusalKind (AccumulatorOwnership r a AccumulatorUnowned) =
  "the accumulated attribute " ++ quoted a ++ " of " ++ qual r ++ " is named by no fold; name it in its fold's step or end, or write it otherwise"
formatRefusalKind (AccumulatorOwnership r a AccumulatorOwnedTwice) =
  "the accumulated attribute " ++ quoted a ++ " of " ++ qual r ++ " is named by two folds; an accumulator holds one fold's running value"
formatRefusalKind (FamilyRefused f SequenceGroupNotOwnerKey) =
  "the sequence " ++ qual f ++ "'s member terms are not its group then its position, its group pairing in order and type with its owner's primary key"
formatRefusalKind (FamilyRefused f SequenceSlotsMiswritten) =
  "the sequence " ++ qual f ++ "'s slots are not its: its position a natural written as the sequence states, its count a natural written as accumulated from 0"
formatRefusalKind (FamilyRefused f (FoldFamilyNotSequence family)) =
  "the fold " ++ qual f ++ " names the family " ++ quoted family ++ ", which is no sequence constraint of its layer"
formatRefusalKind (FamilyRefused f (FoldFamilyRefused family)) =
  "the fold " ++ qual f ++ " is over the sequence " ++ quoted family ++ ", which is refused; admit the sequence first"
formatRefusalKind (FamilyRefused f FoldStepNotMember) =
  "the fold " ++ qual f ++ " steps over another relation than its family's member"
formatRefusalKind (FamilyRefused f FoldEndNotOwner) =
  "the fold " ++ qual f ++ " ends in another relation than its family's owner"
formatRefusalKind (FamilyRefused f FoldSideNotPlain) =
  "the fold " ++ qual f ++ " has a side term other than a plain attribute, or a side filtered by a where: a fold's sides name attributes alone"
formatRefusalKind (FamilyRefused f FoldStepNotGrouped) =
  "the fold " ++ qual f ++ "'s step does not lead with its family's group, in the family's order"
formatRefusalKind (FamilyRefused f FoldEndNotKeyed) =
  "the fold " ++ qual f ++ "'s end does not lead with its owner's primary key, in the key's order"
formatRefusalKind (FamilyRefused f (FoldStepShape m)) =
  "the fold " ++ qual f ++ "'s step is not its group, then " ++ (case m of { MonoidCount => "no value (count reads none)"; _ => "its value" })
    ++ ", then none or one (before, after) pair of accumulated attributes"
formatRefusalKind (FamilyRefused f FoldEndShape) =
  "the fold " ++ qual f ++ "'s end is not its owner's key then one accumulated attribute"
formatRefusalKind (FamilyRefused f (FoldCarrier m v)) =
  "the fold " ++ qual f ++ "'s monoid " ++ quoted (monoidText m) ++ " admits no value of the type of its step value " ++ quoted v
    ++ ": count counts into a natural, sum adds an exact integer, max keeps the greater integer"
formatRefusalKind (FamilyRefused f (FoldPlaneType a t)) =
  "the accumulator " ++ quoted a ++ " of the fold " ++ qual f ++ " is not of its plane's type " ++ quoted (spellingText t)
formatRefusalKind (FamilyRefused f (FoldNotAccumulated a)) =
  "the attribute " ++ quoted a ++ " the fold " ++ qual f ++ " accumulates in is not written as accumulated"
formatRefusalKind (FamilyRefused f (FoldStartNotIdentity a)) =
  "the accumulator " ++ quoted a ++ " of the fold " ++ qual f ++ " does not start at its monoid's identity on its type"
formatRefusalKind (PositionOwnership r PositionUnowned) =
  "a position attribute of " ++ qual r ++ " that no dense sequence, sequence or hierarchy written as its position owns; declare its owner"
formatRefusalKind (PositionOwnership r PositionOwnedTwice) =
  "a position attribute of " ++ qual r ++ " that two constraints own; keep one"
formatRefusalKind (PositionOwnership r PositionOwnerOverUnpositioned) =
  "a dense sequence written as a position over an attribute of " ++ qual r ++ " not written as a position; write the attribute as a position"
formatRefusalKind (TypeNameShared n first second) =
  declKindWord second ++ " " ++ qual n ++ " would print the PostgreSQL type of the " ++ declKindWord first ++ " "
    ++ qual n ++ " of its schema layer; rename one"
formatRefusalKind (UnknownBaseLayer b) = "extends schema layer " ++ quoted b ++ ", which the description does not hold; declare it, or drop it from the bases"
formatRefusalKind (PrivateAcrossInstallations r p rel) =
  "the installation " ++ quoted r ++ " reads " ++ qual rel ++ " of the installation " ++ quoted p
    ++ ", which publishes no such relation to it; read what " ++ quoted p ++ " publishes, or have it publish this"
formatRefusalKind (NotARecipient r who p rel) =
  "the installation " ++ quoted p ++ " publishes " ++ qual rel ++ ", but not to " ++ quoted r ++ "'s principal "
    ++ quoted who ++ "; read it as a recipient, or have " ++ quoted p ++ " publish it to that principal"
formatRefusalKind (PublishedDomainChanged r p rel a) =
  "the installation " ++ quoted r ++ " reads " ++ quoted a ++ " of " ++ qual rel ++ " published by " ++ quoted p
    ++ ", which the publication does not hold at that domain; repair the read, or the publication, in one plan"
formatRefusalKind (PublishedDefinitionChanged r p rel now) =
  "the installation " ++ quoted (schemaText r) ++ " imports " ++ qual rel ++ " of " ++ quoted (schemaText p)
    ++ " pinned to a definition it no longer has; its definition is now " ++ quoted (digestHex now)
    ++ ": re-pin the import to it, once its heading and key read as the consumer needs"
formatRefusalKind (PublishedKeyUnused r p rel) =
  "the installation " ++ quoted r ++ " binds attributes of " ++ qual rel ++ " published by " ++ quoted p
    ++ " that are no key of the publication; bind a key it publishes"
formatRefusalKind (PublicationHoldsNoKey pub rel) =
  "the publication " ++ qual pub ++ " projects no key of " ++ qual rel
    ++ ", so a recipient could not tell its rows apart; publish every attribute of one of its keys"
formatRefusalKind (CannotRepublishImport pub rel) =
  "the publication " ++ qual pub ++ " publishes " ++ qual rel
    ++ ", which this installation imports; publish only a relation this installation holds, or have its publisher publish it"
formatRefusalKind (CannotImportSelf i) =
  "the installation " ++ quoted i.schemaText ++ " publishes to or imports from itself; read the relation directly"
formatRefusalKind (ImportNotHeld rel WrittenTo) =
  qual rel ++ " is imported: its rows are its publisher's, so no program of this installation writes it; write it in its publisher"
formatRefusalKind (ImportNotHeld rel Constrained) =
  qual rel ++ " is imported: its rows are its publisher's, so no integrity constraint of this installation holds over it; state it in its publisher"
formatRefusalKind (PublisherNotInRequest r p) =
  "the installation " ++ quoted r.schemaText ++ " imports from " ++ quoted p.schemaText
    ++ ", which this request does not hold; generate or plan both installations in one request"
formatRefusalKind (NotAUserName n f) =
  shown n ++ " is not a name: " ++ fault f
    ++ "; a name is ASCII letters and digits, a letter first, in runs joined by single underscores, at most 63 bytes"
  where
    fault : NameFault -> String
    fault NameEmpty = "it is empty"
    fault (NameNotLetterFirst c) = "it starts with " ++ shown (pack [c])
    fault (NameBadChar c) = "it holds " ++ shown (pack [c])
    fault NameUnderscoreMisplaced = "an underscore ends it or follows another"
    fault (NameTooManyBytes b) = "it is " ++ show b ++ " bytes"
formatRefusalKind (DerivedNameTooLong d n) =
  quoted n ++ ", the name PostgreSQL gets for " ++ quoted d ++ ", is " ++ show (utf8Length n)
    ++ " bytes; PostgreSQL keeps at most 63 bytes of a name, so shorten " ++ quoted d
formatRefusalKind (UnreachableLayer l) =
  "the installation lists the schema layer " ++ quoted l ++ ", which its root does not reach through its bases; drop it, or make a base of it"
formatRefusalKind (LayerCycle cyc) =
  "schema layers extend each other in a cycle: " ++ joinWith " -> " (map (\l => quoted (schemaText l)) (neToList cyc)) ++ "; drop one base of the cycle"
formatRefusalKind (UnknownAttribute r a near) = qual r ++ " has no attribute " ++ quoted a ++ nearest near
formatRefusalKind (DuplicateAttribute r a) = qual r ++ " names the attribute " ++ quoted a ++ " twice; drop the second"
formatRefusalKind (AttributeNotCallerWritten r a) =
  "the attribute " ++ quoted a ++ " of " ++ qual r ++ " is not the caller's to give: the engine fills it; drop it from the write"
formatRefusalKind (RelationNotMutable r) =
  qual r ++ " is not mutable, so its rows cannot be updated or deleted; declare it mutable, or write new rows"
formatRefusalKind (TypeMismatch expected found) =
  "expected a value of type " ++ quoted (spellingText expected) ++ ", found " ++ quoted (spellingText found)
formatRefusalKind (LiteralOutsideRefinement r lit) = "the literal " ++ shown lit ++ " is not a value of " ++ qual r
formatRefusalKind (LiteralNotNfc lit) =
  "the literal " ++ shown lit ++ " is not in Unicode Normalization Form C; write it normalized (grizzle never normalizes)"
formatRefusalKind (PatternRefused pat (MkPatternFault off span reason)) =
  shown (substr off span pat) ++ " at code point " ++ show off ++ " of the pattern " ++ shown pat ++ ": " ++ patternReasonText reason
formatRefusalKind (ResourceBound kind actual limit _) =
  "a statement of this program takes " ++ show actual ++ " "
  ++ (case kind of
        StatementParameters => "parameters of a statement"
        FunctionArguments => "arguments of a function"
        ResultColumns => "columns of a result row")
  ++ ", past the bound of " ++ show limit ++ "; split it or shrink it"
formatRefusalKind (NumericTypmodOutOfRange p s) =
  "numeric(" ++ show p ++ ", " ++ show s ++ ") is not a PostgreSQL type: precision is 1 to 1000 and scale -1000 to 1000"
formatRefusalKind (TransactionTimeNotTimestamp r a) =
  quoted a ++ " of " ++ qual r ++ " is written as the transaction time, the database's commit clock, a timestamp; declare it timestamp"
formatRefusalKind (StampNotMicros r a) =
  "the attribute " ++ quoted a ++ " of " ++ qual r ++ " is written as a stamp, which holds microseconds since the Unix epoch on the database's clock: declare it int8 or a refinement over int8"
formatRefusalKind (PredecessorNotNatural r a) =
  "a predecessor term reads the attribute " ++ quoted a ++ " of " ++ qual r ++ ", which is not natural; a predecessor is a natural attribute's value less one"
formatRefusalKind (StampOutsideKey r a) =
  "the stamp " ++ quoted a ++ " of " ++ qual r ++ " is carried by no inclusion, so it is a clock, and a clock stands in its relation's primary key after the columns it orders"
formatRefusalKind (StampChildless r a) =
  "the stamp " ++ quoted a ++ " of " ++ qual r ++ " is a clock first in its primary key: a clock stands after at least one column, the child it orders"
formatRefusalKind (StampUnreached r a) =
  "the stamp " ++ quoted a ++ " of " ++ qual r ++ " is carried by inclusions that reach no one parent stamp at one key (none, two clocks or keys, or a cycle)"
formatRefusalKind (StampClockDisagrees r a) =
  "the stamp " ++ quoted a ++ " of " ++ qual r ++ " is of a clock another stamp holds at another domain or key types"
formatRefusalKind (WatchReadsClock w) =
  "the watch " ++ qual w ++ " reads the transaction time: time passing is no change a write makes, so no change would wake it; watch a read of stored rows"
formatRefusalKind (WatchCallsFunction w f) =
  "the watch " ++ qual w ++ " calls the function " ++ quoted f ++ ", whose body reads relations its plan does not show; watch a read that states them"
formatRefusalKind (PatternTooCostly pat (PastStackFloor d _)) =
  "the pattern " ++ shown pat ++ " compiles along a path of " ++ show d ++ " repeated items, past the " ++ show pgAreMaxDepth.bound
    ++ " a write compiles at PostgreSQL's smallest stack setting; lower its counts"
formatRefusalKind (PatternTooCostly pat (PastCompileBudget ns _)) =
  "the pattern " ++ shown pat ++ " costs a write " ++ show ns ++ " nanoseconds to compile, past the " ++ show pgAreCompileBudgetNs
    ++ " nanoseconds one pattern may take; lower its repeat counts"
formatRefusalKind (RefinementNotValueLocal r reads) =
  "the refinement type " ++ qual r ++ "'s predicate reads " ++ foreignRead reads
    ++ ", which its value is not; a refinement's predicate is an immutable predicate over its checked value alone"
formatRefusalKind (RangeEndpointUnranged t) =
  "a range over " ++ spellingText t ++ ", which PostgreSQL ranges no built-in range type over; a range's endpoint is int4,"
    ++ " int8, numeric, date, timestamp or a refinement over one"
formatRefusalKind (CaseArmsMismatch s (UnknownArm a)) =
  "the case names the arm " ++ quoted a ++ ", which the sum " ++ qual s ++ " has not"
formatRefusalKind (CaseArmsMismatch s (RepeatedArm a)) =
  "the case names the arm " ++ quoted a ++ " of " ++ qual s ++ " twice; name each arm once"
formatRefusalKind (CaseArmsMismatch s (MissingArms as)) =
  "the case over " ++ qual s ++ " names no arm for " ++ joinWith ", " (map quoted (neToList as))
    ++ "; name every arm, so no value takes another arm's"
formatRefusalKind (ConstantLookup r NotAConstant) =
  qual r ++ " is no constant relation; constantAt and constantHas read a relation of constant tuples (g.constant)"
formatRefusalKind (ConstantLookup r (KeyArity k n)) =
  "the lookup in " ++ qual r ++ " states " ++ show n ++ " key terms; its key has " ++ show k ++ " attributes"
formatRefusalKind (ConstantLookup r KeyAbsent) =
  "no tuple of " ++ qual r ++ " holds this key, so constantAt has no attribute to yield; test it with constantHas"
formatRefusalKind (ConstantLookup r KeyUnproved) =
  "constantAt in " ++ qual r ++ " yields the attribute of its key's tuple only where the key is proved held: a literal"
    ++ " key a tuple holds, or the key attributes of one atom over " ++ qual r ++ "; test any other key with constantHas"
formatRefusalKind (NotASum t) =
  "a sum's tag, arm attribute or case reads a term of " ++ spellingText t ++ ", which is no sum type; apply it to a sum"
formatRefusalKind (ArmNotDeclared s a) = "the sum " ++ qual s ++ " declares no arm " ++ shown a
formatRefusalKind (SumArmRepeated s a) = "the sum " ++ qual s ++ " declares the arm " ++ quoted a.text ++ " twice; drop the second"
formatRefusalKind (SumFieldNamedTag s a) =
  "the arm " ++ quoted a.text ++ " of the sum " ++ qual s ++ " has a field named `tag`, the name its value's arm is read by; rename the field"
formatRefusalKind (OverlapNotRange r a) =
  "the overlap term " ++ quoted a ++ " of " ++ qual r ++ " reads an attribute that is no range; only a range's values overlap"
formatRefusalKind (RangeOverNonInterval r) =
  "a range of " ++ qual r ++ " holds every value between its bounds, but " ++ qual r ++ "'s predicate is no interval"
    ++ " of its value; state it as bounds on its value (<, <=, >, >=, = or between a literal), joined by and"
formatRefusalKind (ComputeAtTypes fn args) =
  "no " ++ fn ++ " takes (" ++ joinWith ", " (map spellingText args) ++ "); give its arguments the types its signature names"
formatRefusalKind ShardCountNotLiteral = "a shard's count is an int4 literal; write the number of shards as one"
formatRefusalKind (ShardCountOutOfRange n) = "a shard's count is 1 to 2147483647, not " ++ show n
formatRefusalKind ShardNothingToShard = "a shard has nothing to shard by; give it at least one argument after its count"
formatRefusalKind (WatchFreshnessNotPositive w) =
  "the watch " ++ qual w ++ "'s freshnessMillis is not positive; a watch is re-read at most every positive count of milliseconds"
formatRefusalKind (VectorDimensionsOutOfRange d) = "vector(" ++ show d ++ ") is not a type: dimensions are 1 to 16000"
formatRefusalKind (KeyTooWide r a bytes limit _) =
  "a key entry of " ++ qual r ++ " can take " ++ show bytes ++ " bytes, past the btree limit of " ++ show limit
    ++ " because of " ++ quoted a ++ "; bound its bytes, or key by an explicit SHA-256 digest of it"
formatRefusalKind (UnboundedKeyText r a) =
  "the key of " ++ qual r ++ " holds the text " ++ quoted a ++ ", which has no byte bound; give it one, or key by an explicit SHA-256 digest of it"
formatRefusalKind (KeyRepeatsAttribute r a) = "the key of " ++ qual r ++ " names " ++ quoted a ++ " twice; drop the second"
formatRefusalKind (DerivedKeyNotImplied r k cs) =
  "the key (" ++ quotedNames (neMap (.text) k) ++ ") of " ++ qual r ++ " is no key its body proves; key it by "
    ++ joinWith " or " (map (\c => "(" ++ quotedNames (neMap (.text) c) ++ ")") (neToList cs))
formatRefusalKind (KeyTooManyAttributes r n limit _) =
  "the key of " ++ qual r ++ " has " ++ show n ++ " attributes; an index holds at most " ++ show limit ++ ", so key by fewer"
formatRefusalKind (UndigestedText r a) =
  "a read binds the text " ++ quoted a ++ " of " ++ qual r ++ " by equality, but it has no byte bound, " ++ qual r
    ++ " declares no digest of it and the read binds no key; declare a SHA-256 digest field beside it and read by it"
formatRefusalKind (InclusionDependencyUnindexed from to) =
  "the inclusion dependency from " ++ qual from ++ " to " ++ qual to ++ " names attributes no key of " ++ qual to ++ " covers; declare that key"
formatRefusalKind (InclusionDependencyTypes from to a) =
  "the inclusion dependency from " ++ qual from ++ " to " ++ qual to ++ " pairs " ++ quoted a ++ " with an attribute of another type; give both one type"
formatRefusalKind (ConstraintCheckNotIncremental c program) =
  decl program ++ " cannot check " ++ qual c ++ " incrementally: its violation query has no delta in this program; restate the constraint"
formatRefusalKind (PositionRefused r a PositionOutsideKey) =
  "the position " ++ quoted a ++ " of " ++ qual r ++ " is not in its primary key; a position is its primary key's last attribute"
formatRefusalKind (PositionRefused r a PositionNotLast) =
  "the position " ++ quoted a ++ " of " ++ qual r ++ " is not its primary key's last attribute"
formatRefusalKind (PositionRefused r a PositionGroupless) =
  "the position " ++ quoted a ++ " of " ++ qual r ++ " has no group: no attribute stands before it in its primary key"
formatRefusalKind (PositionRefused r a PositionNotNatural) = "the position " ++ quoted a ++ " of " ++ qual r ++ " is not a natural"
formatRefusalKind (PositionRefused r a PositionByItself) =
  "the position " ++ quoted a ++ " of " ++ qual r ++ " is ordered by itself; order it by another attribute"
formatRefusalKind (PositionRefused r a (PositionByUnkeyed k)) =
  "the position " ++ quoted a ++ " of " ++ qual r ++ " is ordered by an attribute that, with its group, is no key; declare the key ("
    ++ joinWith ", " (map quoted (neToList k)) ++ ")"
formatRefusalKind (ComputedNotRowLocal r a reads) =
  "the computed attribute " ++ quoted a ++ " of " ++ qual r ++ " reads " ++ foreignRead reads
    ++ ", which its row's stored attributes do not hold; a computed attribute is an immutable term over its own row's other attributes"
formatRefusalKind (TupleNotRowLocal c reads) =
  "the tuple constraint " ++ qual c ++ " reads " ++ foreignRead reads
    ++ ", which its row does not hold; a tuple constraint is an immutable predicate over its own row's attributes"
formatRefusalKind (KeyOutsideLockGroup r g) =
  "the key of " ++ qual r ++ " does not lead with the key of its lock group " ++ quoted g ++ "; lead the key with the lock group's key"
formatRefusalKind (MutableUnderWriteOnceGroup r g) =
  qual r ++ " is mutable under the write-once lock group " ++ qual g ++ ", whose first insert of a key is its only one; declare it insert-only"
formatRefusalKind (ErasureRefused (IdentityNotOneKeyColumn g i)) =
  "the erasable lock group " ++ qual g ++ " names " ++ qual i ++ " its identity, which types no column of its key or more than one; type exactly one key column by it"
formatRefusalKind (ErasureRefused (IdentityClaimedTwice i a b)) =
  "the erasable lock groups " ++ qual a ++ " and " ++ qual b ++ " both name " ++ qual i ++ " their identity; declare a refinement for each"
formatRefusalKind (ErasureRefused (ErasableWriteOnce g)) =
  "the erasable lock group " ++ qual g ++ " is written once: an erase frees its key, so its first insert cannot be its only one; make it any"
formatRefusalKind (ErasureRefused (GroupKeyHoldsIdentity g o)) =
  "the key of the lock group " ++ qual g ++ " holds the identity of the erasable lock group " ++ qual o ++ "; key it without that identity"
formatRefusalKind (ErasureRefused (HeldOutsideGroup r g)) =
  "this attribute of " ++ qual r ++ " holds the identity of the erasable lock group " ++ qual g ++ ", which " ++ qual r
    ++ " does not belong to; write it under " ++ qual g ++ ", its key led by the group's key with the identity in that lead"
formatRefusalKind (ErasureRefused (HeldByTwoGroups r a b)) =
  qual r ++ " holds the identities of the erasable lock groups " ++ qual a ++ " and " ++ qual b ++ "; split it so each relation belongs to one"
formatRefusalKind (ErasureRefused (InclusionIntoGroup c g)) =
  "the inclusion " ++ qual c ++ " reaches a relation of the erasable lock group " ++ qual g
    ++ " from outside it or off its key; include a relation of the group, equating the group's key"
formatRefusalKind (ErasureRefused (IdentityWidened g)) =
  "a term widens the identity of the erasable lock group " ++ qual g ++ " to its base type; compare it as itself"
formatRefusalKind (TwoMembersOneKey r) = "two members of this write write " ++ qual r ++ " by its key; make them one"
formatRefusalKind (NotRobust ws) =
  "these writes are not robust against READ COMMITTED (a dangerous cycle in their summary graph): " ++ joinWith ", " (map qual (neToList ws))
    ++ "; put their relations in one lock group"
formatRefusalKind (AccessRefused role program reason) = decl program ++ " of " ++ decl role ++ " " ++ accessText reason
formatRefusalKind (ClaimNotDeclared c claim) = "the claims " ++ quoted c ++ " hold no claim " ++ quoted claim ++ "; declare it in " ++ quoted c
formatRefusalKind (ClaimsNotHeld holder c) =
  decl holder ++ " reads the claims " ++ qual c ++ ", which it does not hold; name them in its principal's claims, or read claims it holds"
formatRefusalKind (EndpointProgramOutsidePrincipal e pr p) =
  decl e ++ " calls " ++ decl p ++ ", which its principal " ++ decl pr ++ " does not name; name it in the principal's reads or updates, or call another"
formatRefusalKind (EndpointPrincipalNotInLogin e pr l) =
  decl e ++ " answers for " ++ decl pr ++ ", which its login role " ++ decl l ++ " does not hold; grant the principal to the login, or use one it holds"
formatRefusalKind (RoutePath e p (PathParamUnknown n)) =
  decl e ++ "'s path names " ++ shown n.text ++ ", which is no parameter of " ++ decl p ++ "; name one of its parameters, or a literal segment"
formatRefusalKind (RoutePath e p (PathParamNotScalar n)) =
  decl e ++ "'s path binds " ++ shown n.text ++ ", a relation parameter of " ++ decl p ++ ", which only a body carries; bind it by a POST's body"
formatRefusalKind (RoutePath e p (PathParamTwice n)) =
  decl e ++ "'s path binds " ++ shown n.text ++ " of " ++ decl p ++ " twice; bind each parameter once"
formatRefusalKind (RoutePath e p (GetParamUnbound n)) =
  decl e ++ "'s GET leaves " ++ shown n.text ++ " of " ++ decl p ++ " unbound, and a GET has no body; bind it in the path, or use a POST"
formatRefusalKind (McpRefused e (ViewUnknown t v)) =
  decl e ++ "'s tool " ++ shown t.text ++ " renders in " ++ shown v.text ++ ", which is no app resource of the endpoint; name one of its apps"
formatRefusalKind (McpRefused e (ConfirmFieldUnknown t f)) =
  decl e ++ "'s tool " ++ shown t.text ++ " asks " ++ shown f.text ++ ", which is no member of its input; ask a member of its program's input"
formatRefusalKind (McpRefused e (ConfirmOfRead t)) =
  decl e ++ "'s tool " ++ shown t.text ++ " asks a confirmation of a read; confirm only a tool whose program writes"
formatRefusalKind (McpRefused e (ResourceTwice r)) =
  decl e ++ " holds two resources named " ++ shown r.text ++ "; name each resource once"
formatRefusalKind (McpRefused e (MessageEmpty t)) =
  decl e ++ "'s tool " ++ shown t.text ++ " asks a confirmation of no message; state what the person confirms"
formatRefusalKind (McpRefused e (ResourceUnnamed r)) =
  decl e ++ "'s resource " ++ shown r.text ++ " is no name of the naming rule; name it as a declaration is named"
formatRefusalKind (SqlToolRefused e t SqlToolNamedTwice) =
  decl e ++ "'s SQL tool " ++ shown t.text ++ " has another tool's name; name each tool of an endpoint once"
formatRefusalKind (SqlToolRefused e t (SqlToolAuditUnshaped p)) =
  decl e ++ "'s SQL tool " ++ shown t.text ++ " is audited by " ++ decl p
    ++ ", which is no update program taking one relation of one text attribute (the call's statements); audit it by one that is"
formatRefusalKind (SqlToolRefused e t (SqlToolClaimBound p r)) =
  decl e ++ "'s SQL tool " ++ shown t.text ++ " runs under a login whose principal " ++ decl p ++ " reads " ++ qual r
    ++ " bound to its claims, which an agent's statement would choose itself; give the tool a login whose principals read whole relations"
formatRefusalKind (FlowRefused flow r) ="the flow " ++ quoted flow.text ++ ": " ++ flowText r
formatRefusalKind (DropNotAuthorized (MkTarget (RelTarget r))) =
  "the next snapshot loses " ++ qual r ++ "; name it with --drop to drop it"
formatRefusalKind (DropNotAuthorized (MkTarget (AttrTarget r a))) =
  "the next snapshot loses the attribute " ++ quoted a ++ " of " ++ qual r ++ "; name it with --drop to drop it"
formatRefusalKind (DropUnused t) = "--drop " ++ qual (anyTargetName t) ++ " names nothing this migration drops; drop the flag"
formatRefusalKind (FillUnused c) = "--fill " ++ qual (targetName c) ++ " names no attribute this migration adds; drop the flag"
formatRefusalKind (AuthorizationNameTwice m t) = qual (anyTargetName (memberTarget m t)) ++ " is given twice among the "
  ++ authKey (memberKey m) ++ "; give it once"
formatRefusalKind (AuthorizationConflict (RenamedAndDropped t)) =
  qual (anyTargetName t) ++ " is both renamed and dropped; give it one of them"
formatRefusalKind (AuthorizationConflict (DroppedWithAttributeRenamed r)) =
  qual (targetName r) ++ " is dropped while one of its attributes is renamed; give it one of them"
formatRefusalKind (AuthorizationConflict (RenamedAndFilled a)) =
  qual (targetName a) ++ " is both a rename's new name and filled; give it one of them"
formatRefusalKind (AuthorizationConflict (DroppedAndFilled a)) =
  qual (targetName a) ++ " is both dropped and filled; give it one of them"
formatRefusalKind (AuthorizationConflict (WithinDropped a)) =
  qual (targetName a) ++ " is an attribute of a relation this migration drops; name the relation alone"
formatRefusalKind (RenameToItself t) = "--rename renames " ++ qual (anyTargetName t) ++ " to itself; drop it"
formatRefusalKind (AuthorizationMalformed (NotShape s)) =
  "this authorization is malformed: an object with exactly the members " ++ joinWith ", " (map authKey (shapeKeys s))
formatRefusalKind (AuthorizationMalformed (FieldNotString f)) =
  "this authorization is malformed: " ++ authKey (fieldKey f) ++ " is a string"
formatRefusalKind (AuthorizationMalformed DropNotString) = "this authorization is malformed: a drop is a string"
formatRefusalKind (AuthorizationMalformed (MemberNotArray m)) =
  "this authorization is malformed: " ++ authKey (memberKey m) ++ " is an array"
formatRefusalKind (AuthorizationMalformed (NotQualified t)) =
  "this authorization is malformed: " ++ shown t ++ " is not <schema>.<table>[.<column>]"
formatRefusalKind (AuthorizationMalformed (NotIdentifiers t)) =
  "this authorization is malformed: " ++ shown t ++ " is not <schema>.<table>[.<column>] of identifiers"
formatRefusalKind (AuthorizationMalformed (FillOfRelation r)) =
  "this authorization is malformed: a fill names a column, not the relation " ++ qual (targetName r)
formatRefusalKind (AuthorizationMalformed (FillHoldsNul c)) =
  "this authorization is malformed: the fill of " ++ qual (targetName c) ++ " holds NUL, which no text column stores"
formatRefusalKind (SnapshotUnreadable e) =
  "the committed snapshot does not read here: expected " ++ e ++ "; restore it from the migration that wrote it"
formatRefusalKind (FillNotScalar c) = "--fill " ++ qual (targetName c) ++ " gives an object or an array; a fill is one string, integer or boolean"
formatRefusalKind (CrossRefused CrossSourceUndeclared) = "the v1 snapshot states a format no declared crossing source reads (T1, grizzle 2248ec04; C4, grizzle 644629db): migrate the installation to one of them at v1 first"
formatRefusalKind (CrossRefused (CrossRenameUnheld l)) = "the crossing's rename names the layer " ++ quoted l.text ++ ", which the v1 source or the Next installation does not hold"
formatRefusalKind (CrossRefused (CrossSourceTwice r)) = "two v1 relations land on " ++ qual r ++ ": rename one of their layers apart"
formatRefusalKind (CrossRefused (CrossColumnsDiffer r v n)) = "v1's " ++ qual r ++ " stores other columns than Next's attributes (only in v1: " ++ (case v of { [] => "none"; _ => joinWith ", " (map (quoted . (.text)) v) }) ++ "; only in Next: " ++ (case n of { [] => "none"; _ => joinWith ", " (map (quoted . (.text)) n) }) ++ "): migrate the relation to the same attributes, at v1 or in the Next schema, first"
formatRefusalKind (CrossRefused (CrossTypeDiffers r a v n)) = "the attribute " ++ quoted a.text ++ " of " ++ qual r ++ " is stored as " ++ quoted v.text ++ " in v1 and " ++ quoted n.text ++ " in Next: migrate it to one type first"
formatRefusalKind (CrossRefused (CrossHandleUnheld e h)) = "v1's enumeration " ++ quoted e.text ++ " holds " ++ quoted h.text ++ ", for which the Next codebook holds no live code: declare it in Next, or migrate its rows away at v1, first"
formatRefusalKind (CrossRefused (CrossNotCarried r (ClockFilled a))) = qual r ++ " is not carried: its attribute " ++ quoted a.text ++ " is filled by the database clock, which would restamp every carried row"
formatRefusalKind (CrossRefused (CrossNotCarried r StoredDerived)) = qual r ++ " is not carried: it is a stored derived relation, which the crossing does not fill yet"
formatRefusalKind (CrossRefused (CrossNotCarried r ReferenceCycle)) = qual r ++ " is not carried: its foreign keys form a cycle among the carried relations, and none is deferrable"
formatRefusalKind (CrossRefused (CrossLoginUnheld l)) = "the crossing names " ++ quoted l.text ++ " as a login that replaces a v1 login, and the installation's contract holds no login of that name"
formatRefusalKind (RenameAcrossClasses from to _) =
  "--rename " ++ qual (targetName from) ++ "=" ++ qual (targetName to) ++ " renames across classes (a relation and an attribute); rename within one class"
formatRefusalKind (SchemaModuleShared m a b) =
  "the schema module " ++ m.text ++ " exports declarations of both installations " ++ a ++ " and " ++ b
    ++ "; its generated module is one installation's: give each installation its own schema module"
formatRefusalKind (RenameAcrossRelations r a s b _) =
  "--rename " ++ qual (targetName (AttrTarget r a)) ++ "=" ++ qual (targetName (AttrTarget s b))
    ++ " renames an attribute into another relation; rename it within its relation"

||| A refusal's message.
public export
formatRefusal : Refusal -> String
formatRefusal r = formatRefusalKind (kind r)
