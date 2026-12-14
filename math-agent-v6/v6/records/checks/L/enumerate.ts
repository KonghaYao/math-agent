// Run with Node 24. Every bit position is labeled, including the starting site.
function score(word: string): bigint {
  const n = word.length;
  let total = 0n;
  for (let i = 0; i < n; i++) {
    for (let h = 1; h <= n; h++) {
      if (word[i] === word[(i + h) % n]) continue;
      let interior = 0n;
      for (let j = 1; j < h; j++) {
        if (word[(i + j) % n] === "1") interior++;
      }
      total += BigInt(h) * 2n ** interior;
    }
  }
  return total;
}

function benchmark(n: bigint, m: bigint): bigint {
  let sum = 0n;
  for (let k = 0n; k < n; k++) {
    sum += (n + (k * m) % n) * 2n ** ((k * m) / n);
  }
  return sum;
}

function witnesses(word: string, n: bigint, m: bigint): bigint[] {
  const matches: bigint[] = [];
  offsets: for (let b = 0n; b < n; b++) {
    for (let i = 0n; i < n; i++) {
      const bit = ((i + 1n) * m + b) / n - (i * m + b) / n;
      if (bit !== BigInt(word[Number(i)])) continue offsets;
    }
    matches.push(b);
  }
  return matches;
}

function evaluate(word: string) {
  const n = BigInt(word.length);
  const m = BigInt(word.split("1").length - 1);
  const S = score(word);
  const B = benchmark(n, m);
  const lhs = S + 2n * (B + n);
  const rhs = 2n * n * (n + 1n - m) * 2n ** m;
  return { word, n, m, S, B, lhs, rhs, offsets: witnesses(word, n, m) };
}

function counts() {
  return { strings: 0, strict: 0, equality: 0, withOffset: 0,
    inequalityFailures: 0, equalityWithoutOffset: 0, offsetWithoutEquality: 0 };
}

const totals = counts();
const byLength = [];
const examples = [];
let firstFailure: ReturnType<typeof evaluate> | undefined;
for (let n = 1; n <= 12; n++) {
  const row = { n, ...counts(), equalityByOnes: Array<number>(n + 1).fill(0) };
  for (let mask = 0; mask < 2 ** n; mask++) {
    const word = mask.toString(2).padStart(n, "0");
    const result = evaluate(word);
    const { m, lhs, rhs, offsets } = result;
    const equal = lhs === rhs;
    const hasOffset = offsets.length > 0;
    if (equal) row.equalityByOnes[Number(m)]++;
    if (lhs > rhs || equal !== hasOffset) firstFailure ??= result;
    for (const c of [row, totals]) {
      c.strings++;
      if (lhs < rhs) c.strict++;
      if (equal) c.equality++;
      if (hasOffset) c.withOffset++;
      if (lhs > rhs) c.inequalityFailures++;
      if (equal && !hasOffset) c.equalityWithoutOffset++;
      if (!equal && hasOffset) c.offsetWithoutEquality++;
    }
    if (word === "0011" || word === "0101") examples.push(result);
  }
  byLength.push(row);
}

// At n <= 12, every reported integer fits exactly in a JSON number.
function encode(_key: string, value: unknown) {
  if (typeof value !== "bigint") return value;
  if (!Number.isSafeInteger(Number(value))) throw new RangeError("unsafe JSON number");
  return Number(value);
}
console.log(JSON.stringify({ totals, byLength, examples, firstFailure: firstFailure ?? null }, encode, 2));
if (firstFailure) process.exitCode = 1;
