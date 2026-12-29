const std = @import("std");
const paths = @import("root.zig");
const t = std.testing;

fn roundTrip(path: []const u8, token: []const u8) !void {
    const text = try paths.quote(t.allocator, path);
    defer t.allocator.free(text);
    try t.expectEqualStrings(token, text);
    try decodes(text, path);
}

fn decodes(token: []const u8, expected: []const u8) !void {
    const text = try paths.unquote(t.allocator, token);
    defer t.allocator.free(text);
    try t.expectEqualStrings(expected, text);
}

test "simple paths keep spaces, prefixes and non-ASCII text intact" {
    for ([_][]const u8{ "", "a/src/a b.zig", "b/é/🚀", "\u{feff}name", "\u{0085}" }) |name| try roundTrip(name, name);
}

test "include the prefix inside quotes and encode all nine named escapes" {
    try roundTrip("a/\"\\\x07\x08\x0c\n\r\t\x0b", "\"a/\\\"\\\\\\a\\b\\f\\n\\r\\t\\v\"");
    try roundTrip("b/\x00\x06\x0e\x1f\x7f", "\"b/\\000\\006\\016\\037\\177\"");
}

test "bare octal tokens decode bytes, with wrapping and a literal leading BOM" {
    try decodes("\\357\\273\\277\\303\\251", "\u{feff}é");
    try decodes("x\\400\\501\\177", "x\x00A\x7f");
    try decodes("\"\\360\\237\\232\\200\\n\"", "🚀\n");
}

test "unknown escapes consume a slash, incomplete quotes and final slash survive" {
    try decodes("\\e\\08\\77\\é\\", "e0877é\\");
    try decodes("\"", "\"");
    try decodes("\"\"", "");
    try decodes("\"x", "\"x");
    try decodes("x\"", "x\"");
    try decodes("\\1234", "S4");
}

test "invalid octets use one replacement per maximal subpart" {
    try decodes("\\377\\300\\257", "���");
    try decodes("\\355\\240\\200", "���");
    try decodes("\\360\\237\\232", "�");
    try decodes("\\342\\202x\\360\\220\\200y", "�x�y");
    try decodes("\\340\\200\\200\\364\\220\\200\\200", "�������");
}

test "reject malformed caller text before token processing" {
    try t.expectError(error.InvalidUtf8, paths.quote(t.allocator, "\x80"));
    try t.expectError(error.InvalidUtf8, paths.unquote(t.allocator, "\"\xff\""));
}

fn exercise(a: std.mem.Allocator) !void {
    const name = "a/two\té\\n";
    const token = try paths.quote(a, name);
    defer a.free(token);
    const decoded = try paths.unquote(a, token);
    defer a.free(decoded);
    try t.expectEqualStrings(name, decoded);
    const bad = try paths.unquote(a, "\\300\\200");
    defer a.free(bad);
    try t.expectEqualStrings("��", bad);
}

test "release partial output on allocation failure" {
    try t.checkAllAllocationFailures(t.allocator, exercise, .{});
}
