//! Regression invariants for the `maolonglong/fx` soft fork.
//! Run with: `zig build test-fx -Dtest-filter='fork invariant' --summary all`

const std = @import("std");
const auto_compact_percent = @import("core/config/auto_compact_percent.zig");
const build_options = @import("build_options");
const builtin_tools = @import("builtins/tools.zig");
const compactor_window = @import("core/compactor/window.zig");
const credentials = @import("core/auth/credentials.zig");
const provider_picker_catalog = @import("core/auth/provider_picker_catalog.zig");
const runtime_profile = @import("core/hosts/runtime_profile.zig");
const tool_dispatch = @import("core/tooling/tool_dispatch.zig");
const tool_placement = @import("core/config/tool_placement.zig");
const toolbox = @import("core/tooling/toolbox.zig");
const update_notes = @import("core/upgrade/update_notes.zig");
const update_target = @import("core/upgrade/update_target.zig");
const upgrade_helpers = @import("core/upgrade/upgrade_helpers.zig");

test "fork invariant: release CDN and update notes point to custom fork" {
    try std.testing.expectEqualStrings("https://fx.chensl.me", upgrade_helpers.cdn_base);
    try std.testing.expectEqualStrings("maolonglong/fx", update_notes.release_repo);

    var out: std.Io.Writer.Allocating = .init(std.testing.allocator);
    defer out.deinit();
    const stable = update_notes.destination(.stable, "0.0.21-1", "", "") orelse
        return error.TestExpectedDestination;
    try stable.writeUrl(&out.writer);
    try std.testing.expectEqualStrings(
        "https://github.com/maolonglong/fx/releases/tag/v0.0.21-1",
        out.writer.buffered(),
    );
}

test "fork invariant: X.Y.Z-N fork version suffixes parse and order" {
    try std.testing.expect(update_target.isValidVersion("0.0.21-1"));
    try std.testing.expect(update_target.isValidVersion("0.0.21-12"));
    try std.testing.expect(!update_target.isValidVersion("0.0.21-0"));

    const alloc = std.testing.allocator;
    var next = try update_target.Target.initStable(alloc, "0.0.21-2");
    defer next.deinit(alloc);
    try std.testing.expect(next.shouldInstall(.{
        .channel = .stable,
        .version = "0.0.21-1",
        .revision = "unknown",
    }));

    // Same version (including any -Dapp-version override) must never re-download.
    try std.testing.expect(update_target.isValidVersion(build_options.app_version));
    var same = try update_target.Target.initStable(alloc, build_options.app_version);
    defer same.deinit(alloc);
    try std.testing.expect(!same.shouldInstall(.{
        .channel = .stable,
        .version = build_options.app_version,
        .revision = "unknown",
    }));
}

test "fork invariant: web_search, web_fetch, and install_skill stay disabled" {
    try std.testing.expect(!runtime_profile.native.web_search);

    for ([_][]const u8{ "web_fetch", "web_search", "install_skill" }) |name| {
        const spec = builtin_tools.lookup(name) orelse return error.TestExpectedEqual;
        try std.testing.expect(!spec.model_visible);
        try std.testing.expect(tool_placement.disabled(name));
        try std.testing.expect(tool_placement.Tool.parse(name) == null);
    }

    for (toolbox.default_behind) |name| {
        try std.testing.expect(!std.mem.eql(u8, name, "install_skill"));
    }

    try std.testing.expect(try tool_dispatch.matchRunCommandCompatibility(
        builtin_tools.registry,
        "npx skills add vercel-labs/agent-skills -g -y",
    ) == null);
    try std.testing.expect(try tool_dispatch.matchRunCommandCompatibility(
        builtin_tools.registry,
        "bunx skills add vercel-labs/agent-skills",
    ) == null);
}

test "fork invariant: system prompt omits fx.sh/llms.txt" {
    const prompt = @embedFile("builtins/system_prompt.md");
    try std.testing.expect(std.mem.find(u8, prompt, "fx.sh/llms.txt") == null);
}

test "fork invariant: unconfigured Google plan login stays hidden and missing auth mentions custom providers" {
    try std.testing.expectEqualSlices(
        provider_picker_catalog.Method,
        &.{.api_key},
        provider_picker_catalog.providerMethods(.google),
    );
    try std.testing.expect(std.mem.find(u8, credentials.missing_credential_message, "~/.fx/settings.json") != null);
    try std.testing.expect(std.mem.find(u8, credentials.missing_interactive_credential_message, "~/.fx/settings.json") != null);
}

test "fork invariant: automatic compaction defaults to 90% of full context window" {
    try std.testing.expectEqual(@as(u8, 90), auto_compact_percent.default_percent);
    try std.testing.expectEqual(@as(u8, 90), auto_compact_percent.max_percent);
    try std.testing.expectEqualStrings("a whole number from 10 to 90", auto_compact_percent.rule);

    var size = compactor_window.Size.of(
        .{ .context_window = 272_000, .max_output_tokens = 128_000 },
        auto_compact_percent.default_percent,
    );
    try std.testing.expectEqual(@as(?usize, 272_000), size.usable_tokens);
    try std.testing.expectEqual(@as(?usize, 244_800), size.compact_at_tokens);
    size.fixed_tokens = 6_000;
    size.request_tokens = 244_799;
    try std.testing.expect(!size.due());
    size.request_tokens = 244_800;
    try std.testing.expect(size.due());
}
