---
id: "2cb086f6-47be-4860-8d12-ada04cc98c0b"
type: "scenario"
label: "Widgets allowed as a group"
given: "the app-demo metamodel, where Section holds \"@widgets\" and Column is a widget part, not in that group"
then: "Section may hold each of the types of the \"widget\" group (\"@widgets\"), not a Column; the Column under the section is reported as a child of a wrong type; \"@gadgets\" is reported as a group no type belongs to; and dragging from Column to the Reuse zone adds \"@reuse\" to Column's children"
when: "the metamodel is read and checked, and a Column is put under the Hero section, and a type names \"@gadgets\""
---
