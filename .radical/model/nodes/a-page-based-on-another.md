---
id: "8cc0cb41-f923-4258-819e-e3b75ee85e64"
type: "need"
label: "A page based on another"
kind: "stakeholder-note"
---

Translated from Polish: the person's words, and the questions asked of them, are quoted here in English.

"I want to make a common page and later extend it into a main page, and so on ... how do I do that?" (the person's words, translated from Polish)

"that is not what I mean ... I mean how to solve it in the modelling ... inheritance does not quite work ... composition? or some other way?" (the person's words, translated from Polish)

Question asked: do you need such overriding, or is a shared part with sections of one's own enough?

Answer: "ok ... I want the concept of a prototype" (no requirement)

Found: inheritance between types carries structure only, and composition shares an entry whole. No entry can take the content of another and change a part of it. The concept was shown; then the person asked for its open points question by question ("ask question after question"). The answers below are the options chosen.

Question asked: "Main Page is to be based on Common Page. Is Common Page itself also to be an ordinary page that the application shows?"

Answer: "Only a pattern" (Common Page gets the mark "only a base". It serves to make other pages and does not reach the application.)

Question asked: "Header comes from Common Page, but on Main Page it is to have a different text. How is that done?"

Answer: "A new Header based on that one" (On Main Page you replace the Header with one of your own, based on the shared one. You change only the text in it; the rest still comes from the shared one.)

Question asked: "You add a new section to Common Page when pages based on it already exist. What is to happen to them?"

Answer: "It appears at once" (The new section is at once on every page based on Common Page. Where you do not want it, you hide it. Before saving, the Studio says how many pages the change touches.)

Question asked: "Is Common Page to be able to lock chosen things, e.g. that the Footer must be on every page and may not be hidden or replaced?"

Answer: "Yes, from the start" (At a section or a field in Common Page you mark "locked". The pages based on it see a padlock and cannot change it.)

Question asked: "You lock the Footer in Common Page, but Main Page already has a Footer of its own in that place. What is to happen?"

Answer: "The Studio shows and asks" (Before locking you see the list of pages that have something of their own there, and you decide: bring the shared Footer back on all of them, or give up the lock.)

Question asked: "The rules of the prototype are settled. Where to begin?"

Answer: "Build at once" (I bring the prototype into the CMS and the Studio, with tests. I try it on a copy; I do not change your practice project.) (no requirement)

Built on 2026-12-17.

Question asked: the model and the content both had a switch "Only a base", with two meanings. "Change this name in the model?"

Answer: "leave it in the model ... in the content .. maybe prototype?"

"should the prototype be under the site?" (the person's words, translated from Polish)

Question asked: "I propose to correct this in the Studio so: a prototype may stand alone, even if its type normally lives only in something else. On the left a separate group Prototypes appears, beside Sites and Shared. Turning Prototype on moves the page into this group. The pages based on it stay in place and are still tied to it. Turning Prototype off asks which site the page is to go to. New page based on it also asks in which site the new page is to be made. Introduce this change in the Studio?"

Answer: "yes" (translated)

"I made a second site based on the first ... and by the look of it, it did not take all the children of the first site" (the person's words, translated from Polish)

Question asked: "I propose to change this so that a site based on another also has its pages: Casino 2nd brand at once shows New page, paler and labelled "from Casino". It is a separate page of the second site, based on the one in Casino. You change in it only what is to be different, and the rest still comes from Casino. A new page added in Casino appears at once in 2nd brand too. You can hide it there. In 2nd brand you can also add pages of your own. Page Prototype does not come along, because it is a pattern and not a page of the site. It would work the same everywhere there is Holds, e.g. for a menu and its items. Introduce this change, so that Casino 2nd brand takes over the pages of Casino by itself?"

Answer: "introduce the changes"
