# Project skills

Agent skills shared by everyone working on this repo (Claude Code, Antigravity and cloud sessions). Each folder is copied unchanged from its upstream source, with its license kept beside it.

| Skill | Source | License |
| --- | --- | --- |
| `grill-with-docs` | [mattpocock/skills](https://github.com/mattpocock/skills) `skills/engineering/grill-with-docs` @ `de544d8` | MIT, Copyright (c) 2026 Matt Pocock |
| `grilling` (needed by grill-with-docs) | [mattpocock/skills](https://github.com/mattpocock/skills) `skills/productivity/grilling` @ `de544d8` | MIT, Copyright (c) 2026 Matt Pocock |
| `domain-modeling` (needed by grill-with-docs) | [mattpocock/skills](https://github.com/mattpocock/skills) `skills/engineering/domain-modeling` @ `de544d8` | MIT, Copyright (c) 2026 Matt Pocock |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills) `skills/frontend-design` @ `c82f95b` | Apache 2.0 (see its `LICENSE.txt`) |

To update a skill, copy the folder again from its source and update the commit above.

This folder exists twice with identical contents: `.claude/skills/` (read by Claude Code) and `.agents/skills/` (read by Antigravity). Change both; the `Skills in sync` GitHub Action fails if they differ. Copies are used instead of symlinks because Windows and GitHub Desktop check symlinks out as plain text files by default.
