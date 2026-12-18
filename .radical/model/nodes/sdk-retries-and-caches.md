---
id: "e86dd78c-1a2d-417e-aea5-fe5007c75076"
type: "scenario"
label: "SDK retries and caches"
gherkin: "And a second read of \"home\" is answered from the SDK's client-side cache"
given: "the static server answers the first request for the view \"home\" with 503"
then: "the SDK retries the request and returns the tree of \"home\""
when: "the client application reads \"home\" through the SDK"
---
