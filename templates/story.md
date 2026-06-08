<!--
BMAD story template — the shape `proofhub_shard_to_story` emits. The point is a SELF-CONTAINED
story: a dev agent should be able to act from this alone, without re-opening the ticket.
-->
---
id: <ticket-number>
proofhub_internal_id: <internal-id>
project: <project-id>
todolist: <todolist-id>
role: TBD        # c0 | swe | devops | pb — TM confirms
tier: M          # S=Haiku | M=Sonnet | L=Opus — TM confirms
branch: feat/<ticket>-<slug>
status: todo
---

# <title>

## Story
The team needs: **<title>**.

## Context (embedded — act on this without re-opening the ticket)
<everything the dev agent needs: the ticket description, links, constraints>

> Source: ProofHub task <ticket> (internal id <internal-id>).

## Acceptance Criteria
- [ ] <observable outcome>
- [ ] `make verify-scoped` green
- [ ] rv: APPROVE

## Dev Notes
- Suggested owner: <role> (tier <tier>) — TM confirms or overrides.
- Files likely touched / constraints / gotchas.

## Tasks / Subtasks
- [ ] <step 1>
- [ ] <step 2>
