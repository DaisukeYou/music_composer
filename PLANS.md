# Momentune MVP Plan

## Product Summary

- Working name: `Momentune`
- Positioning: Taste-to-Composition OS for people who can describe what they like but cannot yet compose it.
- Primary surface: `desktop-first / mobile-supported`
- Core loop: `Add source -> Select liked moment -> Interpret -> Save -> Search -> Generate`

## MVP Commitments

- Support `upload`, `YouTube`, and `licensed sample` as source types.
- Keep `YouTube` strictly `embed + time memo + interpretation metadata only`.
- Separate `AI interpretation / structuring` from the `music generation engine`.
- Store the user asset as `meaning`, `features`, `notes`, and `searchable context`, not raw reference audio.
- Generate only `8-16 bar original instrumental fragments`.

## UX Priorities

- Save a liked moment in under 60 seconds.
- Make the reason behind a liked moment legible without music theory jargon.
- Show how saved taste turns into generation context.
- Explain which moments influenced each generation result.

## Implementation Priorities

1. Core source registration and selection workflow
2. LikedMoment save and interpretation workflow
3. Taste Memory search and retrieval
4. Generation context assembly and fragment generation
5. Safety guardrails and source policy enforcement

## Non-Goals

- Full-song generation
- Vocal generation
- DAW editing
- Unauthorized sample extraction
- Public sharing marketplace
