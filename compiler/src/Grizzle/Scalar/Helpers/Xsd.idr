||| is_xsd_pattern(pattern text) -> bool: whether a text is a string of XML Schema 1.0's regExp production (Part 2,
||| Appendix F), as a reader of that grammar decides it: the same grammar, no bound on a count or on nesting.
|||
||| The grammar is not regular: groups nest, and a class subtraction `[a-[b-[c]]]` nests. But every construct that
||| needs more than a finite state is a count or a comparison local to one token, so the decision is a regular
||| language and checks over the text's tokens, each a set-based pass PostgreSQL's built-in regular expression
||| engine (a DFA executor) and an ordered aggregate run, with no recursion and no loop:
|||
||| - `patternRe`, one ARE: the grammar with its counters relaxed (a `)` may close a group that was never opened, and a
|||   class token may close with any number of `]`) and a category escape's name any text in braces; every escape,
|||   every count's form, every range's form and the alphabet (XML's Char) stated exactly. `$1 ~ patternRe` is the
|||   whole grammar but the checks below.
||| - The text's tokens (`tokens`, an ARE whose leftmost-longest matches, `regexp_replace(.., 'g')`, cut a text of
|||   `patternRe` into its escapes, classes, counts, parentheses and runs of other characters, one way): a group's `(` and
|||   `)` balance, as a running sum over the tokens in order that never falls below zero and ends at zero; a class
|||   token opens as many classes as it closes (its subtractions' `[` and its `]` run, escapes aside); a count
|||   `{n,m}`'s numerals, leading zeros aside, are in order (by length, then by code point, AxCUtf8Order).
||| - The class tokens' members (`members`, read the same way over the class tokens): each range `s-e` runs from a
|||   lower code point to a higher one (an escape `\n`, `\r`, `\t` names its character, any other its escaped one).
||| - The category escapes (`properties`, read the same way over the whole text: every `\` begins an escape there):
|||   each braced name is a General_Category value or `Is` and a block of XML Schema's table, so the names stand once,
|||   in `namedRe`, not in every place an escape may stand in `patternRe`.
|||
||| Each pass reads a text of `patternRe` only (a CASE over its verdict, AxCaseEvalOrder, gives any other text no
||| token), so a token is always one of the alternatives it is cut by. Every regular expression is a value of the
||| regex IR (Grizzle.Regex.Ir) printed by Grizzle.Regex.Are, every code point an escape, so none depends on a locale
||| or the session; a capture is a group a pass reads back by its number in its `Scanner`'s replacement.
module Grizzle.Scalar.Helpers.Xsd

import Data.List
import Data.List1
import Data.Fin
import Grizzle.Base.Ascii
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Regex.Ir
import Grizzle.Regex.Are

%default total

--------------------------------------------------------------------------------
-- The names a category escape may hold
--------------------------------------------------------------------------------

||| The General_Category values a category escape `\p{..}` may name (Appendix F, productions [28] to [35]): each
||| one-letter value and the two-letter values it heads. Cs is none of them.
public export
data GeneralCategory
  = GcL
  | GcLu
  | GcLl
  | GcLt
  | GcLm
  | GcLo
  | GcM
  | GcMn
  | GcMc
  | GcMe
  | GcN
  | GcNd
  | GcNl
  | GcNo
  | GcP
  | GcPc
  | GcPd
  | GcPs
  | GcPe
  | GcPi
  | GcPf
  | GcPo
  | GcZ
  | GcZs
  | GcZl
  | GcZp
  | GcS
  | GcSm
  | GcSc
  | GcSk
  | GcSo
  | GcC
  | GcCc
  | GcCf
  | GcCo
  | GcCn

||| A category's name.
export
categoryName : GeneralCategory -> String
categoryName GcL = "L"
categoryName GcLu = "Lu"
categoryName GcLl = "Ll"
categoryName GcLt = "Lt"
categoryName GcLm = "Lm"
categoryName GcLo = "Lo"
categoryName GcM = "M"
categoryName GcMn = "Mn"
categoryName GcMc = "Mc"
categoryName GcMe = "Me"
categoryName GcN = "N"
categoryName GcNd = "Nd"
categoryName GcNl = "Nl"
categoryName GcNo = "No"
categoryName GcP = "P"
categoryName GcPc = "Pc"
categoryName GcPd = "Pd"
categoryName GcPs = "Ps"
categoryName GcPe = "Pe"
categoryName GcPi = "Pi"
categoryName GcPf = "Pf"
categoryName GcPo = "Po"
categoryName GcZ = "Z"
categoryName GcZs = "Zs"
categoryName GcZl = "Zl"
categoryName GcZp = "Zp"
categoryName GcS = "S"
categoryName GcSm = "Sm"
categoryName GcSc = "Sc"
categoryName GcSk = "Sk"
categoryName GcSo = "So"
categoryName GcC = "C"
categoryName GcCc = "Cc"
categoryName GcCf = "Cf"
categoryName GcCo = "Co"
categoryName GcCn = "Cn"

||| Every category, in Appendix F's order.
export
allCategories : List GeneralCategory
allCategories =
  [ GcL
  , GcLu
  , GcLl
  , GcLt
  , GcLm
  , GcLo
  , GcM
  , GcMn
  , GcMc
  , GcMe
  , GcN
  , GcNd
  , GcNl
  , GcNo
  , GcP
  , GcPc
  , GcPd
  , GcPs
  , GcPe
  , GcPi
  , GcPf
  , GcPo
  , GcZ
  , GcZs
  , GcZl
  , GcZp
  , GcS
  , GcSm
  , GcSc
  , GcSk
  , GcSo
  , GcC
  , GcCc
  , GcCf
  , GcCo
  , GcCn ]

||| The blocks of XML Schema 1.0 Part 2, Appendix F's table (84 names; its two Specials rows are one name), each a
||| name a block escape `\p{Is<name>}` may use.
public export
data XsdBlock
  = BBasicLatin
  | BLatin1Supplement
  | BLatinExtendedA
  | BLatinExtendedB
  | BIPAExtensions
  | BSpacingModifierLetters
  | BCombiningDiacriticalMarks
  | BGreek
  | BCyrillic
  | BArmenian
  | BHebrew
  | BArabic
  | BSyriac
  | BThaana
  | BDevanagari
  | BBengali
  | BGurmukhi
  | BGujarati
  | BOriya
  | BTamil
  | BTelugu
  | BKannada
  | BMalayalam
  | BSinhala
  | BThai
  | BLao
  | BTibetan
  | BMyanmar
  | BGeorgian
  | BHangulJamo
  | BEthiopic
  | BCherokee
  | BUnifiedCanadianAboriginalSyllabics
  | BOgham
  | BRunic
  | BKhmer
  | BMongolian
  | BLatinExtendedAdditional
  | BGreekExtended
  | BGeneralPunctuation
  | BSuperscriptsandSubscripts
  | BCurrencySymbols
  | BCombiningMarksforSymbols
  | BLetterlikeSymbols
  | BNumberForms
  | BArrows
  | BMathematicalOperators
  | BMiscellaneousTechnical
  | BControlPictures
  | BOpticalCharacterRecognition
  | BEnclosedAlphanumerics
  | BBoxDrawing
  | BBlockElements
  | BGeometricShapes
  | BMiscellaneousSymbols
  | BDingbats
  | BBraillePatterns
  | BCJKRadicalsSupplement
  | BKangxiRadicals
  | BIdeographicDescriptionCharacters
  | BCJKSymbolsandPunctuation
  | BHiragana
  | BKatakana
  | BBopomofo
  | BHangulCompatibilityJamo
  | BKanbun
  | BBopomofoExtended
  | BEnclosedCJKLettersandMonths
  | BCJKCompatibility
  | BCJKUnifiedIdeographsExtensionA
  | BCJKUnifiedIdeographs
  | BYiSyllables
  | BYiRadicals
  | BHangulSyllables
  | BPrivateUse
  | BCJKCompatibilityIdeographs
  | BAlphabeticPresentationForms
  | BArabicPresentationFormsA
  | BCombiningHalfMarks
  | BCJKCompatibilityForms
  | BSmallFormVariants
  | BArabicPresentationFormsB
  | BSpecials
  | BHalfwidthandFullwidthForms

||| A block's name as the table writes it.
export
blockName : XsdBlock -> String
blockName BBasicLatin = "BasicLatin"
blockName BLatin1Supplement = "Latin-1Supplement"
blockName BLatinExtendedA = "LatinExtended-A"
blockName BLatinExtendedB = "LatinExtended-B"
blockName BIPAExtensions = "IPAExtensions"
blockName BSpacingModifierLetters = "SpacingModifierLetters"
blockName BCombiningDiacriticalMarks = "CombiningDiacriticalMarks"
blockName BGreek = "Greek"
blockName BCyrillic = "Cyrillic"
blockName BArmenian = "Armenian"
blockName BHebrew = "Hebrew"
blockName BArabic = "Arabic"
blockName BSyriac = "Syriac"
blockName BThaana = "Thaana"
blockName BDevanagari = "Devanagari"
blockName BBengali = "Bengali"
blockName BGurmukhi = "Gurmukhi"
blockName BGujarati = "Gujarati"
blockName BOriya = "Oriya"
blockName BTamil = "Tamil"
blockName BTelugu = "Telugu"
blockName BKannada = "Kannada"
blockName BMalayalam = "Malayalam"
blockName BSinhala = "Sinhala"
blockName BThai = "Thai"
blockName BLao = "Lao"
blockName BTibetan = "Tibetan"
blockName BMyanmar = "Myanmar"
blockName BGeorgian = "Georgian"
blockName BHangulJamo = "HangulJamo"
blockName BEthiopic = "Ethiopic"
blockName BCherokee = "Cherokee"
blockName BUnifiedCanadianAboriginalSyllabics = "UnifiedCanadianAboriginalSyllabics"
blockName BOgham = "Ogham"
blockName BRunic = "Runic"
blockName BKhmer = "Khmer"
blockName BMongolian = "Mongolian"
blockName BLatinExtendedAdditional = "LatinExtendedAdditional"
blockName BGreekExtended = "GreekExtended"
blockName BGeneralPunctuation = "GeneralPunctuation"
blockName BSuperscriptsandSubscripts = "SuperscriptsandSubscripts"
blockName BCurrencySymbols = "CurrencySymbols"
blockName BCombiningMarksforSymbols = "CombiningMarksforSymbols"
blockName BLetterlikeSymbols = "LetterlikeSymbols"
blockName BNumberForms = "NumberForms"
blockName BArrows = "Arrows"
blockName BMathematicalOperators = "MathematicalOperators"
blockName BMiscellaneousTechnical = "MiscellaneousTechnical"
blockName BControlPictures = "ControlPictures"
blockName BOpticalCharacterRecognition = "OpticalCharacterRecognition"
blockName BEnclosedAlphanumerics = "EnclosedAlphanumerics"
blockName BBoxDrawing = "BoxDrawing"
blockName BBlockElements = "BlockElements"
blockName BGeometricShapes = "GeometricShapes"
blockName BMiscellaneousSymbols = "MiscellaneousSymbols"
blockName BDingbats = "Dingbats"
blockName BBraillePatterns = "BraillePatterns"
blockName BCJKRadicalsSupplement = "CJKRadicalsSupplement"
blockName BKangxiRadicals = "KangxiRadicals"
blockName BIdeographicDescriptionCharacters = "IdeographicDescriptionCharacters"
blockName BCJKSymbolsandPunctuation = "CJKSymbolsandPunctuation"
blockName BHiragana = "Hiragana"
blockName BKatakana = "Katakana"
blockName BBopomofo = "Bopomofo"
blockName BHangulCompatibilityJamo = "HangulCompatibilityJamo"
blockName BKanbun = "Kanbun"
blockName BBopomofoExtended = "BopomofoExtended"
blockName BEnclosedCJKLettersandMonths = "EnclosedCJKLettersandMonths"
blockName BCJKCompatibility = "CJKCompatibility"
blockName BCJKUnifiedIdeographsExtensionA = "CJKUnifiedIdeographsExtensionA"
blockName BCJKUnifiedIdeographs = "CJKUnifiedIdeographs"
blockName BYiSyllables = "YiSyllables"
blockName BYiRadicals = "YiRadicals"
blockName BHangulSyllables = "HangulSyllables"
blockName BPrivateUse = "PrivateUse"
blockName BCJKCompatibilityIdeographs = "CJKCompatibilityIdeographs"
blockName BAlphabeticPresentationForms = "AlphabeticPresentationForms"
blockName BArabicPresentationFormsA = "ArabicPresentationForms-A"
blockName BCombiningHalfMarks = "CombiningHalfMarks"
blockName BCJKCompatibilityForms = "CJKCompatibilityForms"
blockName BSmallFormVariants = "SmallFormVariants"
blockName BArabicPresentationFormsB = "ArabicPresentationForms-B"
blockName BSpecials = "Specials"
blockName BHalfwidthandFullwidthForms = "HalfwidthandFullwidthForms"

||| Every block, in the table's order.
export
allBlocks : List XsdBlock
allBlocks =
  [ BBasicLatin
  , BLatin1Supplement
  , BLatinExtendedA
  , BLatinExtendedB
  , BIPAExtensions
  , BSpacingModifierLetters
  , BCombiningDiacriticalMarks
  , BGreek
  , BCyrillic
  , BArmenian
  , BHebrew
  , BArabic
  , BSyriac
  , BThaana
  , BDevanagari
  , BBengali
  , BGurmukhi
  , BGujarati
  , BOriya
  , BTamil
  , BTelugu
  , BKannada
  , BMalayalam
  , BSinhala
  , BThai
  , BLao
  , BTibetan
  , BMyanmar
  , BGeorgian
  , BHangulJamo
  , BEthiopic
  , BCherokee
  , BUnifiedCanadianAboriginalSyllabics
  , BOgham
  , BRunic
  , BKhmer
  , BMongolian
  , BLatinExtendedAdditional
  , BGreekExtended
  , BGeneralPunctuation
  , BSuperscriptsandSubscripts
  , BCurrencySymbols
  , BCombiningMarksforSymbols
  , BLetterlikeSymbols
  , BNumberForms
  , BArrows
  , BMathematicalOperators
  , BMiscellaneousTechnical
  , BControlPictures
  , BOpticalCharacterRecognition
  , BEnclosedAlphanumerics
  , BBoxDrawing
  , BBlockElements
  , BGeometricShapes
  , BMiscellaneousSymbols
  , BDingbats
  , BBraillePatterns
  , BCJKRadicalsSupplement
  , BKangxiRadicals
  , BIdeographicDescriptionCharacters
  , BCJKSymbolsandPunctuation
  , BHiragana
  , BKatakana
  , BBopomofo
  , BHangulCompatibilityJamo
  , BKanbun
  , BBopomofoExtended
  , BEnclosedCJKLettersandMonths
  , BCJKCompatibility
  , BCJKUnifiedIdeographsExtensionA
  , BCJKUnifiedIdeographs
  , BYiSyllables
  , BYiRadicals
  , BHangulSyllables
  , BPrivateUse
  , BCJKCompatibilityIdeographs
  , BAlphabeticPresentationForms
  , BArabicPresentationFormsA
  , BCombiningHalfMarks
  , BCJKCompatibilityForms
  , BSmallFormVariants
  , BArabicPresentationFormsB
  , BSpecials
  , BHalfwidthandFullwidthForms ]

--------------------------------------------------------------------------------
-- The alphabet and the grammar's characters
--------------------------------------------------------------------------------

||| The metacharacters and the punctuation Appendix F reads by themselves.
public export
data Meta
  = Backslash | Pipe | Dot | Question | Star | Plus | LParen | RParen | LBrace | RBrace | Dash | LBracket | RBracket
  | Caret | Comma

metaChar : Meta -> Char
metaChar Backslash = '\\'
metaChar Pipe = '|'
metaChar Dot = '.'
metaChar Question = '?'
metaChar Star = '*'
metaChar Plus = '+'
metaChar LParen = '('
metaChar RParen = ')'
metaChar LBrace = '{'
metaChar RBrace = '}'
metaChar Dash = '-'
metaChar LBracket = '['
metaChar RBracket = ']'
metaChar Caret = '^'
metaChar Comma = ','

pointOf : Char -> CodePoint
pointOf c = cast (ord c)

charsOf : List Char -> CharSet
charsOf = foldr (\c, s => csUnion (csSingle (pointOf c)) s) csEmpty

metas : List Meta -> CharSet
metas = charsOf . map metaChar

csWithout : CharSet -> CharSet -> CharSet
csWithout a b = csIntersect a (csComplement b)

||| XML 1.0's Char, `#x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD] | [#x10000-#x10FFFF]`: every character a pattern
||| may hold.
xmlChars : CharSet
xmlChars = foldr csUnion csEmpty
  [csRange 0x9 0xA, csSingle 0xD, csRange 0x20 0xD7FF, csRange 0xE000 0xFFFD, csRange 0x10000 0x10FFFF]

one : Char -> Regex
one c = Chars (csSingle (pointOf c))

meta : Meta -> Regex
meta = one . metaChar

word : String -> Regex
word s = seqOf (map one (unpack s))

opt : Regex -> Regex
opt r = repeatOf r 0 (UpTo 1)

star : Regex -> Regex
star r = repeatOf r 0 NoLimit

many1 : Regex -> Regex
many1 r = repeatOf r 1 NoLimit

--------------------------------------------------------------------------------
-- The grammar (Appendix F), its counters relaxed
--------------------------------------------------------------------------------

||| The characters a single-character escape names after its backslash: a metacharacter, or n, r, t ([24]).
singleEscaped : CharSet
singleEscaped = csUnion
  (metas [Backslash, Pipe, Dot, Question, Star, Plus, LParen, RParen, LBrace, RBrace, Dash, LBracket, RBracket, Caret])
  (charsOf ['n', 'r', 't'])

||| The letters of the multi-character escapes ([37a]).
multiEscaped : CharSet
multiEscaped = charsOf (unpack "sSiIcCdDwW")

||| A category escape's braced name, `{` up to the first `}`: what the name pass reads, which holds it to a
||| General_Category value or `Is` and a block of the table (`named`).
bracedRe : CharSet -> Regex
bracedRe within = seqOf [meta LBrace, star (Chars (csWithout within (metas [RBrace]))), meta RBrace]

||| `p{..}` or `P{..}`, after a backslash, its name any XML characters but `}`.
propertyRe : Regex
propertyRe = seqOf [Chars (charsOf ['p', 'P']), bracedRe xmlChars]

||| A braced name a category escape may hold, the whole text: a General_Category value, or `Is` and a block.
namedRe : Regex
namedRe = seqOf
  [ Bol, meta LBrace
  , altOf (map (word . categoryName) allCategories ++ map (\b => word ("Is" ++ blockName b)) allBlocks)
  , meta RBrace, Eol ]

||| Every escape: one character, a multi-character escape, or a category escape.
escapeRe : Regex
escapeRe = seqOf [meta Backslash, altOf [Chars (csUnion singleEscaped multiEscaped), propertyRe]]

||| An escape naming a class, which no range may begin or end.
classEscapeRe : Regex
classEscapeRe = seqOf [meta Backslash, altOf [Chars multiEscaped, propertyRe]]

||| The characters of a class that are a member by themselves: every XML character but `[`, `]`, `-` and `\`.
memberChars : CharSet
memberChars = csWithout xmlChars (metas [LBracket, RBracket, Dash, Backslash])

||| A member that may begin or end a range, of the characters `within`: such a character, or a single-character escape.
rangeItemOf : CharSet -> Regex
rangeItemOf within = altOf [Chars within, seqOf [meta Backslash, Chars singleEscaped]]

rangeItemRe : Regex
rangeItemRe = rangeItemOf memberChars

||| One member of a class whose first character is of `within`: a class escape, or a character that is one or the
||| first of a range.
pieceOf : CharSet -> Regex
pieceOf within = altOf [classEscapeRe, seqOf [rangeItemOf within, opt (seqOf [meta Dash, rangeItemRe])]]

pieceRe : Regex
pieceRe = pieceOf memberChars

||| The members of a class or a subtraction, at least one: a leading `-` and any members, or members. A `^` straight
||| after the `[` negates the class (the reader's classOpen), so the members follow it, or begin with no `^`.
bodyRe : Regex
bodyRe =
  let after : CharSet -> Regex
      after first = altOf [seqOf [pieceOf first, star pieceRe], seqOf [meta Dash, star pieceRe]] in
  altOf [seqOf [meta Caret, after memberChars], after (csWithout memberChars (metas [Caret]))]

||| A class token: `[`, its members, each subtraction `-[` and its members, an optional last `-`, and the closing `]`s.
||| Each `]` after the first closes a subtraction; that they are as many as the `[` is a check of the token passes.
classRe : Regex
classRe = seqOf
  [ meta LBracket, bodyRe
  , star (seqOf [meta Dash, meta LBracket, bodyRe])
  , opt (meta Dash), many1 (meta RBracket) ]

||| A normal character: every XML character but the metacharacters a branch reads otherwise.
normalChars : CharSet
normalChars = csWithout xmlChars (metas [Backslash, LBracket, RBracket, LParen, RParen, LBrace, RBrace, Pipe, Question, Star, Plus])

digitsRe : Regex
digitsRe = many1 (Chars digitSet)

||| A count: `{n}`, `{n,}` or `{n,m}`.
countRe : Regex
countRe = seqOf [meta LBrace, digitsRe, opt (seqOf [meta Comma, star (Chars digitSet)]), meta RBrace]

quantifierRe : Regex
quantifierRe = altOf [Chars (metas [Question, Star, Plus]), countRe]

atomRe : Regex
atomRe = altOf [Chars normalChars, escapeRe, classRe]

||| The whole grammar but its counters, anchored: a sequence of `(`, `|`, and an atom or a `)` with at most one
||| quantifier.
patternRe : Regex
patternRe = seqOf
  [ Bol
  , star (altOf [meta LParen, meta Pipe, seqOf [altOf [atomRe, meta RParen], opt quantifierRe]])
  , Eol ]

--------------------------------------------------------------------------------
-- The token passes' expressions: regular expressions with captures
--------------------------------------------------------------------------------

||| A regular expression whose groups a replacement reads back: an IR expression (no capture), a capture of one, a
||| sequence, alternatives. Its captures are numbered by their place in the printed text, as PostgreSQL numbers them.
data Pat : Type where
  Re : Regex -> Pat
  Cap : Pat -> Pat
  Cat : List Pat -> Pat
  Or : List Pat -> Pat

mutual
  patText : Pat -> AsciiText
  patText (Re r) = ascii '(' :: ascii '?' :: ascii ':' :: printAre r ++ [ascii ')']
  patText (Cap p) = ascii '(' :: patText p ++ [ascii ')']
  patText (Cat ps) = catText ps
  patText (Or ps) = ascii '(' :: ascii '?' :: ascii ':' :: orText ps ++ [ascii ')']

  catText : List Pat -> AsciiText
  catText [] = []
  catText (p :: ps) = patText p ++ catText ps

  orText : List Pat -> AsciiText
  orText [] = []
  orText [p] = patText p
  orText (p :: ps) = patText p ++ ascii '|' :: orText ps

||| A scanner's alternatives at its top, unparenthesized, so the whole expression is greedy: each match is the longest
||| at its start.
scanText : List Pat -> AsciiText
scanText = orText

||| An escape as a text of patternRe holds one: `\` and one character, or `\p{..}` and `\P{..}` whole. In such a text
||| every `\` that no escape holds begins one, so a scan finds each escape where it stands, in a class or outside.
anyEscapeRe : Regex
anyEscapeRe = seqOf [meta Backslash, altOf [propertyRe, Chars textUniverse]]

||| A class token as a text of patternRe holds one: `[`, escapes and characters but `]`, and the run of `]` that ends it.
anyClassRe : Regex
anyClassRe = seqOf
  [meta LBracket, star (altOf [anyEscapeRe, Chars (csWithout textUniverse (metas [Backslash, RBracket]))]), many1 (meta RBracket)]

||| A count's numeral without its leading zeros, captured (empty for zero).
numeralCap : Pat
numeralCap = Or [Cat [Re (star (one '0')), Cap (Re (seqOf [Chars (csRange 0x31 0x39), star (Chars digitSet)]))], Re (many1 (one '0'))]

||| A scanner: its regular expression, and the replacement a pass writes for each of its matches, the groups it reads
||| back (`\k`) as fields, each ended by U+0001; two groups of one field are joined by U+0002. Both are outside XML's
||| Char, so no text of patternRe holds them, and a pass splits its output into fields by them alone.
record Scanner where
  constructor MkScanner
  scan : AsciiText
  replacement : PgText
  ||| The fields of a match, in order.
  fields : Integer

||| The token scanner over a text of patternRe: a parenthesis (group 1), a count `{n,m}` (its numerals, groups 2 and
||| 3), a class token (group 4), any other count, and a run of escapes and other characters, so a pass reads one row
||| per structural token and per run between two. Each alternative begins with characters no other begins with, so the
||| longest match at a place is one alternative's. Its fields: the parenthesis, the count's numerals joined, the class
||| token.
tokens : Scanner
tokens = MkScanner
  (scanText
    [ Cap (Re (Chars (metas [LParen, RParen])))
    , Cat [Re (meta LBrace), numeralCap, Re (meta Comma), numeralCap, Re (meta RBrace)]
    , Cap (Re anyClassRe)
    , Re (seqOf [meta LBrace, digitsRe, opt (meta Comma), meta RBrace])
    , Re (many1 (altOf [anyEscapeRe, Chars (csWithout textUniverse (metas [Backslash, LBracket, LBrace, LParen, RParen]))])) ])
  (pgText "\\1\x01\\2\x02\\3\x01\\4\x01")
  3

||| The token scanner's class tokens alone, one after another, as the member scanner reads them.
classesOf : PgText
classesOf = pgText "\\4"

||| The member scanner over class tokens: a range (its ends, groups 1 and 2), an escape, a class's `[` or `[^`, and
||| any other single character. Its one field: a range's ends joined.
members : Scanner
members = MkScanner
  (scanText
    [ Cat [Cap (Re rangeItemRe), Re (meta Dash), Cap (Re rangeItemRe)]
    , Re anyEscapeRe
    , Re (seqOf [meta LBracket, opt (meta Caret)])
    , Re (Chars (csWithout textUniverse (metas [Backslash, LBracket]))) ])
  (pgText "\\1\x02\\2\x01")
  1

||| The name scanner over a text of patternRe: a category escape (its braced name, group 1), and a run of other escapes
||| and characters. Its one field: the braced name.
properties : Scanner
properties = MkScanner
  (scanText
    [ Cat [Re (meta Backslash), Re (Chars (charsOf ['p', 'P'])), Cap (Re (bracedRe textUniverse))]
    , Re (many1 (altOf
        [ seqOf [meta Backslash, Chars (csWithout textUniverse (charsOf ['p', 'P']))]
        , Chars (csWithout textUniverse (metas [Backslash])) ])) ])
  (pgText "\\1\x01")
  1

--------------------------------------------------------------------------------
-- The SQL
--------------------------------------------------------------------------------

E : Type
E = SqlExpr 1 NotNull

str : PgText -> E
str t = ELit (LitText t)

are : AsciiText -> E
are t = ELit (LitAscii t)

fn : CatalogFn -> List E -> E
fn f = EFnCall (Catalog f)

boolLit : Bool -> E
boolLit b = ELit (LitBool b)

intLit : Integer -> E
intLit n = ELit (LitInt n)

both : E -> E -> E
both = EBinOp OpAnd

alias : Bits32 -> SqlIdent
alias n = spell (Alias n)

col : Bits32 -> SqlIdent
col n = spell (FenceColumn n)

||| The pattern, `$1`.
patternArg : E
patternArg = EParam FZ

select : List1 (SelectItem 1) -> List (FromItem 1) -> SelectStmt 1
select items from = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items from NoWhere [] NoHaving)) [] NoLimit NoOffset

item : E -> Bits32 -> SelectItem 1
item e c = SelectExpr e (Labelled (col c))

||| Whether every row holds `e`: true over no row.
everyRow : E -> E
everyRow e = ECoalesce (EAggNullable (AggUnary AggBoolAnd AggAll e [])) (boolLit True)

||| Whether the pattern is of patternRe: `g_1.c_1`.
grammatical : E
grammatical = ECol (alias 1) (col 1)

||| A scanner's fields over `source`, in order, its matches' fields one after another, for a text of patternRe; none
||| for any other.
fieldsOf : Scanner -> E -> E
fieldsOf scanner source =
  ECase ((grammatical, fn FnStringToArray [fn FnRegexpReplace [source, are scanner.scan, str scanner.replacement, str (pgText "g")], str (pgText "\x01")]) ::: [])
    (ELit (LitEmptyArray (TyBuiltin TText)))

||| The pattern's class tokens, one after another.
classTokens : E
classTokens = fn FnRegexpReplace [patternArg, are tokens.scan, str classesOf, str (pgText "g")]

||| A joined field's first group: what stands before its U+0002 (empty where it holds none).
firstOf : E -> E
firstOf e = fn FnSubstr [e, intLit 1, fn FnGreatest [EBinOp OpSub (fn FnStrpos [e, str (pgText "\x02")]) (intLit 1), intLit 0]]

||| A joined field's second group: what stands after its U+0002.
secondOf : E -> E
secondOf e = fn FnSubstr [e, EBinOp OpAdd (fn FnStrpos [e, str (pgText "\x02")]) (intLit 1)]

-- The token rows' columns: g_4(c_6 field, c_7 place).
field : E
field = ECol (alias 4) (col 6)

place : E
place = ECol (alias 4) (col 7)

||| Whether the field is the token's `k`-th (counted from 1) of the token scanner's three.
isField : Integer -> E
isField k = EBinOp OpEq (EBinOp OpMod place (intLit tokens.fields)) (intLit (k `mod` tokens.fields))

||| A parenthesis's step: 1 for `(`, -1 for `)`, 0 for any other field (no count or class field is either).
step : E
step = ECaseSimple field ((str (pgText "("), intLit 1) ::: [(str (pgText ")"), intLit (-1))]) (intLit 0)

||| The open groups after this field.
depth : E
depth = ERunning (RunSum step) [] (MkOrderItem place SortAsc ::: [])

||| A count's numerals in order, by length, then by code point (AxCUtf8Order); both empty for any other token.
ordered : E
ordered =
  let lo = firstOf field
      hi = secondOf field
      ll = fn FnCharLength [lo]
      hl = fn FnCharLength [hi] in
  ECase ((isField 2, EBinOp OpOr (EBinOp OpLt ll hl) (both (EBinOp OpEq ll hl) (EBinOp OpLte lo hi))) ::: []) (boolLit True)

||| A class token opens as many classes as it closes, its escapes aside; empty for any other token.
balanced : E
balanced =
  let bare = fn FnRegexpReplace [field, are (printAre anyEscapeRe), str (pgText ""), str (pgText "g")]
      without : PgText -> E
      without c = fn FnCharLength [fn FnReplace [bare, str c, str (pgText "")]] in
  ECase ((isField 3, EBinOp OpEq (without (pgText "[")) (without (pgText "]"))) ::: []) (boolLit True)

||| Each field's step, the depth after it, and its checks: g_3(c_2, c_3, c_4, c_5).
tokenRows : SelectStmt 1
tokenRows = select
  (item step 2 ::: [item depth 3, item ordered 4, item balanced 5])
  [FromUnnest (fieldsOf tokens patternArg ::: []) (alias 4) (FnColsOrdinal (col 6 ::: []) (col 7))]

||| The token checks: no group closed before it opens, every group closed, every count and class token as it must be.
tokenChecks : SelectStmt 1
tokenChecks =
  let row : Bits32 -> E
      row c = ECol (alias 3) (col c) in
  select
    (item (both (everyRow (both (EBinOp OpGte (row 3) (intLit 0)) (both (row 4) (row 5))))
                (EBinOp OpEq (ECoalesce (EAggNullable (AggUnary AggSum AggAll (row 2) [])) (intLit 0)) (intLit 0))) 1 ::: [])
    [FromSubquery NonLateral tokenRows (alias 3)]

||| A range's end as the character it names: an escape `\n`, `\r`, `\t` its control character, any other escape its
||| escaped character, a character itself.
endOf : E -> E
endOf x = ECaseSimple x
  ((str (pgText "\\n"), str (pgText "\n")) ::: [(str (pgText "\\r"), str (pgText "\r")), (str (pgText "\\t"), str (pgText "\t"))])
  (fn FnRight [x, intLit 1])

||| Every range of every class runs upward, by code point (AxCUtf8Order): g_6(c_8), each member's ends joined.
rangeChecks : SelectStmt 1
rangeChecks =
  let ends = ECol (alias 6) (col 8) in
  select (item (everyRow (EBinOp OpLte (endOf (firstOf ends)) (endOf (secondOf ends)))) 1 ::: [])
    [FromUnnest (fieldsOf members classTokens ::: []) (alias 6) (FnCols [col 8])]

||| Every category escape names a category or a block: g_8(c_9), each escape's braced name (empty for any other run).
nameChecks : SelectStmt 1
nameChecks =
  let braced = ECol (alias 8) (col 9) in
  select (item (everyRow (EBinOp OpOr (EBinOp OpEq braced (str (pgText ""))) (EBinOp OpRegexMatch braced (are (printAre namedRe))))) 1 ::: [])
    [FromUnnest (fieldsOf properties patternArg ::: []) (alias 8) (FnCols [col 9])]

||| is_xsd_pattern's body over `$1`: one row, its one column the verdict.
export
xsdPatternBody : SelectStmt 1
xsdPatternBody =
  select
    (SelectExpr (both grammatical (both (ECol (alias 2) (col 1)) (both (ECol (alias 5) (col 1)) (ECol (alias 7) (col 1))))) DerivedLabel ::: [])
    [ FromSubquery NonLateral (select (item (EBinOp OpRegexMatch patternArg (are (printAre patternRe))) 1 ::: []) []) (alias 1)
    , FromSubquery Lateral tokenChecks (alias 2)
    , FromSubquery Lateral rangeChecks (alias 5)
    , FromSubquery Lateral nameChecks (alias 7) ]
