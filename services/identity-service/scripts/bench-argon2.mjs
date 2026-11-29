/* global console, process */
// Usage: node scripts/bench-argon2.mjs
// Times one Argon2id hash (parallelism 1 = one core) for several memory/iteration settings.
import argon2 from 'argon2';
import { cpus } from 'node:os';

const RUNS = 30;
const settings = [
  [19456, 2],
  [32768, 2],
  [47104, 1],
  [65536, 2],
  [65536, 3],
  [98304, 2],
  [131072, 2],
  [131072, 3],
  [196608, 2],
  [262144, 2],
];

const ms = (t) => Number(t) / 1e6;
const pct = (a, p) =>
  a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))];

console.log(
  `${cpus()[0].model}, ${cpus().length} cores, node ${process.version}, ${RUNS} runs each`,
);
console.log('memoryKiB\ttimeCost\tmedian ms\tp95 ms');
for (const [memoryCost, timeCost] of settings) {
  const options = {
    type: argon2.argon2id,
    memoryCost,
    timeCost,
    parallelism: 1,
    hashLength: 32,
  };
  await argon2.hash('warm-up password', options);
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const start = process.hrtime.bigint();
    await argon2.hash(`password-number-${i}-abcdefghij`, options);
    times.push(ms(process.hrtime.bigint() - start));
  }
  times.sort((a, b) => a - b);
  console.log(
    `${memoryCost}\t${timeCost}\t${pct(times, 50).toFixed(1)}\t${pct(times, 95).toFixed(1)}`,
  );
}
