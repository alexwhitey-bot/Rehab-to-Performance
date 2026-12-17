# Keeping the app in sync with Google Drive

The app's clinical content comes only from the Drive folder **Groundwork Performance** (CLAUDE.md §8). This folder keeps the two in step.

## How it works
1. **Every Sunday evening** (7:43 PM Eastern), Claude looks through the Drive folder and compares it with the last snapshot (`drive-manifest.json`).
2. It writes a short report in `reports/` listing what's new, changed, renamed or removed. For the files the app is built from (the **Project Docs** and **PROMs** folders and the top-level spreadsheets, such as Reference Library and Program Generator), it also saves a text copy in `snapshots/` and summarizes what changed in plain words.
3. Once the app's content tables exist, it also drafts the matching content update as a new version, with its source and release notes.
4. All of this arrives as a **pull request** on GitHub. You read it, and nothing changes in the app until you merge it. Plans already running keep their version until the treating clinician chooses to adopt the new one.

If nothing changed that week, there's no pull request.

## What is left out
- **Archive - Backups:** old copies, never a source.
- **Templates and Client Programs:** may hold real client programs, so it is never read, to keep athlete information out of the code.
- **Superseded Project Docs:** older v1 docs, kept because current docs still cite them. Listed when they move, but never used as a source. Where a doc has a v1 and a v2, the v2 is current.
- Files whose names start with "OLD - " or "ARCHIVED - ".

To change any of this, edit `config.json` (or ask Claude).

## Files here
- `config.json`: folder, schedule, exclusions, which files count as core.
- `drive-manifest.json`: the last snapshot of the folder (names, dates, sizes; no file contents).
- `WEEKLY-CHECK.md`: the exact steps Claude follows each week.
- `reports/`: one report per week.
- `snapshots/`: text copies of core files, so pull requests show old vs new line by line. Filled in as files change.
