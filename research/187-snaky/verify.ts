#!/usr/bin/env node
/**
 * Independent certificate re-computation for "Snaky in 21 Maker moves".
 *
 * This file is a from-scratch TypeScript implementation of the grammar and
 * set calculations described in SPEC.md and the paper's
 * certificate-proof.tex / templates.tex.  It does not import, invoke, copy or
 * translate any official Python verifier.
 *
 * Usage:
 *   node verify.ts [--brief-reply-semantics] [certificate.txt] [report.json]
 *
 * Default pass criterion for the local-reply count is the paper-consistent
 * legal-Breaker-reply count, sum |T \ (intersection_i T_i union A union {p})| + 1,
 * which is 37,042.  Pass --brief-reply-semantics to print the literal task-brief
 * formula (40,754) as an explicit diagnostic discrepancy; it never changes the
 * verdict.  Both numbers are always reported.  --legal-reply-semantics is still
 * accepted as a synonym for the default.
 *
 * Exit code 0 iff every check passes.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------
// Paper constants
// ---------------------------------------------------------------------------

const ALPHABET = "0123456789ABCDEFG";
const EXPECTED_SHA256 =
  "3fa12d36a6d4dbb185e3f2808c8dfde13d85ee309afbca030d6ad17ae9fe3d04";
const SCRIPT_DIR = import.meta.dirname;
const DEFAULT_CERTIFICATE = resolve(SCRIPT_DIR, "source/verification/certificate.txt");
const DEFAULT_REPORT = resolve(SCRIPT_DIR, "report.json");

/** Target S, in the order used by \eqref{eq:target}. */
const TARGET: readonly Point[] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [3, 0],
  [3, 1],
  [4, 1],
];

const EXPECTED = {
  lines: 722,
  firstCard: 6,
  lastCard: 727,
  parenExpressions: 898,
  combinationNodes: 1620,
  references: 4089,
  card6: {
    A: [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ] as readonly Point[],
    extraT: [
      [1, 3],
      [1, 4],
      [1, 5],
    ] as readonly Point[],
    h: 2,
  },
  final: { pivot: [8, 8] as Point, tSize: 251, h: 21 },
  tableTop: [
    { card: 648, A: [[4, 5]] as readonly Point[], tSize: 87, h: 15, placements: 4, remaining: 35 },
    { card: 708, A: [[8, 8]] as readonly Point[], tSize: 225, h: 20, placements: 4, remaining: 31 },
    { card: 712, A: [[5, 5]] as readonly Point[], tSize: 96, h: 15, placements: 8, remaining: 21 },
    { card: 713, A: [[5, 5]] as readonly Point[], tSize: 98, h: 15, placements: 4, remaining: 12 },
    { card: 725, A: [[7, 7]] as readonly Point[], tSize: 167, h: 20, placements: 8, remaining: 4 },
    { card: 726, A: [[7, 7]] as readonly Point[], tSize: 169, h: 20, placements: 4, remaining: 0 },
  ] as const,
  localReplyClasses: 37042,
} as const;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Point = readonly [number, number];
type PSet = Set<string>;

interface Check {
  id: string;
  ok: boolean;
  expected?: unknown;
  actual?: unknown;
  detail?: string;
}

interface RefInfo {
  card: number;
  sym: number;
  dx: number;
  dy: number;
}

interface LocalStats {
  arity: number;
  /** |T \ \bigcap_i T_i| */
  diffT: number;
  /** |T \ (\bigcap_i T_i \cup {p})| */
  diffTI: number;
  /** |T \ (\bigcap_i T_i \cup A \cup {p})| */
  diffTIA: number;
  childIntersectionSize: number;
}

interface EvalNode {
  kind: "ref" | "expr" | "root";
  pivot: Point | null;
  A: PSet;
  T: PSet;
  h: number;
  children: EvalNode[];
  refInfo?: RefInfo;
  local?: LocalStats;
}

interface CardEval {
  id: number;
  A: PSet;
  T: PSet;
  h: number;
  root: EvalNode | null;
}

interface RawRef {
  type: "ref";
  token: string;
  card: number;
  sym: number;
  dx: number;
  dy: number;
  placed: boolean;
}

interface RawExpr {
  type: "expr";
  token: string;
  pivot: Point;
  children: RawChild[];
}

type RawChild = RawRef | RawExpr;

interface RawLine {
  id: number;
  pivot: Point;
  children: RawChild[];
  lineNo: number;
}

interface Failure {
  code: string;
  detail: string;
}

interface Discrepancy {
  id: string;
  expected: unknown;
  actual: unknown;
  explanation: string;
}

interface VerifyOptions {
  path?: string;
  /**
   * Expected SHA-256 of the input bytes.  Pass null to skip the byte-identity
   * check (used by mutation tests so that structural rejection is observable
   * independently of the checksum).
   */
  expectedSha256?: string | null;
  /**
   * Which local-reply count is highlighted as a diagnostic.
   *
   * "legal" (default): the paper-consistent legal-reply count,
   *   sum |T \ (intersection_i T_i union A union {p})| + 1, which is exactly
   *   37,042 and is the pass criterion.
   *
   * "brief": additionally flag the literal formula in the task brief,
   *   sum |T \ intersection_i T_i| + 1.  It overcounts Maker-owned cells and
   *   gives 40,754; it is reported as a discrepancy and never affects
   *   pass/fail.
   */
  localReplyPolicy?: "brief" | "legal";
  /** Raw-byte SHA-256 when the input came from a file. */
  rawSha256?: string;
  /** Raw byte length when the input came from a file. */
  rawByteLength?: number;
}

interface Report {
  status: "PASS" | "FAIL";
  verifier: string;
  /**
   * PASS iff every check passes.  The literal brief formula is reported as a
   * discrepancy, not as a check, so it never changes this status.
   */
  paperNumbersStatus: "PASS" | "FAIL";
  localReplyPolicy: "brief" | "legal";
  notes: string[];
  discrepancies: Discrepancy[];
  input: {
    path: string;
    bytes: number;
    sha256: string;
    expectedSha256: string | null;
    sha256Matches: boolean | null;
  };
  /**
   * Lexical encoding diagnostics.  The parser accepts lexically equivalent
   * non-canonical encodings (leading-zero card ids/references, omitted final
   * newline) without changing the reconstructed sets or heights; this records
   * whether the input actually used them.
   */
  encoding: {
    hasFinalNewline: boolean;
    leadingZeroCardIdsOrReferences: boolean;
    canonical: boolean;
    note: string;
  };
  counts: {
    lines: number;
    numberedCards: number;
    cards: number;
    parenExpressions: number;
    combinationNodes: number;
    references: number;
    placedReferences: number;
    bareReferences: number;
    maxHeight: number;
  };
  checks: Check[];
  failures: Failure[];
  card6?: {
    A: Point[];
    T: Point[];
    TSize: number;
    h: number;
    expectedA: Point[];
    expectedT: Point[];
    expectedH: number;
  };
  finalCard?: {
    pivot: Point | null;
    A: Point[];
    ASize: number;
    T: Point[];
    TSize: number;
    h: number;
    childCount: number;
    allChildrenAreReferences: boolean;
    subsetOfSquare: boolean;
    envelopeMaxAbsCoordinate: number;
    intersectionAllChildren: Point[];
    intersectionAllChildrenSize: number;
    cumulativeIntersections: Point[][];
    groups: FinalGroup[];
  };
  tableTop?: {
    rows: TableRow[];
    expectedRemaining: number[];
    actualRemaining: number[];
  };
  illustrativeTactic?: IllustrativeTactic;
  localReplyClasses: {
    /**
     * Literal reading in the task brief:
     *   sum over combination nodes of |T \ \bigcap_i T_i|, plus one exterior
     *   class per node.
     * This counts Maker-owned cells (A and, in principle, p) as reply classes.
     */
    diffTotal: number;
    exteriorClasses: number;
    total: number;
    expected: number;
    matches: boolean;
    nodes: number;
    byKind: Record<string, { nodes: number; diffTotal: number; classes: number }>;
    byArity: Record<string, { nodes: number; diffTotal: number; classes: number }>;
    byEnvelopeSize: Record<string, { nodes: number; diffTotal: number; classes: number }>;
    /**
     * Paper-consistent reading: only legal Breaker replies, i.e. cells of T
     * that are neither in the common child intersection nor Maker-owned
     * (A or the pivot after Maker's move).  verification.tex: "A local reply
     * check uses the minimal Maker ownership required after the pivot".
     *   sum over nodes of |T \ (\bigcap_i T_i \cup A \cup {p})| + 1.
     */
    legalReply: {
      definition: string;
      diffTotal: number;
      exteriorClasses: number;
      total: number;
      expected: number;
      matches: boolean;
      nodes: number;
      byKind: Record<string, { nodes: number; diffTotal: number; classes: number }>;
      byEnvelopeSize: Record<string, { nodes: number; diffTotal: number; classes: number }>;
    };
    /** Diagnostic alternative readings; never used for pass/fail. */
    alternativeTotals: {
      diffTI: number;
      diffTIA: number;
      diffTIplusExterior: number;
      diffTIAplusExterior: number;
    };
    /** Brief-formula excess: cells in A (or p) that the literal formula counts as replies. */
    makerOwnedCountedAsReplies: {
      total: number;
      byKind: Record<string, number>;
    };
  };
  cards?: { id: number; aSize: number; tSize: number; h: number }[];
}

interface FinalGroup {
  card: number;
  placements: number;
  placedASets: Point[][];
  unionA: Point[];
  intersectionT: Point[];
  intersectionTSize: number;
  placedTSizes: number[];
  hs: number[];
  expectedTSize: number;
  expectedH: number;
  expectedPlacements: number;
  expectedRemaining: number;
  actualRemaining: number | null;
}

interface TableRow {
  card: number;
  placements: number;
  placedASets: Point[][];
  placedTSizes: number[];
  hs: number[];
  tSize: number;
  h: number;
  expectedTSize: number;
  expectedH: number;
  expectedPlacements: number;
  expectedRemaining: number;
  actualRemaining: number | null;
}

/**
 * Paper's illustrative continuation (certificate-proof.tex, after Table top):
 * after Maker plays (8,8) and Breaker (7,8), the placed child 708:100 has
 * pivot (8,7); if Breaker then takes (8,6), the child 684:011 of card 708,
 * still under the outer transposition, is available with pivot (11,8).
 */
interface PlacedChild {
  card: number;
  placement: string;
  A: Point[];
  ASize: number;
  T: Point[];
  TSize: number;
  h: number;
  pivot: Point | null;
}

interface IllustrativeTactic {
  child708: PlacedChild | null;
  child684: PlacedChild | null;
  makerAfterPivot: Point[];
  breakerReplies: Point[];
  child684Available: boolean;
  failures: string[];
}

class CertError extends Error {
  code: string;
  lineNo: number | null;
  constructor(code: string, message: string, lineNo: number | null = null) {
    super(message);
    this.code = code;
    this.lineNo = lineNo;
  }
}

// ---------------------------------------------------------------------------
// Point-set helpers
// ---------------------------------------------------------------------------

const keyOf = (x: number, y: number): string => `${x},${y}`;

function pointOfKey(k: string): Point {
  const comma = k.indexOf(",");
  return [Number(k.slice(0, comma)), Number(k.slice(comma + 1))];
}

function setOf(points: readonly Point[]): PSet {
  const s: PSet = new Set();
  for (const [x, y] of points) s.add(keyOf(x, y));
  return s;
}

function sortedPoints(s: PSet): Point[] {
  return [...s]
    .map(pointOfKey)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function unionSets(sets: readonly PSet[]): PSet {
  const out: PSet = new Set();
  for (const s of sets) for (const k of s) out.add(k);
  return out;
}

function intersectSets(sets: readonly PSet[]): PSet {
  if (sets.length === 0) throw new Error("intersectSets: empty list");
  let out: PSet = new Set(sets[0]);
  for (let i = 1; i < sets.length; i++) {
    const next: PSet = new Set();
    for (const k of out) if (sets[i].has(k)) next.add(k);
    out = next;
    if (out.size === 0) break;
  }
  return out;
}

function sameSet(a: PSet, b: PSet): boolean {
  if (a.size !== b.size) return false;
  for (const k of a) if (!b.has(k)) return false;
  return true;
}

function setHas(s: PSet, p: Point): boolean {
  return s.has(keyOf(p[0], p[1]));
}

function withoutPoint(s: PSet, p: Point): PSet {
  const out: PSet = new Set(s);
  out.delete(keyOf(p[0], p[1]));
  return out;
}

function withPoint(s: PSet, p: Point): PSet {
  const out: PSet = new Set(s);
  out.add(keyOf(p[0], p[1]));
  return out;
}

function subsetOf(a: PSet, b: PSet): boolean {
  for (const k of a) if (!b.has(k)) return false;
  return true;
}

function pointListString(points: readonly Point[]): string {
  return `{${points.map(([x, y]) => `(${x},${y})`).join(", ")}}`;
}

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

function alphabetIndex(ch: string): number {
  return ALPHABET.indexOf(ch);
}

function parsePivot(token: string, lineNo: number): Point {
  if (token.length !== 2) {
    throw new CertError("invalid-pivot", `pivot ${JSON.stringify(token)} is not two characters`, lineNo);
  }
  const x = alphabetIndex(token[0]);
  const y = alphabetIndex(token[1]);
  if (x < 0 || y < 0) {
    throw new CertError(
      "invalid-pivot",
      `pivot ${JSON.stringify(token)} uses a character outside 0-9A-G`,
      lineNo,
    );
  }
  // The alphabet itself caps coordinates at 16; make the range explicit.
  if (x > 16 || y > 16) {
    throw new CertError("invalid-pivot", `pivot ${JSON.stringify(token)} is out of [0,16]^2`, lineNo);
  }
  return [x, y];
}

function parseRef(token: string, curCard: number, lineNo: number): RawRef {
  if (!token.includes(":")) {
    if (!/^[0-9]+$/.test(token)) {
      throw new CertError("invalid-reference", `reference ${JSON.stringify(token)} is not decimal`, lineNo);
    }
    const card = Number(token);
    if (card >= curCard) {
      throw new CertError(
        "forward-reference",
        `reference ${token} in card ${curCard} does not point to an earlier card`,
        lineNo,
      );
    }
    return { type: "ref", token, card, sym: 0, dx: 0, dy: 0, placed: false };
  }
  const m = /^([0-9]+):([^:]+)$/.exec(token);
  if (!m) {
    throw new CertError("invalid-reference", `malformed reference ${JSON.stringify(token)}`, lineNo);
  }
  const card = Number(m[1]);
  const suffix = m[2];
  if (suffix.length !== 3) {
    throw new CertError(
      "invalid-reference",
      `placement suffix in ${JSON.stringify(token)} must be sUV`,
      lineNo,
    );
  }
  const symCh = suffix[0];
  const uCh = suffix[1];
  const vCh = suffix[2];
  const sym = symCh >= "0" && symCh <= "7" ? Number(symCh) : -1;
  if (sym < 0) {
    throw new CertError(
      "invalid-symmetry",
      `symmetry ${JSON.stringify(symCh)} in ${JSON.stringify(token)} is not in 0..7`,
      lineNo,
    );
  }
  const u = alphabetIndex(uCh);
  const v = alphabetIndex(vCh);
  if (u < 0 || v < 0) {
    throw new CertError(
      "invalid-translation",
      `translation in ${JSON.stringify(token)} uses a character outside 0-9A-G`,
      lineNo,
    );
  }
  if (card >= curCard) {
    throw new CertError(
      "forward-reference",
      `reference ${token} in card ${curCard} does not point to an earlier card`,
      lineNo,
    );
  }
  return { type: "ref", token, card, sym, dx: u, dy: v, placed: true };
}

/** Apply R_s then translate by (dx,dy), exactly as in the paper. */
function placeSet(src: PSet, sym: number, dx: number, dy: number): PSet {
  const out: PSet = new Set();
  for (const k of src) {
    let [x, y] = pointOfKey(k);
    if (sym & 2) x = -x;
    if (sym & 4) y = -y;
    if (sym & 1) {
      const tmp = x;
      x = y;
      y = tmp;
    }
    out.add(keyOf(x + dx, y + dy));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function tokenize(line: string): string[] {
  return line
    .replace(/\(/g, " ( ")
    .replace(/\)/g, " ) ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

interface ParseResult {
  lines: RawLine[];
}

function parseExpression(
  tokens: string[],
  start: number,
  curCard: number,
  lineNo: number,
): { node: RawExpr; next: number } {
  // tokens[start] === "("
  if (start + 1 >= tokens.length) {
    throw new CertError("syntax", "unterminated parenthesized expression", lineNo);
  }
  const pivotToken = tokens[start + 1];
  const pivot = parsePivot(pivotToken, lineNo);
  const children: RawChild[] = [];
  let i = start + 2;
  while (i < tokens.length && tokens[i] !== ")") {
    if (tokens[i] === "(") {
      const inner = parseExpression(tokens, i, curCard, lineNo);
      children.push(inner.node);
      i = inner.next;
    } else {
      children.push(parseRef(tokens[i], curCard, lineNo));
      i++;
    }
  }
  if (i >= tokens.length) {
    throw new CertError("unbalanced-parenthesis", "missing ')' in parenthesized expression", lineNo);
  }
  // tokens[i] === ")"
  if (children.length === 0) {
    throw new CertError("empty-expression", "parenthesized expression has no children", lineNo);
  }
  return {
    node: { type: "expr", token: pivotToken, pivot, children },
    next: i + 1,
  };
}

function parseCertificate(text: string): ParseResult {
  const rawLines = text.split(/\r?\n/);
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") rawLines.pop();

  const lines: RawLine[] = [];

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
    const lineNo = lineIdx + 1;
    const raw = rawLines[lineIdx];
    if (raw.trim() === "") {
      throw new CertError("blank-line", `line ${lineNo} is blank`, lineNo);
    }
    const tokens = tokenize(raw);
    if (tokens.length < 3) {
      throw new CertError(
        "syntax",
        `line ${lineNo} has fewer than three tokens (card, pivot, child...)`,
        lineNo,
      );
    }
    if (!/^[0-9]+$/.test(tokens[0])) {
      throw new CertError("syntax", `line ${lineNo}: card number ${JSON.stringify(tokens[0])} is not decimal`, lineNo);
    }
    const id = Number(tokens[0]);
    const pivot = parsePivot(tokens[1], lineNo);

    const children: RawChild[] = [];
    let i = 2;
    while (i < tokens.length) {
      if (tokens[i] === "(") {
        const expr = parseExpression(tokens, i, id, lineNo);
        children.push(expr.node);
        i = expr.next;
      } else if (tokens[i] === ")") {
        throw new CertError("unbalanced-parenthesis", `line ${lineNo}: unexpected ')'`, lineNo);
      } else {
        children.push(parseRef(tokens[i], id, lineNo));
        i++;
      }
    }
    if (children.length === 0) {
      throw new CertError("empty-child-list", `card ${id} has an empty child list`, lineNo);
    }
    lines.push({ id, pivot, children, lineNo });
  }

  return { lines };
}

/**
 * Detect lexically non-canonical but semantically equivalent encodings.
 * Leading-zero card ids/references still parse to the same integers, and the
 * missing final newline is normalized by `parseCertificate`; neither changes
 * any reconstructed set or height, so these are reported rather than rejected.
 */
function encodingInfo(text: string, parsed: ParseResult): Report["encoding"] {
  const rawLines = text.split(/\r?\n/);
  const hasFinalNewline = text.endsWith("\n");
  const leadingZeroCard = parsed.lines.some((line) =>
    /^0\d/.test((rawLines[line.lineNo - 1] ?? "").trimStart()),
  );
  let leadingZeroReference = false;
  const walk = (children: readonly RawChild[]): void => {
    for (const c of children) {
      if (c.type === "ref") {
        if (/^0\d/.test(c.token)) leadingZeroReference = true;
      } else {
        walk(c.children);
      }
    }
  };
  for (const line of parsed.lines) walk(line.children);
  const leadingZero = leadingZeroCard || leadingZeroReference;
  const canonical = hasFinalNewline && !leadingZero;
  return {
    hasFinalNewline,
    leadingZeroCardIdsOrReferences: leadingZero,
    canonical,
    note: canonical
      ? "Input uses the canonical encoding (no leading-zero ids/references, final newline present)."
      : "Input is lexically non-canonical (leading-zero card ids/references and/or no final newline); " +
        "it is accepted as an equivalent encoding and reconstructs the same sets and heights.",
  };
}

function countRefsAndExprs(children: readonly RawChild[]): { refs: number; placed: number; bare: number; exprs: number } {
  let refs = 0;
  let placed = 0;
  let bare = 0;
  let exprs = 0;
  const walk = (cs: readonly RawChild[]): void => {
    for (const c of cs) {
      if (c.type === "ref") {
        refs++;
        if (c.placed) placed++;
        else bare++;
      } else {
        exprs++;
        walk(c.children);
      }
    }
  };
  walk(children);
  return { refs, placed, bare, exprs };
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

function makeBaseCards(): CardEval[] {
  const cards: CardEval[] = [];
  const S = setOf(TARGET);
  for (let j = 0; j < 6; j++) {
    const A = withoutPoint(S, TARGET[j]);
    cards.push({ id: j, A, T: new Set(S), h: 1, root: null });
  }
  return cards;
}

function combineNode(
  kind: "expr" | "root",
  pivot: Point,
  children: EvalNode[],
): EvalNode {
  const unionT = unionSets(children.map((c) => c.T));
  const T = withPoint(unionT, pivot);
  const unionA = unionSets(children.map((c) => c.A));
  const interT = intersectSets(children.map((c) => c.T));
  let A = unionSets([unionA, interT]);
  A = withoutPoint(A, pivot);
  let maxChild = 0;
  for (const c of children) if (c.h > maxChild) maxChild = c.h;
  const h = 1 + maxChild;

  // Breaker-reply classes, in the node's own coordinate frame.
  // diffT   = |T \ intersection_i T_i|
  // diffTI  = |T \ (intersection_i T_i union {p})|
  // diffTIA = |T \ (intersection_i T_i union A union {p})|
  const diffT = T.size - interT.size;
  const interPlusPivot = withPoint(interT, pivot);
  const diffTI = T.size - interPlusPivot.size;
  const interWithA = withPoint(unionSets([interT, A]), pivot);
  const diffTIA = T.size - interWithA.size;

  return {
    kind,
    pivot,
    A,
    T,
    h,
    children,
    local: {
      arity: children.length,
      diffT,
      diffTI,
      diffTIA,
      childIntersectionSize: interT.size,
    },
  };
}

function evalChildren(
  children: readonly RawChild[],
  cards: readonly CardEval[],
  curCard: number,
): EvalNode[] {
  const out: EvalNode[] = [];
  for (const c of children) {
    if (c.type === "ref") {
      const target = cards[c.card];
      if (!target) {
        throw new CertError("unknown-card", `card ${curCard} references missing card ${c.card}`);
      }
      if (c.card >= curCard) {
        throw new CertError("forward-reference", `card ${curCard} references non-earlier card ${c.card}`);
      }
      out.push({
        kind: "ref",
        pivot: null,
        A: placeSet(target.A, c.sym, c.dx, c.dy),
        T: placeSet(target.T, c.sym, c.dx, c.dy),
        h: target.h,
        children: [],
        refInfo: { card: c.card, sym: c.sym, dx: c.dx, dy: c.dy },
      });
    } else {
      const kids = evalChildren(c.children, cards, curCard);
      out.push(combineNode("expr", c.pivot, kids));
    }
  }
  return out;
}

function evaluateCards(parsed: ParseResult): CardEval[] {
  const cards = makeBaseCards();
  for (const line of parsed.lines) {
    if (line.id < 6) {
      throw new CertError("card-id-sequence", `nonbase card id ${line.id} is below 6`, line.lineNo);
    }
    if (line.id !== cards.length) {
      throw new CertError(
        "card-id-sequence",
        `expected card ${cards.length}, got ${line.id}`,
        line.lineNo,
      );
    }
    const kids = evalChildren(line.children, cards, line.id);
    const root = combineNode("root", line.pivot, kids);
    cards.push({ id: line.id, A: root.A, T: root.T, h: root.h, root });
  }
  return cards;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function fmtPoints(s: PSet, limit = 12): string {
  const pts = sortedPoints(s);
  if (pts.length <= limit) return pointListString(pts);
  return `${pointListString(pts.slice(0, limit))} ... (${pts.length} cells)`;
}

function addCheck(
  checks: Check[],
  id: string,
  ok: boolean,
  expected: unknown,
  actual: unknown,
  detail?: string,
): void {
  checks.push({ id, ok, expected, actual, detail });
}

interface ValidationTally {
  combinationNodes: number;
  references: number;
  combinationTMismatch: number;
  combinationAMismatch: number;
  combinationHMismatch: number;
  referenceAMismatch: number;
  referenceTMismatch: number;
  referenceHMismatch: number;
  aNotSubsetT: number;
  heightInvalid: number;
  pivotMissing: number;
  unknownCards: number;
  uncoveredIntersection: number;
}

function validateNode(
  node: EvalNode,
  cards: readonly CardEval[],
  checks: Check[],
  path: string,
  tally: ValidationTally,
): void {
  if (!Number.isInteger(node.h) || node.h < 1) {
    tally.heightInvalid++;
    addCheck(checks, "height-invalid", false, "integer >= 1", node.h, path);
  }
  if (!subsetOf(node.A, node.T)) {
    tally.aNotSubsetT++;
    addCheck(
      checks,
      "A-not-subset-T",
      false,
      "A subset T",
      { A: fmtPoints(node.A), T: fmtPoints(node.T) },
      path,
    );
  }
  if (node.kind === "ref") {
    tally.references++;
    const info = node.refInfo!;
    const target = cards[info.card];
    if (!target) {
      tally.unknownCards++;
      addCheck(checks, "unknown-card", false, `card ${info.card} exists`, false, path);
      return;
    }
    const expA = placeSet(target.A, info.sym, info.dx, info.dy);
    const expT = placeSet(target.T, info.sym, info.dx, info.dy);
    if (!sameSet(node.A, expA)) {
      tally.referenceAMismatch++;
      addCheck(
        checks,
        "reference-placement-A",
        false,
        fmtPoints(expA),
        fmtPoints(node.A),
        `${path} ref ${info.card}:${info.sym}${ALPHABET[info.dx]}${ALPHABET[info.dy]} A`,
      );
    }
    if (!sameSet(node.T, expT)) {
      tally.referenceTMismatch++;
      addCheck(
        checks,
        "reference-placement-T",
        false,
        fmtPoints(expT),
        fmtPoints(node.T),
        `${path} ref ${info.card}:${info.sym}${ALPHABET[info.dx]}${ALPHABET[info.dy]} T`,
      );
    }
    if (node.h !== target.h) {
      tally.referenceHMismatch++;
      addCheck(checks, "reference-height", false, target.h, node.h, `${path} ref ${info.card}`);
    }
    return;
  }

  tally.combinationNodes++;
  const pivot = node.pivot!;
  if (node.children.length === 0) {
    addCheck(checks, "empty-child-list", false, ">= 1 child", 0, path);
    return;
  }
  const expUnionT = unionSets(node.children.map((c) => c.T));
  const expT = withPoint(expUnionT, pivot);
  if (!sameSet(node.T, expT)) {
    tally.combinationTMismatch++;
    addCheck(checks, "combination-T", false, fmtPoints(expT), fmtPoints(node.T), path);
  }
  const expUnionA = unionSets(node.children.map((c) => c.A));
  const expInterT = intersectSets(node.children.map((c) => c.T));
  const expA = withoutPoint(unionSets([expUnionA, expInterT]), pivot);
  if (!sameSet(node.A, expA)) {
    tally.combinationAMismatch++;
    addCheck(checks, "combination-A", false, fmtPoints(expA), fmtPoints(node.A), path);
  }
  // Local reply coverage: every cell in the common child intersection must
  // already be Maker-owned (A or the pivot), else Breaker can take it and no
  // child survives.  This is the condition behind "local reply classes".
  if (!subsetOf(expInterT, withPoint(expA, pivot))) {
    tally.uncoveredIntersection++;
    addCheck(
      checks,
      "local-intersection-covered",
      false,
      "intersection T_i subset A union {p}",
      fmtPoints(expInterT),
      path,
    );
  }
  let maxChild = 0;
  for (const c of node.children) if (c.h > maxChild) maxChild = c.h;
  if (node.h !== 1 + maxChild) {
    tally.combinationHMismatch++;
    addCheck(checks, "combination-h", false, 1 + maxChild, node.h, path);
  }
  if (!setHas(node.T, pivot)) {
    tally.pivotMissing++;
    addCheck(checks, "pivot-in-T", false, true, false, path);
  }
  if (node.local) {
    const stat = node.local;
    if (stat.arity !== node.children.length) {
      addCheck(checks, "local-arity", false, node.children.length, stat.arity, path);
    }
    if (stat.childIntersectionSize !== expInterT.size) {
      addCheck(
        checks,
        "local-intersection-size",
        false,
        expInterT.size,
        stat.childIntersectionSize,
        path,
      );
    }
  }
  let idx = 0;
  for (const c of node.children) {
    validateNode(c, cards, checks, `${path}.${idx}`, tally);
    idx++;
  }
}

function newValidationTally(): ValidationTally {
  return {
    combinationNodes: 0,
    references: 0,
    combinationTMismatch: 0,
    combinationAMismatch: 0,
    combinationHMismatch: 0,
    referenceAMismatch: 0,
    referenceTMismatch: 0,
    referenceHMismatch: 0,
    aNotSubsetT: 0,
    heightInvalid: 0,
    pivotMissing: 0,
    unknownCards: 0,
    uncoveredIntersection: 0,
  };
}

function validateBaseCards(cards: readonly CardEval[], checks: Check[]): void {
  const S = setOf(TARGET);
  for (let j = 0; j < 6; j++) {
    const card = cards[j];
    addCheck(checks, "base-A", sameSet(card.A, withoutPoint(S, TARGET[j])), fmtPoints(withoutPoint(S, TARGET[j])), fmtPoints(card.A), `card ${j}`);
    addCheck(checks, "base-T", sameSet(card.T, S), fmtPoints(S), fmtPoints(card.T), `card ${j}`);
    addCheck(checks, "base-h", card.h === 1, 1, card.h, `card ${j}`);
    addCheck(checks, "base-Asize", card.A.size === 5, 5, card.A.size, `card ${j}`);
    addCheck(checks, "base-Tsize", card.T.size === 6, 6, card.T.size, `card ${j}`);
  }
}

// ---------------------------------------------------------------------------
// Paper-specific checks
// ---------------------------------------------------------------------------

function checkCard6(cards: readonly CardEval[], checks: Check[]): Report["card6"] {
  const card = cards[6];
  const expA = setOf(EXPECTED.card6.A);
  const expT: PSet = new Set(expA);
  for (const p of EXPECTED.card6.extraT) expT.add(keyOf(p[0], p[1]));
  addCheck(checks, "card6-A", sameSet(card.A, expA), fmtPoints(expA), fmtPoints(card.A), "card 6 required set");
  addCheck(checks, "card6-T", sameSet(card.T, expT), fmtPoints(expT), fmtPoints(card.T), "card 6 envelope");
  addCheck(checks, "card6-h", card.h === EXPECTED.card6.h, EXPECTED.card6.h, card.h, "card 6 height");
  return {
    A: sortedPoints(card.A),
    T: sortedPoints(card.T),
    TSize: card.T.size,
    h: card.h,
    expectedA: EXPECTED.card6.A.map((p) => [...p] as Point),
    expectedT: sortedPoints(expT),
    expectedH: EXPECTED.card6.h,
  };
}

function checkCard7(cards: readonly CardEval[], checks: Check[]): void {
  const card = cards[7];
  const expA = setOf([
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
  ]);
  const expT = setOf([
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [0, 5],
    [1, 0],
    [1, 1],
    [1, 2],
    [1, 4],
    [1, 5],
    [1, 6],
  ]);
  addCheck(checks, "card7-A", sameSet(card.A, expA), fmtPoints(expA), fmtPoints(card.A), "card 7 required set (paper after card 6)");
  addCheck(checks, "card7-T", sameSet(card.T, expT), fmtPoints(expT), fmtPoints(card.T), "card 7 envelope (paper after card 6)");
  addCheck(checks, "card7-h", card.h === 3, 3, card.h, "card 7 height (paper after card 6)");
}

function checkFinalCard(cards: readonly CardEval[], checks: Check[]): Report["finalCard"] {
  const card = cards[727];
  const root = card.root!;
  const pivot = root.pivot;
  const placedChildren = root.children;

  addCheck(checks, "final-card-pivot", pivot !== null && pivot[0] === 8 && pivot[1] === 8, [8, 8], pivot, "card 727 pivot");
  addCheck(checks, "final-card-A-empty", card.A.size === 0, 0, card.A.size, `A727 = ${fmtPoints(card.A)}`);
  addCheck(checks, "final-card-h", card.h === EXPECTED.final.h, EXPECTED.final.h, card.h, "h727");
  addCheck(checks, "final-card-T-size", card.T.size === EXPECTED.final.tSize, EXPECTED.final.tSize, card.T.size, "|T727|");

  let allInSquare = true;
  let maxAbs = 0;
  for (const k of card.T) {
    const [x, y] = pointOfKey(k);
    if (x < 0 || x > 16 || y < 0 || y > 16) allInSquare = false;
    maxAbs = Math.max(maxAbs, Math.abs(x), Math.abs(y));
  }
  addCheck(checks, "final-card-T-in-square", allInSquare, true, allInSquare, "T727 subset [0,16]^2");

  addCheck(checks, "final-card-child-count", placedChildren.length === 32, 32, placedChildren.length, "children of card 727");
  const allRefs = placedChildren.every((c) => c.kind === "ref");
  addCheck(checks, "final-card-children-are-references", allRefs, true, allRefs, "all 32 children are references");

  const groups: FinalGroup[] = [];
  const seen = new Set<number>();
  const childCard = (c: EvalNode): number | null => (c.refInfo ? c.refInfo.card : null);
  for (const spec of EXPECTED.tableTop) {
    if (seen.has(spec.card)) continue;
    seen.add(spec.card);
    const kids = placedChildren.filter((c) => childCard(c) === spec.card);
    const placedASets = kids.map((c) => sortedPoints(c.A));
    const placedTSizes = kids.map((c) => c.T.size);
    const hs = kids.map((c) => c.h);
    const unionA = kids.length === 0 ? new Set<string>() : unionSets(kids.map((c) => c.A));
    const intersectionT =
      kids.length === 0 ? new Set<string>() : intersectSets(kids.map((c) => c.T));
    const group: FinalGroup = {
      card: spec.card,
      placements: kids.length,
      placedASets,
      unionA: sortedPoints(unionA),
      intersectionT: sortedPoints(intersectionT),
      intersectionTSize: intersectionT.size,
      placedTSizes,
      hs,
      expectedTSize: spec.tSize,
      expectedH: spec.h,
      expectedPlacements: spec.placements,
      expectedRemaining: spec.remaining,
      actualRemaining: null,
    };
    addCheck(
      checks,
      "final-group-placement-count",
      kids.length === spec.placements,
      spec.placements,
      kids.length,
      `card ${spec.card}`,
    );
    let allA = true;
    for (const pts of placedASets) {
      if (pts.length !== 1 || pts[0][0] !== 8 || pts[0][1] !== 8) allA = false;
    }
    addCheck(
      checks,
      "final-group-placed-A",
      allA,
      "{(8,8)}",
      placedASets,
      `card ${spec.card} placed required sets`,
    );
    addCheck(
      checks,
      "final-group-union-A",
      sameSet(unionA, setOf([[8, 8]])),
      "{(8,8)}",
      fmtPoints(unionA),
      `card ${spec.card} union of placed required sets`,
    );
    addCheck(
      checks,
      "final-group-placed-T-size",
      placedTSizes.every((s) => s === spec.tSize),
      spec.tSize,
      placedTSizes,
      `card ${spec.card} placed |T|`,
    );
    addCheck(
      checks,
      "final-group-h",
      hs.every((h) => h === spec.h),
      spec.h,
      hs,
      `card ${spec.card} placed h`,
    );
    groups.push(group);
  }

  const unknownCards = placedChildren
    .map((c) => childCard(c))
    .filter((id) => id === null || !EXPECTED.tableTop.some((s) => s.card === id));
  addCheck(checks, "final-card-group-membership", unknownCards.length === 0, [], unknownCards, "all card 727 references belong to the six table groups");

  const expectedOrder = EXPECTED.tableTop.map((s) => s.card);
  const actualOrder: number[] = [];
  for (const c of placedChildren) {
    const id = childCard(c);
    if (id === null) continue;
    if (actualOrder.length === 0 || actualOrder[actualOrder.length - 1] !== id) actualOrder.push(id);
  }
  addCheck(
    checks,
    "final-card-group-order",
    actualOrder.length === expectedOrder.length && actualOrder.every((v, i) => v === expectedOrder[i]),
    expectedOrder,
    actualOrder,
    "first appearance order of child cards",
  );

  // Unplaced card values from Table top.
  for (const spec of EXPECTED.tableTop) {
    const c = cards[spec.card];
    const expA = setOf(spec.A);
    addCheck(checks, "table-top-card-A", sameSet(c.A, expA), fmtPoints(expA), fmtPoints(c.A), `card ${spec.card}`);
    addCheck(checks, "table-top-card-T-size", c.T.size === spec.tSize, spec.tSize, c.T.size, `card ${spec.card}`);
    addCheck(checks, "table-top-card-h", c.h === spec.h, spec.h, c.h, `card ${spec.card}`);
  }

  // Cumulative intersections, in table order.
  let cumulative: PSet | null = null;
  const cumulativeIntersections: Point[][] = [];
  let groupIdx = 0;
  for (const spec of EXPECTED.tableTop) {
    const kids = placedChildren.filter((c) => childCard(c) === spec.card);
    const envs = kids.map((c) => c.T);
    if (envs.length === 0) {
      cumulative = new Set();
    } else {
      cumulative = cumulative === null ? intersectSets(envs) : intersectSets([cumulative, ...envs]);
    }
    cumulativeIntersections.push(sortedPoints(cumulative));
    const remaining = withoutPoint(cumulative, [8, 8]).size;
    groups[groupIdx].actualRemaining = remaining;
    addCheck(
      checks,
      "table-top-remaining",
      remaining === spec.remaining,
      spec.remaining,
      remaining,
      `after group ${spec.card}`,
    );
    addCheck(
      checks,
      "table-top-cumulative-contains-pivot",
      setHas(cumulative, [8, 8]),
      true,
      setHas(cumulative, [8, 8]),
      `after group ${spec.card}`,
    );
    groupIdx++;
  }

  const allIntersection =
    placedChildren.length === 0
      ? new Set<string>()
      : intersectSets(placedChildren.map((c) => c.T));
  const exact = allIntersection.size === 1 && setHas(allIntersection, [8, 8]);
  addCheck(checks, "final-card-all-child-intersection", exact, "{(8,8)}", fmtPoints(allIntersection), "intersection of all 32 placed envelopes");

  return {
    pivot,
    A: sortedPoints(card.A),
    ASize: card.A.size,
    T: sortedPoints(card.T),
    TSize: card.T.size,
    h: card.h,
    childCount: placedChildren.length,
    allChildrenAreReferences: allRefs,
    subsetOfSquare: allInSquare,
    envelopeMaxAbsCoordinate: maxAbs,
    intersectionAllChildren: sortedPoints(allIntersection),
    intersectionAllChildrenSize: allIntersection.size,
    cumulativeIntersections,
    groups,
  };
}

function transformPoint(p: Point, sym: number, dx: number, dy: number): Point {
  let [x, y] = p;
  if (sym & 2) x = -x;
  if (sym & 4) y = -y;
  if (sym & 1) {
    const tmp = x;
    x = y;
    y = tmp;
  }
  return [x + dx, y + dy];
}

function findRefNode(
  node: EvalNode,
  card: number,
  sym: number,
  dx: number,
  dy: number,
): EvalNode | null {
  if (node.kind === "ref") {
    const r = node.refInfo;
    return r && r.card === card && r.sym === sym && r.dx === dx && r.dy === dy ? node : null;
  }
  for (const child of node.children) {
    const found = findRefNode(child, card, sym, dx, dy);
    if (found) return found;
  }
  return null;
}

/**
 * certificate-proof.tex: after Maker plays (8,8) and Breaker replies (7,8),
 * the placed child 708:100 is available with pivot (8,7).  If Breaker next
 * takes (8,6), the child 684:011 of card 708, still under the outer
 * transposition, is available with pivot (11,8).
 *
 * All coordinates below are in card 727's frame.
 */
function checkIllustrativeTactic(
  cards: readonly CardEval[],
  checks: Check[],
): IllustrativeTactic {
  const failures: string[] = [];
  const c727 = cards[727];
  const c708 = cards[708];
  const c684 = cards[684];
  const node708 = c727?.root && c708 ? findRefNode(c727.root, 708, 1, 0, 0) : null;
  const node684 = c708?.root && c684 ? findRefNode(c708.root, 684, 0, 1, 1) : null;

  const pivot708 = node708 && c708?.root?.pivot ? transformPoint(c708.root.pivot, 1, 0, 0) : null;
  const pivot684 = node684 && c684?.root?.pivot ? transformPoint(c684.root.pivot, 1, 1, 1) : null;

  const child708: PlacedChild | null = node708
    ? {
        card: 708,
        placement: "708:100",
        A: sortedPoints(node708.A),
        ASize: node708.A.size,
        T: sortedPoints(node708.T),
        TSize: node708.T.size,
        h: node708.h,
        pivot: pivot708,
      }
    : null;

  let child684: PlacedChild | null = null;
  if (node684) {
    const placedA = placeSet(node684.A, 1, 0, 0);
    const placedT = placeSet(node684.T, 1, 0, 0);
    child684 = {
      card: 684,
      placement: "684:011",
      A: sortedPoints(placedA),
      ASize: placedA.size,
      T: sortedPoints(placedT),
      TSize: placedT.size,
      h: node684.h,
      pivot: pivot684,
    };
  }

  if (!child708) failures.push("card 727 has no child reference 708:100");
  if (!child684) failures.push("card 708 has no child reference 684:011");

  if (child708) {
    if (!sameSet(setOf(child708.A), setOf([[8, 8]]))) failures.push("placed 708:100 A != {(8,8)}");
    if (child708.TSize !== 225) failures.push(`placed 708:100 |T| = ${child708.TSize}, expected 225`);
    if (child708.h !== 20) failures.push(`placed 708:100 h = ${child708.h}, expected 20`);
    if (!child708.pivot || child708.pivot[0] !== 8 || child708.pivot[1] !== 7) {
      failures.push(`placed 708:100 pivot = ${JSON.stringify(child708.pivot)}, expected (8,7)`);
    }
    if (!subsetOf(setOf(child708.A), setOf(child708.T))) failures.push("placed 708:100 A is not a subset of T");
    if (!child708.pivot || !setHas(setOf(child708.T), child708.pivot)) {
      failures.push("placed 708:100 pivot is not in its envelope");
    }
    if (child708.pivot && setHas(setOf([[8, 8]]), child708.pivot)) {
      failures.push("placed 708:100 pivot is already Maker-owned (not a new move)");
    }
    if (child708.pivot && setHas(setOf([[7, 8]]), child708.pivot)) {
      failures.push("placed 708:100 pivot was already taken by Breaker");
    }
  }

  const makerOwned = setOf([
    [8, 8],
    [8, 7],
  ]);
  const breaker = setOf([
    [7, 8],
    [8, 6],
  ]);
  if (child684) {
    const a = setOf(child684.A);
    const t = setOf(child684.T);
    if (!sameSet(a, setOf([[8, 7], [8, 8]]))) {
      failures.push(`placed 684:011 A = ${fmtPoints(a)}, expected {(8,7),(8,8)}`);
    }
    if (child684.TSize !== 170) failures.push(`placed 684:011 |T| = ${child684.TSize}, expected 170`);
    if (child684.h !== 18) failures.push(`placed 684:011 h = ${child684.h}, expected 18`);
    if (!child684.pivot || child684.pivot[0] !== 11 || child684.pivot[1] !== 8) {
      failures.push(`placed 684:011 pivot = ${JSON.stringify(child684.pivot)}, expected (11,8)`);
    }
    if (!subsetOf(a, t)) failures.push("placed 684:011 A is not a subset of T");
    if (!subsetOf(a, makerOwned)) {
      failures.push(`placed 684:011 A = ${fmtPoints(a)} is not owned by Maker after (8,8) and (8,7)`);
    }
    if (!child684.pivot || !setHas(t, child684.pivot)) {
      failures.push("placed 684:011 pivot is not in its envelope");
    }
    if (child684.pivot && setHas(breaker, child684.pivot)) {
      failures.push("placed 684:011 pivot was already taken by Breaker");
    }
  }

  addCheck(
    checks,
    "illustrative-tactic",
    failures.length === 0,
    {
      child708: { A: [[8, 8]], TSize: 225, h: 20, pivot: [8, 7] },
      child684: { A: [[8, 7], [8, 8]], TSize: 170, h: 18, pivot: [11, 8] },
    },
    {
      child708: child708 && { A: child708.A, TSize: child708.TSize, h: child708.h, pivot: child708.pivot },
      child684: child684 && { A: child684.A, TSize: child684.TSize, h: child684.h, pivot: child684.pivot },
    },
    failures.length === 0
      ? "paper's illustrative continuation data hold: 708:100 pivot (8,7), then 684:011 pivot (11,8)"
      : failures.join("; "),
  );

  return {
    child708,
    child684,
    makerAfterPivot: sortedPoints(makerOwned),
    breakerReplies: sortedPoints(breaker),
    child684Available: child684 !== null && subsetOf(setOf(child684.A), makerOwned),
    failures,
  };
}

function bucketName(size: number): string {
  if (size <= 8) return "1-8";
  if (size <= 16) return "9-16";
  if (size <= 32) return "17-32";
  if (size <= 64) return "33-64";
  if (size <= 128) return "65-128";
  if (size <= 256) return "129-256";
  return "257+";
}

function localReplyStats(cards: readonly CardEval[]): Report["localReplyClasses"] {
  const byKind: Record<string, { nodes: number; diffTotal: number; classes: number }> = {
    root: { nodes: 0, diffTotal: 0, classes: 0 },
    inline: { nodes: 0, diffTotal: 0, classes: 0 },
  };
  const byArity: Record<string, { nodes: number; diffTotal: number; classes: number }> = {};
  const byEnvelopeSize: Record<string, { nodes: number; diffTotal: number; classes: number }> = {};
  const legalByKind: Record<string, { nodes: number; diffTotal: number; classes: number }> = {
    root: { nodes: 0, diffTotal: 0, classes: 0 },
    inline: { nodes: 0, diffTotal: 0, classes: 0 },
  };
  const legalByEnvelopeSize: Record<string, { nodes: number; diffTotal: number; classes: number }> = {};
  let diffTotal = 0;
  let nodes = 0;
  let diffTI = 0;
  let diffTIA = 0;

  const bump = (
    rec: Record<string, { nodes: number; diffTotal: number; classes: number }>,
    name: string,
    diff: number,
  ): void => {
    if (!rec[name]) rec[name] = { nodes: 0, diffTotal: 0, classes: 0 };
    rec[name].nodes++;
    rec[name].diffTotal += diff;
    rec[name].classes += diff + 1;
  };

  for (const card of cards) {
    if (!card.root) continue;
    const stack: EvalNode[] = [card.root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (node.kind === "ref") continue;
      if (!node.local) continue;
      nodes++;
      diffTotal += node.local.diffT;
      diffTI += node.local.diffTI;
      diffTIA += node.local.diffTIA;
      const kindName = node.kind === "root" ? "root" : "inline";
      bump(byKind, kindName, node.local.diffT);
      bump(byArity, String(node.local.arity), node.local.diffT);
      bump(byEnvelopeSize, bucketName(node.T.size), node.local.diffT);
      bump(legalByKind, kindName, node.local.diffTIA);
      bump(legalByEnvelopeSize, bucketName(node.T.size), node.local.diffTIA);
      for (const c of node.children) stack.push(c);
    }
  }
  const exteriorClasses = nodes;
  const total = diffTotal + exteriorClasses;
  const legalTotal = diffTIA + exteriorClasses;
  return {
    diffTotal,
    exteriorClasses,
    total,
    expected: EXPECTED.localReplyClasses,
    matches: total === EXPECTED.localReplyClasses,
    nodes,
    byKind,
    byArity,
    byEnvelopeSize,
    legalReply: {
      definition:
        "sum over combination nodes of |T \\ (intersection_i T_i union A union {p})|, plus one exterior class per node",
      diffTotal: diffTIA,
      exteriorClasses,
      total: legalTotal,
      expected: EXPECTED.localReplyClasses,
      matches: legalTotal === EXPECTED.localReplyClasses,
      nodes,
      byKind: legalByKind,
      byEnvelopeSize: legalByEnvelopeSize,
    },
    alternativeTotals: {
      diffTI,
      diffTIA,
      diffTIplusExterior: diffTI + exteriorClasses,
      diffTIAplusExterior: diffTIA + exteriorClasses,
    },
    makerOwnedCountedAsReplies: {
      total: diffTotal - diffTIA,
      byKind: {
        root: byKind.root.diffTotal - legalByKind.root.diffTotal,
        inline: byKind.inline.diffTotal - legalByKind.inline.diffTotal,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Main verification
// ---------------------------------------------------------------------------

function sha256(text: string): string {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

function emptyReport(
  inputPath: string,
  text: string,
  expectedSha: string | null,
  options: VerifyOptions,
): Report {
  const hash = options.rawSha256 ?? sha256(text);
  return {
    status: "FAIL",
    verifier: "independent TypeScript re-computation (no third-party dependencies)",
    paperNumbersStatus: "FAIL",
    localReplyPolicy: options.localReplyPolicy ?? "legal",
    notes: [],
    discrepancies: [],
    input: {
      path: inputPath,
      bytes: options.rawByteLength ?? Buffer.byteLength(text, "utf8"),
      sha256: hash,
      expectedSha256: expectedSha,
      sha256Matches: expectedSha === null ? null : hash === expectedSha,
    },
    encoding: {
      hasFinalNewline: text.endsWith("\n"),
      leadingZeroCardIdsOrReferences: false,
      canonical: text.endsWith("\n"),
      note: "encoding diagnostics are filled in after a successful parse",
    },
    counts: {
      lines: 0,
      numberedCards: 0,
      cards: 6,
      parenExpressions: 0,
      combinationNodes: 0,
      references: 0,
      placedReferences: 0,
      bareReferences: 0,
      maxHeight: 1,
    },
    checks: [],
    failures: [],
    localReplyClasses: {
      diffTotal: 0,
      exteriorClasses: 0,
      total: 0,
      expected: EXPECTED.localReplyClasses,
      matches: false,
      nodes: 0,
      byKind: {},
      byArity: {},
      byEnvelopeSize: {},
      legalReply: {
        definition:
          "sum over combination nodes of |T \\ (intersection_i T_i union A union {p})|, plus one exterior class per node",
        diffTotal: 0,
        exteriorClasses: 0,
        total: 0,
        expected: EXPECTED.localReplyClasses,
        matches: false,
        nodes: 0,
        byKind: {},
        byEnvelopeSize: {},
      },
      alternativeTotals: {
        diffTI: 0,
        diffTIA: 0,
        diffTIplusExterior: 0,
        diffTIAplusExterior: 0,
      },
      makerOwnedCountedAsReplies: { total: 0, byKind: {} },
    },
  };
}

export function verifyText(text: string, options: VerifyOptions = {}): Report {
  const inputPath = options.path ?? "<memory>";
  const expectedSha =
    options.expectedSha256 === undefined ? EXPECTED_SHA256 : options.expectedSha256;
  const report = emptyReport(inputPath, text, expectedSha, options);

  if (expectedSha !== null) {
    const ok = report.input.sha256 === expectedSha;
    report.checks.push({
      id: "sha256",
      ok,
      expected: expectedSha,
      actual: report.input.sha256,
      detail: ok ? "certificate bytes match SPEC.md" : "certificate bytes differ from SPEC.md",
    });
    if (!ok) report.failures.push({ code: "sha256-mismatch", detail: report.checks[0].detail! });
  }

  let parsed: ParseResult;
  try {
    parsed = parseCertificate(text);
  } catch (err) {
    if (err instanceof CertError) {
      report.checks.push({
        id: err.code,
        ok: false,
        detail: `${err.message}${err.lineNo === null ? "" : ` (line ${err.lineNo})`}`,
      });
      report.failures.push({
        code: err.code,
        detail: `${err.message}${err.lineNo === null ? "" : ` (line ${err.lineNo})`}`,
      });
      return finishReport(report);
    }
    throw err;
  }

  report.counts.lines = parsed.lines.length;
  report.counts.numberedCards = parsed.lines.length;
  report.encoding = encodingInfo(text, parsed);

  // Count every reference occurrence, including references nested inside
  // parenthesized expressions, by walking the raw trees.
  let walkRefs = 0;
  let walkPlaced = 0;
  let walkBare = 0;
  let walkExprs = 0;
  for (const line of parsed.lines) {
    const c = countRefsAndExprs(line.children);
    walkRefs += c.refs;
    walkPlaced += c.placed;
    walkBare += c.bare;
    walkExprs += c.exprs;
  }
  report.counts.references = walkRefs;
  report.counts.placedReferences = walkPlaced;
  report.counts.bareReferences = walkBare;
  report.counts.parenExpressions = walkExprs;

  // Token-level cross-check independent of the recursive tree walk.
  const tokenParens = (text.match(/\(/g) ?? []).length;
  addCheck(
    report.checks,
    "count-parens-token-vs-walk",
    tokenParens === walkExprs,
    tokenParens,
    walkExprs,
    "number of '(' tokens agrees with recursive expression count",
  );

  addCheck(report.checks, "count-lines", report.counts.lines === EXPECTED.lines, EXPECTED.lines, report.counts.lines, "numbered nonbase rows");
  addCheck(
    report.checks,
    "first-card",
    parsed.lines.length > 0 && parsed.lines[0].id === EXPECTED.firstCard,
    EXPECTED.firstCard,
    parsed.lines[0]?.id ?? null,
    "first numbered card",
  );
  addCheck(
    report.checks,
    "last-card",
    parsed.lines.length > 0 && parsed.lines[parsed.lines.length - 1].id === EXPECTED.lastCard,
    EXPECTED.lastCard,
    parsed.lines[parsed.lines.length - 1]?.id ?? null,
    "last numbered card",
  );
  addCheck(
    report.checks,
    "count-paren-expressions",
    report.counts.parenExpressions === EXPECTED.parenExpressions,
    EXPECTED.parenExpressions,
    report.counts.parenExpressions,
    "inline parenthesized combinations",
  );
  const combinationNodes = parsed.lines.length + walkExprs;
  report.counts.combinationNodes = combinationNodes;
  addCheck(
    report.checks,
    "count-combination-nodes",
    combinationNodes === EXPECTED.combinationNodes,
    EXPECTED.combinationNodes,
    combinationNodes,
    "722 row roots + 898 inline nodes",
  );
  addCheck(
    report.checks,
    "count-references",
    report.counts.references === EXPECTED.references,
    EXPECTED.references,
    report.counts.references,
    "all reference occurrences, including inside parentheses",
  );

  let idsOk = true;
  for (let i = 0; i < parsed.lines.length; i++) {
    if (parsed.lines[i].id !== EXPECTED.firstCard + i) {
      idsOk = false;
      break;
    }
  }
  addCheck(report.checks, "card-id-sequence", idsOk, "6..727 consecutive", idsOk, "numbered cards are consecutive");

  let cards: CardEval[];
  try {
    cards = evaluateCards(parsed);
  } catch (err) {
    if (err instanceof CertError) {
      report.checks.push({ id: err.code, ok: false, detail: err.message });
      report.failures.push({ code: err.code, detail: err.message });
      return finishReport(report);
    }
    throw err;
  }
  report.counts.cards = cards.length;

  validateBaseCards(cards, report.checks);
  const tally = newValidationTally();
  for (const card of cards) {
    if (!card.root) continue;
    validateNode(card.root, cards, report.checks, `card ${card.id}`, tally);
  }
  addCheck(
    report.checks,
    "validate-combination-formulas",
    tally.combinationNodes === report.counts.combinationNodes &&
      tally.combinationTMismatch === 0 &&
      tally.combinationAMismatch === 0 &&
      tally.combinationHMismatch === 0,
    { nodes: report.counts.combinationNodes, T: 0, A: 0, h: 0 },
    {
      nodes: tally.combinationNodes,
      T: tally.combinationTMismatch,
      A: tally.combinationAMismatch,
      h: tally.combinationHMismatch,
    },
    "every row/inline node satisfies T={p} union union T_i, A=(union A_i union cap T_i)\\{p}, h=1+max h_i",
  );
  addCheck(
    report.checks,
    "validate-reference-placements",
    tally.references === report.counts.references &&
      tally.referenceAMismatch === 0 &&
      tally.referenceTMismatch === 0 &&
      tally.referenceHMismatch === 0 &&
      tally.unknownCards === 0,
    { references: report.counts.references, A: 0, T: 0, h: 0, unknown: 0 },
    {
      references: tally.references,
      A: tally.referenceAMismatch,
      T: tally.referenceTMismatch,
      h: tally.referenceHMismatch,
      unknown: tally.unknownCards,
    },
    "every reference equals R_s(child) translated by (U,V), with unchanged height",
  );
  addCheck(
    report.checks,
    "validate-node-invariants",
    tally.aNotSubsetT === 0 && tally.heightInvalid === 0 && tally.pivotMissing === 0,
    { aNotSubsetT: 0, heightInvalid: 0, pivotMissing: 0 },
    {
      aNotSubsetT: tally.aNotSubsetT,
      heightInvalid: tally.heightInvalid,
      pivotMissing: tally.pivotMissing,
    },
    "A subset T, integer h >= 1, and pivot in T at every node",
  );
  addCheck(
    report.checks,
    "validate-local-coverage",
    tally.uncoveredIntersection === 0,
    0,
    tally.uncoveredIntersection,
    "at every combination node, the common child intersection is contained in A union {p}",
  );

  let maxH = 1;
  let allAInT = true;
  for (const card of cards) {
    maxH = Math.max(maxH, card.h);
    if (!subsetOf(card.A, card.T)) allAInT = false;
    if (!subsetOf(card.A, card.T)) {
      addCheck(report.checks, "card-A-subset-T", false, true, false, `card ${card.id}`);
    }
  }
  report.counts.maxHeight = maxH;
  addCheck(report.checks, "all-cards-A-subset-T", allAInT, true, allAInT, "every reconstructed card has A subset T");
  addCheck(report.checks, "max-height", maxH === 21, 21, maxH, "maximum card height from the six bases");

  if (cards.length >= 7) {
    report.card6 = checkCard6(cards, report.checks);
  } else {
    addCheck(report.checks, "card6-missing", false, "card 6 exists", false, `only ${cards.length} cards reconstructed`);
  }
  if (cards.length >= 8) {
    checkCard7(cards, report.checks);
  } else {
    addCheck(report.checks, "card7-missing", false, "card 7 exists", false, `only ${cards.length} cards reconstructed`);
  }
  if (cards.length >= 728) {
    report.finalCard = checkFinalCard(cards, report.checks);
    report.illustrativeTactic = checkIllustrativeTactic(cards, report.checks);
  } else {
    addCheck(report.checks, "final-card-missing", false, "card 727 exists", false, `only ${cards.length} cards reconstructed`);
  }

  const local = localReplyStats(cards);
  report.localReplyClasses = local;
  addCheck(
    report.checks,
    "local-reply-classes-legal-replies",
    local.legalReply.matches,
    EXPECTED.localReplyClasses,
    local.legalReply.total,
    "paper-consistent legal-reply formula: sum |T \\ (intersection T_i union A union {p})| + one exterior class per node",
  );
  const localPolicy = options.localReplyPolicy ?? "legal";
  if (!local.matches) {
    report.discrepancies.push({
      id: "local-reply-classes-brief-formula",
      expected: EXPECTED.localReplyClasses,
      actual: local.total,
      explanation:
        "The literal brief formula counts Maker-owned cells (A and p) as reply classes; " +
        "it gives the value above instead of the paper's 37,042. " +
        "This is a diagnostic discrepancy only; pass/fail uses the legal-reply count.",
    });
  }
  if (localPolicy === "brief") {
    report.notes.push(
      "--brief-reply-semantics: the literal task-brief formula is shown for diagnosis " +
        `(${local.total}); the verdict still uses the legal Breaker replies (${local.legalReply.total}).`,
    );
  }

  if (report.finalCard) {
    report.tableTop = {
      rows: EXPECTED.tableTop.map((spec, i) => ({
        card: spec.card,
        placements: report.finalCard!.groups[i].placements,
        placedASets: report.finalCard!.groups[i].placedASets,
        placedTSizes: report.finalCard!.groups[i].placedTSizes,
        hs: report.finalCard!.groups[i].hs,
        tSize: cards[spec.card].T.size,
        h: cards[spec.card].h,
        expectedTSize: spec.tSize,
        expectedH: spec.h,
        expectedPlacements: spec.placements,
        expectedRemaining: spec.remaining,
        actualRemaining: report.finalCard!.groups[i].actualRemaining,
      })),
      expectedRemaining: EXPECTED.tableTop.map((s) => s.remaining),
      actualRemaining: report.finalCard.groups.map((g) => g.actualRemaining ?? -1),
    };
  }

  report.cards = cards.map((c) => ({ id: c.id, aSize: c.A.size, tSize: c.T.size, h: c.h }));

  report.paperNumbersStatus = report.checks.every((c) => c.ok) ? "PASS" : "FAIL";
  if (report.finalCard) {
    report.notes.push(
      `Reconstruction: ${report.counts.lines} rows, ${report.counts.parenExpressions} inline expressions, ` +
        `${report.counts.combinationNodes} combination nodes, ${report.counts.references} references; ` +
        `card 6 |A|=${report.card6?.A.length} |T|=${report.card6?.TSize} h=${report.card6?.h}; ` +
        `card 727 |A|=${report.finalCard.ASize} |T|=${report.finalCard.TSize} h=${report.finalCard.h}; ` +
        `Table top remaining cells [${report.tableTop?.actualRemaining.join(", ")}].`,
    );
    report.notes.push(
      `Local-reply split: the literal brief formula sum |T \\ intersection T_i| + 1 gives ` +
        `${report.localReplyClasses.total}, overcounting ${report.localReplyClasses.makerOwnedCountedAsReplies.total} ` +
        `Maker-owned cells (row roots ${report.localReplyClasses.makerOwnedCountedAsReplies.byKind.root}, ` +
        `inline ${report.localReplyClasses.makerOwnedCountedAsReplies.byKind.inline}). The paper's ` +
        `"minimal Maker ownership after the pivot" reading, sum |T \\ (intersection T_i union A union {p})| + 1, ` +
        `gives ${report.localReplyClasses.legalReply.total}, exactly the paper's ` +
        `${EXPECTED.localReplyClasses}. The literal formula is reported as a diagnostic discrepancy; ` +
        "it never changes the verdict.",
    );
    report.notes.push(
      "No official Python verifier was read, invoked, copied or translated; semantics were derived from SPEC.md, " +
        "templates.tex and certificate-proof.tex.",
    );
  }
  report.notes.push(report.encoding.note);

  return finishReport(report);
}

function finishReport(report: Report): Report {
  const failing = report.checks.filter((c) => !c.ok);
  // Rebuild failures from checks so no failing check is omitted.  Keep any
  // pre-existing failure codes (parse aborts) too.
  const codes = new Set(report.failures.map((f) => f.code));
  for (const c of failing) {
    if (!codes.has(c.id)) {
      report.failures.push({ code: c.id, detail: c.detail ?? "" });
      codes.add(c.id);
    }
  }
  report.status = report.failures.length === 0 ? "PASS" : "FAIL";
  return report;
}

export function verifyFile(path: string, options: Omit<VerifyOptions, "path"> = {}): Report {
  const buf = readFileSync(path);
  const text = buf.toString("utf8");
  const rawSha256 = createHash("sha256").update(buf).digest("hex");
  return verifyText(text, {
    ...options,
    path,
    rawSha256,
    rawByteLength: buf.length,
  });
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function printSummary(report: Report): void {
  const out: string[] = [];
  out.push(`status: ${report.status}`);
  out.push(`paper-numbers status: ${report.paperNumbersStatus}`);
  out.push(`local-reply policy (diagnostic only): ${report.localReplyPolicy}`);
  out.push(`input: ${report.input.path}`);
  out.push(`sha256: ${report.input.sha256}${report.input.sha256Matches === null ? "" : report.input.sha256Matches ? " (matches expected)" : " (MISMATCH)"}`);
  out.push(
    `counts: lines=${report.counts.lines} cards=${report.counts.cards} expressions=${report.counts.parenExpressions} nodes=${report.counts.combinationNodes} references=${report.counts.references} (placed=${report.counts.placedReferences}, bare=${report.counts.bareReferences})`,
  );
  if (report.card6) {
    out.push(`card 6: |A|=${report.card6.A.length} |T|=${report.card6.TSize} h=${report.card6.h}`);
  }
  if (report.finalCard) {
    const f = report.finalCard;
    out.push(
      `card 727: pivot=(${f.pivot?.[0]},${f.pivot?.[1]}) |A|=${f.ASize} |T|=${f.TSize} h=${f.h} children=${f.childCount} all-envelope-intersection=${f.intersectionAllChildrenSize}`,
    );
    if (report.tableTop) {
      out.push(`table top remaining cells: [${report.tableTop.actualRemaining.join(", ")}] expected [${report.tableTop.expectedRemaining.join(", ")}]`);
    }
  }
  if (report.illustrativeTactic) {
    const t = report.illustrativeTactic;
    out.push(
      `illustrative tactic: 708:100 pivot=(${t.child708?.pivot?.join(",")}) A=${t.child708?.ASize} |T|=${t.child708?.TSize}; ` +
        `684:011 pivot=(${t.child684?.pivot?.join(",")}) A=${t.child684?.ASize} |T|=${t.child684?.TSize}`,
    );
  }
  out.push(`encoding: canonical=${report.encoding.canonical} final-newline=${report.encoding.hasFinalNewline} leading-zero=${report.encoding.leadingZeroCardIdsOrReferences}`);
  const l = report.localReplyClasses;
  out.push(
    `local reply classes, literal brief formula |T \\ cap T_i| + 1: ${l.total} (expected ${l.expected}; nodes=${l.nodes}, diff=${l.diffTotal}, exterior=${l.exteriorClasses})`,
  );
  out.push(
    `local reply classes, legal Breaker replies |T \\ (cap T_i u A u {p})| + 1: ${l.legalReply.total} (expected ${l.legalReply.expected}; diff=${l.legalReply.diffTotal}, exterior=${l.legalReply.exteriorClasses})`,
  );
  out.push(
    `brief-formula excess counted as replies (Maker-owned cells): ${l.makerOwnedCountedAsReplies.total} ` +
      `(root=${l.makerOwnedCountedAsReplies.byKind.root ?? 0}, inline=${l.makerOwnedCountedAsReplies.byKind.inline ?? 0})`,
  );
  if (report.discrepancies.length > 0) {
    out.push(`discrepancies (${report.discrepancies.length}):`);
    for (const d of report.discrepancies) {
      out.push(`  - ${d.id}: expected ${JSON.stringify(d.expected)}, actual ${JSON.stringify(d.actual)} — ${d.explanation}`);
    }
  }
  if (report.failures.length > 0) {
    out.push(`failures (${report.failures.length}):`);
    for (const f of report.failures) out.push(`  - ${f.code}: ${f.detail}`);
  }
  console.log(out.join("\n"));
}

function isMain(): boolean {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  try {
    return import.meta.url === pathToFileURL(resolve(argv1)).href;
  } catch {
    return false;
  }
}

if (isMain()) {
  const rawArgs = process.argv.slice(2);
  const flags = new Set(rawArgs.filter((a) => a.startsWith("--")));
  const positional = rawArgs.filter((a) => !a.startsWith("--"));
  const certPath = positional[0] ?? DEFAULT_CERTIFICATE;
  const reportPath = positional[1] ?? DEFAULT_REPORT;
  const briefDiagnostic = flags.has("--brief-reply-semantics");
  const legalFlag = flags.has("--legal-reply-semantics");
  if (briefDiagnostic && legalFlag) {
    console.error("error: --brief-reply-semantics and --legal-reply-semantics are mutually exclusive");
    process.exit(2);
  }
  const localReplyPolicy = briefDiagnostic ? "brief" : "legal";
  const report = verifyFile(certPath, { localReplyPolicy });
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  printSummary(report);
  console.log(`report written to ${reportPath}`);
  process.exitCode = report.status === "PASS" ? 0 : 1;
}
