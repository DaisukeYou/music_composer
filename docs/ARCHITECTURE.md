# Architecture

## Layers

- `Web client`: desktop-first interface for selection, interpretation review, search, and generation.
- `BFF / API`: source creation, LikedMoment persistence, retrieval, and orchestration.
- `Interpretation layer`: converts memo + selection context into searchable musical meaning.
- `Generation engine`: consumes only structured generation context, never raw YouTube audio.
- `Safety layer`: checks imitation risk and blocks unsafe generation requests.

## Current Prototype Boundaries

- Storage is an in-memory mock store.
- Interpretation is heuristic but exposed through a dedicated API boundary.
- Generation is mock synthesis and explanation through a separate API boundary.
- The data model already reflects the intended production split.
