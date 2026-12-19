const REPO = "maolonglong/fx";
const ORIGIN = "https://fx.chensl.me";
const ASSET_RE = /^fx-(macos|linux)-(aarch64|x86_64)\.tar\.gz(\.sha256)?$/;
const VERSION_RE = /^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[1-9][0-9]*)?$/;

const INSTALL_SH = [
  "#!/usr/bin/env sh",
  "set -eu",
  "",
  "BASE_URL=\"${FX_RELEASE_BASE_URL:-https://fx.chensl.me}\"",
  "INSTALL_DIR=\"${FX_INSTALL_DIR:-$HOME/.local/bin}\"",
  "",
  "os=\"$(uname -s)\"",
  "arch=\"$(uname -m)\"",
  "",
  "case \"$os\" in",
  "  Darwin) os_part=\"macos\" ;;",
  "  Linux) os_part=\"linux\" ;;",
  "  *) echo \"Unsupported OS: $os\" >&2; exit 1 ;;",
  "esac",
  "",
  "case \"$arch\" in",
  "  arm64|aarch64) arch_part=\"aarch64\" ;;",
  "  x86_64|amd64) arch_part=\"x86_64\" ;;",
  "  *) echo \"Unsupported architecture: $arch\" >&2; exit 1 ;;",
  "esac",
  "",
  "platform=\"${os_part}-${arch_part}\"",
  "version=\"$(curl -fsSL \"${BASE_URL}/latest.txt\" | tr -d '[:space:]')\"",
  "if [ -z \"$version\" ]; then",
  "  echo \"Failed to resolve latest version from ${BASE_URL}/latest.txt\" >&2",
  "  exit 1",
  "fi",
  "",
  "archive=\"fx-${platform}.tar.gz\"",
  "tmp_dir=\"$(mktemp -d)\"",
  "tmp_bin=\"\"",
  "cleanup() {",
  "  rm -rf \"$tmp_dir\"",
  "  if [ -n \"$tmp_bin\" ]; then rm -f \"$tmp_bin\"; fi",
  "}",
  "trap cleanup EXIT",
  "",
  "echo \"Downloading fx ${version} (${platform})...\"",
  "curl -fsSL -o \"${tmp_dir}/${archive}\" \"${BASE_URL}/${version}/${archive}\"",
  "curl -fsSL -o \"${tmp_dir}/${archive}.sha256\" \"${BASE_URL}/${version}/${archive}.sha256\"",
  "",
  "expected=\"$(awk '{print $1}' \"${tmp_dir}/${archive}.sha256\")\"",
  "if command -v sha256sum >/dev/null 2>&1; then",
  "  actual=\"$(sha256sum \"${tmp_dir}/${archive}\" | awk '{print $1}')\"",
  "elif command -v shasum >/dev/null 2>&1; then",
  "  actual=\"$(shasum -a 256 \"${tmp_dir}/${archive}\" | awk '{print $1}')\"",
  "else",
  "  echo \"Neither sha256sum nor shasum found\" >&2",
  "  exit 1",
  "fi",
  "",
  "if [ \"$expected\" != \"$actual\" ]; then",
  "  echo \"Checksum mismatch for ${archive}\" >&2",
  "  exit 1",
  "fi",
  "",
  "tar -xzf \"${tmp_dir}/${archive}\" -C \"$tmp_dir\"",
  "mkdir -p \"$INSTALL_DIR\"",
  "tmp_bin=\"$(mktemp \"${INSTALL_DIR}/.fx.tmp.XXXXXX\")\"",
  "cp \"${tmp_dir}/fx\" \"$tmp_bin\"",
  "chmod 755 \"$tmp_bin\"",
  "if [ \"$os_part\" = \"macos\" ] && command -v xattr >/dev/null 2>&1; then",
  "  xattr -d com.apple.quarantine \"$tmp_bin\" 2>/dev/null || true",
  "fi",
  "mv -f \"$tmp_bin\" \"${INSTALL_DIR}/fx\"",
  "tmp_bin=\"\"",
  "",
  "echo \"Installed fx ${version} to ${INSTALL_DIR}/fx\"",
  "case \":$PATH:\" in",
  "  *\":$INSTALL_DIR:\"*) ;;",
  "  *) echo \"Add $INSTALL_DIR to your PATH to run fx directly.\" ;;",
  "esac",
  "resolved=\"$(command -v fx 2>/dev/null || true)\"",
  "if [ -n \"$resolved\" ] && [ \"$resolved\" != \"${INSTALL_DIR}/fx\" ]; then",
  "  echo \"Note: '$resolved' precedes ${INSTALL_DIR}/fx in your PATH.\"",
  "fi",
  "",
].join("\n");

function textResponse(body, status = 200, cacheControl = "no-store") {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": cacheControl,
      "x-content-type-options": "nosniff",
    },
  });
}

async function handleLatest(request, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(ORIGIN + "/latest.txt", { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const latestUrl = "https://github.com/" + REPO + "/releases/latest";
  const res = await fetch(latestUrl, {
    method: "HEAD",
    redirect: "manual",
    headers: { "user-agent": "fx-releases-worker", "cache-control": "no-cache" },
    cf: { cacheTtl: 0 },
  });
  if (res.status === 404 || res.status === 200) {
    return textResponse("No stable release published yet.\n", 404, "no-store");
  }
  if (res.status < 300 || res.status >= 400) {
    return textResponse("Upstream GitHub error: " + res.status + "\n", 502);
  }
  const location = res.headers.get("location") || "";
  const marker = "/releases/tag/";
  const idx = location.indexOf(marker);
  if (idx === -1) {
    return textResponse("No stable release published yet.\n", 404, "no-store");
  }
  const rawTag = decodeURIComponent(location.slice(idx + marker.length).split(/[?#]/)[0]).trim();
  const version = rawTag.startsWith("v") ? rawTag.slice(1) : rawTag;
  if (!VERSION_RE.test(version)) {
    return textResponse("Invalid release tag format.\n", 502);
  }
  const response = textResponse(version + "\n", 200, "public, max-age=180");
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function proxyReleaseAsset(tag, filename, cacheSeconds, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(ORIGIN + "/asset/" + encodeURIComponent(tag) + "/" + encodeURIComponent(filename), { method: "GET" });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const upstreamUrl = "https://github.com/" + REPO + "/releases/download/" + encodeURIComponent(tag) + "/" + encodeURIComponent(filename);
  const hop = await fetch(upstreamUrl, {
    redirect: "manual",
    headers: { "user-agent": "fx-releases-worker", "cache-control": "no-cache" },
    cf: { cacheTtl: 0 },
  });
  if (hop.status === 404) {
    return textResponse("Release asset not found.\n", 404, "no-store");
  }
  const targetUrl = (hop.status >= 300 && hop.status < 400) ? hop.headers.get("location") : null;
  const res = targetUrl
    ? await fetch(targetUrl, { redirect: "follow", headers: { "user-agent": "fx-releases-worker" }, cf: { cacheTtl: 0 } })
    : hop;
  if (res.status === 404) {
    return textResponse("Release asset not found.\n", 404, "no-store");
  }
  if (!res.ok) {
    return textResponse("Upstream release fetch error: hop=" + hop.status + " res=" + res.status + "\n", 502);
  }
  const headers = new Headers();
  const contentType = filename.endsWith(".sha256")
    ? "text/plain; charset=utf-8"
    : "application/gzip";
  headers.set("content-type", contentType);
  headers.set("cache-control", "public, max-age=" + cacheSeconds);
  headers.set("x-content-type-options", "nosniff");
  const len = res.headers.get("content-length");
  if (len) headers.set("content-length", len);
  const etag = res.headers.get("etag");
  if (etag) headers.set("etag", etag);
  const response = new Response(res.body, { status: 200, headers });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return textResponse("Method Not Allowed\n", 405);
    }
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === "/" || pathname === "") {
      return textResponse(
        "fx custom releases (" + REPO + ")\nInstall: curl -fsSL " + ORIGIN + "/install.sh | sh\n",
        200,
        "public, max-age=300",
      );
    }
    if (pathname === "/install.sh") {
      return new Response(INSTALL_SH, {
        status: 200,
        headers: {
          "content-type": "text/x-shellscript; charset=utf-8",
          "cache-control": "public, max-age=300",
        },
      });
    }
    if (pathname === "/latest.txt") {
      return handleLatest(request, ctx);
    }

    const parts = pathname.replace(/^\/+/, "").split("/");
    if (parts.length === 2 && VERSION_RE.test(parts[0]) && ASSET_RE.test(parts[1])) {
      const tag = parts[0].startsWith("v") ? parts[0] : "v" + parts[0];
      return proxyReleaseAsset(tag, parts[1], 86400, ctx);
    }

    return textResponse("Not Found\n", 404, "no-store");
  },
};
