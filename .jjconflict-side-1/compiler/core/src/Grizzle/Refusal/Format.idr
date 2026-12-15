<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The one message text of every refusal and internal compiler error, shared by the engine and the Idris API. A
||| message names the declaration, the attribute and the fix; the code and the location are the caller's to print.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The one message of every refusal, shared by the engine and the Idris API: `refusalDoc` builds it as a typed
||| document (Grizzle.Doc), which is rendered to text once, where the message leaves the engine. A message names the
||| declaration, the attribute and the fix; the code and the location are the caller's to print. Each fault sum has its
||| own builder, and how a piece prints is its token's: a name quoted, an author's rejected text shown.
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
module Grizzle.Refusal.Format

import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.UserName
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.PgAxiom
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Spec
import Grizzle.Encoding.Sha256
import public Grizzle.Doc
import Grizzle.Doc.Prose

%default total

||| A name as the boundary holds it, quoted.
public export
quoted : String -> Doc
quoted = Quote . QName

||| A declaration's qualified name, quoted.
public export
qual : QualName -> Doc
qual = Quote . QQual


||| A name a flow declares, quoted.
public export
named : Name -> Doc
named n = quoted n.text

||| A name that resolved to nothing: the author's text, shown.
public export
unresolved : Name -> Doc
unresolved n = Shown n.text

public export
quotedNames : NonEmpty String -> Doc
quotedNames ne = joinDocs ", " (map quoted (neToList ne))

-- The value a scope rule compares by, as its message names it.
scopeValueDoc : ScopeValue -> Doc
scopeValueDoc (ScopeClaim c a) = quoted (c.text ++ "." ++ a.text)
scopeValueDoc (ScopeSource s) = quoted s.text
scopeValueDoc (ScopeTarget t) = quoted t.text

-- A wire met where one scalar stands, as its message names it.
nonScalarDoc : NonScalarWire -> Doc
nonScalarDoc WireComposite = "composite"
nonScalarDoc WireArray = "array"
nonScalarDoc WireSum = "sum"
nonScalarDoc WireEnumeration = "enumeration"
nonScalarDoc WireNestedSum = "nested sum"

public export
nearest : Nearest -> Doc
nearest (NearestName n) = "; did you mean " <+> quoted n <+> "?"
nearest NoNearest = Blank

public export
writeWord : WriteOp -> Doc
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
writeWord WriteInsert = "insert"
writeWord WriteUpdate = "update"
writeWord WriteDelete = "delete"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
rowForeign : RowForeign -> String
rowForeign ReadsParameter = "a parameter"
rowForeign ReadsClaim = "a claim"
rowForeign ReadsTransactionTime = "the transaction time"
rowForeign ReadsRuleTerm = "a rule's term"
rowForeign ReadsForeignContext = "a term of another context (a refinement's value or a flow's)"
rowForeign (CallsFunction f) = "the declared function " ++ quoted f
rowForeign (ReadsRelation r) = "the rows of " ++ quoted r
rowForeign (CallsStable f) = "the stable function " ++ quoted f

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
formatRefusalKind (ReservedName n EngineIdentifier) = quoted n ++ " is spelt like a name the engine makes; rename the declaration"
formatRefusalKind (ReservedName n GeneratedProgram) = quoted n ++ " is the name of a program generated from a policy; rename the declaration"
formatRefusalKind (ReservedName n SystemColumn) = quoted n ++ " is a PostgreSQL system column's name, which no attribute may take; rename the attribute"
formatRefusalKind (DeclaredTwice k n first) =
  declKindWord k ++ " " ++ qual n ++ " is declared twice: first in schema layer " ++ quoted (schemaText first) ++ "; rename one"
formatRefusalKind (UnknownBaseLayer b) = "extends schema layer " ++ quoted b ++ ", which the description does not hold; declare it, or drop it from the bases"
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A policy's conditions, as the access check prints them.
public export
conditions : NonEmpty String -> Doc
conditions (MkNonEmpty c []) = "the condition " <+> EngineText c
conditions ne = "the conditions " <+> joinDocs " and " (map EngineText (neToList ne))

public export
widen : Doc
widen = "; widen a policy of the role, or narrow the program"

||| Where a partial operation is defined.
public export
preconditionDoc : PartialPrecondition -> Doc
preconditionDoc NonZero = "the operand is not zero"
preconditionDoc NonNegative = "the operand is at least zero"
preconditionDoc Positive = "the operand is above zero"
preconditionDoc Finite = "the operand is finite"
preconditionDoc (Within lo hi) = "the operand is within " <+> EngineText lo <+> " and " <+> EngineText hi
preconditionDoc (LexicalForm t) = "the text is of the lexical form of " <+> Spelled t

||| Why a name is not a name.
public export
nameFaultDoc : NameFault -> Doc
nameFaultDoc NameEmpty = "it is empty"
nameFaultDoc (NameNotLetterFirst c) = "it starts with " <+> Shown (pack [c])
nameFaultDoc (NameBadChar c) = "it holds " <+> Shown (pack [c])
nameFaultDoc NameUnderscoreMisplaced = "an underscore ends it or follows another"
nameFaultDoc (NameTooManyBytes b) = "it is " <+> numNat b <+> " bytes"

||| What a resource bound counts.
public export
resourceDoc : ResourceKind -> Doc
resourceDoc StatementParameters = "parameters of a statement"
resourceDoc FunctionArguments = "arguments of a function"
resourceDoc ResultColumns = "columns of a result row"

||| Why a position is refused, after `the position <a> of <r>`.
public export
positionRuleDoc : PositionRule -> Doc
positionRuleDoc PositionOutsideKey = "is not in its primary key; a position is its primary key's last attribute"
positionRuleDoc PositionNotLast = "is not its primary key's last attribute"
positionRuleDoc PositionGroupless = "has no group: no attribute stands before it in its primary key"
positionRuleDoc PositionNotNatural = "is not a natural"
positionRuleDoc PositionByItself = "is ordered by itself; order it by another attribute"
positionRuleDoc (PositionByUnkeyed k) =
  "is ordered by an attribute that, with its group, is no key; declare the key (" <+> quotedNames k <+> ")"

||| What a pattern construct's refusal says.
public export
patternReasonDoc : PatternReason -> Doc
patternReasonDoc UnmatchedClose = "unmatched ')'"
patternReasonDoc UnterminatedGroup = "unterminated group"
patternReasonDoc UnterminatedClass = "unterminated character class"
patternReasonDoc NothingToRepeat = "nothing to repeat"
patternReasonDoc IncompleteQuantifier = "incomplete quantifier; write a literal { as \\{"
patternReasonDoc LoneBracket = "a lone ] or } is a syntax error under flag u; write \\] or \\}"
patternReasonDoc QuantifierOutOfOrder = "numbers out of order in the quantifier"
patternReasonDoc TrailingBackslash = "\\ at end of pattern"
patternReasonDoc InvalidEscape = "invalid escape under flag u (only syntax characters and / are escaped as themselves, and - inside a class)"
patternReasonDoc InvalidUnicodeEscape = "invalid Unicode escape"
patternReasonDoc InvalidHexEscape = "invalid hexadecimal escape (\\x takes exactly two hex digits)"
patternReasonDoc InvalidControlEscape = "invalid control escape (\\c takes an ASCII letter)"
patternReasonDoc InvalidGroup = "invalid group"
patternReasonDoc ClassRangeOutOfOrder = "range out of order in character class"
patternReasonDoc ClassRangeOfSet = "a class escape cannot bound a range"
patternReasonDoc Lookahead = "lookahead assertions are outside grizzle's pattern grammar"
patternReasonDoc Lookbehind = "lookbehind assertions are outside grizzle's pattern grammar"
patternReasonDoc NamedGroup = "named groups are outside grizzle's pattern grammar; write (...) or (?:...)"
patternReasonDoc InlineModifiers = "inline modifiers are outside grizzle's pattern grammar"
patternReasonDoc LazyQuantifier = "lazy quantifiers are outside grizzle's pattern grammar; a match test means the same with the greedy one"
patternReasonDoc Backreference = "backreferences are outside grizzle's pattern grammar (no regular language)"
patternReasonDoc NamedBackreference = "named backreferences are outside grizzle's pattern grammar"
patternReasonDoc PropertyEscape = "Unicode property escapes are outside grizzle's pattern grammar; write the class's ranges"
patternReasonDoc WhitespaceClass = "\\s and \\S are outside grizzle's pattern grammar; write the class, e.g. [ \\t\\n]"
patternReasonDoc WordBoundary = "word-boundary assertions are outside grizzle's pattern grammar"
patternReasonDoc NulCharacter = "NUL is no admitted text, so a pattern may not spell it"
patternReasonDoc LoneSurrogate = "a lone surrogate is no admitted text, so a pattern may not spell it"

public export
accessDoc : AccessReason -> Doc
accessDoc (ReadOutsideView r (MissingAttributes cols) branch) =
  "reads " <+> qual r <+> " outside every view: the nearest policy branch (" <+> numNat branch <+> ") does not show " <+> quotedNames cols <+> widen
accessDoc (ReadOutsideView r (MissingConditions conds) branch) =
  "reads " <+> qual r <+> " outside every view: for the nearest policy branch (" <+> numNat branch <+> ") the read lacks " <+> conditions conds <+> widen
accessDoc (ReadOutsideView r (MissingAttributesAndConditions cols conds) branch) =
  "reads " <+> qual r <+> " outside every view: the nearest policy branch (" <+> numNat branch <+> ") does not show " <+> quotedNames cols
    <+> ", and the read lacks " <+> conditions conds <+> widen
accessDoc (NoReadPolicy r) = "reads " <+> qual r <+> ", which no policy of the role lets it read; declare one"
accessDoc (NoWritePolicy r op) = writeWord op <+> "s " <+> qual r <+> ", which no policy of the role lets it " <+> writeWord op <+> "; declare one"
accessDoc (ImageOutside r InsertedRow conds) = "inserts rows into " <+> qual r <+> " the policy does not admit: they lack " <+> conditions conds <+> widen
accessDoc (ImageOutside r DeletedRow conds) = "deletes rows of " <+> qual r <+> " the policy does not let it see: they lack " <+> conditions conds <+> widen
accessDoc (ImageOutside r (UpdatedRow OldImage) conds) = "updates rows of " <+> qual r <+> " the policy does not let it see before the change: they lack " <+> conditions conds <+> widen
accessDoc (ImageOutside r (UpdatedRow NewImage) conds) = "updates rows of " <+> qual r <+> " into a state the policy does not admit: it lacks " <+> conditions conds <+> widen
accessDoc (AttributesOutside r InsertAttributes cols) = "inserts the attributes " <+> quotedNames cols <+> " of " <+> qual r <+> ", which the policy does not cover" <+> widen
accessDoc (AttributesOutside r UpdateAttributes cols) = "updates the attributes " <+> quotedNames cols <+> " of " <+> qual r <+> ", which the policy does not cover" <+> widen
accessDoc (ExistenceChannel con r) =
  "would learn whether hidden rows of " <+> qual r <+> " exist when " <+> declDoc con
    <+> " refuses it; key the relation by a claim-bound attribute, by an explicit SHA-256 digest over a claim, or declare the disclosure"
accessDoc (ConflictSelectUnsafe con SelectDisclosed) = "reads the conflicting row of " <+> declDoc con <+> ", which the role may not see; declare the disclosure, or key by a claim-bound attribute"
accessDoc (ConflictSelectUnsafe con SelectOutsideLockGroup) = "reads the conflicting row of " <+> declDoc con <+> " outside its lock group; put the relations in one lock group"
accessDoc (AppToolWrites tool) =
  "writes, and " <+> declDoc tool <+> " lets its apps call it, but its apps may call only reads; declare apps " <+> quoted "readsAndWrites" <+> ", or drop the tool from the apps"
accessDoc (ParameterOfScope ref param) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  "takes the parameter " <+> quoted param <+> ", which reaches " <+> qual ref <+> ", a refinement its principal is scoped by; take the value from the claim (directly, or joined through the scope's mapping), never from the caller"
=======
  "takes the parameter " <+> quoted param.text <+> ", which reaches " <+> qual ref <+> ", a refinement its principal is scoped by; take the value from the claim (directly, or joined through the scope's mapping), never from the caller"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  "takes the parameter " <+> quoted param.text <+> ", which reaches " <+> qual ref <+> ", a refinement its principal is scoped by; take the value from the claim (directly, or joined through the scope's mapping), never from the caller"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  "takes the parameter " <+> quoted param.text <+> ", which reaches " <+> qual ref <+> ", a refinement its principal is scoped by; take the value from the claim (directly, or joined through the scope's mapping), never from the caller"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A payload attribute's role, as a message names it.
roleDoc : PayloadRole -> Doc
roleDoc PayloadOutput = "output"
roleDoc PayloadError = "error"

||| A payload attribute's part, as a message names it.
partDoc : PayloadPart -> Doc
partDoc FlatPart = "attribute"
partDoc SequencePart = "sequence attribute"
partDoc ArmPart = "arm attribute"

||| A flow item's kind, as a message names it.
public export
flowItemDoc : FlowItemKind -> Doc
flowItemDoc ItemFlow = "flow"
flowItemDoc ItemTask = "task"
flowItemDoc ItemGroup = "group"
flowItemDoc ItemRoot = "root"
flowItemDoc ItemEdge = "edge"
flowItemDoc ItemResource = "resource"
flowItemDoc ItemPauseHandle = "pause handle"
flowItemDoc ItemFinish = "finish"
flowItemDoc ItemKind = "kind"
flowItemDoc ItemPauseTarget = "pause target"
flowItemDoc ItemRead = "read"
flowItemDoc ItemHandle = "handle"
flowItemDoc ItemField = "field"
flowItemDoc ItemTag = "tag"
flowItemDoc ItemArm = "arm"
flowItemDoc ItemUse = "use"
flowItemDoc ItemScheduleMember = "schedule member"
flowItemDoc ItemInputAttribute = "input attribute"
flowItemDoc (ItemPayloadAttribute r p) = roleDoc r <+> " " <+> partDoc p
flowItemDoc ItemDenName = "den name"
flowItemDoc ItemRequestAttribute = "request attribute"
flowItemDoc ItemRowsParam = "rows parameter"
flowItemDoc ItemFounded = "founding relation"

||| Where in a flow a refusal stands, as a message names it.
public export
flowSiteDoc : FlowSite -> Doc
flowSiteDoc (SiteTask t) = "the task " <+> named t
flowSiteDoc (SiteEdge e) = "the edge " <+> named e
flowSiteDoc (SiteGroupStart g) = "the start of the group " <+> named g
flowSiteDoc (SiteGroupFinish g) = "the finish of the group " <+> named g
flowSiteDoc (SiteRootStart r) = "the start of the root " <+> named r
flowSiteDoc (SiteRootFinish r) = "the finish of the root " <+> named r
flowSiteDoc (SiteRootExclusive r) = "the exclusive key of the root " <+> named r

||| A schedule's field, as a message names it.
scheduleFieldDoc : ScheduleField -> Doc
scheduleFieldDoc CronMinute = "minute"
scheduleFieldDoc CronHour = "hour"
scheduleFieldDoc CronDayOfMonth = "dayOfMonth"
scheduleFieldDoc CronMonth = "month"
scheduleFieldDoc CronDayOfWeek = "dayOfWeek"

windowDoc : WindowFault -> Doc
windowDoc WindowHourOutsideDay = "names an hour outside a day's 0 to 24"
windowDoc WindowEmpty = "is empty: it opens at or after it closes"
windowDoc WindowWholeDay = "is the whole day, 0 to 24: a root of no window runs always"

dueDoc : DueFault -> Doc
dueDoc (DueNotTimestamp f) = "reads " <+> unresolved f <+> ", no flat timestamp field of its input"
dueDoc DueNotPositive = "delays less than a millisecond"
dueDoc DuePastLongestDelay = "passes den's longest delay"

armDoc : ArmFault -> Doc
armDoc (ArmNoTaggedField f) = "the arms of " <+> unresolved f <+> ", no tagged output field"
armDoc (ArmNoTag f t) = "the arm " <+> unresolved t <+> " of " <+> named f <+> ", no tag of that field"
armDoc (ArmSpawnsNothing f t) = "the arm " <+> named t <+> " of " <+> named f <+> ", which spawns nothing; leave it unlisted"

projectionDoc : FlowProjectionFault -> Doc
projectionDoc (NoInputField f) = "its input holds no field " <+> unresolved f
projectionDoc NoOutput = "it has no output to read"
projectionDoc (NoOutputField f) = "no output it may read holds a field " <+> unresolved f
projectionDoc NoValueSequence = "it ranges over no sequence of values"
projectionDoc NoTupleSequence = "it ranges over no sequence of tuples"
projectionDoc (NoElementAttribute a) = "its element holds no attribute " <+> unresolved a
projectionDoc NoArmMatched = "it matches no arm"
projectionDoc (NoArmAttribute a) = "its arm carries no attribute " <+> unresolved a
projectionDoc (NoSequenceField f) = "it ranges over no sequence field " <+> unresolved f
projectionDoc StartRangesOutput = "a start has no output to range over"
projectionDoc ArmSpawnsMany = "an arm spawns its edge's target once a spawn"
projectionDoc NotAProjection = "a projection is an input, output, element or arm field, a literal or a computation"

flowPreconditionDoc : PreconditionFault -> Doc
flowPreconditionDoc (PreconditionUnknownFlow g) = "names " <+> unresolved g <+> ", no flow of the installation"
flowPreconditionDoc PreconditionOwnFlow = "names its own flow"
flowPreconditionDoc (PreconditionCycle g) = "names " <+> named g <+> ", whose preconditions lead back to it"

||| A spawn's binding of its target's input, after the site.
bindDoc : BindFault -> Doc
bindDoc (BindUnbound t f) = " spawns " <+> named t <+> " without binding its input field " <+> named f
bindDoc (BindNoField t f) = " binds " <+> unresolved f <+> ", which the input of " <+> named t <+> " does not hold"
bindDoc (BindTwice t f) = " binds the input field " <+> named f <+> " of " <+> named t <+> " twice"

||| A bound query's refusal, after "the bound query `q`".
public export
boundQueryDoc : BoundQueryFault -> Doc
boundQueryDoc NotRules = "is neither a union of rules nor an order or take of one (a nesting, a recursion, a page or a nearest): only those are read as an atom"
boundQueryDoc ReadsItself = "reads itself through the queries it binds"
boundQueryDoc (LacksParam p) = "is bound without its parameter " <+> named p
boundQueryDoc (StrayParam p) = "declares no parameter " <+> named p <+> " of that kind"
boundQueryDoc (RowsOfAnotherHeading p) = "has its relation parameter " <+> named p <+> " bound to rows whose heading is not the one it declares"
boundQueryDoc (ArgumentOfAnotherType p) = "has its parameter " <+> named p <+> " bound to a term of another type"
boundQueryDoc (ArgumentReadsItsAtom p) = "has its parameter " <+> named p <+> " bound to a term reading the atom that binds it (any atom of its rule, where the query aggregates, orders or takes), or a parent's attribute"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A positioned page's refusal, after "this positioned page".
public export
positionedDoc : PositionedFault -> Doc
positionedDoc PositionedResidual = "tests its rows by a condition beside the equalities its rank index counts within (a pattern, an existence test, an inequality), so a position past them is found only by reading them; read it as a keyset page, or page a stored relation holding exactly the rows the condition keeps"
positionedDoc PositionedJoin = "reads two relations or more; page a stored relation holding the joined rows"
positionedDoc PositionedOverComputed = "reads a derived relation that is not stored, so no table holds its rows for a rank index to count"
positionedDoc PositionedOrderOffRelation = "is ordered by other than one direction of its relation's columns"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyedUseDoc : KeyedUse -> Doc
keyedUseDoc Awaited = " awaits "
keyedUseDoc FoundedOn = " is founded on "

||| A den flow's refusal: a name a flow declares quoted, a name that resolved to nothing shown.
public export
flowDoc : FlowRefusal -> Doc
flowDoc (BadName what name) = flowItemDoc what <+> " " <+> unresolved name <+> " is not a name den lowers (letters and digits, at most 63 bytes)"
flowDoc (Twice what name) = flowItemDoc what <+> " " <+> named name <+> " is declared twice"
flowDoc NoRoot = "no root starts it: a graph begins only at a root"
flowDoc (UnknownKind site kind) = flowSiteDoc site <+> " names " <+> unresolved kind <+> ", which the flow does not declare"
flowDoc (SpawnsRoot site root) = flowSiteDoc site <+> " spawns the root " <+> named root <+> ": only a trigger starts a root"
flowDoc (StartsItself g) = "the group " <+> named g <+> " starts itself through its start"
flowDoc (DeadEdge e) = "the edge " <+> named e <+> " spawns nothing"
flowDoc (EdgeSpawnsOther e k) = "the edge " <+> named e <+> " spawns " <+> named k <+> ", not the kind it leads to"
flowDoc (Unowned k) = named k <+> " has no owning group: no start spawns it and no edge spawns it"
flowDoc (FinishReadsAlien g k) = "the finish of " <+> named g <+> " reads " <+> named k <+> ", which " <+> named g <+> " never holds"
flowDoc (UnknownUse site u) = flowSiteDoc site <+> " uses " <+> unresolved u <+> ", no resource or pause handle of the flow"
flowDoc (NoSeats p) = "the resource " <+> named p <+> " has no seat"
flowDoc (BadWindow r w) = "the window of " <+> named r <+> " " <+> windowDoc w
flowDoc (BadCron r f) = "the schedule of " <+> named r <+> " is out of range at " <+> scheduleFieldDoc f
flowDoc (BadScheduleMember r m) = "the schedule of " <+> named r <+> " holds the member " <+> unresolved m <+> ", not letters and digits"
flowDoc (ScheduleNotDerived r) = "the scheduled root " <+> named r <+> " derives its input from no schedule key (at, member)"
flowDoc (BadDue t d) = "the due of " <+> named t <+> " " <+> dueDoc d
flowDoc (BadProjection site p) = flowSiteDoc site <+> ": " <+> projectionDoc p
flowDoc (BadArm site a) = flowSiteDoc site <+> " spawns by " <+> armDoc a
flowDoc (BadBind site b) = flowSiteDoc site <+> bindDoc b
flowDoc (BadKeyedRow t u rel) = named t <+> keyedUseDoc u <+> named rel <+> " by a key no flat input field binds once"
flowDoc (RowsOfNoSequence t r sq) =
  "the read " <+> named r <+> " of " <+> named t <+> " binds rows of " <+> unresolved sq <+> ", no sequence field of its input"
flowDoc (StemsMeet a b) = "the flows " <+> named a <+> " and " <+> named b <+> " would name one relation alike"
flowDoc (RootsMeet r other) = "the root " <+> named r <+> " is declared by the flow " <+> named other <+> " of the same layer too"
flowDoc (ClockOfNoParameter k p x) =
  "the commit of " <+> named k <+> " binds " <+> unresolved x <+> " to the clock, which " <+> named p <+> " declares as no scalar parameter"
flowDoc (BadPrecondition r p) = "the precondition of " <+> named r <+> " " <+> flowPreconditionDoc p

||| A stable builtin, as PostgreSQL spells the cast it is.
public export
stableBuiltinDoc : StableBuiltin -> Doc
stableBuiltinDoc CastTimestampText = Quote (QCast SpellTimestamp SpellText)
stableBuiltinDoc CastTextTimestamp = Quote (QCast SpellText SpellTimestamp)
stableBuiltinDoc CastDateText = Quote (QCast SpellDate SpellText)
stableBuiltinDoc CastTextDate = Quote (QCast SpellText SpellDate)
stableBuiltinDoc CastTimestampDate = Quote (QCast SpellTimestamp SpellDate)
stableBuiltinDoc CastDateTimestamp = Quote (QCast SpellDate SpellTimestamp)
stableBuiltinDoc (CastFromMoney t) = Quote (QCast SpellMoney t)
stableBuiltinDoc (CastToMoney t) = Quote (QCast t SpellMoney)
stableBuiltinDoc (CastRangeText t) = Quote (QCast t SpellText)
stableBuiltinDoc (CastTextRange t) = Quote (QCast SpellText t)

||| What a local term reads that its scope does not hold.
public export
foreignReadDoc : ForeignRead s -> Doc
foreignReadDoc ReadsParameter = "a parameter"
foreignReadDoc ReadsClaim = "a claim"
foreignReadDoc ReadsTransactionTime = "the transaction time"
foreignReadDoc ReadsRuleTerm = "a rule's term"
foreignReadDoc ReadsFlowTerm = "a term of another context (a flow's)"
foreignReadDoc ReadsRefinementValue = "a term of another context (a refinement's value)"
foreignReadDoc (CallsFunction f) = "the declared function " <+> qual f
foreignReadDoc (ReadsRelation r) = "the rows of " <+> qual r
foreignReadDoc (CallsStable f) = "the stable function " <+> stableBuiltinDoc f
foreignReadDoc (ReadsComputed a) = "the computed attribute " <+> quoted a
foreignReadDoc (ReadsRowAttribute a) = "the attribute " <+> quoted a <+> " of a row"

||| A migration target as the author writes it, `<schema>.<relation>[.<attribute>]`, quoted.
public export
target : MigrationTarget c -> Doc
target (RelTarget q) = Quote (QQual q)
target (AttrTarget q a) = Quote (QAttr q a)

public export
anyTarget : AnyTarget -> Doc
anyTarget (MkTarget t) = target t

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

||| Each key is prose, so a message names a key from the one table.
public export
authKeyProse : (k : AuthKey) -> isAsciiProse (authKey k) = True
authKeyProse KeyRenames = Refl
authKeyProse KeyDrops = Refl
authKeyProse KeyFills = Refl
authKeyProse KeyFrom = Refl
authKeyProse KeyTo = Refl
authKeyProse KeyColumn = Refl
authKeyProse KeyValue = Refl

||| An authorization's key, as a message names it.
public export
keyDoc : AuthKey -> Doc
keyDoc k = Prose (authKey k) (authKeyProse k)

conflictDoc : AuthConflict -> Doc
conflictDoc (RenamedAndDropped t) = anyTarget t <+> " is both renamed and dropped; give it one of them"
conflictDoc (DroppedWithAttributeRenamed r) = target r <+> " is dropped while one of its attributes is renamed; give it one of them"
conflictDoc (RenamedAndFilled a) = target a <+> " is both a rename's new name and filled; give it one of them"
conflictDoc (DroppedAndFilled a) = target a <+> " is both dropped and filled; give it one of them"
conflictDoc (WithinDropped a) = target a <+> " is an attribute of a relation this migration drops; name the relation alone"

malformedDoc : AuthMalformed -> Doc
malformedDoc (NotShape s) = "an object with exactly the members " <+> joinDocs ", " (map keyDoc (shapeKeys s))
malformedDoc (FieldNotString f) = keyDoc (fieldKey f) <+> " is a string"
malformedDoc DropNotString = "a drop is a string"
malformedDoc (MemberNotArray m) = keyDoc (memberKey m) <+> " is an array"
malformedDoc (NotQualified t) = Shown t <+> " is not <schema>.<table>[.<column>]"
malformedDoc (NotIdentifiers t) = Shown t <+> " is not <schema>.<table>[.<column>] of identifiers"
malformedDoc (FillOfRelation r) = "a fill names a column, not the relation " <+> target r
malformedDoc (FillHoldsNul c) = "the fill of " <+> target c <+> " holds NUL, which no text column stores"

||| Why an erasable lock group is refused.
public export
erasureDoc : ErasureFault -> Doc
erasureDoc (IdentityNotOneKeyColumn g i) =
  "the erasable lock group " <+> qual g <+> " names " <+> qual i <+> " its identity, which types no column of its key or more than one; type exactly one key column by it"
erasureDoc (IdentityClaimedTwice i a b) =
  "the erasable lock groups " <+> qual a <+> " and " <+> qual b <+> " both name " <+> qual i <+> " their identity; declare a refinement for each"
erasureDoc (ErasableWriteOnce g) =
  "the erasable lock group " <+> qual g <+> " is written once: an erase frees its key, so its first insert cannot be its only one; make it any"
erasureDoc (GroupKeyHoldsIdentity g o) =
  "the key of the lock group " <+> qual g <+> " holds the identity of the erasable lock group " <+> qual o <+> "; key it without that identity"
erasureDoc (HeldOutsideGroup r g) =
  "this attribute of " <+> qual r <+> " holds the identity of the erasable lock group " <+> qual g <+> ", which " <+> qual r
    <+> " does not belong to; write it under " <+> qual g <+> ", its key led by the group's key with the identity in that lead"
erasureDoc (HeldByTwoGroups r a b) =
  qual r <+> " holds the identities of the erasable lock groups " <+> qual a <+> " and " <+> qual b <+> "; split it so each relation belongs to one"
erasureDoc (InclusionIntoGroup c g) =
  "the inclusion " <+> qual c <+> " reaches a relation of the erasable lock group " <+> qual g
    <+> " from outside it or off its key; include a relation of the group, equating the group's key"
erasureDoc (IdentityWidened g) =
  "a term widens the identity of the erasable lock group " <+> qual g <+> " to its base type; compare it as itself"

||| Why an endpoint's MCP surface is refused, naming the endpoint.
public export
mcpDoc : DeclPath -> McpFault -> Doc
mcpDoc e (ViewUnknown t v) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " renders in " <+> Shown v.text <+> ", which is no app resource of the endpoint; name one of its apps"
mcpDoc e (ConfirmFieldUnknown t f) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " asks " <+> Shown f.text <+> ", which is no member of its input; ask a member of its program's input"
mcpDoc e (ConfirmOfRead t) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " asks a confirmation of a read; confirm only a tool whose program writes"
mcpDoc e (ResourceTwice r) = declDoc e <+> " holds two resources named " <+> Shown r.text <+> "; name each resource once"
mcpDoc e (MessageEmpty t) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " asks a confirmation of no message; state what the person confirms"
mcpDoc e (ResourceUnnamed r) =
  declDoc e <+> "'s resource " <+> Shown r.text <+> " is no name of the naming rule; name it as a declaration is named"
mcpDoc e (ToolUnserved t) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " calls a program no login's principal serves; name it in a principal a login holds"
mcpDoc e (PrincipalTwoLogins p l o) =
  declDoc e <+> " runs tools for " <+> declDoc p <+> " under two logins, " <+> declDoc l <+> " and " <+> declDoc o
    <+> ", and a caller's claims choose only the principal; hold it in one of the door's logins"
mcpDoc e (ConfirmedRouted t on j) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " confirms its program, which route " <+> Shown (show j) <+> " of " <+> declDoc on
    <+> " calls unconfirmed; serve a confirmed program by its tools alone, or drop the route"
mcpDoc e (ConfirmDiffers t on) =
  declDoc e <+> "'s tool " <+> Shown t.text <+> " confirms its program, which a tool of " <+> declDoc on
    <+> " serves under another confirmation or none; state one confirmation in every tool serving it"

||| Names as a message lists them, quoted, or none.
public export
namesOrNone : List Name -> Doc
namesOrNone [] = "none"
namesOrNone (x :: xs) = joinDocs ", " (map named (x :: xs))

||| Why a crossing does not carry a relation.
public export
gapDoc : CrossGap -> Doc
gapDoc (ClockFilled a) = "its attribute " <+> named a <+> " is filled by the database clock, which would restamp every carried row"
gapDoc StoredDerived = "it is a stored derived relation, which the crossing does not fill yet"

||| A crossing's refusal: what the v1 installation holds that Next cannot take as it stands, and what to migrate first.
public export
crossDoc : CrossFault -> Doc
crossDoc CrossSourceUndeclared =
  "the v1 snapshot states a format no declared crossing source reads (T1, grizzle 2248ec04; C4, grizzle 644629db): migrate the installation to one of them at v1 first"
crossDoc (CrossRenameUnheld l) =
  "the crossing's rename names the layer " <+> named l <+> ", which the v1 source or the Next installation does not hold"
crossDoc (CrossSourceTwice r) = "two v1 relations land on " <+> qual r <+> ": rename one of their layers apart"
crossDoc (CrossColumnsDiffer r v n) =
  "v1's " <+> qual r <+> " stores other columns than Next's attributes (only in v1: " <+> namesOrNone v <+> "; only in Next: " <+> namesOrNone n
    <+> "): migrate the relation to the same attributes, at v1 or in the Next schema, first"
crossDoc (CrossTypeDiffers r a v n) =
  "the attribute " <+> named a <+> " of " <+> qual r <+> " is stored as " <+> named v <+> " in v1 and " <+> named n <+> " in Next: migrate it to one type first"
crossDoc (CrossHandleUnheld e h) =
  "v1's enumeration " <+> named e <+> " holds " <+> named h
    <+> ", for which the Next codebook holds no live code: declare it in Next, or migrate its rows away at v1, first"
crossDoc (CrossNotCarried r g) = qual r <+> " is not carried: " <+> gapDoc g
crossDoc (CrossSchemaOverlap s) =
  "v1 and Next both use PostgreSQL schema " <+> named s <+> ". Choose a fresh Next schema and map the v1 layer to it before copying rows."
crossDoc (CrossLoginUnheld l) =
  "the crossing names " <+> named l <+> " as a login that replaces a v1 login, and the installation's contract holds no login of that name"

||| What a fold's step holds after its group, by its monoid.
stepValueDoc : MonoidDesc -> Doc
stepValueDoc MonoidCount = "no value (count reads none)"
stepValueDoc MonoidSum = "its value"
stepValueDoc MonoidMax = "its value"

||| Why a sequence or fold of a family is refused, naming the constraint.
public export
familyDoc : QualName -> FamilyRule -> Doc
familyDoc f SequenceGroupNotOwnerKey =
  "the sequence " <+> qual f <+> "'s member terms are not its group then its position, its group pairing in order and type with its owner's primary key"
familyDoc f SequenceSlotsMiswritten =
  "the sequence " <+> qual f <+> "'s slots are not its: its position a natural written as the sequence states, its count a natural written as accumulated from 0"
familyDoc f (FoldFamilyNotSequence family) =
  "the fold " <+> qual f <+> " names the family " <+> quoted family.text <+> ", which is no sequence constraint of its layer"
familyDoc f (FoldFamilyRefused family) =
  "the fold " <+> qual f <+> " is over the sequence " <+> quoted family.text <+> ", which is refused; admit the sequence first"
familyDoc f FoldStepNotMember = "the fold " <+> qual f <+> " steps over another relation than its family's member"
familyDoc f FoldEndNotOwner = "the fold " <+> qual f <+> " ends in another relation than its family's owner"
familyDoc f FoldSideNotPlain =
  "the fold " <+> qual f <+> " has a side term other than a plain attribute, or a side filtered by a where: a fold's sides name attributes alone"
familyDoc f FoldStepNotGrouped = "the fold " <+> qual f <+> "'s step does not lead with its family's group, in the family's order"
familyDoc f FoldEndNotKeyed = "the fold " <+> qual f <+> "'s end does not lead with its owner's primary key, in the key's order"
familyDoc f (FoldStepShape m) =
  "the fold " <+> qual f <+> "'s step is not its group, then " <+> stepValueDoc m <+> ", then none or one (before, after) pair of accumulated attributes"
familyDoc f FoldEndShape = "the fold " <+> qual f <+> "'s end is not its owner's key then one accumulated attribute"
familyDoc f (FoldCarrier m v) =
  "the fold " <+> qual f <+> "'s monoid " <+> quoted (monoidWords.text m) <+> " admits no value of the type of its step value " <+> quoted v.text
    <+> ": count counts into a natural, sum adds an exact integer, max keeps the greater integer"
familyDoc f (FoldPlaneType a t) =
  "the accumulator " <+> quoted a.text <+> " of the fold " <+> qual f <+> " is not of its plane's type " <+> Quote (QSpelling t)
familyDoc f (FoldNotAccumulated a) = "the attribute " <+> quoted a.text <+> " the fold " <+> qual f <+> " accumulates in is not written as accumulated"
familyDoc f (FoldStartNotIdentity a) =
  "the accumulator " <+> quoted a.text <+> " of the fold " <+> qual f <+> " does not start at its monoid's identity on its type"
familyDoc f FoldRunningOverCounted =
  "the fold " <+> qual f <+> " names a running (before, after) pair over a counted family, whose members have no order to run in; name its value alone"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
familyDoc f (DenseSequenceMiswritten a) =
  "the dense sequence " <+> qual f <+> " numbers by " <+> quoted a.text
    <+> ", which is neither a natural nor a refinement over natural its caller writes: a dense sequence its caller writes holds each number above 0 with its predecessor, the number less one"
familyDoc f (DenseSequenceUnkeyed a) =
  "the dense sequence " <+> qual f <+> " numbers by " <+> quoted a.text
    <+> ", which no key of its relation holds alone, so two tuples could share a number; declare " <+> quoted a.text <+> " the relation's key"
familyDoc f HierarchyMemberShape =
  "the hierarchy " <+> qual f <+> "'s member terms are not its parent then its position, plain attributes of every row of its relation, its slots owned by that relation"
familyDoc f HierarchyNotKeyedByRoot =
  "the hierarchy " <+> qual f <+> "'s relation is not keyed by its root's attributes and one more, the start each row is numbered by: a root at start 0, every other row after its parent"
familyDoc f HierarchySlotsMiswritten =
  "the hierarchy " <+> qual f <+> "'s slots are not its: its start, parent and position naturals its caller writes, its count a natural written as accumulated from 0"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Which literal is invalid, as its message names it.
public export
literalSiteDoc : LiteralSite -> Doc
literalSiteDoc LiteralNumeric = "numeric literal"
literalSiteDoc LiteralRowBound = "row bound of a function"
literalSiteDoc LiteralByteBound = "byte bound"
literalSiteDoc LiteralTakeCount = "count of a take"
literalSiteDoc LiteralWatchFreshness = "freshness of a watch"

||| What bears an empty name, with its article.
public export
nameBearerDoc : NameBearer -> Doc
nameBearerDoc BearsRelation = "a relation"
nameBearerDoc BearsRelationParameter = "a relation parameter"
nameBearerDoc BearsSchemaLayer = "a schema layer"
nameBearerDoc BearsBaseLayer = "a base layer"
nameBearerDoc BearsClaimsDeclaration = "a claims declaration"
nameBearerDoc BearsConfirmationField = "a confirmation field"
nameBearerDoc BearsConstraint = "a constraint"
nameBearerDoc BearsFunction = "a function"
nameBearerDoc BearsLockGroup = "a lock group"
nameBearerDoc BearsLoginRole = "a login role"
nameBearerDoc BearsNamedType = "a named type"
nameBearerDoc BearsNestedRelation = "a nested relation"
nameBearerDoc BearsPrincipal = "a principal"
nameBearerDoc BearsProjectedAttribute = "a projected attribute"
nameBearerDoc BearsPsqlLogin = "a psql login"
nameBearerDoc BearsQuery = "a query"
nameBearerDoc BearsReadBack = "a read-back"
nameBearerDoc BearsRefinementType = "a refinement type"
nameBearerDoc BearsSumType = "a sum type"
nameBearerDoc BearsSumTag = "a sum type's tag"
nameBearerDoc BearsTokenClaim = "a token claim"
nameBearerDoc BearsWatch = "a watch"
nameBearerDoc BearsAttribute = "an attribute"
nameBearerDoc BearsEndpoint = "an endpoint"
nameBearerDoc BearsEnumeratedType = "an enumerated type"
nameBearerDoc BearsEnumeratedValue = "an enumerated type's value"
nameBearerDoc BearsExpectedArm = "an expected arm"
nameBearerDoc BearsUpdateProgram = "an update program"

||| What is given empty, as its message names it.
public export
emptySubjectDoc : EmptySubject -> Doc
emptySubjectDoc (NameOfBearer b) = "the name of " <+> nameBearerDoc b
emptySubjectDoc TermsOfSide = "the terms of a side"
emptySubjectDoc LoginPrincipals = "the principals of a login"
emptySubjectDoc McpEndpointTools = "the tools of an MCP endpoint"
emptySubjectDoc HttpEndpointRoutes = "the routes of an HTTP endpoint"
emptySubjectDoc RelationParameterAttributes = "the attributes of a relation parameter"
emptySubjectDoc (UpdateProgramChanges q) = "the changes of the update program " <+> Quote (QName q.name)
emptySubjectDoc (AtomBindingVariable v) = "an atom binding the variable " <+> Quote (QName v.text)
emptySubjectDoc RuleProjection = "the projection of a rule"
emptySubjectDoc (EnumeratedValues q) = "the values of the enumerated type " <+> Quote (QName q.name)
emptySubjectDoc (SumArms q) = "the arms of the sum type " <+> Quote (QName q.name)
emptySubjectDoc RelationAttributes = "the attributes of a relation"
emptySubjectDoc ConstantHeading = "the heading of a constant relation"
emptySubjectDoc LockGroupKey = "the key of a lock group"
emptySubjectDoc OrderTerms = "the terms of an order"
emptySubjectDoc TakeTuples = "the tuples a take keeps"
emptySubjectDoc ClaimsAttributes = "the attributes of a claims record"
emptySubjectDoc HeadingOfDerived = "the heading of a derived relation"
emptySubjectDoc RelationParameterHeading = "the heading of a relation parameter"
emptySubjectDoc FunctionTuples = "the tuples a function returns"

||| An installed object's kind, as a message names it.
public export
objKindDoc : ObjKind -> Doc
objKindDoc KSchema = "schema"
objKindDoc KRole = "role"
objKindDoc KMembership = "membership"
objKindDoc KDomain = "domain"
objKindDoc KComposite = "composite"
objKindDoc KTable = "table"
objKindDoc KForeignKey = "foreignKey"
objKindDoc KIndex = "index"
objKindDoc KView = "view"
objKindDoc KFunction = "function"
objKindDoc KWriteFunction = "writeFunction"
objKindDoc KGrant = "grant"
objKindDoc KRlsEnable = "rlsEnable"
objKindDoc KPolicy = "policy"

||| What an unimplemented construct is, as its message names it.
public export
unimplementedDoc : Unimplemented -> Doc
unimplementedDoc ReadNoPrincipalServes = "a read no principal serves"
unimplementedDoc WriteNoPrincipalServes = "a write no principal serves"
unimplementedDoc CallWhereAccessProofReads =
  "a function call where an access proof reads (its body's reads are not yet known to the access proofs)"
unimplementedDoc RaisingTermOverHiddenRow =
  "a term that can raise an error in a program reading a claim-bound relation (PostgreSQL may evaluate it on a hidden row)"
unimplementedDoc UndecidedOrderOverHiddenRow =
  "an order that does not decide every row in a program reading a claim-bound relation (ties are broken by the rows' physical layout, which a hidden row changes)"
unimplementedDoc ChangeUnderCascade = "a change under a cascading inclusion dependency"
unimplementedDoc PolicyOutsideClaimEqualities =
  "a policy predicate outside the claim equalities (each conjunct " <+> Quote (QName "attribute = claims.field") <+> ")"
unimplementedDoc ClaimBoundReadPolicyOnDerived = "a claim-bound Read policy on a derived relation"
unimplementedDoc (CallWhereConcurrencyProofReads fn) =
  "a call of " <+> Quote (QName fn) <+> " in a program the concurrency proof reads (its body's reads are not yet known)"
unimplementedDoc DerivedOverShapedBody = "a derived relation over a nested or paged body"
unimplementedDoc DerivedReadsItself =
  "a derived relation that reads itself through derived relations (a recursive body reads itself as self)"
unimplementedDoc ConstraintSideOverImported = "a constraint side over an imported relation"
unimplementedDoc ReadOfImported = "a read of an imported relation"
unimplementedDoc PageOfImport = "a keyset page of a read of an imported relation"
unimplementedDoc ImportReadTwice = "one imported relation read twice in one statement"
unimplementedDoc PublicationOfGated = "a publication of a derived relation stating a gate"
unimplementedDoc KeyedReadOfDerivedImport = "a read of an imported derived relation binding its key"
unimplementedDoc DerivedImportWithSubplans = "a read of an imported derived relation whose publisher's plan has subplans"
unimplementedDoc GatedSnapshotBody = "a snapshot body inheriting a gate"
unimplementedDoc SnapshotBodyOfImport = "a snapshot body reading an imported relation"
unimplementedDoc OwnRowsOutsideRecursion = "the relation's own rows outside a recursive body"
unimplementedDoc (ScalarFunctionAsRows fn) = "the scalar function " <+> Quote (QName fn.text) <+> " read as rows"
unimplementedDoc DenseSequenceOverDerivedOrImported = "a dense sequence over a derived or imported relation"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
unimplementedDoc HierarchyOverOtherThanInsertOnly = "a hierarchy over a mutable, derived or imported relation"
unimplementedDoc HierarchyPositionWritten = "a hierarchy owning its positions"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
unimplementedDoc HierarchyOverOtherThanInsertOnly = "a hierarchy over a mutable, derived or imported relation"
unimplementedDoc HierarchyPositionWritten = "a hierarchy owning its positions"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
unimplementedDoc HierarchyOverOtherThanInsertOnly = "a hierarchy over a mutable, derived or imported relation"
unimplementedDoc HierarchyPositionWritten = "a hierarchy owning its positions"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc DenialConstraintDeclared = "denial constraint"
unimplementedDoc ConstraintOtherThanKeyOrInclusion = "a constraint other than a key or an inclusion dependency"
unimplementedDoc SetWiseOverlapTerm = "an overlap term of a set-wise inclusion"
unimplementedDoc PredecessorOverDerivedSide = "a predecessor term of a set-wise inclusion over a derived relation"
unimplementedDoc AccumulatorOnChildSide = "a set-wise inclusion whose child side holds an accumulator its family's appends move"
unimplementedDoc SetWiseSelectionReadsNothing = "a set-wise inclusion's side selection reading none of its attributes"
unimplementedDoc PredecessorBesideOverlap = "a predecessor term beside an overlap term"
unimplementedDoc TemporalSideWithoutOverlap = "a temporal side with no overlap term"
unimplementedDoc OverlapBesidePredecessor = "an overlap term beside a predecessor term"
unimplementedDoc PredecessorSideWithoutPredecessor = "a predecessor side reading no predecessor"
unimplementedDoc KeyOverSelectedRows = "a key over selected rows (a partial unique index)"
unimplementedDoc KeyOverlapBeforeLast = "a key's overlap term before its last term"
unimplementedDoc KeyOfOverlapAlone = "a key of its overlap term alone"
unimplementedDoc KeyOfTwoOverlaps = "a key of two overlap terms"
unimplementedDoc KeyOverPredecessors = "a key over predecessor terms"
unimplementedDoc (KeyOverFloat a) = "a key over the float " <+> Quote (QName a) <+> " (-0 and 0 are one value of =)"
unimplementedDoc KeyOverUnprecisedNumeric = "a key over a numeric of no precision"
unimplementedDoc KeyOverIntegralNumeric = "a key over an integral numeric"
unimplementedDoc KeyOverNestedRefinement = "a key over a refinement type over a refinement type"
unimplementedDoc KeyOverVector = "a key over a vector"
unimplementedDoc KeyOverUnboundedBytea = "a key over a bytea of no byte bound"
unimplementedDoc KeyOverSearchDocument = "a key over a text search document"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unimplementedDoc KeyOverSum = "a key over a sum type"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc KeyOverSet = "a key over a set"
unimplementedDoc KeyOverUnfixedRange = "a key over a range of no fixed-width endpoint"
unimplementedDoc InferredHeadOverBody = "a head attribute whose type is inferred over a body other than rules (a recursive rule, values, a nested relation), or over an atom of a let's, a call's, a sum arm's or an added relation's rows: state its type"
unimplementedDoc InferredTypeOutsideHead = "a type stated as inferred outside a derived relation's head"
unimplementedDoc (ReorderingKeptHandles q) = "reordering the kept handles of the ordered enumeration " <+> Quote (QName q.name)
unimplementedDoc (HandleBeforeKept q) = "a handle of the ordered enumeration " <+> Quote (QName q.name) <+> " declared before a kept one"
unimplementedDoc (ChangingOrderedness q) = "changing whether the enumeration " <+> Quote (QName q.name) <+> " is ordered"
unimplementedDoc (EnumerationPastCodes q) = "the enumeration " <+> Quote (QName q.name) <+> " past 32768 codes, retired ones included"
unimplementedDoc (ComputedUnprovedPrecondition fn) =
  "a computed attribute applying " <+> Quote (QName fn) <+> " where its precondition is proved by no interval"
unimplementedDoc (ComputedTypeInDerived a) = "the type of the computed attribute " <+> Quote (QName a) <+> " of a derived relation"
unimplementedDoc SumTypedValue = "a sum-typed value"
unimplementedDoc Utf8ByteaUnbounded = "a UTF-8 bytea without a byte bound"
unimplementedDoc (Utf8ByteaBoundOutside most) = "a UTF-8 bytea with a byte bound outside 1.." <+> numNat most
unimplementedDoc NestedRefinement = "a refinement type over a refinement type"
unimplementedDoc TextSearchTyped = "a text search type"
unimplementedDoc EnumerationTypedValue = "an enumeration-typed value"
unimplementedDoc SetTypedValue = "a set-typed value"
unimplementedDoc (ScalarTypeStored t) = "the scalar type " <+> Quote (QSpelling t)
unimplementedDoc PositionAttributeStored = "a position attribute"
unimplementedDoc AccumulatedAttributeStored = "an accumulated attribute"
unimplementedDoc DeclaredFunctionStored = "a declared function"
unimplementedDoc (ReaderEntryTooWide e) = "a psql reader entry of more than 100 arguments and columns: " <+> Quote (QName e)
unimplementedDoc ProjectionNamesTwice = "a projection naming an attribute twice"
unimplementedDoc HeadingNamesTwice = "a heading naming an attribute twice"
unimplementedDoc ParametersOfOneName = "two parameters of one name"
unimplementedDoc SnapshotBodiesOfOneName = "two bodies of one name"
unimplementedDoc ComparisonOfPredicates = "a comparison of predicates"
unimplementedDoc SemijoinInPredicate = "a semijoin inside a predicate (only a selection conjunct)"
unimplementedDoc NestedDisjunctionOfTests = "a disjunction of existence tests inside a conjunction inside a disjunction"
unimplementedDoc UpdateOfExpression = "an update of a relation expression"
unimplementedDoc AntijoinInPredicate = "an antijoin inside a predicate (only a selection conjunct)"
unimplementedDoc ExpressionUnchecked = "this expression"
unimplementedDoc AtomOverOther = "an atom over a pattern parameter, the rule itself or a function, or an existence test over a query"
unimplementedDoc BindingToPredicate = "a binding to a predicate"
unimplementedDoc PredicateAsTerm = "a predicate as a term"
unimplementedDoc AggregationRead = "an aggregation"
unimplementedDoc AggregateOfPredicate = "an aggregate of a predicate"
unimplementedDoc GuardOnDerived = "a guard on a derived relation"
unimplementedDoc GuardBindingBeyondRowField = "a guard binding other than a row field"
unimplementedDoc GuardBeyondSemijoin = "a guard other than a single semijoin on row fields"
unimplementedDoc PutBesideOtherConstraint = "a put of a relation another includes over columns outside its key"
unimplementedDoc PutOfFilledAttribute = "a put with a database-filled attribute"
unimplementedDoc DeleteBeyondKey = "a delete given a column beyond its key"
unimplementedDoc LoadWrite = "a load"
unimplementedDoc ChangeBranches = "a change of several branches one of which is not rules or states guards"
unimplementedDoc LetRead = "a read of an update program's let"
unimplementedDoc LetReadingNoRelation = "an update program's let reading no stored relation"
unimplementedDoc WriteOutcome = "lowering an update program's outcome arms"
unimplementedDoc RowsNotLetBound = "rows other than a relation parameter's own bound at a bound query's own atoms or inside rows a reader binds"
unimplementedDoc RowsBeyondRules = "rows a reader binds stated by a relation expression other than a union of rules"
unimplementedDoc RowsReadingParameter = "rows a bound query's rules state reading one of its scalar parameters"
unimplementedDoc GateReadingParameter = "a gate reading a parameter"
unimplementedDoc PagedReadBack = "a paged read-back"
unimplementedDoc PagedSnapshotBody = "a paged body of a snapshot"
unimplementedDoc ParameterUnread = "a relation parameter no statement of its program reads"
unimplementedDoc ConstantLookupBeyondValueIdentity = "a constant lookup by a key whose equality is not value identity"
unimplementedDoc ComparisonOfTwoTypes = "a comparison of two types"
unimplementedDoc EqualityOfType = "an equality of this type"
unimplementedDoc OrderingOfType = "an ordering of this type"
unimplementedDoc AttributeOfUnheldAtom = "an attribute of an atom the rule does not hold"
unimplementedDoc ParameterAsTerm = "a relation or pattern parameter as a term"
unimplementedDoc ClaimReadByProgram = "a claim read by a program"
unimplementedDoc SemijoinInScalar = "a semijoin inside a scalar term (only a conjunct is lowered)"
unimplementedDoc AntijoinInScalar = "an antijoin inside a scalar term (only a conjunct is lowered)"
unimplementedDoc TermReadingUnheld = "a term reading what its program does not hold"
unimplementedDoc (NamedQueryAsAtom q) = "the named query " <+> Quote (QName q.text) <+> " read as an atom"
unimplementedDoc BuiltinRows = "a set-returning builtin's rows read here"
unimplementedDoc SumArmRows = "a sum arm's rows read as an atom"
unimplementedDoc ExistenceOverBuiltin = "an existence test over a set-returning builtin's rows"
unimplementedDoc BindingOfTwoTypes = "a binding of two types"
unimplementedDoc UnionBeyondValueIdentity = "a rule union whose output equality is not value identity"
unimplementedDoc RulesOfDifferentHeadings = "rules with different result headings"
unimplementedDoc PlanUnclosedSelection = "planning a read whose selection admits no row"
unimplementedDoc PlanUngroundedFence = "planning a join of more than eight relations part of which is read only by seeks of relations outside it"
unimplementedDoc PlanPagedNestedRead = "planning a paged read with nested children"
unimplementedDoc PlanChildBelowTop = "planning a nested child that reads its parent rows under a grouping, a union or a fence"
unimplementedDoc PlanChildReadsAncestor = "planning a nested child that reads a row above its parent"
unimplementedDoc PlanPagedRead = "planning a paged read"
unimplementedDoc PlanBidirectionalPage = "planning a bidirectional page"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unimplementedDoc PlanPositionedPage = "planning a positioned page"
=======
unimplementedDoc PositionedPageOverWrites = "a positioned page over a base relation a write program changes (its rank index kept by the write function)"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
unimplementedDoc PositionedPageOverWrites = "a positioned page over a base relation a write program changes (its rank index kept by the write function)"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
unimplementedDoc PositionedPageOverWrites = "a positioned page over a base relation a write program changes (its rank index kept by the write function)"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc PageOfAtMostOneRow = "a page of a read of at most one row"
unimplementedDoc PageOrderOfNoColumn = "a page whose order is no column of its relations"
unimplementedDoc PageOrderAcrossRelations = "a page whose order spans two relations, two directions or a computed column"
unimplementedDoc PageOrderedByComputed = "a page ordered by a computed column"
unimplementedDoc (PageOrderOfNonScalar k) = "a page whose order reads a " <+> nonScalarDoc k <+> " column"
unimplementedDoc PlanNestedReadBack = "planning a nested read-back"
unimplementedDoc PlanFirstWriterWins = "planning a first-writer-wins insert"
unimplementedDoc PlanInsertOtherFill =
  "planning an insert into a relation with a filled attribute other than a computed one or a timestamp transaction time"
unimplementedDoc WriteUnplannedGuards = "a write with unplanned guards"
unimplementedDoc WriteBeyondOneRegion = "a write of a term other than one match region"
unimplementedDoc PutOfNoValues = "a put of a key with no values"
unimplementedDoc PlanUpdate = "planning an update"
unimplementedDoc PlanDelete = "planning a delete"
unimplementedDoc PlanGuardedUpdateOrDelete = "planning a guarded update or delete"
unimplementedDoc PlanUpdateOrDeleteBeyondOneRegion = "planning an update or delete of a term other than one match region"
unimplementedDoc PlanUpdateSettingNothing = "planning an update that sets no column"
unimplementedDoc PlanProbeOverSeveralInserts = "planning a commit-time probe over several inserts into one relation"
unimplementedDoc PlanLockingProbe = "planning a locking commit-time probe"
unimplementedDoc PlanChildrenProbe = "planning a probe of the children of parent rows a write removes or moves"
unimplementedDoc GuardOnUnsubmittedKey = "a guard on an insert whose key is not submitted"
unimplementedDoc SplitReadBeyondSemijoin = "a split read other than a single parameter-fed change's required semijoin"
unimplementedDoc GuardWithoutSourceLock = "a guard without its source lock before the first read"
unimplementedDoc ProbeSelectedDerivedSide = "planning a commit-time probe of a set-wise check whose derived side is selected"
unimplementedDoc ProbeUnfusedDerivedArrivals = "planning a commit-time probe of a derived relation whose arrivals no one match region holds"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unimplementedDoc ProbeJoinedDerivedParent = "planning a commit-time probe of a derived parent whose definition is no union of arms each one table's rows"
=======
unimplementedDoc ProbeJoinedDerivedParent = "planning a commit-time probe of a derived parent an arm of whose definition, bound by an arrival, has an order and limit, a recursion, a lateral join or an aggregation not over one match region"
unimplementedDoc (ProbeGroupKeyUnbound q cs) = "planning a commit-time probe of " <+> qual q <+> " through an aggregation its probe binds by only part of its group key: no pair binds " <+> quotedNames (neMap attrNameText cs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
unimplementedDoc ProbeJoinedDerivedParent = "planning a commit-time probe of a derived parent an arm of whose definition, bound by an arrival, has an order and limit, a recursion, a lateral join or an aggregation not over one match region"
unimplementedDoc (ProbeGroupKeyUnbound q cs) = "planning a commit-time probe of " <+> qual q <+> " through an aggregation its probe binds by only part of its group key: no pair binds " <+> quotedNames (neMap attrNameText cs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
unimplementedDoc ProbeJoinedDerivedParent = "planning a commit-time probe of a derived parent an arm of whose definition, bound by an arrival, has an order and limit, a recursion, a lateral join or an aggregation not over one match region"
unimplementedDoc (ProbeGroupKeyUnbound q cs) = "planning a commit-time probe of " <+> qual q <+> " through an aggregation its probe binds by only part of its group key: no pair binds " <+> quotedNames (neMap attrNameText cs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc ProbeDerivedRowsOtherwise = "planning a probe of the rows a write removes from a derived parent, or adds to a derived child otherwise than by an insert"
unimplementedDoc ProbeDerivedGainsOtherwise = "planning a probe of the rows a derived relation gains otherwise than by an insert"
unimplementedDoc ProbeDerivedKeyArm = "planning a commit-time probe of a derived relation's key over an arm no one match region holds"
unimplementedDoc MaintainCountedRelation = "maintaining a stored derived relation whose rows carry a count"
unimplementedDoc MaintainDenialCheck = "checking a denial constraint by its delta in a write"
unimplementedDoc MaintainArmShape = "maintaining a stored derived relation an arm of whose definition no one match region under existence tests of one table each holds"
unimplementedDoc MaintainKeyUnread = "maintaining a stored derived relation through a change whose rows do not name its key"
unimplementedDoc SequenceOverDerivedOrImported = "a sequence over a derived or imported relation"
unimplementedDoc FoldOverDerivedOrImported = "a fold over a derived or imported relation"
unimplementedDoc FoldRunningPairAppended = "a fold's running (before, after) pair on an appended member"
unimplementedDoc SequenceDrawingPositions = "a sequence drawing its positions"
unimplementedDoc PutIntoSequenceMembers = "a put into a sequence's members"
unimplementedDoc RemovingSequenceMember = "a removal of a sequence's member"
unimplementedDoc ChangingValuedFoldMember = "a removal or an update of a member whose value a fold reads"
unimplementedDoc GuardedChangeFromStoredRows = "a guarded change written from stored rows"
unimplementedDoc OrderKeyPastColumns = "an order key past its relation's columns"
unimplementedDoc OrderKeyOverCorrelation = "an order key over a correlation row"
unimplementedDoc OrderKeyNotOutput = "an order key that is not an output column"
unimplementedDoc ExistenceOverSetHead = "existence tests over a set-headed binding"
unimplementedDoc ExistenceOverOtherTerm = "an existence test over a term other than one relation or relation parameter"
unimplementedDoc ExistenceBeyondOneRegion = "existence tests over a term other than one match region"
unimplementedDoc LetBindingPlanned = "a let binding"
unimplementedDoc LetBindingRows = "a let binding's rows"
unimplementedDoc (CallRead fn) = "a call of " <+> Quote (QName fn)
unimplementedDoc OrderBeyondOneRegion = "an order over a term other than one match region"
unimplementedDoc NearestFirstOrder = "a nearest-first order"
unimplementedDoc NestedUnionPlanned = "a nested union"
unimplementedDoc RecursiveRulePlanned = "a recursive rule"
unimplementedDoc DependentJoinPlanned = "a dependent join"
unimplementedDoc DerivedReadByName = "a derived relation read by its name"
unimplementedDoc GroupingTermBeyondColumn = "a grouping term other than a column of its input"
unimplementedDoc AggregateTermBeyondColumn = "an aggregate of a term other than a column of its input"
unimplementedDoc AggregationOverSplitSemijoin = "an aggregation over a split semijoin's arms"
unimplementedDoc AggregationOverNoRelation = "an aggregation over a rule reading no relation"
unimplementedDoc UnionOrderKeyPastOutput = "a union order key past its output columns"
unimplementedDoc UnionOrderKeyNotOutput = "a union order key other than an output column"
unimplementedDoc TypeWireUnlowered = "this type's wire"
unimplementedDoc (LoginPrincipalServesNothing l p) = "the login " <+> Quote (QName l.name) <+> "'s principal " <+> Quote (QName p.name) <+> ", which serves no program"
unimplementedDoc (ClaimOfNonScalarType k cs f) = "a claim of " <+> nonScalarDoc k <+> " type (" <+> Quote (QName (cs ++ "." ++ f)) <+> ")"
unimplementedDoc (CopiedNonScalar k c) = "a COPY of the " <+> nonScalarDoc k <+> " column " <+> Quote (QName c)
unimplementedDoc FirstWriterWinsReadBack = "a first-writer-wins insert's read-back"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unimplementedDoc FoundingKeyUnbound = "a write-once group's member written at a key no parameter, claim or input field gives"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc ArrayColumnReadBack = "a read-back column of an array type"
unimplementedDoc WriteOverParameterLimit = "a write of more than 100 parameters"
unimplementedDoc LoadServedByRoute = "a load served by an HTTP route"
unimplementedDoc SnapshotServedByEndpoint = "a snapshot served by an endpoint"
unimplementedDoc LoadServedByTool = "a load served by an MCP tool"
unimplementedDoc McpDoorTwoPrincipals = "an MCP door serving two principals on one login"
unimplementedDoc LoadAuditingSqlTool = "a load auditing an SQL tool"
unimplementedDoc PageServedByGet = "a page served by a GET route"
unimplementedDoc WriteServedByGet = "a write served by a GET route"
unimplementedDoc (LoweringExport d) = "lowering the " <+> KindWord d.declKind <+> " " <+> Quote (QName d.declName.name)
unimplementedDoc MigrationWithoutLoginContract = "migration without a login contract"
unimplementedDoc (LoginRepeated n) = "repeated login " <+> Quote (QName n)
unimplementedDoc BundleReadsUnresolved = "a coordinated migration whose installations' reads do not resolve against their publishers' next publications"
unimplementedDoc InstallationsReadEachOther = "installations that read each other (no order puts each publisher before its readers)"
unimplementedDoc RetainedLoginReadsLess = "keeping a login bound while its next generation no longer reads what its committed one reads"
unimplementedDoc PlanCommand = "grizzle plan (deciding the drafts against the running bindings)"
unimplementedDoc (ApplyingRelationRename f t) =
  "applying the rename " <+> Quote (QQual f) <+> " to " <+> Quote (QQual t)
unimplementedDoc (ApplyingColumnRename r f t) =
  "applying the rename " <+> Quote (QAttr r f) <+> " to " <+> Quote (QAttr r t)
unimplementedDoc (ChangingInstalled k key) =
  "changing the installed " <+> objKindDoc k <+> " " <+> joinDocs "." (map (Quote . QName) key) <+> " under its own key"
unimplementedDoc (ReplacingInstalled k key) =
  "replacing the installed " <+> objKindDoc k <+> " " <+> joinDocs "." (map (Quote . QName) key) <+> " by an object of another kind"
unimplementedDoc (DroppingRetainedDependency k key rk r) =
  "dropping the installed " <+> objKindDoc k <+> " " <+> joinDocs "." (map (Quote . QName) key) <+> " while " <+> objKindDoc rk <+> " "
    <+> joinDocs "." (map (Quote . QName) r) <+> ", kept for grizzle gc, depends on it"
unimplementedDoc (StatementOutsideTransaction (OpStopsTraffic k t)) =
  "a migration statement outside one transaction (op " <+> numBits k <+> " stops traffic on "
    <+> joinDocs "." (map (Quote . QName) t) <+> ")"
unimplementedDoc (StatementOutsideTransaction (OpLacksPrecondition k)) =
  "a migration statement outside one transaction (op " <+> numBits k <+> " lacks a precondition)"
unimplementedDoc (StatementOutsideTransaction (OpNamesNoLockSubject k)) =
  "a migration statement outside one transaction (op " <+> numBits k
    <+> " names no table for a lock subject)"
unimplementedDoc (StatementOutsideTransaction (OpLocksUnknownDomainHolders k)) =
  "a migration statement outside one transaction (op " <+> numBits k
    <+> " locks the unknown holders of a domain)"
unimplementedDoc (StatementOutsideTransaction (ForeignKeyDroppedAsConstraint t)) =
  "a migration statement outside one transaction (a foreign key of " <+> joinDocs "." (map (Quote . QName) t)
    <+> " dropped as a constraint)"
unimplementedDoc (StatementOutsideTransaction StopsTrafficTouchingRows) =
  "a migration statement outside one transaction (a transaction stops traffic while it touches rows)"
unimplementedDoc (StatementOutsideTransaction (OpValidatesUnadded k)) =
  "a migration statement outside one transaction (op " <+> numBits k
    <+> " validates a constraint never added)"
unimplementedDoc (StatementOutsideTransaction (OpLeavesNotValid k)) =
  "a migration statement outside one transaction (op " <+> numBits k
    <+> " leaves a constraint NOT VALID)"
unimplementedDoc (DenSeatFieldUnheld r n) =
  "den root " <+> Quote (QName r.text) <+> "'s exclusive seat over " <+> Quote (QName n.text)
    <+> ", a field its request does not hold (a derived root's seat reads its key fields)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
unimplementedDoc (DenIdleAtAdmission r) =
  "den root " <+> Quote (QName r.text) <+> "'s idle precondition at admission"
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc (DenRetryOnce k) =
  "den kind " <+> Quote (QName k.text) <+> "'s retry once while it fails with a value or finishes an exclusive root (its once end would owe a typed failure or a seat's release)"
unimplementedDoc (DenWaitsOnce k) =
  "den kind " <+> Quote (QName k.text) <+> "'s waits once while it fails with a value or finishes an exclusive root (its once end would owe a typed failure or a seat's release)"
unimplementedDoc (DenReadOfNonUnion t q) =
  "den task " <+> Quote (QName t.text) <+> "'s read of the query " <+> Quote (QName q.text) <+> ", whose body is no union of rules"
unimplementedDoc (DenSnapshotParameterUnbound t n p) =
  "den task " <+> Quote (QName t.text) <+> "'s read of the snapshot " <+> Quote (QName n.text) <+> " binding no " <+> Quote (QName p.text)
unimplementedDoc (DenSnapshotCountParam t n p) =
  "den task " <+> Quote (QName t.text) <+> "'s read of the snapshot " <+> Quote (QName n.text) <+> " counted by its parameter " <+> Quote (QName p.text)
unimplementedDoc (DenSpawnEachOfMissing e sq) =
  "den edge " <+> Quote (QName e.text) <+> "'s spawn of each of " <+> Quote (QName sq.text) <+> ", no sequence of its source's output"
unimplementedDoc (DenSpawnByArmUntagged e) =
  "den edge " <+> Quote (QName e.text) <+> "'s spawn by arm of an output with no tagged field"
unimplementedDoc (DenSpawnByArmOfOther e f) =
  "den edge " <+> Quote (QName e.text) <+> "'s spawn by arm of " <+> Quote (QName f.text) <+> ", not the output's tagged field"
unimplementedDoc (DenGivenTaggedField r f) =
  "den root " <+> Quote (QName r.text) <+> "'s given tagged field " <+> Quote (QName f.text)
unimplementedDoc (DenSequenceBinding k f) =
  "den kind " <+> Quote (QName k.text) <+> "'s input field " <+> Quote (QName f.text)
    <+> " bound by other than a whole sequence of its spawning site, or a sequence bound to a field that is not one"
unimplementedDoc (DenInputTaggedField k f) =
  "den kind " <+> Quote (QName k.text) <+> "'s input tagged field " <+> Quote (QName f.text)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
unimplementedDoc (DenCommitThroughLoad k u) =
  "den kind " <+> Quote (QName k.text) <+> "'s commit through the load " <+> Quote (QName u.text)
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unimplementedDoc (DenCommitStrata k u) =
  "den kind " <+> Quote (QName k.text) <+> "'s commit through " <+> Quote (QName u.text) <+> ", a program of strata or lets"
unimplementedDoc (DenCommitChangeReadsNoParameter k u r q) =
  "den kind " <+> Quote (QName k.text) <+> "'s commit through " <+> Quote (QName u.text) <+> ", whose change of " <+> Quote (QName r.text) <+> " reads no relation parameter " <+> Quote (QName q.text)
unimplementedDoc (DenCommitChangeUnguarded k u r) =
  "den kind " <+> Quote (QName k.text) <+> "'s commit through " <+> Quote (QName u.text) <+> ", whose change of " <+> Quote (QName r.text) <+> " den cannot guard by the claim's lease"
unimplementedDoc (DenCommitParameterOfEnd k u q) =
  "den kind " <+> Quote (QName k.text) <+> "'s commit through " <+> Quote (QName u.text) <+> ", whose parameter " <+> Quote (QName q.text)
    <+> " is one of the end's own"
unimplementedDoc (DenWriterOutsideLayer w) =
  "den flow writer " <+> Quote (QName w.text) <+> " outside its flow's schema layer"


cardinalityClaim : Cardinality -> Doc
cardinalityClaim One = "exactly one row"
cardinalityClaim AtLeastOne = "at least one row"
cardinalityClaim Many = "any number of rows"

cardinalityFaultDoc : CardinalityFault -> Doc
cardinalityFaultDoc NoPremise =
  "its parameters are the caller's, which prove no row exists; declare it many, or name the absence as a variant's arm"
cardinalityFaultDoc (PremiseNotRead r) =
  "its first atom is no read of " <+> qual r <+> ", the row its call holds; read it first, at its key"
cardinalityFaultDoc (PremiseKeyUnbound r) =
  "its parameters do not bind the key of " <+> qual r <+> ", the row its call holds; bind every key attribute to a parameter"
cardinalityFaultDoc BeyondOneRule =
  "it is no single rule (a union, an antijoin or semijoin, an aggregate, a nested or a recursive read); read one rule of atoms"
cardinalityFaultDoc SelectionBeyondEquality =
  "a conjunct beyond equalities of attributes and parameters may filter every row; state none, or declare it many"
cardinalityFaultDoc (Unreached r) =
  "no chain of inclusions from the row its call holds reaches " <+> qual r
    <+> " at every attribute the read binds it by; declare that inclusion, or read the relation that holds it (a derived relation, or its key) as an atom"
cardinalityFaultDoc (NotFixed r) =
  "the key of the row its call holds does not fix a row of " <+> qual r <+> "; bind its key, or declare it non-empty"
cardinalityFaultDoc NoRowEver =
  "its equalities contradict each other, so it answers no row"

||| One reason two generations' write functions cannot serve together.
public export
besideDoc : BesideConflict -> Doc
besideDoc (BesideNotRobust r) =
  "together they are not robust under READ COMMITTED: a counterflow link on " <+> Quote (QName r) <+> " lies on a dangerous cycle"
besideDoc (BesideRowCycle rs) =
  "together they take row locks of " <+> joinDocs ", " (map (Quote . QName) (neToList rs)) <+> " in a cycle, so they can deadlock"

||| A refusal's message, without its location: what Idris's macros report at their call.
public export
refusalDoc : RefusalKind -> Doc
refusalDoc (NotImplemented construct) = "this engine does not implement " <+> unimplementedDoc construct <+> " yet"
refusalDoc (NothingGiven what) = "nothing is given for " <+> emptySubjectDoc what <+> "; it needs at least one"
refusalDoc (InvalidLiteral what (IntegerOutsideSafeRange v)) =
  "the " <+> literalSiteDoc what <+> " " <+> Numeral v <+> " is outside the safe integer range -(2^53 - 1) to 2^53 - 1; write it as an exact value"
refusalDoc (InvalidLiteral what (NotPositive v)) =
  "the " <+> literalSiteDoc what <+> " " <+> Numeral v <+> " is not positive; write a count of at least 1"
refusalDoc (InvalidLiteral what (NotADecimal t)) =
  "the " <+> literalSiteDoc what <+> " " <+> Shown t <+> " is no decimal: write an optional minus, digits, and an optional point and digits"
refusalDoc (InclusionDependencyArity from to) =
  "the sides of this inclusion dependency name " <+> numNat from <+> " and " <+> numNat to <+> " attributes; they need one arity"
refusalDoc (UnknownDeclaration k n near) = "no " <+> KindWord k <+> " is named " <+> quoted n <+> nearest near
refusalDoc (PartialOperation op pre) =
  quoted op <+> " is defined only where " <+> preconditionDoc pre <+> ", which nothing here proves; guard the operand, or give it a type that holds it"
refusalDoc (NameTooLong n) =
  Shown n <+> " is " <+> numNat (utf8Length n) <+> " bytes; PostgreSQL keeps at most 63 bytes of a name, so shorten it"
refusalDoc (ReservedName (SystemColumn c)) = quoted (systemColumnName c) <+> " is a PostgreSQL system column's name, which no attribute may take; rename the attribute"
refusalDoc (DeclaredTwice k n first) =
  KindWord k <+> " " <+> qual n <+> " is declared twice: first in schema layer " <+> Quote (QSchema first) <+> "; rename one"
refusalDoc (PositionOwnership r PositionUnowned) =
  "a position attribute of " <+> qual r <+> " that no dense sequence, sequence or hierarchy written as its position owns; declare its owner"
refusalDoc (PositionOwnership r PositionOwnedTwice) =
  "a position attribute of " <+> qual r <+> " that two constraints own; keep one"
refusalDoc (PositionOwnership r PositionOwnerOverUnpositioned) =
  "a dense sequence written as a position over an attribute of " <+> qual r <+> " not written as a position; write the attribute as a position"
refusalDoc (TypeNameShared n first second) =
  KindWord second <+> " " <+> qual n <+> " would print the PostgreSQL type of the " <+> KindWord first <+> " "
    <+> qual n <+> " of its schema layer; rename one"
refusalDoc (UnknownBaseLayer b) = "extends schema layer " <+> quoted b <+> ", which the description does not hold; declare it, or drop it from the bases"
refusalDoc (PrivateAcrossInstallations r p rel) =
  "the installation " <+> quoted r <+> " reads " <+> qual rel <+> " of the installation " <+> quoted p
    <+> ", which publishes no such relation to it; read what " <+> quoted p <+> " publishes, or have it publish this"
refusalDoc (NotARecipient r who p rel) =
  "the installation " <+> quoted p <+> " publishes " <+> qual rel <+> ", but not to " <+> quoted r <+> "'s principal "
    <+> quoted who <+> "; read it as a recipient, or have " <+> quoted p <+> " publish it to that principal"
refusalDoc (PublishedDomainChanged r p rel a) =
  "the installation " <+> quoted r <+> " reads " <+> quoted a <+> " of " <+> qual rel <+> " published by " <+> quoted p
    <+> ", which the publication does not hold at that domain; repair the read, or the publication, in one plan"
refusalDoc (PublishedDefinitionChanged r p rel old now) =
  qual rel <+> " pinned at " <+> quoted (digestHex old) <+> "; " <+> Quote (QSchema p) <+> " publishes " <+> quoted (digestHex now)
    <+> ": once its heading and key read as " <+> Quote (QSchema r) <+> " needs, set " <+> Quote (QSchema r)
    <+> "'s import of it to pinnedDigest " <+> Shown (digestHex now) <+> " (or to sameBundle, this build's definition), then generate again, which writes it to "
    <+> EngineText ("publications/" ++ p.schemaText ++ ".json")
refusalDoc (PublishedKeyUnused r p rel) =
  "the installation " <+> quoted r <+> " binds attributes of " <+> qual rel <+> " published by " <+> quoted p
    <+> " that are no key of the publication; bind a key it publishes"
refusalDoc (PublicationHoldsNoKey pub rel) =
  "the publication " <+> qual pub <+> " projects no key of " <+> qual rel
    <+> ", so a recipient could not tell its rows apart; publish every attribute of one of its keys"
refusalDoc (CannotRepublishImport pub rel) =
  "the publication " <+> qual pub <+> " publishes " <+> qual rel
    <+> ", which this installation imports; publish only a relation this installation holds, or have its publisher publish it"
refusalDoc (CannotImportSelf i) =
  "the installation " <+> Quote (QSchema i) <+> " publishes to or imports from itself; read the relation directly"
refusalDoc (ImportNotHeld rel WrittenTo) =
  qual rel <+> " is imported: its rows are its publisher's, so no program of this installation writes it; write it in its publisher"
refusalDoc (ImportNotHeld rel Constrained) =
  qual rel <+> " is imported: its rows are its publisher's, so no integrity constraint of this installation holds over it; state it in its publisher"
refusalDoc (PublisherNotInRequest r p) =
  "the installation " <+> Quote (QSchema r) <+> " imports from " <+> Quote (QSchema p)
    <+> ", which this request does not hold; generate or plan both installations in one request"
refusalDoc (NotAUserName n f) =
  Shown n <+> " is not a name: " <+> nameFaultDoc f
    <+> "; a name is ASCII letters and digits, a letter first, in runs joined by single underscores, at most 63 bytes"
refusalDoc (DerivedNameTooLong d n) =
  quoted n <+> ", the name PostgreSQL gets for " <+> quoted d <+> ", is " <+> numNat (utf8Length n)
    <+> " bytes; PostgreSQL keeps at most 63 bytes of a name, so shorten " <+> quoted d
refusalDoc (UnreachableLayer l) =
  "the installation lists the schema layer " <+> quoted l <+> ", which its root does not reach through its bases; drop it, or make a base of it"
refusalDoc (LayerCycle cyc) =
  "schema layers extend each other in a cycle: " <+> joinDocs " -> " (map (\l => Quote (QSchema l)) (neToList cyc)) <+> "; drop one base of the cycle"
refusalDoc (UnknownAttribute r a near) = qual r <+> " has no attribute " <+> quoted a <+> nearest near
refusalDoc (DuplicateAttribute r a) = qual r <+> " names the attribute " <+> quoted a <+> " twice; drop the second"
refusalDoc (AttributeNotCallerWritten r a) =
  "the attribute " <+> quoted a <+> " of " <+> qual r <+> " is not the caller's to give: the engine fills it; drop it from the write"
refusalDoc (RelationNotMutable r) =
  qual r <+> " is not mutable, so its rows cannot be updated or deleted; declare it mutable, or write new rows"
refusalDoc (TypeMismatch expected found) =
  "expected a value of type " <+> Quote (QSpelling expected) <+> ", found " <+> Quote (QSpelling found)
refusalDoc (LiteralOutsideRefinement r lit) = "the literal " <+> Shown lit <+> " is not a value of " <+> qual r
refusalDoc (LiteralNotNfc lit) =
  "the literal " <+> Shown lit <+> " is not in Unicode Normalization Form C; write it normalized (grizzle never normalizes)"
refusalDoc (PatternRefused pat (MkPatternFault off span reason)) =
  Shown (substr off span pat) <+> " at code point " <+> numNat off <+> " of the pattern " <+> Shown pat <+> ": " <+> patternReasonDoc reason
refusalDoc (ResourceBound kind actual limit _) =
  "a statement of this program takes " <+> numNat actual <+> " " <+> resourceDoc kind
  <+> ", past the bound of " <+> numNat limit <+> "; split it or shrink it"
refusalDoc (ConnectionsPastLimit n _) =
  "a login of " <+> Numeral n <+> " connections passes the " <+> Numeral pgMaxConnLimit <+> " a role's CONNECTION LIMIT holds (an int4); declare fewer"
refusalDoc (NumericTypmodOutOfRange p s) =
  "numeric(" <+> Numeral p <+> ", " <+> Numeral s <+> ") is not a PostgreSQL type: precision is 1 to 1000 and scale -1000 to 1000"
refusalDoc (TransactionTimeNotTimestamp r a) =
  quoted a <+> " of " <+> qual r <+> " is written as the transaction time, the database's commit clock: a timestamp, or epoch microseconds in an int8 or a refinement over one; declare it so"
refusalDoc (StampNotMicros r a) =
  "the attribute " <+> quoted a <+> " of " <+> qual r <+> " is written as a stamp, which holds microseconds since the Unix epoch on the database's clock: declare it int8 or a refinement over int8"
refusalDoc (PredecessorNotNatural r a) =
  "a predecessor term reads the attribute " <+> quoted a <+> " of " <+> qual r <+> ", whose type is not natural; a predecessor is a natural attribute's value less one (a refinement over natural is refused: its predecessor need not be of its type)"
refusalDoc (StampOutsideKey r a) =
  "the stamp " <+> quoted a <+> " of " <+> qual r <+> " is carried by no inclusion, so it is a clock, and a clock stands in its relation's primary key after the columns it orders"
refusalDoc (StampChildless r a) =
  "the stamp " <+> quoted a <+> " of " <+> qual r <+> " is a clock first in its primary key: a clock stands after at least one column, the child it orders"
refusalDoc (StampUnreached r a) =
  "the stamp " <+> quoted a <+> " of " <+> qual r <+> " is carried by inclusions that reach no one parent stamp at one key (none, two clocks or keys, or a cycle)"
refusalDoc (StampClockDisagrees r a) =
  "the stamp " <+> quoted a <+> " of " <+> qual r <+> " is of a clock another stamp holds at another domain or key types"
refusalDoc (WatchReadsClock w) =
  "the watch " <+> qual w <+> " reads the transaction time: time passing is no change a write makes, so no change would wake it; watch a read of stored rows"
refusalDoc (WatchCallsFunction w f) =
  "the watch " <+> qual w <+> " calls the function " <+> quoted f <+> ", whose body reads relations its plan does not show; watch a read that states them"
refusalDoc (PatternTooCostly pat (PastStackFloor d _)) =
  "the pattern " <+> Shown pat <+> " compiles along a path of " <+> Numeral d <+> " repeated items, past the " <+> Numeral pgAreMaxDepth.bound
    <+> " a write compiles at PostgreSQL's smallest stack setting; lower its counts"
refusalDoc (PatternTooCostly pat (PastCompileBudget ns _)) =
  "the pattern " <+> Shown pat <+> " costs a write " <+> Numeral ns <+> " nanoseconds to compile, past the " <+> Numeral pgAreCompileBudgetNs
    <+> " nanoseconds one pattern may take; lower its repeat counts"
refusalDoc (RefinementNotValueLocal r reads) =
  "the refinement type " <+> qual r <+> "'s predicate reads " <+> foreignReadDoc reads
    <+> ", which its value is not; a refinement's predicate is an immutable predicate over its checked value alone"
refusalDoc PatternOutsideParameter =
  "a caller pattern is the type of a parameter or of a relation parameter's attribute alone, never stored; declare it there"
refusalDoc (RangeEndpointUnranged t) =
  "a range over " <+> Spelled t <+> ", which PostgreSQL ranges no built-in range type over; a range's endpoint is int4,"
    <+> " int8, numeric, date, timestamp or a refinement over one"
refusalDoc (CaseArmsMismatch s (UnknownArm a)) =
  "the case names the arm " <+> quoted a <+> ", which the sum " <+> qual s <+> " has not"
refusalDoc (CaseArmsMismatch s (RepeatedArm a)) =
  "the case names the arm " <+> quoted a <+> " of " <+> qual s <+> " twice; name each arm once"
refusalDoc (CaseArmsMismatch s (MissingArms as)) =
  "the case over " <+> qual s <+> " names no arm for " <+> joinDocs ", " (map quoted (neToList as))
    <+> "; name every arm, so no value takes another arm's"
refusalDoc (ConstantLookup r NotAConstant) =
  qual r <+> " is no constant relation; constantAt and constantHas read a relation of constant tuples (g.constant)"
refusalDoc (ConstantLookup r (KeyArity k n)) =
  "the lookup in " <+> qual r <+> " states " <+> numNat n <+> " key terms; its key has " <+> numNat k <+> " attributes"
refusalDoc (ConstantLookup r KeyAbsent) =
  "no tuple of " <+> qual r <+> " holds this key, so constantAt has no attribute to yield; test it with constantHas"
refusalDoc (ConstantLookup r KeyUnproved) =
  "constantAt in " <+> qual r <+> " yields the attribute of its key's tuple only where the key is proved held: a literal"
    <+> " key a tuple holds, or the key attributes of one atom over " <+> qual r <+> "; test any other key with constantHas"
refusalDoc (NotASum t) =
  "a sum's tag, arm attribute or case reads a term of " <+> Spelled t <+> ", which is no sum type; apply it to a sum"
refusalDoc (ArmNotDeclared s a) = "the sum " <+> qual s <+> " declares no arm " <+> Shown a
refusalDoc (SumArmRepeated s a) = "the sum " <+> qual s <+> " declares the arm " <+> quoted a.text <+> " twice; drop the second"
refusalDoc (SumFieldNamedTag s a) =
  "the arm " <+> quoted a.text <+> " of the sum " <+> qual s <+> " has a field named " <+> quoted "tag"
    <+> ", the name its value's arm is read by; rename the field"
refusalDoc (SumArmNotATag s t a) =
  "the arm " <+> quoted a.text <+> " of the sum " <+> qual s <+> " is tagged by no value of its tags enumeration " <+> qual t
    <+> "; tag each arm by one of its values"
refusalDoc (SumTagWithoutArm s t v) =
  "the value " <+> quoted v.text <+> " of " <+> qual t <+> ", the sum " <+> qual s <+> "'s tags, tags no arm of it; declare its arm"
refusalDoc (SumNestsItself s []) =
  "an arm of the sum " <+> qual s <+> " holds a field of " <+> qual s <+> " itself, so no value of it is finite; hold the inner value in a relation of its own"
refusalDoc (SumNestsItself s (t :: ts)) =
  "an arm of the sum " <+> qual s <+> " holds, through " <+> joinDocs ", " (map qual (t :: ts)) <+> ", a field of " <+> qual s
    <+> " itself, so no value of it is finite; hold the inner value in a relation of its own"
refusalDoc (OverlapNotRange r a) =
  "the overlap term " <+> quoted a <+> " of " <+> qual r <+> " reads an attribute that is no range; only a range's values overlap"
refusalDoc (RangeOverNonInterval r) =
  "a range of " <+> qual r <+> " holds every value between its bounds, but " <+> qual r <+> "'s predicate is no interval"
    <+> " of its value; state it as bounds on its value (<, <=, >, >=, = or between a literal), joined by and"
refusalDoc (ComputeAtTypes fn args) =
  "no " <+> EngineText fn <+> " takes (" <+> joinDocs ", " (map Spelled args) <+> "); give its arguments the types its signature names"
refusalDoc ShardCountNotLiteral = "a shard's count is an int4 literal; write the number of shards as one"
refusalDoc (ShardCountOutOfRange n) = "a shard's count is 1 to 2147483647, not " <+> Numeral n
refusalDoc ShardNothingToShard = "a shard has nothing to shard by; give it at least one argument after its count"
refusalDoc (WatchFreshnessNotPositive w) =
  "the watch " <+> qual w <+> "'s freshnessMillis is not positive; a watch is re-read at most every positive count of milliseconds"
refusalDoc (VectorDimensionsOutOfRange d) = "vector(" <+> Numeral d <+> ") is not a type: dimensions are 1 to 16000"
refusalDoc (KeyTooWide r a bytes limit _) =
  "a key entry of " <+> qual r <+> " can take " <+> numBits bytes <+> " bytes, past the btree limit of " <+> numBits limit
    <+> " because of " <+> quoted a <+> "; bound its bytes, or key by an explicit SHA-256 digest of it"
refusalDoc (TextBesideRefused (BesideFieldUnsized j)) =
  "the byte bound beside fields sizes no text: field " <+> Numeral (cast j) <+> " has no byte bound an index entry holds; bound it"
refusalDoc (TextBesideRefused (BesideNoRoom bytes limit)) =
  "the byte bound beside fields sizes no text: they take " <+> numBits bytes <+> " bytes of a btree entry of at most "
    <+> numBits limit <+> " with a text of one byte; key by fewer or narrower fields"
refusalDoc (TextBesideRefused BesideOverBytea) =
  "a byte string's bound is a count of bytes; a bound beside fields (keyTextBytes) sizes a text"
refusalDoc (UnboundedKeyText r a) =
  "the key of " <+> qual r <+> " holds the text " <+> quoted a <+> ", which has no byte bound; give it one, or key by an explicit SHA-256 digest of it"
refusalDoc (KeyRepeatsAttribute r a) = "the key of " <+> qual r <+> " names " <+> quoted a <+> " twice; drop the second"
refusalDoc (DerivedKeyNotImplied r k cs) =
  "the key (" <+> quotedNames (neMap (.text) k) <+> ") of " <+> qual r <+> " is no key its body proves; key it by "
    <+> joinDocs " or " (map (\c => "(" <+> quotedNames (neMap (.text) c) <+> ")") (neToList cs))
refusalDoc (TupleRefutedByBody c r) =
  "the tuple constraint " <+> qual c <+> " never holds: a row of " <+> qual r <+> ", whose rows are constants, breaks it"
refusalDoc (KeyTooManyAttributes r n limit _) =
  "the key of " <+> qual r <+> " has " <+> numBits n <+> " attributes; an index holds at most " <+> numBits limit <+> ", so key by fewer"
refusalDoc (UndigestedText r a) =
  "a read binds the text " <+> quoted a <+> " of " <+> qual r <+> " by equality, but it has no byte bound, " <+> qual r
    <+> " declares no digest of it and the read binds no key; declare a SHA-256 digest field beside it and read by it"
refusalDoc (CardinalityUnproved q c f) =
  qual q <+> " claims " <+> cardinalityClaim c <+> " but " <+> cardinalityFaultDoc f
refusalDoc (UndeclaredScan p r) =
  qual p <+> " reads " <+> qual r <+> " whole: it binds no key or index prefix of " <+> qual r <+> ", so every row is read; bind one, or declare "
    <+> qual r <+> " among the program's scans, which states that cost"
refusalDoc (UnusedScan p r) =
  qual p <+> " declares a scan of " <+> qual r <+> " but reads no row of it whole: each of its reads of " <+> qual r
    <+> " binds a key or an index prefix, or it reads none; delete the declaration"
refusalDoc (InclusionDependencyUnindexed from to) =
  "the inclusion dependency from " <+> qual from <+> " to " <+> qual to <+> " names attributes no key of " <+> qual to <+> " covers; declare that key"
refusalDoc (InclusionDependencyTypes from to a) =
  "the inclusion dependency from " <+> qual from <+> " to " <+> qual to <+> " pairs " <+> quoted a <+> " with an attribute of another type; give both one type"
refusalDoc (ConstraintCheckNotIncremental c program) =
  declDoc program <+> " cannot check " <+> qual c <+> " incrementally: its violation query has no delta in this program; restate the constraint"
refusalDoc (PositionRefused r a rule) = "the position " <+> quoted a <+> " of " <+> qual r <+> " " <+> positionRuleDoc rule
refusalDoc (ComputedNotRowLocal r a reads) =
  "the computed attribute " <+> quoted a <+> " of " <+> qual r <+> " reads " <+> foreignReadDoc reads
    <+> ", which its row's stored attributes do not hold; a computed attribute is an immutable term over its own row's other attributes"
refusalDoc (ArmCheckNotRowLocal s a reads) =
  "the check of the arm " <+> quoted a.text <+> " of the sum " <+> qual s <+> " reads " <+> foreignReadDoc reads
    <+> ", which its arm does not hold; an arm's check is an immutable predicate over its own fields"
refusalDoc (TupleNotRowLocal c reads) =
  "the tuple constraint " <+> qual c <+> " reads " <+> foreignReadDoc reads
    <+> ", which its row does not hold; a tuple constraint is an immutable predicate over its own row's attributes"
refusalDoc (KeyOutsideLockGroup r g) =
  "the key of " <+> qual r <+> " does not lead with the key of its lock group " <+> quoted g <+> "; lead the key with the lock group's key"
refusalDoc (TwoMembersOneKey r) = "two members of this write write " <+> qual r <+> " by its key; make them one"
refusalDoc (BranchesMayOverlap r i j) =
  "branches " <+> Numeral (natToInteger i) <+> " and " <+> Numeral (natToInteger j) <+> " of this change to " <+> qual r
    <+> " may write one key in one call: give one a semijoin and the other an antijoin of one source under one binding, each over parameters, claims or literals"
refusalDoc (ExpectedConflictRefused c ExpectedTwice) = "the expected conflict " <+> qual c <+> " is named twice; name it once"
refusalDoc (ExpectedConflictRefused c NoConflict) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  "the expected conflict " <+> qual c <+> " is no key or inclusion, so no write meets it as a conflict; expect a key or an inclusion"
=======
  "the expected conflict " <+> qual c <+> " is no unique key: a write answers only a key's unique violation as an arm, rolled back whole; expect a key, or let this constraint refuse"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  "the expected conflict " <+> qual c <+> " is no unique key: a write answers only a key's unique violation as an arm, rolled back whole; expect a key, or let this constraint refuse"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  "the expected conflict " <+> qual c <+> " is no unique key: a write answers only a key's unique violation as an arm, rolled back whole; expect a key, or let this constraint refuse"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
refusalDoc (ExpectedConflictRefused c NoChangeMeets) =
  "no change of this program writes where " <+> qual c <+> " can be met; drop its expected entry"
refusalDoc (ExpectedConflictRefused c (ArmOverlaps arm other j)) =
  "the arm " <+> named arm <+> " answers both " <+> qual c <+> " and " <+> qual other
    <+> ", which change " <+> Shown (show j) <+> " can meet alike; give each its own arm"
refusalDoc (ExpectedConflictRefused c ExpectedArmCommitted) =
  "the expected conflict " <+> qual c <+> "'s arm takes the tag of a call that commits stating no arm; name it otherwise"
refusalDoc (OutcomeArmRefused a OutcomeArmTwice) = "the outcome arm " <+> quoted (userNameText a) <+> " is named twice, as an outcome arm or an expected conflict; name each outcome once"
refusalDoc (OutcomeArmRefused a (ArmRowsOf rel)) =
  "the outcome arm " <+> quoted (userNameText a) <+> " may yield two rows: its parameters and literals do not fix its row of " <+> qual rel <+> " by a key; bind that key"
refusalDoc (OutcomeArmRefused a ArmRowsUnfixed) =
  "the outcome arm " <+> quoted (userNameText a) <+> " may yield two rows: no key fixes its rows; read one rule whose parameters bind a key of every relation it reads"
refusalDoc (OutcomeArmRefused a LastArmPartial) =
  "the last outcome arm " <+> quoted (userNameText a) <+> " may yield no row; the last arm is total: a constant row, or an aggregate of no grouping"
refusalDoc (OutcomeArmRefused a ArmNotFlat) = "the outcome arm " <+> quoted (userNameText a) <+> " is nested or paged; an arm's fields are one flat row"
refusalDoc (OutcomeArmRefused a ArmNamedCommitted) = "the outcome arm " <+> quoted (userNameText a) <+> " takes the tag of a call that states no arm; name it otherwise"
refusalDoc (OutcomeArmRefused a (ArmFieldIsReadBack f)) =
  "the outcome arm " <+> quoted (userNameText a) <+> " has a field " <+> quoted (userNameText f) <+> ", which a read-back of this program is named; a call answers both side by side, so name one otherwise"
refusalDoc (AddedNotInserted r) =
  "this reads the tuples the call added to " <+> qual r <+> ", but no change before the read inserts into it; read " <+> qual r <+> " itself, or insert into it in an earlier stratum"
refusalDoc (NotRobust ws) =
  "these writes are not robust against READ COMMITTED (a dangerous cycle in their summary graph): " <+> joinDocs ", " (map qual (neToList ws))
    <+> "; put their relations in one lock group"
refusalDoc (AccessRefused role program reason) = declDoc program <+> " of " <+> declDoc role <+> " " <+> accessDoc reason
refusalDoc (ClaimNotDeclared c claim) = "the claims " <+> quoted c <+> " hold no claim " <+> quoted claim <+> "; declare it in " <+> quoted c
refusalDoc (ClaimArmRefused c (ArmUnknownAttribute a x)) =
  "the arm " <+> quoted a.text <+> " of the claims " <+> quoted c.text <+> " names " <+> quoted x.text <+> ", which the claims do not declare; declare it among their attributes"
refusalDoc (ClaimArmRefused c (AttributeInNoArm x)) =
  "no arm of the claims " <+> quoted c.text <+> " carries " <+> quoted x.text <+> ", so no token decodes it; name it in an arm or drop it"
refusalDoc (ClaimArmRefused c (ArmNamedTwice a)) =
  "the claims " <+> quoted c.text <+> " name the arm " <+> quoted a.text <+> " twice; name each arm once"
refusalDoc (ClaimArmRefused c (ArmUnreachable a b)) =
  "the arm " <+> quoted a.text <+> " of the claims " <+> quoted c.text <+> " is never decoded: every token it would decode decodes the earlier arm " <+> quoted b.text
    <+> " first; put the arm carrying more attributes first"
refusalDoc (ClaimArmRefused c ArmAttributeReserved) =
  "the claims sum " <+> quoted c.text <+> " declares an attribute " <+> quoted "arm" <+> ", the name a sum holds its decoded arm's name by; rename the attribute"
refusalDoc (ArmClaimOutsideConjunct c x) =
  "the claim " <+> quoted (c.text ++ "." ++ x.text) <+> " is carried by some arms only, so it is read only as one side of an equality conjunct (directly, or through lowerAscii or lowercase), false outside its arms; compare it there, or read a claim every arm carries"
refusalDoc (ClaimsNotHeld holder c) =
  declDoc holder <+> " reads the claims " <+> qual c <+> ", which it does not hold; name them in its principal's claims, or read claims it holds"
refusalDoc (EndpointProgramOutsidePrincipal e pr p) =
  declDoc e <+> " calls " <+> declDoc p <+> ", which its principal " <+> declDoc pr <+> " does not name; name it in the principal's reads or updates, or call another"
refusalDoc (EndpointPrincipalNotInLogin e pr l) =
  declDoc e <+> " answers for " <+> declDoc pr <+> ", which its login role " <+> declDoc l <+> " does not hold; grant the principal to the login, or use one it holds"
refusalDoc (RoutePath e p (PathParamUnknown n)) =
  declDoc e <+> "'s path names " <+> Shown n.text <+> ", which is no parameter of " <+> declDoc p <+> "; name one of its parameters, or a literal segment"
refusalDoc (RoutePath e p (PathParamNotScalar n)) =
  declDoc e <+> "'s path binds " <+> Shown n.text <+> ", a relation parameter of " <+> declDoc p <+> ", which only a body carries; bind it by a POST's body"
refusalDoc (RoutePath e p (PathParamTwice n)) =
  declDoc e <+> "'s path binds " <+> Shown n.text <+> " of " <+> declDoc p <+> " twice; bind each parameter once"
refusalDoc (RoutePath e p (GetParamUnbound n)) =
  declDoc e <+> "'s GET leaves " <+> Shown n.text <+> " of " <+> declDoc p <+> " unbound, and a GET has no body; bind it in the path, or use a POST"
refusalDoc (SqlToolRefused e t SqlToolNamedTwice) =
  declDoc e <+> "'s SQL tool " <+> Shown t.text <+> " has another tool's name; name each tool of an endpoint once"
refusalDoc (McpRefused e f) = mcpDoc e f
refusalDoc (SqlToolRefused e t (SqlToolAuditUnshaped p)) =
  declDoc e <+> "'s SQL tool " <+> Shown t.text <+> " is audited by " <+> declDoc p
    <+> ", which is no update program taking one relation of one text attribute (the call's statements); audit it by one that is"
refusalDoc (MutableUnderWriteOnceGroup r g) =
  qual r <+> " is mutable under the write-once lock group " <+> qual g <+> ", whose first insert of a key is its only one; declare it insert-only"
refusalDoc (ErasureRefused f) = erasureDoc f
refusalDoc (BoundQueryRefused q f) = "the bound query " <+> named q <+> " " <+> boundQueryDoc f
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
refusalDoc (PositionedUnbounded f) = "this positioned page " <+> positionedDoc f <+> ": a position is read in O(log n + k) only from a rank index of one stored relation's rows within its equalities"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
refusalDoc (PositionedUnbounded f) = "this positioned page " <+> positionedDoc f <+> ": a position is read in O(log n + k) only from a rank index of one stored relation's rows within its equalities"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
refusalDoc (PositionedUnbounded f) = "this positioned page " <+> positionedDoc f <+> ": a position is read in O(log n + k) only from a rank index of one stored relation's rows within its equalities"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
refusalDoc (PsqlReadClaimBound p r c field) =
  declDoc p <+> " reads " <+> qual r <+> " bound to the claim " <+> quoted (c.name ++ "." ++ userNameText field)
    <+> ", and a psql login holds no verified claim, so no psql entry reads it; give the psql login a principal that reads whole relations"
refusalDoc (PolicyRefused p r DeadPolicy) =
  declDoc p <+> " holds a policy over " <+> qual r <+> ", which no program its logins serve touches and no psql login of it reads, so it would grant nothing; delete the policy"
refusalDoc (PolicyRefused p r (BesideScope n)) =
  declDoc p <+> " holds a policy over " <+> qual r <+> ", which its scope rule over " <+> qual n <+> " already reaches (it holds an attribute of that refinement); delete the policy"
refusalDoc (PolicyRefused p r (ScopeSourceNotKey m a)) =
  declDoc p <+> " scopes through " <+> qual m <+> " by " <+> quoted a.text <+> ", which is not that relation's whole key, so one claim could reach many values; map by its key"
refusalDoc (PolicyRefused p r (ScopeTypeMismatch n w)) =
  declDoc p <+> " scopes " <+> qual n <+> " by " <+> scopeValueDoc w <+> ", which is not of the type the rule compares it at"
refusalDoc (PolicyRefused p r (OpenBesideScope l n)) =
  declDoc p <+> " opens the layer " <+> quoted l.schemaText <+> ", whose relation " <+> qual r <+> " holds an attribute of " <+> qual n <+> ", which its scope rule reaches; a scoped relation is never opened: take the layer out of the opens"
refusalDoc (ReleaseRefused p r ReleaseOfBase) =
  declDoc p <+> " releases " <+> qual r <+> ", a base relation; a base relation is read through a policy, and only a derived relation is released"
refusalDoc (ReleaseRefused p r ReleaseBesidePolicy) =
  declDoc p <+> " releases " <+> qual r <+> ", which its Read policy already reads; state one: the policy or the release"
refusalDoc (ReleaseRefused p r (GuardedReleaseWrites w)) =
  declDoc p <+> " releases " <+> qual r <+> " guarded, yet writes " <+> qual w
    <+> ", which its body reads, so its writes could probe the rows the release hides; release it interactive, or write nothing it reads"
refusalDoc (ReleaseRefused p r (GatedUnderPsql cs)) =
  declDoc p <+> " releases " <+> qual r <+> gatedBy cs
    <+> ", and a psql login reads its reads; a psql caller states its own claims, so no psql entry reads a gated relation: read it through a program, or take the principal off the psql login"
  where
    gatedBy : List QualName -> Doc
    gatedBy [] = " under a gate"
    gatedBy (c :: cs') = " under a gate reading the claims " <+> foldl (\d, q => d <+> ", " <+> qual q) (qual c) cs'
refusalDoc (FlowRefused flow r) = "the flow " <+> quoted flow.text <+> ": " <+> flowDoc r
refusalDoc (RequestOfNoRoot h r) =
  quoted h.text <+> " names the root " <+> quoted r.text <+> "'s request, which no flow of its layer declares"
refusalDoc (RequestSequenceOfNoField h r fld) =
  quoted h.text <+> " names the request sequence " <+> quoted fld.text <+> " of the root " <+> quoted r.text
    <+> ", which is no sequence field of its given input"
refusalDoc (DropNotAuthorized (MkTarget (RelTarget r))) =
  "the next snapshot loses " <+> qual r <+> "; name it with --drop to drop it"
refusalDoc (DropNotAuthorized (MkTarget (AttrTarget r a))) =
  "the next snapshot loses the attribute " <+> quoted a <+> " of " <+> qual r <+> "; name it with --drop to drop it"
refusalDoc (DropUnused t) = "--drop " <+> anyTarget t <+> " names nothing this migration drops; drop the flag"
refusalDoc (FillUnused c) = "--fill " <+> target c <+> " names no attribute this migration adds; drop the flag"
refusalDoc (RetireUndeclared n cs) =
  "this generation's write functions cannot serve beside the committed ones: "
    <+> joinDocs "; " (map besideDoc (neToList cs))
    <+> "; declare the committed generation's retirement in the configuration's retirements, { root: <this installation>, ordinal: "
    <+> numNat n <+> " }, so its bindings drain before this folder serves"
refusalDoc (RetireStale d n) =
  "this installation's retirements entry names generation " <+> numNat d <+> ", but the committed generation is " <+> numNat n
    <+> "; name " <+> numNat n <+> " or remove the entry"
refusalDoc (RetireUnused d NoCommittedGeneration) =
  "this installation's retirements entry names generation " <+> numNat d <+> ", but it has no committed generation; remove the entry"
refusalDoc (RetireUnused d ServesCommittedContract) =
  "this installation's retirements entry names generation " <+> numNat d
    <+> ", but this folder serves the committed contract, which retires its predecessor by itself; remove the entry"
refusalDoc (RetireUnused d GenerationsRunTogether) =
  "this installation's retirements entry names generation " <+> numNat d
    <+> ", but this generation's write functions serve beside the committed ones, so both stay accepted; remove the entry"
refusalDoc (StepUnserved p u) =
  "the step calls " <+> quoted p.text <+> " as " <+> quoted u.userNameText <+> ", but no write program of this installation by that name is called by that principal; name a write program the principal calls"
refusalDoc (StepArity p n k) =
  "the step gives " <+> quoted p.text <+> " " <+> numNat k <+> " arguments, but it takes " <+> numNat n <+> "; encode the step's input by the program's own codec"
refusalDoc (StepEmpty p) =
  "the step calls " <+> quoted p.text <+> " on no row, which changes nothing; remove the step"
refusalDoc (AuthorizationNameTwice m t) =
  anyTarget (memberTarget m t) <+> " is given twice among the " <+> keyDoc (memberKey m) <+> "; give it once"
refusalDoc (AuthorizationConflict c) = conflictDoc c
refusalDoc (RenameToItself t) = "--rename renames " <+> anyTarget t <+> " to itself; drop it"
refusalDoc (AuthorizationMalformed m) = "this authorization is malformed: " <+> malformedDoc m
refusalDoc (CrossRefused f) = crossDoc f
refusalDoc (AccumulatorOwnership r a AccumulatorUnowned) =
  "the accumulated attribute " <+> quoted a.text <+> " of " <+> qual r <+> " is named by no fold; name it in its fold's step or end, or write it otherwise"
refusalDoc (AccumulatorOwnership r a AccumulatorOwnedTwice) =
  "the accumulated attribute " <+> quoted a.text <+> " of " <+> qual r <+> " is named by two folds; an accumulator holds one fold's running value"
refusalDoc (FamilyRefused f rule) = familyDoc f rule
refusalDoc (SchemaModuleShared m a b) =
  "the schema module " <+> EngineText m.text <+> " exports declarations of both installations " <+> EngineText a.text <+> " and " <+> EngineText b.text
    <+> "; its generated module is one installation's: give each installation its own schema module"
refusalDoc (SnapshotUnreadable e) =
  "the committed snapshot does not read here: expected " <+> EngineText e <+> "; restore it from the migration that wrote it"
refusalDoc (FillNotScalar c) = "--fill " <+> target c <+> " gives an object or an array; a fill is one string, integer or boolean"
refusalDoc (RenameAcrossClasses from to _) =
  "--rename " <+> target from <+> "=" <+> target to <+> " renames across classes (a relation and an attribute); rename within one class"
refusalDoc (RenameAcrossRelations r a s b _) =
  "--rename " <+> target (AttrTarget r a) <+> "=" <+> target (AttrTarget s b)
    <+> " renames an attribute into another relation; rename it within its relation"


||| A refusal's message.
public export
refusalMessage : Refusal -> Doc
refusalMessage r = refusalDoc (kind r)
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
