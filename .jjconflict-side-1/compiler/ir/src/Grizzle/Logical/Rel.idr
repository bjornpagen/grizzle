module Grizzle.Logical.Rel

import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.Bits
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Decidable.Equality
import Data.Bits
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Schema.Names
import Grizzle.Scalar.Registry
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Desc.Separator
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

%default total

-- The logical IR's relational terms: `Rel renv cenv h`, a relation of heading `h` under two environments.
--
-- * `renv`, the relation environment: the headings of the relations enclosing `Let`s and `Fix`es bind, innermost
--   first. An atom reads one by position (`AtomLet`), with an erased proof that the environment holds it.
-- * `cenv`, the correlation context: the headings of the outer rows the term is evaluated under (a dependent join's
--   left row, a nested result's parent row), innermost first. Scalar terms read them as `Expr` rows.
--
-- The normal form is A-normal over match regions: a `Join` is one match region (a Datalog rule body: atoms, a
-- selection, a head), its atoms are references only, and every non-atomic input of a region (a union, an aggregation,
-- a fixpoint, a dependent join) is bound by a `Let` and read by `AtomLet`. Selection, projection and natural join are
-- the region; there is no separate filter, projection or binary join operator. Base and derived relations are one
-- concept here: an atom names a relation of the catalogue (`AtomRel`) without saying how it is stored.
--
-- Every node stores the correlation rows it reads (its `ThinMask` over `cenv`), computed by the smart constructors
-- below from its children, so "does the inner side read the outer row?" is `maskHas (relMask inner) 0`.

------------------------------------------------------------------------------------------------------------------------
-- References
------------------------------------------------------------------------------------------------------------------------

||| A relation bound by an enclosing `Let` or `Fix`: its position in the relation environment, proved.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data LetIx : List Heading -> Heading -> Type where
=======
data LetIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data LetIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data LetIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data LetIx : List (Heading r) -> (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkLetIx : (pos : Nat) -> (0 prf : headingAt renv pos = Found h) -> LetIx renv h

export
letPos : LetIx renv h -> Nat
letPos (MkLetIx p _) = p

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A relation of the catalogue, base or derived alike: its name, its heading and its keys (each a non-empty list of
||| attribute positions; the primary key first, then every other key). The builder reads all three from the checked
||| schema, so a reference agrees with its declaration.
public export
data RelRef : Heading -> Type where
  MkRelRef : (rel : QualName) -> (hd : Heading) -> (keys : NonEmpty (NonEmpty Nat)) -> RelRef hd

export
relRefName : RelRef h -> QualName
relRefName (MkRelRef q _ _) = q

export
relRefKeys : RelRef h -> NonEmpty (NonEmpty Nat)
relRefKeys (MkRelRef _ _ ks) = ks

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a digest field digests (Scalar.Registry's sha256Text and sha256Bytes): a text's UTF-8 bytes, or a bytea's own.
public export
data Digested : (ScalarTy r) -> Type where
  DigestsText : Digested TyText
  DigestsBytes : Digested TyBytea

||| A digest field tied by lineage to the field it digests: in every row `digest` is SHA-256 of `source`. It is the
||| relation's own declared field (`generated(sha256, Crypto.sha256(row.text))`), never one grizzle computes; a derived
||| head carries it while it copies both fields from one row (`headDigests`).
public export
data DigestOf : (Heading r) -> Type where
  MkDigestOf : {tp : (ScalarTy r)} -> Digested {r} tp -> (digest : ColIx h TySha256) -> (source : ColIx h tp) -> DigestOf h

-- Two links of one heading at the same positions are one link (a position's type is the heading's).
export
Eq (DigestOf h) where
  MkDigestOf _ d s == MkDigestOf _ d' s' = colPos d == colPos d' && colPos s == colPos s'

||| A stored relation of the catalogue: its name, its heading, its keys (each a non-empty list of
||| attribute positions; the primary key first, then every other key) and its declared digest fields. The builder reads
||| all four from the checked schema, so a reference agrees with its declaration.
public export
data RelRef : (Heading r) -> Type where
  MkRelRef : (rel : QualName) -> (hd : (Heading r)) -> (keys : NonEmpty (NonEmpty Nat)) -> (digests : List (DigestOf {r} hd))
          -> RelRef hd

export
relRefName : RelRef h -> QualName
relRefName (MkRelRef q _ _ _) = q

export
relRefKeys : RelRef h -> NonEmpty (NonEmpty Nat)
relRefKeys (MkRelRef _ _ ks _) = ks

export
relRefDigests : RelRef h -> List (DigestOf h)
relRefDigests (MkRelRef _ _ _ ds) = ds

||| A derived relation of the catalogue: its name, its heading and its keys. No table holds its rows: it is no RelRef,
||| so nothing that reads a table by name (Plan.Rel's TableRead holds a RelRef) can be given one.
public export
data DerivedRef : (Heading r) -> Type where
  MkDerivedRef : (rel : QualName) -> (hd : (Heading r)) -> (keys : NonEmpty (NonEmpty Nat)) -> DerivedRef {r} hd

export
derivedRefName : DerivedRef h -> QualName
derivedRefName (MkDerivedRef q _ _) = q


------------------------------------------------------------------------------------------------------------------------
-- Set-returning builtins
------------------------------------------------------------------------------------------------------------------------

||| The builtins' attribute names (their headings', and the column names their FROM items print).
public export
atName, pieceName, restName, afterName, beforeName, tokenName : UserName
atName = userNameLit "at"
pieceName = userNameLit "piece"
restName = userNameLit "rest"
afterName = userNameLit "after"
beforeName = userNameLit "before"
tokenName = userNameLit "token"

||| r.rest's heading: the text past the prefix.
public export
restHeading : Heading r
restHeading = MkHeading [MkAttribute (Authored restName) TyText] Refl

||| r.split's heading: each piece's place from 0 (int8), and the piece.
public export
piecesHeading : Heading r
piecesHeading = MkHeading [MkAttribute (Authored atName) TyInt8, MkAttribute (Authored pieceName) TyText] Refl

||| r.splitLast's heading: the text after the separator's last occurrence, and the text before it.
public export
splitLastHeading : Heading r
splitLastHeading = MkHeading [MkAttribute (Authored afterName) TyText, MkAttribute (Authored beforeName) TyText] Refl

||| r.tokens' heading: each token's place from 0 (int8), and the token.
public export
tokensHeading : Heading r
tokensHeading = MkHeading [MkAttribute (Authored atName) TyInt8, MkAttribute (Authored tokenName) TyText] Refl

||| r.series' heading: each integer (generate_series(int8, int8)'s element).
public export
seriesHeading : Heading r
seriesHeading = MkHeading [MkAttribute (Authored atName) TyInt8] Refl

||| The set-returning builtins, and a sum's arm read as rows (its heading the arm's fields).
public export
data BuiltinFn : (0 r : Roster) -> Type where
  FRest, FSplit, FSplitLast, FTokens, FSeries : BuiltinFn r
  FSumArm : (fields : Heading r) -> BuiltinFn r

||| A builtin's heading, its PostgreSQL function's row type.
public export
builtinHeading : BuiltinFn r -> Heading r
builtinHeading FRest = restHeading
builtinHeading FSplit = piecesHeading
builtinHeading FSplitLast = splitLastHeading
builtinHeading FTokens = tokensHeading
builtinHeading FSeries = seriesHeading
builtinHeading (FSumArm h) = h

||| A set-returning builtin's call over a row context `ctx`, indexed by its function, whose heading is its rows'
||| (`builtinHeading`, so a builtin read at another heading is unwritable), each argument a term over `ctx` at its
||| parameter's type.
public export
data Builtin : List (Heading r) -> BuiltinFn r -> Type where
  ||| One row, the text past `start`, where the text starts with it; none where it does not.
  BRest : (text : Expr ctx TyText) -> (start : Expr ctx TyText) -> Builtin ctx FRest
  ||| The pieces between the separator's occurrences, the empty ones kept: the empty text is one empty piece.
  BSplit : (text : Expr ctx TyText) -> Separator -> Builtin ctx FSplit
  ||| One row, the text before and after the separator's last occurrence, where it holds one; none otherwise.
  BSplitLast : (text : Expr ctx TyText) -> Separator -> Builtin ctx FSplitLast
  ||| The XML-whitespace-collapsed tokens of the text, none of a text of whitespace alone.
  BTokens : (text : Expr ctx TyText) -> Builtin ctx FTokens
  ||| Each integer from `low` to `high`, both included, none where `low` lies above `high`.
  BSeries : (low : Expr ctx TyInt8) -> (high : Expr ctx TyInt8) -> Builtin ctx FSeries
  ||| The fields of the arm `tag` of a sum cell, one row where the cell is in that arm, none where it is in another (the
  ||| arm's array, unnested): `fields` the arm's fields, `cellTy` the cell's sum type.
  BSumArm : (cellTy : ScalarTy r) -> (cell : Expr ctx cellTy) -> (tag : String) -> (fields : Heading r) -> Builtin ctx (FSumArm fields)

||| How many rows a builtin yields for one row of what its arguments read: at most one (rest, splitLast), or a number
||| its arguments' values decide, which no schema fact bounds (split, tokens, series).
public export
data BuiltinRows = AtMostOneRow | RowsOfItsArguments

export
builtinRows : Builtin ctx h -> BuiltinRows
builtinRows (BRest _ _) = AtMostOneRow
builtinRows (BSplitLast _ _) = AtMostOneRow
builtinRows (BSplit _ _) = RowsOfItsArguments
builtinRows (BTokens _) = RowsOfItsArguments
builtinRows (BSeries _ _) = RowsOfItsArguments
builtinRows (BSumArm _ _ _ _) = AtMostOneRow

||| A builtin's function, read off its constructor.
export
fnOfBuiltin : Builtin {r} ctx f -> BuiltinFn r
fnOfBuiltin (BRest _ _) = FRest
fnOfBuiltin (BSplit _ _) = FSplit
fnOfBuiltin (BSplitLast _ _) = FSplitLast
fnOfBuiltin (BTokens _) = FTokens
fnOfBuiltin (BSeries _ _) = FSeries
fnOfBuiltin (BSumArm _ _ _ h) = FSumArm h

||| How many attributes a builtin's heading has.
export
builtinArity : Builtin ctx h -> Nat
builtinArity (BRest _ _) = 1
builtinArity (BSplit _ _) = 2
builtinArity (BSplitLast _ _) = 2
builtinArity (BTokens _) = 2
builtinArity (BSeries _ _) = 1
builtinArity (BSumArm _ _ _ h) = length h.attributes

||| The rows of the builtin's context its arguments read.
export
builtinMask : Builtin ctx h -> ThinMask
builtinMask (BRest t s) = maskUnion (exprMask t) (exprMask s)
builtinMask (BSplit t _) = exprMask t
builtinMask (BSplitLast t _) = exprMask t
builtinMask (BTokens t) = exprMask t
builtinMask (BSeries l h) = maskUnion (exprMask l) (exprMask h)
builtinMask (BSumArm _ c _ _) = exprMask c

||| A builtin moved to a larger context.
export
thinBuiltin : Thin xs ys -> Builtin xs h -> Builtin ys h
thinBuiltin t (BRest a b) = BRest (thinExpr t a) (thinExpr t b)
thinBuiltin t (BSplit a s) = BSplit (thinExpr t a) s
thinBuiltin t (BSplitLast a s) = BSplitLast (thinExpr t a) s
thinBuiltin t (BTokens a) = BTokens (thinExpr t a)
thinBuiltin t (BSeries a b) = BSeries (thinExpr t a) (thinExpr t b)
thinBuiltin t (BSumArm ty c g h) = BSumArm ty (thinExpr t c) g h

||| A builtin with its context substituted.
export
substBuiltin : Subst xs ys -> Builtin xs h -> Builtin ys h
substBuiltin s (BRest a b) = BRest (substExpr s a) (substExpr s b)
substBuiltin s (BSplit a p) = BSplit (substExpr s a) p
substBuiltin s (BSplitLast a p) = BSplitLast (substExpr s a) p
substBuiltin s (BTokens a) = BTokens (substExpr s a)
substBuiltin s (BSeries a b) = BSeries (substExpr s a) (substExpr s b)
substBuiltin s (BSumArm ty c g h) = BSumArm ty (substExpr s c) g h

public export
data StrongBuiltinR : List (Heading r) -> BuiltinFn r -> Type where
  StrongBuiltin : Builtin xs h -> StrongBuiltinR xs h
  BuiltinReadsDropped : StrongBuiltinR xs h

||| A builtin moved to a smaller context, where its arguments read none of the rows and columns the narrowing drops.
export
strengthenBuiltin : Narrowing xs ys -> Builtin ys h -> StrongBuiltinR xs h
strengthenBuiltin t (BRest a b) = case (strengthenExpr t a, strengthenExpr t b) of
  (Strong a', Strong b') => StrongBuiltin (BRest a' b')
  _ => BuiltinReadsDropped
strengthenBuiltin t (BSplit a s) = case strengthenExpr t a of
  Strong a' => StrongBuiltin (BSplit a' s)
  ReadsDropped => BuiltinReadsDropped
strengthenBuiltin t (BSplitLast a s) = case strengthenExpr t a of
  Strong a' => StrongBuiltin (BSplitLast a' s)
  ReadsDropped => BuiltinReadsDropped
strengthenBuiltin t (BTokens a) = case strengthenExpr t a of
  Strong a' => StrongBuiltin (BTokens a')
  ReadsDropped => BuiltinReadsDropped
strengthenBuiltin t (BSeries a b) = case (strengthenExpr t a, strengthenExpr t b) of
  (Strong a', Strong b') => StrongBuiltin (BSeries a' b')
  _ => BuiltinReadsDropped
strengthenBuiltin t (BSumArm ty c g h) = case strengthenExpr t c of
  Strong c' => StrongBuiltin (BSumArm ty c' g h)
  ReadsDropped => BuiltinReadsDropped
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
-- Match regions
------------------------------------------------------------------------------------------------------------------------

||| One atom of a match region. Atoms read only the correlation context, never each other: a region is a conjunctive
||| query over independent inputs (correlation between inputs is a dependent join, `DJoin`).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data Atom : List Heading -> List Heading -> Heading -> Type where
  ||| A relation of the catalogue (base or derived).
  AtomRel : RelRef h -> Atom renv cenv h
  ||| A relation an enclosing `Let` or `Fix` binds (the recursion's own rows are `Fix`'s binding).
  AtomLet : (hd : Heading) -> LetIx renv hd -> Atom renv cenv hd
  ||| A rows parameter of the program (a load reads the rows COPY wrote).
  AtomRows : (param : String) -> (hd : Heading) -> Atom renv cenv hd
  ||| A constant relation written inline: its rows, one literal per attribute in the heading's order.
  AtomValues : (hd : Heading) -> List (LitRow (attributes hd)) -> Atom renv cenv hd
  ||| A declared set-returning function, its arguments over the correlation context.
  AtomCall : (fn : String) -> (hd : Heading) -> NamedArgs cenv -> Atom renv cenv hd
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Where a rows atom's rows come from: a relation parameter of the program, by its name; the parent rows a nested
||| read's child statement reads, one entry per row of its parent's result, which no author's parameter can be; or the
||| tuples the write's own insert into a stored relation added (`added R`), which its function captures as the insert
||| returns them, so a read of them is a read of exactly those rows, never of the relation.
public export
data RowsSource = RowsOfParam String | RowsOfParent | RowsAdded QualName

export
Eq RowsSource where
  RowsOfParam a == RowsOfParam b = a == b
  RowsOfParent == RowsOfParent = True
  RowsAdded a == RowsAdded b = a == b
  _ == _ = False

rowsRank : RowsSource -> Nat
rowsRank RowsOfParent = 0
rowsRank (RowsOfParam _) = 1
rowsRank (RowsAdded _) = 2

export
Ord RowsSource where
  compare (RowsOfParam x) (RowsOfParam y) = compare x y
  compare (RowsAdded x) (RowsAdded y) = compare x y
  compare a b = compare (rowsRank a) (rowsRank b)

public export
data Atom : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
  ||| A stored relation of the catalogue: a table the installation creates (base or imported), read by its name.
  AtomRel : RelRef h -> Atom renv cenv h
  ||| A derived relation: no table holds its rows, so it is read only through its definition (a program reads its
  ||| body unfolded into its own rule; a definition reading another reads it here, through Logical.Definitions). The
  ||| planner never reads it by name: Plan.Rel refuses it, never a TableRead.
  AtomDerived : DerivedRef h -> Atom renv cenv h
  ||| A relation an enclosing `Let` or `Fix` binds (the recursion's own rows are `Fix`'s binding).
  AtomLet : (hd : (Heading r)) -> LetIx {r} renv hd -> Atom renv cenv hd
  ||| A rows parameter of the program (a load reads the rows COPY wrote).
  ||| Rows a statement binds as arrays: a rows parameter of the program (a load reads the rows COPY wrote), or a nested
  ||| read's parent rows (RowsSource).
  AtomRows : (source : RowsSource) -> (hd : (Heading r)) -> Atom {r} renv cenv hd
  ||| A constant relation written inline: its rows, one literal per attribute in the heading's order.
  AtomValues : (hd : (Heading r)) -> List (LitRow {r} (attributes hd)) -> Atom renv cenv hd
  ||| A declared set-returning function, its arguments over the correlation context.
  AtomCall : (fn : String) -> (hd : (Heading r)) -> NamedArgs {r} cenv -> Atom renv cenv hd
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

||| The atoms of a region, first atom deepest: after atoms h1 .. hn the region's row context is hn :: .. :: h1 :: cenv,
||| so atom i (0-based, in the rule's order) is row n - 1 - i and the correlation rows follow at n and above.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Atoms : List Heading -> List Heading -> List Heading -> Type where
  AtomsNil : Atoms renv cenv cenv
  AtomsSnoc : Atoms renv cenv mid -> Atom renv cenv h -> Atoms renv cenv (h :: mid)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Atoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  AtomsNil : Atoms renv cenv cenv
  AtomsSnoc : Atoms renv cenv mid -> Atom renv cenv h -> Atoms renv cenv (h :: mid)
  ||| A set-returning builtin after the atoms before it: its arguments are terms over their rows and the correlation
  ||| rows below them (`mid`), so it reads only atoms written before it, never itself or a later one.
  AtomsBuiltin : Atoms renv cenv mid -> Builtin mid f -> (0 heading : builtinHeading f = h) -> Atoms renv cenv (h :: mid)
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

export
atomsCount : Atoms renv cenv out -> Nat
atomsCount AtomsNil = Z
atomsCount (AtomsSnoc rest _) = S (atomsCount rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
atomsCount (AtomsBuiltin rest _ hd) = S (atomsCount rest)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
atomsCount (AtomsBuiltin rest _ hd) = S (atomsCount rest)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
atomsCount (AtomsBuiltin rest _ hd) = S (atomsCount rest)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
atomsCount (AtomsBuiltin rest _ hd) = S (atomsCount rest)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
atomMask : Atom renv cenv h -> ThinMask
atomMask (AtomCall _ _ args) = namedMask args
atomMask _ = maskEmpty

export
atomsMask : Atoms renv cenv out -> ThinMask
atomsMask AtomsNil = maskEmpty
atomsMask (AtomsSnoc rest a) = maskUnion (atomsMask rest) (atomMask a)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
atomsMask (AtomsBuiltin rest b hd) = maskUnion (atomsMask rest) (maskDrop (atomsCount rest) (builtinMask b))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
atomsMask (AtomsBuiltin rest b hd) = maskUnion (atomsMask rest) (maskDrop (atomsCount rest) (builtinMask b))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
atomsMask (AtomsBuiltin rest b hd) = maskUnion (atomsMask rest) (maskDrop (atomsCount rest) (builtinMask b))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
atomsMask (AtomsBuiltin rest b hd) = maskUnion (atomsMask rest) (maskDrop (atomsCount rest) (builtinMask b))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether a region's head is a set (Datalog's projection: duplicates removed) or a bag (one output row per binding
||| of the atoms: the input an aggregation counts and sums over).
public export
data SetOrBag : Type where
  SetHead : SetOrBag
  BagHead : SetOrBag

export
Eq SetOrBag where
  SetHead == SetHead = True
  BagHead == BagHead = True
  _ == _ = False

------------------------------------------------------------------------------------------------------------------------
-- Aggregation, order, limit
------------------------------------------------------------------------------------------------------------------------

public export
data AggFn : Type where
  AggCount : AggFn
  AggSum : AggFn
  AggMean : AggFn
  AggMin : AggFn
  AggMax : AggFn

export
Eq AggFn where
  AggCount == AggCount = True
  AggSum == AggSum = True
  AggMean == AggMean = True
  AggMin == AggMin = True
  AggMax == AggMax = True
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The output of an aggregation (γ), one column per attribute of its heading: a grouping term, or an aggregate of a
||| term over the group's rows. An aggregate's result type is its attribute's; the builder checks it against
||| PostgreSQL's (count is int8, sum of int4 is int8, ...).
public export
data Grouping : List Heading -> List Attribute -> Type where
  GroupNil : Grouping ctx []
  GroupKey : Expr ctx (attributeTy f) -> Grouping ctx fs -> Grouping ctx (f :: fs)
  GroupAgg : AggFn -> AnyExpr ctx -> Grouping ctx fs -> Grouping ctx (f :: fs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether PostgreSQL 19 orders a type for min and max (pg_aggregate: the integers, floats, numeric, money, date,
||| timestamptz, text, inet and bytea, an enumeration whose order the author declared), and so whether a min or a max of it
||| is defined. A refinement is ordered as its base is (`RefinedExtreme`).
public export
hasExtremes : RosterSpell r -> ScalarTy r -> Bool
hasExtremes _ TyInt2 = True
hasExtremes _ TyInt4 = True
hasExtremes _ TyInt8 = True
hasExtremes _ TyNatural = True
hasExtremes _ TyFloat4 = True
hasExtremes _ TyFloat8 = True
hasExtremes _ (TyNumeric _) = True
hasExtremes _ TyMoney = True
hasExtremes _ TyDate = True
hasExtremes _ TyTimestamp = True
hasExtremes _ TyText = True
hasExtremes _ TyInet = True
hasExtremes _ TyBytea = True
hasExtremes _ TySha256 = True
hasExtremes sp (TyEnum d) = case sp.enumOrder d of
  Ordered => True
  Unordered => False
hasExtremes _ _ = False

||| The aggregates grizzle writes, at an argument type, with their result type, as PostgreSQL 19 defines them
||| (pg_aggregate's sum, avg, min and max over one argument, and count(*), int8 whatever it counts). A min or a max is one
||| of its inputs, so it keeps its argument's type (a typmod, a natural, a refinement); a sum and a mean are new values at
||| PostgreSQL's result type. No other pair is a typing, so an aggregate PostgreSQL does not define is unwritable.
public export
data AggTyping : AggFn -> (ScalarTy r) -> (ScalarTy r) -> Type where
  CountRows : AggTyping AggCount t TyInt8
  SumInt2 : AggTyping AggSum TyInt2 TyInt8
  SumInt4 : AggTyping AggSum TyInt4 TyInt8
  SumInt8 : AggTyping AggSum TyInt8 (TyNumeric NumericAny)
  SumNatural : AggTyping AggSum TyNatural (TyNumeric NumericAny)
  SumNumeric : AggTyping AggSum (TyNumeric p) (TyNumeric NumericAny)
  SumFloat4 : AggTyping AggSum TyFloat4 TyFloat4
  SumFloat8 : AggTyping AggSum TyFloat8 TyFloat8
  SumMoney : AggTyping AggSum TyMoney TyMoney
  MeanInt2 : AggTyping AggMean TyInt2 (TyNumeric NumericAny)
  MeanInt4 : AggTyping AggMean TyInt4 (TyNumeric NumericAny)
  MeanInt8 : AggTyping AggMean TyInt8 (TyNumeric NumericAny)
  MeanNatural : AggTyping AggMean TyNatural (TyNumeric NumericAny)
  MeanNumeric : AggTyping AggMean (TyNumeric p) (TyNumeric NumericAny)
  MeanFloat4 : AggTyping AggMean TyFloat4 TyFloat8
  MeanFloat8 : AggTyping AggMean TyFloat8 TyFloat8
  MinOf : {0 sp : RosterSpell r} -> (0 ordered : hasExtremes sp t = True) -> AggTyping AggMin t t
  MaxOf : {0 sp : RosterSpell r} -> (0 ordered : hasExtremes sp t = True) -> AggTyping AggMax t t
  ||| A min or a max of a refinement's values: one of them, ordered as its base `b` is.
  RefinedMin : {0 sp : RosterSpell r} -> (0 ordered : hasExtremes sp b = True) -> AggTyping AggMin (TyRefinement q) (TyRefinement q)
  RefinedMax : {0 sp : RosterSpell r} -> (0 ordered : hasExtremes sp b = True) -> AggTyping AggMax (TyRefinement q) (TyRefinement q)

||| An aggregate's typing at an argument type, when PostgreSQL defines it: its result type and the proof. A refinement's
||| min or max is decided on its base (`base`, the refinement's base type the caller read from the schema); a sum or a
||| mean of a refinement's values is not one of them, so the caller reads it at the base (`atBase`) first.
public export
data AggDecision : AggFn -> (ScalarTy r) -> Type where
  AggDefined : (result : (ScalarTy r)) -> (0 typing : AggTyping {r} fn t result) -> AggDecision fn t
  AggUndefined : AggDecision fn t

extremeOf : {0 r : Roster} -> {0 sp : RosterSpell r} -> (fn : AggFn) -> (t : ScalarTy r) -> (0 ordered : hasExtremes sp t = True) -> AggDecision {r} fn t
extremeOf AggMin t ok = AggDefined t (MinOf ok)
extremeOf AggMax t ok = AggDefined t (MaxOf ok)
extremeOf _ _ _ = AggUndefined

export
aggTypingOf : (sp : RosterSpell r) -> (fn : AggFn) -> (t : ScalarTy r) -> (base : ScalarTy r) -> AggDecision {r} fn t
aggTypingOf sp AggCount t _ = AggDefined TyInt8 CountRows
aggTypingOf sp AggSum TyInt2 _ = AggDefined TyInt8 SumInt2
aggTypingOf sp AggSum TyInt4 _ = AggDefined TyInt8 SumInt4
aggTypingOf sp AggSum TyInt8 _ = AggDefined (TyNumeric NumericAny) SumInt8
aggTypingOf sp AggSum TyNatural _ = AggDefined (TyNumeric NumericAny) SumNatural
aggTypingOf sp AggSum (TyNumeric _) _ = AggDefined (TyNumeric NumericAny) SumNumeric
aggTypingOf sp AggSum TyFloat4 _ = AggDefined TyFloat4 SumFloat4
aggTypingOf sp AggSum TyFloat8 _ = AggDefined TyFloat8 SumFloat8
aggTypingOf sp AggSum TyMoney _ = AggDefined TyMoney SumMoney
aggTypingOf sp AggMean TyInt2 _ = AggDefined (TyNumeric NumericAny) MeanInt2
aggTypingOf sp AggMean TyInt4 _ = AggDefined (TyNumeric NumericAny) MeanInt4
aggTypingOf sp AggMean TyInt8 _ = AggDefined (TyNumeric NumericAny) MeanInt8
aggTypingOf sp AggMean TyNatural _ = AggDefined (TyNumeric NumericAny) MeanNatural
aggTypingOf sp AggMean (TyNumeric _) _ = AggDefined (TyNumeric NumericAny) MeanNumeric
aggTypingOf sp AggMean TyFloat4 _ = AggDefined TyFloat8 MeanFloat4
aggTypingOf sp AggMean TyFloat8 _ = AggDefined TyFloat8 MeanFloat8
aggTypingOf sp AggMin (TyRefinement q) base with (hasExtremes sp base) proof ok
  _ | True = AggDefined (TyRefinement q) (RefinedMin ok)
  _ | False = AggUndefined
aggTypingOf sp AggMax (TyRefinement q) base with (hasExtremes sp base) proof ok
  _ | True = AggDefined (TyRefinement q) (RefinedMax ok)
  _ | False = AggUndefined
aggTypingOf sp fn t _ with (hasExtremes sp t) proof ok
  _ | True = extremeOf fn t ok
  _ | False = AggUndefined

||| The output of an aggregation (γ), one column per attribute of its heading: a grouping term, or an aggregate of a
||| term over the group's rows at a typing PostgreSQL defines, its result its attribute's type.
public export
data Grouping : List (Heading r) -> List (Attribute r) -> Type where
  GroupNil : Grouping ctx []
  GroupKey : Expr ctx (attributeTy f) -> Grouping ctx fs -> Grouping ctx (f :: fs)
  GroupAgg : (fn : AggFn) -> {a : (ScalarTy r)} -> Expr {r} ctx a -> (0 typing : AggTyping fn a (attributeTy f))
          -> Grouping ctx fs -> Grouping ctx (f :: fs)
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

export
groupingMask : Grouping ctx fs -> ThinMask
groupingMask GroupNil = maskEmpty
groupingMask (GroupKey e rest) = maskUnion (exprMask e) (groupingMask rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
groupingMask (GroupAgg _ (MkAnyExpr _ e) rest) = maskUnion (exprMask e) (groupingMask rest)
=======
groupingMask (GroupAgg _ e _ rest) = maskUnion (exprMask e) (groupingMask rest)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
groupingMask (GroupAgg _ e _ rest) = maskUnion (exprMask e) (groupingMask rest)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
groupingMask (GroupAgg _ e _ rest) = maskUnion (exprMask e) (groupingMask rest)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
groupingMask (GroupAgg _ e _ rest) = maskUnion (exprMask e) (groupingMask rest)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data Direction : Type where
  Asc : Direction
  Desc : Direction

||| One key of an order: a term over the ordered row, and its direction.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record OrderKey (ctx : List Heading) where
  constructor MkOrderKey
  orderTerm : AnyExpr ctx
  direction : Direction
=======
data OrderKey : List (Heading r) -> Type where
  MkOrderKey : {tp : (ScalarTy r)} -> Expr {r} ctx tp -> Direction -> OrderKey ctx
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data OrderKey : List (Heading r) -> Type where
  MkOrderKey : {tp : (ScalarTy r)} -> Expr {r} ctx tp -> Direction -> OrderKey ctx
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data OrderKey : List (Heading r) -> Type where
  MkOrderKey : {tp : (ScalarTy r)} -> Expr {r} ctx tp -> Direction -> OrderKey ctx
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data OrderKey : List (Heading r) -> Type where
  MkOrderKey : {tp : (ScalarTy r)} -> Expr {r} ctx tp -> Direction -> OrderKey ctx
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An order: at least one key. The builder completes every order a result leaves the database by with the ordered
||| relation's key, so ties never decide a row's position.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record OrderBy (ctx : List Heading) where
=======
record OrderBy (ctx : List (Heading r)) where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record OrderBy (ctx : List (Heading r)) where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record OrderBy (ctx : List (Heading r)) where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record OrderBy (ctx : List (Heading r)) where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  constructor MkOrderBy
  firstKey : OrderKey ctx
  laterKeys : List (OrderKey ctx)

export
orderMask : OrderBy ctx -> ThinMask
orderMask (MkOrderBy k ks) = maskUnions (map keyMask (k :: ks))
  where
    keyMask : OrderKey ctx -> ThinMask
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    keyMask (MkOrderKey (MkAnyExpr _ e) _) = exprMask e

||| How many rows an order keeps.
public export
data Limit : List Heading -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    keyMask (MkOrderKey e _) = exprMask e

||| How many rows an order keeps.
public export
data Limit : List (Heading r) -> Type where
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
  Unlimited : Limit cenv
  ||| At most this many rows (an int8 literal or parameter, or an outer row's term).
  LimitTo : Expr cenv TyInt8 -> Limit cenv

export
limitMask : Limit cenv -> ThinMask
limitMask Unlimited = maskEmpty
limitMask (LimitTo e) = exprMask e

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An exact order, or an approximate nearest-first order (a vector distance answered by an approximate index, whose
||| answer may differ from the exact one).
public export
data OrderMode : Type where
  ExactOrder : OrderMode
  NearestFirst : OrderMode
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How an order takes its rows: exactly, then at most a limit; or nearest first (a vector distance an approximate index
||| answers, whose answer may differ from the exact one), which takes a limit always.
public export
data OrderSpec : List (Heading r) -> (Heading r) -> Type where
  ExactOrder : OrderBy (h :: cenv) -> Limit cenv -> OrderSpec cenv h
  NearestFirst : OrderBy (h :: cenv) -> (limit : Expr cenv TyInt8) -> OrderSpec cenv h

||| An order's keys, and its limit (nearest first always takes one).
public export
specOrder : OrderSpec cenv h -> OrderBy (h :: cenv)
specOrder (ExactOrder o _) = o
specOrder (NearestFirst o _) = o

public export
specLimit : OrderSpec cenv h -> Limit cenv
specLimit (ExactOrder _ lim) = lim
specLimit (NearestFirst _ n) = LimitTo n

||| The correlation rows an order reads: its keys' (over the ordered row, dropped) and its limit's.
public export
specMask : OrderSpec cenv h -> ThinMask
specMask (ExactOrder o lim) = maskUnion (maskDrop 1 (orderMask o)) (limitMask lim)
specMask (NearestFirst o n) = maskUnion (maskDrop 1 (orderMask o)) (exprMask n)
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
-- Dependent joins
------------------------------------------------------------------------------------------------------------------------

||| The four dependent joins: the right side is evaluated once per left row, which it may read as row 0.
public export
data DKind : Type where
  ||| ⋈ over the pairs (LATERAL).
  DInner : DKind
  ||| ⋉: the left rows for which the right side is non-empty (EXISTS).
  DSemi : DKind
  ||| ▷: the left rows for which the right side is empty (NOT EXISTS; stratified negation).
  DAnti : DKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| The right side holds exactly one row per left row (a lookup by key, a one-row aggregate); the builder proves it.
  DOne : DKind
=======
  ||| The left rows each marked with whether the right side is non-empty for it (EXISTS as a value): a rule's head
  ||| that states a test as a term.
  DMark : DKind
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| The left rows each marked with whether the right side is non-empty for it (EXISTS as a value): a rule's head
  ||| that states a test as a term.
  DMark : DKind
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The left rows each marked with whether the right side is non-empty for it (EXISTS as a value): a rule's head
  ||| that states a test as a term.
  DMark : DKind
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The left rows each marked with whether the right side is non-empty for it (EXISTS as a value): a rule's head
  ||| that states a test as a term.
  DMark : DKind
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq DKind where
  DInner == DInner = True
  DSemi == DSemi = True
  DAnti == DAnti = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  DOne == DOne = True
  _ == _ = False

||| A dependent join's output: the left heading for ⋉ and ▷, a projection over the pair for ⋈ and the one-row join.
public export
data DOut : DKind -> List Heading -> Heading -> Heading -> Heading -> Type where
  SemiOut : DOut DSemi cenv l r l
  AntiOut : DOut DAnti cenv l r l
  InnerOut : (hd : Heading) -> Proj (r :: l :: cenv) (attributes hd) -> DOut DInner cenv l r hd
  OneOut : (hd : Heading) -> Proj (r :: l :: cenv) (attributes hd) -> DOut DOne cenv l r hd

export
doutMask : DOut k cenv l r h -> ThinMask
doutMask (InnerOut _ p) = maskDrop 2 (projMask p)
doutMask (OneOut _ p) = maskDrop 2 (projMask p)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DMark == DMark = True
  _ == _ = False

||| A mark's row: its one boolean, whether the right side holds a row for the left row (row 0 of a mark's projection).
public export
markRow : {0 r : Roster} -> Heading r
markRow = MkHeading [MkAttribute (Positional 0 0) TyBool] Refl

||| A dependent join's output: the left heading for ⋉ and ▷, a projection over the pair for ⋈, over the mark and the left
||| row for a mark.
public export
data DOut : DKind -> List (Heading r) -> (Heading r) -> (Heading r) -> (Heading r) -> Type where
  SemiOut : DOut DSemi cenv l rh l
  AntiOut : DOut DAnti cenv l rh l
  InnerOut : (hd : (Heading r)) -> Proj {r} (rh :: l :: cenv) (attributes hd) -> DOut DInner cenv l rh hd
  MarkOut : (hd : (Heading r)) -> Proj {r} (Rel.markRow :: l :: cenv) (attributes hd) -> DOut DMark cenv l rh hd

export
doutMask : DOut k cenv l rh h -> ThinMask
doutMask (InnerOut _ p) = maskDrop 2 (projMask p)
doutMask (MarkOut _ p) = maskDrop 2 (projMask p)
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
doutMask _ = maskEmpty

------------------------------------------------------------------------------------------------------------------------
-- Relations
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A relational term. Build nodes with the smart constructors (`mkJoin`, ...): they compute the stored mask, and
||| `masksCorrect` checks every node's stored mask against its recomputation (the property the tests hold).
public export
data Rel : List Heading -> List Heading -> Heading -> Type where
  ||| One match region: π_head σ_selection (atom_1 ⋈ .. ⋈ atom_n), its head a set or a bag.
  Join : (hd : Heading) -> Atoms renv cenv out -> (selection : List (Expr out TyBool)) -> Proj out (attributes hd)
      -> SetOrBag -> (mask : ThinMask) -> Rel renv cenv hd
  ||| γ: one row per distinct grouping, its aggregates over the input rows of that grouping. With no grouping term it
  ||| is one row (the builder admits only aggregates defined on no row there: count).
  GroupBy : (hd : Heading) -> Rel renv cenv l -> Grouping (l :: cenv) (attributes hd) -> (mask : ThinMask)
         -> Rel renv cenv hd
  ||| The input in an order, then at most a limit of its rows.
  OrderLimit : OrderMode -> Rel renv cenv h -> OrderBy (h :: cenv) -> Limit cenv -> (mask : ThinMask) -> Rel renv cenv h
  ||| ∪ of at least two arms (a set union: the arms of a rule).
  FacetUnion : Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) -> (mask : ThinMask) -> Rel renv cenv h
  ||| μ: the least fixpoint of base ∪ recursive arm, the arm reading the rows so far as relation 0.
  Fix : Rel renv cenv h -> Rel (h :: renv) cenv h -> (mask : ThinMask) -> Rel renv cenv h
  ||| A relation bound once and read by the body as relation 0.
  Let : Rel renv cenv l -> Rel (l :: renv) cenv h -> (mask : ThinMask) -> Rel renv cenv h
  ||| A dependent join: the right side under the left row.
  DJoin : (k : DKind) -> Rel renv cenv l -> Rel renv (l :: cenv) r -> DOut k cenv l r h -> (mask : ThinMask)
       -> Rel renv cenv h

||| The correlation rows a term reads (stored, O(1)).
export
relMask : Rel renv cenv h -> ThinMask
relMask (Join _ _ _ _ _ m) = m
relMask (GroupBy _ _ _ m) = m
relMask (OrderLimit _ _ _ _ m) = m
relMask (FacetUnion _ _ _ m) = m
relMask (Fix _ _ m) = m
relMask (Let _ _ m) = m
relMask (DJoin _ _ _ _ m) = m

||| Whether a term reads the correlation row at a position (for a dependent join's right side, 0 is the left row).
export
readsOuter : Rel renv cenv h -> Nat -> Bool
readsOuter r n = maskHas (relMask r) n

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A node's stored mask: the correlation rows it reads, with an erased proof that it is `f`, its formula over the
||| node's own terms and its children's stored masks. Every node holds one, so every stored mask is its term's whole
||| mask by construction: reading it is O(1), and no stale mask is expressible.
public export
record MaskOf (0 f : ThinMask) where
  constructor MkMaskOf
  mask : ThinMask
  0 fresh : mask = f

||| The mask of a match region over its atoms, selection and head.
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
regionMask : Atoms renv cenv out -> List (Expr out TyBool) -> Proj out fs -> ThinMask
regionMask atoms sel hd =
  maskUnion (atomsMask atoms) (maskDrop (atomsCount atoms) (maskUnion (listMask sel) (projMask hd)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
mkJoin : (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) -> SetOrBag
      -> Rel renv cenv hd
mkJoin hd atoms sel p sb = Join hd atoms sel p sb (regionMask atoms sel p)

export
mkGroupBy : (hd : Heading) -> Rel renv cenv l -> Grouping (l :: cenv) (attributes hd) -> Rel renv cenv hd
mkGroupBy hd input g = GroupBy hd input g (maskUnion (relMask input) (maskDrop 1 (groupingMask g)))

export
mkOrderLimit : OrderMode -> Rel renv cenv h -> OrderBy (h :: cenv) -> Limit cenv -> Rel renv cenv h
mkOrderLimit md input o lim =
  OrderLimit md input o lim (maskUnion (relMask input) (maskUnion (maskDrop 1 (orderMask o)) (limitMask lim)))

export
mkFacetUnion : Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) -> Rel renv cenv h
mkFacetUnion a b rest = FacetUnion a b rest (maskUnions (relMask a :: relMask b :: map relMask rest))

export
mkFix : Rel renv cenv h -> Rel (h :: renv) cenv h -> Rel renv cenv h
mkFix base recursive = Fix base recursive (maskUnion (relMask base) (relMask recursive))

export
mkLet : Rel renv cenv l -> Rel (l :: renv) cenv h -> Rel renv cenv h
mkLet bound body = Let bound body (maskUnion (relMask bound) (relMask body))

export
mkDJoin : (k : DKind) -> Rel renv cenv l -> Rel renv (l :: cenv) r -> DOut k cenv l r h -> Rel renv cenv h
mkDJoin k left right out =
  DJoin k left right out (maskUnion (relMask left) (maskUnion (maskDrop 1 (relMask right)) (doutMask out)))

------------------------------------------------------------------------------------------------------------------------
-- The mask property
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| A term's mask recomputed from its leaves, ignoring every stored mask.
  export
  recomputeMask : Rel renv cenv h -> ThinMask
  recomputeMask (Join _ atoms sel p _ _) = regionMask atoms sel p
  recomputeMask (GroupBy _ input g _) = maskUnion (recomputeMask input) (maskDrop 1 (groupingMask g))
  recomputeMask (OrderLimit _ input o lim _) =
    maskUnion (recomputeMask input) (maskUnion (maskDrop 1 (orderMask o)) (limitMask lim))
  recomputeMask (FacetUnion a b rest _) = maskUnion (recomputeMask a) (maskUnion (recomputeMask b) (armsRecompute rest))
  recomputeMask (Fix base recursive _) = maskUnion (recomputeMask base) (recomputeMask recursive)
  recomputeMask (Let bound body _) = maskUnion (recomputeMask bound) (recomputeMask body)
  recomputeMask (DJoin _ left right out _) =
    maskUnion (recomputeMask left) (maskUnion (maskDrop 1 (recomputeMask right)) (doutMask out))

  armsRecompute : List (Rel renv cenv h) -> ThinMask
  armsRecompute [] = maskEmpty
  armsRecompute (a :: as) = maskUnion (recomputeMask a) (armsRecompute as)

-- A node's mask from its children's stored masks and its own terms: one node's work.
localMask : Rel renv cenv h -> ThinMask
localMask (Join _ atoms sel p _ _) = regionMask atoms sel p
localMask (GroupBy _ input g _) = maskUnion (relMask input) (maskDrop 1 (groupingMask g))
localMask (OrderLimit _ input o lim _) = maskUnion (relMask input) (maskUnion (maskDrop 1 (orderMask o)) (limitMask lim))
localMask (FacetUnion a b rest _) = maskUnions (relMask a :: relMask b :: map relMask rest)
localMask (Fix base arm _) = maskUnion (relMask base) (relMask arm)
localMask (Let bound body _) = maskUnion (relMask bound) (relMask body)
localMask (DJoin _ left right out _) = maskUnion (relMask left) (maskUnion (maskDrop 1 (relMask right)) (doutMask out))

mutual
  ||| Every node's stored mask equals its recomputation: the free-correlation property. Each node is checked against
  ||| its children's stored masks, which are checked in turn, so by induction every stored mask is its full
  ||| recomputation (`recomputeMask`), in one pass over the term.
  export
  masksCorrect : Rel renv cenv h -> Bool
  masksCorrect r = if relMask r == localMask r then childrenCorrect r else False

  childrenCorrect : Rel renv cenv h -> Bool
  childrenCorrect (Join _ _ _ _ _ _) = True
  childrenCorrect (GroupBy _ input _ _) = masksCorrect input
  childrenCorrect (OrderLimit _ input _ _ _) = masksCorrect input
  childrenCorrect (FacetUnion a b rest _) = if masksCorrect a then (if masksCorrect b then armsCorrect rest else False) else False
  childrenCorrect (Fix base recursive _) = if masksCorrect base then masksCorrect recursive else False
  childrenCorrect (Let bound body _) = if masksCorrect bound then masksCorrect body else False
  childrenCorrect (DJoin _ left right _ _) = if masksCorrect left then masksCorrect right else False

  armsCorrect : List (Rel renv cenv h) -> Bool
  armsCorrect [] = True
  armsCorrect (a :: as) = if masksCorrect a then armsCorrect as else False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mutual
  ||| A relational term. Each node stores its mask (`MaskOf`), its formula a function of its own terms and its
  ||| children's masks; the smart constructors (`mkJoin`, ...) compute it.
  public export
  data Rel : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
    ||| One match region: π_head σ_selection (atom_1 ⋈ .. ⋈ atom_n), its head a set or a bag.
    Join : (hd : (Heading r)) -> (atoms : Atoms {r} renv cenv out) -> (selection : List (Expr out TyBool))
        -> (p : Proj out (attributes hd)) -> SetOrBag -> MaskOf (regionMask atoms selection p) -> Rel renv cenv hd
    ||| γ: one row per distinct grouping, its aggregates over the input rows of that grouping. With no grouping term it
    ||| is one row (the builder admits only aggregates defined on no row there: count).
    GroupBy : (hd : (Heading r)) -> (input : Rel {r} renv cenv l) -> (g : Grouping (l :: cenv) (attributes hd))
           -> MaskOf (maskUnion (relMask input) (maskDrop 1 (groupingMask g))) -> Rel renv cenv hd
    ||| The input in an order, then at most a limit of its rows.
    OrderLimit : (input : Rel renv cenv h) -> (spec : OrderSpec cenv h)
              -> MaskOf (maskUnion (relMask input) (specMask spec)) -> Rel renv cenv h
    ||| ∪ of at least two arms (a set union: the arms of a rule).
    FacetUnion : (a : Rel renv cenv h) -> (b : Rel renv cenv h) -> (rest : List (Rel renv cenv h))
              -> MaskOf (maskUnions (relMask a :: relMask b :: relMasks rest)) -> Rel renv cenv h
    ||| μ: the least fixpoint of base ∪ recursive arm, the arm reading the rows so far as relation 0.
    Fix : (base : Rel renv cenv h) -> (arm : Rel (h :: renv) cenv h)
       -> MaskOf (maskUnion (relMask base) (relMask arm)) -> Rel renv cenv h
    ||| A relation bound once and read by the body as relation 0.
    Let : (bound : Rel renv cenv l) -> (body : Rel (l :: renv) cenv h)
       -> MaskOf (maskUnion (relMask bound) (relMask body)) -> Rel renv cenv h
    ||| A dependent join: the right side under the left row.
    DJoin : (k : DKind) -> (left : Rel renv cenv l) -> (right : Rel renv (l :: cenv) rh) -> (out : DOut k cenv l rh h)
         -> MaskOf (maskUnion (relMask left) (maskUnion (maskDrop 1 (relMask right)) (doutMask out)))
         -> Rel renv cenv h

  ||| The correlation rows a term reads (stored, O(1)).
  public export
  relMask : Rel renv cenv h -> ThinMask
  relMask (Join _ _ _ _ _ m) = m.mask
  relMask (GroupBy _ _ _ m) = m.mask
  relMask (OrderLimit _ _ m) = m.mask
  relMask (FacetUnion _ _ _ m) = m.mask
  relMask (Fix _ _ m) = m.mask
  relMask (Let _ _ m) = m.mask
  relMask (DJoin _ _ _ _ m) = m.mask

  ||| The masks of a list of terms, in order.
  public export
  relMasks : List (Rel renv cenv h) -> List ThinMask
  relMasks [] = []
  relMasks (q :: qs) = relMask q :: relMasks qs

||| A mask of formula f, computed (what every smart constructor stores).
public export
freshMask : (f : ThinMask) -> MaskOf f
freshMask f = MkMaskOf f Refl

-- A stored mask moved to an equal formula (a child replaced by one of the same mask).
moved : MaskOf f -> (0 same : f = g) -> MaskOf g
moved (MkMaskOf m prf) same = MkMaskOf m (trans prf same)

public export
mkJoin : (hd : (Heading r)) -> Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) -> SetOrBag
      -> Rel renv cenv hd
mkJoin hd atoms sel p sb = Join hd atoms sel p sb (freshMask _)

public export
mkGroupBy : (hd : (Heading r)) -> Rel {r} renv cenv l -> Grouping (l :: cenv) (attributes hd) -> Rel renv cenv hd
mkGroupBy hd input g = GroupBy hd input g (freshMask _)

public export
mkOrderLimit : Rel renv cenv h -> OrderSpec cenv h -> Rel renv cenv h
mkOrderLimit input spec = OrderLimit input spec (freshMask _)

public export
mkFacetUnion : Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) -> Rel renv cenv h
mkFacetUnion a b rest = FacetUnion a b rest (freshMask _)

public export
mkFix : Rel renv cenv h -> Rel (h :: renv) cenv h -> Rel renv cenv h
mkFix base recursive = Fix base recursive (freshMask _)

public export
mkLet : Rel renv cenv l -> Rel (l :: renv) cenv h -> Rel renv cenv h
mkLet bound body = Let bound body (freshMask _)

public export
mkDJoin : (k : DKind) -> Rel renv cenv l -> Rel renv  (l :: cenv) rh -> DOut k cenv l rh h -> Rel renv cenv h
mkDJoin k left right out = DJoin k left right out (freshMask _)

||| A term's rows by its form: a set (a set-headed region, an aggregation, a union, a recursion; an order and limit, a
||| let body or an existence test over a set) or a bag. Public, so a closed term's form reduces.
public export
rowsOf : Rel renv cenv h -> SetOrBag
rowsOf (Join _ _ _ _ sb _)      = sb
rowsOf (GroupBy _ _ _ _)        = SetHead
rowsOf (FacetUnion _ _ _ _)     = SetHead
rowsOf (Fix _ _ _)              = SetHead
rowsOf (OrderLimit input _ _)   = rowsOf input
rowsOf (Let _ body _)           = rowsOf body
rowsOf (DJoin DSemi left _ _ _) = rowsOf left
rowsOf (DJoin DAnti left _ _ _) = rowsOf left
rowsOf (DJoin DInner _ _ _ _)   = BagHead
rowsOf (DJoin DMark _ _ _ _)    = BagHead

||| A relation its form proves a set (`rowsOf` is SetHead): what a rule that aggregates binds a query it reads as, so
||| its aggregate reads each of that query's rows once. A bag (a region keeping one row per binding) has no SetRel: its
||| proof would be `BagHead = SetHead`.
public export
record SetRel {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (h : Heading r) where
  constructor MkSetRel
  setRel : Rel renv cenv h
  0 isSet : rowsOf setRel = SetHead

||| A set bound once and read by the body as relation 0 (an aggregating rule's bound query): only a SetRel is bound so.
public export
mkSetLet : SetRel renv cenv l -> Rel (l :: renv) cenv h -> Rel renv cenv h
mkSetLet bound body = mkLet bound.setRel body

------------------------------------------------------------------------------------------------------------------------
-- Parameters read
------------------------------------------------------------------------------------------------------------------------

||| A parameter a term reads: a scalar parameter by its key (KParam, its name and type), or a relation parameter's rows.
public export
data ParamRead : (0 r : Roster) -> Type where
  ReadsScalar : ExprKey r -> ParamRead r
  ReadsRows : RowsSource -> ParamRead r

export
Eq (ParamRead r) where
  ReadsScalar a == ReadsScalar b = a == b
  ReadsRows a == ReadsRows b = a == b
  _ == _ = False

builtinParams : Builtin {r} ctx f -> List (ExprKey r)
builtinParams (BRest t s) = exprParams t ++ exprParams s
builtinParams (BSplit t _) = exprParams t
builtinParams (BSplitLast t _) = exprParams t
builtinParams (BTokens t) = exprParams t
builtinParams (BSeries l h) = exprParams l ++ exprParams h
builtinParams (BSumArm _ c _ _) = exprParams c

atomParams : Atom {r} renv cenv h -> List (ParamRead r)
atomParams (AtomRows src@(RowsOfParam _) _) = [ReadsRows src]
atomParams (AtomCall _ _ args) = map ReadsScalar (namedParams args)
atomParams _ = []

atomsParams : Atoms {r} renv cenv out -> List (ParamRead r)
atomsParams AtomsNil = []
atomsParams (AtomsSnoc rest a) = atomsParams rest ++ atomParams a
atomsParams (AtomsBuiltin rest b _) = atomsParams rest ++ map ReadsScalar (builtinParams b)

groupingParams : Grouping {r} ctx fs -> List (ExprKey r)
groupingParams GroupNil = []
groupingParams (GroupKey e rest) = exprParams e ++ groupingParams rest
groupingParams (GroupAgg _ e _ rest) = exprParams e ++ groupingParams rest

orderKeyParams : OrderKey {r} ctx -> List (ExprKey r)
orderKeyParams (MkOrderKey e _) = exprParams e

limitParams : Limit {r} cenv -> List (ExprKey r)
limitParams Unlimited = []
limitParams (LimitTo n) = exprParams n

specParams : OrderSpec {r} cenv h -> List (ExprKey r)
specParams spec = concatMap orderKeyParams ((specOrder spec).firstKey :: (specOrder spec).laterKeys) ++ limitParams (specLimit spec)

doutParams : DOut {r} k cenv l rh h -> List (ExprKey r)
doutParams (InnerOut _ p) = projParams p
doutParams _ = []

mutual
  ||| Every parameter a term reads, at any depth, repeats kept: a scalar parameter a term of it reads (`EParam`,
  ||| ReadsScalar), a relation parameter an atom of it reads (`AtomRows (RowsOfParam p)`, ReadsRows). A statement binds
  ||| exactly these of its program's parameters (Plan.Catalogue): one it binds and does not read is a `$n` no term of it types.
  export
  relParams : Rel {r} renv cenv h -> List (ParamRead r)
  relParams (Join _ atoms sel p _ _) = atomsParams atoms ++ map ReadsScalar (listParams sel ++ projParams p)
  relParams (GroupBy _ input g _) = relParams input ++ map ReadsScalar (groupingParams g)
  relParams (OrderLimit input spec _) = relParams input ++ map ReadsScalar (specParams spec)
  relParams (FacetUnion a b rest _) = relParams a ++ relParams b ++ relsParams rest
  relParams (Fix base arm _) = relParams base ++ relParams arm
  relParams (Let bound body _) = relParams bound ++ relParams body
  relParams (DJoin _ left right out _) = relParams left ++ relParams right ++ map ReadsScalar (doutParams out)

  relsParams : List (Rel {r} renv cenv h) -> List (ParamRead r)
  relsParams [] = []
  relsParams (q :: qs) = relParams q ++ relsParams qs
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
-- Let uses
------------------------------------------------------------------------------------------------------------------------

||| How often a term reads a let-bound relation.
public export
data Uses : Type where
  Unused : Uses
  Once : Uses
  Many : Uses

addUses : Uses -> Uses -> Uses
addUses Unused u = u
addUses u Unused = u
addUses _ _ = Many

atomUses : Nat -> Atom renv cenv h -> Uses
atomUses n (AtomLet _ ix) = if letPos ix == n then Once else Unused
atomUses _ _ = Unused

atomsUses : Nat -> Atoms renv cenv out -> Uses
atomsUses _ AtomsNil = Unused
atomsUses n (AtomsSnoc rest a) = addUses (atomsUses n rest) (atomUses n a)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
atomsUses n (AtomsBuiltin rest _ hd) = atomsUses n rest
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
atomsUses n (AtomsBuiltin rest _ hd) = atomsUses n rest
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
atomsUses n (AtomsBuiltin rest _ hd) = atomsUses n rest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
atomsUses n (AtomsBuiltin rest _ hd) = atomsUses n rest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

mutual
  ||| How often a term reads the relation at a position of its relation environment (a read inside a fixpoint's recursive arm
  ||| counts as many: the arm runs once per iteration).
  export
  usesOf : Nat -> Rel renv cenv h -> Uses
  usesOf n (Join _ atoms _ _ _ _) = atomsUses n atoms
  usesOf n (GroupBy _ input _ _) = usesOf n input
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  usesOf n (OrderLimit _ input _ _ _) = usesOf n input
=======
  usesOf n (OrderLimit input _ _) = usesOf n input
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  usesOf n (OrderLimit input _ _) = usesOf n input
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  usesOf n (OrderLimit input _ _) = usesOf n input
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  usesOf n (OrderLimit input _ _) = usesOf n input
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  usesOf n (FacetUnion a b rest _) = addUses (usesOf n a) (addUses (usesOf n b) (armsUses n rest))
  usesOf n (Fix base recursive _) = addUses (usesOf n base) (manyIfUsed (usesOf (S n) recursive))
  usesOf n (Let bound body _) = addUses (usesOf n bound) (usesOf (S n) body)
  usesOf n (DJoin _ left right _ _) = addUses (usesOf n left) (manyIfUsed (usesOf n right))

  armsUses : Nat -> List (Rel renv cenv h) -> Uses
  armsUses _ [] = Unused
  armsUses n (a :: as) = addUses (usesOf n a) (armsUses n as)

  manyIfUsed : Uses -> Uses
  manyIfUsed Unused = Unused
  manyIfUsed _ = Many

||| How often a let's body reads its binding.
export
letUses : Rel (l :: renv) cenv h -> Uses
letUses body = usesOf Z body

------------------------------------------------------------------------------------------------------------------------
-- Nested results
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| A result's type: a flat heading and, per nested relation, its name, its cardinality and its own result type.
  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  data OutTy : Type where
    OutNode : Heading -> List OutChild -> OutTy

  public export
  data OutChild : Type where
    MkOutChild : (childName : String) -> Cardinality -> OutTy -> OutChild
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  data OutTy : (0 r : Roster) -> Type where
    OutNode : (Heading r) -> List (OutChild r) -> (OutTy r)

  public export
  data OutChild : (0 r : Roster) -> Type where
    MkOutChild : (childName : String) -> Cardinality -> (OutTy r) -> (OutChild r)

||| A column of a heading a result is ordered by, and its direction.
public export
data ColOrder : (Heading r) -> Type where
  MkColOrder : {tp : (ScalarTy r)} -> ColIx {r} h tp -> Direction -> ColOrder h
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

||| The order a result leaves the database in: its result key ascending (the canonical order; the key is the analysis'
||| to find), or the columns its author stated, completed by the result key so ties never decide a position.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ResultOrder : Type where
  ByResultKey : ResultOrder
  ByColumns : List (Nat, Direction) -> ResultOrder
=======
data ResultOrder : (Heading r) -> Type where
  ByResultKey : ResultOrder h
  ByColumns : NonEmpty (ColOrder h) -> ResultOrder h
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ResultOrder : (Heading r) -> Type where
  ByResultKey : ResultOrder h
  ByColumns : NonEmpty (ColOrder h) -> ResultOrder h
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ResultOrder : (Heading r) -> Type where
  ByResultKey : ResultOrder h
  ByColumns : NonEmpty (ColOrder h) -> ResultOrder h
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ResultOrder : (Heading r) -> Type where
  ByResultKey : ResultOrder h
  ByColumns : NonEmpty (ColOrder h) -> ResultOrder h
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

mutual
  ||| A query in nested-relational normal form: one relation per nesting depth of its result type, each child a
  ||| dependent join of its parent's row (the child's relation reads the parent row as correlation row 0). A `Many`
  ||| child is ordered by its canonical order (tie-broken by its key); a `One` child holds exactly one row per parent
  ||| row, which the builder proves.
  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  data NestedPlan : List Heading -> List Heading -> OutTy -> Type where
    MkNestedPlan : (root : Rel renv cenv h) -> ResultOrder -> Children renv (h :: cenv) cs
                -> NestedPlan renv cenv (OutNode h cs)

  public export
  data Children : List Heading -> List Heading -> List OutChild -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  data NestedPlan : List (Heading r) -> List (Heading r) -> (OutTy r) -> Type where
    MkNestedPlan : (root : Rel renv cenv h) -> ResultOrder h -> Children renv (h :: cenv) cs
                -> NestedPlan renv cenv (OutNode h cs)

  public export
  data Children : List (Heading r) -> List (Heading r) -> List (OutChild r) -> Type where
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
    NoChildren : Children renv ctx []
    Child : (childName : String) -> (card : Cardinality) -> NestedPlan renv ctx t -> Children renv ctx cs
         -> Children renv ctx (MkOutChild childName card t :: cs)

------------------------------------------------------------------------------------------------------------------------
-- Region views (for the congruence closure)
------------------------------------------------------------------------------------------------------------------------

||| What an atom reads, for the closure: a catalogue relation (two occurrences of one relation have one identity), a
||| let-bound relation (identified by its environment position), a rows parameter, a constant relation or a call.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data AtomIdentity : Type where
  OfRelation : QualName -> AtomIdentity
  OfLet : Nat -> AtomIdentity
  OfRows : String -> AtomIdentity
  ||| A constant relation, by the canonical key of its rows (two equal constant relations are one), and how many rows
  ||| it lists.
  OfValues : (rowsKey : String) -> (rows : Nat) -> AtomIdentity
  ||| A call, by its function and the canonical key of its arguments.
  OfCall : (fn : String) -> (argsKey : String) -> AtomIdentity
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data AtomIdentity : (0 r : Roster) -> Type where
  OfRelation : QualName -> (AtomIdentity r)
  ||| A derived relation, by its name (two reads of one derived relation have one identity).
  OfDerived : QualName -> (AtomIdentity r)
  OfLet : Nat -> (AtomIdentity r)
  OfRows : RowsSource -> (AtomIdentity r)
  ||| A constant relation, by its rows (two equal constant relations are one); its row count is their length.
  OfValues : List (List Literal) -> (AtomIdentity r)
  ||| A call, by its function and its arguments' keys.
  OfCall : (fn : String) -> List (NamedKey r) -> (AtomIdentity r)
  ||| A set-returning builtin's rows, by its atom's place in its region: two builtins are never one atom.
  OfBuiltin : (atom : Nat) -> (AtomIdentity r)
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

||| One atom of a region view: its identity, its arity and its declared keys (attribute positions; none for an atom
||| that declares none).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record ViewAtom where
  constructor MkViewAtom
  identity : AtomIdentity
=======
record ViewAtom (0 r : Roster) where
  constructor MkViewAtom
  identity : (AtomIdentity r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record ViewAtom (0 r : Roster) where
  constructor MkViewAtom
  identity : (AtomIdentity r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record ViewAtom (0 r : Roster) where
  constructor MkViewAtom
  identity : (AtomIdentity r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record ViewAtom (0 r : Roster) where
  constructor MkViewAtom
  identity : (AtomIdentity r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  arity : Nat
  declaredKeys : List (NonEmpty Nat)

||| A scalar term of a region as the closure reads it. `ViewSlot atom col`: attribute `col` of the region's atom
||| `atom` (0-based in the rule's order); `ViewOuter row col`: an attribute of correlation row `row` (fixed for one
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| evaluation of the region); `ViewApp` an immutable application by its canonical function key; every other term is
||| opaque, identified by its canonical key (`ViewOpaque`), so equal opaque terms still meet in one class.
public export
data ViewTerm : Type where
  ViewSlot : (atom : Nat) -> (col : Nat) -> ViewTerm
  ViewOuter : (row : Nat) -> (col : Nat) -> ViewTerm
  ||| A literal by its key, and whether that key is its value's class (`litKeyCanonical`).
  ViewConst : (constKey : String) -> (canonical : Bool) -> ViewTerm
  ViewParam : (name : String) -> (tyKey : String) -> ViewTerm
  ViewClaim : (claims : String) -> (field : String) -> ViewTerm
  ViewApp : (fn : String) -> List ViewTerm -> ViewTerm
  ViewOpaque : (key : String) -> ViewTerm
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| evaluation of the region); `ViewApp` an application of an immutable function congruent under `=`, by its function
||| and its arguments' views; every other term is opaque, by its key (`ViewOpaque`), so equal opaque terms still meet
||| in one class.
public export
data ViewTerm : (0 r : Roster) -> Type where
  ViewSlot : (atom : Nat) -> (col : Nat) -> (ViewTerm r)
  ViewOuter : (row : Nat) -> (col : Nat) -> (ViewTerm r)
  ||| A literal at its type, and what its key identifies there.
  ViewConst : LitIdentity -> (ScalarTy r) -> Literal -> (ViewTerm r)
  ViewParam : (name : String) -> (ScalarTy r) -> (ViewTerm r)
  ViewClaim : (ClaimSpec r) -> (ViewTerm r)
  ViewApp : (f : (ScalarFn r)) -> (0 immutable : fnStability f = IsImmutable) -> (0 congruent : fnCongruence f = Congruent)
         -> List (ViewTerm r) -> (ViewTerm r)
  ViewOpaque : (ExprKey r) -> (ViewTerm r)

viewTag : (ViewTerm r) -> Nat
viewTag (ViewSlot _ _) = 0
viewTag (ViewOuter _ _) = 1
viewTag (ViewConst _ _ _) = 2
viewTag (ViewParam _ _) = 3
viewTag (ViewClaim _) = 4
viewTag (ViewApp _ _ _ _) = 5
viewTag (ViewOpaque _) = 6

identityRank : LitIdentity -> Nat
identityRank ValueClass = 0
identityRank SpellingOnly = 1


mutual
  ||| The structural order of view terms: by constructor, then by each part in order.
  export
  viewCompare : (ViewTerm r) -> (ViewTerm r) -> Ordering
  viewCompare (ViewSlot a c) (ViewSlot b d) = thenCompare (compare a b) (compare c d)
  viewCompare (ViewOuter r c) (ViewOuter s d) = thenCompare (compare r s) (compare c d)
  viewCompare (ViewConst i t v) (ViewConst j u w) =
    thenCompare (compare (identityRank i) (identityRank j)) (thenCompare (compare t u) (compare v w))
  viewCompare (ViewParam n t) (ViewParam m u) = thenCompare (compare n m) (compare t u)
  viewCompare (ViewClaim c) (ViewClaim d) =
    thenCompare (compare (claimDeclaration c) (claimDeclaration d)) (compare (claimField c) (claimField d))
  viewCompare (ViewApp f _ _ as) (ViewApp g _ _ bs) = thenCompare (compare f g) (viewsCompare as bs)
  viewCompare (ViewOpaque k) (ViewOpaque l) = compare k l
  viewCompare x y = compare (viewTag x) (viewTag y)

  viewsCompare : List (ViewTerm r) -> List (ViewTerm r) -> Ordering
  viewsCompare [] [] = EQ
  viewsCompare [] (_ :: _) = LT
  viewsCompare (_ :: _) [] = GT
  viewsCompare (x :: xs) (y :: ys) = thenCompare (viewCompare x y) (viewsCompare xs ys)

export
Eq (ViewTerm r) where
  x == y = viewCompare x y == EQ

export
Ord (ViewTerm r) where
  compare = viewCompare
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

||| A match region as the closure reads it: its atoms, the equalities its selection states (each conjunct, nested conjunctions flattened,
||| that is an equality of two terms of one type), and the terms its head mentions.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record RegionView where
  constructor MkRegionView
  viewAtoms : List ViewAtom
  equalities : List (ViewTerm, ViewTerm)
  mentioned : List ViewTerm

viewAtom : Atom renv cenv h -> ViewAtom
viewAtom (AtomRel (MkRelRef q hd ks)) = MkViewAtom (OfRelation q) (length (attributes hd)) (neToList ks)
viewAtom (AtomLet hd ix) = MkViewAtom (OfLet (letPos ix)) (length (attributes hd)) []
viewAtom (AtomRows p hd) = MkViewAtom (OfRows p) (length (attributes hd)) []
viewAtom (AtomValues hd rows) =
  MkViewAtom (OfValues (fastConcat (map (literalsKey . litRowLiterals) rows)) (length rows)) (length (attributes hd)) []
viewAtom (AtomCall fn hd args) = MkViewAtom (OfCall fn (namedArgsKey args)) (length (attributes hd)) []

viewAtoms : Atoms renv cenv out -> List ViewAtom
viewAtoms atoms = reverse (go atoms)
  where
    go : Atoms renv cenv o -> List ViewAtom
    go AtomsNil = []
    go (AtomsSnoc rest a) = viewAtom a :: go rest

-- Rows below n are the region's atoms (row n - 1 - i is atom i); rows at n and above are correlation rows.
viewCol : (n : Nat) -> Nat -> Nat -> ViewTerm
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record RegionView (0 r : Roster) where
  constructor MkRegionView
  viewAtoms : List (ViewAtom r)
  equalities : List ((ViewTerm r), (ViewTerm r))
  mentioned : List (ViewTerm r)

||| One atom as the closure reads it.
export
viewAtom : Atom {r} renv cenv h -> (ViewAtom r)
viewAtom (AtomRel (MkRelRef q hd ks _)) = MkViewAtom (OfRelation q) (length (attributes hd)) (neToList ks)
viewAtom (AtomDerived (MkDerivedRef q hd ks)) = MkViewAtom (OfDerived q) (length (attributes hd)) (neToList ks)
viewAtom (AtomLet hd ix) = MkViewAtom (OfLet (letPos ix)) (length (attributes hd)) []
viewAtom (AtomRows p hd) = MkViewAtom (OfRows p) (length (attributes hd)) []
viewAtom (AtomValues hd rows) = MkViewAtom (OfValues (map litRowLiterals rows)) (length (attributes hd)) []
viewAtom (AtomCall fn hd args) = MkViewAtom (OfCall fn (namedKeys args)) (length (attributes hd)) []

||| The atoms of a region as the closure reads them, in rule order.
export
viewAtoms : Atoms {r} renv cenv out -> List (ViewAtom r)
viewAtoms atoms = reverse (go atoms)
  where
    go : Atoms {r} renv cenv o -> List (ViewAtom r)
    go AtomsNil = []
    go (AtomsSnoc rest a) = viewAtom a :: go rest
    go (AtomsBuiltin rest b hd) = MkViewAtom (OfBuiltin (atomsCount rest)) (builtinArity b) [] :: go rest

-- Rows below n are the region's atoms (row n - 1 - i is atom i); rows at n and above are correlation rows.
viewCol : (n : Nat) -> Nat -> Nat -> (ViewTerm r)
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
viewCol n row col = if row < n then ViewSlot (minus (minus n row) 1) col else ViewOuter (minus row n) col

mutual
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  viewTerm : (n : Nat) -> Expr ctx tp -> ViewTerm
  viewTerm n (ECol r c) = viewCol n (rowPos r) (colPos c)
  viewTerm _ (ELit t v) = ViewConst (litKey t v) (litKeyCanonical t v)
  viewTerm _ (EParam nm t) = ViewParam nm (scalarTyKey t)
  viewTerm _ (EClaim c f _) = ViewClaim c f
  -- Congruence closure relates an application by its arguments only where the function is immutable and congruent
  -- under `=` (Registry.fnCongruence): `a = b` says nothing of `a::text` and `b::text` when a is 1.0 and b 1.00.
  viewTerm n e@(EApply f as) = case (fnVolatility f, fnCongruence f) of
    (Immutable, Congruent) => ViewApp (fnKey f) (viewArgs n as)
    _ => ViewOpaque (exprKey e)
  viewTerm _ e = ViewOpaque (exprKey e)

  viewArgs : (n : Nat) -> Args ctx ts -> List ViewTerm
  viewArgs _ ArgNil = []
  viewArgs n (ArgCons x xs) = viewTerm n x :: viewArgs n xs

-- An equality conjunct: the registry's `=` at one type.
isEquality : ScalarFn -> Bool
isEquality (FnCompare CmpEq _) = True
isEquality _ = False

equalityOf : (n : Nat) -> Expr ctx tp -> Lookup (ViewTerm, ViewTerm)
equalityOf n (EApply f as) = if isEquality f
  then (case viewArgs n as of
          [a, b] => Found (a, b)
          _ => Missing)
  else Missing
equalityOf _ _ = Missing

equalitiesOf : (n : Nat) -> List (Expr ctx TyBool) -> List (ViewTerm, ViewTerm)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  viewTerm : (n : Nat) -> Expr {r} ctx tp -> (ViewTerm r)
  viewTerm n (ECol r c) = viewCol n (rowPos r) (colPos c)
  viewTerm _ (ELit t v) = ViewConst (litIdentity t v) t v
  viewTerm _ (EParam nm t) = ViewParam nm t
  viewTerm _ (EClaim c) = ViewClaim c
  -- Congruence closure relates an application by its arguments only where the function is immutable and congruent
  -- under `=` (Registry.fnCongruence): `a = b` says nothing of `a::text` and `b::text` when a is 1.0 and b 1.00.
  viewTerm n e@(EApply f as) with (fnStability f) proof immutable
    _ | IsStable _ = ViewOpaque (exprKey e)
    _ | IsImmutable with (fnCongruence f) proof congruent
      _ | Congruent = ViewApp f immutable congruent (viewArgs n as)
      _ | ObservesRepresentation = ViewOpaque (exprKey e)
  viewTerm _ e = ViewOpaque (exprKey e)

  viewArgs : (n : Nat) -> Args {r} ctx ts -> List (ViewTerm r)
  viewArgs _ ArgNil = []
  viewArgs n (ArgCons x xs) = viewTerm n x :: viewArgs n xs

||| A conjunct read as an equality: the registry's `=` at one type with its two operands, or another conjunct.
public export
data EqualityRead : List (Heading r) -> Type where
  EqualityOf    : {0 t : (ScalarTy r)} -> Expr {r} ctx t -> Expr ctx t -> EqualityRead ctx
  NotAnEquality : EqualityRead ctx

||| A conjunct read as an equality (the closure's input, read here where the registry's signatures reduce).
export
equalityRead : Expr ctx tp -> EqualityRead ctx
equalityRead (EApply (FnCompare CmpEq _) (ArgCons a (ArgCons b ArgNil))) = EqualityOf a b
equalityRead _ = NotAnEquality

||| A conjunct read as an order comparison (`<`, `<=`, `>`, `>=` at one type: a range one operand bounds the other
||| by), with its two operands, or another conjunct.
public export
data ComparisonRead : List (Heading r) -> Type where
  ComparisonOf    : {0 t : (ScalarTy r)} -> Expr {r} ctx t -> Expr ctx t -> ComparisonRead ctx
  NotAComparison : ComparisonRead ctx

||| A conjunct read as an order comparison (Analysis.Closure's ranges, a seek's range), read here where the
||| registry's signatures reduce.
export
comparisonRead : Expr ctx tp -> ComparisonRead ctx
comparisonRead (EApply (FnCompare CmpLt _) (ArgCons a (ArgCons b ArgNil))) = ComparisonOf a b
comparisonRead (EApply (FnCompare CmpLe _) (ArgCons a (ArgCons b ArgNil))) = ComparisonOf a b
comparisonRead (EApply (FnCompare CmpGt _) (ArgCons a (ArgCons b ArgNil))) = ComparisonOf a b
comparisonRead (EApply (FnCompare CmpGe _) (ArgCons a (ArgCons b ArgNil))) = ComparisonOf a b
comparisonRead _ = NotAComparison

-- An equality conjunct: the registry's `=` at one type, its two operands.
equalityOf : (n : Nat) -> Expr {r} ctx tp -> Lookup ((ViewTerm r), (ViewTerm r))
equalityOf n (EApply (FnCompare CmpEq _) (ArgCons a (ArgCons b ArgNil))) = Found (viewTerm n a, viewTerm n b)
equalityOf _ _ = Missing

equalitiesOf : (n : Nat) -> List (Expr {r} ctx TyBool) -> List ((ViewTerm r), (ViewTerm r))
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
equalitiesOf _ [] = []
equalitiesOf n (c :: cs) = case equalityOf n c of
  Found eq => eq :: equalitiesOf n cs
  Missing => equalitiesOf n cs

||| The view terms of a projection's terms, in attribute order.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
projViewTerms : (n : Nat) -> Proj ctx fs -> List ViewTerm
=======
projViewTerms : (n : Nat) -> Proj {r} ctx fs -> List (ViewTerm r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
projViewTerms : (n : Nat) -> Proj {r} ctx fs -> List (ViewTerm r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
projViewTerms : (n : Nat) -> Proj {r} ctx fs -> List (ViewTerm r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
projViewTerms : (n : Nat) -> Proj {r} ctx fs -> List (ViewTerm r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
projViewTerms _ ProjNil = []
projViewTerms n (ProjCons e rest) = viewTerm n e :: projViewTerms n rest

||| The region view of a match region's parts (the closure's input).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
regionView : Atoms renv cenv out -> List (Expr out TyBool) -> Proj out fs -> RegionView
=======
regionView : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (RegionView r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
regionView : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (RegionView r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
regionView : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (RegionView r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
regionView : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (RegionView r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
regionView atoms sel p =
  let n = atomsCount atoms in
  MkRegionView (viewAtoms atoms) (equalitiesOf n (concatMap conjuncts sel)) (projViewTerms n p)

------------------------------------------------------------------------------------------------------------------------
-- Moving terms from one correlation context to another
------------------------------------------------------------------------------------------------------------------------

thinAtom : Thin c c' -> Atom renv c h -> Atom renv c' h
thinAtom _ (AtomRel ref) = AtomRel ref
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
thinAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
thinAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
thinAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
thinAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
thinAtom _ (AtomLet hd ix) = AtomLet hd ix
thinAtom _ (AtomRows p hd) = AtomRows p hd
thinAtom _ (AtomValues hd rows) = AtomValues hd rows
thinAtom t (AtomCall fn hd args) = AtomCall fn hd (thinNamed t args)

-- A region's atoms moved to a larger correlation context, with the thinning lifted over the region's own rows.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ThinnedAtoms : List Heading -> List Heading -> List Heading -> Type where
=======
data ThinnedAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ThinnedAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ThinnedAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ThinnedAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MkThinnedAtoms : Atoms renv c' out' -> Thin out out' -> ThinnedAtoms renv c' out

thinAtoms : Thin c c' -> Atoms renv c out -> ThinnedAtoms renv c' out
thinAtoms t AtomsNil = MkThinnedAtoms AtomsNil t
thinAtoms t (AtomsSnoc rest a) = case thinAtoms t rest of
  MkThinnedAtoms rest' tl => MkThinnedAtoms (AtomsSnoc rest' (thinAtom t a)) (Keep tl)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
thinAtoms t (AtomsBuiltin rest b hd) = case thinAtoms t rest of
  MkThinnedAtoms rest' tl => MkThinnedAtoms (AtomsBuiltin rest' (thinBuiltin tl b) hd) (Keep tl)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
thinAtoms t (AtomsBuiltin rest b hd) = case thinAtoms t rest of
  MkThinnedAtoms rest' tl => MkThinnedAtoms (AtomsBuiltin rest' (thinBuiltin tl b) hd) (Keep tl)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
thinAtoms t (AtomsBuiltin rest b hd) = case thinAtoms t rest of
  MkThinnedAtoms rest' tl => MkThinnedAtoms (AtomsBuiltin rest' (thinBuiltin tl b) hd) (Keep tl)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
thinAtoms t (AtomsBuiltin rest b hd) = case thinAtoms t rest of
  MkThinnedAtoms rest' tl => MkThinnedAtoms (AtomsBuiltin rest' (thinBuiltin tl b) hd) (Keep tl)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

thinGrouping : Thin xs ys -> Grouping xs fs -> Grouping ys fs
thinGrouping _ GroupNil = GroupNil
thinGrouping t (GroupKey e rest) = GroupKey (thinExpr t e) (thinGrouping t rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
thinGrouping t (GroupAgg fn (MkAnyExpr tp e) rest) = GroupAgg fn (MkAnyExpr tp (thinExpr t e)) (thinGrouping t rest)
=======
thinGrouping t (GroupAgg fn e ty rest) = GroupAgg fn (thinExpr t e) ty (thinGrouping t rest)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
thinGrouping t (GroupAgg fn e ty rest) = GroupAgg fn (thinExpr t e) ty (thinGrouping t rest)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
thinGrouping t (GroupAgg fn e ty rest) = GroupAgg fn (thinExpr t e) ty (thinGrouping t rest)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
thinGrouping t (GroupAgg fn e ty rest) = GroupAgg fn (thinExpr t e) ty (thinGrouping t rest)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

thinOrder : Thin xs ys -> OrderBy xs -> OrderBy ys
thinOrder t (MkOrderBy k ks) = MkOrderBy (thinKey k) (map thinKey ks)
  where
    thinKey : OrderKey xs -> OrderKey ys
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    thinKey (MkOrderKey (MkAnyExpr tp e) d) = MkOrderKey (MkAnyExpr tp (thinExpr t e)) d
=======
    thinKey (MkOrderKey e d) = MkOrderKey (thinExpr t e) d
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    thinKey (MkOrderKey e d) = MkOrderKey (thinExpr t e) d
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    thinKey (MkOrderKey e d) = MkOrderKey (thinExpr t e) d
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    thinKey (MkOrderKey e d) = MkOrderKey (thinExpr t e) d
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

thinLimit : Thin xs ys -> Limit xs -> Limit ys
thinLimit _ Unlimited = Unlimited
thinLimit t (LimitTo e) = LimitTo (thinExpr t e)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
thinDOut : Thin c c' -> DOut k c l r h -> DOut k c' l r h
thinDOut _ SemiOut = SemiOut
thinDOut _ AntiOut = AntiOut
thinDOut t (InnerOut hd p) = InnerOut hd (thinProj (Keep (Keep t)) p)
thinDOut t (OneOut hd p) = OneOut hd (thinProj (Keep (Keep t)) p)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
thinSpec : Thin xs ys -> OrderSpec xs h -> OrderSpec ys h
thinSpec t (ExactOrder o lim) = ExactOrder (thinOrder (Keep t) o) (thinLimit t lim)
thinSpec t (NearestFirst o n) = NearestFirst (thinOrder (Keep t) o) (thinExpr t n)

thinDOut : Thin c c' -> DOut k c l rh h -> DOut k c' l rh h
thinDOut _ SemiOut = SemiOut
thinDOut _ AntiOut = AntiOut
thinDOut t (InnerOut hd p) = InnerOut hd (thinProj (Keep (Keep t)) p)
thinDOut t (MarkOut hd p) = MarkOut hd (thinProj (Keep (Keep t)) p)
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

mutual
  ||| A term moved to a larger correlation context (masks recomputed).
  export
  thinRel : Thin c c' -> Rel renv c h -> Rel renv c' h
  thinRel t (Join hd atoms sel p sb _) = case thinAtoms t atoms of
    MkThinnedAtoms atoms' tl => mkJoin hd atoms' (thinList tl sel) (thinProj tl p) sb
  thinRel t (GroupBy hd input g _) = mkGroupBy hd (thinRel t input) (thinGrouping (Keep t) g)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  thinRel t (OrderLimit md input o lim _) = mkOrderLimit md (thinRel t input) (thinOrder (Keep t) o) (thinLimit t lim)
=======
  thinRel t (OrderLimit input spec _) = mkOrderLimit (thinRel t input) (thinSpec t spec)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  thinRel t (OrderLimit input spec _) = mkOrderLimit (thinRel t input) (thinSpec t spec)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  thinRel t (OrderLimit input spec _) = mkOrderLimit (thinRel t input) (thinSpec t spec)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  thinRel t (OrderLimit input spec _) = mkOrderLimit (thinRel t input) (thinSpec t spec)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  thinRel t (FacetUnion a b rest _) = mkFacetUnion (thinRel t a) (thinRel t b) (thinRels t rest)
  thinRel t (Fix base arm _) = mkFix (thinRel t base) (thinRel t arm)
  thinRel t (Let bound body _) = mkLet (thinRel t bound) (thinRel t body)
  thinRel t (DJoin k left right out _) = mkDJoin k (thinRel t left) (thinRel (Keep t) right) (thinDOut t out)

  thinRels : Thin c c' -> List (Rel renv c h) -> List (Rel renv c' h)
  thinRels _ [] = []
  thinRels t (r :: rs) = thinRel t r :: thinRels t rs

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongRelR : List Heading -> List Heading -> Heading -> Type where
=======
data StrongRelR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data StrongRelR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data StrongRelR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data StrongRelR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  StrongRel : Rel renv c h -> StrongRelR renv c h
  ||| The term reads a correlation row the smaller context lacks.
  RelReadsDropped : StrongRelR renv c h

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongAtomR : List Heading -> List Heading -> Heading -> Type where
  StrongAtom : Atom renv c h -> StrongAtomR renv c h
  AtomReadsDropped : StrongAtomR renv c h

strengthenAtom : Thin c c' -> Atom renv c' h -> StrongAtomR renv c h
strengthenAtom _ (AtomRel ref) = StrongAtom (AtomRel ref)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data StrongAtomR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
  StrongAtom : Atom renv c h -> StrongAtomR renv c h
  AtomReadsDropped : StrongAtomR renv c h

strengthenAtom : Narrowing c c' -> Atom renv c' h -> StrongAtomR renv c h
strengthenAtom _ (AtomRel ref) = StrongAtom (AtomRel ref)
strengthenAtom _ (AtomDerived ref) = StrongAtom (AtomDerived ref)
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
strengthenAtom _ (AtomLet hd ix) = StrongAtom (AtomLet hd ix)
strengthenAtom _ (AtomRows p hd) = StrongAtom (AtomRows p hd)
strengthenAtom _ (AtomValues hd rows) = StrongAtom (AtomValues hd rows)
strengthenAtom t (AtomCall fn hd args) = case strengthenNamed t args of
  StrongNamed args' => StrongAtom (AtomCall fn hd args')
  NamedReadDropped => AtomReadsDropped

-- A region's atoms moved to a smaller correlation context: the thinning lifted over the region's own rows.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongAtomsR : List Heading -> List Heading -> List Heading -> Type where
  StrongAtoms : Atoms renv c out -> Thin out out' -> StrongAtomsR renv c out'
  AtomsReadDropped : StrongAtomsR renv c out'

strengthenAtoms : Thin c c' -> Atoms renv c' out' -> StrongAtomsR renv c out'
strengthenAtoms t AtomsNil = StrongAtoms AtomsNil t
strengthenAtoms t (AtomsSnoc rest a) = case (strengthenAtoms t rest, strengthenAtom t a) of
  (StrongAtoms rest' tl, StrongAtom a') => StrongAtoms (AtomsSnoc rest' a') (Keep tl)
  _ => AtomsReadDropped

data StrongGroupingR : List Heading -> List Attribute -> Type where
  StrongGrouping : Grouping xs fs -> StrongGroupingR xs fs
  GroupingReadsDropped : StrongGroupingR xs fs

strengthenGrouping : Thin xs ys -> Grouping ys fs -> StrongGroupingR xs fs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data StrongAtomsR : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  StrongAtoms : Atoms renv c out -> Narrowing out out' -> StrongAtomsR renv c out'
  AtomsReadDropped : StrongAtomsR renv c out'

strengthenAtoms : Narrowing c c' -> Atoms renv c' out' -> StrongAtomsR renv c out'
strengthenAtoms t AtomsNil = StrongAtoms AtomsNil t
strengthenAtoms t (AtomsSnoc rest a) = case (strengthenAtoms t rest, strengthenAtom t a) of
  (StrongAtoms rest' tl, StrongAtom a') => StrongAtoms (AtomsSnoc rest' a') (NKeep tl)
  _ => AtomsReadDropped
strengthenAtoms t (AtomsBuiltin rest b hd) = case strengthenAtoms t rest of
  StrongAtoms rest' tl => case strengthenBuiltin tl b of
    StrongBuiltin b' => StrongAtoms (AtomsBuiltin rest' b' hd) (NKeep tl)
    BuiltinReadsDropped => AtomsReadDropped
  AtomsReadDropped => AtomsReadDropped

data StrongGroupingR : List (Heading r) -> List (Attribute r) -> Type where
  StrongGrouping : Grouping xs fs -> StrongGroupingR xs fs
  GroupingReadsDropped : StrongGroupingR xs fs

strengthenGrouping : Narrowing xs ys -> Grouping ys fs -> StrongGroupingR xs fs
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
strengthenGrouping _ GroupNil = StrongGrouping GroupNil
strengthenGrouping t (GroupKey e rest) = case (strengthenExpr t e, strengthenGrouping t rest) of
  (Strong e', StrongGrouping rest') => StrongGrouping (GroupKey e' rest')
  _ => GroupingReadsDropped
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
strengthenGrouping t (GroupAgg fn (MkAnyExpr tp e) rest) = case (strengthenExpr t e, strengthenGrouping t rest) of
  (Strong e', StrongGrouping rest') => StrongGrouping (GroupAgg fn (MkAnyExpr tp e') rest')
  _ => GroupingReadsDropped

data StrongOrderR : List Heading -> Type where
  StrongOrder : OrderBy xs -> StrongOrderR xs
  OrderReadsDropped : StrongOrderR xs

strengthenOrder : Thin xs ys -> OrderBy ys -> StrongOrderR xs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
strengthenGrouping t (GroupAgg fn e ty rest) = case (strengthenExpr t e, strengthenGrouping t rest) of
  (Strong e', StrongGrouping rest') => StrongGrouping (GroupAgg fn e' ty rest')
  _ => GroupingReadsDropped

data StrongOrderR : List (Heading r) -> Type where
  StrongOrder : OrderBy xs -> StrongOrderR xs
  OrderReadsDropped : StrongOrderR xs

strengthenOrder : Narrowing xs ys -> OrderBy ys -> StrongOrderR xs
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
strengthenOrder t (MkOrderBy k ks) = case (key k, keys ks) of
    (Found k', Found ks') => StrongOrder (MkOrderBy k' ks')
    _ => OrderReadsDropped
  where
    key : OrderKey ys -> Lookup (OrderKey xs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    key (MkOrderKey (MkAnyExpr tp e) d) = case strengthenExpr t e of
      Strong e' => Found (MkOrderKey (MkAnyExpr tp e') d)
=======
    key (MkOrderKey e d) = case strengthenExpr t e of
      Strong e' => Found (MkOrderKey e' d)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    key (MkOrderKey e d) = case strengthenExpr t e of
      Strong e' => Found (MkOrderKey e' d)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    key (MkOrderKey e d) = case strengthenExpr t e of
      Strong e' => Found (MkOrderKey e' d)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    key (MkOrderKey e d) = case strengthenExpr t e of
      Strong e' => Found (MkOrderKey e' d)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ReadsDropped => Missing
    keys : List (OrderKey ys) -> Lookup (List (OrderKey xs))
    keys [] = Found []
    keys (x :: rest) = case (key x, keys rest) of
      (Found x', Found rest') => Found (x' :: rest')
      _ => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongLimitR : List Heading -> Type where
  StrongLimit : Limit xs -> StrongLimitR xs
  LimitReadsDropped : StrongLimitR xs

strengthenLimit : Thin xs ys -> Limit ys -> StrongLimitR xs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data StrongLimitR : List (Heading r) -> Type where
  StrongLimit : Limit xs -> StrongLimitR xs
  LimitReadsDropped : StrongLimitR xs

strengthenLimit : Narrowing xs ys -> Limit ys -> StrongLimitR xs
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
strengthenLimit _ Unlimited = StrongLimit Unlimited
strengthenLimit t (LimitTo e) = case strengthenExpr t e of
  Strong e' => StrongLimit (LimitTo e')
  ReadsDropped => LimitReadsDropped

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data StrongDOutR : DKind -> List Heading -> Heading -> Heading -> Heading -> Type where
  StrongDOut : DOut k c l r h -> StrongDOutR k c l r h
  DOutReadsDropped : StrongDOutR k c l r h

strengthenDOut : Thin c c' -> DOut k c' l r h -> StrongDOutR k c l r h
strengthenDOut _ SemiOut = StrongDOut SemiOut
strengthenDOut _ AntiOut = StrongDOut AntiOut
strengthenDOut t (InnerOut hd p) = case strengthenProj (Keep (Keep t)) p of
  StrongProj p' => StrongDOut (InnerOut hd p')
  ProjReadsDropped => DOutReadsDropped
strengthenDOut t (OneOut hd p) = case strengthenProj (Keep (Keep t)) p of
  StrongProj p' => StrongDOut (OneOut hd p')
  ProjReadsDropped => DOutReadsDropped

mutual
  ||| A term moved to a smaller correlation context, when it reads only rows the thinning keeps (decorrelating a
  ||| dependent join whose right side reads nothing of the left row is `strengthenRel (Drop ThinId) right`).
  export
  strengthenRel : Thin c c' -> Rel renv c' h -> StrongRelR renv c h
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data StrongSpecR : List (Heading r) -> (Heading r) -> Type where
  StrongSpec : OrderSpec xs h -> StrongSpecR xs h
  SpecReadsDropped : StrongSpecR xs h

strengthenSpec : Narrowing xs ys -> OrderSpec ys h -> StrongSpecR xs h
strengthenSpec t (ExactOrder o lim) = case (strengthenOrder (NKeep t) o, strengthenLimit t lim) of
  (StrongOrder o', StrongLimit lim') => StrongSpec (ExactOrder o' lim')
  _ => SpecReadsDropped
strengthenSpec t (NearestFirst o n) = case (strengthenOrder (NKeep t) o, strengthenExpr t n) of
  (StrongOrder o', Strong n') => StrongSpec (NearestFirst o' n')
  _ => SpecReadsDropped

data StrongDOutR : DKind -> List (Heading r) -> (Heading r) -> (Heading r) -> (Heading r) -> Type where
  StrongDOut : DOut k c l rh h -> StrongDOutR k c l rh h
  DOutReadsDropped : StrongDOutR k c l rh h

strengthenDOut : Narrowing c c' -> DOut k c' l rh h -> StrongDOutR k c l rh h
strengthenDOut _ SemiOut = StrongDOut SemiOut
strengthenDOut _ AntiOut = StrongDOut AntiOut
strengthenDOut t (InnerOut hd p) = case strengthenProj (NKeep (NKeep t)) p of
  StrongProj p' => StrongDOut (InnerOut hd p')
  ProjReadsDropped => DOutReadsDropped
strengthenDOut t (MarkOut hd p) = case strengthenProj (NKeep (NKeep t)) p of
  StrongProj p' => StrongDOut (MarkOut hd p')
  ProjReadsDropped => DOutReadsDropped

mutual
  ||| A term moved to a smaller correlation context, when it reads only the rows and columns the narrowing keeps
  ||| (decorrelating a dependent join whose right side reads nothing of the left row is
  ||| `strengthenRel (Thinned (Drop ThinId)) right`).
  export
  strengthenRel : Narrowing c c' -> Rel renv c' h -> StrongRelR renv c h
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
  strengthenRel t (Join hd atoms sel p sb _) = case strengthenAtoms t atoms of
    AtomsReadDropped => RelReadsDropped
    StrongAtoms atoms' tl => case (strengthenList tl sel, strengthenProj tl p) of
      (StrongList sel', StrongProj p') => StrongRel (mkJoin hd atoms' sel' p' sb)
      _ => RelReadsDropped
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strengthenRel t (GroupBy hd input g _) = case (strengthenRel t input, strengthenGrouping (Keep t) g) of
    (StrongRel input', StrongGrouping g') => StrongRel (mkGroupBy hd input' g')
    _ => RelReadsDropped
  strengthenRel t (OrderLimit md input o lim _) =
    case (strengthenRel t input, strengthenOrder (Keep t) o, strengthenLimit t lim) of
      (StrongRel input', StrongOrder o', StrongLimit lim') => StrongRel (mkOrderLimit md input' o' lim')
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strengthenRel t (GroupBy hd input g _) = case (strengthenRel t input, strengthenGrouping (NKeep t) g) of
    (StrongRel input', StrongGrouping g') => StrongRel (mkGroupBy hd input' g')
    _ => RelReadsDropped
  strengthenRel t (OrderLimit input spec _) =
    case (strengthenRel t input, strengthenSpec t spec) of
      (StrongRel input', StrongSpec spec') => StrongRel (mkOrderLimit input' spec')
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
      _ => RelReadsDropped
  strengthenRel t (FacetUnion a b rest _) = case (strengthenRel t a, strengthenRel t b, strengthenRels t rest) of
    (StrongRel a', StrongRel b', Found rest') => StrongRel (mkFacetUnion a' b' rest')
    _ => RelReadsDropped
  strengthenRel t (Fix base arm _) = case (strengthenRel t base, strengthenRel t arm) of
    (StrongRel base', StrongRel arm') => StrongRel (mkFix base' arm')
    _ => RelReadsDropped
  strengthenRel t (Let bound body _) = case (strengthenRel t bound, strengthenRel t body) of
    (StrongRel bound', StrongRel body') => StrongRel (mkLet bound' body')
    _ => RelReadsDropped
  strengthenRel t (DJoin k left right out _) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    case (strengthenRel t left, strengthenRel (Keep t) right, strengthenDOut t out) of
      (StrongRel left', StrongRel right', StrongDOut out') => StrongRel (mkDJoin k left' right' out')
      _ => RelReadsDropped

  strengthenRels : Thin c c' -> List (Rel renv c' h) -> Lookup (List (Rel renv c h))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    case (strengthenRel t left, strengthenRel (NKeep t) right, strengthenDOut t out) of
      (StrongRel left', StrongRel right', StrongDOut out') => StrongRel (mkDJoin k left' right' out')
      _ => RelReadsDropped

  strengthenRels : Narrowing c c' -> List (Rel renv c' h) -> Lookup (List (Rel renv c h))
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
  strengthenRels _ [] = Found []
  strengthenRels t (r :: rs) = case (strengthenRel t r, strengthenRels t rs) of
    (StrongRel r', Found rs') => Found (r' :: rs')
    _ => Missing

------------------------------------------------------------------------------------------------------------------------
-- Moving terms between relation environments
------------------------------------------------------------------------------------------------------------------------

-- A let index is a position in the relation environment proved by `headingAt`, the same proof a row index carries,
-- so the row thinnings rename it.
export
letThin : Thin r r' -> LetIx r h -> LetIx r' h
letThin t (MkLetIx p prf) = case thinRow t (MkRowIx p prf) of
  MkRowIx p' prf' => MkLetIx p' prf'

letUnthin : Thin r r' -> LetIx r' h -> Lookup (LetIx r h)
letUnthin t (MkLetIx p prf) = case unthinRow t (MkRowIx p prf) of
  Pre (MkRowIx p' prf') => Found (MkLetIx p' prf')
  NotInImage => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
letsAtom : Thin r r' -> Atom r c h -> Atom r' c h
letsAtom t (AtomLet hd ix) = AtomLet hd (letThin t ix)
letsAtom _ (AtomRel ref) = AtomRel ref
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
letsAtom : Thin r r' -> Atom r c h -> Atom r' c h
letsAtom t (AtomLet hd ix) = AtomLet hd (letThin t ix)
letsAtom _ (AtomRel ref) = AtomRel ref
letsAtom _ (AtomDerived ref) = AtomDerived ref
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
letsAtom _ (AtomRows p hd) = AtomRows p hd
letsAtom _ (AtomValues hd rows) = AtomValues hd rows
letsAtom _ (AtomCall fn hd args) = AtomCall fn hd args

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
letsAtoms : Thin r r' -> Atoms r c out -> Atoms r' c out
letsAtoms _ AtomsNil = AtomsNil
letsAtoms t (AtomsSnoc rest a) = AtomsSnoc (letsAtoms t rest) (letsAtom t a)

mutual
  ||| A term moved to a larger relation environment (weakening is `thinLets (Drop ThinId)`). Masks are unchanged:
  ||| they are over the correlation context.
  export
  thinLets : Thin r r' -> Rel r c h -> Rel r' c h
  thinLets t (Join hd atoms sel p sb m) = Join hd (letsAtoms t atoms) sel p sb m
  thinLets t (GroupBy hd input g m) = GroupBy hd (thinLets t input) g m
  thinLets t (OrderLimit md input o lim m) = OrderLimit md (thinLets t input) o lim m
  thinLets t (FacetUnion a b rest m) = FacetUnion (thinLets t a) (thinLets t b) (thinLetsAll t rest) m
  thinLets t (Fix base arm m) = Fix (thinLets t base) (thinLets (Keep t) arm) m
  thinLets t (Let bound body m) = Let (thinLets t bound) (thinLets (Keep t) body) m
  thinLets t (DJoin k left right out m) = DJoin k (thinLets t left) (thinLets t right) out m
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
letsAtoms : Thin r r' -> Atoms r c out -> Atoms r' c out
letsAtoms _ AtomsNil = AtomsNil
letsAtoms t (AtomsSnoc rest a) = AtomsSnoc (letsAtoms t rest) (letsAtom t a)
letsAtoms t (AtomsBuiltin rest b hd) = AtomsBuiltin (letsAtoms t rest) b hd

-- Moving atoms to a larger relation environment keeps each atom's correlation reads and their count, so a region's
-- mask (erased lemmas, by induction).
0 letsAtomMask : (t : Thin r r') -> (a : Atom r c h) -> atomMask (letsAtom t a) = atomMask a
letsAtomMask _ (AtomLet _ _) = Refl
letsAtomMask _ (AtomRel _) = Refl
letsAtomMask _ (AtomDerived _) = Refl
letsAtomMask _ (AtomRows _ _) = Refl
letsAtomMask _ (AtomValues _ _) = Refl
letsAtomMask _ (AtomCall _ _ _) = Refl

0 letsAtomsCount : (t : Thin r r') -> (as : Atoms r c out) -> atomsCount (letsAtoms t as) = atomsCount as
letsAtomsCount _ AtomsNil = Refl
letsAtomsCount t (AtomsSnoc rest _) = cong S (letsAtomsCount t rest)
letsAtomsCount t (AtomsBuiltin rest _ hd) = cong S (letsAtomsCount t rest)

0 letsAtomsMask : (t : Thin r r') -> (as : Atoms r c out) -> atomsMask (letsAtoms t as) = atomsMask as
letsAtomsMask _ AtomsNil = Refl
letsAtomsMask t (AtomsSnoc rest a) = rewrite letsAtomsMask t rest in rewrite letsAtomMask t a in Refl
letsAtomsMask t (AtomsBuiltin rest b hd) = rewrite letsAtomsMask t rest in rewrite letsAtomsCount t rest in Refl

0 letsRegion : (t : Thin r r') -> (as : Atoms r c out) -> (sel : List (Expr out TyBool)) -> (p : Proj out fs)
            -> regionMask as sel p = regionMask (letsAtoms t as) sel p
letsRegion t as sel p = rewrite letsAtomsMask t as in rewrite letsAtomsCount t as in Refl

mutual
  ||| A term moved to a larger relation environment (weakening is `thinLets (Drop ThinId)`). Masks are unchanged
  ||| (they are over the correlation context): each node keeps its stored mask, moved to its new children by
  ||| `thinLetsMask`.
  export
  thinLets : Thin r r' -> Rel r c h -> Rel r' c h
  thinLets t (Join hd atoms sel p sb m) = Join hd (letsAtoms t atoms) sel p sb (moved m (letsRegion t atoms sel p))
  thinLets t (GroupBy hd input g m) = GroupBy hd (thinLets t input) g (moved m (rewrite thinLetsMask t input in Refl))
  thinLets t (OrderLimit input spec m) = OrderLimit (thinLets t input) spec (moved m (rewrite thinLetsMask t input in Refl))
  thinLets t (FacetUnion a b rest m) =
    FacetUnion (thinLets t a) (thinLets t b) (thinLetsAll t rest)
      (moved m (rewrite thinLetsMask t a in rewrite thinLetsMask t b in rewrite thinLetsAllMask t rest in Refl))
  thinLets t (Fix base arm m) =
    Fix (thinLets t base) (thinLets (Keep t) arm)
      (moved m (rewrite thinLetsMask t base in rewrite thinLetsMask (Keep t) arm in Refl))
  thinLets t (Let bound body m) =
    Let (thinLets t bound) (thinLets (Keep t) body)
      (moved m (rewrite thinLetsMask t bound in rewrite thinLetsMask (Keep t) body in Refl))
  thinLets t (DJoin k left right out m) =
    DJoin k (thinLets t left) (thinLets t right) out
      (moved m (rewrite thinLetsMask t left in rewrite thinLetsMask t right in Refl))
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

  thinLetsAll : Thin r r' -> List (Rel r c h) -> List (Rel r' c h)
  thinLetsAll _ [] = []
  thinLetsAll t (x :: xs) = thinLets t x :: thinLetsAll t xs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  0 thinLetsMask : (t : Thin r r') -> (q : Rel r c h) -> relMask (thinLets t q) = relMask q
  thinLetsMask t (Join _ _ _ _ _ (MkMaskOf _ _)) = Refl
  thinLetsMask t (GroupBy _ _ _ (MkMaskOf _ _)) = Refl
  thinLetsMask t (OrderLimit _ _ (MkMaskOf _ _)) = Refl
  thinLetsMask t (FacetUnion _ _ _ (MkMaskOf _ _)) = Refl
  thinLetsMask t (Fix _ _ (MkMaskOf _ _)) = Refl
  thinLetsMask t (Let _ _ (MkMaskOf _ _)) = Refl
  thinLetsMask t (DJoin _ _ _ _ (MkMaskOf _ _)) = Refl

  0 thinLetsAllMask : (t : Thin r r') -> (qs : List (Rel r c h)) -> relMasks (thinLetsAll t qs) = relMasks qs
  thinLetsAllMask _ [] = Refl
  thinLetsAllMask t (q :: qs) = rewrite thinLetsMask t q in rewrite thinLetsAllMask t qs in Refl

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
export
weakenLets : Rel renv cenv h -> Rel (l :: renv) cenv h
weakenLets = thinLets (Drop ThinId)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- Instantiation: a callee's term placed into its reader (rows, parameters, relation parameters and lets)
------------------------------------------------------------------------------------------------------------------------

||| A callee's relation parameters as the reader's sources: AtomRows (RowsOfParam p) hd becomes the reader's atom of
||| that heading. A name the map does not hold stays AtomRows (rows both scopes read).
public export
record RowsSub {0 r : Roster} (renv' : List (Heading r)) (c' : List (Heading r)) where
  constructor MkRowsSub
  atomOf : (p : String) -> (hd : Heading r) -> Lookup (Atom renv' c' hd)

||| The map that holds no relation parameter: every AtomRows stays.
public export
NoRows : {0 renv', c' : List (Heading r)} -> RowsSub renv' c'
NoRows = MkRowsSub (\_, _ => Missing)

-- The maps of one instantiation as given, with the binders crossed since (their thinnings, composed once, so a found
-- parameter term or rows atom is moved once whatever the depth): parameters over `pc`, rows atoms over `rr` and `rc`.
data Maps : List (Heading r) -> List (Heading r) -> Type where
  MkMaps : {0 pc, rr, rc : List (Heading r)} -> ParamSub pc -> Thin pc c' -> RowsSub rr rc -> Thin rr renv' -> Thin rc c'
        -> Maps renv' c'

-- Under one more correlation row (a region's atom, a dependent join's left row, a grouping's input row).
underRow : Maps renv' c' -> Maps renv' (l :: c')
underRow (MkMaps ps pt rs rr rc) = MkMaps ps (Drop pt) rs rr (Drop rc)

-- Under one more relation binding (a Let's body, a Fix's arm).
underLet : Maps renv' c' -> Maps (l :: renv') c'
underLet (MkMaps ps pt rs rr rc) = MkMaps ps pt rs (Drop rr) rc

paramsOf : Maps renv' c' -> ParamSub c'
paramsOf (MkMaps ps pt _ _ _) = thinParamSub pt ps

iExpr : Subst xs ys -> Maps renv' ys -> Expr xs tp -> Expr ys tp
iExpr s (MkMaps ps pt _ _ _) = instExprUnder s ps pt

iList : Subst xs ys -> Maps renv' ys -> List (Expr xs tp) -> List (Expr ys tp)
iList s (MkMaps ps pt _ _ _) = instListUnder s ps pt

iProj : Subst xs ys -> Maps renv' ys -> Proj xs fs -> Proj ys fs
iProj s (MkMaps ps pt _ _ _) = instProjUnder s ps pt

iBuiltin : Subst xs ys -> Maps renv' ys -> Builtin xs f -> Builtin ys f
iBuiltin s m (BRest a b) = BRest (iExpr s m a) (iExpr s m b)
iBuiltin s m (BSplit a p) = BSplit (iExpr s m a) p
iBuiltin s m (BSplitLast a p) = BSplitLast (iExpr s m a) p
iBuiltin s m (BTokens a) = BTokens (iExpr s m a)
iBuiltin s m (BSeries a b) = BSeries (iExpr s m a) (iExpr s m b)
iBuiltin s m (BSumArm ty c g h) = BSumArm ty (iExpr s m c) g h

iAtom : Thin renv renv' -> Subst c c' -> Maps renv' c' -> Atom renv c h -> Atom renv' c' h
iAtom _ _ _ (AtomRel ref) = AtomRel ref
iAtom _ _ _ (AtomDerived ref) = AtomDerived ref
iAtom lt _ _ (AtomLet hd ix) = AtomLet hd (letThin lt ix)
iAtom _ _ (MkMaps _ _ rs rr rc) (AtomRows (RowsOfParam p) hd) = case atomOf rs p hd of
  Found a => letsAtom rr (thinAtom rc a)
  Missing => AtomRows (RowsOfParam p) hd
iAtom _ _ _ (AtomRows RowsOfParent hd) = AtomRows RowsOfParent hd
iAtom _ _ _ (AtomRows (RowsAdded q) hd) = AtomRows (RowsAdded q) hd
iAtom _ _ _ (AtomValues hd rows) = AtomValues hd rows
iAtom _ s m (AtomCall fn hd args) = AtomCall fn hd (case m of MkMaps ps pt _ _ _ => instNamedUnder s ps pt args)

data IAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  MkIAtoms : Atoms renv' c' out' -> Subst out out' -> Maps renv' out' -> IAtoms renv' c' out

-- A region's atoms: each atom over the correlation context, each builtin under the Subst lifted over the atoms before it.
iAtoms : Thin renv renv' -> Subst c c' -> Maps renv' c' -> Atoms renv c out -> IAtoms renv' c' out
iAtoms _ s m AtomsNil = MkIAtoms AtomsNil s m
iAtoms lt s m (AtomsSnoc rest a) = case iAtoms lt s m rest of
  MkIAtoms rest' sl ml => MkIAtoms (AtomsSnoc rest' (iAtom lt s m a)) (SubstKeep sl) (underRow ml)
iAtoms lt s m (AtomsBuiltin rest b hd) = case iAtoms lt s m rest of
  MkIAtoms rest' sl ml => MkIAtoms (AtomsBuiltin rest' (iBuiltin sl ml b) hd) (SubstKeep sl) (underRow ml)

iGrouping : Subst xs ys -> Maps renv' ys -> Grouping xs fs -> Grouping ys fs
iGrouping _ _ GroupNil = GroupNil
iGrouping s m (GroupKey e rest) = GroupKey (iExpr s m e) (iGrouping s m rest)
iGrouping s m (GroupAgg fn e ty rest) = GroupAgg fn (iExpr s m e) ty (iGrouping s m rest)

iOrder : Subst xs ys -> Maps renv' ys -> OrderBy xs -> OrderBy ys
iOrder s m (MkOrderBy k ks) = MkOrderBy (iKey k) (iKeys ks)
  where
    iKey : OrderKey xs -> OrderKey ys
    iKey (MkOrderKey e d) = MkOrderKey (iExpr s m e) d
    iKeys : List (OrderKey xs) -> List (OrderKey ys)
    iKeys [] = []
    iKeys (x :: xs') = iKey x :: iKeys xs'

iLimit : Subst xs ys -> Maps renv' ys -> Limit xs -> Limit ys
iLimit _ _ Unlimited = Unlimited
iLimit s m (LimitTo e) = LimitTo (iExpr s m e)

iSpec : Subst c c' -> Maps renv' c' -> OrderSpec c h -> OrderSpec c' h
iSpec s m (ExactOrder o lim) = ExactOrder (iOrder (SubstKeep s) (underRow m) o) (iLimit s m lim)
iSpec s m (NearestFirst o n) = NearestFirst (iOrder (SubstKeep s) (underRow m) o) (iExpr s m n)

iDOut : Subst c c' -> Maps renv' c' -> DOut k c l rh h -> DOut k c' l rh h
iDOut _ _ SemiOut = SemiOut
iDOut _ _ AntiOut = AntiOut
iDOut s m (InnerOut hd p) = InnerOut hd (iProj (SubstKeep (SubstKeep s)) (underRow (underRow m)) p)
iDOut s m (MarkOut hd p) = MarkOut hd (iProj (SubstKeep (SubstKeep s)) (underRow (underRow m)) p)

mutual
  iRel : Thin renv renv' -> Subst c c' -> Maps renv' c' -> Rel renv c h -> Rel renv' c' h
  iRel lt s m (Join hd atoms sel p sb _) = case iAtoms lt s m atoms of
    MkIAtoms atoms' sl ml => mkJoin hd atoms' (iList sl ml sel) (iProj sl ml p) sb
  iRel lt s m (GroupBy hd input g _) = mkGroupBy hd (iRel lt s m input) (iGrouping (SubstKeep s) (underRow m) g)
  iRel lt s m (OrderLimit input spec _) = mkOrderLimit (iRel lt s m input) (iSpec s m spec)
  iRel lt s m (FacetUnion a b rest _) = mkFacetUnion (iRel lt s m a) (iRel lt s m b) (iRels lt s m rest)
  iRel lt s m (Fix base arm _) = mkFix (iRel lt s m base) (iRel (Keep lt) s (underLet m) arm)
  iRel lt s m (Let bound body _) = mkLet (iRel lt s m bound) (iRel (Keep lt) s (underLet m) body)
  iRel lt s m (DJoin k left right out _) =
    mkDJoin k (iRel lt s m left) (iRel lt (SubstKeep s) (underRow m) right) (iDOut s m out)

  iRels : Thin renv renv' -> Subst c c' -> Maps renv' c' -> List (Rel renv c h) -> List (Rel renv' c' h)
  iRels _ _ _ [] = []
  iRels lt s m (q :: qs) = iRel lt s m q :: iRels lt s m qs

-- The maps as a caller gives them, nothing crossed yet.
given : ParamSub c' -> RowsSub renv' c' -> Maps renv' c'
given ps rs = MkMaps ps ThinId rs ThinId ThinId

||| One atom placed into its reader: lets moved along `lt`, a call's arguments through the Subst and the parameter map,
||| a relation parameter's rows through the rows map.
export
instAtom : Thin renv renv' -> Subst c c' -> ParamSub c' -> RowsSub renv' c' -> Atom renv c h -> Atom renv' c' h
instAtom lt s ps rs = iAtom lt s (given ps rs)

||| A region's atoms placed, with the Subst and the parameter map lifted over the atoms' own rows (for the region's
||| selection and head).
public export
data InstAtoms : List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  MkInstAtoms : Atoms renv' c' out' -> Subst out out' -> ParamSub out' -> InstAtoms renv' c' out

||| Builtins read the prior atoms: each is instantiated under the Subst lifted (SubstKeep) over the atoms before it.
export
instAtoms : Thin renv renv' -> Subst c c' -> ParamSub c' -> RowsSub renv' c' -> Atoms renv c out -> InstAtoms renv' c' out
instAtoms lt s ps rs atoms = case iAtoms lt s (given ps rs) atoms of
  MkIAtoms atoms' sl ml => MkInstAtoms atoms' sl (paramsOf ml)

||| A relation placed into its reader, every node rebuilt through its smart constructor (its mask recomputed). Laws
||| (grizzle-logical-test): instRel ThinId (SubstThin ThinId) NoParams NoRows q renders as q; instRel ThinId
||| (SubstThin t) NoParams NoRows q renders as thinRel t q; instRel lt (SubstThin ThinId) NoParams NoRows q renders as
||| thinLets lt q; under SubstRow p, row 0's columns read p's terms.
export
instRel : Thin renv renv' -> Subst c c' -> ParamSub c' -> RowsSub renv' c' -> Rel renv c h -> Rel renv' c' h
instRel lt s ps rs = iRel lt s (given ps rs)

export
instRels : Thin renv renv' -> Subst c c' -> ParamSub c' -> RowsSub renv' c' -> List (Rel renv c h) -> List (Rel renv' c' h)
instRels lt s ps rs = iRels lt s (given ps rs)

export
instBuiltin : Subst xs ys -> ParamSub ys -> Builtin xs f -> Builtin ys f
instBuiltin s ps = iBuiltin s (given {renv' = []} ps NoRows)

export
instGrouping : Subst xs ys -> ParamSub ys -> Grouping xs fs -> Grouping ys fs
instGrouping s ps = iGrouping s (given {renv' = []} ps NoRows)

export
instSpec : Subst c c' -> ParamSub c' -> OrderSpec c h -> OrderSpec c' h
instSpec s ps = iSpec s (given {renv' = []} ps NoRows)

export
instDOut : Subst c c' -> ParamSub c' -> DOut k c l rh h -> DOut k c' l rh h
instDOut s ps = iDOut s (given {renv' = []} ps NoRows)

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
export
unletsAtom : Thin r r' -> Atom r' c h -> Lookup (Atom r c h)
unletsAtom t (AtomLet hd ix) = case letUnthin t ix of
  Found ix' => Found (AtomLet hd ix')
  Missing => Missing
unletsAtom _ (AtomRel ref) = Found (AtomRel ref)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
unletsAtom _ (AtomDerived ref) = Found (AtomDerived ref)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
unletsAtom _ (AtomDerived ref) = Found (AtomDerived ref)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
unletsAtom _ (AtomDerived ref) = Found (AtomDerived ref)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
unletsAtom _ (AtomDerived ref) = Found (AtomDerived ref)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
unletsAtom _ (AtomRows p hd) = Found (AtomRows p hd)
unletsAtom _ (AtomValues hd rows) = Found (AtomValues hd rows)
unletsAtom _ (AtomCall fn hd args) = Found (AtomCall fn hd args)

export
unletsAtoms : Thin r r' -> Atoms r' c out -> Lookup (Atoms r c out)
unletsAtoms _ AtomsNil = Found AtomsNil
unletsAtoms t (AtomsSnoc rest a) = case (unletsAtoms t rest, unletsAtom t a) of
  (Found rest', Found a') => Found (AtomsSnoc rest' a')
  _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
unletsAtoms t (AtomsBuiltin rest b hd) = mapLookup (\rest' => AtomsBuiltin rest' b hd) (unletsAtoms t rest)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
unletsAtoms t (AtomsBuiltin rest b hd) = mapLookup (\rest' => AtomsBuiltin rest' b hd) (unletsAtoms t rest)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
unletsAtoms t (AtomsBuiltin rest b hd) = mapLookup (\rest' => AtomsBuiltin rest' b hd) (unletsAtoms t rest)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
unletsAtoms t (AtomsBuiltin rest b hd) = mapLookup (\rest' => AtomsBuiltin rest' b hd) (unletsAtoms t rest)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

mutual
  unlets : Thin r r' -> Rel r' c h -> Lookup (Rel r c h)
  unlets t (Join hd atoms sel p sb m) = case unletsAtoms t atoms of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Found atoms' => Found (Join hd atoms' sel p sb m)
    Missing => Missing
  unlets t (GroupBy hd input g m) = case unlets t input of
    Found input' => Found (GroupBy hd input' g m)
    Missing => Missing
  unlets t (OrderLimit md input o lim m) = case unlets t input of
    Found input' => Found (OrderLimit md input' o lim m)
    Missing => Missing
  unlets t (FacetUnion a b rest m) = case (unlets t a, unlets t b, unletsAll t rest) of
    (Found a', Found b', Found rest') => Found (FacetUnion a' b' rest' m)
    _ => Missing
  unlets t (Fix base arm m) = case (unlets t base, unlets (Keep t) arm) of
    (Found base', Found arm') => Found (Fix base' arm' m)
    _ => Missing
  unlets t (Let bound body m) = case (unlets t bound, unlets (Keep t) body) of
    (Found bound', Found body') => Found (Let bound' body' m)
    _ => Missing
  unlets t (DJoin k left right out m) = case (unlets t left, unlets t right) of
    (Found left', Found right') => Found (DJoin k left' right' out m)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found atoms' => Found (mkJoin hd atoms' sel p sb)
    Missing => Missing
  unlets t (GroupBy hd input g m) = case unlets t input of
    Found input' => Found (mkGroupBy hd input' g)
    Missing => Missing
  unlets t (OrderLimit input spec _) = case unlets t input of
    Found input' => Found (mkOrderLimit input' spec)
    Missing => Missing
  unlets t (FacetUnion a b rest m) = case (unlets t a, unlets t b, unletsAll t rest) of
    (Found a', Found b', Found rest') => Found (mkFacetUnion a' b' rest')
    _ => Missing
  unlets t (Fix base arm m) = case (unlets t base, unlets (Keep t) arm) of
    (Found base', Found arm') => Found (mkFix base' arm')
    _ => Missing
  unlets t (Let bound body m) = case (unlets t bound, unlets (Keep t) body) of
    (Found bound', Found body') => Found (mkLet bound' body')
    _ => Missing
  unlets t (DJoin k left right out m) = case (unlets t left, unlets t right) of
    (Found left', Found right') => Found (mkDJoin k left' right' out)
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
    _ => Missing

  unletsAll : Thin r r' -> List (Rel r' c h) -> Lookup (List (Rel r c h))
  unletsAll _ [] = Found []
  unletsAll t (x :: xs) = case (unlets t x, unletsAll t xs) of
    (Found x', Found xs') => Found (x' :: xs')
    _ => Missing

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data DropLetR : List Heading -> List Heading -> Heading -> Type where
=======
data DropLetR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data DropLetR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data DropLetR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data DropLetR : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Dropped : Rel renv cenv h -> DropLetR renv cenv h
  ReadsLet : DropLetR renv cenv h

||| A let's body without its binding, when the body never reads it (a dead let).
export
dropLet : Rel (l :: renv) cenv h -> DropLetR renv cenv h
dropLet body = case unlets (Drop ThinId) body of
  Found r => Dropped r
  Missing => ReadsLet

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An atom that reads neither environment: it can stand at any depth of either.
public export
data ClosedAtom : Heading -> Type where
  ClosedRel : RelRef h -> ClosedAtom h
  ClosedRows : (param : String) -> (hd : Heading) -> ClosedAtom hd
  ClosedValues : (hd : Heading) -> List (LitRow (attributes hd)) -> ClosedAtom hd
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A body under two lets, without the outer binding, when it never reads it: `let a = A in let b = B in y` is
||| `let b = (let a = A in B) in y` where y reads b alone.
export
dropOuterLet : Rel (l2 :: l :: renv) cenv h -> DropLetR (l2 :: renv) cenv h
dropOuterLet body = case unlets (Keep (Drop ThinId)) body of
  Found r => Dropped r
  Missing => ReadsLet

||| Moving a term out of a binding keeps its form, so its rows.
0 unletsRows : (t : Thin r r') -> (q : Rel r' c h) -> unlets t q = Found q' -> rowsOf q' = rowsOf q
unletsRows t (Join hd atoms sel p sb m) eq with (unletsAtoms t atoms)
  unletsRows t (Join hd atoms sel p sb m) Refl | Found _ = Refl
  unletsRows t (Join hd atoms sel p sb m) eq | Missing = absurd eq
unletsRows t (GroupBy hd input g m) eq with (unlets t input)
  unletsRows t (GroupBy hd input g m) Refl | Found _ = Refl
  unletsRows t (GroupBy hd input g m) eq | Missing = absurd eq
unletsRows t (OrderLimit input spec m) eq with (unlets t input) proof e
  unletsRows t (OrderLimit input spec m) Refl | Found _ = unletsRows t input e
  unletsRows t (OrderLimit input spec m) eq | Missing = absurd eq
unletsRows t (FacetUnion a b rest m) eq with ((unlets t a, unlets t b, unletsAll t rest))
  unletsRows t (FacetUnion a b rest m) Refl | (Found _, Found _, Found _) = Refl
  unletsRows t (FacetUnion a b rest m) eq | (Missing, _, _) = absurd eq
  unletsRows t (FacetUnion a b rest m) eq | (Found _, Missing, _) = absurd eq
  unletsRows t (FacetUnion a b rest m) eq | (Found _, Found _, Missing) = absurd eq
unletsRows t (Fix base arm m) eq with ((unlets t base, unlets (Keep t) arm))
  unletsRows t (Fix base arm m) Refl | (Found _, Found _) = Refl
  unletsRows t (Fix base arm m) eq | (Missing, _) = absurd eq
  unletsRows t (Fix base arm m) eq | (Found _, Missing) = absurd eq
unletsRows t (Let bound body m) eq with ((unlets t bound, unlets (Keep t) body)) proof e
  unletsRows t (Let bound body m) Refl | (Found _, Found _) = unletsRows (Keep t) body (cong snd e)
  unletsRows t (Let bound body m) eq | (Missing, _) = absurd eq
  unletsRows t (Let bound body m) eq | (Found _, Missing) = absurd eq
unletsRows t (DJoin k left right out m) eq with ((unlets t left, unlets t right)) proof e
  unletsRows t (DJoin DSemi left right out m) Refl | (Found _, Found _) = unletsRows t left (cong fst e)
  unletsRows t (DJoin DAnti left right out m) Refl | (Found _, Found _) = unletsRows t left (cong fst e)
  unletsRows t (DJoin DInner left right out m) Refl | (Found _, Found _) = Refl
  unletsRows t (DJoin DMark left right out m) Refl | (Found _, Found _) = Refl
  unletsRows t (DJoin k left right out m) eq | (Missing, _) = absurd eq
  unletsRows t (DJoin k left right out m) eq | (Found _, Missing) = absurd eq

||| A dead let's body, moved out of its binding, has the let's rows.
export
0 dropLetRows : {0 body : Rel (l :: renv) cenv h} -> dropLet body = Dropped b -> rowsOf b = rowsOf body
dropLetRows eq with (unlets (Drop ThinId) body) proof e
  dropLetRows Refl | Found _ = unletsRows (Drop ThinId) body e
  dropLetRows Refl | Missing impossible

||| An atom that reads neither environment: it can stand at any depth of either.
public export
data ClosedAtom : (Heading r) -> Type where
  ClosedRel : RelRef h -> ClosedAtom h
  ClosedRows : (source : RowsSource) -> (hd : (Heading r)) -> ClosedAtom {r} hd
  ClosedValues : (hd : (Heading r)) -> List (LitRow {r} (attributes hd)) -> ClosedAtom hd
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

closedAtom : ClosedAtom h -> Atom renv cenv h
closedAtom (ClosedRel ref) = AtomRel ref
closedAtom (ClosedRows p hd) = AtomRows p hd
closedAtom (ClosedValues hd rows) = AtomValues hd rows

-- A relation-environment substitution: position 0 (under some binders) replaced by a closed atom, the rest kept.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data LetSub : List Heading -> List Heading -> Type where
  LetSubHere : ClosedAtom l -> LetSub (l :: r) r
  LetSubUnder : LetSub r r' -> LetSub (x :: r) (x :: r')

data LetTarget : List Heading -> List Heading -> Heading -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data LetSub : List (Heading r) -> List (Heading r) -> Type where
  LetSubHere : ClosedAtom l -> LetSub (l :: r) r
  LetSubUnder : LetSub r r' -> LetSub (x :: r) (x :: r')

data LetTarget : List (Heading r) -> List (Heading r) -> (Heading r) -> Type where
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
  StillLet : LetIx r' h -> LetTarget r' c h
  ByAtom : Atom r' c h -> LetTarget r' c h

letSubIx : LetSub r r' -> LetIx r h -> LetTarget r' c h
letSubIx (LetSubHere a) (MkLetIx Z Refl) = ByAtom (closedAtom a)
letSubIx (LetSubHere _) (MkLetIx (S n) prf) = StillLet (MkLetIx n prf)
letSubIx (LetSubUnder _) (MkLetIx Z prf) = StillLet (MkLetIx Z prf)
letSubIx (LetSubUnder s) (MkLetIx (S n) prf) = case letSubIx s (MkLetIx n prf) of
  StillLet (MkLetIx m p) => StillLet (MkLetIx (S m) p)
  ByAtom a => ByAtom (letsAtom (Drop ThinId) a)

letSubAtom : LetSub r r' -> Atom r c h -> Atom r' c h
letSubAtom s (AtomLet hd ix) = case letSubIx s ix of
  StillLet ix' => AtomLet hd ix'
  ByAtom a => a
letSubAtom _ (AtomRel ref) = AtomRel ref
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
letSubAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
letSubAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
letSubAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
letSubAtom _ (AtomDerived ref) = AtomDerived ref
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
letSubAtom _ (AtomRows p hd) = AtomRows p hd
letSubAtom _ (AtomValues hd rows) = AtomValues hd rows
letSubAtom _ (AtomCall fn hd args) = AtomCall fn hd args

letSubAtoms : LetSub r r' -> Atoms r c out -> Atoms r' c out
letSubAtoms _ AtomsNil = AtomsNil
letSubAtoms s (AtomsSnoc rest a) = AtomsSnoc (letSubAtoms s rest) (letSubAtom s a)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

mutual
  letSubRel : LetSub r r' -> Rel r c h -> Rel r' c h
  letSubRel s (Join hd atoms sel p sb m) = Join hd (letSubAtoms s atoms) sel p sb m
  letSubRel s (GroupBy hd input g m) = GroupBy hd (letSubRel s input) g m
  letSubRel s (OrderLimit md input o lim m) = OrderLimit md (letSubRel s input) o lim m
  letSubRel s (FacetUnion a b rest m) = FacetUnion (letSubRel s a) (letSubRel s b) (letSubAll s rest) m
  letSubRel s (Fix base arm m) = Fix (letSubRel s base) (letSubRel (LetSubUnder s) arm) m
  letSubRel s (Let bound body m) = Let (letSubRel s bound) (letSubRel (LetSubUnder s) body) m
  letSubRel s (DJoin k left right out m) = DJoin k (letSubRel s left) (letSubRel s right) out m
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
letSubAtoms s (AtomsBuiltin rest b hd) = AtomsBuiltin (letSubAtoms s rest) b hd

mutual
  letSubRel : LetSub r r' -> Rel r c h -> Rel r' c h
  letSubRel s (Join hd atoms sel p sb _) = mkJoin hd (letSubAtoms s atoms) sel p sb
  letSubRel s (GroupBy hd input g _) = mkGroupBy hd (letSubRel s input) g
  letSubRel s (OrderLimit input spec _) = mkOrderLimit (letSubRel s input) spec
  letSubRel s (FacetUnion a b rest _) = mkFacetUnion (letSubRel s a) (letSubRel s b) (letSubAll s rest)
  letSubRel s (Fix base arm _) = mkFix (letSubRel s base) (letSubRel (LetSubUnder s) arm)
  letSubRel s (Let bound body _) = mkLet (letSubRel s bound) (letSubRel (LetSubUnder s) body)
  letSubRel s (DJoin k left right out _) = mkDJoin k (letSubRel s left) (letSubRel s right) out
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

  letSubAll : LetSub r r' -> List (Rel r c h) -> List (Rel r' c h)
  letSubAll _ [] = []
  letSubAll s (x :: xs) = letSubRel s x :: letSubAll s xs

||| A let's body with every read of its binding replaced by a closed atom (a binding that is a constant relation, a
||| rows parameter or a catalogue relation). Masks are unchanged: a closed atom reads no correlation row.
export
replaceLetAtom : Rel (l :: renv) cenv h -> ClosedAtom l -> Rel renv cenv h
replaceLetAtom body a = letSubRel (LetSubHere a) body

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
0 letSubRows : (s : LetSub r r') -> (q : Rel r c h) -> rowsOf (letSubRel s q) = rowsOf q
letSubRows _ (Join _ _ _ _ _ _) = Refl
letSubRows _ (GroupBy _ _ _ _) = Refl
letSubRows s (OrderLimit input _ _) = letSubRows s input
letSubRows _ (FacetUnion _ _ _ _) = Refl
letSubRows _ (Fix _ _ _) = Refl
letSubRows s (Let _ body _) = letSubRows (LetSubUnder s) body
letSubRows s (DJoin DSemi left _ _ _) = letSubRows s left
letSubRows s (DJoin DAnti left _ _ _) = letSubRows s left
letSubRows _ (DJoin DInner _ _ _ _) = Refl
letSubRows _ (DJoin DMark _ _ _ _) = Refl

||| A let's body with its binding replaced by a closed atom has the body's rows.
export
0 replaceLetAtomRows : {body : Rel (l :: renv) cenv h} -> {a : ClosedAtom l} -> rowsOf (replaceLetAtom body a) = rowsOf body
replaceLetAtomRows = letSubRows (LetSubHere a) body

------------------------------------------------------------------------------------------------------------------------
-- Digest lineage
------------------------------------------------------------------------------------------------------------------------

-- Two equal things, the equality erased.
data Same : a -> a -> Type where
  SameAs : (0 prf : x = y) -> Same x y

-- Two rows of one context at one position are one heading.
sameRow : RowIx ctx h1 -> RowIx ctx h2 -> Lookup (Same h1 h2)
sameRow (MkRowIx p at) (MkRowIx q at') = case decEq p q of
  Yes Refl => Found (SameAs (foundInjective (trans (sym at) at')))
  No _ => Missing

-- Two fields of one heading at one position are one type.
sameCol : ColIx h t1 -> ColIx h t2 -> Lookup (Same t1 t2)
sameCol (MkColIx p _ at) (MkColIx q _ at') = case decEq p q of
  Yes Refl => Found (SameAs (foundInjective (trans (sym at) at')))
  No _ => Missing

-- A digest link of one row of a context.
export
data RowLink : List (Heading r) -> Type where
  MkRowLink : RowIx ctx h -> DigestOf h -> RowLink ctx

-- The same link one row deeper.
export
deeper : RowLink ctx -> RowLink (x :: ctx)
deeper (MkRowLink (MkRowIx p at) d) = MkRowLink (MkRowIx (S p) at) d

-- The links a region's atoms carry, each at its atom's row (the last atom is row 0).
export
atomsLinks : Atoms renv cenv out -> List (RowLink out)
atomsLinks AtomsNil = []
atomsLinks (AtomsSnoc rest (AtomRel ref)) = map (MkRowLink (MkRowIx 0 Refl)) (relRefDigests ref) ++ map deeper (atomsLinks rest)
atomsLinks (AtomsSnoc rest _) = map deeper (atomsLinks rest)
-- a builtin's columns are its function's, no declared digest
atomsLinks (AtomsBuiltin rest _ _) = map deeper (atomsLinks rest)

-- A field of a head's field list, proved.
data FieldAt : List (Attribute r) -> (ScalarTy r) -> Type where
  MkFieldAt : (pos : Nat) -> (0 at : fieldTyAt fs pos = Found tp) -> FieldAt fs tp

-- A head field that copies a column of a row of the context.
export
data HeadCopy : List (Heading r) -> List (Attribute r) -> Type where
  MkHeadCopy : FieldAt fs tp -> RowIx ctx h -> ColIx h tp -> HeadCopy ctx fs

-- The same copy one field further along the head.
later : HeadCopy ctx fs -> HeadCopy ctx (f :: fs)
later (MkHeadCopy (MkFieldAt p at) r c) = MkHeadCopy (MkFieldAt (S p) at) r c

-- The head's first field, when its term is a column.
copyOf : Expr ctx (attributeTy f) -> List (HeadCopy ctx (f :: fs))
copyOf (ECol r c) = [MkHeadCopy (MkFieldAt 0 Refl) r c]
copyOf _ = []

export
projCopies : Proj ctx fs -> List (HeadCopy ctx fs)
projCopies ProjNil = []
projCopies (ProjCons e rest) = copyOf e ++ map later (projCopies rest)

export
groupCopies : Grouping ctx fs -> List (HeadCopy ctx fs)
groupCopies GroupNil = []
groupCopies (GroupKey e rest) = copyOf e ++ map later (groupCopies rest)
groupCopies (GroupAgg _ _ _ rest) = map later (groupCopies rest)

-- The head field a copy makes of column `c` of row `r`.
copying : RowIx ctx h -> ColIx h tp -> HeadCopy ctx fs -> Lookup (FieldAt fs tp)
copying r c (MkHeadCopy {tp = t2} f r2 c2) = case sameRow r2 r of
  Missing => Missing
  Found (SameAs ph) => case sameCol (replace {p = \x => ColIx x t2} ph c2) c of
    Missing => Missing
    Found (SameAs pt) => Found (replace {p = FieldAt fs} pt f)

headCol : (tp : (ScalarTy r)) -> FieldAt {r} (attributes hd) tp -> ColIx hd tp
headCol tp (MkFieldAt p at) = MkColIx p tp at

-- A row's link, carried by every pair of head fields that copy its digest and its source from that row.
carried : List (HeadCopy ctx (attributes hd)) -> RowLink ctx -> List (DigestOf hd)
carried copies (MkRowLink r (MkDigestOf {tp} src d s)) =
  concatMap (\cd => case copying r d cd of
    Missing => []
    Found fd => concatMap (\cs => case copying r s cs of
      Missing => []
      Found fs => [MkDigestOf src (headCol TySha256 fd) (headCol tp fs)]) copies) copies

export
mint : List (HeadCopy ctx (attributes hd)) -> List (RowLink ctx) -> List (DigestOf hd)
mint copies = concatMap (carried copies)

-- The links both lists hold.
export
common : List (DigestOf h) -> List (DigestOf h) -> List (DigestOf h)
common xs ys = filter (\l => elem l ys) xs

-- The links of a term's head as row 0 of its context.
export
asRow : List (DigestOf h) -> List (RowLink (h :: ctx))
asRow = map (MkRowLink (MkRowIx 0 Refl))

mutual
  ||| The digest links a term's head carries: each pair of head fields that, in every row, hold a declared digest and
  ||| the field it digests, both copied from one row of a relation that declares the link. A union or a recursion
  ||| carries the links every arm carries; a let-bound relation, a rows parameter, a constant relation and a call
  ||| carry none.
  public export
  headDigests : Rel renv cenv h -> List (DigestOf h)
  headDigests (Join hd atoms _ p _ _) = mint (projCopies p) (atomsLinks atoms)
  headDigests (GroupBy hd input g _) = mint (groupCopies g) (asRow (headDigests input))
  headDigests (OrderLimit input _ _) = headDigests input
  headDigests (FacetUnion a b rest _) = armsDigests rest (common (headDigests a) (headDigests b))
  headDigests (Fix base arm _) = common (headDigests base) (headDigests arm)
  headDigests (Let _ body _) = headDigests body
  headDigests (DJoin DSemi left _ SemiOut _) = headDigests left
  headDigests (DJoin DAnti left _ AntiOut _) = headDigests left
  headDigests (DJoin DInner left right (InnerOut hd p) _) =
    mint (projCopies p) (asRow (headDigests right) ++ map deeper (asRow (headDigests left)))
  headDigests (DJoin DMark left _ (MarkOut hd p) _) = mint (projCopies p) (map deeper (asRow (headDigests left)))

  -- The links of `acc` every arm carries too.
  public export
  armsDigests : List (Rel renv' cenv h) -> List (DigestOf h) -> List (DigestOf h)
  armsDigests [] acc = acc
  armsDigests (x :: xs) acc = armsDigests xs (common acc (headDigests x))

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
-- Relations read
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- Each function puts its relations before an accumulator, in reading order (linear in the term's size).
atomsRead : Atoms renv cenv out -> List QualName -> List QualName
atomsRead AtomsNil acc = acc
atomsRead (AtomsSnoc rest (AtomRel ref)) acc = atomsRead rest (relRefName ref :: acc)
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomsRead (AtomsSnoc rest _) acc = atomsRead rest acc
=======
atomsRead (AtomsSnoc rest (AtomDerived ref)) acc = atomsRead rest (derivedRefName ref :: acc)
atomsRead (AtomsSnoc rest _) acc = atomsRead rest acc
atomsRead (AtomsBuiltin rest _ hd) acc = atomsRead rest acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

mutual
  relationsReadOnto : Rel renv cenv h -> List QualName -> List QualName
  relationsReadOnto (Join _ atoms _ _ _ _) acc = atomsRead atoms acc
  relationsReadOnto (GroupBy _ input _ _) acc = relationsReadOnto input acc
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  relationsReadOnto (OrderLimit _ input _ _ _) acc = relationsReadOnto input acc
=======
  relationsReadOnto (OrderLimit input _ _) acc = relationsReadOnto input acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
  relationsReadOnto (FacetUnion a b rest _) acc = relationsReadOnto a (relationsReadOnto b (armsRead rest acc))
  relationsReadOnto (Fix base arm _) acc = relationsReadOnto base (relationsReadOnto arm acc)
  relationsReadOnto (Let bound body _) acc = relationsReadOnto bound (relationsReadOnto body acc)
  relationsReadOnto (DJoin _ left right _ _) acc = relationsReadOnto left (relationsReadOnto right acc)

  armsRead : List (Rel renv cenv h) -> List QualName -> List QualName
  armsRead [] acc = acc
  armsRead (a :: as) acc = relationsReadOnto a (armsRead as acc)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Which reads a walk of a term collects: every catalogue relation it reads (a table, a stored derived relation's
||| included, or a derived relation by its name), or only the derived relations it reads by their names (through their
||| definitions: no table holds their rows).
public export
data ReadsKept = EveryRead | ByDefinition

-- Each function puts its relations before an accumulator, in reading order (linear in the term's size).
atomsRead : ReadsKept -> Atoms renv cenv out -> List QualName -> List QualName
atomsRead _ AtomsNil acc = acc
atomsRead EveryRead (AtomsSnoc rest (AtomRel ref)) acc = atomsRead EveryRead rest (relRefName ref :: acc)
atomsRead k (AtomsSnoc rest (AtomDerived ref)) acc = atomsRead k rest (derivedRefName ref :: acc)
atomsRead k (AtomsSnoc rest _) acc = atomsRead k rest acc
atomsRead k (AtomsBuiltin rest _ hd) acc = atomsRead k rest acc

mutual
  relationsReadOnto : ReadsKept -> Rel renv cenv h -> List QualName -> List QualName
  relationsReadOnto k (Join _ atoms _ _ _ _) acc = atomsRead k atoms acc
  relationsReadOnto k (GroupBy _ input _ _) acc = relationsReadOnto k input acc
  relationsReadOnto k (OrderLimit input _ _) acc = relationsReadOnto k input acc
  relationsReadOnto k (FacetUnion a b rest _) acc = relationsReadOnto k a (relationsReadOnto k b (armsRead k rest acc))
  relationsReadOnto k (Fix base arm _) acc = relationsReadOnto k base (relationsReadOnto k arm acc)
  relationsReadOnto k (Let bound body _) acc = relationsReadOnto k bound (relationsReadOnto k body acc)
  relationsReadOnto k (DJoin _ left right _ _) acc = relationsReadOnto k left (relationsReadOnto k right acc)

  armsRead : ReadsKept -> List (Rel renv cenv h) -> List QualName -> List QualName
  armsRead _ [] acc = acc
  armsRead k (a :: as) acc = relationsReadOnto k a (armsRead k as acc)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every catalogue relation a term reads (base or derived), let-bound relations included, in reading order, repeats
||| kept.
export
relationsRead : Rel renv cenv h -> List QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
relationsRead r = relationsReadOnto r []

||| A term with its environments and heading, for lists of terms of different shapes.
public export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record SomeRel where
  constructor MkSomeRel
  someRenv : List Heading
  someCenv : List Heading
  someHeading : Heading
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationsRead r = relationsReadOnto EveryRead r []

||| The derived relations a term reads by their names, through their definitions (a stored one is read as its table,
||| no such read), in reading order, repeats kept.
export
derivedReadsByName : Rel renv cenv h -> List QualName
derivedReadsByName r = relationsReadOnto ByDefinition r []

||| A term with its environments and heading, for lists of terms of different shapes.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record SomeRel (0 r : Roster) where
  constructor MkSomeRel
  someRenv : List (Heading r)
  someCenv : List (Heading r)
  someHeading : (Heading r)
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
  someRel : Rel someRenv someCenv someHeading

------------------------------------------------------------------------------------------------------------------------
-- Headings at run time
------------------------------------------------------------------------------------------------------------------------

||| A heading as a value whose type is that heading (the indices of `Rel` are erased).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data HeadingOf : Heading -> Type where
  MkHeadingOf : (h : Heading) -> HeadingOf h

export
atomHeadingOf : Atom renv cenv h -> HeadingOf h
atomHeadingOf (AtomRel (MkRelRef _ hd _)) = MkHeadingOf hd
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data HeadingOf : (Heading r) -> Type where
  MkHeadingOf : (h : (Heading r)) -> HeadingOf {r} h

export
atomHeadingOf : Atom renv cenv h -> HeadingOf h
atomHeadingOf (AtomRel (MkRelRef _ hd _ _)) = MkHeadingOf hd
atomHeadingOf (AtomDerived (MkDerivedRef _ hd _)) = MkHeadingOf hd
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
atomHeadingOf (AtomLet hd _) = MkHeadingOf hd
atomHeadingOf (AtomRows _ hd) = MkHeadingOf hd
atomHeadingOf (AtomValues hd _) = MkHeadingOf hd
atomHeadingOf (AtomCall _ hd _) = MkHeadingOf hd

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A builtin's heading, its function's.
export
builtinHeadingOf : Builtin ctx f -> HeadingOf (builtinHeading f)
builtinHeadingOf (BRest _ _) = MkHeadingOf restHeading
builtinHeadingOf (BSplit _ _) = MkHeadingOf piecesHeading
builtinHeadingOf (BSplitLast _ _) = MkHeadingOf splitLastHeading
builtinHeadingOf (BTokens _) = MkHeadingOf tokensHeading
builtinHeadingOf (BSeries _ _) = MkHeadingOf seriesHeading
builtinHeadingOf (BSumArm _ _ _ h) = MkHeadingOf h

||| The catalogue relation an atom reads by its name, stored or derived, with its heading; Missing for any other atom.
export
namedRead : Atom renv cenv h -> Lookup (QualName, HeadingOf h)
namedRead (AtomRel (MkRelRef q hd _ _)) = Found (q, MkHeadingOf hd)
namedRead (AtomDerived (MkDerivedRef q hd _)) = Found (q, MkHeadingOf hd)
namedRead _ = Missing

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
mutual
  ||| A term's heading, read from the node that states it.
  export
  headingOfRel : Rel renv cenv h -> HeadingOf h
  headingOfRel (Join hd _ _ _ _ _) = MkHeadingOf hd
  headingOfRel (GroupBy hd _ _ _) = MkHeadingOf hd
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  headingOfRel (OrderLimit _ input _ _ _) = headingOfRel input
=======
  headingOfRel (OrderLimit input _ _) = headingOfRel input
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  headingOfRel (OrderLimit input _ _) = headingOfRel input
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  headingOfRel (OrderLimit input _ _) = headingOfRel input
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  headingOfRel (OrderLimit input _ _) = headingOfRel input
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  headingOfRel (FacetUnion a _ _ _) = headingOfRel a
  headingOfRel (Fix base _ _) = headingOfRel base
  headingOfRel (Let _ body _) = headingOfRel body
  headingOfRel (DJoin _ left _ out _) = doutHeading left out

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  doutHeading : Rel renv cenv l -> DOut k cenv l r h -> HeadingOf h
  doutHeading left SemiOut = headingOfRel left
  doutHeading left AntiOut = headingOfRel left
  doutHeading _ (InnerOut hd _) = MkHeadingOf hd
  doutHeading _ (OneOut hd _) = MkHeadingOf hd
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  doutHeading : Rel renv cenv l -> DOut k cenv l rh h -> HeadingOf h
  doutHeading left SemiOut = headingOfRel left
  doutHeading left AntiOut = headingOfRel left
  doutHeading _ (InnerOut hd _) = MkHeadingOf hd
  doutHeading _ (MarkOut hd _) = MkHeadingOf hd

------------------------------------------------------------------------------------------------------------------------
-- Added tuples read
------------------------------------------------------------------------------------------------------------------------

-- The relations whose added tuples an atom list reads, before an accumulator.
atomsAdded : Atoms renv cenv out -> List QualName -> List QualName
atomsAdded AtomsNil acc = acc
atomsAdded (AtomsSnoc rest (AtomRows (RowsAdded q) _)) acc = atomsAdded rest (q :: acc)
atomsAdded (AtomsSnoc rest _) acc = atomsAdded rest acc
atomsAdded (AtomsBuiltin rest _ _) acc = atomsAdded rest acc

mutual
  addedOnto : Rel renv cenv h -> List QualName -> List QualName
  addedOnto (Join _ atoms _ _ _ _) acc = atomsAdded atoms acc
  addedOnto (GroupBy _ input _ _) acc = addedOnto input acc
  addedOnto (OrderLimit input _ _) acc = addedOnto input acc
  addedOnto (FacetUnion a b rest _) acc = addedOnto a (addedOnto b (armsAdded rest acc))
  addedOnto (Fix base arm _) acc = addedOnto base (addedOnto arm acc)
  addedOnto (Let bound body _) acc = addedOnto bound (addedOnto body acc)
  addedOnto (DJoin _ left right _ _) acc = addedOnto left (addedOnto right acc)

  armsAdded : List (Rel renv cenv h) -> List QualName -> List QualName
  armsAdded [] acc = acc
  armsAdded (a :: as) acc = addedOnto a (armsAdded as acc)

mutual
  nestedAddedOnto : NestedPlan renv cenv t -> List QualName -> List QualName
  nestedAddedOnto (MkNestedPlan root _ cs) acc = addedOnto root (childrenAddedOnto cs acc)

  childrenAddedOnto : Children renv ctx cs -> List QualName -> List QualName
  childrenAddedOnto NoChildren acc = acc
  childrenAddedOnto (Child _ _ p rest) acc = nestedAddedOnto p (childrenAddedOnto rest acc)

||| The relations whose added tuples (RowsAdded) a nested plan reads at any depth, in reading order, repeats kept.
export
nestedAdded : NestedPlan renv cenv t -> List QualName
nestedAdded p = nestedAddedOnto p []

||| The relations whose added tuples a term reads, in reading order, repeats kept.
export
relAdded : Rel renv cenv h -> List QualName
relAdded r = addedOnto r []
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
