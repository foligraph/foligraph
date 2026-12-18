---
id: "de1b99ad-efb3-4976-80e5-0e27ef1d86d1"
type: "requirement"
label: "Client typed by Views"
action: "check each view's name and variant at compile time and give each read the document type of that view"
ears_type: "event-driven"
rationale: "Asked whether to tie the generated types to the client (createClient<Views>), the person answered \"yes\": the website says the SDK is typed."
trigger: "an application creates the client with the Views that foligraph types generates"
---

When an application creates the client with the Views that foligraph types generates, the SDK shall check each view's name and variant at compile time and give each read the document type of that view.
