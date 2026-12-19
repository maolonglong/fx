---
name: sync-upstream
description: Sync maolonglong/fx with upstream vercel-labs/fx by fast-forwarding main and rebasing custom cleanly. Use when asked to sync upstream, update from vercel-labs/fx, or rebase the soft fork.
---

# Sync Upstream (`vercel-labs/fx` -> `custom`)

Rebase `custom` onto the latest upstream `main` while preserving a thin, linear, topic-scoped patch stack.

## Steps

1. **Verify clean state and sync `main`**:
   ```sh
   git status --short
   gh repo sync maolonglong/fx -b main
   git fetch origin
   ```
   Confirm `git status --short` is empty before rebasing.

2. **Record the pre-sync patch stack**:
   ```sh
   git log --oneline origin/main..HEAD
   ```
   Note each topic commit so none is silently dropped or squashed during conflict resolution.

3. **Rebase `custom` onto `origin/main`** (always rebase; keep linear history without merge commits):
   ```sh
   git checkout custom
   git rebase origin/main
   ```
   When resolving conflicts:
   - Adopt upstream refactors and structural changes first, then replay this fork's thin boundary edit on top.
   - Keep `src/version.zig`, `RULES.md`, and upstream directories (`src/tools/web/`, `src/core/auth/`, `src/core/runner/vercel/`) untouched.
   - Update affected tests in the same commit that owns the behavior.

4. **Run the verification gate** (must go green before pushing):
   ```sh
   zig fmt --check src/ build.zig
   python3 .fx/skills/zig/scripts/check_deprecated.py src/fork_invariants_test.zig build.zig
   python3 -m scripts.unit_test_shards check 3
   zig build test-fx \
     -Dtest-filter='fork invariant' \
     -Dtest-filter='core.upgrade.update_target' \
     -Dtest-filter='builtins.tools' \
     -Dtest-filter='core.config.tool_placement' \
     --summary all
   zig build
   ```
   If upstream added a new file with named tests, refresh `src/unit_test_files.zig` with `python3 -m scripts.unit_test_shards imports > src/unit_test_files.zig` if needed.

5. **Audit upstream drift**:
   Check `git diff --stat <old-main>..origin/main -- src/builtins/tools.zig src/builtins/system_prompt.md src/core/upgrade/ src/core/hosts/runtime_profile.zig` for any newly added Vercel-bound tools, upgrade URLs, or prompt links that violate `FORK.md`.

6. **Push only after user approval** (rebasing rewrites `custom` history):
   ```sh
   git push --force-with-lease origin custom
   ```

## Completion criteria

Sync is complete only when every item below holds:
- `git merge-base --is-ancestor origin/main HEAD` exits 0 and `git log --merges origin/main..HEAD` is empty.
- `git log --oneline origin/main..HEAD` shows only clean, topic-scoped fork commits.
- `zig fmt --check src/ build.zig` exits 0.
- All `fork invariant`, `update_target`, `builtins.tools`, and `tool_placement` unit tests pass.
- `zig build` succeeds and `./zig-out/bin/fx --version` runs cleanly.
- Upstream drift across `tools.zig`, `system_prompt.md`, `upgrade/`, and `runtime_profile.zig` has been inspected and accounted for.
