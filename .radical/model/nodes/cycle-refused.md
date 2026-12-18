---
id: "4540239e-64b2-431f-a326-8081870e8178"
type: "scenario"
label: "Cycle refused"
given: "three packages where @ws/a depends on @ws/b and @ws/b on @ws/c"
then: "the boundary check reports the cycle with @ws/a, @ws/b and @ws/c named, reports none once @ws/c no longer depends on @ws/a, and finds no cycle among the packages of this repository"
when: "@ws/c declares @ws/a as well"
---
