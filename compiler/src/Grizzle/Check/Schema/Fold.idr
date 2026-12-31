||| Sequences and folds: v1's families and accumulated attributes, decided over the description (lane N-FOLDS).
|||
||| A fold combines its family's members' step values by its monoid in slot order, each owner's result in its end, and,
||| where its step names one, each member's running value before and after it. A sequence is the count fold of its
||| members: its owner's count accumulates one per member, and each member's position is the count before it. Both are
||| derived facts the program that appends a member writes: one keyed update of each owner its call appends under, the
||| members' accumulators read off it, so an appended member costs O(1) whatever its family already holds. Which
||| changes a monoid maintains so, `Maintains` states: an append by every monoid, a removal by a group alone.
module Grizzle.Check.Schema.Fold

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.TupleConstraint

%default total

--------------------------------------------------------------------------------
-- The algebra
--------------------------------------------------------------------------------

||| The types a monoid's plane is of: count counts into a natural; sum adds an exact integer (its sum past the type
||| refuses the write, 22003, never wraps); max keeps the greater integer.
public export
data Carries : MonoidDesc -> (ScalarTy r) -> Type where
  CountNatural : Carries {r} MonoidCount TyNatural
  SumInt2 : Carries {r} MonoidSum TyInt2
  SumInt4 : Carries {r} MonoidSum TyInt4
  SumInt8 : Carries {r} MonoidSum TyInt8
  SumNatural : Carries {r} MonoidSum TyNatural
  MaxInt2 : Carries {r} MonoidMax TyInt2
  MaxInt4 : Carries {r} MonoidMax TyInt4
  MaxInt8 : Carries {r} MonoidMax TyInt8
  MaxNatural : Carries {r} MonoidMax TyNatural

||| Whether a monoid admits a type, with the proof.
public export
carries : (m : MonoidDesc) -> (t : (ScalarTy r)) -> Lookup (Carries {r} m t)
carries MonoidCount TyNatural = Found CountNatural
carries MonoidSum TyInt2 = Found SumInt2
carries MonoidSum TyInt4 = Found SumInt4
carries MonoidSum TyInt8 = Found SumInt8
carries MonoidSum TyNatural = Found SumNatural
carries MonoidMax TyInt2 = Found MaxInt2
carries MonoidMax TyInt4 = Found MaxInt4
carries MonoidMax TyInt8 = Found MaxInt8
carries MonoidMax TyNatural = Found MaxNatural
carries _ _ = Missing

||| A monoid's identity on a type it admits: what its plane holds over no member (count's and sum's 0, max's least
||| value of its type).
public export
identity : Carries {r} m t -> Integer
identity CountNatural = 0
identity SumInt2 = 0
identity SumInt4 = 0
identity SumInt8 = 0
identity SumNatural = 0
identity MaxInt2 = -32768
identity MaxInt4 = -2147483648
identity MaxInt8 = -9223372036854775808
identity MaxNatural = 0

||| A monoid every step of which has an inverse: count (one less) and sum (the negated value). max has none.
public export
data IsGroup : MonoidDesc -> Type where
  CountIsGroup : IsGroup MonoidCount
  SumIsGroup : IsGroup MonoidSum

export
Uninhabited (IsGroup MonoidMax) where
  uninhabited CountIsGroup impossible
  uninhabited SumIsGroup impossible

export
isGroup : (m : MonoidDesc) -> Dec (IsGroup m)
isGroup MonoidCount = Yes CountIsGroup
isGroup MonoidSum = Yes SumIsGroup
isGroup MonoidMax = No absurd

||| A change of a family a write makes: a member appended past its owner's last, or a member removed.
public export
data FoldChange = AppendMember | RemoveMember

||| Which changes a write maintains a fold over in O(1) per member, without reading the family: an appended member
||| by every monoid (the end becomes end ⊕ step, a member's before the end before it), and a removed one by a group
||| alone (end ⊕ step⁻¹). A monoid with no inverse loses its end at a removal: no proof stands for it, so no program
||| removing a member of a max fold is written (its end would need the family read again).
public export
data Maintains : MonoidDesc -> FoldChange -> Type where
  ByAppend : Maintains m AppendMember
  ByInverse : IsGroup m -> Maintains m RemoveMember

||| A removal maintained, decided.
export
maintainsRemoval : (m : MonoidDesc) -> Dec (Maintains m RemoveMember)
maintainsRemoval m = case isGroup m of
  Yes g => Yes (ByInverse g)
  No no => No (\(ByInverse g) => no g)

||| A monoid that reads a step value: every one but count, which adds one per member.
public export
data ReadsValue : MonoidDesc -> Type where
  SumReads : ReadsValue MonoidSum
  MaxReads : ReadsValue MonoidMax

||| Whether a monoid reads a step value.
public export
readsValue : (m : MonoidDesc) -> Either (m = MonoidCount) (ReadsValue m)
readsValue MonoidCount = Left Refl
readsValue MonoidSum = Right SumReads
readsValue MonoidMax = Right MaxReads

--------------------------------------------------------------------------------
-- Decided over the description, by name
--------------------------------------------------------------------------------

||| A fold's step: one per member (count), a member's attribute, or a field of one arm of a sum-typed attribute.
public export
data StepAt : MonoidDesc -> Type where
  StepOne : StepAt MonoidCount
  StepValue : (0 reads : ReadsValue m) -> (attribute : Name) -> StepAt m
  StepSumField : (0 reads : ReadsValue m) -> (attribute : Name) -> (tag : Name) -> (field : Name) -> StepAt m

||| A fold's running values on its members: none, or each member's (before, after).
public export
data PairAt = PairNone | PairOf Name Name

||| How a family orders its members: by a position (a sequence), or not at all (a counted family).
public export
data OrderingAt = PositionAt String | CountedAt

||| A sequence admitted: its member and owner relations, the member's group attributes paired in order with its
||| owner's primary key's, its member's position and its owner's count.
public export
record SequenceAt where
  constructor MkSequenceAt
  member : QualName
  owner : QualName
  group : NonEmpty (String, String)
  ordering : OrderingAt
  count : String

||| A fold admitted: its constraint name, its family, its monoid over its plane's type, its step, its optional
||| row-local filter over members, its pair and its end.
public export
record FoldAt (0 r : Roster) where
  constructor MkFoldAt
  constraint : QualName
  family : String
  sequence : SequenceAt
  monoid : MonoidDesc
  plane : (ScalarTy r)
  admits : Carries {r} monoid plane
  step : StepAt monoid
  filter : Maybe Selection
  pair : PairAt
  end : Name

relationNamed : List (Nat, SchemaDesc) -> String -> Lookup (QualName, RelationDesc)
relationNamed layers n =
  firstFound (\(_, s) => case findFirst (\r => r.name.text == n) s.relations of
                           Found r => mapLookup (\u => (MkQualName (MkSchemaName s.name.text) u, r)) (textUserName n)
                           Missing => Missing) layers

baseAttributes : RelationDesc -> Lookup (NonEmpty Name, List BaseAttributeDesc)
baseAttributes r = case r.definition of
  DefinitionBase k _ as => Found (k, neToList as)
  _ => Missing

attributeNamed : List BaseAttributeDesc -> String -> Lookup BaseAttributeDesc
attributeNamed as n = findFirst (\a => a.name.text == n) as

||| A plane's type from an attribute's: the scalar types a monoid may carry, as themselves.
planeType : TypeDesc -> Lookup (ScalarTy r)
planeType (TypeScalar ScalarInt2) = Found TyInt2
planeType (TypeScalar ScalarInt4) = Found TyInt4
planeType (TypeScalar ScalarInt8) = Found TyInt8
planeType (TypeScalar ScalarNatural) = Found TyNatural
planeType _ = Missing

refinementNamed : List (Nat, SchemaDesc) -> Name -> Lookup RefinementDesc
refinementNamed layers n =
  firstFound (\(_, s) => findFirst (\rf => rf.name == n) s.refinements) layers

refinementCount : List (Nat, SchemaDesc) -> Nat
refinementCount layers = foldl (\acc, (_, s) => acc + length s.refinements) 0 layers

||| A fold step value's plane type: a plane scalar, or a refinement (directly or transitively) over one.
stepPlaneType : List (Nat, SchemaDesc) -> Nat -> TypeDesc -> Lookup (ScalarTy r)
stepPlaneType _ _ (TypeScalar ScalarInt2) = Found TyInt2
stepPlaneType _ _ (TypeScalar ScalarInt4) = Found TyInt4
stepPlaneType _ _ (TypeScalar ScalarInt8) = Found TyInt8
stepPlaneType _ _ (TypeScalar ScalarNatural) = Found TyNatural
stepPlaneType layers (S fuel) (TypeRefinement n) = case refinementNamed layers n of
  Found rf => stepPlaneType layers fuel rf.base
  Missing => Missing
stepPlaneType _ _ _ = Missing

||| Whether a type is `natural` or a refinement (directly or transitively) over `natural`.
isOverNatural : List (Nat, SchemaDesc) -> Nat -> TypeDesc -> Bool
isOverNatural _ _ (TypeScalar ScalarNatural) = True
isOverNatural layers (S fuel) (TypeRefinement n) = case refinementNamed layers n of
  Found rf => isOverNatural layers fuel rf.base
  Missing => False
isOverNatural _ _ _ = False

sameScalar : TypeDesc -> TypeDesc -> Bool
sameScalar (TypeScalar a) (TypeScalar b) = a == b
sameScalar _ _ = False

-- A side's attributes, when it names attributes alone and every row.
plainTerms : SideDesc -> Lookup (NonEmpty Name)
plainTerms s = case s.whereConjuncts of
  (_ :: _) => Missing
  [] => go s.terms
  where
    one : TermDesc -> Lookup Name
    one (TermAttribute a) = Found a
    one _ = Missing
    go : NonEmpty TermDesc -> Lookup (NonEmpty Name)
    go (MkNonEmpty t ts) = case (one t, traverseL one ts) of
      (Found a, Found as) => Found (MkNonEmpty a as)
      _ => Missing
      where
        traverseL : (TermDesc -> Lookup Name) -> List TermDesc -> Lookup (List Name)
        traverseL _ [] = Found []
        traverseL f (x :: xs) = case (f x, traverseL f xs) of
          (Found y, Found ys) => Found (y :: ys)
          _ => Missing

-- A list's first n elements and the rest, when it holds n.
splitN : Nat -> List a -> Lookup (List a, List a)
splitN Z xs = Found ([], xs)
splitN (S _) [] = Missing
splitN (S n) (x :: xs) = mapLookup (\(a, b) => (x :: a, b)) (splitN n xs)

-- A list split before its last element.
initLast : NonEmpty a -> (List a, a)
initLast (MkNonEmpty x xs) = go x xs
  where
    go : a -> List a -> (List a, a)
    go z [] = ([], z)
    go z (w :: ws) = let (i, l) = go w ws in (z :: i, l)

-- An accumulated attribute of value `start` (an integer literal), its start read.
startOf : WritingDesc -> Lookup Integer
startOf (WritingAccumulated (ValueInteger t)) = Found (cast t.text)
startOf _ = Missing

isAccumulated : WritingDesc -> Bool
isAccumulated (WritingAccumulated _) = True
isAccumulated _ = False


||| A sequence's check: its member and owner are base relations; its member terms, attributes alone, are its group
||| then its position, the group pairing in order and type (`sameType`, the checker's) with its owner's primary key;
||| its position is written as the sequence states (by its caller, a natural or a refinement over one whose positions
||| the program appending them checks continue its owner's count, or as its position, a plain natural), and its count a
||| natural written as accumulated from 0.
export
checkSequence : (sameType : TypeDesc -> TypeDesc -> Bool) -> List (Nat, SchemaDesc) -> (constraint : QualName)
             -> (rule : JsonPath) -> SideDesc -> SlotsDesc -> SequenceWritingDesc -> Verdict SequenceAt
checkSequence sameType layers c rp m slots w = case (relationNamed layers m.relation.text, relationNamed layers slots.owner.text) of
    (Missing, _) => declinedAt (rp ++ [AtKey "member", AtKey "relation"]) (UnknownDeclaration DeclRelation m.relation.text NoNearest)
    (_, Missing) => declinedAt (rp ++ [AtKey "slots", AtKey "owner"]) (UnknownDeclaration DeclRelation slots.owner.text NoNearest)
    (Found (mq, md), Found (oq, od)) => case (baseAttributes md, baseAttributes od, plainTerms m) of
      (Found (_, mas), Found (okey, oas), Found ts) =>
        let (gs, pos) = initLast ts in
        case pairUp (map (.text) gs) (map (.text) (neToList okey)) of
          Missing => refused SequenceGroupNotOwnerKey
          Found pairs =>
            if not (all (typed mas oas) (neToList pairs)) then refused SequenceGroupNotOwnerKey
            else case (attributeNamed mas pos.text, attributeNamed oas slots.count.text) of
              (Missing, _) => declinedAt (rp ++ [AtKey "member", AtKey "terms"]) (UnknownAttribute (OfDecl mq) pos.text NoNearest)
              (_, Missing) => declinedAt (rp ++ [AtKey "slots", AtKey "count"]) (UnknownAttribute (OfDecl oq) slots.count.text NoNearest)
              (Found p, Found n) => case (positionWritten w p.writing, positionTyped w p.type, n.type, startOf n.writing) of
                (True, True, TypeScalar ScalarNatural, Found 0) => Accepted (MkSequenceAt mq oq pairs (PositionAt pos.text) slots.count.text)
                _ => refused SequenceSlotsMiswritten
      (_, _, Missing) => refused FoldSideNotPlain
      _ => declinedAt rp (NotImplemented SequenceOverDerivedOrImported)
  where
    -- the position written as its sequence states: by its caller, or as its position
    positionWritten : SequenceWritingDesc -> WritingDesc -> Bool
    positionWritten SequenceCaller WritingCaller = True
    positionWritten (SequencePosition _) WritingPosition = True
    positionWritten _ _ = False
    -- a caller-written position may be a natural or a refinement (directly or transitively) over one;
    -- a drawn position is a plain natural (Check.Schema.Position)
    positionTyped : SequenceWritingDesc -> TypeDesc -> Bool
    positionTyped SequenceCaller t = isOverNatural layers (S (refinementCount layers)) t
    positionTyped (SequencePosition _) (TypeScalar ScalarNatural) = True
    positionTyped (SequencePosition _) _ = False
    refused : FamilyRule -> Verdict SequenceAt
    refused k = declinedAt rp (FamilyRefused c k)
    -- the group's attributes paired with the key's, as many of each
    pairUp : List String -> List String -> Lookup (NonEmpty (String, String))
    pairUp (a :: as) (k :: ks) = if length as == length ks then Found (MkNonEmpty (a, k) (zip as ks)) else Missing
    pairUp _ _ = Missing
    typed : List BaseAttributeDesc -> List BaseAttributeDesc -> (String, String) -> Bool
    typed mas oas (a, k) = case (attributeNamed mas a, attributeNamed oas k) of
      (Found x, Found y) => sameType x.type y.type
      _ => False

-- An accumulator's refusals against its plane: none where it is of the plane's type, written as accumulated, from
-- the monoid's identity. A plane is a built-in integer type (planeType), so its spelling names no slot.
accumulatorRefusals : (fold : QualName) -> JsonPath -> (plane : (ScalarTy r)) -> Carries {r} m plane -> List BaseAttributeDesc
                   -> Name -> List Refusal
accumulatorRefusals f rp plane admits as a = case attributeNamed as a.text of
  Missing => [refuseAt rp (FamilyRefused f (FoldNotAccumulated a))]
  Found b =>
    if not (case planeType b.type of { Found t => t == plane; Missing => False }) then [refuseAt rp (FamilyRefused f (FoldPlaneType a (spellIn slotSpeller plane)))]
    else if not (isAccumulated b.writing) then [refuseAt rp (FamilyRefused f (FoldNotAccumulated a))]
    else if not (case startOf b.writing of { Found v => v == identity admits; Missing => False }) then [refuseAt rp (FamilyRefused f (FoldStartNotIdentity a))]
    else []

-- What a fold's step names after its group: the step (count's one, a column value, or a sum-arm field) and the pair, at its monoid.
data StepShape : MonoidDesc -> Type where
  Shaped : StepAt m -> PairAt -> StepShape m

attrTerms : List TermDesc -> Lookup (List Name)
attrTerms [] = Found []
attrTerms (TermAttribute a :: rest) = mapLookup (a ::) (attrTerms rest)
attrTerms (_ :: _) = Missing

stepShape : (m : MonoidDesc) -> List TermDesc -> Lookup (StepShape m)
stepShape m rest = case readsValue m of
  Left Refl => mapLookup (Shaped StepOne) (pairOf rest)
  Right reads => case rest of
    (TermAttribute x :: more) => mapLookup (Shaped (StepValue reads x)) (pairOf more)
    (TermSumField x tag fld :: more) => mapLookup (Shaped (StepSumField reads x tag fld)) (pairOf more)
    _ => Missing
  where
    pairOf : List TermDesc -> Lookup PairAt
    pairOf [] = Found PairNone
    pairOf [TermAttribute b, TermAttribute a] = Found (PairOf b a)
    pairOf _ = Missing

sumTypeNamed : List (Nat, SchemaDesc) -> Name -> Lookup SumTypeDesc
sumTypeNamed layers n =
  firstFound (\(_, s) => findFirst (\st => st.name == n) s.sums) layers

||| A fold's check, given the installation's sequences by name (each admitted, or refused): its family an admitted one; its
||| step over the family's member, its group's attributes then its value (none for count; an attribute or a sum-arm
||| field for sum/max) then none or one (before, after) pair, optionally narrowed by a row-local `where` selection;
||| its end over the family's owner, its key's attributes then one; its plane (count's natural, else its value's type)
||| a type its monoid admits; every accumulator of the plane's type, written as accumulated from the monoid's identity.
export
checkFold : DeclaredNames -> List (Nat, SchemaDesc) -> (sequences : List (String, Lookup SequenceAt)) -> (fold : QualName)
         -> (rule : JsonPath) -> (family : Name) -> (monoid : MonoidDesc) -> (step : SideDesc) -> (end : SideDesc)
         -> Verdict (FoldAt r)
checkFold declared layers sequences f rp family m step end = case lookupAssoc family.text sequences of
  Missing => declinedAt (rp ++ [AtKey "family"]) (FamilyRefused f (FoldFamilyNotSequence family))
  Found Missing => declinedAt (rp ++ [AtKey "family"]) (FamilyRefused f (FoldFamilyRefused family))
  Found (Found sq) =>
    if step.relation.text /= sq.member.name.userNameText then refused FoldStepNotMember
    else if end.relation.text /= sq.owner.name.userNameText then refused FoldEndNotOwner
    else case (relationNamed layers step.relation.text, relationNamed layers end.relation.text) of
      (Found (mq, md), Found (_, od)) => case (baseAttributes md, baseAttributes od, plainTerms end) of
        (Found (_, mas), Found (_, oas), Found ets) =>
          case (splitN (neLength sq.group) (neToList step.terms), splitN (neLength sq.group) (neToList ets)) of
            (Found (sgTerms, rest), Found (eg, ends)) =>
              case attrTerms sgTerms of
                Missing => refused FoldSideNotPlain
                Found sg =>
                  if map (.text) sg /= map fst (neToList sq.group) then refused FoldStepNotGrouped
                  else if map (.text) eg /= map snd (neToList sq.group) then refused FoldEndNotKeyed
                  else case ends of
                    [e] => case stepShape m rest of
                      Missing => refused (FoldStepShape m)
                      Found (Shaped st pr) =>
                        let selVerdict : Verdict (Maybe Selection)
                            selVerdict = case step.whereConjuncts of
                              [] => Accepted Nothing
                              (w :: ws) => case checkSelection declared f mq md (rp ++ [AtKey "step", AtKey "where"]) (MkNonEmpty w ws) of
                                Accepted sel => Accepted (Just sel)
                                Declined rs => Declined rs
                        in case selVerdict of
                             Declined rs => Declined rs
                             Accepted sel => planed sq mas oas st sel pr e
                    _ => refused FoldEndShape
            (Missing, _) => refused FoldStepNotGrouped
            (_, Missing) => refused FoldEndNotKeyed
        (_, _, Missing) => refused FoldSideNotPlain
        _ => declinedAt rp (NotImplemented FoldOverDerivedOrImported)
      _ => refused FoldStepNotMember
  where
    refused : FamilyRule -> Verdict (FoldAt r)
    refused k = declinedAt rp (FamilyRefused f k)

    -- the plane's type: count's natural, a plain attribute's (or refined) scalar type, or a sum arm's field's (or refined) scalar type
    planeOf : {0 m' : MonoidDesc} -> List BaseAttributeDesc -> StepAt m' -> Lookup (ScalarTy r)
    planeOf _ StepOne = Found TyNatural
    planeOf mas (StepValue _ x) = case attributeNamed mas x.text of
      Found b => stepPlaneType layers (S (refinementCount layers)) b.type
      Missing => Missing
    planeOf mas (StepSumField _ x tag fld) = case attributeNamed mas x.text of
      Found b => case b.type of
        TypeSum sn => case sumTypeNamed layers sn of
          Found sumDesc => case findFirst (\arm => arm.tag.text == tag.text) (neToList sumDesc.arms) of
            Found arm => case findFirst (\fa => fa.name.text == fld.text) arm.attributes of
              Found fa => stepPlaneType layers (S (refinementCount layers)) fa.type
              Missing => Missing
            Missing => Missing
          Missing => Missing
        _ => Missing
      Missing => Missing

    planed : SequenceAt -> List BaseAttributeDesc -> List BaseAttributeDesc -> StepAt m -> Maybe Selection -> PairAt -> Name -> Verdict (FoldAt r)
    planed sq mas oas st sel pr e =
      let carrierRefused = refused (FoldCarrier m (case st of { StepOne => e; StepValue _ x => x; StepSumField _ _ _ fld => fld })) in
      case planeOf mas st of
        Missing => carrierRefused
        Found t => case carries m t of
          Missing => carrierRefused
          Found admits => case (sq.ordering, pr) of
           (CountedAt, PairOf _ _) => refused FoldRunningOverCounted
           _ =>
            let accs = (case pr of { PairNone => []; PairOf b a => [(mas, b), (mas, a)] }) ++ [(oas, e)] in
            case concatMap (\(as, a) => accumulatorRefusals f rp t admits as a) accs of
              [] => Accepted (MkFoldAt f family.text sq m t admits st sel pr e)
              (r :: rs) => Declined (MkNonEmpty r rs)

||| The accumulated attributes a sequence, hierarchy or fold rule names, by relation: a sequence's or hierarchy's count; a fold's pair (what its
||| step names after its group and value, the group as long as its end's key) and its end. What decides an accumulated
||| attribute's one owner (Check.Catalogue's roles); the fold's own check decides the rest.
export
accumulatorsNamed : ConstraintRuleDesc -> List (String, String)
accumulatorsNamed (RuleSequence _ slots _) = [(slots.owner.text, slots.count.text)]
accumulatorsNamed (RuleCounted _ slots) = [(slots.owner.text, slots.count.text)]
accumulatorsNamed (RuleHierarchy _ slots _ _) = [(slots.owner.text, slots.count.text)]
accumulatorsNamed (RuleFold _ m step end) = case plainTerms end of
  Found ets =>
    let groupLen = minus (neLength ets) 1
        valueLen = case readsValue m of { Left _ => Z; Right _ => S Z }
        (_, endAttr) = initLast ets
        pairTerms = drop (groupLen + valueLen) (neToList step.terms) in
    (case attrTerms pairTerms of
       Found as => map (\a => (step.relation.text, a.text)) as
       Missing => []) ++ [(end.relation.text, endAttr.text)]
  Missing => []
accumulatorsNamed _ = []

||| A counted family's check: its member and owner are base relations; its member terms, attributes alone, are its group,
||| pairing in order and type (`sameType`, the checker's) with its owner's primary key; its count is a natural written
||| as accumulated from 0. Its members are unordered: no position.
export
checkCounted : (sameType : TypeDesc -> TypeDesc -> Bool) -> List (Nat, SchemaDesc) -> (constraint : QualName)
            -> (rule : JsonPath) -> SideDesc -> SlotsDesc -> Verdict SequenceAt
checkCounted sameType layers c rp m slots = case (relationNamed layers m.relation.text, relationNamed layers slots.owner.text) of
    (Missing, _) => declinedAt (rp ++ [AtKey "member", AtKey "relation"]) (UnknownDeclaration DeclRelation m.relation.text NoNearest)
    (_, Missing) => declinedAt (rp ++ [AtKey "slots", AtKey "owner"]) (UnknownDeclaration DeclRelation slots.owner.text NoNearest)
    (Found (mq, md), Found (oq, od)) => case (baseAttributes md, baseAttributes od, plainTerms m) of
      (Found (_, mas), Found (okey, oas), Found ts) =>
        let key = map (.text) (neToList okey)
            gs = map (.text) (neToList ts) in
        case (gs, key) of
          (g :: gs', k :: ks) =>
            if length gs' /= length ks || not (all (typed mas oas) (zip (g :: gs') (k :: ks))) then refused SequenceGroupNotOwnerKey
            else case attributeNamed oas slots.count.text of
              Missing => declinedAt (rp ++ [AtKey "slots", AtKey "count"]) (UnknownAttribute (OfDecl oq) slots.count.text NoNearest)
              Found n => case (n.type, startOf n.writing) of
                (TypeScalar ScalarNatural, Found 0) =>
                  Accepted (MkSequenceAt mq oq (MkNonEmpty (g, k) (zip gs' ks)) CountedAt slots.count.text)
                _ => refused SequenceSlotsMiswritten
          _ => refused SequenceGroupNotOwnerKey
      (_, _, Missing) => refused FoldSideNotPlain
      _ => declinedAt rp (NotImplemented SequenceOverDerivedOrImported)
  where
    refused : FamilyRule -> Verdict SequenceAt
    refused k = declinedAt rp (FamilyRefused c k)
    typed : List BaseAttributeDesc -> List BaseAttributeDesc -> (String, String) -> Bool
    typed mas oas (a, k) = case (attributeNamed mas a, attributeNamed oas k) of
      (Found x, Found y) => sameType x.type y.type
      _ => False
