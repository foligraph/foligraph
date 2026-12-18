---
id: "5268a5ea-759e-431f-91cf-1a73802b7421"
type: "need"
label: "Graphical model editing"
kind: "brief"
---

"ok I want you to refine the editing of the metamodel and the model, I want it to work in a graphical way ... as in radical studio" (the person's words, translated from Polish)

Q: What is "the model" here? A: (decided in implementation) the content: the entries that instantiate the metamodel, such as a page with its sections and nested widgets.
Q: What does "graphically, as in Radical Studio" mean? A: (decided in implementation) a canvas of boxes and arrows with a list of elements on one side and an inspector of the selected element on the other; content types are boxes with their fields, references and allowed children are arrows; entries are boxes nested in their parent boxes in their order, references are arrows; editing by dragging: connect, drop a type into a box, move a box, reorder; positions of the metamodel boxes are kept.
