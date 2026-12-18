---
id: "a2fe4c69-ae64-4712-9e10-623df4753849"
type: "scenario"
label: "Pages and screens pass axe-core"
given: "each page of the website on a 1280 px desktop and on Pixel 7, and each main screen of the Studio, served by its helper on a working copy of acme-content with the change spring-campaign, in the states that matter (the model also in a window 1024 × 768 CSS px)"
then: "it finds no violation of any impact"
when: "axe-core runs the rules tagged wcag2a, wcag2aa, wcag21a, wcag21aa and wcag22aa on each"
---
