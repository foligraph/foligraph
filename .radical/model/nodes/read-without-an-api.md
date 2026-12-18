---
id: "7dbb740a-8b32-4bef-8e0c-90276514522c"
type: "scenario"
label: "Read without an API"
gherkin: "And the client application receives the whole tree of \"home\""
given: "the Publication of main is on the static server and no CMS server process runs anywhere"
then: "the SDK gets the view's file from the static server with a plain GET request"
when: "a client application reads the view \"home\" through the SDK"
---
