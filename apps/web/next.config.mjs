import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
const file = new URL("../../.env", import.meta.url);
if (existsSync(file))
  process.env.WEB_ORIGIN ??= parseEnv(readFileSync(file, "utf8")).WEB_ORIGIN;
const api =
  process.env.NEXT_PUBLIC_API_URL ??
  (existsSync(file)
    ? parseEnv(readFileSync(file, "utf8")).NEXT_PUBLIC_API_URL
    : undefined);
if (
  !api ||
  !/^https?:$/.test(new URL(api).protocol) ||
  new URL(api).origin !== api
)
  throw Error("Invalid NEXT_PUBLIC_API_URL");
export default {
  transpilePackages: ["@pitchpulse/shared"],
  env: { NEXT_PUBLIC_API_URL: api },
  devIndicators: false,
};
