---
id: "9cab273f-e562-409f-ba57-c76ef5279287"
type: "scenario"
label: "Renamed field migrated"
gherkin: |
  And when the editor applies the migration, the entry holds "teaser" in place of "summary"
  And the Check Run of the Review Request passes
given: "a Change renames the Field \"summary\" of the Content Type \"Article\" to \"teaser\", and the Content Entry \"home/blog/post-1\" of \"Article\" holds \"summary\""
then: "the Studio lists the affected Content Entry \"home/blog/post-1\" and proposes renaming \"summary\" to \"teaser\" in its meta.json"
when: "the editor saves the Metamodel in the Studio"
---
