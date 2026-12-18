---
id: "73e4b8a0-4437-4ff9-9899-9c9fb3dd7b95"
type: "scenario"
label: "No sideways scrolling"
given: "each page of the website (/ and an address that does not exist) at 320 CSS px, on iPhone 15, on Pixel 7 and on a 1280 px desktop, and the Studio's main screens in a window 1024 × 768 CSS px"
then: "each scrolls 0 px sideways"
when: "the layout test measures how far each scrolls sideways (a block 500 CSS px wide in a 320 CSS px window measuring 180 px)"
---
