module Grizzle.Emit.TsAst

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Text
import Data.Vect
import Grizzle.Emit.Runtime

%default total

-- The one TypeScript AST every emitter writes. One module value prints to three files that cannot drift: `.g.js`
-- (every type erased), `.g.d.ts` (its declarations), and `.ts` (both: admin/<root>.ts in production, and the tests'
-- counterpart of a generated module, which must typecheck under TypeScript 7.1 with isolatedDeclarations and
-- erasableSyntaxOnly, verbatimModuleSyntax and noUnusedParameters, its declaration emit equal to the .g.d.ts).
-- Every construct is erasable by construction: no
-- enum, no namespace, no parameter property, no `?`, no `null`, no `undefined`, no `any`.

------------------------------------------------------------------------------------------------------------------------
-- Names

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An ES2026 IdentifierName that is not a reserved word.
export
data TsName : Type where
  MkTsName : String -> TsName

export
tsNameText : TsName -> String
tsNameText (MkTsName s) = s

export
Eq TsName where
  MkTsName a == MkTsName b = a == b

=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
reserved : List String
reserved =
  [ "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum"
  , "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null"
  , "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield"
  , "let", "static", "implements", "interface", "package", "private", "protected", "public", "await", "arguments"
  , "eval", "undefined", "NaN", "Infinity", "any", "unknown", "never", "number", "bigint", "boolean", "string"
  , "symbol", "object"
  -- what the printer writes unqualified, and the runtime's and the edge's aliases, which only Runtime's members print
  , "Record", "Readonly", "ReadonlyArray", "Uint8Array", "R", "E", "c", "_c" ]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isStartChar : Char -> Bool
isStartChar c = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$'

isPartChar : Char -> Bool
isPartChar c = isStartChar c || (c >= '0' && c <= '9')

-- An IdentifierName over ASCII (grizzle's names are ASCII by the checker), not reserved, and not starting with `$$`,
-- which `tsIdent` keeps for escaped names so the escape is injective.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
isStartChar : Char -> Bool
isStartChar c = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$'

public export
isPartChar : Char -> Bool
isPartChar c = isStartChar c || (c >= '0' && c <= '9')

||| An IdentifierName over ASCII (grizzle's names are ASCII by the checker), not reserved, and not starting with `$$`,
||| which an escaped name's spelling keeps for itself, so the escape is injective.
public export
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
isTsName : String -> Bool
isTsName s = case unpack s of
  [] => False
  ('$' :: '$' :: _) => False
  (c :: cs) => isStartChar c && all isPartChar cs && not (elem s reserved)

||| Whether a text can be a property key written bare (`{ k: v }`, `e.k`): any IdentifierName, reserved words
||| included.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isPropertyName : String -> Bool
isPropertyName s = case unpack s of
  [] => False
  (c :: cs) => isStartChar c && all isPartChar cs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data TsNameCheck = ValidTsName TsName | InvalidTsName String

export
tsName : String -> TsNameCheck
tsName s = if isTsName s then ValidTsName (MkTsName s) else InvalidTsName s
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A TypeScript name: a text that is one as it stands (an ES2026 IdentifierName, not reserved), or any other text,
||| spelled by its escape (`$$` and each character's code point in hex, `_` before each). Each constructor holds the
||| erased proof of which it is, so no escaped text passes as a name and no name is escaped.
export
data TsName : Type where
  BareTsName    : (s : String) -> (0 ok : isTsName s = True) -> TsName
  EscapedTsName : (raw : String) -> (0 ok : isTsName raw = False) -> TsName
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

hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (ord '0' + n) else chr (ord 'a' + n - 10)

hexOf : Int -> List Char
hexOf n = [hexDigit (n `div` 4096 `mod` 16), hexDigit (n `div` 256 `mod` 16), hexDigit (n `div` 16 `mod` 16), hexDigit (n `mod` 16)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- A code point in hex: four digits below U+10000, six from there (each `_`-delimited in tsIdent, so injective).
hexCodePoint : Int -> List Char
hexCodePoint n = if n < 65536 then hexOf n else hexDigit (n `div` 1048576 `mod` 16) :: hexDigit (n `div` 65536 `mod` 16) :: hexOf n

||| A total, injective spelling of any text as a TypeScript name: the identity on names, else `$$` and each
||| character's code point in hex, `_` before each.
export
tsIdent : String -> TsName
tsIdent s =
  if isTsName s then MkTsName s
  else MkTsName ("$$" ++ pack (concatMap (\c => '_' :: hexCodePoint (ord c)) (unpack s)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A code point in hex: four digits below U+10000, six from there (each `_`-delimited, so injective).
hexCodePoint : Int -> List Char
hexCodePoint n = if n < 65536 then hexOf n else hexDigit (n `div` 1048576 `mod` 16) :: hexDigit (n `div` 65536 `mod` 16) :: hexOf n

||| A name as the printer writes it.
export
tsNameText : TsName -> String
tsNameText (BareTsName s _) = s
tsNameText (EscapedTsName raw _) = "$$" ++ pack (concatMap (\c => '_' :: hexCodePoint (ord c)) (unpack raw))

export
Eq TsName where
  a == b = tsNameText a == tsNameText b

export
Ord TsName where
  compare a b = compare (tsNameText a) (tsNameText b)

||| A text the checker admitted as a TypeScript name: one, or not one (a name the module would have to escape).
public export
data TsNameCheck = ValidTsName TsName | InvalidTsName

export
tsName : String -> TsNameCheck
tsName s with (isTsName s) proof ok
  _ | True = ValidTsName (BareTsName s ok)
  _ | False = InvalidTsName

||| A name the printer writes as given, its proof decided when it is written (`tsNameLit "admin"`): a literal that is
||| no name does not type-check.
export
tsNameLit : (s : String) -> {auto 0 ok : isTsName s = True} -> TsName
tsNameLit s = BareTsName s ok

||| A total, injective spelling of any text as a TypeScript name: the identity on names, else its escape.
export
tsIdent : String -> TsName
tsIdent s with (isTsName s) proof ok
  _ | True = BareTsName s ok
  _ | False = EscapedTsName s ok

||| A property key, decided once: written bare (an IdentifierName, reserved words included), `__proto__` (bare where a
||| type or a member read names it, computed in an object literal, so it defines an own property, not the prototype),
||| or quoted. A literal in a key's position is one (`FromString`).
public export
data PropKey : Type where
  ProtoKey  : PropKey
  BareKey   : (s : String) -> (0 ok : isPropertyName s = True) -> PropKey
  QuotedKey : (s : String) -> (0 ok : isPropertyName s = False) -> PropKey

public export
propKey : String -> PropKey
propKey "__proto__" = ProtoKey
propKey s with (isPropertyName s) proof ok
  _ | True = BareKey s ok
  _ | False = QuotedKey s ok

public export
FromString PropKey where
  fromString = propKey

||| A key's text, as a JSON member or a string literal states it.
public export
keyText : PropKey -> String
keyText ProtoKey = "__proto__"
keyText (BareKey s _) = s
keyText (QuotedKey s _) = s

export
Eq PropKey where
  a == b = keyText a == keyText b

||| Keys in their texts' order (code points, as UTF-8 bytes order them).
export
Ord PropKey where
  compare a b = compare (keyText a) (keyText b)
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

------------------------------------------------------------------------------------------------------------------------
-- Types, expressions, declarations

mutual
  public export
  data TsType : Type where
    TString : TsType
    TNumber : TsType
    TBigint : TsType
    TBoolean : TsType
    ||| Uint8Array
    TBytes : TsType
    TNever : TsType
    TLitString : String -> TsType
    TLitNumber : Integer -> TsType
    ||| A type the module declares (`ItemId`, `TitlesInput`).
    TRef : TsName -> List TsType -> TsType
    ||| A type of the runtime or the edge (`R.Read<I, O, R>`), its arguments counted by its type.
    TRun : RType n -> Vect n TsType -> TsType
    ||| `{ readonly k: T; … }`, every member present.
    TRecord : List TsField -> TsType
    ||| ReadonlyArray<T>
    TArray : TsType -> TsType
    ||| readonly [A, B]
    TTuple : List TsType -> TsType
    ||| A | B, in the order given.
    TUnion : List1 TsType -> TsType

  ||| A record member: its key (quoted when not a property name) and its type, always readonly.
  public export
  record TsField where
    constructor MkTsField
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    key : String
=======
    key : PropKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    key : PropKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    key : PropKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    key : PropKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    type : TsType

||| Whether an arrow handed a codec kit reads it: its kit parameter is `c`, or `_c` (which `noUnusedParameters` admits).
public export
data KitUse = UsesKit | IgnoresKit

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data TsExpr : Type where
  ||| A name the module binds (a parameter, a guard, an export).
  EName : TsName -> TsExpr
  ||| A call of a runtime or edge function, its arguments counted by its type (Grizzle.Emit.Runtime).
  ERun : RMember n -> Vect n TsExpr -> TsExpr
  ||| A call of a method of the kit a codec is handed, `c.<method>(...)`.
  EKit : Method k n -> Vect n TsExpr -> TsExpr
  ||| A runtime function passed as a value.
  ERunValue : RValue -> TsExpr
  ||| `(a, c, b) => e`: an arrow the runtime hands a codec kit, bound as `c` between its other parameters; the only
  ||| binder of `c`, which no other name spells.
  EKitArrow : List TsName -> KitUse -> List TsName -> TsExpr -> TsExpr
  ||| `e.k`, or `e["k"]` when k is not a property name.
  EProp : TsExpr -> String -> TsExpr
  EString : String -> TsExpr
  EInteger : Integer -> TsExpr
  EBigint : Integer -> TsExpr
  EBool : Bool -> TsExpr
  EArray : List TsExpr -> TsExpr
  ||| Keys in the order given.
  EObject : List (String, TsExpr) -> TsExpr
  ECall : TsExpr -> List TsExpr -> TsExpr
  ||| `(a, b) => e`, parameters typed by context.
  EArrow : List TsName -> TsExpr -> TsExpr
  ||| A type guard for the runtime's narrowing: `(_t: unknown): _t is T => true` in .ts, `(_t) => true` in .js.
  EGuard : TsType -> TsExpr
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mutual
  ||| One item of an encoder's parameter list: one parameter, or a relation input's field arrays, one parameter each
  ||| (`...c.columns(…)`), spread in their order.
  public export
  data ParamItem = OneParam TsExpr | SpreadParams TsExpr

  public export
  data TsExpr : Type where
    ||| A name the module binds (a parameter, a guard, an export).
    EName : TsName -> TsExpr
    ||| A call of a runtime or edge function, its arguments counted by its type (Grizzle.Emit.Runtime).
    ERun : RMember n -> Vect n TsExpr -> TsExpr
    ||| A call of a method of the kit a codec is handed, `c.<method>(...)`.
    EKit : Method k n -> Vect n TsExpr -> TsExpr
    ||| A runtime function passed as a value.
    ERunValue : RValue -> TsExpr
    ||| `(a, c, b) => e`: an arrow the runtime hands a codec kit, bound as `c` between its other parameters; the only
    ||| binder of `c`, which no other name spells.
    EKitArrow : List TsName -> KitUse -> List TsName -> TsExpr -> TsExpr
    ||| `e.k`, or `e["k"]` when k is not a property name.
    EProp : TsExpr -> PropKey -> TsExpr
    EString : String -> TsExpr
    EInteger : Integer -> TsExpr
    EBigint : Integer -> TsExpr
    EBool : Bool -> TsExpr
    EArray : List TsExpr -> TsExpr
    ||| Keys in the order given.
    EObject : List (PropKey, TsExpr) -> TsExpr
    ||| `xs.map(f)`: an array's elements, each by `f`.
    EMap : TsExpr -> TsExpr -> TsExpr
    ||| `xs.concat(ys)`: an array followed by another's elements.
    EConcat : TsExpr -> TsExpr -> TsExpr
    ||| `(a, b) => e`, parameters typed by context.
    EArrow : List TsName -> TsExpr -> TsExpr
    ||| A type guard for the runtime's narrowing: `(_t: unknown): _t is T => true` in .ts, `(_t) => true` in .js.
    EGuard : TsType -> TsExpr
    ||| An encoder's parameter list, `[$1, …]`.
    EParams : List ParamItem -> TsExpr
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ||| `a === b`.
    EEq : TsExpr -> TsExpr -> TsExpr
    ||| `(c ? a : b)`: a choice TypeScript narrows in each branch by `c`.
    ECond : TsExpr -> TsExpr -> TsExpr -> TsExpr
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data TsDecl : Type where
  ||| `import * as R from "@bjornpagen/grizzle/run"` (.js, .ts); `import type * as R from …` (.d.ts): the runtime's or
  ||| the edge's namespace, under its fixed alias and published specifier.
  DImport : Import -> TsDecl
  ||| `export type X = T` (.d.ts, .ts).
  DTypeAlias : TsName -> TsType -> TsDecl
  ||| `export interface X { … }` (.d.ts, .ts).
  DInterface : TsName -> List TsField -> TsDecl
  ||| .js: `export const x = e;` .ts: `export const x: T = e;` .d.ts: `export declare const x: T;` The value prints as
  ||| given: the emitters wrap exported values in the runtime's deep freeze, which keeps the contextual type.
  DConst : TsName -> TsType -> TsExpr -> TsDecl
  ||| `const x = e;` in .js and .ts, absent from .d.ts.
  DLocal : TsName -> TsExpr -> TsDecl

public export
record TsModule where
  constructor MkTsModule
  decls : List TsDecl

public export
data TsTarget = Js | Dts | Ts

------------------------------------------------------------------------------------------------------------------------
-- Printing: deterministic, LF, tab indentation, a final newline

||| A JavaScript string literal, double-quoted: `"` and `\` escaped, control characters as \u escapes.
export
tsString : String -> String
tsString s = "\"" ++ pack (concatMap esc (unpack s)) ++ "\""
  where
    esc : Char -> List Char
    esc '"' = ['\\', '"']
    esc '\\' = ['\\', '\\']
    esc '\n' = ['\\', 'n']
    esc '\r' = ['\\', 'r']
    esc '\t' = ['\\', 't']
    esc c = if ord c < 32 || ord c == 0x2028 || ord c == 0x2029 then '\\' :: 'u' :: hexOf (ord c) else [c]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
printKey : String -> String
printKey k = if isPropertyName k then k else tsString k
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A key in a type or a member: bare, or quoted.
printKey : PropKey -> String
printKey ProtoKey = "__proto__"
printKey (BareKey s _) = s
printKey (QuotedKey s _) = tsString s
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

-- `R.a.b`: a path under an import's alias.
printRef : Import -> List String -> String
printRef i p = joinBy "." (importAlias i :: p)

commaSep : List String -> String
commaSep = joinBy ", "

mutual
  export
  printType : TsType -> String
  printType TString = "string"
  printType TNumber = "number"
  printType TBigint = "bigint"
  printType TBoolean = "boolean"
  printType TBytes = "Uint8Array"
  printType TNever = "never"
  printType (TLitString s) = tsString s
  printType (TLitNumber n) = show n
  printType (TRef q []) = tsNameText q
  printType (TRef q args) = tsNameText q ++ "<" ++ commaSep (printTypes args) ++ ">"
  printType (TRun t []) = let (i, n) = typeRef t in printRef i [n]
  printType (TRun t args) = let (i, n) = typeRef t in printRef i [n] ++ "<" ++ commaSep (printTypesV args) ++ ">"
  printType (TRecord []) = "Readonly<Record<string, never>>"
  printType (TRecord fs) = "{ " ++ joinBy "; " (printFields fs) ++ " }"
  printType (TArray t) = "ReadonlyArray<" ++ printType t ++ ">"
  printType (TTuple ts) = "readonly [" ++ commaSep (printTypes ts) ++ "]"
  printType (TUnion (t ::: ts)) = joinBy " | " (printType t :: printTypes ts)

  printTypes : List TsType -> List String
  printTypes [] = []
  printTypes (t :: ts) = printType t :: printTypes ts

  printTypesV : Vect n TsType -> List String
  printTypesV [] = []
  printTypesV (t :: ts) = printType t :: printTypesV ts

  printFields : List TsField -> List String
  printFields [] = []
  printFields (MkTsField k t :: fs) = ("readonly " ++ printKey k ++ ": " ++ printType t) :: printFields fs

kitName : KitUse -> String
kitName UsesKit    = "c"
kitName IgnoresKit = "_c"

-- An expression whose text starts with `{`: an object, or a member read or call on one.
startsWithBrace : TsExpr -> Bool
startsWithBrace (EObject _) = True
startsWithBrace (EProp e _) = startsWithBrace e
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
startsWithBrace (ECall f _) = startsWithBrace f
startsWithBrace _ = False

-- An object literal's key: `__proto__` as a computed key, so it defines an own property, not the prototype.
memberKey : String -> String
memberKey "__proto__" = "[\"__proto__\"]"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
startsWithBrace (EMap e _) = startsWithBrace e
startsWithBrace (EConcat e _) = startsWithBrace e
startsWithBrace _ = False

-- An object literal's key: `__proto__` as a computed key, so it defines an own property, not the prototype.
memberKey : PropKey -> String
memberKey ProtoKey = "[\"__proto__\"]"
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
memberKey k = printKey k

mutual
  export
  printExpr : TsTarget -> TsExpr -> String
  printExpr _ (EName q) = tsNameText q
  printExpr t (ERun m args) = let (i, p) = memberRef m in printRef i p ++ "(" ++ commaSep (printExprsV t args) ++ ")"
  printExpr t (EKit m args) = "c." ++ methodName m ++ "(" ++ commaSep (printExprsV t args) ++ ")"
  printExpr _ (ERunValue v) = let (i, p, _) = valueRef v in printRef i p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  printExpr t (EProp e k) = if isPropertyName k then receiver t e ++ "." ++ k else receiver t e ++ "[" ++ tsString k ++ "]"
=======
  printExpr t (EProp e ProtoKey) = receiver t e ++ ".__proto__"
  printExpr t (EProp e (BareKey k _)) = receiver t e ++ "." ++ k
  printExpr t (EProp e (QuotedKey k _)) = receiver t e ++ "[" ++ tsString k ++ "]"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  printExpr t (EProp e ProtoKey) = receiver t e ++ ".__proto__"
  printExpr t (EProp e (BareKey k _)) = receiver t e ++ "." ++ k
  printExpr t (EProp e (QuotedKey k _)) = receiver t e ++ "[" ++ tsString k ++ "]"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  printExpr t (EProp e ProtoKey) = receiver t e ++ ".__proto__"
  printExpr t (EProp e (BareKey k _)) = receiver t e ++ "." ++ k
  printExpr t (EProp e (QuotedKey k _)) = receiver t e ++ "[" ++ tsString k ++ "]"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  printExpr t (EProp e ProtoKey) = receiver t e ++ ".__proto__"
  printExpr t (EProp e (BareKey k _)) = receiver t e ++ "." ++ k
  printExpr t (EProp e (QuotedKey k _)) = receiver t e ++ "[" ++ tsString k ++ "]"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  printExpr _ (EString s) = tsString s
  printExpr _ (EInteger n) = if n < 0 then "(" ++ show n ++ ")" else show n
  printExpr _ (EBigint n) = if n < 0 then "(" ++ show n ++ "n)" else show n ++ "n"
  printExpr _ (EBool b) = if b then "true" else "false"
  printExpr t (EArray es) = "[" ++ commaSep (printExprs t es) ++ "]"
  printExpr _ (EObject []) = "{}"
  printExpr t (EObject kvs) = "{ " ++ commaSep (printMembers t kvs) ++ " }"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  printExpr t (ECall f as) = receiver t f ++ "(" ++ commaSep (printExprs t as) ++ ")"
=======
  printExpr t (EMap e f) = receiver t e ++ ".map(" ++ printExpr t f ++ ")"
  printExpr t (EConcat e f) = receiver t e ++ ".concat(" ++ printExpr t f ++ ")"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  printExpr t (EMap e f) = receiver t e ++ ".map(" ++ printExpr t f ++ ")"
  printExpr t (EConcat e f) = receiver t e ++ ".concat(" ++ printExpr t f ++ ")"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  printExpr t (EMap e f) = receiver t e ++ ".map(" ++ printExpr t f ++ ")"
  printExpr t (EConcat e f) = receiver t e ++ ".concat(" ++ printExpr t f ++ ")"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  printExpr t (EMap e f) = receiver t e ++ ".map(" ++ printExpr t f ++ ")"
  printExpr t (EConcat e f) = receiver t e ++ ".concat(" ++ printExpr t f ++ ")"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  printExpr t (EArrow ps body) = "(" ++ commaSep (map tsNameText ps) ++ ") => " ++ arrowBody t body
  printExpr t (EKitArrow before use after body) =
    "(" ++ commaSep (map tsNameText before ++ [kitName use] ++ map tsNameText after) ++ ") => " ++ arrowBody t body
  printExpr Js (EGuard _) = "(_t) => true"
  printExpr _ (EGuard ty) = "(_t: unknown): _t is " ++ printType ty ++ " => true"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  printExpr t (EParams items) = "[" ++ commaSep (printItems t items) ++ "]"
=======
  printExpr t (EParams items) = "[" ++ commaSep (printItems t items) ++ "]"
  printExpr t (EEq a b) = printExpr t a ++ " === " ++ printExpr t b
  printExpr t (ECond c a b) = "(" ++ printExpr t c ++ " ? " ++ printExpr t a ++ " : " ++ printExpr t b ++ ")"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  printItems : TsTarget -> List ParamItem -> List String
  printItems _ [] = []
  printItems t (OneParam e :: rest) = printExpr t e :: printItems t rest
  printItems t (SpreadParams e :: rest) = ("..." ++ printExpr t e) :: printItems t rest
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

  -- An expression a member is read from or that is called: an arrow, a guard and a number are parenthesized, so `.`
  -- and `(` apply to the whole (`42.k` would read a decimal point).
  receiver : TsTarget -> TsExpr -> String
  receiver t e@(EArrow _ _) = "(" ++ printExpr t e ++ ")"
  receiver t e@(EGuard _) = "(" ++ printExpr t e ++ ")"
  receiver t e@(EKitArrow _ _ _ _) = "(" ++ printExpr t e ++ ")"
  receiver t e@(EInteger _) = "(" ++ printExpr t e ++ ")"
  receiver t e = printExpr t e

  -- A body that would start with `{` is parenthesized, so it is not read as a block.
  arrowBody : TsTarget -> TsExpr -> String
  arrowBody t e = if startsWithBrace e then "(" ++ printExpr t e ++ ")" else printExpr t e

  printExprs : TsTarget -> List TsExpr -> List String
  printExprs _ [] = []
  printExprs t (e :: es) = printExpr t e :: printExprs t es

  printExprsV : TsTarget -> Vect n TsExpr -> List String
  printExprsV _ [] = []
  printExprsV t (e :: es) = printExpr t e :: printExprsV t es

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  printMembers : TsTarget -> List (String, TsExpr) -> List String
=======
  printMembers : TsTarget -> List (PropKey, TsExpr) -> List String
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  printMembers : TsTarget -> List (PropKey, TsExpr) -> List String
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  printMembers : TsTarget -> List (PropKey, TsExpr) -> List String
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  printMembers : TsTarget -> List (PropKey, TsExpr) -> List String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  printMembers _ [] = []
  printMembers t ((k, v) :: rest) = (memberKey k ++ ": " ++ printExpr t v) :: printMembers t rest

-- An interface with no member is the empty record (`{}` would admit any non-null value).
printInterface : TsName -> List TsField -> String
printInterface n [] = "export interface " ++ tsNameText n ++ " extends Readonly<Record<string, never>> {}"
printInterface n fs =
  fastConcat (("export interface " ++ tsNameText n ++ " {\n") :: map (\f => "\t" ++ f ++ ";\n") (printFields fs) ++ ["}"])

||| A declaration in a target: printed, or a form the target has none of (a type in .js, a local in .d.ts).
public export
data PrintedDecl = Emitted String | NotInTarget

||| One declaration in a target.
export
printDecl : TsTarget -> TsDecl -> PrintedDecl
printDecl Dts (DImport i) = Emitted ("import type * as " ++ importAlias i ++ " from " ++ tsString (importSpecifier i) ++ ";")
printDecl _ (DImport i) = Emitted ("import * as " ++ importAlias i ++ " from " ++ tsString (importSpecifier i) ++ ";")
printDecl Js (DTypeAlias _ _) = NotInTarget
printDecl _ (DTypeAlias n t) = Emitted ("export type " ++ tsNameText n ++ " = " ++ printType t ++ ";")
printDecl Js (DInterface _ _) = NotInTarget
printDecl _ (DInterface n fs) = Emitted (printInterface n fs)
printDecl Js (DConst n _ e) = Emitted ("export const " ++ tsNameText n ++ " = " ++ printExpr Js e ++ ";")
printDecl Ts (DConst n t e) = Emitted ("export const " ++ tsNameText n ++ ": " ++ printType t ++ " = " ++ printExpr Ts e ++ ";")
printDecl Dts (DConst n t _) = Emitted ("export declare const " ++ tsNameText n ++ ": " ++ printType t ++ ";")
printDecl Dts (DLocal _ _) = NotInTarget
printDecl t (DLocal n e) = Emitted ("const " ++ tsNameText n ++ " = " ++ printExpr t e ++ ";")

printedText : PrintedDecl -> String
printedText (Emitted s) = s
printedText NotInTarget = ""

||| Two declarations are one when their `.ts` forms (which hold every part) are one text.
export
Eq TsDecl where
  a == b = printedText (printDecl Ts a) == printedText (printDecl Ts b)

chunks : TsTarget -> List TsDecl -> List String
chunks _ [] = []
chunks t (d :: ds) = case printDecl t d of
  Emitted s => "\n" :: s :: "\n" :: chunks t ds
  NotInTarget => chunks t ds

||| A module in a target: a header line, then each declaration, one blank line apart, and a final newline, in one
||| concatenation.
export
printTs : TsTarget -> TsModule -> String
printTs t (MkTsModule ds) = fastConcat ("// Generated by grizzle generate. Do not edit.\n" :: chunks t ds)
