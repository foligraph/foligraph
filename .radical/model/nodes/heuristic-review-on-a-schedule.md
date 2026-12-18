---
id: "18455660-a2eb-40e8-8460-0d73e964dc14"
type: "requirement"
label: "Heuristic review on a schedule"
action: "have two maintainers of apps/studio and one person who edits content with it each review the Studio's main journeys alone against Nielsen's ten heuristics and the seven interaction principles of ISO 9241-110, rate each finding on Nielsen's severity scale from 0 to 4, fix every finding rated 3 or 4 before the release, and record the review in docs/usability/reviews and with radical sense review"
ears_type: "event-driven"
rationale: "Automated checks cover what can be counted; most usability problems cannot. The schedule of 180 days, the three evaluators (two maintainers and one editor; three to five evaluators find most problems cheaply: NN/g, How to Conduct a Heuristic Evaluation), Nielsen's ten heuristics, the seven principles of ISO 9241-110, the severity scale from 0 to 4 and the line at 3 are the model's decision; the editor among the evaluators brings the knowledge of the work the maintainers lack."
trigger: "180 days have passed since the last heuristic review of the Studio, or a release of the Studio is planned"
---
