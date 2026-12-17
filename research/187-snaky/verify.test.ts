/**
 * Tests for the independent certificate re-computation.
 *
 * Run with:
 *   node --test verify.test.ts
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { verifyFile, verifyText } from "./verify.ts";

const ROOT = import.meta.dirname;
const CERT = resolve(ROOT, "source/verification/certificate.txt");
const ORIGINAL = readFileSync(CERT, "utf8");
const ORIGINAL_HASH = createHash("sha256").update(readFileSync(CERT)).digest("hex");
const TMP = mkdtempSync(join(tmpdir(), "snaky-187-"));

after(() => {
  rmSync(TMP, { recursive: true, force: true });
});

function failingIds(report: ReturnType<typeof verifyText>): string[] {
  return report.checks.filter((c) => !c.ok).map((c) => c.id);
}

function mutateAndVerify(
  name: string,
  mutate: (text: string) => string,
  expectedCodes: string | string[],
): void {
  const mutated = mutate(ORIGINAL);
  assert.notEqual(mutated, ORIGINAL, `${name}: mutation did not change the text`);
  const path = join(TMP, `${name}.txt`);
  writeFileSync(path, mutated, "utf8");
  const originalBytes = readFileSync(CERT);
  const mutatedBytes = readFileSync(path);
  assert.notDeepEqual(mutatedBytes, originalBytes, `${name}: mutation did not change the bytes`);

  const report = verifyFile(path, {
    expectedSha256: null,
  });
  assert.equal(report.status, "FAIL", `${name}: mutated certificate was not rejected`);
  assert.notEqual(report.input.sha256, ORIGINAL_HASH, `${name}: mutated bytes have the original hash`);
  const codes = Array.isArray(expectedCodes) ? expectedCodes : [expectedCodes];
  const actual = report.failures.map((f) => f.code);
  for (const code of codes) {
    assert.ok(
      actual.includes(code),
      `${name}: expected failure code ${code}, got ${JSON.stringify(actual)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Positive cases
// ---------------------------------------------------------------------------

test("positive: all paper numbers reconstruct from the unmodified certificate", () => {
  const report = verifyText(ORIGINAL, { path: CERT });

  // Byte identity.
  assert.equal(
    report.input.sha256,
    "3fa12d36a6d4dbb185e3f2808c8dfde13d85ee309afbca030d6ad17ae9fe3d04",
  );
  assert.equal(report.input.sha256Matches, true);

  // Counts stated in the paper.
  assert.equal(report.counts.lines, 722);
  assert.equal(report.counts.numberedCards, 722);
  assert.equal(report.counts.cards, 728);
  assert.equal(report.counts.parenExpressions, 898);
  assert.equal(report.counts.combinationNodes, 1620);
  assert.equal(report.counts.references, 4089);
  assert.equal(report.counts.placedReferences, 3933);
  assert.equal(report.counts.bareReferences, 156);
  assert.equal(report.counts.maxHeight, 21);

  // Card 6.
  assert.deepEqual(report.card6!.A, [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
  ]);
  assert.equal(report.card6!.TSize, 8);
  assert.equal(report.card6!.h, 2);

  // Card 727.
  const f = report.finalCard!;
  assert.deepEqual(f.pivot, [8, 8]);
  assert.equal(f.ASize, 0);
  assert.equal(f.TSize, 251);
  assert.equal(f.h, 21);
  assert.equal(f.childCount, 32);
  assert.equal(f.allChildrenAreReferences, true);
  assert.equal(f.subsetOfSquare, true);
  assert.deepEqual(f.intersectionAllChildren, [[8, 8]]);

  // Group table.
  const expectedGroups = [
    { card: 648, n: 4, t: 87, h: 15, rem: 35 },
    { card: 708, n: 4, t: 225, h: 20, rem: 31 },
    { card: 712, n: 8, t: 96, h: 15, rem: 21 },
    { card: 713, n: 4, t: 98, h: 15, rem: 12 },
    { card: 725, n: 8, t: 167, h: 20, rem: 4 },
    { card: 726, n: 4, t: 169, h: 20, rem: 0 },
  ];
  assert.equal(f.groups.length, expectedGroups.length);
  for (let i = 0; i < expectedGroups.length; i++) {
    const g = f.groups[i];
    const e = expectedGroups[i];
    assert.equal(g.card, e.card);
    assert.equal(g.placements, e.n);
    assert.equal(g.actualRemaining, e.rem);
    for (const a of g.placedASets) assert.deepEqual(a, [[8, 8]]);
    for (const s of g.placedTSizes) assert.equal(s, e.t);
    for (const h of g.hs) assert.equal(h, e.h);
  }
  assert.deepEqual(report.tableTop!.actualRemaining, [35, 31, 21, 12, 4, 0]);

  // Paper's illustrative continuation after (8,8), (7,8).
  const tactic = report.illustrativeTactic!;
  assert.deepEqual(tactic.child708!.pivot, [8, 7]);
  assert.deepEqual(tactic.child708!.A, [[8, 8]]);
  assert.equal(tactic.child708!.TSize, 225);
  assert.equal(tactic.child708!.h, 20);
  assert.deepEqual(tactic.child684!.pivot, [11, 8]);
  assert.deepEqual(tactic.child684!.A, [
    [8, 7],
    [8, 8],
  ]);
  assert.equal(tactic.child684!.TSize, 170);
  assert.equal(tactic.child684!.h, 18);
  assert.equal(tactic.child684Available, true);
  assert.deepEqual(tactic.failures, []);

  // Local replies: the default policy is the paper-consistent legal-reply
  // count.  The literal brief formula is still reported, as a discrepancy.
  assert.equal(report.localReplyPolicy, "legal");
  assert.equal(report.localReplyClasses.total, 40754);
  assert.equal(report.localReplyClasses.legalReply.total, 37042);
  assert.equal(report.localReplyClasses.legalReply.matches, true);

  // Default verdict: PASS.  The literal brief formula (40,754) is a
  // diagnostic discrepancy, not a failing check.
  assert.deepEqual(failingIds(report), []);
  assert.equal(report.status, "PASS");
  assert.equal(report.paperNumbersStatus, "PASS");
  assert.equal(report.discrepancies.length, 1);
  assert.equal(report.discrepancies[0].id, "local-reply-classes-brief-formula");
  assert.equal(report.discrepancies[0].expected, 37042);
  assert.equal(report.discrepancies[0].actual, 40754);

  // Canonical input encoding.
  assert.equal(report.encoding.canonical, true);
  assert.equal(report.encoding.hasFinalNewline, true);
});

test("positive: paper-consistent legal-reply policy accepts the certificate", () => {
  const report = verifyText(ORIGINAL, {
    path: CERT,
    localReplyPolicy: "legal",
  });
  assert.equal(report.status, "PASS");
  assert.equal(report.paperNumbersStatus, "PASS");
  assert.equal(report.localReplyPolicy, "legal");
  assert.deepEqual(failingIds(report), []);
  assert.equal(report.discrepancies.length, 1);
  assert.equal(report.discrepancies[0].id, "local-reply-classes-brief-formula");
  assert.equal(report.discrepancies[0].actual, 40754);
  assert.equal(report.localReplyClasses.legalReply.total, 37042);
});

test("positive: --brief-reply-semantics diagnostic still yields PASS", () => {
  const report = verifyText(ORIGINAL, {
    path: CERT,
    localReplyPolicy: "brief",
  });
  assert.equal(report.status, "PASS");
  assert.equal(report.paperNumbersStatus, "PASS");
  assert.equal(report.localReplyPolicy, "brief");
  assert.deepEqual(failingIds(report), []);

  // The wrong formula is reported exactly, and only as a discrepancy.
  assert.equal(report.localReplyClasses.total, 40754);
  assert.equal(report.localReplyClasses.legalReply.total, 37042);
  const discrepancy = report.discrepancies.find(
    (d) => d.id === "local-reply-classes-brief-formula",
  );
  assert.ok(discrepancy, "brief-formula discrepancy is missing");
  assert.equal(discrepancy.expected, 37042);
  assert.equal(discrepancy.actual, 40754);
  assert.ok(report.notes.some((n) => n.includes("--brief-reply-semantics")));
});

test("positive: wrong expected checksum alone is reported as a failure", () => {
  const report = verifyText(ORIGINAL, {
    expectedSha256: "0".repeat(64),
    localReplyPolicy: "legal",
  });
  assert.equal(report.status, "FAIL");
  assert.ok(report.failures.some((f) => f.code === "sha256-mismatch"));
});

test("positive: equivalent non-canonical encoding is accepted and annotated", () => {
  const leadingZero = ORIGINAL.replace(/^6 /m, "06 ");
  assert.notEqual(leadingZero, ORIGINAL);
  const report = verifyText(leadingZero, { expectedSha256: null });
  assert.equal(report.status, "PASS");
  assert.equal(report.encoding.canonical, false);
  assert.equal(report.encoding.leadingZeroCardIdsOrReferences, true);
  assert.match(report.encoding.note, /non-canonical/);

  const noFinalNewline = ORIGINAL.slice(0, -1);
  assert.ok(!noFinalNewline.endsWith("\n"));
  const report2 = verifyText(noFinalNewline, { expectedSha256: null });
  assert.equal(report2.status, "PASS");
  assert.equal(report2.encoding.hasFinalNewline, false);
  assert.equal(report2.encoding.canonical, false);
});

// ---------------------------------------------------------------------------
// Negative / mutation cases
// ---------------------------------------------------------------------------

test("negative: truncated last line is rejected", () => {
  mutateAndVerify(
    "truncated-last-line",
    (text) => {
      const lines = text.split("\n");
      // The file ends with a newline, so the last logical line is at
      // lines.length - 2.
      assert.ok(lines[lines.length - 2].startsWith("727 "));
      lines.splice(lines.length - 2, 1);
      return lines.join("\n");
    },
    "count-lines",
  );
});

test("negative: forward reference is rejected", () => {
  mutateAndVerify(
    "forward-reference",
    (text) => {
      const mutated = text.replace("6 14 4:100 5:101", "6 14 6:100 5:101");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "forward-reference",
  );
});

test("negative: flipped placement symmetry bit is rejected", () => {
  mutateAndVerify(
    "flipped-symmetry-bit",
    (text) => {
      const lines = text.split("\n");
      const last = lines.length - 2;
      assert.ok(lines[last].includes("648:043"));
      lines[last] = lines[last].replace("648:043", "648:243");
      return lines.join("\n");
    },
    "final-group-placed-A",
  );
});

test("negative: last-card root pivot moved by one cell is rejected", () => {
  mutateAndVerify(
    "last-card-pivot-shift",
    (text) => {
      const mutated = text.replace(/^727 88 /m, "727 87 ");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "final-card-A-empty",
  );
});

test("negative: child pivot of a final-card group moved by one cell is rejected", () => {
  // SPEC 8: move the pivot of a child referenced by the last card, not the
  // last card's own pivot.  Card 708 is the second table group; its root pivot
  // is (7,8), referenced as 708:100 from card 727 under a transposition.
  mutateAndVerify(
    "final-child-pivot-shift",
    (text) => {
      const mutated = text.replace(/^708 78 /m, "708 77 ");
      assert.notEqual(mutated, text);
      assert.ok(mutated.includes("708 77 459:5C7"), "card 708 root pivot was not rewritten");
      return mutated;
    },
    ["final-card-A-empty", "final-group-placed-A"],
  );
});

test("negative: out-of-alphabet pivot is rejected", () => {
  mutateAndVerify(
    "out-of-range-pivot",
    (text) => {
      const mutated = text.replace("6 14 4:100", "6 1H 4:100");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "invalid-pivot",
  );
});

test("negative: overlong pivot token is rejected", () => {
  mutateAndVerify(
    "overlong-pivot",
    (text) => {
      const mutated = text.replace("6 14 4:100", "6 123 4:100");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "invalid-pivot",
  );
});

test("negative: unbalanced parentheses are rejected", () => {
  mutateAndVerify(
    "unbalanced-parenthesis",
    (text) => {
      const mutated = text.replace("(41 5:411 6:101)", "(41 5:411 6:101");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "unbalanced-parenthesis",
  );
});

test("negative: symmetry code outside 0..7 is rejected", () => {
  mutateAndVerify(
    "bad-symmetry-code",
    (text) => {
      const mutated = text.replace("4:100", "4:800");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "invalid-symmetry",
  );
});

test("negative: empty parenthesized expression is rejected", () => {
  mutateAndVerify(
    "empty-expression",
    (text) => {
      const mutated = text.replace("(41 5:411 6:101)", "(41 )");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "empty-expression",
  );
});

test("negative: skipped card number is rejected", () => {
  mutateAndVerify(
    "skipped-card-number",
    (text) => {
      const mutated = text.replace("10 14 5:714 8:101", "11 14 5:714 8:101");
      assert.notEqual(mutated, text);
      return mutated;
    },
    "card-id-sequence",
  );
});
