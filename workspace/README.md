# Workspace-root files (not part of this repo's own tree)

SGD Montalvo lives as **two independent git repositories**,
`backend-SGD` (this repo) and `frontend-SGD`, checked out side by side
under one parent folder that itself is **not** a git repo — see the root
`CLAUDE.md` below for why. Because that parent folder has no `.git`,
these three files have nowhere else to live in version control, so
they're mirrored here purely for backup/continuity across machines.

## To reconstruct the workspace on a new machine

```
SGD - Montalvo/            # any name — just the shared parent folder
├── CLAUDE.md               # copy from workspace/CLAUDE.md below
├── .claude/
│   ├── settings.json       # copy from workspace/.claude/settings.json
│   └── skills/
│       └── add-backend-module/SKILL.md   # copy from workspace/.claude/skills/...
├── backend/                 # git clone git@github.com:velasquezren/backend-SGD.git
└── frontend/                # git clone git@github.com:velasquezren/frontend-SGD.git
```

## What each file is

- **`CLAUDE.md`** — orientation doc: which repo to read first for a given
  task, and the current project phase. Read this before either repo's own
  `CLAUDE.md` when picking up the project cold.
- **`.claude/skills/add-backend-module/SKILL.md`** — same content as
  `backend/.claude/skills/add-backend-module/SKILL.md` (this repo already
  has its own copy for sessions working inside `backend/` alone); this
  root-level mirror is for a session started at the workspace root instead.
- **`.claude/settings.json`** — enables the `frontend-design` Claude Code
  plugin at the workspace level.

These are edited at the workspace root during normal work, then copied
here by hand (or by asking Claude Code to sync them) whenever they change
— they are not auto-synced.
