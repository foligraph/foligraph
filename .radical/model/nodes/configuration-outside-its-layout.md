---
id: "9effd71e-5711-4723-8e94-89f101a7069a"
type: "scenario"
label: "Configuration outside its layout"
given: "a Layout that holds a Config as its own, and another Layout"
then: "the checks report an error, and the Studio does not make the link"
when: "a Config stands outside a Layout while only Holds leads to it, or the other Layout contains the one of the first"
---
