# FORK.md

Authoritative rules for the `maolonglong/fx` soft fork on branch `custom`. Follow upstream `RULES.md` (engineering invariants R1-R4) and `.fx/skills/zig/` for Zig code; this file governs fork boundaries, compatibility contracts, upstream sync, and releases.

## Soft-fork invariants

Keep the patch stack thin and linear so `git rebase origin/main` stays effortless:

- **Branch roles**: `main` mirrors `vercel-labs/fx` `main` (fast-forward only, zero fork commits). `custom` is the default branch and holds atomic, topic-scoped fork commits on top of `main`. Inspect the live patch stack with `git log origin/main..HEAD --oneline`.
- **Thin patches over deletions**: Disable or swap upstream behavior at `build_options`, `runtime_profile`, `tool_placement.disabled`, and `builtins/tools.zig` (`nameOnlyNamed`) boundaries. Leave upstream source directories (`src/tools/web/`, `src/tools/skills/`, `src/core/auth/`, `src/core/runner/vercel/`) in place so upstream refactors rebase cleanly.
- **No upstream `src/version.zig` churn**: Keep `src/version.zig` matching upstream. Pass `-Dapp-version=X.Y.Z-N` at release time so upstream version bumps rebase without conflict.
- **Keep `yetone/magpie` working**: Preserve `~/.fx/settings.json` (`provider`, `models`, `providers` schema) and `0.x` semver formatting in `fx --version` (`X.Y.Z` or `X.Y.Z-N`).
- **Scope overrides over upstream `AGENTS.md` / `RULES.md`**: Target repository is `maolonglong/fx`; release CDN is `https://fx.chensl.me`; release workflow is `.github/workflows/fork-release.yml`. Keep `RULES.md` untouched for rebase hygiene; upstream `R0.1` (`@fazxes`) and PGSO/Vercel CI gates do not block `custom`.

## Intentional fork divergences

Every divergence below is intentional and pinned by `src/fork_invariants_test.zig` (`zig build test-fx -Dtest-filter='fork invariant'`):

| Area | Fork contract | Why |
| --- | --- | --- |
| Release & notes | `build_options.release_cdn_base` defaults to `https://fx.chensl.me`; `release_repo` defaults to `maolonglong/fx`; stable notes point to GitHub release tags. | Prevent auto-upgrade from overwriting custom binaries with `releases.fx.sh`. |
| Versioning | Forgejo-style `X.Y.Z-N` (`N >= 1`, numeric ordering, `X.Y.Z-1 > X.Y.Z`). | Track upstream version while allowing independent fork patch releases. |
| Slim tool core | `web_search`, `web_fetch`, and `install_skill` are disabled via `nameOnlyNamed` + `tool_placement.disabled`; `runtime_profile.native.web_search = false`; `npx/bunx skills add` shell hijack is off. | Keep the core slim like `pi`; let users plug in MCP servers (e.g. Exa MCP), `curl`, and local skills directly. |
| System prompt | Removed `https://fx.sh/llms.txt` guidance line. | Avoid dangling upstream doc fetches when `web_fetch` is disabled. |

## Workflows (load on demand)

- **Syncing upstream (`vercel-labs/fx` -> `main` -> rebase `custom`)**: load `.fx/skills/sync-upstream/SKILL.md`.
- **Cutting a release or updating `fx.chensl.me` Worker**: load `.fx/skills/fork-release/SKILL.md`.
