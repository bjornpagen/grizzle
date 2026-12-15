||| A pattern's source as grizzle reads it: its flags, and why a source is refused (the construct, by its code-point
||| offset and length, and the reason). Below the description (Grizzle.Desc.Ast's PatternDesc) and the regex grammar
||| (Grizzle.Regex.Ir), which both read it.
module Grizzle.Regex.Source

%default total

||| A pattern's flags: `u` always (it fixes the escape grammar and reads code points), and `s` or not (whether `.`
||| matches a line terminator). The one choice is the one field, so no other flag and no missing `u` is expressible.
public export
record PatternFlags where
  constructor MkPatternFlags
  s : Bool

||| The flags' wire texts, in their canonical order.
public export
patternFlagTexts : PatternFlags -> List String
patternFlagTexts f = if f.s then ["s", "u"] else ["u"]

||| Why a pattern is refused: ECMAScript (flag u) itself refuses it, or it is valid ECMAScript outside the regular
||| subset PostgreSQL's ARE shares.
public export
data PatternReason : Type where
  UnmatchedClose : PatternReason
  UnterminatedGroup : PatternReason
  UnterminatedClass : PatternReason
  NothingToRepeat : PatternReason
  IncompleteQuantifier : PatternReason
  LoneBracket : PatternReason
  QuantifierOutOfOrder : PatternReason
  TrailingBackslash : PatternReason
  InvalidEscape : PatternReason
  InvalidUnicodeEscape : PatternReason
  InvalidHexEscape : PatternReason
  InvalidControlEscape : PatternReason
  InvalidGroup : PatternReason
  ClassRangeOutOfOrder : PatternReason
  ClassRangeOfSet : PatternReason
  Lookahead : PatternReason
  Lookbehind : PatternReason
  NamedGroup : PatternReason
  InlineModifiers : PatternReason
  LazyQuantifier : PatternReason
  Backreference : PatternReason
  NamedBackreference : PatternReason
  PropertyEscape : PatternReason
  WhitespaceClass : PatternReason
  WordBoundary : PatternReason
  NulCharacter : PatternReason
  LoneSurrogate : PatternReason

||| Where and why a pattern is refused: the construct as the author wrote it, by its first code point's offset and
||| its length in code points (Refusal.Format quotes it from the pattern's own source, so it is never respelled), and
||| the reason.
public export
record PatternFault where
  constructor MkPatternFault
  offset : Nat
  span : Nat
  reason : PatternReason

