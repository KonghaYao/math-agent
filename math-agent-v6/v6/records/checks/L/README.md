# Finite audit of L — Routes on a binary ring

Every labeled binary word of lengths 1 through 12 satisfied the inequality. Of 8,190 words, 7,716 were strict and 474 attained equality. The words attaining equality were exactly those admitting an offset in the stated formula. This check covers only the tested lengths.

For four sites with two ones, the benchmark is 30 and the right side is 96.

| Word | Score | Left side | Valid offsets |
| --- | ---: | ---: | --- |
| 0011 | 26 | 94 | None |
| 0101 | 28 | 96 | 0, 1 |

The program counts rotations separately when they give distinct words. It scores each route directly, computes the benchmark with integer quotients and remainders, and tests all offsets independently of the score. One period suffices because increasing the index by the ring length adds the same integer to both floors. Arithmetic for the formulas uses BigInt.

From this directory, reproduce the results with Node 24 and no dependencies.

```sh
node enumerate.ts > repeat.json
cmp counts.json repeat.json
```

Two runs on Node v24.24.0 produced byte-identical output. In each length row, `equalityByOnes[m]` counts equality words containing exactly `m` ones. A failing case would set a nonzero exit code and appear in `firstFailure`.
