---
id: "17af77e7-dedb-48cf-8cd2-ba1c4968fc77"
type: "requirement"
label: "Every file says how it may be cached"
action: "give every file it publishes and every answer of the helper an explicit Cache-Control: \"public, max-age=31536000, immutable\" for content-addressed objects, Publication records, assets and the Studio's hashed build files; \"no-cache\" for current.json and the Studio's pages; \"no-store\" for the helper's API and a Publication's deps; \"private, max-age=31536000, immutable\" for an asset the helper serves"
ears_type: "ubiquitous"
rationale: "Without Cache-Control a cache chooses a lifetime of its own (RFC 9111 4.2.2); a file named by its content can be kept for ever, the one that changes must be revalidated (RFC 9111 5.2.2.4), and an answer for one editor must not be stored at all (RFC 9111 5.2.2.5). The model's decision (ADR \"Immutable objects, one pointer revalidated\"): \"public, max-age=31536000, immutable\", \"no-cache\", \"no-store\" and \"private, max-age=31536000, immutable\", by kind of file."
---
