//! Git patch path tokens as emitted and consumed by @t3tools/shared.
//! Operates only on text. No filesystem access or prefix rewriting.
const std = @import("std");
const Text = []const u8;
const Allocator = std.mem.Allocator;
const Error = Allocator.Error || error{InvalidUtf8};

const escaped = "\"\\\x07\x08\x0c\n\r\t\x0b";
const names = "\"\\abfnrtv";

/// Return a fresh token. Include any a/ or b/ in the input.
pub fn quote(allocator: Allocator, path: Text) Error![]u8 {
    if (!std.unicode.utf8ValidateSlice(path)) return error.InvalidUtf8;
    for (path) |c| {
        if (c < 32 or c == 127 or c == '"' or c == '\\') break;
    } else return allocator.dupe(u8, path);
    var out: std.ArrayList(u8) = .empty;
    errdefer out.deinit(allocator);
    try out.append(allocator, '"');
    for (path) |c| {
        if (std.mem.findScalar(u8, escaped, c)) |i| {
            try out.appendSlice(allocator, &.{ '\\', names[i] });
        } else if (c < 32 or c == 127) {
            try out.appendSlice(allocator, &.{ '\\', '0' + (c >> 6), '0' + ((c >> 3) & 7), '0' + (c & 7) });
        } else {
            try out.append(allocator, c);
        }
    }
    try out.append(allocator, '"');
    return out.toOwnedSlice(allocator);
}

fn octal(text: Text) ?u8 {
    if (text.len < 3) return null;
    var byte: u8 = 0;
    for (text[0..3]) |digit| {
        if (digit < '0' or digit > '7') return null;
        // The upstream decoder assigns the octal number to a Uint8Array.
        byte = (byte << 3) | (digit - '0');
    }
    return byte;
}

/// Decode quoted or bare tokens. Always returns an owned string. Assemble
/// bytes first because one Unicode scalar can span several octal escapes.
pub fn unquote(allocator: Allocator, token: Text) Error![]u8 {
    if (!std.unicode.utf8ValidateSlice(token)) return error.InvalidUtf8;
    const body = if (token.len >= 2 and token[0] == '"' and token[token.len - 1] == '"')
        token[1 .. token.len - 1]
    else
        token;
    if (std.mem.findScalar(u8, body, '\\') == null) return allocator.dupe(u8, body);
    const buf = try allocator.alloc(u8, body.len);
    defer allocator.free(buf);
    var used: usize = 0;
    var at: usize = 0;
    while (at < body.len) : (used += 1) {
        const c = body[at];
        at += 1;
        if (c != '\\' or at == body.len) {
            buf[used] = c;
        } else if (std.mem.findScalar(u8, names, body[at])) |i| {
            buf[used] = escaped[i];
            at += 1;
        } else if (octal(body[at..])) |byte| {
            buf[used] = byte;
            at += 3;
        } else {
            // Unknown escapes drop only the backslash.
            buf[used] = body[at];
            at += 1;
        }
    }
    // std.unicode follows the same replacement rules as TextDecoder and
    // treats an initial U+FEFF as part of the path.
    return std.fmt.allocPrint(allocator, "{f}", .{std.unicode.fmtUtf8(buf[0..used])});
}

test {
    _ = @import("tests.zig");
}
