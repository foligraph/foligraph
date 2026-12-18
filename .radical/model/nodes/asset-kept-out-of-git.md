---
id: "b6c34213-c5dc-4ea2-8039-04a19afc231c"
type: "scenario"
label: "Asset kept out of git"
gherkin: |
  And the file "hero.jpg" is in the S3 bucket
  But it is not in the git repository
given: "the Asset \"hero.jpg\" used by the Content Entry \"home\""
then: "\"content/home/meta.json\" holds only the Asset's storage key"
when: "the Change that added it is committed"
---
