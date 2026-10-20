# Contributing

Thanks for your interest in this project. Bug reports, feature requests, and discussion via GitHub Issues are welcome.

## License and contributions

This repository is source-available: the code is public for reading, discussion, and reference, but no license is granted to use, copy, modify, or redistribute it. All rights are reserved by the project owner.

By submitting a pull request or other contribution, you agree that:

- Your contribution is provided to the project owner under the same all-rights-reserved terms as the rest of the codebase, and
- You grant the project owner a perpetual, irrevocable, worldwide license to use, modify, and relicense your contribution as part of the project, at the owner's sole discretion.

If you're not comfortable with these terms, please open an issue to discuss instead of submitting code changes.

## Development setup

Optional, but recommended if you touch `internal/db/` or the API surface
under `internal/web/`: `make hooks-install` installs a pre-push hook that
checks two things stay in sync with their source instead of drifting
silently: `internal/db/gen` (`make sqlc-check`, run after editing a
migration or query) and `apps/web/src/api/schema.ts` (`make ts-types-check`,
run after changing a huma route's request/response shape). Both are also
checked in CI, so this just catches it sooner. Since it's a git hook, it
has to be installed once per clone — git doesn't version `.git/hooks`. The
same target points `blame.ignoreRevsFile` at `.git-blame-ignore-revs`, so
`git blame` skips the commits that only reformatted code (GitHub's blame
reads that file by itself).
