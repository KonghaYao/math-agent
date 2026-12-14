"""Finite cross-check of case F, using direct transitions of a single walk."""
from collections import defaultdict
from math import gcd


def check(a, b, r, n_max):
    d, cap = a + b, r * a * b
    # At a given step, bit A is set precisely when that total can occur.
    states = {(0, 0): 1}
    count = choices = 0
    for step in range(1, n_max * d + 1):
        nxt = defaultdict(int)
        for (h, returns), totals in states.items():
            for post in (h + a, h - b):
                if 0 <= post <= cap:
                    nxt[post, returns + (post == 0)] |= totals << h
        states = nxt
        if step % d:
            continue
        n = step // d
        for k in range(1, n + 1):
            t = n + 1 - k
            u = min(t, r)
            lower = n * d * (d - 1) + 2 * (n - k) * d
            upper = ((k - 1) + u * u) * a * b * d + (t - u) * d * (2 * cap + 1 - d)
            assert lower % 2 == upper % 2 == 0 and (upper - lower) % (2 * d) == 0
            expected = sum(1 << (x // 2) for x in range(lower, upper + 1, 2 * d))
            actual = states.get((0, k), 0)
            if expected != actual:
                diff = expected ^ actual
                first = (diff & -diff).bit_length() - 1
                raise AssertionError((a, b, r, n, k, first))
            count += 1
            choices += actual.bit_count()
    return count, choices


if __name__ == '__main__':
    params = cases = totals = 0
    for a in range(1, 8):
        for b in range(1, 8):
            for r in range(1, 6):
                if gcd(a, b) == 1 and r * a * b >= a + b:
                    c, t = check(a, b, r, 8)
                    params += 1
                    cases += c
                    totals += t
    print("1 <= a,b <= 7, 1 <= r <= 5, 1 <= k <= n <= 8, all admissible inputs")
    print(f"{params} parameter triples, {cases} spectra, {totals} attainable totals across those spectra")
    print("All complete spectra matched the claim.")
