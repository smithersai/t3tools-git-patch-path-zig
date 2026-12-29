import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { quoteGitPatchPath, unquoteGitPatchPath } from "./reference.ts";

const CLI = "./zig-out/bin/t3-patch-path";
const TOTAL = 12_000;
const MAX_REQUESTS = 128;
const MAX_ARGUMENT_BYTES = 32_768;
const operations = { quote: quoteGitPatchPath, unquote: unquoteGitPatchPath };
const cases = [];

// Every expectation comes from the reference; a literal expectation also checks the reference.
function add(op, value, literal) {
  assert(value.isWellFormed(), "generated a lone surrogate");
  const expected = operations[op](value);
  if (literal !== undefined) assert.equal(expected, literal, `reference ${op} ${show(value)}`);
  cases.push({ op, value, expected, request: JSON.stringify([op, value]) });
}
function addToken(body) {
  add("unquote", body);
  add("unquote", `"${body}"`);
}
function addRoundTrip(name) {
  const written = quoteGitPatchPath(name);
  add("quote", name);
  add("unquote", written, name);
  add("unquote", written.startsWith('"') ? written.slice(1, -1) : written, name);
}

function show(value) {
  const ascii = (JSON.stringify(value) ?? "undefined").replace(/[^\x20-\x7e]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return ascii.length > 600 ? `${ascii.slice(0, 600)}... (${ascii.length} chars)` : ascii;
}
const octal = (byte) => `\\${byte.toString(8).padStart(3, "0")}`;
const octals = (bytes) => Array.from(bytes, (byte) => octal(byte)).join("");
const range = (length) => Array.from({ length }, (_, index) => index);
const cross = (...axes) => axes.reduce(
  (rows, axis) => rows.flatMap((row) => axis.map((item) => [...row, item])), [[]]);

const SCALARS = [0x80, 0xe9, 0x7ff, 0x800, 0x2028, 0xd7ff, 0xe000, 0xfeff, 0xfffd, 0xffff,
  0x10000, 0x1f680, 0x10ffff].map((code) => String.fromCodePoint(code));

function addNamedCases() {
  for (const [name, written] of [
    ["src/app.ts", "src/app.ts"], ["with space.txt", "with space.txt"],
    ["café/résumé.ts", "café/résumé.ts"], ["🚀.ts", "🚀.ts"], ["", ""],
    ["tab\tfile.txt", '"tab\\tfile.txt"'], ["line\nfile.txt", '"line\\nfile.txt"'],
    ['quo"te.txt', '"quo\\"te.txt"'], ["back\\slash.txt", '"back\\\\slash.txt"'],
    ["ring\x07.txt", '"ring\\a.txt"'], ["unit\x1f.txt", '"unit\\037.txt"'],
    ["del\x7f.txt", '"del\\177.txt"'], ["\b\v\f\r", '"\\b\\v\\f\\r"'],
  ]) add("quote", name, written);
  for (const name of ["src/app.ts", "with space.txt", "café/résumé.ts", "🚀.ts",
    "\uFEFFtab\tfile.txt", "tab\tfile.txt", "line\nfile.txt", "carriage\rfile.txt",
    'quo"te.txt', "back\\slash.txt", "ring\x07.txt", "unit\x1f.txt", "del\x7f.txt",
    'every\t\n\r"\\\x07.txt', '"wrapped"', "\uFEFFplain.txt"]) addRoundTrip(name);
  for (const [token, name] of [
    ['"\\357\\273\\277note.txt"', "\uFEFFnote.txt"], ["\\357\\273\\277note.txt", "\uFEFFnote.txt"],
    ['"caf\\303\\251/r\\303\\251sum\\303\\251.ts"', "café/résumé.ts"],
    ['"\\360\\237\\232\\200.ts"', "🚀.ts"], ["tab\\tfile.txt", "tab\tfile.txt"],
    ["caf\\303\\251.ts", "café.ts"], ["odd\\zname.txt", "oddzname.txt"],
    ["trailing\\", "trailing\\"], ["short\\12.txt", "short12.txt"],
    ['"', '"'], ['""', ""], ['"""', '"'], ['"\\"', "\\"], ['"open', '"open'], ['shut"', 'shut"'],
    ["\\400\\501\\777", "\0A\uFFFD"], ["\\303é", "\uFFFDé"], ["\\🚀", "🚀"],
    ["\\342\\202", "\uFFFD"], ["\\360\\237\\232x", "\uFFFDx"], ["\\300\\257", "\uFFFD".repeat(2)],
    ["\\355\\240\\200", "\uFFFD".repeat(3)], ["\\364\\220\\200\\200", "\uFFFD".repeat(4)],
  ]) add("unquote", token, name);
}

function addSystematicCases() {
  for (const value of range(512)) addToken(`a${octal(value)}b`);
  const edges = [0x00, 0x22, 0x41, 0x5c, 0x7f, 0x80, 0x8f, 0x90, 0x9f, 0xa0, 0xbf, 0xc0, 0xc1,
    0xc2, 0xdf, 0xe0, 0xe1, 0xed, 0xef, 0xf0, 0xf1, 0xf4, 0xf5, 0xff];
  const seconds = [0x41, 0x80, 0x8f, 0x90, 0x9f, 0xa0, 0xbf, 0xc2];
  for (const bytes of [
    ...cross(edges, edges),
    ...cross([0xc2, 0xe0, 0xe1, 0xed, 0xef, 0xf0, 0xf1, 0xf4], seconds, [0x41, 0x80, 0xbf, 0xc2, 0xf0]),
    ...cross([0xe0, 0xf0, 0xf1, 0xf4, 0xf5], seconds, [0x41, 0x80, 0xbf, 0xe2], [0x41, 0x80, 0xbf, 0xff]),
  ]) add("unquote", octals(bytes));

  const ascii = range(256).map((code) => String.fromCharCode(code));
  for (const character of [...ascii, ...SCALARS]) addRoundTrip(`p/${character}.txt`);
  for (const character of [...ascii.slice(0, 128), ...SCALARS]) addToken(`p\\${character}q`);
  const digits = ["0", "3", "7", "8", "x", "é"];
  for (const partial of cross(digits, digits, digits)) addToken(`\\${partial.join("")}`);

  // Cut encoded scalars at every byte, then join the fragments to assorted neighbours.
  for (const scalar of SCALARS) {
    const bytes = Buffer.from(scalar);
    for (const [cut, next] of cross(range(bytes.length), ["", "z", "é", "\\n", "\\200", "\\303\\251"])) {
      addToken(octals(bytes.subarray(0, cut + 1)) + next);
      addToken(next + octals(bytes.subarray(cut)));
    }
  }
  // Cut escaped text at every character, including inside escapes.
  for (const body of ['a\\303\\251\\t\\"\\\\é🚀\\360\\237\\232\\200\\z\\12', "\uFEFF\\357\\273\\277x\\n"]) {
    const characters = Array.from(body);
    for (const cut of range(characters.length + 1)) {
      addToken(characters.slice(0, cut).join(""));
      add("unquote", `"${characters.slice(0, cut).join("")}`);
      addToken(characters.slice(cut).join(""));
    }
  }
  // Long values; the first two fill the argument limit exactly.
  for (const [op, tail] of [["quote", "\t"], ["unquote", "\\"]]) {
    const used = Buffer.byteLength(JSON.stringify([[op, tail]]));
    add(op, "x".repeat(MAX_ARGUMENT_BYTES - used) + tail);
  }
  add("quote", "\x01".repeat(5000));
  add("quote", "🚀".repeat(8000));
  add("unquote", "\\377".repeat(6000));
}

let state = 0x7434e4a;
function random(limit) {
  state = (state + 0x6d2b79f5) | 0;
  let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
  return ((mixed ^ (mixed >>> 14)) >>> 0) % limit;
}
const pick = (items) => items[random(items.length)];
const randomText = (piece) => Array.from({ length: random(24) }, piece).join("");
function randomScalar() {
  const code = random(pick([0x80, 0x800, 0x10000, 0x110000]));
  return String.fromCodePoint(code >= 0xd800 && code <= 0xdfff ? code - 0x800 : code);
}
const namePiece = () => (random(3) ? randomScalar() : pick(Array.from('"\\\x07\b\t\n\v\f\r\x7f\uFEFF')));
const tokenPiece = () => pick([randomScalar, () => octal(random(512)), () => octal(128 + random(128)),
  () => octals(Buffer.from(randomScalar())), () => `\\${pick(Array.from('"\\abfnrtvz'))}`,
  () => pick(["\\", "\\1", "\\37", "\\389", '"', "a/"])])();
function addRandomCases() {
  while (cases.length < TOTAL) {
    const turn = cases.length % 4;
    const name = randomText(namePiece);
    if (turn === 0) add("quote", name);
    else if (turn === 1) add("unquote", quoteGitPatchPath(name), name);
    else add("unquote", turn === 2 ? randomText(tokenPiece) : `"${randomText(tokenPiece)}"`);
  }
}

function* batches() {
  let batch = [];
  let size = 1;
  for (const item of cases) {
    const bytes = Buffer.byteLength(item.request) + 1;
    if (batch.length === MAX_REQUESTS || (batch.length > 0 && size + bytes > MAX_ARGUMENT_BYTES)) {
      yield batch;
      batch = [];
      size = 1;
    }
    batch.push(item);
    size += bytes;
  }
  if (batch.length > 0) yield batch;
}

// Decode strictly so that invalid UTF-8 from the CLI cannot pass as U+FFFD.
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
function run(batch) {
  const argument = `[${batch.map((item) => item.request).join(",")}]`;
  const child = spawnSync(CLI, [argument], { timeout: 10_000, killSignal: "SIGKILL", maxBuffer: 1 << 22 });
  if (child.error || child.status !== 0) {
    const reason = child.error?.message ?? `exit ${child.status}, signal ${child.signal}`;
    return { fault: `${reason}; stderr ${show(String(child.stderr ?? ""))}` };
  }
  try {
    const results = JSON.parse(strictUtf8.decode(child.stdout));
    assert(Array.isArray(results) && results.length === batch.length, "wrong result count or shape");
    return { results };
  } catch (error) {
    return { fault: `bad output: ${error.message}` };
  }
}

function check(batch) {
  const { fault, results } = run(batch);
  if (fault) {
    for (const item of batch) {
      const alone = run([item]);
      if (alone.fault) throw new Error(`CLI failed on [${show([item.op, item.value])}]\n${alone.fault}`);
    }
    throw new Error(`CLI failed only on a batch of ${batch.length}: ${fault}\n${show(batch.map((item) => [item.op, item.value]))}`);
  }
  const wrong = batch.map((item, index) => ({ ...item, actual: results[index] }))
    .filter((item) => item.actual !== item.expected)
    .sort((left, right) => left.value.length - right.value.length);
  if (wrong.length === 0) return;
  const { op, value, expected, actual } = wrong[0];
  throw new Error(`${wrong.length} mismatches in batch; shortest:\n  op       ${op}\n  input    ${show(value)}\n  expected ${show(expected)}\n  actual   ${show(actual)}`);
}

addNamedCases();
addSystematicCases();
addRandomCases();
assert.equal(cases.length, TOTAL, "case total changed");
let batchCount = 0;
for (const batch of batches()) {
  check(batch);
  batchCount += 1;
}
const count = (op) => cases.filter((item) => item.op === op).length;
console.log(`PASS ${TOTAL} comparisons: quote ${count("quote")}, unquote ${count("unquote")}; ${batchCount} batches; Node ${process.version}`);
