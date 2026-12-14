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
-- A module states no import of Effect or of a login module: the printer derives each from what the module uses, so
-- none can be missing or unused. The printer is public, so a test proves a printed text by Refl.

------------------------------------------------------------------------------------------------------------------------
-- What a module reaches outside itself

||| The modules of "effect" a generated module uses, each imported by its own name.
public export
data EffectModule
  = FxCause | FxClock | FxContext | FxData | FxDeferred | FxDuration | FxEffect | FxExit | FxFiber | FxLatch | FxLayer
  | FxRef | FxSchedule | FxScope | FxSemaphore | FxStream

public export
effectModuleName : EffectModule -> String
effectModuleName FxCause     = "Cause"
effectModuleName FxClock     = "Clock"
effectModuleName FxContext   = "Context"
effectModuleName FxData      = "Data"
effectModuleName FxDeferred  = "Deferred"
effectModuleName FxDuration  = "Duration"
effectModuleName FxEffect    = "Effect"
effectModuleName FxExit      = "Exit"
effectModuleName FxFiber     = "Fiber"
effectModuleName FxLatch     = "Latch"
effectModuleName FxLayer     = "Layer"
effectModuleName FxRef       = "Ref"
effectModuleName FxSchedule  = "Schedule"
effectModuleName FxScope     = "Scope"
effectModuleName FxSemaphore = "Semaphore"
effectModuleName FxStream    = "Stream"

public export
allEffectModules : List EffectModule
allEffectModules =
  [ FxCause, FxClock, FxContext, FxData, FxDeferred, FxDuration, FxEffect, FxExit, FxFiber, FxLatch, FxLayer, FxRef
  , FxSchedule, FxScope, FxSemaphore, FxStream ]

||| The JavaScript globals a generated module calls or constructs.
public export
data JsGlobal
  = GArray | GBigInt | GDataView | GDate | GError | GJSON | GMath | GNumber | GObject | GPromise | GString | GSymbol
  | GTextDecoder | GTextEncoder | GUint8Array

public export
jsGlobalName : JsGlobal -> String
jsGlobalName GArray       = "Array"
jsGlobalName GBigInt      = "BigInt"
jsGlobalName GDataView    = "DataView"
jsGlobalName GDate        = "Date"
jsGlobalName GError       = "Error"
jsGlobalName GJSON        = "JSON"
jsGlobalName GMath        = "Math"
jsGlobalName GNumber      = "Number"
jsGlobalName GObject      = "Object"
jsGlobalName GPromise     = "Promise"
jsGlobalName GString      = "String"
jsGlobalName GSymbol      = "Symbol"
jsGlobalName GTextDecoder = "TextDecoder"
jsGlobalName GTextEncoder = "TextEncoder"
jsGlobalName GUint8Array  = "Uint8Array"

public export
allJsGlobals : List JsGlobal
allJsGlobals =
  [ GArray, GBigInt, GDataView, GDate, GError, GJSON, GMath, GNumber, GObject, GPromise, GString, GSymbol, GTextDecoder
  , GTextEncoder, GUint8Array ]

------------------------------------------------------------------------------------------------------------------------
-- Names

||| An ES2026 IdentifierName that is not a reserved word.
export
data TsName : Type where
  MkTsName : String -> TsName

public export
tsNameText : TsName -> String
tsNameText (MkTsName s) = s

export
Eq TsName where
  MkTsName a == MkTsName b = a == b

public export
reserved : List String
reserved =
  [ "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum"
  , "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null"
  , "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield"
  , "let", "static", "implements", "interface", "package", "private", "protected", "public", "await", "arguments"
  , "eval", "undefined", "NaN", "Infinity", "any", "unknown", "never", "number", "bigint", "boolean", "string"
  , "symbol", "object"
  -- what the printer writes unqualified, and the runtime's and the edge's aliases, which only Runtime's members print
  , "Record", "Readonly", "ReadonlyArray", "Iterable", "R", "E", "c", "_c" ]
  -- every Effect module and global a module may reach, so no declared name shadows one
  ++ map effectModuleName allEffectModules ++ map jsGlobalName allJsGlobals

public export
isStartChar : Char -> Bool
isStartChar c = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$'

public export
isPartChar : Char -> Bool
isPartChar c = isStartChar c || (c >= '0' && c <= '9')

-- An IdentifierName over ASCII (grizzle's names are ASCII by the checker), not reserved, and not starting with `$$`,
-- which `tsIdent` keeps for escaped names (`$$_`) and the class forms' bases (`$$base_`), so neither can collide.
public export
isTsName : String -> Bool
isTsName s = case unpack s of
  [] => False
  ('$' :: '$' :: _) => False
  (c :: cs) => isStartChar c && all isPartChar cs && not (elem s reserved)

||| Whether a text can be a property key written bare (`{ k: v }`, `e.k`): any IdentifierName, reserved words
||| included.
public export
isPropertyName : String -> Bool
isPropertyName s = case unpack s of
  [] => False
  (c :: cs) => isStartChar c && all isPartChar cs

public export
data TsNameCheck = ValidTsName TsName | InvalidTsName String

export
tsName : String -> TsNameCheck
tsName s = if isTsName s then ValidTsName (MkTsName s) else InvalidTsName s

public export
hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (ord '0' + n) else chr (ord 'a' + n - 10)

public export
hexOf : Int -> List Char
hexOf n = [hexDigit (n `div` 4096 `mod` 16), hexDigit (n `div` 256 `mod` 16), hexDigit (n `div` 16 `mod` 16), hexDigit (n `mod` 16)]

-- A code point in hex: four digits below U+10000, six from there (each `_`-delimited in tsIdent, so injective).
public export
hexCodePoint : Int -> List Char
hexCodePoint n = if n < 65536 then hexOf n else hexDigit (n `div` 1048576 `mod` 16) :: hexDigit (n `div` 65536 `mod` 16) :: hexOf n

||| A total, injective spelling of any text as a TypeScript name: the identity on names, else `$$` and each
||| character's code point in hex, `_` before each.
public export
tsIdent : String -> TsName
tsIdent s =
  if isTsName s then MkTsName s
  else MkTsName ("$$" ++ pack (concatMap (\c => '_' :: hexCodePoint (ord c)) (unpack s)))

-- The local a class form extends (isolatedDeclarations admits no expression in `extends`): `$$base_<name>`.
public export
baseName : TsName -> String
baseName n = "$$base_" ++ tsNameText n

||| A generated login module, `./<login>.login.g.js`, whose exports a schema module imports by name.
public export
record LoginModule where
  constructor MkLoginModule
  login : TsName

public export
loginSpecifier : LoginModule -> String
loginSpecifier m = "./" ++ tsNameText m.login ++ ".login.g.js"

------------------------------------------------------------------------------------------------------------------------
-- Types, expressions, statements, declarations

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
    TVoid : TsType
    TUnknown : TsType
    TLitString : String -> TsType
    TLitNumber : Integer -> TsType
    ||| A type the module declares (`ItemId`, `TitlesInput`), or a type parameter in scope.
    TRef : TsName -> List TsType -> TsType
    ||| A type of the runtime or the edge (`R.Read<I, O, R>`), its arguments counted by its type.
    TRun : RType n -> Vect n TsType -> TsType
    ||| A type under an Effect module (`Effect.Effect<A, E, R>`, `Scope.Scope`); the module is imported by use.
    TEffect : EffectModule -> String -> List TsType -> TsType
    ||| A type a login module exports; imported by use.
    TLogin : LoginModule -> TsName -> List TsType -> TsType
    ||| Promise<T>
    TPromise : TsType -> TsType
    ||| Iterable<T>
    TIterable : TsType -> TsType
    ||| `(a: A, b: B) => R`
    TFunction : List TsParam -> TsType -> TsType
    ||| `{ readonly k: T; … }`, every member present.
    TRecord : List TsField -> TsType
    ||| ReadonlyArray<T>
    TArray : TsType -> TsType
    ||| readonly [A, B]
    TTuple : List TsType -> TsType
    ||| A | B, in the order given.
    TUnion : List1 TsType -> TsType
    ||| A & B, in the order given.
    TIntersection : List1 TsType -> TsType

  ||| A record member: its key (quoted when not a property name) and its type, always readonly.
  public export
  record TsField where
    constructor MkTsField
    key : String
    type : TsType

  ||| A parameter and its type (printed in .ts and .d.ts, erased in .js).
  public export
  record TsParam where
    constructor MkTsParam
    name : TsName
    type : TsType

||| A type parameter and its bound: `<K extends string>`.
public export
record TsTypeParam where
  constructor MkTsTypeParam
  name : TsName
  bound : TsType

||| Whether an arrow handed a codec kit reads it: its kit parameter is `c`, or `_c` (which `noUnusedParameters` admits).
public export
data KitUse = UsesKit | IgnoresKit

public export
data BinaryOp
  = StrictEq | StrictNotEq | And | Or | Plus | Minus | Times | Divide | Less | LessEq | Greater | GreaterEq
  | InstanceOf | In

public export
data UnaryOp = Not | Negate | TypeOf

mutual
  public export
  data TsExpr : Type where
    ||| A name the module binds (a parameter, a guard, an export, a local).
    EName : TsName -> TsExpr
    ||| A call of a runtime or edge function, its arguments counted by its type (Grizzle.Emit.Runtime).
    ERun : RMember n -> Vect n TsExpr -> TsExpr
    ||| A call of a method of the kit a codec is handed, `c.<method>(...)`.
    EKit : Method k n -> Vect n TsExpr -> TsExpr
    ||| A runtime function passed as a value.
    ERunValue : RValue -> TsExpr
    ||| An Effect module's namespace (`Effect`, `Data`); its members by EProp. Imported by use.
    EEffect : EffectModule -> TsExpr
    ||| A value a login module exports; imported by use.
    ELogin : LoginModule -> TsName -> TsExpr
    ||| A JavaScript global (`BigInt`, `TextEncoder`).
    EGlobal : JsGlobal -> TsExpr
    ||| `(a, c, b) => e`: an arrow the runtime hands a codec kit, bound as `c` between its other parameters; the only
    ||| binder of `c`, which no other name spells.
    EKitArrow : List TsName -> KitUse -> List TsName -> TsExpr -> TsExpr
    ||| `e.k`, or `e["k"]` when k is not a property name.
    EProp : TsExpr -> String -> TsExpr
    ||| `e[i]`: a cell of a row, an element of an array (never a table of descriptors).
    EIndex : TsExpr -> TsExpr -> TsExpr
    EString : String -> TsExpr
    EInteger : Integer -> TsExpr
    EBigint : Integer -> TsExpr
    EBool : Bool -> TsExpr
    EArray : List TsExpr -> TsExpr
    ||| Keys in the order given.
    EObject : List (String, TsExpr) -> TsExpr
    ECall : TsExpr -> List TsExpr -> TsExpr
    ||| `f<A, B>(a, …)` in .ts, `f(a, …)` in .js: a call whose type arguments no argument determines
    ||| (`Deferred.makeUnsafe<void, X>()`).
    ECallTyped : TsExpr -> List1 TsType -> List TsExpr -> TsExpr
    ||| `new X(a, …)`
    ENew : TsExpr -> List TsExpr -> TsExpr
    ||| `a op b`, parenthesized by precedence.
    EBinary : BinaryOp -> TsExpr -> TsExpr -> TsExpr
    EUnary : UnaryOp -> TsExpr -> TsExpr
    ||| `c ? a : b`
    ECond : TsExpr -> TsExpr -> TsExpr -> TsExpr
    ||| `(a, b) => e`, parameters typed by context.
    EArrow : List TsName -> TsExpr -> TsExpr
    ||| `(a, b) => { … }`, parameters typed by context.
    EArrowBlock : List TsName -> List TsStmt -> TsExpr
    ||| A function typed in full, for a module-local one (`DLocal n (EFunction …)`): .ts
    ||| `<K extends B>(a: A): R => { … }`, .js `(a) => { … }`.
    EFunction : List TsTypeParam -> List TsParam -> TsType -> List TsStmt -> TsExpr
    ||| A type guard for the runtime's narrowing: `(_t: unknown): _t is T => true` in .ts, `(_t) => true` in .js.
    EGuard : TsType -> TsExpr

  ||| A statement. No local is rebound (a mutable cell is a member, SAssign), and every switch case ends.
  public export
  data TsStmt : Type where
    ||| `const x = e;`
    SConst : TsName -> TsExpr -> TsStmt
    ||| `e;`
    SExpr : TsExpr -> TsStmt
    ||| `o.k = e;`
    SAssign : TsExpr -> String -> TsExpr -> TsStmt
    SReturn : TsExpr -> TsStmt
    SThrow : TsExpr -> TsStmt
    ||| `if (c) { … } else { … }`: an empty else prints none, an else of one `if` prints `else if`.
    SIf : TsExpr -> List TsStmt -> List TsStmt -> TsStmt
    ||| `switch (e) { case "a": case "b": { … } … }`, each case in its own block.
    SSwitch : TsExpr -> List TsCase -> SwitchEnd -> TsStmt

  ||| A switch case: its labels, its statements, and how it ends, so none falls through.
  public export
  data TsCase : Type where
    MkTsCase : (labels : List1 String) -> (body : List TsStmt) -> (exit : TsExit) -> TsCase

  public export
  data TsExit : Type where
    ExitReturn : TsExpr -> TsExit
    ExitThrow : TsExpr -> TsExit

  ||| After the cases: control continues past the switch, or a `default` case.
  public export
  data SwitchEnd : Type where
    FallsOut : SwitchEnd
    Default : List TsStmt -> TsExit -> SwitchEnd

public export
data TsDecl : Type where
  ||| `import * as R from "@bjornpagen/grizzle/run"` (.js, .ts); `import type * as R from …` (.d.ts): the runtime's or
  ||| the edge's namespace, under its fixed alias and published specifier.
  DImport : Import -> TsDecl
  ||| `export type X<K extends B> = T` (.d.ts, .ts).
  DTypeAlias : TsName -> List TsTypeParam -> TsType -> TsDecl
  ||| `export interface X extends A, B { … }` (.d.ts, .ts).
  DInterface : TsName -> List TsType -> List TsField -> TsDecl
  ||| .js: `export const x = e;` .ts: `export const x: T = e;` .d.ts: `export declare const x: T;` The value prints as
  ||| given: the emitters wrap exported values in the runtime's deep freeze, which keeps the contextual type.
  DConst : TsName -> TsType -> TsExpr -> TsDecl
  ||| `const x = e;` in .js and .ts, absent from .d.ts.
  DLocal : TsName -> TsExpr -> TsDecl
  ||| `export interface X { k: T; … }` whose members are writable cells (a session's state, written by SAssign): the
  ||| one form whose members are not readonly (.d.ts, .ts).
  DCells : TsName -> List TsField -> TsDecl
  ||| An exported function: .ts `export const f = <K extends B>(a: A): R => { … };`, .js untyped,
  ||| .d.ts `export declare const f: <K extends B>(a: A) => R;`
  DFunction : TsName -> List TsTypeParam -> List TsParam -> TsType -> List TsStmt -> TsDecl
  ||| `export class X extends Data.TaggedError("X")` with these fields, through a typed base (`$$base_X`, Effect's own
  ||| constructor type), since isolatedDeclarations admits no expression in `extends`. No fields: `new X()`.
  DTaggedError : TsName -> List TsField -> TsDecl
  ||| `export class Q extends Context.Service<Q, Shape>()("key")`, through a typed base as DTaggedError.
  DService : TsName -> String -> TsType -> TsDecl

||| A declaration and its doc comment's lines (none: no comment).
public export
record TsItem where
  constructor MkTsItem
  doc : List String
  decl : TsDecl

||| A module: the comment lines after the generated header line, and its declarations.
public export
record TsModule where
  constructor MkTsModule
  header : List String
  items : List TsItem

public export
data TsTarget = Js | Dts | Ts

------------------------------------------------------------------------------------------------------------------------
-- Printing: deterministic, LF, tab indentation, a final newline

||| A JavaScript string literal, double-quoted: `"` and `\` escaped, control characters as \u escapes.
public export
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

public export
printKey : String -> String
printKey k = if isPropertyName k then k else tsString k

-- `R.a.b`: a path under an import's alias.
public export
printRef : Import -> List String -> String
printRef i p = joinBy "." (importAlias i :: p)

public export
commaSep : List String -> String
commaSep = joinBy ", "

public export
tabs : Nat -> String
tabs Z = ""
tabs (S k) = "\t" ++ tabs k

-- Where a type stands: a function type inside a union or an intersection, and a union inside an intersection, are
-- parenthesized.
public export
data TypeSite = TopType | InUnion | InIntersection

mutual
  public export
  printTypeAt : TypeSite -> TsType -> String
  printTypeAt _ TString = "string"
  printTypeAt _ TNumber = "number"
  printTypeAt _ TBigint = "bigint"
  printTypeAt _ TBoolean = "boolean"
  printTypeAt _ TBytes = "Uint8Array"
  printTypeAt _ TNever = "never"
  printTypeAt _ TVoid = "void"
  printTypeAt _ TUnknown = "unknown"
  printTypeAt _ (TLitString s) = tsString s
  printTypeAt _ (TLitNumber n) = show n
  printTypeAt _ (TRef q args) = tsNameText q ++ typeArgs args
  printTypeAt _ (TRun t []) = let (i, n) = typeRef t in printRef i [n]
  printTypeAt _ (TRun t args) = let (i, n) = typeRef t in printRef i [n] ++ "<" ++ commaSep (printTypesV args) ++ ">"
  printTypeAt _ (TEffect m n args) = effectModuleName m ++ "." ++ n ++ typeArgs args
  printTypeAt _ (TLogin _ n args) = tsNameText n ++ typeArgs args
  printTypeAt _ (TPromise t) = "Promise<" ++ printTypeAt TopType t ++ ">"
  printTypeAt _ (TIterable t) = "Iterable<" ++ printTypeAt TopType t ++ ">"
  printTypeAt TopType (TFunction ps r) = printFunctionType ps r
  printTypeAt _ (TFunction ps r) = "(" ++ printFunctionType ps r ++ ")"
  printTypeAt _ (TRecord []) = "Readonly<Record<string, never>>"
  printTypeAt _ (TRecord fs) = "{ " ++ joinBy "; " (printFields fs) ++ " }"
  printTypeAt _ (TArray t) = "ReadonlyArray<" ++ printTypeAt TopType t ++ ">"
  printTypeAt _ (TTuple ts) = "readonly [" ++ commaSep (printTypes ts) ++ "]"
  printTypeAt InIntersection (TUnion ts) = "(" ++ printUnion ts ++ ")"
  printTypeAt _ (TUnion ts) = printUnion ts
  printTypeAt _ (TIntersection (t ::: ts)) = joinBy " & " (printTypeAt InIntersection t :: printTypesAt InIntersection ts)

  public export
  printUnion : List1 TsType -> String
  printUnion (t ::: ts) = joinBy " | " (printTypeAt InUnion t :: printTypesAt InUnion ts)

  public export
  printFunctionType : List TsParam -> TsType -> String
  printFunctionType ps r = "(" ++ commaSep (printParams ps) ++ ") => " ++ printTypeAt TopType r

  public export
  typeArgs : List TsType -> String
  typeArgs [] = ""
  typeArgs args = "<" ++ commaSep (printTypes args) ++ ">"

  public export
  printTypes : List TsType -> List String
  printTypes ts = printTypesAt TopType ts

  public export
  printTypesAt : TypeSite -> List TsType -> List String
  printTypesAt _ [] = []
  printTypesAt s (t :: ts) = printTypeAt s t :: printTypesAt s ts

  public export
  printTypesV : Vect n TsType -> List String
  printTypesV [] = []
  printTypesV (t :: ts) = printTypeAt TopType t :: printTypesV ts

  public export
  printFields : List TsField -> List String
  printFields [] = []
  printFields (MkTsField k t :: fs) = ("readonly " ++ printKey k ++ ": " ++ printTypeAt TopType t) :: printFields fs

  public export
  printParams : List TsParam -> List String
  printParams [] = []
  printParams (MkTsParam n t :: ps) = (tsNameText n ++ ": " ++ printTypeAt TopType t) :: printParams ps

public export
printType : TsType -> String
printType t = printTypeAt TopType t

public export
printTypeParams : List TsTypeParam -> String
printTypeParams [] = ""
printTypeParams ps = "<" ++ commaSep (go ps) ++ ">"
  where
    go : List TsTypeParam -> List String
    go [] = []
    go (MkTsTypeParam n b :: rest) = (tsNameText n ++ " extends " ++ printType b) :: go rest

public export
kitName : KitUse -> String
kitName UsesKit    = "c"
kitName IgnoresKit = "_c"

public export
binaryText : BinaryOp -> String
binaryText StrictEq    = "==="
binaryText StrictNotEq = "!=="
binaryText And         = "&&"
binaryText Or          = "||"
binaryText Plus        = "+"
binaryText Minus       = "-"
binaryText Times       = "*"
binaryText Divide      = "/"
binaryText Less        = "<"
binaryText LessEq      = "<="
binaryText Greater     = ">"
binaryText GreaterEq   = ">="
binaryText InstanceOf  = "instanceof"
binaryText In          = "in"

-- JavaScript's precedence, ECMA-262's grammar levels: 2 arrow and conditional, 3 ||, 4 &&, 8 equality, 9 relational,
-- 11 additive, 12 multiplicative, 14 unary, 17 call, member and new with arguments, 18 a primary expression.
public export
binaryPrecedence : BinaryOp -> Nat
binaryPrecedence Or          = 3
binaryPrecedence And         = 4
binaryPrecedence StrictEq    = 8
binaryPrecedence StrictNotEq = 8
binaryPrecedence Less        = 9
binaryPrecedence LessEq      = 9
binaryPrecedence Greater     = 9
binaryPrecedence GreaterEq   = 9
binaryPrecedence InstanceOf  = 9
binaryPrecedence In          = 9
binaryPrecedence Plus        = 11
binaryPrecedence Minus       = 11
binaryPrecedence Times       = 12
binaryPrecedence Divide      = 12

public export
precedence : TsExpr -> Nat
precedence (EKitArrow _ _ _ _) = 2
precedence (EArrow _ _) = 2
precedence (EArrowBlock _ _) = 2
precedence (EFunction _ _ _ _) = 2
precedence (EGuard _) = 2
precedence (ECond _ _ _) = 2
precedence (EBinary op _ _) = binaryPrecedence op
precedence (EUnary _ _) = 14
precedence (ERun _ _) = 17
precedence (EKit _ _) = 17
precedence (EProp _ _) = 17
precedence (EIndex _ _) = 17
precedence (ECall _ _) = 17
precedence (ECallTyped _ _ _) = 17
precedence (ENew _ _) = 17
-- a negative number prints parenthesized already; a number is parenthesized as a receiver (`42.k` reads a decimal)
precedence _ = 18

-- An expression whose text starts with `{`: an object, or an expression that begins with one.
public export
startsWithBrace : TsExpr -> Bool
startsWithBrace (EObject _) = True
startsWithBrace (EProp e _) = startsWithBrace e
startsWithBrace (EIndex e _) = startsWithBrace e
startsWithBrace (ECall f _) = startsWithBrace f
startsWithBrace (ECallTyped f _ _) = startsWithBrace f
startsWithBrace (EBinary op l _) = precedence l >= binaryPrecedence op && startsWithBrace l
startsWithBrace (ECond c _ _) = precedence c > 2 && startsWithBrace c
startsWithBrace _ = False

-- A `new` target: a name or a member chain of names, else parenthesized (`new (f())()`).
public export
isNewTarget : TsExpr -> Bool
isNewTarget (EName _) = True
isNewTarget (EEffect _) = True
isNewTarget (ELogin _ _) = True
isNewTarget (EGlobal _) = True
isNewTarget (EProp e _) = isNewTarget e
isNewTarget _ = False

public export
isUnary : TsExpr -> Bool
isUnary (EUnary _ _) = True
isUnary _ = False

-- An object literal's key: `__proto__` as a computed key, so it defines an own property, not the prototype.
public export
memberKey : String -> String
memberKey "__proto__" = "[\"__proto__\"]"
memberKey k = printKey k

public export
paren : String -> String
paren s = "(" ++ s ++ ")"

mutual
  ||| An expression in a target, its blocks' statements one deeper than `d`.
  public export
  printExprAt : TsTarget -> Nat -> TsExpr -> String
  printExprAt _ _ (EName q) = tsNameText q
  printExprAt t d (ERun m args) = let (i, p) = memberRef m in printRef i p ++ "(" ++ commaSep (printExprsV t d args) ++ ")"
  printExprAt t d (EKit m args) = "c." ++ methodName m ++ "(" ++ commaSep (printExprsV t d args) ++ ")"
  printExprAt _ _ (ERunValue v) = let (i, p, _) = valueRef v in printRef i p
  printExprAt _ _ (EEffect m) = effectModuleName m
  printExprAt _ _ (ELogin _ n) = tsNameText n
  printExprAt _ _ (EGlobal g) = jsGlobalName g
  printExprAt t d (EProp e k) = if isPropertyName k then receiver t d e ++ "." ++ k else receiver t d e ++ "[" ++ tsString k ++ "]"
  printExprAt t d (EIndex e i) = receiver t d e ++ "[" ++ printExprAt t d i ++ "]"
  printExprAt _ _ (EString s) = tsString s
  printExprAt _ _ (EInteger n) = if n < 0 then "(" ++ show n ++ ")" else show n
  printExprAt _ _ (EBigint n) = if n < 0 then "(" ++ show n ++ "n)" else show n ++ "n"
  printExprAt _ _ (EBool b) = if b then "true" else "false"
  printExprAt t d (EArray es) = "[" ++ commaSep (printExprs t d es) ++ "]"
  printExprAt _ _ (EObject []) = "{}"
  printExprAt t d (EObject kvs) = "{ " ++ commaSep (printMembers t d kvs) ++ " }"
  printExprAt t d (ECall f as) = receiver t d f ++ "(" ++ commaSep (printExprs t d as) ++ ")"
  printExprAt Js d (ECallTyped f _ as) = receiver Js d f ++ "(" ++ commaSep (printExprs Js d as) ++ ")"
  printExprAt t d (ECallTyped f (a ::: as') as) =
    receiver t d f ++ "<" ++ commaSep (printTypes (a :: as')) ++ ">(" ++ commaSep (printExprs t d as) ++ ")"
  printExprAt t d (ENew f as) =
    "new " ++ (if isNewTarget f then printExprAt t d f else paren (printExprAt t d f)) ++ "(" ++ commaSep (printExprs t d as) ++ ")"
  printExprAt t d (EBinary op l r) =
    let p = binaryPrecedence op in
    operand (precedence l < p) (printExprAt t d l) ++ " " ++ binaryText op ++ " " ++ operand (precedence r <= p) (printExprAt t d r)
  printExprAt t d (EUnary Not e) = "!" ++ operand (precedence e < 14) (printExprAt t d e)
  printExprAt t d (EUnary Negate e) = "-" ++ operand (precedence e < 14 || isUnary e) (printExprAt t d e)
  printExprAt t d (EUnary TypeOf e) = "typeof " ++ operand (precedence e < 14) (printExprAt t d e)
  printExprAt t d (ECond c a b) =
    operand (precedence c <= 2) (printExprAt t d c) ++ " ? " ++ printExprAt t d a ++ " : " ++ printExprAt t d b
  printExprAt t d (EArrow ps body) = "(" ++ commaSep (map tsNameText ps) ++ ") => " ++ arrowBody t d body
  printExprAt t d (EArrowBlock ps body) = "(" ++ commaSep (map tsNameText ps) ++ ") => " ++ printBlock t d body
  printExprAt Js d (EFunction _ ps _ body) = "(" ++ commaSep (paramNames ps) ++ ") => " ++ printBlock Js d body
  printExprAt t d (EFunction tps ps r body) =
    printTypeParams tps ++ "(" ++ commaSep (printParams ps) ++ "): " ++ printType r ++ " => " ++ printBlock t d body
  printExprAt t d (EKitArrow before use after body) =
    "(" ++ commaSep (map tsNameText before ++ [kitName use] ++ map tsNameText after) ++ ") => " ++ arrowBody t d body
  printExprAt Js _ (EGuard _) = "(_t) => true"
  printExprAt _ _ (EGuard ty) = "(_t: unknown): _t is " ++ printType ty ++ " => true"

  public export
  operand : Bool -> String -> String
  operand True s = paren s
  operand False s = s

  -- An expression a member is read from or that is called: anything below a member expression is parenthesized, and a
  -- number, so `.` and `(` apply to the whole (`42.k` would read a decimal point).
  public export
  receiver : TsTarget -> Nat -> TsExpr -> String
  receiver t d e@(EInteger _) = paren (printExprAt t d e)
  receiver t d e = operand (precedence e < 17) (printExprAt t d e)

  -- A body that would start with `{` is parenthesized, so it is not read as a block.
  public export
  arrowBody : TsTarget -> Nat -> TsExpr -> String
  arrowBody t d e = if startsWithBrace e then paren (printExprAt t d e) else printExprAt t d e

  public export
  paramNames : List TsParam -> List String
  paramNames [] = []
  paramNames (MkTsParam n _ :: ps) = tsNameText n :: paramNames ps

  public export
  printExprs : TsTarget -> Nat -> List TsExpr -> List String
  printExprs _ _ [] = []
  printExprs t d (e :: es) = printExprAt t d e :: printExprs t d es

  public export
  printExprsV : TsTarget -> Nat -> Vect n TsExpr -> List String
  printExprsV _ _ [] = []
  printExprsV t d (e :: es) = printExprAt t d e :: printExprsV t d es

  public export
  printMembers : TsTarget -> Nat -> List (String, TsExpr) -> List String
  printMembers _ _ [] = []
  printMembers t d ((k, v) :: rest) = (memberKey k ++ ": " ++ printExprAt t d v) :: printMembers t d rest

  ||| `{`, each statement on its own line one tab deeper than `d`, `}` at `d`; `{}` when empty.
  public export
  printBlock : TsTarget -> Nat -> List TsStmt -> String
  printBlock _ _ [] = "{}"
  printBlock t d ss = "{\n" ++ concat (printStmts t (S d) ss) ++ tabs d ++ "}"

  -- Each statement at depth d, every line ended.
  public export
  printStmts : TsTarget -> Nat -> List TsStmt -> List String
  printStmts _ _ [] = []
  printStmts t d (s :: ss) = (tabs d ++ printStmt t d s ++ "\n") :: printStmts t d ss

  -- A statement's text from its first character (its indentation is the caller's).
  public export
  printStmt : TsTarget -> Nat -> TsStmt -> String
  printStmt t d (SConst n e) = "const " ++ tsNameText n ++ " = " ++ printExprAt t d e ++ ";"
  printStmt t d (SExpr e) = (if startsWithBrace e then paren (printExprAt t d e) else printExprAt t d e) ++ ";"
  printStmt t d (SAssign o k e) =
    receiver t d o ++ (if isPropertyName k then "." ++ k else "[" ++ tsString k ++ "]") ++ " = " ++ printExprAt t d e ++ ";"
  printStmt t d (SReturn e) = "return " ++ printExprAt t d e ++ ";"
  printStmt t d (SThrow e) = "throw " ++ printExprAt t d e ++ ";"
  printStmt t d (SIf c th el) = printIf t d c th el
  printStmt t d (SSwitch e cs end) =
    "switch (" ++ printExprAt t d e ++ ") {\n" ++ concat (printCases t (S d) cs) ++ printEnd t (S d) end ++ tabs d ++ "}"

  public export
  printIf : TsTarget -> Nat -> TsExpr -> List TsStmt -> List TsStmt -> String
  printIf t d c th [] = "if (" ++ printExprAt t d c ++ ") " ++ printBlock t d th
  printIf t d c th [SIf c' th' el'] = "if (" ++ printExprAt t d c ++ ") " ++ printBlock t d th ++ " else " ++ printIf t d c' th' el'
  printIf t d c th el = "if (" ++ printExprAt t d c ++ ") " ++ printBlock t d th ++ " else " ++ printBlock t d el

  public export
  printExit : TsTarget -> Nat -> TsExit -> String
  printExit t d (ExitReturn e) = "return " ++ printExprAt t d e ++ ";"
  printExit t d (ExitThrow e) = "throw " ++ printExprAt t d e ++ ";"

  -- A case's block: its statements and its exit, one deeper than its labels.
  public export
  caseBlock : TsTarget -> Nat -> List TsStmt -> TsExit -> String
  caseBlock t d body exit = "{\n" ++ concat (printStmts t (S d) body) ++ tabs (S d) ++ printExit t (S d) exit ++ "\n" ++ tabs d ++ "}"

  public export
  printCases : TsTarget -> Nat -> List TsCase -> List String
  printCases _ _ [] = []
  printCases t d (MkTsCase (l ::: ls) body exit :: cs) =
    (labelLines d l ls ++ ": " ++ caseBlock t d body exit ++ "\n") :: printCases t d cs

  -- `case "a":` per label, each on its own line, the last left open for its block.
  public export
  labelLines : Nat -> String -> List String -> String
  labelLines d l [] = tabs d ++ "case " ++ tsString l
  labelLines d l (m :: ms) = tabs d ++ "case " ++ tsString l ++ ":\n" ++ labelLines d m ms

  public export
  printEnd : TsTarget -> Nat -> SwitchEnd -> String
  printEnd _ _ FallsOut = ""
  printEnd t d (Default body exit) = tabs d ++ "default: " ++ caseBlock t d body exit ++ "\n"

||| An expression at the top level of a module.
public export
printExpr : TsTarget -> TsExpr -> String
printExpr t e = printExprAt t 0 e

-- An interface with no member and no base is the empty record (`{}` would admit any non-null value).
public export
printInterface : TsName -> List TsType -> List TsField -> String
printInterface n [] [] = "export interface " ++ tsNameText n ++ " extends Readonly<Record<string, never>> {}"
printInterface n bs [] = "export interface " ++ tsNameText n ++ " extends " ++ commaSep (printTypes bs) ++ " {}"
printInterface n bs fs =
  concat (("export interface " ++ tsNameText n ++ heritage bs ++ " {\n") :: map (\f => "\t" ++ f ++ ";\n") (printFields fs) ++ ["}"])
  where
    heritage : List TsType -> String
    heritage [] = ""
    heritage xs = " extends " ++ commaSep (printTypes xs)

-- A record of writable cells: an interface whose members are not readonly.
public export
printCells : TsName -> List TsField -> String
printCells n fs = concat (("export interface " ++ tsNameText n ++ " {\n") :: cells fs ++ ["}"])
  where
    cells : List TsField -> List String
    cells [] = []
    cells (MkTsField k t :: rest) = ("\t" ++ printKey k ++ ": " ++ printType t ++ ";\n") :: cells rest

-- A tagged error's base type: Effect's `Data.TaggedError(tag)` constructor at these fields.
-- A tagged error's constructor argument: its fields, or none (`new X()`).
public export
argsType : List TsField -> TsType
argsType [] = TVoid
argsType fs = TRecord fs

public export
taggedErrorBase : TsName -> List TsField -> TsType
taggedErrorBase n fs =
  TFunction [MkTsParam (MkTsName "args") (argsType fs)]
    (TIntersection (TEffect FxCause "YieldableError" [] ::: [TRecord (MkTsField "_tag" (TLitString (tsNameText n)) :: fs)]))

public export
serviceBase : TsName -> String -> TsType -> TsType
serviceBase n k shape = TEffect FxContext "ServiceClass" [TRef n [], TLitString k, shape]

-- `new (args: …) => …`: a constructor type, the function type's text after `new `.
public export
newType : TsType -> String
newType t = "new " ++ printType t

||| A declaration in a target: printed (the lines before its doc comment, and its own text), or a form the target has
||| none of (a type in .js, a local in .d.ts).
public export
data PrintedDecl = Emitted (List String) String | NotInTarget

public export
printDecl : TsTarget -> TsDecl -> PrintedDecl
printDecl Dts (DImport i) = Emitted [] ("import type * as " ++ importAlias i ++ " from " ++ tsString (importSpecifier i) ++ ";")
printDecl _ (DImport i) = Emitted [] ("import * as " ++ importAlias i ++ " from " ++ tsString (importSpecifier i) ++ ";")
printDecl Js (DTypeAlias _ _ _) = NotInTarget
printDecl _ (DTypeAlias n ps t) = Emitted [] ("export type " ++ tsNameText n ++ printTypeParams ps ++ " = " ++ printType t ++ ";")
printDecl Js (DInterface _ _ _) = NotInTarget
printDecl _ (DInterface n bs fs) = Emitted [] (printInterface n bs fs)
printDecl Js (DConst n _ e) = Emitted [] ("export const " ++ tsNameText n ++ " = " ++ printExpr Js e ++ ";")
printDecl Ts (DConst n t e) = Emitted [] ("export const " ++ tsNameText n ++ ": " ++ printType t ++ " = " ++ printExpr Ts e ++ ";")
printDecl Dts (DConst n t _) = Emitted [] ("export declare const " ++ tsNameText n ++ ": " ++ printType t ++ ";")
printDecl Dts (DLocal _ _) = NotInTarget
printDecl t (DLocal n e) = Emitted [] ("const " ++ tsNameText n ++ " = " ++ printExpr t e ++ ";")
printDecl Js (DCells _ _) = NotInTarget
printDecl _ (DCells n fs) = Emitted [] (printCells n fs)
printDecl Dts (DFunction n tps ps r _) =
  Emitted [] ("export declare const " ++ tsNameText n ++ ": " ++ printTypeParams tps ++ printFunctionType ps r ++ ";")
printDecl t (DFunction n tps ps r body) =
  Emitted [] ("export const " ++ tsNameText n ++ " = " ++ printExpr t (EFunction tps ps r body) ++ ";")
printDecl Js (DTaggedError n _) =
  Emitted ["const " ++ baseName n ++ " = Data.TaggedError(" ++ tsString (tsNameText n) ++ ");"]
    ("export class " ++ tsNameText n ++ " extends " ++ baseName n ++ " {}")
printDecl Ts (DTaggedError n fs) =
  Emitted ["const " ++ baseName n ++ ": " ++ newType (taggedErrorBase n fs) ++ " = Data.TaggedError(" ++ tsString (tsNameText n) ++ ");"]
    ("export class " ++ tsNameText n ++ " extends " ++ baseName n ++ " {}")
printDecl Dts (DTaggedError n fs) =
  Emitted ["declare const " ++ baseName n ++ ": " ++ newType (taggedErrorBase n fs) ++ ";"]
    ("export declare class " ++ tsNameText n ++ " extends " ++ baseName n ++ " {}")
printDecl Js (DService n k _) =
  Emitted ["const " ++ baseName n ++ " = Context.Service()(" ++ tsString k ++ ");"]
    ("export class " ++ tsNameText n ++ " extends " ++ baseName n ++ " {}")
printDecl Ts (DService n k shape) =
  Emitted ["const " ++ baseName n ++ ": " ++ printType (serviceBase n k shape) ++ " = Context.Service<" ++ tsNameText n ++ ", "
             ++ printType shape ++ ">()(" ++ tsString k ++ ");"]
    ("export class " ++ tsNameText n ++ " extends " ++ baseName n ++ " {}")
printDecl Dts (DService n k shape) =
  Emitted ["declare const " ++ baseName n ++ ": " ++ printType (serviceBase n k shape) ++ ";"]
    ("export declare class " ++ tsNameText n ++ " extends " ++ baseName n ++ " {}")

public export
printedText : PrintedDecl -> String
printedText (Emitted before s) = concat (map (++ "\n") before) ++ s
printedText NotInTarget = ""

||| Two declarations are one when their `.ts` forms (which hold every part) are one text.
export
Eq TsDecl where
  a == b = printedText (printDecl Ts a) == printedText (printDecl Ts b)

------------------------------------------------------------------------------------------------------------------------
-- Imports, derived from use

||| Where a used name comes from.
public export
data ImportSource = FromEffect | FromLogin String

||| A name a module's printed text uses, and whether as a value (then imported as one) or only in a type.
public export
data UseKind = AsValue | AsType

public export
record Use where
  constructor MkUse
  source : ImportSource
  name : String
  kind : UseKind

mutual
  public export
  typeUses : TsType -> List Use
  typeUses (TRef _ args) = typesUses args
  typeUses (TRun _ args) = typesUsesV args
  typeUses (TEffect m _ args) = MkUse FromEffect (effectModuleName m) AsType :: typesUses args
  typeUses (TLogin m n args) = MkUse (FromLogin (tsNameText m.login)) (tsNameText n) AsType :: typesUses args
  typeUses (TPromise t) = typeUses t
  typeUses (TIterable t) = typeUses t
  typeUses (TFunction ps r) = paramsUses ps ++ typeUses r
  typeUses (TRecord fs) = fieldsUses fs
  typeUses (TArray t) = typeUses t
  typeUses (TTuple ts) = typesUses ts
  typeUses (TUnion (t ::: ts)) = typeUses t ++ typesUses ts
  typeUses (TIntersection (t ::: ts)) = typeUses t ++ typesUses ts
  typeUses _ = []

  public export
  typesUses : List TsType -> List Use
  typesUses [] = []
  typesUses (t :: ts) = typeUses t ++ typesUses ts

  public export
  typesUsesV : Vect n TsType -> List Use
  typesUsesV [] = []
  typesUsesV (t :: ts) = typeUses t ++ typesUsesV ts

  public export
  fieldsUses : List TsField -> List Use
  fieldsUses [] = []
  fieldsUses (MkTsField _ t :: fs) = typeUses t ++ fieldsUses fs

  public export
  paramsUses : List TsParam -> List Use
  paramsUses [] = []
  paramsUses (MkTsParam _ t :: ps) = typeUses t ++ paramsUses ps

public export
typeParamsUses : List TsTypeParam -> List Use
typeParamsUses [] = []
typeParamsUses (MkTsTypeParam _ b :: ps) = typeUses b ++ typeParamsUses ps

-- The types an expression prints in a target: none in .js.
public export
typesIn : TsTarget -> List Use -> List Use
typesIn Js _ = []
typesIn _ us = us

mutual
  ||| What an expression uses as printed in a target (its types only where they print).
  public export
  exprUses : TsTarget -> TsExpr -> List Use
  exprUses t (ERun _ args) = exprsUsesV t args
  exprUses t (EKit _ args) = exprsUsesV t args
  exprUses _ (EEffect m) = [MkUse FromEffect (effectModuleName m) AsValue]
  exprUses _ (ELogin m n) = [MkUse (FromLogin (tsNameText m.login)) (tsNameText n) AsValue]
  exprUses t (EKitArrow _ _ _ e) = exprUses t e
  exprUses t (EProp e _) = exprUses t e
  exprUses t (EIndex e i) = exprUses t e ++ exprUses t i
  exprUses t (EArray es) = exprsUses t es
  exprUses t (EObject kvs) = membersUses t kvs
  exprUses t (ECall f as) = exprUses t f ++ exprsUses t as
  exprUses t (ECallTyped f (a ::: as') as) = exprUses t f ++ typesIn t (typesUses (a :: as')) ++ exprsUses t as
  exprUses t (ENew f as) = exprUses t f ++ exprsUses t as
  exprUses t (EBinary _ l r) = exprUses t l ++ exprUses t r
  exprUses t (EUnary _ e) = exprUses t e
  exprUses t (ECond c a b) = exprUses t c ++ exprUses t a ++ exprUses t b
  exprUses t (EArrow _ e) = exprUses t e
  exprUses t (EArrowBlock _ ss) = stmtsUses t ss
  exprUses t (EFunction tps ps r ss) = typesIn t (typeParamsUses tps ++ paramsUses ps ++ typeUses r) ++ stmtsUses t ss
  exprUses t (EGuard ty) = typesIn t (typeUses ty)
  exprUses _ _ = []

  public export
  exprsUses : TsTarget -> List TsExpr -> List Use
  exprsUses _ [] = []
  exprsUses t (e :: es) = exprUses t e ++ exprsUses t es

  public export
  exprsUsesV : TsTarget -> Vect n TsExpr -> List Use
  exprsUsesV _ [] = []
  exprsUsesV t (e :: es) = exprUses t e ++ exprsUsesV t es

  public export
  membersUses : TsTarget -> List (String, TsExpr) -> List Use
  membersUses _ [] = []
  membersUses t ((_, e) :: kvs) = exprUses t e ++ membersUses t kvs

  public export
  stmtsUses : TsTarget -> List TsStmt -> List Use
  stmtsUses _ [] = []
  stmtsUses t (s :: ss) = stmtUses t s ++ stmtsUses t ss

  public export
  stmtUses : TsTarget -> TsStmt -> List Use
  stmtUses t (SConst _ e) = exprUses t e
  stmtUses t (SExpr e) = exprUses t e
  stmtUses t (SAssign o _ e) = exprUses t o ++ exprUses t e
  stmtUses t (SReturn e) = exprUses t e
  stmtUses t (SThrow e) = exprUses t e
  stmtUses t (SIf c th el) = exprUses t c ++ stmtsUses t th ++ stmtsUses t el
  stmtUses t (SSwitch e cs end) = exprUses t e ++ casesUses t cs ++ endUses t end

  public export
  exitUses : TsTarget -> TsExit -> List Use
  exitUses t (ExitReturn e) = exprUses t e
  exitUses t (ExitThrow e) = exprUses t e

  public export
  casesUses : TsTarget -> List TsCase -> List Use
  casesUses _ [] = []
  casesUses t (MkTsCase _ body exit :: cs) = stmtsUses t body ++ exitUses t exit ++ casesUses t cs

  public export
  endUses : TsTarget -> SwitchEnd -> List Use
  endUses _ FallsOut = []
  endUses t (Default body exit) = stmtsUses t body ++ exitUses t exit

public export
valueUse : EffectModule -> Use
valueUse m = MkUse FromEffect (effectModuleName m) AsValue

||| What a declaration uses as printed in a target.
public export
declUses : TsTarget -> TsDecl -> List Use
declUses _ (DImport _) = []
declUses Js (DTypeAlias _ _ _) = []
declUses _ (DTypeAlias _ ps ty) = typeParamsUses ps ++ typeUses ty
declUses Js (DInterface _ _ _) = []
declUses Js (DCells _ _) = []
declUses _ (DCells _ fs) = fieldsUses fs
declUses _ (DInterface _ bs fs) = typesUses bs ++ fieldsUses fs
declUses Js (DConst _ _ e) = exprUses Js e
declUses Ts (DConst _ ty e) = typeUses ty ++ exprUses Ts e
declUses Dts (DConst _ ty _) = typeUses ty
declUses Dts (DLocal _ _) = []
declUses t (DLocal _ e) = exprUses t e
declUses Dts (DFunction _ tps ps r _) = typeParamsUses tps ++ paramsUses ps ++ typeUses r
declUses t (DFunction _ tps ps r body) = exprUses t (EFunction tps ps r body)
declUses Js (DTaggedError _ _) = [valueUse FxData]
declUses Ts (DTaggedError n fs) = valueUse FxData :: typeUses (taggedErrorBase n fs)
declUses Dts (DTaggedError n fs) = typeUses (taggedErrorBase n fs)
declUses Js (DService _ _ _) = [valueUse FxContext]
declUses Ts (DService n k shape) = valueUse FxContext :: typeUses (serviceBase n k shape)
declUses Dts (DService n k shape) = typeUses (serviceBase n k shape)

public export
sameSource : ImportSource -> ImportSource -> Bool
sameSource FromEffect FromEffect = True
sameSource (FromLogin a) (FromLogin b) = a == b
sameSource _ _ = False

-- A name imported from one source, valued when any use is a value.
public export
data Imported = MkImported String UseKind

-- A value use of a name makes its import a value's.
public export
eitherValue : UseKind -> UseKind -> UseKind
eitherValue AsValue _ = AsValue
eitherValue AsType k = k

-- Insert a used name into an ascending list of names from one source, a value use winning over a type use.
public export
insertImported : String -> UseKind -> List Imported -> List Imported
insertImported n k [] = [MkImported n k]
insertImported n k (MkImported m j :: rest) =
  if n == m then MkImported m (eitherValue k j) :: rest
  else if n < m then MkImported n k :: MkImported m j :: rest
  else MkImported m j :: insertImported n k rest

public export
importedFrom : ImportSource -> List Use -> List Imported
importedFrom src = foldl (\acc, u => if sameSource src u.source then insertImported u.name u.kind acc else acc) []

-- The login modules used, ascending, each once.
public export
insertLogin : String -> List String -> List String
insertLogin n [] = [n]
insertLogin n (m :: ms) = if n == m then m :: ms else if n < m then n :: m :: ms else m :: insertLogin n ms

public export
loginsUsed : List Use -> List String
loginsUsed = foldl (\acc, u => loginOf u.source acc) []
  where
    loginOf : ImportSource -> List String -> List String
    loginOf (FromLogin l) acc = insertLogin l acc
    loginOf FromEffect acc = acc

public export
isValue : Imported -> Bool
isValue (MkImported _ AsValue) = True
isValue _ = False

public export
importedName : Imported -> String
importedName (MkImported n _) = n

public export
tsImported : Imported -> String
tsImported (MkImported n AsValue) = n
tsImported (MkImported n AsType) = "type " ++ n

-- One source's import line in a target: .js imports values only; .d.ts types only; .ts marks each name used only in
-- types `type`, or the whole line when every name is.
public export
importLine : TsTarget -> String -> List Imported -> List String
importLine Js spec is = valueLine (filter isValue is)
  where
    valueLine : List Imported -> List String
    valueLine [] = []
    valueLine vs = ["import { " ++ commaSep (map importedName vs) ++ " } from " ++ tsString spec ++ ";"]
importLine _ _ [] = []
importLine Dts spec is = ["import type { " ++ commaSep (map importedName is) ++ " } from " ++ tsString spec ++ ";"]
importLine Ts spec is =
  if any isValue is then ["import { " ++ commaSep (map tsImported is) ++ " } from " ++ tsString spec ++ ";"]
  else ["import type { " ++ commaSep (map importedName is) ++ " } from " ++ tsString spec ++ ";"]

||| A module's derived imports in a target: "effect" first, then each login module, ascending.
public export
importLines : TsTarget -> List Use -> List String
importLines t us =
  importLine t "effect" (importedFrom FromEffect us)
    ++ concatMap (\l => importLine t (loginSpecifier (MkLoginModule (MkTsName l))) (importedFrom (FromLogin l) us)) (loginsUsed us)

------------------------------------------------------------------------------------------------------------------------
-- Modules

||| A doc comment: one line as `/** l */`, more as a block.
public export
docText : List String -> String
docText [] = ""
docText [l] = "/** " ++ l ++ " */\n"
docText ls = "/**\n" ++ concat (map (\l => (if l == "" then " *" else " * " ++ l) ++ "\n") ls) ++ " */\n"

public export
commentLine : String -> String
commentLine "" = "//\n"
commentLine l = "// " ++ l ++ "\n"

public export
itemChunks : TsTarget -> List TsItem -> List String
itemChunks _ [] = []
itemChunks t (MkTsItem doc d :: rest) = itemText (printDecl t d) ++ itemChunks t rest
  where
    itemText : PrintedDecl -> List String
    itemText (Emitted before s) = ["\n", concat (map (++ "\n") before), docText doc, s, "\n"]
    itemText NotInTarget = []

-- The derived imports after a blank line, or nothing.
public export
importChunk : List String -> List String
importChunk [] = []
importChunk ls = ["\n", concat (map (++ "\n") ls)]

||| A module in a target, as the texts that concatenate to it: the header lines, the derived imports, then each
||| declaration, one blank line apart, and a final newline.
public export
printChunks : TsTarget -> TsModule -> List String
printChunks t (MkTsModule header items) =
  "// Generated by grizzle generate. Do not edit.\n" :: map commentLine header
    ++ importChunk (importLines t (concatMap (\i => declUses t i.decl) items))
    ++ itemChunks t items

||| A module in a target, in one concatenation.
export
printTs : TsTarget -> TsModule -> String
printTs t m = fastConcat (printChunks t m)
