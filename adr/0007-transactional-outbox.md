# ADR-0007: Transactional Outbox for Domain Events

* **Status:** Accepted
* **Date:** 2026-12-01
* **Authors:** Carlos Vieira
* **Deciders:** Carlos Vieira

## Context
After money moves we need side effects (notifications, analytics). Calling external systems inside the DB transaction holds locks during network I/O; calling them after commit can lose events if the process crashes (dual-write problem).

## Decision
Write domain events to an `outbox_events` table **in the same transaction** as the state change. A worker polls with `FOR UPDATE SKIP LOCKED`, delivers them, and marks them processed, retrying with exponential backoff and dead-lettering after 10 attempts. Locally the worker is a separate process (`npm run worker`); on the free hosting tier it runs inside the API process (`WORKER_MODE=inline`).

## Alternatives Considered

### Alternative 1: Message broker (Kafka/RabbitMQ/SQS) published directly
* **Pros:** Scalable fan-out.
* **Cons:** Still a dual write without an outbox; extra infrastructure that isn't free.

### Alternative 2: CDC (Debezium) from the WAL
* **Pros:** No polling.
* **Cons:** Heavy infrastructure; overkill at this size. Listed as the future step.

## Consequences

### Positive (Pros)
* Events are never lost and never published for rolled-back transactions.

### Negative / Neutral (Cons & Technical Debt)
* At-least-once delivery → consumers must dedupe by event id.
* Polling adds latency (~1 s) and light DB load.

## Compliance & Validation
* Integration test: a transfer creates exactly one `transfer.completed` event; the worker processes it and is safe to run twice.
