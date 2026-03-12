# Momentune PRD

## Problem

Music listeners frequently know *which* moment they love, but they do not have a practical way to store that taste as reusable creative context. Playlists keep full tracks, memo apps keep vague text, and one-shot music generators skip over the user's actual taste memory.

## Users

- Primary: music fans with little or no composition experience
- Secondary: light creators who want original background sketches shaped by their taste

## Value Proposition

- Capture a specific moment quickly
- Turn a vague note into structured musical interpretation
- Build a searchable personal taste memory
- Reuse that memory to generate original short fragments

## Source Policy

- `Upload`: full analysis is allowed for user-owned or permitted files.
- `YouTube`: embed playback, time memo, user note, abstract interpretation, and LikedMoment save are allowed.
- `YouTube` prohibited actions: no download, no stem separation, no clip extraction, no audio caching, no direct audio reuse in generation, no sample export.
- `Licensed sample`: full analysis is allowed within the license scope.

## Core Objects

- `SourceItem`: source metadata, rights tier, analysis policy, storage policy
- `MomentSelection`: selected time span and input method
- `LikedMoment`: saved note, interpretation, tags, structured features, embedding
- `TasteMemory`: aggregate profile and retrieval surface
- `GenerationSession`: selected moments, generation context, output, explanation
- `SafetyReview`: similarity and imitation risk state

## Success Criteria

- Users save at least 3 moments in their first week
- At least 25% of users who save moments also run one generation
- At least 40% of generations are replayed or regenerated
- Median save time stays under 60 seconds
