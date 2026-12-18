---
id: "684db7ac-261d-4209-9d97-ccd6076537bf"
type: "scenario"
label: "Children listed by order"
given: "the entry \"home\" with children \"about\", \"authors\" and \"blog\" without \"order\""
then: "the children of \"home\" are zeta, alpha, about, authors, blog in that order, and saving \"news\" without an order keeps its order 3"
when: "the child entries \"zeta\" with order 1 and \"alpha\" with order 2 are created and the repository is read"
---
