||| The Idris API's diagnostics corpus: every refusal its macros raise while a module is type-checked, each a `failing`
||| block holding the exact message `Grizzle.Refusal.Format` writes. The module type-checks exactly when every block
||| fails with its message, so a changed text or a refusal that no longer fires fails the check.
module Diagnostics.Edsl

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Regex

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

public export
ItemH : Heading
ItemH = MkHeading (MkQualName (MkSchemaName "Qti") "Item")
  [ MkAttribute "id" (TyRefinement (MkQualName (MkSchemaName "Qti") "ItemId"))
  , MkAttribute "stamped" TyTimestamp
  , MkAttribute "title" TyText ] Refl

-- The accepted forms, beside their refusals.

title : ColToken ItemH "title" TyText
title = resolveCol ItemH "title"

key : ColSet ItemH ["id", "title"]
key = cols ItemH "id" ["title"]

failing "`Qti.Item` has no attribute `titel`; did you mean `title`?"
  misspelt : ColToken ItemH "titel" TyText
  misspelt = resolveCol ItemH "titel"

failing "`Qti.Item` has no attribute `zzzzz`"
  unknown : ColToken ItemH "zzzzz" TyText
  unknown = resolveCol ItemH "zzzzz"

failing "Mismatch between: TyText and TyInt4"
  wrongType : ColToken ItemH "title" TyInt4
  wrongType = resolveCol ItemH "title"

failing "`Qti.Item` names the attribute `id` twice; drop the second"
  repeated : ColSet ItemH ["id", "id"]
  repeated = cols ItemH "id" ["id"]

-- Refinement literals

public export
itemPattern : Pattern
itemPattern = regexLit noFlags "^i_[0-9a-z]{1,32}$"

public export
ItemId : RegexRefinement
ItemId = MkRegexRefinement (MkQualName (MkSchemaName "Qti") "ItemId") (MkNonEmpty itemPattern []) (AtMostBytes 34)

item42 : RefinedText ItemId
item42 = refinementLit ItemId "i_42"

failing "is not a value of `Qti.ItemId`"
  outsidePattern : RefinedText ItemId
  outsidePattern = refinementLit ItemId "x_42"

failing "is not a value of `Qti.ItemId`"
  tooLong : RefinedText ItemId
  tooLong = refinementLit ItemId "i_0123456789abcdefghijklmnopqrstuv"

failing "is not in Unicode Normalization Form C"
  decomposed : RefinedText ItemId
  decomposed = refinementLit ItemId "i_e\x301"

failing "Mismatch between: True and False"
  forged : RefinedText ItemId
  forged = MkRefinedText "x_42" Refl
