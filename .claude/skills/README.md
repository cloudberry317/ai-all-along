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
| `hallmark` (part of the text only, see below) | [Nutlope/hallmark](https://github.com/Nutlope/hallmark) `skills/hallmark` @ `04977e1` | MIT, Copyright (c) 2026 Hallmark contributors |

To update a skill, copy the folder again from its source and update the commit above.

## `impeccable` is text only

Upstream also ships `scripts/` (a launcher that downloads a program from GitHub and runs it), agents and hooks that run that program on every edit, without a sandbox and with network access. None of that is copied here, on purpose:

- Do not add `scripts/`, the agents or the hooks, and do not run `npx impeccable` or any `impeccable` command the text mentions. Use the skill's own "Launcher unavailable" path: read the project files directly, and check pages with the Playwright already installed.
- This project has no `PRODUCT.md` or root `DESIGN.md`, and that is fine. Do not create them, or an `.impeccable/` folder.
- Skip `init`, `document`, `live`, `generate`, `hooks` and `doctor`; they need that program or would write new design files. This project's design rules are in `mockups/DESIGN.md`.
- When updating, copy only `SKILL.md` and `reference/`, plus `LICENSE` and `NOTICE.md` from the repo root.

## `hallmark` is for `audit` only

Upstream is mostly for building new pages: it deals a theme, and its scripts can install a hook that runs on every edit and make images with a paid API. Only `SKILL.md`, `LICENSE` and the files directly in `references/` are copied.

- Use only `audit`: read `references/redesign.md` (Before) and `references/gates.md`, and report. Do not use it to build or `redesign` a page.
- `audit` normally runs the `sloplint` script, which is not here. Go through the gates by reading the code and the pages, and say in the report that the automatic check was not run.
- Its own description says to use it for new pages. That does not apply in this project.
- `scripts/`, `agents/`, `references/themes/`, `references/genres/` and `references/macrostructures/` are left out on purpose. Do not fetch or run them; check pages with the Playwright already installed.
- Do not add its stamp comments or a `.hallmark/` folder to this repo.

## `emil-design-eng` names skills that are not here

`choreograph`, `gestures`, `improve-animations`, `pick-ui-library` and `animate-expo` are not installed and not needed.
