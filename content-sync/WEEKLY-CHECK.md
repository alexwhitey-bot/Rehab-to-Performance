# Weekly Drive content check: steps for Claude

This is the procedure the weekly scheduled task follows. It keeps the app's clinical content in step with the Google Drive folder "Groundwork Performance" (CLAUDE.md §8). Settings live in `config.json`; the last snapshot of the folder lives in `drive-manifest.json`.

## Rules that never bend
- **Never merge anything.** Every change goes to the founder as a pull request. Nothing reaches the app until they merge it.
- **Never invent clinical content.** Every proposed change must come word for word, or value for value, from a Drive file. If a file is unclear or contradicts another, say so in the report and ask; don't guess.
- **Never open or list anything in an excluded folder** (`config.json` → `excluded_folders`). Never copy real athlete or patient information into the repo. If a file looks like it holds real people's health information, leave it out and flag it in the report (see `reference_only_notes`).
- **Never change an active athlete plan.** Content changes become a new module version; clinicians choose to adopt it (CLAUDE.md §8).
- Don't change Drive files. This check only reads Drive.

## Steps
1. Read `CLAUDE.md`, `content-sync/config.json` and `content-sync/drive-manifest.json`.
2. List every file under the Drive folder with Google Drive `search_files`, query `'<drive_folder_id>' in ancestors`, `pageSize` 100, `excludeContentSnippets` true. Keep following `nextPageToken` until there is none. Build each file's path from its parent folders, joined with ` > ` (titles can contain `/`). Drop excluded folders and excluded title prefixes.
3. Compare with the manifest by file id:
   - **New:** id not in the manifest.
   - **Removed:** id in the manifest but not in Drive now.
   - **Changed:** `modifiedTime` or `fileSize` differs.
   - **Renamed or moved:** path differs.
   - **Replaced:** a removed file and a new file share the same title or path (common when a file is re-uploaded). Report it as one updated file.
   Mark each as core or reference, per `config.json` → `core_sources`.
   Files in `superseded_folders` are marked **superseded**: list moves into or out of that folder under Renamed or moved, but never snapshot or seed from them. A file moved there from Project Docs is not a removal.
4. For each new, changed or replaced **core** file:
   - Read it (`read_file_content` or `download_file_content` for Docs, PDFs and Markdown; for spreadsheets, Drive `read_file_content`, or Google Sheets `get_values` tab by tab if that connector is available).
   - Save its text to `content-sync/snapshots/` (Markdown as `.md`; each sheet tab as CSV under a folder named for the sheet). If a snapshot already existed, the pull request diff now shows old vs new line by line. If not, say "first snapshot, no earlier version to compare".
   - Write a short plain-language summary of what changed, quoting the clinically important parts (e.g. "ACL Phase 3 exit: quad LSI 80% → 90%").
   - **PROMs folder:** questionnaire forms are licensed. Don't paste their items into the report or snapshots; just say which form changed, and add a question asking the founder to confirm the permission record (CLAUDE.md §7) is still current.
   - **Versions:** where a doc has v1 and v2 (or higher), the highest is current (`current_version_rule`). If a current doc cites a section of a superseded file, note it under Questions so the founder can update the citation to the v2 section.
5. If `config.json` → `content_seed_dir` exists in the repo: find seed files whose source header names a changed Drive file. Propose updated seed files as a **new content version**: bump the version, set the review date, keep citations, and add release notes. Any rule whose source text you can't find or that looks weaker in evidence goes in the report as a question, not a change.
   If the seed folder doesn't exist yet, skip this step and say so.
6. Write `content-sync/reports/<YYYY-MM-DD>.md` with: date, counts, then sections Core files changed, New files, Removed files, Renamed or moved, Reference material changed (titles only), Questions for the founder, Flags (e.g. files left out for privacy). Plain language, short.
7. Update `drive-manifest.json` to today's listing (`snapshot_taken` = now, UTC).
8. If anything changed: commit, push to the development branch your session instructions name, and open a pull request to `main` titled `Weekly Drive content check: <Mon D, YYYY>` with the report's summary as the body. If nothing changed, don't open a pull request; finish with "No changes in the Drive folder since <date>."
9. End with a two- or three-line summary: how many core files changed, the pull request link, and any question for the founder.
