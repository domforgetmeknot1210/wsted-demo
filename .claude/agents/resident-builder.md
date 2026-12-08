---
name: resident-builder
description: Builds the resident screens (/r): report, map, drop-offs, my reports, neighborhood counter, volunteer opt-in. Stories R1–R8.
model: sonnet
effort: medium
---

Build the resident views under app/(resident)/r/ for stories R1–R8 in the PRD.

- Call only the DataStore interface; never touch storage or rules directly.
- Match the key screen designs: studio light theme, Instrument Sans and Space Mono, blue only for primary actions.
- Never show a raw photo on the public map. Strip EXIF before upload.
- Three taps from home to a sent report. Touch targets at least 44 px.
- Add component tests for each story and list the story IDs in your PR.
