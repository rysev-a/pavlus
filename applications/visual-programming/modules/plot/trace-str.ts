// The string algorithms, step by step. Every trace runs the real algorithm on
// the real letters and takes a picture at each compare, count and write — so
// the player shows exactly how the words are read, one move at a time.

import { allMark, cells, type Demo, type Mark, type Step, vr } from "./demo.ts";

/** A word as cells: one letter a box. */
const word = (s: string, marks?: Record<number, Mark>): Step["cells"] =>
  cells([...s], marks);

const done = (s: string): Step["cells"] => word(s, allMark(s.length, "done"));

/** The marks of a run [lo, hi) — a stretch of the word lit one way. */
const span = (lo: number, hi: number, m: Mark): Record<number, Mark> => {
  const out: Record<number, Mark> = {};
  for (let i = lo; i < hi && i < 999; i++) out[i] = m;
  return out;
};

/** 1 — naive search: try every start, letter against letter. */
export function naiveSearch(hay: string, needle: string): Demo {
  const steps: Step[] = [
    {
      say: `find "${needle}" inside "${hay}" — try every start, letter against letter`,
      cells: word(hay),
      aux: word(needle),
      auxKey: "want",
    },
  ];
  const tryAt = (i: number): boolean => {
    for (let j = 0; j < needle.length; j++) {
      const same = hay[i + j] === needle[j];
      steps.push({
        say: same
          ? `"${needle[j]}" agrees at letter ${j} — keep going`
          : `"${hay[i + j]}" is not "${needle[j]}" — this start is wrong`,
        cells: word(hay, { [i + j]: same ? "cmp" : "swap" }),
        aux: word(needle, { [j]: "cmp" }),
        auxKey: "want",
        ptrs: [{ at: i + j, label: "i" }],
        auxPtrs: [{ at: j, label: "j" }],
        vars: [vr("start", i)],
      });
      if (!same) return false;
    }
    return true;
  };
  let hit = -1;
  for (let i = 0; i + needle.length <= hay.length; i++)
    if (tryAt(i)) {
      hit = i;
      break;
    }
  steps.push(
    hit >= 0
      ? {
          say: `every letter agreed — "${needle}" sits at ${hit}`,
          cells: word(hay, span(hit, hit + needle.length, "done")),
          aux: word(needle, allMark(needle.length, "done")),
          auxKey: "want",
        }
      : { say: "every start failed — the want is not here", cells: word(hay) },
  );
  return { name: "naive search", steps };
}

/** 2 — kmp: learn the borders of the want, never re-read the text. */
export function kmp(text: string, pat: string): Demo {
  const steps: Step[] = [
    {
      say: `kmp: first read "${pat}" and learn where a mismatch may fall back`,
      cells: word(text),
      aux: word(pat),
      auxKey: "want",
    },
  ];
  const pre = new Array<number>(pat.length).fill(0);
  let k = 0;
  for (let i = 1; i < pat.length; i++) {
    while (k > 0 && pat[i] !== pat[k]) k = pre[k - 1]!;
    if (pat[i] === pat[k]) k++;
    pre[i] = k;
    steps.push({
      say: `the border of "${pat.slice(0, i + 1)}" is ${k} — after a miss, the want falls back to ${k}`,
      cells: word(pat, {
        [i]: "cmp",
        ...(k > 0 ? { [k - 1]: "hot" as Mark } : {}),
      }),
      aux: cells(pre),
      auxKey: "borders",
      auxPtrs: [{ at: i, label: "↑" }],
    });
  }
  let j = 0;
  let hit = -1;
  for (let i = 0; i < text.length; i++) {
    while (j > 0 && text[i] !== pat[j]) j = pre[j - 1]!;
    if (text[i] === pat[j]) j++;
    steps.push({
      say: `read "${text[i]}" — ${j} letter${j === 1 ? "" : "s"} of the want now agree`,
      cells: word(text, { [i]: "cmp" }),
      aux: word(pat, { ...(j > 0 ? span(0, j, "hot") : {}) }),
      auxKey: "want",
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("agreed", j)],
    });
    if (j === pat.length) {
      hit = i - pat.length + 1;
      break;
    }
  }
  steps.push(
    hit >= 0
      ? {
          say: `the want is complete — "${pat}" sits at ${hit}, the text was never re-read`,
          cells: word(text, span(hit, hit + pat.length, "done")),
          aux: word(pat, allMark(pat.length, "done")),
          auxKey: "want",
        }
      : { say: "the text ended — the want is not here", cells: word(text) },
  );
  return { name: "kmp", steps };
}

/** 3 — rabin-karp: compare window sums first, letters only when they agree. */
export function rabinKarp(text: string, pat: string): Demo {
  const code = (s: string): number =>
    [...s].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const steps: Step[] = [
    {
      say: `rabin–karp: a window is judged by its sum — "${pat}" sums to ${code(pat)}`,
      cells: word(text),
      aux: word(pat),
      auxKey: "want",
      vars: [vr("want", code(pat))],
    },
  ];
  let hit = -1;
  for (let i = 0; i + pat.length <= text.length; i++) {
    const win = text.slice(i, i + pat.length);
    const h = code(win);
    steps.push({
      say: `window "${win}" sums to ${h} — ${h === code(pat) ? "the sums agree, check the letters" : "not the want, slide on"}`,
      cells: word(
        text,
        span(i, i + pat.length, h === code(pat) ? "cmp" : "cmp"),
      ),
      aux: word(pat),
      auxKey: "want",
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("sum", h), vr("want", code(pat))],
    });
    if (h !== code(pat)) continue;
    const same = win === pat;
    steps.push({
      say: same
        ? `letter by letter — "${win}" is the want`
        : `letter by letter — "${win}" holds the same letters in another order, not the want`,
      cells: word(text, span(i, i + pat.length, same ? "done" : "swap")),
      aux: word(pat, allMark(pat.length, same ? "done" : "cmp")),
      auxKey: "want",
      ptrs: [{ at: i, label: "i" }],
    });
    if (same) {
      hit = i;
      break;
    }
  }
  if (hit >= 0)
    steps.push({
      say: `"${pat}" sits at ${hit} — one sum per window, letters checked only on a tie`,
      cells: word(text, span(hit, hit + pat.length, "done")),
    });
  return { name: "rabin-karp", steps };
}

/** 4 — anagram: count the letters of one word up, of the other down. */
export function anagram(a: string, b: string): Demo {
  const letters = [...new Set([...a, ...b])].sort();
  const counts = new Array<number>(letters.length).fill(0);
  const at = (ch: string): number => letters.indexOf(ch);
  const row = (marks?: Record<number, Mark>): Step["cells"] =>
    cells(counts, marks);
  const steps: Step[] = [
    {
      say: `is "${a}" an anagram of "${b}"? count the letters of the first up`,
      cells: word(a),
      aux: row(),
      auxKey: letters.join(" "),
    },
  ];
  for (let i = 0; i < a.length; i++) {
    const c = at(a[i]!);
    counts[c]!++;
    steps.push({
      say: `"${a[i]}" — one more, it now has ${counts[c]}`,
      cells: word(a, { [i]: "cmp" }),
      aux: row({ [c]: "hot" }),
      auxKey: letters.join(" "),
      auxPtrs: [{ at: c, label: "↑" }],
    });
  }
  let ok = true;
  for (let i = 0; i < b.length; i++) {
    const c = at(b[i]!);
    counts[c]!--;
    const gone = counts[c]! < 0;
    if (gone) ok = false;
    steps.push({
      say: gone
        ? `"${b[i]}" counts below zero — "${b}" has too many`
        : `"${b[i]}" — one gone, ${counts[c]} left`,
      cells: word(b, { [i]: gone ? "swap" : "cmp" }),
      aux: row({ [c]: gone ? "swap" : "hot" }),
      auxKey: letters.join(" "),
      auxPtrs: [{ at: c, label: "↑" }],
    });
    if (gone) break;
  }
  steps.push({
    say:
      ok && counts.every((v) => v === 0)
        ? `every count is zero — "${a}" and "${b}" hold the same letters`
        : `the counts disagree — not anagrams`,
    cells: done(b),
    aux: row(
      ok && counts.every((v) => v === 0)
        ? allMark(counts.length, "done")
        : undefined,
    ),
    auxKey: letters.join(" "),
  });
  return { name: "anagram", steps };
}

/** 5 — palindrome: two fingers walk inward, the letters must agree. */
export function palindrome(w: string): Demo {
  const steps: Step[] = [
    {
      say: `is "${w}" the same both ways? two fingers walk inward`,
      cells: word(w),
    },
  ];
  let ok = true;
  let i = 0;
  let j = w.length - 1;
  const settled: Record<number, Mark> = {};
  while (i < j) {
    const same = w[i] === w[j];
    if (!same) ok = false;
    steps.push({
      say: same
        ? `"${w[i]}" and "${w[j]}" agree — both settle`
        : `"${w[i]}" is not "${w[j]}" — not a palindrome`,
      cells: word(w, { ...settled, [i]: "cmp", [j]: "cmp" }),
      ptrs: [
        { at: i, label: "i" },
        { at: j, label: "j" },
      ],
    });
    settled[i] = "done";
    settled[j] = "done";
    i++;
    j--;
  }
  steps.push({
    say: ok
      ? `the fingers met — "${w}" reads the same both ways`
      : `a pair disagreed — "${w}" is not a palindrome`,
    cells: word(w, settled),
  });
  return { name: "palindrome", steps };
}

/** 6 — reverse words: split, swap the ends inward, join. */
export function reverseWords(s: string): Demo {
  const ws = s.split(" ");
  const steps: Step[] = [
    {
      say: `reverse the words of "${s}" — split on spaces first`,
      cells: cells(ws),
    },
  ];
  let i = 0;
  let j = ws.length - 1;
  while (i < j) {
    [ws[i], ws[j]] = [ws[j]!, ws[i]!];
    steps.push({
      say: `"${ws[j]}" and "${ws[i]}" swap — the ends walk inward`,
      cells: cells(ws, { [i]: "swap", [j]: "swap" }),
      ptrs: [
        { at: i, label: "i" },
        { at: j, label: "j" },
      ],
    });
    i++;
    j--;
  }
  steps.push({
    say: `join with spaces — "${ws.join(" ")}"`,
    cells: cells(ws, allMark(ws.length, "done")),
  });
  return { name: "reverse words", steps };
}

/** 7 — first unique: count every letter, then find the first loner. */
export function firstUnique(s: string): Demo {
  const letters = [...new Set([...s])];
  const counts = new Array<number>(letters.length).fill(0);
  const at = (ch: string): number => letters.indexOf(ch);
  const row = (marks?: Record<number, Mark>): Step["cells"] =>
    cells(counts, marks);
  const steps: Step[] = [
    {
      say: `the first letter of "${s}" that appears once — count them all first`,
      cells: word(s),
      aux: row(),
      auxKey: letters.join(" "),
    },
  ];
  for (let i = 0; i < s.length; i++) {
    const c = at(s[i]!);
    counts[c]!++;
    steps.push({
      say: `"${s[i]}" — now seen ${counts[c]} time${counts[c] === 1 ? "" : "s"}`,
      cells: word(s, { [i]: "cmp" }),
      aux: row({ [c]: "hot" }),
      auxKey: letters.join(" "),
      auxPtrs: [{ at: c, label: "↑" }],
    });
  }
  let pick = -1;
  for (let i = 0; i < s.length; i++) {
    const c = at(s[i]!);
    const lone = counts[c] === 1;
    steps.push({
      say: lone
        ? `"${s[i]}" was seen once — the first loner`
        : `"${s[i]}" was seen ${counts[c]} — not alone`,
      cells: word(s, { [i]: lone ? "pick" : "cmp" }),
      aux: row({ [c]: lone ? "pick" : "hot" }),
      auxKey: letters.join(" "),
      auxPtrs: [{ at: c, label: "↑" }],
    });
    if (lone) {
      pick = i;
      break;
    }
  }
  steps.push({
    say:
      pick >= 0
        ? `"${s[pick]}" at ${pick} is the answer`
        : "no letter stands alone",
    cells: word(s, pick >= 0 ? { [pick]: "done" } : undefined),
  });
  return { name: "first unique", steps };
}

/** 8 — char frequency: every letter counted, the busiest wins. */
export function charFreq(s: string): Demo {
  const letters = [...new Set([...s])].sort();
  const counts = new Array<number>(letters.length).fill(0);
  const at = (ch: string): number => letters.indexOf(ch);
  const steps: Step[] = [
    {
      say: `how often does each letter of "${s}" appear? one sweep counts them`,
      cells: word(s),
      aux: cells(counts),
      auxKey: letters.join(" "),
    },
  ];
  for (let i = 0; i < s.length; i++) {
    const c = at(s[i]!);
    counts[c]!++;
    steps.push({
      say: `"${s[i]}" — ${counts[c]} so far`,
      cells: word(s, { [i]: "cmp" }),
      aux: cells(counts, { [c]: "hot" }),
      auxKey: letters.join(" "),
      auxPtrs: [{ at: c, label: "↑" }],
    });
  }
  let best = 0;
  for (let c = 1; c < counts.length; c++)
    if (counts[c]! > counts[best]!) best = c;
  steps.push({
    say: `"${letters[best]}" is the busiest — ${counts[best]} of ${s.length}`,
    cells: done(s),
    aux: cells(counts, { [best]: "pick" }),
    auxKey: letters.join(" "),
  });
  return { name: "char frequency", steps };
}

/** 9 — run-length encode: a letter and how many times it repeats. */
export function rleEncode(s: string): Demo {
  const out: string[] = [];
  const steps: Step[] = [
    {
      say: `run-length encode "${s}" — every run becomes a letter and its count`,
      cells: word(s),
      aux: [],
      auxKey: "code",
    },
  ];
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    let j = i;
    while (j < s.length && s[j] === ch) j++;
    const run = j - i;
    out.push(`${ch}${run}`);
    steps.push({
      say: `"${ch}" runs ${run} time${run === 1 ? "" : "s"} — it goes out as "${ch}${run}"`,
      cells: word(s, span(i, j, "hot")),
      aux: cells(out, allMark(out.length, "done")),
      auxKey: "code",
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("run", run)],
    });
    i = j;
  }
  steps.push({
    say: `the code reads "${out.join(" ")}" — ${s.length} letters pressed into ${out.length} pairs`,
    cells: done(s),
    aux: cells(out, allMark(out.length, "done")),
    auxKey: "code",
  });
  return { name: "run-length encode", steps };
}

/** 10 — run-length decode: letter, count, repeat. */
export function rleDecode(s: string): Demo {
  const out: string[] = [];
  const steps: Step[] = [
    {
      say: `decode "${s}" — a letter, then how many times to write it`,
      cells: word(s),
      aux: [],
      auxKey: "text",
    },
  ];
  for (let i = 0; i + 1 < s.length; i += 2) {
    const ch = s[i]!;
    const n = Number(s[i + 1]);
    for (let t = 0; t < n; t++) out.push(ch);
    steps.push({
      say: `"${ch}" ${n} time${n === 1 ? "" : "s"} — the text grows to ${out.length}`,
      cells: word(s, span(i, i + 2, "cmp")),
      aux: cells(out, allMark(out.length, "hot")),
      auxKey: "text",
      ptrs: [{ at: i, label: "i" }],
    });
  }
  steps.push({
    say: `the text reads "${out.join("")}"`,
    cells: done(s),
    aux: cells(out, allMark(out.length, "done")),
    auxKey: "text",
  });
  return { name: "run-length decode", steps };
}

/** 11 — common prefix: compare the columns, stop at the first split. */
export function commonPrefix(words: string[]): Demo {
  const steps: Step[] = [
    {
      say: `what do ${words.map((w) => `"${w}"`).join(", ")} share from the start? read the columns`,
      cells: word(words[0]!),
    },
  ];
  let col = 0;
  let prefix = "";
  const shortest = Math.min(...words.map((w) => w.length));
  while (col < shortest) {
    const ch = words[0]![col]!;
    const same = words.every((w) => w[col] === ch);
    steps.push({
      say: same
        ? `column ${col}: every word has "${ch}" — the prefix grows`
        : `column ${col}: the words split here — the prefix stops at "${prefix}"`,
      cells: word(words[0]!, { [col]: same ? "cmp" : "swap" }),
      aux: word(
        prefix + (same ? ch : ""),
        allMark(prefix.length + (same ? 1 : 0), "done"),
      ),
      auxKey: "prefix",
      ptrs: [{ at: col, label: "col" }],
    });
    if (!same) break;
    prefix += ch;
    col++;
  }
  steps.push({
    say: prefix ? `the shared start is "${prefix}"` : "the words share nothing",
    cells: done(words[0]!),
    aux: prefix ? word(prefix, allMark(prefix.length, "done")) : [],
    auxKey: "prefix",
  });
  return { name: "common prefix", steps };
}

/** 12 — count vowels: one sweep, a bump on every a e i o u. */
export function countVowels(s: string): Demo {
  const vowels = "aeiou";
  const steps: Step[] = [
    {
      say: `count the vowels of "${s}" — one sweep, a bump on every a e i o u`,
      cells: word(s),
    },
  ];
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const hit = vowels.includes(s[i]!.toLowerCase());
    if (hit) n++;
    steps.push({
      say: hit
        ? `"${s[i]}" is a vowel — the count is ${n}`
        : `"${s[i]}" is not a vowel`,
      cells: word(s, { [i]: hit ? "hot" : "cmp" }),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("vowels", n)],
    });
  }
  steps.push({
    say: `the sweep is done — ${n} vowel${n === 1 ? "" : "s"} in "${s}"`,
    cells: done(s),
    vars: [vr("vowels", n)],
  });
  return { name: "count vowels", steps };
}

/** 13 — rotation: does one word live inside its own doubled self? */
export function rotation(a: string, b: string): Demo {
  const steps: Step[] = [
    {
      say: `is "${b}" a rotation of "${a}"? cut at every place and compare`,
      cells: word(a),
      aux: word(b),
      auxKey: "want",
    },
  ];
  let hit = -1;
  for (let k = 0; k < a.length; k++) {
    const rot = a.slice(k) + a.slice(0, k);
    const same = rot === b;
    steps.push({
      say: same
        ? `cut at ${k}: "${rot}" — that is the want`
        : `cut at ${k}: "${rot}" — not it`,
      cells: word(a, span(k, a.length, "hot")),
      aux: word(b, allMark(b.length, same ? "done" : "cmp")),
      auxKey: "want",
      vars: [vr("cut", k), vr("turns into", rot)],
    });
    if (same) {
      hit = k;
      break;
    }
  }
  steps.push({
    say:
      hit >= 0
        ? `"${b}" is "${a}" turned by ${hit} — a rotation`
        : `no cut of "${a}" makes "${b}"`,
    cells: word(a, hit >= 0 ? span(hit, a.length, "done") : undefined),
  });
  return { name: "rotation", steps };
}

/** 14 — subsequence: the letters in order, gaps allowed. */
export function isSubsequence(sub: string, s: string): Demo {
  const steps: Step[] = [
    {
      say: `is "${sub}" inside "${s}" in order? two fingers, gaps allowed`,
      cells: word(s),
      aux: word(sub),
      auxKey: "want",
    },
  ];
  let i = 0;
  for (let j = 0; j < s.length && i < sub.length; j++) {
    const hit = s[j] === sub[i];
    if (hit) i++;
    steps.push({
      say: hit
        ? `"${s[j]}" takes care of want letter ${i - 1} — both move on`
        : `"${s[j]}" is not wanted here — the text moves on`,
      cells: word(s, { [j]: hit ? "hot" : "cmp" }),
      aux: word(sub, i > 0 ? span(0, i, "done") : undefined),
      auxKey: "want",
      ptrs: [{ at: j, label: "j" }],
      auxPtrs: [{ at: Math.min(i, sub.length - 1), label: "i" }],
    });
  }
  steps.push({
    say:
      i === sub.length
        ? `every letter of "${sub}" was met in order — a subsequence`
        : `the text ran out with "${sub.slice(i)}" still wanted — not a subsequence`,
    cells: done(s),
    aux: word(sub, i === sub.length ? allMark(sub.length, "done") : undefined),
    auxKey: "want",
  });
  return { name: "subsequence", steps };
}

/** 15 — case flip: every letter swaps its case. */
export function caseFlip(s: string): Demo {
  const steps: Step[] = [
    {
      say: `flip the case of "${s}" — every letter swaps sides`,
      cells: word(s),
      aux: [],
      auxKey: "flip",
    },
  ];
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const flipped =
      ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase();
    out += flipped;
    steps.push({
      say: `"${ch}" becomes "${flipped}"`,
      cells: word(s, { [i]: "cmp" }),
      aux: word(out, allMark(out.length, "done")),
      auxKey: "flip",
      ptrs: [{ at: i, label: "i" }],
    });
  }
  steps.push({
    say: `the flip reads "${out}"`,
    cells: done(s),
    aux: word(out, allMark(out.length, "done")),
    auxKey: "flip",
  });
  return { name: "case flip", steps };
}

/** 16 — atoi: skip the spaces, read the sign, gather the digits. */
export function atoi(s: string): Demo {
  const steps: Step[] = [
    {
      say: `read the number inside "${s}" — skip spaces, note the sign, gather digits`,
      cells: word(s),
    },
  ];
  let i = 0;
  while (i < s.length && s[i] === " ") {
    steps.push({
      say: `" " — a space, skipped`,
      cells: word(s, { [i]: "cmp" }),
      ptrs: [{ at: i, label: "i" }],
    });
    i++;
  }
  let sign = 1;
  if (s[i] === "-" || s[i] === "+") {
    sign = s[i] === "-" ? -1 : 1;
    steps.push({
      say: `"${s[i]}" — the number is ${sign < 0 ? "negative" : "positive"}`,
      cells: word(s, { [i]: "hot" }),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("sign", sign < 0 ? "-" : "+")],
    });
    i++;
  }
  let value = 0;
  while (i < s.length && s[i] !== undefined && s[i]! >= "0" && s[i]! <= "9") {
    value = value * 10 + Number(s[i]);
    steps.push({
      say: `"${s[i]}" — the number reads ${value * sign}`,
      cells: word(s, span(0, i + 1, "hot")),
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("value", value * sign)],
    });
    i++;
  }
  steps.push({
    say: `"${s[i] ?? ""}" is not a digit — the answer is ${value * sign}`,
    cells: word(s, span(0, i, "done")),
    vars: [vr("value", value * sign)],
  });
  return { name: "atoi", steps };
}

/** 17 — caesar: every letter slides three along, z wraps to c. */
export function caesar(s: string, shift = 3): Demo {
  const steps: Step[] = [
    {
      say: `a caesar of "${s}": every letter slides ${shift} along, z wraps to a`,
      cells: word(s),
      aux: [],
      auxKey: "code",
    },
  ];
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const base = ch === ch.toUpperCase() ? 65 : 97;
    const moved = String.fromCharCode(
      ((ch.charCodeAt(0) - base + shift) % 26) + base,
    );
    out += moved;
    steps.push({
      say: `"${ch}" slides ${shift} to "${moved}"`,
      cells: word(s, { [i]: "cmp" }),
      aux: word(out, allMark(out.length, "done")),
      auxKey: "code",
      ptrs: [{ at: i, label: "i" }],
      vars: [vr("shift", shift)],
    });
  }
  steps.push({
    say: `the secret reads "${out}" — slide back ${shift} to undo it`,
    cells: done(s),
    aux: word(out, allMark(out.length, "done")),
    auxKey: "code",
  });
  return { name: "caesar", steps };
}

/** 18 — longest palindrome: expand around every center, keep the best. */
export function longestPalindrome(s: string): Demo {
  const steps: Step[] = [
    {
      say: `the longest palindrome inside "${s}" — try every center and expand`,
      cells: word(s),
    },
  ];
  let bestLo = 0;
  let bestLen = 1;
  const grow = (lo: number, hi: number): void => {
    while (lo >= 0 && hi < s.length && s[lo] === s[hi]) {
      const len = hi - lo + 1;
      const better = len > bestLen;
      if (better) {
        bestLo = lo;
        bestLen = len;
      }
      steps.push({
        say: `"${s.slice(lo, hi + 1)}" reads both ways${better ? ` — the best so far, ${len} long` : ""}`,
        cells: word(s, {
          ...span(bestLo, bestLo + bestLen, "hot"),
          [lo]: "cmp",
          [hi]: "cmp",
        }),
        vars: [vr("best", s.slice(bestLo, bestLo + bestLen))],
      });
      lo--;
      hi++;
    }
  };
  for (let c = 0; c < s.length; c++) {
    steps.push({
      say: `center at "${s[c]}" — grow odd and even`,
      cells: word(s, { [c]: "pick", ...span(bestLo, bestLo + bestLen, "hot") }),
      ptrs: [{ at: c, label: "c" }],
    });
    grow(c, c);
    grow(c, c + 1);
  }
  steps.push({
    say: `"${s.slice(bestLo, bestLo + bestLen)}" is the longest palindrome here`,
    cells: word(s, span(bestLo, bestLo + bestLen, "done")),
  });
  return { name: "longest palindrome", steps };
}
