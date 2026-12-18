---
id: "5eee3683-a976-4d28-a799-35334f8d9ebe"
type: "scenario"
label: "Broken phone layout caught"
given: "the approved screenshots of the website's home page on iPhone 15 and on Pixel 7"
then: "the screenshot comparison fails on both phones, while the unchanged home page and the page of an address that does not exist still match their approved screenshots"
when: "a change makes the first section of the home page at least 600 CSS px wide"
---
