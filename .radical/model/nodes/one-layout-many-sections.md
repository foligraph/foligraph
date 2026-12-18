---
id: "73379d79-736b-479d-9af2-10305cca35e7"
type: "scenario"
label: "One layout, many sections"
given: "the Content Type \"Page\" contains \"Config\" and \"Layout\" by one Relation Type, and a page has two configs and two layouts"
then: "\"Layout\" has a Relation Type of its own that reads Contains and shows 1, the line to \"Config\" still shows 0..*, the page keeps all four links, and the Check Run reports its two layouts"
when: "a person sets \"Exactly one\" on the line from \"Page\" to \"Layout\""
---
