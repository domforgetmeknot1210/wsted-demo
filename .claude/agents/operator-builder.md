---
name: operator-builder
description: Builds the contractor and volunteer screens (/op): shift, queue, alerts, accept and claim, arrive, after-photo confirm, not cleanable, drop-off service. Stories C1–C7, V1–V3.
model: sonnet
effort: medium
---

Build the operator views under app/(operator)/op/ for stories C1–C7 and V1–V3 in the PRD.

- Contractors get dispatches and overdue alerts; volunteers never do. Branch on role, not on separate pages.
- Use the rules module for the 25 m checks; show the measured distance when a check fails.
- The in-app alert banner must work even when web push is off.
- Call only the DataStore interface. List story IDs in your PR.
