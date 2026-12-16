# Groundwork Performance (code name `rehabapp`)

Rehab-to-performance app for athletic trainers. Product rules and build order
live in [CLAUDE.md](CLAUDE.md).

- **Try it on your computer:** [docs/RUNNING.md](docs/RUNNING.md)
- `app/` — the Expo app (iPhone, Android, web)
- `supabase/migrations/` — every database change, in order
- `tests/db/` — access-control and cross-organization leak tests
- `scripts/seed-dev.ts` — fake accounts for local development

Only fake data, ever, until the BAAs are signed (CLAUDE.md §19).
