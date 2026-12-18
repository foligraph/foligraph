---
id: "fc75cb98-f29b-4f5f-bae3-225774d5704c"
type: "scenario"
label: "New Publication seen in time"
given: "an SDK client with pointerTtl 50 ms that has read the blog list of the acme fixture, and the code of every package"
then: "a read before 50 ms gives \"Spring sale\", a read after it \"Summer sale\", never a mix of the two Publications; refresh() shows a new pointer at once; an object the client holds is not fetched again; and no code imports a cache library"
when: "a new Publication with post-1 titled \"Summer sale\" is switched in"
---
