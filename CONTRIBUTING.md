# Contributing

Bug reports and ideas are welcome as [issues](https://github.com/gottschali/go-juggle/issues).
Report a security problem by email to post@juggle.ch instead, not in public.

For anything larger than a small fix, open an issue before you write code, so
we can agree on the approach first.

## Setup

You need Go, Node and pnpm at the versions in `go.mod`, `.node-version` and
`package.json`. The practice log and trick library also need Postgres: `make
dev` starts it in a container, with docker or podman.

```bash
make dev    # the app with hot reload, on http://localhost:5173
```

The seeded logins and the other commands are in [AGENTS.md](AGENTS.md), which
describes the project for people as much as for coding agents.

## Pull requests

- Branch from `main` as `<type>/<issue-number>-<short-slug>`.
- Write commit messages as [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
- Run `make lint`, and `scripts/with-postgres make test` for changes to code.
- Say which issue it resolves (`Closes #93`).
- AI tools are fine for code
- If a human reviews your code, answer yourself.
- You must be able to motivate and explain your change.

To write for the blog, see [its own guide](https://juggle.ch/blog/contributing).

## Releases

A tag `vX.Y.Z` on `main` publishes `siteswap-cli` for Linux, macOS and Windows
as a [GitHub release](https://github.com/gottschali/go-juggle/releases). It is
also the version of the Go library. The web app is deployed from `main` and
needs no tag.

```bash
git tag v0.1.0 origin/main
git push origin v0.1.0
```

The notes list the `feat` and `fix` commits with the scope `cli`, `siteswap`,
`siteswapsvc` or `generator`. To write them yourself, create the release with
its new tag on GitHub instead: the downloads are added to it.

## License of contributions

Go Juggle is under the [PolyForm Noncommercial License](LICENSE.md). By
contributing, you confirm that the work is yours to give, license it under the
same terms, and allow the maintainer to grant others permission for commercial
use of it as part of Go Juggle. You keep your copyright.

If you bring in code, data or pictures by someone else, name the source and its
license in the pull request and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
