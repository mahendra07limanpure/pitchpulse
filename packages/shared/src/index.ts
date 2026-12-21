export const healthPath = "/api/health";
export const healthResponse = { status: "ok" } as const;
export function isHealthy(data: unknown) {
  return (
    typeof data === "object" &&
    data !== null &&
    "status" in data &&
    data.status === healthResponse.status
  );
}
