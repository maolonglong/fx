# FORK.md

Authoritative rules for the `maolonglong/fx` soft fork on branch `custom`. Follow upstream `RULES.md` (engineering invariants R1-R4) and `.fx/skills/zig/` for Zig code; this file governs fork boundaries, compatibility contracts, upstream sync, and releases.

## Soft-fork invariants

Keep the patch stack thin and linear so `git rebase origin/main` stays effortless:

- **Branch roles**: `main` mirrors `vercel-labs/fx` `main` (fast-forward only, zero fork commits). `custom` is the default branch and holds atomic, topic-scoped fork commits on top of `main`. Inspect the live patch stack with `git log origin/main..HEAD --oneline`.
- **Thin patches over deletions**: Disable or swap upstream behavior at `build_options`, `runtime_profile`, `tool_placement.disabled`, and `builtins/tools.zig` (`disabledTool`) boundaries. Leave upstream source directories (`src/tools/web/`, `src/tools/skills/`, `src/core/auth/`, `src/core/runner/vercel/`) in place so upstream refactors rebase cleanly.
- **No upstream `src/version.zig` churn**: Keep `src/version.zig` matching upstream. Pass `-Dapp-version=X.Y.Z-N` at release time; `src/main.zig` and `src/tools/shell/shell.zig` read `build_options.app_version`.
- **Keep `yetone/magpie` working**: Preserve `~/.fx/settings.json` (`provider`, `models`, `providers` schema) and `0.x` semver formatting in `fx --version` (`X.Y.Z` or `X.Y.Z-N`). Note that `magpie`'s SemVer comparator treats `-N` as a pre-release (`X.Y.Z-N < X.Y.Z`); verify against `magpie`'s feature version gates when upstream bumps.
- **Scope overrides over upstream `AGENTS.md` / `RULES.md`**: Target repository is `maolonglong/fx`; release CDN is `https://fx.chensl.me`; release workflow is `.github/workflows/fork-release.yml` (stable channel only; `dev` channel is paused). Keep `RULES.md` untouched for rebase hygiene; upstream `R0.1` (`@fazxes`) and PGSO/Vercel CI gates do not block `custom`.

## Intentional fork divergences

Every divergence below is intentional and pinned by `src/fork_invariants_test.zig` (`zig build test-fx -Dtest-filter='fork invariant'`):

| Area | Fork contract | Why |
| --- | --- | --- |
| Release & notes | `build_options.release_cdn_base` defaults to `https://fx.chensl.me`; `release_repo` defaults to `maolonglong/fx`; stable notes point to GitHub release tags; `dev` releases are paused. | Prevent auto-upgrade from overwriting custom binaries with `releases.fx.sh` and avoid mutable `dev` channel races. |
| Versioning | Forgejo-style `X.Y.Z-N` (`N >= 1`, numeric ordering, `X.Y.Z-1 > X.Y.Z`) wired end-to-end via `build_options.app_version`. | Track upstream version while allowing independent fork patch releases without touching `src/version.zig`. |
| Slim tool core | `web_search`, `web_fetch`, and `install_skill` are disabled via `disabledTool` (invisible and non-executable, keeping historical presentation and URL redaction) + `tool_placement.disabled`; `runtime_profile.native.web_search = false`; `npx/bunx skills add` shell hijack is off. | Keep the core slim like `pi`; let users plug in MCP servers (e.g. Exa MCP), `curl`, and local skills directly. |
| Auth & OAuth | Hide Google AI Ultra plan login in `/provider` and `/login` when `google_oauth.clientConfigured()` is false (matching `src/acp/server.zig`), keep Gemini API key, and mention custom providers in `~/.fx/settings.json` in missing-auth messages. Keep Vercel/Codex/Grok code intact without redistribution warranty. | Forks must not reuse upstream's Google Desktop OAuth client secret (`CONTRIBUTING.md`), and custom providers (`magpie`) are a primary auth path. |
| User skill symlinks | Direct directory symlinks under `~/.agents/skills` resolve and confine reads to their target directory; workspace links still require `skill_symlink_authorities`. | Support external skill managers and apps that symlink skills into `~/.agents/skills` without relaxing workspace boundaries. |
| Auto compaction | Default and max `auto_compact_percent` are `90` (upstream `80`), measured directly against the full `context_window` without subtracting `max_output_tokens`, counting instructions and tools once in the request (`src/core/compactor/window.zig`, `src/core/config/auto_compact_percent.zig`). | Avoid premature compaction on large-output models (e.g. 272k context with 128k output previously compacted at ~115k tokens instead of ~244.8k). |
| System prompt | Removed `https://fx.sh/llms.txt` guidance line. | Avoid dangling upstream doc fetches when `web_fetch` is disabled. |

## Workflows (load on demand)

- **Syncing upstream (`vercel-labs/fx` -> `main` -> rebase `custom`)**: load `.fx/skills/sync-upstream/SKILL.md`.
- **Cutting a stable release or updating `fx.chensl.me` Worker**: load `.fx/skills/fork-release/SKILL.md`.
