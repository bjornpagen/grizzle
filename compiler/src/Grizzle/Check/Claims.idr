||| The principal contract: what claims a checked principal may read, and the one value every pass after the check reads
||| them by. A principal is anonymous (it holds no claims) or authenticated (it holds claims, so it reads at
||| least one field); a claim a policy reads is a HeldClaim of that policy's principal, decided once at admission
||| (claims not declared, not held, or a field they lack, each refused at its node); and every claim term downstream is
||| the ClaimSpec minted from a HeldClaim here and nowhere else.
module Grizzle.Check.Claims

import Data.List
import Data.List.Elem
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Logical.Claim
import Grizzle.Logical.Typing
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Resolve
import Grizzle.Check.Catalogue

%default total

||| One field of one claims declaration: minted only by fieldNamed, from the declaration's own checked fields.
export
record ClaimField (s : CheckedSchema) (c : Decl (envOf s) KClaims) where
  constructor MkClaimField
  entry : ClaimFieldEntry (rosterOf (envOf s))

export
claimFieldName : ClaimField s c -> IdentName
claimFieldName f = f.entry.name

-- The field of a claims declaration named n, or Missing.
fieldNamed : (s : CheckedSchema) -> (c : Decl (envOf s) KClaims) -> String -> Lookup (ClaimField s c)
fieldNamed s c n = mapLookup MkClaimField (findFirst (\e => identNameText e.name == n) (neToList (claimsSig (envOf s) c).fields))

-- Every field of a claims declaration, in its declared order.
fieldsOf : (s : CheckedSchema) -> (c : Decl (envOf s) KClaims) -> NonEmpty (ClaimField s c)
fieldsOf s c = neMap MkClaimField (claimsSig (envOf s) c).fields

||| A field of claims the principal p holds: the claims declaration, proof p names it among its claims, and the field.
||| Its constructor is private: holdClaim and principalSlice mint it, so a HeldClaim s p is one of p's and no other's.
export
record HeldClaim (s : CheckedSchema) (p : Decl (envOf s) KPrincipal) where
  constructor MkHeldClaim
  claims : Decl (envOf s) KClaims
  0 held : Elem claims (principalClaims s p)
  field : ClaimField s claims

export
heldClaims : HeldClaim s p -> Decl (envOf s) KClaims
heldClaims = (.claims)

export
heldField : HeldClaim s p -> IdentName
heldField h = h.field.entry.name

||| The ClaimSpec of a held claim: the one mint of a ClaimSpec.
export
heldSpec : (s : CheckedSchema) -> {0 p : Decl (envOf s) KPrincipal} -> HeldClaim s p -> (ClaimSpec (rosterOf (envOf s)))
heldSpec s h =
  let e = claimsSig (envOf s) h.claims
      f = h.field.entry in
  mintClaimSpec (declName (envOf s) h.claims) e.name f.name e.origin f.type f.base f.presence

||| Where a claims declaration stands in a list, or Missing.
export
elemOfClaims : (c : Decl (envOf s) KClaims) -> (xs : List (Decl (envOf s) KClaims)) -> Lookup (Elem c xs)
elemOfClaims _ [] = Missing
elemOfClaims c (x :: xs) = case decEqDecl c x of
  Yes Refl => Found Here
  No _ => mapLookup There (elemOfClaims c xs)

||| A claim leaf `claims.field` read by p: the HeldClaim, or the refusal its node takes: claims not declared
||| (UnknownDeclaration), declared but not among p's (ClaimsNotHeld), or held but lacking the field (ClaimNotDeclared).
||| No outcome reads as "no restriction".
export
holdClaim : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (claims : Name) -> (field : String)
         -> Either RefusalKind (HeldClaim s p)
holdClaim s nt p c f = case lookupName nt KClaims c of
  Missing => Left (UnknownDeclaration DeclClaims c.text NoNearest)
  Found d => case elemOfClaims d (principalClaims s p) of
    Missing => Left (ClaimsNotHeld (declPath (envOf s) p) (declName (envOf s) d))
    Found e => case fieldNamed s d f of
      Missing => Left (ClaimNotDeclared c.text f)
      Found fd => Right (MkHeldClaim d e fd)

||| What a principal may read: nothing (anonymous: it names no claims), or every field of every claims it names
||| (authenticated: at least one, since each claims declaration has a field). Never an empty map standing for either.
public export
data PrincipalClaims : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> Type where
  Anonymous : PrincipalClaims s p
  Authenticated : NonEmpty (HeldClaim s p) -> PrincipalClaims s p

-- Every field of a held claims declaration, each its HeldClaim.
heldFields : (s : CheckedSchema) -> (p : Decl (envOf s) KPrincipal) -> (c : Decl (envOf s) KClaims) -> Elem c (principalClaims s p) -> NonEmpty (HeldClaim s p)
heldFields s p c e = neMap (MkHeldClaim c e) (fieldsOf s c)

-- The held fields of a suffix of p's claims, each with its proof.
slice : (s : CheckedSchema) -> (p : Decl (envOf s) KPrincipal) -> (cs : List (Decl (envOf s) KClaims)) -> ({0 c : Decl (envOf s) KClaims} -> Elem c cs -> Elem c (principalClaims s p))
     -> List (HeldClaim s p)
slice _ _ [] _ = []
slice s p (c :: cs) into = neToList (heldFields s p c (into Here)) ++ slice s p cs (\e => into (There e))

||| A principal's whole slice: Anonymous when it names no claims, else every field of every claims it names.
export
principalSlice : (s : CheckedSchema) -> (p : Decl (envOf s) KPrincipal) -> PrincipalClaims s p
principalSlice s p = case slice s p (principalClaims s p) id of
  [] => Anonymous
  (h :: hs) => Authenticated (MkNonEmpty h hs)

mutual
  ||| Every claim leaf of a term, at its node: `(path, claims, field)`.
  export
  claimLeaves : JsonPath -> ExprDesc -> List (JsonPath, Name, Name)
  claimLeaves p (ExprClaim c a) = [(p, c, a)]
  claimLeaves p (ExprCompute _ args) = leavesList (p ++ [AtKey "args"]) 0 args
  claimLeaves p (ExprCompare _ l r) = claimLeaves (p ++ [AtKey "left"]) l ++ claimLeaves (p ++ [AtKey "right"]) r
  claimLeaves p (ExprAnd (MkNonEmpty x xs)) = claimLeaves (p ++ [AtKey "args", AtIndex 0]) x ++ leavesList (p ++ [AtKey "args"]) 1 xs
  claimLeaves p (ExprOr (MkNonEmpty x xs)) = claimLeaves (p ++ [AtKey "args", AtIndex 0]) x ++ leavesList (p ++ [AtKey "args"]) 1 xs
  claimLeaves p (ExprNot x) = claimLeaves (p ++ [AtKey "arg"]) x
  claimLeaves p (ExprCond x a b) =
    claimLeaves (p ++ [AtKey "pred"]) x ++ claimLeaves (p ++ [AtKey "whenTrue"]) a ++ claimLeaves (p ++ [AtKey "whenFalse"]) b
  claimLeaves p (ExprBetween x lo hi) =
    claimLeaves (p ++ [AtKey "arg"]) x ++ claimLeaves (p ++ [AtKey "low"]) lo ++ claimLeaves (p ++ [AtKey "high"]) hi
  claimLeaves p (ExprIn x _) = claimLeaves (p ++ [AtKey "arg"]) x
  claimLeaves p (ExprCast _ x) = claimLeaves (p ++ [AtKey "arg"]) x
  claimLeaves p (ExprSemijoin src bs) = sourceLeaves (p ++ [AtKey "source"]) src ++ bindingLeaves (p ++ [AtKey "bindings"]) 0 bs
  claimLeaves p (ExprAntijoin src bs) = sourceLeaves (p ++ [AtKey "source"]) src ++ bindingLeaves (p ++ [AtKey "bindings"]) 0 bs
  claimLeaves p (ExprCall _ args) = argLeaves (p ++ [AtKey "args"]) 0 args
  claimLeaves p (ExprConstantAt _ _ (MkNonEmpty x xs)) = claimLeaves (p ++ [AtKey "key", AtIndex 0]) x ++ leavesList (p ++ [AtKey "key"]) 1 xs
  claimLeaves p (ExprConstantHas _ (MkNonEmpty x xs)) = claimLeaves (p ++ [AtKey "key", AtIndex 0]) x ++ leavesList (p ++ [AtKey "key"]) 1 xs
  claimLeaves p (ExprSumTag x) = claimLeaves (p ++ [AtKey "arg"]) x
  claimLeaves p (ExprSumAttribute x _ _) = claimLeaves (p ++ [AtKey "arg"]) x
  claimLeaves p (ExprSumMake _ _ args) = argLeaves (p ++ [AtKey "attributes"]) 0 args
  claimLeaves p (ExprCases x (MkNonEmpty a as)) =
    claimLeaves (p ++ [AtKey "subject"]) x ++ armLeaf (p ++ [AtKey "arms"]) 0 a ++ armLeaves (p ++ [AtKey "arms"]) 1 as
  claimLeaves _ (ExprAttribute _ _) = []
  claimLeaves _ (ExprOuter _) = []
  claimLeaves _ (ExprParam _) = []
  claimLeaves _ ExprValue = []
  claimLeaves _ (ExprField _) = []
  claimLeaves _ (ExprRow _) = []
  claimLeaves _ (ExprInput _) = []
  claimLeaves _ (ExprOutput _) = []
  claimLeaves _ ExprElement = []
  claimLeaves _ (ExprElementAttribute _) = []
  claimLeaves _ ExprTransactionTime = []
  claimLeaves _ (ExprLiteral _) = []

  leavesList : JsonPath -> Nat -> List ExprDesc -> List (JsonPath, Name, Name)
  leavesList _ _ [] = []
  leavesList p i (x :: xs) = claimLeaves (p ++ [AtIndex i]) x ++ leavesList p (S i) xs

  argLeaves : JsonPath -> Nat -> List ArgumentDesc -> List (JsonPath, Name, Name)
  argLeaves _ _ [] = []
  argLeaves p i (MkArgument _ v :: xs) = claimLeaves (p ++ [AtIndex i, AtKey "value"]) v ++ argLeaves p (S i) xs

  bindingLeaves : JsonPath -> Nat -> List BindingDesc -> List (JsonPath, Name, Name)
  bindingLeaves _ _ [] = []
  bindingLeaves p i (MkBinding _ v :: xs) = claimLeaves (p ++ [AtIndex i, AtKey "value"]) v ++ bindingLeaves p (S i) xs

  armLeaves : JsonPath -> Nat -> List CaseArmDesc -> List (JsonPath, Name, Name)
  armLeaves _ _ [] = []
  armLeaves p i (x :: xs) = armLeaf p i x ++ armLeaves p (S i) xs

  armLeaf : JsonPath -> Nat -> CaseArmDesc -> List (JsonPath, Name, Name)
  armLeaf p i (MkCaseArm _ v) = claimLeaves (p ++ [AtIndex i, AtKey "value"]) v

  sourceLeaves : JsonPath -> SourceDesc -> List (JsonPath, Name, Name)
  sourceLeaves p (SourceQuery _ bind _) = argLeaves (p ++ [AtKey "bind"]) 0 bind
  sourceLeaves p (SourceCall _ args) = argLeaves (p ++ [AtKey "args"]) 0 args
  sourceLeaves _ (SourceRelation _) = []
  sourceLeaves _ (SourceRelationParam _) = []
  sourceLeaves _ (SourceLet _) = []
  sourceLeaves _ (SourceAdded _) = []
  sourceLeaves _ SourceSelf = []
  sourceLeaves p (SourceBuiltin c) = builtinLeaves p c
  sourceLeaves p (SourceSumArm c _) = claimLeaves (p ++ [AtKey "cell"]) c
  sourceLeaves _ (SourceRequest _) = []
  sourceLeaves _ (SourceRequestSequence _ _) = []

  builtinLeaves : JsonPath -> BuiltinDesc -> List (JsonPath, Name, Name)
  builtinLeaves p (BuiltinRest t x) = claimLeaves (p ++ [AtKey "text"]) t ++ claimLeaves (p ++ [AtKey "prefix"]) x
  builtinLeaves p (BuiltinSplit t _) = claimLeaves (p ++ [AtKey "text"]) t
  builtinLeaves p (BuiltinSplitLast t _) = claimLeaves (p ++ [AtKey "text"]) t
  builtinLeaves p (BuiltinTokens t) = claimLeaves (p ++ [AtKey "text"]) t
  builtinLeaves p (BuiltinSeries l h) = claimLeaves (p ++ [AtKey "low"]) l ++ claimLeaves (p ++ [AtKey "high"]) h

||| Every claim a term of p's policy reads, each held by p, or every leaf's refusal at its node. One HeldClaim a
||| distinct (claims, field), in first-read order.
export
heldBy : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> JsonPath -> ExprDesc -> Outcome (List (HeldClaim s p))
heldBy s nt p at e =
  let leaves = claimLeaves at e
      decided = map (\(q, c, f) => case holdClaim s nt p c f.text of
                       Right h => Done h
                       Left k => Refused (MkNonEmpty (MkRefusal (InDescription q) k) [])) leaves
  in mapOutcome distinct (gather decided)
  where
    gather : List (Outcome a) -> Outcome (List a)
    gather [] = Done []
    gather (Done x :: rest) = mapOutcome (x ::) (gather rest)
    gather (Internal i :: _) = Internal i
    gather (Refused r :: rest) = case gather rest of
      Refused q => Refused (r <+> q)
      Internal i => Internal i
      Done _ => Refused r
    same : HeldClaim s p -> HeldClaim s p -> Bool
    same a b = a.claims == b.claims && a.field.entry.name == b.field.entry.name
    distinct : List (HeldClaim s p) -> List (HeldClaim s p)
    distinct = go []
      where
        go : List (HeldClaim s p) -> List (HeldClaim s p) -> List (HeldClaim s p)
        go acc [] = reverse acc
        go acc (x :: xs) = if any (same x) acc then go acc xs else go (x :: acc) xs

||| The claims a term of p's policy may read, whose leaves are exactly the held claims hs: a leaf among them is its
||| spec; any other names no field the policy holds (admission resolved every leaf into hs, by the name table, so none
||| reaches the typer), refused as an undeclared claim rather than read as anything. No name is resolved here.
export
heldTermClaims : (s : CheckedSchema) -> {0 p : Decl (envOf s) KPrincipal} -> List (HeldClaim s p) -> (TermClaims (rosterOf (envOf s)))
heldTermClaims s hs = HeldClaims (\c, f => case findFirst (\h => (declName (envOf s) h.claims).name.userNameText == c.text && identNameText h.field.entry.name == f.text) hs of
  Found h => ClaimHeld (heldSpec s h)
  Missing => ClaimRefused (ClaimNotDeclared c.text f.text))

||| A claim leaf `claims.field` read by a program's term: its claims declaration and its ClaimSpec, or the refusal its
||| node takes (claims not declared, or a field they lack), the claims resolved by the admission's name table. A program
||| holds no claims of its own: whether each caller holds them is its binding's (Check.Access's ClaimsCovered over the
||| program's claims read), so no principal lacking them is bound to the program, and the claim is read through its
||| accessor, callable by the holders' roles alone.
export
programClaim : (s : CheckedSchema) -> NameTable (envOf s) -> (claims : Name) -> (field : String)
            -> Either RefusalKind (Decl (envOf s) KClaims, (ClaimSpec (rosterOf (envOf s))))
programClaim s nt c f = case lookupName nt KClaims c of
  Missing => Left (UnknownDeclaration DeclClaims c.text NoNearest)
  Found d => case fieldNamed s d f of
    Missing => Left (ClaimNotDeclared c.text f)
    Found fd =>
      let e = claimsSig (envOf s) d
          fe = fd.entry in
      Right (d, mintClaimSpec (declName (envOf s) d) e.name fe.name e.origin fe.type fe.base fe.presence)

||| The claims a program's terms read: every field of every declared claims (programClaim's), held or not by a caller
||| as each binding decides.
export
programTermClaims : (s : CheckedSchema) -> NameTable (envOf s) -> (TermClaims (rosterOf (envOf s)))
programTermClaims s nt = HeldClaims (\c, f => case programClaim s nt c f.text of
  Left k => ClaimRefused k
  Right (_, spec) => ClaimHeld spec)

||| The claims declarations a program's terms read, each once, in first-read order (the set each binding's
||| ClaimsCovered is over). A leaf naming no declared claims reads none: the typer refused it at its node.
export
programClaimsRead : (s : CheckedSchema) -> NameTable (envOf s) -> List ExprDesc -> List (Decl (envOf s) KClaims)
programClaimsRead s nt es =
  reverse (foldl (\acc, (_, c, f) => case programClaim s nt c f.text of
                      Left _ => acc
                      Right (d, _) => case elemOfClaims d acc of
                        Found _ => acc
                        Missing => d :: acc) [] (concatMap (claimLeaves []) es))

||| The paths of `e`'s claim leaves that stand as one side of an `=` conjunct of it: the top-level conjunction's (its
||| `and`s flattened) equalities, each side a claim leaf, or one under lowerAscii or lowercase (strict builtins: a side
||| holding no value compares as no value, never as another).
export
armSafeLeaves : JsonPath -> ExprDesc -> List JsonPath
armSafeLeaves p (ExprAnd (MkNonEmpty x xs)) = armSafeLeaves (p ++ [AtKey "args", AtIndex 0]) x ++ go 1 xs
  where
    go : Nat -> List ExprDesc -> List JsonPath
    go _ [] = []
    go i (y :: ys) = armSafeLeaves (p ++ [AtKey "args", AtIndex i]) y ++ go (S i) ys
armSafeLeaves p (ExprCompare CompareEq l r) = side (p ++ [AtKey "left"]) l ++ side (p ++ [AtKey "right"]) r
  where
    side : JsonPath -> ExprDesc -> List JsonPath
    side q (ExprClaim _ _) = [q]
    side q (ExprCompute FnLowerAscii [a]) = side (q ++ [AtKey "args", AtIndex 0]) a
    side q (ExprCompute FnLowercase [a]) = side (q ++ [AtKey "args", AtIndex 0]) a
    side _ _ = []
armSafeLeaves _ _ = []
