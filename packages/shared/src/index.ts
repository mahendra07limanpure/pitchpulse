import { z } from "zod";
export const sequence = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().nonnegative());
export const scoreboard = z.object({
  runs: z.int(),
  wickets: z.int(),
  legalBalls: z.int(),
  overs: z.string(),
  runRate: z.number(),
});
export const inningsStatus = z.enum(["LIVE", "COMPLETE"]);
export const matchStatus = z.literal("LIVE");
export const extra = z.enum(["WIDE", "NO_BALL"]).nullable();
export const dismissal = z.literal("BOWLED").nullable();
const identity = {
  matchCycle: z.int(),
  innings: z.int(),
  inningsId: z.string(),
  score: scoreboard,
  isSimulated: z.literal(true),
};
export const matchSchema = z.object({
  ...identity,
  id: z.string(),
  name: z.string(),
  status: matchStatus,
  teamA: z.string(),
  teamB: z.string(),
  battingTeam: z.string(),
  bowlingTeam: z.string(),
  striker: z.string(),
  nonStriker: z.string(),
  bowler: z.string(),
  targetRuns: z.number().nullable(),
  lastSequence: z.int(),
  result: z.string().nullable(),
  freeHit: z.boolean(),
  simulated: z.literal(true),
  startSequence: z.int(),
});
export const ballSchema = z.object({
  commentary: z.string().nullable().optional(),
  ...identity,
  seq: z.int().positive(),
  matchId: z.string(),
  over: z.int(),
  ballNumber: z.int(),
  runs: z.int(),
  isLegal: z.boolean(),
  isWicket: z.boolean(),
  extraType: extra,
  extraRuns: z.int(),
  batsmanRuns: z.int(),
  dismissalType: dismissal,
  dismissedPlayerId: z.string().nullable(),
  strikerId: z.string(),
  nonStrikerId: z.string(),
  bowlerId: z.string(),
});
export const eventSchema = ballSchema.extend({
  type: z.literal("ball"),
  match: matchSchema.optional(),
  createdAt: z.string().optional(),
  commentaryStatus: z.string().optional(),
  totalRuns: z.int().optional(),
  batsman: z.string().optional(),
  bowler: z.string().optional(),
});
export const matchesSchema = z.object({ matches: z.array(matchSchema) });
export const historySchema = z.object({ balls: z.array(ballSchema) });
export type CricketEvent = z.infer<typeof eventSchema>;
export type MatchView = z.infer<typeof matchSchema>;
export type Delivery = z.infer<typeof ballSchema>;
export type MatchStatus = z.infer<typeof matchStatus>;
export type InningsStatus = z.infer<typeof inningsStatus>;
export type ExtraType = z.infer<typeof extra>;
export type DismissalType = z.infer<typeof dismissal>;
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
export const buckets = ["0-5", "6-10", "11+"] as const;
export const predictionInput = z.object({
  innings: z.int().min(1).max(2),
  over: z.int().min(1).max(20),
  bucket: z.enum(buckets),
  matchCycle: z.int().positive().optional(),
});
export const ranking = z.object({
  rank: z.int(),
  userId: z.string(),
  name: z.string(),
  points: z.int(),
  accuracy: z.number(),
});
const chatMessage = z.object({
  id: z.string(),
  name: z.string(),
  text: z.string(),
  createdAt: z.iso.datetime(),
});
export type ChatMessage = z.infer<typeof chatMessage>;
export const summarySchema = z.object({
  type: z.literal("innings_summary"),
  matchId: z.string(),
  inningsId: z.string(),
  innings: z.int(),
  matchCycle: z.int(),
  source: z.enum(["AI", "STANDARD"]),
  highlights: z.array(z.string()).length(3),
});
export type Summary = z.infer<typeof summarySchema>;
export const updateSchema = z.discriminatedUnion("type", [
  summarySchema,
  z.object({
    type: z.literal("chat"),
    matchId: z.string(),
    message: chatMessage,
  }),
  z.object({
    type: z.literal("commentary"),
    matchId: z.string(),
    ballSeq: z.int(),
    text: z.string(),
  }),
  z.object({
    type: z.literal("leaderboard"),
    matchId: z.string(),
    matchCycle: z.int(),
    leaderboard: z.array(ranking),
  }),
]);
export type Update = z.infer<typeof updateSchema>;
export type Ranking = z.infer<typeof ranking>;
