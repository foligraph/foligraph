---
id: "df3ffd18-0a81-4f04-a86f-9d54b324e5cc"
type: "step"
label: "Upload an Asset"
children: "sequence"
condition: "for each binary file the editor adds to an asset field of the entry"
order: 2
repeat: "0..n"
---

The binary file goes straight from the Studio to the object storage; git gets only its key.
