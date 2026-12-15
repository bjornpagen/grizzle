||| A message as the engine builds it: a document of typed pieces, rendered to text once, where the message leaves the
||| engine (the answer's JSON, an eDSL macro's failure, a test's expected text). How a piece prints is its type's: a
||| handle the engine holds (a qualified name, a name the boundary validated, a type's spelling) is quoted in
||| backticks, an author's rejected text is shown escaped, and no caller chooses: only a `Quotable` is ever quoted, and
||| shown text is a `Doc`, never a `Quotable`. Prose is the engine's own literals alone (Grizzle.Doc.Prose's
||| `fromString`, checked while Idris type-checks), so no run-time text passes for prose.
module Grizzle.Doc

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Json

%default total

||| A character prose may hold: printable ASCII, never a backtick or a double quote, which only `Quote` and `Shown`
||| print, so a message's quoting is always its tokens'.
public export
proseChar : Char -> Bool
proseChar c = let n = ord c in n >= 0x20 && n < 0x7F && c /= '`' && c /= '"'

public export
proseChars : List Char -> Bool
proseChars [] = False
proseChars (c :: cs) = proseChar c && all proseChar cs

||| Whether a literal is prose: not empty, and every character prose's (decided while Idris type-checks).
public export
isAsciiProse : String -> Bool
isAsciiProse s = proseChars (unpack s)

||| A handle a message quotes, in backticks.
public export
data Quotable : Type where
  ||| A name as the boundary holds it: an attribute's, an arm's, a flow item's, a claim's, an installation's.
  QName : String -> Quotable
  ||| A declaration's qualified name, written `schema.name`.
  QQual : QualName -> Quotable
  ||| An attribute of a declaration, written `schema.name.attribute`.
  QAttr : QualName -> String -> Quotable
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| A policy, which has no name, by its principal and what it covers: `schema.principal on relation` or
  ||| `schema.principal scoping refinement`.
  QPolicy : (principal : QualName) -> PolicyCover -> (covered : UserName) -> Quotable
  ||| A schema layer's name.
  QSchema : SchemaName -> Quotable
  ||| What a rule reads or builds.
  QSubject : RuleSubject -> Quotable
=======
  ||| A schema layer's name.
  QSchema : SchemaName -> Quotable
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A schema layer's name.
  QSchema : SchemaName -> Quotable
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A type, as PostgreSQL spells it.
  QSpelling : TypeSpelling -> Quotable
  ||| A cast between two types, as PostgreSQL spells it: `cast(<from> as <to>)`.
  QCast : (from : TypeSpelling) -> (to : TypeSpelling) -> Quotable

||| A message: the engine's prose and typed pieces, each printed as its type says.
public export
data Doc : Type where
  ||| Prose the engine owns: a literal, proved prose while Idris type-checks.
  Prose : (s : String) -> (0 _ : isAsciiProse s = True) -> Doc
  ||| Text the engine computed that a refusal's payload still carries as text (a construct's description, a
  ||| function's name, a policy's printed condition), printed as it is.
  EngineText : String -> Doc
  ||| A handle, in backticks.
  Quote : Quotable -> Doc
  ||| An author's text that failed its rule, in double quotes, as one line of ASCII: every character that is not
  ||| printable ASCII (a control character, NUL, a combining mark, any non-ASCII code point) written as \uXXXX
  ||| (\u{XXXXXX} past U+FFFF), and `"` and `\` escaped, so a text that is not NFC shows what it holds.
  Shown : String -> Doc
  ||| A declaration kind's word ("relation", "refinement type").
  KindWord : DeclKind -> Doc
  ||| A type's spelling, unquoted.
  Spelled : TypeSpelling -> Doc
  ||| A node of the description, as a JSON path.
  NodePath : JsonPath -> Doc
  ||| A number, in decimal.
  Numeral : Integer -> Doc
  ||| Nothing.
  Blank : Doc
  ||| One piece, then the other.
  Joined : Doc -> Doc -> Doc

public export
Semigroup Doc where
  (<+>) = Joined

public export
Monoid Doc where
  neutral = Blank

||| A count, in decimal.
public export
numNat : Nat -> Doc
numNat n = Numeral (natToInteger n)

||| A 32-bit count, in decimal.
public export
numBits : Bits32 -> Doc
numBits n = Numeral (cast n)

||| A declaration by its kind and its quoted name: relation `s.r`.
public export
declDoc : DeclPath -> Doc
declDoc (MkDeclPath k n) = KindWord k <+> Prose " " Refl <+> Quote (QQual n)

||| The pieces with a separator between each two.
public export
joinDocs : Doc -> List Doc -> Doc
joinDocs _ [] = Blank
joinDocs sep (x :: xs) = x <+> rest xs
  where
    rest : List Doc -> Doc
    rest [] = Blank
    rest (y :: ys) = sep <+> y <+> rest ys

public export
docHexDigit : Int -> Char
docHexDigit n = if n < 10 then chr (n + 48) else chr (n + 87)

public export
docHex4 : Int -> List Char -> List Char
docHex4 n rest =
  docHexDigit ((n `div` 4096) `mod` 16) :: docHexDigit ((n `div` 256) `mod` 16) :: docHexDigit ((n `div` 16) `mod` 16)
    :: docHexDigit (n `mod` 16) :: rest

public export
docEscape : List Char -> List Char -> List Char
docEscape [] rest = '"' :: rest
docEscape (c :: cs) rest =
  let n = ord c
   in if c == '"' then '\\' :: '"' :: docEscape cs rest
      else if c == '\\' then '\\' :: '\\' :: docEscape cs rest
      else if n < 0x20 then '\\' :: 'u' :: docHex4 n (docEscape cs rest)
      else if n < 0x7F then c :: docEscape cs rest
      else if n <= 0xFFFF then '\\' :: 'u' :: docHex4 n (docEscape cs rest)
      else '\\' :: 'u' :: '{' :: docHexDigit (n `div` 1048576) :: docHexDigit ((n `div` 65536) `mod` 16)
             :: docHex4 (n `mod` 65536) ('}' :: docEscape cs rest)

public export
docQuotable : Quotable -> List Char -> List Char
docQuotable (QName n) rest = unpack n ++ rest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
docQuotable (QQual (MkQualName (MkSchemaName s) n)) rest = unpack s ++ '.' :: unpack n.userNameText ++ rest
docQuotable (QAttr (MkQualName (MkSchemaName s) n) a) rest = unpack s ++ '.' :: unpack n.userNameText ++ '.' :: unpack a ++ rest
docQuotable (QPolicy (MkQualName (MkSchemaName s) p) c n) rest =
  unpack s ++ '.' :: unpack p.userNameText ++ unpack (case c of { CoversRelation => " on "; CoversScope => " scoping " }) ++ unpack n.userNameText ++ rest
docQuotable (QSchema (MkSchemaName s)) rest = unpack s ++ rest
docQuotable (QSubject (OfDecl (MkQualName (MkSchemaName s) n))) rest = unpack s ++ '.' :: unpack n.userNameText ++ rest
docQuotable (QSubject (OfLocal (MkSchemaName s) n)) rest = unpack s ++ '.' :: unpack n ++ rest
=======
docQuotable (QQual (MkQualName (MkSchemaName s) n)) rest = unpack s ++ '.' :: unpack n ++ rest
docQuotable (QAttr (MkQualName (MkSchemaName s) n) a) rest = unpack s ++ '.' :: unpack n ++ '.' :: unpack a ++ rest
docQuotable (QSchema (MkSchemaName s)) rest = unpack s ++ rest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
docQuotable (QQual (MkQualName (MkSchemaName s) n)) rest = unpack s ++ '.' :: unpack n ++ rest
docQuotable (QAttr (MkQualName (MkSchemaName s) n) a) rest = unpack s ++ '.' :: unpack n ++ '.' :: unpack a ++ rest
docQuotable (QSchema (MkSchemaName s)) rest = unpack s ++ rest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
docQuotable (QSpelling t) rest = unpack (spellingText t) ++ rest
docQuotable (QCast a b) rest = unpack "cast(" ++ unpack (spellingText a) ++ unpack " as " ++ unpack (spellingText b) ++ ')' :: rest

public export
docChars : Doc -> List Char -> List Char
docChars (Prose p _) rest = unpack p ++ rest
docChars (EngineText p) rest = unpack p ++ rest
docChars (Quote q) rest = '`' :: docQuotable q ('`' :: rest)
docChars (Shown t) rest = '"' :: docEscape (unpack t) rest
docChars (KindWord k) rest = unpack (declKindWord k) ++ rest
docChars (Spelled t) rest = unpack (spellingText t) ++ rest
docChars (NodePath p) rest = unpack (printJsonPath p) ++ rest
docChars (Numeral i) rest = unpack (show i) ++ rest
docChars Blank rest = rest
docChars (Joined a b) rest = docChars a (docChars b rest)

||| A message's text: the one rendering, where the message leaves the engine.
public export
renderDoc : Doc -> String
renderDoc d = pack (docChars d [])
