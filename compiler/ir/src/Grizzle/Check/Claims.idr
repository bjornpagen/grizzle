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
import Grizzle.Check.Place
import Grizzle.Check.Reads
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
claimFieldName : ClaimField s c -> UserName
claimFieldName f = f.entry.name

-- The field of a claims declaration named n, or Missing.
fieldNamed : (s : CheckedSchema) -> (c : Decl (envOf s) KClaims) -> String -> Lookup (ClaimField s c)
fieldNamed s c n = mapLookup MkClaimField (findFirst (\e => userNameText e.name == n) (neToList (claimsSig (envOf s) c).fields))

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
heldField : HeldClaim s p -> UserName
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
holdClaim : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (claims : String) -> (field : String)
         -> Either RefusalKind (HeldClaim s p)
holdClaim s nt p c f = case lookupName nt KClaims c of
  Missing => Left (UnknownDeclaration DeclClaims c NoNearest)
  Found d => case elemOfClaims d (principalClaims s p) of
    Missing => Left (ClaimsNotHeld (declPath (envOf s) p) (declName (envOf s) d))
    Found e => case fieldNamed s d f of
      Missing => Left (ClaimNotDeclared c f)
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
  ||| Every claim leaf of a term, at its place: the leaf, its claims and its field.
  export
  claimLeaves : (e : ExprDesc) -> At e -> List ((x : ExprDesc ** At x), Name, Name)
  claimLeaves (ExprClaim c a) p = [((ExprClaim c a ** p), c, a)]
  claimLeaves (ExprCompute fn args) p = leavesList args (places (computeArgs p))
  claimLeaves (ExprCompare op l r) p = claimLeaves l (compareLeft p) ++ claimLeaves r (compareRight p)
  claimLeaves (ExprAnd xs) p = leaves1 xs (places1 (andArgs p))
  claimLeaves (ExprOr xs) p = leaves1 xs (places1 (orArgs p))
  claimLeaves (ExprNot x) p = claimLeaves x (notArg p)
  claimLeaves (ExprCond x a b) p = claimLeaves x (condPred p) ++ claimLeaves a (condWhenTrue p) ++ claimLeaves b (condWhenFalse p)
  claimLeaves (ExprBetween x lo hi) p = claimLeaves x (betweenArg p) ++ claimLeaves lo (betweenLow p) ++ claimLeaves hi (betweenHigh p)
  claimLeaves (ExprIn x vs) p = claimLeaves x (inArg p)
  claimLeaves (ExprCast t x) p = claimLeaves x (castArg p)
  claimLeaves (ExprSemijoin src bs) p = sourceLeaves src (semijoinSource p) ++ bindingLeaves bs (places (semijoinBindings p))
  claimLeaves (ExprAntijoin src bs) p = sourceLeaves src (antijoinSource p) ++ bindingLeaves bs (places (antijoinBindings p))
  claimLeaves (ExprCall f args) p = argLeaves args (places (callArgs p))
  claimLeaves (ExprConstantAt r a ks) p = leaves1 ks (places1 (constantAtKey p))
  claimLeaves (ExprConstantHas r ks) p = leaves1 ks (places1 (constantHasKey p))
  claimLeaves (ExprSumTag x) p = claimLeaves x (sumTagArg p)
  claimLeaves (ExprSumAttribute x t a) p = claimLeaves x (sumAttributeArg p)
  claimLeaves (ExprSumMake s t args) p = argLeaves args (places (sumMakeAttributes p))
  claimLeaves (ExprCases x arms) p = claimLeaves x (casesSubject p) ++ arms1Leaves arms (places1 (casesArms p))
  claimLeaves (ExprAttribute _ _) _ = []
  claimLeaves (ExprOuter _) _ = []
  claimLeaves (ExprParam _) _ = []
  claimLeaves ExprValue _ = []
  claimLeaves (ExprField _) _ = []
  claimLeaves (ExprRow _) _ = []
  claimLeaves (ExprInput _) _ = []
  claimLeaves (ExprOutput _) _ = []
  claimLeaves ExprElement _ = []
  claimLeaves (ExprElementAttribute _) _ = []
  claimLeaves ExprTransactionTime _ = []
  claimLeaves (ExprLiteral _) _ = []

  leavesList : (xs : List ExprDesc) -> Places xs -> List ((x : ExprDesc ** At x), Name, Name)
  leavesList [] PNil = []
  leavesList (x :: xs) (PCons a rest) = claimLeaves x a ++ leavesList xs rest

  leaves1 : (xs : NonEmpty ExprDesc) -> Places1 xs -> List ((x : ExprDesc ** At x), Name, Name)
  leaves1 (MkNonEmpty x xs) (PFirst a rest) = claimLeaves x a ++ leavesList xs rest

  argLeaves : (as : List ArgumentDesc) -> Places as -> List ((x : ExprDesc ** At x), Name, Name)
  argLeaves [] PNil = []
  argLeaves (MkArgument n v :: xs) (PCons a rest) = claimLeaves v (argumentValue a) ++ argLeaves xs rest

  bindingLeaves : (bs : List BindingDesc) -> Places bs -> List ((x : ExprDesc ** At x), Name, Name)
  bindingLeaves [] PNil = []
  bindingLeaves (MkBinding n v :: xs) (PCons a rest) = claimLeaves v (bindingValue a) ++ bindingLeaves xs rest

  armLeaves : (as : List CaseArmDesc) -> Places as -> List ((x : ExprDesc ** At x), Name, Name)
  armLeaves [] PNil = []
  armLeaves (MkCaseArm t v :: xs) (PCons a rest) = claimLeaves v (caseArmValue a) ++ armLeaves xs rest

  arms1Leaves : (as : NonEmpty CaseArmDesc) -> Places1 as -> List ((x : ExprDesc ** At x), Name, Name)
  arms1Leaves (MkNonEmpty (MkCaseArm t v) xs) (PFirst a rest) = claimLeaves v (caseArmValue a) ++ armLeaves xs rest

  sourceLeaves : (s : SourceDesc) -> At s -> List ((x : ExprDesc ** At x), Name, Name)
  sourceLeaves (SourceQuery n bind rs) p = argLeaves bind (places (sourceQueryBind p))
  sourceLeaves (SourceCall f args) p = argLeaves args (places (sourceCallArgs p))
  sourceLeaves (SourceRelation _) _ = []
  sourceLeaves (SourceRelationParam _) _ = []
  sourceLeaves (SourceLet _) _ = []
  sourceLeaves (SourceAdded _) _ = []
  sourceLeaves SourceSelf _ = []
  sourceLeaves (SourceSumArm c t) p = claimLeaves c (sourceSumArmCell p)
  sourceLeaves (SourceBuiltin (BuiltinRest t x)) p = claimLeaves t (restText p) ++ claimLeaves x (restPrefix p)
  sourceLeaves (SourceBuiltin (BuiltinSplit t sep)) p = claimLeaves t (splitText p)
  sourceLeaves (SourceBuiltin (BuiltinSplitLast t sep)) p = claimLeaves t (splitLastText p)
  sourceLeaves (SourceBuiltin (BuiltinTokens t)) p = claimLeaves t (tokensText p)
  sourceLeaves (SourceBuiltin (BuiltinSeries l h)) p = claimLeaves l (seriesLow p) ++ claimLeaves h (seriesHigh p)

||| Every claim a term of p's policy reads, each held by p, or every leaf's refusal at its node. One HeldClaim a
||| distinct (claims, field), in first-read order.
export
heldBy : (s : CheckedSchema) -> NameTable (envOf s) -> (p : Decl (envOf s) KPrincipal) -> (e : ExprDesc) -> At e -> Outcome (List (HeldClaim s p))
heldBy s nt p e at =
  let leaves = claimLeaves e at
      decided = map (\((_ ** q), c, f) => case holdClaim s nt p c.text f.text of
                       Right h => Done h
                       Left k => Refused (MkNonEmpty (refusePlaced q k) [])) leaves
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
heldTermClaims s hs = HeldClaims (\c, f => case findFirst (\h => (declName (envOf s) h.claims).name == c && userNameText h.field.entry.name == f) hs of
  Found h => ClaimHeld (heldSpec s h)
  Missing => ClaimRefused (ClaimNotDeclared c f))

||| A claim leaf `claims.field` read by a program's term: its claims declaration and its ClaimSpec, or the refusal its
||| node takes (claims not declared, or a field they lack), the claims resolved by the admission's name table. A program
||| holds no claims of its own: whether each caller holds them is its binding's (Check.Access's ClaimsCovered over the
||| program's claims read), so no principal lacking them is bound to the program, and the claim is read through its
||| accessor, callable by the holders' roles alone.
export
programClaim : (s : CheckedSchema) -> NameTable (envOf s) -> (claims : String) -> (field : String)
            -> Either RefusalKind (Decl (envOf s) KClaims, (ClaimSpec (rosterOf (envOf s))))
programClaim s nt c f = case lookupName nt KClaims c of
  Missing => Left (UnknownDeclaration DeclClaims c NoNearest)
  Found d => case fieldNamed s d f of
    Missing => Left (ClaimNotDeclared c f)
    Found fd =>
      let e = claimsSig (envOf s) d
          fe = fd.entry in
      Right (d, mintClaimSpec (declName (envOf s) d) e.name fe.name e.origin fe.type fe.base fe.presence)

||| The claims a program's terms read: every field of every declared claims (programClaim's), held or not by a caller
||| as each binding decides.
export
programTermClaims : (s : CheckedSchema) -> NameTable (envOf s) -> (TermClaims (rosterOf (envOf s)))
programTermClaims s nt = HeldClaims (\c, f => case programClaim s nt c f of
  Left k => ClaimRefused k
  Right (_, spec) => ClaimHeld spec)

||| The claims declarations a program's terms read, each once, in first-read order (the set each binding's
||| ClaimsCovered is over). A leaf naming no declared claims reads none: the typer refused it at its node.
export
programClaimsRead : (s : CheckedSchema) -> NameTable (envOf s) -> List ExprDesc -> List (Decl (envOf s) KClaims)
programClaimsRead s nt es =
  reverse (foldl (\acc, (c, f) => case programClaim s nt c.text f.text of
                      Left _ => acc
                      Right (d, _) => case elemOfClaims d acc of
                        Found _ => acc
                        Missing => d :: acc) [] (concatMap (leafReads claimOf) es))
  where
    claimOf : ExprDesc -> List (Name, Name)
    claimOf (ExprClaim c a) = [(c, a)]
    claimOf _ = []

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
