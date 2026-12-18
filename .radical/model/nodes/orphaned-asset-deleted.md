---
id: "a40187fa-3846-4c3f-9b92-658a54586eb0"
type: "scenario"
label: "Orphaned asset deleted"
given: "the Change \"spring-campaign\" uploaded the Asset \"hero.jpg\" and was discarded, so no branch refers to its key any more, and the upload is older than the grace period"
then: "the Asset \"hero.jpg\" is deleted from the object storage"
when: "the scheduled asset cleanup of the CLI runs in the CI pipeline"
---
