---
id: "2f44c280-b867-4769-afdb-3efa6a8d0bea"
type: "step"
label: "Send the file to the object storage"
children: "sequence"
condition: "when no Asset with that content-hash key is in the object storage yet"
order: 2
repeat: "0..1"
---

The Studio sends the file straight to S3 with the editor's local cloud credentials (e.g. an AWS profile).
