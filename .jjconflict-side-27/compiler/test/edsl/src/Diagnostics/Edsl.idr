||| The Idris API's diagnostics corpus: the refusals its macros raise while a module is type-checked and the programs
||| its types refuse, each a `failing` block holding the message it must fail with, beside the accepted program it
||| differs from. compiler/test/edsl/counterparts.sh builds this module on every gate, so a block that no longer fails, or
||| fails with another message, fails the gate; compiler/test/negatives.sh holds each block's naming and its bug tag.
module Diagnostics.Edsl

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
import Grizzle.Edsl.Rule
import Grizzle.Edsl.Query

%language ElabReflection
%hide Language.Reflection.TT.Name
%hide Language.Reflection.TT.UserName
%default total

public export
qti : (s : String) -> {auto 0 named : followsNameRule (nameRule s) = True} -> QualName
qti s = MkQualName (MkSchemaName "Qti") (MkUserName s named)

public export
ItemId : Refinement (qti "ItemId") EText
ItemId = refinement (Str.matchingWithin (regex "^i_[0-9a-z]{1,32}$") 34)

public export
ItemH : RelHeading
ItemH = MkRelHeading (qti "Item")
  [ MkAttr "id" (ERefinement (qti "ItemId"))
  , MkAttr "stamped" ETimestamp
  , MkAttr "title" EText ] Refl

itemRow : Row (InTuple ItemH) ItemH
itemRow = TupleRow

-- Columns: the accepted forms, beside their refusals.

title : Col ItemH "title" EText
title = col itemRow "title"

-- bug B01 (control title): a column the heading lacks
failing "`Qti.Item` has no attribute `titel`; did you mean `title`?"
  misspelt : Col ItemH "titel" EText
  misspelt = col itemRow "titel"

failing "`Qti.Item` has no attribute `zzzzz`"
  unknown : Col ItemH "zzzzz" EText
  unknown = col itemRow "zzzzz"

-- bug B01 (control title): a column read at a type its heading does not give it
failing "Mismatch between: EText and EInt4"
  wrongType : Col ItemH "title" EInt4
  wrongType = col itemRow "title"

Item : Relation InsertOnly ItemH
Item = relation ItemH [refined ItemId, TransactionTime, Str.anyText] (\r => [col r "id"])

failing "Can't find an implementation for So (adjacentDiffer [\"id\", \"id\"]"
  twiceKeyed : Relation InsertOnly ItemH
  twiceKeyed = relation ItemH [refined ItemId, TransactionTime, Str.anyText] (\r => [col r "id", col r "id"])

-- Literals of a text refinement type: membership decided while the module is type-checked.

item42 : Literal (ERefinement (qti "ItemId"))
item42 = ofText ItemId "i_42"

||| The longest member, 34 bytes: its run is checked step by step, linear in its length.
item32 : Literal (ERefinement (qti "ItemId"))
item32 = ofText ItemId "i_0123456789abcdefghijklmnopqrstuv"

failing "is not a value of `Qti.ItemId`"
  outsidePattern : Literal (ERefinement (qti "ItemId"))
  outsidePattern = ofText ItemId "x_42"

-- bug B34 (control item32): a 34-byte literal's membership ran exponential in its length (the derivative automaton,
-- run by one reduction, rebuilt every earlier state at each step); one code point past the pattern refuses it
failing "is not a value of `Qti.ItemId`"
  pastPattern : Literal (ERefinement (qti "ItemId"))
  pastPattern = ofText ItemId "i_0123456789abcdefghijklmnopqrstuV"

-- bug B34 (control item32): the byte bound refuses a literal one byte past it
failing "is not a value of `Qti.ItemId`"
  pastBound : Literal (ERefinement (qti "ItemId"))
  pastBound = ofText ItemId "i_0123456789abcdefghijklmnopqrstuvw"

-- bug B14 (control item42): a decomposed literal, which is no value of any text type
failing "is not in Unicode Normalization Form C"
  decomposed : Literal (ERefinement (qti "ItemId"))
  decomposed = ofText ItemId "i_e\x301"

-- Rules: each runs in a scope of its own, so a variable stands only in the rule that declares it.

OutH : RelHeading
OutH = MkRelHeading (qti "out") [MkAttr "id" (ERefinement (qti "ItemId"))] Refl

ownVariable : Rule NoParams OutH
ownVariable = rule OutH (\_ => do
  x <- vars Item
  atom Item (\r => [col r "id" .= v x "id"])
  let inner = rule {ps = NoParams} OutH (\_ => do
        y <- vars Item
        atom Item (\r => [col r "id" .= v y "id"])
        project ["id" ~> v y "id"])
  project ["id" ~> v x "id"])

-- bug B08 (control ownVariable): a variable of another rule, standing in a rule built inside it
failing "Mismatch between: sc (implicitly bound at EmptyFC) and sc (implicitly bound at EmptyFC)"
  foreignVariable : Rule NoParams OutH
  foreignVariable = rule OutH (\_ => do
    x <- vars Item
    atom Item (\r => [col r "id" .= v x "id"])
    let inner = rule {ps = NoParams} OutH (\_ => do
          y <- vars Item
          atom Item (\r => [col r "id" .= v y "id"])
          project ["id" ~> v x "id"])
    project ["id" ~> v x "id"])
