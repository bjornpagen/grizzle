||| A split's separator (Desc SourceBuiltin's split and splitLast, the IR's BSplit and BSplitLast): one Unicode scalar
||| value but U+0000, so an occurrence of its UTF-8 bytes is the character itself and never bytes inside another, and no
||| split is of the empty separator.
module Grizzle.Desc.Separator

%default total

||| Whether a text is one Unicode scalar value but U+0000.
public export
isSeparator : String -> Bool
isSeparator s = (length (unpack s) == 1) && not (elem '\0' (unpack s))

public export
record Separator where
  constructor MkSeparator
  text : String
  0 valid : isSeparator text = True

export
Eq Separator where
  a == b = a.text == b.text

noNulOf : (a, b : Bool) -> (a && not b) = True -> b = False
noNulOf True False _ = Refl
noNulOf True True prf = absurd prf
noNulOf False _ prf = absurd prf

||| A separator holds no U+0000 (a SQL text literal of it needs no check).
export
0 separatorNoNul : (s : Separator) -> elem '\0' (unpack s.text) = False
separatorNoNul (MkSeparator t v) = noNulOf _ _ v
