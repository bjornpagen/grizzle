||| Printable ASCII text (U+0020 to U+007E), typed per character: a text of them holds no U+0000 (which no
||| PostgreSQL text can), no control character and nothing past ASCII, by construction, so a printer that writes only
||| these needs no check of its output and no internal error for one it cannot print.
module Grizzle.Base.Ascii

%default total

||| Whether a character is printable ASCII, U+0020 to U+007E.
public export
isPrintableAscii : Char -> Bool
isPrintableAscii c = let n = ord c in if n >= 0x20 then n <= 0x7E else False

||| One printable ASCII character.
public export
record AsciiChar where
  constructor MkAsciiChar
  character : Char
  0 printable : isPrintableAscii character = True

||| A character written in the source, proved printable where it is written.
public export
ascii : (c : Char) -> {auto 0 ok : isPrintableAscii c = True} -> AsciiChar
ascii c = MkAsciiChar c ok

||| A text of printable ASCII characters.
public export
AsciiText : Type
AsciiText = List AsciiChar

||| A nibble's uppercase hexadecimal digit: the last four bits of a number, decided bit by bit (so the normaliser
||| reduces it on a literal).
public export
hexDigit : Bits32 -> AsciiChar
hexDigit v =
  let d = v `mod` 16 in
  if d < 8
    then (if d < 4 then (if d < 2 then (if d < 1 then ascii '0' else ascii '1') else (if d < 3 then ascii '2' else ascii '3'))
          else (if d < 6 then (if d < 5 then ascii '4' else ascii '5') else (if d < 7 then ascii '6' else ascii '7')))
    else (if d < 12 then (if d < 10 then (if d < 9 then ascii '8' else ascii '9') else (if d < 11 then ascii 'A' else ascii 'B'))
          else (if d < 14 then (if d < 13 then ascii 'C' else ascii 'D') else (if d < 15 then ascii 'E' else ascii 'F')))

||| `w` uppercase hexadecimal digits of a number, most significant first (its value modulo 16^w).
public export
hexWidth : Nat -> Bits32 -> AsciiText
hexWidth w v = go w v []
  where
    go : Nat -> Bits32 -> AsciiText -> AsciiText
    go Z _ acc = acc
    go (S k) x acc = go k (x `div` 16) (hexDigit x :: acc)

||| A number's last decimal digit.
public export
decimalDigit : Bits8 -> AsciiChar
decimalDigit v =
  let d = v `mod` 10 in
  if d < 5
    then (if d < 2 then (if d < 1 then ascii '0' else ascii '1') else (if d < 3 then ascii '2' else (if d < 4 then ascii '3' else ascii '4')))
    else (if d < 7 then (if d < 6 then ascii '5' else ascii '6') else (if d < 8 then ascii '7' else (if d < 9 then ascii '8' else ascii '9')))

||| A byte's decimal numeral, as `show` writes it: no leading zero.
public export
decimalBits8 : Bits8 -> AsciiText
decimalBits8 n =
  if n >= 100 then [decimalDigit (n `div` 100), decimalDigit (n `div` 10), decimalDigit n]
  else if n >= 10 then [decimalDigit (n `div` 10), decimalDigit n]
  else [decimalDigit n]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

||| An ASCII text's characters (opaque, so a law about a spelling names it whole).
export
asciiChars : AsciiText -> List Char
asciiChars = map character
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
