import type { Message, Effect } from "@pavlus/client";
import {
  routerEffector as router,
  type Location,
} from "@pavlus/client/plugins/router";

const navigation = (type: string) => ({ plugin: "navigation", type });

export function siteApp({ id, payload }: Message): Effect[] {
  switch (id) {
    case "start":
      return [
        ...(payload
          ? [
              {
                ...router.navigate(String(payload), { replace: true }),
                plugin: "address",
              },
            ]
          : []),
        router.listen("route"),
        { plugin: "labels", type: "observe" },
      ];
    case "link":
      return [router.navigate(String(payload))];
    case "route": {
      const { path, search, hash } = payload as Location;
      const lesson = path.match(/\/docs\/(guide\/routing(?:\/.*)?)$/)?.[1];
      return [{ ...navigation("sync"), lesson, search, hash }];
    }
    case "resize":
      return [navigation("center")];
    case "scroll":
      return [navigation("edges")];
    default:
      return [];
  }
}
