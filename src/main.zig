const std = @import("std");
const paths = @import("t3_patch_path");
const Text = []const u8;

fn batch(a: std.mem.Allocator, input: Text) !Text {
    if (input.len > 32768) return error.BatchTooLarge;
    const rows = try std.json.parseFromSliceLeaky([]const []const std.json.Value, a, input, .{});
    if (rows.len == 0 or rows.len > 128) return error.InvalidBatchLength;
    const output = try a.alloc(Text, rows.len);
    for (rows, output) |values, *result| {
        if (values.len != 2) return error.InvalidRequestLength;
        if (values[0] != .string or values[1] != .string) return error.ExpectedString;
        const row = [2]Text{ values[0].string, values[1].string };
        result.* = if (std.mem.eql(u8, row[0], "quote"))
            try paths.quote(a, row[1])
        else if (std.mem.eql(u8, row[0], "unquote"))
            try paths.unquote(a, row[1])
        else
            return error.UnknownOperation;
    }
    return std.json.Stringify.valueAlloc(a, output, .{});
}

pub fn main(init: std.process.Init) !u8 {
    const a = init.arena.allocator();
    const args = try init.minimal.args.toSlice(a);
    if (args.len != 2) {
        std.debug.print("usage: t3-patch-path JSON_ARRAY\n", .{});
        return 2;
    }
    const replies = batch(a, args[1]) catch |err| {
        std.debug.print("{s}\n", .{@errorName(err)});
        return 2;
    };
    try std.Io.File.stdout().writeStreamingAll(init.io, replies);
    try std.Io.File.stdout().writeStreamingAll(init.io, "\n");
    return 0;
}
