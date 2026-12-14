||| Text refinement types by pattern, for the Idris API: a literal of such a type carries the proof that it is a member,
||| decided while the module is type-checked from the same automaton the engine's checker builds
||| (`Grizzle.Regex.Automata`), so a literal outside its refinement type is refused at its call, never at run time.
|||
||| None of this reaches the emitters: the description carries a refinement's patterns as text, PostgreSQL's domain
||| CHECK checks run-time values, and the generated `.d.ts` types the attribute with arkregex. This module only spares an
||| Idris author a literal the database would refuse.
module Grizzle.Edsl.Regex

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Encoding.Nfc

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

||| No flag set (`u` is always on): `{ s := True } noFlags` makes `.` match every code point.
public export
noFlags : PatternFlags
noFlags = MkPatternFlags False

||| Whether a source is a pattern of grizzle's grammar.
public export
isPattern : Compiled -> Bool
isPattern (CompiledTo _) = True
isPattern (NotPattern _) = False

||| A pattern of grizzle's grammar: its flags and source as written (what the description carries), with the proof
||| that the engine's parser takes them. A match is decided by `compilePattern`'s automaton itself, so a pattern is
||| sound whoever builds it; `regexLit` builds it while the module is type-checked, refusing a source outside the
||| grammar at its call.
public export
record Pattern where
  constructor MkCompiledPattern
  flags : PatternFlags
  source : String
  0 compiles : isPattern (compilePattern flags source) = True

||| `regexLit noFlags "^i_[0-9a-z]{1,32}$"`: the pattern, parsed while the module is type-checked; a source outside
||| grizzle's grammar is refused here with the grammar's reason.
export %macro
regexLit : PatternFlags -> String -> Elab Pattern
regexLit fl src =
  case compilePattern fl src of
    NotPattern fault => fail (formatRefusalKind (PatternRefused src fault))
    CompiledTo _ => if not (nfcLiteral src) then fail (formatRefusalKind (LiteralNotNfc src)) else do
      flT <- quote fl
      srcT <- quote src
      check `(Grizzle.Edsl.Regex.MkCompiledPattern ~(flT) ~(srcT) Refl)

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types

||| A refinement type of text: `{ x : text | x matches every pattern, x has at most the bound's bytes }`, every text NFC.
public export
record RegexRefinement where
  constructor MkRegexRefinement
  name : QualName
  patterns : NonEmpty Pattern
  bytes : MaxBytes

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

||| Whether `lit` is a member of the refinement type: NFC, within its bytes, matching every pattern.
public export
member : RegexRefinement -> String -> Bool
member r lit =
  andB (noNul (unpack lit))
    (andB (nfcLiteral lit) (andB (withinBytes (bytes r) lit) (allMatch (neToList (patterns r)) lit)))

||| `lit` is a member of `r`, by the type checker's reduction of `member`.
public export
Matches : RegexRefinement -> String -> Type
Matches r lit = member r lit = True

||| A literal of a refinement type, with its membership proof.
public export
data RefinedText : RegexRefinement -> Type where
  MkRefinedText : (lit : String) -> (0 ok : Matches r lit) -> RefinedText r

export
refinedText : RefinedText r -> String
refinedText (MkRefinedText lit _) = lit

-- The first reason a literal is not a member, for the message; `member` runs once, the reasons only on a refusal.
public export
data NonMember : Type where
  NotNfc : NonMember
  OutsidePatterns : NonMember
  IsMember : NonMember

public export
nonMember : RegexRefinement -> String -> NonMember
nonMember r lit =
  if member r lit then IsMember else (if nfcLiteral lit then OutsidePatterns else NotNfc)

||| `refinementLit ItemId "i_42"`: a literal of `ItemId`, its membership decided here; a literal that is not NFC, has
||| more bytes than the bound or misses a pattern is refused with the refinement's name.
export %macro
refinementLit : (r : RegexRefinement) -> (lit : String) -> Elab (RefinedText r)
refinementLit r lit =
  case nonMember r lit of
    IsMember => do
      litT <- quote lit
      check `(Grizzle.Edsl.Regex.MkRefinedText ~(litT) Refl)
    NotNfc => fail (formatRefusalKind (LiteralNotNfc lit))
    OutsidePatterns => fail (formatRefusalKind (LiteralOutsideRefinement (name r) lit))
