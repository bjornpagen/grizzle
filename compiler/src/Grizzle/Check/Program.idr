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
import Data.List.Elem
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Json
import Grizzle.Desc.Wire.Knot
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Schema.KeySize
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Schema.Stamp
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Reads
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.KeyedGroups
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Scan
import Grizzle.Logical.Typing
import Grizzle.Logical.Tuple
import Grizzle.Logical.Computed
import Grizzle.Check.Claims
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Derived
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide

%default total

------------------------------------------------------------------------------------------------------------------------
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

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

-- The positions of the names that repeat an earlier one.
repeatedNames : List Name -> List Nat
repeatedNames xs = map fst (filter (\(j, x) => elem x (take j xs)) (indexed xs))

||| A heading of attributes in any order (sorted by name; a name twice is an internal error: the checker refused it).
export
headingNamed : RuleSubject -> List (Attribute r) -> Outcome (Heading r)
headingNamed q as = case mkHeading as of
  HeadingOk h _ => Done h
  AttributeTwice _ => ice (TwoWhereOne TwiceAttribute (SubjectRule q))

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
writeFillOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> (c : Column s r) -> {0 t : ScalarTy (rosterOf (envOf s))} -> ColumnRole s r t
           -> Outcome WriteFill
writeFillOf _ _ _ ByCaller = Done GivenByCaller
writeFillOf _ _ _ AtTransactionTime = Done FilledNow
writeFillOf _ _ _ (AtTransactionMicros _) = Done FilledNow
writeFillOf s r c (ClockStamp _) = mapOutcome FilledStamped (stampFillOf s r c)
writeFillOf _ _ _ (Computed _) = Done FilledComputed
writeFillOf _ _ _ (Position _) = Done FilledByDatabase
writeFillOf _ _ _ Accumulated = Done FilledByDatabase
writeFillOf _ _ _ Maintained = Done FilledByDatabase
writeFillOf _ _ _ ReadFromPublisher = Done FilledByDatabase

||| Whether a put can write this relation, by its columns' roles. A put has two arms, the insert of a new key and the
||| replacement of a stored one, and each column takes the same value whichever arm stores the row:
||| - one its caller gives;
||| - the writing transaction's time, at a timestamp or in microseconds, which both arms fill: the replacement writes it
|||   again (outside the key; inside it, the stored row's is already this transaction's);
||| - a computed column, which PostgreSQL recomputes over the row it stores;
||| - an owner's accumulator, which starts at its identity on the insert and keeps its stored value on the replacement.
||| PostgreSQL judges a tuple constraint and evaluates a computed expression over the proposed insert row, whose
||| accumulators are at their identities, before it finds the stored row whose accumulators the replacement keeps: so
||| a relation holding an accumulator holds neither, until both rows can be judged.
||| Refused: a stamp (an own stamp stands in its key, where each call's is new, so its put could only insert; a carried
||| one's replacement is not built), and a position and a family member's accumulator, which no replacement fills. A
||| maintained column and a publisher's are never asked: their relations are refused before a put's columns are read.
putAdmits : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Bool
putAdmits s r =
  let cols = neToList (columns s r)
      accumulates = any (\col => case columnRole s col of { Accumulated => True; _ => False }) cols
      unconstrained = isNil (tupleConstraints s r) in
  all (\col => admits accumulates unconstrained col (columnRole s col)) cols
  where
    admits : (accumulates : Bool) -> (unconstrained : Bool) -> (c : Column s r) -> {0 t : ScalarTy (rosterOf (envOf s))} -> ColumnRole s r t -> Bool
    admits _ _ _ ByCaller = True
    admits _ _ _ AtTransactionTime = True
    admits _ _ _ (AtTransactionMicros _) = True
    admits accumulates _ _ (Computed _) = not accumulates
    admits _ _ _ (ClockStamp _) = False
    admits _ _ _ (Position _) = False
    admits _ unconstrained c Accumulated = case accumulatorAt s c of
      Found (OwnerAccumulator _) => unconstrained
      _ => False
    admits _ _ _ Maintained = False
    admits _ _ _ ReadFromPublisher = False

||| Each column's fill, by name, from its role (a stamp's from Check.Schema.Stamp.stampFillOf, refused there as the
||| stamp check refuses it).
export
columnModes : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (TotalMap AttrName WriteFill)
columnModes s r = mapOutcome mapFromList (modes (neToList (columns s r)))
  where
    modes : List (Column s r) -> Outcome (List (AttrName, WriteFill))
    modes [] = Done []
    modes (c :: cs) = andThen (writeFillOf s r c (columnRole s c)) (\m => mapOutcome ((Authored (columnName s c), m) ::) (modes cs))

||| A relation's reference, from its declaration: its name, heading, keys and the digests it declares.
export
relRef : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> RelRef {r = rosterOf (envOf s)} (heading (envOf s) r)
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

||| What a program's rules and a derived relation's definition read through: the named queries they read as atoms, each by
||| its name, and how many more a rule may read through: the schema's count of queries less those the walk has read
||| through, so a query read again (a cycle through the queries it reads) runs it out, and the walk ends; and the derived
||| relations stored.
public export
record ProgramQueries where
  constructor MkProgramQueries
  queryNamed : Name -> Lookup CalledQuery
  remaining : Nat
  ||| The installation's storage plan (Analysis.Storage, decided once before any program): a derived relation it stores
  ||| is a table, read as one; any other is read through its definition.
  storage : StoragePlan
  ||| Whether a program's rule unfolds non-stored derived relations of rules inline (`True` for executable IR; `False`
  ||| when building a read's pre-unfold cardinality view so Analysis.Cardinality sees derived relations as atoms).
  unfoldDerived : Bool

||| Where a rule stands, which decides the atoms it reads and the terms it writes: a program's rule (the slice: relation,
||| relation-parameter and named-query atoms, SliceTerm terms), a derived relation's rule (every term; a function's rows;
||| its own rows inside a recursive arm; named-query atoms, unfolded as a program's rule unfolds them), or a row
||| predicate's correlated source (a policy's rows, a guard's: every term).
public export
data RuleSite = ProgramRule ProgramQueries | DerivedRule Recursion ProgramQueries | RowRule

mutual
  ||| The rows a reader binds a callee's relation parameter to, by name: its own relation parameter, or a let it binds.
  public export
  data RowsRef = RefParam Name | RefLet LetRef

  ||| A let a rule reads: an update program's own, by its name; the let binding a value a rule states, by the value
  ||| (its description's encoding) and the binding of the scope it is stated in (rowsKeyOf); or a hoisted DAG-shared
  ||| closed bound query, by its query name, its resolved scalar arguments' encodings and its resolved relation arguments
  ||| (so every call site sharing one closed binding scans one shared CTE instead of unfolding exponentially).
  public export
  data LetRef
    = AuthoredLet Name
    | StatedLet Json (List (Name, RowsRef))
    | QueryLet Name (List (Name, Json)) (List (Name, RowsRef))

mutual
  rowsRefAlike : RowsRef -> RowsRef -> Bool
  rowsRefAlike (RefParam a) (RefParam b) = a == b
  rowsRefAlike (RefLet a) (RefLet b) = letRefAlike a b
  rowsRefAlike _ _ = False

  scalarArgsAlike : List (Name, Json) -> List (Name, Json) -> Bool
  scalarArgsAlike [] [] = True
  scalarArgsAlike ((p, x) :: xs) ((q, y) :: ys) = p == q && x == y && scalarArgsAlike xs ys
  scalarArgsAlike _ _ = False

  letRefAlike : LetRef -> LetRef -> Bool
  letRefAlike (AuthoredLet a) (AuthoredLet b) = a == b
  letRefAlike (StatedLet v k) (StatedLet w l) = v == w && bindingAlike k l
  letRefAlike (QueryLet a sa ra) (QueryLet b sb rb) = a == b && scalarArgsAlike sa sb && bindingAlike ra rb
  letRefAlike _ _ = False

  bindingAlike : List (Name, RowsRef) -> List (Name, RowsRef) -> Bool
  bindingAlike [] [] = True
  bindingAlike ((p, x) :: xs) ((q, y) :: ys) = p == q && rowsRefAlike x y && bindingAlike xs ys
  bindingAlike _ _ = False

Eq RowsRef where
  (==) = rowsRefAlike

Eq LetRef where
  (==) = letRefAlike

||| A scope's binding: each relation parameter and the outermost reader's rows it is bound to, in the parameters' order
||| (a reader's own scope binds none).
rowsKeyOf : List (Name, RowsRef) -> List (Name, RowsRef)
rowsKeyOf = sortBy (\(a, _), (b, _) => compare a b)

||| What a rule's term leaves read (Logical.Typing's TermEnv: the catalogue's types, the rule's atoms, rows,
||| parameters and node) and where the rule stands.
export
record Env (s : CheckedSchema) where
  constructor MkEnv
  term : TermEnv (rosterOf (envOf s))
  ||| The check's name table: every declaration an author's name in a rule names is resolved through it, at its node.
  envNames : NameTable (envOf s)
  envSite : RuleSite
  ||| The rows a program's rule binds a bound query's relation parameter to, each a let around the rules that read it:
  ||| the let it is, its position in the relation environment and its heading.
  envLets : List (LetRef, Nat, Heading (rosterOf (envOf s)))
  ||| Each of this scope's relation parameters as the outermost reader's rows it is bound to (none in a reader's own scope,
  ||| whose relation parameters are its own): a value a callee states reads the rows its read binds, so its let is the
  ||| value's at this binding (valueLet, envRowsKey), never another read's.
  envRowsAbs : List (Name, RowsRef)
  ||| Each of this callee's scalar parameters mapped to the outermost reader's closed `ExprDesc` (`Nothing` at outermost
  ||| scope where `ExprParam n` is itself; `Just sub` inside a callee where an unclosed/atom-reading argument maps to
  ||| `Missing`, preventing any shadowed parameter from matching an outer `QueryLet`).
  envScalarAbs : Maybe (List (Name, Lookup ExprDesc))
  ||| The stored relations whose added tuples (`added R`) a program's rule here may read: those a change the rule follows
  ||| inserts into (a read-back follows every change of its program; a change, none of its own stratum's).
  envAdded : List (Decl (envOf s) KRelation)

||| This scope's binding (rowsKeyOf over envRowsAbs), the key of each value its rules state.
envRowsKey : {s : CheckedSchema} -> (Env s) -> List (Name, RowsRef)
envRowsKey e = rowsKeyOf e.envRowsAbs

envLayer : {s : CheckedSchema} -> (Env s) -> SchemaName
envLayer e = MkSchemaName e.term.layer

envRow : {s : CheckedSchema} -> (Env s) -> Lookup Nat
envRow e = e.term.row

envParams : {s : CheckedSchema} -> (Env s) -> TotalMap Name (ScalarTy (rosterOf (envOf s)))
envParams e = e.term.params

envRowsParams : {s : CheckedSchema} -> (Env s) -> TotalMap Name (Heading (rosterOf (envOf s)))
envRowsParams e = e.term.rowsParams

mkEnv : (s : CheckedSchema) -> NameTable (envOf s) -> RuleSite -> SchemaName -> TotalMap Name (ScalarTy (rosterOf (envOf s))) -> TotalMap Name (Heading (rosterOf (envOf s))) -> JsonPath -> Env s
mkEnv s nt site layer ps rps at =
  MkEnv (MkTermEnv (InProgram ReadsNoClaim) (typeResolver s) (schemaText layer) NoAtoms Missing Missing Missing ps rps at [] [])
        nt site [] [] Nothing []

||| The environment of a declaration's rules outside any program (a derived relation's body, a policy's rows): its
||| layer's, reading no parameter, at its node.
export
declEnv : (s : CheckedSchema) -> NameTable (envOf s) -> RuleSite -> (layer : SchemaName) -> JsonPath -> Env s
declEnv s nt site layer at = mkEnv s nt site layer emptyMap emptyMap at

||| The environment reading the claims a policy's admission resolved.
export
withClaims : {s : CheckedSchema} -> (TermClaims (rosterOf (envOf s))) -> (Env s) -> (Env s)
withClaims cs e = { term.context := InProgram cs } e

||| The environment under k more rows pushed onto the row context.
shiftRows : {s : CheckedSchema} -> Nat -> (Env s) -> (Env s)
shiftRows k e = { term := Typing.shiftRows k e.term } e

||| The environment under one more let binding: a recursive arm's own rows, and every let a rule binds, one position
||| further.
shiftLet : {s : CheckedSchema} -> (Env s) -> (Env s)
shiftLet e = { envSite := shifted e.envSite, envLets := map (\(n, p, h) => (n, S p, h)) e.envLets } e
  where
    shifted : RuleSite -> RuleSite
    shifted (DerivedRule (RecursiveArm p) qs) = DerivedRule (RecursiveArm (S p)) qs
    shifted site = site

||| A reference read in a scope (its relation parameters bound as `abs` says) as the outermost reader's: a relation
||| parameter of the scope is the rows its read binds it to; a let is one name everywhere.
absoluteRef : List (Name, RowsRef) -> RowsRef -> RowsRef
absoluteRef abs (RefParam n) = case lookupAssoc n abs of
  Found r => r
  Missing => RefParam n
absoluteRef _ r = r

||| The let binding value `v` stated in a scope of binding `key` (rowsKeyOf): the value itself and the binding it is
||| read under, so two reads of one callee binding its relation parameters to other rows never share a let.
valueLet : (key : List (Name, RowsRef)) -> RelationExprDesc -> LetRef
valueLet key v = StatedLet (encodeRelation v) key

-- Resolve a closed scalar `ExprDesc` into the outermost scope by substituting `sub` for `ExprParam` leaves; returns
-- `Missing` if the expression reads any atom (`ExprAttribute`), outer row (`ExprOuter`), row/input/output/element
-- leaf, subquery test, or unmapped shadowed parameter.
mutual
  substScalarDesc : Maybe (List (Name, Lookup ExprDesc)) -> ExprDesc -> Lookup ExprDesc
  substScalarDesc _ (ExprAttribute _ _) = Missing
  substScalarDesc _ (ExprOuter _) = Missing
  substScalarDesc Nothing e@(ExprParam _) = Found e
  substScalarDesc (Just sub) (ExprParam n) = case lookupAssoc n sub of
    Found (Found e) => Found e
    _ => Missing
  substScalarDesc _ e@(ExprClaim _ _) = Found e
  substScalarDesc _ ExprValue = Missing
  substScalarDesc _ (ExprField _) = Missing
  substScalarDesc _ (ExprRow _) = Missing
  substScalarDesc _ (ExprInput _) = Missing
  substScalarDesc _ (ExprOutput _) = Missing
  substScalarDesc _ ExprElement = Missing
  substScalarDesc _ (ExprElementAttribute _) = Missing
  substScalarDesc _ ExprTransactionTime = Found ExprTransactionTime
  substScalarDesc _ e@(ExprLiteral _) = Found e
  substScalarDesc sub (ExprCompute fn args) = mapLookup (ExprCompute fn) (substScalarList sub args)
  substScalarDesc sub (ExprCompare op l r) = case (substScalarDesc sub l, substScalarDesc sub r) of
    (Found l', Found r') => Found (ExprCompare op l' r')
    _ => Missing
  substScalarDesc sub (ExprAnd (MkNonEmpty x xs)) = case (substScalarDesc sub x, substScalarList sub xs) of
    (Found x', Found xs') => Found (ExprAnd (MkNonEmpty x' xs'))
    _ => Missing
  substScalarDesc sub (ExprOr (MkNonEmpty x xs)) = case (substScalarDesc sub x, substScalarList sub xs) of
    (Found x', Found xs') => Found (ExprOr (MkNonEmpty x' xs'))
    _ => Missing
  substScalarDesc sub (ExprNot x) = mapLookup ExprNot (substScalarDesc sub x)
  substScalarDesc sub (ExprCond c t f) = case (substScalarDesc sub c, substScalarDesc sub t, substScalarDesc sub f) of
    (Found c', Found t', Found f') => Found (ExprCond c' t' f')
    _ => Missing
  substScalarDesc sub (ExprBetween x lo hi) = case (substScalarDesc sub x, substScalarDesc sub lo, substScalarDesc sub hi) of
    (Found x', Found lo', Found hi') => Found (ExprBetween x' lo' hi')
    _ => Missing
  substScalarDesc sub (ExprIn x vs) = mapLookup (\x' => ExprIn x' vs) (substScalarDesc sub x)
  substScalarDesc sub (ExprCast ty x) = mapLookup (ExprCast ty) (substScalarDesc sub x)
  substScalarDesc _ (ExprSemijoin _ _) = Missing
  substScalarDesc _ (ExprAntijoin _ _) = Missing
  substScalarDesc sub (ExprCall fn args) = mapLookup (ExprCall fn) (substScalarArgs sub args)
  substScalarDesc sub (ExprConstantAt rel attr (MkNonEmpty x xs)) = case (substScalarDesc sub x, substScalarList sub xs) of
    (Found x', Found xs') => Found (ExprConstantAt rel attr (MkNonEmpty x' xs'))
    _ => Missing
  substScalarDesc sub (ExprConstantHas rel (MkNonEmpty x xs)) = case (substScalarDesc sub x, substScalarList sub xs) of
    (Found x', Found xs') => Found (ExprConstantHas rel (MkNonEmpty x' xs'))
    _ => Missing
  substScalarDesc sub (ExprSumTag x) = mapLookup ExprSumTag (substScalarDesc sub x)
  substScalarDesc sub (ExprSumAttribute x tg attr) = mapLookup (\x' => ExprSumAttribute x' tg attr) (substScalarDesc sub x)
  substScalarDesc sub (ExprSumMake sm tg args) = mapLookup (ExprSumMake sm tg) (substScalarArgs sub args)
  substScalarDesc sub (ExprCases subj (MkNonEmpty a as)) = case (substScalarDesc sub subj, substCaseArm sub a, substCaseArms sub as) of
    (Found s', Found a', Found as') => Found (ExprCases s' (MkNonEmpty a' as'))
    _ => Missing

  substScalarList : Maybe (List (Name, Lookup ExprDesc)) -> List ExprDesc -> Lookup (List ExprDesc)
  substScalarList _ [] = Found []
  substScalarList sub (x :: xs) = case (substScalarDesc sub x, substScalarList sub xs) of
    (Found x', Found xs') => Found (x' :: xs')
    _ => Missing

  substScalarArgs : Maybe (List (Name, Lookup ExprDesc)) -> List ArgumentDesc -> Lookup (List ArgumentDesc)
  substScalarArgs _ [] = Found []
  substScalarArgs sub (MkArgument n v :: rest) = case (substScalarDesc sub v, substScalarArgs sub rest) of
    (Found v', Found rest') => Found (MkArgument n v' :: rest')
    _ => Missing

  substCaseArm : Maybe (List (Name, Lookup ExprDesc)) -> CaseArmDesc -> Lookup CaseArmDesc
  substCaseArm sub (MkCaseArm tg v) = mapLookup (MkCaseArm tg) (substScalarDesc sub v)

  substCaseArms : Maybe (List (Name, Lookup ExprDesc)) -> List CaseArmDesc -> Lookup (List CaseArmDesc)
  substCaseArms _ [] = Found []
  substCaseArms sub (a :: as) = case (substCaseArm sub a, substCaseArms sub as) of
    (Found a', Found as') => Found (a' :: as')
    _ => Missing

||| Resolve a bound query's scalar arguments into the outermost scope, sorted by parameter name; `Missing` if any
||| argument reads an atom, outer row, or unclosed parameter.
resolveScalarsOf : Maybe (List (Name, Lookup ExprDesc)) -> List ArgumentDesc -> Lookup (List (Name, ExprDesc))
resolveScalarsOf sub args =
  mapLookup (sortBy (\(a, _), (b, _) => compare a b)) (go args)
  where
    go : List ArgumentDesc -> Lookup (List (Name, ExprDesc))
    go [] = Found []
    go (MkArgument n v :: rest) = case (substScalarDesc sub v, go rest) of
      (Found v', Found rest') => Found ((n, v') :: rest')
      _ => Missing

||| Authored attribute names of a heading in heading order.
headingAttrNames : Heading r -> List IdentName
headingAttrNames h = concatMap (\g => case attributeName g of
                                        Authored u => [u]
                                        Positional _ _ => []) (attributes h)

||| Resolve a bound query's relation arguments into the outermost scope (`RowsRef`), returning `Missing` if any
||| argument is an unrecognized source form or projects a different attribute set than its local source's heading.
resolveRowsOf : {s : CheckedSchema} -> (Name -> Lookup (Heading (rosterOf (envOf s)))) -> Env s
             -> List (Name, RowsRef) -> List (Name, RowsRef) -> List RowsArgumentDesc -> Lookup (List (Name, RowsRef))
resolveRowsOf localRows env abs key rs = mapLookup rowsKeyOf (go rs)
  where
    sameHeading : Lookup (Heading (rosterOf (envOf s))) -> List Name -> Bool
    sameHeading (Found h) names = sort (map (.text) names) == map identNameText (headingAttrNames h)
    sameHeading Missing _ = False
    go : List RowsArgumentDesc -> Lookup (List (Name, RowsRef))
    go [] = Found []
    go (MkRowsArgument n v :: rest) = case (one v, go rest) of
      (Found ref, Found rest') => Found ((n, ref) :: rest')
      _ => Missing
      where
        one : RelationExprDesc -> Lookup RowsRef
        one v' = case rowsOwn v' of
          Found (SourceRelationParam p, names) =>
            if sameHeading (localRows p) names then Found (absoluteRef abs (RefParam p)) else Missing
          Found (SourceLet l, names) =>
            let ref = AuthoredLet l in
            if sameHeading (mapLookup snd (lookupAssoc ref env.envLets)) names then Found (RefLet ref) else Missing
          Found _ => Missing
          Missing =>
            let ref = valueLet key v' in
            if sameHeading (mapLookup snd (lookupAssoc ref env.envLets)) (neToList (valueNames v')) then Found (RefLet ref) else Missing

||| Canonical `QueryLet` key for a closed invocation of `q` at `(scalars, rowsArgs)` in `abs`/`scalarAbs`.
queryLetKeyOf : {s : CheckedSchema} -> (Name -> Lookup (Heading (rosterOf (envOf s)))) -> Env s
             -> List (Name, RowsRef) -> List (Name, RowsRef) -> Maybe (List (Name, Lookup ExprDesc))
             -> Name -> List ArgumentDesc -> List RowsArgumentDesc -> Lookup (LetRef, List (Name, ExprDesc), List (Name, RowsRef))
queryLetKeyOf localRows env abs key scalarAbs q scalars rowsArgs =
  case (resolveScalarsOf scalarAbs scalars, resolveRowsOf localRows env abs key rowsArgs) of
    (Found sc, Found rw) =>
      let scJson = map (\(n, e) => (n, encodeKnot KExpr e)) sc in
      Found (QueryLet q scJson rw, sc, rw)
    _ => Missing

||| Look up a hoisted `QueryLet` in `env.envLets` matching `(q, scalars, rowsArgs)`.
lookupQueryLet : {s : CheckedSchema} -> Env s -> Name -> List ArgumentDesc -> List RowsArgumentDesc
              -> Lookup (Nat, Heading (rosterOf (envOf s)))
lookupQueryLet env q scalars rowsArgs =
  case queryLetKeyOf (\p => lookupMap p (envRowsParams env)) env env.envRowsAbs (envRowsKey env) env.envScalarAbs q scalars rowsArgs of
    Found (ref, _, _) => lookupAssoc ref env.envLets
    Missing => Missing

||| What a rule reads through, where it reads named queries: a program's rule's and a definition's; a row predicate
||| reads none (atomOf refuses one there).
siteQueries : RuleSite -> Lookup ProgramQueries
siteQueries (ProgramRule qs) = Found qs
siteQueries (DerivedRule _ qs) = Found qs
siteQueries RowRule = Missing

||| A recursive arm's site, reading what its definition reads: its own rows at position 0 (a row predicate's recursion
||| reads no named query).
recursiveArm : RuleSite -> RuleSite
recursiveArm (ProgramRule qs) = DerivedRule (RecursiveArm 0) qs
recursiveArm (DerivedRule _ qs) = DerivedRule (RecursiveArm 0) qs
recursiveArm RowRule = DerivedRule (RecursiveArm 0) (MkProgramQueries (const Missing) Z nothingStored True)

||| An author's term refused, at the node the environment points at.
refuse : {s : CheckedSchema} -> (Env s) -> RefusalKind -> Outcome a
refuse env k = Typing.refuse env.term k

||| A construct of the author's this builder does not lower yet: refused at its node (GZ0090), never guessed.
notYet : {s : CheckedSchema} -> (Env s) -> Unimplemented -> Outcome a
notYet env c = Typing.notYet env.term c

||| The environment at a node below its own: its refusals point there.
export
under : {s : CheckedSchema} -> (Env s) -> List JsonSegment -> (Env s)
under env segs = { term := Typing.under env.term segs } env

------------------------------------------------------------------------------------------------------------------------
-- A program's terms: the slice
------------------------------------------------------------------------------------------------------------------------

||| A leaf operand (an attribute, its parent row's attribute in a nested read, a parameter, or a claim of its caller), a literal (typed by the
||| term it meets, or by its own type), or a computed operand: a call of a typed function, a conditional, a cast, the
||| transaction's time, a sum's tag, arm field, made arm or case, or a test standing as a value (its mark), typed by its
||| own term.
data OperandKind = LeafOperand | LiteralOperand | ComputedOperand

||| A program's term, typed in the one walk: an operand, or a predicate (a comparison of two operands, a range of one
||| between two (both its bounds' comparisons), a membership of one in a list of literals of its type, or a
||| conjunction, disjunction or negation of predicates). Its constructors are the slice: nothing else a program writes
||| as a term is typed, so the slice is the type, not a second walk over the term.
data SliceTerm : List (Heading r) -> Type where
  SliceOperand : OperandKind -> Term {r} ctx -> SliceTerm ctx
  SlicePredicate : Expr {r} ctx TyBool -> SliceTerm ctx

mutual
  sliceTerm : (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (SliceTerm {r} ctx)
  sliceTerm env ctx x@(ExprAttribute _ _) = mapOutcome (SliceOperand LeafOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprParam _) = mapOutcome (SliceOperand LeafOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprClaim _ _) = mapOutcome (SliceOperand LeafOperand) (inferRaw env ctx x)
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
          mapOutcome SlicePredicate (compared env (cmpOf op) a b)
        _ => Typing.notYet env ComparisonOfPredicates)
  sliceTerm env ctx (ExprBetween x lo hi) =
    andThen (both (sliceTerm (under env [AtKey "arg"]) ctx x)
                  (both (sliceTerm (under env [AtKey "low"]) ctx lo) (sliceTerm (under env [AtKey "high"]) ctx hi))) (\xlh =>
      case xlh of
        (SliceOperand _ a, SliceOperand _ l, SliceOperand _ h) =>
          mapOutcome (\(ge, le) => SlicePredicate (conjoin [ge, le])) (both (compared (under env [AtKey "low"]) CmpGe a l) (compared (under env [AtKey "high"]) CmpLe a h))
        _ => Typing.notYet env ComparisonOfPredicates)
  sliceTerm env ctx (ExprAnd (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => SlicePredicate (conjoin (x' :: xs'))) (both (conjunct (under at [AtIndex 0]) ctx x) (conjuncts at 1 ctx xs))
  sliceTerm env ctx (ExprOr (MkNonEmpty x xs)) =
    let at = under env [AtKey "args"] in
    mapOutcome (\(x', xs') => SlicePredicate (disjoin (MkNonEmpty x' xs'))) (both (conjunct (under at [AtIndex 0]) ctx x) (conjuncts at 1 ctx xs))
  sliceTerm env ctx (ExprNot x) = andThen (sliceTerm (under env [AtKey "arg"]) ctx x) (\x' => case x' of
    SlicePredicate p => Done (SlicePredicate (ENot p))
    -- an operand of Boolean type (a leaf, a literal or a computed term) is a predicate
    SliceOperand _ t => mapOutcome (SlicePredicate . ENot) (termFor (under env [AtKey "arg"]) TyBool t))
  -- a membership test: its operand (an attribute, a parameter, a claim as the statement binds it, or a computed term)
  -- at its own type, each listed literal at that type (Typing's EIn), a predicate
  sliceTerm env ctx x@(ExprIn _ _) = andThen (inferRaw env ctx x) (\t => mapOutcome SlicePredicate (termFor env TyBool t))
  -- a constant's membership test: whether its tuples hold a key (Typing's constantHolds), a predicate
  sliceTerm env ctx x@(ExprConstantHas _ _) = andThen (inferRaw env ctx x) (\t => mapOutcome SlicePredicate (termFor env TyBool t))
  -- a test standing as a value: the mark its rule's head holds for its node (Typing.markRef, a Boolean operand), or
  -- refused there where the head holds none for it
  sliceTerm env ctx x@(ExprSemijoin _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  sliceTerm env ctx x@(ExprAntijoin _ _) = mapOutcome (SliceOperand ComputedOperand) (inferRaw env ctx x)
  -- Not in the slice, each named so a construct the description gains is decided here, never passed by a wildcard: a
  -- user function's call, a constant's attribute lookup, and the row, value and flow terms no program's rule holds.
  sliceTerm env _ (ExprCall _ _) = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ (ExprConstantAt _ _ _) = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ ExprValue = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ (ExprField _) = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ (ExprRow _) = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ (ExprInput _) = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ (ExprOutput _) = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ ExprElement = Typing.notYet env ExpressionUnchecked
  sliceTerm env _ (ExprElementAttribute _) = Typing.notYet env ExpressionUnchecked

  -- A conjunct of a conjunction or disjunction: a predicate; an operand there is refused at its node.
  conjunct : (TermEnv r) -> (ctx : List (Heading r)) -> ExprDesc -> Outcome (Expr {r} ctx TyBool)
  conjunct env ctx x = andThen (sliceTerm env ctx x) (\t => case t of
    SlicePredicate p => Done p
    -- an operand of Boolean type is a predicate
    SliceOperand _ o => termFor env TyBool o)

  conjuncts : (TermEnv r) -> Nat -> (ctx : List (Heading r)) -> List ExprDesc -> Outcome (List (Expr {r} ctx TyBool))
  conjuncts _ _ _ [] = Done []
  conjuncts env j ctx (x :: xs) =
    mapOutcome (\(x', xs') => x' :: xs') (both (conjunct (under env [AtIndex j]) ctx x) (conjuncts env (S j) ctx xs))


------------------------------------------------------------------------------------------------------------------------
-- Rules: match regions
------------------------------------------------------------------------------------------------------------------------

record SomeAtom {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkSomeAtom
  atomHeading : (Heading r)
  someAtom : Atom {r} renv cenv atomHeading

-- What an atom reads, as a refusal names it: a catalogue relation by its name; a rows parameter, a function, the
-- recursion's own rows and a constant relation by their names in the rule's layer.
atomSubject : SchemaName -> Atom {r} renv cenv h -> RuleSubject
atomSubject _ (AtomRel r) = OfDecl (relRefName r)
atomSubject _ (AtomDerived r) = OfDecl (derivedRefName r)
atomSubject layer (AtomRows (RowsOfParam p) _) = OfLocal layer p
atomSubject layer (AtomRows RowsOfParent _) = OfLocal layer "parent"
-- the tuples a write added to a relation, named as the relation they are tuples of
atomSubject _ (AtomRows (RowsAdded q) _) = OfDecl q
atomSubject layer (AtomCall fn _ _) = OfLocal layer fn
atomSubject layer (AtomLet _ _) = OfLocal layer "self"
atomSubject layer (AtomValues _ _) = OfLocal layer "values"

||| A relation with its heading.
public export
record RelOut {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkRelOut
  outHeading : (Heading r)
  outRel : Rel {r} renv cenv outHeading

||| A rule's relation with its heading, proved a set by its form: every rule is built so (its head projected as a set, or
||| aggregated), and a query a rule binds as a set before its region is one.
public export
record SetOut {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkSetOut
  setHeading : (Heading r)
  setOut : SetRel {r} renv cenv setHeading

asRelOut : SetOut {r} renv cenv -> RelOut renv cenv
asRelOut (MkSetOut h s) = MkRelOut h s.setRel

||| A rule's head: a heading the description declares (a derived relation's), one read off its projection, or one read
||| off its projection whose every head is typed at the attribute of its name of the heading it is written into (an
||| insert's input, typed at the relation it inserts into).
public export
data Target : (0 r : Roster) -> Type where
  Declared : RuleSubject -> (Heading r) -> (Target r)
  Inferred : RuleSubject -> (Target r)
  Into : RuleSubject -> (into : (Heading r)) -> (Target r)

-- The type a target demands of a head of a name: its declared or written-into heading's attribute's, where it has one.
expectedAt : (Target r) -> IdentName -> Lookup (Attribute r)
expectedAt (Declared _ hd) n = findFirst (\f => isAuthored n (attributeName f)) (attributes hd)
expectedAt (Into _ hd) n = findFirst (\f => isAuthored n (attributeName f)) (attributes hd)
expectedAt (Inferred _) _ = Missing

||| The relation a rule's head is the heading of, as a refusal names it.
targetName : (Target r) -> RuleSubject
targetName (Declared q _) = q
targetName (Inferred q) = q
targetName (Into q _) = q

truthHeading : (Heading r)
truthHeading = MkHeading [] Refl

-- A derived relation read through its definition: no table holds its rows.
derivedAtomOf : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> (r : Decl (envOf s) KRelation) -> SomeAtom {r = rosterOf (envOf s)} renv cenv
derivedAtomOf s r = MkSomeAtom (heading (envOf s) r) (AtomDerived (MkDerivedRef (declName (envOf s) r) (heading (envOf s) r) (keyPositions s r)))

-- Whether a relation reads an imported relation: it is one, or a derived relation whose body reads one (through the
-- derived relations it reads, each visit spending fuel, so a recursive definition ends).
importRead : {s : CheckedSchema} -> Env s -> Nat -> Decl (envOf s) KRelation -> Bool
importRead _ Z _ = False
importRead env (S f) r = case definition s r of
  ImportedFrom _ => True
  DerivedBody dr => any (\n => case mkName n of
                                 IsName nm => case lookupName (envNames env) KRelation nm of
                                   Found x => importRead env f x
                                   Missing => False
                                 EmptyName => False) (derivedReads dr.body)
  _ => False

-- Whether a rule site is a row predicate's.
isRowRule : RuleSite -> Bool
isRowRule RowRule = True
isRowRule _ = False

litAtIn : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> ValueDesc -> Literal
litAtIn s (TyRefinement q) (ValueTyped _ txt) = case refinementBaseTy s (MkDecl q) of
  TySet d => case parseSetHandles txt of
    Found hs => LitSet (declName (envOf s) (MkDecl d)) (sort hs)
    Missing => LitTyped txt
  _ => LitTyped txt
litAtIn _ _ v = literalOf v

litRowIn : (s : CheckedSchema) -> (fs : List (Attribute (rosterOf (envOf s)))) -> List ValueDesc -> Outcome (LitRow {r = rosterOf (envOf s)} fs)
litRowIn _ [] [] = Done LitNil
litRowIn s (f :: fs) (v :: vs) = mapOutcome (LitCons (litAtIn s (attributeTy f) v)) (litRowIn s fs vs)
litRowIn _ _ _ = ice (LengthsDiffer PairConstantRow WholeInstallation)

||| What a rule reads rows from (an atom, or a semijoin's or antijoin's inner side), refused at its `source` node where
||| the environment points: a relation of the schema or a relation parameter, in every rule; a function's rows, or the
||| relation's own rows inside a recursive arm, in a derived relation's rule and a row predicate's.
atomOf : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> SourceDesc -> Outcome (SomeAtom {r = rosterOf (envOf s)} renv cenv)
atomOf env _ _ (SourceRelation n) = case lookupName (envNames env) KRelation n of
  Found r => case definition s r of
    -- a program reads an import through its principal's barrier view; so does a derived relation's rule, which is
    -- never stored (Analysis.Storage: ReadsImport) and is inlined into each program reading it, at that program's
    -- principal's view; a row predicate's read of one has no principal to read as
    ImportedFrom _ => case envSite env of
      ProgramRule _ => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))
      DerivedRule _ _ => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))
      RowRule => notYet env ReadOfImported
    -- a derived relation the storage plan stores is the table holding its rows, which a program's rule reads as one;
    -- any other has no table: it is read through its definition, a list of values as its own literal rows (a test
    -- over it probes them where it stands, never a read of the relation by its name)
    -- a row predicate reading a derived relation over an import has no principal to read the import as
    DerivedBody dr => if isRowRule (envSite env) && importRead env (S (declarationCount (envOf s) KRelation)) r
      then notYet env ReadOfImported else case siteQueries (envSite env) of
      Found qs => case (storageOf qs.storage (declName (envOf s) r), dr.body) of
        (Found (Stored _), _) => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))
        (_, RelValues _ _ tuples) =>
          mapOutcome (\rows => MkSomeAtom (heading (envOf s) r) (AtomValues (heading (envOf s) r) rows))
            (outcomeList (\t => litRowIn s (attributes (heading (envOf s) r)) (vectList t)) tuples)
        _ => Done (derivedAtomOf s r)
      Missing => Done (derivedAtomOf s r)
    BaseInsertOnly _ => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))
    BaseMutable _ _ => Done (MkSomeAtom (heading (envOf s) r) (AtomRel (relRef s r)))
  Missing => refuse env (UnknownDeclaration DeclRelation (n.text) NoNearest)
atomOf env _ _ (SourceRelationParam n) = case lookupMap n (envRowsParams env) of
  Found h => Done (MkSomeAtom h (AtomRows (RowsOfParam (n.text)) h))
  Missing => refuse env (UnknownDeclaration DeclQuery (n.text) NoNearest)
-- a let a program's rule binds (the rows of a bound query's relation parameter): its rows, at its place in the relation
-- environment. No rule states a let of its own (buildArms and calleeChecked refuse one before any is bound), so every
-- name read here is the node of the value the reader binds.
atomOf env renv _ (SourceLet n) = case lookupAssoc (AuthoredLet n) env.envLets of
  Found (p, _) => case lookupRow renv p of
    RowFound h (MkRowIx q prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx q prf)))
    RowMissing => ice (Missed (LookupMember MRow (SubjectNode env.term.at)))
  Missing => notYet env LetRead
-- a hoisted DAG-shared closed bound query: read from its enclosing let binding directly
atomOf env renv _ (SourceQuery q bs rs) = case lookupQueryLet env q bs rs of
  Found (p, _) => case lookupRow renv p of
    RowFound h (MkRowIx ix prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx ix prf)))
    RowMissing => ice (Missed (LookupMember MRow (SubjectNode env.term.at)))
  Missing => case envSite env of
    ProgramRule _ => notYet env AtomOverOther
    DerivedRule _ _ => notYet env (NamedQueryAsAtom q)
    RowRule => notYet env (NamedQueryAsAtom q)
-- the tuples the program's own change inserted into a stored relation (`added R`), read where a change the rule follows
-- inserts into it (envAdded: a read-back's are every change's of its program), refused at its node elsewhere: no statement
-- before the read adds a tuple to it, so it names no rows. Its heading is the relation's own.
atomOf env _ _ (SourceAdded n) = case lookupName (envNames env) KRelation n of
  Found r =>
    if any (\a => case decEqDecl a r of { Yes _ => True; No _ => False }) env.envAdded
      then Done (MkSomeAtom (heading (envOf s) r) (AtomRows (RowsAdded (declName (envOf s) r)) (heading (envOf s) r)))
      else refuse env (AddedNotInserted (declName (envOf s) r))
  Missing => refuse env (UnknownDeclaration DeclRelation (n.text) NoNearest)
atomOf env renv cenv src = case envSite env of
  ProgramRule _ => notYet env AtomOverOther
  DerivedRule rec _ => wider rec src
  RowRule => wider NotRecursive src
  where
    wider : Recursion -> SourceDesc -> Outcome (SomeAtom {r = rosterOf (envOf s)} renv cenv)
    wider (RecursiveArm p) SourceSelf = case lookupRow renv p of
      RowFound h (MkRowIx q prf) => Done (MkSomeAtom h (AtomLet h (MkLetIx q prf)))
      RowMissing => ice (Unproduced ShapeRecursionOutside (SubjectNode env.term.at))
    wider NotRecursive SourceSelf = notYet env OwnRowsOutsideRecursion
    wider _ (SourceCall fn args) = case lookupName (envNames env) KFunction fn of
      Found d => case fnSig (envOf s) d of
        MkFunctionSig ps (ReturnsRows h) =>
          mapOutcome (\as => MkSomeAtom h (AtomCall (fn.text) h as)) (namedArgs env.term cenv (OfDecl (declName (envOf s) d)) ps args)
        MkFunctionSig _ (ReturnsScalarTy _) => notYet env (ScalarFunctionAsRows fn)
      Missing => refuse env (UnknownDeclaration DeclFunction (fn.text) NoNearest)
    wider _ (SourceQuery n _ _) = notYet env (NamedQueryAsAtom n)
    wider _ (SourceBuiltin _) = notYet env BuiltinRows
    -- a relation and a relation parameter are read above, in every rule
    wider _ (SourceRelation n) = refuse env (UnknownDeclaration DeclRelation (n.text) NoNearest)
    wider _ (SourceRelationParam n) = refuse env (UnknownDeclaration DeclQuery (n.text) NoNearest)
    wider _ (SourceLet _) = notYet env LetRead
    wider _ (SourceAdded n) = refuse env (UnknownDeclaration DeclRelation (n.text) NoNearest)
    wider _ (SourceSumArm _ _) = notYet env SumArmRows
    -- den's expansion resolves every request source to its relation before the checker reads it
    wider _ (SourceRequest _) = ice (Missed (LookupKind DeclFlow))
    wider _ (SourceRequestSequence _ _) = ice (Missed (LookupKind DeclFlow))

||| A builtin with its function, which fixes its heading.
record SomeBuiltin (0 r : Roster) (ctx : List (Heading r)) where
  constructor MkSomeBuiltin
  builtinFn : BuiltinFn r
  someBuiltin : Builtin {r} ctx builtinFn

-- A builtin's argument at member `key` of its node, a term over `ctx` (a program's a slice operand, as a binding's),
-- at its refinement's base, then at the parameter's type `t`: one of another type is refused at its node.
builtinArg : {s : CheckedSchema} -> Env s -> (ctx : List (Heading (rosterOf (envOf s)))) -> String -> (t : ScalarTy (rosterOf (envOf s))) -> ExprDesc
          -> Outcome (Expr ctx t)
builtinArg env ctx key t v =
  let at = under env [AtKey key] in
  andThen (operand at) (\x => andThen (atBase at.term x) (termFor at.term t))
  where
    operand : Env s -> Outcome (Term {r = (rosterOf (envOf s))} ctx)
    operand at = case envSite at of
      ProgramRule _ => andThen (sliceTerm at.term ctx v) (\sl => case sl of
        SliceOperand _ x => Done x
        SlicePredicate _ => notYet at BindingToPredicate)
      _ => inferRaw at.term ctx v

-- A sum's arm read as rows over `ctx`, the rows of the atoms before it: its cell a term over them (a program's a slice
-- operand), a value of a sum that declares the arm `tag` (NotASum, ArmNotDeclared at its node); its heading the arm's
-- fields at their types.
sumArmOf : {s : CheckedSchema} -> Env s -> (ctx : List (Heading (rosterOf (envOf s)))) -> ExprDesc -> Name -> Outcome (SomeBuiltin (rosterOf (envOf s)) ctx)
sumArmOf env ctx c tag =
  let at = under env [AtKey "cell"] in
  andThen (operand at) (\x =>
    let ty = termTy at.term.resolver x in
    andThen (sumArmInfo (under env [AtKey "tag"]).term ty (tag.text)) (\(tagTy, fs) =>
    andThen (termFor at.term ty x) (\cell =>
    andThen (armHeading fs) (\h => Done (MkSomeBuiltin (FSumArm h) (BSumArm ty cell tagTy (LitText tag.text) (tag.text) h))))))
  where
    operand : Env s -> Outcome (Term {r = (rosterOf (envOf s))} ctx)
    operand a = case envSite a of
      ProgramRule _ => andThen (sliceTerm a.term ctx c) (\sl => case sl of
        SliceOperand _ x => Done x
        SlicePredicate _ => notYet a BindingToPredicate)
      _ => inferRaw a.term ctx c
    -- The arm's fields as a heading (the checker admitted each field's name as a user name, and none twice).
    armHeading : List (String, ScalarTy (rosterOf (envOf s))) -> Outcome (Heading (rosterOf (envOf s)))
    armHeading fs = andThen (gatherAll (\(n, t) => case identName n of
        IsIdentName u => Done (MkAttribute (Authored u) t)
        NotIdentName _ => Internal (MkIce InCheckProgram (Unadmitted (AdmittedName (SubjectNode env.term.at))))) fs) (\as =>
      case mkHeading as of
        HeadingOk h _ => Done h
        AttributeTwice _ => Internal (MkIce InCheckProgram (Unadmitted (AdmittedName (SubjectNode env.term.at)))))

-- A builtin over `ctx`, the rows of the atoms before it: each argument typed at its parameter (texts for rest, split,
-- splitLast and tokens, int8 for series), its heading its function's.
builtinOf : {s : CheckedSchema} -> Env s -> (ctx : List (Heading (rosterOf (envOf s)))) -> BuiltinDesc -> Outcome (SomeBuiltin (rosterOf (envOf s)) ctx)
builtinOf env ctx (BuiltinRest t p) =
  mapOutcome (\(a, b) => MkSomeBuiltin FRest (BRest a b)) (both (builtinArg env ctx "text" TyText t) (builtinArg env ctx "prefix" TyText p))
builtinOf env ctx (BuiltinSplit t sep) = mapOutcome (\a => MkSomeBuiltin FSplit (BSplit a sep)) (builtinArg env ctx "text" TyText t)
builtinOf env ctx (BuiltinSplitLast t sep) = mapOutcome (\a => MkSomeBuiltin FSplitLast (BSplitLast a sep)) (builtinArg env ctx "text" TyText t)
builtinOf env ctx (BuiltinTokens t) = mapOutcome (\a => MkSomeBuiltin FTokens (BTokens a)) (builtinArg env ctx "text" TyText t)
builtinOf env ctx (BuiltinSeries l h) =
  mapOutcome (\(a, b) => MkSomeBuiltin FSeries (BSeries a b)) (both (builtinArg env ctx "low" TyInt8 l) (builtinArg env ctx "high" TyInt8 h))

-- A binding's value as an operand: a program's is a slice operand (a predicate there is refused at the binding's
-- node); any other rule's, any term.
bindingValue : {s : CheckedSchema} -> (Env s) -> (out : List (Heading (rosterOf (envOf s)))) -> ExprDesc -> Outcome (Term {r = rosterOf (envOf s)} out)
bindingValue at out v = case envSite at of
  ProgramRule _ => andThen (sliceTerm (under at [AtKey "value"]).term out v) (\t => case t of
    SliceOperand _ x => Done x
    SlicePredicate _ => notYet at BindingToPredicate)
  _ => inferRaw (under at [AtKey "value"]).term out v

-- Two types a binding never relates, one of them a refinement: a refinement's values are its own, so a term of another
-- refinement (or of a type that is no refinement's) bound at a refinement's column is a type mismatch, naming both.
refinedApart : ScalarTy r -> ScalarTy r -> Bool
refinedApart (TyRefinement _) _ = True
refinedApart _ (TyRefinement _) = True
refinedApart _ _ = False

-- A binding as an equality of an attribute and a term (two numerics of two typmods at numeric of no typmod): one of two types, at a type whose `=` is not identity, or to a
-- literal that does not fit, is refused at the binding's node (`compared`, as a selection's equality).
bindingEquality : {s : CheckedSchema} -> {0 out : List (Heading (rosterOf (envOf s)))} -> Env s -> AnyExpr out -> Term out -> Outcome (Expr out TyBool)
bindingEquality at lhs rhs =
  case rhs of
    Typed b => if isFound (comparisonMeet (anyTy lhs) (anyTy b)) then compared at.term CmpEq (Typed lhs) rhs
               else if refinedApart (anyTy lhs) (anyTy b) then refuse at (TypeMismatch (spellTy (envOf s) (anyTy lhs)) (spellTy (envOf s) (anyTy b)))
               else notYet at BindingOfTwoTypes
    Untyped _ => compared at.term CmpEq (Typed lhs) rhs

-- Each atom's bindings as equality conjuncts over the region (the environment reads the rule's atoms), each at its
-- node: one list per atom, in the rule's order (an instantiated bound atom's place takes its arm's atoms' lists).
bindingConjuncts : {s : CheckedSchema} -> (Env s) -> (out : List (Heading (rosterOf (envOf s)))) -> List AtomDesc -> Outcome (List (List (Expr {r = rosterOf (envOf s)} out TyBool)))
bindingConjuncts env out ds = go Z ds
  where
    one : (Env s) -> Nat -> String -> ExprDesc -> Outcome (Expr {r = rosterOf (envOf s)} out TyBool)
    one at i a v = andThen (both (attrRef at.term out i a) (bindingValue at out v)) (\(lhs, rhs) => bindingEquality at lhs rhs)
    binds : Nat -> Nat -> List BindingDesc -> Outcome (List (Expr {r = rosterOf (envOf s)} out TyBool))
    binds _ _ [] = Done []
    binds i k (MkBinding a v :: rest) =
      mapOutcome (\(x, xs) => x :: xs)
        (both (one (under env [AtKey "atoms", AtIndex i, AtKey "bindings", AtIndex k]) i (a.text) v) (binds i (S k) rest))
    go : Nat -> List AtomDesc -> Outcome (List (List (Expr {r = rosterOf (envOf s)} out TyBool)))
    go _ [] = Done []
    go i (MkAtom _ bs :: rest) = mapOutcome (\(xs, ys) => xs :: ys) (both (binds i Z bs) (go (S i) rest))

||| A semijoin or an antijoin.
data CorrKind = CorrSemi | CorrAnti

||| A correlated conjunct of a rule, built: its kind and its inner side under the binding row `b` (a disjunction's, the
||| union of its disjuncts' one-row arms). Data, not a function over the current relation, so an instantiation can move
||| its inner side to another binding row.
record Correlation {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : Heading r) where
  constructor MkCorrelation
  corrKind : CorrKind
  innerHeading : Heading r
  innerRel : Rel {r} renv (b :: cenv) innerHeading

||| A correlated conjunct as the dependent join of the current relation over its inner side.
applyCorrelation : Rel {r} renv cenv b -> Correlation {r} renv cenv b -> Rel renv cenv b
applyCorrelation cur (MkCorrelation CorrSemi _ inner) = mkDJoin DSemi cur inner SemiOut
applyCorrelation cur (MkCorrelation CorrAnti _ inner) = mkDJoin DAnti cur inner AntiOut

||| A test a rule's head states as a value (a mark): its node, relative to the rule's, and its source and bindings. Its
||| inner side is the one a conjunct test over that source and those bindings has; a semijoin reads its mark, an antijoin
||| its mark negated (Typing.markRef).
record MarkSite where
  constructor MkMarkSite
  siteAt : List JsonSegment
  markSource : SourceDesc
  markBindings : List BindingDesc

mutual
  -- The marks of a term the head's typing reads as a term (Typing.inferRaw).
  termMarks : List JsonSegment -> ExprDesc -> List MarkSite
  termMarks at (ExprSemijoin s bs) = [MkMarkSite at s bs]
  termMarks at (ExprAntijoin s bs) = [MkMarkSite at s bs]
  termMarks at (ExprNot x) = termMarks (at ++ [AtKey "arg"]) x
  termMarks at (ExprAnd (MkNonEmpty x xs)) = termMarks (at ++ [AtKey "args", AtIndex 0]) x ++ argsMarks at 1 xs
  termMarks at (ExprOr (MkNonEmpty x xs)) = termMarks (at ++ [AtKey "args", AtIndex 0]) x ++ argsMarks at 1 xs
  termMarks at (ExprCond p a b) = termMarks (at ++ [AtKey "pred"]) p ++ termMarks (at ++ [AtKey "whenTrue"]) a ++ termMarks (at ++ [AtKey "whenFalse"]) b
  termMarks at (ExprCast _ x) = termMarks (at ++ [AtKey "arg"]) x
  termMarks _ _ = []

  argsMarks : List JsonSegment -> Nat -> List ExprDesc -> List MarkSite
  argsMarks _ _ [] = []
  argsMarks at k (x :: xs) = termMarks (at ++ [AtKey "args", AtIndex k]) x ++ argsMarks at (S k) xs

||| The marks of a rule's head, in the order its heads state them: each test standing as a value in a head's term, the
||| head's own term or a part of it where the term's typing reaches it as a term (a conditional's parts, a negation's,
||| a conjunction's or disjunction's arguments, a cast's argument). Whether the term is a head is its typing's to say
||| (a program's is an operand: a predicate there is refused, PredicateAsTerm). A test the walk does not reach stays
||| refused at its node (Typing.markRef).
headMarks : List ProjectedDesc -> List MarkSite
headMarks ps = go 0 ps
  where
    go : Nat -> List ProjectedDesc -> List MarkSite
    go _ [] = []
    go j (MkProjected _ (HeadTerm v) :: rest) = termMarks [AtKey "projection", AtIndex j, AtKey "head", AtKey "value"] v ++ go (S j) rest
    go j (_ :: rest) = go (S j) rest

||| A mark of a rule's head, built: its inner side under the binding row `b`.
record Mark {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : Heading r) where
  constructor MkMark
  markHeading : Heading r
  markRel : Rel {r} renv (b :: cenv) markHeading

||| A head's marks over its binding row `b`: none (its terms read `b`), or at least one, its terms reading `b'`, the
||| binding row with mark j its boolean column `Positional (atoms + j) 0` after every column of `b` (`atoms` the
||| region's atom count), each a dependent join (DMark) over the binding row so far.
data Marks : List (Heading r) -> List (Heading r) -> Heading r -> Heading r -> Type where
  NoMarks : Marks {r} renv cenv b b
  SomeMarks : (atoms : Nat) -> List1 (Mark {r} renv cenv b) -> (b' : Heading r) -> Marks renv cenv b b'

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

||| A disjunct of a disjunction naming a test: a predicate of the row, a test, or a conjunction of predicates and at
||| least one test.
data Disjunct = DisjunctPred PlainConjunct | DisjunctTest ExistTest | DisjunctAll (List PlainConjunct) (List1 ExistTest)

||| A selection conjunct over a test: one test, or a disjunction of at least two disjuncts, at least one a test (an
||| `or` naming a test, or a negated `and`), each a semijoin over the union of its disjuncts (Plan.Rel splits it into
||| disjoint arms).
data Correlated = OneTest ExistTest | AnyOf Disjunct Disjunct (List Disjunct)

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
  conjunctParts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> ExprDesc -> Outcome Parts
  conjunctParts env p at e = if namesTest e then testParts env p at e else Done (MkParts [MkPlainConjunct at p e] [])

  testParts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> ExprDesc -> Outcome Parts
  testParts _ p at (ExprSemijoin s bs) = Done (MkParts [] [OneTest (MkExistTest at (kindUnder p CorrSemi) s bs)])
  testParts _ p at (ExprAntijoin s bs) = Done (MkParts [] [OneTest (MkExistTest at (kindUnder p CorrAnti) s bs)])
  testParts env p at (ExprNot x) = conjunctParts env (flipPolarity p) (at ++ [AtKey "arg"]) x
  testParts env AsWritten at (ExprAnd (MkNonEmpty x xs)) = argsParts env AsWritten at x xs
  testParts env Negated at (ExprOr (MkNonEmpty x xs)) = argsParts env Negated at x xs
  testParts env AsWritten at (ExprOr (MkNonEmpty x xs)) = andThen (argsDisjuncts env AsWritten at x xs) (disjunction env at)
  testParts env Negated at (ExprAnd (MkNonEmpty x xs)) = andThen (argsDisjuncts env Negated at x xs) (disjunction env at)
  testParts _ p at e = Done (MkParts [MkPlainConjunct at p e] [])

  -- A connective's arguments (`args[j]`), each split under the polarity.
  argsParts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> ExprDesc -> List ExprDesc -> Outcome Parts
  argsParts env p at x xs =
    mapOutcome (\(a, b) => joinParts a b) (both (conjunctParts env p (at ++ [AtKey "args", AtIndex 0]) x) (moreParts env p at 1 xs))

  moreParts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> Nat -> List ExprDesc -> Outcome Parts
  moreParts _ _ _ _ [] = Done (MkParts [] [])
  moreParts env p at j (x :: xs) =
    mapOutcome (\(a, b) => joinParts a b) (both (conjunctParts env p (at ++ [AtKey "args", AtIndex j]) x) (moreParts env p at (S j) xs))

  -- A disjunct under its polarity: a term naming no test a predicate; a test; `not` flips; a disjunction (a negated
  -- conjunction) its own disjuncts. A conjunction naming a test inside a disjunction is not planned.
  disjuncts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> ExprDesc -> Outcome (List Disjunct)
  disjuncts env p at e = if namesTest e then testDisjuncts env p at e else Done [DisjunctPred (MkPlainConjunct at p e)]

  testDisjuncts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> ExprDesc -> Outcome (List Disjunct)
  testDisjuncts _ p at (ExprSemijoin s bs) = Done [DisjunctTest (MkExistTest at (kindUnder p CorrSemi) s bs)]
  testDisjuncts _ p at (ExprAntijoin s bs) = Done [DisjunctTest (MkExistTest at (kindUnder p CorrAnti) s bs)]
  testDisjuncts env p at (ExprNot x) = disjuncts env (flipPolarity p) (at ++ [AtKey "arg"]) x
  testDisjuncts env AsWritten at (ExprOr (MkNonEmpty x xs)) = argsDisjuncts env AsWritten at x xs
  testDisjuncts env Negated at (ExprAnd (MkNonEmpty x xs)) = argsDisjuncts env Negated at x xs
  testDisjuncts env p at e = andThen (testParts env p at e) (\parts => case (parts.correlated, onlyTests parts.correlated) of
    (c :: cs, Found (t :: ts)) => Done [DisjunctAll parts.plain (t ::: ts)]
    _ => notYet (under env at) NestedDisjunctionOfTests)
    where
      onlyTests : List Correlated -> Lookup (List ExistTest)
      onlyTests [] = Found []
      onlyTests (OneTest t :: rest) = mapLookup (t ::) (onlyTests rest)
      onlyTests (_ :: _) = Missing

  argsDisjuncts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> ExprDesc -> List ExprDesc -> Outcome (List Disjunct)
  argsDisjuncts env p at x xs =
    mapOutcome (\(a, b) => a ++ b) (both (disjuncts env p (at ++ [AtKey "args", AtIndex 0]) x) (moreDisjuncts env p at 1 xs))

  moreDisjuncts : {s : CheckedSchema} -> (Env s) -> Polarity -> List JsonSegment -> Nat -> List ExprDesc -> Outcome (List Disjunct)
  moreDisjuncts _ _ _ _ [] = Done []
  moreDisjuncts env p at j (x :: xs) =
    mapOutcome (\(a, b) => a ++ b) (both (disjuncts env p (at ++ [AtKey "args", AtIndex j]) x) (moreDisjuncts env p at (S j) xs))

  -- A disjunction's disjuncts as one correlated conjunct, its first test leading; one disjunct is that disjunct's own
  -- conjunct.
  disjunction : {s : CheckedSchema} -> (Env s) -> List JsonSegment -> List Disjunct -> Outcome Parts
  disjunction env at ds = case ds of
    [DisjunctTest t] => Done (MkParts [] [OneTest t])
    [DisjunctAll ps (t ::: ts)] => Done (MkParts ps (map OneTest (t :: ts)))
    (d :: d' :: rest) => Done (MkParts [] [AnyOf d d' rest])
    _ => ice (Unproduced ShapeExistsWithoutRegion (SubjectNode (env.term.at ++ at)))

-- A selection split once: its plain conjuncts and its correlated ones, each conjunct at its own node, every refusal
-- gathered.
partitionSelection : {s : CheckedSchema} -> (Env s) -> List (List JsonSegment, ExprDesc) -> Outcome Parts
partitionSelection env es = mapOutcome (foldr joinParts (MkParts [] [])) (gatherAll (\(at, e) => conjunctParts env AsWritten at e) es)

-- A rule's selection, each conjunct at its `selection[j]` node.
selectionAt : List ExprDesc -> List (List JsonSegment, ExprDesc)
selectionAt es = map (\(j, e) => ([AtKey "selection", AtIndex j], e)) (indexed es)

-- A scalar conjunct of a selection, at its own node: a program's a slice predicate, or an operand of Boolean type (a
-- leaf, a literal, a case over a sum whose arms are predicates, a conditional, a call), the Boolean term it is; any other
-- rule's a Boolean term.
predicate : {s : CheckedSchema} -> (Env s) -> (out : List (Heading (rosterOf (envOf s)))) -> ExprDesc -> Outcome (Expr {r = rosterOf (envOf s)} out TyBool)
predicate at out e = case envSite at of
  ProgramRule _ => andThen (sliceTerm at.term out e) (\t => case t of
    SlicePredicate p => Done p
    SliceOperand _ o => termFor at.term TyBool o)
  _ => boolTerm at.term out e

-- A plain conjunct as a predicate at its own node, under its polarity.
plainPredicate : {s : CheckedSchema} -> (Env s) -> (out : List (Heading (rosterOf (envOf s)))) -> PlainConjunct -> Outcome (Expr {r = rosterOf (envOf s)} out TyBool)
plainPredicate env out c = mapOutcome polar (predicate armed out c.plainTerm)
  where
    -- a conjunct as written may read a claim some arms carry only as one side of its `=` (false outside them); a negated
    -- one may not (its negation would be true there)
    armed : Env s
    armed = let here = under env c.plainAt in case c.plainPolarity of
      AsWritten => { term.armSafe := armSafeLeaves here.term.at c.plainTerm } here
      Negated => { term.armSafe := [] } here
    polar : Expr {r = rosterOf (envOf s)} out TyBool -> Expr out TyBool
    polar x = case c.plainPolarity of
      AsWritten => x
      Negated => exprNot x

-- The plain conjuncts, each a predicate refused at its own node.
plains : {s : CheckedSchema} -> (Env s) -> (out : List (Heading (rosterOf (envOf s)))) -> List PlainConjunct -> Outcome (List (Expr {r = rosterOf (envOf s)} out TyBool))
plains env out cs = gatherAll (plainPredicate env out) cs

projFrom : (fs : List (Attribute r)) -> List (AttrName, AnyExpr {r} ctx) -> Outcome (Proj ctx fs)
projFrom fs named = projFromTable fs (foldl (\m, (n, a) => insertWithMap (\_, old => old) n a m) emptyMap named)
  where
    -- Each attribute's term read off the table of the named terms, built once (the first term a name names): a lookup,
    -- O(log n), never a filter of every named term per attribute.
    projFromTable : (gs : List (Attribute r)) -> TotalMap AttrName (AnyExpr {r} ctx) -> Outcome (Proj ctx gs)
    projFromTable [] _ = Done ProjNil
    projFromTable (g :: gs) table = case lookupMap (attributeName g) table of
      Found a => case asTyped (attributeTy g) a of
        IsTyped e => mapOutcome (ProjCons e) (projFromTable gs table)
        NotTyped t => ice (Mistyping (TermType (icedTy (attributeTy g)) (icedTy t)))
      Missing => ice (Missed (LookupMember MTerm WholeInstallation))

||| The binding row `b` of a region of `atoms` atoms with `k` marks beside it: mark j its boolean column
||| `Positional (atoms + j) 0`, after every column of `b`.
markedRow : RuleSubject -> Heading r -> (atoms : Nat) -> (k : Nat) -> Outcome (Heading r)
markedRow q b atoms k = headingNamed q (attributes b ++ marks Z k)
  where
    marks : Nat -> Nat -> List (Attribute r)
    marks _ Z = []
    marks j (S n) = MkAttribute (Positional (atoms + j) 0) TyBool :: marks (S j) n

||| Each column of `h` read by name from row 0, of heading `b`, every other row kept: the move of a term over `h` to one
||| over `b`, where `b` holds every column of `h` (a binding row to its marked row, or a marked row to a larger one).
rowByName : (h : Heading r) -> (b : Heading r) -> Outcome (Subst {r} (h :: cenv) (b :: cenv))
rowByName h b = mapOutcome (\p => SubstRow p (SubstThin (Drop ThinId)))
  (projFrom (attributes h) (concatMap (\f => case lookupColNamed b (attributeName f) of
    ColFound t c => [(attributeName f, MkAnyExpr t (ECol (MkRowIx Z Refl) c))]
    ColMissing => []) (attributes h)))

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
data HeadItem : List (Heading r) -> Type where
  KeyItem : IdentName -> AnyExpr {r} ctx -> HeadItem ctx
  CountItem : IdentName -> (out : ScalarTy r) -> (0 isCount : CountTy {r} out) -> HeadItem {r} ctx
  ||| An aggregate at the typing PostgreSQL defines for its argument's type (`Logical.Rel.aggTypingOf`), its result type
  ||| its attribute's.
  AggItem : IdentName -> (fn : AggFn) -> (result : (ScalarTy r)) -> {a : (ScalarTy r)} -> Expr {r} ctx a
         -> (0 typing : AggTyping fn a result) -> HeadItem ctx

-- A head term at its attribute's type: a declared or written-into heading's attribute types the term (a literal takes
-- it, so a text literal into an enumeration's attribute is that enumeration's handle, never a text), a term of another
-- type refused at the head; with no such attribute the term keeps its own type.
headTerm : {s : CheckedSchema} -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> Env s -> Target (rosterOf (envOf s)) -> IdentName -> Term ctx -> Outcome (AnyExpr ctx)
headTerm env target n x = andThen (case expectedAt target n of
    Found f => mapOutcome (MkAnyExpr (attributeTy f)) (termFor env.term (attributeTy f) x)
    Missing => Done (termAny env.term.resolver x))
  projected
  where
    -- a caller pattern is a parameter's alone, never a result's attribute
    projected : AnyExpr ctx -> Outcome (AnyExpr ctx)
    projected (MkAnyExpr (TyPattern _) _) = refuse env PatternOutsideParameter
    projected e = Done e

-- Every head of a rule, each at its `projection` node: a program's an operand or an aggregate of one (a predicate
-- refused at the head), any other rule's every head the language has.
-- A head at a declared heading (a later arm of a union, at its first arm's; a callee's arm, at its query's) names exactly
-- that heading's attributes: one naming others is refused at its projection, so no pass after it reads a term the
-- heading names and the head lacks (projFrom).
declaredHead : {s : CheckedSchema} -> (Env s) -> (Target (rosterOf (envOf s))) -> List ProjectedDesc -> Outcome a -> Outcome a
declaredHead env (Declared _ hd) ps o =
  let given = sort (map (\(MkProjected n _) => n.text) ps)
      wanted = sort (concatMap (\f => case attributeName f of { Authored u => [identNameText u]; Positional _ _ => [] }) (attributes hd)) in
  if given == wanted then o else notYet (under env [AtKey "projection"]) RulesOfDifferentHeadings
declaredHead _ _ _ o = o

headItems : {s : CheckedSchema} -> (Env s) -> (Target (rosterOf (envOf s))) -> (out : List (Heading (rosterOf (envOf s)))) -> Nat -> List ProjectedDesc -> Outcome (List (HeadItem {r = rosterOf (envOf s)} out))
headItems _ _ _ _ [] = Done []
headItems env target out j (MkProjected n h :: rest) = mapOutcome (\(i, is) => i :: is) (both (andThen (attrName (n.text)) (\u => item u (envSite env) h)) (headItems env target out (S j) rest))
  where
    at : (Env s)
    at = under env [AtKey "projection", AtIndex j, AtKey "head"]
    -- a sum or a mean of a refinement's values is a new value, read at the refinement's base
    argOf : AggregateFn -> Term {r = rosterOf (envOf s)} out -> Outcome (Term out)
    argOf AggregateSum x = atBase at.term x
    argOf AggregateMean x = atBase at.term x
    argOf _ x = Done x
    -- a refinement's base type, which orders its min and max
    baseOf : (ScalarTy (rosterOf (envOf s))) -> (ScalarTy (rosterOf (envOf s)))
    baseOf t@(TyRefinement q) = case env.term.resolver.typeEntry (env.term.resolver.spell.slotName q).name of
      Found (RefinementType _ _ b _ _) => b
      _ => t
    baseOf t = t
    -- a declared heading's attribute takes the aggregate at its own type, refused at the head where it differs
    declaredAt : IdentName -> (ScalarTy (rosterOf (envOf s))) -> Outcome ()
    declaredAt u r = case expectedAt target u of
      Found f => if attributeTy f == r then Done () else refuse at.term (TypeMismatch (spellTy (envOf s) (attributeTy f)) (spellTy (envOf s) r))
      Missing => Done ()
    item : IdentName -> RuleSite -> HeadDesc -> Outcome (HeadItem {r = rosterOf (envOf s)} out)
    -- every operand is a head (an attribute, a parameter, a literal its own type types, a computed term); a predicate
    -- is not a term
    item u (ProgramRule _) (HeadTerm v) = andThen (sliceTerm (under at [AtKey "value"]).term out v) (\t => case t of
      SliceOperand _ x => mapOutcome (KeyItem u) (headTerm (under at [AtKey "value"]) target u x)
      SlicePredicate _ => notYet at PredicateAsTerm)
    item u _ (HeadTerm v) = let vat = under at [AtKey "value"] in
      mapOutcome (KeyItem u) (andThen (inferRaw vat.term out v) (headTerm vat target u))
    item u _ HeadCount = mapOutcome (\_ => CountItem u TyInt8 CountInt8) (declaredAt u TyInt8)
    item u _ HeadCountNatural = mapOutcome (\_ => CountItem u TyNatural CountNatural) (declaredAt u TyNatural)
    item u site (HeadAggregate fn a) =
      let aat = under at [AtKey "arg"] in
      andThen (argument site aat) (\x => andThen (argOf fn x) (\x' => case termAny env.term.resolver x' of
        MkAnyExpr t e => case aggTypingOf env.term.resolver.spell (aggOf fn) t (baseOf t) of
          AggDefined r typing => case expectedAt target u of
            Found f => case aggAt (aggOf fn) t r typing (attributeTy f) of
              AggFits typing' => Done (AggItem u (aggOf fn) (attributeTy f) e typing')
              AggDiffers => refuse at.term (TypeMismatch (spellTy (envOf s) (attributeTy f)) (spellTy (envOf s) r))
            Missing => Done (AggItem u (aggOf fn) r e typing)
          AggUndefined => refuse aat.term (ComputeAtTypes (wireWord aggregateWords fn) [spellTy (envOf s) t])))
      where
        -- an aggregate's argument: a program's a slice operand (a predicate there is refused at the argument), any
        -- other rule's any term
        argument : RuleSite -> (Env s) -> Outcome (Term {r = rosterOf (envOf s)} out)
        argument (ProgramRule _) aat = andThen (sliceTerm aat.term out a) (\t => case t of
          SliceOperand _ x => Done x
          SlicePredicate _ => notYet aat AggregateOfPredicate)
        argument _ aat = inferRaw aat.term out a

-- A program's projection names each attribute once: each repeat refused at its node.
projectionNames : {s : CheckedSchema} -> (Env s) -> List ProjectedDesc -> Outcome ()
projectionNames env ps = case envSite env of
  ProgramRule _ => case map (\j => notYetAt (env.term.at ++ [AtKey "projection", AtIndex j]) ProjectionNamesTwice)
                         (repeatedNames (map (.name) ps)) of
    [] => Done ()
    (r :: rs) => Refused (MkNonEmpty r rs)
  _ => Done ()

itemField : HeadItem {r} ctx -> (Attribute r)
itemField (KeyItem n a) = MkAttribute (Authored n) (anyTy a)
itemField (CountItem n out _) = MkAttribute (Authored n) out
itemField (AggItem n _ r _ _) = MkAttribute (Authored n) r

targetHeading : (Target r) -> List (HeadItem {r} ctx) -> Outcome (Heading r)
targetHeading (Declared _ hd) _ = Done hd
targetHeading (Inferred q) items = headingNamed q (map itemField items)
targetHeading (Into q _) items = headingNamed q (map itemField items)

-- The inner relation of an aggregation: every grouping term and aggregate argument, each named by its head (distinct,
-- as a head's names are), so no name is minted: a prefixed name (`k_<head>`, `a_<head>`) passed PostgreSQL's 63 bytes
-- for a head of 62, an internal error.
innerNamed : List (HeadItem {r} ctx) -> List (AttrName, AnyExpr ctx)
innerNamed [] = []
innerNamed (KeyItem n a :: rest) = (Authored n, a) :: innerNamed rest
innerNamed (CountItem _ _ _ :: rest) = innerNamed rest
innerNamed (AggItem n _ _ {a} e _ :: rest) = (Authored n, MkAnyExpr a e) :: innerNamed rest

grouping : (ctx : List (Heading r)) -> (fs : List (Attribute r)) -> List (HeadItem {r} out) -> Outcome (Grouping ctx fs)
grouping _ [] _ = Done GroupNil
grouping ctx (f :: fs) items = case filter (named (attributeName f)) items of
    (KeyItem n _ :: _) => andThen (colAt ctx 0 (Authored n)) (\a => case asTyped (attributeTy f) a of
      IsTyped e => mapOutcome (GroupKey e) (grouping ctx fs items)
      NotTyped t => ice (Mistyping (TermType (icedTy (attributeTy f)) (icedTy t))))
    (CountItem _ out isCount :: _) =>
      case decEq out (attributeTy f) of
        Yes same => mapOutcome (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) (rewrite sym same in CountRows isCount)) (grouping ctx fs items)
        No _ => ice (Mistyping (TermType (icedTy (attributeTy f)) (icedTy out)))
    (AggItem n fn rt {a} _ typing :: _) => andThen (colAt ctx 0 (Authored n)) (\col => case (asTyped a col, decEq rt (attributeTy f)) of
      (IsTyped e, Yes same) => mapOutcome (GroupAgg fn e (rewrite sym same in typing)) (grouping ctx fs items)
      (NotTyped t, _) => ice (Mistyping (TermType (icedTy a) (icedTy t)))
      (_, No _) => ice (Mistyping (TermType (icedTy (attributeTy f)) (icedTy rt))))
    [] => ice (Missed (LookupMember MHead WholeInstallation))
  where
    named : AttrName -> HeadItem {r} out -> Bool
    named s (KeyItem n _) = isAuthored n s
    named s (CountItem n _ _) = isAuthored n s
    named s (AggItem n _ _ _ _) = isAuthored n s

-- A head's plain terms, each by its attribute (its counts and aggregates are no term of a row).
keyedItems : List (HeadItem {r} ctx) -> List (AttrName, AnyExpr {r} ctx)
keyedItems [] = []
keyedItems (KeyItem n a :: rest) = (Authored n, a) :: keyedItems rest
keyedItems (_ :: rest) = keyedItems rest

-- Whether a head aggregates: any of its items a count or an aggregate.
aggregatesItems : List (HeadItem {r} ctx) -> Bool
aggregatesItems [] = False
aggregatesItems (KeyItem _ _ :: rest) = aggregatesItems rest
aggregatesItems (_ :: _) = True

||| A rule's head over its region, from its typed items: a projection as a set, or, where an item aggregates, an
||| aggregation over the region's bindings (one row each: every atom is a set, a bound query bound as a SetRel), both
||| sets by their form.
buildHead : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (out : List (Heading (rosterOf (envOf s)))) -> Atoms {r = rosterOf (envOf s)} renv cenv out
         -> List (Expr out TyBool) -> (Target (rosterOf (envOf s))) -> List (HeadItem out) -> Outcome (SetOut renv cenv)
buildHead env renv cenv out atoms sel target items =
  andThen (targetHeading target items) (\hd =>
  if aggregatesItems items
    then
      let named = innerNamed items in
      andThen (headingNamed (OfLocal (envLayer env) "grouped")
                 (map (\(n, a) => MkAttribute n (anyTy a)) named)) (\inner =>
      andThen (projFrom (attributes inner) named) (\p =>
        mapOutcome (\g => MkSetOut hd (MkSetRel (mkGroupBy hd (mkJoin inner atoms sel p BagHead) g) Refl))
          (grouping (inner :: cenv) (attributes hd) items)))
    else mapOutcome (\p => MkSetOut hd (MkSetRel (mkJoin hd atoms sel p SetHead) Refl)) (projFrom (attributes hd) (keyedItems items)))

||| A test's bindings over its one atom (heading `sh`, the row at 0) under the current row (`b`, `at` reading terms over
||| it): each names an attribute of the atom, refused at the binding (`bindings[k]`) when the atom lacks it, equal to a
||| term over the current row, as an atom's binding is.
testBindings : {s : CheckedSchema} -> (Env s) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> RuleSubject
            -> (sh : (Heading (rosterOf (envOf s)))) -> List BindingDesc -> Outcome (List (Expr {r = rosterOf (envOf s)} (sh :: b :: cenv) TyBool))
testBindings at cenv b q sh bindings = binds (under (shiftRows 1 at) [AtKey "bindings"]) Z bindings
  where
    one : (Env s) -> String -> ExprDesc -> Outcome (Expr {r = rosterOf (envOf s)} (sh :: b :: cenv) TyBool)
    one at' n v = case identName n of
      NotIdentName _ => refuse at' (UnknownAttribute q n NoNearest)
      IsIdentName u => case lookupColNamed sh (Authored u) of
        ColFound t col => andThen (bindingValue at' (sh :: b :: cenv) v)
                            (bindingEquality at' (MkAnyExpr t (ECol (MkRowIx Z Refl) col)))
        ColMissing => refuse at' (UnknownAttribute q n NoNearest)
    binds : (Env s) -> Nat -> List BindingDesc -> Outcome (List (Expr {r = rosterOf (envOf s)} (sh :: b :: cenv) TyBool))
    binds _ _ [] = Done []
    binds e k (MkBinding a v :: rest) =
      mapOutcome (\(x, xs) => x :: xs) (both (one (under e [AtIndex k]) (a.text) v) (binds e (S k) rest))

||| A test's inner side over its one atom (its source's, or a let a bound query is bound as), its bindings equalities
||| between the atom's attributes and terms over the current row (`b`), each refused at its binding's node.
innerOf : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> SomeAtom {r = rosterOf (envOf s)} renv (b :: cenv) -> List BindingDesc
       -> Outcome (RelOut renv (b :: cenv))
||| A test's inner side under the current row (heading `b`): its source atom, its bindings equalities between the
||| source's attributes and terms over that row, each refused at its node under the test's (`at`, the test's own
||| node). `at` reads terms over `b :: cenv`.
innerAtom : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> SourceDesc -> List BindingDesc
       -> Outcome (RelOut renv (b :: cenv))
innerAtom at renv cenv b src bindings =
  andThen (atomOf (under at [AtKey "source"]) renv (b :: cenv) src) (\a => innerOf at renv cenv b a bindings)

innerOf at renv cenv b (MkSomeAtom sh a) bindings =
  mapOutcome (\conj => MkRelOut _ (mkJoin truthHeading (AtomsSnoc AtomsNil a) conj ProjNil SetHead))
    (testBindings at cenv b (atomSubject (envLayer at) a) sh bindings)

-- The one row of the true relation under the current row, where `sel` holds.
oneRowWhere : List (Expr {r} (b :: cenv) TyBool) -> Rel renv (b :: cenv) (MkHeading [] Refl)
oneRowWhere sel = mkJoin truthHeading AtomsNil sel ProjNil SetHead


||| A relation built at a declared heading, read at it (the decision C-CORE's Types gives).
export
atHeading : (h : (Heading r)) -> RelOut {r} renv cenv -> Lookup (Rel renv cenv h)
atHeading h (MkRelOut h' r) = case decEq h' h of
  Yes Refl => Found r
  No _ => Missing

-- The binding row's heading over atoms (each by its index and heading): atom i's j-th attribute at its place,
-- `Positional i j`, never the author's text, so no author's name (a parameter `a0_1`, an attribute of 62 bytes) can be
-- one of its columns or collide with one.
bindingOf : {s : CheckedSchema} -> (Env s) -> List (Nat, (Heading (rosterOf (envOf s)))) -> Outcome (Heading (rosterOf (envOf s)))
bindingOf env atoms =
  headingNamed (OfLocal (envLayer env) "binding")
    (concatMap (\(i, h) => map (\(j, f) => MkAttribute (Positional i j) (attributeTy f)) (indexed (attributes h))) atoms)

-- Atom i's attributes, read from row `r` of a row context, each at its place in the binding row (`Positional i j`).
placedColumns : (ctx : List (Heading r)) -> Nat -> Nat -> List (AttrName, AnyExpr {r} ctx)
placedColumns ctx r i = case lookupRow ctx r of
  RowFound h rix => concatMap (\(j, f) => case lookupColNamed h (attributeName f) of
    ColFound t c => [(Positional i j, MkAnyExpr t (ECol rix c))]
    ColMissing => []) (indexed (attributes h))
  RowMissing => []

-- The first `k` headings of a region's row context (its atoms', last atom first).
atomHeadings : List (Heading r) -> Nat -> List (Heading r)
atomHeadings _ Z = []
atomHeadings [] _ = []
atomHeadings (h :: hs) (S k) = h :: atomHeadings hs k

-- (row, atom index, heading) of each of a region's `k` atoms: atom i is row k - 1 - i.
regionRows : List (Heading r) -> Nat -> List (Nat, Nat, Heading r)
regionRows hs k = zipWith (\r, h => (r, minus (minus k r) 1, h)) (iterateN k Z) (atomHeadings hs k)
  where
    iterateN : Nat -> Nat -> List Nat
    iterateN Z _ = []
    iterateN (S m) x = x :: iterateN m (S x)

------------------------------------------------------------------------------------------------------------------------
-- Typed regions, and a callee's typed arms placed into its reader
------------------------------------------------------------------------------------------------------------------------

||| The rows a reader binds a callee's relation parameter to: its own relation parameter's, or a let's (the rows it
||| states, letBound).
data RowsSrc : List (Heading r) -> Heading r -> Type where
  RowsOfReader : Name -> RowsSrc {r} renv hd
  RowsOfLet : LetIx {r} renv hd -> RowsSrc renv hd

||| A callee's relation parameter, by its name, bound to the reader's rows of the heading `hd`.
data RowsArg : List (Heading r) -> Type where
  MkRowsArg : (param : Name) -> (hd : Heading r) -> RowsSrc {r} renv hd -> RowsArg renv

||| A callee's relation parameters as its reader's rows, each found at the parameter's heading exactly (the reader's
||| heading was held to it before the callee was typed, calleeChecked).
rowsSubOf : List (RowsArg {r} renv) -> RowsSub {r} renv c
rowsSubOf args = MkRowsSub (\p, hd => findArg p hd args)
  where
    srcAtom : (h : Heading r) -> RowsSrc renv h -> Atom renv c h
    srcAtom h (RowsOfReader n) = AtomRows (RowsOfParam n.text) h
    srcAtom h (RowsOfLet ix) = AtomLet h ix
    findArg : String -> (hd : Heading r) -> List (RowsArg renv) -> Lookup (Atom renv c hd)
    findArg _ _ [] = Missing
    findArg p hd (MkRowsArg q h src :: rest) =
      if p == q.text then (case decEq h hd of
                        Yes Refl => Found (srcAtom h src)
                        No _ => Missing)
                else findArg p hd rest

||| A callee's scalar parameters as its reader's arguments, each typed at the parameter's declared type at its node.
paramSubOf : List (Name, AnyExpr {r} ctx) -> ParamSub {r} ctx
paramSubOf args = MkParamSub (\n, t => findArg n t args)
  where
    findArg : String -> (t : ScalarTy r) -> List (Name, AnyExpr ctx) -> Lookup (Expr ctx t)
    findArg _ _ [] = Missing
    findArg n t ((p, MkAnyExpr t' e) :: rest) =
      if n == p.text then (case decEq t' t of
                                 Yes Refl => Found e
                                 No _ => Missing)
                         else findArg n t rest

||| A rule's head, typed: over its region (no conjunct of the rule is correlated and its head states no mark), or over
||| its binding row `b` (each atom's attributes at its place, `Positional i j`, projected from the region by `pb`), the
||| correlated conjuncts dependent joins over that row, its heads over that row marked by its marks (`b'`).
data TypedHead : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  OverRegion : List (HeadItem {r} out) -> TypedHead renv cenv out
  OverRow : (b : Heading r) -> Proj {r} out (attributes b) -> List (Correlation {r} renv cenv b) -> Marks {r} renv cenv b b'
         -> List (HeadItem {r} (b' :: cenv)) -> TypedHead renv cenv out

mutual
  ||| A rule's atoms as its region types them, from `start` (its correlation rows): each an atom over the correlation
  ||| context, a builtin over the atoms before it, a set (a bound query or a derived relation the rule binds as a set
  ||| before its region, let-bound around it in the atoms' order), or a slot: a bound query's or a derived relation's
  ||| place, read at its callee's heading, which placing fills with each of the callee's typed arms. `n` counts the
  ||| slots: only a region of none is finished.
  data RegionAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> List (Heading r) -> Nat -> Type where
    RNil : RegionAtoms {r} renv cenv start start Z
    RAtom : RegionAtoms {r} renv cenv start mid n -> (h : Heading r) -> Atom renv cenv h -> RegionAtoms renv cenv start (h :: mid) n
    RBuiltin : RegionAtoms {r} renv cenv start mid n -> (h : Heading r) -> Builtin mid f -> (0 _ : builtinHeading f = h)
            -> RegionAtoms renv cenv start (h :: mid) n
    RSet : RegionAtoms {r} renv cenv start mid n -> (l : Heading r) -> SetRel renv cenv l -> RegionAtoms renv cenv start (l :: mid) n
    ||| A correlated set: a bound query whose arguments read the atoms before it, its rows over those atoms' rows (`mid`),
    ||| one set of rows per binding of them: a dependent join (LATERAL) of the row so far over it, never a let.
    RLateral : {mid : List (Heading r)} -> RegionAtoms {r} renv cenv start mid n -> (l : Heading r) -> Rel renv mid l
            -> RegionAtoms renv cenv start (l :: mid) n
    RSlot : RegionAtoms {r} renv cenv start mid n -> (hq : Heading r) -> Slot renv mid hq
         -> RegionAtoms renv cenv start (hq :: mid) (S n)

  ||| A callee arm's head as its reader reads it: the term of each attribute of the callee's heading `hq`, over the arm's
  ||| region, or over its binding row `b` (projected from the region), with the arm's correlated conjuncts over that row.
  data ArmHead : List (Heading r) -> List (Heading r) -> Heading r -> Type where
    HeadOverRegion : Proj {r} out (attributes hq) -> ArmHead renv out hq
    HeadOverRow : (b : Heading r) -> Proj {r} out (attributes b) -> List (Correlation {r} renv [] b) -> Proj (b :: []) (attributes hq)
               -> ArmHead renv out hq

  ||| A callee's arm, typed at its own node: its scalar parameters typed leaves at their declared types, its relation
  ||| parameters their own rows, over no correlation row, its region holding no slot (its own callees placed in it).
  data Arm : List (Heading r) -> Heading r -> Type where
    MkArm : (out : List (Heading r)) -> RegionAtoms {r} renv [] [] out Z -> List (List (Expr out TyBool)) -> List (Expr out TyBool)
         -> ArmHead renv out hq -> Arm renv hq

  ||| A slot's callee and its reader's arguments: the callee's arms; its scalar arguments, each typed at its parameter's
  ||| declared type over the atoms before the slot (`mid`); the reader's rows for its relation parameters; and the node,
  ||| the name and the subject (as a leaf's refusal names it) of the callee.
  data Slot : List (Heading r) -> List (Heading r) -> Heading r -> Type where
    MkSlot : NonEmpty (Arm {r} renv hq) -> List (Name, AnyExpr {r} mid) -> List (RowsArg renv) -> JsonPath -> Name -> RuleSubject
          -> Slot renv mid hq

||| A rule typed over its region, its head's heading not yet fixed: its atoms (`slots` of them a callee's place), each
||| atom's bindings as equality conjuncts (one list per atom, in the rule's order), its plain conjuncts and its head.
||| Every term is typed once, at its node; finishRegion builds the relation from these parts alone.
record TypedRegion {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (slots : Nat) where
  constructor MkTypedRegion
  regionOut : List (Heading r)
  regionAtoms : RegionAtoms {r} renv cenv cenv regionOut slots
  bindingsByAtom : List (List (Expr {r} regionOut TyBool))
  plainConjuncts : List (Expr {r} regionOut TyBool)
  regionHead : TypedHead {r} renv cenv regionOut

regionCount : RegionAtoms {r} renv cenv start out n -> Nat
regionCount RNil = Z
regionCount (RAtom rest _ _) = S (regionCount rest)
regionCount (RBuiltin rest _ _ _) = S (regionCount rest)
regionCount (RSet rest _ _) = S (regionCount rest)
regionCount (RLateral rest _ _) = S (regionCount rest)
regionCount (RSlot rest _ _) = S (regionCount rest)

-- The start rows (a region's correlation rows) under its atoms.
startThin : RegionAtoms {r} renv cenv start out n -> Thin start out
startThin RNil = ThinId
startThin (RAtom rest _ _) = Drop (startThin rest)
startThin (RBuiltin rest _ _ _) = Drop (startThin rest)
startThin (RSet rest _ _) = Drop (startThin rest)
startThin (RLateral rest _ _) = Drop (startThin rest)
startThin (RSlot rest _ _) = Drop (startThin rest)

thinNilOf : (xs : List (Heading r)) -> Thin [] xs
thinNilOf [] = ThinId
thinNilOf (_ :: xs) = Drop (thinNilOf xs)

thinComp : Thin xs ys -> Thin ys zs -> Thin xs zs
thinComp t ThinId = t
thinComp t (Drop u) = Drop (thinComp t u)
thinComp ThinId (Keep u) = Keep u
thinComp (Keep t) (Keep u) = Keep (thinComp t u)
thinComp (Drop t) (Keep u) = Drop (thinComp t u)

builtinName : Builtin {r} ctx f -> String
builtinName (BRest _ _) = "rest"
builtinName (BSplit _ _) = "split"
builtinName (BSplitLast _ _) = "splitLast"
builtinName (BTokens _) = "tokens"
builtinName (BSeries _ _) = "series"
builtinName (BSumArm _ _ _ _ g _) = g

-- What each atom of a region reads, in the rule's order, as a refusal names it: a set read as its let (`self`), a slot
-- as its callee.
regionSubjects : SchemaName -> RegionAtoms {r} renv cenv start out n -> List RuleSubject
regionSubjects _ RNil = []
regionSubjects layer (RAtom rest _ a) = regionSubjects layer rest ++ [atomSubject layer a]
regionSubjects layer (RBuiltin rest _ b _) = regionSubjects layer rest ++ [OfLocal layer (builtinName b)]
regionSubjects layer (RSet rest _ _) = regionSubjects layer rest ++ [OfLocal layer "self"]
regionSubjects layer (RLateral rest _ _) = regionSubjects layer rest ++ [OfLocal layer "self"]
regionSubjects layer (RSlot rest _ (MkSlot _ _ _ _ _ q)) = regionSubjects layer rest ++ [q]

||| A region's last slot: the atoms before it, its callee, and the atoms after it (none of them a slot).
data Split : List (Heading r) -> List (Heading r) -> List (Heading r) -> List (Heading r) -> Nat -> Type where
  MkSplit : (mid : List (Heading r)) -> (hq : Heading r) -> RegionAtoms {r} renv cenv start mid n -> Slot renv mid hq
         -> RegionAtoms renv cenv (hq :: mid) out Z -> Split renv cenv start out n

splitLast : (out : List (Heading r)) -> RegionAtoms {r} renv cenv start out (S n) -> Split renv cenv start out n
splitLast (_ :: mid) (RSlot rest hq slot) = MkSplit mid hq rest slot RNil
splitLast (_ :: o) (RAtom rest h a) = case splitLast o rest of
  MkSplit mid hq pre slot suf => MkSplit mid hq pre slot (RAtom suf h a)
splitLast (_ :: o) (RBuiltin rest h b prf) = case splitLast o rest of
  MkSplit mid hq pre slot suf => MkSplit mid hq pre slot (RBuiltin suf h b prf)
splitLast (_ :: o) (RSet rest l set) = case splitLast o rest of
  MkSplit mid hq pre slot suf => MkSplit mid hq pre slot (RSet suf l set)
splitLast (_ :: o) (RLateral rest l q) = case splitLast o rest of
  MkSplit mid hq pre slot suf => MkSplit mid hq pre slot (RLateral suf l q)

||| A relation its form proves a set, read as one.
setProof : (x : SetOrBag) -> Lookup (x = SetHead)
setProof SetHead = Found Refl
setProof BagHead = Missing

||| A relation its form proves a set, read as one: an instantiated or strengthened set keeps its form.
asSet : (q : Rel {r} renv cenv h) -> Outcome (SetRel renv cenv h)
asSet q = case setProof (rowsOf q) of
  Found prf => Done (MkSetRel q prf)
  Missing => ice (Unproduced ShapeBag WholeInstallation)

||| An arm's set placed into its reader: instantiated over the atoms before the slot (its parameters the reader's
||| arguments, its relation parameters the reader's rows), then read over the correlation rows alone, as a set is bound
||| before the region: one an argument makes read an atom of the rule is refused (`no`).
placeSet : (cenv : List (Heading r)) -> (mid : List (Heading r)) -> Thin cenv mid -> ParamSub {r} mid -> List (RowsArg renv) -> Refusal
        -> SetRel {r} renv [] l -> Outcome (SetRel renv cenv l)
placeSet cenv mid tc ps rows no set =
  case strengthenRel (Thinned tc) (instRel ThinId (SubstThin (thinNilOf mid)) ps (rowsSubOf rows) set.setRel) of
    StrongRel q => asSet q
    RelReadsDropped => Refused (MkNonEmpty no [])

||| An arm's atoms placed after the atoms before its slot (`mid`): each atom over the reader's correlation rows (its
||| relation parameters the reader's rows), each builtin over the placed atoms before it (its parameters the reader's
||| arguments), each set placed (placeSet); with the thinnings of the arm's rows and of `mid` into the placed ones.
record Placed {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (mid : List (Heading r)) (outA : List (Heading r)) (n : Nat) where
  constructor MkPlaced
  placedOut : List (Heading r)
  placedAtoms : RegionAtoms {r} renv cenv cenv placedOut n
  armThin : Thin outA placedOut
  prefixThin : Thin mid placedOut

placeArm : (cenv : List (Heading r)) -> (mid : List (Heading r)) -> RegionAtoms {r} renv cenv cenv mid n -> ParamSub mid
        -> List (RowsArg renv) -> Refusal -> (outA : List (Heading r)) -> RegionAtoms renv [] [] outA Z
        -> Outcome (Placed renv cenv mid outA n)
placeArm cenv mid pre ps rows no _ RNil = Done (MkPlaced mid pre (thinNilOf mid) ThinId)
placeArm cenv mid pre ps rows no (_ :: o) (RAtom rest h a) =
  mapOutcome (\(MkPlaced po pa ta tp) =>
               MkPlaced (h :: po) (RAtom pa h (instAtom ThinId (SubstThin (thinNilOf cenv)) NoParams (rowsSubOf rows) a)) (Keep ta) (Drop tp))
    (placeArm cenv mid pre ps rows no o rest)
placeArm cenv mid pre ps rows no (_ :: o) (RBuiltin rest h b prf) =
  mapOutcome (\(MkPlaced po pa ta tp) =>
               MkPlaced (h :: po) (RBuiltin pa h (instBuiltin (SubstThin ta) (thinParamSub tp ps) b) prf) (Keep ta) (Drop tp))
    (placeArm cenv mid pre ps rows no o rest)
placeArm cenv mid pre ps rows no (_ :: o) (RSet rest l set) =
  mapOutcome (\(MkPlaced po pa ta tp, set') => MkPlaced (l :: po) (RSet pa l set') (Keep ta) (Drop tp))
    (both (placeArm cenv mid pre ps rows no o rest) (placeSet cenv mid (startThin pre) ps rows no set))
placeArm cenv mid pre ps rows no (_ :: o) (RLateral rest l q) =
  mapOutcome (\(MkPlaced po pa ta tp) =>
               MkPlaced (l :: po) (RLateral pa l (instRel ThinId (SubstThin ta) (thinParamSub tp ps) (rowsSubOf rows) q)) (Keep ta) (Drop tp))
    (placeArm cenv mid pre ps rows no o rest)

||| The atoms after a slot placed again over the placed atoms: each builtin's terms read the slot's row through `s0`
||| (the arm's terms for the callee's attributes); with the substitution of the reader's rows into the merged ones and
||| the thinning of the placed rows into them.
record Resnocked {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (outR : List (Heading r)) (outP : List (Heading r)) (n : Nat) where
  constructor MkResnocked
  mergedOut : List (Heading r)
  mergedAtoms : RegionAtoms {r} renv cenv cenv mergedOut n
  readerRows : Subst outR mergedOut
  lifted : Thin outP mergedOut

resnoc : (outP : List (Heading r)) -> RegionAtoms {r} renv cenv cenv outP n -> Subst (hq :: mid) outP -> (outS : List (Heading r))
      -> RegionAtoms renv cenv (hq :: mid) outS Z -> Resnocked renv cenv outS outP n
resnoc outP acc s0 _ RNil = MkResnocked outP acc s0 ThinId
resnoc outP acc s0 (_ :: o) (RAtom rest h a) = case resnoc outP acc s0 o rest of
  MkResnocked mo ma ms ml => MkResnocked (h :: mo) (RAtom ma h a) (SubstKeep ms) (Drop ml)
resnoc outP acc s0 (_ :: o) (RBuiltin rest h b prf) = case resnoc outP acc s0 o rest of
  MkResnocked mo ma ms ml => MkResnocked (h :: mo) (RBuiltin ma h (substBuiltin ms b) prf) (SubstKeep ms) (Drop ml)
resnoc outP acc s0 (_ :: o) (RSet rest l set) = case resnoc outP acc s0 o rest of
  MkResnocked mo ma ms ml => MkResnocked (l :: mo) (RSet ma l set) (SubstKeep ms) (Drop ml)
resnoc outP acc s0 (_ :: o) (RLateral rest l q) = case resnoc outP acc s0 o rest of
  MkResnocked mo ma ms ml => MkResnocked (l :: mo) (RLateral ma l (instRel ThinId ms NoParams NoRows q)) (SubstKeep ms) (Drop ml)

||| A region's binding row: its heading (every atom's attributes at their places), the region's projection onto it, and
||| the region's rows read from it (atom i's attribute `j` its column `Positional i j`).
record BindingRowOf {0 r : Roster} (cenv : List (Heading r)) (out : List (Heading r)) where
  constructor MkBindingRowOf
  bRow : Heading r
  bProj : Proj {r} out (attributes bRow)
  fromRow : Subst out (bRow :: cenv)

-- Atom i's columns (heading h), each read from the binding row `b` (row 0) at its place.
fromBindingRow : (b : Heading r) -> Nat -> (h : Heading r) -> Outcome (Proj {r} (b :: cenv) (attributes h))
fromBindingRow b i h = projFrom (attributes h) (concatMap (\(j, f) => case lookupColNamed b (Positional i j) of
    ColFound t c => [(attributeName f, MkAnyExpr t (ECol (MkRowIx Z Refl) c))]
    ColMissing => []) (indexed (attributes h)))

rowsFromBinding : (b : Heading r) -> (out : List (Heading r)) -> RegionAtoms {r} renv cenv cenv out n -> Outcome (Subst out (b :: cenv))
rowsFromBinding b _ RNil = Done (SubstThin (Drop ThinId))
rowsFromBinding b (_ :: o) (RAtom rest h _) =
  mapOutcome (\(p, s) => SubstRow p s) (both (fromBindingRow b (regionCount rest) h) (rowsFromBinding b o rest))
rowsFromBinding b (_ :: o) (RBuiltin rest h _ _) =
  mapOutcome (\(p, s) => SubstRow p s) (both (fromBindingRow b (regionCount rest) h) (rowsFromBinding b o rest))
rowsFromBinding b (_ :: o) (RSet rest l _) =
  mapOutcome (\(p, s) => SubstRow p s) (both (fromBindingRow b (regionCount rest) l) (rowsFromBinding b o rest))
rowsFromBinding b (_ :: o) (RLateral rest l _) =
  mapOutcome (\(p, s) => SubstRow p s) (both (fromBindingRow b (regionCount rest) l) (rowsFromBinding b o rest))
rowsFromBinding b (_ :: o) (RSlot rest hq _) =
  mapOutcome (\(p, s) => SubstRow p s) (both (fromBindingRow b (regionCount rest) hq) (rowsFromBinding b o rest))

bindingRowOver : {s : CheckedSchema} -> {0 renv : List (Heading (rosterOf (envOf s)))} -> Env s -> (cenv : List (Heading (rosterOf (envOf s)))) -> (out : List (Heading (rosterOf (envOf s))))
              -> RegionAtoms {r = rosterOf (envOf s)} renv cenv cenv out n -> Outcome (BindingRowOf cenv out)
bindingRowOver env cenv out atoms =
  let rs = regionRows out (regionCount atoms) in
  andThen (bindingOf env (map (\(_, i, h) => (i, h)) rs)) (\b =>
  andThen (projFrom (attributes b) (concatMap (\(r, i, _) => placedColumns out r i) rs)) (\pb =>
  mapOutcome (MkBindingRowOf b pb) (rowsFromBinding b out atoms)))

substItem : Subst xs ys -> HeadItem {r} xs -> HeadItem ys
substItem s (KeyItem n (MkAnyExpr t e)) = KeyItem n (MkAnyExpr t (substExpr s e))
substItem _ (CountItem n out isCount) = CountItem n out isCount
substItem s (AggItem n fn rt e typing) = AggItem n fn rt (substExpr s e) typing

moveCorrelation : Subst (b :: c) (b' :: c') -> ParamSub (b' :: c') -> RowsSub renv (b' :: c') -> Correlation {r} renv c b
               -> Correlation renv c' b'
moveCorrelation s ps rs (MkCorrelation k h inner) = MkCorrelation k h (instRel ThinId s ps rs inner)

moveMark : Subst (b :: c) (b' :: c') -> ParamSub (b' :: c') -> RowsSub renv (b' :: c') -> Mark {r} renv c b -> Mark renv c' b'
moveMark s ps rs (MkMark h inner) = MkMark h (instRel ThinId s ps rs inner)

||| A reader's head moved to the merged region's binding row `b`: its marks, its heads over `b` as they mark it, and its
||| correlated conjuncts.
data Moved : List (Heading r) -> List (Heading r) -> Heading r -> Type where
  MkMoved : Marks {r} renv cenv b b' -> List (HeadItem {r} (b' :: cenv)) -> List (Correlation {r} renv cenv b) -> Moved renv cenv b

||| A projection's terms, each by its attribute's name.
projNamed : (fs : List (Attribute r)) -> Proj {r} ctx fs -> List (AttrName, AnyExpr {r} ctx)
projNamed [] ProjNil = []
projNamed (f :: fs) (ProjCons e rest) = (attributeName f, MkAnyExpr (attributeTy f) e) :: projNamed fs rest

||| Marks `j` .. `j + k - 1` of a marked row of `from` atoms, each read from row 0, the marked row of `to` atoms.
markCols : (bM : Heading r) -> (from : Nat) -> (to : Nat) -> (j : Nat) -> (k : Nat) -> List (AttrName, AnyExpr {r} (bM :: cenv))
markCols _ _ _ _ Z = []
markCols bM from to j (S k) = (case lookupColNamed bM (Positional (to + j) 0) of
    ColFound t c => [(Positional (from + j) 0, MkAnyExpr t (ECol (MkRowIx Z Refl) c))]
    ColMissing => []) ++ markCols bM from to (S j) k

-- The arm's term for each attribute of its callee's heading, over the placed rows.
armProjection : (outP : List (Heading r)) -> Thin outA outP -> ParamSub {r} outP -> ArmHead renv outA hq -> Proj outP (attributes hq)
armProjection _ ta ps (HeadOverRegion p) = instProj (SubstThin ta) ps p
armProjection outP ta ps (HeadOverRow _ pb _ p) = instProj (SubstRow (thinProj ta pb) (SubstThin (thinNilOf outP))) ps p

-- The merged region's head: the reader's over the region, where neither side has a correlated conjunct or a mark; else
-- over the merged atoms' binding row, the reader's correlated conjuncts then the arm's moved to it, the reader's marks
-- moved to it beside the merged atoms (an arm states none: a callee whose head states a mark is bound as a set).
mergedHead : {s : CheckedSchema} -> {0 renv, outR, outA : List (Heading (rosterOf (envOf s)))} -> {0 hq : Heading (rosterOf (envOf s))} -> Env s -> (cenv : List (Heading (rosterOf (envOf s)))) -> (outM : List (Heading (rosterOf (envOf s))))
          -> RegionAtoms {r = rosterOf (envOf s)} renv cenv cenv outM n -> Subst outR outM -> Thin outA outM -> ParamSub outM
          -> List (RowsArg renv) -> TypedHead renv cenv outR -> ArmHead renv outA hq -> Outcome (TypedHead renv cenv outM)
mergedHead _ _ _ _ sR _ _ _ (OverRegion items) (HeadOverRegion _) = Done (OverRegion (map (substItem sR) items))
mergedHead env cenv outM atomsM sR thA psM rows headR headA =
  andThen (bindingRowOver env cenv outM atomsM) (\(MkBindingRowOf b pb up) =>
    let psB = MkParamSub (\n, t => mapLookup (substExpr up) (argOf psM n t)) in
    mapOutcome (\(MkMoved marks items corrR) => OverRow b pb (corrR ++ armSide b up psB headA) marks items)
      (readerSide b up headR))
  where
    readerSide : (b : Heading (rosterOf (envOf s))) -> Subst outM (b :: cenv) -> TypedHead renv cenv outR -> Outcome (Moved renv cenv b)
    readerSide _ up (OverRegion items) = Done (MkMoved NoMarks (map (\i => substItem up (substItem sR i)) items) [])
    readerSide _ up (OverRow _ pbR corr NoMarks items) =
      let sB = SubstRow (substProj up (substProj sR pbR)) (SubstThin (Drop ThinId)) in
      Done (MkMoved NoMarks (map (substItem sB) items) (map (moveCorrelation sB NoParams NoRows) corr))
    readerSide b up (OverRow bR pbR corr (SomeMarks atomsR ms bR') items) =
      let sB = SubstRow (substProj up (substProj sR pbR)) (SubstThin (Drop ThinId))
          atomsM' = regionCount atomsM
          k = length (forget ms) in
      andThen (markedRow (OfLocal (envLayer env) "binding") b atomsM' k) (\bM' =>
      andThen (rowByName b bM') (\toM =>
      andThen (projFrom (attributes bR') (projNamed (attributes bR) (substProj toM (substProj up (substProj sR pbR))) ++ markCols bM' atomsR atomsM' Z k)) (\pM =>
        let sM = SubstRow pM (SubstThin (Drop ThinId)) in
        Done (MkMoved (SomeMarks atomsM' (map (moveMark sB NoParams NoRows) ms) bM') (map (substItem sM) items)
                      (map (moveCorrelation sB NoParams NoRows) corr)))))
    armSide : (b : Heading (rosterOf (envOf s))) -> Subst outM (b :: cenv) -> ParamSub (b :: cenv) -> ArmHead renv outA hq
           -> List (Correlation renv cenv b)
    armSide _ _ _ (HeadOverRegion _) = []
    armSide b up psB (HeadOverRow _ pbA corr _) =
      map (moveCorrelation (SubstRow (substProj up (thinProj thA pbA)) (SubstThin (thinNilOf (b :: cenv)))) psB (rowsSubOf rows)) corr

||| A region with its last slot filled by one arm of its callee, in the order a rule unfolded through its callee's
||| arm states its parts (so the built relation, and its SQL, are that rule's): the atoms before the slot, the arm's
||| atoms, the atoms after it; each atom's bindings in that order; the region's plain conjuncts, then the arm's, then
||| the slot's bindings (each its column equal to the reader's term); every reader term reading the slot's attribute `a`
||| reading the arm's term for `a`, and every arm term its parameters the reader's arguments.
mergeArm : {s : CheckedSchema} -> {0 renv : List (Heading (rosterOf (envOf s)))} -> {0 hq : Heading (rosterOf (envOf s))} -> Env s -> (cenv : List (Heading (rosterOf (envOf s)))) -> (outR : List (Heading (rosterOf (envOf s))))
        -> List (List (Expr outR TyBool)) -> List (Expr outR TyBool) -> TypedHead renv cenv outR
        -> (mid : List (Heading (rosterOf (envOf s)))) -> RegionAtoms {r = rosterOf (envOf s)} renv cenv cenv mid n
        -> List (Name, AnyExpr mid) -> List (RowsArg renv) -> Refusal -> RegionAtoms renv cenv (hq :: mid) outR Z
        -> Arm renv hq -> Outcome (TypedRegion renv cenv n)
mergeArm env cenv outR bsR csR headR mid pre args rows no suf (MkArm outA atomsA bsA csA headA) =
  let ps = paramSubOf args
      k = regionCount pre in
  andThen (placeArm cenv mid pre ps rows no outA atomsA) (\(MkPlaced outP atomsP thA tP) =>
    case resnoc outP atomsP (SubstRow (armProjection outP thA (thinParamSub tP ps) headA) (SubstThin tP)) outR suf of
      MkResnocked outM atomsM sR lift =>
        let thAM = thinComp thA lift
            psM = thinParamSub (thinComp tP lift) ps
            armTerms = instList (SubstThin thAM) psM
            readerTerms = substList sR
            slotBindings = concat (take 1 (drop k bsR))
            bsM = map readerTerms (take k bsR) ++ map armTerms bsA ++ map readerTerms (drop (S k) bsR)
            csM = readerTerms csR ++ armTerms csA ++ readerTerms slotBindings in
        mapOutcome (MkTypedRegion outM atomsM bsM csM) (mergedHead env cenv outM atomsM sR thAM psM rows headR headA))

neGather : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
neGather f (MkNonEmpty x xs) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (both (f x) (gatherAll f xs))

||| A region's last slot filled by each arm of its callee, in the arms' order.
expandSlot : {s : CheckedSchema} -> {0 renv : List (Heading (rosterOf (envOf s)))} -> Env s -> (cenv : List (Heading (rosterOf (envOf s)))) -> TypedRegion {r = rosterOf (envOf s)} renv cenv (S n)
          -> Outcome (NonEmpty (TypedRegion renv cenv n))
expandSlot env cenv (MkTypedRegion outR atomsR bsR csR headR) = case splitLast outR atomsR of
  MkSplit mid hq pre (MkSlot arms args rows at q _) suf =>
    neGather (mergeArm env cenv outR bsR csR headR mid pre args rows (refuseAt at (BoundQueryRefused q (faultOf (startThin pre) args))) suf) arms
  where
    dropped : Strengthened xs t -> Bool
    dropped ReadsDropped = True
    dropped (Strong _) = False
    -- the first argument reading an atom of the rule (a set placed with it reads one)
    faultOf : Thin c m -> List (Name, AnyExpr {r = rosterOf (envOf s)} m) -> BoundQueryFault
    faultOf _ [] = ReadsItself
    faultOf t ((p, MkAnyExpr _ e) :: rest) = if dropped (strengthenExpr (Thinned t) e) then ArgumentReadsItsAtom p else faultOf t rest

||| A typed region with every slot filled, a region per combination of its callees' arms: the last slot's arms
||| outermost, as a description's unfolding wrote them (each rule so far, then each arm).
expandAll : {s : CheckedSchema} -> {0 renv : List (Heading (rosterOf (envOf s)))} -> Env s -> (cenv : List (Heading (rosterOf (envOf s)))) -> (n : Nat) -> TypedRegion {r = rosterOf (envOf s)} renv cenv n
         -> Outcome (NonEmpty (TypedRegion renv cenv Z))
expandAll _ _ Z t = Done (MkNonEmpty t [])
expandAll env cenv (S k) t = andThen (expandSlot env cenv t) (\ts => mapOutcome neConcat (neGather (expandAll env cenv k) ts))

||| A region's sets in its atoms' order, each a let around the next (the first outermost), each typed over the relation
||| environment `renv` and moved under the sets before it.
data SetLets : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  NoSets : SetLets {r} renv renv cenv
  SetLet : SetLets {r} renv mid cenv -> Thin renv mid -> SetRel renv cenv l -> SetLets renv (l :: mid) cenv

record Lowered {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (out : List (Heading r)) where
  constructor MkLowered
  lowEnv : List (Heading r)
  lowSets : SetLets {r} renv lowEnv cenv
  lowThin : Thin renv lowEnv
  lowAtoms : Atoms {r} lowEnv cenv out

||| The atoms from a region's first correlated set on, each over the rows before it: a correlated set its rows; an atom,
||| a builtin or a set its own one-atom region over those rows. Each is a dependent join of the row so far over it
||| (decorrelation makes one that reads nothing of the row a product).
data Steps : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  NoSteps : Steps {r} renv pre pre
  Step : Steps {r} renv pre mid -> (l : Heading r) -> Rel renv mid l -> Steps renv pre (l :: mid)

stepCount : Steps {r} renv pre out -> Nat
stepCount NoSteps = Z
stepCount (Step ss _ _) = S (stepCount ss)

stepsThin : Steps {r} renv pre out -> Thin pre out
stepsThin NoSteps = ThinId
stepsThin (Step ss _ _) = Drop (stepsThin ss)

||| A finished region's atoms lowered: each set read as its let, every atom under the sets before it; or, where the
||| region holds a correlated set, the atoms before the first one (their region, lowered) and the steps from it on.
data LowRegion : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  LowAtoms : Lowered {r} renv cenv out -> LowRegion renv cenv out
  LowSteps : (pre : List (Heading r)) -> RegionAtoms {r} renv cenv cenv pre Z -> Lowered renv cenv pre -> Steps renv pre out
          -> LowRegion renv cenv out

lowerRegion : (renv : List (Heading r)) -> RegionAtoms {r} renv cenv cenv out Z -> LowRegion renv cenv out
lowerRegion renv RNil = LowAtoms (MkLowered renv NoSets ThinId AtomsNil)
lowerRegion renv (RAtom rest h a) = case lowerRegion renv rest of
  LowAtoms (MkLowered e sets t as) => LowAtoms (MkLowered e sets t (AtomsSnoc as (letsAtom t a)))
  LowSteps pre pa low ss =>
    LowSteps pre pa low (Step ss h (mkJoin h (AtomsSnoc AtomsNil (instAtom ThinId (SubstThin (startThin rest)) NoParams NoRows a)) [] (identityProj h) BagHead))
lowerRegion renv (RBuiltin rest h b prf) = case lowerRegion renv rest of
  LowAtoms (MkLowered e sets t as) => LowAtoms (MkLowered e sets t (AtomsBuiltin as b prf))
  LowSteps pre pa low ss => LowSteps pre pa low (Step ss h (mkJoin h (AtomsBuiltin AtomsNil b prf) [] (identityProj h) BagHead))
lowerRegion renv (RSet rest l set) = case lowerRegion renv rest of
  LowAtoms (MkLowered e sets t as) =>
    LowAtoms (MkLowered (l :: e) (SetLet sets t set) (Drop t) (AtomsSnoc (letsAtoms (Drop ThinId) as) (AtomLet l (MkLetIx 0 Refl))))
  LowSteps pre pa low ss => LowSteps pre pa low (Step ss l (instRel ThinId (SubstThin (startThin rest)) NoParams NoRows set.setRel))
lowerRegion renv (RLateral {mid} rest l q) = case lowerRegion renv rest of
  LowAtoms low => LowSteps mid rest low (Step NoSteps l q)
  LowSteps pre pa low ss => LowSteps pre pa low (Step ss l q)

wrapSets : SetLets {r} renv renv' cenv -> Rel renv' cenv h -> Rel renv cenv h
wrapSets NoSets body = body
wrapSets (SetLet sets t set) body = wrapSets sets (mkLet (thinLets t set.setRel) body)

0 wrapSetsRows : (sets : SetLets {r} renv renv' cenv) -> (body : Rel renv' cenv h) -> rowsOf (wrapSets sets body) = rowsOf body
wrapSetsRows NoSets _ = Refl
wrapSetsRows (SetLet sets t set) body = wrapSetsRows sets (mkLet (thinLets t set.setRel) body)

letsCorrelation : Thin renv renv' -> Correlation {r} renv cenv b -> Correlation renv' cenv b
letsCorrelation t (MkCorrelation k h inner) = MkCorrelation k h (thinLets t inner)

letsMarks : Thin renv renv' -> Marks {r} renv cenv b b' -> Marks renv' cenv b b'
letsMarks _ NoMarks = NoMarks
letsMarks t (SomeMarks n ms b') = SomeMarks n (map (\(MkMark h inner) => MkMark h (thinLets t inner)) ms) b'

||| The marked row a head's marks give its binding row.
markedOf : (b : Heading r) -> Marks {r} renv cenv b b' -> HeadingOf b'
markedOf b NoMarks = MkHeadingOf b
markedOf _ (SomeMarks _ _ b') = MkHeadingOf b'

||| The current relation (the binding row `b` under its correlated conjuncts) marked by each mark in turn: mark j a
||| dependent join (DMark) of the row so far over the mark's inner side, its output that row and the mark's boolean,
||| `Positional (atoms + j) 0`.
markChain : {s : CheckedSchema} -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 b' : Heading (rosterOf (envOf s))} -> Env s -> (b : Heading (rosterOf (envOf s))) -> Rel {r = rosterOf (envOf s)} renv cenv b
         -> Marks renv cenv b b' -> Outcome (Rel renv cenv b')
markChain _ _ cur NoMarks = Done cur
markChain env b cur (SomeMarks atoms (m ::: ms) b') = go Z b cur (m :: ms)
  where
    q : RuleSubject
    q = OfLocal (envLayer env) "binding"
    -- the marked row so far's columns from row 1 and mark j's from row 0, the mark's own
    markedCols : (bj : Heading (rosterOf (envOf s))) -> Nat -> List (AttrName, AnyExpr {r = rosterOf (envOf s)} (Rel.markRow :: bj :: cenv))
    markedCols bj j =
      concatMap (\f => case lookupColNamed bj (attributeName f) of
                         ColFound t c => [(attributeName f, MkAnyExpr t (ECol (MkRowIx 1 Refl) c))]
                         ColMissing => []) (attributes bj)
      ++ (case lookupColNamed Rel.markRow (Positional 0 0) of
            ColFound t c => [(Positional (atoms + j) 0, MkAnyExpr t (ECol (MkRowIx Z Refl) c))]
            ColMissing => [])
    go : Nat -> (bj : Heading (rosterOf (envOf s))) -> Rel renv cenv bj -> List (Mark renv cenv b) -> Outcome (Rel renv cenv b')
    go _ bj curj [] = case decEq bj b' of
      Yes Refl => Done curj
      No _ => ice (Mistyping (TwoHeadings WholeInstallation))
    go j bj curj (MkMark _ inner :: rest) =
      andThen (markedRow q b atoms (S j)) (\bj1 =>
      andThen (rowByName b bj) (\toJ =>
      andThen (projFrom (attributes bj1) (markedCols bj j)) (\p =>
        go (S j) bj1 (mkDJoin DMark curj (instRel ThinId toJ NoParams NoRows inner) (MarkOut bj1 p)) rest)))

||| The rows of a stepped region read from a row `bt` holding every atom's attributes at its place (`Positional i j`):
||| the atoms before the first step (rowsFromBinding), then each step's.
rowsOfSteps : (bt : Heading r) -> (pre : List (Heading r)) -> RegionAtoms {r} renv cenv cenv pre Z -> Steps renv pre mid -> Outcome (Subst mid (bt :: cenv))
rowsOfSteps bt pre pa NoSteps = rowsFromBinding bt pre pa
rowsOfSteps bt pre pa (Step ss l _) =
  mapOutcome (\(p, s) => SubstRow p s) (both (fromBindingRow bt (regionCount pa + stepCount ss) l) (rowsOfSteps bt pre pa ss))

||| The conjuncts reading only the rows `pre` (moved there), and the others.
splitConj : Thin pre out -> List (Expr {r} out TyBool) -> (List (Expr pre TyBool), List (Expr out TyBool))
splitConj _ [] = ([], [])
splitConj t (c :: cs) = let (ls, rs) = splitConj t cs in case strengthenExpr (Thinned t) c of
  Strong c' => (c' :: ls, rs)
  ReadsDropped => (ls, c :: rs)

mutual
  -- Whether a conjunct can be pushed into a correlated step without moving a declared function call or a clock stamp.
  isTotalPushExpr : Expr {r} ctx tp -> Bool
  isTotalPushExpr (ECol _ _) = True
  isTotalPushExpr (EParam _ _) = True
  isTotalPushExpr (EClaim _) = True
  isTotalPushExpr (ELit _ _) = True
  isTotalPushExpr ETransactionTime = True
  isTotalPushExpr (EStamp _ _ _) = False
  isTotalPushExpr (EApply _ args) = isTotalPushArgs args
  isTotalPushExpr (ECall _ _ _) = False
  isTotalPushExpr (EAnd a b rs) = andB (isTotalPushExpr a) (andB (isTotalPushExpr b) (isTotalPushList rs))
  isTotalPushExpr (EOr a b rs) = andB (isTotalPushExpr a) (andB (isTotalPushExpr b) (isTotalPushList rs))
  isTotalPushExpr (ENot a) = isTotalPushExpr a
  isTotalPushExpr (ECond c a b) = andB (isTotalPushExpr c) (andB (isTotalPushExpr a) (isTotalPushExpr b))
  isTotalPushExpr (EIn a _ _) = isTotalPushExpr a
  isTotalPushExpr (ESumTag _ a) = isTotalPushExpr a
  isTotalPushExpr (ESumField a _ _ _) = isTotalPushExpr a
  isTotalPushExpr (ESumMake _ _ args) = isTotalPushNamed args
  isTotalPushExpr (ECases a c cs) = andB (isTotalPushExpr a) (andB (isTotalPushCase c) (isTotalPushCases cs))

  isTotalPushArgs : Args {r} ctx ts -> Bool
  isTotalPushArgs ArgNil = True
  isTotalPushArgs (ArgCons e rest) = andB (isTotalPushExpr e) (isTotalPushArgs rest)

  isTotalPushNamed : NamedArgs {r} ctx -> Bool
  isTotalPushNamed NamedNil = True
  isTotalPushNamed (NamedCons _ _ e rest) = andB (isTotalPushExpr e) (isTotalPushNamed rest)

  isTotalPushList : List (Expr {r} ctx TyBool) -> Bool
  isTotalPushList [] = True
  isTotalPushList (e :: es) = andB (isTotalPushExpr e) (isTotalPushList es)

  isTotalPushCase : CaseArm {r} ctx tp -> Bool
  isTotalPushCase (MkCaseArm _ e) = isTotalPushExpr e

  isTotalPushCases : List (CaseArm {r} ctx tp) -> Bool
  isTotalPushCases [] = True
  isTotalPushCases (c :: cs) = andB (isTotalPushCase c) (isTotalPushCases cs)

mutual
  -- Push total predicates over a binding row `b` through semijoins, antijoins, and nested lateral steps into the
  -- binding's base Join and lateral right sides (`σ_P(L ⋉ R) = σ_P(L) ⋉ R`, `σ_P(L ▷ R) = σ_P(L) ▷ R`,
  -- `σ_P(L ⋈_lat R) = σ_{P_L}(L) ⋈_lat σ_{P_R}(R)`).
  pushIntoChain : List (Expr {r} (b :: mid) TyBool) -> Rel {r} renv mid b -> Lookup (Rel {r} renv mid b)
  pushIntoChain cs (Join hd atoms sel p sb _) =
    let s = SubstRow p (SubstThin (atomsThin atoms)) in
    Found (mkJoin hd atoms (sel ++ map (substExpr s) cs) p sb)
  pushIntoChain cs (DJoin DSemi left right SemiOut _) =
    mapLookup (\l' => mkDJoin DSemi l' right SemiOut) (pushIntoChain cs left)
  pushIntoChain cs (DJoin DAnti left right AntiOut _) =
    mapLookup (\l' => mkDJoin DAnti l' right AntiOut) (pushIntoChain cs left)
  pushIntoChain cs (DJoin DInner left right (InnerOut b1 p1) _) =
    let cs' = map (substExpr (SubstRow p1 (SubstThin (Drop (Drop ThinId))))) cs
        (forLeft, forRight) = splitConj (Drop ThinId) cs' in
    case (if null forLeft then Found left else pushIntoChain forLeft left,
          if null forRight then Found right else pushIntoRel forRight right) of
      (Found l', Found r') => Found (mkDJoin DInner l' r' (InnerOut b1 p1))
      _ => Missing
  pushIntoChain cs (Let bound body _) =
    mapLookup (\y' => mkLet bound y') (pushIntoChain cs body)
  pushIntoChain _ _ = Missing

  -- Push total predicates reading row 0 (`l`) and prior rows (`mid`) directly into a correlated step's relation
  -- (`σ_P(π(R)) = π(σ_{P∘π}(R))` for both sets and bags; distributes across FacetUnion arms).
  pushIntoRel : List (Expr {r} (l :: mid) TyBool) -> Rel {r} renv mid l -> Lookup (Rel {r} renv mid l)
  pushIntoRel cs (Join hd atoms sel p sb _) =
    let s = SubstRow p (SubstThin (atomsThin atoms)) in
    Found (mkJoin hd atoms (sel ++ map (substExpr s) cs) p sb)
  pushIntoRel cs (FacetUnion a b rest _) = case (pushIntoRel cs a, pushIntoRel cs b, pushIntoArms cs rest) of
    (Found a', Found b', Found rest') => Found (mkFacetUnion a' b' rest')
    _ => Missing
  pushIntoRel cs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) selB projB sb _) _) =
    let csB = map (substExpr (SubstRow projB (SubstThin (Drop ThinId)))) cs in
    case pushIntoChain csB bound of
      Found bound' => Found (mkLet bound' (mkJoin hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) selB projB sb))
      Missing => Found (mkLet bound (mkJoin hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) (selB ++ csB) projB sb))
  pushIntoRel cs (Let bound body _) =
    mapLookup (\y' => mkLet bound y') (pushIntoRel cs body)
  pushIntoRel cs (OrderLimit input (ExactOrder o Unlimited) _) =
    mapLookup (\i' => mkOrderLimit i' (ExactOrder o Unlimited)) (pushIntoRel cs input)
  pushIntoRel _ _ = Missing

  pushIntoArms : List (Expr {r} (l :: mid) TyBool) -> List (Rel {r} renv mid l) -> Lookup (List (Rel {r} renv mid l))
  pushIntoArms _ [] = Found []
  pushIntoArms cs (a :: as) = case (pushIntoRel cs a, pushIntoArms cs as) of
    (Found a', Found as') => Found (a' :: as')
    _ => Missing

-- Push each total conjunct that introduces step `l` (reading `l` and rows before it) into that step's relation so
-- every arm of a factored multi-arm step and every subsequent base-atom step receives its key bindings as local seeks.
pushSteps : Steps {r} renv pre out -> List (Expr {r} out TyBool) -> (Steps renv pre out, List (Expr out TyBool))
pushSteps NoSteps cs = (NoSteps, cs)
pushSteps (Step ss l q) cs =
  let (earlier, here) = splitConj (Drop ThinId) cs
      (pushable, keptHere) = partition isTotalPushExpr here
      (q', remHere) = case pushable of
        [] => (q, keptHere)
        _ => case pushIntoRel pushable q of
               Found q' => (q', keptHere)
               Missing => (q, here)
      (ss', earlier') = pushSteps ss earlier in
  (Step ss' l q', map (thinExpr (Drop ThinId)) earlier' ++ remHere)

||| A stepped region's row so far: its heading (the atoms' attributes at their places, those of the atoms before the
||| first step and of every step so far) and its relation.
record RowSoFar {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkRowSoFar
  rowHeading : Heading r
  rowRel : Rel {r} renv cenv rowHeading

||| The atoms before a region's first step as its binding row's region (`left`, a bag), then each step a dependent join
||| (DInner, LATERAL) of the row so far over the step's rows read under it: its output the row so far beside the step's
||| attributes at its place (`Positional i j`, i the step's atom), so each step reads only the atoms before it, once
||| per binding of them.
stepChain : {s : CheckedSchema} -> {0 renv, renv', out : List (Heading (rosterOf (envOf s)))} -> Env s -> (cenv : List (Heading (rosterOf (envOf s))))
         -> (pre : List (Heading (rosterOf (envOf s)))) -> RegionAtoms {r = rosterOf (envOf s)} renv cenv cenv pre Z -> Thin renv renv' -> RowSoFar renv' cenv
         -> Steps renv pre out
         -> Outcome (RowSoFar renv' cenv)
stepChain _ _ _ _ _ left NoSteps = Done left
stepChain env cenv pre pa t left (Step ss l q) =
  andThen (stepChain env cenv pre pa t left ss) (\(MkRowSoFar bj cur) =>
  let i = regionCount pa + stepCount ss in
  andThen (headingNamed (OfLocal (envLayer env) "binding")
             (attributes bj ++ map (\(j, f) => MkAttribute (Positional i j) (attributeTy f)) (indexed (attributes l)))) (\bj1 =>
  andThen (rowsOfSteps bj pre pa ss) (\sub =>
  andThen (projFrom (attributes bj1) (sofar bj ++ placedColumns (l :: bj :: cenv) 0 i)) (\p =>
    Done (MkRowSoFar bj1 (mkDJoin DInner cur (instRel t sub NoParams NoRows q) (InnerOut bj1 p)))))))
  where
    -- the row so far's columns, from row 1
    sofar : (bj : Heading (rosterOf (envOf s))) -> List (AttrName, AnyExpr {r = rosterOf (envOf s)} (l :: bj :: cenv))
    sofar bj = concatMap (\f => case lookupColNamed bj (attributeName f) of
                                  ColFound tp c => [(attributeName f, MkAnyExpr tp (ECol (MkRowIx 1 Refl) c))]
                                  ColMissing => []) (attributes bj)

||| A head over a region's binding row `b`: its correlated conjuncts, its marks and its terms over the marked row.
record RowHead {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : Heading r) where
  constructor MkRowHead
  {0 marked : Heading r}
  rowCorrelations : List (Correlation {r} renv cenv b)
  rowMarks : Marks renv cenv b marked
  rowItems : List (HeadItem (marked :: cenv))

||| A typed head read over the region's binding row `b` (`fromRow` reading the region's rows from it): a head over the
||| region its terms through `fromRow`; one over the binding row as it is.
overRow : (b : Heading r) -> Subst out (b :: cenv) -> TypedHead {r} renv cenv out -> Outcome (RowHead renv cenv b)
overRow b fromRow (OverRegion items) = Done (MkRowHead [] NoMarks (map (substItem fromRow) items))
overRow b _ (OverRow b0 _ djs marks items) = case decEq b0 b of
  Yes Refl => Done (MkRowHead djs marks items)
  No _ => Internal (MkIce InCheckProgram (Mistyping (TwoHeadings WholeInstallation)))

||| A typed rule holding a correlated set, as a set: the atoms before its first step as one match region of the
||| conjuncts reading only them (a bag of their binding row), each step a dependent join over the row so far
||| (stepChain), then its correlated conjuncts' and its marks' dependent joins, let-bound under the head, whose region
||| reads the joined row by its let and states every other conjunct; the region's sets let-bound around it.
finishStepped : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
             -> (Target (rosterOf (envOf s))) -> (out : List (Heading (rosterOf (envOf s)))) -> RegionAtoms {r = rosterOf (envOf s)} renv cenv cenv out Z
             -> List (Expr out TyBool) -> TypedHead renv cenv out -> (pre : List (Heading (rosterOf (envOf s)))) -> RegionAtoms renv cenv cenv pre Z
             -> Lowered renv cenv pre -> Steps renv pre out
             -> Outcome (SetOut renv cenv)
finishStepped env renv cenv target out ratoms conj th pre pa (MkLowered renv' sets t atomsP) ss =
  let (leftC, restC0) = splitConj (stepsThin ss) conj
      (ss', restC) = pushSteps ss restC0 in
  andThen (bindingRowOver env cenv out ratoms) (\(MkBindingRowOf b _ fromRow) =>
  andThen (bindingRowOver env cenv pre pa) (\(MkBindingRowOf bP pbP _) =>
  andThen (stepChain env cenv pre pa t (MkRowSoFar bP (mkJoin bP atomsP leftC pbP BagHead)) ss') (\(MkRowSoFar bOut cur0) =>
  case decEq bOut b of
    No _ => Internal (MkIce InCheckProgram (Mistyping (TwoHeadings WholeInstallation)))
    Yes Refl =>
      andThen (overRow bOut fromRow th) (\(MkRowHead djs marks items) => case markedOf bOut marks of
        MkHeadingOf bm =>
          let cur = foldl applyCorrelation cur0 (map (letsCorrelation t) djs) in
          andThen (markChain env bOut cur (letsMarks t marks)) (\curM =>
          andThen (rowByName bOut bm) (\toM =>
            mapOutcome (\(MkSetOut hd body) =>
                         MkSetOut hd (MkSetRel (wrapSets sets (mkLet curM body.setRel)) (trans (wrapSetsRows sets (mkLet curM body.setRel)) body.isSet)))
              (buildHead env (bm :: renv') cenv (bm :: cenv) (AtomsSnoc AtomsNil (AtomLet bm (MkLetIx 0 Refl)))
                         (map (substExpr toM . substExpr fromRow) restC) target items)))))))

||| A typed rule as a set: one match region of its bindings' then its plain conjuncts, its head projected or aggregated
||| over it; with correlated conjuncts or marks, the region's binding row (a bag), each correlated conjunct's dependent
||| join over it, then each mark's, let-bound under the head; the region's sets let-bound around it, the first outermost.
finishRegion : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
            -> (Target (rosterOf (envOf s))) -> TypedRegion {r = rosterOf (envOf s)} renv cenv Z -> Outcome (SetOut renv cenv)
finishRegion env renv cenv target (MkTypedRegion out ratoms bs cs th) = case lowerRegion renv ratoms of
  LowSteps pre pa low ss => finishStepped env renv cenv target out ratoms (concat bs ++ cs) th pre pa low ss
  LowAtoms (MkLowered renv' sets t atoms) =>
    mapOutcome (\(MkSetOut hd body) => MkSetOut hd (MkSetRel (wrapSets sets body.setRel) (trans (wrapSetsRows sets body.setRel) body.isSet)))
      (case th of
         OverRegion items => buildHead env renv' cenv out atoms (concat bs ++ cs) target items
         OverRow b pb djs marks items => case markedOf b marks of
           MkHeadingOf bm =>
             -- each test over an aggregation's value its conjuncts key, its aggregation bound around the region at
             -- those keys alone (KeyedGroups.keyedTests)
             case keyedTests (mkJoin b atoms (concat bs ++ cs) pb BagHead)
                    (map (\(MkCorrelation k h inner) => (k, MkInner h inner)) (map (letsCorrelation t) djs)) of
               GroupedByOuterRow => refuse env (NotImplemented ExistenceOverOuterKeyedGroups)
               TestsKeyed (MkKeyed renv2 hs binding tests) =>
                 let cur = foldl applyCorrelation binding (map (\(k, MkInner h inner) => MkCorrelation k h inner) tests) in
                 andThen (markChain env b cur (letsMarks (thinTrans t (hoistThin hs)) marks)) (\curM =>
                   mapOutcome (\(MkSetOut hd body) =>
                                 MkSetOut hd (MkSetRel (wrapHoist hs (mkLet curM body.setRel)) (trans (wrapHoistRows hs (mkLet curM body.setRel)) body.isSet)))
                     (buildHead env (bm :: renv2) cenv (bm :: cenv) (AtomsSnoc AtomsNil (AtomLet bm (MkLetIx 0 Refl))) [] target items)))

||| A callee's typed arm as its reader reads it: its head's terms at the callee's heading `hq`. A callee whose head states
||| a mark is bound as a set, never placed (bindsOf), so no arm holds one.
armOf : (hq : Heading r) -> TypedRegion {r} renv [] Z -> Outcome (Arm renv hq)
armOf hq (MkTypedRegion out atoms bs cs (OverRegion items)) =
  mapOutcome (\p => MkArm out atoms bs cs (HeadOverRegion p)) (projFrom (attributes hq) (keyedItems items))
armOf hq (MkTypedRegion out atoms bs cs (OverRow b pb djs NoMarks items)) =
  mapOutcome (\p => MkArm out atoms bs cs (HeadOverRow b pb djs p)) (projFrom (attributes hq) (keyedItems items))
armOf _ (MkTypedRegion _ _ _ _ (OverRow _ _ _ (SomeMarks _ _ _) _)) = ice (Unproduced ShapeExistsWithoutRegion WholeInstallation)

||| A typed region's head's heading at its target.
regionHeading : Target r -> TypedRegion {r} renv cenv n -> Outcome (Heading r)
regionHeading target t = case t.regionHead of
  OverRegion items => targetHeading target items
  OverRow _ _ _ _ items => targetHeading target items

------------------------------------------------------------------------------------------------------------------------
-- Bound queries: a program's rule reading a query or a derived relation as an atom, its callee's arms placed in it
------------------------------------------------------------------------------------------------------------------------

-- An atom over a bound query: its index, the query, its scalar arguments, its relation arguments, its bindings.
record BoundAtom where
  constructor MkBoundAtom
  index : Nat
  query : Name
  scalars : List ArgumentDesc
  rowsArgs : List RowsArgumentDesc
  bindings : List BindingDesc

-- An atom over a derived relation a program's rule reads: its index, the relation and its declaration, its bindings,
-- and the arms of its definition (rules). No table holds a derived relation's rows, so the rule reads its definition,
-- its arms placed into it as a bound query's are (no arguments): one implementation of a named relation read through
-- its body. A derived relation of any other body stays an atom of its own, which the planner
-- refuses by its name (Plan.Rel.atomRead), never reads as a table.
record DerivedAtom (s : CheckedSchema) where
  constructor MkDerivedAtom
  index : Nat
  relation : Name
  decl : Decl (envOf s) KRelation
  bindings : List BindingDesc
  arms : NonEmpty RuleDesc

-- The rules of the derived relation a program's rule names as a source, an atom's or a test's alike, where its body is
-- rules and the storage plan stores no table of it: the rule reads its definition. Missing for any other source, a
-- stored derived relation (read as its table, atomOf), a derived relation of any other body (an atom of its own,
-- refused by its name by the planner), and outside a program's rule.
derivedRules : {s : CheckedSchema} -> (Env s) -> Name -> Lookup (Decl (envOf s) KRelation, NonEmpty RuleDesc)
derivedRules env n = case envSite env of
  ProgramRule qs => if not qs.unfoldDerived then Missing else case lookupName (envNames env) KRelation n of
    Found r => case (definition s r, storageOf qs.storage (declName (envOf s) r)) of
      (_, Found (Stored _)) => Missing
      (DerivedBody dr, _) => case dr.body of
        RelRules arms => Found (r, arms)
        _ => Missing
      _ => Missing
    Missing => Missing
  _ => Missing

-- A rule's atoms over derived relations whose definitions are rules `keep` takes (a program's rule only).
derivedAtoms : {s : CheckedSchema} -> (Env s) -> (keep : NonEmpty RuleDesc -> Bool) -> List AtomDesc -> List (DerivedAtom s)
derivedAtoms env keep as = go Z as
  where
    go : Nat -> List AtomDesc -> List (DerivedAtom s)
    go _ [] = []
    go i (MkAtom (SourceRelation n) bnds :: rest) = case derivedRules env n of
      Found (r, arms) => if keep arms then MkDerivedAtom i n r bnds arms :: go (S i) rest else go (S i) rest
      Missing => go (S i) rest
    go i (_ :: rest) = go (S i) rest

-- The terms a rule pins atom `k`'s attributes to that read no atom (a parameter or a literal): its bindings' and its
-- selection's equality conjuncts, each with the attribute it pins.
pinnedOf : Nat -> RuleDesc -> List (Name, ExprDesc)
pinnedOf k (MkRule atoms sel _) = bound (drop k atoms) ++ concatMap conj sel
  where
    free : ExprDesc -> Bool
    free (ExprParam _) = True
    free (ExprLiteral _) = True
    free _ = False
    bound : List AtomDesc -> List (Name, ExprDesc)
    bound (MkAtom _ bs :: _) = concatMap (\(MkBinding a v) => if free v then [(a, v)] else []) bs
    bound [] = []
    conj : ExprDesc -> List (Name, ExprDesc)
    conj (ExprCompare CompareEq (ExprAttribute i a) v) = if andB (i.value == k) (free v) then [(a, v)] else []
    conj (ExprCompare CompareEq v (ExprAttribute i a)) = if andB (i.value == k) (free v) then [(a, v)] else []
    conj _ = []

-- A definition's arm restricted to the rows its reader pins: each pinned attribute the arm projects as a plain term (a
-- grouping column, where the arm aggregates), that term equal to the pinned one in its selection. Sound below an
-- aggregation (a grouping column's equality picks whole groups), so the reader's key binds the definition's relations.
pinArm : List (Name, ExprDesc) -> RuleDesc -> RuleDesc
pinArm pins (MkRule as sel proj) = MkRule as (sel ++ concatMap pin pins) proj
  where
    pin : (Name, ExprDesc) -> List ExprDesc
    pin (a, v) = case findFirst (\(MkProjected n _) => n == a) (neToList proj) of
      Found (MkProjected _ (HeadTerm t)) => [ExprCompare CompareEq t v]
      _ => []

-- An atom a rule's unfolding replaces: a bound query's or a derived relation's.
data Unfolded : CheckedSchema -> Type where
  ByQuery : BoundAtom -> Unfolded s
  ByDerived : DerivedAtom s -> Unfolded s

-- What a semijoin's or antijoin's inner side reads through a body, as an atom's unfolding does: a bound query with
-- its arguments, or a derived relation's rules.
data Tested : CheckedSchema -> Type where
  TestsQuery : Name -> List ArgumentDesc -> List RowsArgumentDesc -> Tested s
  ||| A derived relation's rules at a heading (its declared one, or its group keys' alone: groupKeyed).
  TestsDerived : Name -> Decl (envOf s) KRelation -> Heading (rosterOf (envOf s)) -> NonEmpty RuleDesc -> Tested s

testedName : Tested s -> Name
testedName (TestsQuery q _ _) = q
testedName (TestsDerived n _ _ _) = n

-- Whether a definition's or a query's rules aggregate: their rows are no rule's to unfold into another.
aggregatingArms : NonEmpty RuleDesc -> Bool
aggregatingArms arms = any (\a => isAggregating (neToList a.projection)) (neToList arms)

||| An aggregating rule's group keys, its heads of no aggregate: Missing when it has none, a rule of one group (there
||| even over no row).
groupKeys : RuleDesc -> Lookup (NonEmpty ProjectedDesc)
groupKeys rule = case filter isKey (neToList rule.projection) of
  [] => Missing
  (k :: ks) => Found (MkNonEmpty k ks)
  where
    isKey : ProjectedDesc -> Bool
    isKey (MkProjected _ (HeadTerm _)) = True
    isKey _ = False

||| An aggregating derived relation's rules as a test reading only attributes `reads` sees them, when every attribute
||| it reads is a group key of every rule: each rule's body under its group keys alone (a NonEmpty projection, so a
||| rule of no key, one group there over no row, is never one), at the keys' heading. A rule states no condition after
||| its grouping (RuleDesc has no HAVING), so a group is there exactly where a row of its body is, with its keys: the
||| test reads the bodies, no aggregate. Missing when a rule has no key, the rules' keys differ, or the test reads an
||| aggregate's value.
groupKeyed : {s : CheckedSchema} -> Decl (envOf s) KRelation -> List String -> NonEmpty RuleDesc
          -> Lookup (Heading (rosterOf (envOf s)), NonEmpty RuleDesc)
groupKeyed {s} d reads (MkNonEmpty a as) = case (keyed a, keyedAll as) of
  (Found a', Found as') =>
    let names = keyNames a' in
    if all (\x => keyNames x == names) as' && all (\x => elem x names) reads
      then mapLookup (\hk => (hk, MkNonEmpty a' as')) (keyHeading names)
      else Missing
  _ => Missing
  where
    keyNames : RuleDesc -> List String
    keyNames rule = sort (map (\(MkProjected n _) => n.text) (neToList rule.projection))

    keyed : RuleDesc -> Lookup RuleDesc
    keyed rule = mapLookup (\ks => { projection := ks } rule) (groupKeys rule)

    keyedAll : List RuleDesc -> Lookup (List RuleDesc)
    keyedAll [] = Found []
    keyedAll (x :: xs) = case (keyed x, keyedAll xs) of
      (Found y, Found ys) => Found (y :: ys)
      _ => Missing

    -- the declared heading's attributes the keys name, each key one of them
    keyHeading : List String -> Lookup (Heading (rosterOf (envOf s)))
    keyHeading names =
      let kept = filter (\f => case attributeName f of { Authored u => elem (identNameText u) names; Positional _ _ => False })
                        (attributes (heading (envOf s) d)) in
      if length kept /= length names then Missing
      else case mkHeading kept of
        HeadingOk h _ => Found h
        AttributeTwice _ => Missing

||| The group keys of an aggregating relation's rules a test's bindings (`reads`) do not bind, each once: a rule of no
||| key binds none (one group, over every row).
unboundKeys : NonEmpty RuleDesc -> List String -> List String
unboundKeys arms reads =
  nub (concatMap (\rule => case groupKeys rule of
                    Found ks => filter (\k => not (elem k reads)) (map (\(MkProjected n _) => n.text) (neToList ks))
                    Missing => []) (neToList arms))

unfoldedIndex : Unfolded s -> Nat
unfoldedIndex (ByQuery b) = b.index
unfoldedIndex (ByDerived d) = d.index

unfoldedBindings : Unfolded s -> List BindingDesc
unfoldedBindings (ByQuery b) = b.bindings
unfoldedBindings (ByDerived d) = d.bindings

boundAtoms : List AtomDesc -> List BoundAtom
boundAtoms as = go Z as
  where
    go : Nat -> List AtomDesc -> List BoundAtom
    go _ [] = []
    go i (MkAtom (SourceQuery q bs rs) bnds :: rest) = MkBoundAtom i q bs rs bnds :: go (S i) rest
    go i (_ :: rest) = go (S i) rest

paramNamesOf : (ParamTypeDesc -> Bool) -> List ParamDesc -> List Name
paramNamesOf keep ps = map (\p => p.name) (filter (\p => keep p.type) ps)

isRelationParam : ParamTypeDesc -> Bool
isRelationParam (ParamRelation _) = True
isRelationParam _ = False

-- A bound query's parameters, each typed at its node: its scalar ones by name and type, its relation ones by name and
-- heading.
calleeParamsOf : (c : CheckedSchema) -> NameTable (envOf c) -> CalledQuery
              -> Outcome (List (Name, ScalarTy (rosterOf (envOf c))), List (Name, Heading (rosterOf (envOf c))))
calleeParamsOf c nt q = mapOutcome (\ps => (concatMap fst ps, concatMap snd ps)) (gatherAll one (indexed q.desc.params))
  where
    one : (Nat, ParamDesc) -> Outcome (List (Name, ScalarTy (rosterOf (envOf c))), List (Name, Heading (rosterOf (envOf c))))
    one (j, MkParam n (ParamScalar ty)) =
      mapOutcome (\t => ([(n, t)], [])) (typeIn c nt (q.at ++ [AtKey "params", AtIndex j, AtKey "type", AtKey "type"]) ty)
    one (j, MkParam n (ParamRelation h)) =
      let hp = q.at ++ [AtKey "params", AtIndex j, AtKey "type", AtKey "heading"] in
      andThen (outcomeList (\(k, a) => andThen (attrName (a.name.text)) (\u => mapOutcome (MkAttribute (Authored u)) (typeIn c nt (hp ++ [AtIndex k, AtKey "type"]) a.type)))
                           (indexed (neToList h)))
        (\fs => mapOutcome (\hd => ([], [(n, hd)])) (headingNamed (OfLocal q.layer (n.text)) fs))

-- A program's named query by its name: the queries its site reads (none outside a program, where atomOf refuses one).
queryIn : {s : CheckedSchema} -> (Env s) -> Name -> Lookup CalledQuery
queryIn env n = case siteQueries (envSite env) of
  Found qs => qs.queryNamed n
  Missing => Missing

-- How many more queries a program's rule may read through (a cycle runs it out): none outside a program.
remainingIn : {s : CheckedSchema} -> (Env s) -> Nat
remainingIn env = case siteQueries (envSite env) of
  Found qs => qs.remaining
  Missing => Z

||| A layer a query's body puts over its rules, innermost first: an order, or a take.
data Shaping = ShapeOrder (NonEmpty OrderingDesc) | ShapeTake CountDesc

||| A query's body as its rules and the layers over them, innermost first; Missing for any other body (a nesting, a
||| recursion, a page, a nearest), which no reader reads as an atom.
shapedRules : RelationExprDesc -> Lookup (NonEmpty RuleDesc, List Shaping)
shapedRules (RelRules arms) = Found (arms, [])
shapedRules (RelOrder input by) = mapLookup (\(arms, ls) => (arms, ls ++ [ShapeOrder by])) (shapedRules input)
shapedRules (RelTake input n) = mapLookup (\(arms, ls) => (arms, ls ++ [ShapeTake n])) (shapedRules input)
shapedRules _ = Missing

||| Whether a layer keeps whether its input is empty: an order does, and a take of a literal count of at least one row.
keepsEmptiness : Shaping -> Bool
keepsEmptiness (ShapeOrder _) = True
keepsEmptiness (ShapeTake (CountLiteral n)) = safeInteger n > 0
keepsEmptiness (ShapeTake (CountParam _)) = False

||| Whether a rule of the arms states a test as a value in its head (a mark): a callee whose head does is bound as a set
||| before its reader's region (bindsOf), its marks dependent joins of its own binding row, never placed in another.
markingArms : NonEmpty RuleDesc -> Bool
markingArms arms = any (\a => not (isNil (headMarks (neToList a.projection)))) (neToList arms)

||| Whether a rule reading a program's named query binds it as a set before its region (a let its atom reads), never
||| places its arms: the query aggregates in any of its rules, or states a test as a value in any rule's head (a mark),
||| or orders or takes its rules' union (its rows are no rule's).
setBoundQuery : {s : CheckedSchema} -> (Env s) -> Name -> Bool
setBoundQuery env n = case queryIn env n of
  Found callee => case shapedRules callee.desc.body of
    Found (arms, []) => any (\r => isAggregating (neToList r.projection)) (neToList arms) || markingArms arms
    Found (_, _ :: _) => True
    Missing => False
  Missing => False

------------------------------------------------------------------------------------------------------------------------
-- Rows a reader binds a bound query's relation parameter to
------------------------------------------------------------------------------------------------------------------------

||| What a rule's terms name by `leaf` and its sources by `source`, wherever it reads one: an atom's source, a test's at
||| any depth, and every term (the bound queries' arguments included).
ruleTermsAt : {0 a : Type} -> (JsonPath -> ExprDesc -> List a) -> (JsonPath -> SourceDesc -> List a) -> RuleDesc -> List a
ruleTermsAt leaf source (MkRule atoms sel proj) =
  concat (zipWith atom [0 .. length atoms] atoms) ++ concat (zipWith (\k, e => leafReadsAt term [AtKey "selection", AtIndex k] e) [0 .. length sel] sel)
    ++ concat (zipWith projected [0 .. length (neToList proj)] (neToList proj))
  where
    term : JsonPath -> ExprDesc -> List a
    term p e@(ExprSemijoin s _) = leaf p e ++ source (p ++ [AtKey "source"]) s
    term p e@(ExprAntijoin s _) = leaf p e ++ source (p ++ [AtKey "source"]) s
    term p e = leaf p e
    sourced : JsonPath -> SourceDesc -> List a
    sourced p s@(SourceQuery _ bs _) = source p s ++ argumentLeavesAt term (p ++ [AtKey "bind"]) 0 bs
    sourced p s = source p s
    atom : Nat -> AtomDesc -> List a
    atom i (MkAtom s bs) =
      let at = [AtKey "atoms", AtIndex i] in
      sourced (at ++ [AtKey "source"]) s ++ concat (zipWith (\j, (MkBinding _ v) => leafReadsAt term (at ++ [AtKey "bindings", AtIndex j, AtKey "value"]) v) [0 .. length bs] bs)
    projected : Nat -> ProjectedDesc -> List a
    projected i (MkProjected _ (HeadTerm v)) = leafReadsAt term [AtKey "projection", AtIndex i, AtKey "head", AtKey "value"] v
    projected i (MkProjected _ (HeadAggregate _ v)) = leafReadsAt term [AtKey "projection", AtIndex i, AtKey "head", AtKey "arg"] v
    projected _ (MkProjected _ HeadCount) = []
    projected _ (MkProjected _ HeadCountNatural) = []

||| What a rule's terms name by `leaf` and its sources by `source`, wherever it reads one: an atom's source, a test's at
||| any depth, and every term (the bound queries' arguments included).
ruleTerms : {0 a : Type} -> (ExprDesc -> List a) -> (SourceDesc -> List a) -> RuleDesc -> List a
ruleTerms leaf source = ruleTermsAt (\_ => leaf) (\_ => source)

||| A let a source reads: no query's rule states one (a let is an update program's, or binds the rows a reader states).
letOf : SourceDesc -> List Name
letOf (SourceLet l) = [l]
letOf _ = []

||| The values a bound query's relation arguments state, other than a relation parameter's or a let's own rows: its
||| query, the parameter each binds, and the value.
statedOfAt : JsonPath -> SourceDesc -> List (JsonPath, Name, Name, RelationExprDesc)
statedOfAt p (SourceQuery q _ rs) =
  concat (zipWith (\i, (MkRowsArgument n v) => case rowsOwn v of
                      Found _ => []
                      Missing => [(p ++ [AtKey "rows", AtIndex i, AtKey "value"], q, n, v)]) [0 .. length rs] rs)
statedOfAt _ _ = []

statedOf : SourceDesc -> List (Name, Name, RelationExprDesc)
statedOf s = map (\(_, q, n, v) => (q, n, v)) (statedOfAt [] s)

-- Each value a rule states with its own node: `ruleAt` the rule's node, the rest the walk that found the value.
statedIn : JsonPath -> RuleDesc -> List (JsonPath, Name, Name, RelationExprDesc)
statedIn ruleAt r = map (\(p, q, n, v) => (ruleAt ++ p, q, n, v)) (ruleTermsAt (\_, _ => []) statedOfAt r)

||| The scalar parameters a stated value's rules read.
valueParams : RelationExprDesc -> List Name
valueParams (RelRules (MkNonEmpty a as)) = concatMap (ruleTerms param (const [])) (a :: as)
  where
    param : ExprDesc -> List Name
    param (ExprParam n) = [n]
    param _ = []
valueParams _ = []

||| A value a rule states, the let that binds it (valueLet), the value's own node in the description (its
||| declaration's rule, then the walk that found it: statedIn), the query and parameter it binds, and the value.
record StatedRows where
  constructor MkStatedRows
  name : LetRef
  valueNode : JsonPath
  query : Name
  param : Name
  value : RelationExprDesc

-- A rule set's arms, each with its index.
numberedArms : NonEmpty a -> NonEmpty (Nat, a)
numberedArms (MkNonEmpty x xs) = MkNonEmpty (Z, x) (map (\(i, y) => (S i, y)) (indexed xs))

||| Whether a rule's head states a bare literal, one of no type of its own (an integer, a decimal, a text, a boolean),
||| which takes its type from the heading it is read at.
bareLiteralHead : RuleDesc -> Bool
bareLiteralHead r = any bare (neToList r.projection)
  where
    bare : ProjectedDesc -> Bool
    bare (MkProjected _ (HeadTerm (ExprLiteral (ValueTyped _ _)))) = False
    bare (MkProjected _ (HeadTerm (ExprLiteral _))) = True
    bare _ = False

||| A union's arms with the first whose head states no bare literal first, the one its heading is inferred from, so a
||| literal of another arm takes that heading's type (metis's nextPlace: 0 where the series is empty, beside last + 1 as a
||| natural); a union is a set, its arms in no order of meaning. Arms all of bare literals keep their order.
headingFirst : (a -> RuleDesc) -> NonEmpty a -> NonEmpty a
headingFirst f (MkNonEmpty x xs) = case break (\y => not (bareLiteralHead (f y))) (x :: xs) of
  (before, y :: after) => MkNonEmpty y (before ++ after)
  (_, []) => MkNonEmpty x xs

-- Each let once, none `seen` already names.
distinctStated : List LetRef -> List StatedRows -> List StatedRows
distinctStated _ [] = []
distinctStated seen (l :: ls) = if elem l.name seen then distinctStated seen ls else l :: distinctStated (l.name :: seen) ls

||| The values a reader's arms state (their atoms' and tests' relation arguments, at any depth), each a let around them
||| at the value's own node (statedIn below the arms at `armsAt`), each once, none `bound` already names: a bound query's
||| relation parameter bound to a value reads the let of the value at the reader's binding (valueLet).
statedLets : (key : List (Name, RowsRef)) -> (armsAt : JsonPath) -> (bound : List LetRef) -> NonEmpty (Nat, RuleDesc) -> List StatedRows
statedLets key armsAt bound arms = distinctStated bound (concatMap lets (neToList arms))
  where
    lets : (Nat, RuleDesc) -> List StatedRows
    lets (j, r) = map (\(p, q, n, v) => MkStatedRows (valueLet key v) p q n v) (statedIn (armsAt ++ [AtIndex j]) r)

||| A value a callee states, at one read of the callee: the let it is (its name the value at that read's binding), the
||| callee's layer and relation parameters it is typed under, and that read's binding (each relation parameter as the
||| outermost reader's rows), which its relation parameters are instantiated by.
record LiftedRows (s : CheckedSchema) where
  constructor MkLiftedRows
  stated : StatedRows
  layer : SchemaName
  rowTys : List (Name, Heading (rosterOf (envOf s)))
  bindingAbs : List (Name, RowsRef)

-- Each lifted value once, none `seen` already names.
distinctLifted : List LetRef -> List (LiftedRows s) -> List (LiftedRows s)
distinctLifted _ [] = []
distinctLifted seen (l :: ls) = if elem l.stated.name seen then distinctLifted seen ls else l :: distinctLifted (l.stated.name :: seen) ls

||| The values the queries a reader's arms read state (at an atom or in a test, at any depth, through every query read
||| in turn), each at the binding of the read that reaches it: typed in its callee's scope and instantiated by that read's
||| rows (letLifted), its let named by the value and that binding, so a callee's relation parameter reads the rows its
||| reader binds, never a reader's own parameter of the same name. A query that aggregates binds none (it is bound as a
||| set). `abs` and `key` are the reading scope's binding.
liftedStated : {s : CheckedSchema} -> Env s -> (fuel : Nat) -> (abs : List (Name, RowsRef)) -> (key : List (Name, RowsRef))
            -> NonEmpty (Nat, RuleDesc) -> Outcome (List (LiftedRows s))
liftedStated env fuel abs key arms = mapOutcome concat (gatherAll (\(_, r) => ruleLifted fuel abs key r) (neToList arms))
  where
    readsOf : RuleDesc -> List (Name, List RowsArgumentDesc)
    readsOf r = ruleTerms (const []) (\src => case src of
                                         SourceQuery q _ rs => [(q, rs)]
                                         _ => []) r
    -- a read's binding as the outermost reader's rows: each relation argument its parameter's rows
    bindingOf : List (Name, RowsRef) -> List (Name, RowsRef) -> List RowsArgumentDesc -> List (Name, RowsRef)
    bindingOf abs' key' rs = concatMap (\(MkRowsArgument n v) => case rowsOwn v of
                                          Found (SourceRelationParam p, _) => [(n, absoluteRef abs' (RefParam p))]
                                          Found (SourceLet l, _) => [(n, RefLet (AuthoredLet l))]
                                          Found _ => []
                                          Missing => [(n, RefLet (valueLet key' v))]) rs
    mutual
      ruleLifted : Nat -> List (Name, RowsRef) -> List (Name, RowsRef) -> RuleDesc -> Outcome (List (LiftedRows s))
      ruleLifted Z _ _ _ = Done []
      ruleLifted (S f) abs' key' r = mapOutcome concat (gatherAll (readLifted f abs' key') (readsOf r))

      readLifted : Nat -> List (Name, RowsRef) -> List (Name, RowsRef) -> (Name, List RowsArgumentDesc) -> Outcome (List (LiftedRows s))
      readLifted f abs' key' (q, rs) =
        if setBoundQuery env q then Done [] else case queryIn env q of
          Found callee => case callee.desc.body of
            RelRules cs =>
              let absC = bindingOf abs' key' rs
                  keyC = rowsKeyOf absC in
              andThen (calleeParamsOf s env.envNames callee) (\(_, rowTys) =>
                mapOutcome concat (gatherAll (\(k, c) =>
                  mapOutcome (\deeper => map (\(p, q', n, v) => MkLiftedRows (MkStatedRows (valueLet keyC v) p q' n v) callee.layer rowTys absC)
                                             (statedIn (callee.at ++ [AtKey "body", AtKey "arms", AtIndex k]) c) ++ deeper)
                    (ruleLifted f absC keyC c)) (indexed (neToList cs))))
            _ => Done []
          Missing => Done []

||| Whether a rule's bound atoms it may place are placed (each callee's arms read in place) or each is bound as a set
||| before its region: a derived relation's definition read as a set binds every one.
data Mode = Unfolds | BindsAll

||| What a rule binds at one of its atoms: a callee whose arms it places (a slot), a callee it binds as a set before its
||| region, or a bound query it binds as a set whose arguments read the rule's atoms: its rows one set per binding of
||| the atoms before it (a correlated set, read laterally).
data Binding : CheckedSchema -> Type where
  PlacedAt : Unfolded s -> Binding s
  SetBound : Unfolded s -> Binding s
  LateralBound : BoundAtom -> Binding s

||| A program's rule's bound atoms (bound queries and derived relations of rules), each by its index: one it places
||| where it unfolds (Unfolds, a rule that does not aggregate, a callee that does not), every other one bound as a set.
||| Any other rule binds none (atomOf refuses a query there).
bindsOf : {s : CheckedSchema} -> Env s -> Mode -> RuleDesc -> List (Nat, Binding s)
bindsOf env mode (MkRule atoms _ proj) = case envSite env of
  ProgramRule _ => map classify (map ByQuery unhoistedQueries ++ map ByDerived (derivedAtoms env (const True) atoms))
  -- a definition reads a derived relation by its name (the storage decision reads it so): only its query atoms unfold
  DerivedRule _ _ => map classify (map ByQuery unhoistedQueries)
  RowRule => []
  where
    unhoistedQueries : List BoundAtom
    unhoistedQueries = filter (\b => not (isFound (lookupQueryLet env b.query b.scalars b.rowsArgs))) (boundAtoms atoms)
    placeable : Unfolded s -> Bool
    placeable (ByQuery b) = not (setBoundQuery env b.query)
    placeable (ByDerived d) = not (aggregatingArms d.arms || markingArms d.arms)
    places : Unfolded s -> Bool
    places u = case mode of
      Unfolds => not (isAggregating (neToList proj)) && placeable u
      BindsAll => False
    classify : Unfolded s -> (Nat, Binding s)
    classify u = (unfoldedIndex u, if places u then PlacedAt u else case u of
                    ByQuery b => if any (\(MkArgument _ v) => not (null (anyAtomReads v))) b.scalars then LateralBound b else SetBound u
                    ByDerived _ => SetBound u)


||| A bound query checked against its reader's binding: its query, its parameters typed at their nodes, the reader's rows
||| for its relation parameters, and its arms as the query states them, under the orders and takes its body states over
||| their union, innermost first.
record Checked (s : CheckedSchema) where
  constructor MkChecked
  checkedQuery : CalledQuery
  checkedScalars : List (Name, ScalarTy (rosterOf (envOf s)))
  checkedRows : List (Name, Heading (rosterOf (envOf s)))
  checkedSources : List (Name, RowsRef)
  checkedArms : NonEmpty RuleDesc
  checkedShaping : List Shaping

||| A checked query's arms where its reader places them: its rules' union, no order or take over it (setBoundQuery
||| routes every such query to boundSet before any reader places it).
placedArms : {s : CheckedSchema} -> (Env s) -> Name -> Checked s -> Outcome (NonEmpty RuleDesc)
placedArms at q c = case c.checkedShaping of
  [] => Done c.checkedArms
  _ :: _ => refuse at (BoundQueryRefused q NotRules)

||| A checked query's own environment, at its arms' node: its layer, its scalar parameters at their declared types, its
||| relation parameters their own rows, the reader's context and lets, and the rows and closed scalar arguments its
||| parameters read as the outermost reader's.
queryEnv : {s : CheckedSchema} -> (Env s) -> List ArgumentDesc -> Checked s -> Env s
queryEnv at scalars c =
  let abs = map (\(p, ref) => (p, absoluteRef at.envRowsAbs ref)) c.checkedSources
      scAbs = map (\(MkArgument n v) => (n, substScalarDesc at.envScalarAbs v)) scalars in
  { term.context := at.term.context, envLets := at.envLets, envRowsAbs := abs, envScalarAbs := Just scAbs }
    (mkEnv s at.envNames at.envSite c.checkedQuery.layer (mapFromList c.checkedScalars) (mapFromList c.checkedRows)
           (c.checkedQuery.at ++ [AtKey "body"] ++ map (const (AtKey "input")) c.checkedShaping ++ [AtKey "arms"]))

||| A bound query, at the node of its source: its arguments checked against its parameters (each scalar one bound to a
||| term reading no atom `readsItsAtom` names, each relation one to a relation parameter of the reader, or a let it
||| binds, of its heading exactly), the attributes `reads` read of it among those it projects, and none of its rules
||| stating a let or rows reading its scalar parameters. A query in `visited` reads itself.
calleeChecked : {s : CheckedSchema} -> (Env s) -> (visited : List Name) -> (query : Name) -> List ArgumentDesc
             -> List RowsArgumentDesc -> (readsItsAtom : ExprDesc -> Bool) -> (reads : List Name) -> Outcome (Checked s)
calleeChecked at visited qn scalars rowsArgs readsItsAtom reads = let q = qn.text in
  if elem qn visited then no ReadsItself
  else case queryIn at qn of
    Missing => refuse at (UnknownDeclaration DeclQuery q NoNearest)
    Found callee => case shapedRules callee.desc.body of
      Found (arms, layers) =>
        let ps = callee.desc.params
            scalarNames = paramNamesOf (not . isRelationParam) ps
            rowNames = paramNamesOf isRelationParam ps
            given = map (\(MkArgument n _) => n) scalars
            givenRows = map (\r => r.name) rowsArgs
            lacking = filter (\p => not (elem p given)) scalarNames ++ filter (\p => not (elem p givenRows)) rowNames
            stray = filter (\p => not (elem p scalarNames)) given ++ filter (\p => not (elem p rowNames)) givenRows
            itsAtom = map (\(MkArgument n _) => n) (filter (\(MkArgument _ v) => readsItsAtom v) scalars)
            projected = map (\(MkProjected n _) => n) (neToList arms.neHead.projection)
            unknown = filter (\a => not (elem a projected)) reads in
        case (lacking, stray, itsAtom, unknown) of
          (p :: _, _, _, _) => no (LacksParam p)
          (_, p :: _, _, _) => no (StrayParam p)
          (_, _, p :: _, _) => no (ArgumentReadsItsAtom p)
          (_, _, _, a :: _) => refuse at (UnknownAttribute (OfLocal callee.layer q) a.text NoNearest)
          ([], [], [], []) =>
            andThen (calleeParamsOf s at.envNames callee) (\(scalarTys, rowTys) =>
              let calleeEnv = mkEnv s at.envNames at.envSite callee.layer emptyMap (mapFromList rowTys)
                                (callee.at ++ [AtKey "body"] ++ map (const (AtKey "input")) layers ++ [AtKey "arms"]) in
              andThen (statesNone calleeEnv (indexed (neToList arms))) (\_ =>
              andThen (outcomeList (rowsSource rowTys) (indexed rowsArgs)) (\sources =>
                Done (MkChecked callee scalarTys rowTys sources arms layers))))
      Missing => no NotRules
  where
    no : BoundQueryFault -> Outcome a
    no f = refuse at (BoundQueryRefused qn f)
    -- a callee's rule states no let, and no rows reading its scalar parameters (an argument may read the reader's
    -- atoms, which a let around the reader's rule cannot)
    statesNone : Env s -> List (Nat, RuleDesc) -> Outcome ()
    statesNone _ [] = Done ()
    statesNone armsAt ((j, r) :: rest) = case (ruleTerms (const []) letOf r, concatMap (\(_, _, v) => valueParams v) (ruleTerms (const []) statedOf r)) of
      (_ :: _, _) => notYet (under armsAt [AtIndex j]) LetRead
      (_, _ :: _) => notYet (under armsAt [AtIndex j]) RowsReadingParameter
      ([], []) => statesNone armsAt rest
    attributeTexts : Heading (rosterOf (envOf s)) -> List String
    attributeTexts h = concatMap (\g => case attributeName g of
                                          Authored u => [identNameText u]
                                          Positional _ _ => []) (attributes h)
    -- the rows a relation argument binds its parameter to: a relation parameter's or a let's own, or a stated value's
    -- let (statedLets and liftedStated bind each, by its text and this scope's binding), whose heading is the
    -- parameter's, exactly
    rowsSource : List (Name, Heading (rosterOf (envOf s))) -> (Nat, RowsArgumentDesc) -> Outcome (Name, RowsRef)
    rowsSource calleeRows (m, MkRowsArgument n v) =
      let valueAt = under at [AtKey "rows", AtIndex m, AtKey "value"] in
      andThen (sourceOf valueAt v) (\(ref, h, names) =>
        case lookupAssoc n calleeRows of
          Found h' => if attributes h == attributes h' && sort (map (.text) names) == attributeTexts h'
                        then Done (n, ref)
                        else no (RowsOfAnotherHeading n)
          Missing => no (StrayParam n))
      where
        sourceOf : Env s -> RelationExprDesc -> Outcome (RowsRef, Heading (rosterOf (envOf s)), List Name)
        sourceOf valueAt v' = case rowsOwn v' of
          Found (SourceRelationParam p, names) => case lookupMap p (envRowsParams at) of
            Found h => Done (RefParam p, h, names)
            Missing => refuse (under valueAt [AtKey "arms", AtIndex 0, AtKey "atoms", AtIndex 0, AtKey "source"])
                         (UnknownDeclaration DeclQuery (p.text) NoNearest)
          Found (SourceLet l, names) => case lookupAssoc (AuthoredLet l) at.envLets of
            Found (_, h) => Done (RefLet (AuthoredLet l), h, names)
            Missing => ice (Missed (LookupMember MRow (SubjectNode valueAt.term.at)))
          Found (_, _) => notYet valueAt RowsNotLetBound
          Missing => case lookupAssoc (valueLet (envRowsKey at) v') at.envLets of
            Found (_, h) => Done (RefLet (valueLet (envRowsKey at) v'), h, neToList (valueNames v'))
            Missing => notYet valueAt RowsNotLetBound

||| A checked callee's relation arguments as the reader's rows, each at the reader's heading: its relation parameter's,
||| or the let it binds (its position in `renv`).
rowsArgsOf : {s : CheckedSchema} -> Env s -> (renv : List (Heading (rosterOf (envOf s)))) -> List (Name, RowsRef)
          -> Outcome (List (RowsArg {r = rosterOf (envOf s)} renv))
rowsArgsOf env renv = gatherAll one
  where
    one : (Name, RowsRef) -> Outcome (RowsArg {r = rosterOf (envOf s)} renv)
    one (p, RefParam n) = case lookupMap n (envRowsParams env) of
      Found h => Done (MkRowsArg p h (RowsOfReader n))
      Missing => refuse env (UnknownDeclaration DeclQuery (n.text) NoNearest)
    one (p, RefLet l) = case lookupAssoc l env.envLets of
      Found (pos, _) => case lookupRow renv pos of
        RowFound h (MkRowIx q prf) => Done (MkRowsArg p h (RowsOfLet (MkLetIx q prf)))
        RowMissing => ice (Missed (LookupMember MRow (SubjectNode env.term.at)))
      Missing => ice (Missed (LookupMember MRow (SubjectNode env.term.at)))

||| A reader's scalar arguments of a callee, each with its parameter's declared type, its index among the arguments
||| and its term (a stray one was refused, calleeChecked).
scalarArgs : List (Name, ScalarTy r) -> List ArgumentDesc -> List (Name, ScalarTy r, Nat, ExprDesc)
scalarArgs ps args = concatMap (\(i, MkArgument n v) => case lookupAssoc n ps of
                                                        Found t => [(n, t, i, v)]
                                                        Missing => []) (indexed args)

||| A callee's typed arms and what a slot reading it needs: its heading, its arms, its scalar parameters (each the
||| parameter, its declared type, its argument's index and term), the reader's rows for its relation parameters, its
||| name and its subject.
record CalleeArms {0 r : Roster} (renv : List (Heading r)) where
  constructor MkCalleeArms
  calleeHeading : Heading r
  calleeArms : NonEmpty (Arm {r} renv calleeHeading)
  calleeParams : List (Name, ScalarTy r, Nat, ExprDesc)
  calleeRows : List (RowsArg {r} renv)
  calleeName : Name
  calleeSubject : RuleSubject

||| A callee typed at its own node: its heading, its arms' regions (each its own callees placed in it), its scalar
||| parameters (each the parameter, its declared type, its argument's index and term), the reader's rows for its relation
||| parameters, its name and its subject.
record CalleeRegions {0 r : Roster} (renv : List (Heading r)) where
  constructor MkCalleeRegions
  regionsHeading : Heading r
  calleeRegions : NonEmpty (TypedRegion {r} renv [] Z)
  regionsParams : List (Name, ScalarTy r, Nat, ExprDesc)
  regionsRows : List (RowsArg {r} renv)
  regionsName : Name
  regionsSubject : RuleSubject

||| A callee's regions as the arms a slot places.
calleeArmsOf : CalleeRegions {r} renv -> Outcome (CalleeArms renv)
calleeArmsOf (MkCalleeRegions hq rs ps rows n q) = mapOutcome (\arms => MkCalleeArms hq arms ps rows n q) (neGather (armOf hq) rs)

||| A bound query's rows as a set over no correlation row, its scalar parameters and the reader's rows for its relation
||| parameters (unplacedSet): placed over the correlation rows (a set bound before its region), or over the atoms before
||| its atom (a correlated set).
record UnplacedSet (s : CheckedSchema) (renv : List (Heading (rosterOf (envOf s)))) where
  constructor MkUnplacedSet
  unplacedParams : List (Name, ScalarTy (rosterOf (envOf s)), Nat, ExprDesc)
  unplacedRows : List (RowsArg {r = rosterOf (envOf s)} renv)
  unplaced : SetOut {r = rosterOf (envOf s)} renv []

||| An atom of a rule as its source gives it: built on its own, a builtin at its node (its arguments typed over the
||| atoms before it), a callee placed at it (its arguments typed over the atoms before it), or a set bound before the
||| region.
data AtomFrom : (s : CheckedSchema) -> List (Heading (rosterOf (envOf s))) -> List (Heading (rosterOf (envOf s))) -> Type where
  OwnAtom : SomeAtom {r = (rosterOf (envOf s))} renv cenv -> AtomFrom s renv cenv
  BuiltinAt : Env s -> BuiltinDesc -> AtomFrom s renv cenv
  SlotAt : Env s -> CalleeRegions {r = rosterOf (envOf s)} renv -> AtomFrom s renv cenv
  SetAt : SetOut {r = rosterOf (envOf s)} renv cenv -> AtomFrom s renv cenv
  ||| A correlated set at its node: its arguments typed over the atoms before it, its rows placed over them.
  LateralAt : Env s -> UnplacedSet s renv -> AtomFrom s renv cenv
  ||| A sum arm read as rows at its node: its cell a term over the atoms before it.
  SumArmAt : Env s -> ExprDesc -> Name -> AtomFrom s renv cenv

record SomeRegion {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkSomeRegion
  someSlots : Nat
  someOut : List (Heading r)
  someAtoms : RegionAtoms {r} renv cenv cenv someOut someSlots

-- A term at an argument's node: a program's a slice operand (a predicate there refused at its node).
operandAt : {s : CheckedSchema} -> Env s -> (ctx : List (Heading (rosterOf (envOf s)))) -> ExprDesc -> Outcome (Term {r = rosterOf (envOf s)} ctx)
operandAt at ctx v = case envSite at of
  ProgramRule _ => andThen (sliceTerm at.term ctx v) (\sl => case sl of
    SliceOperand _ x => Done x
    SlicePredicate _ => notYet at BindingToPredicate)
  _ => inferRaw at.term ctx v

||| A derived relation's definition's environment at its arms' node (`definition.body.arms`), reading what its reader
||| reads (its site, its claims and its lets): its arms are typed there, at their own nodes, and placed into the reader.
derivedEnv : {s : CheckedSchema} -> Env s -> Decl (envOf s) KRelation -> Env s
derivedEnv at d =
  { term.context := at.term.context, envLets := at.envLets, envScalarAbs := Just [] }
    (mkEnv s at.envNames at.envSite (declName (envOf s) d).schema emptyMap emptyMap
           (declAt (envOf s) d ++ [AtKey "definition", AtKey "body", AtKey "arms"]))

||| A reader's argument of a callee's scalar parameter, at its node (`bind[i].value` under the source `at`), typed at the
||| parameter's declared type over `ctx`.
argAt : {s : CheckedSchema} -> Env s -> (ctx : List (Heading (rosterOf (envOf s)))) -> (Name, ScalarTy (rosterOf (envOf s)), Nat, ExprDesc)
     -> Outcome (Name, AnyExpr {r = rosterOf (envOf s)} ctx)
argAt at ctx (p, t, i, v) =
  let vat = under at [AtKey "bind", AtIndex i, AtKey "value"] in
  andThen (operandAt vat ctx v) (\x => mapOutcome (\e => (p, MkAnyExpr t e)) (termFor vat.term t x))

||| A head reading each attribute of a slot's heading `hq` (the row at 0) as itself.
slotItems : (hq : Heading r) -> List (HeadItem {r} (hq :: ctx))
slotItems hq = concatMap item (attributes hq)
  where
    item : Attribute r -> List (HeadItem (hq :: ctx))
    item f = case attributeName f of
      Authored u => case lookupColNamed hq (Authored u) of
        ColFound t c => [KeyItem u (MkAnyExpr t (ECol (MkRowIx Z Refl) c))]
        ColMissing => []
      Positional _ _ => []

||| A constant value-identity discriminator fixed on every row of a union arm's projection: a sum arm's tag, or a
||| canonical boolean, integer, text or enumeration literal. Two arms whose discriminators differ at some output column
||| are provably disjoint under both value identity and PostgreSQL's `=`.
data ArmDisc = DiscSumTag String | DiscBool Bool | DiscInt Integer | DiscText String

discDiffers : ArmDisc -> ArmDisc -> Bool
discDiffers (DiscSumTag a) (DiscSumTag b) = a /= b
discDiffers (DiscBool a) (DiscBool b) = a /= b
discDiffers (DiscInt a) (DiscInt b) = a /= b
discDiffers (DiscText a) (DiscText b) = a /= b
discDiffers _ _ = False

exprDisc : Expr {r} ctx t -> Lookup ArmDisc
exprDisc (ESumMake _ tag _) = Found (DiscSumTag tag.text)
exprDisc (ELit t lit) = case (t, lit) of
  (TyBool, LitBool b) => Found (DiscBool b)
  (TyInt2, LitInteger n) => Found (DiscInt n)
  (TyInt4, LitInteger n) => Found (DiscInt n)
  (TyInt8, LitInteger n) => Found (DiscInt n)
  (TyNatural, LitInteger n) => Found (DiscInt n)
  (TyText, LitText s) => Found (DiscText s)
  (TyEnum _, LitText s) => Found (DiscText s)
  (TyEnum _, LitTyped s) => Found (DiscText s)
  _ => Missing
exprDisc _ = Missing

projDiscs : Nat -> Proj {r} ctx fs -> List (Nat, ArmDisc)
projDiscs _ ProjNil = []
projDiscs k (ProjCons e rest) = case exprDisc e of
  Found d => (k, d) :: projDiscs (S k) rest
  Missing => projDiscs (S k) rest

mutual
  unionLeafArms : Rel {r} renv cenv h -> List (Rel {r} renv cenv h)
  unionLeafArms (FacetUnion a b rest _) = unionLeafArms a ++ unionLeafArms b ++ unionLeafArmsList rest
  unionLeafArms q = [q]

  unionLeafArmsList : List (Rel {r} renv cenv h) -> List (Rel {r} renv cenv h)
  unionLeafArmsList [] = []
  unionLeafArmsList (x :: xs) = unionLeafArms x ++ unionLeafArmsList xs

armDiscs : Rel {r} renv cenv h -> List (Nat, ArmDisc)
armDiscs (Join _ _ _ p _ _) = projDiscs Z p
armDiscs (Let _ body _) = armDiscs body
armDiscs (OrderLimit input _ _) = armDiscs input
armDiscs (DJoin _ left _ SemiOut _) = armDiscs left
armDiscs (DJoin _ left _ AntiOut _) = armDiscs left
armDiscs _ = []

discTag : ArmDisc -> Bits8
discTag (DiscSumTag _) = 0
discTag (DiscBool _)   = 1
discTag (DiscInt _)    = 2
discTag (DiscText _)   = 3

Eq ArmDisc where
  DiscSumTag a == DiscSumTag b = a == b
  DiscBool a   == DiscBool b   = a == b
  DiscInt a    == DiscInt b    = a == b
  DiscText a   == DiscText b   = a == b
  _ == _ = False

Ord ArmDisc where
  compare a b = case compare (discTag a) (discTag b) of
    EQ => case (a, b) of
      (DiscSumTag x, DiscSumTag y) => compare x y
      (DiscBool x, DiscBool y)     => compare x y
      (DiscInt x, DiscInt y)       => compare x y
      (DiscText x, DiscText y)     => compare x y
      _ => EQ
    other => other

disjointDiscs : List (Nat, ArmDisc) -> List (Nat, ArmDisc) -> Bool
disjointDiscs xs ys = any (\(k, a) => any (\(j, b) => andB (k == j) (discDiffers a b)) ys) xs

-- Partition arms by their discriminator value at column `k`, dropping column `k` from matched arms: two arms in
-- distinct buckets are provably disjoint on `k` without pairwise comparison, giving O(N log N) over N arms when
-- discriminator columns separate them.
pairwiseDisjointDiscs : List (List (Nat, ArmDisc)) -> Bool
pairwiseDisjointDiscs arms = go (S (sum (map length arms) + length arms)) arms
  where
    extractCol : Nat -> List (Nat, ArmDisc) -> (Lookup ArmDisc, List (Nat, ArmDisc))
    extractCol _ [] = (Missing, [])
    extractCol k ((j, d) :: rest) =
      let (found, kept) = extractCol k rest in
      if j == k then (Found d, kept) else (found, (j, d) :: kept)

    partitionBy : Nat -> List (List (Nat, ArmDisc)) -> TotalMap ArmDisc (List (List (Nat, ArmDisc))) -> List (List (Nat, ArmDisc)) -> List (List (Nat, ArmDisc))
               -> (TotalMap ArmDisc (List (List (Nat, ArmDisc))), List (List (Nat, ArmDisc)), List (List (Nat, ArmDisc)))
    partitionBy _ [] bs bFlat wo = (bs, bFlat, wo)
    partitionBy k (a :: as) bs bFlat wo = case extractCol k a of
      (Found d, rest) => partitionBy k as (insertWithMap (\new, old => new ++ old) d [rest] bs) (rest :: bFlat) wo
      (Missing, _)    => partitionBy k as bs bFlat (a :: wo)

    go : Nat -> List (List (Nat, ArmDisc)) -> Bool
    go _ [] = True
    go _ [_] = True
    go Z _ = False
    go (S f) ([] :: _ :: _) = False
    go (S f) (a@((k, _) :: _) :: as) =
      let (buckets, bFlat, wo) = partitionBy k (a :: as) emptyMap [] [] in
      all (go f) (map snd (mapToList buckets))
        && (case wo of
              [] => True
              _  => go f wo && all (\w => all (disjointDiscs w) bFlat) wo)

||| Whether a set union of `a`, `b` and `bs` at heading `hd` is sound under PostgreSQL's `=`: either every attribute has
||| value-identity equality, or every attribute supports PostgreSQL UNION `=` and every pair of leaf arms is provably
||| disjoint by a constant sum tag or value-identity literal in the output (so no two arms' rows ever meet in UNION
||| deduplication).
unionIdentitySafe : TypeResolver r -> Heading r -> Rel {r} renv cenv h -> Rel {r} renv cenv h -> List (Rel {r} renv cenv h) -> Bool
unionIdentitySafe res hd a b bs =
  if all (\attr => eqIdentity res (attributeTy attr)) (attributes hd) then True
  else andB (all (\attr => pgUnionEq res (attributeTy attr)) (attributes hd))
            (pairwiseDisjointDiscs (map armDiscs (unionLeafArmsList (a :: b :: bs))))

||| Sets of one heading as their union: one set itself; several their set union, sound where `=` is value identity or
||| where pairwise-disjoint output discriminators guarantee no two arms ever meet under `=`.
unionOfSets : {s : CheckedSchema} -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> Env s -> NonEmpty (SetOut {r = rosterOf (envOf s)} renv cenv) -> Outcome (SetOut renv cenv)
unionOfSets env (MkNonEmpty first rest) =
  andThen (gatherAll (\o => case atHeading first.setHeading (asRelOut o) of
                               Found r' => Done r'
                               Missing => notYet (under env [AtKey "projection"]) RulesOfDifferentHeadings) rest) (\more => case more of
    [] => Done first
    (b :: bs) =>
      if unionIdentitySafe env.term.resolver first.setHeading first.setOut.setRel b bs
        then Done (MkSetOut first.setHeading (MkSetRel (mkFacetUnion first.setOut.setRel b bs) Refl))
        else notYet env UnionBeyondValueIdentity)

||| A callee's set, built over no correlation row, placed into its reader: its parameters the reader's arguments, its
||| relation parameters the reader's rows, its rows over the reader's correlation rows `cenv`.
placedSet : (cenv : List (Heading r)) -> List (Name, AnyExpr {r} cenv) -> List (RowsArg renv) -> SetOut renv [] -> Outcome (SetOut renv cenv)
placedSet cenv args rows (MkSetOut h set) =
  mapOutcome (MkSetOut h) (asSet (instRel ThinId (SubstThin (thinNilOf cenv)) (paramSubOf args) (rowsSubOf rows) set.setRel))


||| A bound query's rows as a set under the orders and takes its body states over its rules' union, innermost first,
||| built in the query's own environment (defined with buildRelExpr's order and take, below).
shapedSet : {s : CheckedSchema} -> {renv, cenv : List (Heading (rosterOf (envOf s)))} -> (Env s) -> RuleSubject -> List Shaping
         -> (h : Heading (rosterOf (envOf s))) -> SetRel renv cenv h -> ResultOrder h -> Outcome (SetOut renv cenv)

mutual
  ||| A test's inner side under the current row (heading `b`): over a relation parameter, or a relation a table holds,
  ||| its one atom (innerAtom); over a bound query or a derived relation of rules, their arms (testedThrough), as an
  ||| atom over either is unfolded. `fuel` bounds how deep bound queries' tests nest, by the installation's query count,
  ||| so one testing itself is refused, never followed.
  innerAt : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> SourceDesc
         -> List BindingDesc -> Outcome (RelOut renv (b :: cenv))
  innerAt fuel at renv cenv b src bindings = case src of
    SourceQuery q bs rs => case lookupQueryLet at q bs rs of
      Found (p, _) => case lookupRow renv p of
        RowFound h (MkRowIx ix prf) => innerOf at renv cenv b (MkSomeAtom h (AtomLet h (MkLetIx ix prf))) bindings
        RowMissing => ice (Missed (LookupMember MRow (SubjectNode at.term.at)))
      Missing => testedThrough fuel at renv cenv b (TestsQuery q bs rs) bindings
    SourceRelation n => case derivedRules at n of
      -- an aggregating relation read by its group keys alone is its rules' bodies under those keys (groupKeyed)
      Found (d, arms) => case (aggregatingArms arms, groupKeyed d (map (\(MkBinding a _) => a.text) bindings) arms) of
        (True, Found (hk, keyArms)) => testedThrough fuel at renv cenv b (TestsDerived n d hk keyArms) bindings
        -- one that reads an aggregate's value is read at its keys alone (KeyedGroups), each bound by the test
        (True, Missing) => case unboundKeys arms (map (\(MkBinding a _) => a.text) bindings) of
          (u :: us) => andThen (gatherAll attrName (u :: us)) (\ns => case ns of
            (x :: xs) => refuse at (NotImplemented (ProbeGroupKeyUnbound (declName (envOf s) d) (MkNonEmpty (Authored x) (map Authored xs))))
            [] => testedThrough fuel at renv cenv b (TestsDerived n d (heading (envOf s) d) arms) bindings)
          [] => testedThrough fuel at renv cenv b (TestsDerived n d (heading (envOf s) d) arms) bindings
        _ => testedThrough fuel at renv cenv b (TestsDerived n d (heading (envOf s) d) arms) bindings
      Missing => innerAtom at renv cenv b src bindings
    _ => innerAtom at renv cenv b src bindings

  ||| A test over a bound query or a derived relation of rules: its callee typed once at its own nodes (queryCallee,
  ||| derivedCallee), its arms placed under the current row (`b`) as the slot of one region over that row, a query's
  ||| arguments typed at the test's source over the row, the test's bindings equalities of the callee's attributes to
  ||| terms over the row (testBindings); several arms their union (a semijoin over it is one exists of any arm, an
  ||| antijoin none of any). An argument may read the reader's atoms (through the row), never a parent's attribute; every
  ||| binding names an attribute the callee projects. Arms that aggregate have no atoms to test: their rows are bound as
  ||| a set (boundSet, derivedSet), the test one atom over them.
  testedThrough : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> Tested s
               -> List BindingDesc -> Outcome (RelOut renv (b :: cenv))
  testedThrough Z at _ _ _ t _ = refuse (under at [AtKey "source"]) (BoundQueryRefused (testedName t) ReadsItself)
  testedThrough (S fuel) at renv cenv b t bindings =
    let src = under at [AtKey "source"]
        reads = map (\(MkBinding a _) => a) bindings in
    if testedAggregates t && not (emptinessOnly t)
      then andThen (testedSet src t reads) (\(MkSetOut l bound) =>
             mapOutcome (\(MkRelOut h inner) => MkRelOut h (mkSetLet bound inner))
               (innerOf (shiftLet at) (l :: renv) cenv b (MkSomeAtom l (AtomLet l (MkLetIx 0 Refl))) bindings))
    else
    andThen (testedCallee src t reads) (\c =>
      andThen (calleeArmsOf c) (\(MkCalleeArms hq arms ps rows n subject) =>
      andThen (both (gatherAll (argAt src (b :: cenv)) ps) (testBindings at cenv b subject hq bindings)) (\(args, conj) =>
        let slot = MkSlot arms args rows src.term.at n subject in
        andThen (expandAll src (b :: cenv) 1 (MkTypedRegion (hq :: b :: cenv) (RSlot RNil hq slot) [conj] [] (OverRegion (slotItems hq)))) (\regions =>
          andThen (neGather (finishRegion src renv (b :: cenv) (Declared (OfLocal (envLayer at) ((testedName t).text)) hq)) regions)
            (\(MkNonEmpty (MkSetOut h first) rest) =>
              mapOutcome (\more => MkRelOut h (case more of
                                                 [] => first.setRel
                                                 (r :: rs') => mkFacetUnion first.setRel r rs'))
                (gatherAll (\o => case atHeading h (asRelOut o) of
                                    Found r => Done r
                                    Missing => notYet src RulesOfDifferentHeadings) rest))))))
    where
      testedAggregates : Tested s -> Bool
      testedAggregates (TestsQuery q _ _) = setBoundQuery at q
      testedAggregates (TestsDerived _ _ _ arms) = aggregatingArms arms
      -- whether the test reads only its callee's emptiness, which its orders and takes of at least one row keep: no
      -- binding, and a query whose rules aggregate not, under orders and literal takes alone, so the test reads their
      -- union (metis's nextPlace: `r.antijoin(greatest.bind({}), {})`, greatest an order and a take of one)
      emptinessOnly : Tested s -> Bool
      emptinessOnly (TestsQuery q _ _) = case (bindings, queryIn at q) of
        ([], Found callee) => case shapedRules callee.desc.body of
          Found (arms, layers@(_ :: _)) => not (aggregatingArms arms) && all keepsEmptiness layers
          _ => False
        _ => False
      emptinessOnly _ = False
      -- the arms' rows as a set: a query's bound to its arguments, a derived relation's its rules' union
      testedSet : (Env s) -> Tested s -> List Name -> Outcome (SetOut renv (b :: cenv))
      testedSet src (TestsQuery q bs rs) reads =
        boundSet fuel src renv (b :: cenv) q bs rs (\v => not (null (anyAtomReads v) && null (outerReads v))) reads
      testedSet src (TestsDerived _ d _ arms) _ = derivedSet fuel src renv (b :: cenv) d arms []
      -- the callee typed at its own nodes: a query checked against the test's binding, a derived relation projecting
      -- every attribute the bindings name
      testedCallee : (Env s) -> Tested s -> List Name -> Outcome (CalleeRegions {r = rosterOf (envOf s)} renv)
      testedCallee src t@(TestsQuery q bs rs) reads =
        if emptinessOnly t
          then andThen (calleeChecked src [] q bs rs (\v => not (null (outerReads v))) reads) (\c => checkedCallee fuel [] src renv q bs c c.checkedArms)
          else queryCallee fuel [] src renv q bs rs (\v => not (null (outerReads v))) reads
      testedCallee src (TestsDerived n d hq arms) reads = derivedCallee fuel [] src renv n d hq arms reads

  -- A disjunct as an arm of its disjunction's union under the current row: the one row where its predicates hold,
  -- under the semijoin or antijoin of each of its tests over the test's inner side.
  disjunctArm : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> Disjunct
             -> Outcome (Rel renv (b :: cenv) (MkHeading [] Refl))
  disjunctArm _ envB _ cenv b (DisjunctPred c) = mapOutcome (\p => oneRowWhere [p]) (plainPredicate envB (b :: cenv) c)
  disjunctArm fuel envB renv cenv b (DisjunctTest u) = chainArm fuel envB renv cenv b [] [u]
  disjunctArm fuel envB renv cenv b (DisjunctAll ps (t ::: ts)) = chainArm fuel envB renv cenv b ps (t :: ts)

  -- The one row under the current row where predicates `ps` hold, under the semijoin or antijoin of each test over its
  -- inner side (the row has no column to read).
  chainArm : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
          -> (b : (Heading (rosterOf (envOf s)))) -> List PlainConjunct -> List ExistTest -> Outcome (Rel renv (b :: cenv) (MkHeading [] Refl))
  chainArm fuel envB renv cenv b ps us =
    mapOutcome (\(preds, tested) => foldl (\cur, f => f cur) (oneRowWhere preds) tested)
      (both (gatherAll (plainPredicate envB (b :: cenv)) ps) (testsOf us))
    where
      testsOf : List ExistTest -> Outcome (List (Rel renv (b :: cenv) (MkHeading [] Refl) -> Rel renv (b :: cenv) (MkHeading [] Refl)))
      testsOf [] = Done []
      testsOf (u :: rest) =
        mapOutcome (\(MkRelOut _ inner, more) => (let inner' = thinRel (Drop ThinId) inner in \cur => case u.testKind of
                                                    CorrSemi => mkDJoin DSemi cur inner' SemiOut
                                                    CorrAnti => mkDJoin DAnti cur inner' AntiOut) :: more)
          (both (innerAt fuel (under envB u.testAt) renv cenv b u.testSource u.testBindings) (testsOf rest))

  ||| A correlated conjunct as a dependent join over the current relation (heading `b`), its tests and predicates read
  ||| under the environment `envB` of terms over `b :: cenv`: one test, its kind's join over its inner side; a
  ||| disjunction, the semijoin over the union of its disjuncts, each an arm of one row (the true relation) under the
  ||| current row: a predicate that row's selection, a test that row's semijoin or antijoin over its inner side (so
  ||| every arm has the one heading whatever its inner side's).
  correlateAt : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> Correlated
             -> Outcome (Correlation {r = rosterOf (envOf s)} renv cenv b)
  correlateAt fuel envB renv cenv b (OneTest t) =
    mapOutcome (\(MkRelOut h inner) => MkCorrelation t.testKind h inner)
      (innerAt fuel (under envB t.testAt) renv cenv b t.testSource t.testBindings)
  correlateAt fuel envB renv cenv b (AnyOf d1 d ds) =
    mapOutcome (\(a1, (a2, rest)) => MkCorrelation CorrSemi truthHeading (mkFacetUnion a1 a2 rest))
      (both (disjunctArm fuel envB renv cenv b d1)
            (both (disjunctArm fuel envB renv cenv b d) (gatherAll (disjunctArm fuel envB renv cenv b) ds)))

  -- Every correlated conjunct of a rule, each built at its own node, every refusal gathered.
  correlations : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (b : (Heading (rosterOf (envOf s)))) -> List Correlated
              -> Outcome (List (Correlation {r = rosterOf (envOf s)} renv cenv b))
  correlations fuel envB renv cenv b cs = gatherAll (correlateAt fuel envB renv cenv b) cs


  ||| A rule as sets, one per combination of the arms its slots place (one where it places none): its region typed
  ||| (typeRegion), each callee's arms placed in it, then each built (finishRegion).
  buildRule : {s : CheckedSchema} -> (fuel : Nat) -> Mode -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
           -> (Target (rosterOf (envOf s))) -> RuleDesc -> Outcome (NonEmpty (SetOut renv cenv))
  buildRule fuel mode visited env renv cenv target rule =
    andThen (typeRegion fuel mode visited env renv cenv target rule) (neGather (finishRegion env renv cenv target))

  -- A callee a rule binds as a set before its region, at its source's node: a bound query's rows as a set (boundSet),
  -- or a derived relation's definition's (its arms, typed at their own nodes, their union), each arm restricted to the
  -- rows the rule pins (pinnedOf): each pinned attribute the arm projects as a plain term (a grouping column, where the
  -- arm aggregates) equal to the term pinning it, beside its selection. Sound below an aggregation (a grouping column's
  -- equality picks whole groups), so the reader's key binds the definition's relations.
  setOf : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
       -> RuleDesc -> Unfolded s -> Outcome (SetOut renv cenv)
  setOf fuel env renv cenv rule (ByQuery q) =
    boundSet fuel (under env [AtKey "atoms", AtIndex q.index, AtKey "source"]) renv cenv q.query q.scalars q.rowsArgs
      (\v => not (null (anyAtomReads v) && null (outerReads v))) (ruleReadsOfAtom q.index rule)
  setOf Z env _ _ _ (ByDerived d) = refuse env (BoundQueryRefused d.relation ReadsItself)
  setOf (S f) env renv cenv rule (ByDerived d) =
    derivedSet f (under env [AtKey "atoms", AtIndex d.index, AtKey "source"]) renv cenv d.decl d.arms (pinnedOf d.index rule)

  ||| A derived relation's definition bound as a set, at the source reading it: its arms typed at their own nodes at its
  ||| declared heading (each binding every callee it reads as a set), each restricted to the rows its reader pins
  ||| (`pins`: each pinned attribute the arm's head reads as a plain term, a grouping column where it aggregates, equal to
  ||| the reader's term pinning it, beside its selection: sound below an aggregation, a grouping column's equality picks
  ||| whole groups), built, placed over the reader's correlation rows, their union.
  derivedSet : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
            -> Decl (envOf s) KRelation -> NonEmpty RuleDesc -> List (Name, ExprDesc) -> Outcome (SetOut renv cenv)
  derivedSet f at renv cenv d arms pins =
    let name = declName (envOf s) d
        hq = heading (envOf s) d
        denv = derivedEnv at d in
    andThen (neGather (\(j, x) => typeRegion f BindsAll [] (under denv [AtIndex j]) renv [] (Declared (OfDecl name) hq) x) (numberedArms arms)) (\regionss =>
      andThen (neGather (\t => andThen (pinned t) (\t' =>
                                 andThen (finishRegion at renv [] (Declared (OfDecl name) hq) t') (placedSet cenv [] [])))
                        (neConcat regionss))
        (unionOfSets at))
    where
      -- each pin of an attribute the region's head reads as a plain term, that term equal to the pinning one
      pinned : TypedRegion {r = rosterOf (envOf s)} renv [] Z -> Outcome (TypedRegion renv [] Z)
      pinned (MkTypedRegion out atoms bs cs th) =
        mapOutcome (\ps => MkTypedRegion out atoms bs (cs ++ concat ps) th) (gatherAll pin pins)
        where
          namedAs : Name -> AttrName -> Bool
          namedAs a n = case identName a.text of
            IsIdentName u => isAuthored u n
            NotIdentName _ => False
          termOfItem : Name -> List (AttrName, AnyExpr {r = rosterOf (envOf s)} out) -> Lookup (AnyExpr out)
          termOfItem a named = case findFirst (\(n, _) => namedAs a n) named of
            Found (_, e) => Found e
            Missing => Missing
          headTerms : List (AttrName, AnyExpr {r = rosterOf (envOf s)} out)
          headTerms = case th of
            OverRegion items => keyedItems items
            OverRow _ pb _ NoMarks items => map (\(n, MkAnyExpr t e) => (n, MkAnyExpr t (substExpr (SubstRow pb (SubstThin (thinNilOf out))) e))) (keyedItems items)
            -- a derived relation's rule states no mark (typeRegion); a marked head pins nothing
            OverRow _ _ _ (SomeMarks _ _ _) _ => []
          pin : (Name, ExprDesc) -> Outcome (List (Expr {r = rosterOf (envOf s)} out TyBool))
          pin (a, v) = case termOfItem a headTerms of
            Found e => andThen (operandAt at out v) (\x => mapOutcome (\c => [c]) (bindingEquality at e x))
            Missing => Done []

  ||| A bound query bound as a set, at its source's node: its arms, typed at their own nodes, each built, their union under
  ||| the orders and takes its body states (shapedSet, in its own environment), then placed over the reader's correlation
  ||| rows (its parameters the reader's arguments, typed at the argument's nodes over those rows). Its arguments read
  ||| none of what `readsItsAtom` names, so its rows, ordered and taken once, are every reading row's.
  boundSet : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> Name
          -> List ArgumentDesc -> List RowsArgumentDesc -> (readsItsAtom : ExprDesc -> Bool) -> (reads : List Name)
          -> Outcome (SetOut renv cenv)
  boundSet fuel at renv cenv q bs rs readsItsAtom reads =
    andThen (calleeChecked at [] q bs rs readsItsAtom reads) (\c =>
    andThen (unplacedSet fuel at renv q bs c) (\u =>
      andThen (gatherAll (argAt at cenv) u.unplacedParams) (\args => placedSet cenv args u.unplacedRows u.unplaced)))

  ||| A checked bound query's rows as a set over no correlation row (its arms, typed at their own nodes, each built, their
  ||| union under the orders and takes its body states, in its own environment), beside its scalar parameters, each at
  ||| its argument's node, and the reader's rows for its relation parameters: what its reader places over its own rows.
  unplacedSet : {s : CheckedSchema} -> (fuel : Nat) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> Name
             -> List ArgumentDesc -> Checked s -> Outcome (UnplacedSet s renv)
  unplacedSet Z at _ q _ _ = refuse at (BoundQueryRefused q ReadsItself)
  unplacedSet (S fuel) at renv q bs c =
    andThen (checkedCallee fuel [] at renv q bs c c.checkedArms) (\(MkCalleeRegions hq regions ps rows _ subject) =>
      andThen (andThen (neGather (\t => finishRegion at renv [] (Declared subject hq) t) regions) (unionOfSets at)) (\(MkSetOut h set) =>
        mapOutcome (MkUnplacedSet ps rows) (shapedSet (queryEnv at bs c) subject c.checkedShaping h set ByResultKey)))

  ||| A union of rules as a set, each rule at its own node, every other one at the heading of the first whose head states no
  ||| bare literal (headingFirst). A union of rules
  ||| is a set union: its rows are deduplicated by `=`, sound only where `=` is value identity.
  rulesUnion : {s : CheckedSchema} -> (fuel : Nat) -> Mode -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (Target (rosterOf (envOf s)))
            -> NonEmpty (Env s, RuleDesc) -> Outcome (SetOut renv cenv)
  rulesUnion fuel mode env renv cenv target arms0@(MkNonEmpty (e0, r) rs) =
    andThen unionTarget (\target' =>
    andThen (buildRule fuel mode [] e0 renv cenv target' r) (\(MkNonEmpty first more0) =>
      andThen (atHead first.setHeading e0 more0) (\firsts =>
      andThen (others first.setHeading rs) (\more => case firsts ++ more of
        [] => Done first
        (b :: bs) =>
          if unionIdentitySafe env.term.resolver first.setHeading first.setOut.setRel b bs
            then Done (MkSetOut first.setHeading (MkSetRel (mkFacetUnion first.setOut.setRel b bs) Refl))
            else notYet env UnionBeyondValueIdentity))))
    where
      -- the target the first arm is built at: its own, unless its head states a bare literal and another arm's does not,
      -- whose heading it then is built at (headingFirst), the arms kept in their order
      unionTarget : Outcome (Target (rosterOf (envOf s)))
      unionTarget = if not (bareLiteralHead r) then Done target else case headingFirst snd arms0 of
        MkNonEmpty (eh, rh) _ => if bareLiteralHead rh then Done target
          else mapOutcome (\(MkNonEmpty o _) => Declared (targetName target) o.setHeading) (buildRule fuel mode [] eh renv cenv target rh)
      atHead : (h : (Heading (rosterOf (envOf s)))) -> (Env s) -> List (SetOut {r = rosterOf (envOf s)} renv cenv) -> Outcome (List (Rel {r = rosterOf (envOf s)} renv cenv h))
      atHead h e os = gatherAll (\o => case atHeading h (asRelOut o) of
                                         Found r' => Done r'
                                         Missing => notYet (under e [AtKey "projection"]) RulesOfDifferentHeadings) os
      -- Every later arm is built at the first arm's heading (Declared), so its heads type at that heading's attributes
      -- (headTerm: a literal takes the attribute's type, a term of another type is refused at its head).
      others : (h : (Heading (rosterOf (envOf s)))) -> List (Env s, RuleDesc) -> Outcome (List (Rel {r = rosterOf (envOf s)} renv cenv h))
      others _ [] = Done []
      others h ((e, x) :: xs) = andThen (buildRule fuel mode [] e renv cenv (Declared (targetName target) h) x) (\os =>
        andThen (atHead h e (neToList os)) (\rs' => mapOutcome (rs' ++) (others h xs)))

  ||| A rule typed over its region, every part at its own node and every refusal gathered: its atoms (each callee it
  ||| places a slot of the callee's typed arms, each it binds as a set its set), its bindings, its plain conjuncts and its
  ||| head; with correlated conjuncts, its head over the binding row they are joined over. Then each slot filled by
  ||| each arm of its callee (expandAll): a region per combination.
  typeRegion : {s : CheckedSchema} -> (fuel : Nat) -> Mode -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s))))
            -> (Target (rosterOf (envOf s))) -> RuleDesc -> Outcome (NonEmpty (TypedRegion {r = rosterOf (envOf s)} renv cenv Z))
  typeRegion fuel mode visited env renv cenv target rule@(MkRule ads selection projection) =
    andThen (both (regionAtomsOf fuel mode visited env renv cenv rule) (partitionSelection env (selectionAt selection)))
      (\(MkSomeRegion slots out atoms, MkParts plain corr) =>
      let n = regionCount atoms
          hs = zip (regionSubjects (envLayer env) atoms) (reverse (atomHeadings out n))
          envR = { term.atoms := RegionAtoms n 0 hs (shiftRows n env).term.atoms } (shiftRows n env)
          ps = neToList projection
          names = projectionNames env ps
          region = both (bindingConjuncts envR out ads) (plains envR out plain)
          -- the head is typed under what the selection states of order (Typing.belowFacts), so a range it builds may rest on
          -- a conjunct `lt(lo, hi)`
          envH = { term.below := case region of { Done (_, cs) => belowFactsAll (refinedBase envR.term.resolver) cs; _ => [] } } envR
          -- a program's head may state a test as a value (a mark); a derived relation's or a row predicate's states none
          marks = case envSite env of
            ProgramRule _ => headMarks ps
            _ => []
          envB = { term.atoms := BindingRow 0 hs [] (shiftRows 1 env).term.atoms } (shiftRows 1 env) in
      andThen (case (corr, marks) of
        ([], []) => mapOutcome (\(_, ((bs, cs), items)) => MkTypedRegion out atoms bs cs (OverRegion items))
                (both names (both region (declaredHead envH target ps (headItems envH target out Z ps))))
        (_, []) => andThen (bindingRowOver env cenv out atoms) (\(MkBindingRowOf b pb fromRow) =>
              let envBH = { term.below := case region of
                    Done (_, cs) => belowFactsAll (refinedBase envR.term.resolver) (map (substExpr fromRow) cs)
                    _ => [] } (shiftLet envB) in
              mapOutcome (\(_, ((bs, cs), (djs, items))) => MkTypedRegion out atoms bs cs (OverRow b pb djs NoMarks items))
                (both names (both region (both (correlations fuel envB renv cenv b corr) (declaredHead envBH target ps (headItems envBH target (b :: cenv) Z ps))))))
        (_, m :: ms) => andThen (bindingRowOver env cenv out atoms) (\(MkBindingRowOf b pb fromRow) =>
              andThen (markedRow (OfLocal (envLayer env) "binding") b n (length (m :: ms))) (\b' =>
              andThen (rowByName {cenv} b b') (\toM =>
              -- the head's terms read its marks from the marked row: mark j at the node of the j-th
              let envF = { term.below := case region of
                    Done (_, cs) => belowFactsAll (refinedBase envR.term.resolver) (map (substExpr toM . substExpr fromRow) cs)
                    _ => [] }
                    (shiftLet ({ term.atoms := BindingRow 0 hs (map (\x => env.term.at ++ x.siteAt) (m :: ms)) (shiftRows 1 env).term.atoms } (shiftRows 1 env)))
                  markOf : MarkSite -> Outcome (Mark {r = rosterOf (envOf s)} renv cenv b)
                  markOf x = mapOutcome (\(MkRelOut h inner) => MkMark h inner) (innerAt fuel (under envB x.siteAt) renv cenv b x.markSource x.markBindings) in
              mapOutcome (\(_, ((bs, cs), (djs, ((mk, mks), items)))) => MkTypedRegion out atoms bs cs (OverRow b pb djs (SomeMarks n (mk ::: mks) b') items))
                (both names (both region (both (correlations fuel envB renv cenv b corr)
                  (both (both (markOf m) (gatherAll markOf ms)) (declaredHead envF target ps (headItems envF target (b' :: cenv) Z ps))))))))))
        (expandAll env cenv slots))

  ||| Every atom of a rule, each refused at its own `source` node, every refusal of an atom built on its own gathered; then
  ||| the region folded in rule order: each builtin's arguments, and each placed callee's, typed over the atoms before it
  ||| (a term reading an atom at or after it names an atom that region does not hold, refused at its node), so none reads
  ||| itself or a later atom. A builtin is read in a program's rule and in a derived relation's; a row predicate's is
  ||| refused (BuiltinRows): a row check reads its row alone.
  regionAtomsOf : {s : CheckedSchema} -> (fuel : Nat) -> Mode -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
               -> (cenv : List (Heading (rosterOf (envOf s)))) -> RuleDesc -> Outcome (SomeRegion {r = rosterOf (envOf s)} renv cenv)
  regionAtomsOf fuel mode visited env renv cenv rule@(MkRule ds _ _) =
    let binds = bindsOf env mode rule in
    andThen (gatherAll (\(j, MkAtom src _) => atomFrom (under env [AtKey "atoms", AtIndex j, AtKey "source"]) (lookupAssoc j binds) src) (indexed ds)) (\afs =>
      let factorMulti = case envSite env of
            ProgramRule _ => length (filter isMultiSlot afs) >= 2
            _ => False in
      folded factorMulti (MkSomeRegion Z cenv RNil) afs)
    where
      ruleAtoms : Nat
      ruleAtoms = length ds
      isMultiSlot : AtomFrom s renv cenv -> Bool
      isMultiSlot (SlotAt _ cr) = case cr.calleeRegions of
        MkNonEmpty _ (_ :: _) => True
        MkNonEmpty _ [] => False
      isMultiSlot _ = False
      -- A multi-arm callee's regions built as one FacetUnion set, or Missing when its heading is not union-identity safe
      -- (in which case the caller falls back to inline slot placement).
      asLateralSet : Env s -> CalleeRegions {r = rosterOf (envOf s)} renv -> Outcome (Lookup (SetOut renv []))
      asLateralSet at (MkCalleeRegions hq regions _ _ _ subject) =
        andThen (neGather (\t => finishRegion at renv [] (Declared subject hq) t) regions) (\(MkNonEmpty first rest) =>
          andThen (gatherAll (\o => case atHeading first.setHeading (asRelOut o) of
                                      Found r' => Done r'
                                      Missing => notYet (under at [AtKey "projection"]) RulesOfDifferentHeadings) rest) (\more =>
            case more of
              [] => Done (Found first)
              (b :: bs) =>
                if unionIdentitySafe at.term.resolver first.setHeading first.setOut.setRel b bs
                  then Done (Found (MkSetOut first.setHeading (MkSetRel (mkFacetUnion first.setOut.setRel b bs) Refl)))
                  else Done Missing))
      -- the headings of the atoms so far, in rule order
      prior : Nat -> List (Heading (rosterOf (envOf s))) -> List (Heading (rosterOf (envOf s)))
      prior Z _ = []
      prior _ [] = []
      prior (S k) (h :: hs) = prior k hs ++ [h]

      atomFrom : Env s -> Lookup (Binding s) -> SourceDesc -> Outcome (AtomFrom s renv cenv)
      atomFrom at (Found (PlacedAt u)) _ = mapOutcome (SlotAt at) (calleeOf fuel visited at renv rule u)
      atomFrom _ (Found (SetBound u)) _ = mapOutcome SetAt (setOf fuel env renv cenv rule u)
      atomFrom at (Found (LateralBound b)) _ =
        mapOutcome (LateralAt at) (andThen (calleeChecked at [] b.query b.scalars b.rowsArgs
                                               (\v => not (null (atomReads b.index v) && null (outerReads v))) (ruleReadsOfAtom b.index rule))
                                     (unplacedSet fuel at renv b.query b.scalars))
      atomFrom at Missing src = case (src, envSite at) of
        (SourceBuiltin c, ProgramRule _) => Done (BuiltinAt at c)
        (SourceBuiltin c, DerivedRule _ _) => Done (BuiltinAt at c)
        (SourceSumArm c t, ProgramRule _) => Done (SumArmAt at c t)
        (SourceSumArm c t, DerivedRule _ _) => Done (SumArmAt at c t)
        _ => mapOutcome OwnAtom (atomOf at renv cenv src)

      -- the environment of a term over the atoms before the `k`th, at `at`
      before : Nat -> List (Heading (rosterOf (envOf s))) -> Env s -> RegionAtoms {r = rosterOf (envOf s)} renv cenv cenv out m -> Env s
      before k out at as =
        { term.atoms := RegionAtoms ruleAtoms 0 (zip (regionSubjects (envLayer env) as) (prior k out)) (shiftRows k at).term.atoms } (shiftRows k at)

      folded : Bool -> SomeRegion {r = (rosterOf (envOf s))} renv cenv -> List (AtomFrom s renv cenv) -> Outcome (SomeRegion renv cenv)
      folded _ acc [] = Done acc
      folded fm (MkSomeRegion n out as) (OwnAtom (MkSomeAtom h a) :: rest) = folded fm (MkSomeRegion n (h :: out) (RAtom as h a)) rest
      folded fm (MkSomeRegion n out as) (SetAt (MkSetOut l set) :: rest) = folded fm (MkSomeRegion n (l :: out) (RSet as l set)) rest
      folded fm (MkSomeRegion n out as) (LateralAt at u :: rest) =
        andThen (gatherAll (argAt (before (regionCount as) out at as) out) u.unplacedParams) (\args =>
          andThen (placedSet out args u.unplacedRows u.unplaced) (\(MkSetOut l set) =>
            folded fm (MkSomeRegion n (l :: out) (RLateral as l set.setRel)) rest))
      folded fm (MkSomeRegion n out as) (BuiltinAt at c :: rest) =
        andThen (builtinOf (before (regionCount as) out at as) out c) (\(MkSomeBuiltin f b) =>
          folded fm (MkSomeRegion n (builtinHeading f :: out) (RBuiltin as (builtinHeading f) b Refl)) rest)
      -- a sum arm: its cell typed over the atoms before it, a value of a sum that declares the arm (else NotASum or
      -- ArmNotDeclared at its node); its heading the arm's fields, its rows the arm's array unnested (BSumArm)
      folded fm (MkSomeRegion n out as) (SumArmAt at c t :: rest) =
        andThen (sumArmOf (before (regionCount as) out at as) out c t) (\(MkSomeBuiltin f b) =>
          folded fm (MkSomeRegion n (builtinHeading f :: out) (RBuiltin as (builtinHeading f) b Refl)) rest)
      folded fm (MkSomeRegion n out as) (SlotAt at cr :: rest) =
        let placeInline : Outcome (SomeRegion renv cenv)
            placeInline =
              andThen (calleeArmsOf cr) (\c =>
              andThen (gatherAll (argAt (before (regionCount as) out at as) out) c.calleeParams) (\args =>
                folded fm (MkSomeRegion (S n) (c.calleeHeading :: out)
                          (RSlot as c.calleeHeading (MkSlot c.calleeArms args c.calleeRows at.term.at c.calleeName c.calleeSubject))) rest)) in
        if fm && isMultiSlot (SlotAt at cr)
          then andThen (asLateralSet at cr) (\res => case res of
                 Missing => placeInline
                 Found set =>
                   andThen (gatherAll (argAt (before (regionCount as) out at as) out) cr.regionsParams) (\args =>
                     andThen (placedSet out args cr.regionsRows set) (\(MkSetOut l placed) =>
                       folded fm (MkSomeRegion n (l :: out) (RLateral as l placed.setRel)) rest)))
          else placeInline

  ||| A callee a rule places at its atom, at the atom's source node, typed at its own: a bound query checked against its
  ||| binding and typed in its own environment (queryCallee); a derived relation's arms at its definition's node and
  ||| declared heading. Every attribute the rule reads of the atom is one the callee projects. A callee in `visited`
  ||| (the chain being placed) reads itself; `fuel` bounds the chain by the installation's queries and relations.
  calleeOf : {s : CheckedSchema} -> (fuel : Nat) -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
          -> RuleDesc -> Unfolded s -> Outcome (CalleeRegions {r = rosterOf (envOf s)} renv)
  calleeOf Z _ at _ _ (ByQuery b) = refuse at (BoundQueryRefused b.query ReadsItself)
  calleeOf Z _ at _ _ (ByDerived d) = refuse at (BoundQueryRefused d.relation ReadsItself)
  calleeOf (S fuel) visited at renv rule (ByQuery b) =
    queryCallee fuel visited at renv b.query b.scalars b.rowsArgs (\v => not (null (atomReads b.index v) && null (outerReads v)))
      (ruleReadsOfAtom b.index rule)
  calleeOf (S fuel) visited at renv rule (ByDerived d) = derivedCallee fuel visited at renv d.relation d.decl (heading (envOf s) d.decl) d.arms (ruleReadsOfAtom d.index rule)

  ||| A derived relation's definition at the source reading it, typed at its own node (derivedEnv) at heading `hq` (its declared
  ||| one, or its group keys' alone: groupKeyed), every attribute `reads` names one it projects. A relation in `visited` (the chain being placed) reads
  ||| itself; its arms are typed with `fuel`, its caller's less one.
  derivedCallee : {s : CheckedSchema} -> (fuel : Nat) -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
               -> Name -> Decl (envOf s) KRelation -> (hq : Heading (rosterOf (envOf s))) -> NonEmpty RuleDesc -> (reads : List Name)
               -> Outcome (CalleeRegions {r = rosterOf (envOf s)} renv)
  derivedCallee fuel visited at renv n d hq arms reads =
    let q = n.text
        projected = map (\(MkProjected p _) => p) (neToList arms.neHead.projection)
        name = declName (envOf s) d in
    if elem n visited then refuse at (BoundQueryRefused n ReadsItself)
    else case filter (\a => not (elem a projected)) reads of
      (a :: _) => refuse at (UnknownAttribute (OfLocal (envLayer at) q) a.text NoNearest)
      [] => mapOutcome (\regions => MkCalleeRegions hq (neConcat regions) [] [] n (OfDecl name))
              (neGather (\(j, x) => typeRegion fuel Unfolds (n :: visited) (under (derivedEnv at d) [AtIndex j]) renv [] (Declared (OfDecl name) hq) x)
                        (numberedArms arms))

  ||| A bound query at its source's node: checked against its binding (calleeChecked), its arms typed at their own
  ||| nodes in its own environment (its layer, its parameters at their declared types, its relation parameters their own
  ||| rows), the first at its own heads' types, which fix the query's heading, every later one at that heading.
  queryCallee : {s : CheckedSchema} -> (fuel : Nat) -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
             -> Name -> List ArgumentDesc -> List RowsArgumentDesc -> (readsItsAtom : ExprDesc -> Bool) -> (reads : List Name)
             -> Outcome (CalleeRegions {r = rosterOf (envOf s)} renv)
  queryCallee fuel visited at renv qn scalars rowsArgs readsItsAtom reads =
    andThen (calleeChecked at visited qn scalars rowsArgs readsItsAtom reads) (\c =>
      andThen (placedArms at qn c) (checkedCallee fuel visited at renv qn scalars c))

  ||| A checked query's arms `arms` typed at their own nodes in its own environment (queryEnv), the first at its own
  ||| heads' types, which fix the query's heading, every later one at that heading.
  checkedCallee : {s : CheckedSchema} -> (fuel : Nat) -> (visited : List Name) -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
               -> Name -> List ArgumentDesc -> Checked s -> NonEmpty RuleDesc -> Outcome (CalleeRegions {r = rosterOf (envOf s)} renv)
  checkedCallee fuel visited at renv qn scalars c arms0@(MkNonEmpty a as) =
      let q = qn.text
          subject = OfLocal c.checkedQuery.layer q
          qenv = queryEnv at scalars c
          -- the first arm typed at its own heads, unless it states a bare literal and another arm does not, whose
          -- heading it is then typed at (headingFirst)
          firstTarget : Outcome (Target (rosterOf (envOf s)))
          firstTarget = if not (bareLiteralHead a) then Done (Inferred subject) else case headingFirst snd (numberedArms arms0) of
            MkNonEmpty (k, x) _ => if bareLiteralHead x then Done (Inferred subject)
              else andThen (typeRegion fuel Unfolds (qn :: visited) (under qenv [AtIndex k]) renv [] (Inferred subject) x) (\xs =>
                     mapOutcome (Declared subject) (regionHeading (Inferred subject) xs.neHead)) in
      andThen firstTarget (\t0 =>
      andThen (both (rowsArgsOf at renv c.checkedSources) (typeRegion fuel Unfolds (qn :: visited) (under qenv [AtIndex Z]) renv [] t0 a)) (\(rows, first) =>
        andThen (regionHeading t0 first.neHead) (\hq =>
          mapOutcome (\rest => MkCalleeRegions hq (neConcat (MkNonEmpty first rest)) (scalarArgs c.checkedScalars scalars) rows qn subject)
            (gatherAll (\(j, x) => typeRegion fuel Unfolds (qn :: visited) (under qenv [AtIndex (S j)]) renv [] (Declared subject hq) x) (indexed as)))))

------------------------------------------------------------------------------------------------------------------------
-- Relation expressions: nested-relational normal form
------------------------------------------------------------------------------------------------------------------------

record SomeChildren {0 r : Roster} (renv : List (Heading r)) (ctx : List (Heading r)) where
  constructor MkSomeChildren
  kidTys : List (OutChild r)
  kids : Children {r} renv ctx kidTys

||| A relation expression part-built: its root, order, children (read under the root's row) and paging.
export
record Shaped {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) where
  constructor MkShaped
  shHeading : (Heading r)
  shRel : Rel {r} renv cenv shHeading
  shOrder : ResultOrder {r} shHeading
  shChildren : List (Name, Cardinality, SomePlan {r} renv (shHeading :: cenv))
  shPage : PageSpec

childrenOf : List (Name, Cardinality, SomePlan {r} renv ctx) -> SomeChildren renv ctx
childrenOf [] = MkSomeChildren [] NoChildren
childrenOf ((n, c, MkSomePlan t p) :: rest) = case childrenOf rest of
  MkSomeChildren tys ks => MkSomeChildren (MkOutChild n.text c t :: tys) (Child n.text c p ks)

toPlan : Shaped {r} renv cenv -> SomePlan renv cenv
toPlan (MkShaped h r o cs _) = case childrenOf cs of
  MkSomeChildren tys ks => MkSomePlan (OutNode h tys) (MkNestedPlan r o ks)

dirOf : Desc.Ast.Direction -> Logical.Rel.Direction
dirOf Ascending = Asc
dirOf Descending = Desc

-- The columns an ordering names, each resolved at its node under `at` (an attribute its heading lacks refused there).
orderCols : {s : CheckedSchema} -> (Env s) -> RuleSubject -> (h : (Heading (rosterOf (envOf s)))) -> Nat -> List OrderingDesc -> Outcome (List (ColOrder {r = rosterOf (envOf s)} h))
orderCols _ _ _ _ [] = Done []
orderCols at q h j (MkOrdering a d :: rest) = case identName (a.text) of
  IsIdentName u => case lookupColNamed h (Authored u) of
    ColFound _ c => mapOutcome (MkColOrder c (dirOf d) ::) (orderCols at q h (S j) rest)
    ColMissing => unknown
  NotIdentName _ => unknown
  where
    unknown : Outcome (List (ColOrder {r = rosterOf (envOf s)} h))
    unknown = refuse (under at [AtIndex j, AtKey "attribute"]).term (UnknownAttribute q (a.text) NoNearest)

-- An ordering's columns, at least one (the description's own).
orderColsOf : {s : CheckedSchema} -> (Env s) -> RuleSubject -> (h : (Heading (rosterOf (envOf s)))) -> NonEmpty OrderingDesc -> Outcome (NonEmpty (ColOrder {r = rosterOf (envOf s)} h))
orderColsOf at q h (MkNonEmpty o os) = andThen (orderCols at q h 0 [o]) (\first => case first of
  [c] => mapOutcome (MkNonEmpty c) (orderCols at q h 1 os)
  _ => ice (WasEmpty (EmptyOf MAttribute) WholeInstallation))

-- An order over a heading's columns, as order keys over the ordered row (row 0).
orderByOf : (h : (Heading r)) -> NonEmpty (ColOrder {r} h) -> OrderBy (h :: cenv)
orderByOf h (MkNonEmpty c cs) = MkOrderBy (key c) (map key cs)
  where
    key : ColOrder {r} h -> OrderKey (h :: cenv)
    key (MkColOrder col d) = MkOrderKey (ECol (MkRowIx Z Refl) col) d

||| A result's key, by its head: a grouped head's grouping attributes (GROUP BY makes them a key, every aggregate a
||| function of them), in its heading's order; any other head its whole heading (a set's every attribute). A head of no
||| key (a grouping by no attribute, a heading of none) is at most one row.
public export
data ResultKey : (Heading r) -> Type where
  KeyedBy : NonEmpty (ColOrder {r} h) -> ResultKey h
  AtMostOneRow : ResultKey h

||| Which attributes of a grouped head are its grouping terms, in its heading's order.
groupKeyFlags : Grouping {r} ctx fs -> List Bool
groupKeyFlags GroupNil = []
groupKeyFlags (GroupKey _ rest) = True :: groupKeyFlags rest
groupKeyFlags (GroupAgg _ _ _ rest) = False :: groupKeyFlags rest

||| A set's key by its whole heading: its every attribute ascending, or none for a heading of no attribute.
export
wholeHeadingKey : (h : (Heading r)) -> ResultKey h
wholeHeadingKey h = case headingColumns h of
  [] => AtMostOneRow
  ((_ ** c) :: cs) => KeyedBy (MkNonEmpty (MkColOrder c Asc) (map (\(_ ** k) => MkColOrder k Asc) cs))

||| A term's result key, read off its head: through a let to its body, an order to its input.
export
resultKeyOf : (h : (Heading r)) -> Rel {r} renv cenv h -> ResultKey h
resultKeyOf h (GroupBy _ _ g _) = ascending (map fst (filter snd (zip (headingColumns h) (groupKeyFlags g))))
  where
    ascending : List (tp : (ScalarTy r) ** ColIx {r} h tp) -> ResultKey h
    ascending [] = AtMostOneRow
    ascending ((_ ** c) :: cs) = KeyedBy (MkNonEmpty (MkColOrder c Asc) (map (\(_ ** k) => MkColOrder k Asc) cs))
resultKeyOf h (Let _ body _) = resultKeyOf h body
resultKeyOf h (OrderLimit input _ _) = resultKeyOf h input
resultKeyOf h _ = wholeHeadingKey h

||| The order a read's result leaves the database in, as an OrderBy over its heading: its declared columns, or
||| (ByResultKey) its result key ascending (resultKeyOf), the canonical result order; none for a result of at most one
||| row. The one source of a result's ORDER BY: RelTake reads it, and the planner orders a ByResultKey root by it.
export
resultOrderBy : (h : (Heading r)) -> ResultOrder {r} h -> Rel {r} renv cenv h -> ResultKey h
resultOrderBy _ (ByColumns cs) _ = KeyedBy cs
resultOrderBy h ByResultKey rel = resultKeyOf h rel

||| A root ordered by a result key: a nested child's, its own term's key (resultOrderBy over the child under its
||| dependent join), so a grouped child is ordered by its grouping attributes, any other by its whole heading.
export
orderedRootBy : {0 renv : List (Heading r)} -> {h : (Heading r)} -> ResultKey h -> Rel renv [] h -> Rel renv [] h
orderedRootBy _ r@(OrderLimit _ _ _) = r
orderedRootBy (KeyedBy cs) r = mkOrderLimit r (ExactOrder (orderByOf h cs) Unlimited)
orderedRootBy AtMostOneRow r = r

||| A relation without the order it is only sorted by (an order and no limit), which an order over it replaces.
unordered : Rel {r} renv cenv h -> Rel {r} renv cenv h
unordered (OrderLimit input (ExactOrder _ Unlimited) _) = input
unordered q = q

||| A read's root as it leaves the database: ordered by its result order (resultOrderBy), unless it already is one
||| order and limit (an ordered, taken or nearest read) or holds at most one row. Every NestedPlan root a read or a
||| read-back holds is built so; the planner drops the ORDER BY of a root it proves holds at most one row (Opt.Rules).
export
orderedRoot : {0 renv : List (Heading r)} -> {h : (Heading r)} -> ResultOrder {r} h -> Rel renv [] h -> Outcome (Rel renv [] h)
orderedRoot o r = Done (orderedRootBy (resultOrderBy h o r) r)

-- A read's shape with its root ordered as it leaves the database.
orderedShape : {0 r : Roster} -> {0 renv : List (Heading r)} -> Shaped {r} renv [] -> Outcome (Shaped {r} renv [])
orderedShape sh = mapOutcome (\rel => { shRel := rel } sh) (orderedRoot (shOrder sh) (shRel sh))

-- The public take parameter is a natural. Widen it for the int8 limit without changing its input type.
countOf : {s : CheckedSchema} -> {0 cenv : List (Heading (rosterOf (envOf s)))} -> Env s -> CountDesc -> Outcome (Expr cenv TyInt8)
countOf _ (CountLiteral n) = Done (ELit TyInt8 (LitInteger (safeInteger n)))
countOf env (CountParam p) = case lookupMap p (envParams env) of
  Found TyInt8 => Done (EParam (p.text) TyInt8)
  Found TyNatural => Done (EApply (FnCast TyNatural TyInt8) (ArgCons (EParam p.text TyNatural) ArgNil))
  Found t => ice (Mistyping (TermType SpellInt8 (icedTy t)))
  Missing => ice (Missed (LookupMember MParameter (SubjectNode env.term.at)))

||| An order by `cols` over a relation of heading `h`, every row kept.
orderSpecOf : (h : (Heading r)) -> NonEmpty (ColOrder {r} h) -> OrderSpec {r} cenv h
orderSpecOf h cols = ExactOrder (orderByOf h cols) Unlimited

||| A take of `n` rows of `rel`, in its result order (resultOrderBy); a result of at most one row keeps its row in any
||| order: its whole heading's, as a set's.
takeSpecOf : {h : (Heading r)} -> ResultOrder {r} h -> Rel {r} renv cenv h -> Expr cenv TyInt8 -> Outcome (OrderSpec {r} cenv h)
takeSpecOf o rel n = case (resultOrderBy h o rel, wholeHeadingKey h) of
  (KeyedBy cs, _) => Done (ExactOrder (orderByOf h cs) (LimitTo n))
  (AtMostOneRow, KeyedBy cs) => Done (ExactOrder (orderByOf h cs) (LimitTo n))
  (AtMostOneRow, AtMostOneRow) => ice (WasEmpty (EmptyOf MAttribute) WholeInstallation)

-- A bound query's set under each order and take its body states, innermost first, at the query's own node (`at`, its
-- parameters its own: placing the set substitutes the reader's arguments, a take's count among them). An order is
-- the result order a later take keeps its rows in (one order and limit, never a sort under it; an order no take
-- follows orders no set); a take is an order and limit over the set, a set (rowsOf reads through it), so it keeps the
-- set's proof.
shapedSet _ _ [] h set _ = Done (MkSetOut h set)
shapedSet at q (ShapeOrder by :: layers) h set _ =
  andThen (orderColsOf (under at [AtKey "by"]) q h by) (\cols => shapedSet at q layers h set (ByColumns cols))
shapedSet at q (ShapeTake count :: layers) h (MkSetRel rel prf) o =
  andThen (countOf at count) (\n =>
    andThen (takeSpecOf o rel n) (\spec => shapedSet at q layers h (MkSetRel (mkOrderLimit rel spec) prf) o))


-- The union of a rule set's arms, each paired with its index: every rule at the first rule's heading, each built at its
-- arm's node, placing the callees it reads. Its fuel bounds a chain of callees placed or bound by the installation's
-- queries and relations.
unionOf : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (Target (rosterOf (envOf s))) -> NonEmpty (Nat, RuleDesc)
         -> Outcome (RelOut renv cenv)
unionOf env renv cenv target ps =
  mapOutcome asRelOut (rulesUnion (S (remainingIn env + declarationCount (envOf s) KRelation)) Unfolds env renv cenv target (neMap (\(j, r) => (under env [AtIndex j], r)) ps))

||| The rows a reader's rules state, each a let around `body` (in order, each built once at the node of the arm stating
||| it, under the reader's parameters and the lets before it, reading none of the rule's atoms), read by its name
||| (atomOf). A value is a union of rules, each placing the callees it reads, whose union is of the parameter's heading
||| (calleeChecked holds it to that heading exactly).
letBound : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
        -> (cenv : List (Heading (rosterOf (envOf s)))) -> List StatedRows
        -> ((Env s) -> (renv' : List (Heading (rosterOf (envOf s)))) -> Outcome (RelOut renv' cenv))
        -> Outcome (RelOut renv cenv)
letBound env renv cenv [] body = body env renv
letBound env renv cenv (MkStatedRows name valueNode q p v :: rest) body =
  let at = { term.atoms := NoAtoms, term.at := valueNode } env in
  case v of
    RelRules arms =>
      andThen (unionOf (under at [AtKey "arms"]) renv cenv (Inferred (OfLocal (envLayer env) (p.text))) (numberedArms arms))
        (\(MkRelOut h bound) =>
          mapOutcome (\(MkRelOut h' inner) => MkRelOut h' (mkLet bound inner))
            (letBound ({ envLets $= ((name, 0, h) ::) } (shiftLet env)) (h :: renv) cenv rest body))
    _ => notYet at RowsBeyondRules

||| The values the queries a reader reads state, each a let around `body` in order (liftedStated: a value before the
||| values of the queries it reaches): typed in its callee's scope (its layer, its relation parameters at their headings,
||| its binding) over no correlation row, then instantiated by its read's rows (rowsArgsOf over the binding, the
||| outermost reader's rows: its relation parameters or the lets bound so far), so a callee's relation parameter reads the
||| rows its reader binds. Each is built once, named by the value and its read's binding (valueLet).
letLifted : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s))))
         -> (cenv : List (Heading (rosterOf (envOf s)))) -> List (LiftedRows s)
         -> ((Env s) -> (renv' : List (Heading (rosterOf (envOf s)))) -> Outcome (RelOut renv' cenv))
         -> Outcome (RelOut renv cenv)
letLifted env renv cenv [] body = body env renv
letLifted env renv cenv (MkLiftedRows (MkStatedRows name valueNode q p v) layer rowTys abs :: rest) body =
  let scope = { term.context := env.term.context, envLets := env.envLets, envRowsAbs := abs, envScalarAbs := Just [] }
                (mkEnv s env.envNames env.envSite layer emptyMap (mapFromList rowTys) valueNode) in
  case v of
    RelRules arms =>
      andThen (both (unionOf (under scope [AtKey "arms"]) renv [] (Inferred (OfLocal layer (p.text))) (numberedArms arms))
                    (rowsArgsOf env renv abs))
        (\(MkRelOut h bound, rows) =>
          let inst = instRel ThinId (SubstThin (thinNilOf cenv)) NoParams (rowsSubOf rows) bound in
          mapOutcome (\(MkRelOut h' inner) => MkRelOut h' (mkLet inst inner))
            (letLifted ({ envLets $= ((name, 0, h) ::) } (shiftLet env)) (h :: renv) cenv rest body))
    _ => notYet scope RowsBeyondRules

------------------------------------------------------------------------------------------------------------------------
-- DAG-shared closed query hoisting (linear O(D + R) elaboration for multi-use / multi-arm query DAGs)
------------------------------------------------------------------------------------------------------------------------

-- Whether a column of a checked schema relation can serve as an index-seek equality column (matching
-- Analysis.Cover.exceedsBtree and Analysis.Index.wholeReads, staying inside `-- layer ir`).
seekableCol : (s : CheckedSchema) -> QualName -> Nat -> Bool
seekableCol s rel colPos = case relationNamed s rel of
  Missing => False
  Found d => case definition s d of
    ImportedFrom _ => any (\k => columnPos (keyColumns k).neHead == colPos) (neToList (keys s d))
    _ => case indexList colPos (neToList (columns s d)) of
      Missing => False
      Found col => case colDatum (S (sumCount s)) (columnType s col) (columnBytes s col) of
        Datum b al => entryBytes [(b, al)] <= cast pgBtreeMaxItemBytes
        _ => False
  where
    bytesOf : TypeFacts -> ByteBound
    bytesOf (TextFacts t) = t.bytes
    bytesOf (ByteaFacts b) = b.bytes
    bytesOf _ = NoByteBound

    unwrap : ScalarTy (rosterOf (envOf s)) -> ByteBound -> (ScalarTy (rosterOf (envOf s)), ByteBound)
    unwrap (TyRefinement sl) b =
      let d' = MkDecl {e = envOf s} sl
          fb = case bytesOf (refinementFacts s d') of
                 AtMostBytes n => AtMostBytes n
                 NoByteBound => b
       in (refinementBaseTy s d', fb)
    unwrap t b = (t, b)

    colDatum : Nat -> ScalarTy (rosterOf (envOf s)) -> ByteBound -> KeyDatum
    colDatum Z _ _ = Unresolved
    colDatum (S k) t0 b0 = case unwrap t0 b0 of
      (TyNumeric (NumericFixed p _ _), _) =>
        Datum (8 + 2 * (integerToNat ((the Integer (cast p)) `div` 4) + 2)) Align4
      (TyRange rg, _) => case rangeBase rg of
        RangeInt4 => Datum 17 Align4
        RangeDate => Datum 17 Align4
        RangeInt8 => Datum 25 Align8
        RangeTimestamp => Datum 25 Align8
        RangeNumeric => Unsized KeyOverUnfixedRange
      (t, b) =>
        scalarTyDatum (\sl => cellOf (map (map (\f => colDatum k f.ty f.bytes)) (sumArmTypes s (MkDecl sl)))) t b

data BoundAtomKind = KSeed | KTable QualName | KUnseededLet

-- Flatten outermost `EAnd` conjunctions of a selection list.
mutual
  flatConj : Expr {r} ctx TyBool -> List (Expr {r} ctx TyBool)
  flatConj (EAnd x y ys) = flatConj x ++ flatConj y ++ flatConjList ys
  flatConj e = [e]

  flatConjList : List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool)
  flatConjList [] = []
  flatConjList (x :: xs) = flatConj x ++ flatConjList xs

-- Extract `(atomRow, colPos) = rhsCols` constraints from a `Join`'s selection and pushed output columns.
joinEqConstraints : (n : Nat) -> List Nat -> List (Expr {r} ctx TyBool) -> Proj {r} ctx fs -> List ((Nat, Nat), List (Nat, Nat))
joinEqConstraints n outerCols sel proj =
  concatMap fromPred (flatConjList sel) ++ fromProj 0 proj
  where
    colOf : Expr {r} ctx tp -> Lookup (Nat, Nat)
    colOf (ECol ri ci) = if rowPos ri < n then Found (rowPos ri, colPos ci) else Missing
    colOf _ = Missing

    fromPred : Expr {r} ctx TyBool -> List ((Nat, Nat), List (Nat, Nat))
    fromPred e = case equalityRead e of
      EqualityOf a b =>
        (case colOf a of { Found rc => [(rc, exprCols b)]; Missing => [] })
        ++ (case colOf b of { Found rc => [(rc, exprCols a)]; Missing => [] })
      NotAnEquality => case e of
        EIn lhs _ _ => case colOf lhs of { Found rc => [(rc, [])]; Missing => [] }
        _ => []

    fromProj : {0 fs' : List (Attribute r)} -> Nat -> Proj {r} ctx fs' -> List ((Nat, Nat), List (Nat, Nat))
    fromProj _ ProjNil = []
    fromProj pos (ProjCons e rest) =
      (if elem pos outerCols then (case colOf e of { Found rc => [(rc, [])]; Missing => [] }) else [])
      ++ fromProj (S pos) rest

-- Atom kinds indexed by row position (row 0 = last atom in `AtomsSnoc`).
atomKindsOf : Maybe Nat -> Nat -> Atoms {r} renv cenv out -> List (Nat, BoundAtomKind)
atomKindsOf _ _ AtomsNil = []
atomKindsOf unseeded i (AtomsSnoc rest a) = (i, kindOf a) :: atomKindsOf unseeded (S i) rest
  where
    kindOf : Atom {r} renv cenv h -> BoundAtomKind
    kindOf (AtomRel (MkRelRef q _ _ _)) = KTable q
    kindOf (AtomDerived (MkDerivedRef q _ _)) = KTable q
    kindOf (AtomLet _ ix) = if unseeded == Just (letPos ix) then KUnseededLet else KSeed
    kindOf _ = KSeed
atomKindsOf unseeded i (AtomsBuiltin rest _ _) = (i, KSeed) :: atomKindsOf unseeded (S i) rest

-- Close atom reachability under seekable-column equalities from already-reached atoms and outer correlation rows (`>= n`).
closeReached : (s : CheckedSchema) -> Nat -> Nat -> List (Nat, BoundAtomKind) -> List ((Nat, Nat), List (Nat, Nat)) -> List Nat -> List Nat
closeReached _ _ Z _ _ reached = reached
closeReached s n (S fuel) atoms eqs reached =
  let added = concatMap tryAtom atoms in
  if isNil added then reached else closeReached s n fuel atoms eqs (reached ++ added)
  where
    rhsBound : List (Nat, Nat) -> Bool
    rhsBound = all (\(r, _) => r >= n || elem r reached)
    tryAtom : (Nat, BoundAtomKind) -> List Nat
    tryAtom (i, KTable q) =
      if elem i reached then []
      else if any (\((r, c), rhs) => r == i && seekableCol s q c && rhsBound rhs) eqs then [i] else []
    tryAtom _ = []

-- Whether a `Grouping` has at least one `GroupKey` (so `Opt.GroupPush` may push predicates through it) and which input
-- columns correspond to `outerCols`.
groupPushedCols : List Nat -> Grouping {r} ctx fs -> (Bool, List Nat)
groupPushedCols outerCols g0 = go 0 g0 False []
  where
    go : {0 fs' : List (Attribute r)} -> Nat -> Grouping {r} ctx fs' -> Bool -> List Nat -> (Bool, List Nat)
    go _ GroupNil hasKey acc = (hasKey, acc)
    go pos (GroupKey e rest) _ acc =
      let acc' = if elem pos outerCols then case e of
                   ECol ri ci => if rowPos ri == 0 then colPos ci :: acc else acc
                   _ => acc
                 else acc in
      go (S pos) rest True acc'
    go pos (GroupAgg _ _ _ rest) hasKey acc = go (S pos) rest hasKey acc

-- Whether a `Rel` is a `GroupBy` (or `FacetUnion`/`Let` over `GroupBy`s) with non-empty grouping keys that
-- `Opt.GroupPush` can push join-bound columns into.
mutual
  canPushGroupCols : Rel {r} renv cenv h -> Bool
  canPushGroupCols (GroupBy _ _ g _) = fst (groupPushedCols [] g)
  canPushGroupCols (FacetUnion a b rest _) = canPushGroupCols a && canPushGroupCols b && canPushGroupColsList rest
  canPushGroupCols (Let _ body _) = canPushGroupCols body
  canPushGroupCols _ = False

  canPushGroupColsList : List (Rel {r} renv cenv h) -> Bool
  canPushGroupColsList [] = True
  canPushGroupColsList (x :: xs) = canPushGroupCols x && canPushGroupColsList xs

-- Whether a `Rel` reads `AtomLet target`.
mutual
  atomsReadsLet : Nat -> Atoms {r} renv cenv out -> Bool
  atomsReadsLet _ AtomsNil = False
  atomsReadsLet k (AtomsSnoc rest (AtomLet _ ix)) = letPos ix == k || atomsReadsLet k rest
  atomsReadsLet k (AtomsSnoc rest _) = atomsReadsLet k rest
  atomsReadsLet k (AtomsBuiltin rest _ _) = atomsReadsLet k rest

  relReadsLet : Nat -> Rel {r} renv cenv h -> Bool
  relReadsLet k (Join _ atoms _ _ _ _) = atomsReadsLet k atoms
  relReadsLet k (GroupBy _ input _ _) = relReadsLet k input
  relReadsLet k (OrderLimit input _ _) = relReadsLet k input
  relReadsLet k (FacetUnion a b rest _) = relReadsLet k a || relReadsLet k b || relsReadsLet k rest
  relReadsLet k (Fix base arm _) = relReadsLet k base || relReadsLet (S k) arm
  relReadsLet k (Let bound body _) = relReadsLet k bound || relReadsLet (S k) body
  relReadsLet k (DJoin _ left right _ _) = relReadsLet k left || relReadsLet k right

  relsReadsLet : Nat -> List (Rel {r} renv cenv h) -> Bool
  relsReadsLet _ [] = False
  relsReadsLet k (x :: xs) = relReadsLet k x || relsReadsLet k xs

-- Intersect two `Maybe (Bool, List Nat)` let-pin summaries (Nothing = unreached table or unsafe; Just (False, _) = target
-- let not read; Just (True, cols) = target let read and every read guarantees columns `cols` are bound).
mergeLetPins : Maybe (Bool, List Nat) -> Maybe (Bool, List Nat) -> Maybe (Bool, List Nat)
mergeLetPins Nothing _ = Nothing
mergeLetPins _ Nothing = Nothing
mergeLetPins (Just (False, _)) x = x
mergeLetPins x (Just (False, _)) = x
mergeLetPins (Just (True, xs)) (Just (True, ys)) =
  let common = filter (\c => elem c ys) xs in
  if isNil common then Nothing else Just (True, common)

-- Conservative `-- layer ir` self-boundness check: returns True only when every table scan inside `q` is reached by a
-- seekable equality from a seed (`AtomRows`, `AtomLet`, `AtomValues`, `AtomsBuiltin`, param, claim, literal, or outer
-- correlation row), or via `Opt.GroupPush` pushing join-bound grouping keys from a `Let`'s body into its `GroupBy` bound.
mutual
  selfBoundedWith : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                 -> List Nat -> Rel {r = rosterOf (envOf s)} renv cenv h -> Bool
  selfBoundedWith s outerCols (Join _ atoms sel proj _ _) =
    let n = atomsCount atoms
        ks = atomKindsOf Nothing 0 atoms
        eqs = joinEqConstraints n outerCols sel proj
        seeds = concatMap (\(i, k) => case k of { KSeed => [i]; _ => [] }) ks
        reached = closeReached s n n ks eqs seeds in
    all (\(i, k) => case k of { KTable _ => elem i reached; _ => True }) ks
  selfBoundedWith s outerCols (GroupBy _ input g _) =
    let (hasKey, pushed) = groupPushedCols outerCols g in
    selfBoundedWith s (if hasKey then pushed else []) input
  selfBoundedWith s _ (OrderLimit input _ _) = selfBoundedWith s [] input
  selfBoundedWith s outerCols (FacetUnion a b rest _) =
    selfBoundedWith s outerCols a && selfBoundedWith s outerCols b && selfBoundedList s outerCols rest
  selfBoundedWith s _ (Fix base arm _) = selfBoundedWith s [] base && selfBoundedWith s [] arm
  selfBoundedWith s _ (DJoin _ left right _ _) = selfBoundedWith s [] left && selfBoundedWith s [] right
  selfBoundedWith s outerCols (Let bound body _) =
    if selfBoundedWith s [] bound then selfBoundedWith s outerCols body
    else if canPushGroupCols bound then case letPinsIn s 0 body of
      Just (True, cols@(_ :: _)) => selfBoundedWith s cols bound
      _ => False
    else False

  selfBoundedList : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                 -> List Nat -> List (Rel {r = rosterOf (envOf s)} renv cenv h) -> Bool
  selfBoundedList _ _ [] = True
  selfBoundedList s outerCols (x :: xs) = selfBoundedWith s outerCols x && selfBoundedList s outerCols xs

  letPinsIn : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
           -> Nat -> Rel {r = rosterOf (envOf s)} renv cenv h -> Maybe (Bool, List Nat)
  letPinsIn s target (Join _ atoms sel proj _ _) =
    let n = atomsCount atoms
        ks = atomKindsOf (Just target) 0 atoms
        eqs = joinEqConstraints n [] sel proj
        seeds = concatMap (\(i, k) => case k of { KSeed => [i]; _ => [] }) ks
        unseededRows = concatMap (\(i, k) => case k of { KUnseededLet => [i]; _ => [] }) ks
        reached1 = closeReached s n n ks eqs seeds
        rhsBound1 = \rhs : List (Nat, Nat) => all (\(r, _) => r >= n || elem r reached1) rhs
        colsPerRow = map (\u => nub (concatMap (\((r, c), rhs) => if r == u && rhsBound1 rhs then [c] else []) eqs)) unseededRows
        allUnseededPinned = all (not . isNil) colsPerRow
        reached2 = if isNil unseededRows || not allUnseededPinned then reached1
                   else closeReached s n n ks eqs (reached1 ++ unseededRows)
        allTablesOk = all (\(i, k) => case k of { KTable _ => elem i reached2; _ => True }) ks in
    if not allTablesOk then Nothing
    else case colsPerRow of
      [] => Just (False, [])
      (c0 :: cs) =>
        let common = foldl (\acc, xs => filter (\x => elem x xs) acc) c0 cs in
        if isNil common then Nothing else Just (True, common)
  letPinsIn s target (GroupBy _ input _ _) = letPinsIn s target input
  letPinsIn s target (OrderLimit input _ _) = letPinsIn s target input
  letPinsIn s target (FacetUnion a b rest _) =
    mergeLetPins (letPinsIn s target a) (mergeLetPins (letPinsIn s target b) (letPinsList s target rest))
  letPinsIn s target q@(Fix base arm _) =
    if relReadsLet target base || relReadsLet (S target) arm then Nothing
    else if selfBoundedWith s [] q then Just (False, []) else Nothing
  letPinsIn s target (DJoin _ left right _ _) =
    mergeLetPins (letPinsIn s target left) (letPinsIn s target right)
  letPinsIn s target (Let bound body _) =
    mergeLetPins (letPinsIn s target bound) (letPinsIn s (S target) body)

  letPinsList : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
             -> Nat -> List (Rel {r = rosterOf (envOf s)} renv cenv h) -> Maybe (Bool, List Nat)
  letPinsList _ _ [] = Just (False, [])
  letPinsList s target (x :: xs) = mergeLetPins (letPinsIn s target x) (letPinsList s target xs)

-- Raise-safety and leakproofness gate for DAG-shared `QueryLet` hoisting (`-- layer ir`, strictly combining
-- `Opt.Rewrite.relGrade = Total` and `Access.Terms.effectsOfWith = Pure` with no `null (exprCols e)` bypass except
-- `epochMicros(now())`). Rejects all `ECall`, `EStamp`, `AtomCall`, unproved partial functions (`div`, `mod`, casts,
-- `int8` overflow, regex/search/parse), floating-point/money `SUM`/`MEAN`, and variable `LIMIT`s so a hoisted CTE can
-- never raise on extra rows, change call counts, or leak hidden rows through an error channel.
hoistLeakproofFn : RefinementEq r -> ScalarFn r -> Bool
hoistLeakproofFn _ (FnCompare _ (TyNumeric _)) = True
hoistLeakproofFn _ (FnLeast (TyNumeric _)) = True
hoistLeakproofFn _ (FnGreatest (TyNumeric _)) = True
hoistLeakproofFn eq f = case fnLeakproof eq f of
  IsLeakproof => True
  NotLeakproof => False

hoistPreconditionTracked : ScalarFn r -> Bool
hoistPreconditionTracked (FnArith _ _) = True
hoistPreconditionTracked (FnCast _ _) = True
hoistPreconditionTracked (FnRange (Width _) _) = True
hoistPreconditionTracked (FnTime _) = True
hoistPreconditionTracked _ = False

isHmac32Arg : Args {r} ctx ts -> Bool
isHmac32Arg (ArgCons (EApply (FnHmacSha256 _ _) _) ArgNil) = True
isHmac32Arg _ = False

aggRaiseSafe : AggFn -> ScalarTy r -> Bool
aggRaiseSafe AggCount _ = True
aggRaiseSafe AggMin _ = True
aggRaiseSafe AggMax _ = True
aggRaiseSafe AggSum TyFloat4 = False
aggRaiseSafe AggSum TyFloat8 = False
aggRaiseSafe AggSum TyMoney = False
aggRaiseSafe AggSum _ = True
aggRaiseSafe AggMean TyFloat4 = False
aggRaiseSafe AggMean TyFloat8 = False
aggRaiseSafe AggMean TyMoney = False
aggRaiseSafe AggMean _ = True

mutual
  exprRaiseSafe : RefinementEq r -> Guards r -> Expr {r} ctx t -> Bool
  exprRaiseSafe _ _ (ECol _ _) = True
  exprRaiseSafe _ _ (EParam _ _) = True
  exprRaiseSafe _ _ (EClaim _) = True
  exprRaiseSafe _ _ (ELit _ _) = True
  exprRaiseSafe _ _ ETransactionTime = True
  exprRaiseSafe _ _ (EStamp _ _ _) = False
  exprRaiseSafe _ _ (ECall _ _ _) = False
  exprRaiseSafe eq env (EApply (FnTime (Epoch ResolutionMicros)) (ArgCons ETransactionTime ArgNil)) = True
  exprRaiseSafe eq env (EApply f as) =
    argsRaiseSafe eq env as &&
    (hoistLeakproofFn eq f
     || (case f of
           FnRange Make _ => True
           FnCast TyBytea TySha256 => isHmac32Arg as || (hoistPreconditionTracked f && fnProvedUnder env f as)
           _ => hoistPreconditionTracked f && fnProvedUnder env f as))
  exprRaiseSafe eq env (EAnd x y ys) = exprRaiseSafe eq env x && exprRaiseSafe eq env y && exprsRaiseSafe eq env ys
  exprRaiseSafe eq env (EOr x y ys) = exprRaiseSafe eq env x && exprRaiseSafe eq env y && exprsRaiseSafe eq env ys
  exprRaiseSafe eq env (ENot x) = exprRaiseSafe eq env x
  exprRaiseSafe eq env (ECond c a b) =
    let (holds, fails) = guardsOf c in
    exprRaiseSafe eq env c && exprRaiseSafe eq (holds ++ env) a && exprRaiseSafe eq (fails ++ env) b
  exprRaiseSafe eq env (EIn x _ _) =
    hoistLeakproofFn eq (FnCompare CmpEq (exprTy x)) && exprRaiseSafe eq env x
  exprRaiseSafe eq env (ESumTag _ x) = exprRaiseSafe eq env x
  exprRaiseSafe eq env (ESumField x _ _ _) = exprRaiseSafe eq env x
  exprRaiseSafe eq env (ESumMake _ _ as) = namedRaiseSafe eq env as
  exprRaiseSafe eq env (ECases x (MkCaseArm _ y) as) =
    exprRaiseSafe eq env x && exprRaiseSafe eq env y && caseArmsRaiseSafe eq env as

  argsRaiseSafe : RefinementEq r -> Guards r -> Args {r} ctx ts -> Bool
  argsRaiseSafe _ _ ArgNil = True
  argsRaiseSafe eq env (ArgCons x xs) = exprRaiseSafe eq env x && argsRaiseSafe eq env xs

  namedRaiseSafe : RefinementEq r -> Guards r -> NamedArgs {r} ctx -> Bool
  namedRaiseSafe _ _ NamedNil = True
  namedRaiseSafe eq env (NamedCons _ _ x xs) = exprRaiseSafe eq env x && namedRaiseSafe eq env xs

  exprsRaiseSafe : RefinementEq r -> Guards r -> List (Expr {r} ctx t) -> Bool
  exprsRaiseSafe _ _ [] = True
  exprsRaiseSafe eq env (x :: xs) = exprRaiseSafe eq env x && exprsRaiseSafe eq env xs

  caseArmsRaiseSafe : RefinementEq r -> Guards r -> List (CaseArm {r} ctx t) -> Bool
  caseArmsRaiseSafe _ _ [] = True
  caseArmsRaiseSafe eq env (MkCaseArm _ x :: xs) = exprRaiseSafe eq env x && caseArmsRaiseSafe eq env xs

builtinRaiseSafe : RefinementEq r -> Builtin {r} ctx f -> Bool
builtinRaiseSafe eq (BRest t s) = exprRaiseSafe eq [] t && exprRaiseSafe eq [] s
builtinRaiseSafe eq (BSplit t _) = exprRaiseSafe eq [] t
builtinRaiseSafe eq (BSplitLast t _) = exprRaiseSafe eq [] t
builtinRaiseSafe eq (BTokens t) = exprRaiseSafe eq [] t
builtinRaiseSafe eq (BSeries l h) = exprRaiseSafe eq [] l && exprRaiseSafe eq [] h
builtinRaiseSafe eq (BSumArm _ c _ _ _ _) = exprRaiseSafe eq [] c

projRaiseSafe : RefinementEq r -> Proj {r} ctx fs -> Bool
projRaiseSafe _ ProjNil = True
projRaiseSafe eq (ProjCons x xs) = exprRaiseSafe eq [] x && projRaiseSafe eq xs

groupingRaiseSafe : RefinementEq r -> Grouping {r} ctx fs -> Bool
groupingRaiseSafe _ GroupNil = True
groupingRaiseSafe eq (GroupKey x rest) = exprRaiseSafe eq [] x && groupingRaiseSafe eq rest
groupingRaiseSafe eq (GroupAgg fn {a = t} x _ rest) =
  aggRaiseSafe fn t && exprRaiseSafe eq [] x && groupingRaiseSafe eq rest

orderRaiseSafe : RefinementEq r -> OrderBy {r} ctx -> Bool
orderRaiseSafe eq (MkOrderBy (MkOrderKey k _) ks) =
  exprRaiseSafe eq [] k && go ks
  where
    go : List (OrderKey {r} ctx) -> Bool
    go [] = True
    go (MkOrderKey x _ :: xs) = exprRaiseSafe eq [] x && go xs

limitRaiseSafe : Limit {r} ctx -> Bool
limitRaiseSafe Unlimited = True
limitRaiseSafe (LimitTo (ELit _ (LitInteger n))) = n >= 0
limitRaiseSafe (LimitTo _) = False

atomsRaiseSafe : RefinementEq r -> Atoms {r} renv cenv out -> Bool
atomsRaiseSafe _ AtomsNil = True
atomsRaiseSafe eq (AtomsSnoc rest (AtomCall _ _ _)) = False
atomsRaiseSafe eq (AtomsSnoc rest _) = atomsRaiseSafe eq rest
atomsRaiseSafe eq (AtomsBuiltin rest b _) = builtinRaiseSafe eq b && atomsRaiseSafe eq rest

doutRaiseSafe : RefinementEq r -> DOut {r} dk cenv l h out -> Bool
doutRaiseSafe _ SemiOut = True
doutRaiseSafe _ AntiOut = True
doutRaiseSafe eq (InnerOut _ p) = projRaiseSafe eq p
doutRaiseSafe eq (MarkOut _ p) = projRaiseSafe eq p

mutual
  relRaiseSafe : RefinementEq r -> Rel {r} renv cenv h -> Bool
  relRaiseSafe eq (Join _ atoms sel proj _ _) =
    atomsRaiseSafe eq atoms && exprsRaiseSafe eq [] sel && projRaiseSafe eq proj
  relRaiseSafe eq (GroupBy _ input g _) = relRaiseSafe eq input && groupingRaiseSafe eq g
  relRaiseSafe eq (OrderLimit input (ExactOrder ob lim) _) =
    relRaiseSafe eq input && orderRaiseSafe eq ob && limitRaiseSafe lim
  relRaiseSafe eq (OrderLimit input (NearestFirst ob lim) _) =
    relRaiseSafe eq input && orderRaiseSafe eq ob && limitRaiseSafe (LimitTo lim)
  relRaiseSafe eq (FacetUnion a b rest _) =
    relRaiseSafe eq a && relRaiseSafe eq b && relsRaiseSafe eq rest
  relRaiseSafe eq (Fix base arm _) = relRaiseSafe eq base && relRaiseSafe eq arm
  relRaiseSafe eq (Let bound body _) = relRaiseSafe eq bound && relRaiseSafe eq body
  relRaiseSafe eq (DJoin _ left right out _) =
    relRaiseSafe eq left && relRaiseSafe eq right && doutRaiseSafe eq out

  relsRaiseSafe : RefinementEq r -> List (Rel {r} renv cenv h) -> Bool
  relsRaiseSafe _ [] = True
  relsRaiseSafe eq (x :: xs) = relRaiseSafe eq x && relsRaiseSafe eq xs

||| One candidate closed `SourceQuery` invocation discovered while walking a rule set's call DAG.
record QueryCand where
  constructor MkQueryCand
  candRef : LetRef
  candQuery : Name
  candScalars : List (Name, ExprDesc)
  candRows : List (Name, RowsRef)
  candInCount : Nat
  candReads : List Name
  candNeedsFull : Bool
  candMultiReason : Bool

record CandState where
  constructor MkCandState
  done : List LetRef
  postOrderRev : List LetRef
  cands : List QueryCand

upsertCand : QueryCand -> List QueryCand -> List QueryCand
upsertCand c [] = [c]
upsertCand c (x :: xs) =
  if letRefAlike c.candRef x.candRef
    then { candInCount := x.candInCount + c.candInCount
         , candReads := nub (x.candReads ++ c.candReads)
         , candNeedsFull := x.candNeedsFull || c.candNeedsFull
         , candMultiReason := x.candMultiReason || c.candMultiReason } x :: xs
    else x :: upsertCand c xs

lookupCand : LetRef -> List QueryCand -> Lookup QueryCand
lookupCand _ [] = Missing
lookupCand ref (x :: xs) = if letRefAlike ref x.candRef then Found x else lookupCand ref xs

queryIsMultiArm : {s : CheckedSchema} -> Env s -> Name -> Bool
queryIsMultiArm env q = case queryIn env q of
  Found callee => case shapedRules callee.desc.body of
    Found (MkNonEmpty _ (_ :: _), _) => True
    _ => False
  Missing => False

-- Collect `(source, bindings)` of every `ExprSemijoin` / `ExprAntijoin` test in a rule (selection, atom bindings, and
-- projection head marks).
ruleTestCalls : RuleDesc -> List (SourceDesc, List BindingDesc)
ruleTestCalls = ruleTerms testOf (const [])
  where
    testOf : ExprDesc -> List (SourceDesc, List BindingDesc)
    testOf (ExprSemijoin s bs) = [(s, bs)]
    testOf (ExprAntijoin s bs) = [(s, bs)]
    testOf _ = []

-- Walk the call DAG reachable from `arms` once per distinct closed `LetRef` (`O(|V| + |E|)`), returning closed
-- multi-use (or multi-arm-with-extras) `QueryCand`s in strict bottom-up topological order (callees before callers).
collectQueryCands : {s : CheckedSchema} -> Env s -> NonEmpty (Nat, RuleDesc) -> List QueryCand
collectQueryCands env arms =
  let fuel = S (remainingIn env + declarationCount (envOf s) KRelation)
      init = MkCandState [] [] []
      final = walkRules fuel [] (\p => lookupMap p (envRowsParams env)) env.envRowsAbs (envRowsKey env) env.envScalarAbs (map snd (neToList arms)) init
      ordered = concatMap (\ref => case lookupCand ref final.cands of { Found c => [c]; Missing => [] }) (reverse final.postOrderRev) in
  filter (\c => c.candInCount >= 2 || c.candMultiReason) ordered
  where
    bindingOf : List (Name, RowsRef) -> List (Name, RowsRef) -> List RowsArgumentDesc -> List (Name, RowsRef)
    bindingOf abs' key' rs = concatMap (\(MkRowsArgument n v) => case rowsOwn v of
                                          Found (SourceRelationParam p, _) => [(n, absoluteRef abs' (RefParam p))]
                                          Found (SourceLet l, _) => [(n, RefLet (AuthoredLet l))]
                                          Found _ => []
                                          Missing => [(n, RefLet (valueLet key' v))]) rs

    walkRules : Nat -> List Name -> (Name -> Lookup (Heading (rosterOf (envOf s))))
             -> List (Name, RowsRef) -> List (Name, RowsRef) -> Maybe (List (Name, Lookup ExprDesc))
             -> List RuleDesc -> CandState -> CandState
    walkRules Z _ _ _ _ _ _ st = st
    walkRules (S _) _ _ _ _ _ [] st = st
    walkRules (S f) vis lrows abs key scAbs (r :: rs) st =
      walkRules (S f) vis lrows abs key scAbs rs (walkOne r st)
      where
        walkCall : Name -> List ArgumentDesc -> List RowsArgumentDesc -> List Name -> Bool -> Bool -> CandState -> CandState
        walkCall q bs rs' reads needsFull multiReason st0 =
          if elem q vis then st0
          else case queryIn env q of
            Missing => st0
            Found callee => case shapedRules callee.desc.body of
              Missing => st0
              Found (carms, _) =>
                let cRowTys = case calleeParamsOf s env.envNames callee of
                      Done (_, rt) => rt
                      _ => []
                    cLocalRows = \p => lookupAssoc p cRowTys in
                case queryLetKeyOf lrows env abs key scAbs q bs rs' of
                  Found (ref, scResolved, rwResolved) =>
                    if isFound (lookupAssoc ref env.envLets) then st0
                    else let cand = MkQueryCand ref q scResolved rwResolved 1 (nub reads) needsFull multiReason in
                         if elem ref st0.done
                           then { cands $= upsertCand cand } st0
                           else let st1 = { done $= (ref ::), cands $= upsertCand cand } st0
                                    absC = rwResolved
                                    keyC = rowsKeyOf absC
                                    scAbsC = Just (map (\(n, e) => (n, Found e)) scResolved)
                                    st2 = walkRules f (q :: vis) cLocalRows absC keyC scAbsC (neToList carms) st1 in
                                { postOrderRev $= (ref ::) } st2
                  Missing =>
                    let absC = bindingOf abs key rs'
                        keyC = rowsKeyOf absC
                        scAbsC = Just (map (\(MkArgument n v) => (n, substScalarDesc scAbs v)) bs) in
                    walkRules f (q :: vis) cLocalRows absC keyC scAbsC (neToList carms) st0

        walkAtoms : Bool -> Bool -> Nat -> RuleDesc -> List (Nat, AtomDesc) -> CandState -> CandState
        walkAtoms _ _ _ _ [] st0 = st0
        walkAtoms ruleAgg hasExtras multiCount r0 ((idx, MkAtom src _) :: rest) st0 =
          let st' = case src of
                SourceQuery q bs rs' =>
                  let reads = ruleReadsOfAtom idx r0
                      needsFull = ruleAgg || setBoundQuery env q
                      multiReason = queryIsMultiArm env q && (hasExtras || multiCount >= 2) in
                  walkCall q bs rs' reads needsFull multiReason st0
                SourceRelation n => case derivedRules env n of
                  Found (_, darms) =>
                    if elem n vis then st0
                    else walkRules f (n :: vis) (const Missing) [] [] (Just []) (neToList darms) st0
                  Missing => st0
                _ => st0 in
          walkAtoms ruleAgg hasExtras multiCount r0 rest st'

        walkTests : List (SourceDesc, List BindingDesc) -> CandState -> CandState
        walkTests [] st0 = st0
        walkTests ((src, bnds) :: rest) st0 =
          let st' = case src of
                SourceQuery q bs rs' =>
                  let reads = map (\(MkBinding a _) => a) bnds
                      needsFull = setBoundQuery env q in
                  walkCall q bs rs' reads needsFull False st0
                SourceRelation n => case derivedRules env n of
                  Found (_, darms) =>
                    if elem n vis then st0
                    else walkRules f (n :: vis) (const Missing) [] [] (Just []) (neToList darms) st0
                  Missing => st0
                _ => st0 in
          walkTests rest st'

        walkOne : RuleDesc -> CandState -> CandState
        walkOne r0@(MkRule atoms _ proj) st0 =
          let ruleAgg = isAggregating (neToList proj)
              tests = ruleTestCalls r0
              hasExtras = not (isNil tests)
              multiCount = length (filter (\(MkAtom src _) => case src of { SourceQuery q _ _ => queryIsMultiArm env q; _ => False }) atoms)
              st1 = walkAtoms ruleAgg hasExtras multiCount r0 (indexed atoms) st0 in
          walkTests tests st1

-- Narrow a rule's projection to the attributes in `keep`.
narrowRuleProj : List Name -> RuleDesc -> Lookup RuleDesc
narrowRuleProj keep (MkRule as sel proj) = case filter (\(MkProjected n _) => elem n keep) (neToList proj) of
  (p :: ps) => Found (MkRule as sel (MkNonEmpty p ps))
  [] => Missing

narrowArmsProj : List Name -> NonEmpty RuleDesc -> Lookup (NonEmpty RuleDesc)
narrowArmsProj keep (MkNonEmpty a as) = case (narrowRuleProj keep a, go as) of
  (Found a', Found as') => Found (MkNonEmpty a' as')
  _ => Missing
  where
    go : List RuleDesc -> Lookup (List RuleDesc)
    go [] = Found []
    go (r :: rs) = case (narrowRuleProj keep r, go rs) of
      (Found r', Found rs') => Found (r' :: rs')
      _ => Missing

-- Narrow every arm of a non-aggregating, unshaped query read only for emptiness (`candReads == []`) to a single
-- constant boolean attribute, so hoisting never evaluates or reads any unread column from the query's projection.
existenceArmsProj : Name -> NonEmpty RuleDesc -> NonEmpty RuleDesc
existenceArmsProj col = neMap (\(MkRule as sel _) =>
  MkRule as sel (MkNonEmpty (MkProjected col (HeadTerm (ExprLiteral (ValueBoolean True)))) []))

-- Build one closed `QueryCand` over `renv` and `cenv = []`. Returns `Done Missing` if the candidate fails validation,
-- has any refusal (so normal call-site checking reports the refusal at the exact call-site path), is not self-bounded,
-- is not raise-safe / leakproof (`relRaiseSafe`), or cannot be narrowed without widening column reads.
buildQueryCand : {s : CheckedSchema} -> Env s -> (renv : List (Heading (rosterOf (envOf s)))) -> QueryCand
              -> Outcome (Lookup (SetOut {r = rosterOf (envOf s)} renv []))
buildQueryCand env renv c = case queryIn env c.candQuery of
  Missing => Done Missing
  Found callee => case shapedRules callee.desc.body of
    Missing => Done Missing
    Found (arms, layers) =>
      let ps = callee.desc.params
          scalarNames = paramNamesOf (not . isRelationParam) ps
          rowNames = paramNamesOf isRelationParam ps
          given = map fst c.candScalars
          givenRows = map fst c.candRows
          lacking = filter (\p => not (elem p given)) scalarNames ++ filter (\p => not (elem p givenRows)) rowNames
          stray = filter (\p => not (elem p scalarNames)) given ++ filter (\p => not (elem p rowNames)) givenRows
          projected = map (\(MkProjected n _) => n) (neToList arms.neHead.projection)
          unknown = filter (\a => not (elem a projected)) c.candReads
          statesBad = any (\r => not (isNil (ruleTerms (const []) letOf r))
                                 || not (isNil (concatMap (\(_, _, v) => valueParams v) (ruleTerms (const []) statedOf r))))
                          (neToList arms) in
      if not (isNil lacking) || not (isNil stray) || not (isNil unknown) || statesBad
        then Done Missing
        else case calleeParamsOf s env.envNames callee of
          Internal err => Internal err
          Refused _ => Done Missing
          Done (scalarTys, rowTys) =>
            let rowsMatch = all (\(p, ref) => case (lookupAssoc p rowTys, rowsRefHeading ref) of
                                                (Found h', Found h) => attributes h == attributes h'
                                                _ => False) c.candRows in
            if not rowsMatch then Done Missing
            else
              let scalarsArg = map (\(n, e) => MkArgument n e) c.candScalars
                  fuel = S (remainingIn env + declarationCount (envOf s) KRelation)
                  chkFull = MkChecked callee scalarTys rowTys c.candRows arms layers
                  buildSet : Checked s -> Outcome (SetOut {r = rosterOf (envOf s)} renv [])
                  buildSet chk =
                    andThen (unplacedSet fuel env renv c.candQuery scalarsArg chk) (\u =>
                      andThen (gatherAll (argAt env []) u.unplacedParams) (\args =>
                        placedSet [] args u.unplacedRows u.unplaced)) in
              case buildSet chkFull of
                Internal err => Internal err
                Refused _ => Done Missing
                Done fullSet =>
                  let narrowed : Lookup (SetOut {r = rosterOf (envOf s)} renv [])
                      narrowed =
                        if c.candNeedsFull then Found fullSet
                        else if isNil c.candReads then
                          case projected of
                            (firstCol :: _) => case buildSet ({ checkedArms := existenceArmsProj firstCol arms } chkFull) of
                              Done exSet => Found exSet
                              _ => Missing
                            [] => Missing
                        else if length c.candReads < length projected then
                          case narrowArmsProj c.candReads arms of
                            Found narArms => case buildSet ({ checkedArms := narArms } chkFull) of
                              Done narSet => Found narSet
                              _ => Missing
                            Missing => Missing
                        else Found fullSet in
                  case narrowed of
                    Missing => Done Missing
                    Found chosen =>
                      if selfBoundedWith s [] chosen.setOut.setRel
                         && relRaiseSafe (refinementEqOf (rosterOf (envOf s))) chosen.setOut.setRel
                        then Done (Found chosen)
                        else Done Missing
  where
    rowsRefHeading : RowsRef -> Lookup (Heading (rosterOf (envOf s)))
    rowsRefHeading (RefParam p) = lookupMap p (envRowsParams env)
    rowsRefHeading (RefLet l) = mapLookup snd (lookupAssoc l env.envLets)

-- Hoist each eligible closed self-bounded `QueryCand` in topological order as a `Let` around `body`, so every later
-- candidate and every arm in `body` scans the shared `AtomLet` instead of unfolding exponentially.
letQueries : {s : CheckedSchema} -> Env s -> (renv : List (Heading (rosterOf (envOf s))))
          -> (cenv : List (Heading (rosterOf (envOf s)))) -> List QueryCand
          -> (Env s -> (renv' : List (Heading (rosterOf (envOf s)))) -> Outcome (RelOut renv' cenv))
          -> Outcome (RelOut renv cenv)
letQueries env renv cenv [] body = body env renv
letQueries env renv cenv (c :: rest) body =
  if isFound (lookupAssoc c.candRef env.envLets)
    then letQueries env renv cenv rest body
    else andThen (buildQueryCand env renv c) (\res => case res of
      Missing => letQueries env renv cenv rest body
      Found (MkSetOut h set) =>
        let bound = thinRel (thinNilOf cenv) set.setRel in
        mapOutcome (\(MkRelOut h' inner) => MkRelOut h' (mkLet bound inner))
          (letQueries ({ envLets $= ((c.candRef, 0, h) ::) } (shiftLet env)) (h :: renv) cenv rest body))

-- The arms of a union of rules. A program's arms read no let but its update program's own (envLets, bound before any
-- change); each value they state (an atom's relation argument, a test's, at any depth) is a let around them, and so is
-- each value the queries they read state, at each read's binding (liftedStated, letLifted), and each shared closed
-- self-bounded bound query in the call DAG (collectQueryCands, letQueries); then the arms are built (unionOf).
buildArms : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (Target (rosterOf (envOf s))) -> NonEmpty RuleDesc
         -> Outcome (RelOut renv cenv)
buildArms env renv cenv target arms = case envSite env of
  RowRule => unionOf env renv cenv target (numberedArms arms)
  _ => case filter (\(_, r) => any (\l => not (isFound (lookupAssoc (AuthoredLet l) env.envLets))) (ruleTerms (const []) letOf r)) (indexed (neToList arms)) of
    (j, _) :: _ => notYet (under env [AtIndex j]) LetRead
    [] => let numbered = numberedArms arms in
          andThen (liftedStated env (remainingIn env) env.envRowsAbs (envRowsKey env) numbered) (\lifted =>
          letBound env renv cenv (statedLets (envRowsKey env) env.term.at [] numbered) (\env', renv' =>
            letLifted env' renv' cenv (distinctLifted (map (\(n, _, _) => n) env'.envLets) lifted)
              (\env'', renv'' =>
                letQueries env'' renv'' cenv (collectQueryCands env'' numbered)
                  (\env''', renv''' => unionOf env''' renv''' cenv target numbered))))

-- A heading from attribute descriptions, in the order of their names' bytes.
headingOf : (cat : CheckedSchema) -> RuleSubject -> List AttributeDesc -> Outcome (Heading (rosterOf (envOf cat)))
headingOf cat q as = andThen (outcomeList field as) (headingNamed q)
  where
    field : AttributeDesc -> Outcome (Attribute (rosterOf (envOf cat)))
    field (Desc.Ast.MkAttribute n t) = andThen (attrName (n.text)) (\u => mapOutcome (MkAttribute (Authored u)) ((typeResolver cat).scalarOf t))

shiftPos : Nat -> Lookup Nat -> Lookup Nat
shiftPos k (Found p) = Found (k + p)
shiftPos _ Missing = Missing

mutual
  ||| A relation expression as a nested plan's parts.
  export
  buildRelExpr : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (cenv : List (Heading (rosterOf (envOf s)))) -> (Target (rosterOf (envOf s))) -> RelationExprDesc
              -> Outcome (Shaped renv cenv)
  buildRelExpr env renv cenv target (RelRules arms) =
    mapOutcome (\(MkRelOut h r) => MkShaped h r ByResultKey [] Unpaged) (buildArms (under env [AtKey "arms"]) renv cenv target arms)
  buildRelExpr env renv cenv target (RelValues heading _ tuples) = andThen (headingFor env target heading) (\hd =>
    andThen (checkedRows (under env [AtKey "tuples"]).term (attributes hd) 0 tuples) (\rows =>
      Done (MkShaped hd (mkJoin hd (AtomsSnoc AtomsNil (AtomValues hd rows)) [] (identityProj {ctx = cenv} hd) SetHead)
        ByResultKey [] Unpaged)))
    where
      checkedRows : TermEnv (rosterOf (envOf s)) -> (fs : List (Attribute (rosterOf (envOf s)))) -> Nat
                 -> List (Vect (neLength heading) ValueDesc) -> Outcome (List (LitRow fs))
      checkedRows _ _ _ [] = Done []
      checkedRows tenv fs rowIx (t :: ts) =
        mapOutcome (\(r, rs) => r :: rs)
          (both (litRowChecked (under tenv [AtIndex rowIx]) fs 0 (vectList t)) (checkedRows tenv fs (S rowIx) ts))
  buildRelExpr env renv cenv target (RelRecursive heading base inductive) = andThen (headingFor env target heading) (\hd =>
    let envI = the (Env s) ({ envSite := recursiveArm env.envSite } (shiftLet env)) in
    andThen (buildArms (under env [AtKey "base"]) renv cenv (Declared (targetName target) hd) base) (\b =>
      andThen (buildArms (under envI [AtKey "inductive"]) (hd :: renv) cenv (Declared (targetName target) hd) inductive) (\i =>
        case (atHeading hd b, atHeading hd i) of
          (Found br, Found ir) => Done (MkShaped hd (mkFix br ir) ByResultKey [] Unpaged)
          _ => ice (Mistyping (TwoHeadings WholeInstallation)))))
  buildRelExpr env renv cenv target (RelNest input nm card child) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      let envC = { term.outer := Found 0, term.atoms := NoAtoms, term.row := shiftPos 1 (envRow env) } (under env [AtKey "child"])
          q = OfLocal (envLayer env) (nm.text) in
      mapOutcome (\c => { shChildren := shChildren sh ++ [(nm, card, toPlan c)] } sh)
        (buildRelExpr envC renv (shHeading sh :: cenv) (Inferred q) child))
  buildRelExpr env renv cenv target (RelOrder input by) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shRel := mkOrderLimit (shRel sh) (orderSpecOf (shHeading sh) cols),
                             shOrder := ByColumns cols } sh)
        (orderColsOf (under env [AtKey "by"]) (targetName target) (shHeading sh) by))
  buildRelExpr env renv cenv target (RelTake input count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      andThen (countOf {cenv = cenv} env count) (\n =>
        -- a take of an ordered relation is that order with a limit: one order, never a second sort under it
        mapOutcome (\spec => { shRel := mkOrderLimit (unordered (shRel sh)) spec } sh) (takeSpecOf (shOrder sh) (shRel sh) n)))
  buildRelExpr env renv cenv target (RelNearest input by count) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      case lookupNamed (shHeading sh) (by.text) of
        ColMissing => refuse (under env [AtKey "by"]).term (UnknownAttribute (targetName target) (by.text) NoNearest)
        ColFound _ c => let cols = MkNonEmpty (MkColOrder c Asc) [] in
          mapOutcome (\n => { shRel := mkOrderLimit (shRel sh) (NearestFirst (orderByOf (shHeading sh) cols) n),
                              shOrder := ByColumns cols } sh)
            (countOf {cenv = cenv} env count))
  buildRelExpr env renv cenv target (RelPage input by form) =
    andThen (buildRelExpr (under env [AtKey "input"]) renv cenv target input) (\sh =>
      mapOutcome (\cols => { shOrder := ByColumns cols, shPage := Paged form } sh)
        (orderColsOf (under env [AtKey "by"]) (targetName target) (shHeading sh) by))

  headingFor : {s : CheckedSchema} -> (Env s) -> (Target (rosterOf (envOf s))) -> NonEmpty AttributeDesc -> Outcome (Heading (rosterOf (envOf s)))
  headingFor _ (Declared _ h) _ = Done h
  headingFor env (Inferred q) as = headingOf s q (neToList as)
  headingFor env (Into q _) as = headingOf s q (neToList as)

||| A relation expression that must be flat: no nested relation, no paging.
export
flatRel : Shaped {r} renv cenv -> Outcome (RelOut renv cenv)
flatRel (MkShaped h r _ [] Unpaged) = Done (MkRelOut h r)
flatRel _ = ice (Unproduced ShapeNestedRead WholeInstallation)

------------------------------------------------------------------------------------------------------------------------
-- Row predicates
------------------------------------------------------------------------------------------------------------------------

||| A predicate over one row (its attributes the `field`/`row` leaves) as a relation under that row: its scalar
||| conjuncts a region with no atom, each semijoin or antijoin conjunct (and each disjunction naming one) a dependent
||| join. Every conjunct is refused at its own node under the predicate's (the environment's).
export
buildRowPred : {s : CheckedSchema} -> (Env s) -> (hd : (Heading (rosterOf (envOf s)))) -> ExprDesc -> Outcome (RowPred {r = rosterOf (envOf s)} hd)
buildRowPred env hd e =
  let env0 = { term.row := Found 0, term.atoms := NoAtoms, term.outer := Missing } env
      envC = shiftRows 1 env0 in
  andThen (partitionSelection env0 [([], e)]) (\(MkParts plain corr) =>
  andThen (both (plains env0 [hd] plain) (correlations (S (remainingIn env)) envC [] [hd] truthHeading corr)) (\(ps, djs) =>
    let cur0 = mkJoin truthHeading AtomsNil ps ProjNil SetHead in
    Done (MkRowPred truthHeading (foldl applyCorrelation cur0 djs))))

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
data Facts : List (Attribute r) -> Type where
  FactsNil : Facts {r} []
  FactsCons : WireFacts -> Facts {r} as -> Facts (a :: as)

||| A heading's facts beside its attributes, in its order.
export
factsList : (as : List (Attribute r)) -> Facts {r} as -> List ((Attribute r), WireFacts)
factsList [] FactsNil = []
factsList (a :: as) (FactsCons w fs) = (a, w) :: factsList as fs

-- A heading's facts, each attribute's decided by `f`.
factsAlong : (as : List (Attribute r)) -> ((Attribute r) -> Outcome WireFacts) -> Outcome (Facts {r} as)
factsAlong [] _ = Done FactsNil
factsAlong (a :: as) f = mapOutcome (\(w, ws) => FactsCons w ws) (both (f a) (factsAlong as f))

-- A declared type's wire facts: its byte bound as stated (a text's patterns bound none here; one beside fields at its
-- room, KeySize.statedBound) and a byte string's content.
declaredWire : CheckedSchema -> TypeDesc -> WireFacts
declaredWire s (TypeText _ b) = TextWire (declaredBound s b)
declaredWire s (TypeBytea b c) = ByteaWire (declaredBound s b) c
declaredWire _ _ = NoWireFacts

-- A column's wire facts, from the checked catalogue.
columnWire : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> WireFacts
columnWire s c = case columnFacts s c of
  ByteaFacts b => ByteaWire (columnBytes s c) b.content
  _ => case columnBytes s c of
    NoByteBound => NoWireFacts
    b => TextWire b

||| A parameter's facts: a scalar's wire facts, a relation parameter's per attribute of its heading.
public export
OneFacts : ParamSpec r -> Type
OneFacts (ScalarParam _ _) = WireFacts
OneFacts (RowsParam _ h) = Facts (attributes h)

||| A program's parameters with their declared wire facts, one per parameter, in the IR's order.
public export
data ParamFacts : List (ParamSpec r) -> Type where
  NoParams : ParamFacts []
  WithFacts : OneFacts p -> ParamFacts ps -> ParamFacts (p :: ps)

paramFacts : {0 r : Roster} -> (xs : List (p : ParamSpec r ** OneFacts p)) -> ParamFacts (map DPair.fst xs)
paramFacts [] = NoParams
paramFacts ((_ ** f) :: xs) = WithFacts f (paramFacts xs)

||| A parameter as its wire is read: a scalar's name, type and facts, or a relation parameter's name and each attribute
||| with its facts, in its heading's order.
public export
data ParamWire : (0 r : Roster) -> Type where
  ScalarWire : String -> (ScalarTy r) -> WireFacts -> (ParamWire r)
  RowsWire : String -> List ((Attribute r), WireFacts) -> (ParamWire r)

paramWires : (ps : List (ParamSpec r)) -> ParamFacts ps -> List (ParamWire r)
paramWires [] NoParams = []
paramWires (ScalarParam n t :: ps) (WithFacts w fs) = ScalarWire n t w :: paramWires ps fs
paramWires (RowsParam n h :: ps) (WithFacts f fs) = RowsWire n (factsList (attributes h) f) :: paramWires ps fs

record Params (0 r : Roster) where
  constructor MkParams
  scalars : List (Name, (ScalarTy r))
  relations : List (Name, (Heading r))
  specs : List (ParamSpec r)
  facts : ParamFacts specs

-- One parameter, at its node `params[j]`: its type resolved there (typeIn: an unknown type and a refused pattern are
-- refused at the type's node; a caller pattern is a scalar parameter of its type, or a relation parameter's
-- attribute's), a relation parameter's heading naming each attribute once, and its declared wire facts.
paramOf : (c : CheckedSchema) -> NameTable (envOf c) -> SchemaName -> JsonPath -> ParamDesc -> Outcome (p : ParamSpec (rosterOf (envOf c)) ** OneFacts p)
paramOf c nt layer at (MkParam n t) = case t of
  ParamScalar ty =>
    mapOutcome (\sty => (ScalarParam (n.text) sty ** declaredWire c ty)) (typeIn c nt (at ++ [AtKey "type", AtKey "type"]) ty)
  ParamRelation heading => relation heading
  where
    relation : NonEmpty AttributeDesc -> Outcome (p : ParamSpec (rosterOf (envOf c)) ** OneFacts p)
    relation heading =
        let hp = at ++ [AtKey "type", AtKey "heading"]
            as = neToList heading
            twice = map (\k => notYetAt (hp ++ [AtIndex k]) HeadingNamesTwice) (repeatedNames (map (.name) as))
            attrs = gatherAll (\(k, a) => andThen (attrName (a.name.text)) (\u => mapOutcome (\ty => (MkAttribute (Authored u) ty, declaredWire c a.type)) (typeIn c nt (hp ++ [AtIndex k, AtKey "type"]) a.type)))
                              (indexed as)
            -- each attribute's declared facts, read at its own position of the heading the names sort into
            factOf : List (Attribute (rosterOf (envOf c)), WireFacts) -> Attribute (rosterOf (envOf c)) -> Outcome WireFacts
            factOf ws a = case findFirst (\(b, _) => b.attributeName == a.attributeName) ws of
              Found (_, w) => Done w
              Missing => ice (Missed (LookupMember MAttribute (SubjectNode hp))) in
        closeWith (gathered attrs <+> refusing twice)
          (andThen attrs (\ws => andThen (headingNamed (OfLocal layer (n.text)) (map fst ws)) (\h =>
             mapOutcome (\fs => (RowsParam (n.text) h ** fs)) (factsAlong (attributes h) (factOf ws)))))

-- Every parameter of a program, each at its node, and each name repeated refused there; every refusal gathered.
programParams : (c : CheckedSchema) -> NameTable (envOf c) -> SchemaName -> JsonPath -> List ParamDesc -> Outcome (Params (rosterOf (envOf c)))
programParams c nt layer at ps =
  let specs = gatherAll (\(j, x) => mapOutcome (\p => (x.name, p)) (paramOf c nt layer (at ++ [AtKey "params", AtIndex j]) x)) (indexed ps)
      twice = map (\j => refuseAt (at ++ [AtKey "params", AtIndex j]) (NotImplemented ParametersOfOneName))
                  (repeatedNames (map (.name) ps)) in
  closeWith (gathered specs <+> refusing twice) (mapOutcome params specs)
  where
    -- each spec beside the name its description declares it by
    params : List (Name, (p : ParamSpec (rosterOf (envOf c)) ** OneFacts p)) -> Params (rosterOf (envOf c))
    params xs = MkParams (concatMap scalar xs) (concatMap rows xs) (map DPair.fst (map snd xs)) (paramFacts (map snd xs))
      where
        scalar : (Name, (p : ParamSpec (rosterOf (envOf c)) ** OneFacts p)) -> List (Name, ScalarTy (rosterOf (envOf c)))
        scalar (n, (ScalarParam _ ty ** _)) = [(n, ty)]
        scalar _ = []
        rows : (Name, (p : ParamSpec (rosterOf (envOf c)) ** OneFacts p)) -> List (Name, Heading (rosterOf (envOf c)))
        rows (n, (RowsParam _ h ** _)) = [(n, h)]
        rows _ = []

paramsEnv : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> SchemaName -> JsonPath -> Params (rosterOf (envOf c)) -> (Env c)
paramsEnv c nt qs layer at ps = withClaims (programTermClaims c nt) (mkEnv c nt (ProgramRule qs) layer (mapFromList ps.scalars) (mapFromList ps.relations) at)

||| The layer (schema) a declaration's path names.
export
layerOf : DeclPath -> SchemaName
layerOf (MkDeclPath _ q) = q.schema

-- A gate a node's own field decides, refused at that field's node.
gate : JsonPath -> Bool -> Unimplemented -> Gathered
gate at holds what = if holds then neutral else refusing [notYetAt at what]

||| A read's result heading: its root's.
public export
rootHeading : (OutTy r) -> (Heading r)
rootHeading (OutNode h _) = h

||| A read program built by the one walk, with its parameters' and its result's wire facts, one per position.
public export
record BuiltRead (0 r : Roster) where
  constructor MkBuiltRead
  program : (ReadIR r)
  params : ParamFacts program.readParams
  result : Facts {r} (attributes (rootHeading program.readTy))

-- Two wires alike: one type, one byte bound, one content.
sameWire : ((ScalarTy r), WireFacts) -> ((ScalarTy r), WireFacts) -> Bool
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
data ResultFact : (0 r : Roster) -> Type where
  Stated : ScalarTy r -> WireFacts -> ResultFact r
  Computed : ResultFact r

-- Two arms' facts for one column: the first's where both state it alike, else computed (which decodes either arm's).
joinFact : (ResultFact r) -> (ResultFact r) -> (ResultFact r)
joinFact (Stated s a) (Stated t b) = if sameWire (s, a) (t, b) then Stated s a else Computed
joinFact _ _ = Computed

-- A read's result facts, by attribute name, read off its whole relation expression: an order, a take, a nearest, a
-- page and a nest answer their input's columns; a union of rules one per attribute, the arms' joined; a values or
-- recursive body its declared heading's.
resultWires : (cs : CheckedSchema) -> NameTable (envOf cs) -> List (ParamWire (rosterOf (envOf cs))) -> RelationExprDesc -> Outcome (List (IdentName, WireFacts))
resultWires cs nt params body = mapOutcome (map (\(n, f) => (n, factWire f))) (bodyFacts body)
  where
    factWire : (ResultFact (rosterOf (envOf cs))) -> WireFacts
    factWire (Stated _ w) = w
    factWire Computed = NoWireFacts

    -- a relation parameter's attributes with the facts its admission recorded
    rowsFacts : String -> (ParamWire (rosterOf (envOf cs))) -> List (AttrName, (ResultFact (rosterOf (envOf cs))))
    rowsFacts n (RowsWire m aws) = if m == n then map (\(a, w) => (a.attributeName, Stated a.attributeTy w)) aws else []
    rowsFacts _ (ScalarWire _ _ _) = []

    atomFacts : AtomDesc -> List (AttrName, (ResultFact (rosterOf (envOf cs))))
    atomFacts a = case a.source of
      SourceRelation n => case lookupName nt KRelation n of
        Found rel => map (\col => (Authored (columnName cs col), Stated (columnType cs col) (columnWire cs col))) (neToList (columns cs rel))
        Missing => []
      SourceRelationParam n => concatMap (rowsFacts n.text) params
      _ => []

    named : Name -> (ResultFact (rosterOf (envOf cs))) -> Outcome (IdentName, (ResultFact (rosterOf (envOf cs))))
    named n f = mapOutcome (\u => (u, f)) (attrName (n.text))

    column : RuleDesc -> ProjectedDesc -> Outcome (IdentName, (ResultFact (rosterOf (envOf cs))))
    column r pr = case pr.head of
      HeadTerm (ExprAttribute i a) => case indexList i.value r.atoms of
        Found atom => named pr.name (case findFirst (\(u, _) => attrNameText u == a.text) (atomFacts atom) of
          Found (_, f) => f
          Missing => Computed)
        Missing => named pr.name Computed
      _ => named pr.name Computed

    arm : RuleDesc -> Outcome (List (IdentName, (ResultFact (rosterOf (envOf cs)))))
    arm r = gatherAll (column r) (neToList r.projection)

    joined : List (IdentName, (ResultFact (rosterOf (envOf cs)))) -> List (IdentName, (ResultFact (rosterOf (envOf cs)))) -> List (IdentName, (ResultFact (rosterOf (envOf cs))))
    joined first fs = map (\(n, f) => (n, case lookupAssoc n fs of { Found g => joinFact f g; Missing => Computed })) first

    stated : NonEmpty AttributeDesc -> Outcome (List (IdentName, (ResultFact (rosterOf (envOf cs)))))
    stated h = gatherAll (\(MkAttribute an t) => andThen (attrName an.text) (\u =>
      mapOutcome (\ty => (u, Stated ty (declaredWire cs t))) (typeIn cs nt [] t))) (neToList h)

    bodyFacts : RelationExprDesc -> Outcome (List (IdentName, (ResultFact (rosterOf (envOf cs)))))
    bodyFacts (RelRules (MkNonEmpty r0 rs)) = andThen (arm r0) (\first => foldlOutcome first rs)
      where
        foldlOutcome : List (IdentName, ResultFact (rosterOf (envOf cs))) -> List RuleDesc -> Outcome (List (IdentName, ResultFact (rosterOf (envOf cs))))
        foldlOutcome acc [] = Done acc
        foldlOutcome acc (x :: xs) = andThen (arm x) (\fs => foldlOutcome (joined acc fs) xs)
    bodyFacts (RelValues h _ _) = stated h
    bodyFacts (RelRecursive h _ _) = stated h
    bodyFacts (RelNest input _ _ _) = bodyFacts input
    bodyFacts (RelOrder input _) = bodyFacts input
    bodyFacts (RelTake input _) = bodyFacts input
    bodyFacts (RelNearest input _ _) = bodyFacts input
    bodyFacts (RelPage input _ _) = bodyFacts input


||| The gated derived relations reachable from `decls` (each, and every relation a derived one's body reads,
||| transitively): each once, with its gates (Desc's) and its `definition` node.
gatedFrom : (c : CheckedSchema) -> List (Decl (envOf c) KRelation) -> List (JsonPath, List ExprDesc)
gatedFrom c decls = go (declarationCount (envOf c) KRelation) emptyMap decls
  where
    -- A relation's slot number, the visited set's key: one lookup a visit, O(log R), never a scan of the visited ones.
    slotNumber : Decl (envOf c) KRelation -> Nat
    slotNumber (MkDecl (MkSlot i)) = finToNat i
    reads : Decl (envOf c) KRelation -> List (Decl (envOf c) KRelation)
    reads d = concatMap (\b => case b of { ReadsRelationOf r => [r]; _ => [] }) (derivedReadsOf c d)
    -- fuel: the schema's relation count, since each relation is visited once
    go : Nat -> TotalMap Nat () -> List (Decl (envOf c) KRelation) -> List (JsonPath, List ExprDesc)
    go Z _ _ = []
    go _ _ [] = []
    go (S k) vs (d :: ds) = case lookupMap (slotNumber d) vs of
      Found () => go (S k) vs ds
      Missing => case definition c d of
        DerivedBody dr =>
          (case dr.gates of { [] => []; gs@(_ :: _) => [(declAt (envOf c) d ++ [AtKey "definition"], gs)] })
            ++ go k (insertMap (slotNumber d) () vs) (reads d ++ ds)
        _ => go k (insertMap (slotNumber d) () vs) ds

-- Every source a relational expression's rules read, at any depth (atoms and tests).
exprSources : RelationExprDesc -> List SourceDesc
exprSources (RelRules arms) = concatMap (ruleTerms (const []) (\x => [x])) (neToList arms)
exprSources (RelValues _ _ _) = []
exprSources (RelRecursive _ b i) = concatMap (ruleTerms (const []) (\x => [x])) (neToList b ++ neToList i)
exprSources (RelNest i _ _ c) = exprSources i ++ exprSources c
exprSources (RelOrder i _) = exprSources i
exprSources (RelTake i _) = exprSources i
exprSources (RelNearest i _ _) = exprSources i
exprSources (RelPage i _ _) = exprSources i

-- The sources a change's tuples read where they are a relational expression.
changeSources : ChangeDesc -> List SourceDesc
changeSources ch = concatMap (\b => case b.tuples of { TuplesExpr e => exprSources e; _ => [] }) (neToList ch.branches)

-- The sources an update program's lets, changes and read-backs read.
updateSources : UpdateProgramDesc -> List SourceDesc
updateSources u =
  concatMap (\st => concatMap (\l => exprSources l.body) st.lets ++ concatMap changeSources (neToList st.changes)) (neToList u.strata)
    ++ concatMap (\r => exprSources r.body) u.reads
    ++ concatMap (\a => exprSources a.body) u.outcome

-- A claim leaf of a term, itself.
claimLeaf : ExprDesc -> List ExprDesc
claimLeaf e@(ExprClaim _ _) = [e]
claimLeaf _ = []

||| The claim leaves of a relational expression's terms: every rule's atoms' bindings, selections, projections and the
||| arguments of the queries it binds (programClaimsRead reads their claims, so a binding's ClaimsCovered holds them).
exprClaims : RelationExprDesc -> List ExprDesc
exprClaims (RelRules arms) = concatMap (ruleTerms claimLeaf (const [])) (neToList arms)
exprClaims (RelValues _ _ _) = []
exprClaims (RelRecursive _ b i) = concatMap (ruleTerms claimLeaf (const [])) (neToList b ++ neToList i)
exprClaims (RelNest i _ _ c) = exprClaims i ++ exprClaims c
exprClaims (RelOrder i _) = exprClaims i
exprClaims (RelTake i _) = exprClaims i
exprClaims (RelNearest i _ _) = exprClaims i
exprClaims (RelPage i _ _) = exprClaims i

||| The claim leaves of an update program's lets, changes (their tuples and guards), read-backs and outcome arms.
updateClaims : UpdateProgramDesc -> List ExprDesc
updateClaims u =
  concatMap (\st => concatMap (\l => exprClaims l.body) st.lets ++ concatMap change (neToList st.changes)) (neToList u.strata)
    ++ concatMap (\r => exprClaims r.body) u.reads
    ++ concatMap (\a => exprClaims a.body) u.outcome
  where
    change : ChangeDesc -> List ExprDesc
    change ch = concatMap (\b => (case b.tuples of { TuplesExpr e => exprClaims e; _ => [] }) ++ concatMap (leafReads claimLeaf) b.guards)
                          (neToList ch.branches)

-- Deduplicate a list in first-seen order in O(n log n) via TotalMap.
nubOrd : Ord a => List a -> List a
nubOrd xs = reverse (snd (foldl step (emptyMap, []) xs))
  where
    step : (TotalMap a (), List a) -> a -> (TotalMap a (), List a)
    step st@(seen, acc) x = if memberMap x seen then st else (insertMap x () seen, x :: acc)

||| The relations a program's description names: its sources and, through every bound query it reads, theirs (each query
||| visited at most once, bounded by `fuel`). A derived relation a program reads has its arms placed into its rules
||| (calleeOf), so the gates it inherits (inheritedGates) are read off its name here, never off the term that runs.
namedRelations : ProgramQueries -> (fuel : Nat) -> List SourceDesc -> List Name
namedRelations qs fuel ss = reverse (snd (walk fuel emptyMap [] ss))
  where
    walk : Nat -> TotalMap Name () -> List Name -> List SourceDesc -> (TotalMap Name (), List Name)
    walk _ seen acc [] = (seen, acc)
    walk Z seen acc _ = (seen, acc)
    walk (S f) seen acc (SourceRelation n :: rest) = walk (S f) seen (n :: acc) rest
    walk (S f) seen acc (SourceQuery q _ _ :: rest) =
      if memberMap q seen then walk (S f) seen acc rest
      else case qs.queryNamed q of
        Found cq =>
          let (seen1, acc1) = walk f (insertMap q () seen) acc (exprSources cq.desc.body) in
          walk (S f) seen1 acc1 rest
        Missing => walk (S f) (insertMap q () seen) acc rest
    walk (S f) seen acc (_ :: rest) = walk (S f) seen acc rest

||| The gates a program inherits from the derived relations it reads, directly or through other derived relations:
||| each gated derived relation once, with its gates (Desc's) and its `definition` node. A derived relation is no
||| call, so its gate is enforced where it is read: every program reading it meets its gates before its statements
||| run (the B41 rule), as its own.
export
inheritedGates : (c : CheckedSchema) -> NameTable (envOf c) -> (named : List Name) -> (LogicalProgram (rosterOf (envOf c))) -> List (JsonPath, List ExprDesc)
inheritedGates c nt named prog =
  let readNames = nubOrd (concatMap (\(MkSomeRel _ _ _ r) => relationsRead r) (programTerms prog))
      readRoots = concatMap (\q => case relationNamed c q of { Found d => [d]; Missing => [] }) readNames
      namedRoots = concatMap (\n => case lookupName nt KRelation n of { Found d => [d]; Missing => [] }) (nubOrd named) in
  gatedFrom c (readRoots ++ namedRoots)

||| A relation's gates as a release serves it: its own (a derived relation's) and those of every derived relation its body
||| reads, transitively, each with its `definition` node: the set a program reading it inherits.
export
relationGates : (c : CheckedSchema) -> Decl (envOf c) KRelation -> List (JsonPath, List ExprDesc)
relationGates c r = gatedFrom c [r]

||| A program's gates, each at `gates[j]`: a boolean term of the empty context, so it reads no row, column or relation (a
||| semijoin is refused at its node), only the caller's claims (each declared: whether the caller holds them is its
||| binding's, Check.Access's ClaimsCovered over the claims it reads) and literals. A read's and a write's alike: a gate
||| refuses a call, never filters its rows.
gatesOf : (c : CheckedSchema) -> NameTable (envOf c) -> (Env c) -> JsonPath -> List ExprDesc -> Outcome (List (Expr {r = rosterOf (envOf c)} [] TyBool))
gatesOf c nt env at gates = gatherAll gateOf (indexed gates)
  where
    gateOf : (Nat, ExprDesc) -> Outcome (Expr {r = rosterOf (envOf c)} [] TyBool)
    gateOf (j, g) =
      typeTerm ({ context := InProgram (programTermClaims c nt), atoms := NoAtoms, row := Missing, outer := Missing
                , at := at ++ [AtKey "gates", AtIndex j] } env.term) [] TyBool g

||| The gates a program inherits (inheritedGates), each typed at its derived relation's `definition.gates[j]` as a
||| program's own are.
inheritedGatesOf : (c : CheckedSchema) -> NameTable (envOf c) -> (Env c) -> (named : List Name) -> (LogicalProgram (rosterOf (envOf c))) -> Outcome (List (Expr {r = rosterOf (envOf c)} [] TyBool))
inheritedGatesOf c nt env named prog =
  mapOutcome concat (gatherAll (\(at, gs) => gatesOf c nt env at gs) (inheritedGates c nt named prog))

||| A released relation's gates, typed once (each at its relation's `definition.gates[j]`, as a program's are): the
||| gates a read of it through its release meets before its statements run (Logical.Build's releasedGates).
export
releasedGatesOf : (c : CheckedSchema) -> NameTable (envOf c) -> Decl (envOf c) KRelation -> Outcome (List (Expr {r = rosterOf (envOf c)} [] TyBool))
releasedGatesOf c nt r =
  let env = declEnv c nt RowRule (layerOf (declPath (envOf c) r)) (declAt (envOf c) r) in
  mapOutcome concat (gatherAll (\(at, gs) => gatesOf c nt env at gs) (relationGates c r))

||| Every release whose relation's gates read claims its principal does not hold, refused GZ0713 (ClaimsNotHeld) at the
||| principal, as a program binding is: no principal reads a gated relation through a release without the claims its
||| gates read.
export
releaseClaimRefusals : (c : CheckedSchema) -> NameTable (envOf c) -> List Refusal
releaseClaimRefusals c nt = concatMap principal (declarations (envOf c) KPrincipal)
  where
    lacking : Decl (envOf c) KPrincipal -> List (Decl (envOf c) KClaims) -> List (Decl (envOf c) KClaims)
    lacking p = filter (\cl => case elemOfClaims cl (principalClaims c p) of { Found _ => False; Missing => True })
    principal : Decl (envOf c) KPrincipal -> List Refusal
    principal p =
      concatMap (\(r, _) => map (\cl => refuseAt (declAt (envOf c) p) (ClaimsNotHeld (declPath (envOf c) p) (declName (envOf c) cl)))
                                 (lacking p (programClaimsRead c nt (concatMap snd (relationGates c r)))))
        (principalReleases c p)

||| A program's declared scans: each name of its `scans` set resolved to a relation of the schema at its node, an
||| unknown name refused there (an author's refusal at the text, never an internal error later).
scansAt : (c : CheckedSchema) -> NameTable (envOf c) -> JsonPath -> List Name -> Outcome DeclaredScans
scansAt c nt at ns = mapOutcome (declaredScans . map declared) (gatherAll relationAt (indexed ns))
  where
    -- a declared scan of a derived relation reads whole what its definition reads (calleeOf reads the definition, never
    -- the derived relation by its name), each derived relation it reads in turn; `fuel`, the relation count, bounds the
    -- walk (derived relations read no cycle)
    through : Nat -> Decl (envOf c) KRelation -> List (Decl (envOf c) KRelation)
    through Z r = [r]
    through (S f) r = r :: concatMap (\b => case b of { ReadsRelationOf r' => through f r'; _ => [] }) (derivedReadsOf c r)
    -- a declaration: the relation named and every relation a whole read of it reads
    declared : Decl (envOf c) KRelation -> ScanDeclaration
    declared r = MkScanDeclaration (declName (envOf c) r) (map (declName (envOf c)) (through (declarationCount (envOf c) KRelation) r))
    relationAt : (Nat, Name) -> Outcome (Decl (envOf c) KRelation)
    relationAt (j, n) = case lookupName nt KRelation n of
      Found r => Done r
      Missing => Refused (neSingleton (refuseAt (at ++ [AtKey "scans", AtIndex j]) (UnknownDeclaration DeclRelation (n.text) NoNearest)))

||| A read's body built under its program's checked parameters (`params'`, the program at `at`), at the node `bodyAt`
||| below it, as the read at `readAt` of cardinality `card` declaring `scans`, its gates (the program's, at `at`, and
||| those it inherits from the derived relations it reads) checked beside it: any relation expression, its root ordered
||| as it leaves the database (its own order where it states one), and its parameters' and result's wire facts recorded
||| beside it. A query's body and each of a snapshot's are built here, one code path.
readBuilt : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> DeclPath -> (at : JsonPath) -> Params (rosterOf (envOf c))
         -> (readAt : JsonPath) -> (bodyAt : List JsonSegment) -> Name -> Cardinality -> RelationExprDesc -> List ExprDesc
         -> DeclaredScans -> ReadPremise -> Outcome (BuiltRead (rosterOf (envOf c)))
readBuilt c nt qs p at params' readAt bodyAt n card body gates scans' premise =
  let layer = layerOf p
      penv = paramsEnv c nt qs layer at params'
      env = under penv bodyAt
      cardView : CardinalityView (rosterOf (envOf c))
      cardView = case (card, premise) of
        (Many, _) => UnfoldedView
        (_, NoPremise) => UnfoldedView
        _ =>
          let env' = under (paramsEnv c nt ({ unfoldDerived := False } qs) layer at params') bodyAt in
          case buildRelExpr env' [] [] (Inferred (OfLocal layer (n.text))) body `andThen` orderedShape of
            Done sh' => case toPlan sh' of
              MkSomePlan (OutNode h' _) (MkNestedPlan root' _ _) => PreservedDerived (MkSomeRel [] [] h' root')
            _ => UnfoldedView in
  andThen (both (buildRelExpr env [] [] (Inferred (OfLocal layer (n.text))) body `andThen` orderedShape)
                (gatesOf c nt penv at gates)) (\(sh, gs) =>
    andThen (resultWires c nt (paramWires params'.specs params'.facts) body) (\ws => case toPlan sh of
      MkSomePlan (OutNode h kids) plan =>
        let ir0 = MkReadIR p readAt card params'.specs (OutNode h kids) plan (shPage sh) gs scans' premise cardView in
        andThen (inheritedGatesOf c nt penv (namedRelations qs (S qs.remaining) (exprSources body)) (ReadLogical ir0)) (\igs =>
        mapOutcome (\rf => MkBuiltRead (MkReadIR p readAt card params'.specs (OutNode h kids) plan (shPage sh) (gs ++ igs) scans' premise cardView) params'.facts rf)
          (factsAlong (attributes h) (\a => case authoredAssoc a.attributeName ws of
            Found w => Done w
            Missing => Done NoWireFacts)))))

||| A program's relation parameters no statement of it reads, each refused at its node `params[j]` (ParameterUnread):
||| its caller's rows would bind an input nothing reads (a dead input, which no statement types, so its call would fail
||| 42P18). `read` is what the program's terms read (Logical.Rel's relParams over them).
unreadParams : JsonPath -> (read : List (ParamRead r)) -> List ParamDesc -> List Refusal
unreadParams at read params = concatMap (\(j, x) => case x.type of
  ParamRelation _ => if elem (ReadsRows (RowsOfParam (x.name.text))) read then [] else [notYetAt (at ++ [AtKey "params", AtIndex j]) ParameterUnread]
  _ => []) (indexed params)

||| Every parameter a read's statements read: its plan's at every nesting depth (relParams).
readParamsRead : ReadIR r -> List (ParamRead r)
readParamsRead ir = concatMap (\t => relParams t.someRel) (programTerms (ReadLogical ir))

||| A query program of s, checked and built in one walk: its declared scans, its parameters at their nodes, and its
||| body (any relation expression) built under the parameters, its gates checked beside it (readBuilt).
queryProgram : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> DeclPath -> JsonPath -> QueryDesc -> Outcome (BuiltRead (rosterOf (envOf c)))
queryProgram c nt qs p at (MkQuery n card params body gates scans premise) =
  andThen (both (scansAt c nt at scans) (premiseOf premise)) $ \(scans', held) =>
  let ps = programParams c nt (layerOf p) at params in
  closeWith (gathered ps) (andThen ps (\params' => andThen (readBuilt c nt qs p at params' at [AtKey "body"] n card body gates scans' held) (\b =>
    closeWith (refusing (unreadParams at (readParamsRead b.program) params)) (Done b))))
  where
    -- the row the call holds, by its relation's name resolved at the premise's node (its proof is the planner's)
    premiseOf : PremiseDesc -> Outcome ReadPremise
    premiseOf PremiseNone = Done NoPremise
    premiseOf (PremiseHeld rel) = case lookupName nt KRelation rel of
      Found d => Done (HeldRow (declName (envOf c) d))
      Missing => Refused (neSingleton (refuseAt (at ++ [AtKey "premise", AtKey "relation"]) (UnknownDeclaration DeclRelation (rel.text) NoNearest)))

||| A snapshot of s, checked and built in one walk: its parameters at their nodes, once, then each body at its node
||| (`bodies[j]`), its read built as a query's body is (readBuilt, its cardinality proved where it is planned) under the
||| snapshot's parameters, the body's node its read's; two bodies of one name are refused at the second. Each body's
||| read is the snapshot's (its path), so the pipeline proves, plans and lowers it as a read, and the lowering answers
||| the bodies together. A snapshot states no gate; each body declares the relations it reads whole (its scans,
||| resolved at the body's node as a query's are).
snapshotProgram : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> DeclPath -> JsonPath -> SnapshotDesc
               -> Outcome (NonEmpty (IdentName, BuiltRead (rosterOf (envOf c))))
snapshotProgram c nt qs p at (MkSnapshot _ params bodies@(MkNonEmpty b0 bs)) =
  let bodyAt = \j => at ++ [AtKey "bodies", AtIndex j]
      twice = map (\j => refuseAt (bodyAt j ++ [AtKey "name"]) (NotImplemented SnapshotBodiesOfOneName)) (repeatedNames (map (.name) (neToList bodies)))
      ps = programParams c nt (layerOf p) at params in
  closeWith (gathered ps <+> refusing twice) (andThen ps (\params' =>
    let built : (Nat, SnapshotBodyDesc) -> Outcome (IdentName, BuiltRead (rosterOf (envOf c)))
        built = \(j, b) => both (attrName (b.name.text))
                                (andThen (andThen (scansAt c nt (bodyAt j) b.scans) (\sc => readBuilt c nt qs p at params' (bodyAt j) [AtKey "bodies", AtIndex j, AtKey "body"] b.name b.cardinality b.body [] sc NoPremise))
                                         (unpaged (bodyAt j ++ [AtKey "body"]))) in
    andThen (mapOutcome (\(x, xs) => MkNonEmpty x xs) (both (built (0, b0)) (gatherAll built (map (\(j, b) => (S j, b)) (indexed bs))))) (\bodies' =>
      -- a relation parameter no body reads is a dead input, as a query's is; each body's statement binds only the
      -- parameters it reads (Plan.Catalogue)
      closeWith (refusing (unreadParams at (concatMap (\(_, b) => readParamsRead b.program) (neToList bodies')) params)) (Done bodies'))))
  where
    -- A body answers its rows whole: a page has no cursor to resume at the snapshot, so a paged body is refused at it.
    unpaged : JsonPath -> BuiltRead (rosterOf (envOf c)) -> Outcome (BuiltRead (rosterOf (envOf c)))
    unpaged bodyNode b = case b.program.readPage of
      Unpaged => Done b
      Paged _ => Refused (MkNonEmpty (notYetAt bodyNode PagedSnapshotBody) [])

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
assignmentAt : RosterSpell r -> (at : JsonPath) -> (rel : QualName) -> ChangeKind -> (key : List AttrName) -> TotalMap AttrName WriteFill
            -> (input : (Heading r)) -> (fs : List (Attribute r)) -> Outcome (Assignment [input] fs)
assignmentAt sp at rel kind key modes input fs =
  closeWith (refusing (concatMap extra (attributes input))) (go fs)
  where
    refusedAt : RefusalKind -> Outcome a
    refusedAt k = Refused (MkNonEmpty (refuseAt at k) [])

    -- a given attribute the relation lacks
    extra : (Attribute r) -> List Refusal
    extra a = if any (\f => attributeName f == attributeName a) fs then []
              else [refuseAt at (case kind of
                      InsertingChange => AttributeNotCallerWritten rel (attrNameText (attributeName a))
                      _ => UnknownAttribute (OfDecl rel) (attrNameText (attributeName a)) NoNearest)]

    isKey : AttrName -> Bool
    isKey n = elem n key

    given : (f : (Attribute r)) -> WriteFill -> AnyExpr {r} [input] -> Outcome (Assignment [input] gs -> Assignment [input] (f :: gs))
    given f md a =
      let typed = \mk => case asTyped (attributeTy f) a of
                    IsTyped e => Done (mk e)
                    NotTyped found => case numericInto (attributeTy f) a of
                      Found e => mapOutcome mk e
                      Missing => refusedAt (TypeMismatch (spellIn sp (attributeTy f)) (spellIn sp found)) in
      case (kind, md) of
        (InsertingChange, GivenByCaller) => typed AssignFrom
        (InsertingChange, FilledComputed) => typed AssignChecked
        (InsertingChange, _) => refusedAt (AttributeNotCallerWritten rel (attrNameText (attributeName f)))
        (UpdatingChange, GivenByCaller) => typed AssignFrom
        (UpdatingChange, _) => if isKey (attributeName f) then typed AssignFrom
                               else refusedAt (AttributeNotCallerWritten rel (attrNameText (attributeName f)))
        (DeletingChange, _) => if isKey (attributeName f) then typed AssignFrom
                               else refusedAt (NotImplemented DeleteBeyondKey)

    absent : (f : (Attribute r)) -> WriteFill -> Outcome (Assignment {r} [input] gs -> Assignment [input] (f :: gs))
    absent f md = case (kind, md) of
      (InsertingChange, GivenByCaller) => refusedAt (UnknownAttribute (OfDecl rel) (attrNameText (attributeName f)) NoNearest)
      (_, GivenByCaller) => if isKey (attributeName f) then refusedAt (UnknownAttribute (OfDecl rel) (attrNameText (attributeName f)) NoNearest)
                     else Done AssignKept
      (InsertingChange, _) => filled
      (_, _) => if isKey (attributeName f) then refusedAt (UnknownAttribute (OfDecl rel) (attrNameText (attributeName f)) NoNearest) else filled
      where
        filled : Outcome (Assignment {r} [input] gs -> Assignment [input] (f :: gs))
        filled = case md of
          FilledNow => case decEq (attributeTy f) TyTimestamp of
            Yes prf => Done (AssignNow prf)
            -- an int8 transaction time: the transaction's instant in epoch microseconds, a refinement over int8 its
            -- cast to that refinement
            No _ => let epoch = FnTime (Epoch ResolutionMicros) in
              andThen (argsAt (paramList (scalarSig epoch)) [Typed (MkAnyExpr TyTimestamp ETransactionTime)]) (\es =>
                let micros = MkAnyExpr _ (EApply epoch es) in
                case asTyped (attributeTy f) micros of
                  IsTyped e => Done (AssignFrom e)
                  NotTyped _ => let cast = FnCast TyInt8 (attributeTy f) in
                    andThen (argsAt (paramList (scalarSig cast)) [Typed micros]) (\as => case asTyped (attributeTy f) (MkAnyExpr _ (EApply cast as)) of
                      IsTyped e => Done (AssignFrom e)
                      NotTyped found => refusedAt (TypeMismatch (spellIn sp (attributeTy f)) (spellIn sp found))))
          FilledStamped fill => Done (AssignStamped fill)
          _ => Done AssignFilled

    go : (gs : List (Attribute r)) -> Outcome (Assignment {r} [input] gs)
    go [] = Done AssignNil
    go (f :: gs) = case lookupMap (attributeName f) modes of
      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel)))
      Found md =>
        let here = case lookupColNamed input (attributeName f) of
                     ColFound t c => given f md (MkAnyExpr t (ECol (MkRowIx Z Refl) c))
                     ColMissing => absent f md in
        mapOutcome (\(mk, rest) => mk rest) (both here (go gs))

-- A relation parameter's rows read as a relation, refused at `at` when the program declares no such relation
-- parameter.
rowsOf : {s : CheckedSchema} -> {0 renv : List (Heading (rosterOf (envOf s)))} -> (Env s) -> JsonPath -> Name -> Outcome (RelOut {r = rosterOf (envOf s)} renv [])
rowsOf env at p = case lookupMap p (envRowsParams env) of
  Found h => Done (MkRelOut h (mkJoin h (AtomsSnoc AtomsNil (AtomRows (RowsOfParam (p.text)) h)) [] (identityProj {ctx = []} h) BagHead))
  Missing => Refused (MkNonEmpty (refuseAt at (UnknownDeclaration DeclUpdateProgram (p.text) NoNearest)) [])

mutual
  -- The relation parameters a relation expression reads: each its rules read as an atom, as the inner side of a
  -- semijoin or antijoin of a selection, or as a bound query's rows (the rows it binds a relation parameter of the
  -- query to, a let around the reading rule).
  relationParamsRead : RelationExprDesc -> List Name
  relationParamsRead (RelRules (MkNonEmpty r rs)) = ruleParams r ++ rulesParams rs
  relationParamsRead _ = []

  ruleParams : RuleDesc -> List Name
  ruleParams (MkRule atoms sel _) = atomsParams atoms ++ selectedParams sel

  rulesParams : List RuleDesc -> List Name
  rulesParams [] = []
  rulesParams (x :: rest) = ruleParams x ++ rulesParams rest

  atomsParams : List AtomDesc -> List Name
  atomsParams [] = []
  atomsParams (MkAtom s _ :: rest) = sourceParams s ++ atomsParams rest

  sourceParams : SourceDesc -> List Name
  sourceParams (SourceRelationParam n) = [n]
  sourceParams (SourceQuery _ _ rows) = rowsParams rows
  sourceParams _ = []

  rowsParams : List RowsArgumentDesc -> List Name
  rowsParams [] = []
  rowsParams (MkRowsArgument _ v :: rest) = relationParamsRead v ++ rowsParams rest

  selectedParams : List ExprDesc -> List Name
  selectedParams [] = []
  selectedParams (x :: xs) = exprParams x ++ selectedParams xs

  exprParams : ExprDesc -> List Name
  exprParams (ExprSemijoin src _) = sourceParams src
  exprParams (ExprAntijoin src _) = sourceParams src
  exprParams (ExprAnd (MkNonEmpty x xs)) = exprParams x ++ selectedParams xs
  exprParams (ExprOr (MkNonEmpty x xs)) = exprParams x ++ selectedParams xs
  exprParams (ExprNot x) = exprParams x
  exprParams _ = []

-- The relation parameters a change reads: its tuples' parameter, or each its relation expression reads.
paramsRead : ChangeDesc -> List Name
paramsRead ch = concatMap (\b => tuplesRead b.tuples) (neToList ch.branches)
  where
    tuplesRead : TuplesDesc -> List Name
    tuplesRead (TuplesParam n) = [n]
    tuplesRead (TuplesLet _) = []
    tuplesRead (TuplesExpr e) = relationParamsRead e

-- A change's input, at `tuples` (`at`), over the program's lets (`renv`, each read by name through envLets): a relation
-- parameter's rows, refused when the program declares no such relation parameter; a let's rows (a name the program
-- binds no let of is no let read yet); or any relation expression of the slice built at its `body` (rules over relations
-- bound by parameters or earlier atoms, over a relation parameter, a let, or none; their selections and heads the
-- program's terms), each head typed at the attribute of its name of the target relation (`into`), whose heading the
-- assignment matches to the relation's attributes by name and type.
inputOf : {s : CheckedSchema} -> (Env s) -> (renv : List (Heading (rosterOf (envOf s)))) -> (at : JsonPath) -> (into : (Heading (rosterOf (envOf s)))) -> TuplesDesc -> Outcome (RelOut {r = rosterOf (envOf s)} renv [])
inputOf env _ at _ (TuplesParam p) = rowsOf env at p
inputOf env renv at _ (TuplesLet l) = case lookupAssoc (AuthoredLet l) env.envLets of
  Found (p, _) => case lookupRow renv p of
    RowFound h (MkRowIx q prf) => Done (MkRelOut h (mkJoin h (AtomsSnoc AtomsNil (AtomLet h (MkLetIx q prf))) [] (identityProj {ctx = []} h) BagHead))
    RowMissing => ice (Missed (LookupMember MRow (SubjectNode at)))
  Missing => Refused (MkNonEmpty (notYetAt at LetRead) [])
inputOf env renv at into (TuplesExpr e) =
  andThen (buildRelExpr ({ term.at := at ++ [AtKey "body"] } env) renv []
            (Into (OfLocal (envLayer env) "input") into) e) flatRel

-- A change's guards, at `guards`: none, or one semijoin of a stored relation on fields of the submitted row, built as
-- a row predicate over the input at the guard's node.
guardsOf : {s : CheckedSchema} -> (Env s) -> JsonPath -> (ih : (Heading (rosterOf (envOf s)))) -> List ExprDesc -> Outcome (List (RowPred {r = rosterOf (envOf s)} ih))
guardsOf _ _ _ [] = Done []
guardsOf env at ih [g@(ExprSemijoin (SourceRelation src) (b :: bs))] =
  case lookupName (envNames env) KRelation src of
    Missing => Refused (MkNonEmpty (refuseAt (at ++ [AtIndex 0, AtKey "source"]) (UnknownDeclaration DeclRelation (src.text) NoNearest)) [])
    Found r => case definition s r of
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

data IdentityScalarTag = IdTagParam String | IdTagClaim String

eqIdTag : IdentityScalarTag -> IdentityScalarTag -> Bool
eqIdTag (IdTagParam a) (IdTagParam b) = a == b
eqIdTag (IdTagClaim a) (IdTagClaim b) = a == b
eqIdTag _ _ = False

-- One tracked instance of a target relation carried in an update's input `Rel`:
-- `outCols` maps output column position to the target relation's `AttrName`;
-- `tagCols` records target `AttrName`s known equal to a call-constant `IdentityScalarTag` (param/claim).
record IdentityTargetCarry where
  constructor MkIdentityTargetCarry
  outCols : List (Nat, AttrName)
  tagCols : List (AttrName, IdentityScalarTag)

||| One change of an update program, at its node `changes[j]`, checked and built in one walk: its relation resolved
||| there, its guard, its operation's gates (a mutable relation for an update, a delete and a put; a put's no other
||| unique index or inclusion and every attribute caller-written: a put is an upsert by its key, guarded or not), its
||| input over the program's lets (`ls`, read by name through the environment's envLets), and each attribute's
||| assignment.
buildChange : (c : CheckedSchema) -> NameTable (envOf c) -> (Env c) -> (ls : List (Heading (rosterOf (envOf c)))) -> (erasing : Lookup (Decl (envOf c) KLockGroup)) -> JsonPath -> ChangeDesc
           -> Outcome (Decl (envOf c) KRelation, (Change (rosterOf (envOf c)) ls))
-- den's expansion resolves every request target to its relation before the checker reads it
buildChange c nt env ls erasing at (MkChange _ (TargetRequest _) _) = ice (Missed (LookupKind DeclFlow))
buildChange c nt env ls erasing at (MkChange _ (TargetRequestSequence _ _) _) = ice (Missed (LookupKind DeclFlow))
buildChange c nt env ls erasing at (MkChange op (TargetRelation rel) branches) =
  case lookupName nt KRelation rel of
    Missing => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "target", AtKey "name"]) (UnknownDeclaration DeclRelation (rel.text) NoNearest)) [])
    Found d => mapOutcome (\ch => (d, ch)) (change d)
  where
    branchAtOf : Nat -> JsonPath
    branchAtOf j = at ++ [AtKey "branches", AtIndex j]

    branchAt : JsonPath
    branchAt = branchAtOf 0

    tuplesAt : JsonPath
    tuplesAt = branchAt ++ [AtKey "tuples"]

    -- The guards of a change of one branch; a change of several states its conditions as its branches' selections
    -- (one form), so it has none.
    guards : List ExprDesc
    guards = case branches of
      MkNonEmpty (MkBranchDesc _ gs) [] => gs
      MkNonEmpty _ (_ :: _) => []

    -- A term closed over the call: a parameter, a claim or a literal, the same value in every rule that states it.
    closedTerm : ExprDesc -> Bool
    closedTerm (ExprParam _) = True
    closedTerm (ExprClaim _ _) = True
    closedTerm (ExprLiteral _) = True
    closedTerm _ = False

    -- A pure, total, deterministic leaf term eligible to witness a per-written-key binding: a rule atom's column or a
    -- closed term (never a function call, cast or volatile expression).
    pureBindingTerm : ExprDesc -> Bool
    pureBindingTerm (ExprAttribute _ _) = True
    pureBindingTerm e = closedTerm e

    -- Whether a base scalar type's PostgreSQL `=` is both leakproof and exact value identity: excludes float4/float8
    -- (-0.0 = +0.0, NaN) and numeric (1.0 = 1.00, non-leakproof), as well as range/vector/search/sum/set types.
    keyWitnessBase : ScalarTy (rosterOf (envOf c)) -> Bool
    keyWitnessBase TyBool = True
    keyWitnessBase TyInt2 = True
    keyWitnessBase TyInt4 = True
    keyWitnessBase TyInt8 = True
    keyWitnessBase TyNatural = True
    keyWitnessBase TyMoney = True
    keyWitnessBase TyDate = True
    keyWitnessBase TyTimestamp = True
    keyWitnessBase TyUuid = True
    keyWitnessBase TyBytea = True
    keyWitnessBase TySha256 = True
    keyWitnessBase TyInet = True
    keyWitnessBase TyCidr = True
    keyWitnessBase TyText = True
    keyWitnessBase (TyEnum _) = True
    keyWitnessBase _ = False

    -- Whether a target primary-key column's type admits per-written-key semijoin/antijoin contradiction (a refinement
    -- by its base).
    keyWitnessType : ScalarTy (rosterOf (envOf c)) -> Bool
    keyWitnessType (TyRefinement q) = keyWitnessBase (refinementBaseTy c (MkDecl q))
    keyWitnessType t = keyWitnessBase t

    closedArgument : ArgumentDesc -> Bool
    closedArgument (MkArgument _ v) = closedTerm v

    closedBinding : BindingDesc -> Bool
    closedBinding (MkBinding _ v) = closedTerm v

    -- A source closed over the call: a relation, a relation parameter, or a query bound to closed terms.
    closedSource : SourceDesc -> Bool
    closedSource (SourceRelation _) = True
    closedSource (SourceRelationParam _) = True
    closedSource (SourceQuery _ args _) = all closedArgument args
    closedSource _ = False

    -- Two canonical values are one test exactly when they are one value, member for member.
    mutual
      sameJson : Json -> Json -> Bool
      sameJson (JObject xs) (JObject ys) = sameMembers xs ys
      sameJson (JArray xs) (JArray ys) = sameElements xs ys
      sameJson (JString a) (JString b) = a == b
      sameJson (JInt a) (JInt b) = a == b
      sameJson (JBool a) (JBool b) = a == b
      sameJson _ _ = False

      sameElements : List Json -> List Json -> Bool
      sameElements [] [] = True
      sameElements (x :: xs) (y :: ys) = sameJson x y && sameElements xs ys
      sameElements _ _ = False

      sameMembers : Eq k => List (k, Json) -> List (k, Json) -> Bool
      sameMembers [] [] = True
      sameMembers ((k, x) :: xs) ((l, y) :: ys) = k == l && sameJson x y && sameMembers xs ys
      sameMembers _ _ = False

    -- Each primary-key column of `d` whose type admits per-written-key witness matching, by its position in `d`'s
    -- primary key and the canonical JSON of the pure leaf term `r` projects for it.
    pkWitnesses : Decl (envOf c) KRelation -> RuleDesc -> List (Nat, Json)
    pkWitnesses d r =
      let projs = neToList r.projection in
      concatMap (\(i, col) =>
        if keyWitnessType (columnType c col)
          then case findFirst (\p => p.name.text == identNameText (columnName c col)) projs of
            Found (MkProjected _ (HeadTerm e)) => if pureBindingTerm e then [(i, encodeKnot KExpr e)] else []
            _ => []
          else []) (indexed (neToList (primaryKey c d)))

    -- A pure binding term that states its own type: an attribute, a parameter, a claim or a typed literal. A literal
    -- written without a type is read at the type of whatever it stands beside, so one text is one value at a key
    -- column's type (two spellings of one uuid) and two at a source attribute's (two texts).
    typedBindingTerm : ExprDesc -> Bool
    typedBindingTerm (ExprLiteral (ValueTyped _ _)) = True
    typedBindingTerm (ExprLiteral _) = False
    typedBindingTerm e = pureBindingTerm e

    allDistinct : Eq a => List a -> Bool
    allDistinct [] = True
    allDistinct (a :: as) = not (elem a as) && allDistinct as

    -- Whether two binding terms evaluate to the same value whenever `x` and `y` write the same primary key of `d`:
    -- either both are the exact same closed term, or both equal the same target PK column's pure projected term at a
    -- value-identity, leakproof, non-float, non-numeric type, each stating its own type (so the binding compares it
    -- where the key does).
    sameBoundTerm : List (Nat, Json) -> List (Nat, Json) -> ExprDesc -> ExprDesc -> Bool
    sameBoundTerm pksX pksY vx vy =
      let jx = encodeKnot KExpr vx
          jy = encodeKnot KExpr vy in
      (closedTerm vx && closedTerm vy && sameJson jx jy) ||
      (typedBindingTerm vx && typedBindingTerm vy &&
        any (\(i, pkX) => sameJson jx pkX && any (\(j, pkY) => i == j && sameJson jy pkY) pksY) pksX)

    -- Whether two binding lists over one closed source evaluate the exact same equality predicates whenever `x` and
    -- `y` write the same target primary key: either both are identical closed binding lists, or they bind the exact
    -- same set of distinct source attributes and each pair satisfies `sameBoundTerm`.
    sameBindings : List (Nat, Json) -> List (Nat, Json) -> List BindingDesc -> List BindingDesc -> Bool
    sameBindings pksX pksY bsX bsY =
      (all closedBinding bsX && all closedBinding bsY &&
        sameJson (JArray (map (encodeKnot KBinding) bsX)) (JArray (map (encodeKnot KBinding) bsY))) ||
      (length bsX == length bsY &&
        allDistinct (map (\(MkBinding a _) => a) bsX) &&
        allDistinct (map (\(MkBinding a _) => a) bsY) &&
        all (\(MkBinding a vx) => case findFirst (\(MkBinding b _) => b.text == a.text) bsY of
          Found (MkBinding _ vy) => sameBoundTerm pksX pksY vx vy
          Missing => False) bsX)

    -- Whether a closed-source existence test `(srcX, bsX)` in `x` and `(srcY, bsY)` in `y` are one test whenever `x`
    -- and `y` write the same primary key of `d`.
    sameTest : List (Nat, Json) -> List (Nat, Json) -> (SourceDesc, List BindingDesc) -> (SourceDesc, List BindingDesc) -> Bool
    sameTest pksX pksY (srcX, bsX) (srcY, bsY) =
      closedSource srcX && closedSource srcY &&
      sameJson (encodeKnot KSource srcX) (encodeKnot KSource srcY) &&
      sameBindings pksX pksY bsX bsY

    -- An aggregate that has a value over no row: a count or a sum (Logical.Write.TotalAgg).
    totalHead : HeadDesc -> Bool
    totalHead HeadCount = True
    totalHead HeadCountNatural = True
    totalHead (HeadAggregate AggregateSum _) = True
    totalHead _ = False

    -- The selection a rule's rows wait for: its own, as a row stands on a selected tuple (each group's, and the one
    -- row of a mean, min or max of no group); none where the rule projects only counts and sums, whose one row stands
    -- whatever its selection holds (Logical.Write.TotalUngrouped).
    rowConditions : RuleDesc -> List ExprDesc
    rowConditions r = if all (\p => totalHead p.head) (neToList r.projection) then [] else r.selection

    -- The closed-source existence tests a rule's rows require to hold (semijoins) and to fail (antijoins).
    present : RuleDesc -> List (SourceDesc, List BindingDesc)
    present r = concatMap (\s => case s of { ExprSemijoin src bs => if closedSource src then [(src, bs)] else []; _ => [] }) (rowConditions r)

    absent : RuleDesc -> List (SourceDesc, List BindingDesc)
    absent r = concatMap (\s => case s of { ExprAntijoin src bs => if closedSource src then [(src, bs)] else []; _ => [] }) (rowConditions r)

    -- Two rules no key satisfies together: one requires a closed-source existence test (bound to closed terms or to
    -- the rule's projected primary-key terms) to hold that the other requires to fail.
    contradict : Decl (envOf c) KRelation -> RuleDesc -> RuleDesc -> Bool
    contradict d x y =
      let pksX = pkWitnesses d x
          pksY = pkWitnesses d y in
      any (\tx => any (sameTest pksX pksY tx) (absent y)) (present x) ||
      any (\ty => any (sameTest pksY pksX ty) (absent x)) (present y)

    -- Two rules that cannot write two distinct rows for one primary key of `d`: every projected attribute outside the
    -- primary key is projected by both rules as the exact same closed term (a literal, parameter or claim), so any key
    -- both rules produce carries identical non-key values and the branches' set union deduplicates it to one row.
    agreeBeyondKey : Decl (envOf c) KRelation -> RuleDesc -> RuleDesc -> Bool
    agreeBeyondKey d x y =
      let key = map (identNameText . columnName c) (neToList (primaryKey c d))
          nonKeyX = filter (\p => not (elem p.name.text key)) (neToList x.projection)
          nonKeyY = filter (\p => not (elem p.name.text key)) (neToList y.projection) in
      all (matchesIn nonKeyY) nonKeyX && all (matchesIn nonKeyX) nonKeyY
      where
        closedHead : HeadDesc -> Lookup Json
        closedHead (HeadTerm e) = if closedTerm e then Found (encodeKnot KExpr e) else Missing
        closedHead _ = Missing

        matchesIn : List ProjectedDesc -> ProjectedDesc -> Bool
        matchesIn ys px = case (closedHead px.head, findFirst (\py => py.name.text == px.name.text) ys) of
          (Found jx, Found py) => case closedHead py.head of
            Found jy => sameJson jx jy
            Missing => False
          _ => False

    -- A branch of several as rules: an expression's rules and no guards, else not planned yet (at the branch).
    branchRules : (Nat, BranchDesc) -> Either Refusal (Nat, NonEmpty RuleDesc)
    branchRules (j, MkBranchDesc (TuplesExpr (RelRules arms)) []) = Right (j, arms)
    branchRules (j, _) = Left (notYetAt (branchAtOf j) ChangeBranches)

    disjoint : Decl (envOf c) KRelation -> NonEmpty RuleDesc -> NonEmpty RuleDesc -> Bool
    disjoint d xs ys = all (\x => all (\y => contradict d x y || agreeBeyondKey d x y) (neToList ys)) (neToList xs)

    -- Every two branches whose rules are neither pairwise contradictory nor provably identical beyond the key, refused
    -- at the change, naming both.
    overlaps : Decl (envOf c) KRelation -> List (Nat, NonEmpty RuleDesc) -> List Refusal
    overlaps _ [] = []
    overlaps d ((i, ai) :: rest) =
      concatMap (\(j, aj) => if disjoint d ai aj then [] else [refuseAt at (BranchesMayOverlap (declName (envOf c) d) i j)]) rest
      ++ overlaps d rest

    refusedOf : Either Refusal (Nat, NonEmpty RuleDesc) -> List Refusal
    refusedOf (Left r) = [r]
    refusedOf (Right _) = []

    ruledOf : Either Refusal (Nat, NonEmpty RuleDesc) -> List (Nat, NonEmpty RuleDesc)
    ruledOf (Left _) = []
    ruledOf (Right x) = [x]

    -- The change's input: its one branch's tuples; or, for several branches (each an expression's rules, no guards),
    -- the union of their rules, one relation of one statement, each branch first checked at its own node and every
    -- two proved disjoint by their selections (or identical beyond the primary key), so no two branches write
    -- conflicting rows for one key in one call.
    inputFor : Decl (envOf c) KRelation -> Outcome (RelOut {r = rosterOf (envOf c)} ls [])
    inputFor d = case branches of
      MkNonEmpty (MkBranchDesc t _) [] => inputOf env ls tuplesAt (heading (envOf c) d) t
      MkNonEmpty b0 (b1 :: bs) =>
        let numbered = indexed (b0 :: b1 :: bs)
            shaped = map branchRules numbered
            ruled = concatMap ruledOf shaped in
        closeWith (refusing (concatMap refusedOf shaped)) (
          andThen (gatherAll (\(j, b) => inputOf env ls (branchAtOf j ++ [AtKey "tuples"]) (heading (envOf c) d) b.tuples) numbered) (\_ =>
            closeWith (refusing (overlaps d ruled)) (case concatMap (neToList . snd) ruled of
              (x :: xs) => inputOf env ls tuplesAt (heading (envOf c) d) (TuplesExpr (RelRules (MkNonEmpty x xs)))
              [] => notYet env ChangeBranches)))

    notMutable : Decl (envOf c) KRelation -> Outcome a
    notMutable d = Refused (MkNonEmpty (refuseAt (at ++ [AtKey "target", AtKey "name"]) (RelationNotMutable (declName (envOf c) d))) [])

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
    -- Whether an inclusion into `d` prevents a put on `d`: a put keeps every primary key column and removes no row, so
    -- an inclusion (native or set-wise) reading only `d`'s primary key columns holds across a put; and a set-wise
    -- inclusion over non-key columns whose parent side contains `d`'s whole primary key (both sides base relations,
    -- paired plainly by value, each column named once per side) is enforced at commit by a key-localized locking leavers'
    -- probe (`Plan.Catalogue.lockedLeavers`). Any other non-key inclusion (a native inclusion, a derived child, a
    -- predecessor pair, or a set-wise inclusion whose parent side omits a primary key column of `d`) is refused here.
    overNonKey : Decl (envOf c) KRelation -> CheckedInclusion c -> Bool
    overNonKey d (NativeInclusion i) =
      let key = map (columnName c) (neToList (primaryKey c d)) in
      not (all (\pr => elem (columnName c pr.parentColumn) key) (neToList (nativePairs i)))
    overNonKey d (SetWise sw) =
      let key = map (identNameText . columnName c) (neToList (primaryKey c d))
          cols = neToList sw.columns
          parentAttrs = map (.parentAttribute) cols
          plainChildAttrs : List String
          plainChildAttrs = concatMap (\pr => case pr.childRead of { AsValue => [pr.childAttribute]; _ => [] }) cols
          admittedPair : PairedAttributes -> Bool
          admittedPair pr = case (pr.childRead, pr.parentRead) of
            (AsValue, AsValue) => True
            (AsSumField _ _, AsValue) => True
            _ => False
          hasPlainKeyPair = any (\pr => case pr.childRead of { AsValue => elem pr.parentAttribute key; _ => False }) cols
          keyOnly = case sw.parentRows of
            EveryRowOf => all (\pr => elem pr.parentAttribute key) cols
            Filtered _ reads => all (\pr => elem pr.parentAttribute key) cols
                                && all (\(attr, _) => elem attr key) (neToList reads)
          keyedLockable = case sw.probes of
            ProbeBothWays _ _ _ =>
              all admittedPair cols
                && length (nub parentAttrs) == length parentAttrs
                && length (nub plainChildAttrs) == length plainChildAttrs
                && all (\k => elem k parentAttrs) key
                && hasPlainKeyPair
            _ => False in
      not (keyOnly || keyedLockable)

    gates : Decl (envOf c) KRelation -> Outcome ChangeKind
    gates d = case definition c d of
     ImportedFrom _ => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "target", AtKey "name"]) (ImportNotHeld (declName (envOf c) d) WrittenTo)) [])
     _ => case op of
      ChangeInsert => Done InsertingChange
      ChangeUpdate => if mutable d then Done UpdatingChange else notMutable d
      ChangeDelete => if mutable d || erases d then Done DeletingChange else notMutable d
      ChangePut =>
        if not (mutable d) then notMutable d
        -- a put keeps its key and removes no row, so an inclusion into it over its key holds, and a set-wise inclusion
        -- whose parent side covers its primary key is enforced by a locking leavers' probe at commit; its other unique
        -- keys and its own inclusions out are met on its insert and its update as any insert's and update's are.
        -- Which columns a put's relation may hold is `putAdmits`.
        else if any (overNonKey d) (inclusionsIn c d)
          then Refused (MkNonEmpty (notYetAt at PutBesideOtherConstraint) [])
        else if not (putAdmits c d)
          then Refused (MkNonEmpty (notYetAt at PutOfFilledAttribute) [])
        else Done InsertingChange

    -- Non-key columns of an `UpdateOp` whose input provably copies the target row's own existing column verbatim
    -- (joining the target table on all of its primary-key columns — via column equalities, scalar parameters, or
    -- claims, including through `DJoin` (`SemiOut`/`AntiOut`/`MarkOut`) and `Let` bindings — and projecting
    -- `targetAtom.col` unmodified): turning such identity self-copies into `AssignKept` omits them from SQL
    -- `UPDATE ... SET`, keeping PostgreSQL HOT-eligible (`FOR NO KEY UPDATE`) and avoiding spurious secondary-unique
    -- probes when a key column is preserved.
    identityKeptCols : {0 h : Heading (rosterOf (envOf c))} -> QualName -> List AttrName -> Rel {r = rosterOf (envOf c)} ls [] h -> List AttrName
    identityKeptCols rel pkNames term = fst (evalTerm [] term)
      where
        scalarTagOf : Expr {r = rosterOf (envOf c)} ctx tp -> Lookup IdentityScalarTag
        scalarTagOf (EParam p _) = Found (IdTagParam p)
        scalarTagOf (EClaim cl) = Found (IdTagClaim (claimMember cl))
        scalarTagOf _ = Missing

        colRefOf : Expr {r = rosterOf (envOf c)} ctx tp -> Lookup (Nat, Nat)
        colRefOf (ECol (MkRowIx ri _) (MkColIx pos _ _)) = Found (ri, pos)
        colRefOf _ = Missing

        selFacts : List (Expr {r = rosterOf (envOf c)} ctx TyBool) -> (List ((Nat, Nat), (Nat, Nat)), List ((Nat, Nat), IdentityScalarTag))
        selFacts [] = ([], [])
        selFacts (e :: es) =
          let (eqs, tags) = selFacts es in
          case equalityRead e of
            EqualityOf a b => case (colRefOf a, colRefOf b) of
              (Found x, Found y) => ((x, y) :: eqs, tags)
              (Found x, Missing) => case scalarTagOf b of
                Found tg => (eqs, (x, tg) :: tags)
                Missing => (eqs, tags)
              (Missing, Found y) => case scalarTagOf a of
                Found tg => (eqs, (y, tg) :: tags)
                Missing => (eqs, tags)
              (Missing, Missing) => (eqs, tags)
            NotAnEquality => (eqs, tags)

        eqClass : List ((Nat, Nat), (Nat, Nat)) -> (Nat, Nat) -> List (Nat, Nat)
        eqClass eqs start = loop (S (length eqs)) [start]
          where
            step : List (Nat, Nat) -> List (Nat, Nat)
            step cls = nub (cls ++ concatMap (\(a, b) => if elem a cls then [b] else if elem b cls then [a] else []) eqs)
            loop : Nat -> List (Nat, Nat) -> List (Nat, Nat)
            loop Z cls = cls
            loop (S fuel) cls = let next = step cls in if length next == length cls then cls else loop fuel next

        carryFromAtom : List (List IdentityTargetCarry) -> Nat -> Atoms {r = rosterOf (envOf c)} ls' [] out -> List (Nat, IdentityTargetCarry)
        carryFromAtom _ _ AtomsNil = []
        carryFromAtom letCarries i (AtomsSnoc rest (AtomRel (MkRelRef q hd _ _))) =
          let here = if q == rel
                       then [(i, MkIdentityTargetCarry (zipWith (\p, a => (p, attributeName a)) [0 .. length hd.attributes] hd.attributes) [])]
                       else [] in
          here ++ carryFromAtom letCarries (S i) rest
        carryFromAtom letCarries i (AtomsSnoc rest (AtomLet _ ix)) =
          let here = case indexList (letPos ix) letCarries of
                Found cs => map (\tc => (i, tc)) cs
                Missing => [] in
          here ++ carryFromAtom letCarries (S i) rest
        carryFromAtom letCarries i (AtomsSnoc rest _) = carryFromAtom letCarries (S i) rest
        carryFromAtom letCarries i (AtomsBuiltin rest _ _) = carryFromAtom letCarries (S i) rest

        projInfo : Nat -> (fs : List (Attribute (rosterOf (envOf c)))) -> Proj {r = rosterOf (envOf c)} ctx fs
                -> List (Nat, AttrName, Lookup (Nat, Nat), Lookup IdentityScalarTag)
        projInfo _ [] ProjNil = []
        projInfo idx (f :: fs) (ProjCons e rest) =
          (idx, attributeName f, colRefOf e, scalarTagOf e) :: projInfo (S idx) fs rest

        liftCarry : List ((Nat, Nat), (Nat, Nat)) -> List ((Nat, Nat), IdentityScalarTag)
                 -> List (Nat, AttrName, Lookup (Nat, Nat), Lookup IdentityScalarTag)
                 -> (Nat, IdentityTargetCarry) -> (List AttrName, IdentityTargetCarry)
        liftCarry eqs tags projs (ri, tc) =
          let cellsOf : AttrName -> List (Nat, Nat)
              cellsOf nm = nub (concatMap (\(colP, an) => if an == nm then eqClass eqs (ri, colP) else []) tc.outCols)
              tagsOf : AttrName -> List IdentityScalarTag
              tagsOf nm =
                let cs = cellsOf nm
                    fromSel = concatMap (\(cell, tg) => if elem cell cs then [tg] else []) tags
                    fromPrev = concatMap (\(an, tg) => if an == nm then [tg] else []) tc.tagCols in
                fromSel ++ fromPrev
              matchesTargetCol : AttrName -> Lookup (Nat, Nat) -> Lookup IdentityScalarTag -> Bool
              matchesTargetCol nm (Found rc) _ = elem rc (cellsOf nm)
              matchesTargetCol nm Missing (Found tg) = any (eqIdTag tg) (tagsOf nm)
              matchesTargetCol _ Missing Missing = False
              pkMatched = not (isNil pkNames) && all (\k => case findFirst (\(_, pnm, _, _) => pnm == k) projs of
                Found (_, _, mrc, mtg) => matchesTargetCol k mrc mtg
                Missing => False) pkNames
              keptHere : List AttrName
              keptHere = if not pkMatched then []
                         else concatMap (\(_, pnm, mrc, mtg) =>
                                if elem pnm pkNames then []
                                else if matchesTargetCol pnm mrc mtg then [pnm] else []) projs
              newOutCols : List (Nat, AttrName)
              newOutCols = concatMap (\(outP, _, mrc, _) => case mrc of
                             Found rc =>
                               let hit = concatMap (\(colP, an) => if elem rc (eqClass eqs (ri, colP)) then [an] else []) tc.outCols in
                               map (\an => (outP, an)) (nub hit)
                             Missing => []) projs
              allNames = nub (map snd tc.outCols ++ map fst tc.tagCols)
              newTagCols = concatMap (\an => map (\tg => (an, tg)) (tagsOf an)) allNames
           in (keptHere, MkIdentityTargetCarry newOutCols newTagCols)

        remapMarkOut : (fs : List (Attribute (rosterOf (envOf c)))) -> Proj {r = rosterOf (envOf c)} ctx fs -> IdentityTargetCarry -> IdentityTargetCarry
        remapMarkOut fs proj tc =
          let infos = projInfo 0 fs proj
              newOut = concatMap (\(outP, _, mrc, _) => case mrc of
                         Found (1, cPos) =>
                           let hit = concatMap (\(p, an) => if p == cPos then [an] else []) tc.outCols in
                           map (\an => (outP, an)) (nub hit)
                         _ => []) infos in
          MkIdentityTargetCarry newOut tc.tagCols

        mutual
          evalTerm : {0 renv : List (Heading (rosterOf (envOf c)))} -> {0 outH : Heading (rosterOf (envOf c))}
                  -> List (List IdentityTargetCarry) -> Rel {r = rosterOf (envOf c)} renv [] outH -> (List AttrName, List IdentityTargetCarry)
          evalTerm letCarries (Join hd atoms sel proj _ _) =
            let (eqs, tags) = selFacts sel
                projs = projInfo 0 hd.attributes proj
                res = map (liftCarry eqs tags projs) (carryFromAtom letCarries 0 atoms)
             in (nub (concatMap fst res), map snd res)
          evalTerm letCarries (DJoin DSemi left _ SemiOut _) = evalTerm letCarries left
          evalTerm letCarries (DJoin DAnti left _ AntiOut _) = evalTerm letCarries left
          evalTerm letCarries (DJoin DMark left _ (MarkOut hd proj) _) =
            let (_, cs) = evalTerm letCarries left in
            ([], map (remapMarkOut hd.attributes proj) cs)
          evalTerm letCarries (Let bound body _) =
            let (_, bcs) = evalTerm letCarries bound in
            evalTerm (bcs :: letCarries) body
          evalTerm letCarries (OrderLimit inner _ _) = evalTerm letCarries inner
          evalTerm letCarries (FacetUnion a b rest _) =
            let (ka, _) = evalTerm letCarries a
                (kb, _) = evalTerm letCarries b
                kr = evalArms letCarries rest in
            (filter (\nm => elem nm kb && all (elem nm) kr) ka, [])
          evalTerm _ _ = ([], [])

          evalArms : {0 renv : List (Heading (rosterOf (envOf c)))} -> {0 outH : Heading (rosterOf (envOf c))}
                  -> List (List IdentityTargetCarry) -> List (Rel {r = rosterOf (envOf c)} renv [] outH) -> List (List AttrName)
          evalArms _ [] = []
          evalArms letCarries (x :: xs) = fst (evalTerm letCarries x) :: evalArms letCarries xs

    markIdentityKept : {0 ih : Heading (rosterOf (envOf c))} -> List AttrName -> List AttrName -> (fs : List (Attribute (rosterOf (envOf c))))
                    -> Assignment {r = rosterOf (envOf c)} [ih] fs -> Assignment {r = rosterOf (envOf c)} [ih] fs
    markIdentityKept [] _ _ asg = asg
    markIdentityKept kept pkNames fs asg =
      let remaining = countAssigned fs asg in
      if remaining == 0 then asg else rewriteAsg fs asg
      where
        countAssigned : (gs : List (Attribute (rosterOf (envOf c)))) -> Assignment {r = rosterOf (envOf c)} [ih] gs -> Nat
        countAssigned [] AssignNil = 0
        countAssigned (f :: gs) (AssignFrom _ rest) =
          (if elem (attributeName f) pkNames || elem (attributeName f) kept then 0 else 1) + countAssigned gs rest
        countAssigned (_ :: gs) (AssignNow _ rest) = 1 + countAssigned gs rest
        countAssigned (_ :: gs) (AssignFilled rest) = countAssigned gs rest
        countAssigned (_ :: gs) (AssignStamped _ rest) = countAssigned gs rest
        countAssigned (_ :: gs) (AssignChecked _ rest) = countAssigned gs rest
        countAssigned (_ :: gs) (AssignKept rest) = countAssigned gs rest

        rewriteAsg : (gs : List (Attribute (rosterOf (envOf c)))) -> Assignment {r = rosterOf (envOf c)} [ih] gs -> Assignment {r = rosterOf (envOf c)} [ih] gs
        rewriteAsg [] AssignNil = AssignNil
        rewriteAsg (f :: gs) (AssignFrom e rest) =
          if not (elem (attributeName f) pkNames) && elem (attributeName f) kept
            then AssignKept (rewriteAsg gs rest)
            else AssignFrom e (rewriteAsg gs rest)
        rewriteAsg (_ :: gs) (AssignNow prf rest) = AssignNow prf (rewriteAsg gs rest)
        rewriteAsg (_ :: gs) (AssignFilled rest) = AssignFilled (rewriteAsg gs rest)
        rewriteAsg (_ :: gs) (AssignStamped fill rest) = AssignStamped fill (rewriteAsg gs rest)
        rewriteAsg (_ :: gs) (AssignChecked e rest) = AssignChecked e (rewriteAsg gs rest)
        rewriteAsg (_ :: gs) (AssignKept rest) = AssignKept (rewriteAsg gs rest)

    change : Decl (envOf c) KRelation -> Outcome (Change (rosterOf (envOf c)) ls)
    change d =
      let guarded = guardsOf env (branchAt ++ [AtKey "guards"]) in
      andThen (gates d) (\kind =>
        andThen (both (inputFor d) (columnModes c d)) (\(MkRelOut ih irel, modes) =>
          let key = map (Authored . columnName c) (neToList (primaryKey c d))
              given = map attributeName (attributes ih)
              lead = takeWhile (\k => elem k given) key
              -- a declared erasable link deleted inside its group's erase program reaches its rows by the link's
              -- secondary-key columns rather than a primary-key prefix
              linkDelete : Maybe (NonEmpty Nat, List AttrName)
              linkDelete = case (kind, erasing, erasableLinkFor c d) of
                (DeletingChange, Found g, Found lk) =>
                  if (case decEqDecl lk.group g of { Yes _ => True; No _ => False })
                    then let cols = neMap columnPos lk.columns
                             names = map (Authored . columnName c) (neToList lk.columns) in
                         if length given == length names && all (\n => elem n names) given
                           then Just (cols, names)
                           else Nothing
                    else Nothing
                _ => Nothing
              -- a delete whose input names a proper lead of the key, and nothing else, deletes every row under it; an
              -- erase program's every member delete is one (its group's whole key may be a member's whole key: nothing
              -- stored under it is no refusal there)
              under = case kind of
                DeletingChange => andB (not (null lead)) (andB (all (\n => elem n lead) given)
                                    (length lead < length key || isErasing))
                _ => False
              op' = case linkDelete of
                Just (cols, _) => DeleteUnderOp (UnderSecondaryCols cols)
                Nothing => if under then DeleteUnderOp UnderPrimaryLead else changeOpOf c d op
              matchCols = case linkDelete of
                Just (_, names) => names
                Nothing => if under then lead else key
              keptIds : List AttrName
              keptIds = case kind of
                UpdatingChange => identityKeptCols (declName (envOf c) d) key irel
                _ => [] in
            (andThen (both (guarded ih guards) (assignmentAt (spellerOf (rosterNames (envOf c))) tuplesAt (declName (envOf c) d) kind matchCols modes ih (attributes (heading (envOf c) d))))
              (\(gs, asg) => Done (MkChange op' (heading (envOf c) d) (relRef c d) ih irel gs (markIdentityKept keptIds key (attributes (heading (envOf c) d)) asg))))))

-- Changes in statement order: inserts and puts with every relation before the relations that include it, then
-- updates, then deletes with every relation after the relations that include it.
||| Every relation an immediate native FOREIGN KEY the checker admitted makes wait for another (its child for its
||| parent): set-wise and commit-time inclusions are checked at commit, not per-statement, so excluding them keeps
||| mutual commit-time cycles from jamming Kahn's statement order for NOT DEFERRABLE foreign keys. Read off the checked
||| schema, never off the description's constraints.
export
record InclusionOrder where
  constructor MkInclusionOrder
  waitsForOf : List (QualName, QualName)

||| Each (child, parent) of the order: the child's changes wait for the parent's.
export
waitsFor : InclusionOrder -> List (QualName, QualName)
waitsFor = (.waitsForOf)

||| Every inclusion dependency of the catalogue, native or set-wise, each once (by its child).
export
allInclusionsOf : (s : CheckedSchema) -> List (CheckedInclusion s)
allInclusionsOf s = allCheckedInclusions s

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
inclusionOrderOf s = MkInclusionOrder (concatMap pair (allInclusionsOf s))
  where
    pair : CheckedInclusion s -> List (QualName, QualName)
    pair (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => [(declName (envOf s) (nativeChild i), declName (envOf s) (nativeParent i))]
      AtCommit => []
    pair (SetWise _) = []

orderChanges : InclusionOrder -> List (Change r ls) -> List (Change r ls)
orderChanges (MkInclusionOrder incl) cs =
  let inclSet = mapFromList (map (\p => (p, ())) incl)
      writes = filter isWrite cs
      updates = filter isUpdate cs
      deletes = filter isDelete cs in
  topo inclSet (length writes) writes ++ updates ++ reverse (topo inclSet (length deletes) deletes)
  where
    relOf : (Change r ls) -> QualName
    relOf c = relRefName (target c)
    isWrite : (Change r ls) -> Bool
    isWrite c = case op c of
      InsertOp _ => True
      PutOp => True
      _ => False
    isUpdate : (Change r ls) -> Bool
    isUpdate c = case op c of
      UpdateOp => True
      _ => False
    isDelete : (Change r ls) -> Bool
    isDelete c = case op c of
      DeleteOp => True
      DeleteUnderOp _ => True
      _ => False
    -- Whether c must wait for another change of the list: its relation includes another's relation.
    waits : TotalMap (QualName, QualName) () -> List (Change r ls) -> (Change r ls) -> Bool
    waits inclSet rest c = any (\o => relOf o /= relOf c && memberMap (relOf c, relOf o) inclSet) rest
    -- Kahn's order by fuel (the list's length); a cycle (mutual inclusion) keeps the remaining order.
    topo : TotalMap (QualName, QualName) () -> Nat -> List (Change r ls) -> List (Change r ls)
    topo _ Z rest = rest
    topo inclSet (S k) rest = case break (\c => not (waits inclSet rest c)) rest of
      (before, c :: after) => c :: topo inclSet k (before ++ after)
      (_, []) => rest

-- A stratum's changes in statement order (orderChanges, which permutes them: its classes partition the operations, so
-- it answers none only for none, and the description's order stands there).
orderStratum : InclusionOrder -> NonEmpty (Change r ls) -> Stratum r ls
orderStratum o (MkNonEmpty c cs) = case orderChanges o (c :: cs) of
  (x :: xs) => MkStratum x xs
  [] => MkStratum c cs

||| An admitted write's wire facts: its parameters', each read-back's result attributes', and each outcome arm's fields',
||| in the program's order.
public export
record WriteFacts {0 r : Roster} (w : WriteIR r) where
  constructor MkWriteFacts
  params : ParamFacts w.params
  backs : List (List (Attribute r, WireFacts))
  arms : List (List (Attribute r, WireFacts))

||| An arm's name, as its program's writer names arms: an author's own name, never `committed` (refused at the arm's
||| node `at` as `committed` says), or one of den's (a den program naming another is den's fault, an internal error).
armNameIn : (w : Writer) -> JsonPath -> (committed : IdentName -> RefusalKind) -> Name -> Outcome (ArmTag w)
armNameIn ByAuthor at committed n = andThen (attrName n.text) (\u => case decEq (u == committedTag) False of
  Yes ok => Done (ArmAuthored u ok)
  No _ => Refused (neSingleton (refuseAt at (committed u))))
armNameIn ByDen at _ n = andThen (attrName n.text) (\u => case denArmNamed u of
  Found d => Done (ArmInternal d)
  Missing => ice (Missed (LookupMember MArm (SubjectNode at))))

-- A non-empty list split at its last element.
splitLastOf : a -> List a -> (List a, a)
splitLastOf x [] = ([], x)
splitLastOf x (y :: ys) = let (front, l) = splitLastOf y ys in (x :: front, l)

||| An update program's outcome arms checked and built, each at its node `outcome[j]` of the program at `at` (layer
||| `layer`), under its parameters (`preEnv` for pre-state refused/unchanged arms before strata, `afterEnv` for
||| post-state committed arms after all strata):
||| - every refused and unchanged arm must precede every committed arm (else GZ0607 `OutcomeArmOrder`);
||| - every arm name belongs to `wr`, is never `"committed"`, and never repeats an earlier arm or an expected conflict;
||| - every body is flat (no nesting or paging);
||| - committed arm fields never collide with read-backs (`ArmFieldIsReadBack`) or reserved `"tag"`/`"row"` (`ArmFieldReserved`);
||| - if any committed arm is present, the last committed arm yields one row in every state (`yieldsOne`, else `LastArmPartial`).
outcomeArmsOf : (c : CheckedSchema) -> NameTable (envOf c) -> (wr : Writer) -> List (ParamWire (rosterOf (envOf c))) -> Env c -> Env c -> JsonPath
         -> SchemaName -> List Name -> List Name -> List OutcomeArmDesc
         -> Outcome (List (PreStateArm (rosterOf (envOf c)) wr), WriteAnswer (rosterOf (envOf c)) wr, List (List (Attribute (rosterOf (envOf c)), WireFacts)))
outcomeArmsOf c nt wr pws preEnv afterEnv at layer expected backNames [] = Done ([], AnswersCommit, [])
outcomeArmsOf c nt wr pws preEnv afterEnv at layer expected backNames (a0 :: as0) =
  andThen (both (arm (0, a0)) (gatherAll arm (map (\(k, x) => (S k, x)) (indexed as0)))) (\(b, bs) =>
    let built = b :: bs
        armNameOf : Either (Nat, PreStateArm (rosterOf (envOf c)) wr) (Nat, OutcomeArm (rosterOf (envOf c)) wr, List (Attribute (rosterOf (envOf c)), WireFacts)) -> (Nat, IdentName)
        armNameOf (Left (j, pa)) = (j, armTagName pa.preArm)
        armNameOf (Right (j, ca, _)) = (j, armTagName ca.arm)
        -- every pre-state arm must precede every committed arm (GZ0607)
        orderErrors : Maybe IdentName -> List (Either (Nat, PreStateArm (rosterOf (envOf c)) wr) (Nat, OutcomeArm (rosterOf (envOf c)) wr, List (Attribute (rosterOf (envOf c)), WireFacts))) -> List Refusal
        orderErrors _ [] = []
        orderErrors Nothing (Left _ :: rest) = orderErrors Nothing rest
        orderErrors Nothing (Right (_, ca, _) :: rest) = orderErrors (Just (armTagName ca.arm)) rest
        orderErrors (Just comm) (Left (j, pa) :: rest) = refuseAt (armAt j) (OutcomeArmOrder (armTagName pa.preArm) comm) :: orderErrors (Just comm) rest
        orderErrors (Just comm) (Right _ :: rest) = orderErrors (Just comm) rest
        badOrder : List Refusal
        badOrder = orderErrors Nothing built
        -- an arm named as an expected conflict or an earlier arm is refused at the later arm
        twice : List Refusal
        twice = concatMap (\(k, entry) =>
                  let (j, n) = armNameOf entry in
                  if any (== identNameText n) (map (.text) expected ++ map (\y => identNameText (snd (armNameOf y))) (take k built))
                    then [refuseAt (armAt j) (OutcomeArmRefused n OutcomeArmTwice)] else []) (indexed built)
        preBuilt = mapMaybe (\x => case x of { Left (_, pa) => Just pa; Right _ => Nothing }) built
        commBuilt = mapMaybe (\x => case x of { Right y => Just y; Left _ => Nothing }) built
        -- a committed arm field named as a read-back or reserved ("tag" / "row") is refused at its arm
        fieldErrors : List Refusal
        fieldErrors = concatMap (\(j, x, _) => concatMap (\f => case f.attributeName of
                   Authored u =>
                     (if any (== identNameText u) (map (.text) backNames)
                        then [refuseAt (armAt j) (OutcomeArmRefused (armTagName x.arm) (ArmFieldIsReadBack u))] else [])
                     ++ (if identNameText u == "tag" || identNameText u == "row"
                           then [refuseAt (armAt j) (OutcomeArmRefused (armTagName x.arm) (ArmFieldReserved u))] else [])
                   _ => []) (attributes x.armHead)) commBuilt in
    closeWith (refusing (badOrder ++ twice ++ fieldErrors)) (case commBuilt of
      [] => Done (preBuilt, AnswersCommit, [])
      (c0 :: cs) =>
        let (front, (lj, l, _)) = splitLastOf c0 cs in
        case yieldsOne l.armRel of
          YieldsOneRow p => Done (preBuilt, AnswersArms (map (\(_, x, _) => x) front) l p, map (\(_, _, w) => w) commBuilt)
          MayYieldNone => Refused (neSingleton (refuseAt (armAt lj) (OutcomeArmRefused (armTagName l.arm) LastArmPartial)))))
  where
    armAt : Nat -> JsonPath
    armAt j = at ++ [AtKey "outcome", AtIndex j]

    arm : (Nat, OutcomeArmDesc)
       -> Outcome (Either (Nat, PreStateArm (rosterOf (envOf c)) wr)
                          (Nat, OutcomeArm (rosterOf (envOf c)) wr, List (Attribute (rosterOf (envOf c)), WireFacts)))
    arm (j, MkOutcomeArm n body ArmCommitted) =
      let benv = under afterEnv [AtKey "outcome", AtIndex j, AtKey "body"] in
      andThen (armNameIn wr (armAt j) (\u => OutcomeArmRefused u ArmNamedCommitted) n) (\an =>
      andThen (buildRelExpr benv [] [] (Inferred (OfLocal layer (n.text))) body) (\sh =>
      andThen (resultWires c nt pws body) (\ws =>
        case (shPage sh, shChildren sh) of
          (Unpaged, []) =>
            Done (Right (j, MkOutcomeArm an (shHeading sh) (shRel sh),
                  map (\x => (x, case authoredAssoc x.attributeName ws of { Found f => f; Missing => NoWireFacts })) (attributes (shHeading sh))))
          _ => Refused (neSingleton (refuseAt (armAt j) (OutcomeArmRefused (armTagName an) ArmNotFlat))))))
    arm (j, MkOutcomeArm n body (ArmRefused pol st)) =
      let benv = under preEnv [AtKey "outcome", AtIndex j, AtKey "body"] in
      andThen (armNameIn wr (armAt j) (\u => OutcomeArmRefused u ArmNamedCommitted) n) (\an =>
      andThen (buildRelExpr benv [] [] (Inferred (OfLocal layer (n.text))) body) (\sh =>
        case (shPage sh, shChildren sh) of
          (Unpaged, []) => Done (Left (j, MkPreStateArm an (PreStateRefused pol st) (shHeading sh) (shRel sh)))
          _ => Refused (neSingleton (refuseAt (armAt j) (OutcomeArmRefused (armTagName an) ArmNotFlat)))))
    arm (j, MkOutcomeArm n body (ArmUnchanged pol)) =
      let benv = under preEnv [AtKey "outcome", AtIndex j, AtKey "body"] in
      andThen (armNameIn wr (armAt j) (\u => OutcomeArmRefused u ArmNamedCommitted) n) (\an =>
      andThen (buildRelExpr benv [] [] (Inferred (OfLocal layer (n.text))) body) (\sh =>
        case (shPage sh, shChildren sh) of
          (Unpaged, []) => Done (Left (j, MkPreStateArm an (PreStateUnchanged pol) (shHeading sh) (shRel sh)))
          _ => Refused (neSingleton (refuseAt (armAt j) (OutcomeArmRefused (armTagName an) ArmNotFlat)))))

||| A stratum's lets built: the environment that reads each by its name, their headings (the latest first), their typed
||| chain, each body over the lets before it, and the lets before them in theirs.
record BuiltLets (s : CheckedSchema) (before : List (Heading (rosterOf (envOf s)))) where
  constructor MkBuiltLets
  letsEnv : Env s
  heads : List (Heading (rosterOf (envOf s)))
  chain : Lets (rosterOf (envOf s)) heads
  grown : Thin before heads

-- Stratum k's lets, each at its node `lets[j]` under `lat`, in order: its body a flat relation expression of the
-- program's terms over the lets before it (built at its `body`), bound by its name for every let and change after it.
letsOf : {s : CheckedSchema} -> Env s -> (k : Nat) -> (lat : JsonPath) -> (ls : List (Heading (rosterOf (envOf s))))
      -> Lets (rosterOf (envOf s)) ls -> List (Nat, LetDesc) -> Outcome (BuiltLets s ls)
letsOf env _ _ ls acc [] = Done (MkBuiltLets env ls acc ThinId)
letsOf env k lat ls acc ((j, MkLetDesc n body) :: rest) =
  let here = { term.at := lat ++ [AtIndex j] } env in
  andThen (andThen (buildRelExpr (under here [AtKey "body"]) ls [] (Inferred (OfLocal (envLayer env) (n.text))) body) flatRel)
    (\(MkRelOut h rel) =>
      mapOutcome (\(MkBuiltLets e hs ch t) => MkBuiltLets e hs ch (thinTrans (Drop ThinId) t))
        (letsOf ({ envLets $= ((AuthoredLet n, 0, h) ::) } (shiftLet env)) k lat (h :: ls) (LetThen acc k here.term.at h rel) rest))

||| An update program's strata built, each its lets then its changes, every change under the program's every let (the
||| lets of the strata after its own it never reads): the environment reading every let by its name, the lets'
||| headings (the latest first), their chain, each stratum's changes with their relations, and the lets before them in
||| theirs.
record BuiltStrata (s : CheckedSchema) (before : List (Heading (rosterOf (envOf s)))) where
  constructor MkBuiltStrata
  strataEnv : Env s
  allLets : List (Heading (rosterOf (envOf s)))
  allChain : Lets (rosterOf (envOf s)) allLets
  built : List (NonEmpty (Decl (envOf s) KRelation, Change (rosterOf (envOf s)) allLets))
  grownTo : Thin before allLets

||| An update program of s, checked and built in one walk: its mode, its parameters (relation parameters, each read by a
||| change), then every stratum in order, each stratum's every change at its node (two changes of one relation in one
||| stratum refused at the first; a later stratum may change a relation an earlier one changed), every read-back at its
||| node (a read of the state after the last stratum, built as a query's body is), and every gate at its node; its
||| parameters' wire facts recorded beside it. Each stratum is one stratum of the IR, its changes in statement order:
||| its changes read the state the strata before it left, never one another's writes.
||| Every outcome arm is checked at its node (outcomeArmsOf), its fields' wire facts recorded beside the read-backs'; `wr`,
||| who wrote the program, names its arms.
writeProgram : (c : CheckedSchema) -> NameTable (envOf c) -> ProgramQueries -> InclusionOrder -> Writer -> DeclPath -> JsonPath -> UpdateProgramDesc
            -> Outcome (w : (WriteIR (rosterOf (envOf c))) ** WriteFacts w)
writeProgram c nt qs order wr p at (MkUpdateProgram name mode params strata reads expecteds gates arms) =
  let layer = layerOf p
      byStratum = indexed (neToList strata)
      changes = concatMap (\st => neToList st.changes) (neToList strata)
      -- a load stages its relation parameters' rows (Lower.LoadStage): one with none has nothing to stage
      modeGate = gate (at ++ [AtKey "mode"]) (case mode of { ModeCall => True; ModeLoad => any (\x => case x.type of { ParamRelation _ => True; _ => False }) params }) LoadWrite
      irMode = case mode of { ModeCall => CallMode; ModeLoad => LoadMode }
      lets = concatMap (\st => st.lets) (neToList strata)
      unread = concatMap (\(j, x) => case x.type of
                 ParamRelation _ => if any (\d => elem x.name (paramsRead d)) changes || any (\l => elem x.name (relationParamsRead l.body)) lets then []
                                    else [notYetAt (at ++ [AtKey "params", AtIndex j]) ParameterUnread]
                 _ => []) (indexed params)
      ps = programParams c nt layer at params in
  closeWith (modeGate <+> gathered ps <+> refusing unread) (andThen ps (\params' =>
    let env = paramsEnv c nt qs layer at params'
        -- a read after every stratum (a read-back, an outcome arm) reads the added tuples of every insert of the program
        afterAll = { envAdded := insertsOf (neToList strata) } env in
    andThen (strataOf env [] NoLets byStratum) (\(MkBuiltStrata lenv fin chain built _) =>
    -- a read-back reads the program's lets too, each by name at its place in their environment (an outcome arm reads none)
    let backsEnv = { envAdded := insertsOf (neToList strata) } lenv in
    andThen (both (both (gatherAll (\(j, r) => readBack (paramWires params'.specs params'.facts) (under backsEnv [AtKey "reads", AtIndex j]) fin r)
                                   (indexed reads))
                        (outcomeArmsOf c nt wr (paramWires params'.specs params'.facts) env afterAll at (layerOf p) (map (.arm) expecteds) (map (.name) reads) arms))
                  (gatesOf c nt env at gates)) (\((backs, (preArms, ans, armWires)), gs) =>
      let strata' = map (\(MkNonEmpty x xs) => orderStratum order (MkNonEmpty (snd x) (map snd xs))) built
          ordered = concatMap stratumChanges strata' in
      andThen (eraseGuardsFor env) (\egs =>
      let w0 = MkWriteIR p at irMode params'.specs fin chain strata' (map fst backs) gs egs wr [] preArms ans in
      andThen (both (inheritedGatesOf c nt env (namedRelations qs (S qs.remaining) (concatMap (\l => exprSources l.body) lets ++ concatMap changeSources changes ++ concatMap (\r => exprSources r.body) reads ++ concatMap (\a => exprSources a.body) arms)) (WriteLogical w0)) (expectedOf ordered)) (\(igs, es) =>
      closeWith (refusing (concatMap (\(k, b) => twice k (indexed (neToList b))) (indexed built)))
        (Done (MkWriteIR p at irMode params'.specs fin chain strata' (map fst backs) (gs ++ igs) egs wr es preArms ans
                 ** MkWriteFacts params'.facts (map snd backs) armWires))))))))
  where
    strataAt : Nat -> JsonPath
    strataAt k = at ++ [AtKey "strata", AtIndex k]

    changesAt : Nat -> JsonPath
    changesAt k = strataAt k ++ [AtKey "changes"]

    -- the stored relations a change of `sts` inserts into (an insert or a put): what a rule following those strata may
    -- read the added tuples of (a read-back follows every stratum; a stratum's changes, the strata before it)
    insertsOf : List StratumDesc -> List (Decl (envOf c) KRelation)
    insertsOf sts = concatMap inserted (concatMap (\st => neToList st.changes) sts)
      where
        -- a relation an insert or a put of the change writes; a den request target is expanded to its relation before
        -- this check (buildChange holds none), so it adds no relation here
        inserted : ChangeDesc -> List (Decl (envOf c) KRelation)
        inserted (MkChange ChangeInsert (TargetRelation n) _) = case lookupName nt KRelation n of { Found r => [r]; Missing => [] }
        inserted (MkChange ChangePut (TargetRelation n) _) = case lookupName nt KRelation n of { Found r => [r]; Missing => [] }
        inserted _ = []

    -- Whether a change can meet a constraint raised by inserting, putting or updating rows of a relation.
    writesRows : Logical.Write.ChangeOp -> Bool
    writesRows DeleteOp = False
    writesRows (DeleteUnderOp _) = False
    writesRows _ = True

    -- Every base relation `r` reads, directly (itself if base) or transitively through derived relations.
    basesOf : Nat -> Decl (envOf c) KRelation -> List QualName
    basesOf Z r = [declName (envOf c) r]
    basesOf (S f) r = case definition c r of
      DerivedBody _ =>
        nubOrd (concatMap (\br => case br of { ReadsRelationOf r' => basesOf f r'; _ => [] }) (derivedReadsOf c r))
      _ => [declName (envOf c) r]

    relFuel : Nat
    relFuel = S (declarationCount (envOf c) KRelation)

    -- Every base relation whose changes can affect a denial constraint's violation query.
    denialBases : RelationExprDesc -> List QualName
    denialBases body =
      let rels : List (Decl (envOf c) KRelation)
          rels = concatMap (\n => case lookupName nt KRelation n of { Found r => [r]; Missing => [] })
                   (namedRelations qs (S qs.remaining) (exprSources body)) in
      nubOrd (concatMap (basesOf relFuel) rels)

    -- Every base relation whose changes advance an accumulator on `owner`.
    accumulatorMembers : Decl (envOf c) KRelation -> List QualName
    accumulatorMembers owner =
      let oq = declName (envOf c) owner in
      nubOrd (concatMap (\k => case constraintRole c k of
        SequenceOf sq => if declName (envOf c) sq.owner == oq then [declName (envOf c) sq.member] else []
        FoldOf fd => if declName (envOf c) fd.owner == oq then [declName (envOf c) fd.member] else []
        HierarchyOf hy => if declName (envOf c) hy.relation == oq then [declName (envOf c) hy.relation] else []
        _ => []) (declarations (envOf c) KConstraint))

    -- The changes, by their place in the program's order, that can meet constraint `d`, or why it never raises.
    sitesOf : {0 ls : List (Heading (rosterOf (envOf c)))} -> List (Change (rosterOf (envOf c)) ls) -> Decl (envOf c) KConstraint -> Either ExpectedFault (List Nat)
    sitesOf cs d =
      let at' = \rel, ok => map fst (filter (\(_, x) => relRefName x.target == declName (envOf c) rel && ok x.op) (indexed cs))
          atAny = \rels => map fst (filter (\(_, x) => elem (relRefName x.target) rels) (indexed cs))
          inclusionSites = \child, parent =>
            let cq = declName (envOf c) child
                pq = declName (envOf c) parent in
            map fst (filter (\(_, x) =>
              let q = relRefName x.target in
              case x.op of
                InsertOp _ => q == cq
                PutOp => q == cq || q == pq
                UpdateOp => q == cq || q == pq
                DeleteOp => q == pq
                DeleteUnderOp _ => q == pq) (indexed cs)) in
      case constraintRole c d of
        KeyOf r _ => Right (at' r writesRows)
        PartialKeyOf r _ _ => Right (at' r writesRows)
        OverlapKeyOf r _ => Right (at' r writesRows)
        ProbedKeyOf r _ => Right (atAny (basesOf relFuel r))
        InclusionOf _ (NativeInclusion i) => Right (inclusionSites (nativeChild i) (nativeParent i))
        InclusionOf _ (SetWise {child} {parent} _) => Right (atAny (nubOrd (basesOf relFuel child ++ basesOf relFuel parent)))
        ImportReferenceOf child _ _ => Right (at' child writesRows)
        PeriodReferenceOf child parent _ _ => Right (inclusionSites child parent)
        TupleOf r _ => Right (at' r writesRows)
        AccumulatedTupleOf r _ => Right (nubOrd (at' r writesRows ++ atAny (accumulatorMembers r)))
        ProbedTupleOf r _ => Right (atAny (basesOf relFuel r))
        DenialOf _ _ body => Right (atAny (denialBases body))
        SequenceOf q => Right (inclusionSites q.member q.owner)
        HierarchyOf q => Right (at' q.relation (const True))
        DenseSequenceOf _ _ => Left NoConflict
        FirstWriterOf _ => Left NoConflict
        ProvedTupleOf _ => Left NoConflict
        ProvedDenialOf => Left NoConflict
        FoldOf _ => Left NoConflict
        ErasableLinkOf _ _ _ => Left NoConflict
        EraseGuardOf g _ _ _ _ _ => case findFirst (\lg => case eraserOf c lg of
                                                             Found _ => "erase" ++ (declName (envOf c) lg).name.userNameText == name.text
                                                             Missing => False) (declarations (envOf c) KLockGroup) of
          Found eg => if (case decEqDecl g eg of { Yes _ => True; No _ => False }) then Right (map fst (indexed cs)) else Right []
          Missing => Right []
        ActionBudgetOf _ _ => Left NoConflict
        NoForeignRootOf _ => Left NoConflict

    -- The program's expected constraints, each at its node `expected[j]`: its constraint resolved, the changes that
    -- can meet it (at least one), its arm and HTTP status; a constraint named twice, one proved never to raise, and an
    -- arm answering two constraints one change can meet alike, refused there. A constraint no entry names is no arm:
    -- it stays the refusal of its own constraint.
    expectedOf : {0 ls : List (Heading (rosterOf (envOf c)))} -> List (Change (rosterOf (envOf c)) ls) -> Outcome (List (ExpectedConflict (rosterOf (envOf c)) wr))
    expectedOf cs = andThen (gatherAll one (indexed expecteds)) (\es =>
        closeWith (refusing (concatMap (clash es) (indexed es))) (Done (map (\(_, _, e) => e) es)))
      where
        refuseExpected : Nat -> QualName -> ExpectedFault -> Refusal
        refuseExpected j q f = refuseAt (at ++ [AtKey "expected", AtIndex j]) (ExpectedConflictRefused q f)
        one : (Nat, ExpectedDesc) -> Outcome (Name, QualName, ExpectedConflict (rosterOf (envOf c)) wr)
        one (j, MkExpected cn arm status) =
          let ea = at ++ [AtKey "expected", AtIndex j] in
          case lookupName nt KConstraint cn of
            Missing => Refused (MkNonEmpty (refuseAt (ea ++ [AtKey "constraint"]) (UnknownDeclaration DeclConstraint cn.text NoNearest)) [])
            Found d => let q = declName (envOf c) d in case sitesOf cs d of
              Left f => Refused (MkNonEmpty (refuseExpected j q f) [])
              Right [] => Refused (MkNonEmpty (refuseExpected j q NoChangeMeets) [])
              Right (x :: xs) => mapOutcome (\u => (arm, q, MkExpectedConflict u d.declSlot status (MkNonEmpty x xs))) (armNameIn wr ea (\_ => ExpectedConflictRefused q ExpectedArmCommitted) arm)
        -- a constraint named again, or an arm whose constraints one change meets alike, refused at the later entry
        clash : List (Name, QualName, ExpectedConflict (rosterOf (envOf c)) wr) -> (Nat, (Name, QualName, ExpectedConflict (rosterOf (envOf c)) wr))
             -> List Refusal
        clash es (j, (arm, q, e)) = concatMap (\(_, oq, o) =>
            if o.constraint.slotIx == e.constraint.slotIx then [refuseExpected j q ExpectedTwice]
            else if o.arm == e.arm then case filter (\x => elem x (neToList o.sites)) (neToList e.sites) of
              (x :: _) => [refuseExpected j q (ArmOverlaps arm oq x)]
              [] => []
            else []) (take j es)

    -- A read-back: a read of the state after every change, built as a query's body is (any relation expression, its
    -- root ordered as it leaves the database) under the program's parameters and its lets (`ls`, each read by name, its
    -- value the one its stratum's start fixed: the write function's read-back reads the let's split read's locals). It
    -- answers its rows whole: a page has no cursor to resume in a write's one transaction, so a paged read-back is
    -- refused at its body. Its result's wire
    -- facts are recorded beside it, as a query's are.
    readBack : List (ParamWire (rosterOf (envOf c))) -> Env c -> (ls : List (Heading (rosterOf (envOf c)))) -> ReadBackDesc -> Outcome (ReadBack (rosterOf (envOf c)) ls, List (Attribute (rosterOf (envOf c)), WireFacts))
    readBack pws env ls (Desc.Ast.MkReadBack n body) =
      let benv = under env [AtKey "body"] in
      andThen (buildRelExpr benv ls [] (Inferred (OfLocal (layerOf p) (n.text))) body `andThen` orderedShape) (\sh =>
      andThen (resultWires c nt pws body) (\ws =>
        case (shPage sh, toPlan sh) of
          (Unpaged, MkSomePlan ty plan) =>
            mapOutcome (\u => (Logical.Write.MkReadBack u ty plan,
                                map (\a => (a, case authoredAssoc a.attributeName ws of { Found f => f; Missing => NoWireFacts }))
                                    (attributes (rootHeading ty))))
              (attrName (n.text))
          (Paged _, _) => notYet benv PagedReadBack))

    -- the erasable group whose erase program this is (Check.Erase names it erase<group>; an author's program of that
    -- name collides with it and is refused by name), or none
    erasing : Lookup (Decl (envOf c) KLockGroup)
    erasing = findFirst (\g => case eraserOf c g of
                                  Found _ => "erase" ++ (declName (envOf c) g).name.userNameText == name.text
                                  Missing => False) (declarations (envOf c) KLockGroup)

    -- Pre-delete erase guards for an erasable group's generated erase program (none for any other write): each guard
    -- checks its blocker relation (base, stored derived, computed/elided derived, or constant) equated with the erase
    -- program's parameters and narrowed by any declared row-local predicate, projecting the blocked group key.
    eraseGuardsFor : Env c -> Outcome (List (EraseGuard (rosterOf (envOf c))))
    eraseGuardsFor env = case erasing of
      Missing => Done []
      Found g => gatherAll buildGuard (eraseGuardsOf c g)
      where
        blockerAtom : (r : Decl (envOf c) KRelation) -> Outcome (Atom {r = rosterOf (envOf c)} [] [] (heading (envOf c) r))
        blockerAtom r = case definition c r of
          BaseInsertOnly _ => Done (AtomRel (relRef c r))
          BaseMutable _ _ => Done (AtomRel (relRef c r))
          ImportedFrom _ => Done (AtomRel (relRef c r))
          DerivedBody dr => case (storageOf qs.storage (declName (envOf c) r), dr.body) of
            (Found (Stored _), _) => Done (AtomRel (relRef c r))
            (_, RelValues _ _ tuples) =>
              mapOutcome (AtomValues (heading (envOf c) r))
                (outcomeList (\t => litRowOf (attributes (heading (envOf c) r)) (vectList t)) tuples)
            _ => Done (AtomDerived (MkDerivedRef (declName (envOf c) r) (heading (envOf c) r) (keyPositions c r)))

        buildPairs : (bh : Heading (rosterOf (envOf c))) -> DeclPath
                  -> List Nat -> (fs : List (Attribute (rosterOf (envOf c))))
                  -> Outcome (List (Expr {r = rosterOf (envOf c)} [bh] TyBool), Proj {r = rosterOf (envOf c)} [bh] fs)
        buildPairs _ _ [] [] = Done ([], ProjNil)
        buildPairs bh cp (pos :: cols) (f :: fs) =
          case lookupColAt bh pos of
            ColMissing => ice (PastItsEnd MColumn (SubjectDecl cp))
            ColFound cty cix => case decEq cty (attributeTy f) of
              No _ => ice (Mistyping (TwoHeadings (SubjectDecl cp)))
              Yes eq =>
                let colE : Expr {r = rosterOf (envOf c)} [bh] cty
                    colE = ECol (MkRowIx 0 Refl) cix
                    paramE : Expr {r = rosterOf (envOf c)} [bh] cty
                    paramE = EParam (attrNameText (attributeName f)) cty
                    projE : Expr {r = rosterOf (envOf c)} [bh] (attributeTy f)
                    projE = replace {p = \t => Expr {r = rosterOf (envOf c)} [bh] t} eq colE in
                case applyFn (FnCompare CmpEq cty) [MkAnyExpr cty colE, MkAnyExpr cty paramE] of
                  Missing => ice (Mistyping (TwoHeadings (SubjectDecl cp)))
                  Found eqAny => case asTyped TyBool eqAny of
                    NotTyped _ => ice (Mistyping (TwoHeadings (SubjectDecl cp)))
                    IsTyped eqB =>
                      mapOutcome (\(eqs, pr) => (eqB :: eqs, ProjCons projE pr)) (buildPairs bh cp cols fs)
        buildPairs _ cp _ _ = ice (LengthsDiffer PairArguments (SubjectDecl cp))

        buildGuard : CheckedEraseGuard c -> Outcome (EraseGuard (rosterOf (envOf c)))
        buildGuard eg =
          let cp = declPath (envOf c) eg.constraint
              whereList = case eg.wherePred of
                Nothing => []
                Just tc => [tupleCheckPred tc] in
          andThen (blockerAtom eg.blocker) (\atom =>
          andThen (buildPairs (heading (envOf c) eg.blocker) cp (map columnPos (neToList eg.columns)) (attributes eg.keyHeading)) (\(eqs, proj) =>
            let viol = mkJoin eg.keyHeading (AtomsSnoc AtomsNil atom) (eqs ++ whereList) proj BagHead in
            Done (MkEraseGuard (declName (envOf c) eg.constraint) (declName (envOf c) eg.group)
                    (declName (envOf c) eg.blocker) (neMap columnPos eg.columns) eg.keyHeading viol)))

    -- two changes of one relation in stratum k: refused at the first
    twice : Nat -> List (Nat, (Decl (envOf c) KRelation, (Change r ls))) -> List Refusal
    twice _ [] = []
    twice k ((j, (r, _)) :: rest) =
      (if any (\(_, (o, _)) => case decEqDecl o r of { Yes _ => True; No _ => False }) rest
          then [refuseAt (changesAt k ++ [AtIndex j]) (TwoMembersOneKey (declName (envOf c) r))] else [])
      ++ twice k rest

    -- A stratum's every change at its node `strata[k].changes[j]`, in the description's order, over the lets `ls`; its
    -- changes read the added tuples of the strata before it, never their own stratum's.
    stratumOf : Env c -> (ls : List (Heading (rosterOf (envOf c)))) -> (Nat, StratumDesc) -> Outcome (NonEmpty (Decl (envOf c) KRelation, Change (rosterOf (envOf c)) ls))
    stratumOf env ls (k, st) =
      let senv = { envAdded := insertsOf (take k (neToList strata)) } env in
      case st.changes of
        MkNonEmpty d ds =>
          mapOutcome (\(x, xs) => MkNonEmpty x xs)
            (both (buildChange c nt senv ls erasing (changesAt k ++ [AtIndex 0]) d)
                  (gatherAll (\(j, e) => buildChange c nt senv ls erasing (changesAt k ++ [AtIndex (S j)]) e) (indexed ds)))

    -- Stratum k and every later one, in order: its lets (at strata[k].lets, each over the lets before it), then its
    -- changes over them; every change then read under every let of the program.
    strataOf : Env c -> (ls : List (Heading (rosterOf (envOf c)))) -> Lets (rosterOf (envOf c)) ls -> List (Nat, StratumDesc)
            -> Outcome (BuiltStrata c ls)
    strataOf env ls acc [] = Done (MkBuiltStrata env ls acc [] ThinId)
    strataOf env ls acc ((k, st) :: rest) =
      andThen (letsOf env k (strataAt k ++ [AtKey "lets"]) ls acc (indexed st.lets)) (\(MkBuiltLets env' ls' acc' grew) =>
      andThen (stratumOf env' ls' (k, st)) (\here =>
      mapOutcome (\(MkBuiltStrata e fin ch more t) =>
                    MkBuiltStrata e fin ch (neMap (\(d, ch1) => (d, weakenChange t ch1)) here :: more) (thinTrans grew t))
        (strataOf env' ls' acc' rest)))

------------------------------------------------------------------------------------------------------------------------
-- Admission
------------------------------------------------------------------------------------------------------------------------

||| An admitted query of s: its declaration and its read program with its wire facts, built by the one walk. Minted only
||| by admitPrograms.
export
record AdmittedQuery (s : CheckedSchema) where
  constructor MkAdmittedQuery
  decl : Decl (envOf s) KQuery
  built : BuiltRead (rosterOf (envOf s))
  ||| The claims declarations its gates read (Check.Claims.programClaimsRead), each once: what each binding's
  ||| ClaimsCovered proves its principal holds.
  claimsRead : List (Decl (envOf s) KClaims)
  ||| The relations authored directly (or via bound queries) in this query before derived-relation unfolding.
  authoredReads : List (Decl (envOf s) KRelation)

||| An admitted update program of s: its declaration and its write program with its parameters' wire facts, built by
||| the one walk. Minted only by admitPrograms.
export
record AdmittedWrite (s : CheckedSchema) where
  constructor MkAdmittedWrite
  decl : Decl (envOf s) KUpdate
  program : WriteIR (rosterOf (envOf s))
  ||| Its parameters', read-backs' and outcome arms' wire facts.
  facts : WriteFacts program
  ||| The claims declarations its gates read (Check.Claims.programClaimsRead), each once: what each binding's
  ||| ClaimsCovered proves its principal holds.
  claimsRead : List (Decl (envOf s) KClaims)
  ||| The relations authored in this write's lets, changes, read-backs and outcome arms before derived unfolding.
  authoredBodyReads : List (Decl (envOf s) KRelation)
  ||| The relations authored in this write's guards (`u.guard`, `t.guard`, branch `.where` guards) before derived unfolding.
  authoredGuardReads : List (Decl (envOf s) KRelation)

export
queryDecl : AdmittedQuery s -> Decl (envOf s) KQuery
queryDecl = (.decl)

||| An admitted snapshot of s: its declaration and each body by its name, a read program with its wire facts, built by
||| the one walk as a query's body is (each body's read is the snapshot's path at the body's node). Minted only by
||| admitPrograms.
export
record AdmittedSnapshot (s : CheckedSchema) where
  constructor MkAdmittedSnapshot
  decl : Decl (envOf s) KSnapshot
  bodies : NonEmpty (IdentName, BuiltRead (rosterOf (envOf s)))
  claimsRead : List (Decl (envOf s) KClaims)
  ||| The relations authored directly (or via bound queries) across this snapshot's bodies before derived unfolding.
  authoredReads : List (Decl (envOf s) KRelation)

export
snapshotDecl : AdmittedSnapshot s -> Decl (envOf s) KSnapshot
snapshotDecl = (.decl)

||| The claims declarations a snapshot's bodies read, each once: what each binding's ClaimsCovered proves its principal holds.
export
snapshotClaims : AdmittedSnapshot s -> List (Decl (envOf s) KClaims)
snapshotClaims = (.claimsRead)

||| An admitted snapshot's parameters, shared by every body.
export
snapshotParams : AdmittedSnapshot s -> List (ParamSpec (rosterOf (envOf s)))
snapshotParams a = let MkNonEmpty (_, b) _ = a.bodies in b.program.readParams

||| An admitted snapshot's bodies, each by its name with its read program, its parameters' and its result's wires, in
||| the snapshot's order.
export
snapshotBodies : AdmittedSnapshot s -> NonEmpty (IdentName, ReadIR (rosterOf (envOf s)), List (ParamWire (rosterOf (envOf s))), List (Attribute (rosterOf (envOf s)), WireFacts))
snapshotBodies a = neMap (\(n, b) => (n, b.program, paramWires b.program.readParams b.params,
                                      factsList (attributes (rootHeading b.program.readTy)) b.result)) a.bodies

export
writeDecl : AdmittedWrite s -> Decl (envOf s) KUpdate
writeDecl = (.decl)

||| An admitted query's read program.
export
queryRead : AdmittedQuery s -> (ReadIR (rosterOf (envOf s)))
queryRead q = q.built.program

||| An admitted query's parameters as their wires read them, in its IR's order.
export
queryParamWires : AdmittedQuery s -> List (ParamWire (rosterOf (envOf s)))
queryParamWires q = paramWires q.built.program.readParams q.built.params

||| An admitted query's result attributes with their wire facts, in its result heading's order.
export
queryResultWires : AdmittedQuery s -> List ((Attribute (rosterOf (envOf s))), WireFacts)
queryResultWires q = factsList (attributes (rootHeading q.built.program.readTy)) q.built.result

||| An admitted update program's write program.
export
writeOf : AdmittedWrite s -> (WriteIR (rosterOf (envOf s)))
writeOf = (.program)

||| An admitted update program's read-backs' result attributes with their wire facts, in the program's order.
export
writeReadBackWires : AdmittedWrite s -> List (List ((Attribute (rosterOf (envOf s))), WireFacts))
writeReadBackWires w = w.facts.backs

||| An admitted update program's outcome arms' fields with their wire facts, in the program's order.
export
writeArmWires : AdmittedWrite s -> List (List ((Attribute (rosterOf (envOf s))), WireFacts))
writeArmWires w = w.facts.arms

||| An admitted update program's parameters as their wires read them, in its IR's order.
export
writeParamWires : AdmittedWrite s -> List (ParamWire (rosterOf (envOf s)))
writeParamWires w = paramWires w.program.params w.facts.params

||| The claims declarations a program reads, the set a binding's ClaimsCovered holds over: those its gates read (a
||| read's body and a write's changes type no claim leaf: refused at its node).
export
queryClaims : AdmittedQuery s -> List (Decl (envOf s) KClaims)
queryClaims = (.claimsRead)

export
writeClaims : AdmittedWrite s -> List (Decl (envOf s) KClaims)
writeClaims = (.claimsRead)

export
queryAuthoredReads : AdmittedQuery s -> List (Decl (envOf s) KRelation)
queryAuthoredReads = (.authoredReads)

export
snapshotAuthoredReads : AdmittedSnapshot s -> List (Decl (envOf s) KRelation)
snapshotAuthoredReads = (.authoredReads)

export
writeAuthoredBodyReads : AdmittedWrite s -> List (Decl (envOf s) KRelation)
writeAuthoredBodyReads = (.authoredBodyReads)

export
writeAuthoredGuardReads : AdmittedWrite s -> List (Decl (envOf s) KRelation)
writeAuthoredGuardReads = (.authoredGuardReads)

||| Every query and update program of s, admitted.
export
record AdmittedPrograms (s : CheckedSchema) where
  constructor MkAdmittedPrograms
  queries : List (AdmittedQuery s)
  writes : List (AdmittedWrite s)
  snapshots : List (AdmittedSnapshot s)
  ||| Every query some program reads, by its path (queriesRead).
  readByPrograms : List DeclPath
  ||| Every declared query's authored relation reads (including helper queries inlined into callers).
  allQueryReads : List (Decl (envOf s) KQuery, List (Decl (envOf s) KRelation))

export
allQueryAuthoredReads : AdmittedPrograms s -> Decl (envOf s) KQuery -> List (Decl (envOf s) KRelation)
allQueryAuthoredReads ap d = case findFirst (\(q, _) => case decEqDecl q d of { Yes _ => True; No _ => False }) ap.allQueryReads of
  Found (_, rs) => rs
  Missing => []

export
admittedQueries : AdmittedPrograms s -> List (AdmittedQuery s)
admittedQueries = (.queries)

export
admittedSnapshots : AdmittedPrograms s -> List (AdmittedSnapshot s)
admittedSnapshots = (.snapshots)

||| Every query some program reads (a query, a snapshot's body, a derived relation's definition or an update program: its
||| rules, tests, lets, changes, guards, read-backs and outcome arms, and the rows it binds a bound query's relation
||| parameters to, at any depth), by its declaration's path: its rules are built into the reader's IR (buildRule), so one
||| no principal serves is a definition, not a program. Read off each program's node once, at admission (admitPrograms).
export
queriesRead : AdmittedPrograms s -> List DeclPath
queriesRead = (.readByPrograms)

-- The named queries a description reads, wherever it reads one: a rule's match atoms and the sources of its tests (a
-- semijoin or an antijoin, under any connective), and, inside each query it binds, the rows it binds that query's
-- relation parameters to (each a relation expression of its own, read alike), at any depth of a relation expression.
mutual
  exprQueries : RelationExprDesc -> List Name
  exprQueries (RelRules (MkNonEmpty r rs)) = ruleQueries r ++ rulesQueries rs
  exprQueries (RelValues _ _ _) = []
  exprQueries (RelRecursive _ (MkNonEmpty b bs) (MkNonEmpty i is)) = ruleQueries b ++ rulesQueries bs ++ ruleQueries i ++ rulesQueries is
  exprQueries (RelNest input _ _ child) = exprQueries input ++ exprQueries child
  exprQueries (RelOrder input _) = exprQueries input
  exprQueries (RelTake input _) = exprQueries input
  exprQueries (RelNearest input _ _) = exprQueries input
  exprQueries (RelPage input _ _) = exprQueries input

  rulesQueries : List RuleDesc -> List Name
  rulesQueries [] = []
  rulesQueries (r :: rs) = ruleQueries r ++ rulesQueries rs

  ruleQueries : RuleDesc -> List Name
  ruleQueries (MkRule atoms sel _) = atomsQueries atoms ++ testsQueries sel

  atomsQueries : List AtomDesc -> List Name
  atomsQueries [] = []
  atomsQueries (MkAtom src _ :: as) = sourceQueries src ++ atomsQueries as

  sourceQueries : SourceDesc -> List Name
  sourceQueries (SourceQuery n _ rows) = n :: rowsQueries rows
  sourceQueries _ = []

  rowsQueries : List RowsArgumentDesc -> List Name
  rowsQueries [] = []
  rowsQueries (MkRowsArgument _ v :: rs) = exprQueries v ++ rowsQueries rs

  testQueries : ExprDesc -> List Name
  testQueries (ExprSemijoin src _) = sourceQueries src
  testQueries (ExprAntijoin src _) = sourceQueries src
  testQueries (ExprNot x) = testQueries x
  testQueries (ExprAnd (MkNonEmpty x xs)) = testQueries x ++ testsQueries xs
  testQueries (ExprOr (MkNonEmpty x xs)) = testQueries x ++ testsQueries xs
  testQueries _ = []

  testsQueries : List ExprDesc -> List Name
  testsQueries [] = []
  testsQueries (x :: xs) = testQueries x ++ testsQueries xs

-- The named queries an update program reads: its lets', its changes' (their tuples and guards), its read-backs' and its
-- outcome arms'.
updateQueries : UpdateProgramDesc -> List Name
updateQueries u =
  concatMap (\st => concatMap (\l => exprQueries l.body) st.lets ++ concatMap change (neToList st.changes)) (neToList u.strata)
    ++ concatMap (\r => exprQueries r.body) u.reads
    ++ concatMap (\o => exprQueries o.body) u.outcome
  where
    change : ChangeDesc -> List Name
    change ch = concatMap (\br => (case br.tuples of { TuplesExpr e => exprQueries e; _ => [] }) ++ testsQueries br.guards)
                          (neToList ch.branches)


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

||| A declared snapshot's admission, by its declaration.
export
admittedSnapshot : AdmittedPrograms s -> Decl (envOf s) KSnapshot -> Lookup (AdmittedSnapshot s)
admittedSnapshot ap d = findFirst (\sn => sn.decl == d) ap.snapshots

||| What every program's rules and every derived relation's definition read through: the schema's named queries, by name
||| (each its layer, node and description), all of them left to read, and the storage plan.
export
programQueries : (c : CheckedSchema) -> Admission c -> StoragePlan -> ProgramQueries
programQueries c adm sp = MkProgramQueries called (declarationCount (envOf c) KQuery) sp True
  where
    called : Name -> Lookup CalledQuery
    called n = mapLookup (\d => let (p, q) = queryNode adm d in MkCalledQuery (layerOf (declPath (envOf c) d)) p q)
                         (lookupName (admissionNames adm) KQuery n)

||| Every program refusal of s, or its admitted programs: each declared query and update program checked and built
||| once, in one walk through its declaration and its node (Admission s: only checkInstallation runs this, before it
||| builds the checked installation), every program's refusals gathered.
export
admitPrograms : (s : CheckedSchema) -> DenNodes -> Admission s -> StoragePlan -> Outcome (AdmittedPrograms s)
admitPrograms c dens adm sp =
  let nt = admissionNames adm
      order = inclusionOrderOf c
      called = programQueries c adm sp
      readIn = readByPrograms nt
      servedQ = servedQueries
      reachableQ = reachableQueries nt servedQ
      -- a query no principal serves that an active program (a served query, snapshot, derived relation or update
      -- program) transitively reads is a definition whose rules are checked and built into its callers (checkedCallee),
      -- never emitted as a standalone program (Logical.Build.programs)
      standAlone = filter (\d => let p = declPath (envOf c) d in elem p servedQ || not (elem p reachableQ))
                          (declarations (envOf c) KQuery)
      qs = gatherAll (\d => let (p, q) = queryNode adm d
                                qRels = resolveSources called nt (exprSources q.body) in
                            mapOutcome (\b => MkAdmittedQuery d b (programClaimsRead c nt (q.gates ++ exprClaims q.body ++ concatMap snd (inheritedGates c nt (namedRelations called (S called.remaining) (exprSources q.body)) (ReadLogical b.program)))) qRels) (queryProgram c nt called (declPath (envOf c) d) p q))
                     standAlone
      ws = gatherAll (\d => let (p, w) = updateNode adm d
                                (bodySrcs, guardSrcs) = splitUpdateSources w
                                wBodyRels = resolveSources called nt bodySrcs
                                wGuardRels = resolveSources called nt guardSrcs in
                            mapOutcome (\(x ** f) => MkAdmittedWrite d x f (programClaimsRead c nt (w.gates ++ updateClaims w ++ concatMap snd (inheritedGates c nt (namedRelations called (S called.remaining) (updateSources w)) (WriteLogical x)))) wBodyRels wGuardRels) (writeProgram c nt called order (writerAt dens p) (declPath (envOf c) d) p w))
                     (declarations (envOf c) KUpdate)
      ss = gatherAll (\d => let (p, x) = snapshotNode adm d
                                sRels = resolveSources called nt (concatMap (\b => exprSources b.body) (neToList x.bodies)) in
                            mapOutcome (\bs => MkAdmittedSnapshot d bs (programClaimsRead c nt (concatMap (\b => exprClaims b.body) (neToList x.bodies) ++ concatMap (\(_, br) => concatMap snd (inheritedGates c nt (concatMap (\b => namedRelations called (S called.remaining) (exprSources b.body)) (neToList x.bodies)) (ReadLogical br.program))) (neToList bs))) sRels) (snapshotProgram c nt called (declPath (envOf c) d) p x))
                     (declarations (envOf c) KSnapshot)
      allQReads = map (\d => let (_, q) = queryNode adm d in (d, resolveSources called nt (exprSources q.body))) (declarations (envOf c) KQuery) in
  closeWith (refusing (releaseClaimRefusals c nt))
    (mapOutcome (\(a, (b, sn)) => MkAdmittedPrograms a b sn readIn allQReads) (both qs (both ws ss)))
  where
    exprLeafSources : ExprDesc -> List SourceDesc
    exprLeafSources = leafReads (\e => case e of
      ExprSemijoin s _ => [s]
      ExprAntijoin s _ => [s]
      _ => [])

    -- Resolve every relation referenced by `ss`, walking through bound queries AND their `rows` arguments.
    resolveSources : ProgramQueries -> NameTable (envOf c) -> List SourceDesc -> List (Decl (envOf c) KRelation)
    resolveSources qs nt ss =
      let names = reverse (snd (walk (S qs.remaining) emptyMap [] ss)) in
      nubBy (\a, b => case decEqDecl a b of { Yes _ => True; No _ => False })
            (concatMap (\n => case lookupName nt KRelation n of { Found r => [r]; Missing => [] }) names)
      where
        walk : Nat -> TotalMap Name () -> List Name -> List SourceDesc -> (TotalMap Name (), List Name)
        walk _ seen acc [] = (seen, acc)
        walk Z seen acc _ = (seen, acc)
        walk (S f) seen acc (SourceRelation n :: rest) = walk (S f) seen (n :: acc) rest
        walk (S f) seen acc (SourceQuery q _ rs :: rest) =
          let rowSrcs = concatMap (\ra => exprSources ra.value) rs
              (seen0, acc0) = walk f seen acc rowSrcs in
          if memberMap q seen0 then walk (S f) seen0 acc0 rest
          else case qs.queryNamed q of
            Found cq =>
              let (seen1, acc1) = walk f (insertMap q () seen0) acc0 (exprSources cq.desc.body) in
              walk (S f) seen1 acc1 rest
            Missing => walk (S f) (insertMap q () seen0) acc0 rest
        walk (S f) seen acc (_ :: rest) = walk (S f) seen acc rest

    -- Partition an update program's authored sources into `(bodySources, guardSources)` so `g.noForeignRoot`
    -- classifies `u.guard`, `t.guard`, and branch `.where` guards accurately as `ReachGuard`.
    splitUpdateSources : UpdateProgramDesc -> (List SourceDesc, List SourceDesc)
    splitUpdateSources u =
      let letSrcs = concatMap (\st => concatMap (\l => exprSources l.body) st.lets) (neToList u.strata)
          rbSrcs = concatMap (\r => exprSources r.body) u.reads
          outSrcs = concatMap (\a => exprSources a.body) u.outcome
          branchPairs = concatMap (\st => concatMap (\ch => map splitBranch (neToList ch.branches)) (neToList st.changes)) (neToList u.strata) in
      (letSrcs ++ concatMap fst branchPairs ++ rbSrcs ++ outSrcs, concatMap snd branchPairs)
      where
        atomUsesOf : RuleDesc -> List Nat
        atomUsesOf r = concatMap (\pr => case pr.head of
          HeadTerm v => leafReads (\e => case e of { ExprAttribute i _ => [i.value]; _ => [] }) v
          HeadAggregate _ v => leafReads (\e => case e of { ExprAttribute i _ => [i.value]; _ => [] }) v
          HeadCount => []
          HeadCountNatural => []) (neToList r.projection)

        isRowsSource : SourceDesc -> Bool
        isRowsSource (SourceRelationParam _) = True
        isRowsSource (SourceLet _) = True
        isRowsSource _ = False

        splitRule : RuleDesc -> (List SourceDesc, List SourceDesc)
        splitRule r =
          if any (\a => isRowsSource a.source) r.atoms then
            let used = atomUsesOf r
                atomSplit : List (List SourceDesc, List SourceDesc)
                atomSplit = map (\(i, MkAtom s bs) =>
                              let bSrcs = concatMap (\(MkBinding _ v) => exprLeafSources v) bs in
                              if isRowsSource s || elem i used then (s :: bSrcs, []) else ([], s :: bSrcs)) (indexed r.atoms)
                selSrcs = concatMap exprLeafSources r.selection
                projSrcs = concatMap (\pr => case pr.head of
                             HeadTerm v => exprLeafSources v
                             HeadAggregate _ v => exprLeafSources v
                             _ => []) (neToList r.projection) in
            (concatMap fst atomSplit ++ projSrcs, concatMap snd atomSplit ++ selSrcs)
          else (ruleTerms (const []) (\x => [x]) r, [])

        splitBranch : BranchDesc -> (List SourceDesc, List SourceDesc)
        splitBranch b =
          let gSrcs = concatMap exprLeafSources b.guards in
          case b.tuples of
            TuplesExpr (RelRules arms) =>
              let ps = map splitRule (neToList arms) in
              (concatMap fst ps, concatMap snd ps ++ gSrcs)
            TuplesExpr e => (exprSources e, gSrcs)
            _ => ([], gSrcs)
    servedQueries : List DeclPath
    servedQueries = concatMap (\p => concatMap (\t => case t of { ReadsQuery q => [declPath (envOf c) q]; _ => [] })
                                               (principalReads c p))
                              (declarations (envOf c) KPrincipal)

    resolveQueries : NameTable (envOf c) -> List Name -> List (Decl (envOf c) KQuery)
    resolveQueries nt = concatMap (\n => case lookupName nt KQuery n of { Found q => [q]; Missing => [] })

    -- Every query transitively read by a served query, a snapshot, a derived relation or an update program.
    reachableQueries : NameTable (envOf c) -> List DeclPath -> List DeclPath
    reachableQueries nt servedQ =
      let seeds = resolveQueries nt
                    (concatMap (\d => if elem (declPath (envOf c) d) servedQ then exprQueries (snd (queryNode adm d)).body else [])
                               (declarations (envOf c) KQuery)
                     ++ concatMap (\d => concatMap (exprQueries . (.body)) (neToList (snd (snapshotNode adm d)).bodies))
                                  (declarations (envOf c) KSnapshot)
                     ++ concatMap (\d => case definition c d of { DerivedBody dr => exprQueries dr.body; _ => [] })
                                  (declarations (envOf c) KRelation)
                     ++ concatMap (\d => case constraintRole c d of { DenialOf _ _ body => exprQueries body; _ => [] })
                                  (declarations (envOf c) KConstraint)
                     ++ concatMap (\d => updateQueries (snd (updateNode adm d))) (declarations (envOf c) KUpdate)) in
      map (declPath (envOf c)) (close (declarationCount (envOf c) KQuery) [] seeds)
      where
        close : Nat -> List (Decl (envOf c) KQuery) -> List (Decl (envOf c) KQuery) -> List (Decl (envOf c) KQuery)
        close _ seen [] = seen
        close Z seen _ = seen
        close (S k) seen frontier =
          let fresh = nubBy (\a, b => case decEqDecl a b of { Yes _ => True; No _ => False })
                            (filter (\q => not (any (\x => case decEqDecl q x of { Yes _ => True; No _ => False }) seen)) frontier)
              next = resolveQueries nt (concatMap (\d => exprQueries (snd (queryNode adm d)).body) fresh) in
          close k (fresh ++ seen) next

    readByPrograms : NameTable (envOf c) -> List DeclPath
    readByPrograms nt = concatMap (\n => case lookupName nt KQuery n of
                                         Found q => [declPath (envOf c) q]
                                         Missing => [])
                               (concatMap (\d => exprQueries (snd (queryNode adm d)).body) (declarations (envOf c) KQuery)
                                ++ concatMap (\d => concatMap (exprQueries . (.body)) (neToList (snd (snapshotNode adm d)).bodies))
                                             (declarations (envOf c) KSnapshot)
                                -- a query a derived relation's definition or a denial constraint reads is built into it
                                ++ concatMap (\d => case definition c d of { DerivedBody dr => exprQueries dr.body; _ => [] })
                                             (declarations (envOf c) KRelation)
                                ++ concatMap (\d => case constraintRole c d of { DenialOf _ _ body => exprQueries body; _ => [] })
                                             (declarations (envOf c) KConstraint)
                                -- and one an update program reads into its write
                                ++ concatMap (\d => updateQueries (snd (updateNode adm d))) (declarations (envOf c) KUpdate))
