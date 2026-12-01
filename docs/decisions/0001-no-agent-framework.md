# 0001. No agent framework (plain code, deterministic orchestration)
Status: accepted
Date: 2026-12-01

## Context
The system is an agent (it sends email and acts over time), but its flow is one fixed pipeline: upload, validate, invite, timers, read replies, allocate seats, close, host email, approval, caterer. Only one step needs judgment from an AI (reading a free-text reply). Mihir's rule: not everything needs an agent or a framework; none for a single-decision agent; LangGraph only for complex loops, branches and retries; CrewAI for several specialised agents.

## Decision
No framework. The "agent" is a state machine over rows in Postgres: a state object per guest is the decision gate, an idempotent tick advances it, and each step resumes from where it failed. The six tools (send_guest_email, read_reply, allocate_seats, build_final_tally, escalate_vip, send_caterer_headcount) are plain functions with four-part descriptions (what, when, when NOT, expected output). Do not add LangGraph or CrewAI.

## Consequences
Easier: every rule is a pure function with unit tests; no framework to monitor or upgrade; behaviour is predictable. Harder: if branches multiply (several events with cross-dependencies, many LLM-driven decisions), revisit LangGraph. Watch: tick stays idempotent and capped.
