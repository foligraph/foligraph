---
id: "5f685a15-fa75-4c51-a382-0ffbe12a5214"
type: "scenario"
label: "Change is tested in time"
given: "a ci.yml whose test job runs npx vitest run"
then: "it fails naming the test job without a limit of at most 10 minutes, or the job the gate leaves out; the ci.yml of this repository passes"
when: "the workflow check reads it with timeout-minutes: 30 on that job, or with a gate that does not need every job"
---
