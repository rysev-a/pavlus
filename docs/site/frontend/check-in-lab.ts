import { checkIn } from "../examples/development/check-in.js";

const friday = { show: "Friday", count: 4 };
const saturday = { show: "Saturday", count: 12 };
export const initialOrder = { saturdayFirst: true };

export function checkInLab({ saturdayFirst }: typeof initialOrder) {
  const replies = saturdayFirst ? [saturday, friday] : [friday, saturday];
  let state: { openShow: string; count: number | null } = {
    openShow: saturday.show,
    count: null,
  };
  let screen: number | null = null;
  const rows = replies.map((payload, index) => {
    const effects = checkIn({ id: "loaded", payload }, state);
    for (const effect of effects) {
      if (effect.plugin === "store") state = effect.value;
      if (effect.plugin === "screen") screen = effect.value;
    }
    return {
      index,
      show: payload.show,
      direct: payload.count,
      wrongShow: payload.show !== state.openShow,
      checked: screen ?? "Waiting",
    };
  });
  return {
    rows,
    fridayFirst: String(!saturdayFirst),
    saturdayFirst: String(saturdayFirst),
  };
}
