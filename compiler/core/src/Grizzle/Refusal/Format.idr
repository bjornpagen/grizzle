||| The one message text of every refusal and internal compiler error, shared by the engine and the Idris API. A
||| message names the declaration, the attribute and the fix; the code and the location are the caller's to print.
module Grizzle.Refusal.Format

import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal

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
quotedList : List String -> String
quotedList xs = joinWith ", " (map quoted xs)

public export
quotedNames : NonEmpty String -> String
quotedNames ne = quotedList (neToList ne)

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
resourceText : ResourceKind -> String
resourceText IdentifierBytes = "bytes of an identifier"
resourceText TableColumns = "columns of a table"
resourceText ResultColumns = "columns of a result row"
resourceText FunctionArguments = "arguments of a function"
resourceText StatementParameters = "parameters of a statement"
resourceText IndexEntryBytes = "bytes of an index entry"
resourceText RegexCompileSpace = "states of a compiled pattern"
resourceText LocksPerTransaction = "locks in one transaction"
resourceText WireBytes = "bytes on the wire"
resourceText HeldBytes = "bytes held in memory"
resourceText ArrayElements = "elements of an array"

public export
preconditionText : PartialPrecondition -> String
preconditionText NonZero = "the operand is not zero"
preconditionText NonNegative = "the operand is at least zero"
preconditionText Positive = "the operand is above zero"
preconditionText Finite = "the operand is finite"
preconditionText (Within lo hi) = "the operand is within " ++ lo ++ " and " ++ hi
preconditionText (LexicalForm t) = "the text is of the lexical form of " ++ scalarTyKey t

public export
aggregateKindText : AggregateKind -> String
aggregateKindText AggregateCount = "count"
aggregateKindText AggregateSum = "sum"
aggregateKindText AggregateMean = "mean"
aggregateKindText AggregateMin = "min"
aggregateKindText AggregateMax = "max"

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
patternReasonText FlagOutsideGrammar = "the flag is outside grizzle's pattern grammar: `i` would need case-insensitive matching on both sides, `m` makes ^ and $ line anchors, `v` changes the class syntax"
patternReasonText UnicodeFlagMissing = "a pattern needs the flag u"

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
accessText (CascadeOutside p c conds) = "cascades from " ++ qual p ++ " into rows of " ++ qual c ++ " the role may not write: they lack " ++ conditions conds ++ widen
accessText (ExistenceChannel con r) =
  "would learn whether hidden rows of " ++ qual r ++ " exist when " ++ decl con
    ++ " refuses it; key the relation by a claim-bound attribute, by an explicit SHA-256 digest over a claim, or declare the disclosure"
accessText (ConflictSelectUnsafe con SelectDisclosed) = "reads the conflicting row of " ++ decl con ++ ", which the role may not see; declare the disclosure, or key by a claim-bound attribute"
accessText (ConflictSelectUnsafe con SelectOutsideLockGroup) = "reads the conflicting row of " ++ decl con ++ " outside its lock group; put the relations in one lock group"
accessText (AppToolWrites tool) =
  "writes, and " ++ decl tool ++ " lets its apps call it, but its apps may call only reads; declare apps `readsAndWrites`, or drop the tool from the apps"
accessText (UndeclaredRelease r) = "reads " ++ qual r ++ ", whose rows the role's views of its inputs do not determine; declare the release"
accessText (UnguardedRelease r) = "could probe hidden rows through the release of " ++ qual r ++ ", whose inputs it writes; make the release interactive, or drop the role's writes of its inputs"

public export
flowText : FlowRefusal -> String
flowText (BadName what name) = what ++ " " ++ quoted name ++ " is not a name den lowers (letters and digits, at most 63 bytes)"
flowText (Twice what name) = what ++ " " ++ quoted name ++ " is declared twice"
flowText NoRoot = "no root starts it: a graph begins only at a root"
flowText (UnknownKind site kind) = site ++ " names " ++ quoted kind ++ ", which the flow does not declare"
flowText (SpawnsRoot site root) = site ++ " spawns the root " ++ quoted root ++ ": only a trigger starts a root"
flowText (StartsItself g) = "the group " ++ quoted g ++ " starts itself through its start"
flowText (DeadEdge e) = "the edge " ++ quoted e ++ " spawns nothing"
flowText (EdgeSpawnsOther e k) = "the edge " ++ quoted e ++ " spawns " ++ quoted k ++ ", not the kind it leads to"
flowText (Unowned k) = quoted k ++ " has no owning group: no start spawns it and no edge spawns it"
flowText (FinishReadsAlien g k) = "the finish of " ++ quoted g ++ " reads " ++ quoted k ++ ", which " ++ quoted g ++ " never holds"
flowText (UnknownUse k u) = quoted k ++ " uses " ++ quoted u ++ ", no resource or pause handle of the flow"
flowText (NoSeats p) = "the resource " ++ quoted p ++ " has no seat"
flowText (BadWindow r) = "the window of " ++ quoted r ++ " is empty, passes a day, or holds no census tick"
flowText (BadCron r f) = "the schedule of " ++ quoted r ++ " is out of range at " ++ f
flowText (ScheduleNotDerived r) = "the scheduled root " ++ quoted r ++ " derives its input from no schedule key (at, member)"
flowText (BadDue t) = "the due of " ++ quoted t ++ " is no timestamp field of its input, or passes den's longest delay"
flowText (BadProjection site what) = site ++ ": " ++ what
flowText (BadArm site f) = site ++ " spawns by the arms of " ++ quoted f ++ ", no such tagged output field or tag"
flowText (BadAwait t rel) = quoted t ++ " awaits " ++ quoted rel ++ " by a key no flat input field binds once"
flowText (StemsMeet a b) = "the flows " ++ quoted a ++ " and " ++ quoted b ++ " would name one relation alike"
flowText (BadPrecondition r g) = "the precondition of " ++ quoted r ++ " names " ++ quoted g ++ ", no other flow or a cycle"

public export
positionRuleText : PositionRule -> String
positionRuleText PositionOutsideKey = "is not in its primary key; a position is its primary key's last attribute"
positionRuleText PositionNotLast = "is not its primary key's last attribute"
positionRuleText PositionGroupless = "has no group: no attribute stands before it in its primary key"
positionRuleText PositionNotNatural = "is not a natural"
positionRuleText PositionByItself = "is ordered by itself; order it by another attribute"
positionRuleText (PositionByUnkeyed k) = "is ordered by an attribute that, with its group, is no key; declare the key (" ++ joinWith ", " (map quoted (neToList k)) ++ ")"

public export
rowForeign : RowForeign -> String
rowForeign ReadsParameter = "a parameter"
rowForeign ReadsClaim = "a claim"
rowForeign ReadsTransactionTime = "the transaction time"
rowForeign ReadsRuleTerm = "a rule's term"
rowForeign ReadsForeignContext = "a term of another context (a refinement's value or a flow's)"
rowForeign (CallsFunction f) = "the declared function " ++ quoted f
rowForeign (ReadsRelation r) = "the rows of " ++ quoted r
rowForeign (CallsStable f) = "the stable function " ++ quoted f
rowForeign (ReadsComputed a) = "the computed attribute " ++ quoted a
rowForeign (ReadsRowAttribute a) = "the attribute " ++ quoted a ++ " of a row"

||| A refusal's message, without its location: what Idris's macros report at their call.
public export
formatRefusalKind : RefusalKind -> String
formatRefusalKind (NotImplemented construct) = "this engine does not implement " ++ construct ++ " yet"
formatRefusalKind (NothingGiven what) = "nothing is given for " ++ what ++ "; it needs at least one"
formatRefusalKind (InvalidLiteral what (IntegerOutsideSafeRange v)) =
  "the " ++ what ++ " " ++ show v ++ " is outside the safe integer range -(2^53 - 1) to 2^53 - 1; write it as an exact value"
formatRefusalKind (InvalidLiteral what (NotADecimal t)) =
  "the " ++ what ++ " " ++ show t ++ " is no decimal: write an optional minus, digits, and an optional point and digits"
formatRefusalKind (InclusionDependencyArity from to) =
  "the sides of this inclusion dependency name " ++ show from ++ " and " ++ show to ++ " attributes; they need one arity"
formatRefusalKind (UnknownDeclaration k n near) = "no " ++ declKindWord k ++ " is named " ++ quoted n ++ nearest near
formatRefusalKind (IdentifierCollision ident a b) =
  decl a ++ " and " ++ decl b ++ " both convert to the PostgreSQL identifier " ++ quoted ident ++ "; rename one"
formatRefusalKind (ResourceBound kind subject actual limit _) =
  subject ++ " takes " ++ show actual ++ " " ++ resourceText kind ++ ", past the bound of " ++ show limit ++ "; split it or shrink it"
formatRefusalKind (PartialOperation op pre) =
  quoted op ++ " is defined only where " ++ preconditionText pre ++ ", which nothing here proves; guard the operand, or give it a type that holds it"
formatRefusalKind (UnstatedKey r order) =
  "the order " ++ (if null order then "(none)" else "(" ++ quotedList order ++ ")") ++ " over " ++ qual r
    ++ " names no key of it, so rows it ties come back in no stated order; end the order with a key's attributes"
formatRefusalKind (MissingDiscriminant DiscriminantUnbound) =
  "the union's arms have different headings and no attribute is bound to a literal in every head; bind one, a literal per arm"
formatRefusalKind (MissingDiscriminant (DiscriminantAlike as)) =
  "the union's arms have different headings and their literal attributes (" ++ quotedNames as ++ ") take one literal in two arms; give each arm its own"
formatRefusalKind (AggregateOverProjection agg src key) =
  "a " ++ aggregateKindText agg ++ " reads each fact it matches once, by its key, and this match of " ++ qual src
    ++ " binds none of its keys: bind (" ++ quotedNames key ++ ") in the match, or aggregate a query of the distinct values"
formatRefusalKind (NameTooLong n) =
  quoted n ++ " is " ++ show (utf8Length n) ++ " bytes; PostgreSQL keeps at most 63 bytes of a name, so shorten it"
formatRefusalKind (ReservedName n GeneratedProgram) = quoted n ++ " is the name of a program generated from a policy; rename the declaration"
formatRefusalKind (ReservedName n SystemColumn) = quoted n ++ " is a PostgreSQL system column's name, which no attribute may take; rename the attribute"
formatRefusalKind (DeclaredTwice k n first) =
  declKindWord k ++ " " ++ qual n ++ " is declared twice: first in schema layer " ++ quoted (schemaText first) ++ "; rename one"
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
formatRefusalKind (PublishedKeyUnused r p rel) =
  "the installation " ++ quoted r ++ " binds attributes of " ++ qual rel ++ " published by " ++ quoted p
    ++ " that are no key of the publication; bind a key it publishes"
formatRefusalKind (NotAUserName n f) =
  quoted n ++ " is not a name: " ++ fault f
    ++ "; a name is ASCII letters and digits, a letter first, in runs joined by single underscores, at most 63 bytes"
  where
    fault : NameFault -> String
    fault NameEmpty = "it is empty"
    fault (NameNotLetterFirst c) = "it starts with " ++ quoted (pack [c])
    fault (NameBadChar c) = "it holds " ++ quoted (pack [c])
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
formatRefusalKind (AttributeNotUpdatable r a) =
  "the attribute " ++ quoted a ++ " of " ++ qual r ++ " cannot be updated: it is part of the key or not the caller's; drop it from the update"
formatRefusalKind (RelationNotMutable r) =
  qual r ++ " is not mutable, so its rows cannot be updated or deleted; declare it mutable, or write new rows"
formatRefusalKind (TypeMismatch expected found) =
  "expected a value of type " ++ quoted (scalarTyKey expected) ++ ", found " ++ quoted (scalarTyKey found)
formatRefusalKind (LiteralOutsideRefinement r lit) = "the literal " ++ shown lit ++ " is not a value of " ++ qual r
formatRefusalKind (LiteralNotNfc lit) =
  "the literal " ++ shown lit ++ " is not in Unicode Normalization Form C; write it normalized (grizzle never normalizes)"
formatRefusalKind (PatternRefused pat (MkPatternFault off construct reason)) =
  shown construct ++ " at code point " ++ show off ++ " of the pattern " ++ shown pat ++ ": " ++ patternReasonText reason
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
formatRefusalKind (PatternTooCostly pat (PastStackFloor d l)) =
  "the pattern " ++ shown pat ++ " compiles along a path of " ++ show d ++ " repeated items, past the " ++ show l
    ++ " a write compiles at PostgreSQL's smallest stack setting; lower its counts"
formatRefusalKind (PatternTooCostly pat (PastCompileBudget ns b)) =
  "the pattern " ++ shown pat ++ " costs a write " ++ show ns ++ " nanoseconds to compile, past the " ++ show b
    ++ " nanoseconds one pattern may take; lower its repeat counts"
formatRefusalKind (RefinementNotValueLocal r reads) =
  "the refinement type " ++ qual r ++ "'s predicate reads " ++ rowForeign reads
    ++ ", which its value is not; a refinement's predicate is an immutable predicate over its checked value alone"
formatRefusalKind (OverlapNotRange r a) =
  "the overlap term " ++ quoted a ++ " of " ++ qual r ++ " reads an attribute that is no range; only a range's values overlap"
formatRefusalKind (RangeOverNonInterval r) =
  "a range of " ++ qual r ++ " holds every value between its bounds, but " ++ qual r ++ "'s predicate is no interval"
    ++ " of its value; state it as bounds on its value (<, <=, >, >=, = or between a literal), joined by and"
formatRefusalKind (ComputeAtTypes fn args) =
  "no " ++ fn ++ " takes (" ++ joinWith ", " args ++ "); give its arguments the types its signature names"
formatRefusalKind ShardCountNotLiteral = "a shard's count is an int4 literal; write the number of shards as one"
formatRefusalKind (ShardCountOutOfRange n) = "a shard's count is 1 to 2147483647, not " ++ show n
formatRefusalKind ShardNothingToShard = "a shard has nothing to shard by; give it at least one argument after its count"
formatRefusalKind (WatchFreshnessNotPositive w) =
  "the watch " ++ qual w ++ "'s freshnessMillis is not positive; a watch is re-read at most every positive count of milliseconds"
formatRefusalKind (UnavailableUnderInstaller what installer) =
  what ++ " is unavailable on an installation installed by " ++ installer ++ ", which cannot make it take effect"
formatRefusalKind (VectorDimensionsOutOfRange d) = "vector(" ++ show d ++ ") is not a type: dimensions are 1 to 16000"
formatRefusalKind (KeyTooWide r a bytes limit _) =
  "a key entry of " ++ qual r ++ " can take " ++ show bytes ++ " bytes, past the btree limit of " ++ show limit
    ++ " because of " ++ quoted a ++ "; bound its bytes, or key by an explicit SHA-256 digest of it"
formatRefusalKind (UnboundedKeyText r a) =
  "the key of " ++ qual r ++ " holds the text " ++ quoted a ++ ", which has no byte bound; give it one, or key by an explicit SHA-256 digest of it"
formatRefusalKind (KeyRepeatsAttribute r a) = "the key of " ++ qual r ++ " names " ++ quoted a ++ " twice; drop the second"
formatRefusalKind (KeyTooManyAttributes r n limit _) =
  "the key of " ++ qual r ++ " has " ++ show n ++ " attributes; an index holds at most " ++ show limit ++ ", so key by fewer"
formatRefusalKind (UndigestedText r a) =
  "a read binds the text " ++ quoted a ++ " of " ++ qual r ++ " by equality, but it has no byte bound, " ++ qual r
    ++ " declares no digest of it and the read binds no key; declare a SHA-256 digest field beside it and read by it"
formatRefusalKind (KeyOverFloat r a) =
  quoted a ++ " of " ++ qual r ++ " is a float, whose = holds -0 equal to 0, so it cannot be a key; key by a numeric or an integer"
formatRefusalKind (InclusionDependencyUnindexed from to) =
  "the inclusion dependency from " ++ qual from ++ " to " ++ qual to ++ " names attributes no key of " ++ qual to ++ " covers; declare that key"
formatRefusalKind (InclusionDependencyTypes from to a) =
  "the inclusion dependency from " ++ qual from ++ " to " ++ qual to ++ " pairs " ++ quoted a ++ " with an attribute of another type; give both one type"
formatRefusalKind (ConstraintCheckScans c program rels) =
  decl program ++ " would check " ++ qual c ++ " by reading " ++ joinWith ", " (map qual (neToList rels))
    ++ " at no attribute of its changed rows; give them an index from the changed rows, or store the relation the check reads"
formatRefusalKind (ConstraintCheckNotIncremental c program) =
  decl program ++ " cannot check " ++ qual c ++ " incrementally: its violation query has no delta in this program; restate the constraint"
formatRefusalKind (PositionRefused r a rule) =
  "the position " ++ quoted a ++ " of " ++ qual r ++ " " ++ positionRuleText rule
formatRefusalKind (ComputedNotRowLocal r a reads) =
  "the computed attribute " ++ quoted a ++ " of " ++ qual r ++ " reads " ++ rowForeign reads
    ++ ", which its row's stored attributes do not hold; a computed attribute is an immutable term over its own row's other attributes"
formatRefusalKind (TupleNotRowLocal c reads) =
  "the tuple constraint " ++ qual c ++ " reads " ++ rowForeign reads
    ++ ", which its row does not hold; a tuple constraint is an immutable predicate over its own row's attributes"
formatRefusalKind (KeyOutsideLockGroup r g) =
  "the key of " ++ qual r ++ " does not lead with the key of its lock group " ++ quoted g ++ "; lead the key with the lock group's key"
formatRefusalKind (NotStratified cyc) =
  "these relations depend on each other through negation, so no stratification exists: " ++ joinWith " -> " (map qual (neToList cyc))
    ++ "; break the cycle through the antijoin"
formatRefusalKind (NotExactlyOne q) =
  qual q ++ " is declared to yield exactly one row, which the engine cannot prove; declare it to yield many, or key the read"
formatRefusalKind (EmptyGroup q) =
  qual q ++ " aggregates a group the engine cannot prove non-empty"
formatRefusalKind (TwoMembersOneKey r) = "two members of this write write " ++ qual r ++ " by its key; make them one"
formatRefusalKind (NotRobust ws) =
  "these writes are not robust against READ COMMITTED (a dangerous cycle in their summary graph): " ++ joinWith ", " (map qual (neToList ws))
    ++ "; put their relations in one lock group"
formatRefusalKind (AccessRefused role program reason) = decl program ++ " of " ++ decl role ++ " " ++ accessText reason
formatRefusalKind (ClaimNotDeclared c claim) = "the claims " ++ quoted c ++ " hold no claim " ++ quoted claim ++ "; declare it in " ++ quoted c
formatRefusalKind (ClaimsNotHeld holder c) =
  decl holder ++ " reads the claims " ++ qual c ++ ", which it does not hold; name them in its principal's claims, or read claims it holds"
formatRefusalKind (EndpointPathTwice p) = "two endpoints are at the path " ++ quoted p ++ "; give each its own path"
formatRefusalKind (EndpointProgramOutsidePrincipal e pr p) =
  decl e ++ " calls " ++ decl p ++ ", which its principal " ++ decl pr ++ " does not name; name it in the principal's reads or updates, or call another"
formatRefusalKind (EndpointPrincipalNotInLogin e pr l) =
  decl e ++ " answers for " ++ decl pr ++ ", which its login role " ++ decl l ++ " does not hold; grant the principal to the login, or use one it holds"
formatRefusalKind (FlowRefused flow r) = "the flow " ++ quoted flow ++ ": " ++ flowText r
formatRefusalKind (DropNotAuthorized r WholeRelation) =
  "the next snapshot loses " ++ qual r ++ "; name it with --drop to drop it"
formatRefusalKind (DropNotAuthorized r (Attribute a)) =
  "the next snapshot loses the attribute " ++ quoted a ++ " of " ++ qual r ++ "; name it with --drop to drop it"
formatRefusalKind (RenameUnused from to) = "--rename " ++ from ++ "=" ++ to ++ " names no rename of this migration; drop the flag"
formatRefusalKind (DropUnused n) = "--drop " ++ n ++ " names nothing this migration drops; drop the flag"
formatRefusalKind (FillUnused c) = "--fill " ++ c ++ " names no attribute this migration adds; drop the flag"
formatRefusalKind (AttributeNeedsFill r a) =
  "the attribute " ++ quoted a ++ " added to " ++ qual r ++ " needs a value for the rows it holds: give it a constant, a computed value, or --fill"
formatRefusalKind (AuthorizationNameTwice m n) = quoted n ++ " is given twice among the " ++ m ++ "; give it once"
formatRefusalKind (AuthorizationConflict n) = quoted n ++ " is both renamed and dropped or filled; give it one of them"
formatRefusalKind (RenameToItself n) = "--rename renames " ++ quoted n ++ " to itself; drop it"
formatRefusalKind (AuthorizationMalformed d) = "this authorization is malformed: " ++ d
formatRefusalKind (SnapshotUnreadable e) =
  "the committed snapshot does not read here: expected " ++ e ++ "; restore it from the migration that wrote it"
formatRefusalKind (FillNotScalar c) = "--fill " ++ c ++ " gives an object or an array; a fill is one string, integer or boolean"
formatRefusalKind (RenameAcrossClasses from to) = "--rename " ++ from ++ "=" ++ to ++ " renames across classes (a relation and an attribute); rename within one class"
formatRefusalKind (ChangeNotOnline r a change) =
  "changing " ++ quoted a ++ " of " ++ qual r ++ " (" ++ change ++ ") rewrites the table under ACCESS EXCLUSIVE; add a new attribute and fill it instead"

||| A refusal's message.
public export
formatRefusal : Refusal -> String
formatRefusal r = formatRefusalKind (kind r)

||| An internal compiler error's message.
public export
formatIce : Ice -> String
formatIce (MkIce m) = "internal compiler error: " ++ m
