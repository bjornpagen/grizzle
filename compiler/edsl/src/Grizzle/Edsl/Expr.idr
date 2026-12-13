||| The Idris API's typed expressions: an expression's description, with its type and the context it stands in as
||| erased indices, so its leaves are those its context admits (docs/desc.md 2.5's "where it may stand") and an
||| operator's operands agree in type. Literals are monomorphic, one per type, so no type is inferred from a literal.
||| The engine checks the description again whoever built it.
module Grizzle.Edsl.Expr

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

||| Where an expression stands: a rule of a query whose parameters are heading `ps` (its atoms' attributes, the
||| enclosing projection's attributes, parameters, claims); a tuple of heading `h` (a computed attribute, a tuple
||| constraint, a side's selection, a sum arm's check); a refinement type's check over its base type `ty` (the checked
||| value); a change's
||| guard over heading `h` with parameters `ps` (the written tuple's attributes, parameters, claims); a policy
||| over heading `h` (its attributes and claims).
public export
data Ctx : Type where
  InRule : (ps : Heading) -> Ctx
  InTuple : (h : Heading) -> Ctx
  InValue : (ty : ScalarTy) -> Ctx
  InGuard : (h : Heading) -> (ps : Heading) -> Ctx
  InPolicy : (h : Heading) -> Ctx

||| A typed expression: its description (built in `Outcome`, names checked as it is built).
public export
data Expr : (0 ctx : Ctx) -> (0 ty : ScalarTy) -> Type where
  MkExpr : Outcome ExprDesc -> Expr ctx ty

export
exprDesc : Expr ctx ty -> Outcome ExprDesc
exprDesc (MkExpr d) = d

||| An expression of some type: an argument of a scalar function, which the engine types.
public export
data AnyExpr : (0 ctx : Ctx) -> Type where
  MkAnyExpr : {0 ty : ScalarTy} -> Expr ctx ty -> AnyExpr ctx

anyDesc : AnyExpr ctx -> Outcome ExprDesc
anyDesc (MkAnyExpr e) = exprDesc e

||| The descriptions of a list of expressions, every refusal kept.
export
exprDescs : List (Expr ctx ty) -> Outcome (List ExprDesc)
exprDescs = gatherAll exprDesc

export
exprDescsNE : NonEmpty (Expr ctx ty) -> Outcome (NonEmpty ExprDesc)
exprDescsNE (MkNonEmpty e es) = lift2 MkNonEmpty (exprDesc e) (exprDescs es)

-- ---------------------------------------------------------------------------------------------------------------
-- Leaves

||| The tuple's attribute.
export
field : ColToken h n ty -> Expr (InTuple h) ty
field tok = MkExpr (Done (ExprField (tokenName tok)))

||| The tuple's attribute, in a policy's predicate.
export
policyField : ColToken h n ty -> Expr (InPolicy h) ty
policyField tok = MkExpr (Done (ExprField (tokenName tok)))

||| The attribute of the tuple a change writes, in its guard.
export
row : ColToken h n ty -> Expr (InGuard h p) ty
row tok = MkExpr (Done (ExprRow (tokenName tok)))

||| A parameter of a query's rule.
export
param : ColToken ps n ty -> Expr (InRule ps) ty
param tok = MkExpr (Done (ExprParam (tokenName tok)))

||| A parameter of an update program, in a change's guard.
export
guardParam : ColToken ps n ty -> Expr (InGuard h ps) ty
guardParam tok = MkExpr (Done (ExprParam (tokenName tok)))

||| The checked value, in a refinement type's check: of the refinement's base type.
export
checked : Expr (InValue ty) ty
checked = MkExpr (Done ExprValue)

-- Leaves by attribute name: one scan of the heading at the call (`Edsl.Macro.tokenOf`), a miss refused there.

||| `fieldOf ItemH "title"`.
export %macro
fieldOf : {0 ty : ScalarTy} -> (h : Heading) -> String -> Elab (Expr (InTuple h) ty)
fieldOf h n = do
  tok <- tokenOf h n
  check `(Grizzle.Edsl.Expr.field ~(tok))

||| `rowOf ItemH "title"`, in a change's guard.
export %macro
rowOf : {0 ty : ScalarTy} -> {0 p : Heading} -> (h : Heading) -> String -> Elab (Expr (InGuard h p) ty)
rowOf h n = do
  tok <- tokenOf h n
  check `(Grizzle.Edsl.Expr.row ~(tok))

||| `paramOf ParamsH "standard"`, in a rule.
export %macro
paramOf : {0 ty : ScalarTy} -> (ps : Heading) -> String -> Elab (Expr (InRule ps) ty)
paramOf p n = do
  tok <- tokenOf p n
  check `(Grizzle.Edsl.Expr.param ~(tok))

-- ---------------------------------------------------------------------------------------------------------------
-- Literals

||| A literal value of type `ty`: one builder per type, so no type is inferred from a literal. A literal stands where
||| the description takes a value (`isIn`'s values, a constant relation's tuples) or, through `lit`, as an expression.
public export
data Literal : (0 ty : ScalarTy) -> Type where
  MkLiteral : Outcome ValueDesc -> Literal ty

export
literalDesc : Literal ty -> Outcome ValueDesc
literalDesc (MkLiteral v) = v

||| A literal as an expression.
export
lit : Literal ty -> Expr ctx ty
lit (MkLiteral v) = MkExpr (mapOutcome ExprLiteral v)

export
textValue : String -> Literal TyText
textValue s = MkLiteral (Done (ValueText s))

export
boolValue : Bool -> Literal TyBool
boolValue b = MkLiteral (Done (ValueBoolean b))

integerDesc : Integer -> Outcome ValueDesc
integerDesc n with (checkBool (isIntegerText (show n)))
  integerDesc n | IsTrue ok = Done (ValueInteger (MkIntegerText (show n) ok))
  integerDesc n | IsFalse _ = Internal (MkIce "Edsl: an Integer's decimal text is not the description's integer")

export
int2Value : Integer -> Literal TyInt2
int2Value n = MkLiteral (integerDesc n)

export
int4Value : Integer -> Literal TyInt4
int4Value n = MkLiteral (integerDesc n)

export
int8Value : Integer -> Literal TyInt8
int8Value n = MkLiteral (integerDesc n)

export
naturalValue : Nat -> Literal TyNatural
naturalValue n = MkLiteral (integerDesc (natToInteger n))

||| `decimalValue at "12.50"`: a numeric literal in the description's decimal spelling, refused at `at` otherwise.
export
decimalValue : DeclPath -> String -> Literal (TyNumeric NumericAny)
decimalValue at d with (checkBool (isDecimalText d))
  decimalValue at d | IsTrue ok = MkLiteral (Done (ValueDecimal (MkDecimalText d ok)))
  decimalValue at d | IsFalse _ = MkLiteral (refuseAt at (InvalidLiteral "numeric literal" (NotADecimal d)))

||| A literal of a text refinement type, its membership proved by `refinementLit` (`Edsl.Regex`).
export
refinedValue : RefinedText r -> Literal (TyRefinement (name r))
refinedValue t = MkLiteral (Done (ValueText (refinedText t)))

||| A value of a stated type in PostgreSQL's input text (`typedValue at FDate "2026-12-13"`), checked by the engine.
export
typedValue : DeclPath -> FieldType ty -> String -> Literal ty
typedValue at t s = MkLiteral (mapOutcome (\d => ValueTyped d s) (typeDesc at t))

-- ---------------------------------------------------------------------------------------------------------------
-- Operators

cmp : CompareOp -> Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
cmp op l r = MkExpr (lift2 (ExprCompare op) (exprDesc l) (exprDesc r))

export
eq : Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
eq = cmp CompareEq

export
ne : Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
ne = cmp CompareNe

export
lt : Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
lt = cmp CompareLt

export
le : Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
le = cmp CompareLe

export
gt : Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
gt = cmp CompareGt

export
ge : Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
ge = cmp CompareGe

||| Conjunction (a set).
export
allOf : NonEmpty (Expr ctx TyBool) -> Expr ctx TyBool
allOf args = MkExpr (mapOutcome ExprAnd (exprDescsNE args))

||| Disjunction (a set).
export
anyOf : NonEmpty (Expr ctx TyBool) -> Expr ctx TyBool
anyOf args = MkExpr (mapOutcome ExprOr (exprDescsNE args))

export
not : Expr ctx TyBool -> Expr ctx TyBool
not e = MkExpr (mapOutcome ExprNot (exprDesc e))

export
cond : Expr ctx TyBool -> Expr ctx ty -> Expr ctx ty -> Expr ctx ty
cond p t f = MkExpr (lift3 ExprCond (exprDesc p) (exprDesc t) (exprDesc f))

export
between : Expr ctx ty -> Expr ctx ty -> Expr ctx ty -> Expr ctx TyBool
between a lo hi = MkExpr (lift3 ExprBetween (exprDesc a) (exprDesc lo) (exprDesc hi))

||| Whether the argument is one of the values (a set).
export
isIn : Expr ctx ty -> NonEmpty (Literal ty) -> Expr ctx TyBool
isIn a vs = MkExpr (lift2 ExprIn (exprDesc a) (gatherNE literalDesc vs))

export
cast : DeclPath -> FieldType target -> Expr ctx operand -> Expr ctx target
cast at t a = MkExpr (lift2 ExprCast (typeDesc at t) (exprDesc a))

||| A function of the scalar catalogue, its arguments in order, its result type stated by the author and checked by
||| the engine against the catalogue's signature.
export
compute : (0 ty : ScalarTy) -> ComputeFn -> List (AnyExpr ctx) -> Expr ctx ty
compute _ fn args = MkExpr (mapOutcome (ExprCompute fn) (gatherAll anyDesc args))
