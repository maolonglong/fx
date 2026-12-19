---
name: fork-release
description: Cut an immutable stable (vX.Y.Z-N) release of maolonglong/fx via .github/workflows/fork-release.yml and verify the fx.chensl.me Cloudflare Worker. Use when asked to release, tag, publish binaries, or update the release CDN Worker.
---

# Fork Release (`maolonglong/fx` + `fx.chensl.me`)

Release 4-platform archives (`linux-x86_64`, `linux-aarch64`, `macos-x86_64`, `macos-aarch64`) with SHA-256 checksums (plus ad-hoc `codesign -s -` on macOS binaries; not Apple Developer ID notarized) to GitHub Releases and verify end-to-end delivery through the `fx-releases` Cloudflare Worker at `https://fx.chensl.me`.

Only the `stable` channel is published; the `dev` channel is paused.

## Versioning convention

Follow Forgejo soft-fork numbering: **`X.Y.Z-N`** where `X.Y.Z` matches `src/version.zig` (upstream base) and `N` starts at `1` for each upstream version (`v0.0.21-1`, `v0.0.21-2`, then `v0.0.22-1` after upstream bumps to `0.0.22`). Never edit `src/version.zig`; pass `-Dapp-version` in the workflow.

## Release steps

1. **Choose the next version** from `src/version.zig` and existing releases:
   ```sh
   BASE="$(sed -n 's/^pub const version = "\([^"]*\)";$/\1/p' src/version.zig)"
   echo "Upstream base: ${BASE}"
   gh release list --repo maolonglong/fx --limit 10
   ```
   Set `VERSION="${BASE}-1"` (or increment `-N` for subsequent releases on the same upstream base).

2. **Verify `custom` locally before tagging**:
   ```sh
   VERSION="${BASE}-1"
   zig fmt --check src/ build.zig
   python3 -m unittest scripts/tests/test_version_file.py
   zig build test-fx \
     -Dtest-filter='fork invariant' \
     -Dtest-filter='core.upgrade.update_target' \
     -Dtest-filter='built-in model-facing tool contract stays byte exact' \
     --summary all
   zig build -Doptimize=ReleaseSafe -Dapp-version="${VERSION}"
   test "$(./zig-out/bin/fx --version | tr -d '[:space:]')" = "${VERSION}"
   ```

3. **Trigger `.github/workflows/fork-release.yml`** (requires user confirmation for tags/releases):
   - Push tag `v${VERSION}` from `custom`, or dispatch:
     ```sh
     gh workflow run fork-release.yml --repo maolonglong/fx --ref custom -f version="${VERSION}"
     ```
   - Never overwrite an existing stable release tag; always bump `-N`.

4. **Verify live Worker endpoints end-to-end** after the GitHub Release publishes:
   ```sh
   VERSION="$(curl -fsSL https://fx.chensl.me/latest.txt | tr -d '[:space:]')"
   echo "Live latest.txt: ${VERSION}"
   tmp="$(mktemp -d)"
   trap 'rm -rf "$tmp"' EXIT
   for platform in linux-x86_64 linux-aarch64 macos-x86_64 macos-aarch64; do
     archive="fx-${platform}.tar.gz"
     curl -fsSL -o "${tmp}/${archive}" "https://fx.chensl.me/${VERSION}/${archive}"
     curl -fsSL -o "${tmp}/${archive}.sha256" "https://fx.chensl.me/${VERSION}/${archive}.sha256"
     (cd "$tmp" && sha256sum -c "${archive}.sha256")
   done
   ```
   Extract the host platform binary from the downloaded archive, confirm `./fx --version` prints `${VERSION}`, and verify `fx upgrade --channel stable --json` reports `up_to_date` without downloading an archive.

## Cloudflare Worker (`fx-releases`)

- **Source of truth**: `.fx/skills/fork-release/assets/worker.mjs` (keep in sync with the deployed `fx-releases` Worker on zone `chensl.me`, custom domain `https://fx.chensl.me`). Resolve the Cloudflare account ID dynamically via `whoami` / account lookup when deploying; never hardcode account IDs in this repository.
- **Design invariants**:
  - Zero-storage proxy over immutable GitHub Releases (`maolonglong/fx`) plus `/install.sh` (atomic same-directory overwrite into `~/.local/bin/fx`).
  - `/latest.txt` resolves `HEAD https://github.com/maolonglong/fx/releases/latest` (`redirect: "manual"`, `cf: { cacheTtl: 0 }`) instead of `api.github.com` to avoid the 60 req/hr unauthenticated REST API rate limit on shared Cloudflare egress IPs, caching only the final 200 text in `caches.default` (180s TTL).
  - `/<version>/<asset>` resolves the GitHub 302 redirect with `cf: { cacheTtl: 0 }` so short-lived (~1h) signed storage SAS URLs and pre-release 404s are never cached by Cloudflare's `.gz` subrequest cache; only final 200 payloads are cached in `caches.default` (86400s TTL).
  - Strict allowlist regexes: `VERSION_RE = /^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[1-9][0-9]*)?$/` and `ASSET_RE = /^fx-(macos|linux)-(aarch64|x86_64)\.tar\.gz(\.sha256)?$/`.
- **Deploying Worker changes**: upload `.fx/skills/fork-release/assets/worker.mjs` as ES module `index.mjs` (`compatibility_date: "2026-01-01"`) to `PUT /accounts/<account_id>/workers/scripts/fx-releases`, then verify `/`, `/install.sh` (`sh -n`), `/latest.txt`, and both an older and the latest release archive download with HTTP 200.

## Completion criteria

- GitHub Release contains all 4 platform `.tar.gz` archives and matching `.sha256` files.
- `https://fx.chensl.me/latest.txt` returns `${VERSION}`.
- All 4 platform archives + `.sha256` downloaded from `https://fx.chensl.me/${VERSION}/...` pass `sha256sum -c`.
- Extracted host binary reports `${VERSION}` from `--version` and `up_to_date` on `fx upgrade --channel stable --json`.
