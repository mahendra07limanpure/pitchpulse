import { NextRequest, NextResponse } from "next/server";
const cookie = "pitchpulse_session";
type Context = { params: Promise<{ action: string }> };
const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function session(req: NextRequest, { params }: Context) {
  const { action } = await params;
  const write = req.method === "POST";
  if (
    write &&
    (!process.env.WEB_ORIGIN ||
      req.headers.get("origin") !== process.env.WEB_ORIGIN ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")
  )
    return reply({}, 403);
  const feature =
    [
      "summaries",
      "access",
      "mode",
      "chat",
      "ask",
      "commentary",
      "predictions",
      "leaderboard",
      "predictions/me",
    ].includes(action === "mine" ? "predictions/me" : action) &&
    (!write ||
      action === "access" ||
      action === "mode" ||
      action === "chat" ||
      action === "predictions" ||
      action === "ask");
  if (
    !feature &&
    (write ? !["login", "signup", "logout"].includes(action) : action !== "me")
  )
    return reply({}, 404);
  if (action === "logout") {
    const res = reply({});
    res.cookies.delete(cookie);
    return res;
  }
  const token = req.cookies.get(cookie)?.value;
  if (
    (!write || feature) &&
    !token &&
    (write || action !== "chat") &&
    !["leaderboard", "summaries", "commentary"].includes(action)
  )
    return reply({}, 401);
  if (write && Number(req.headers.get("content-length") ?? Infinity) > 16384)
    return reply({}, 413);
  try {
    const api = await fetch(
      (process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL) +
        (feature
          ? "/api/matches/demo/" +
            (action === "mine" ? "predictions/me" : action)
          : "/api/auth/" + action),
      {
        method: req.method,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: feature
          ? {
              "Content-Type": "application/json",
              ...(token ? { Authorization: "Bearer " + token } : {}),
            }
          : write
            ? { "Content-Type": "application/json" }
            : { Authorization: "Bearer " + token },
        body: write ? await req.text() : undefined,
      },
    );
    const data = await api.json();
    if (!api.ok) return reply({ error: data.error }, api.status);
    if (feature)
      return reply(
        action === "ask"
          ? { ...data, source: api.headers.get("X-Answer-Source") }
          : data,
        api.status,
      );
    const { id, name, email, role } = data.user;
    const res = reply({ user: { id, name, email, role } }, api.status);
    if (write)
      res.cookies.set(cookie, data.token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
    return res;
  } catch {
    return reply(
      { error: { message: "Service unavailable. Please retry." } },
      503,
    );
  }
}
export { session as GET, session as POST };
