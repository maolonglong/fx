---
name: fork-release
description: Cut a stable (vX.Y.Z-N) or dev release of maolonglong/fx via .github/workflows/fork-release.yml and verify the fx.chensl.me Cloudflare Worker. Use when asked to release, tag, publish binaries, or update the release CDN Worker.
---

# Fork Release (`maolonglong/fx` + `fx.chensl.me`)

Release signed-checksum 4-platform archives (`linux-x86_64`, `linux-aarch64`, `macos-x86_64`, `macos-aarch64`) to GitHub Releases and verify end-to-end delivery through the `fx-releases` Cloudflare Worker at `https://fx.chensl.me`.

## Versioning convention

Follow Forgejo soft-fork numbering: **`X.Y.Z-N`** where `X.Y.Z` matches `src/version.zig` (upstream base) and `N` starts at `1` for each upstream version (`v0.0.21-1`, `v0.0.21-2`, then `v0.0.22-1` after upstream bumps to `0.0.22`). Never edit `src/version.zig`; pass `-Dapp-version` in the workflow.

## Release steps

1. **Choose the next version** from `src/version.zig` and existing tags:
   ```sh
   cat src/version.zig
   gh release list --repo maolonglong/fx --limit 10
   ```

2. **Verify `custom` locally before tagging**:
   ```sh
   zig fmt --check src/ build.zig
   zig build test-fx -Dtest-filter='fork invariant' -Dtest-filter='core.upgrade' --summary all
   zig build -Doptimize=ReleaseSafe -Dapp-version="0.0.21-1"
   ./zig-out/bin/fx --version
   ```

3. **Trigger `.github/workflows/fork-release.yml`** (requires user confirmation for tags/releases):
   - **Stable**: push tag `vX.Y.Z-N` on `custom`, or dispatch `gh workflow run fork-release.yml --ref custom -f channel=stable -f version=X.Y.Z-N`.
   - **Dev**: dispatch `gh workflow run fork-release.yml --ref custom -f channel=dev`.

4. **Verify live Worker endpoints end-to-end** after the GitHub Release publishes:
   ```sh
   curl -fsSL https://fx.chensl.me/latest.txt
   curl -fsSL https://fx.chensl.me/<version>/fx-linux-x86_64.tar.gz.sha256
   curl -fsSL https://fx.chensl.me/<version>/fx-macos-aarch64.tar.gz.sha256
   ```
   Confirm the returned version matches `X.Y.Z-N` and each `.tar.gz` downloads with HTTP 200 and matches its `.sha256`.

## Cloudflare Worker notes

- **Account**: `chensl` (`e8d521654074d309f996423d4a763daf`), **Zone**: `chensl.me`, **Worker**: `fx-releases`, **Custom Domain**: `fx.chensl.me`.
- Zero-storage design: streams directly from `https://github.com/maolonglong/fx/releases/download/...` with edge caching (`latest.txt`: 180s, `dev.json`: 60s, versioned archives: 86400s) and serves `/install.sh`.
- Allows only `VERSION_RE = /^v?[0-9]+\.[0-9]+\.[0-9]+(-[1-9][0-9]*)?$/` and `ASSET_RE = /^fx-(macos|linux)-(aarch64|x86_64)\.tar\.gz(\.sha256)?$/`.

## Completion criteria

- GitHub Release contains all 4 platform `.tar.gz` archives and matching `.sha256` files (plus `dev.json` for dev channel).
- `https://fx.chensl.me/latest.txt` (or `/dev.json`) returns the newly published version/commit.
- Downloading at least one platform archive + `.sha256` from `https://fx.chensl.me/...` passes `sha256sum -c`.
