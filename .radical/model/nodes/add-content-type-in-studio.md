---
id: "8fd7e2e6-20c3-4174-a120-879c78af3d85"
type: "scenario"
label: "Add content type in Studio"
given: "the Studio opened on a local working copy of the casino example"
then: "the Metamodel JSON files of the working copy define the new Field or Content Type, the content stays valid, and taking the edit back restores every file to the letter"
when: "the user adds the Field \"Reading time\" of data type number to the Content Type \"Page\", or a new Content Type \"author\" that \"Page\" links to as \"Written by\""
---
