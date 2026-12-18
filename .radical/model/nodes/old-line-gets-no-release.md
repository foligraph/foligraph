---
id: "2dcfe7d3-3744-4c68-b98b-1a00c61e5700"
type: "scenario"
label: "Old line gets no release"
given: "releases 2.4.0 and then 3.0.0, and a 2.4.1 published after 3.0.0"
then: "a SECURITY.md supporting only 3.x passes; 2.4.1 is refused as released on 2.x after 3.x started; a SECURITY.md supporting 2.x beside 3.x, or 0.1.x when the version is 0.2.0, is refused; and the SECURITY.md of this repository supports the line of its current version only"
when: "the support check reads SECURITY.md and the releases"
---
