---
id: "0da8ef94-2154-4a2e-8ba3-d97e076edd7e"
type: "scenario"
label: "Subpage moved with its links"
given: "the careers page under the about page, linked from the main menu"
then: "the folder is app/pages/careers, the menu item refers to app/pages/careers, the check passes, only the reordered sections' meta.json files change, and the move into the heading is refused"
when: "the user moves it to the second place among the pages, then reorders the home page's sections, then tries to move a section into a heading"
---
