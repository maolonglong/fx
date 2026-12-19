const REPO = "maolonglong/fx";
const ORIGIN = "https://fx.chensl.me";
const ASSET_RE = /^fx-(macos|linux)-(aarch64|x86_64)\.tar\.gz(\.sha256)?$/;
const VERSION_RE = /^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[1-9][0-9]*)?$/;

const INSTALL_SH = [
  "#!/usr/bin/env sh",
  "set -eu",
  "",
  "BASE_URL=\"${FX_RELEASE_BASE_URL:-https://fx.chensl.me}\"",
  "BASE_URL=\"${BASE_URL%/}\"",
  "",
  "one_slash_per_run() {",
  "  _text=\"$1\"",
  "  while :; do",
  "    case \"$_text\" in",
  "      *//*) _text=\"${_text%%//*}/${_text#*//}\" ;;",
  "      *) break ;;",
  "    esac",
  "  done",
  "  printf '%s' \"$_text\"",
  "}",
  "",
  "clean_dir() {",
  "  _dir=\"$(one_slash_per_run \"$1\")\"",
  "  [ \"${#_dir}\" -gt 1 ] && _dir=\"${_dir%/}\"",
  "  printf '%s' \"$_dir\"",
  "}",
  "",
  "join_path() {",
  "  if [ \"$1\" = \"/\" ]; then",
  "    printf '/%s' \"$2\"",
  "  else",
  "    printf '%s/%s' \"$1\" \"$2\"",
  "  fi",
  "}",
  "",
  "is_interactive() { [ -t 1 ] && [ -t 2 ]; }",
  "",
  "SHIMMER_PID=\"\"",
  "shimmer_start() {",
  "  _label=\"$1\"",
  "  _len=\"${#_label}\"",
  "  _base=243",
  "  _peak=255",
  "  _radius=8",
  "  _pad=8",
  "  _gap=6",
  "  _pos=$(( -_pad ))",
  "  _max_pos=$(( _len + _pad + _gap ))",
  "",
  "  (",
  "    while :; do",
  "      _out='\\r\\033[K'",
  "      _rest=\"$_label\"",
  "      _i=0",
  "      while [ -n \"$_rest\" ]; do",
  "        _tail=\"${_rest#?}\"",
  "        _ch=\"${_rest%\"$_tail\"}\"",
  "        _rest=\"$_tail\"",
  "        if [ \"$_pos\" -gt \"$_i\" ]; then",
  "          _d=$(( _pos - _i ))",
  "        else",
  "          _d=$(( _i - _pos ))",
  "        fi",
  "        _shade=$_base",
  "        if [ \"$_d\" -lt \"$_radius\" ]; then",
  "          _t=$(( _radius - _d ))",
  "          _shade=$(( _base + ((_peak - _base) * _t * _t) / (_radius * _radius) ))",
  "          [ \"$_shade\" -gt \"$_peak\" ] && _shade=$_peak",
  "        fi",
  "        _out=\"${_out}\\033[38;5;${_shade}m${_ch}\"",
  "        _i=$(( _i + 1 ))",
  "      done",
  "      printf \"${_out}\\033[0m\" >&2",
  "      _pos=$(( _pos + 1 ))",
  "      [ \"$_pos\" -gt \"$_max_pos\" ] && _pos=$(( -_pad ))",
  "      sleep 0.05 2>/dev/null || sleep 1",
  "    done",
  "  ) &",
  "  SHIMMER_PID=$!",
  "}",
  "",
  "shimmer_stop() {",
  "  if [ -n \"$SHIMMER_PID\" ]; then",
  "    kill \"$SHIMMER_PID\" 2>/dev/null || true",
  "    wait \"$SHIMMER_PID\" 2>/dev/null || true",
  "    SHIMMER_PID=\"\"",
  "    printf '\\r\\033[K' >&2",
  "  fi",
  "}",
  "",
  "err() {",
  "  shimmer_stop",
  "  if [ -t 2 ] && [ -z \"${NO_COLOR:-}\" ] && [ \"${TERM:-}\" != \"dumb\" ]; then",
  "    printf '\\033[1;31merror: %s\\033[0m\\n' \"$*\" >&2",
  "  else",
  "    printf 'error: %s\\n' \"$*\" >&2",
  "  fi",
  "  exit 1",
  "}",
  "",
  "on_path() {",
  "  _rest=\"${PATH:-}:\"",
  "  while [ -n \"$_rest\" ]; do",
  "    _entry=\"${_rest%%:*}\"",
  "    _rest=\"${_rest#*:}\"",
  "    [ -n \"$_entry\" ] && [ \"$(clean_dir \"$_entry\")\" = \"$1\" ] && return 0",
  "  done",
  "  return 1",
  "}",
  "",
  "HOME_DIR=\"$(clean_dir \"${HOME:-}\")\"",
  "BIN_DIR=\"${FX_INSTALL_DIR:-}\"",
  "if [ -z \"$BIN_DIR\" ]; then",
  "  [ -n \"$HOME_DIR\" ] || err \"HOME is not set; set HOME, or set FX_INSTALL_DIR\"",
  "  BIN_DIR=\"$(join_path \"$HOME_DIR\" \".local/bin\")\"",
  "fi",
  "",
  "command -v curl >/dev/null 2>&1 || err \"curl is required\"",
  "",
  "os=\"$(uname -s)\"",
  "arch=\"$(uname -m)\"",
  "",
  "case \"$os\" in",
  "  Darwin*) os_part=\"macos\" ;;",
  "  Linux*) os_part=\"linux\" ;;",
  "  *) err \"unsupported OS: $os\" ;;",
  "esac",
  "",
  "case \"$arch\" in",
  "  arm64|aarch64) arch_part=\"aarch64\" ;;",
  "  x86_64|amd64) arch_part=\"x86_64\" ;;",
  "  *) err \"unsupported architecture: $arch\" ;;",
  "esac",
  "",
  "platform=\"${os_part}-${arch_part}\"",
  "",
  "tmp_dir=\"\"",
  "tmp_bin=\"\"",
  "cleanup() {",
  "  shimmer_stop",
  "  if [ -n \"$tmp_dir\" ]; then",
  "    rm -rf -- \"$tmp_dir\"",
  "  fi",
  "  if [ -n \"$tmp_bin\" ]; then",
  "    rm -f -- \"$tmp_bin\"",
  "  fi",
  "}",
  "trap cleanup EXIT",
  "trap 'cleanup; trap - EXIT; exit 130' INT",
  "trap 'cleanup; trap - EXIT; exit 143' TERM",
  "",
  "version=\"$(curl -fsSL \"${BASE_URL}/latest.txt\" | tr -d '[:space:]')\"",
  "if [ -z \"$version\" ]; then",
  "  err \"failed to resolve latest version from ${BASE_URL}/latest.txt\"",
  "fi",
  "",
  "if is_interactive && [ -z \"${NO_COLOR:-}\" ] && [ \"${TERM:-}\" != \"dumb\" ]; then",
  "  shimmer_start \"installing...\"",
  "fi",
  "",
  "archive=\"fx-${platform}.tar.gz\"",
  "tmp_dir=\"$(mktemp -d)\"",
  "",
  "curl -fsSL -o \"${tmp_dir}/${archive}\" \"${BASE_URL}/${version}/${archive}\"",
  "curl -fsSL -o \"${tmp_dir}/${archive}.sha256\" \"${BASE_URL}/${version}/${archive}.sha256\"",
  "",
  "expected=\"$(awk '{print $1}' \"${tmp_dir}/${archive}.sha256\")\"",
  "if command -v sha256sum >/dev/null 2>&1; then",
  "  actual=\"$(sha256sum \"${tmp_dir}/${archive}\" | awk '{print $1}')\"",
  "elif command -v shasum >/dev/null 2>&1; then",
  "  actual=\"$(shasum -a 256 \"${tmp_dir}/${archive}\" | awk '{print $1}')\"",
  "else",
  "  err \"neither sha256sum nor shasum found\"",
  "fi",
  "",
  "if [ -z \"$expected\" ] || [ \"$expected\" != \"$actual\" ]; then",
  "  err \"checksum mismatch for ${archive}\"",
  "fi",
  "",
  "tar -xzf \"${tmp_dir}/${archive}\" -C \"$tmp_dir\"",
  "",
  "case \"$BIN_DIR\" in",
  "  /*) ;;",
  "  *) BIN_DIR=\"./$BIN_DIR\" ;;",
  "esac",
  "mkdir -p -- \"$BIN_DIR\"",
  "BIN_DIR=\"$(clean_dir \"$(CDPATH='' cd -- \"$BIN_DIR\" && pwd)\")\"",
  "target=\"$(join_path \"$BIN_DIR\" \"fx\")\"",
  "",
  "tmp_bin=\"$(mktemp \"$(join_path \"$BIN_DIR\" \".fx.tmp.XXXXXX\")\")\"",
  "cp -- \"${tmp_dir}/fx\" \"$tmp_bin\"",
  "chmod 755 -- \"$tmp_bin\"",
  "if [ \"$os_part\" = \"macos\" ] && command -v xattr >/dev/null 2>&1; then",
  "  xattr -d com.apple.quarantine \"$tmp_bin\" 2>/dev/null || true",
  "fi",
  "mv -f -- \"$tmp_bin\" \"$target\"",
  "tmp_bin=\"\"",
  "",
  "shimmer_stop",
  "",
  "display_version=\"${version#v}\"",
  "printf 'installed fx %s (%s)\\n' \"$display_version\" \"$target\" >&2",
  "",
  "selected=\"$(command -v fx 2>/dev/null || true)\"",
  "if [ -n \"$selected\" ] && [ -f \"$selected\" ] && [ -x \"$selected\" ]; then",
  "  if [ \"$selected\" != \"$target\" ] && ! [ \"$selected\" -ef \"$target\" ]; then",
  "    printf \"note: '%s' precedes %s on PATH\\n\" \"$selected\" \"$target\" >&2",
  "  fi",
  "elif ! on_path \"$BIN_DIR\"; then",
  "  printf 'add %s to your PATH to run fx directly\\n' \"$BIN_DIR\" >&2",
  "fi",
  "",
  "if ! is_interactive; then",
  "  printf '%s\\n' \"$target\"",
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
