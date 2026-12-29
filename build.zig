const std = @import("std");

pub fn build(b: *std.Build) void {
    const target = b.standardTargetOptions(.{});
    const optimize = b.standardOptimizeOption(.{});
    const lib = b.addModule("t3_patch_path", .{
        .root_source_file = b.path("src/root.zig"),
        .target = target,
        .optimize = optimize,
    });

    const tests = b.addTest(.{ .root_module = lib });
    b.step("test", "Run gitPatchPath tests").dependOn(&b.addRunArtifact(tests).step);

    const exe = b.addExecutable(.{
        .name = "t3-patch-path",
        .root_module = b.createModule(.{
            .root_source_file = b.path("src/main.zig"),
            .target = target,
            .optimize = optimize,
            .imports = &.{.{ .name = "t3_patch_path", .module = lib }},
        }),
    });
    b.installArtifact(exe);
}
