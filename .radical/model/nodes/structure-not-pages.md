---
id: "c0c1506b-3cbd-4c7d-8bae-c405fb874aaa"
type: "adr"
label: "Structure, not pages"
alternatives: "Keep the drawing and describe looks in the metamodel (roles for buttons, addresses and colours): the CMS would become headful. Keep \"display\" for the client applications: they know their own components by the content type."
consequences: "A metamodel says nothing of looks, and one that still has \"display\" does not pass the check until it is taken out. The icon of a type comes from its place in the hierarchy, else it is its first letters. Who wants to see a page opens the client application on the preview of the branch."
context: "The Studio drew pages from the content by the types' \"display\" and by guesses from field names. The person does not want a headful view in a headless CMS and asked for a nested tree map of the hierarchy."
date: "2026-12-16"
decision: "We will take the page lens and \"display\" out, show the hierarchy as a nested tree map (boxes in their order, sized by what they hold, drawn as deep as they can be read), and let a field say \"role\": \"title\" or \"slug\". What is a part of what is read from the composition and containment relation types only."
status: "accepted"
---
