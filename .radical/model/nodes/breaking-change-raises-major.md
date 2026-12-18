---
id: "4f1f3ac7-c03f-4845-bbe3-dbcf2c40c585"
type: "scenario"
label: "Breaking change raises major"
given: "version 2.3.1, and version 0.4.2"
then: "after 2.3.1 a breaking change calls for 3.0.0, a feature for 2.4.0 and a fix for 2.3.2, and after 0.4.2 a breaking change for 0.5.0; a CHANGELOG.md that numbers the breaking release 2.4.0, 2.3.2 or 4.0.0 is refused, and 3.0.0 passes"
when: "the notes of the next release list a breaking change, a feature or a fix"
---
