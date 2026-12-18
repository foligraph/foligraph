---
id: "b7749b8e-774d-4152-adf7-b801bcd13eda"
type: "requirement"
label: "Build denormalized views"
action: "resolve each view definition over the content graph into denormalized documents that hold the whole requested tree, with referenced entries embedded"
ears_type: "event-driven"
rationale: "Existing headless CMSs (e.g. Strapi) struggle to return the whole tree at once; here the tree is precomputed."
trigger: "the CLI builds the content views of a branch"
---
