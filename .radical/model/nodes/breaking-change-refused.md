---
id: "84ced07c-19d9-4cf7-8d73-ef6244c41443"
type: "scenario"
label: "Breaking change refused"
given: "a schema whose property \"total\" is removed, \"kind\" made required and its value \"post\" removed, and the released 0.1.0 schemas"
then: "it names each break and passes an added optional property \"summary\"; between 0.1.0 and the code it finds no break"
when: "the contract check compares them, and the 0.1.0 schemas with those the code makes"
---
