---
id: "2ee59d75-d3ad-45af-9087-eb15640a4de5"
type: "scenario"
label: "Misspelled view does not compile"
---

Given the Views generated for the blog example and createClient<Views>, when an app reads client.view('blog', 'summary'), then it gets Article nodes with typed fields; client.view('blgo'), a variant 'tiny' or a field that an article does not have do not compile. Without Views, any view is read untyped.
