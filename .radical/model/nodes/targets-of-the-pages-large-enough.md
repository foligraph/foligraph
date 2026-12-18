---
id: "af990894-ec3d-41e9-94f3-ad9c24d354e2"
type: "scenario"
label: "Targets of the pages large enough"
given: "each page of the website at 320 CSS px, on iPhone 15, on Pixel 7 and on a 1280 px desktop, and the Studio's main screens, the model also in a window 1024 × 768 CSS px"
then: "no target under 24 × 24 CSS px is found that WCAG 2.5.8 does not allow"
when: "the website's layout test and axe-core's target-size rule in the Studio measure their targets"
---
