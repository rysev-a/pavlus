import { tryReplies, type Action } from "../examples/development/lifetimes.ts";

const cases: { action: Action; label: string; note: string }[] = [
  {
    action: "keep",
    label: "Keep both",
    note: "Both cards still own their requests. Both replies reach the application.",
  },
  {
    action: "close",
    label: "Close card 7",
    note: "Only cards.7 ends. The loader remains available and card 8 receives its reply.",
  },
  {
    action: "reopen",
    label: "Reopen card 7",
    note: "The two requests for cards.7 have different signals. Only the new one can deliver a result for card 7.",
  },
  {
    action: "remove",
    label: "Remove loader",
    note: "Both callbacks belong to the removed plugin. The engine can still process other messages.",
  },
  {
    action: "replace",
    label: "Reinstall loader",
    note: "A new loader has its own controller. Only the new request succeeds.",
  },
];

// Each run has an independent engine. The view only reads the captured results.
export function lifetimeLab() {
  const results = cases.map(({ action }) => tryReplies(action));
  return ({ selected }: { selected: number }) => ({
    choices: cases.map(({ label, note }, index) => ({
      index,
      label,
      note,
      pressed: String(selected === index),
      hidden: String(selected !== index),
    })),
    rows: ["First request", "Second request", "New request"].map(
      (label, index) => {
        const outcome = results[selected][index];
        return {
          label,
          index,
          path: outcome?.scope ?? "—",
          status: !outcome
            ? "No request"
            : outcome.aborted
              ? "Aborted"
              : "Active",
          result: !outcome ? "—" : outcome.delivered ? "Delivered" : "Ignored",
          delivered: !!outcome?.delivered,
          aborted: !!outcome?.aborted,
        };
      },
    ),
  });
}
