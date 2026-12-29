# Git patch path tokens for Zig

Write and read one Git patch path token using the
[T3 text rules](https://github.com/smithersai/t3code/blob/7434e4a745eb8b909aee6764d48bc51d79f9451e/packages/shared/src/gitPatchPath.ts).
For example, a tab in a filename becomes a backslash and a `t` inside
quotes. Non-ASCII text and spaces remain readable. The library uses
only Zig's standard library.

## Try it

Start in an empty directory on x86-64 Linux with Bash, Git and Zig 0.17.1.

```bash
git clone https://github.com/smithersai/t3tools-git-patch-path-zig.git
cd t3tools-git-patch-path-zig
zig build
tool=./zig-out/bin/t3-patch-path
sample='[["quote","a/hello world"],["unquote","b/caf\\303\\251"]]'
"$tool" "$sample"
```

The command exits 0 and prints one JSON line.

```json
["a/hello world","b/café"]
```

Try `"$tool" '[]'`. Expect exit 2, no standard output and
`InvalidBatchLength` on standard error. Rerun `"$tool" "$sample"`
to get the first result again. Each command accepts one JSON array of
1 to 128 pairs, up to 32,768 UTF-8 bytes for the whole argument.
A malformed request rejects the entire batch. Use synthetic values
in shell examples because arguments can appear in process listings.

## Use the module

In the same shell, create a disposable sibling project.

```bash
cd ..
mkdir reader
cd reader
zig init
```

Insert this line inside `.dependencies` in the reader's `build.zig.zon`.

```zig
.paths_lib = .{ .path = "../t3tools-git-patch-path-zig" },
```

In the reader's `build.zig`, insert these lines immediately after the
declaration of `exe`.

```zig
const dep = b.dependency("paths_lib", .{ .target = target, .optimize = optimize });
exe.root_module.addImport("paths", dep.module("t3_patch_path"));
```

Replace the reader's `src/main.zig` with this program.

```zig
const std = @import("std");
const paths = @import("paths");

pub fn main(init: std.process.Init) !void {
    const token = try paths.quote(init.gpa, "a/tab\tfile");
    defer init.gpa.free(token);
    const out = std.Io.File.stdout();
    try out.writeStreamingAll(init.io, token);
    try out.writeStreamingAll(init.io, "\n");
}
```

Run `zig build run`. Expect the following line, including the quotes
and literal backslash.

```text
"a/tab\tfile"
```

Replace the string literal `"a/tab\tfile"` in the program with
`"b/plain"`. Run again and expect `b/plain` without quotes. Restore
the original literal and rerun to recover the quoted output. Use
`cd ../t3tools-git-patch-path-zig` to return. You can remove the
disposable reader.

## Contract

- Both functions take an allocator and UTF-8 text. Free the returned
  slice with that allocator. Malformed input text gives `InvalidUtf8`.
- `quote` includes your entire input in the token. Supply any `a/` or
  `b/` prefix yourself. Controls, DEL, double quotes and backslashes
  trigger quotation. The named escapes are `a b f n r t v`, backslash
  and double quote. Other controls use three octal digits.
- `unquote` strips a single enclosing pair of double quotes if present.
  It also accepts a bare token. Octal escapes use the low eight bits of
  three digits. The decoder reassembles those bytes before decoding UTF-8,
  preserving a leading U+FEFF and replacing malformed byte sequences with
  U+FFFD. Unknown escapes lose the backslash. A trailing backslash survives.
- This library handles a token the caller has already separated from a
  patch header. It does no file access, path normalization, Git configuration
  lookup or binary filename handling. JavaScript lone surrogates have no
  valid UTF-8 representation. Keep the original input for byte-exact recovery
  when malformed octets are possible.

## Verify and clean up

From the library directory, expect eight tests in each mode.

```bash
zig fmt --check build.zig build.zig.zon src
zig build test --summary all
zig build test -Doptimize=ReleaseSafe --summary all
```

For the reference comparison use Node 24.22.2, curl, sha256sum and network
access to GitHub. The fetch script verifies the pinned source before use.

```bash
zig build
bash tests/fetch.sh
bash tests/compare.sh
```

Expect 16 malformed batches rejected, both size limits accepted and
12,000 comparisons across 100 batches. The reference stays out of the
library. CI repeats the checks with Node 26.15.1.

To remove just the generated files in this clone, run
`rm -rf .zig-cache zig-out zig-pkg tests/reference.ts`. Run `zig build`
again to restore the command.

[Release notes](CHANGELOG.md) · [MIT license](LICENSE)
