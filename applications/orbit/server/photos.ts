import { randomBytes } from "node:crypto";
import { httpEffector as http, sql } from "@pavlus/server";
import type { Query } from "./database.ts";

export type PhotoRequest = {
  method: string;
  path: string;
  body?: Buffer;
  headers: Record<string, string>;
};
export async function photoRequest(
  req: PhotoRequest,
  me: number,
  query: Query,
) {
  if (req.method === "GET") {
    const name = req.path.slice(7, -4);
    const {
      rows: [file],
    } = await query(sql`select content,mime from uploads where name=${name}`);
    return file
      ? http.respond({
          body: file.content as Buffer,
          headers: {
            "content-type": String(file.mime),
            "cache-control": "private,max-age=86400",
            "content-security-policy": "default-src 'none'; sandbox",
          },
        })
      : http.text("Photo missing", 404);
  }
  const { origin, host } = req.headers;
  if (
    origin !== "http://" + host ||
    !/^(127\.0\.0\.1|localhost):\d+$/.test(host)
  )
    return http.text("Invalid origin", 403);
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length < 24 || bytes.length > 4194304)
    return http.text("Invalid size", 400);
  const sig = bytes.subarray(0, 8).toString("hex");
  const mime =
    sig === "89504e470d0a1a0a"
      ? "image/png"
      : sig.startsWith("ffd8ff")
        ? "image/jpeg"
        : null;
  if (!mime || mime !== req.headers["content-type"])
    return http.text("JPEG or PNG required", 415);
  const name = "file-" + randomBytes(16).toString("hex");
  await query(
    sql`insert into uploads(name,owner_id,mime,content) values(${name},${me},${mime},${bytes})`,
  );
  return http.json({ ref: name }, 201);
}
