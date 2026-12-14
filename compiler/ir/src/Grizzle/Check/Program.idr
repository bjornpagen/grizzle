||| The program checker and elaborator, one walk: each query and update program of a checked schema is checked and
||| built into its logical IR in the same pass, every refusal gathered at its node's path under `description`. An
||| admitted program holds its IR, never its description: nothing after admission reads a program's node again.
|||
||| The rule and relation-expression builders here are also the ones a derived relation's body and a row predicate (a
||| policy's rows, a write's guard) are built by (Logical.Build calls them); where a rule stands (RuleSite) decides the
||| atoms it reads and the terms it writes.
|||
||| A program's language is the first slice (the generate spine's). A query is a union of Datalog rules over base and
||| derived relations and its relation parameters, its selection's conjuncts comparisons of attributes, parameters and
||| literals, or semijoins and antijoins over such a source, its projection terms and aggregates over its group (a count,
||| or a sum, mean, min or max of an operand); an update program is a call whose
||| changes insert, update, delete or put a relation parameter's tuples, one change a relation. A single insert or
||| mutable put can require a semijoin over its submitted fields. A program's terms are typed as SliceTerm, whose
||| constructors are that slice; everything else is refused NotImplemented at its node (an ordering, a nested relation,
||| a recursive rule, a literal as a projection head, `one` cardinality, other guards, read-backs,
||| loads), never guessed.
|||
||| Every query enters in nested-relational normal form: one relation per nesting depth of its result, each child read
||| under its parent's row; rules become match regions (Join), their unions FacetUnion, recursion Fix, outermost
||| semijoin and antijoin conjuncts dependent joins over the rule's binding row.
module Grizzle.Check.Program

import Decidable.Equality
import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Schema.Stamp
import Grizzle.Check.Schema.SetWise
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Typing
import Grizzle.Check.Claims

%default total

------------------------------------------------------------------------------------------------------------------------
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

nameText : Name -> String
nameText (MkName t _) = t

qualText : QualName -> String
qualText (MkQualName _ n) = n

ice : Fault -> Outcome a
ice f = Internal (MkIce InCheckProgram f)

refuseAt : JsonPath -> RefusalKind -> Refusal
refuseAt p k = MkRefusal (InDescription p) k

notYetAt : JsonPath -> Unimplemented -> Refusal
notYetAt p what = refuseAt p (NotImplemented what)

safeInteger : SafeInt -> Integer
safeInteger (MkSafeInt v _) = v

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList f [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

indexed : List a -> List (Nat, a)
indexed = go Z
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

indexOf : String -> List String -> Lookup Nat
indexOf s xs = go Z xs
  where
    go : Nat -> List String -> Lookup Nat
    go _ [] = Missing
    go n (y :: ys) = if y == s then Found n else go (S n) ys

-- The positions of the names that repeat an earlier one.
repeatedNames : List String -> List Nat
repeatedNames xs = map fst (filter (\(j, x) => elem x (take j xs)) (indexed xs))

||| A heading of attributes in any order (sorted by name; a name twice is an internal error: the checker refused it).
export
headingNamed : QualName -> List Attribute -> Outcome Heading
headingNamed q as = case mkHeading as of
  HeadingOk h => Done h
  AttributeTwice _ => ice (TwoWhereOne TwiceAttribute (SubjectRelation q))

------------------------------------------------------------------------------------------------------------------------
-- The catalogue: the checked schema itself (Check.Catalogue), read through its slots
------------------------------------------------------------------------------------------------------------------------

||| How a write fills a column, read from its role in the catalogue (Check.Catalogue.ColumnRole), a stamp's fill
||| decided. Interim: the column's role itself takes its place once the checked schema is indexed (SCHEMA-ENV slice 3).
public export
data WriteFill : Type where
  ||| The caller gives it.
  GivenByCaller : WriteFill
  ||| The writing transaction's time.
  FilledNow : WriteFill
  ||| A computed column: the database computes it, and a value the input gives is checked against it.
  FilledComputed : WriteFill
  ||| A position or a maintained column: the database fills it.
  FilledByDatabase : WriteFill
  ||| A stamp, from its clock's head.
  FilledStamped : StampFill -> WriteFill

||| Whether the caller writes the column.
export
callerGives : WriteFill -> Bool
callerGives GivenByCaller = True
callerGives FilledNow = False
callerGives FilledComputed = False
callerGives FilledByDatabase = False
callerGives (FilledStamped _) = False

-- How a column gets its value, from its role in the catalogue: a stamp from its clock's head at the row's clock
-- key (Check.Schema.Stamp.stampFillOf, refused there as the stamp check refuses it).
writeFillOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> ColumnRole s r t
           -> Outcome WriteFill
writeFillOf _ _ _ ByCaller = Done GivenByCaller
writeFillOf _ _ _ AtTransactionTime = Done FilledNow
writeFillOf s r c (ClockStamp _) = mapOutcome FilledStamped (stampFillOf s r c)
writeFillOf _ _ _ (Computed _) = Done FilledComputed
writeFillOf _ _ _ (Position _) = Done FilledByDatabase
writeFillOf _ _ _ Accumulated = Done FilledByDatabase
writeFillOf _ _ _ Maintained = Done FilledByDatabase
writeFillOf _ _ _ ReadFromPublisher = Done FilledByDatabase

||| Each column's fill, by name, from its role (a stamp's from Check.Schema.Stamp.stampFillOf, refused there as the
||| stamp check refuses it).
export
columnModes : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (TotalMap String WriteFill)
columnModes s r = mapOutcome mapFromList (modes (neToList (columns s r)))
  where
    modes : List (Column s r) -> Outcome (List (String, WriteFill))
    modes [] = Done []
    modes (c :: cs) = andThen (writeFillOf s r c (columnRole s c)) (\m => mapOutcome ((userNameText (columnName s c), m) ::) (modes cs))

||| A relation's reference, from its declaration: its name, heading, keys and the digests it declares.
export
relRef : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> RelRef (heading (envOf s) r)
relRef s r = MkRelRef (declName (envOf s) r) (heading (envOf s) r) (keyPositions s r) (declaredDigests s r)

------------------------------------------------------------------------------------------------------------------------
-- Where a rule stands, and its environment
------------------------------------------------------------------------------------------------------------------------

||| Whether a derived relation's rule reads the relation's own rows: not, or inside a recursive arm, where they are the
||| let binding at this position of the relation environment.
public export
data Recursion = NotRecursive | RecursiveArm Nat

||| A named query a program's rule reads as an atom: its layer, its node and its description.
public export
record CalledQuery where
  constructor MkCalledQuery
  layer : SchemaName
  at : JsonPath
  desc : QueryDesc

||| The named queries a program's rules read as atoms, each by its name, and how many more a rule may read through: the
||| schema's count of queries less those the walk has read through, so a query read again (a cycle through the queries
||| it reads) runs it out, and the walk ends.
public export
record ProgramQueries where
  constructor MkProgramQueries
  queryNamed : Name -> Lookup CalledQuery
  remaining : Nat

||| Where a rule stands, which decides the atoms it reads and the terms it writes: a program's rule (the slice: relation,
||| relation-parameter and named-query atoms, SliceTerm terms), a derived relation's rule (every term; a function's rows;
||| its own rows inside a recursive arm), or a row predicate's correlated source (a policy's rows, a guard's: every
||| term).
public export
data RuleSite = ProgramRule ProgramQueries | DerivedRule Recursion | RowRule

||| What a rule's term leaves read (Logical.Typing's TermEnv: the catalogue's types, the rule's atoms, rows,
||| parameters and node), where the rule stands, and each of its named-query atoms bound by a let around it: the atom's
||| index and the let's position in the relation environment (`letRule`; none outside one).
export
record Env where
  constructor MkEnv
  term : TermEnv
  envCat : CheckedSchema
  ||| The check's name table: every declaration an author's name in a rule names is resolved through it, at its node.
  envNames : NameTable (envOf envCat)
  envSite : RuleSite
  envLets : List (Nat, Nat)

envLayer : Env -> String
envLayer e = e.term.layer

envRow : Env -> Lookup Nat
envRow e = e.term.row

envParams : Env -> TotalMap String ScalarTy
envParams e = e.term.params

envRowsParams : Env -> TotalMap String Heading
envRowsParams e = e.term.rowsParams

mkEnv : (cat : CheckedSchema) -> NameTable (envOf cat) -> RuleSite -> SchemaName -> TotalMap String ScalarTy -> TotalMap String Heading -> JsonPath -> Env
mkEnv cat nt site layer ps rps at =
  MkEnv (MkTermEnv (InProgram ReadsNoClaim) (typeResolver cat) (schemaText layer) NoAtoms Missing Missing Missing ps rps at)
        cat nt site []

||| The environment of a declaration's rules outside any program (a derived relation's body, a policy's rows): its
||| layer's, reading no parameter, at its node.
export
declEnv : (cat : CheckedSchema) -> NameTable (envOf cat) -> RuleSite -> (layer : SchemaName) -> JsonPath -> Env
declEnv cat nt site layer at = mkEnv cat nt site layer emptyMap emptyMap at

||| The environment reading the claims a policy's admission resolved.
export
withClaims : TermClaims -> Env -> Env
withClaims cs e = { term.context := InProgram cs } e

||| The environment under k more rows pushed onto the row context.
shiftRows : Nat -> Env -> Env
shiftRows k e = { term := Typing.shiftRows k e.term } e

||| The environment under one more let binding: a recursive arm's own rows one position further.
shiftLet : Env -> Env
shiftLet e = { envSite := shifted e.envSite } e
  where
    shifted : RuleSite -> RuleSite
    shifted (DerivedRule (RecursiveArm p)) = DerivedRule (RecursiveArm (S p))
    shifted site = site

||| An author's term refused, at the node the environment points at.
refuse : Env -> RefusalKind -> Outcome a
refuse env k = Typing.refuse env.term k

||| A construct of the author's this builder does not lower yet: refused at its node (GZ0090), never guessed.
notYet : Env -> Unimplemented -> Outcome a
notYet env c = Typing.notYet env.term c

||| The environment at a node below its own: its refusals point there.
export
under : Env -> List JsonSegment -> Env
under env segs = { term := Typing.under env.term segs } env

------------------------------------------------------------------------------------------------------------------------
-- A program's terms: the slice
------------------------------------------------------------------------------------------------------------------------

||| A leaf operand (an attribute, its parent row's attribute in a nested read, or a parameter), a literal (typed by the
||| term it meets, or by its own type), or a computed operand: a call of a typed function, a conditional, a cast, the
||| transaction's time, or a sum's tag, arm field, made arm or case, typed by its own term.
data OperandKind = LeafOperand | LiteralOperand | ComputedOperand

||| A program's term, typed in the one walk: an operand, or a predicate (a comparison of two operands, or a
||| conjunction, disjunction or negation of predicates). Its constructors are the slice: nothing else a program writes
||| as a term is typed, so the slice is the type, not a second walk over the term.
data SliceTerm : List Heading -> Type where
  SliceOperand : OperandKind -> Term ctx -> SliceTerm ctx
  SlicePredicate : Expr ctx TyBool -> SliceTerm ctx

mutual
  sliceTerm : TermEnv -> (ctx : List Heading) -> ExprDesc -> Outcome (SliceTerm ctx)
  sliceTerm env ctx x@(ExprAttribute _ _) = mapOutcome (SliceOperand LeafOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprParam _) = mapOutcome (SliceOperand LeafOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprOuter _) = mapOutcome (SliceOperand LeafOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprLiteral _) = mapOutcome (SliceOperand LiteralOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprCompute _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprCond _ _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprCast _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@ExprTransactionTime = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprSumTag _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprSumAttribute _ _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprSumMake _ _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprCases _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx (ExprCompare op l r) =
    andThen (both (sliceTerm (under env [AtKey "left"]) ctx l) (sliceTerm (under env [AtKey "right"]) ctx r)) (\lr =>
      case lr of
        (SliceOperand _ a, SliceOperand _ b) =>
          andThen (comparedAt env (cmpOf op) a b) (\t => mapOutcome SlicePredicate (compareAtTy (cmpOf op) t a b))
        _ => Typing.notYet env ComparisonOfPredicates)
  sliceTerm env ctx (ExprAnd (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => SlicePredicate (conjoin (x' :: xs'))) (both (conjunct (under at [AtIndex 0]) ctx x) (conjuncts at 1 ctx xs))
  sliceTerm env ctx (ExprOr (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => SlicePredicate (disjoin (MkNonEmpty x' xs'))) (both (conjunct (under at [AtIndex 0]) ctx x) (conjuncts at 1 ctx xs))
  sliceTerm env ctx (ExprNot x) = andThen (sliceTerm (under env [AtKey "arg"]) ctx x) (\x' => case x' of
    SlicePredicate p => Done (SlicePredicate (ENot p))
    SliceOperand _ _ => Typing.notYet env NegationOfTerm)
  sliceTerm env _ (ExprSemijoin _ _) = Typing.notYet env SemijoinInPredicate
  sliceTerm env _ (ExprAntijoin _ _) = Typing.notYet env AntijoinInPredicate
  sliceTerm env _ _ = Typing.notYet env ExpressionUnchecked

  -- A conjunct of a conjunction or disjunction: a predicate; an operand there is refused at its node.
  conjunct : TermEnv -> (ctx : List Heading) -> ExprDesc -> Outcome (Expr ctx TyBool)
  conjunct env ctx x = andThen (sliceTerm env ctx x) (\t => case t of
    SlicePredicate p => Done p
    SliceOperand _ _ => Typing.notYet env TermAsConjunct)

  conjuncts : TermEnv -> Nat -> (ctx : List Heading) -> List ExprDesc -> Outcome (List (Expr ctx TyBool))
  conjuncts _ _ _ [] = Done []
  conjuncts env j ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (conjunct (under env [AtIndex j]) ctx x) (conjuncts env (S j) ctx xs))


------------------------------------------------------------------------------------------------------------------------
-- Rules: match regions
------------------------------------------------------------------------------------------------------------------------

record SomeAtom (renv : List Heading) (cenv : List Heading) where
  constructor MkSomeAtom
  atomHeading : Heading
  someAtom : Atom renv cenv atomHeading

record SomeAtoms (renv : List Heading) (cenv : List Heading) where
  constructor MkSomeAtoms
  atomsOut : List Heading
  atomList : Atoms renv cenv atomsOut

-- What an atom reads, as a refusal names it: a catalogue relation by its name; a rows parameter, a function, the
-- recursion's own rows and a constant relation by their names in the rule's layer.
atomSubject : String -> Atom renv cenv h -> QualName
atomSubject _ (AtomRel r) = relRefName r
atomSubject _ (AtomDerived r) = derivedRefName r
atomSubject layer (AtomRows p _) = MkQualName (MkSchemaName layer) p
atomSubject layer (AtomCall fn _ _) = MkQualName (MkSchemaName layer) fn
atomSubject layer (AtomLet _ _) = MkQualName (MkSchemaName layer) "self"
atomSubject layer (AtomValues _ _) = MkQualName (MkSchemaName layer) "values"

-- What each atom of a region reads, in the rule's order.
atomSubjects : String -> Atoms renv cenv o -> List QualName
atomSubjects _ AtomsNil = []
atomSubjects layer (AtomsSnoc as a) = atomSubjects layer as ++ [atomSubject layer a]

||| A relation with its heading.
public export
record RelOut (renv : List Heading) (cenv : List Heading) where
  constructor MkRelOut
  outHeading : Heading
  outRel : Rel renv cenv outHeading

||| A rule's head: a heading the description declares (a derived relation's), one read off its projection, or one read
||| off its projection whose every head is typed at the attribute of its name of the heading it is written into (an
||| insert's input, typed at the relation it inserts into).
public export
data Target : Type where
  Declared : QualName -> Heading -> Target
  Inferred : QualName -> Target
  Into : QualName -> (into : Heading) -> Target

-- The type a target demands of a head of a name: its declared or written-into heading's attribute's, where it has one.
expectedAt : Target -> UserName -> Lookup Attribute
expectedAt (Declared _ hd) n = findFirst (\f => attributeName f == n) (attributes hd)
expectedAt (Into _ hd) n = findFirst (\f => attributeName f == n) (attributes hd)
expectedAt (Inferred _) _ = Missing

||| The relation a rule's head is the heading of, as a refusal names it.
targetName : Target -> QualName
targetName (Declared q _) = q
targetName (Inferred q) = q
targetName (Into q _) = q

truthHeading : Heading
truthHeading = MkHeading [] Refl

||| What a rule reads rows from (an atom, or a semijoin's or antijoin's inner side), refused at its `source` node where
||| the environment points: a relation of the schema or a relation parameter, in every rule; a function's rows, or the
||| relation's own rows inside a recursive arm, in a derived relation's rule and a row predicate's.
atomOf : Env -> (renv : List Heading) -> (cenv : List Heading) -> SourceDesc -> Outcome (SomeAtom renv cenv)
atomOf env _ _ (SourceRelation n) = case lookupName (envNames env) KRelation (nameText n) of
  Found r => case definition (envCat env) r of
    -- a program reads an import through its principal's barrier view; a derived relation's or a row predicate's read of
    -- one waits on a plan of its own
    ImportedFrom _ => case envSite env of
      ProgramRule _ => Done (MkSomeAtom (heading (envOf (envCat env)) r) (AtomRel (relRef (envCat env) r)))
      _ => notYet env ReadOfImported
    -- no table holds a derived relation's rows: it is read through its definition
    DerivedBody _ => Done (MkSomeAtom (heading (envOf (envCat env)) r) (AtomDerived (MkDerivedRef (declName (envOf (envCat env)) r) (heading (envOf (envCat env)) r) (keyPositions (envCat env) r))))
    BaseInsertOnly _ => Done (MkSomeAtom (heading (envOf (envCat env)) r) (AtomRel (relRef (envCat env) r)))
    BaseMutable _ _ => Done (MkSomeAtom (heading (envOf (envCat env)) r) (AtomRel (relRef (envCat env) r)))
  Missing => refuse env (UnknownDeclaration DeclRelation (nameText n) NoNearest)
atomOf env _ _ (SourceRelationParam n) = case lookupMap (nameText n) (envRowsParams env) of
  Found h => Done (MkSomeAtom h (AtomRows (nameText n) h))
  Missing => refuse env (UnknownDeclaration DeclQuery (nameText n) NoNearest)
atomOf env renv cenv src = case envSite env of
  ProgramRule _ => notYet env AtomOverOther
  DerivedRule rec => wider rec src
  RowRule => wider NotRecursive src
  where
    wider : Recursion -> SourceDesc -> Outcome (SomeAtom renv cenv)
    wider (RecursiveArm p) SourceSelf = case lookupRow renv p of
      RowFound h (MkRowIx q prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx q prf)))
      RowMissing => ice (Unproduced ShapeRecursionOutside (SubjectNode env.term.at))
    wider NotRecursive SourceSelf = notYet env OwnRowsOutsideRecursion
    wider _ (SourceCall fn args) = case lookupName (envNames env) KFunction (nameText fn) of
      Found d => case fnSig (envOf (envCat env)) d of
        MkFunctionSig ps (ReturnsRows h) =>
          mapOutcome (\as => MkSomeAtom h (AtomCall (nameText fn) h as)) (namedArgs env.term cenv ps args)
        MkFunctionSig _ (ReturnsScalarTy _) => notYet env (ScalarFunctionAsRows fn)
      Missing => refuse env (UnknownDeclaration DeclFunction (nameText fn) NoNearest)
    wider _ (SourceQuery n _) = notYet env (NamedQueryAsAtom n)
    wider _ (SourceBuiltin _) = notYet env BuiltinRows
    -- a relation and a relation parameter are read above, in every rule
    wider _ (SourceRelation n) = refuse env (UnknownDeclaration DeclRelation (nameText n) NoNearest)
    wider _ (SourceRelationParam n) = refuse env (UnknownDeclaration DeclQuery (nameText n) NoNearest)

-- Every atom of a rule, each refused at its own `source` node, every refusal gathered.
buildAtoms : Env -> (renv : List Heading) -> (cenv : List Heading) -> List AtomDesc -> Outcome (SomeAtoms renv cenv)
buildAtoms env renv cenv ds =
  mapOutcome (foldl snoc (MkSomeAtoms cenv AtomsNil))
    (gatherAll (\(j, MkAtom src _) => atomAt (under env [AtKey "atoms", AtIndex j, AtKey "source"]) j src) (indexed ds))
  where
    snoc : SomeAtoms renv cenv -> SomeAtom renv cenv -> SomeAtoms renv cenv
    snoc (MkSomeAtoms out as) (MkSomeAtom h a) = MkSomeAtoms (h :: out) (AtomsSnoc as a)
    -- a named-query atom a let binds (letRule) reads the let's rows; any other atom its source
    atomAt : Env -> Nat -> SourceDesc -> Outcome (SomeAtom renv cenv)
    atomAt at j src = case findFirst (\(i, _) => i == j) env.envLets of
      Found (_, pos) => case lookupRow renv pos of
        RowFound h (MkRowIx q prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx q prf)))
        RowMissing => ice (PastItsEnd MRow WholeInstallation)
      Missing => atomOf at renv cenv src

-- A binding's value as an operand: a program's is a slice operand (a predicate there is refused at the binding's
-- node); any other rule's, any term.
bindingValue : Env -> (out : List Heading) -> ExprDesc -> Outcome (Term out)
bindingValue at out v = case envSite at of
  ProgramRule _ => andThen (sliceTerm (under at [AtKey "value"]).term out v) (\t => case t of
    SliceOperand _ x => Done x
    SlicePredicate _ => notYet at BindingToPredicate)
  _ => inferRaw (under at [AtKey "value"]).term out v

-- A binding as an equality of an attribute and a term (two numerics of two typmods at numeric of no typmod): one of two types, at a type whose `=` is not identity, or to a
-- literal that does not fit, is refused at the binding's node (`comparedAt`, as a selection's equality).
bindingEquality : Env -> AnyExpr out -> Term out -> Outcome (Expr out TyBool)
bindingEquality at lhs rhs =
  let bound = case rhs of
                Typed b => if isFound (comparisonMeet (anyTy lhs) (anyTy b)) then comparedAt at.term CmpEq (Typed lhs) rhs
                           else notYet at BindingOfTwoTypes
                Untyped _ => comparedAt at.term CmpEq (Typed lhs) rhs in
  andThen bound (\t => compareAtTy CmpEq t (Typed lhs) rhs)

-- An atom's bindings as equality conjuncts over the region (the environment reads the rule's atoms), each at its node.
bindingConjuncts : Env -> (out : List Heading) -> List AtomDesc -> Outcome (List (Expr out TyBool))
bindingConjuncts env out ds = go Z ds
  where
    one : Env -> Nat -> String -> ExprDesc -> Outcome (Expr out TyBool)
    one at i a v = andThen (both (attrRef at.term out i a) (bindingValue at out v)) (\(lhs, rhs) => bindingEquality at lhs rhs)
    binds : Nat -> Nat -> List BindingDesc -> Outcome (List (Expr out TyBool))
    binds _ _ [] = Done []
    binds i k (MkBinding a v :: rest) =
      mapOutcome (\(x, xs) => x :: xs)
        (both (one (under env [AtKey "atoms", AtIndex i, AtKey "bindings", AtIndex k]) i (nameText a) v) (binds i (S k) rest))
    go : Nat -> List AtomDesc -> Outcome (List (Expr out TyBool))
    go _ [] = Done []
    go i (MkAtom _ bs :: rest) = mapOutcome (\(xs, ys) => xs ++ ys) (both (binds i Z bs) (go (S i) rest))

||| A semijoin or an antijoin.
data CorrKind = CorrSemi | CorrAnti

||| Whether a term stands as written or negated (`not` pushed to the tests and predicates under it).
data Polarity = AsWritten | Negated

flipPolarity : Polarity -> Polarity
flipPolarity AsWritten = Negated
flipPolarity Negated = AsWritten

||| A test's kind under a polarity: a negated semijoin is an antijoin.
kindUnder : Polarity -> CorrKind -> CorrKind
kindUnder AsWritten k = k
kindUnder Negated CorrSemi = CorrAnti
kindUnder Negated CorrAnti = CorrSemi

||| One existence test: its node (where its refusals stand), its kind, its source and its bindings.
record ExistTest where
  constructor MkExistTest
  testAt : List JsonSegment
  testKind : CorrKind
  testSource : SourceDesc
  testBindings : List BindingDesc

||| A predicate of a selection naming no test: its node, its polarity and its term.
record PlainConjunct where
  constructor MkPlainConjunct
  plainAt : List JsonSegment
  plainPolarity : Polarity
  plainTerm : ExprDesc

||| A disjunct of a disjunction naming a test: a predicate of the row, or a test.
data Disjunct = DisjunctPred PlainConjunct | DisjunctTest ExistTest

||| A selection conjunct over a test: one test, or a disjunction of at least two disjuncts, at least one a test (an
||| `or` naming a test, or a negated `and`), each a semijoin over the union of its disjuncts (Plan.Rel splits it into
||| disjoint arms).
data Correlated = OneTest ExistTest | AnyOf ExistTest Disjunct (List Disjunct)

mutual
  -- Whether a term names a test anywhere `and`, `or` and `not` reach.
  namesTest : ExprDesc -> Bool
  namesTest (ExprSemijoin _ _) = True
  namesTest (ExprAntijoin _ _) = True
  namesTest (ExprNot x) = namesTest x
  namesTest (ExprAnd (MkNonEmpty x xs)) = namesTest x || anyNamesTest xs
  namesTest (ExprOr (MkNonEmpty x xs)) = namesTest x || anyNamesTest xs
  namesTest _ = False

  anyNamesTest : List ExprDesc -> Bool
  anyNamesTest [] = False
  anyNamesTest (x :: xs) = namesTest x || anyNamesTest xs

||| The selection's parts: its plain conjuncts and its correlated ones.
record Parts where
  constructor MkParts
  plain : List PlainConjunct
  correlated : List Correlated

joinParts : Parts -> Parts -> Parts
joinParts a b = MkParts (a.plain ++ b.plain) (a.correlated ++ b.correlated)

mutual
  -- A conjunct split under its polarity into the conjuncts it states: a term naming no test one plain conjunct; a
  -- test one correlated conjunct; `not` flips the polarity; a conjunction (a negated disjunction) its parts' conjuncts;
  -- a disjunction (a negated conjunction) one correlated conjunct of its disjuncts. Every refusal is at its own node.
  conjunctParts : Env -> Polarity -> List JsonSegment -> ExprDesc -> Outcome Parts
  conjunctParts env p at e = if namesTest e then testParts env p at e else Done (MkParts [MkPlainConjunct at p e] [])

  testParts : Env -> Polarity -> List JsonSegment -> ExprDesc -> Outcome Parts
  testParts _ p at (ExprSemijoin s bs) = Done (MkParts [] [OneTest (MkExistTest at (kindUnder p CorrSemi) s bs)])
  testParts _ p at (ExprAntijoin s bs) = Done (MkParts [] [OneTest (MkExistTest at (kindUnder p CorrAnti) s bs)])
  testParts env p at (ExprNot x) = conjunctParts env (flipPolarity p) (at ++ [AtKey "arg"]) x
  testParts env AsWritten at (ExprAnd (MkNonEmpty x xs)) = argsParts env AsWritten at x xs
  testParts env Negated at (ExprOr (MkNonEmpty x xs)) = argsParts env Negated at x xs
  testParts env AsWritten at (ExprOr (MkNonEmpty x xs)) = andThen (argsDisjuncts env AsWritten at x xs) (disjunction env at)
  testParts env Negated at (ExprAnd (MkNonEmpty x xs)) = andThen (argsDisjuncts env Negated at x xs) (disjunction env at)
  testParts _ p at e = Done (MkParts [MkPlainConjunct at p e] [])

  -- A connective's arguments (`args[j]`), each split under the polarity.
  argsParts : Env -> Polarity -> List JsonSegment -> ExprDesc -> List ExprDesc -> Outcome Parts
  argsParts env p at x xs =
    mapOutcome (\(a, b) => joinParts a b) (both (conjunctParts env p (at ++ [AtKey "args", AtIndex 0]) x) (moreParts env p at 1 xs))

  moreParts : Env -> Polarity -> List JsonSegment -> Nat -> List ExprDesc -> Outcome Parts
  moreParts _ _ _ _ [] = Done (MkParts [] [])
  moreParts env p at j (x :: xs) =
    mapOutcome (\(a, b) => joinParts a b) (both (conjunctParts env p (at ++ [AtKey "args", AtIndex j]) x) (moreParts env p at (S j) xs))

  -- A disjunct under its polarity: a term naming no test a predicate; a test; `not` flips; a disjunction (a negated
  -- conjunction) its own disjuncts. A conjunction naming a test inside a disjunction is not planned.
  disjuncts : Env -> Polarity -> List JsonSegment -> ExprDesc -> Outcome (List Disjunct)
  disjuncts env p at e = if namesTest e then testDisjuncts env p at e else Done [DisjunctPred (MkPlainConjunct at p e)]

  testDisjuncts : Env -> Polarity -> List JsonSegment -> ExprDesc -> Outcome (List Disjunct)
  testDisjuncts _ p at (ExprSemijoin s bs) = Done [DisjunctTest (MkExistTest at (kindUnder p CorrSemi) s bs)]
  testDisjuncts _ p at (ExprAntijoin s bs) = Done [DisjunctTest (MkExistTest at (kindUnder p CorrAnti) s bs)]
  testDisjuncts env p at (ExprNot x) = disjuncts env (flipPolarity p) (at ++ [AtKey "arg"]) x
  testDisjuncts env AsWritten at (ExprOr (MkNonEmpty x xs)) = argsDisjuncts env AsWritten at x xs
  testDisjuncts env Negated at (ExprAnd (MkNonEmpty x xs)) = argsDisjuncts env Negated at x xs
  testDisjuncts env _ at _ = notYet (under env at) DisjunctNamingSemijoin

  argsDisjuncts : Env -> Polarity -> List JsonSegment -> ExprDesc -> List ExprDesc -> Outcome (List Disjunct)
  argsDisjuncts env p at x xs =
    mapOutcome (\(a, b) => a ++ b) (both (disjuncts env p (at ++ [AtKey "args", AtIndex 0]) x) (moreDisjuncts env p at 1 xs))

  moreDisjuncts : Env -> Polarity -> List JsonSegment -> Nat -> List ExprDesc -> Outcome (List Disjunct)
  moreDisjuncts _ _ _ _ [] = Done []
  moreDisjuncts env p at j (x :: xs) =
    mapOutcome (\(a, b) => a ++ b) (both (disjuncts env p (at ++ [AtKey "args", AtIndex j]) x) (moreDisjuncts env p at (S j) xs))

  -- A disjunction's disjuncts as one correlated conjunct, its first test leading; one disjunct is that disjunct's own
  -- conjunct.
  disjunction : Env -> List JsonSegment -> List Disjunct -> Outcome Parts
  disjunction env at ds = case (firstTest ds, ds) of
    (_, [DisjunctTest t]) => Done (MkParts [] [OneTest t])
    (Found (t, d :: rest), _) => Done (MkParts [] [AnyOf t d rest])
    _ => ice (Unproduced ShapeExistsWithoutRegion (SubjectNode (env.term.at ++ at)))
    where
      -- the first test and every other disjunct, in order
      firstTest : List Disjunct -> Lookup (ExistTest, List Disjunct)
      firstTest [] = Missing
      firstTest (DisjunctTest t :: rest) = Found (t, rest)
      firstTest (d :: rest) = mapLookup (\(t, others) => (t, d :: others)) (firstTest rest)

-- A selection split once: its plain conjuncts and its correlated ones, each conjunct at its own node, every refusal
-- gathered.
partitionSelection : Env -> List (List JsonSegment, ExprDesc) -> Outcome Parts
partitionSelection env es = mapOutcome (foldr joinParts (MkParts [] [])) (gatherAll (\(at, e) => conjunctParts env AsWritten at e) es)

-- A rule's selection, each conjunct at its `selection[j]` node.
selectionAt : List ExprDesc -> List (List JsonSegment, ExprDesc)
selectionAt es = map (\(j, e) => ([AtKey "selection", AtIndex j], e)) (indexed es)

-- A scalar conjunct of a selection, at its own node: a program's a slice predicate, or a computed operand of Boolean
-- type (a case over a sum whose arms are predicates, a conditional, a call), typed as the Boolean term it is (a leaf or
-- literal operand there is refused); any other rule's a Boolean term.
predicate : Env -> (out : List Heading) -> ExprDesc -> Outcome (Expr out TyBool)
predicate at out e = case envSite at of
  ProgramRule _ => andThen (sliceTerm at.term out e) (\t => case t of
    SlicePredicate p => Done p
    SliceOperand ComputedOperand _ => boolTerm at.term out e
    SliceOperand _ _ => notYet at TermAsPredicate)
  _ => boolTerm at.term out e

-- A plain conjunct as a predicate at its own node, under its polarity.
plainPredicate : Env -> (out : List Heading) -> PlainConjunct -> Outcome (Expr out TyBool)
plainPredicate env out c = mapOutcome polar (predicate (under env c.plainAt) out c.plainTerm)
  where
    polar : Expr out TyBool -> Expr out TyBool
    polar x = case c.plainPolarity of
      AsWritten => x
      Negated => exprNot x

-- The plain conjuncts, each a predicate refused at its own node.
plains : Env -> (out : List Heading) -> List PlainConjunct -> Outcome (List (Expr out TyBool))
plains env out cs = gatherAll (plainPredicate env out) cs

projFrom : (fs : List Attribute) -> List (UserName, AnyExpr ctx) -> Outcome (Proj ctx fs)
projFrom [] _ = Done ProjNil
projFrom (f :: fs) named = case filter (\(n, _) => n == attributeName f) named of
  ((_, a) :: _) => case asTyped (attributeTy f) a of
    IsTyped e => mapOutcome (ProjCons e) (projFrom fs named)
    NotTyped t => ice (Mistyping (TermType (spellTy (attributeTy f)) (spellTy t)))
  [] => ice (Missed (LookupMember MTerm WholeInstallation))

aggOf : AggregateFn -> AggFn
aggOf AggregateSum = AggSum
aggOf AggregateMean = AggMean
aggOf AggregateMin = AggMin
aggOf AggregateMax = AggMax

isAggregating : List ProjectedDesc -> Bool
isAggregating [] = False
isAggregating (MkProjected _ (HeadTerm _) :: rest) = isAggregating rest
isAggregating (_ :: _) = True

-- A head attribute and its term, before a heading is fixed.
data HeadItem : List Heading -> Type where
  KeyItem : UserName -> AnyExpr ctx -> HeadItem ctx
  CountItem : UserName -> HeadItem ctx
  ||| An aggregate at the typing PostgreSQL defines for its argument's type (`Logical.Rel.aggTypingOf`), its result type
  ||| its attribute's.
  AggItem : UserName -> (fn : AggFn) -> (result : ScalarTy) -> {a : ScalarTy} -> Expr ctx a
         -> (0 typing : AggTyping fn a result) -> HeadItem ctx

-- A head term at its attribute's type: a declared or written-into heading's attribute types the term (a literal takes
-- it, so a text literal into an enumeration's attribute is that enumeration's handle, never a text), a term of another
-- type refused at the head; with no such attribute the term keeps its own type.
headTerm : Env -> Target -> UserName -> Term ctx -> Outcome (AnyExpr ctx)
headTerm env target n x = case expectedAt target n of
  Found f => mapOutcome (MkAnyExpr (attributeTy f)) (termFor env.term (attributeTy f) x)
  Missing => Done (termAny env.term.resolver x)

-- Every head of a rule, each at its `projection` node: a program's an operand or an aggregate of one (a predicate
-- refused at the head), any other rule's every head the language has.
headItems : Env -> Target -> (out : List Heading) -> Nat -> List ProjectedDesc -> Outcome (List (HeadItem out))
headItems _ _ _ _ [] = Done []
headItems env target out j (MkProjected n h :: rest) = mapOutcome (\(i, is) => i :: is) (both (andThen (attrName (nameText n)) (\u => item u (envSite env) h)) (headItems env target out (S j) rest))
  where
    at : Env
    at = under env [AtKey "projection", AtIndex j, AtKey "head"]
    -- a sum or a mean of a refinement's values is a new value, read at the refinement's base
    argOf : AggregateFn -> Term out -> Outcome (Term out)
    argOf AggregateSum x = atBase at.term x
    argOf AggregateMean x = atBase at.term x
    argOf _ x = Done x
    -- a refinement's base type, which orders its min and max
    baseOf : ScalarTy -> ScalarTy
    baseOf t@(TyRefinement q) = case env.term.resolver.typeEntry q.name of
      Found (RefinementType _ _ b _) => b
      _ => t
    baseOf t = t
    -- a declared heading's attribute takes the aggregate at its own type, refused at the head where it differs
    declaredAt : UserName -> ScalarTy -> Outcome ()
    declaredAt u r = case expectedAt target u of
      Found f => if attributeTy f == r then Done () else refuse at.term (TypeMismatch (spellTy (attributeTy f)) (spellTy r))
      Missing => Done ()
    item : UserName -> RuleSite -> HeadDesc -> Outcome (HeadItem out)
    -- every operand is a head (an attribute, a parameter, a literal its own type types, a computed term); a predicate
    -- is not a term
    item u (ProgramRule _) (HeadTerm v) = andThen (sliceTerm (under at [AtKey "value"]).term out v) (\t => case t of
      SliceOperand _ x => mapOutcome (KeyItem u) (headTerm (under at [AtKey "value"]) target u x)
      SlicePredicate _ => notYet at PredicateAsTerm)
    item u _ (HeadTerm v) = let vat = under at [AtKey "value"] in
      mapOutcome (KeyItem u) (andThen (inferRaw vat.term out v) (headTerm vat target u))
    item u _ HeadCount = mapOutcome (\_ => CountItem u) (declaredAt u TyInt8)
    item u site (HeadAggregate fn a) =
      let aat = under at [AtKey "arg"] in
      andThen (argument site aat) (\x => andThen (argOf fn x) (\x' => case termAny env.term.resolver x' of
        MkAnyExpr t e => case aggTypingOf (aggOf fn) t (baseOf t) of
          AggDefined r typing => andThen (declaredAt u r) (\_ => Done (AggItem u (aggOf fn) r e typing))
          AggUndefined => refuse aat.term (ComputeAtTypes (aggregateFnText fn) [spellTy t])))
      where
        -- an aggregate's argument: a program's a slice operand (a predicate there is refused at the argument), any
        -- other rule's any term
        argument : RuleSite -> Env -> Outcome (Term out)
        argument (ProgramRule _) aat = andThen (sliceTerm aat.term out a) (\t => case t of
          SliceOperand _ x => Done x
          SlicePredicate _ => notYet aat AggregateOfPredicate)
        argument _ aat = inferRaw aat.term out a

-- A program's projection names each attribute once: each repeat refused at its node.
projectionNames : Env -> List ProjectedDesc -> Outcome ()
projectionNames env ps = case envSite env of
  ProgramRule _ => case map (\j => notYetAt (env.term.at ++ [AtKey "projection", AtIndex j]) ProjectionNamesTwice)
                         (repeatedNames (map (.name.text) ps)) of
    [] => Done ()
    (r :: rs) => Refused (MkNonEmpty r rs)
  _ => Done ()

itemField : HeadItem ctx -> Attribute
itemField (KeyItem n a) = MkAttribute n (anyTy a)
itemField (CountItem n) = MkAttribute n TyInt8
itemField (AggItem n _ r _ _) = MkAttribute n r

targetHeading : Target -> List (HeadItem ctx) -> Outcome Heading
targetHeading (Declared _ hd) _ = Done hd
targetHeading (Inferred q) items = headingNamed q (map itemField items)
targetHeading (Into q _) items = headingNamed q (map itemField items)

-- The inner relation of an aggregation: every grouping term and aggregate argument, each named by its head (distinct,
-- as a head's names are), so no name is minted: a prefixed name (`k_<head>`, `a_<head>`) passed PostgreSQL's 63 bytes
-- for a head of 62, an internal error.
innerNamed : List (HeadItem ctx) -> List (UserName, AnyExpr ctx)
innerNamed [] = []
innerNamed (KeyItem n a :: rest) = (n, a) :: innerNamed rest
innerNamed (CountItem _ :: rest) = innerNamed rest
innerNamed (AggItem n _ _ {a} e _ :: rest) = (n, MkAnyExpr a e) :: innerNamed rest

grouping : (ctx : List Heading) -> (fs : List Attribute) -> List (HeadItem out) -> Outcome (Grouping ctx fs)
grouping _ [] _ = Done GroupNil
grouping ctx (f :: fs) items = case filter (named (attributeName f)) items of
    (KeyItem n _ :: _) => andThen (colAt ctx 0 n) (\a => case asTyped (attributeTy f) a of
      IsTyped e => mapOutcome (GroupKey e) (grouping ctx fs items)
      NotTyped t => ice (Mistyping (TermType (spellTy (attributeTy f)) (spellTy t))))
    (CountItem _ :: _) =>
      case decEq TyInt8 (attributeTy f) of
        Yes same => mapOutcome (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) (rewrite sym same in CountRows)) (grouping ctx fs items)
        No _ => ice (Mistyping (TermType (spellTy (attributeTy f)) (spellTy TyInt8)))
    (AggItem n fn r {a} _ typing :: _) => andThen (colAt ctx 0 n) (\col => case (asTyped a col, decEq r (attributeTy f)) of
      (IsTyped e, Yes same) => mapOutcome (GroupAgg fn e (rewrite sym same in typing)) (grouping ctx fs items)
      (NotTyped t, _) => ice (Mistyping (TermType (spellTy a) (spellTy t)))
      (_, No _) => ice (Mistyping (TermType (spellTy (attributeTy f)) (spellTy r))))
    [] => ice (Missed (LookupMember MHead WholeInstallation))
  where
    named : UserName -> HeadItem out -> Bool
    named s (KeyItem n _) = n == s
    named s (CountItem n) = n == s
    named s (AggItem n _ _ _ _) = n == s

||| A rule's head over its region, from its typed items: a projection, or an aggregation over the region's bindings.
buildHead : Env -> (renv : List Heading) -> (cenv : List Heading) -> (out : List Heading) -> Atoms renv cenv out
         -> List (Expr out TyBool) -> Target -> List ProjectedDesc -> List (HeadItem out) -> SetOrBag -> Outcome (RelOut renv cenv)
buildHead env renv cenv out atoms sel target ps items sb =
  andThen (targetHeading target items) (\hd =>
  if isAggregating ps
    then
      let named = innerNamed items in
      andThen (headingNamed (MkQualName (MkSchemaName (envLayer env)) "grouped")
                 (map (\(n, a) => MkAttribute n (anyTy a)) named)) (\inner =>
      andThen (projFrom (attributes inner) named) (\p =>
        mapOutcome (\g => MkRelOut hd (mkGroupBy hd (mkJoin inner atoms sel p BagHead) g))
          (grouping (inner :: cenv) (attributes hd) items)))
    else mapOutcome (\p => MkRelOut hd (mkJoin hd atoms sel p sb)) (projFrom (attributes hd) (keyed items)))
  where
    keyed : List (HeadItem out) -> List (UserName, AnyExpr out)
    keyed [] = []
    keyed (KeyItem n a :: rest) = (n, a) :: keyed rest
    keyed (_ :: rest) = keyed rest

||| A test's inner side under the current row (heading `b`): its source atom, its bindings equalities between the
||| source's attributes and terms over that row, each refused at its node under the test's (`at`, the test's own
||| node). `at` reads terms over `b :: cenv`.
innerAt : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> SourceDesc -> List BindingDesc
       -> Outcome (RelOut renv (b :: cenv))
innerAt at renv cenv b src bindings =
  andThen (atomOf (under at [AtKey "source"]) renv (b :: cenv) src) (\(MkSomeAtom sh a) =>
    let envI = shiftRows 1 at in
    mapOutcome (\conj => MkRelOut _ (mkJoin truthHeading (AtomsSnoc AtomsNil a) conj ProjNil SetHead))
      (binds (under envI [AtKey "bindings"]) (atomSubject (envLayer at) a) sh Z bindings))
  where
    -- each binding names an attribute of the source (the row at 0), refused at the binding when the source lacks it,
    -- and a term over the current row: an equality as an atom's binding is
    binds : Env -> QualName -> (sh : Heading) -> Nat -> List BindingDesc -> Outcome (List (Expr (sh :: b :: cenv) TyBool))
    binds _ _ _ _ [] = Done []
    binds e q sh k (MkBinding a v :: rest) =
      let at = under e [AtIndex k] in
      mapOutcome (\(x, xs) => x :: xs) (both (one at (nameText a) v) (binds e q sh (S k) rest))
      where
        one : Env -> String -> ExprDesc -> Outcome (Expr (sh :: b :: cenv) TyBool)
        one at n v = case userName n of
          NotUserName _ _ => refuse at (UnknownAttribute q n NoNearest)
          IsUserName u => case lookupColNamed sh u of
            ColFound t col => andThen (bindingValue at (sh :: b :: cenv) v)
                                (bindingEquality at (MkAnyExpr t (ECol (MkRowIx Z Refl) col)))
            ColMissing => refuse at (UnknownAttribute q n NoNearest)

-- The one row of the true relation under the current row, where `sel` holds.
oneRowWhere : List (Expr (b :: cenv) TyBool) -> Rel renv (b :: cenv) (MkHeading [] Refl)
oneRowWhere sel = mkJoin truthHeading AtomsNil sel ProjNil SetHead

-- A disjunct as an arm of its disjunction's union under the current row: a predicate the one row where it holds; a
-- test the one row's semijoin or antijoin over the test's inner side.
disjunctArm : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> Disjunct
           -> Outcome (Rel renv (b :: cenv) (MkHeading [] Refl))
disjunctArm envB _ cenv b (DisjunctPred c) = mapOutcome (\p => oneRowWhere [p]) (plainPredicate envB (b :: cenv) c)
disjunctArm envB renv cenv b (DisjunctTest u) =
  mapOutcome (\(MkRelOut _ inner) => let inner' = thinRel (Drop ThinId) inner in case u.testKind of
                CorrSemi => mkDJoin DSemi (oneRowWhere []) inner' SemiOut
                CorrAnti => mkDJoin DAnti (oneRowWhere []) inner' AntiOut)
    (innerAt (under envB u.testAt) renv cenv b u.testSource u.testBindings)

||| A correlated conjunct as a dependent join over the current relation (heading `b`), its tests and predicates read
||| under the environment `envB` of terms over `b :: cenv`: one test, its kind's join over its inner side; a
||| disjunction, the semijoin over the union of its disjuncts, each an arm of one row (the true relation) under the
||| current row: a predicate that row's selection, a test that row's semijoin or antijoin over its inner side (so
||| every arm has the one heading whatever its inner side's).
correlateAt : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> Correlated
         -> Outcome (Rel renv cenv b -> Rel renv cenv b)
correlateAt envB renv cenv b (OneTest t) =
  mapOutcome (\(MkRelOut _ inner) => \cur => case t.testKind of
                 CorrSemi => mkDJoin DSemi cur inner SemiOut
                 CorrAnti => mkDJoin DAnti cur inner AntiOut)
    (innerAt (under envB t.testAt) renv cenv b t.testSource t.testBindings)
correlateAt envB renv cenv b (AnyOf t d ds) =
  mapOutcome (\(a1, (a2, rest)) => \cur => mkDJoin DSemi cur (mkFacetUnion a1 a2 rest) SemiOut)
    (both (disjunctArm envB renv cenv b (DisjunctTest t))
          (both (disjunctArm envB renv cenv b d) (gatherAll (disjunctArm envB renv cenv b) ds)))

-- Every correlated conjunct of a rule, each built at its own node, every refusal gathered.
correlations : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> List Correlated
            -> Outcome (List (Rel renv cenv b -> Rel renv cenv b))
correlations envB renv cenv b cs = gatherAll (correlateAt envB renv cenv b) cs

------------------------------------------------------------------------------------------------------------------------
-- A named query read as an atom
------------------------------------------------------------------------------------------------------------------------

||| A query's parameters as the terms its rule reads for them: each its atom's argument, an attribute of the query's outer row.
Arguments : Type
Arguments = List (Name, ExprDesc)

mutual
  -- A query's rule with each of its parameters read as the term its atom binds it to.
  argExpr : Arguments -> ExprDesc -> ExprDesc
  argExpr s e@(ExprParam n) = case findFirst (\(p, _) => p.text == n.text) s of
    Found (_, v) => v
    Missing => e
  argExpr s (ExprCompute fn as) = ExprCompute fn (argExprs s as)
  argExpr s (ExprCompare op l r) = ExprCompare op (argExpr s l) (argExpr s r)
  argExpr s (ExprAnd (MkNonEmpty x xs)) = ExprAnd (MkNonEmpty (argExpr s x) (argExprs s xs))
  argExpr s (ExprOr (MkNonEmpty x xs)) = ExprOr (MkNonEmpty (argExpr s x) (argExprs s xs))
  argExpr s (ExprNot x) = ExprNot (argExpr s x)
  argExpr s (ExprCond p t f) = ExprCond (argExpr s p) (argExpr s t) (argExpr s f)
  argExpr s (ExprBetween x l h) = ExprBetween (argExpr s x) (argExpr s l) (argExpr s h)
  argExpr s (ExprIn x vs) = ExprIn (argExpr s x) vs
  argExpr s (ExprCast t x) = ExprCast t (argExpr s x)
  argExpr s (ExprSemijoin src bs) = ExprSemijoin (argSource s src) (argBindings s bs)
  argExpr s (ExprAntijoin src bs) = ExprAntijoin (argSource s src) (argBindings s bs)
  argExpr s (ExprCall f as) = ExprCall f (argArguments s as)
  argExpr s (ExprConstantAt r a (MkNonEmpty k ks)) = ExprConstantAt r a (MkNonEmpty (argExpr s k) (argExprs s ks))
  argExpr s (ExprConstantHas r (MkNonEmpty k ks)) = ExprConstantHas r (MkNonEmpty (argExpr s k) (argExprs s ks))
  argExpr s (ExprSumTag x) = ExprSumTag (argExpr s x)
  argExpr s (ExprSumAttribute x t a) = ExprSumAttribute (argExpr s x) t a
  argExpr s (ExprSumMake u t as) = ExprSumMake u t (argArguments s as)
  argExpr s (ExprCases x (MkNonEmpty a as)) = ExprCases (argExpr s x) (MkNonEmpty (argArm s a) (argArms s as))
  argExpr _ e = e

  argExprs : Arguments -> List ExprDesc -> List ExprDesc
  argExprs _ [] = []
  argExprs s (x :: xs) = argExpr s x :: argExprs s xs

  argBindings : Arguments -> List BindingDesc -> List BindingDesc
  argBindings _ [] = []
  argBindings s (MkBinding a v :: bs) = MkBinding a (argExpr s v) :: argBindings s bs

  argArguments : Arguments -> List ArgumentDesc -> List ArgumentDesc
  argArguments _ [] = []
  argArguments s (MkArgument n v :: as) = MkArgument n (argExpr s v) :: argArguments s as

  argArm : Arguments -> CaseArmDesc -> CaseArmDesc
  argArm s (MkCaseArm t v) = MkCaseArm t (argExpr s v)

  argArms : Arguments -> List CaseArmDesc -> List CaseArmDesc
  argArms _ [] = []
  argArms s (a :: as) = argArm s a :: argArms s as

  argSource : Arguments -> SourceDesc -> SourceDesc
  argSource s (SourceQuery n bind) = SourceQuery n (argArguments s bind)
  argSource s (SourceCall f as) = SourceCall f (argArguments s as)
  argSource s (SourceBuiltin c) = SourceBuiltin (argBuiltin s c)
  argSource _ src = src

  argBuiltin : Arguments -> BuiltinDesc -> BuiltinDesc
  argBuiltin s (BuiltinRest t p) = BuiltinRest (argExpr s t) (argExpr s p)
  argBuiltin s (BuiltinSplit t sep) = BuiltinSplit (argExpr s t) sep
  argBuiltin s (BuiltinSplitLast t sep) = BuiltinSplitLast (argExpr s t) sep
  argBuiltin s (BuiltinTokens t) = BuiltinTokens (argExpr s t)
  argBuiltin s (BuiltinSeries l h) = BuiltinSeries (argExpr s l) (argExpr s h)

argAtoms : Arguments -> List AtomDesc -> List AtomDesc
argAtoms _ [] = []
argAtoms s (MkAtom src bs :: as) = MkAtom (argSource s src) (argBindings s bs) :: argAtoms s as

argHeads : Arguments -> List ProjectedDesc -> List ProjectedDesc
argHeads _ [] = []
argHeads s (MkProjected n h :: ps) = MkProjected n (head h) :: argHeads s ps
  where
    head : HeadDesc -> HeadDesc
    head (HeadTerm v) = HeadTerm (argExpr s v)
    head (HeadAggregate fn v) = HeadAggregate fn (argExpr s v)
    head HeadCount = HeadCount

-- A query's rule, each of its parameters read as its argument.
argRule : Arguments -> RuleDesc -> RuleDesc
argRule s (MkRule as sel (MkNonEmpty p ps)) = case argHeads s (p :: ps) of
  (p' :: ps') => MkRule (argAtoms s as) (argExprs s sel) (MkNonEmpty p' ps')
  [] => MkRule (argAtoms s as) (argExprs s sel) (MkNonEmpty p ps)

||| Whether an atom reads a named query.
readsQuery : AtomDesc -> Bool
readsQuery (MkAtom (SourceQuery _ _) _) = True
readsQuery _ = False

||| Whether an atom reads no named query, or one whose arguments are the reading program's parameters and literals
||| alone (no row of the rule: the query is bound once, by a let, letRule).
boundByProgram : AtomDesc -> Bool
boundByProgram (MkAtom (SourceQuery _ bind) _) = all (\(MkArgument _ v) => leaf v) bind
  where
    leaf : ExprDesc -> Bool
    leaf (ExprParam _) = True
    leaf (ExprLiteral _) = True
    leaf _ = False
boundByProgram _ = True

||| The lets bound around a rule, outermost first: from relation environment `renv` to `top`, each bound term read
||| under the lets before it.
data Lets : List Heading -> List Heading -> List Heading -> Type where
  NoLets : Lets cenv renv renv
  OneLet : Lets cenv renv mid -> Rel mid cenv h -> Lets cenv renv (h :: mid)

||| A term under its lets.
wrapLets : Lets cenv renv top -> Rel top cenv hd -> Rel renv cenv hd
wrapLets NoLets body = body
wrapLets (OneLet ls q) body = wrapLets ls (mkLet q body)

||| The lets bound so far: the relation environment they reach, the lets, and the atom index each binds, last first.
record SomeLets (renv : List Heading) (cenv : List Heading) where
  constructor MkSomeLets
  top : List Heading
  lets : Lets cenv renv top
  bound : List Nat

||| The rows a rule with named-query atoms has bound so far: its binding row's heading (`a<i>_<a>`, atom i's attribute
||| a), the relation of those rows, and each atom it holds by its index, what it reads (as a refusal names it) and its
||| heading.
record Called (renv : List Heading) (cenv : List Heading) where
  constructor MkCalled
  binding : Heading
  rows : Rel renv cenv binding
  held : List (Nat, QualName, Heading)

-- The binding row's heading over atoms (each by its index and heading): atom i's j-th attribute as `bindingName i j`,
-- its position, never the author's text.
bindingOf : Env -> List (Nat, Heading) -> Outcome Heading
bindingOf env atoms =
  andThen (outcomeList (\(i, j, f) => mapOutcome (\u => MkAttribute u (attributeTy f)) (bindingName i j))
             (concatMap (\(i, h) => map (\(j, f) => (i, j, f)) (indexed (attributes h))) atoms))
    (headingNamed (MkQualName (MkSchemaName (envLayer env)) "binding"))

||| How a row's attributes are named in a projection reading it: as its heading names them, or as atom i's in a
||| binding row (`bindingName i j`, the attribute's position j).
data Naming = AsHeld | OfAtom Nat

-- Every attribute of row `r` of a row context, named as `naming` says.
columnsNamed : (ctx : List Heading) -> Nat -> Naming -> Outcome (List (UserName, AnyExpr ctx))
columnsNamed ctx r naming = case lookupRow ctx r of
  RowFound h rix => mapOutcome concat (outcomeList (\(j, f) => case lookupColNamed h (attributeName f) of
    ColFound t c => mapOutcome (\u => [(u, MkAnyExpr t (ECol rix c))])
                      (case naming of { AsHeld => Done (attributeName f); OfAtom i => bindingName i j })
    ColMissing => Done []) (indexed (attributes h)))
  RowMissing => Done []

-- A rule's atoms that read no named query, each at its own node, every refusal gathered: their region's atoms, and
-- each by its index, what it reads and its heading, in rule order.
plainAtoms : Env -> (renv : List Heading) -> (cenv : List Heading) -> List (Nat, AtomDesc)
          -> Outcome (SomeAtoms renv cenv, List (Nat, QualName, Heading))
plainAtoms env renv cenv ds =
  mapOutcome (\as => (foldl snoc (MkSomeAtoms cenv AtomsNil) (map snd as), map (\(i, MkSomeAtom h a) => (i, atomSubject (envLayer env) a, h)) as))
    (gatherAll (\(j, MkAtom src _) => mapOutcome (\a => (j, a)) (atomOf (under env [AtKey "atoms", AtIndex j, AtKey "source"]) renv cenv src))
       (filter (\(_, d) => not (readsQuery d)) ds))
  where
    snoc : SomeAtoms renv cenv -> SomeAtom renv cenv -> SomeAtoms renv cenv
    snoc (MkSomeAtoms out as) (MkSomeAtom h a) = MkSomeAtoms (h :: out) (AtomsSnoc as a)

-- Each parameter of a query bound by its atom's arguments (`bind`, at `at`), typed over the reading rule's binding row
-- (`envA`'s, row 0) at the parameter's type, every refusal gathered: a scalar parameter its argument, or refused as
-- given nothing; a relation or pattern parameter refused; an argument naming no parameter refused.
argumentsOf : Env -> Env -> (ctx : List Heading) -> CalledQuery -> List ArgumentDesc
           -> Outcome (List (Name, AnyExpr ctx))
argumentsOf at envA ctx cq bind =
  closeWith (refusing (concatMap unknown (indexed bind)))
    (gatherAll param (indexed cq.desc.params))
  where
    unknown : (Nat, ArgumentDesc) -> List Refusal
    unknown (k, MkArgument n _) = if any (\p => p.name.text == n.text) cq.desc.params then []
      else [refuseAt (at.term.at ++ [AtKey "bind", AtIndex k]) (UnknownDeclaration DeclQuery (nameText n) NoNearest)]
    param : (Nat, ParamDesc) -> Outcome (Name, AnyExpr ctx)
    param (j, MkParam n (ParamScalar t)) =
      case findFirst (\(_, MkArgument m _) => m.text == n.text) (indexed bind) of
        Missing => refuse (under at [AtKey "bind"]) (NothingGiven (QueryArgument n cq.desc.name))
        Found (k, MkArgument _ v) =>
          let atArg = under envA [AtKey "bind", AtIndex k] in
          andThen (both (typeIn (envCat at) (envNames at) (cq.at ++ [AtKey "params", AtIndex j, AtKey "type", AtKey "type"]) t)
                        (bindingValue atArg ctx v)) (\(ty, term) =>
            mapOutcome (\e => (n, MkAnyExpr ty e)) (termFor (under atArg [AtKey "value"]).term ty term))
    param (_, MkParam n _) = notYet at (QueryAtomBindingParameter cq.desc.name n)

mutual
  ||| A rule as a relation. With no semijoin or antijoin conjunct it is one region; otherwise the region's bindings are
  ||| one row (`i:a`), each correlated conjunct a dependent join over it, and the head a region over that row. After its
  ||| atoms hold, every part of the rule (its bindings, its conjuncts, its projection) is built at its own node and every
  ||| refusal gathered. A program's rule reading a named query as an atom is built by `calledRule`.
  buildRule : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RuleDesc -> SetOrBag
           -> Outcome (RelOut renv cenv)
  buildRule env renv cenv target rule@(MkRule ads selection projection) sb = case (envSite env, any readsQuery ads) of
    -- a query's rows are a bag where a rule reads them, so an aggregate over them would count a row its bindings
    -- repeat once per repetition: refused at the head
    (ProgramRule qs, True) =>
      if isAggregating (neToList projection) then notYet (under env [AtKey "projection"]) AggregateOverNamedQuery
      else if all boundByProgram ads then letRule qs env renv cenv target rule sb else calledRule qs env renv cenv target rule sb
    _ => regionRule env renv cenv target rule sb

  ||| A program's rule whose named-query atoms bind their queries' parameters to the program's own parameters and
  ||| literals alone: each query's one rule, its parameters read as its arguments, its head a bag (the rule's head is a
  ||| set, so a row the query's bindings repeat is one row either way), bound by a let around the rule, whose atom
  ||| reads the let's rows (buildAtoms), the rule itself one match region (regionRule). The optimizer fuses each let
  ||| into the region reading it (Opt.Rules.Region.regionFusion, innermost first), so the rule is one region and the
  ||| planner seeks every relation of the queries and of the rule by the equalities that bind it, the queries' rows
  ||| driving the probes of the atoms they bind; a let that does not fuse is refused by the planner, never scanned.
  letRule : ProgramQueries -> Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RuleDesc -> SetOrBag
         -> Outcome (RelOut renv cenv)
  letRule qs env renv cenv target rule@(MkRule ads _ _) sb =
    andThen (bindAll (filter (\(_, d) => readsQuery d) (indexed ads)) (MkSomeLets renv NoLets [])) (\(MkSomeLets top lets bound) =>
      mapOutcome (\(MkRelOut hd body) => MkRelOut hd (wrapLets lets body))
        (regionRule ({ envLets := positions (length bound) (reverse bound) } env) top cenv target rule sb))
    where
      -- query atom k of m (rule order) is bound at position m - 1 - k
      positions : Nat -> List Nat -> List (Nat, Nat)
      positions m js = map (\(k, j) => (j, minus (minus m k) 1)) (indexed js)

      bindAll : List (Nat, AtomDesc) -> SomeLets renv cenv -> Outcome (SomeLets renv cenv)
      bindAll [] ls = Done ls
      bindAll ((j, MkAtom (SourceQuery n bind) _) :: rest) (MkSomeLets top lets bound) =
        andThen (queryRule qs (under env [AtKey "atoms", AtIndex j, AtKey "source"]) top cenv n bind) (\(MkRelOut qh q) =>
          bindAll rest (MkSomeLets (qh :: top) (OneLet lets q) (j :: bound)))
      bindAll (_ :: rest) ls = bindAll rest ls

  ||| A named query's one rule as the relation its atom reads, its parameters bound to the reading program's parameters
  ||| and literals (`at` the atom's `source` node): each argument typed at its parameter's type, the rule built with
  ||| each parameter read as its argument, read with one query fewer left to read (a query read again through the
  ||| queries it reads runs them out and is refused), its head a bag.
  queryRule : ProgramQueries -> Env -> (renv : List Heading) -> (cenv : List Heading) -> Name -> List ArgumentDesc
           -> Outcome (RelOut renv cenv)
  queryRule qs at renv cenv n bind = case (qs.remaining, qs.queryNamed n) of
    (_, Missing) => refuse at (UnknownDeclaration DeclQuery (nameText n) NoNearest)
    (Z, Found _) => notYet at (QueryReadAgain n)
    (S k, Found cq) => case cq.desc.body of
      RelRules (MkNonEmpty rule []) =>
        andThen (argumentsOf at ({ term.atoms := NoAtoms } at) cenv cq bind) (\_ =>
          let qenv = mkEnv (envCat at) (envNames at) (ProgramRule ({ remaining := k } qs)) cq.layer (envParams at) emptyMap
                           (cq.at ++ [AtKey "body", AtKey "arms", AtIndex 0])
              args = concatMap (\(MkArgument p v) => [(p, v)]) bind in
          -- remaining decreases: the walk ends
          assert_total (buildRule qenv renv cenv (Inferred (MkQualName cq.layer (nameText cq.desc.name))) (argRule args rule) BagHead))
      _ => notYet at (QueryNotOneRuleAsAtom n)

  ||| A program's rule reading named queries as atoms: its other atoms one region read as its binding row (`i:a`), each
  ||| query atom in rule order an inner dependent join of the rows so far with the query's one rule, built under them, its
  ||| parameters read as its arguments over them and its head a bag (the rule's head is a set, so a row the query's
  ||| bindings repeat is one row either way), its rows added to the binding row as `j:a`; the rule's bindings, selection
  ||| and head a region over the binding row. The optimizer unnests each dependent join and fuses the regions into one
  ||| (Opt.Decorrelate, Opt.Rules.Region), so the planner seeks every relation of the query and of the rule by the
  ||| equalities that bind it, the query's rows driving the probes of the atoms they bind; a query that does not fuse
  ||| stays a let the planner refuses, never a scan. A query of more than one rule, a relation or pattern parameter,
  ||| an argument read from a later atom, and a query read again through the queries it reads are refused.
  calledRule : ProgramQueries -> Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RuleDesc -> SetOrBag
            -> Outcome (RelOut renv cenv)
  calledRule qs env renv cenv target (MkRule ads selection projection) sb =
    andThen (plainAtoms env renv cenv (indexed ads)) (\(MkSomeAtoms out atoms, held) =>
    andThen (bindingOf env (headingsOf held)) (\b0 =>
    andThen (andThen (mapOutcome concat (outcomeList (\(k, (i, _, _)) => columnsNamed out (minus (minus (length held) k) 1) (OfAtom i)) (indexed held)))
                     (projFrom (attributes b0))) (\pb0 =>
    andThen (calls (indexed ads) (MkCalled b0 (mkJoin b0 atoms [] pb0 BagHead) held)) (\(MkCalled b cur heldAll) =>
    andThen (partitionSelection env (selectionAt selection)) (\(MkParts plain corr) =>
      let hs = atomsSoFar heldAll
          envB = { term.atoms := BindingRow 0 hs } (shiftRows 1 env)
          envF = shiftLet envB
          single = AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))
          ps = neToList projection in
      andThen (both (projectionNames env ps)
                 (both (both (bindingConjuncts envF (b :: cenv) ads) (plains envF (b :: cenv) plain))
                       (both (correlations envB renv cenv b corr) (headItems envF target (b :: cenv) Z ps))))
        (\(_, ((bs, cs), (djs, items))) =>
          let rows = foldl (\r, dj => dj r) cur djs in
          mapOutcome (\(MkRelOut hd body) => MkRelOut hd (mkLet rows body))
            (buildHead envF (b :: renv) cenv (b :: cenv) single (bs ++ cs) target ps items sb)))))))
    where
      headingsOf : List (Nat, QualName, Heading) -> List (Nat, Heading)
      headingsOf = map (\(i, _, h) => (i, h))

      -- Each atom in rule order, what it reads and its heading, as far as the rows bound so far hold it: an atom not
      -- yet bound (a query atom after this one) holds no attribute, so an argument reading it is refused as reading an
      -- attribute it lacks.
      atomsSoFar : List (Nat, QualName, Heading) -> List (QualName, Heading)
      atomsSoFar held = map (\(j, MkAtom src _) => case findFirst (\(i, _, _) => i == j) held of
                                 Found (_, q, h) => (q, h)
                                 Missing => (unbound src, MkHeading [] Refl)) (indexed ads)
        where
          unbound : SourceDesc -> QualName
          unbound (SourceQuery q _) = MkQualName (MkSchemaName (envLayer env)) (nameText q)
          unbound _ = MkQualName (MkSchemaName (envLayer env)) "binding"

      callAt : Env -> Nat -> Name -> List ArgumentDesc -> Called renv cenv -> Outcome (Called renv cenv)
      callAt at j n bind (MkCalled b cur held) = case (qs.remaining, qs.queryNamed n) of
        (_, Missing) => refuse at (UnknownDeclaration DeclQuery (nameText n) NoNearest)
        (Z, Found _) => notYet at (QueryReadAgain n)
        (S k, Found cq) => case cq.desc.body of
          RelRules (MkNonEmpty rule []) =>
            -- the arguments, typed over the rows bound so far (an atom not yet bound holds no attribute here)
            let envA = { term.atoms := BindingRow 0 (atomsSoFar held) } (shiftRows 1 (under env [AtKey "atoms", AtIndex j])) in
            andThen (argumentsOf at envA (b :: cenv) cq bind) (\args =>
            andThen (outcomeList (\(p, e) => mapOutcome (\u => (u, e)) (attrName (nameText p))) args) (\argCols =>
            -- the rows so far with each argument beside them, under its parameter's name: the query's outer row
            andThen (headingNamed (MkQualName cq.layer "arguments")
                       (attributes b ++ map (\(u, e) => MkAttribute u (anyTy e)) argCols)) (\ba =>
            andThen (andThen (columnsNamed (b :: cenv) 0 AsHeld) (\kept => projFrom (attributes ba) (kept ++ argCols))) (\pa =>
              let argued = mkLet cur (mkJoin ba (AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))) [] pa BagHead)
                  qenv = { term.outer := Found 0 }
                           (mkEnv (envCat at) (envNames at) (ProgramRule ({ remaining := k } qs)) cq.layer emptyMap emptyMap
                                  (cq.at ++ [AtKey "body", AtKey "arms", AtIndex 0]))
                  outer = map (\(p, _) => (p, ExprOuter p)) args in
              -- the query's rule, read with one query fewer left to read: the walk ends (remaining decreases)
              andThen (assert_total (buildRule qenv renv (ba :: cenv) (Inferred (MkQualName cq.layer (nameText cq.desc.name)))
                                       (argRule outer rule) BagHead)) (\(MkRelOut qh q) =>
                let added = (j, MkQualName cq.layer (nameText n), qh) :: held in
                andThen (bindingOf env (headingsOf added)) (\b' =>
                  andThen (both (columnsNamed (qh :: ba :: cenv) 1 AsHeld) (columnsNamed (qh :: ba :: cenv) 0 (OfAtom j))) (\(kept, read) =>
                    mapOutcome (\p => MkCalled b' (mkDJoin DInner argued q (InnerOut b' p)) added)
                      (projFrom (attributes b') (kept ++ read)))))))))
          _ => notYet at (QueryNotOneRuleAsAtom n)

      -- Each query atom in rule order, at its `source` node, over the rows bound so far.
      calls : List (Nat, AtomDesc) -> Called renv cenv -> Outcome (Called renv cenv)
      calls [] c = Done c
      calls ((j, MkAtom (SourceQuery n bind) _) :: rest) c =
        andThen (callAt (under env [AtKey "atoms", AtIndex j, AtKey "source"]) j n bind c) (calls rest)
      calls (_ :: rest) c = calls rest c

  ||| A rule as a match region (buildRule's, of a rule reading no named query as an atom).
  regionRule : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RuleDesc -> SetOrBag
            -> Outcome (RelOut renv cenv)
  regionRule env renv cenv target (MkRule ads selection projection) sb =
    andThen (both (buildAtoms env renv cenv ads) (partitionSelection env (selectionAt selection)))
      (\(MkSomeAtoms out atoms, MkParts plain corr) =>
      let n = atomsCount atoms
          hs = zip (atomSubjects (envLayer env) atoms) (reverse (atomHeadings out n))
          envR = { term.atoms := RegionAtoms n 0 hs } (shiftRows n env)
          ps = neToList projection
          names = projectionNames env ps
          region = both (bindingConjuncts envR out ads) (plains envR out plain) in
      case corr of
        [] => andThen (both names (both region (headItems envR target out Z ps))) (\(_, ((bs, cs), items)) =>
                buildHead envR renv cenv out atoms (bs ++ cs) target ps items sb)
        _ => andThen (bindingOf env (map (\(_, i, h) => (i, h)) (rows out n))) (\b =>
            andThen (andThen (mapOutcome concat (outcomeList (\(r, i, _) => columnsNamed out r (OfAtom i)) (rows out n))) (projFrom (attributes b))) (\pb =>
              let envB = { term.atoms := BindingRow 0 hs } (shiftRows 1 env)
                  envF = shiftLet envB
                  single = AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl)) in
              andThen (both names (both region (both (correlations envB renv cenv b corr) (headItems envF target (b :: cenv) Z ps))))
                (\(_, ((bs, cs), (djs, items))) =>
                  let cur = foldl (\r, dj => dj r) (mkJoin b atoms (bs ++ cs) pb BagHead) djs in
                  mapOutcome (\(MkRelOut hd body) => MkRelOut hd (mkLet cur body))
                    (buildHead envF (b :: renv) cenv (b :: cenv) single [] target ps items sb)))))
    where
      atomHeadings : List Heading -> Nat -> List Heading
      atomHeadings _ Z = []
      atomHeadings [] _ = []
      atomHeadings (h :: hs) (S k) = h :: atomHeadings hs k
      -- (row, atom index, heading) of each atom: atom i is row n - 1 - i.
      rows : List Heading -> Nat -> List (Nat, Nat, Heading)
      rows hs k = zipWith (\r, h => (r, minus (minus k r) 1, h)) (iterateN k S Z) (atomHeadings hs k)
        where
          iterateN : Nat -> (Nat -> Nat) -> Nat -> List Nat
          iterateN Z _ _ = []
          iterateN (S m) f x = x :: iterateN m f (f x)

------------------------------------------------------------------------------------------------------------------------
-- Relation expressions: nested-relational normal form
------------------------------------------------------------------------------------------------------------------------

record SomeChildren (renv : List Heading) (ctx : List Heading) where
  constructor MkSomeChildren
  kidTys : List OutChild
  kids : Children renv ctx kidTys

||| A relation expression part-built: its root, order, children (read under the root's row) and paging.
export
record Shaped (renv : List Heading) (cenv : List Heading) where
  constructor MkShaped
  shHeading : Heading
  shRel : Rel renv cenv shHeading
  shOrder : ResultOrder shHeading
  shChildren : List (String, Cardinality, SomePlan renv (shHeading :: cenv))
  shPage : PageSpec

childrenOf : List (String, Cardinality, SomePlan renv ctx) -> SomeChildren renv ctx
childrenOf [] = MkSomeChildren [] NoChildren
childrenOf ((n, c, MkSomePlan t p) :: rest) = case childrenOf rest of
  MkSomeChildren tys ks => MkSomeChildren (MkOutChild n c t :: tys) (Child n c p ks)

toPlan : Shaped renv cenv -> SomePlan renv cenv
toPlan (MkShaped h r o cs _) = case childrenOf cs of
  MkSomeChildren tys ks => MkSomePlan (OutNode h tys) (MkNestedPlan r o ks)

dirOf : Desc.Ast.Direction -> Logical.Rel.Direction
dirOf Ascending = Asc
dirOf Descending = Desc

-- The columns an ordering names, each resolved at its node under `at` (an attribute its heading lacks refused there).
orderCols : Env -> QualName -> (h : Heading) -> Nat -> List OrderingDesc -> Outcome (List (ColOrder h))
orderCols _ _ _ _ [] = Done []
orderCols at q h j (MkOrdering a d :: rest) = case userName (nameText a) of
  IsUserName u => case lookupColNamed h u of
    ColFound _ c => mapOutcome (MkColOrder c (dirOf d) ::) (orderCols at q h (S j) rest)
    ColMissing => unknown
  NotUserName _ _ => unknown
  where
    unknown : Outcome (List (ColOrder h))
    unknown = refuse (under at [AtIndex j, AtKey "attribute"]).term (UnknownAttribute q (nameText a) NoNearest)

-- An ordering's columns, at least one (the description's own).
orderColsOf : Env -> QualName -> (h : Heading) -> NonEmpty OrderingDesc -> Outcome (NonEmpty (ColOrder h))
orderColsOf at q h (MkNonEmpty o os) = andThen (orderCols at q h 0 [o]) (\first => case first of
  [c] => mapOutcome (MkNonEmpty c) (orderCols at q h 1 os)
  _ => ice (WasEmpty (EmptyOf MAttribute) WholeInstallation))

-- Every attribute of a heading ascending: the canonical order of a result by its whole heading.
allAscending : (h : Heading) -> List (ColOrder h)
allAscending h = map (\(_ ** c) => MkColOrder c Asc) (headingColumns h)

-- An order over a heading's columns, as order keys over the ordered row (row 0).
orderByOf : (h : Heading) -> NonEmpty (ColOrder h) -> OrderBy (h :: cenv)
orderByOf h (MkNonEmpty c cs) = MkOrderBy (key c) (map key cs)
  where
    key : ColOrder h -> OrderKey (h :: cenv)
    key (MkColOrder col d) = MkOrderKey (ECol (MkRowIx Z Refl) col) d

||| The order a read's result leaves the database in, as an OrderBy over its heading: its declared columns, or (ByResultKey)
||| every attribute ascending, the canonical result order. The one source of a result's ORDER BY: RelTake reads it, and
||| the planner orders a ByResultKey root by it. A heading of no attribute has no order (one row at most).
export
resultOrderBy : (h : Heading) -> ResultOrder h -> Lookup (OrderBy (h :: cenv))
resultOrderBy h (ByColumns cs) = Found (orderByOf h cs)
resultOrderBy h ByResultKey = case allAscending h of
  [] => Missing
  (c :: cs) => Found (orderByOf h (MkNonEmpty c cs))

||| A read's root as it leaves the database: ordered by its result order (resultOrderBy), unless it already is one
||| order and limit (an ordered, taken or nearest read). Every NestedPlan root a read or a read-back holds is built
||| so; the planner drops the ORDER BY of a root it proves holds at most one row (Opt.Rules).
export
orderedRoot : {h : Heading} -> ResultOrder h -> Rel [] [] h -> Outcome (Rel [] [] h)
orderedRoot _ r@(OrderLimit _ _ _) = Done r
orderedRoot o r = case resultOrderBy h o of
  Found ob => Done (mkOrderLimit r (ExactOrder ob Unlimited))
  Missing => ice (WasEmpty (EmptyOf MAttribute) WholeInstallation)

-- A read's shape with its root ordered as it leaves the database.
orderedShape : Shaped [] [] -> Outcome (Shaped [] [])
orderedShape sh = mapOutcome (\r => { shRel := r } sh) (orderedRoot (shOrder sh) (shRel sh))

-- A count: an int8 literal, or an int8 parameter (the checker types a count's parameter int8).
countOf : Env -> CountDesc -> Outcome (Expr cenv TyInt8)
countOf _ (CountLiteral n) = Done (ELit TyInt8 (LitInteger (safeInteger n)))
countOf env (CountParam p) = case lookupMap (nameText p) (envParams env) of
  Found TyInt8 => Done (EParam (nameText p) TyInt8)
  Found t => ice (Mistyping (TermType SpellInt8 (spellTy t)))
  Missing => ice (Missed (LookupMember MParameter (SubjectNode env.term.at)))

||| A relation built at a declared heading, read at it (the decision C-CORE's Types gives).
export
atHeading : (h : Heading) -> RelOut renv cenv -> Lookup (Rel renv cenv h)
atHeading h (MkRelOut h' r) = case decEq h' h of
  Yes Refl => Found r
  No _ => Missing

-- The arms of a union of rules, every arm at the first arm's heading.
buildArms : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> NonEmpty RuleDesc
         -> Outcome (RelOut renv cenv)
buildArms env renv cenv target (MkNonEmpty r rs) = andThen (buildRule (under env [AtIndex 0]) renv cenv target r SetHead) (\first =>
    andThen (rest (outHeading first) 1 rs) (\others => case others of
      [] => Done first
      (b :: bs) =>
        -- A union of rules is a set union: its rows are deduplicated by `=`, sound only where `=` is value identity.
        if all (\a => eqIdentity env.term.resolver (attributeTy a)) (attributes (outHeading first))
          then Done (MkRelOut (outHeading first) (mkFacetUnion (outRel first) b bs))
          else notYet env UnionBeyondValueIdentity))
  where
    -- Every later arm is built at the first arm's heading (Declared), so its heads type at that heading's attributes
    -- (headTerm: a literal takes the attribute's type, a term of another type is refused at its head).
    rest : (h : Heading) -> Nat -> List RuleDesc -> Outcome (List (Rel renv cenv h))
    rest _ _ [] = Done []
    rest h j (x :: xs) = andThen (buildRule (under env [AtIndex j]) renv cenv (Declared (targetName target) h) x SetHead) (\o => case atHeading h o of
      Found r' => mapOutcome (r' ::) (rest h (S j) xs)
      Missing => notYet (under env [AtIndex j, AtKey "projection"]) RulesOfDifferentHeadings)

-- A heading from attribute descriptions, in the order of their names' bytes.
headingOf : CheckedSchema -> QualName -> List AttributeDesc -> Outcome Heading
headingOf cat q as = andThen (outcomeList field as) (headingNamed q)
  where
    field : AttributeDesc -> Outcome Attribute
    field (Desc.Ast.MkAttribute n t) = andThen (attrName (nameText n)) (\u => mapOutcome (MkAttribute u) ((typeResolver cat).scalarOf t))

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

mutual
  ||| A relation expression as a nested plan's parts.
  export
  buildRelExpr : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RelationExprDesc
              -> Outcome (Shaped renv cenv)
  buildRelExpr env renv cenv target (RelRules arms) =
    mapOutcome (\(MkRelOut h r) => MkShaped h r ByResultKey [] Unpaged) (buildArms (under env [AtKey "arms"]) renv cenv target arms)
  buildRelExpr env renv cenv target (RelValues heading tuples) = andThen (headingFor env target heading) (\hd =>
    andThen (outcomeList (\t => litRowOf (attributes hd) (vectList t)) tuples) (\rows =>
      Done (MkShaped hd (mkJoin hd (AtomsSnoc AtomsNil (AtomValues hd rows)) [] (identityProj {ctx = cenv} hd) SetHead)
        ByResultKey [] Unpaged)))
  buildRelExpr env renv cenv target (RelRecursive heading base inductive) = andThen (headingFor env target heading) (\hd =>
    let envI = { envSite := DerivedRule (RecursiveArm 0) } (shiftLet env) in
    andThen (buildArms (under env [AtKey "base"]) renv cenv (Declared (targetName target) hd) base) (\b =>
      andThen (buildArms (under envI [AtKey "inductive"]) (hd :: renv) cenv (Declared (targetName target) hd) inductive) (\i =>
        case (atHeading hd b, atHeading hd i) of
          (Found br, Found ir) => Done (MkShaped hd (mkFix br ir) ByResultKey [] Unpaged)
          _ => ice (Mistyping (TwoHeadings WholeInstallation)))))
  buildRelExpr env renv cenv target (RelNest input nm card child) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      let envC = { term.outer := Found 0, term.atoms := NoAtoms, term.row := shiftPos 1 (envRow env) } (under env [AtKey "child"])
          q = MkQualName (MkSchemaName (envLayer env)) (nameText nm) in
      mapOutcome (\c => { shChildren := shChildren sh ++ [(nameText nm, card, toPlan c)] } sh)
        (buildRelExpr envC renv (shHeading sh :: cenv) (Inferred q) child))
  buildRelExpr env renv cenv target (RelOrder input by) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shRel := mkOrderLimit (shRel sh) (ExactOrder (orderByOf (shHeading sh) cols) Unlimited),
                             shOrder := ByColumns cols } sh)
        (orderColsOf (under env [AtKey "by"]) (targetName target) (shHeading sh) by))
  buildRelExpr env renv cenv target (RelTake input count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (countOf {cenv = cenv} env count) (\n =>
        case resultOrderBy {cenv = cenv} (shHeading sh) (shOrder sh) of
          Found o => Done ({ shRel := mkOrderLimit (shRel sh) (ExactOrder o (LimitTo n)) } sh)
          Missing => ice (WasEmpty (EmptyOf MAttribute) WholeInstallation)))
  buildRelExpr env renv cenv target (RelNearest input by count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      case lookupNamed (shHeading sh) (nameText by) of
        ColMissing => refuse (under env [AtKey "by"]).term (UnknownAttribute (targetName target) (nameText by) NoNearest)
        ColFound _ c => let cols = MkNonEmpty (MkColOrder c Asc) [] in
          mapOutcome (\n => { shRel := mkOrderLimit (shRel sh) (NearestFirst (orderByOf (shHeading sh) cols) n),
                              shOrder := ByColumns cols } sh)
            (countOf {cenv = cenv} env count))
  buildRelExpr env renv cenv target (RelPage input by form) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shOrder := ByColumns cols, shPage := Paged form } sh)
        (orderColsOf (under env [AtKey "by"]) (targetName target) (shHeading sh) by))

  headingFor : Env -> Target -> NonEmpty AttributeDesc -> Outcome Heading
  headingFor _ (Declared _ h) _ = Done h
  headingFor env (Inferred q) as = headingOf (envCat env) q (neToList as)
  headingFor env (Into q _) as = headingOf (envCat env) q (neToList as)

||| A relation expression that must be flat: no nested relation, no paging.
export
flatRel : Shaped renv cenv -> Outcome (RelOut renv cenv)
flatRel (MkShaped h r _ [] Unpaged) = Done (MkRelOut h r)
flatRel _ = ice (Unproduced ShapeNestedRead WholeInstallation)

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

||| A predicate over one row (its attributes the `field`/`row` leaves) as a relation under that row: its scalar
||| conjuncts a region with no atom, each semijoin or antijoin conjunct (and each disjunction naming one) a dependent
||| join. Every conjunct is refused at its own node under the predicate's (the environment's).
export
buildRowPred : Env -> (hd : Heading) -> ExprDesc -> Outcome (RowPred hd)
buildRowPred env hd e =
  let env0 = { term.row := Found 0, term.atoms := NoAtoms, term.outer := Missing } env
      envC = shiftRows 1 env0 in
  andThen (partitionSelection env0 [([], e)]) (\(MkParts plain corr) =>
  andThen (both (plains env0 [hd] plain) (correlations envC [] [hd] truthHeading corr)) (\(ps, djs) =>
    let cur0 = mkJoin truthHeading AtomsNil ps ProjNil SetHead in
    Done (MkRowPred truthHeading (foldl (\r, dj => dj r) cur0 djs))))

------------------------------------------------------------------------------------------------------------------------
-- Programs
------------------------------------------------------------------------------------------------------------------------

||| A program's parameters as its terms and atoms read them: each scalar's type, each relation parameter's heading.
||| What a declared type says of its bytes beyond its scalar type, as a wire carries it: a text's declared bound, a byte
||| string's bound and content (any bytes, or valid UTF-8), or nothing (every other type, whose wire its type alone is).
public export
data WireFacts : Type where
  TextWire : ByteBound -> WireFacts
  ByteaWire : ByteBound -> ByteContent -> WireFacts
  NoWireFacts : WireFacts

||| A wire's byte bound.
export
wireBytes : WireFacts -> ByteBound
wireBytes (TextWire b) = b
wireBytes (ByteaWire b _) = b
wireBytes NoWireFacts = NoByteBound

||| A wire's bytes' content.
export
wireContent : WireFacts -> ByteContent
wireContent (ByteaWire _ c) = c
wireContent _ = ContentOpaque

||| Each attribute of a heading with its wire facts, one per position, in the heading's order.
public export
data Facts : List Attribute -> Type where
  FactsNil : Facts []
  FactsCons : WireFacts -> Facts as -> Facts (a :: as)

||| A heading's facts beside its attributes, in its order.
export
factsList : (as : List Attribute) -> Facts as -> List (Attribute, WireFacts)
factsList [] FactsNil = []
factsList (a :: as) (FactsCons w fs) = (a, w) :: factsList as fs

-- A heading's facts, each attribute's decided by `f`.
factsAlong : (as : List Attribute) -> (Attribute -> Outcome WireFacts) -> Outcome (Facts as)
factsAlong [] _ = Done FactsNil
factsAlong (a :: as) f = mapOutcome (\(w, ws) => FactsCons w ws) (both (f a) (factsAlong as f))

-- A declared type's wire facts: its byte bound as written (a text's patterns bound none here) and a byte string's
-- content.
declaredWire : TypeDesc -> WireFacts
declaredWire (TypeText _ b) = TextWire (declaredBytes b)
  where
    declaredBytes : ByteBoundDesc -> ByteBound
    declaredBytes BytesUnbounded = NoByteBound
    declaredBytes (BytesAtMost n) = AtMostBytes (integerToNat (cast n.value))
declaredWire (TypeBytea b c) = ByteaWire (declaredBytes b) c
  where
    declaredBytes : ByteBoundDesc -> ByteBound
    declaredBytes BytesUnbounded = NoByteBound
    declaredBytes (BytesAtMost n) = AtMostBytes (integerToNat (cast n.value))
declaredWire _ = NoWireFacts

-- A column's wire facts, from the checked catalogue.
columnWire : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> WireFacts
columnWire s c = case columnFacts s c of
  ByteaFacts b => ByteaWire (columnBytes s c) b.content
  _ => case columnBytes s c of
    NoByteBound => NoWireFacts
    b => TextWire b

||| A parameter's facts: a scalar's wire facts, a relation parameter's per attribute of its heading.
public export
OneFacts : ParamSpec -> Type
OneFacts (ScalarParam _ _) = WireFacts
OneFacts (RowsParam _ h) = Facts (attributes h)

||| A program's parameters with their declared wire facts, one per parameter, in the IR's order.
public export
data ParamFacts : List ParamSpec -> Type where
  NoParams : ParamFacts []
  WithFacts : OneFacts p -> ParamFacts ps -> ParamFacts (p :: ps)

paramFacts : (xs : List (p : ParamSpec ** OneFacts p)) -> ParamFacts (map DPair.fst xs)
paramFacts [] = NoParams
paramFacts ((_ ** f) :: xs) = WithFacts f (paramFacts xs)

||| A parameter as its wire is read: a scalar's name, type and facts, or a relation parameter's name and each attribute
||| with its facts, in its heading's order.
public export
data ParamWire : Type where
  ScalarWire : String -> ScalarTy -> WireFacts -> ParamWire
  RowsWire : String -> List (Attribute, WireFacts) -> ParamWire

paramWires : (ps : List ParamSpec) -> ParamFacts ps -> List ParamWire
paramWires [] NoParams = []
paramWires (ScalarParam n t :: ps) (WithFacts w fs) = ScalarWire n t w :: paramWires ps fs
paramWires (RowsParam n h :: ps) (WithFacts f fs) = RowsWire n (factsList (attributes h) f) :: paramWires ps fs

record Params where
  constructor MkParams
  scalars : List (String, ScalarTy)
  relations : List (String, Heading)
  specs : List ParamSpec
  facts : ParamFacts specs

-- One parameter, at its node `params[j]`: its type resolved there (typeIn: an unknown type and a refused pattern are
-- refused at the type's node), a relation parameter's heading naming each attribute once, and its declared wire
-- facts. A pattern parameter is not in the slice.
data ProgramKind = QueryProgram | WriteProgram

paramOf : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramKind -> SchemaName -> JsonPath -> ParamDesc -> Outcome (p : ParamSpec ** OneFacts p)
paramOf c nt kind layer at (MkParam n t) = case (kind, t) of
  (_, ParamScalar ty) =>
    mapOutcome (\sty => (ScalarParam (nameText n) sty ** declaredWire ty)) (typeIn c nt (at ++ [AtKey "type", AtKey "type"]) ty)
  (QueryProgram, ParamPattern) => Refused (MkNonEmpty (notYetAt at PatternParameterOfQuery) [])
  (WriteProgram, ParamPattern) => Refused (MkNonEmpty (notYetAt at PatternParameterOfUpdate) [])
  (_, ParamRelation heading) => relation heading
  where
    relation : NonEmpty AttributeDesc -> Outcome (p : ParamSpec ** OneFacts p)
    relation heading =
        let hp = at ++ [AtKey "type", AtKey "heading"]
            as = neToList heading
            twice = map (\k => notYetAt (hp ++ [AtIndex k]) HeadingNamesTwice) (repeatedNames (map (.name.text) as))
            attrs = gatherAll (\(k, a) => andThen (attrName (nameText a.name)) (\u => mapOutcome (\ty => (MkAttribute u ty, declaredWire a.type)) (typeIn c nt (hp ++ [AtIndex k, AtKey "type"]) a.type)))
                              (indexed as)
            -- each attribute's declared facts, read at its own position of the heading the names sort into
            factOf : List (Attribute, WireFacts) -> Attribute -> Outcome WireFacts
            factOf ws a = case findFirst (\(b, _) => b.attributeName == a.attributeName) ws of
              Found (_, w) => Done w
              Missing => ice (Missed (LookupMember MAttribute (SubjectNode hp))) in
        closeWith (gathered attrs <+> refusing twice)
          (andThen attrs (\ws => andThen (headingNamed (MkQualName layer (nameText n)) (map fst ws)) (\h =>
             mapOutcome (\fs => (RowsParam (nameText n) h ** fs)) (factsAlong (attributes h) (factOf ws)))))

-- Every parameter of a program, each at its node, and each name repeated refused there; every refusal gathered.
programParams : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramKind -> SchemaName -> JsonPath -> List ParamDesc -> Outcome Params
programParams c nt kind layer at ps =
  let specs = gatherAll (\(j, x) => paramOf c nt kind layer (at ++ [AtKey "params", AtIndex j]) x) (indexed ps)
      twice = map (\j => refuseAt (at ++ [AtKey "params", AtIndex j]) (NotImplemented ParametersOfOneName))
                  (repeatedNames (map (.name.text) ps)) in
  closeWith (gathered specs <+> refusing twice) (mapOutcome params specs)
  where
    params : List (p : ParamSpec ** OneFacts p) -> Params
    params xs = MkParams (concatMap scalar (map DPair.fst xs)) (concatMap rows (map DPair.fst xs)) (map DPair.fst xs) (paramFacts xs)
      where
        scalar : ParamSpec -> List (String, ScalarTy)
        scalar (ScalarParam n ty) = [(n, ty)]
        scalar _ = []
        rows : ParamSpec -> List (String, Heading)
        rows (RowsParam n h) = [(n, h)]
        rows _ = []

paramsEnv : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> SchemaName -> JsonPath -> Params -> Env
paramsEnv c nt qs layer at ps = mkEnv c nt (ProgramRule qs) layer (mapFromList ps.scalars) (mapFromList ps.relations) at

||| The layer (schema) a declaration's path names.
export
layerOf : DeclPath -> SchemaName
layerOf (MkDeclPath _ q) = q.schema

-- A gate a node's own field decides, refused at that field's node.
gate : JsonPath -> Bool -> Unimplemented -> Gathered
gate at holds what = if holds then neutral else refusing [notYetAt at what]

||| A read's result heading: its root's.
public export
rootHeading : OutTy -> Heading
rootHeading (OutNode h _) = h

||| A read program built by the one walk, with its parameters' and its result's wire facts, one per position.
public export
record BuiltRead where
  constructor MkBuiltRead
  program : ReadIR
  params : ParamFacts program.readParams
  result : Facts (attributes (rootHeading program.readTy))

-- Two wires alike: one type, one byte bound, one content.
sameWire : (ScalarTy, WireFacts) -> (ScalarTy, WireFacts) -> Bool
sameWire (s, a) (t, b) = s == t && sameBytes (wireBytes a) (wireBytes b) && sameContent (wireContent a) (wireContent b)
  where
    sameBytes : ByteBound -> ByteBound -> Bool
    sameBytes NoByteBound NoByteBound = True
    sameBytes (AtMostBytes m) (AtMostBytes n) = m == n
    sameBytes _ _ = False
    sameContent : ByteContent -> ByteContent -> Bool
    sameContent ContentOpaque ContentOpaque = True
    sameContent ContentUtf8 ContentUtf8 = True
    sameContent _ _ = False

-- What a result column's wire is read off: a declared one (a relation's column, a relation parameter's attribute, a
-- values or recursive body's declared heading), with its type, or none, for a column the read computes (a term, a
-- literal, a parameter, a count or an aggregate, or an attribute of a source no declaration types here), whose wire is
-- its type's alone.
data ResultFact = Stated ScalarTy WireFacts | Computed

-- Two arms' facts for one column: the first's where both state it alike, else computed (which decodes either arm's).
joinFact : ResultFact -> ResultFact -> ResultFact
joinFact (Stated s a) (Stated t b) = if sameWire (s, a) (t, b) then Stated s a else Computed
joinFact _ _ = Computed

-- A read's result facts, by attribute name, read off its whole relation expression: an order, a take, a nearest, a
-- page and a nest answer their input's columns; a union of rules one per attribute, the arms' joined; a values or
-- recursive body its declared heading's.
resultWires : (cs : CheckedSchema) -> NameTable (envOf cs) -> List ParamWire -> RelationExprDesc -> Outcome (List (UserName, WireFacts))
resultWires cs nt params body = mapOutcome (map (\(n, f) => (n, factWire f))) (bodyFacts body)
  where
    factWire : ResultFact -> WireFacts
    factWire (Stated _ w) = w
    factWire Computed = NoWireFacts

    -- a relation parameter's attributes with the facts its admission recorded
    rowsFacts : String -> ParamWire -> List (UserName, ResultFact)
    rowsFacts n (RowsWire m aws) = if m == n then map (\(a, w) => (a.attributeName, Stated a.attributeTy w)) aws else []
    rowsFacts _ (ScalarWire _ _ _) = []

    atomFacts : AtomDesc -> List (UserName, ResultFact)
    atomFacts a = case a.source of
      SourceRelation n => case lookupName nt KRelation n.text of
        Found rel => map (\col => (columnName cs col, Stated (columnType cs col) (columnWire cs col))) (neToList (columns cs rel))
        Missing => []
      SourceRelationParam n => concatMap (rowsFacts n.text) params
      _ => []

    named : Name -> ResultFact -> Outcome (UserName, ResultFact)
    named n f = mapOutcome (\u => (u, f)) (attrName (nameText n))

    column : RuleDesc -> ProjectedDesc -> Outcome (UserName, ResultFact)
    column r pr = case pr.head of
      HeadTerm (ExprAttribute i a) => case indexList i.value r.atoms of
        Found atom => named pr.name (case findFirst (\(u, _) => userNameText u == a.text) (atomFacts atom) of
          Found (_, f) => f
          Missing => Computed)
        Missing => named pr.name Computed
      _ => named pr.name Computed

    arm : RuleDesc -> Outcome (List (UserName, ResultFact))
    arm r = gatherAll (column r) (neToList r.projection)

    joined : List (UserName, ResultFact) -> List (UserName, ResultFact) -> List (UserName, ResultFact)
    joined first fs = map (\(n, f) => (n, case lookupAssoc n fs of { Found g => joinFact f g; Missing => Computed })) first

    stated : NonEmpty AttributeDesc -> Outcome (List (UserName, ResultFact))
    stated h = gatherAll (\(MkAttribute an t) => andThen (attrName an.text) (\u =>
      mapOutcome (\ty => (u, Stated ty (declaredWire t))) (typeIn cs nt [] t))) (neToList h)

    bodyFacts : RelationExprDesc -> Outcome (List (UserName, ResultFact))
    bodyFacts (RelRules (MkNonEmpty r rs)) = andThen (arm r) (\first => foldlOutcome first rs)
      where
        foldlOutcome : List (UserName, ResultFact) -> List RuleDesc -> Outcome (List (UserName, ResultFact))
        foldlOutcome acc [] = Done acc
        foldlOutcome acc (x :: xs) = andThen (arm x) (\fs => foldlOutcome (joined acc fs) xs)
    bodyFacts (RelValues h _) = stated h
    bodyFacts (RelRecursive h _ _) = stated h
    bodyFacts (RelNest input _ _ _) = bodyFacts input
    bodyFacts (RelOrder input _) = bodyFacts input
    bodyFacts (RelTake input _) = bodyFacts input
    bodyFacts (RelNearest input _ _) = bodyFacts input
    bodyFacts (RelPage input _ _) = bodyFacts input

||| A query of s, checked and built in one walk: its cardinality, its parameters and its body at their nodes, then its
||| body (any relation expression) built under the parameters, its root ordered as it leaves the database (its own
||| order where it states one), and its parameters' and result's wire facts recorded beside it.
queryProgram : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> DeclPath -> JsonPath -> QueryDesc -> Outcome BuiltRead
queryProgram c nt qs p at (MkQuery n card params body) =
  let layer = layerOf p
      cardinality = gate (at ++ [AtKey "cardinality"]) (case card of { One => False; Many => True }) QueryOfExactlyOne
      ps = programParams c nt QueryProgram layer at params in
  closeWith (cardinality <+> gathered ps) (andThen ps (\params' =>
    let env = under (paramsEnv c nt qs layer at params') [AtKey "body"] in
    andThen (buildRelExpr env [] [] (Inferred (MkQualName layer (nameText n))) body `andThen` orderedShape) (\sh =>
      andThen (resultWires c nt (paramWires params'.specs params'.facts) body) (\ws => case toPlan sh of
        MkSomePlan (OutNode h kids) plan =>
          mapOutcome (\rf => MkBuiltRead (MkReadIR p at card params'.specs (OutNode h kids) plan (shPage sh)) params'.facts rf)
            (factsAlong (attributes h) (\a => case lookupAssoc a.attributeName ws of
              Found w => Done w
              Missing => Done NoWireFacts))))))

------------------------------------------------------------------------------------------------------------------------
-- Update programs
------------------------------------------------------------------------------------------------------------------------

||| The change a description's operation is, its insert's conflict rule its relation's (a first writer wins where the
||| catalogue says so).
export
changeOpOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Desc.Ast.ChangeOp -> Logical.Write.ChangeOp
changeOpOf s r ChangeInsert = InsertOp (if firstWriterWins s r then FirstWriterWins else RefuseConflict)
changeOpOf _ _ ChangePut = PutOp
changeOpOf _ _ ChangeUpdate = UpdateOp
changeOpOf _ _ ChangeDelete = DeleteOp

||| Which change an assignment is built for: an insert (a put's input is an insert's), or an update or a delete by key.
public export
data ChangeKind = InsertingChange | UpdatingChange | DeletingChange

||| Each attribute of the changed relation from the input row, filled by the database, or kept, decided once per
||| attribute in the walk that checks it, every refusal at `at` (the change's `tuples` node) and gathered: a given
||| attribute the relation does not let its caller write (an insert's a caller-written or computed one, an update's a
||| key or caller-written one, a delete's a key one), a given attribute of another type, a caller-written attribute an
||| insert does not give, a key attribute an update or delete does not give, and a given attribute the relation lacks.
export
assignmentAt : (at : JsonPath) -> (rel : QualName) -> ChangeKind -> (key : List String) -> TotalMap String WriteFill
            -> (input : Heading) -> (fs : List Attribute) -> Outcome (Assignment [input] fs)
assignmentAt at rel kind key modes input fs =
  closeWith (refusing (concatMap extra (attributes input))) (go fs)
  where
    refusedAt : RefusalKind -> Outcome a
    refusedAt k = Refused (MkNonEmpty (refuseAt at k) [])

    -- a given attribute the relation lacks
    extra : Attribute -> List Refusal
    extra a = if any (\f => attributeName f == attributeName a) fs then []
              else [refuseAt at (case kind of
                      InsertingChange => AttributeNotCallerWritten rel (userNameText (attributeName a))
                      _ => UnknownAttribute rel (userNameText (attributeName a)) NoNearest)]

    isKey : String -> Bool
    isKey n = elem n key

    given : (f : Attribute) -> WriteFill -> AnyExpr [input] -> Outcome (Assignment [input] gs -> Assignment [input] (f :: gs))
    given f md a =
      let typed = \mk => case asTyped (attributeTy f) a of
                    IsTyped e => Done (mk e)
                    NotTyped found => case numericInto (attributeTy f) a of
                      Found e => mapOutcome mk e
                      Missing => refusedAt (TypeMismatch (spellTy (attributeTy f)) (spellTy found)) in
      case (kind, md) of
        (InsertingChange, GivenByCaller) => typed AssignFrom
        (InsertingChange, FilledComputed) => typed AssignChecked
        (InsertingChange, _) => refusedAt (AttributeNotCallerWritten rel (userNameText (attributeName f)))
        (UpdatingChange, GivenByCaller) => typed AssignFrom
        (UpdatingChange, _) => if isKey (userNameText (attributeName f)) then typed AssignFrom
                               else refusedAt (AttributeNotCallerWritten rel (userNameText (attributeName f)))
        (DeletingChange, _) => if isKey (userNameText (attributeName f)) then typed AssignFrom
                               else refusedAt (NotImplemented DeleteBeyondKey)

    absent : (f : Attribute) -> WriteFill -> Outcome (Assignment [input] gs -> Assignment [input] (f :: gs))
    absent f md = case (kind, md) of
      (InsertingChange, GivenByCaller) => refusedAt (UnknownAttribute rel (userNameText (attributeName f)) NoNearest)
      (_, GivenByCaller) => if isKey (userNameText (attributeName f)) then refusedAt (UnknownAttribute rel (userNameText (attributeName f)) NoNearest)
                     else Done AssignKept
      (InsertingChange, _) => filled
      (_, _) => if isKey (userNameText (attributeName f)) then refusedAt (UnknownAttribute rel (userNameText (attributeName f)) NoNearest) else filled
      where
        filled : Outcome (Assignment [input] gs -> Assignment [input] (f :: gs))
        filled = case md of
          FilledNow => case decEq (attributeTy f) TyTimestamp of
            Yes prf => Done (AssignNow prf)
            -- a transaction time held in a refinement (its own domain) is filled by its stamp's rule, not this term
            No _ => Done AssignFilled
          FilledStamped fill => Done (AssignStamped fill)
          _ => Done AssignFilled

    go : (gs : List Attribute) -> Outcome (Assignment [input] gs)
    go [] = Done AssignNil
    go (f :: gs) = case lookupMap (userNameText (attributeName f)) modes of
      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel)))
      Found md =>
        let here = case lookupColNamed input (attributeName f) of
                     ColFound t c => given f md (MkAnyExpr t (ECol (MkRowIx Z Refl) c))
                     ColMissing => absent f md in
        mapOutcome (\(mk, rest) => mk rest) (both here (go gs))

-- A relation parameter's rows read as a relation, refused at `at` when the program declares no such relation
-- parameter.
rowsOf : Env -> JsonPath -> Name -> Outcome (RelOut [] [])
rowsOf env at p = case lookupMap (nameText p) (envRowsParams env) of
  Found h => Done (MkRelOut h (mkJoin h (AtomsSnoc AtomsNil (AtomRows (nameText p) h)) [] (identityProj {ctx = []} h) BagHead))
  Missing => Refused (MkNonEmpty (refuseAt at (UnknownDeclaration DeclUpdateProgram (nameText p) NoNearest)) [])

-- The relation parameters a change reads: its tuples' parameter, or each its relation expression reads as an atom or as
-- the inner side of a semijoin or antijoin of a selection.
paramsRead : ChangeDesc -> List Name
paramsRead ch = case ch.tuples of
  TuplesParam n => [n]
  TuplesExpr (RelRules rs) => concatMap rule (neToList rs)
  TuplesExpr _ => []
  where
    source : SourceDesc -> List Name
    source (SourceRelationParam n) = [n]
    source _ = []
    mutual
      selected : ExprDesc -> List Name
      selected (ExprSemijoin src _) = source src
      selected (ExprAntijoin src _) = source src
      selected (ExprAnd (MkNonEmpty x xs)) = selected x ++ selectedAll xs
      selected (ExprOr (MkNonEmpty x xs)) = selected x ++ selectedAll xs
      selected (ExprNot x) = selected x
      selected _ = []

      selectedAll : List ExprDesc -> List Name
      selectedAll [] = []
      selectedAll (x :: xs) = selected x ++ selectedAll xs
    rule : RuleDesc -> List Name
    rule r = concatMap (\a => source a.source) r.atoms ++ selectedAll r.selection

-- A change's input, at `tuples` (`at`): a relation parameter's rows, refused when the program declares no such relation
-- parameter; or, for an insert, any relation expression of the slice built at its `body` (rules over relations bound by
-- parameters or earlier atoms, over a relation parameter, or none; their selections and heads the program's terms),
-- each head typed at the attribute of its name of the relation it inserts into (`into`), whose heading the assignment
-- matches to the relation's attributes by name and type. An update's or delete's input is a relation parameter.
inputOf : Env -> (at : JsonPath) -> (into : Heading) -> ChangeKind -> TuplesDesc -> Outcome (RelOut [] [])
inputOf env at _ _ (TuplesParam p) = rowsOf env at p
inputOf env at into InsertingChange (TuplesExpr e) =
  andThen (buildRelExpr ({ term.at := at ++ [AtKey "body"] } env) [] []
            (Into (MkQualName (MkSchemaName (envLayer env)) "input") into) e) flatRel
inputOf env at into DeletingChange (TuplesExpr e) =
  andThen (buildRelExpr ({ term.at := at ++ [AtKey "body"] } env) [] []
            (Into (MkQualName (MkSchemaName (envLayer env)) "input") into) e) flatRel
inputOf _ at _ _ (TuplesExpr _) = Refused (MkNonEmpty (notYetAt at UpdateOfExpression) [])

-- A change's guards, at `guards`: none, or one semijoin of a stored relation on fields of the submitted row, built as
-- a row predicate over the input at the guard's node.
guardsOf : Env -> JsonPath -> (ih : Heading) -> List ExprDesc -> Outcome (List (RowPred ih))
guardsOf _ _ _ [] = Done []
guardsOf env at ih [g@(ExprSemijoin (SourceRelation src) (b :: bs))] =
  case lookupName (envNames env) KRelation (nameText src) of
    Missing => Refused (MkNonEmpty (refuseAt (at ++ [AtIndex 0, AtKey "source"]) (UnknownDeclaration DeclRelation (nameText src) NoNearest)) [])
    Found r => case definition (envCat env) r of
      DerivedBody _ => Refused (MkNonEmpty (notYetAt at GuardOnDerived) [])
      ImportedFrom _ => Refused (MkNonEmpty (notYetAt at ReadOfImported) [])
      _ => if all rowField (b :: bs)
             then mapOutcome (\pr => [pr]) (buildRowPred ({ envSite := RowRule } (under env [AtKey "guards", AtIndex 0])) ih g)
             else Refused (MkNonEmpty (notYetAt at GuardBindingBeyondRowField) [])
  where
    rowField : BindingDesc -> Bool
    rowField (MkBinding _ (ExprRow _)) = True
    rowField _ = False
guardsOf _ at _ _ = Refused (MkNonEmpty (notYetAt at GuardBeyondSemijoin) [])

||| One change of an update program, at its node `changes[j]`, checked and built in one walk: its relation resolved
||| there, its guard, its operation's gates (a mutable relation for an update, a delete and a put; a put's no other
||| unique index or inclusion and every attribute caller-written: a put is an upsert by its key, guarded or not), its
||| input, and each attribute's assignment.
buildChange : (c : CheckedSchema) -> NameTable (envOf c) -> Env -> (erasing : Lookup (Decl (envOf c) KLockGroup)) -> JsonPath -> ChangeDesc
           -> Outcome (Decl (envOf c) KRelation, Change)
buildChange c nt env erasing at (MkChange op rel tuples guards) =
  case lookupName nt KRelation (nameText rel) of
    Missing => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation (nameText rel) NoNearest)) [])
    Found d => mapOutcome (\ch => (d, ch)) (change d)
  where
    tuplesAt : JsonPath
    tuplesAt = at ++ [AtKey "tuples"]

    notMutable : Decl (envOf c) KRelation -> Outcome a
    notMutable d = Refused (MkNonEmpty (refuseAt (at ++ [AtKey "relation"]) (RelationNotMutable (declName (envOf c) d))) [])

    mutable : Decl (envOf c) KRelation -> Bool
    mutable d = case definition c d of
      BaseMutable _ _ => True
      _ => False

    -- the erase program of an erasable group deletes that group's insert-only members (Check.Erase), and nothing else
    isErasing : Bool
    isErasing = case erasing of { Found _ => True; Missing => False }

    erases : Decl (envOf c) KRelation -> Bool
    erases d = case (erasing, erasableGroupOf c d) of
      (Found g, Found h) => case decEqDecl g h of { Yes _ => True; No _ => False }
      _ => False

    -- the operation's own gates, decided before its input and assignments; an imported relation is written by its
    -- publisher alone
    gates : Decl (envOf c) KRelation -> Outcome ChangeKind
    gates d = case definition c d of
     ImportedFrom _ => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "relation"]) (ImportNotHeld (declName (envOf c) d) WrittenTo)) [])
     _ => case op of
      ChangeInsert => Done InsertingChange
      ChangeUpdate => if mutable d then Done UpdatingChange else notMutable d
      ChangeDelete => if mutable d || erases d then Done DeletingChange else notMutable d
      ChangePut =>
        if not (mutable d) then notMutable d
        else if not (null (relationUniques c d) && null (inclusionsIn c d) && null (inclusionsOut c d))
          then Refused (MkNonEmpty (notYetAt at PutBesideOtherConstraint) [])
        else if not (all (\col => case columnRole c col of { ByCaller => True; _ => False }) (neToList (columns c d)))
          then Refused (MkNonEmpty (notYetAt at PutOfFilledAttribute) [])
        else Done InsertingChange

    change : Decl (envOf c) KRelation -> Outcome Change
    change d =
      let guarded = guardsOf env (at ++ [AtKey "guards"]) in
      andThen (gates d) (\kind =>
        andThen (both (inputOf env tuplesAt (heading (envOf c) d) kind tuples) (columnModes c d)) (\(MkRelOut ih irel, modes) =>
          let key = map (userNameText . columnName c) (neToList (primaryKey c d))
              given = map (userNameText . attributeName) (attributes ih)
              lead = takeWhile (\k => elem k given) key
              -- a delete whose input names a proper lead of the key, and nothing else, deletes every row under it; an
              -- erase program's every delete is one (its group's whole key may be a member's whole key: nothing stored
              -- under it is no refusal there)
              under = case kind of
                DeletingChange => andB (not (null lead)) (andB (all (\n => elem n lead) given)
                                    (length lead < length key || isErasing))
                _ => False
              op' = if under then DeleteUnderOp else changeOpOf c d op in
            (andThen (both (guarded ih guards) (assignmentAt tuplesAt (declName (envOf c) d) kind (if under then lead else key) modes ih (attributes (heading (envOf c) d))))
              (\(gs, asg) => Done (MkChange op' (heading (envOf c) d) (relRef c d) ih irel gs asg)))))

-- Changes in statement order: inserts and puts with every relation before the relations that include it, then
-- updates, then deletes with every relation after the relations that include it.
||| Every relation an inclusion dependency the checker admitted makes wait for another (its child for its parent): a
||| native one's (resolvedInclusions) and a set-wise one's, a selected side's included (setWiseInclusions), by name.
||| Read off the checked schema, never off the description's constraints.
export
record InclusionOrder where
  constructor MkInclusionOrder
  waitsForOf : List (String, String)

||| Each (child, parent) of the order: the child's changes wait for the parent's.
export
waitsFor : InclusionOrder -> List (String, String)
waitsFor = (.waitsForOf)

||| Every inclusion dependency of the catalogue, native or set-wise, each once (by its child).
export
allInclusionsOf : (s : CheckedSchema) -> List (CheckedInclusion s)
allInclusionsOf s = concatMap (inclusionsOut s) (declarations (envOf s) KRelation)

||| A set-wise inclusion with its child and its parent.
public export
record SetWiseOf (0 s : CheckedSchema) where
  constructor MkSetWiseOf
  swChild : Decl (envOf s) KRelation
  swParent : Decl (envOf s) KRelation
  swInclusion : SetWiseInclusion

||| The set-wise inclusions of the catalogue.
export
setWiseOf : (s : CheckedSchema) -> List (SetWiseOf s)
setWiseOf s = concatMap one (allInclusionsOf s)
  where
    one : CheckedInclusion s -> List (SetWiseOf s)
    one (SetWise {child} {parent} i) = [MkSetWiseOf child parent i]
    one (NativeInclusion _) = []

export
inclusionOrderOf : (s : CheckedSchema) -> InclusionOrder
inclusionOrderOf s = MkInclusionOrder (map pair (allInclusionsOf s))
  where
    pair : CheckedInclusion s -> (String, String)
    pair (NativeInclusion i) = (qualText (declName (envOf s) (nativeChild i)), qualText (declName (envOf s) (nativeParent i)))
    pair (SetWise {child} {parent} _) = (qualText (declName (envOf s) child), qualText (declName (envOf s) parent))

orderChanges : InclusionOrder -> List Change -> List Change
orderChanges (MkInclusionOrder incl) cs =
  let writes = filter isWrite cs
      updates = filter isUpdate cs
      deletes = filter isDelete cs in
  topo (length writes) writes ++ updates ++ reverse (topo (length deletes) deletes)
  where
    relOf : Change -> String
    relOf c = qualText (relRefName (target c))
    isWrite : Change -> Bool
    isWrite c = case op c of
      InsertOp _ => True
      PutOp => True
      _ => False
    isUpdate : Change -> Bool
    isUpdate c = case op c of
      UpdateOp => True
      _ => False
    isDelete : Change -> Bool
    isDelete c = case op c of
      DeleteOp => True
      DeleteUnderOp => True
      _ => False
    -- Whether c must wait for another change of the list: its relation includes another's relation.
    waits : List Change -> Change -> Bool
    waits rest c = any (\o => relOf o /= relOf c && elem (relOf c, relOf o) incl) rest
    -- Kahn's order by fuel (the list's length); a cycle (mutual inclusion) keeps the remaining order.
    topo : Nat -> List Change -> List Change
    topo Z rest = rest
    topo (S k) rest = case break (\c => not (waits rest c)) rest of
      (before, c :: after) => c :: topo k (before ++ after)
      (_, []) => rest

||| An update program of s, checked and built in one walk: its mode, its parameters (relation parameters, each read by a
||| change), then every change at its node, two changes of one relation refused at the first, every read-back at its
||| node (a read of the state after the changes, built as a query's body is), and every gate at its node; its
||| parameters' wire facts recorded beside it.
writeProgram : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> InclusionOrder -> DeclPath -> JsonPath -> UpdateProgramDesc
            -> Outcome (w : WriteIR ** (ParamFacts w.params, List (List (Attribute, WireFacts))))
writeProgram c nt qs order p at (MkUpdateProgram name mode params (MkNonEmpty ch chs) reads _ gates) =
  let layer = layerOf p
      changes = ch :: chs
      modeGate = gate (at ++ [AtKey "mode"]) (case mode of { ModeCall => True; ModeLoad => False }) LoadWrite
      unread = concatMap (\(j, x) => case x.type of
                 ParamRelation _ => if any (\d => elem x.name (paramsRead d)) changes then []
                                    else [notYetAt (at ++ [AtKey "params", AtIndex j]) ParameterNoChangeReads]
                 _ => []) (indexed params)
      ps = programParams c nt WriteProgram layer at params in
  closeWith (modeGate <+> gathered ps <+> refusing unread) (andThen ps (\params' =>
    let env = paramsEnv c nt qs layer at params' in
    andThen (both (both (gatherAll (\(j, d) => buildChange c nt env erasing (at ++ [AtKey "changes", AtIndex j]) d) (indexed changes))
                        (gatherAll (\(j, r) => readBack (paramWires params'.specs params'.facts) (under env [AtKey "reads", AtIndex j]) r)
                                   (indexed reads)))
                  (gatherAll (gateOf env) (indexed gates))) (\((built, backs), gs) =>
      closeWith (refusing (twice (indexed built)))
        (Done (MkWriteIR p at CallMode params'.specs (map (\x => MkStratum x []) (orderChanges order (map snd built))) (map fst backs) gs
                 ** (params'.facts, map snd backs))))))
  where
    -- A read-back: a read of the state after every change, built as a query's body is (any relation expression, its
    -- root ordered as it leaves the database) under the program's parameters. It answers its rows whole: a page has
    -- no cursor to resume in a write's one transaction, so a paged read-back is refused at its body. Its result's wire
    -- facts are recorded beside it, as a query's are.
    readBack : List ParamWire -> Env -> ReadBackDesc -> Outcome (ReadBack, List (Attribute, WireFacts))
    readBack pws env (Desc.Ast.MkReadBack n body) =
      let benv = under env [AtKey "body"] in
      andThen (buildRelExpr benv [] [] (Inferred (MkQualName (layerOf p) (nameText n))) body `andThen` orderedShape) (\sh =>
      andThen (resultWires c nt pws body) (\ws =>
        case (shPage sh, toPlan sh) of
          (Unpaged, MkSomePlan ty plan) =>
            mapOutcome (\u => (Logical.Write.MkReadBack u ty plan,
                                map (\a => (a, case lookupAssoc a.attributeName ws of { Found f => f; Missing => NoWireFacts }))
                                    (attributes (rootHeading ty))))
              (attrName (nameText n))
          (Paged _, _) => notYet benv PagedReadBack))

    -- the erasable group whose erase program this is (Check.Erase names it erase<group>; an author's program of that
    -- name collides with it and is refused by name), or none
    erasing : Lookup (Decl (envOf c) KLockGroup)
    erasing = findFirst (\g => case eraserOf c g of
                                  Found _ => "erase" ++ (declName (envOf c) g).name == name.text
                                  Missing => False) (declarations (envOf c) KLockGroup)

    -- A gate at `gates[j]`: a boolean term of the empty context, so it reads no row, column or relation (a semijoin is
    -- refused at its node), only the caller's claims (each declared: whether the caller holds them is its binding's,
    -- Check.Access's ClaimsCovered over the claims it reads) and literals.
    gateOf : Env -> (Nat, ExprDesc) -> Outcome (Expr [] TyBool)
    gateOf env (j, g) =
      typeTerm ({ context := InProgram (programTermClaims c nt), atoms := NoAtoms, row := Missing, outer := Missing
                , at := at ++ [AtKey "gates", AtIndex j] } env.term) [] TyBool g
    -- two changes of one relation: refused at the first
    twice : List (Nat, (Decl (envOf c) KRelation, Change)) -> List Refusal
    twice [] = []
    twice ((j, (r, _)) :: rest) =
      (if any (\(_, (o, _)) => case decEqDecl o r of { Yes _ => True; No _ => False }) rest
          then [refuseAt (at ++ [AtKey "changes", AtIndex j]) (TwoMembersOneKey (declName (envOf c) r))] else [])
      ++ twice rest

------------------------------------------------------------------------------------------------------------------------
-- Admission
------------------------------------------------------------------------------------------------------------------------

||| An admitted query of s: its declaration and its read program with its wire facts, built by the one walk. Minted only
||| by admitPrograms.
export
record AdmittedQuery (s : CheckedSchema) where
  constructor MkAdmittedQuery
  decl : Decl (envOf s) KQuery
  built : BuiltRead

||| An admitted update program of s: its declaration and its write program with its parameters' wire facts, built by
||| the one walk. Minted only by admitPrograms.
export
record AdmittedWrite (s : CheckedSchema) where
  constructor MkAdmittedWrite
  decl : Decl (envOf s) KUpdate
  program : WriteIR
  params : ParamFacts program.params
  ||| Each read-back's result attributes with their wire facts, in the program's order.
  backs : List (List (Attribute, WireFacts))
  ||| The claims declarations its gates read (Check.Claims.programClaimsRead), each once: what each binding's
  ||| ClaimsCovered proves its principal holds.
  claimsRead : List (Decl (envOf s) KClaims)

export
queryDecl : AdmittedQuery s -> Decl (envOf s) KQuery
queryDecl = (.decl)

export
writeDecl : AdmittedWrite s -> Decl (envOf s) KUpdate
writeDecl = (.decl)

||| An admitted query's read program.
export
queryRead : AdmittedQuery s -> ReadIR
queryRead q = q.built.program

||| An admitted query's parameters as their wires read them, in its IR's order.
export
queryParamWires : AdmittedQuery s -> List ParamWire
queryParamWires q = paramWires q.built.program.readParams q.built.params

||| An admitted query's result attributes with their wire facts, in its result heading's order.
export
queryResultWires : AdmittedQuery s -> List (Attribute, WireFacts)
queryResultWires q = factsList (attributes (rootHeading q.built.program.readTy)) q.built.result

||| An admitted update program's write program.
export
writeOf : AdmittedWrite s -> WriteIR
writeOf = (.program)

||| An admitted update program's read-backs' result attributes with their wire facts, in the program's order.
export
writeReadBackWires : AdmittedWrite s -> List (List (Attribute, WireFacts))
writeReadBackWires w = w.backs

||| An admitted update program's parameters as their wires read them, in its IR's order.
export
writeParamWires : AdmittedWrite s -> List ParamWire
writeParamWires w = paramWires w.program.params w.params

||| The claims declarations a program reads, the set a binding's ClaimsCovered holds over: a query's none, exactly,
||| since a read's slice types no claim leaf (refused NotImplemented at its node); an update program's, those its gates
||| read.
export
queryClaims : AdmittedQuery s -> List (Decl (envOf s) KClaims)
queryClaims _ = []

export
writeClaims : AdmittedWrite s -> List (Decl (envOf s) KClaims)
writeClaims = (.claimsRead)

||| Every query and update program of s, admitted.
export
record AdmittedPrograms (s : CheckedSchema) where
  constructor MkAdmittedPrograms
  queries : List (AdmittedQuery s)
  writes : List (AdmittedWrite s)
  ||| Every query an admitted query reads as an atom, by its path (queriesRead).
  readAsAtoms : List DeclPath

export
admittedQueries : AdmittedPrograms s -> List (AdmittedQuery s)
admittedQueries = (.queries)

||| Every query some admitted query reads as an atom (a match atom of any of its rules, at any depth of its relation
||| expression), by its declaration's path: its rules are built into the reader's IR (buildRule), so one no principal
||| serves is a definition, not a program. Read off each query's node once, at admission (admitPrograms).
export
queriesRead : AdmittedPrograms s -> List DeclPath
queriesRead = (.readAsAtoms)

-- The named queries rules read as match atoms.
rulesQueries : NonEmpty RuleDesc -> List Name
rulesQueries rs = concatMap (\r => concatMap (\(MkAtom src _) => case src of { SourceQuery n _ => [n]; _ => [] }) r.atoms) (neToList rs)

-- The named queries a query's relation expression reads as match atoms, at any depth.
atomQueries : RelationExprDesc -> List Name
atomQueries (RelRules arms) = rulesQueries arms
atomQueries (RelValues _ _) = []
atomQueries (RelRecursive _ b i) = rulesQueries b ++ rulesQueries i
atomQueries (RelNest input _ _ child) = atomQueries input ++ atomQueries child
atomQueries (RelOrder input _) = atomQueries input
atomQueries (RelTake input _) = atomQueries input
atomQueries (RelNearest input _ _) = atomQueries input
atomQueries (RelPage input _ _) = atomQueries input


export
admittedWrites : AdmittedPrograms s -> List (AdmittedWrite s)
admittedWrites = (.writes)

||| A declared query's admission, by its declaration.
export
admittedQuery : AdmittedPrograms s -> Decl (envOf s) KQuery -> Lookup (AdmittedQuery s)
admittedQuery ap d = findFirst (\q => q.decl == d) ap.queries

||| A declared update program's admission, by its declaration.
export
admittedWrite : AdmittedPrograms s -> Decl (envOf s) KUpdate -> Lookup (AdmittedWrite s)
admittedWrite ap d = findFirst (\w => w.decl == d) ap.writes

||| Every program refusal of s, or its admitted programs: each declared query and update program checked and built
||| once, in one walk through its declaration and its node (Admission s: only checkInstallation runs this, before it
||| builds the checked installation), every program's refusals gathered.
export
admitPrograms : (s : CheckedSchema) -> Admission s -> Outcome (AdmittedPrograms s)
admitPrograms c adm =
  let nt = admissionNames adm
      order = inclusionOrderOf c
      called = MkProgramQueries (calledQuery nt) (length (declarations (envOf c) KQuery))
      qs = gatherAll (\d => let (p, q) = queryNode adm d in mapOutcome (MkAdmittedQuery d) (queryProgram c nt called (declPath (envOf c) d) p q))
                     (declarations (envOf c) KQuery)
      ws = gatherAll (\d => let (p, w) = updateNode adm d in mapOutcome (\(x ** (f, bs)) => MkAdmittedWrite d x f bs (programClaimsRead c nt w.gates)) (writeProgram c nt called order (declPath (envOf c) d) p w))
                     (declarations (envOf c) KUpdate) in
  mapOutcome (\(a, b) => MkAdmittedPrograms a b (readAsAtoms nt)) (both qs ws)
  where
    calledQuery : NameTable (envOf c) -> Name -> Lookup CalledQuery
    calledQuery nt n = mapLookup (\d => let (p, q) = queryNode adm d in MkCalledQuery (layerOf (declPath (envOf c) d)) p q)
                                 (lookupName nt KQuery (nameText n))
    readAsAtoms : NameTable (envOf c) -> List DeclPath
    readAsAtoms nt = concatMap (\d => concatMap (\n => case lookupName nt KQuery (nameText n) of
                                                          Found q => [declPath (envOf c) q]
                                                          Missing => [])
                                                (atomQueries (snd (queryNode adm d)).body))
                               (declarations (envOf c) KQuery)
