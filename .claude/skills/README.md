# Project skills

Agent skills shared by everyone working on this repo (Claude Code, on a computer or in the cloud). Each folder is copied unchanged from its upstream source, with its license kept beside it.

| Skill | Source | License |
| --- | --- | --- |
| `grill-with-docs` | [mattpocock/skills](https://github.com/mattpocock/skills) `skills/engineering/grill-with-docs` @ `de544d8` | MIT, Copyright (c) 2026 Matt Pocock |
| `grilling` (needed by grill-with-docs) | [mattpocock/skills](https://github.com/mattpocock/skills) `skills/productivity/grilling` @ `de544d8` | MIT, Copyright (c) 2026 Matt Pocock |
| `domain-modeling` (needed by grill-with-docs) | [mattpocock/skills](https://github.com/mattpocock/skills) `skills/engineering/domain-modeling` @ `de544d8` | MIT, Copyright (c) 2026 Matt Pocock |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills) `skills/frontend-design` @ `c82f95b` | Apache 2.0 (see its `LICENSE.txt`) |
| `impeccable` (text only, see below) | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) `.claude/skills/impeccable` @ `6e77654` | Apache 2.0 (see its `LICENSE` and `NOTICE.md`) |
| `emil-design-eng` | [emilkowalski/skills](https://github.com/emilkowalski/skills) `skills/emil-design-eng` @ `3ee2f06` | MIT, Copyright (c) 2026 Emil Kowalski |

To update a skill, copy the folder again from its source and update the commit above.

## `impeccable` is text only

Upstream also ships `scripts/` (a launcher that downloads a program from GitHub and runs it), agents and hooks that run that program on every edit, without a sandbox and with network access. None of that is copied here, on purpose:

- Do not add `scripts/`, the agents or the hooks, and do not run `npx impeccable` or any `impeccable` command the text mentions. Use the skill's own "Launcher unavailable" path: read the project files directly, and check pages with the Playwright already installed.
- Skip `init`, `document`, `live`, `generate`, `hooks` and `doctor`; they need that program or would write new design files. This project's design rules are in `mockups/DESIGN.md`.
- When updating, copy only `SKILL.md` and `reference/`, plus `LICENSE` and `NOTICE.md` from the repo root.
