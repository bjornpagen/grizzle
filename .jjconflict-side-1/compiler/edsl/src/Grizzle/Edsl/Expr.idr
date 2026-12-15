||| The Idris API's typed expressions: an expression's description, with its type and the context it stands in as
||| erased indices, so its leaves are those its context admits (docs/desc.md 2.5's "where it may stand") and an
||| operator's operands agree in type. Literals are monomorphic, one per type, so no type is inferred from a literal.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The engine checks the description again whoever built it.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||
||| A rule's variable stands for the attribute of the atom that first binds it, known only once the whole rule is
||| written, so an expression's description is built late: from the declaration it stands in and the rule's sites
||| (each variable's defining atom and attribute). Outside a rule there are no sites. An expression also states the
||| variables it reads and the named types it reaches (a cast's target), which the rule and the description walk.
|||
||| The TypeScript API's operators, as Idris spells them: `g.eq(a, b)` is `eq a b`, `g.and(x, y)` is `allOf [x, y]`.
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
module Grizzle.Edsl.Expr

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Regex.Ir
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
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Type

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Where an expression stands: a rule (scope `s`, which no other rule shares, and parameters `ps`: its variables,
||| parameters, the enclosing projection's attributes, claims); a tuple of heading `h` (a computed attribute, a tuple
||| constraint, a side's selection); a refinement type's check over its base type `ty` (the checked value); a change's
||| guard over heading `h` with parameters `ps` (the written tuple's attributes, parameters, claims); a policy over
||| heading `h` (its attributes and claims).
public export
data Ctx : Type where
  InRule : (s : Type) -> (ps : RelHeading) -> Ctx
  InTuple : (h : RelHeading) -> Ctx
  InValue : (ty : Ty) -> Ctx
  InGuard : (h : RelHeading) -> (ps : RelHeading) -> Ctx
  InPolicy : (h : RelHeading) -> Ctx

||| A rule's variable: the declaration it was made by (`vars` numbers them) and the attribute it stands for.
public export
record VarId where
  constructor MkVarId
  varsIndex : Nat
  varAttribute : Name

export
Eq VarId where
  MkVarId a x == MkVarId b y = a == b && text x == text y

||| Where a variable is defined: the atom that first binds it, and that atom's attribute.
public export
record Site where
  constructor MkSite
  siteAtom : Nat
  siteAttribute : Name

||| Each variable of a rule at its site.
public export
Sites : Type
Sites = List (VarId, Site)

export
siteOf : VarId -> Sites -> Lookup Site
siteOf _ [] = Missing
siteOf v ((w, s) :: rest) = if v == w then Found s else siteOf v rest

||| What a term is, for a binding: a variable, or another term.
public export
data TermKind : Type where
  IsVariable : VarId -> TermKind
  IsTerm : TermKind

||| What a term or a declaration uses: the rule variables it reads, the named types it reaches, and the relations it
||| names (each of which the layer it stands in must reach).
public export
record Uses where
  constructor MkUses
  usedVars : List VarId
  usedTypes : List TypeDecl
  usedRelations : List QualName

export
Semigroup Uses where
  MkUses a b c <+> MkUses x y z = MkUses (a ++ x) (b ++ y) (c ++ z)

export
Monoid Uses where
  neutral = MkUses [] [] []

||| Uses of named types alone.
export
typesUsed : List TypeDecl -> Uses
typesUsed ts = MkUses [] ts []

||| An expression's description, built late, and what it uses.
public export
record Built where
  constructor MkBuilt
  build : DeclPath -> Sites -> Outcome ExprDesc
  uses : Uses
  kind : TermKind

||| A typed expression: a rule's variable, which knows its column's field type (a derived relation's heading takes
||| it), or any other term.
public export
data Expr : (0 ctx : Ctx) -> (0 ty : Ty) -> Type where
  MkExpr : Built -> Expr ctx ty
  MkVariable : Built -> Outcome (FieldType ty) -> Expr ctx ty

export
built : Expr ctx ty -> Built
built (MkExpr b) = b
built (MkVariable b _) = b

||| An expression's description where no variable stands (outside a rule): its sites are none.
export
exprDesc : DeclPath -> Expr ctx ty -> Outcome ExprDesc
exprDesc at e = build (built e) at []

||| A term reading nothing: its description is fixed.
export
fixed : Outcome ExprDesc -> List TypeDecl -> Built
fixed d ts = MkBuilt (\_, _ => d) (typesUsed ts) IsTerm

-- Operators over built operands: the description of theirs, every variable and type of theirs.

export
over1 : (ExprDesc -> ExprDesc) -> Built -> Built
over1 f a = MkBuilt (\at, s => mapOutcome f (build a at s)) (uses a) IsTerm

export
over2 : (ExprDesc -> ExprDesc -> ExprDesc) -> Built -> Built -> Built
over2 f a b =
  MkBuilt (\at, s => lift2 f (build a at s) (build b at s)) (uses a <+> uses b) IsTerm

export
over3 : (ExprDesc -> ExprDesc -> ExprDesc -> ExprDesc) -> Built -> Built -> Built -> Built
over3 f a b c =
  MkBuilt (\at, s => lift3 f (build a at s) (build b at s) (build c at s))
    (uses a <+> uses b <+> uses c) IsTerm

export
overList : (List ExprDesc -> ExprDesc) -> List Built -> Built
overList f as =
  MkBuilt (\at, s => mapOutcome f (gatherAll (\b => build b at s) as)) (concatMap uses as) IsTerm

export
overNE : (NonEmpty ExprDesc -> ExprDesc) -> NonEmpty Built -> Built
overNE f as =
  MkBuilt (\at, s => mapOutcome f (gatherNE (\b => build b at s) as))
    (concatMap uses (neToList as)) IsTerm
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

||| An expression of some type: an argument of a scalar function, which the engine types.
public export
data AnyExpr : (0 ctx : Ctx) -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkAnyExpr : {0 ty : Ty} -> Expr ctx ty -> AnyExpr ctx

export
anyBuilt : AnyExpr ctx -> Built
anyBuilt (MkAnyExpr e) = built e

-- ---------------------------------------------------------------------------------------------------------------
-- Rows: what a constructor hands its callback

||| A row of heading `h` in context `ctx`, which a constructor hands its callback: `col r "a"` is its column (for a
||| key, a side, a policy's attributes, a binding), `field r "a"` the attribute's value (in a predicate). Which leaf a
||| value is depends on the context, and the row says it.
public export
data Row : (0 ctx : Ctx) -> (0 h : RelHeading) -> Type where
  ||| A tuple's own attributes: a key, a side, a tuple constraint, a computed attribute.
  TupleRow : Row (InTuple h) h
  ||| The tuple a change writes, in its guards.
  WrittenRow : Row (InGuard h ps) h
  ||| The tuple a policy decides, in its predicate.
  PolicyRow : Row (InPolicy h) h

||| The value of a row's attribute.
export
rowLeaf : Row ctx h -> Col h n t -> Expr ctx t
rowLeaf TupleRow c = MkExpr (fixed (Done (ExprField (colName c))) [])
rowLeaf WrittenRow c = MkExpr (fixed (Done (ExprRow (colName c))) [])
rowLeaf PolicyRow c = MkExpr (fixed (Done (ExprField (colName c))) [])

||| `col r "title"`: the column `title` of the row's heading, its type read from the heading. A name the heading lacks
||| is refused here, naming the nearest attribute.
export %macro
col : {h : RelHeading} -> {0 ctx : Ctx} -> {0 t : Ty} -> Row ctx h -> (n : String) -> Elab (Col h n t)
col _ n = colTerm h n >>= check

||| `field r "title"`: the value of the row's attribute `title`.
export %macro
field : {h : RelHeading} -> {0 ctx : Ctx} -> {0 t : Ty} -> Row ctx h -> String -> Elab (Expr ctx t)
field r n = do
  c <- colTerm h n
  rT <- quote r
  check `(Grizzle.Edsl.Expr.rowLeaf ~(rT) ~(c))

||| A program's parameters, in a rule or a guard: `param p "standard"`.
public export
data Params : (0 ctx : Ctx) -> (0 ps : RelHeading) -> Type where
  RuleParams : {0 sc : Type} -> Params (InRule sc ps) ps
  GuardParams : Params (InGuard h ps) ps

export
paramLeaf : Params ctx ps -> Col ps n t -> Expr ctx t
paramLeaf _ c = MkExpr (fixed (Done (ExprParam (colName c))) [])

||| `param p (\ps => col ps "standard")`: the program's scalar parameter `standard` (`p.standard`).
export
param : Params ctx ps -> (Row (InTuple ps) ps -> Col ps n t) -> Expr ctx t
param p attr = paramLeaf p (attr TupleRow)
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

||| The checked value, in a refinement type's check: of the refinement's base type.
export
checked : Expr (InValue ty) ty
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
checked = MkExpr (fixed (Done ExprValue) [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
checked = MkExpr (fixed (Done ExprValue) [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checked = MkExpr (fixed (Done ExprValue) [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checked = MkExpr (fixed (Done ExprValue) [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Literals

||| A literal value of type `ty`: one builder per type, so no type is inferred from a literal. A literal stands where
||| the description takes a value (`isIn`'s values, a constant relation's tuples) or, through `lit`, as an expression.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Literal : (0 ty : ScalarTy) -> Type where
  MkLiteral : Outcome ValueDesc -> Literal ty

export
literalDesc : Literal ty -> Outcome ValueDesc
literalDesc (MkLiteral v) = v
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Literal : (0 ty : Ty) -> Type where
  MkLiteral : (DeclPath -> Outcome ValueDesc) -> List TypeDecl -> Literal ty

export
literalDesc : DeclPath -> Literal ty -> Outcome ValueDesc
literalDesc at (MkLiteral v _) = v at

export
literalTypes : Literal ty -> List TypeDecl
literalTypes (MkLiteral _ ts) = ts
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

||| A literal as an expression.
export
lit : Literal ty -> Expr ctx ty
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
lit (MkLiteral v) = MkExpr (mapOutcome ExprLiteral v)

export
textValue : String -> Literal TyText
textValue s = MkLiteral (Done (ValueText s))

export
boolValue : Bool -> Literal TyBool
boolValue b = MkLiteral (Done (ValueBoolean b))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
lit (MkLiteral v ts) = MkExpr (MkBuilt (\at, _ => mapOutcome ExprLiteral (v at)) (typesUsed ts) IsTerm)

export
textValue : String -> Literal EText
textValue s = MkLiteral (\_ => Done (ValueText s)) []

export
boolValue : Bool -> Literal EBool
boolValue b = MkLiteral (\_ => Done (ValueBoolean b)) []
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

integerDesc : Integer -> Outcome ValueDesc
integerDesc n with (checkBool (isIntegerText (show n)))
  integerDesc n | IsTrue ok = Done (ValueInteger (MkIntegerText (show n) ok))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  integerDesc n | IsFalse _ = Internal (MkIce InEdsl (Unadmitted (AdmittedDecimal WholeInstallation)))

export
int2Value : Integer -> Literal EInt2
int2Value n = MkLiteral (\_ => integerDesc n) []

export
int4Value : Integer -> Literal EInt4
int4Value n = MkLiteral (\_ => integerDesc n) []

export
int8Value : Integer -> Literal EInt8
int8Value n = MkLiteral (\_ => integerDesc n) []

export
naturalValue : Nat -> Literal ENatural
naturalValue n = MkLiteral (\_ => integerDesc (natToInteger n)) []

||| `decimalValue "12.50"`: a numeric literal in the description's decimal spelling, refused otherwise.
export
decimalValue : String -> Literal (ENumeric NumericAny)
decimalValue d with (checkBool (isDecimalText d))
  decimalValue d | IsTrue ok = MkLiteral (\_ => Done (ValueDecimal (MkDecimalText d ok))) []
  decimalValue d | IsFalse _ = MkLiteral (\at => refuseAt at (InvalidLiteral LiteralNumeric (NotADecimal d))) []

||| A value of a stated type in PostgreSQL's input text (`typed date "2026-12-13"`), checked by the engine.
export
typed : FieldType ty -> String -> Literal ty
typed t s = MkLiteral (\at => mapOutcome (\d => ValueTyped d s) (typeDesc at t)) (typeDecls t)

-- A value typed by `d`, its PostgreSQL input text the value's own (the TypeScript API's valueText).
typedAs : TypeDesc -> ValueDesc -> ValueDesc
typedAs d (ValueText s) = ValueTyped d s
typedAs d (ValueInteger i) = ValueTyped d i.text
typedAs d (ValueDecimal x) = ValueTyped d x.text
typedAs d (ValueBoolean b) = ValueTyped d (if b then "true" else "false")
typedAs d (ValueTyped _ s) = ValueTyped d s

-- A literal typed by refinement `r`, its base literal's text: never its base's literal, so it cannot decay to the base.
typedBy : Refinement q b -> (DeclPath -> Outcome ValueDesc) -> List TypeDecl -> Literal (ERefinement q)
typedBy r v ts = MkLiteral (\at => andThen (v at) (\base => mapOutcome (\d => typedAs d base) (typeDesc at (FRefinement r))))
  (typeDecls (FRefinement r) ++ ts)

||| A literal of a refinement type: typed by the refinement, its base literal's text (the TypeScript API's `R.of(v)` for
||| a base that is not a text matching a pattern; `ofText` decides a text's membership).
export
refinedValue : Refinement q b -> Literal b -> Literal (ERefinement q)
refinedValue r (MkLiteral v ts) = typedBy r v ts

||| The patterns and byte bound of a text refinement's base.
public export
basePatterns : Refinement q EText -> List Pattern
basePatterns r = case refinementBase r of
  FText ps _ => ps

public export
baseBytes : Refinement q EText -> MaxBytes
baseBytes r = case refinementBase r of
  FText _ b => b

export
memberValue : (r : Refinement q EText) -> MemberText (basePatterns r) (baseBytes r) -> Literal (ERefinement q)
memberValue r m = typedBy r (\_ => Done (ValueText (memberText m))) []

||| `ofText UserId "user_1"`: a literal of a text refinement type, its membership in the type's patterns and byte
||| bound decided here with the engine's own automaton (the TypeScript API's `UserId.of("user_1")`, which arkregex's
||| inferred literal type checks). A literal outside the type is refused here, naming the type.
export %macro
ofText : {q : QualName} -> (r : Refinement q EText) -> String -> Elab (Literal (ERefinement q))
ofText r s = do
  m <- memberTerm q (basePatterns r) (baseBytes r) s
  rT <- quote r
  check `(Grizzle.Edsl.Expr.memberValue ~(rT) ~(m))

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

-- ---------------------------------------------------------------------------------------------------------------
-- Operators

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
cmp : CompareOp -> Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
cmp op l r = MkExpr (over2 (ExprCompare op) (built l) (built r))

export
eq : Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
eq = cmp CompareEq

export
ne : Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
ne = cmp CompareNe

export
lt : Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
lt = cmp CompareLt

export
le : Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
le = cmp CompareLe

export
gt : Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
gt = cmp CompareGt

export
ge : Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
ge = cmp CompareGe

||| Conjunction (`g.and`), a set.
export
and : NonEmpty (Expr ctx EBool) -> Expr ctx EBool
and args = MkExpr (overNE ExprAnd (neMap built args))

||| Disjunction (`g.or`), a set.
export
or : NonEmpty (Expr ctx EBool) -> Expr ctx EBool
or args = MkExpr (overNE ExprOr (neMap built args))

||| Boolean negation (`g.not`); a relation's antijoin is the rule's `antijoin`.
export
not : Expr ctx EBool -> Expr ctx EBool
not e = MkExpr (over1 ExprNot (built e))

export
cond : Expr ctx EBool -> Expr ctx ty -> Expr ctx ty -> Expr ctx ty
cond p t f = MkExpr (over3 ExprCond (built p) (built t) (built f))

export
between : Expr ctx ty -> Expr ctx ty -> Expr ctx ty -> Expr ctx EBool
between a lo hi = MkExpr (over3 ExprBetween (built a) (built lo) (built hi))

||| Whether the argument is one of the values (a set).
export
isIn : Expr ctx ty -> NonEmpty (Literal ty) -> Expr ctx EBool
isIn e vs =
  let a = built e in
  MkExpr (MkBuilt (\at, s => lift2 ExprIn (build a at s) (gatherNE (literalDesc at) vs))
    (uses a <+> typesUsed (concatMap literalTypes (neToList vs))) IsTerm)

export
cast : FieldType target -> Expr ctx operand -> Expr ctx target
cast t e =
  let a = built e in
  MkExpr (MkBuilt (\at, s => lift2 ExprCast (typeDesc at t) (build a at s)) (typesUsed (typeDecls t) <+> uses a) IsTerm)

||| A sum-typed value's tag (`g.sumTag`): the name of its arm, typed by the engine.
export
sumTag : Expr ctx (ESum q) -> Expr ctx EText
sumTag a = MkExpr (over1 ExprSumTag (built a))

||| A function of the scalar catalogue (`g.compute`), its arguments in order, its result type stated by the author and
||| checked by the engine against the catalogue's signature.
export
compute : (0 ty : Ty) -> ComputeFn -> List (AnyExpr ctx) -> Expr ctx ty
compute _ fn args = MkExpr (overList (ExprCompute fn) (map anyBuilt args))

||| The field type of a heading's attribute, by the proof that the heading holds it.
export
typeAt : TypeSpecs as -> Has as n t -> FieldType t
typeAt (ft :: _) Here = ft
typeAt (_ :: rest) (There p) = typeAt rest p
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
