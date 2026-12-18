---
id: "78222892-5f2d-41fb-ae70-ef335df3b13f"
type: "scenario"
label: "Entry kept once in graph"
gherkin: "And both posts still refer to \"authors/jane\""
given: "the Content Entry \"authors/jane\" and the Content Entries \"blog/post-1\" and \"blog/post-2\" whose field \"author\" refers to it"
then: "only \"content/authors/jane/meta.json\" changes"
when: "the editor changes the name of \"authors/jane\""
---
