---
id: "d29f8a4d-31b9-4e51-ae44-53e237826790"
type: "adr"
label: "Concerns not needed"
alternatives: "Settle each of them with its Hub concern pack: its decision, requirements and fitness functions."
concern: "api-collections, api-errors, api-idempotency, api-resource-design, api-style-guide, architecture-style, audit-trail, authentication, authorization, availability, backend-stack, backup-recovery, capacity, code-documentation, code-quality-gate, code-review-branching, code-style, communication-style, data-classification, data-store, decomposition, definition-of-done, delivery-metrics, deployment, encryption, error-handling-logging, eu-dora, incident-management, infrastructure, observability, operational-readiness, personal-data, quality-priorities, rate-limiting, retention, secrets, secure-coding, secure-development, security-detection, technical-debt, technology-lifecycle, tenant-isolation, threat-modelling"
concern_outcome: "not-needed"
consequences: "Nothing of their packs is built or checked. Once the system changes so that one of them matters, settle it with its pack and take it off this decision."
context: |
  The Hub's concern packs raise these concerns for this system, and none of its decisions settles them:
  - **Collections** (api-collections): other parts and systems call these elements, so how their APIs return lists has to be decided.
  - **Errors** (api-errors): other parts of the system or other systems call these elements, so what an error looks like to a caller has to be decided once for every operation they offer.
  - **Idempotency and concurrency** (api-idempotency): other elements and systems call these elements' APIs to change things, so how a retried request is kept from acting twice, and how concurrent changes are kept from overwriting each other, has to be decided.
  - **Resource design** (api-resource-design): other parts and systems call these elements over an API, so how its resources, paths, fields, methods and status codes look has to be decided.
  - **API style guide** (api-style-guide): other systems or other parts call these elements, so which API guideline their interfaces follow, and how that is checked, has to be decided.
  - **Architecture style** (architecture-style): code lives in these deployables, so how it is structured inside, and where its business logic goes, has to be decided.
  - **Audit trail** (audit-trail): these elements run the operations a regulator, an auditor or an investigation may ask about, so how their audit trail is recorded, protected, kept and read has to be decided.
  - **Authentication** (authentication): people or external systems reach these elements, so who is calling has to be decided.
  - **Authorization** (authorization): people or other systems use these elements, so what each of them may see and do has to be decided.
  - **Availability** (availability): people or other systems reach these elements, so how much downtime they may have, and what it takes to stay within it, has to be decided.
  - **Backend stack** (backend-stack): these are server-side services, so what they are built on and how they are kept on supported versions has to be decided.
  - **Backup and recovery** (backup-recovery): these stores hold what may not be recomputable, so how much may be lost, how fast it comes back and where the copies are kept has to be decided.
  - **Capacity and scaling** (capacity): these elements run on capacity of their own (instances, connections, storage, throughput), so the load they must carry, how they scale and what they do when overloaded has to be decided.
  - **Code documentation** (code-documentation): code lives in these elements, so what is written down about it, where, and how it is kept true has to be decided; one decision usually covers a whole repository and is bound to every element built from it.
  - **Code quality gate** (code-quality-gate): code lives in these elements, so what a change must pass before it is merged, beyond the tests, has to be decided; one decision usually covers a whole repository and is bound to every element built from it.
  - **Code review and branching** (code-review-branching): code lives in these elements and several people change it, so how a change is branched, reviewed and merged has to be decided; one decision usually covers a whole repository and is bound to every element built from it.
  - **Code style and conventions** (code-style): code lives in these elements, so how it is formatted, named and laid out has to be decided; one decision usually covers a whole repository and is bound to every element built from it.
  - **Communication style** (communication-style): these parts of the system call or message other parts of it, so how they talk, and how they fail together, has to be decided.
  - **Data classification** (data-classification): these elements keep data, so which classification level it carries, who sets it and where data of each level may go has to be decided.
  - **Data store** (data-store): these elements keep the system's data, so the kind of store, the product, who runs it and how its schema changes have to be decided.
  - **Decomposition** (decomposition): this system is built and run by people, so how it is split into deployables, and who owns which data, has to be decided.
  - **Definition of Done and change approval** (definition-of-done): code in these elements changes and reaches production, so what a change must carry before it counts as done, and who or what approves it going to production, has to be decided; one decision usually covers a whole repository and is bound to every element built from it.
  - **Delivery metrics** (delivery-metrics): code in these elements is changed and deployed, so how the team measures its delivery, and what it does about the figures, has to be decided.
  - **Deployment and rollback** (deployment): these elements are deployed and changed in production, so how a change rolls out, and how it is taken back, has to be decided.
  - **Encryption in transit and at rest** (encryption): data reaches these elements from outside or is stored in them, so how it is encrypted on the wire and on disk, and who holds the keys, has to be decided.
  - **Error handling and logging conventions** (error-handling-logging): code lives in these elements and fails in production, so how a failure is signalled, where it is handled and how it is recorded has to be decided once for everyone who writes in them; one decision usually covers a whole repository and is bound to every element built from it.
  - **EU DORA (Digital Operational Resilience Act)** (eu-dora): the organisation running this system may be a financial entity or an ICT provider to one, so whether and how the EU Digital Operational Resilience Act (DORA, Regulation (EU) 2022/2554) applies to it has to be decided.
  - **Incident management** (incident-management): this system serves people who notice when it fails, so how an incident is declared, led, communicated and learned from has to be decided.
  - **Infrastructure** (infrastructure): these elements are deployed and run somewhere, so the hosting, the cloud, how the infrastructure is built and what it may cost has to be decided.
  - **Observability** (observability): these elements run in production, so how you will know they are healthy, and find out why when they are not, has to be decided.
  - **Operational readiness** (operational-readiness): these elements will run in production, so what must be ready before their first production traffic, and how the team keeps practising running them, has to be decided.
  - **Personal data** (personal-data): these stores keep data, and whether any of it is about people decides on what basis it is kept, for how long, where it may go and how it is erased.
  - **Quality attribute priorities** (quality-priorities): this system has several quality goals that pull against each other, so which one gives way in a conflict has to be decided before the conflict comes.
  - **Rate limiting and abuse** (rate-limiting): these elements take requests from outside, so how much one caller may ask, and what stops abuse, has to be decided.
  - **Retention and deletion** (retention): these stores keep business records, so how long each kind is kept, what stops its deletion and how it goes at the end has to be decided.
  - **Secrets** (secrets): these elements use credentials for databases, queues or outside systems, so where those are kept, who sees them and how they change has to be decided.
  - **Secure coding** (secure-coding): code is written for these elements, so the standard it is held to, where input is validated, how it is tested for vulnerabilities and what happens to a finding has to be decided.
  - **Secure development process** (secure-development): a team builds these elements, so who does their security practices and how the team's maturity is measured has to be decided.
  - **Security event logging and detection** (security-detection): attackers reach the system through these elements, so which security events they raise, which rules watch them and who answers an alert has to be decided.
  - **Technical debt** (technical-debt): code lives in these elements and accumulates shortcuts, so where that debt is recorded, how it is repaid and how old code is retired has to be decided; one decision usually covers a whole repository and is bound to every element built from it.
  - **Technology lifecycle** (technology-lifecycle): these systems are built on technologies the organisation chooses, tries and retires, so how a technology moves between rings and what Hold means for them has to be decided.
  - **Tenant isolation** (tenant-isolation): these databases keep the system's data, so whether several customer organisations share them, and how their data is kept apart, has to be decided.
  - **Threat modelling** (threat-modelling): people or external systems reach these elements across a trust boundary, so how their threats are found and ended has to be decided.
date: "2026-12-10"
decision: "This system does not settle the concerns listed in the context with the Hub's packs: the person running Radical Forge left them out as not needed for this system."
status: "accepted"
---
