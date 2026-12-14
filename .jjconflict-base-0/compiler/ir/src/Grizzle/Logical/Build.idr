module Grizzle.Logical.Build

import Decidable.Equality
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
import Grizzle.Check.Schema.Position
import Grizzle.Check.Schema.Stamp
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256

%default total

-- Desc -> logical IR. The input is checked (CheckedSchema, CheckedPolicies, AdmittedPrograms): every name a
-- declaration states resolves and every program has the slice's shape. This module is the one typing of the
-- author's terms (the elaborator): a term's type, and every refusal a type makes in a rule (an attribute its atom
-- lacks, an unknown parameter, a comparison of two types, an equality that is not identity, an ordering of an
-- unordered type, a binding of two types), is decided here and refused at the term's node. A decision the checker
-- made that fails here (a name it resolved that the catalogue lacks) is an internal error naming the node; a
-- construct the builder does not lower yet is refused NotImplemented at its node, never a guess.
--
-- Every query enters in nested-relational normal form: one relation per nesting depth of its result, each child read
-- under its parent's row; rules become match regions (Join), their unions FacetUnion, recursion Fix, outermost
-- semijoin and antijoin conjuncts dependent joins over the rule's binding row.

------------------------------------------------------------------------------------------------------------------------
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

export
nameText : Name -> String
nameText (MkName t _) = t

export
qualText : QualName -> String
qualText (MkQualName _ n) = n

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)

safeInteger : SafeInt -> Integer
safeInteger (MkSafeInt v _) = v

lookupMapOr : Ord k => val -> k -> TotalMap k val -> val
lookupMapOr d k m = case lookupMap k m of
  Found x => x
  Missing => d

mapVals : TotalMap k val -> List val
mapVals m = map snd (mapToList m)

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList f [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

indexOf : String -> List String -> Lookup Nat
indexOf s xs = go Z xs
  where
    go : Nat -> List String -> Lookup Nat
    go _ [] = Missing
    go n (y :: ys) = if y == s then Found n else go (S n) ys

||| A heading of attributes in any order (sorted by name; a name twice is an internal error: the checker refused it).
export
headingNamed : QualName -> List Attribute -> Outcome Heading
headingNamed q as = case mkHeading q as of
  HeadingOk h => Done h
  AttributeTwice _ => ice (TwoWhereOne TwiceAttribute (SubjectRelation q))

------------------------------------------------------------------------------------------------------------------------
-- The catalogue: the checked schema itself (Check.Catalogue), read through its slots
------------------------------------------------------------------------------------------------------------------------

||| How a relation is defined, as the builder lowers it: its checked definition's (Check.Catalogue's `definition`),
||| a base relation's write mode, or a derived relation's body.
writeModeOf : Definition s r -> WriteMode
writeModeOf (BaseInsertOnly _) = InsertOnly
writeModeOf (BaseMutable _ _) = Mutable
writeModeOf (DerivedBody _) = Derived

||| The scalar type of a Desc type, as the check resolved it.
export
catScalarOf : CheckedSchema -> TypeDesc -> Outcome ScalarTy
catScalarOf cat t = (typeResolver cat).scalarOf t

||| A sum type's qualified name.
catSumQual : CheckedSchema -> String -> Outcome QualName
catSumQual cat n = case (typeResolver cat).typeEntry n of
  Found (SumType l _) => Done (MkQualName l n)
  _ => ice (Missed (LookupKind DeclSum))

-- A heading from attribute descriptions, in the order of their names' bytes.
headingOf : CheckedSchema -> QualName -> List AttributeDesc -> Outcome Heading
headingOf cat q as = andThen (outcomeList field as) (headingNamed q)
  where
    field : AttributeDesc -> Outcome Attribute
    field (Desc.Ast.MkAttribute n t) = mapOutcome (\ty => MkAttribute (nameText n) ty) (catScalarOf cat t)

export
indexed : List a -> List (Nat, a)
indexed = go Z
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

export
declAt : Nat -> String -> Nat -> JsonPath
declAt s member i = [AtKey "schemas", AtIndex s] ++ [AtKey member, AtIndex i]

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
writeFillOf : (s : CheckedSchema) -> (r : Decl s DeclRelation) -> (c : Column s r) -> ColumnRole s r t
           -> Outcome WriteFill
writeFillOf _ _ _ ByCaller = Done GivenByCaller
writeFillOf _ _ _ AtTransactionTime = Done FilledNow
writeFillOf s r c (ClockStamp _) = mapOutcome FilledStamped (stampFillOf s r c)
writeFillOf _ _ _ (Computed _) = Done FilledComputed
writeFillOf _ _ _ (Position _) = Done FilledByDatabase
writeFillOf _ _ _ Maintained = Done FilledByDatabase

||| Each column's fill, by name, from its role (a stamp's from Check.Schema.Stamp.stampFillOf, refused there as the
||| stamp check refuses it).
export
columnModes : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> Outcome (TotalMap String WriteFill)
columnModes r = mapOutcome mapFromList (modes (neToList (columns r)))
  where
    modes : List (Column s r) -> Outcome (List (String, WriteFill))
    modes [] = Done []
    modes (c :: cs) = andThen (writeFillOf s r c (columnRole c)) (\m => mapOutcome ((columnName c, m) ::) (modes cs))

||| A relation's reference, from its slot.
export
relRef : (r : Decl s DeclRelation) -> RelRef (heading r)
relRef r = MkRelRef (declName r) (heading r) (keyPositions r)

||| A relation of the catalogue by the name a program states; one the check did not declare is an internal error.
export
relationDecl : (s : CheckedSchema) -> String -> Outcome (Decl s DeclRelation)
relationDecl s n = case lookupDecl s DeclRelation n of
  Found r => Done r
  Missing => ice (Missed (LookupKind DeclRelation))

||| A catalogue relation's reference with its heading.
public export
record SomeRef where
  constructor MkSomeRef
  refHeading : Heading
  ref : RelRef refHeading

export
relRefOf : CheckedSchema -> String -> Outcome SomeRef
relRefOf cat n = mapOutcome (\r => MkSomeRef (heading r) (relRef r)) (relationDecl cat n)

||| The declared functions as the typer reads them, by name, with the layer that declares each.
catFunction : CheckedSchema -> String -> Lookup (String, FunctionSig)
catFunction cat n = case (lookupDecl cat DeclFunction n, (typeResolver cat).functionOf n) of
  (Found d, Found f) => Found (schemaText (declName d).schema, f)
  _ => Missing

------------------------------------------------------------------------------------------------------------------------
-- Terms
------------------------------------------------------------------------------------------------------------------------

||| What a program's term leaves read (Logical.Typing's TermEnv: the catalogue's types, the program's atoms, rows,
||| parameters and node), with the recursion's own rows as a position of the relation environment.
record Env where
  constructor MkEnv
  term : TermEnv
  envCat : CheckedSchema
  ||| The recursion's own rows, as a position of the relation environment.
  envSelf : Lookup Nat

envLayer : Env -> String
envLayer e = e.term.layer

envAttr : Env -> AttrAt
envAttr e = e.term.atoms

envOuter : Env -> Lookup Nat
envOuter e = e.term.outer

envRow : Env -> Lookup Nat
envRow e = e.term.row

envParams : Env -> TotalMap String ScalarTy
envParams e = e.term.params

envRowsParams : Env -> TotalMap String Heading
envRowsParams e = e.term.rowsParams

envAt : Env -> JsonPath
envAt e = e.term.at

||| The catalogue's types as the term typer asks for them.
catalogResolver : CheckedSchema -> TypeResolver
catalogResolver = typeResolver

||| A program's term faults. A program's row is the checker's (an attribute it lacks is never typed here), and every
||| leaf a program may not read was refused by the checker at its node, so one reaching the typer is refused as a
||| construct not lowered.
programFaults : TermFaults
programFaults = MkTermFaults (\a => NotImplemented ("an attribute " ++ a ++ " its row lacks"))
                             (\_ => NotImplemented "a term reading what its program does not hold")

||| A program's environment, as Logical.Typing's TermEnv in a program.
mkEnv : CheckedSchema -> String -> AttrAt -> Lookup Nat -> Lookup Nat -> TotalMap String ScalarTy -> TotalMap String Heading
     -> Lookup Nat -> JsonPath -> Env
mkEnv cat layer atoms o r ps rps self at =
  MkEnv (MkTermEnv (InProgram ReadsNoClaim) (catalogResolver cat) programFaults layer atoms o r Missing ps rps at) cat self

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

||| The environment under k more rows pushed onto the row context.
shiftRows : Nat -> Env -> Env
shiftRows k e = { term := Typing.shiftRows k e.term } e

||| The environment under one more let binding.
shiftLet : Env -> Env
shiftLet e = { envSelf := shiftPos 1 (envSelf e) } e

||| An author's term refused, at the node the environment points at.
refuse : Env -> RefusalKind -> Outcome a
refuse env k = Typing.refuse env.term k

||| A construct of the author's this builder does not lower yet: refused at its node (GZ0090), never guessed.
notYet : Env -> String -> Outcome a
notYet env c = Typing.notYet env.term c

||| The environment at a node below its own: its refusals point there.
under : Env -> List JsonSegment -> Env
under env segs = { term := Typing.under env.term segs } env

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

||| A relation with its heading.
public export
record RelOut (renv : List Heading) (cenv : List Heading) where
  constructor MkRelOut
  outHeading : Heading
  outRel : Rel renv cenv outHeading

||| A rule's head: a heading the description declares (a derived relation's), or one read off its projection.
data Target : Type where
  Declared : Heading -> Target
  Inferred : QualName -> Target

truthHeading : String -> Heading
truthHeading layer = MkHeading (MkQualName (MkSchemaName layer) "true") [] Refl

atomOf : Env -> (renv : List Heading) -> (cenv : List Heading) -> SourceDesc -> Outcome (SomeAtom renv cenv)
atomOf env _ _ (SourceRelation n) =
  mapOutcome (\(MkSomeRef h r) => MkSomeAtom h (AtomRel r)) (relRefOf (envCat env) (nameText n))
atomOf env _ _ (SourceRelationParam n) = case lookupMap (nameText n) (envRowsParams env) of
  Found h => Done (MkSomeAtom h (AtomRows (nameText n) h))
  Missing => ice (Missed (LookupMember MParameter (SubjectNode (envAt env))))
atomOf env renv _ SourceSelf = case envSelf env of
  Found p => case lookupRow renv p of
    RowFound h (MkRowIx q prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx q prf)))
    RowMissing => ice (Unproduced ShapeRecursionOutside (SubjectNode (envAt env)))
  Missing => ice (Unproduced ShapeRecursionOutside (SubjectNode (envAt env)))
atomOf env _ cenv (SourceCall fn args) = case (catalogResolver (envCat env)).functionOf (nameText fn) of
  Missing => ice (Missed (LookupKind DeclFunction))
  Found (MkFunctionSig ps (ReturnsRows h)) =>
    mapOutcome (\as => MkSomeAtom h (AtomCall (nameText fn) h as)) (namedArgs env.term cenv ps args)
  Found _ => ice (Mistyping (ReturnKindDiffers (SubjectNode (envAt env))))
atomOf env _ _ (SourceQuery n _) = notYet env ("the named query " ++ nameText n ++ " read as an atom")

buildAtoms : Env -> (renv : List Heading) -> (cenv : List Heading) -> List AtomDesc -> Outcome (SomeAtoms renv cenv)
buildAtoms env renv cenv ds = go (MkSomeAtoms cenv AtomsNil) ds
  where
    go : SomeAtoms renv cenv -> List AtomDesc -> Outcome (SomeAtoms renv cenv)
    go acc [] = Done acc
    go (MkSomeAtoms out as) (MkAtom src _ :: rest) = andThen (atomOf env renv cenv src) (\(MkSomeAtom h a) =>
      go (MkSomeAtoms (h :: out) (AtomsSnoc as a)) rest)

-- An atom's bindings as equality conjuncts over the region (the environment reads the rule's atoms). A binding is an
-- equality: one of an attribute to a term of another type, at a type whose `=` is not identity, or to a literal that
-- does not fit, is refused at the binding's node (`comparedAt`, as a selection's equality).
bindingConjuncts : Env -> (out : List Heading) -> List AtomDesc -> Outcome (List (Expr out TyBool))
bindingConjuncts env out ds = go Z ds
  where
    one : Env -> Nat -> String -> ExprDesc -> Outcome (Expr out TyBool)
    one at i a v = andThen (both (attrRef at.term out i a) (inferRaw (under at [AtKey "value"]).term out v)) (\(lhs, rhs) =>
      let bound = case rhs of
                    Typed b => if anyTy b == anyTy lhs then comparedAt at.term CmpEq (Typed lhs) rhs
                               else notYet at "a binding of two types"
                    Untyped _ => comparedAt at.term CmpEq (Typed lhs) rhs in
      andThen bound (\t => compareAtTy CmpEq t (Typed lhs) rhs))
    binds : Nat -> Nat -> List BindingDesc -> Outcome (List (Expr out TyBool))
    binds _ _ [] = Done []
    binds i k (MkBinding a v :: rest) =
      mapOutcome (\(x, xs) => x :: xs)
        (both (one (under env [AtKey "atoms", AtIndex i, AtKey "bindings", AtIndex k]) i (nameText a) v) (binds i (S k) rest))
    go : Nat -> List AtomDesc -> Outcome (List (Expr out TyBool))
    go _ [] = Done []
    go i (MkAtom _ bs :: rest) = mapOutcome (\(xs, ys) => xs ++ ys) (both (binds i Z bs) (go (S i) rest))

-- A selection conjunct: a scalar predicate (with its position in the selection), or a semijoin (True) or antijoin
-- (False) the rule lowers to a dependent join.
data Conjunct = Plain Nat ExprDesc | Correlated Bool SourceDesc (List BindingDesc)

classify : (Nat, ExprDesc) -> Conjunct
classify (_, ExprSemijoin src bs) = Correlated True src bs
classify (_, ExprAntijoin src bs) = Correlated False src bs
classify (j, e) = Plain j e

-- The scalar conjuncts, each a predicate refused at its own node (`node j`, below the environment's).
plains : Env -> (Nat -> List JsonSegment) -> (out : List Heading) -> List Conjunct -> Outcome (List (Expr out TyBool))
plains _ _ _ [] = Done []
plains env node out (Plain j e :: rest) =
  mapOutcome (\(x, xs) => x :: xs) (both (boolTerm (under env (node j)).term out e) (plains env node out rest))
plains env node out (_ :: rest) = plains env node out rest

correlateds : List Conjunct -> List (Bool, SourceDesc, List BindingDesc)
correlateds [] = []
correlateds (Correlated b s bs :: rest) = (b, s, bs) :: correlateds rest
correlateds (_ :: rest) = correlateds rest

projFrom : (fs : List Attribute) -> List (String, AnyExpr ctx) -> Outcome (Proj ctx fs)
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

-- PostgreSQL's result type of an aggregate over an argument type.
aggResultTy : AggregateFn -> ScalarTy -> ScalarTy
aggResultTy AggregateSum TyInt2 = TyInt8
aggResultTy AggregateSum TyInt4 = TyInt8
aggResultTy AggregateSum TyInt8 = TyNumeric NumericAny
aggResultTy AggregateSum TyNatural = TyNumeric NumericAny
aggResultTy AggregateSum (TyNumeric _) = TyNumeric NumericAny
aggResultTy AggregateMean TyFloat4 = TyFloat8
aggResultTy AggregateMean TyFloat8 = TyFloat8
aggResultTy AggregateMean _ = TyNumeric NumericAny
aggResultTy _ t = t

isAggregating : List ProjectedDesc -> Bool
isAggregating [] = False
isAggregating (MkProjected _ (HeadTerm _) :: rest) = isAggregating rest
isAggregating (_ :: _) = True

-- A head attribute and its term, before a heading is fixed.
data HeadItem : List Heading -> Type where
  KeyItem : String -> AnyExpr ctx -> HeadItem ctx
  CountItem : String -> HeadItem ctx
  AggItem : String -> AggregateFn -> AnyExpr ctx -> HeadItem ctx

-- A head term at its attribute's type: a declared heading's attribute types the term (a literal takes it, so a text
-- literal into an enumeration's attribute is that enumeration's handle, never a text), a term of another type refused
-- at the head; an inferred heading takes the term's own type.
headTerm : Env -> Target -> String -> Term ctx -> Outcome (AnyExpr ctx)
headTerm env (Declared hd) n x = case findFirst (\f => attributeName f == n) (attributes hd) of
  Found f => mapOutcome (MkAnyExpr (attributeTy f)) (termFor env.term (attributeTy f) x)
  Missing => Done (termAny env.term.resolver x)
headTerm env (Inferred _) _ x = Done (termAny env.term.resolver x)

headItems : Env -> Target -> (out : List Heading) -> Nat -> List ProjectedDesc -> Outcome (List (HeadItem out))
headItems _ _ _ _ [] = Done []
headItems env target out j (MkProjected n h :: rest) = mapOutcome (\(i, is) => i :: is) (both (item h) (headItems env target out (S j) rest))
  where
    at : Env
    at = under env [AtKey "projection", AtIndex j, AtKey "head"]
    item : HeadDesc -> Outcome (HeadItem out)
    item (HeadTerm v) = let vat = under at [AtKey "value"] in
      mapOutcome (KeyItem (nameText n)) (andThen (inferRaw vat.term out v) (headTerm vat target (nameText n)))
    item HeadCount = Done (CountItem (nameText n))
    item (HeadAggregate fn a) = mapOutcome (AggItem (nameText n) fn . termAny env.term.resolver) (inferRaw (under at [AtKey "arg"]).term out a)

itemField : HeadItem ctx -> Attribute
itemField (KeyItem n a) = MkAttribute n (anyTy a)
itemField (CountItem n) = MkAttribute n TyInt8
itemField (AggItem n fn a) = MkAttribute n (aggResultTy fn (anyTy a))

targetHeading : Target -> List (HeadItem ctx) -> Outcome Heading
targetHeading (Declared hd) _ = Done hd
targetHeading (Inferred q) items = headingNamed q (map itemField items)

-- The inner relation of an aggregation: every grouping term (`k:name`) and aggregate argument (`a:name`).
innerNamed : List (HeadItem ctx) -> List (String, AnyExpr ctx)
innerNamed [] = []
innerNamed (KeyItem n a :: rest) = ("k:" ++ n, a) :: innerNamed rest
innerNamed (CountItem _ :: rest) = innerNamed rest
innerNamed (AggItem n _ a :: rest) = ("a:" ++ n, a) :: innerNamed rest

grouping : (ctx : List Heading) -> (fs : List Attribute) -> List (HeadItem out) -> Outcome (Grouping ctx fs)
grouping _ [] _ = Done GroupNil
grouping ctx (f :: fs) items = case filter (named (attributeName f)) items of
    (KeyItem n _ :: _) => andThen (colAt ctx 0 ("k:" ++ n)) (\a => case asTyped (attributeTy f) a of
      IsTyped e => mapOutcome (GroupKey e) (grouping ctx fs items)
      NotTyped t => ice (Mistyping (TermType (spellTy (attributeTy f)) (spellTy t))))
    (CountItem _ :: _) =>
      mapOutcome (GroupAgg AggCount (MkAnyExpr TyInt8 (ELit TyInt8 (LitInteger 1)))) (grouping ctx fs items)
    (AggItem n fn _ :: _) => andThen (colAt ctx 0 ("a:" ++ n)) (\a => mapOutcome (GroupAgg (aggOf fn) a) (grouping ctx fs items))
    [] => ice (Missed (LookupMember MHead WholeInstallation))
  where
    named : String -> HeadItem out -> Bool
    named s (KeyItem n _) = n == s
    named s (CountItem n) = n == s
    named s (AggItem n _ _) = n == s

||| A rule's head over its region: a projection, or an aggregation over the region's bindings.
buildHead : Env -> (renv : List Heading) -> (cenv : List Heading) -> (out : List Heading) -> Atoms renv cenv out
         -> List (Expr out TyBool) -> Target -> List ProjectedDesc -> SetOrBag -> Outcome (RelOut renv cenv)
buildHead env renv cenv out atoms sel target ps sb = andThen (headItems env target out Z ps) (\items =>
  andThen (targetHeading target items) (\hd =>
  if isAggregating ps
    then
      let named = innerNamed items in
      andThen (headingNamed (MkQualName (MkSchemaName (envLayer env)) (qualText (relation hd) ++ ":grouped"))
                 (map (\(n, a) => MkAttribute n (anyTy a)) named)) (\inner =>
      andThen (projFrom (attributes inner) named) (\p =>
        mapOutcome (\g => MkRelOut hd (mkGroupBy hd (mkJoin inner atoms sel p BagHead) g))
          (grouping (inner :: cenv) (attributes hd) items)))
    else mapOutcome (\p => MkRelOut hd (mkJoin hd atoms sel p sb)) (projFrom (attributes hd) (keyed items))))
  where
    keyed : List (HeadItem out) -> List (String, AnyExpr out)
    keyed [] = []
    keyed (KeyItem n a :: rest) = (n, a) :: keyed rest
    keyed (_ :: rest) = keyed rest

||| One semijoin or antijoin conjunct as a dependent join over the current relation (heading `b`): its source atom
||| under the current row, its bindings equalities between the source's attributes and terms over that row.
||| `envB` reads terms over `b :: cenv`.
correlate : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> Rel renv cenv b
        -> (Bool, SourceDesc, List BindingDesc) -> Outcome (Rel renv cenv b)
correlate envB renv cenv b cur (semi, src, bs) =
  andThen (atomOf envB renv (b :: cenv) src) (\(MkSomeAtom sh a) =>
    let envI = shiftRows 1 envB in
    andThen (binds envI (sh :: b :: cenv) bs) (\conj =>
      let inner = mkJoin (truthHeading (envLayer envB)) (AtomsSnoc AtomsNil a) conj ProjNil SetHead in
      Done (if semi then mkDJoin DSemi cur inner SemiOut else mkDJoin DAnti cur inner AntiOut)))
  where
    binds : Env -> (out : List Heading) -> List BindingDesc -> Outcome (List (Expr out TyBool))
    binds _ _ [] = Done []
    binds e out (MkBinding at v :: rest) = andThen (colAt out 0 (nameText at)) (\lhs =>
      andThen (inferRaw e.term out v) (\rhs => andThen (compareAt e.term.resolver CmpEq (Typed lhs) rhs) (\eq =>
        mapOutcome (eq ::) (binds e out rest))))

correlateAll : Env -> (renv : List Heading) -> (cenv : List Heading) -> (b : Heading) -> Rel renv cenv b
         -> List (Bool, SourceDesc, List BindingDesc) -> Outcome (Rel renv cenv b)
correlateAll _ _ _ _ cur [] = Done cur
correlateAll envB renv cenv b cur (c :: cs) = andThen (correlate envB renv cenv b cur c) (\cur' => correlateAll envB renv cenv b cur' cs)

||| A rule as a relation. With no semijoin or antijoin conjunct it is one region; otherwise the region's bindings are
||| one row (`i:a`), each correlated conjunct a dependent join over it, and the head a region over that row.
buildRule : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RuleDesc -> SetOrBag
         -> Outcome (RelOut renv cenv)
buildRule env renv cenv target (MkRule ads selection projection) sb =
  andThen (buildAtoms env renv cenv ads) (\(MkSomeAtoms out atoms) =>
    let n = atomsCount atoms
        hs = reverse (atomHeadings out n)
        envR = { term.atoms := RegionAtoms n 0 hs } (shiftRows n env)
        conj = map classify (indexed selection) in
    andThen (both (bindingConjuncts envR out ads) (plains envR (\j => [AtKey "selection", AtIndex j]) out conj)) (\(bs, ps) =>
      case correlateds conj of
        [] => buildHead envR renv cenv out atoms (bs ++ ps) target (neToList projection) sb
        corr => andThen (flatHeading out n) (\b =>
          andThen (projFrom (attributes b) (flatNamed out n)) (\pb =>
            let cur0 = mkJoin b atoms (bs ++ ps) pb BagHead
                envB = { term.atoms := BindingRow 0 hs } (shiftRows 1 env) in
            andThen (correlateAll envB renv cenv b cur0 corr) (\cur =>
              let envF = shiftLet envB
                  single = AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl)) in
              mapOutcome (\(MkRelOut hd body) => MkRelOut hd (mkLet cur body))
                (buildHead envF (b :: renv) cenv (b :: cenv) single [] target (neToList projection) sb))))))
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
    flatHeading : List Heading -> Nat -> Outcome Heading
    flatHeading hs k = headingNamed (MkQualName (MkSchemaName (envLayer env)) "binding")
      (concatMap (\(_, i, h) => map (\f => MkAttribute (flatName i (attributeName f)) (attributeTy f)) (attributes h)) (rows hs k))
    flatNamed : (o : List Heading) -> Nat -> List (String, AnyExpr o)
    flatNamed o k = concatMap (\(r, i, h) => concatMap (\f => case lookupRow o r of
        RowFound rh rix => case lookupColNamed rh (attributeName f) of
          ColFound t c => [(flatName i (attributeName f), MkAnyExpr t (ECol rix c))]
          ColMissing => []
        RowMissing => []) (attributes h)) (rows o k)

------------------------------------------------------------------------------------------------------------------------
-- Relation expressions: nested-relational normal form
------------------------------------------------------------------------------------------------------------------------

||| A read's paging: none, or a page form. A page's key is its root's ResultOrder (the order its rows leave the
||| database in), stated once on the root's NestedPlan, so the page and the result can never order differently.
public export
data PageSpec : Type where
  Unpaged : PageSpec
  Paged : PageForm -> PageSpec

||| A nested plan with its result type.
public export
record SomePlan (renv : List Heading) (cenv : List Heading) where
  constructor MkSomePlan
  planTy : OutTy
  somePlan : NestedPlan renv cenv planTy

record SomeChildren (renv : List Heading) (ctx : List Heading) where
  constructor MkSomeChildren
  kidTys : List OutChild
  kids : Children renv ctx kidTys

-- A relation expression part-built: its root, order, children (read under the root's row) and paging.
record Shaped (renv : List Heading) (cenv : List Heading) where
  constructor MkShaped
  shHeading : Heading
  shRel : Rel renv cenv shHeading
  shOrder : ResultOrder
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

orderCols : Heading -> List OrderingDesc -> Outcome (List (Nat, Logical.Rel.Direction))
orderCols _ [] = Done []
orderCols h (MkOrdering a d :: rest) = case indexOf (nameText a) (map attributeName (attributes h)) of
  Found p => mapOutcome ((p, dirOf d) ::) (orderCols h rest)
  Missing => ice (Missed (LookupMember MAttribute (SubjectRelation (relation h))))

allAscending : Heading -> List (Nat, Logical.Rel.Direction)
allAscending h = go Z (attributes h)
  where
    go : Nat -> List Attribute -> List (Nat, Logical.Rel.Direction)
    go _ [] = []
    go n (_ :: fs) = (n, Asc) :: go (S n) fs

orderByOf : (h : Heading) -> List (Nat, Logical.Rel.Direction) -> Outcome (OrderBy (h :: cenv))
orderByOf h cols = case keys cols of
    Found (k :: ks) => Done (MkOrderBy k ks)
    Found [] => ice (WasEmpty (EmptyOf MAttribute) (SubjectRelation (relation h)))
    Missing => ice (PastItsEnd MColumn (SubjectRelation (relation h)))
  where
    keys : List (Nat, Logical.Rel.Direction) -> Lookup (List (OrderKey (h :: cenv)))
    keys [] = Found []
    keys ((p, d) :: rest) = case (lookupColAt h p, keys rest) of
      (ColFound t c, Found ks) => Found (MkOrderKey (MkAnyExpr t (ECol (MkRowIx Z Refl) c)) d :: ks)
      _ => Missing

||| The order a read's result leaves the database in, as an OrderBy over its heading: its declared columns, or (ByResultKey)
||| every attribute ascending, the canonical result order. The one source of a result's ORDER BY: RelTake reads it, and
||| the planner orders a ByResultKey root by it.
export
resultOrderBy : (h : Heading) -> ResultOrder -> Outcome (OrderBy (h :: cenv))
resultOrderBy h (ByColumns cs) = orderByOf h cs
resultOrderBy h ByResultKey = orderByOf h (allAscending h)

||| A read's root as it leaves the database: ordered by its result order (resultOrderBy), unless it already is one
||| order and limit (an ordered, taken or nearest read). Every NestedPlan root a read or a read-back holds is built
||| so; the planner drops the ORDER BY of a root it proves holds at most one row (Opt.Rules).
export
orderedRoot : {h : Heading} -> ResultOrder -> Rel [] [] h -> Outcome (Rel [] [] h)
orderedRoot _ r@(OrderLimit _ _ _ _ _) = Done r
orderedRoot o r = mapOutcome (\ob => mkOrderLimit ExactOrder r ob Unlimited) (resultOrderBy h o)

-- A read's shape with its root ordered as it leaves the database.
orderedShape : Shaped [] [] -> Outcome (Shaped [] [])
orderedShape sh = mapOutcome (\r => { shRel := r } sh) (orderedRoot (shOrder sh) (shRel sh))

-- A count: an int8 literal, or an int8 parameter (the checker types a count's parameter int8).
countOf : Env -> CountDesc -> Outcome (Expr cenv TyInt8)
countOf _ (CountLiteral n) = Done (ELit TyInt8 (LitInteger (safeInteger n)))
countOf env (CountParam p) = case lookupMap (nameText p) (envParams env) of
  Found TyInt8 => Done (EParam (nameText p) TyInt8)
  Found t => ice (Mistyping (TermType SpellInt8 (spellTy t)))
  Missing => ice (Missed (LookupMember MParameter (SubjectNode (envAt env))))

-- A relation built at a declared heading, read at it (the decision C-CORE's Types gives).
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
          else notYet env "a rule union whose output equality is not value identity"))
  where
    -- Every later arm is built at the first arm's heading (Declared), so its heads type at that heading's attributes
    -- (headTerm: a literal takes the attribute's type, a term of another type is refused at its head).
    rest : (h : Heading) -> Nat -> List RuleDesc -> Outcome (List (Rel renv cenv h))
    rest _ _ [] = Done []
    rest h j (x :: xs) = andThen (buildRule (under env [AtIndex j]) renv cenv (Declared h) x SetHead) (\o => case atHeading h o of
      Found r' => mapOutcome (r' ::) (rest h (S j) xs)
      Missing => notYet (under env [AtIndex j, AtKey "projection"]) "rules with different result headings")

mutual
  ||| A relation expression as a nested plan's parts.
  buildRelExpr : Env -> (renv : List Heading) -> (cenv : List Heading) -> Target -> RelationExprDesc
              -> Outcome (Shaped renv cenv)
  buildRelExpr env renv cenv target (RelRules arms) =
    mapOutcome (\(MkRelOut h r) => MkShaped h r ByResultKey [] Unpaged) (buildArms (under env [AtKey "arms"]) renv cenv target arms)
  buildRelExpr env renv cenv target (RelValues heading tuples) = andThen (headingFor env target heading) (\hd =>
    andThen (outcomeList (litRowOf (attributes hd)) tuples) (\rows =>
      Done (MkShaped hd (mkJoin hd (AtomsSnoc AtomsNil (AtomValues hd rows)) [] (identityProj {ctx = cenv} hd) SetHead)
        ByResultKey [] Unpaged)))
  buildRelExpr env renv cenv target (RelRecursive heading base inductive) = andThen (headingFor env target heading) (\hd =>
    let envI = { envSelf := Found 0 } (shiftLet env) in
    andThen (buildArms (under env [AtKey "base"]) renv cenv (Declared hd) base) (\b =>
      andThen (buildArms (under envI [AtKey "inductive"]) (hd :: renv) cenv (Declared hd) inductive) (\i =>
        case (atHeading hd b, atHeading hd i) of
          (Found br, Found ir) => Done (MkShaped hd (mkFix br ir) ByResultKey [] Unpaged)
          _ => ice (Mistyping (TwoHeadings (SubjectRelation (relation hd)))))))
  buildRelExpr env renv cenv target (RelNest input nm card child) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      let envC = { term.outer := Found 0, term.atoms := NoAtoms, term.row := shiftPos 1 (envRow env) } (under env [AtKey "child"])
          q = MkQualName (MkSchemaName (envLayer env)) (qualText (relation (shHeading sh)) ++ "." ++ nameText nm) in
      mapOutcome (\c => { shChildren := shChildren sh ++ [(nameText nm, card, toPlan c)] } sh)
        (buildRelExpr envC renv (shHeading sh :: cenv) (Inferred q) child))
  buildRelExpr env renv cenv target (RelOrder input by) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (orderCols (shHeading sh) (neToList by)) (\cols =>
        mapOutcome (\o => { shRel := mkOrderLimit ExactOrder (shRel sh) o Unlimited, shOrder := ByColumns cols } sh)
          (orderByOf {cenv = cenv} (shHeading sh) cols)))
  buildRelExpr env renv cenv target (RelTake input count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (countOf {cenv = cenv} env count) (\n =>
        mapOutcome (\o => { shRel := mkOrderLimit ExactOrder (shRel sh) o (LimitTo n) } sh)
          (resultOrderBy {cenv = cenv} (shHeading sh) (shOrder sh))))
  buildRelExpr env renv cenv target (RelNearest input by count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (orderCols (shHeading sh) [MkOrdering by Ascending]) (\cols =>
        andThen (countOf {cenv = cenv} env count) (\n =>
          mapOutcome (\o => { shRel := mkOrderLimit NearestFirst (shRel sh) o (LimitTo n), shOrder := ByColumns cols } sh)
            (orderByOf {cenv = cenv} (shHeading sh) cols))))
  buildRelExpr env renv cenv target (RelPage input by form) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shOrder := ByColumns cols, shPage := Paged form } sh)
        (orderCols (shHeading sh) (neToList by)))

  headingFor : Env -> Target -> NonEmpty AttributeDesc -> Outcome Heading
  headingFor _ (Declared h) _ = Done h
  headingFor env (Inferred q) as = headingOf (envCat env) q (neToList as)

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

andConjuncts : ExprDesc -> List ExprDesc
andConjuncts (ExprAnd (MkNonEmpty x xs)) = andConjuncts x ++ go xs
  where
    go : List ExprDesc -> List ExprDesc
    go [] = []
    go (y :: ys) = andConjuncts y ++ go ys
andConjuncts e = [e]

||| A predicate over one row (its attributes the `field`/`row` leaves) as a relation under that row: its scalar
||| conjuncts a region with no atom, each semijoin or antijoin conjunct a dependent join.
buildRowPred : Env -> (hd : Heading) -> ExprDesc -> Outcome RowPred
buildRowPred env hd e =
  let env0 = { term.row := Found 0, term.atoms := NoAtoms, term.outer := Missing } env
      conj = map classify (indexed (andConjuncts e)) in
  andThen (plains env0 (\_ => []) [hd] conj) (\ps =>
    let cur0 = mkJoin (truthHeading (envLayer env)) AtomsNil ps ProjNil SetHead in
    mapOutcome (MkRowPred hd (truthHeading (envLayer env)))
      (correlateAll (shiftRows 1 env0) [] [hd] (truthHeading (envLayer env)) cur0 (correlateds conj)))

-- The predicate that holds of every row.
everyRow : String -> (hd : Heading) -> RowPred
everyRow layer hd = MkRowPred hd (truthHeading layer) (mkJoin (truthHeading layer) AtomsNil [] ProjNil SetHead)

------------------------------------------------------------------------------------------------------------------------
-- Programs
------------------------------------------------------------------------------------------------------------------------

||| A read program: its nested plan over the state, and its paging.
public export
record ReadIR where
  constructor MkReadIR
  readPath : DeclPath
  readAt : JsonPath
  readCardinality : Cardinality
  readParams : List ParamSpec
  readTy : OutTy
  readPlan : NestedPlan [] [] readTy
  readPage : PageSpec

public export
data LogicalProgram : Type where
  ReadLogical : ReadIR -> LogicalProgram
  WriteLogical : WriteIR -> LogicalProgram

export
programPath : LogicalProgram -> DeclPath
programPath (ReadLogical r) = readPath r
programPath (WriteLogical w) = path w

export
programAt : LogicalProgram -> JsonPath
programAt (ReadLogical r) = readAt r
programAt (WriteLogical w) = at w

mutual
  ||| Every relation of a nested plan, each under the rows of its ancestors.
  export
  nestedRoots : (cenv : List Heading) -> (t : OutTy) -> NestedPlan [] cenv t -> List SomeRel
  nestedRoots cenv (OutNode h cs) (MkNestedPlan root _ kids) = MkSomeRel [] cenv h root :: kidRoots (h :: cenv) cs kids

  kidRoots : (ctx : List Heading) -> (cs : List OutChild) -> Children [] ctx cs -> List SomeRel
  kidRoots _ [] NoChildren = []
  kidRoots ctx (MkOutChild _ _ t :: cs) (Child _ _ p ks) = nestedRoots ctx t p ++ kidRoots ctx cs ks

||| Every relation a program evaluates: a read's plan (every nesting depth), a write's inputs, guards and read-backs.
export
programTerms : LogicalProgram -> List SomeRel
programTerms (ReadLogical r) = nestedRoots [] (readTy r) (readPlan r)
programTerms (WriteLogical w) =
  writeReads w ++ concatMap (\(MkReadBack _ t p) => nestedRoots [] t p) (readBacks w)

||| A pass over one relation of a program: the relation replaced, and a log.
public export
0 Visit : Type -> Type
Visit a = {0 cenv : List Heading} -> {0 h : Heading} -> Rel [] cenv h -> Outcome (Rel [] cenv h, List a)

mutual
  travPlan : Visit a -> NestedPlan [] cenv t -> Outcome (NestedPlan [] cenv t, List a)
  travPlan f (MkNestedPlan root o kids) = andThen (f root) (\rr =>
    mapOutcome (\kr => (MkNestedPlan (Builtin.fst rr) o (Builtin.fst kr), Builtin.snd rr ++ Builtin.snd kr)) (travKids f kids))

  travKids : Visit a -> Children [] ctx cs -> Outcome (Children [] ctx cs, List a)
  travKids _ NoChildren = Done (NoChildren, [])
  travKids f (Child n c p ks) = andThen (travPlan f p) (\pr =>
    mapOutcome (\kr => (Child n c (Builtin.fst pr) (Builtin.fst kr), Builtin.snd pr ++ Builtin.snd kr)) (travKids f ks))

travList : (x -> Outcome (x, List a)) -> List x -> Outcome (List x, List a)
travList _ [] = Done ([], [])
travList g (x :: xs) = andThen (g x) (\xr => mapOutcome (\rr => (Builtin.fst xr :: Builtin.fst rr, Builtin.snd xr ++ Builtin.snd rr)) (travList g xs))

travChange : Visit a -> Change -> Outcome (Change, List a)
travChange f (MkChange op th tref ih irel gs asg) = andThen (f irel) (\ir =>
  mapOutcome (\gr => (MkChange op th tref ih (Builtin.fst ir) (Builtin.fst gr) asg, Builtin.snd ir ++ Builtin.snd gr)) (travList guard gs))
  where
    guard : RowPred -> Outcome (RowPred, List a)
    guard (MkRowPred ch ph body) = mapOutcome (\br => (MkRowPred ch ph (Builtin.fst br), Builtin.snd br)) (f body)

travRead : Visit a -> ReadIR -> Outcome (ReadIR, List a)
travRead f (MkReadIR p at card ps ty plan pg) = mapOutcome (\pr => (MkReadIR p at card ps ty (Builtin.fst pr) pg, Builtin.snd pr)) (travPlan f plan)

||| Every relation of a program replaced by a pass, in `programTerms`' order: a read's plan at every nesting depth, a
||| write's inputs and guards, then its read-backs.
export
traverseProgramRels : Visit a -> LogicalProgram -> Outcome (LogicalProgram, List a)
traverseProgramRels f (ReadLogical r) = mapOutcome (\(r', l) => (ReadLogical r', l)) (travRead f r)
traverseProgramRels f (WriteLogical w) =
  andThen (travList stratum (strata w)) (\(ss', l1) =>
    mapOutcome (\(rbs', l2) => (WriteLogical ({ strata := ss', readBacks := rbs' } w), l1 ++ l2))
      (travList readBack (readBacks w)))
  where
    stratum : Stratum -> Outcome (Stratum, List a)
    stratum (MkStratum c cs) = andThen (travChange f c) (\(c', l1) =>
      mapOutcome (\(cs', l2) => (MkStratum c' cs', l1 ++ l2)) (travList (travChange f) cs))
    readBack : ReadBack -> Outcome (ReadBack, List a)
    readBack (MkReadBack n t p) = mapOutcome (\(p', l) => (MkReadBack n t p', l)) (travPlan f p)

paramEnv : CheckedSchema -> String -> JsonPath -> List ParamDesc -> Outcome Env
paramEnv cat layer at ps = andThen (both (outcomeList scalar ps) (outcomeList rows ps)) (\(ss, rs) =>
  Done (mkEnv cat layer NoAtoms Missing Missing (mapFromList (concat ss)) (mapFromList (concat rs)) Missing at))
  where
    scalar : ParamDesc -> Outcome (List (String, ScalarTy))
    scalar (MkParam n (ParamScalar t)) = mapOutcome (\ty => [(nameText n, ty)]) (catScalarOf cat t)
    scalar (MkParam n ParamPattern) = Done [(nameText n, TyText)]
    scalar _ = Done []
    rows : ParamDesc -> Outcome (List (String, Heading))
    rows (MkParam n (ParamRelation h)) =
      mapOutcome (\hd => [(nameText n, hd)]) (headingOf cat (MkQualName (MkSchemaName layer) (nameText n)) (neToList h))
    rows _ = Done []

paramSpecs : Env -> List ParamDesc -> List ParamSpec
paramSpecs env [] = []
paramSpecs env (MkParam n (ParamRelation _) :: rest) = case lookupMap (nameText n) (envRowsParams env) of
  Found h => RowsParam (nameText n) h :: paramSpecs env rest
  Missing => paramSpecs env rest
paramSpecs env (MkParam n _ :: rest) = case lookupMap (nameText n) (envParams env) of
  Found t => ScalarParam (nameText n) t :: paramSpecs env rest
  Missing => paramSpecs env rest

export
layerOf : DeclPath -> String
layerOf (MkDeclPath _ (MkQualName (MkSchemaName l) _)) = l

-- A relation expression that must be flat: no nested relation, no paging.
flatRel : Shaped renv cenv -> Outcome (RelOut renv cenv)
flatRel (MkShaped h r _ [] Unpaged) = Done (MkRelOut h r)
flatRel _ = ice (Unproduced ShapeNestedRead WholeInstallation)

export
buildQuery : CheckedSchema -> DeclPath -> JsonPath -> QueryDesc -> Outcome ReadIR
buildQuery cat p at (MkQuery n card params body) = andThen (paramEnv cat (layerOf p) at params) (\env =>
  mapOutcome (\sh => case toPlan sh of
      MkSomePlan ty plan => MkReadIR p at card (paramSpecs env params) ty plan (shPage sh))
    (andThen (buildRelExpr (under env [AtKey "body"]) [] [] (Inferred (MkQualName (MkSchemaName (layerOf p)) (nameText n))) body) orderedShape))

------------------------------------------------------------------------------------------------------------------------
-- Update programs
------------------------------------------------------------------------------------------------------------------------

export
changeOpOf : CheckedSchema -> String -> Desc.Ast.ChangeOp -> Logical.Write.ChangeOp
changeOpOf cat rel ChangeInsert = InsertOp (case lookupDecl cat DeclRelation rel of
  Found r => if firstWriterWins r then FirstWriterWins else RefuseConflict
  Missing => RefuseConflict)
changeOpOf _ _ ChangePut = PutOp
changeOpOf _ _ ChangeUpdate = UpdateOp
changeOpOf _ _ ChangeDelete = DeleteOp

-- Each attribute of the changed relation from the input row, filled by the database, or kept.
export
assignmentOf : Logical.Write.ChangeOp -> TotalMap String WriteFill -> (input : Heading) -> (fs : List Attribute)
            -> Outcome (Assignment [input] fs)
assignmentOf _ _ _ [] = Done AssignNil
assignmentOf op modes input (f :: fs) = andThen (assignmentOf op modes input fs) (\rest =>
  case lookupColNamed input (attributeName f) of
    ColFound t c => case asTyped (attributeTy f) (MkAnyExpr t (ECol (MkRowIx Z Refl) c)) of
      -- a computed attribute the input gives is the database's to fill, the given value checked against it
      IsTyped e => case lookupMap (attributeName f) modes of
        Found FilledComputed => Done (AssignChecked e rest)
        _ => Done (AssignFrom e rest)
      NotTyped found => ice (Mistyping (TermType (spellTy (attributeTy f)) (spellTy found)))
    ColMissing => case lookupMap (attributeName f) modes of
      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation (relation input))))
      Found FilledNow => case decEq (attributeTy f) TyTimestamp of
        Yes prf => Done (AssignNow prf rest)
        -- a transaction time held in a refinement (its own domain) is filled by its stamp's rule, not this term
        No _ => Done (AssignFilled rest)
      Found (FilledStamped fill) => Done (AssignStamped fill rest)
      Found FilledComputed => Done (AssignFilled rest)
      Found FilledByDatabase => Done (AssignFilled rest)
      Found GivenByCaller => case op of
        InsertOp _ => ice (Missed (LookupMember MAttribute (SubjectRelation (relation input))))
        PutOp => ice (Missed (LookupMember MAttribute (SubjectRelation (relation input))))
        UpdateOp => Done (AssignKept rest)
        DeleteOp => Done (AssignKept rest))

buildChange : Env -> ChangeDesc -> Outcome Change
buildChange env (MkChange op rel tuples guards) =
  andThen (relationDecl (envCat env) (nameText rel)) (\d =>
    andThen (columnModes d) (\modes =>
      andThen (inputOf tuples) (\(MkRelOut ih irel) =>
        andThen (guardList ih guards) (\gs =>
          let op' = changeOpOf (envCat env) (nameText rel) op in
          mapOutcome (MkChange op' (heading d) (relRef d) ih irel gs) (assignmentOf op' modes ih (attributes (heading d)))))))
  where
    inputOf : TuplesDesc -> Outcome (RelOut [] [])
    inputOf (TuplesParam p) = case lookupMap (nameText p) (envRowsParams env) of
      Found h => Done (MkRelOut h (mkJoin h (AtomsSnoc AtomsNil (AtomRows (nameText p) h)) [] (identityProj {ctx = []} h) BagHead))
      Missing => ice (Missed (LookupMember MParameter (SubjectNode (envAt env))))
    inputOf (TuplesExpr e) = andThen (buildRelExpr (under env [AtKey "tuples", AtKey "body"]) [] []
      (Inferred (MkQualName (MkSchemaName (envLayer env)) (nameText rel ++ ":input"))) e) flatRel
    guardList : Heading -> List ExprDesc -> Outcome (List RowPred)
    guardList _ [] = Done []
    guardList h (g :: rest) = andThen (buildRowPred env h g) (\p => mapOutcome (p ::) (guardList h rest))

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
allInclusionsOf s = concatMap inclusionsOut (declarations s DeclRelation)

||| The set-wise inclusions of the catalogue.
export
setWiseOf : (s : CheckedSchema) -> List SetWiseInclusion
setWiseOf s = concatMap one (allInclusionsOf s)
  where
    one : CheckedInclusion s -> List SetWiseInclusion
    one (SetWise i) = [i]
    one (NativeInclusion _) = []

export
inclusionOrderOf : CheckedSchema -> InclusionOrder
inclusionOrderOf s = MkInclusionOrder (map pair (allInclusionsOf s))
  where
    pair : CheckedInclusion s -> (String, String)
    pair (NativeInclusion i) = (qualText (declName (nativeChild i)), qualText (declName (nativeParent i)))
    pair (SetWise i) = (qualText i.child, qualText i.parent)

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

export
buildWrite : CheckedSchema -> InclusionOrder -> DeclPath -> JsonPath -> UpdateProgramDesc -> Outcome WriteIR
buildWrite cat order p at (MkUpdateProgram _ mode params (MkNonEmpty c cs) reads _) = andThen (paramEnv cat (layerOf p) at params) (\env =>
  andThen (gatherAll (buildChange env) (c :: cs)) (\changes =>
    andThen (gatherAll (readBack env) reads) (\rbs =>
      let strata = map (\x => MkStratum x []) (orderChanges order changes)
          md = case mode of
                 ModeCall => CallMode
                 ModeLoad => LoadMode in
      Done (MkWriteIR p at md (paramSpecs env params) strata rbs))))
  where
    readBack : Env -> ReadBackDesc -> Outcome ReadBack
    readBack env (MkReadBack n body) =
      mapOutcome (\sh => case toPlan sh of MkSomePlan ty plan => MkReadBack (nameText n) ty plan)
        (andThen (buildRelExpr (under env [AtKey "body"]) [] [] (Inferred (MkQualName (MkSchemaName (layerOf p)) (nameText n))) body)
                 orderedShape)

------------------------------------------------------------------------------------------------------------------------
-- Policies and relations
------------------------------------------------------------------------------------------------------------------------

||| The rows a policy admits: every row, or those its predicate holds of.
public export
data PolicyRows : Type where
  AllRows : PolicyRows
  RowsWhere : RowPred -> PolicyRows

public export
data PolicyArm : Type where
  ReadArm : (cols : List String) -> PolicyRows -> PolicyArm
  InsertArm : PolicyRows -> PolicyArm
  UpdateArm : (cols : List String) -> (usingRows : PolicyRows) -> (checkRows : PolicyRows) -> PolicyArm
  DeleteArm : PolicyRows -> PolicyArm

||| One policy: a principal's authorization view of one relation for one operation.
public export
record BuiltPolicy where
  constructor MkBuiltPolicy
  principal : DeclPath
  policyRelation : QualName
  arm : PolicyArm
  policyAt : JsonPath

||| One checked policy as the builder lowers it: its principal, relation and operation from its indices, its rows'
||| predicates typed over the relation's heading at their own nodes, its columns by name from their slots.
buildPolicy : {s : CheckedSchema} -> SomePolicy s -> Outcome BuiltPolicy
buildPolicy p =
  let h = heading p.relation
      at = Check.Catalogue.declAt p.principal
      env = mkEnv s (schemaText (declName p.principal).schema) NoAtoms Missing Missing emptyMap emptyMap Missing at
      rows : CheckedRows s p.principal p.relation -> Outcome PolicyRows
      rows cr = case rowsView cr of
        AllOf => Done AllRows
        -- typed reading exactly the claims its admission resolved, each p's own
        Restricted w e hs => mapOutcome RowsWhere
          (buildRowPred ({ term.at := w, term.context := InProgram (heldTermClaims p.principal hs) } env) h e)
      names : NonEmpty (Column s p.relation) -> List String
      names cs = map columnName (neToList cs)
      armOf : PolicyRule s p.principal p.relation o -> Outcome PolicyArm
      armOf (ReadRule cs u) = mapOutcome (ReadArm (names cs)) (rows u)
      armOf (InsertRule c) = mapOutcome InsertArm (rows c)
      armOf (UpdateRule cs u c) = andThen (rows u) (\u' => mapOutcome (UpdateArm (names (neMap callerColumn cs)) u') (rows c))
      armOf (DeleteRule u) = mapOutcome DeleteArm (rows u) in
  mapOutcome (\a => MkBuiltPolicy (declPath p.principal) (declName p.relation) a at) (armOf (policyRule p.policy))

||| A relation's definition: written rows (its write mode), or a query over other relations.
public export
data Definition : Heading -> Type where
  ||| Written rows, in their write mode, with their position column (the catalogue's Position role). The columns
  ||| PostgreSQL computes from each written row are the catalogue's Computed roles, read there by their consumers.
  Extensional : WriteMode -> Positioning h -> Definition h
  Intensional : Rel [] [] h -> Definition h

||| One relation of the installation, base or derived: its declaration in the checked schema (its name, heading, keys
||| and node are the declaration's, read from it, never a copy), its definition and its tuple constraints, each a
||| predicate over one of its rows, typed once by the check (Check.Catalogue's tupleConstraints).
public export
record RelationIR (0 s : CheckedSchema) where
  constructor MkRelationIR
  relDecl : Decl s DeclRelation
  relDefinition : Definition (heading relDecl)
  relChecks : List (TupleCheck (heading relDecl))

public export
relationName : RelationIR s -> QualName
relationName r = declName r.relDecl

public export
relationHeading : RelationIR s -> Heading
relationHeading r = heading r.relDecl

||| Each of its keys as its columns' heading positions, the primary key first.
public export
relationKeys : RelationIR s -> NonEmpty (NonEmpty Nat)
relationKeys r = keyPositions r.relDecl

public export
relationAt : RelationIR s -> JsonPath
relationAt r = Check.Catalogue.declAt r.relDecl

||| A base relation's position: none, or the column whose role is Position (the catalogue admits at most one: its
||| primary key's last column).
positioningOf : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> Outcome (Positioning (heading r))
positioningOf r = case concatMap one (neToList (columns r)) of
    [] => Done Unpositioned
    [(c, MkPositionSpec g o)] =>
      mapOutcome Positioned (positionColumn (heading r) (columnName c) (neMap columnName g) (orderNames o) (Check.Catalogue.declAt r))
    _ => ice (TwoWhereOne TwicePosition (SubjectRelation (declName r)))
  where
    specOf : ColumnRole s r t -> List (PositionSpec s r)
    specOf (Position spec) = [spec]
    specOf _ = []
    one : Column s r -> List (Column s r, PositionSpec s r)
    one c = map (\spec => (c, spec)) (specOf (columnRole c))
    orderNames : PositionOrder s r -> List String
    orderNames Unordered = []
    orderNames (OrderedBy c) = [columnName c]

||| One relation from its slot: a base relation's write mode, position and tuple checks (each typed once by the
||| check), or a derived relation's body built over its heading. A tuple constraint over a derived relation is
||| refused by the check, so a derived relation carries none here.
buildRelation : {s : CheckedSchema} -> Decl s DeclRelation -> Outcome (RelationIR s)
buildRelation r = case definition r of
  DerivedBody d =>
    let env = mkEnv s (schemaText (declName r).schema) NoAtoms Missing Missing emptyMap emptyMap Missing (Check.Catalogue.declAt r) in
    andThen (buildRelExpr (under env [AtKey "definition", AtKey "body"]) [] [] (Declared (heading r)) d.body) (\sh =>
      andThen (flatRel sh) (\o => case atHeading (heading r) o of
        Found rel => Done (MkRelationIR r (Intensional rel) [])
        Missing => ice (Mistyping (TwoHeadings (SubjectRelation (declName r))))))
  def =>
    andThen (columnModes r) (\_ =>
      mapOutcome (\pp => MkRelationIR r (Extensional (writeModeOf def) pp) (map snd (tupleConstraints r)))
        (positioningOf r))

||| Which rows of a relation of heading `h` an inclusion's side names: every one, or those its selection picks, the
||| selection typed once as a TupleCheck over one row of `h` (a row-local Boolean term, its proof carried, as a tuple
||| constraint's).
public export
data SideRowsIR : Heading -> Type where
  EveryRowIR : SideRowsIR h
  SelectedIR : TupleCheck h -> SideRowsIR h

||| A set-wise inclusion's two sides as the IR holds them: each relation's heading and the rows of it the side names.
public export
record InclusionSidesIR where
  constructor MkInclusionSidesIR
  childHeading : Heading
  childRows : SideRowsIR childHeading
  parentHeading : Heading
  parentRows : SideRowsIR parentHeading

-- One side's rows: its admitted selection's conjuncts typed by Logical.Typing over one row of `h` at the selection's
-- own node, each refusal at its leaf, the conjunction's RowLocal proof decided once.
buildSideRows : CheckedSchema -> DeclPath -> (h : Heading) -> SideFilter -> Outcome (SideRowsIR h)
buildSideRows _ _ _ EveryRowOf = Done EveryRowIR
buildSideRows cat c h (Filtered sel _) =
  mapOutcome SelectedIR
    (typeRowPredicate (catalogResolver cat) faults h c sel.at (neMap rowTerm sel.conjuncts))
  where
    faults : TermFaults
    faults = MkTermFaults (\a => UnknownAttribute (relation h) a NoNearest) (TupleNotRowLocal c.declName)

-- Every set-wise inclusion's typed sides, by its constraint's path: both sides typed, every refusal of either kept.
buildInclusionSides : CheckedSchema -> List SetWiseInclusion -> Outcome (TotalMap DeclPath InclusionSidesIR)
buildInclusionSides cat incs = mapOutcome mapFromList (gatherAll one incs)
  where
    one : SetWiseInclusion -> Outcome (DeclPath, InclusionSidesIR)
    one i = case (lookupDecl cat DeclRelation i.child.name, lookupDecl cat DeclRelation i.parent.name) of
      (Found ce, Found pe) =>
        mapOutcome (\(cr, pr) => (i.path, MkInclusionSidesIR (heading ce) cr (heading pe) pr))
          (both (buildSideRows cat i.path (heading ce) i.childRows) (buildSideRows cat i.path (heading pe) i.parentRows))
      (Missing, _) => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.child)))
      (Found _, Missing) => ice (Missed (LookupDecl (MkDeclPath DeclRelation i.parent)))

------------------------------------------------------------------------------------------------------------------------
-- The logical set
------------------------------------------------------------------------------------------------------------------------

||| A program with the principals it serves, carried beside it so no pass looks them up: a declared program's are
||| those whose reads or updates name it, a generated program's those of the policies granting it.
public export
record ServedProgram where
  constructor MkServed
  servedProgram : LogicalProgram
  servedBy : List DeclPath

||| Every relation, program and policy of an installation, in logical IR, with the checked bindings (principals,
||| endpoints) the later passes read.
export
record LogicalSet where
  constructor MkLogicalSet
  ||| The checked installation it was built from: the catalogue, policies and programs its bindings are indexed by.
  setSchema : CheckedSchema
  setPolicyCheck : CheckedPolicies setSchema
  setAdmitted : AdmittedPrograms setSchema
  setBindings : CheckedBindings setSchema setPolicyCheck setAdmitted
  setRelations : List (RelationIR setSchema)
  setPrograms : List ServedProgram
  setPolicies : List BuiltPolicy
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path (Check.Schema's setWiseInclusions).
  setInclusionSides : TotalMap DeclPath InclusionSidesIR

||| A set-wise inclusion's typed sides, by its constraint's path. Missing for a path of a set-wise inclusion is the
||| pipeline's own bug: every one Check.Schema admitted is built here.
export
inclusionSides : LogicalSet -> DeclPath -> Lookup InclusionSidesIR
inclusionSides s p = lookupMap p (setInclusionSides s)

export
relationsIR : (ls : LogicalSet) -> List (RelationIR (setSchema ls))
relationsIR = setRelations

||| The derived relations (each with its defining query).
export
derivedRelations : (ls : LogicalSet) -> List (RelationIR (setSchema ls))
derivedRelations s = filter intensional (setRelations s)
  where
    intensional : RelationIR c -> Bool
    intensional r = case relDefinition r of
      Intensional _ => True
      Extensional _ _ => False

export
logicalPrograms : LogicalSet -> List LogicalProgram
logicalPrograms s = map servedProgram (setPrograms s)

||| Every program with the principals it serves.
export
servedPrograms : LogicalSet -> List ServedProgram
servedPrograms = setPrograms

export
writePrograms : LogicalSet -> List WriteIR
writePrograms s = concatMap w (logicalPrograms s)
  where
    w : LogicalProgram -> List WriteIR
    w (WriteLogical x) = [x]
    w _ = []

export
builtPolicies : LogicalSet -> List BuiltPolicy
builtPolicies = setPolicies

||| The checked schema a logical set was built from.
export
schemaOf : LogicalSet -> CheckedSchema
schemaOf = setSchema

||| The admitted programs a logical set was built from (each query's and update program's node as admitted).
export
admittedOf : (ls : LogicalSet) -> AdmittedPrograms (schemaOf ls)
admittedOf = setAdmitted

export
bindingsOf : (ls : LogicalSet) -> CheckedBindings (setSchema ls) (setPolicyCheck ls) (setAdmitted ls)
bindingsOf = setBindings

||| Every program passed through a pass (the optimizer), each one run and every refusal gathered; the principals each
||| serves, relations, policies and bindings kept.
export
traversePrograms : (LogicalProgram -> Outcome LogicalProgram) -> LogicalSet -> Outcome LogicalSet
traversePrograms f s = mapOutcome (\ps => { setPrograms := ps } s) (gatherAll one (setPrograms s))
  where
    one : ServedProgram -> Outcome ServedProgram
    one sp = mapOutcome (\p => { servedProgram := p } sp) (f sp.servedProgram)

||| Programs added with the principals each serves (Logical.Crud's generated programs enter here, then take the one
||| pipeline).
export
addPrograms : List ServedProgram -> LogicalSet -> LogicalSet
addPrograms ps s = { setPrograms := setPrograms s ++ ps } s

-- Each declared program's principals, by the program's path: those whose reads or updates name it. A principal's
-- read of a relation names no program (Logical.Crud's programs carry their granting policies' principals).
servingOf : (s : CheckedSchema) -> TotalMap DeclPath (List DeclPath)
servingOf s = foldl add emptyMap (concatMap one (declarations s DeclPrincipal))
  where
    queryOf : ReadTarget s -> List DeclPath
    queryOf (ReadsQuery q) = [declPath q]
    queryOf (ReadsRelation _) = []
    one : Decl s DeclPrincipal -> List (DeclPath, DeclPath)
    one d = map (\q => (q, declPath d)) (concatMap queryOf (principalReads d))
            ++ map (\u => (declPath u, declPath d)) (principalUpdates d)
    add : TotalMap DeclPath (List DeclPath) -> (DeclPath, DeclPath) -> TotalMap DeclPath (List DeclPath)
    add m (k, v) = insertWithMap (++) k [v] m

||| The logical IR of a checked installation, read from its catalogue, checked policies and admitted programs alone.
export
buildLogical : (s : CheckedSchema) -> (pol : CheckedPolicies s) -> (progs : AdmittedPrograms s) -> CheckedBindings s pol progs
            -> Outcome LogicalSet
buildLogical s pol progs cb =
  let order = inclusionOrderOf s
      serving = servingOf s in
  andThen (gatherAll buildRelation (declarations s DeclRelation)) (\rels =>
    andThen (gatherAll (query serving) (admittedQueries progs)) (\qs =>
      andThen (gatherAll (write serving order) (admittedWrites progs)) (\ws =>
        andThen (gatherAll buildPolicy (policies pol)) (\ps =>
          mapOutcome (\sides => MkLogicalSet s pol progs cb rels (qs ++ ws) ps sides)
            (buildInclusionSides s (setWiseOf s))))))
  where
    served : TotalMap DeclPath (List DeclPath) -> DeclPath -> LogicalProgram -> ServedProgram
    served serving p prog = MkServed prog (lookupMapOr [] p serving)
    query : TotalMap DeclPath (List DeclPath) -> AdmittedQuery s -> Outcome ServedProgram
    query serving q =
      mapOutcome (served serving (declPath q.decl) . ReadLogical)
        (buildQuery s (declPath q.decl) (Check.Catalogue.declAt q.decl) q.desc)
    write : TotalMap DeclPath (List DeclPath) -> InclusionOrder -> AdmittedWrite s -> Outcome ServedProgram
    write serving order w =
      mapOutcome (served serving (declPath w.decl) . WriteLogical)
        (buildWrite s order (declPath w.decl) (Check.Catalogue.declAt w.decl) w.desc)

------------------------------------------------------------------------------------------------------------------------
-- The installation's spelling of catalogue names
------------------------------------------------------------------------------------------------------------------------

||| A proof that a catalogue declares no sum type, minted only by `sumFree`.
export
data SumFreeProof : CheckedSchema -> Type where
  MkSumFreeProof : SumFreeProof c

public export
data SumFreeCheck : CheckedSchema -> Type where
  SumFree : (0 free : SumFreeProof c) -> SumFreeCheck c
  HoldsSums : SumFreeCheck c

||| Whether a catalogue declares a sum type.
export
sumFree : (cat : CheckedSchema) -> SumFreeCheck cat
sumFree cat = if isNil (declarations cat DeclSum) then SumFree MkSumFreeProof else HoldsSums

||| The sum spelling an installation renders with: none, for a catalogue proved free of sum types, or C-DDL's.
public export
data Sums : CheckedSchema -> Type where
  NoSums : (0 free : SumFreeProof c) -> Sums c
  SumsSpelled : SumSpelling -> Sums c

-- An author's name as a UserName (the checker refused every other spelling).
authorName : String -> Outcome UserName
authorName s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- A map from every author name of the catalogue to its spelling, built (and every name validated) once.
nameMap : (UserName -> Obj) -> List String -> Outcome (TotalMap String SqlIdent)
nameMap obj ns = mapOutcome mapFromList (outcomeList (\n => mapOutcome (\u => (n, spell (obj u))) (authorName n)) ns)

-- The spelling of a name the catalogue lacks: unreachable for catalogue-derived terms (every name a term holds came
-- from the catalogue). If it were reached, PostgreSQL refuses the statement: `x_4294967295` is a PL/pgSQL variable
-- name no statement declares and no column has (author names hold no `_`), never another column read instead.
missingName : String -> SqlIdent
missingName _ = spell (Variable 4294967295)

||| The installation's one spelling of catalogue names, shared by every statement lowering and the DDL plan so the SQL
||| and the DDL cannot disagree on a name: tables in their author's schema, attributes, declared functions (arguments
||| in their declared order), statement aliases `g_<n>` (a name class no author's name can be: author names hold no
||| `_`), and the sum spelling. A statement's half (its rows, parameters, claims, stamp) is its lowering's.
export
baseRender : (cat : CheckedSchema) -> SqlNames -> Sums cat -> Outcome CatalogRender
baseRender cat names sums =
  let rels = declarations cat DeclRelation
      relNames = map (\r => (declName r).name) rels
      fns = declarations cat DeclFunction
      layers = nub (map (\r => schemaText (declName r).schema) rels ++ map (\f => schemaText (declName f).schema) fns)
      attrNames = nub (concatMap (\r => map attributeName (attributes (heading r))) rels) in
  andThen (nameMap UserRelation relNames) (\tables =>
    andThen (nameMap UserSchema layers) (\schemas =>
      andThen (nameMap UserColumn attrNames) (\attrs =>
        andThen (nameMap UserFunction (map (\f => (declName f).name) fns)) (\fnIdents =>
          Done (MkCatalogRender names (table schemas tables) (\a => lookupMapOr (missingName a) a attrs)
            (call schemas fnIdents) (sumRender sums) (\n => spell (Alias (cast n))))))))
  where
    sumRender : Sums c -> SumRender
    sumRender (NoSums _) = NoSumRender
    sumRender (SumsSpelled sp) = SumRendered sp
    ident : TotalMap String SqlIdent -> String -> SqlIdent
    ident m n = lookupMapOr (missingName n) n m
    table : TotalMap String SqlIdent -> TotalMap String SqlIdent -> QualName -> QualIdent
    table schemas tables (MkQualName (MkSchemaName l) n) = MkQualIdent (ident schemas l) (ident tables n)
    argNamed : List (String, SqlExpr NotNull) -> String -> List (SqlExpr NotNull)
    argNamed named a = map Builtin.snd (filter (\p => Builtin.fst p == a) named)
    argOrder : String -> List String
    argOrder f = case (typeResolver cat).functionOf f of
      Found sig => map fst sig.args
      Missing => []
    call : TotalMap String SqlIdent -> TotalMap String SqlIdent -> String -> ScalarTy -> List (String, SqlExpr NotNull)
        -> SqlExpr NotNull
    call schemas fnIdents f _ named =
      let layer = case catFunction cat f of
                    Found (l, _) => l
                    Missing => ""
          ordered = concatMap (argNamed named) (argOrder f) in
      EFnCall (Installed (MkQualIdent (ident schemas layer) (ident fnIdents f))) ordered

------------------------------------------------------------------------------------------------------------------------
-- A program's digest
------------------------------------------------------------------------------------------------------------------------

-- Every part of a program's canonical key is a self-delimiting token (its length first) or a fixed tag, so the key
-- is a prefix code: two programs have one key exactly when they are one IR.
tk : String -> String
tk s = show (length s) ++ ":" ++ s

nk : Nat -> String
nk n = show n ++ ";"

headingKey : Heading -> String
headingKey h = fastConcat (tk (qualNameKey (relation h)) :: nk (length (attributes h))
  :: concatMap (\a => [tk (attributeName a), tk (spellingText (spellTy (attributeTy a)))]) (attributes h))

atomKey : Atom renv cenv h -> List String
atomKey (AtomRel (MkRelRef q hd _)) = ["R", tk (qualNameKey q), tk (headingKey hd)]
atomKey (AtomLet hd ix) = ["L", nk (letPos ix), tk (headingKey hd)]
atomKey (AtomRows p hd) = ["W", tk p, tk (headingKey hd)]
atomKey (AtomValues hd rows) = "V" :: tk (headingKey hd) :: nk (length rows) :: map (tk . rowSpelling . litRowLiterals) rows
atomKey (AtomCall fn hd args) = ["C", tk fn, tk (headingKey hd), tk (namedSpelling args)]

atomsKey : Atoms renv cenv out -> List String
atomsKey AtomsNil = ["."]
atomsKey (AtomsSnoc rest a) = "," :: atomKey a ++ atomsKey rest

anyKey : AnyExpr ctx -> String
anyKey (MkAnyExpr t e) = tk (spellingText (spellTy t)) ++ tk (exprSpelling e)

aggTag : AggFn -> String
aggTag AggCount = "c"
aggTag AggSum = "s"
aggTag AggMean = "m"
aggTag AggMin = "<"
aggTag AggMax = ">"

groupingKey : Grouping ctx fs -> List String
groupingKey GroupNil = ["."]
groupingKey (GroupKey e rest) = "k" :: tk (exprSpelling e) :: groupingKey rest
groupingKey (GroupAgg fn a rest) = "a" :: aggTag fn :: anyKey a :: groupingKey rest

dirTag : Logical.Rel.Direction -> String
dirTag Asc = "+"
dirTag Desc = "-"

orderKey : OrderBy ctx -> List String
orderKey (MkOrderBy k ks) = nk (S (length ks)) :: concatMap (\(MkOrderKey a d) => [anyKey a, dirTag d]) (k :: ks)

limitKey : Limit cenv -> List String
limitKey Unlimited = ["u"]
limitKey (LimitTo e) = ["t", tk (exprSpelling e)]

mutual
  relKey : Rel renv cenv h -> List String
  relKey (Join hd atoms sel p sb _) =
    "J" :: tk (headingKey hd) :: atomsKey atoms ++ nk (length sel) :: map (tk . exprSpelling) sel
    ++ [tk (projSpelling p), case sb of { SetHead => "s"; BagHead => "b" }]
  relKey (GroupBy hd input g _) = "G" :: tk (headingKey hd) :: relKey input ++ groupingKey g
  relKey (OrderLimit md input o lim _) =
    "O" :: (case md of { ExactOrder => "e"; NearestFirst => "n" }) :: relKey input ++ orderKey o ++ limitKey lim
  relKey (FacetUnion a b rest _) = "U" :: nk (length rest) :: relKey a ++ relKey b ++ relsKey rest
  relKey (Fix base arm _) = "F" :: relKey base ++ relKey arm
  relKey (Let bound body _) = "T" :: relKey bound ++ relKey body
  relKey (DJoin _ left right out _) = "D" :: doutKey out ++ relKey left ++ relKey right

  relsKey : List (Rel renv cenv h) -> List String
  relsKey [] = []
  relsKey (r :: rs) = relKey r ++ relsKey rs

  doutKey : DOut k cenv l r h -> List String
  doutKey SemiOut = ["s"]
  doutKey AntiOut = ["a"]
  doutKey (InnerOut hd p) = ["i", tk (headingKey hd), tk (projSpelling p)]

resultOrderKey : ResultOrder -> List String
resultOrderKey ByResultKey = ["k"]
resultOrderKey (ByColumns cs) = "c" :: nk (length cs) :: concatMap (\(p, d) => [nk p, dirTag d]) cs

mutual
  planKey : NestedPlan renv cenv t -> List String
  planKey (MkNestedPlan root o kids) = "P" :: relKey root ++ resultOrderKey o ++ kidsKey kids

  kidsKey : Children renv ctx cs -> List String
  kidsKey NoChildren = ["."]
  kidsKey (Child n c p ks) = "," :: tk n :: (case c of { One => "1"; Many => "*" }) :: planKey p ++ kidsKey ks

paramKey : ParamSpec -> List String
paramKey (ScalarParam n t) = ["s", tk n, tk (spellingText (spellTy t))]
paramKey (RowsParam n h) = ["r", tk n, tk (headingKey h)]

pageKey : PageSpec -> List String
pageKey Unpaged = ["u"]
pageKey (Paged f) = ["p", tk (pageFormText f)]

-- A stamp's source as key tokens: its clock (a lock group's, or a relation's own child clock) and its clock key.
stampFillKey : StampFill -> List String
stampFillKey (MkStampFill (GroupClockName g) k) = ["g", tk g.schema.schemaText, tk g.name] ++ map tk (neToList k)
stampFillKey (MkStampFill (ChildClockName r c) k) = ["c", tk r.schema.schemaText, tk r.name, tk c] ++ map tk (neToList k)

assignmentKey : Assignment ctx fs -> List String
assignmentKey AssignNil = ["."]
assignmentKey (AssignFrom e rest) = "f" :: tk (exprSpelling e) :: assignmentKey rest
assignmentKey (AssignFilled rest) = "d" :: assignmentKey rest
assignmentKey (AssignStamped fill rest) = "s" :: (stampFillKey fill ++ assignmentKey rest)
assignmentKey (AssignChecked e rest) = "c" :: tk (exprSpelling e) :: assignmentKey rest
assignmentKey (AssignNow _ rest) = "n" :: assignmentKey rest
assignmentKey (AssignKept rest) = "k" :: assignmentKey rest

opKey : Logical.Write.ChangeOp -> String
opKey (InsertOp RefuseConflict) = "i"
opKey (InsertOp FirstWriterWins) = "f"
opKey PutOp = "p"
opKey UpdateOp = "u"
opKey DeleteOp = "d"

changeKey : Change -> List String
changeKey (MkChange op th tref ih input gs asg) =
  opKey op :: tk (qualNameKey (relRefName tref)) :: tk (headingKey th) :: tk (headingKey ih) :: relKey input
  ++ nk (length gs) :: concatMap (\(MkRowPred c ph b) => tk (headingKey c) :: tk (headingKey ph) :: relKey b) gs
  ++ assignmentKey asg

pathKey : DeclPath -> String
pathKey (MkDeclPath k q) = nk (cast (declKindIndex k)) ++ tk (qualNameKey q)

readKey : String -> ReadIR -> List String
readKey tag (MkReadIR p _ card ps _ plan pg) =
  tag :: pathKey p :: (case card of { One => "1"; Many => "*" }) :: nk (length ps) :: concatMap paramKey ps
  ++ planKey plan ++ pageKey pg

||| A program's canonical key: its path and its whole IR, a prefix code (equal keys, equal programs).
export
programKey : LogicalProgram -> String
programKey (ReadLogical r) = fastConcat (readKey "r" r)
programKey (WriteLogical (MkWriteIR p _ md ps strata rbs)) = fastConcat
  ("u" :: pathKey p :: (case md of { CallMode => "c"; LoadMode => "l" }) :: nk (length ps) :: concatMap paramKey ps
   ++ nk (length strata) :: concatMap (\st => nk (length (stratumChanges st)) :: concatMap changeKey (stratumChanges st)) strata
   ++ nk (length rbs) :: concatMap (\(MkReadBack n _ plan) => tk n :: planKey plan) rbs)

||| A program's digest: the domain-separated SHA-256 of its canonical key. The access proofs and the lowered
||| program are indexed by it (taken after optimization, so it names the IR that runs).
export
programDigest : LogicalProgram -> Digest
programDigest p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey p))
