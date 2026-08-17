# Contributing

Thanks for your interest in this project. Bug reports, feature requests, and discussion via GitHub Issues are welcome.

## License and contributions

This repository is source-available: the code is public for reading, discussion, and reference, but no license is granted to use, copy, modify, or redistribute it. All rights are reserved by the project owner.

By submitting a pull request or other contribution, you agree that:

- Your contribution is provided to the project owner under the same all-rights-reserved terms as the rest of the codebase, and
- You grant the project owner a perpetual, irrevocable, worldwide license to use, modify, and relicense your contribution as part of the project, at the owner's sole discretion.

If you're not comfortable with these terms, please open an issue to discuss instead of submitting code changes.

## Development setup

Optional, but recommended if you touch `internal/db/`: `make hooks-install`
installs a pre-push hook that runs `make sqlc-check`, so a stale
`internal/db/gen` (forgot to run `make sqlc` after editing a migration or
query) is caught locally instead of in CI. Since it's a git hook, it has to
be installed once per clone — git doesn't version `.git/hooks`.
