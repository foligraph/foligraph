---
id: "237d72fc-80c8-44fc-8c70-8d9735b76055"
type: "requirement"
label: "Reflows at 320 CSS px"
action: "present every page of the website in a window 320 CSS px wide, as at 400% zoom of a 1280 px window, on iPhone 15 and Pixel 7 viewports and on a 1280 px desktop, and every main screen of the Studio in a window 1024 CSS px wide, with 0 px of horizontal scrolling, except parts that need two dimensions (code samples, the Studio's sheets and tables), which scroll inside their own container"
ears_type: "ubiquitous"
rationale: "People who zoom to read, and people on small phones, lose content that sits beside the viewport; WCAG 2.2 AA asks reflow at 320 CSS px, a 1280 px window at 400% zoom (W3C, Understanding SC 1.4.10 Reflow). The phones (iPhone 15, Pixel 7), the Studio's smallest window of 1024 CSS px (a desktop workbench that is not used on phones), the limit of 0 px of horizontal scrolling and the parts that need two dimensions are the model's decision in ADR \"Pages reflow and can be touched\"."
---
