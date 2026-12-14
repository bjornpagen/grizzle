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
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env

%default total

||| One field of one claims declaration: minted only by fieldNamed, from the declaration's own checked fields.
export
record ClaimField (s : CheckedSchema) (c : Decl s DeclClaims) where
  constructor MkClaimField
  entry : ClaimFieldEntry

export
claimFieldName : ClaimField s c -> UserName
claimFieldName f = f.entry.name

-- The field of a claims declaration named n, or Missing.
fieldNamed : (c : Decl s DeclClaims) -> String -> Lookup (ClaimField s c)
fieldNamed c n = mapLookup MkClaimField (findFirst (\e => userNameText e.name == n) (neToList (claimsEntry c).fields))

-- Every field of a claims declaration, in its declared order.
fieldsOf : (c : Decl s DeclClaims) -> NonEmpty (ClaimField s c)
fieldsOf c = neMap MkClaimField (claimsEntry c).fields

||| A field of claims the principal p holds: the claims declaration, proof p names it among its claims, and the field.
||| Its constructor is private: holdClaim and principalSlice mint it, so a HeldClaim s p is one of p's and no other's.
export
record HeldClaim (s : CheckedSchema) (p : Decl s DeclPrincipal) where
  constructor MkHeldClaim
  claims : Decl s DeclClaims
  0 held : Elem claims (principalClaims p)
  field : ClaimField s claims

export
heldClaims : HeldClaim s p -> Decl s DeclClaims
heldClaims = (.claims)

export
heldField : HeldClaim s p -> UserName
heldField h = h.field.entry.name

||| The ClaimSpec of a held claim: the one mint of a ClaimSpec.
export
heldSpec : HeldClaim s p -> ClaimSpec
heldSpec h =
  let e = claimsEntry h.claims
      f = h.field.entry in
  mintClaimSpec (declName h.claims) e.name f.name e.origin f.type f.base

||| Where a claims declaration stands in a list, or Missing.
export
elemOfClaims : (c : Decl s DeclClaims) -> (xs : List (Decl s DeclClaims)) -> Lookup (Elem c xs)
elemOfClaims _ [] = Missing
elemOfClaims c (x :: xs) = case decEqDecl c x of
  Yes Refl => Found Here
  No _ => mapLookup There (elemOfClaims c xs)

||| A claim leaf `claims.field` read by p: the HeldClaim, or the refusal its node takes: claims not declared
||| (UnknownDeclaration), declared but not among p's (ClaimsNotHeld), or held but lacking the field (ClaimNotDeclared).
||| No outcome reads as "no restriction".
export
holdClaim : {s : CheckedSchema} -> (p : Decl s DeclPrincipal) -> (claims : String) -> (field : String)
         -> Either RefusalKind (HeldClaim s p)
holdClaim p c f = case lookupDecl s DeclClaims c of
  Missing => Left (UnknownDeclaration DeclClaims c NoNearest)
  Found d => case elemOfClaims d (principalClaims p) of
    Missing => Left (ClaimsNotHeld (declPath p) (declName d))
    Found e => case fieldNamed d f of
      Missing => Left (ClaimNotDeclared c f)
      Found fd => Right (MkHeldClaim d e fd)

||| What a principal may read: nothing (anonymous: it names no claims), or every field of every claims it names
||| (authenticated: at least one, since each claims declaration has a field). Never an empty map standing for either.
public export
data PrincipalClaims : (s : CheckedSchema) -> Decl s DeclPrincipal -> Type where
  Anonymous : PrincipalClaims s p
  Authenticated : NonEmpty (HeldClaim s p) -> PrincipalClaims s p

-- Every field of a held claims declaration, each its HeldClaim.
heldFields : (p : Decl s DeclPrincipal) -> (c : Decl s DeclClaims) -> Elem c (principalClaims p) -> NonEmpty (HeldClaim s p)
heldFields p c e = neMap (MkHeldClaim c e) (fieldsOf c)

-- The held fields of a suffix of p's claims, each with its proof.
slice : (p : Decl s DeclPrincipal) -> (cs : List (Decl s DeclClaims)) -> ({0 c : Decl s DeclClaims} -> Elem c cs -> Elem c (principalClaims p))
     -> List (HeldClaim s p)
slice _ [] _ = []
slice p (c :: cs) into = neToList (heldFields p c (into Here)) ++ slice p cs (\e => into (There e))

||| A principal's whole slice: Anonymous when it names no claims, else every field of every claims it names.
export
principalSlice : (p : Decl s DeclPrincipal) -> PrincipalClaims s p
principalSlice p = case slice p (principalClaims p) id of
  [] => Anonymous
  (h :: hs) => Authenticated (MkNonEmpty h hs)

mutual
  ||| Every claim leaf of a term, at its node: `(path, claims, field)`.
  export
  claimLeaves : JsonPath -> ExprDesc -> List (JsonPath, String, String)
  claimLeaves p (ExprClaim c a) = [(p, c.text, a.text)]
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

  leavesList : JsonPath -> Nat -> List ExprDesc -> List (JsonPath, String, String)
  leavesList _ _ [] = []
  leavesList p i (x :: xs) = claimLeaves (p ++ [AtIndex i]) x ++ leavesList p (S i) xs

  argLeaves : JsonPath -> Nat -> List ArgumentDesc -> List (JsonPath, String, String)
  argLeaves _ _ [] = []
  argLeaves p i (MkArgument _ v :: xs) = claimLeaves (p ++ [AtIndex i, AtKey "value"]) v ++ argLeaves p (S i) xs

  bindingLeaves : JsonPath -> Nat -> List BindingDesc -> List (JsonPath, String, String)
  bindingLeaves _ _ [] = []
  bindingLeaves p i (MkBinding _ v :: xs) = claimLeaves (p ++ [AtIndex i, AtKey "value"]) v ++ bindingLeaves p (S i) xs

  armLeaves : JsonPath -> Nat -> List CaseArmDesc -> List (JsonPath, String, String)
  armLeaves _ _ [] = []
  armLeaves p i (x :: xs) = armLeaf p i x ++ armLeaves p (S i) xs

  armLeaf : JsonPath -> Nat -> CaseArmDesc -> List (JsonPath, String, String)
  armLeaf p i (MkCaseArm _ v) = claimLeaves (p ++ [AtIndex i, AtKey "value"]) v

  sourceLeaves : JsonPath -> SourceDesc -> List (JsonPath, String, String)
  sourceLeaves p (SourceQuery _ bind) = argLeaves (p ++ [AtKey "bind"]) 0 bind
  sourceLeaves p (SourceCall _ args) = argLeaves (p ++ [AtKey "args"]) 0 args
  sourceLeaves _ (SourceRelation _) = []
  sourceLeaves _ (SourceRelationParam _) = []
  sourceLeaves _ SourceSelf = []

||| Every claim a term of p's policy reads, each held by p, or every leaf's refusal at its node. One HeldClaim a
||| distinct (claims, field), in first-read order.
export
heldBy : {s : CheckedSchema} -> (p : Decl s DeclPrincipal) -> JsonPath -> ExprDesc -> Outcome (List (HeldClaim s p))
heldBy p at e =
  let leaves = claimLeaves at e
      decided = map (\(q, c, f) => case holdClaim p c f of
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
    same a b = declName a.claims == declName b.claims && a.field.entry.name == b.field.entry.name
    distinct : List (HeldClaim s p) -> List (HeldClaim s p)
    distinct = go []
      where
        go : List (HeldClaim s p) -> List (HeldClaim s p) -> List (HeldClaim s p)
        go acc [] = reverse acc
        go acc (x :: xs) = if any (same x) acc then go acc xs else go (x :: acc) xs

||| The claims a term of p's policy may read, whose leaves are exactly the held claims hs: a leaf among them is its
||| spec; any other cannot reach the typer (admission resolved every leaf into hs), so it is refused at its node by
||| holdClaim's own decision rather than read as anything.
export
heldTermClaims : {s : CheckedSchema} -> (p : Decl s DeclPrincipal) -> List (HeldClaim s p) -> TermClaims
heldTermClaims p hs = HeldClaims (\c, f => case findFirst (\h => (declName h.claims).name == c && userNameText h.field.entry.name == f) hs of
  Found h => ClaimHeld (heldSpec h)
  Missing => case holdClaim p c f of
    Left k => ClaimRefused k
    Right _ => ClaimRefused (NotImplemented "a claim its policy's admission did not resolve"))

||| A claim leaf `claims.field` read by a program's term: its claims declaration and its ClaimSpec, or the refusal its
||| node takes (claims not declared, or a field they lack). A program holds no claims of its own: whether each caller
||| holds them is its binding's (Check.Access's ClaimsCovered over the program's claims read), so no principal lacking
||| them is bound to the program, and the claim is read through its accessor, callable by the holders' roles alone.
export
programClaim : {s : CheckedSchema} -> (claims : String) -> (field : String) -> Either RefusalKind (Decl s DeclClaims, ClaimSpec)
programClaim c f = case lookupDecl s DeclClaims c of
  Missing => Left (UnknownDeclaration DeclClaims c NoNearest)
  Found d => case fieldNamed d f of
    Missing => Left (ClaimNotDeclared c f)
    Found fd =>
      let e = claimsEntry d
          fe = fd.entry in
      Right (d, mintClaimSpec (declName d) e.name fe.name e.origin fe.type fe.base)

||| The claims a program's terms read: every field of every declared claims (programClaim's), held or not by a caller
||| as each binding decides.
export
programTermClaims : {s : CheckedSchema} -> TermClaims
programTermClaims = HeldClaims (\c, f => case programClaim {s} c f of
  Left k => ClaimRefused k
  Right (_, spec) => ClaimHeld spec)

||| The claims declarations a program's terms read, each once, in first-read order (the set each binding's
||| ClaimsCovered is over). A leaf naming no declared claims reads none: the typer refused it at its node.
export
programClaimsRead : {s : CheckedSchema} -> List ExprDesc -> List (Decl s DeclClaims)
programClaimsRead es = go [] (concatMap (claimLeaves []) es)
  where
    go : List (Decl s DeclClaims) -> List (JsonPath, String, String) -> List (Decl s DeclClaims)
    go acc [] = reverse acc
    go acc ((_, c, f) :: rest) = case programClaim {s} c f of
      Left _ => go acc rest
      Right (d, _) => case elemOfClaims d acc of
        Found _ => go acc rest
        Missing => go (d :: acc) rest
