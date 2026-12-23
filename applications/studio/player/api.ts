// Disposable fixtures, isolated per run. These are sample accounts only.
export const accounts = () => new Map([["demo@example.com", "pavlus"]]);
export function handle(
  users: Map<string, string>,
  path: string,
  body: unknown,
) {
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== "string" || email.length > 128) return 400;
  const key = email.toLowerCase();
  if (path === "/reset" && users.has(key)) {
    users.set(key, "pavlus");
    return 200;
  }
  if (typeof password !== "string" || password.length > 128) return 400;
  if (path === "/login") return users.get(key) === password ? 200 : 401;
  if (path === "/register" && !users.has(key) && users.size < 50) {
    users.set(key, password);
    return 201;
  }
  return 400;
}
