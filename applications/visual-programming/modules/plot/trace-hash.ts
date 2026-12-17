// The hash table, step by step. Words go in, a number decides their bucket,
// and every demo runs the real insert, search or delete on the real table —
// a picture at each hash, each collision, each probe and each hit.

import { allMark, cells, type Demo, type Mark, type Step, vr } from "./demo.ts";

/** The home of a word: the sum of its letters' codes, folded into m buckets. */
const home = (k: string, m: number): number =>
  [...k].reduce((a, ch) => a + ch.charCodeAt(0), 0) % m;

/** The buckets as the picture shows them: a row per bucket, its words as cells. */
const buckets = (
  table: Record<number, string[]>,
  m: number,
  hot?: string,
  cmpBucket?: number,
): Step["buckets"] => ({
  rows: Array.from({ length: m }, (_, b) => ({
    k: String(b),
    items: (table[b] ?? []).map((k) => ({
      s: k,
      m:
        k === hot
          ? ("hot" as Mark)
          : b === cmpBucket
            ? ("cmp" as Mark)
            : undefined,
    })),
  })),
});

/** A row of slots: each holds a word, "·" when empty, "✗" when a tombstone. */
const slots = (
  xs: (string | null | undefined)[],
  marks?: Record<number, Mark>,
): Step["cells"] =>
  cells(
    xs.map((v) => v ?? "·"),
    marks,
  );

/** 1 — the hash: a word's letters sum, the sum folds into a bucket. */
export function hashFn(keys: string[], m: number): Demo {
  const table: Record<number, string[]> = {};
  const steps: Step[] = [
    {
      say: `a hash table of ${m} buckets: a word's letter codes sum, then fold in — ${keys[0]} = ${[...keys[0]!].reduce((a, ch) => a + ch.charCodeAt(0), 0)} → bucket ${home(keys[0]!, m)}`,
      buckets: buckets(table, m),
    },
  ];
  for (const k of keys) {
    const sum = [...k].reduce((a, ch) => a + ch.charCodeAt(0), 0);
    const b = home(k, m);
    table[b] = [...(table[b] ?? []), k];
    steps.push({
      say: `"${k}": ${[...k].map((c) => c.charCodeAt(0)).join(" + ")} = ${sum}, ${sum} % ${m} = ${b} — bucket ${b}`,
      buckets: buckets(table, m, k, b),
      vars: [vr("sum", sum), vr("bucket", b)],
    });
  }
  steps.push({
    say: `every word found its bucket by arithmetic alone — no searching, just sums`,
    buckets: buckets(table, m),
  });
  return { name: "the hash", steps };
}

/** 2 — chain insert: words that share a bucket hang in a chain. */
export function chainInsert(keys: string[], m: number): Demo {
  const table: Record<number, string[]> = {};
  const steps: Step[] = [
    {
      say: `insert into ${m} buckets, chains for the crashes — two words may land together`,
      buckets: buckets(table, m),
    },
  ];
  let crashes = 0;
  for (const k of keys) {
    const b = home(k, m);
    const chain = table[b] ?? [];
    if (chain.length) crashes++;
    table[b] = [...chain, k];
    steps.push({
      say: chain.length
        ? `bucket ${b} already holds "${chain.join(" ")}" — a crash! "${k}" joins the chain`
        : `bucket ${b} is empty — "${k}" settles there`,
      buckets: buckets(table, m, k, b),
      vars: [vr("crashes", crashes)],
    });
  }
  steps.push({
    say: `all ${keys.length} words are in — ${crashes} crash${crashes === 1 ? "" : "es"}, the chains absorbed them`,
    buckets: buckets(table, m),
  });
  return { name: "chain insert", steps };
}

/** 3 — chain search: hash, then walk the chain until the word turns up. */
export function chainSearch(keys: string[], m: number, want: string): Demo {
  const table: Record<number, string[]> = {};
  for (const k of keys) {
    const b = home(k, m);
    table[b] = [...(table[b] ?? []), k];
  }
  const steps: Step[] = [
    {
      say: `search for "${want}": hash it first — the table knows which bucket to look in`,
      buckets: buckets(table, m, undefined, home(want, m)),
    },
  ];
  const b = home(want, m);
  const chain = table[b] ?? [];
  let hit = false;
  for (let i = 0; i < chain.length; i++) {
    const same = chain[i] === want;
    if (same) hit = true;
    steps.push({
      say: same
        ? `"${chain[i]}" is the want — found after ${i + 1} look${i ? "s" : ""}`
        : `"${chain[i]}" is not it — along the chain`,
      buckets: buckets(table, m, chain[i], b),
      vars: [vr("bucket", b), vr("at", i)],
    });
    if (same) break;
  }
  if (!hit)
    steps.push({
      say: `the chain ran out — "${want}" is not in the table`,
      buckets: buckets(table, m, undefined, b),
    });
  return { name: "chain search", steps };
}

/** 4 — linear probing: a taken slot is not the end — try the next one. */
export function probeInsert(keys: string[], m: number): Demo {
  const row: (string | null)[] = new Array(m).fill(null);
  const steps: Step[] = [
    {
      say: `no chains here — a crash means walk right until an empty slot`,
      cells: slots(row),
    },
  ];
  for (const k of keys) {
    let at = home(k, m);
    let walks = 0;
    while (row[at] !== null) {
      walks++;
      steps.push({
        say: `slot ${at} holds "${row[at]}" — walk right`,
        cells: slots(row, { [at]: "cmp" }),
        ptrs: [{ at, label: k }],
        vars: [vr("walks", walks)],
      });
      at = (at + 1) % m;
    }
    row[at] = k;
    steps.push({
      say: walks
        ? `"${k}" hashes to ${home(k, m)} but lands at ${at} after ${walks} step${walks === 1 ? "" : "s"}`
        : `"${k}" lands straight in its slot ${at}`,
      cells: slots(row, { [at]: "hot" }),
      ptrs: [{ at, label: k }],
      vars: [vr("walks", walks)],
    });
  }
  steps.push({
    say: `the row is set — every word in, probe order kept`,
    cells: slots(row, allMark(m, "done")),
  });
  return { name: "linear probing insert", steps };
}

/** 5 — probe search: start at the home slot, walk until hit or empty. */
export function probeSearch(keys: string[], m: number, want: string): Demo {
  const row: (string | null)[] = new Array(m).fill(null);
  for (const k of keys) {
    let at = home(k, m);
    while (row[at] !== null) at = (at + 1) % m;
    row[at] = k;
  }
  const steps: Step[] = [
    {
      say: `find "${want}": its home is slot ${home(want, m)} — look there first`,
      cells: slots(row, { [home(want, m)]: "cmp" }),
      vars: [vr("home", home(want, m))],
    },
  ];
  let at = home(want, m);
  let hit = false;
  for (let i = 0; i < m; i++) {
    const same = row[at] === want;
    if (same) hit = true;
    steps.push({
      say: same
        ? `slot ${at} holds "${want}" — found it`
        : row[at] === null
          ? `slot ${at} is empty — "${want}" was never here`
          : `slot ${at} holds "${row[at]}" — keep walking`,
      cells: slots(row, {
        [at]: same ? "done" : row[at] === null ? "swap" : "cmp",
      }),
      ptrs: [{ at, label: "look" }],
    });
    if (same || row[at] === null) break;
    at = (at + 1) % m;
  }
  return {
    name: "probe search",
    steps:
      steps.length > 1
        ? steps
        : [
            ...steps,
            {
              say: `the table is one slot — "${want}" is ${hit ? "there" : "not there"}`,
              cells: slots(row),
            },
          ],
  };
}

/** 6 — tombstones: delete leaves a marker so searches keep walking. */
export function tombstoneDelete(keys: string[], m: number, gone: string): Demo {
  const row: (string | null)[] = new Array(m).fill(null);
  for (const k of keys) {
    let at = home(k, m);
    while (row[at] !== null) at = (at + 1) % m;
    row[at] = k;
  }
  const steps: Step[] = [
    {
      say: `delete "${gone}" from a probed table — find it first`,
      cells: slots(row),
    },
  ];
  let at = home(gone, m);
  while (row[at] !== gone) {
    steps.push({
      say: `slot ${at} holds "${row[at]}" — not the one, walk on`,
      cells: slots(row, { [at]: "cmp" }),
      ptrs: [{ at, label: "look" }],
    });
    at = (at + 1) % m;
  }
  row[at] = "✗";
  steps.push({
    say: `"${gone}" leaves a tombstone at ${at} — a search must keep walking past it`,
    cells: slots(row, { [at]: "swap" }),
    ptrs: [{ at, label: "✗" }],
  });
  const fresh =
    keys.find((k) => k !== gone && home(k, m) === home(gone, m)) ?? "new";
  let to = home(gone, m);
  while (row[to] !== null && row[to] !== "✗") to = (to + 1) % m;
  const reused = row[to] === "✗";
  row[to] = fresh;
  steps.push({
    say: reused
      ? `a fresh word "${fresh}" arrives — it reuses the tombstone at ${to}`
      : `"${fresh}" takes the empty slot ${to}`,
    cells: slots(row, { [to]: "hot" }),
    ptrs: [{ at: to, label: fresh }],
  });
  steps.push({
    say: `the tombstone is gone — the table never knew it was there`,
    cells: slots(row, allMark(m, "done")),
  });
  return { name: "tombstone delete", steps };
}

/** 7 — collision count: hash every word, count the crowded buckets. */
export function collisionCount(keys: string[], m: number): Demo {
  const table: Record<number, string[]> = {};
  const steps: Step[] = [
    {
      say: `${keys.length} words into ${m} buckets — how many crashes?`,
      buckets: buckets(table, m),
    },
  ];
  let crashes = 0;
  for (const k of keys) {
    const b = home(k, m);
    const before = table[b] ?? [];
    if (before.length) crashes++;
    table[b] = [...before, k];
    steps.push({
      say: before.length
        ? `"${k}" joins bucket ${b} — crash number ${crashes}`
        : `"${k}" opens bucket ${b}`,
      buckets: buckets(table, m, k, b),
      vars: [vr("crashes", crashes)],
    });
  }
  steps.push({
    say: `${crashes} crash${crashes === 1 ? "" : "es"} — smaller tables crash more`,
    buckets: buckets(table, m),
    vars: [vr("crashes", crashes)],
  });
  return { name: "collision count", steps };
}

/** 8 — load factor: how full is too full? watch the number climb. */
export function loadFactor(keys: string[], m: number): Demo {
  const table: Record<number, string[]> = {};
  const steps: Step[] = [
    {
      say: `the load factor is n / m — past 0.75 a table should grow`,
      buckets: buckets(table, m),
      vars: [vr("load", "0 / " + m)],
    },
  ];
  let n = 0;
  let worried = false;
  for (const k of keys) {
    const b = home(k, m);
    table[b] = [...(table[b] ?? []), k];
    n++;
    const load = n / m;
    const big = load > 0.75;
    if (big) worried = true;
    steps.push({
      say: big
        ? `"${k}" makes the load ${n}/${m} = ${Math.round(load * 100) / 100} — past 0.75, time to grow`
        : `"${k}" makes the load ${n}/${m} = ${Math.round(load * 100) / 100}`,
      buckets: buckets(table, m, k, b),
      vars: [vr("load", `${n}/${m}`), vr("grow?", worried ? "yes" : "not yet")],
    });
  }
  steps.push({
    say: worried
      ? `the table is crowded — a good table would rehash into more buckets`
      : `the load stayed low — the table can carry on`,
    buckets: buckets(table, m),
  });
  return { name: "load factor", steps };
}

/** 9 — rehash: the table grows, every word is hashed again into its new home. */
export function rehash(keys: string[], extra: string[]): Demo {
  const m0 = 4;
  const table: Record<number, string[]> = {};
  const steps: Step[] = [
    {
      say: `four buckets first — insert until it is crowded`,
      buckets: buckets(table, m0),
    },
  ];
  for (const k of keys) {
    const b = home(k, m0);
    table[b] = [...(table[b] ?? []), k];
    steps.push({
      say: `"${k}" lands in bucket ${b}`,
      buckets: buckets(table, m0, k, b),
    });
  }
  const m1 = 8;
  const big: Record<number, string[]> = {};
  steps.push({
    say: `double to ${m1} buckets — every word must move: its hash changes`,
    buckets: buckets(table, m0),
  });
  for (const k of [...keys, ...extra]) {
    const b = home(k, m1);
    big[b] = [...(big[b] ?? []), k];
    steps.push({
      say: `"${k}" was in bucket ${home(k, m0)} — now ${k} % ${m1} = ${b}`,
      buckets: buckets(big, m1, k, b),
    });
  }
  steps.push({
    say: `the same words, new homes — chains are shorter, lookups faster`,
    buckets: buckets(big, m1),
  });
  return { name: "rehash", steps };
}

/** 10 — frequency map: words to counts, one bump per word. */
export function freqMap(words: string[]): Demo {
  const counts: Record<string, number> = {};
  const order: string[] = [];
  const view = (): Step["buckets"] => ({
    rows: order.map((k) => ({
      k,
      items: [{ s: String(counts[k]), m: undefined }],
    })),
  });
  const steps: Step[] = [
    {
      say: `count the words: the table holds each word once, its count grows`,
      buckets: view(),
    },
  ];
  words.forEach((w, i) => {
    if (counts[w] === undefined) {
      counts[w] = 0;
      order.push(w);
    }
    counts[w]++;
    steps.push({
      say:
        counts[w] === 1
          ? `"${w}" is new — it enters the table with count 1`
          : `"${w}" again — its count is ${counts[w]}`,
      buckets: view(),
      cells: cells(words, { [i]: "cmp" }),
    });
  });
  steps.push({
    say: `${order.length} distinct word${order.length === 1 ? "" : "s"} — the map answers any count in one look`,
    buckets: view(),
  });
  return { name: "frequency map", steps };
}

/** 11 — two sum: a hash of what was seen answers "is the partner here?". */
export function twoSum(xs: number[], target: number): Demo {
  const seen: Record<string, number> = {};
  const steps: Step[] = [
    {
      say: `two sum, target ${target}: for each number ask the table for its partner`,
      cells: cells(xs),
      vars: [vr("target", target)],
    },
  ];
  let hitAt = -1;
  let withAt = -1;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    const need = target - x;
    const partner = seen[String(need)];
    if (partner !== undefined) {
      steps.push({
        say: `${x} needs ${need} — and ${need} was seen at ${partner} — the pair is ${partner} and ${i}`,
        cells: cells(xs, { [i]: "hot", [partner]: "hot" }),
        vars: [vr("need", need), vr("seen", Object.keys(seen).join(" "))],
      });
      hitAt = i;
      withAt = partner;
      break;
    }
    seen[String(x)] = i;
    steps.push({
      say: `${x} needs ${need} — not seen yet, so ${x} enters the table`,
      cells: cells(xs, { [i]: "cmp" }),
      vars: [vr("need", need), vr("seen", Object.keys(seen).join(" "))],
    });
  }
  steps.push({
    say:
      hitAt >= 0
        ? `${xs[withAt]} + ${xs[hitAt]} = ${target} — one pass, one lookup each`
        : `no pair sums to ${target}`,
    cells:
      hitAt >= 0 ? cells(xs, { [hitAt]: "done", [withAt]: "done" }) : cells(xs),
  });
  return { name: "two sum", steps };
}

/** 12 — first recurring: the table remembers everything already met. */
export function firstRecurring(xs: number[]): Demo {
  const seen = new Set<string>();
  const steps: Step[] = [
    {
      say: `the first number that shows up twice — one pass, one set`,
      cells: cells(xs),
    },
  ];
  let hit = -1;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    if (seen.has(String(x))) {
      hit = i;
      steps.push({
        say: `${x} was already seen — the first repeat`,
        cells: cells(xs, { [i]: "hot" }),
        vars: [vr("seen", [...seen].join(" "))],
      });
      break;
    }
    seen.add(String(x));
    steps.push({
      say: `${x} is new to the set — remember it`,
      cells: cells(xs, { [i]: "cmp" }),
      vars: [vr("seen", [...seen].join(" "))],
    });
  }
  steps.push({
    say: hit >= 0 ? `${xs[hit]} at ${hit} is the answer` : `no repeats at all`,
    cells: hit >= 0 ? cells(xs, { [hit]: "done" }) : cells(xs),
  });
  return { name: "first recurring", steps };
}

/** 13 — set intersection: hash the first list, ask the set about the second. */
export function setIntersect(a: string[], b: string[]): Demo {
  const set = new Set<string>(a);
  const out: string[] = [];
  const steps: Step[] = [
    {
      say: `what do the two lists share? "${a.join(" ")}" goes into a set first`,
      cells: cells(a, allMark(a.length, "done")),
      aux: [],
      auxKey: "shared",
    },
  ];
  for (let i = 0; i < b.length; i++) {
    const k = b[i]!;
    const inSet = set.has(k);
    if (inSet && !out.includes(k)) out.push(k);
    steps.push({
      say: inSet
        ? `"${k}" is in the set — it goes to the answer`
        : `"${k}" is not in the set — pass`,
      cells: cells(b, { [i]: inSet ? "hot" : "cmp" }),
      aux: cells(out, allMark(out.length, "done")),
      auxKey: "shared",
    });
  }
  steps.push({
    say: out.length
      ? `the shared words: ${out.join(" ")}`
      : `the lists share nothing`,
    cells: cells(b, allMark(b.length, "done")),
    aux: cells(out, allMark(out.length, "done")),
    auxKey: "shared",
  });
  return { name: "set intersection", steps };
}

/** 14 — set union: the set absorbs both lists, doubles fall away. */
export function setUnion(a: string[], b: string[]): Demo {
  const set = new Set<string>();
  const out: string[] = [];
  const steps: Step[] = [
    {
      say: `one list of both — doubles fall away`,
      cells: cells(a),
      aux: [],
      auxKey: "union",
    },
  ];
  for (const [list, label] of [
    [a, "first"],
    [b, "second"],
  ] as [string[], string][]) {
    for (let i = 0; i < list.length; i++) {
      const k = list[i]!;
      const fresh = !set.has(k);
      if (fresh) {
        set.add(k);
        out.push(k);
      }
      steps.push({
        say: fresh
          ? `"${k}" is new from the ${label} list — in it goes`
          : `"${k}" is already in — the set refuses doubles`,
        cells: cells(list, { [i]: fresh ? "hot" : "swap" }),
        aux: cells(out, allMark(out.length, "done")),
        auxKey: "union",
      });
    }
  }
  steps.push({
    say: `the union holds ${out.length}: ${out.join(" ")}`,
    aux: cells(out, allMark(out.length, "done")),
    auxKey: "union",
  });
  return { name: "set union", steps };
}

/** 15 — duplicates: count every value, then name what appeared twice. */
export function duplicateDetect(xs: number[]): Demo {
  const counts: Record<string, number> = {};
  const steps: Step[] = [
    {
      say: `which numbers of [${xs.join(" ")}] appear more than once? count them all`,
      cells: cells(xs),
    },
  ];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    counts[String(x)] = (counts[String(x)] ?? 0) + 1;
    steps.push({
      say: `${x} — now seen ${counts[String(x)]} time${counts[String(x)] === 1 ? "" : "s"}`,
      cells: cells(xs, { [i]: "cmp" }),
      vars: [
        vr(
          "table",
          Object.entries(counts)
            .map(([k, v]) => `${k}:${v}`)
            .join(" "),
        ),
      ],
    });
  }
  const dups = Object.entries(counts)
    .filter(([, v]) => v > 1)
    .map(([k]) => k);
  steps.push({
    say: dups.length
      ? `seen twice: ${dups.join(" ")}`
      : `every number is alone here`,
    cells: cells(xs, allMark(xs.length, "done")),
    vars: [vr("doubles", dups.join(" ") || "none")],
  });
  return { name: "duplicates", steps };
}

/** 16 — index map: each value remembers where it first was. */
export function indexMap(xs: number[]): Demo {
  const first: Record<string, number> = {};
  const steps: Step[] = [
    {
      say: `build value → first index: one pass, the table remembers`,
      cells: cells(xs),
    },
  ];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]!;
    const fresh = first[String(x)] === undefined;
    if (fresh) first[String(x)] = i;
    steps.push({
      say: fresh
        ? `${x} is new — it is remembered at ${i}`
        : `${x} was first at ${first[String(x)]} — ${i} is not written down`,
      cells: cells(xs, { [i]: fresh ? "hot" : "swap" }),
      vars: [
        vr(
          "map",
          Object.entries(first)
            .map(([k, v]) => `${k}→${v}`)
            .join(" "),
        ),
      ],
    });
  }
  steps.push({
    say: `any "where is ${xs[0]}?" is one lookup: ${xs[0]}→${first[String(xs[0])]}`,
    cells: cells(xs, allMark(xs.length, "done")),
    vars: [
      vr(
        "map",
        Object.entries(first)
          .map(([k, v]) => `${k}→${v}`)
          .join(" "),
      ),
    ],
  });
  return { name: "index map", steps };
}

/** 17 — memo fib: the cache answers every repeated question at once. */
export function memoFibCache(n: number): Demo {
  const cache: Record<string, number> = {};
  const steps: Step[] = [
    {
      say: `fib(${n}) with a cache — every number is computed once, then looked up`,
      cells: cells(new Array(n + 1).fill("·")),
      auxKey: "cache",
    },
  ];
  const fib = (k: number): number => {
    if (k <= 1) {
      cache[String(k)] = k;
      steps.push({
        say: `fib(${k}) = ${k} — the base, written to the cache`,
        cells: cells(
          Array.from({ length: n + 1 }, (_, i) => cache[String(i)] ?? "·"),
          { [k]: "hot" },
        ),
        auxKey: "cache",
      });
      return k;
    }
    if (cache[String(k)] !== undefined) {
      steps.push({
        say: `fib(${k}) is in the cache — one lookup, no work`,
        cells: cells(
          Array.from({ length: n + 1 }, (_, i) => cache[String(i)] ?? "·"),
          { [k]: "cmp" },
        ),
        auxKey: "cache",
      });
      return cache[String(k)]!;
    }
    const v = fib(k - 1) + fib(k - 2);
    cache[String(k)] = v;
    steps.push({
      say: `fib(${k}) = fib(${k - 1}) + fib(${k - 2}) = ${v} — written to the cache`,
      cells: cells(
        Array.from({ length: n + 1 }, (_, i) => cache[String(i)] ?? "·"),
        { [k]: "hot" },
      ),
      auxKey: "cache",
    });
    return v;
  };
  const answer = fib(n);
  steps.push({
    say: `fib(${n}) = ${answer} — ${Object.keys(cache).length} cache entries did the work of many`,
    cells: cells(
      Array.from({ length: n + 1 }, (_, i) => cache[String(i)] ?? "·"),
      allMark(n + 1, "done"),
    ),
    auxKey: "cache",
  });
  return { name: "memo fib cache", steps };
}

/** 18 — group by: the first letter decides the bucket. */
export function groupBy(words: string[]): Demo {
  const groups: Record<string, string[]> = {};
  const order: string[] = [];
  const view = (hot?: string): Step["buckets"] => ({
    rows: order.map((k) => ({
      k,
      items: (groups[k] ?? []).map((w) => ({
        s: w,
        m: w === hot ? ("hot" as Mark) : undefined,
      })),
    })),
  });
  const steps: Step[] = [
    {
      say: `group the words by their first letter — a hash of one letter`,
      buckets: view(),
    },
  ];
  for (const w of words) {
    const k = w[0]!;
    if (!groups[k]) {
      groups[k] = [];
      order.push(k);
    }
    groups[k]!.push(w);
    steps.push({
      say: `"${w}" starts with "${k}" — into bucket ${k}`,
      buckets: view(w),
      cells: cells(words, { [words.indexOf(w)]: "cmp" }),
    });
  }
  steps.push({
    say: `${order.length} group${order.length === 1 ? "" : "s"}: ${order.map((k) => `${k}=${groups[k]!.length}`).join(" ")}`,
    buckets: view(),
  });
  return { name: "group by", steps };
}

/** 19 — lru: three slots, the least recently used always falls out. */
export function lru(ops: [string, string][]): Demo {
  const order: string[] = [];
  const CAP = 3;
  const view = (hot?: string): Step["buckets"] => ({
    rows: order.map((k) => ({
      k,
      items: [
        {
          s: k === hot ? "here" : "—",
          m: k === hot ? ("hot" as Mark) : undefined,
        },
      ],
    })),
    vars: [vr("used", order.length), vr("cap", CAP)],
  });
  const steps: Step[] = [
    {
      say: `an lru of ${CAP} slots: a get makes a word fresh, the stalest falls out`,
      buckets: view(),
    },
  ];
  for (const [op, k] of ops) {
    if (op === "get") {
      const at = order.indexOf(k);
      if (at >= 0) {
        order.splice(at, 1);
        order.unshift(k);
        steps.push({
          say: `get "${k}" — it is here, moved to the freshest end`,
          buckets: view(k),
        });
      } else {
        steps.push({
          say: `get "${k}" — a miss, nothing changes`,
          buckets: view(),
        });
      }
    } else {
      const at = order.indexOf(k);
      if (at >= 0) {
        order.splice(at, 1);
        order.unshift(k);
        steps.push({
          say: `put "${k}" — already here, refreshed to the front`,
          buckets: view(k),
        });
      } else {
        const full = order.length >= CAP;
        const evicted = full ? order[order.length - 1]! : "";
        if (full) order.pop();
        order.unshift(k);
        steps.push({
          say: full
            ? `put "${k}" — the slots are full, "${evicted}" was used least — out it goes`
            : `put "${k}" — a free slot takes it`,
          buckets: view(k),
        });
      }
    }
  }
  steps.push({
    say: `the table now holds ${order.join(", ")} — freshest first`,
    buckets: view(),
  });
  return { name: "lru", steps };
}
