<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The Idris API's integrity constraints and functions: keys beyond a relation's primary key, inclusion dependencies,
||| tuple constraints, denial constraints (a query whose violations must be empty), first-writer-wins keys and dense
||| sequences, each named and stating whether its violation is disclosed to the caller; and functions written in SQL or
||| PL/pgSQL. The same constructors, in the same order of arguments, as the TypeScript API's.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris API's integrity constraints (the TypeScript API's constraints of schema.ts): keys beyond a relation's,
||| inclusion dependencies, tuple constraints, denial constraints, first-writer-wins keys, dense sequences, sequences and
||| hierarchies, each named and stating whether its violation is disclosed to the caller, a member owner the layer `sn`
||| listing it. A side's terms are typed term by term, so an inclusion's two sides agree at the type level.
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
module Grizzle.Edsl.Constraint

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Edsl.Rule
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Edsl.Rule
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Edsl.Rule
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Edsl.Rule
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Edsl.Query

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An integrity constraint of a layer.
public export
record Constraint (0 sn : SchemaName) where
  constructor MkConstraintDecl
  constraintName : Outcome Name
  constraintDesc : Outcome ConstraintDesc

||| A relation's attributes, in order: a key's, or a side of an inclusion dependency (the TypeScript API's `cols`); the
||| relation of any layer the constraint's layer reaches (the engine checks the reach).
public export
data Columns : Type where
  MkColumns : Relation rs wm su h -> ColSet h names -> Columns

sideDesc : Columns -> Outcome SideDesc
sideDesc (MkColumns r key) =
  mapOutcome (\n => MkSide n (neMap TermAttribute (colSetNames key)) []) (relationName r)

arity : Columns -> Nat
arity (MkColumns _ key) = length (neToList (colSetNames key))

constraint : {sn : SchemaName} -> String -> Disclosure -> (DeclPath -> Outcome ConstraintRuleDesc) -> Constraint sn
constraint s d rule =
  let at = MkDeclPath DeclConstraint (MkQualName sn s)
      n = nameOf at "a constraint" s in
  MkConstraintDecl n (lift2 (\nm, r => MkConstraint nm d r) n (rule at))

||| `key Qti "itemBySlug" Hidden (MkColumns Item (cols ItemH "slug" []))`: a key beyond the primary key.
export
key : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Columns -> Constraint sn
key _ s d c = constraint s d (\_ => mapOutcome RuleKey (sideDesc c))

||| An inclusion dependency: every `from` tuple's attributes are some `to` tuple's, the sides of one arity.
export
inclusion : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> (from : Columns) -> (to : Columns) -> Constraint sn
inclusion _ s d f t = constraint s d sides
  where
    arityOk : DeclPath -> Outcome ()
    arityOk at = if arity f == arity t then Done () else refuseAt at (InclusionDependencyArity (arity f) (arity t))
    sides : DeclPath -> Outcome ConstraintRuleDesc
    sides at = lift3 (\_, fd, td => RuleInclusion fd td) (arityOk at) (sideDesc f) (sideDesc t)

||| A tuple constraint: a predicate every tuple of the relation meets.
export
tupleConstraint :
  {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Relation rs wm su h -> Expr (InTuple h) TyBool -> Constraint sn
tupleConstraint _ s d r p = constraint s d (\_ => lift2 RuleTuple (relationName r) (exprDesc p))

||| A denial constraint: its violations are empty.
export
denial : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> RelExpr NoParams h -> Constraint sn
denial _ s d violations = constraint s d (\at => mapOutcome RuleDenial (relExprDesc violations at))

||| The relation's key is a first-writer-wins key: a second insert of a key keeps the first tuple.
export
firstWriterWinsKey : {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Relation rs wm su h -> Constraint sn
firstWriterWinsKey _ s d r = constraint s d (\_ => mapOutcome RuleFirstWriterWinsKey (relationName r))

||| A dense sequence: the attribute counts 0, 1, 2, ... with no gap per key prefix.
export
denseSequence :
  {sn : SchemaName} -> Layer sn -> String -> Disclosure -> Relation rs wm su h -> ColToken h n TyNatural -> Constraint sn
denseSequence _ s d r tok = constraint s d (\_ => mapOutcome (\n => RuleDenseSequence n (tokenName tok)) (relationName r))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An integrity constraint, a member owner layer `sn`.
public export
record Constraint (0 q : QualName) where
  constructor MkConstraintDecl
  constraintName : Outcome Name
  constraintDecl : Declared

public export
Statement (schema q) (Constraint q) where
  statementDecl = constraintDecl

constraintOf : {q : QualName} -> Disclosure -> Uses -> (DeclPath -> Outcome ConstraintRuleDesc) -> Constraint q
constraintOf d u rule =
  let at = pathOf DeclConstraint q
      n = nameOf at BearsConstraint (name q) in
  MkConstraintDecl n (MkDecl at (lift2 (\nm, r => NodeConstraint (MkConstraint nm d r)) n (rule at)) u)

-- ---------------------------------------------------------------------------------------------------------------
-- Sides

||| A side's term: an attribute, a natural attribute's predecessor (`pred`), or a range attribute read for overlap
||| (`overlap`).
public export
data Term : (0 h : RelHeading) -> (0 t : Ty) -> Type where
  AttributeTerm : Col h n t -> Term h t
  PredTerm : Col h n ENatural -> Term h ENatural
  OverlapTerm : Col h n (ERange t) -> Term h (ERange t)

||| `pred (col r "at")`: a natural attribute's value less one, defined only above zero (`g.pred`).
export
pred : Col h n ENatural -> Term h ENatural
pred = PredTerm

||| `overlap (col r "during")`: a range attribute, two tuples meeting where their ranges overlap (`g.overlap`).
export
overlap : Col h n (ERange t) -> Term h (ERange t)
overlap = OverlapTerm

namespace Terms
  ||| A side's terms, at least one, typed term by term: `[col r "item", pred (col r "at")]`.
  public export
  data Terms : (0 h : RelHeading) -> List Ty -> Type where
    Nil : Terms h []
    TermCons : Term h t -> Terms h ts -> Terms h (t :: ts)

  ||| An attribute term before the rest.
  public export
  (::) : Col h n t -> Terms h ts -> Terms h (t :: ts)
  c :: rest = TermCons (AttributeTerm c) rest

namespace ShiftedTerms
  ||| A predecessor or overlap term before the rest.
  public export
  (::) : Term h t -> Terms h ts -> Terms h (t :: ts)
  (::) = TermCons

termDesc : Term h t -> (Name, TermDesc)
termDesc (AttributeTerm c) = (colName c, TermAttribute (colName c))
termDesc (PredTerm c) = (colName c, TermPred (colName c))
termDesc (OverlapTerm c) = (colName c, TermOverlap (colName c))

termsDescs : Terms h ts -> List (Name, TermDesc)
termsDescs [] = []
termsDescs (TermCons x rest) = termDesc x :: termsDescs rest

||| A relation's tuples meeting a selection over its own row (`g.select(R, (row) => pred)`, σ): what a side reads.
public export
record Selected (0 h : RelHeading) where
  constructor MkSelected
  selectedName : Outcome Name
  selectedQual : QualName
  selectedWhere : List (Expr (InTuple h) EBool)

||| `selectOf Item (\r => eq (field r "kind") (lit (value Kind "award")))`.
export
selectOf : Relation m h -> (Row (InTuple h) h -> Expr (InTuple h) EBool) -> Selected h
selectOf r p = MkSelected (relationName r) (relationQual r) [p TupleRow]

||| One side of a key, an inclusion dependency, a sequence or a hierarchy: a relation (or its selected tuples) of
||| heading `h` and its terms, whose types are `tys`.
public export
record Side (0 h : RelHeading) (0 tys : List Ty) where
  constructor MkSide'
  sideDesc : DeclPath -> Outcome SideDesc
  sideUses : Uses

sideOf : Selected h -> (Row (InTuple h) h -> Terms h (t :: ts)) -> Side h (t :: ts)
sideOf s terms =
  let ts = termsDescs (terms TupleRow) in
  MkSide'
    (\at => case ts of
      [] => refuseAt at (NothingGiven TermsOfSide)
      ((_, d) :: rest) =>
        lift3 (\n, w, _ => MkSide n (MkNonEmpty d (map snd rest)) w) (selectedName s)
          (gatherAll (exprDesc at) (selectedWhere s)) (distinctAttributes at (map (text . fst) ts)))
    (MkUses [] [] [selectedQual s] <+> concatMap (\e => uses (built e)) (selectedWhere s))

||| `on Alignment (\r => [col r "item"])` (`g.on`): a side over a relation, its terms distinct attributes.
export
on : Relation m h -> (Row (InTuple h) h -> Terms h (t :: ts)) -> Side h (t :: ts)
on r = sideOf (MkSelected (relationName r) (relationQual r) [])

||| `onSelected (selectOf R p) terms` (`g.on(g.select(R, p), terms)`): a side over a relation's selected tuples.
export
onSelected : Selected h -> (Row (InTuple h) h -> Terms h (t :: ts)) -> Side h (t :: ts)
onSelected = sideOf

-- ---------------------------------------------------------------------------------------------------------------
-- Constraints

||| `key "itemTitle" hidden (on Item (\r => [col r "title"]))`: a key beyond its relation's (`g.key`).
export
key : {q : QualName} -> Disclosure -> Side h tys -> Constraint q
key d side = constraintOf d (sideUses side) (\at => mapOutcome RuleKey (sideDesc side at))

||| An inclusion dependency (`g.inclusion`): every tuple of `from`'s terms is one of `to`'s, term by term of one type.
export
inclusion : {q : QualName} -> Disclosure -> (from : Side hf tys) -> (to : Side ht tys) -> Constraint q
inclusion d f t =
  constraintOf d (sideUses f <+> sideUses t) (\at => lift2 RuleInclusion (sideDesc f at) (sideDesc t at))

||| A tuple constraint (`g.tupleConstraint`): every tuple of the relation meets the predicate over its own row.
export
tupleConstraint :
  {q : QualName} -> Disclosure -> Relation m h -> (Row (InTuple h) h -> Expr (InTuple h) EBool) ->
  Constraint q
tupleConstraint d r p =
  let e = p TupleRow in
  constraintOf d (MkUses [] [] [relationQual r] <+> uses (built e))
    (\at => lift2 RuleTuple (relationName r) (exprDesc at e))

||| A denial constraint (`g.denialConstraint`): a rule whose tuples, its violations, are none.
export
denialConstraint : {q : QualName} -> Disclosure -> Rule NoParams h -> Constraint q
denialConstraint d violations =
  constraintOf d (ruleUses violations) (\at => mapOutcome (\r => RuleDenial (RelRules (MkNonEmpty r []))) (ruleDesc violations at))

||| A first-writer-wins key (`g.firstWriterWinsKey`): of two writes inserting one key, the first stands.
export
firstWriterWinsKey : {q : QualName} -> Disclosure -> Relation m h -> {auto 0 _ : Written m} -> Constraint q
firstWriterWinsKey d r =
  constraintOf d (MkUses [] [] [relationQual r]) (\_ => mapOutcome RuleFirstWriterWinsKey (relationName r))

||| How a migration that adds positions numbers a group's stored tuples (`g.unordered`, `g.by(r.col)`): none may share a
||| group, or ascending by an attribute of the relation.
public export
data PositionOrder : (0 h : RelHeading) -> Type where
  Unordered : PositionOrder h
  OrderedBy : (Row (InTuple h) h -> Col h n t) -> PositionOrder h

||| How a dense sequence's, a sequence's or a hierarchy's positions are written (`g.callerWritten`,
||| `g.positionWritten(order)`): by the caller (the constraint checks them), or as the relation's `Positioned` attribute
||| the constraint owns, numbered by its order.
public export
data SequenceWriting : (0 h : RelHeading) -> Type where
  CallerWritten : SequenceWriting h
  PositionWritten : PositionOrder h -> SequenceWriting h

sequenceWritingDesc : SequenceWriting h -> SequenceWritingDesc
sequenceWritingDesc CallerWritten = SequenceCaller
sequenceWritingDesc (PositionWritten Unordered) = SequencePosition PositionUnordered
sequenceWritingDesc (PositionWritten (OrderedBy by)) = SequencePosition (PositionBy (colName (by TupleRow)))

||| A dense sequence (`g.denseSequence`): a natural attribute numbering its relation's tuples 0, 1, 2, ... with no gap,
||| written as `w` states.
export
denseSequence :
  {q : QualName} -> Disclosure -> Relation m h -> {auto 0 _ : Written m} ->
  (Row (InTuple h) h -> Col h n ENatural) -> SequenceWriting h -> Constraint q
denseSequence d r attr w =
  constraintOf d (MkUses [] [] [relationQual r])
    (\_ => mapOutcome (\rn => RuleDenseSequence rn (colName (attr TupleRow)) (sequenceWritingDesc w)) (relationName r))

||| A sequence's or hierarchy's owner: its relation and the natural attribute holding its members' count.
public export
record Slots where
  constructor MkSlots'
  slotsDesc : Outcome SlotsDesc
  slotsUses : Uses

||| `slots Node (\r => col r "children")` (`g.slots`).
export
slots : Relation m h -> (Row (InTuple h) h -> Col h n ENatural) -> Slots
slots r count =
  MkSlots' (mapOutcome (\rn => MkSlots rn (colName (count TupleRow))) (relationName r)) (MkUses [] [] [relationQual r])

||| A sequence (`g.sequence`): each owner's members at positions 0 ... n-1, n its count, written as `w` states.
export
sequence : {q : QualName} -> Disclosure -> Side h tys -> Slots -> SequenceWriting h -> Constraint q
sequence d member owner w =
  constraintOf d (sideUses member <+> slotsUses owner)
    (\at => lift2 (\m, sl => RuleSequence m sl (sequenceWritingDesc w)) (sideDesc member at) (slotsDesc owner))

||| A hierarchy (`g.hierarchy`): a rooted, ordered, acyclic tree whose members are `member`'s tuples, each owner's
||| children at 0 ... n-1, partitioned by `root`, attributes of the member's relation, written as `w` states.
export
hierarchy :
  {q : QualName} -> Disclosure -> Side h tys -> Slots -> KeyOf h (k :: ks) -> {auto 0 _ : Distinct (k :: ks)} ->
  SequenceWriting h -> Constraint q
hierarchy d member owner root w =
  constraintOf d (sideUses member <+> slotsUses owner)
    (\at => lift2 (\m, sl => RuleHierarchy m sl (colsNamesNE (root TupleRow)) (sequenceWritingDesc w)) (sideDesc member at)
              (slotsDesc owner))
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
