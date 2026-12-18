---
id: "a9efff0f-429c-4756-97b0-26bce76add34"
type: "scenario"
label: "Newer format refused"
given: "a Publication of the acme fixture whose pointer has format 1, the same without a format, and the same with format 2"
then: "the first two are read; the third is refused with UnsupportedFormatError naming format 2; the SDK reads at most two formats, format 1 among them; publish builds every view again and writes format 1"
when: "the SDK reads them, and foligraph publish runs over the pointer of format 2"
---
