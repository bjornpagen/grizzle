||| Text refinement types by pattern, for the Idris API: a literal of such a type carries the proof that it is a member,
||| decided while the module is type-checked from the same automaton the engine's checker builds
||| (`Grizzle.Regex.Automata`), so a literal outside its refinement type is refused at its call, never at run time.
|||
||| None of this reaches the emitters: the description carries a refinement's patterns as text, PostgreSQL's domain
||| CHECK checks run-time values, and the generated `.d.ts` types the attribute with arkregex. This module only spares an
||| Idris author a literal the database would refuse.
|||
||| A macro reduces its definitions in the module that calls it, where Idris unfolds only what that module sees: so the
||| modules the patterns, the automata and the NFC check read are imported publicly here, and every module calling
||| `regex` or `ofText` sees them (a module that did not see the Unicode tables left `isNfc` stuck, and the refusal of
||| a decomposed literal was an elaborator's "not a data value", bug B14).
module Grizzle.Edsl.Regex

import Language.Reflection
import public Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Refusal.Format
import public Grizzle.Regex.Ir
import public Grizzle.Regex.Automata
import public Grizzle.Encoding.Nfc
import public Grizzle.Encoding.UnicodeTables

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Texts

||| Every code point below U+0300, the first combining mark: every such code point is NFC_Quick_Check=Yes, so the text
||| is NFC.
public export
belowCombining : List Char -> Bool
belowCombining [] = True
belowCombining (c :: cs) = if ord c < 0x300 then belowCombining cs else False

||| NFC, deciding the common case without the normalization tables.
public export
nfcLiteral : String -> Bool
nfcLiteral lit = if belowCombining (unpack lit) then True else isNfc lit

||| No U+0000, which PostgreSQL's text cannot hold.
public export
noNul : List Char -> Bool
noNul [] = True
noNul (c :: cs) = if ord c == 0 then False else noNul cs

-- ---------------------------------------------------------------------------------------------------------------
-- Patterns

||| A pattern's source parsed and compiled, or the grammar's reason it is not a pattern.
public export
data Compiled : Type where
  CompiledTo : Dfa -> Compiled
  NotPattern : PatternFault -> Compiled

||| The one way a source becomes an automaton: the engine's parser and compiler.
public export
compilePattern : PatternFlags -> String -> Compiled
compilePattern fl src =
  case parseRegex fl src of
    ParsedRegex re => CompiledTo (compileDfa re)
    RefusedPattern fault => NotPattern fault

||| Unicode mode alone (`u`, always on).
public export
unicode : PatternFlags
unicode = MkPatternFlags False

||| Unicode mode, `.` matching a line break too (`s`).
public export
dotAll : PatternFlags
dotAll = MkPatternFlags True

||| Whether a source is a pattern of grizzle's grammar.
||| A pattern of grizzle's grammar: its flags and source as written (what the description carries), with the proof
||| that the engine's parser takes them. A match is decided by `compilePattern`'s automaton itself, so a pattern is
||| sound whoever builds it; `regex` builds it while the module is type-checked, refusing a source outside the grammar
||| at its call.
public export
isPattern : Compiled -> Bool
isPattern (CompiledTo _) = True
isPattern (NotPattern _) = False

public export
record Pattern where
  constructor MkCompiledPattern
  flags : PatternFlags
  source : String
  0 compiles : isPattern (compilePattern flags source) = True

public export
patternTerm : PatternFlags -> String -> Elab TTImp
patternTerm fl src =
  case compilePattern fl src of
    NotPattern fault => fail (formatRefusalKind (PatternRefused src fault))
    CompiledTo _ => if not (nfcLiteral src) then fail (formatRefusalKind (LiteralNotNfc src)) else do
      flT <- quote fl
      srcT <- quote src
      pure `(Grizzle.Edsl.Regex.MkCompiledPattern ~(flT) ~(srcT) Refl)

||| `regex "^i_[0-9a-z]{1,32}$"`: a pattern in Unicode mode (the TypeScript API's `g.regex`), parsed while the module
||| is type-checked; a source outside grizzle's grammar is refused here with the grammar's reason.
export %macro
regex : String -> Elab Pattern
regex src = patternTerm unicode src >>= check

||| A pattern in Unicode mode whose `.` also matches a line break (`g.regexDotAll`).
export %macro
regexDotAll : String -> Elab Pattern
regexDotAll src = patternTerm dotAll src >>= check

-- ---------------------------------------------------------------------------------------------------------------
-- Literals of text refinement types

public export
codePointBytes : Char -> Nat
codePointBytes c =
  let n = ord c
  in if n < 0x80 then 1 else if n < 0x800 then 2 else if n < 0x10000 then 3 else 4

||| A text's length in UTF-8 bytes.
public export
utf8Bytes : List Char -> Nat
utf8Bytes [] = Z
utf8Bytes (c :: cs) = codePointBytes c + utf8Bytes cs

public export
withinBytes : MaxBytes -> String -> Bool
withinBytes NoMaxBytes _ = True
withinBytes (AtMostBytes n) lit = utf8Bytes (unpack lit) <= n

||| Whether a compiled pattern matches a text: the engine's automaton decides (search semantics, as PostgreSQL's `~`).
public export
matchesCompiled : Compiled -> String -> Bool
matchesCompiled (CompiledTo dfa) lit = dfaAccepts dfa lit
matchesCompiled (NotPattern _) _ = False

public export
allMatch : List Pattern -> String -> Bool
allMatch [] _ = True
allMatch (p :: ps) lit = if matchesCompiled (compilePattern (flags p) (source p)) lit then allMatch ps lit else False

||| Whether `lit` is a text of the type matching `ps` within `bytes`: NFC, no U+0000, within the bound, matching every
||| pattern.
public export
member : List Pattern -> MaxBytes -> String -> Bool
member ps bytes lit =
  andB (noNul (unpack lit)) (andB (nfcLiteral lit) (andB (withinBytes bytes lit) (allMatch ps lit)))

||| A literal of the text type matching `ps` within `bytes`, with its membership proof.
public export
data MemberText : (0 ps : List Pattern) -> (0 bytes : MaxBytes) -> Type where
  MkMemberText : (lit : String) -> (0 ok : member ps bytes lit = True) -> MemberText ps bytes

export
memberText : MemberText ps bytes -> String
memberText (MkMemberText lit _) = lit

||| The term of `lit` as a member of the text type matching `ps` within `bytes`, named `q` in the refusal of a literal
||| that is not NFC, holds U+0000, has more bytes than the bound or misses a pattern.
public export
memberTerm : QualName -> List Pattern -> MaxBytes -> String -> Elab TTImp
memberTerm q ps bytes lit =
  if not (nfcLiteral lit) then fail (formatRefusalKind (LiteralNotNfc lit))
  else if member ps bytes lit then do
    litT <- quote lit
    pure `(Grizzle.Edsl.Regex.MkMemberText ~(litT) Refl)
  else fail (formatRefusalKind (LiteralOutsideRefinement q lit))
