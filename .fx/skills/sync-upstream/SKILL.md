---
name: sync-upstream
description: Sync maolonglong/fx with upstream vercel-labs/fx by fast-forwarding main and rebasing custom cleanly. Use when asked to sync upstream, update from vercel-labs/fx, or rebase the soft fork.
---

# Sync Upstream (`vercel-labs/fx` -> `custom`)

Rebase `custom` onto the latest upstream `main` while preserving a thin, linear, topic-scoped patch stack.

## Steps

1. **Verify clean state and record pre-sync refs** (before touching `origin/main`):
   ```sh
   git status --short
   OLD_MAIN="$(git rev-parse origin/main)"
   OLD_CUSTOM="$(git rev-parse custom)"
   git log --oneline "${OLD_MAIN}..${OLD_CUSTOM}"
   ```
   Confirm `git status --short` is empty and record each topic commit so none is silently dropped or squashed during conflict resolution.

2. **Fast-forward `main` from upstream and fetch**:
   ```sh
   gh repo sync maolonglong/fx -b main
   git fetch origin
   ```

3. **Rebase `custom` onto `origin/main`** (always rebase; keep linear history without merge commits):
   ```sh
   git checkout custom
   git rebase origin/main
   ```
   When resolving conflicts:
   - Adopt upstream refactors and structural changes first, then replay this fork's thin boundary edit on top.
   - Keep `src/version.zig`, `RULES.md`, and upstream directories (`src/tools/web/`, `src/core/auth/`, `src/core/runner/vercel/`) untouched except for documented fork boundary edits in `FORK.md`.
   - Update affected tests in the same commit that owns the behavior.

4. **Audit the rebase with `git range-diff`**:
   ```sh
   git range-diff "${OLD_MAIN}..${OLD_CUSTOM}" "origin/main..HEAD"
   ```
   Confirm every intentional fork commit survived intact with no unintended drift.

5. **Run the verification gate** (must go green before pushing):
   ```sh
   zig fmt --check src/ build.zig
   python3 -m unittest scripts/tests/test_version_file.py
   python3 -m scripts.unit_test_shards check 3
   python3 -m scripts.check_cli_shape
   zig build test-fx \
     -Dtest-filter='fork invariant' \
     -Dtest-filter='core.upgrade.update_target' \
     -Dtest-filter='builtins.tools' \
     -Dtest-filter='core.config.tool_placement' \
     -Dtest-filter='core.auth.provider_picker_catalog' \
     --summary all
   zig build
   ```
   If upstream added a new file with named tests, refresh `src/unit_test_files.zig` with `python3 -m scripts.unit_test_shards imports > src/unit_test_files.zig` if needed.

6. **Audit upstream drift**:
   Check `git diff --stat "${OLD_MAIN}..origin/main" -- src/builtins/tools.zig src/builtins/system_prompt.md src/core/upgrade/ src/core/hosts/runtime_profile.zig src/core/auth/` for any newly added Vercel-bound tools, upgrade URLs, prompt links, or OAuth pickers that violate `FORK.md`.

7. **Push only after user approval** (rebasing rewrites `custom` history):
   ```sh
   git push --force-with-lease origin custom
   ```

## Completion criteria

Sync is complete only when every item below holds:
- `git merge-base --is-ancestor origin/main HEAD` exits 0 and `git log --merges origin/main..HEAD` is empty.
- `git range-diff "${OLD_MAIN}..${OLD_CUSTOM}" "origin/main..HEAD"` accounts for every fork commit.
- `zig fmt --check src/ build.zig` and `python3 -m unittest scripts/tests/test_version_file.py` exit 0.
- All `fork invariant`, `update_target`, `builtins.tools`, `tool_placement`, and `provider_picker_catalog` unit tests pass.
- `zig build` succeeds and `./zig-out/bin/fx --version` runs cleanly.
- Upstream drift across `tools.zig`, `system_prompt.md`, `upgrade/`, `runtime_profile.zig`, and `auth/` has been inspected and accounted for.
