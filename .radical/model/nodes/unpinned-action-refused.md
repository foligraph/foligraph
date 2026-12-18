---
id: "f1618ea2-e539-4df4-bd4c-26af610b69a1"
type: "scenario"
label: "Unpinned action refused"
given: "a workflow whose job build uses actions/checkout@v4 and docker://alpine:3.20 and pipes a curl download into sh, and one that uses actions/setup-node by SHA without its version and downloads with curl without sha256sum"
then: "it names the tag, the image without a digest and the download piped into a shell, then the SHA without its version comment and the download without a checksum"
when: "the workflow check runs"
---
