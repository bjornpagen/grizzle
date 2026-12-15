||| The bug classes Grizzle.Refusal and Grizzle.Ice close, each written as the buggy program and asserted not to
||| type-check, beside its control: the same program without the bug, which type-checks.
module RefusalTest

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.PgAxiom
import Grizzle.Desc.Ast

%default total

-- Control: the code table's own code for NothingGiven reads back as NothingGiven.
0 ownCode : codeOwner (value (tagCode TagNothingGiven)) = OwnedBy TagNothingGiven
ownCode = Refl

-- bug B31 (control ownCode): two refusal kinds on one code. A table giving NothingGiven NotImplemented's code fails
-- codesDistinct's proof, since the code reads back as its first owner.
failing "Mismatch between: TagNothingGiven and TagNotImplemented"
  sharedCode : RefusalTag -> CodeNumber
  sharedCode TagNothingGiven = MkBelow32 90 Refl
  sharedCode t = tagCode t

  0 sharedDistinct : codeOwner (value (sharedCode TagNothingGiven)) = OwnedBy TagNothingGiven
  sharedDistinct = Refl

-- Control: a gather of one refusal.
oneRefusal : Refusal -> Gathered
oneRefusal r = GatheredRefusals (MkNonEmpty r [])

-- bug B23 (control oneRefusal): a refused gather of no refusal, which closed to neither a refusal nor its continuation.
failing "NonEmpty Refusal"
  noRefusal : Gathered
  noRefusal = GatheredRefusals []

-- Control: a gather of one internal error.
oneIce : Ice -> Gathered
oneIce i = GatheredIce i

-- bug B23 (control oneIce): a gather holding two internal errors, the second dropped at close: no arm holds two.
failing "Mismatch between: Gathered and Ice -> Gathered"
  twoIces : Ice -> Ice -> Gathered
  twoIces i j = GatheredIce i j

-- Control: an internal error of a pass and a closed fault.
typedIce : Ice
typedIce = MkIce InCheckCatalogue (Missed (LookupKind DeclRelation))

-- bug B31 (control typedIce): an internal error told in prose: an Ice holds no text.
failing "Can't find an implementation for FromString Fault"
  prose : Ice
  prose = MkIce InCheckCatalogue "a relation the catalogue lacks"

-- Control: a code outside the command line's band.
0 engineBand : outsideCli 1101 = True
engineBand = Refl

-- bug B31 (control engineBand): an engine refusal on a command-line code (GZ0901 meant both a missing configuration
-- file and a read of another installation's private relation): the band check refuses it.
failing "Mismatch between: True and False"
  0 cliBand : outsideCli 901 = True
  cliBand = Refl

-- Control: an escaped range's construct, named by where it stands in the pattern and how long it is.
escapedRange : PatternFault
escapedRange = MkPatternFault 1 9 ClassRangeOutOfOrder

-- bug B31 (control escapedRange): a pattern's refused construct respelled as text: `[\x7A-\x61]` was reported as
-- `\-\` (each endpoint its first character). A fault holds no text: its construct is the source's span.
failing "Can't find an implementation for FromString Nat"
  respelledRange : PatternFault
  respelledRange = MkPatternFault 1 "\\-\\" ClassRangeOutOfOrder

-- Control: a path past the stack floor, with the proof it is past.
pastFloor : PatternCost
pastFloor = PastStackFloor 1848 Refl

-- bug B31 (control pastFloor): a cost refusal within the limit it names (the limit was a second, free number).
failing "Mismatch between: True and False"
  withinFloor : PatternCost
  withinFloor = PastStackFloor 1847 Refl

-- Control: a system column refused by its closed name.
reservedCtid : RefusalKind
reservedCtid = ReservedName (SystemColumn SysCtid)

-- bug B31 (control reservedCtid): a system column refused by any text (`ReservedName "banana" SystemColumn`): the
-- system columns are a closed set.
failing "Can't find an implementation for FromString PgSystemColumn"
  reservedBanana : RefusalKind
  reservedBanana = ReservedName (SystemColumn "banana")

-- A relation and one of its attributes, as a migration's authorization names them.
authRelation : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
authRelation = MkQualName (MkSchemaName "app") (userNameLit "item")
=======
authRelation = MkQualName (MkSchemaName "app") "item"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
authRelation = MkQualName (MkSchemaName "app") "item"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Control: a fill the plan never used, of an attribute.
fillOfAttribute : RefusalKind
fillOfAttribute = FillUnused (AttrTarget authRelation "title")

-- bug B31 (control fillOfAttribute): a fill of a whole relation, which a fill never names (it was a String of either
-- class): FillUnused takes an attribute's target alone.
failing "Mismatch between: ClassRelation and ClassAttribute"
  fillOfRelation : RefusalKind
  fillOfRelation = FillUnused (RelTarget authRelation)

relationIsNotAttribute : Not (ClassRelation = ClassAttribute)
relationIsNotAttribute Refl impossible

-- Control: a rename from a relation to an attribute, across classes.
renameAcross : RefusalKind
renameAcross = RenameAcrossClasses (RelTarget authRelation) (AttrTarget authRelation "title") relationIsNotAttribute

-- bug B31 (control renameAcross): a rename across classes whose two sides are one class (two relations: a rename
-- within the class, misclassified): the classes' inequality does not hold.
failing "Mismatch between: ClassAttribute and ClassRelation"
  renameWithin : RefusalKind
  renameWithin = RenameAcrossClasses (RelTarget authRelation) (RelTarget authRelation) relationIsNotAttribute

-- Control: a flow refusal at a site of the closed sum, naming the kind that resolved to nothing.
flowSite : FlowRefusal
flowSite = UnknownKind (SiteEdge (MkName "Retry" Refl)) (MkName "Sacn" Refl)

-- bug B31 (control flowSite): a flow refusal whose site is prose the checker built ("Retry names `Sacn`" left the
-- site unquoted and unnamed): a site is a FlowSite, never a text.
failing "Can't find an implementation for FromString FlowSite"
  proseSite : FlowRefusal
  proseSite = UnknownKind "the edge Retry" (MkName "Sacn" Refl)

-- Control: a schedule refused at one of its cron's five fields.
cronField : FlowRefusal
cronField = BadCron (MkName "Sweep" Refl) CronDayOfWeek

-- bug B31 (control cronField): a cron field outside the five (the schedule's members were refused as the field
-- "members"): a field is a ScheduleField.
failing "Can't find an implementation for FromString ScheduleField"
  membersField : FlowRefusal
  membersField = BadCron (MkName "Sweep" Refl) "members"

-- Control: a computed attribute reading another computed attribute, a tuple constraint reading a parameter, a
-- refinement reading a row's attribute, each at its own scope.
computedReadsComputed : RefusalKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
computedReadsComputed = ComputedNotRowLocal (MkQualName (MkSchemaName "s") (userNameLit "r")) "a" (ReadsComputed "b")

tupleReadsParameter : RefusalKind
tupleReadsParameter = TupleNotRowLocal (MkQualName (MkSchemaName "s") (userNameLit "c")) ReadsParameter

refinementReadsAttribute : RefusalKind
refinementReadsAttribute = RefinementNotValueLocal (MkQualName (MkSchemaName "s") (userNameLit "t")) (ReadsRowAttribute "a")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
computedReadsComputed = ComputedNotRowLocal (MkQualName (MkSchemaName "s") "r") "a" (ReadsComputed "b")

tupleReadsParameter : RefusalKind
tupleReadsParameter = TupleNotRowLocal (MkQualName (MkSchemaName "s") "c") ReadsParameter

refinementReadsAttribute : RefusalKind
refinementReadsAttribute = RefinementNotValueLocal (MkQualName (MkSchemaName "s") "t") (ReadsRowAttribute "a")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B31 (control computedReadsComputed): a computed attribute's refusal citing a row attribute read, which a row's
-- own term may read: only a value scope reads a row's attribute foreign.
failing "Mismatch between: ValueScope and StoredRowScope"
  computedReadsAttribute : RefusalKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  computedReadsAttribute = ComputedNotRowLocal (MkQualName (MkSchemaName "s") (userNameLit "r")) "a" (ReadsRowAttribute "b")
=======
  computedReadsAttribute = ComputedNotRowLocal (MkQualName (MkSchemaName "s") "r") "a" (ReadsRowAttribute "b")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  computedReadsAttribute = ComputedNotRowLocal (MkQualName (MkSchemaName "s") "r") "a" (ReadsRowAttribute "b")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B31 (control tupleReadsParameter): a tuple constraint's refusal citing a computed attribute read, which only a
-- generated column refuses (42P17).
failing "Mismatch between: StoredRowScope and RowScope"
  tupleReadsComputed : RefusalKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  tupleReadsComputed = TupleNotRowLocal (MkQualName (MkSchemaName "s") (userNameLit "c")) (ReadsComputed "a")
=======
  tupleReadsComputed = TupleNotRowLocal (MkQualName (MkSchemaName "s") "c") (ReadsComputed "a")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  tupleReadsComputed = TupleNotRowLocal (MkQualName (MkSchemaName "s") "c") (ReadsComputed "a")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B31 (control refinementReadsAttribute): a refinement's refusal citing a refinement value read, its own value.
failing "Can't find an implementation for isValueScope ValueScope = False"
  refinementReadsValue : RefusalKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  refinementReadsValue = RefinementNotValueLocal (MkQualName (MkSchemaName "t") (userNameLit "t")) ReadsRefinementValue
=======
  refinementReadsValue = RefinementNotValueLocal (MkQualName (MkSchemaName "t") "t") ReadsRefinementValue
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  refinementReadsValue = RefinementNotValueLocal (MkQualName (MkSchemaName "t") "t") ReadsRefinementValue
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Control: an unimplemented construct named by its arm.
typedUnimplemented : RefusalKind
typedUnimplemented = NotImplemented PlanPagedRead

-- bug B31 (control typedUnimplemented): a refusal of an unimplemented construct told in prose: NotImplemented takes
-- an arm of Unimplemented, which no text is.
failing "Can't find an implementation for FromString Unimplemented"
  proseConstruct : RefusalKind
  proseConstruct = NotImplemented "planning a paged read"

-- Control: an empty subject named by its arm.
typedEmpty : RefusalKind
typedEmpty = NothingGiven (NameOfBearer BearsRelation)

-- bug B31 (control typedEmpty): what is given empty told in prose: NothingGiven takes an EmptySubject, which no text
-- is.
failing "Can't find an implementation for FromString EmptySubject"
  proseEmpty : RefusalKind
  proseEmpty = NothingGiven "the name of a relation"

-- Control: an invalid literal named by its site.
typedLiteral : RefusalKind
typedLiteral = InvalidLiteral LiteralTakeCount (IntegerOutsideSafeRange 9007199254740992)

-- bug B31 (control typedLiteral): which literal is invalid told in prose: InvalidLiteral takes a LiteralSite.
failing "Can't find an implementation for FromString LiteralSite"
  proseLiteral : RefusalKind
  proseLiteral = InvalidLiteral "count" (IntegerOutsideSafeRange 9007199254740992)
