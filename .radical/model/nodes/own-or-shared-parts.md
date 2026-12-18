---
id: "3abc7be5-2d21-44fc-8d06-6ca99dc42a93"
type: "need"
label: "Own or shared parts"
kind: "stakeholder-note"
---

Translated from Polish: the person's words, and the questions asked of them, are quoted here in English.

"ok next matter ..... how does this relate to aggregation and composition ... because that is it ... e.g. a layoutconfig may live only in a layout or outside, and may be used in many layouts ..." (the person's words, translated from Polish)

Answered: Holds is the composition of UML, Contains the aggregation; a type may have both. Two rules were proposed: "A type that only Holds leads to may exist only with its owner" and "One cannot attach to another's own part through Contains. It has to be taken out first, so that it becomes shared".

Q: "Add these two rules?"
A: "add the rules ...."

The work was interrupted by another matter. Q: "Go back to it now?" A: "yes" (translated)

"I want to add is kind of ... and it writes to me that title already exists ..." (the person's words, translated from Polish)

Every new type has a title of its own, and so has its base.

Decided in implementation: any relation besides Holds lets a type stand on its own, also a plain link, as the rule says "only Holds"; a folder that may hold anything owns nothing; a type only its own kind holds may stand on its own. The Studio does not file a new shared part in the folder of an entry that would own it, and moves entries along when a change of the model leaves them in a wrong folder.
