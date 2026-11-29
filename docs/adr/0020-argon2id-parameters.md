# 0020. Argon2id parameters, library and concurrency limit

|              |                                                                                  |
| ------------ | -------------------------------------------------------------------------------- |
| Status       | Accepted                                                                         |
| Date         | 2026-11-29                                                                       |
| Requirements | NFR-SEC-001, FR-IAM-016, FR-IAM-010, [ADR-0012](0012-authentication-tokens.md) |

## Context

NFR-SEC-001 requires Argon2id, starting at the OWASP minimum (19 MiB, 2 iterations, parallelism 1, 16-byte salt, 32-byte output), raised in Sprint 3 as far as one hash stays under 250 ms on one core, with the result recorded here. Hashing is memory-hard on purpose, so unbounded concurrent sign-ins could exhaust memory.

## Problem

Which library, which parameters, and how many hashes may run at once?

## Decision

**Library: `argon2`** (node-argon2, the reference C implementation with prebuilt binaries for macOS, glibc and musl). It produces and verifies PHC strings, verifies in constant time, and has `needsRehash`. Hashing runs on libuv's thread pool, off the event loop. Alternative `@node-rs/argon2` (Rust) is equally fast; `argon2` was chosen because it is the most widely used and its PHC and `needsRehash` behaviour is documented in the OWASP-aligned README.

**Parameters: Argon2id, version 0x13, memory 196,608 KiB (192 MiB), 2 iterations, parallelism 1, 16-byte random salt, 32-byte output.**

**Method.** `services/identity-service/scripts/bench-argon2.mjs` (`pnpm --filter @fleetos/identity-service bench:argon2`) hashes with parallelism 1 (one core) 30 times per setting after a warm-up and reports the median and the 95th percentile. Run on an Apple M3 (8 cores), Node 24.21, argon2 0.45, 2026-11-29:

| Memory (KiB) | Iterations | Median (ms) | p95 (ms) |
| -----------: | ---------: | ----------: | -------: |
|   19,456 (OWASP minimum) | 2 | 11.3 | 12.6 |
|       32,768 | 2 |  21.2 |  22.2 |
|       47,104 | 1 |  15.4 |  16.4 |
|       65,536 | 2 |  47.3 |  48.8 |
|       65,536 | 3 |  74.7 | 109.8 |
|       98,304 | 2 |  75.9 |  77.8 |
|      131,072 | 2 | 106.3 | 131.6 |
|      131,072 | 3 | 160.9 | 175.7 |
| **196,608** | **2** | **163.8** | **167.1** |
|      262,144 | 2 | 221.1 | 225.4 |

The largest tested setting under 250 ms is 256 MiB (221 ms), but it leaves only 12% headroom, so a busy or slower host would break the budget. **192 MiB with 2 iterations** (median 164 ms, p95 167 ms) keeps about 35% headroom and is the chosen value. More memory is preferred over more iterations (OWASP: memory is the costlier resource for an attacker).

**Parameters travel with each hash** in the PHC string (`$argon2id$v=19$m=196608,t=2,p=1$salt$hash`). When the configured parameters differ from a stored hash's, the hash is replaced after the user's next successful sign-in (transparent rehash; a failed upgrade is logged and the sign-in still succeeds).

**Tunable per environment.** `ARGON2_MEMORY_KIB` (default 196608, minimum 19456) and `ARGON2_TIME_COST` (default 2, minimum 2). The 250 ms budget must be measured again on the real container size (Sprint 10); change the variable, no code change, and every hash upgrades at its next sign-in. Local tests use the OWASP minimum so the suite stays fast.

**Bounded concurrency.** At most `ARGON2_MAX_CONCURRENCY` hashes or verifications run at once (default: the number of CPU cores), at most `ARGON2_QUEUE_LIMIT` more wait (default 50); beyond that the request fails at once with `503 BUSY` and `Retry-After: 1`. Peak hashing memory is therefore at most concurrency × 192 MiB (1.5 GiB on 8 cores). **Containers need at least that plus about 200 MiB for the service**; on a smaller pod lower `ARGON2_MAX_CONCURRENCY` or `ARGON2_MEMORY_KIB`. Because node-argon2 uses libuv's thread pool (4 threads by default), `main.ts` raises `UV_THREADPOOL_SIZE` to the CPU count so the limit above is what decides concurrency.

**Unknown emails** are checked against a dummy hash made with the current parameters, so a sign-in with an unknown address takes about as long as one with a wrong password.

**Pepper** (NFR-SEC-001 point 5, Should): not used. A pepper needs a managed secret and a rotation story; revisit when secrets management arrives (ADR-0016).

**Common-password list** (FR-IAM-010): the npm package `password-blacklist` (MIT), which bundles 437,651 passwords compiled from the SecLists password lists (danielmiessler/SecLists). Checked in original and lower case.

## Alternatives considered

| Option | Why not |
| --- | --- |
| `@node-rs/argon2` | Same speed; smaller user base |
| 256 MiB, 2 iterations | 221 ms median leaves too little headroom under the 250 ms budget |
| 19 MiB (OWASP minimum) | Meets the standard but uses only 5% of the latency budget |
| Argon2 in worker threads we manage | node-argon2 already runs off the event loop; a limiter is simpler than a pool |
| Pepper now | Needs secrets management that arrives in Sprint 10 |

## Consequences

- A stolen database costs an attacker 192 MiB of memory per guess.
- Hashing is the heaviest memory consumer of the service; pod memory must be sized from the concurrency limit.
- Parameters can be raised later without a migration.

## Trade-offs

Under a burst of sign-ins above concurrency plus queue limit, real users get `503 BUSY` instead of a slow response; this is the intended protection against memory exhaustion. The benchmark is from a fast laptop; production nodes will be slower, which is why the values are environment variables.
