import { z } from "zod";
import { createInput, upload } from "@/lib/backend/tournaments";
import { EventCommand as command } from "@/lib/match-events";
import { settings } from "@/lib/backend/fixtures";
import { input as decision } from "@/lib/backend/decisions";

function operation(
  tag: string,
  summary: string,
  access: string,
  schema?: z.ZodType,
  example?: object,
  success = 200,
) {
  return {
    tags: [tag],
    summary,
    description: access,
    security: access === "Public" ? [] : [{ session: [] }],
    ...(schema
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }),
                ...(example ? { example } : {}),
              },
            },
          },
        }
      : {}),
    responses: {
      [success]: { description: "Success" },
      400: { description: "Invalid request" },
      401: { description: "Sign in required" },
      403: { description: "Permission denied" },
      404: { description: "Resource missing" },
      409: { description: "State conflict" },
      422: { description: "Invalid setup" },
    },
  };
}
export function GET() {
  const string = z.string(),
    id = z.string().min(1),
    admin = "Admin",
    view = "Signed-in viewer",
    game = "Games",
    tour = "Tournaments",
    match = "Matches";
  const paths = {
    "/health": { get: operation("Session", "Check database readiness", "Public") },
    "/me": { get: operation("Session", "Read current identity and permissions", view) },
    "/people": {
      get: operation("People", "List people", admin),
      post: operation(
        "People",
        "Add a scorer",
        admin,
        z.object({ name: string, email: z.email() }),
      ),
    },
    "/scorer/matches": { get: operation(match, "List my assigned matches", "Scorer or admin") },
    "/tournaments": {
      get: operation(tour, "List tournaments", view),
      post: operation(
        tour,
        "Create tournament",
        admin,
        createInput,
        {
          name: "Pilot tournament",
          startsOn: new Date().toISOString().slice(0, 10),
          endsOn: new Date(Date.now() + 604800000).toISOString().slice(0, 10),
          events: ["TT_SINGLES"],
        },
        201,
      ),
    },
    "/tournaments/{id}": {
      get: operation(tour, "Read tournament and games", view),
      patch: operation(
        tour,
        "Edit tournament",
        admin,
        z.object({
          name: string.optional(),
          startsOn: z.iso.date().optional(),
          endsOn: z.iso.date().optional(),
        }),
      ),
    },
    "/tournaments/{id}/registrations": {
      get: operation(tour, "List registrations", admin),
      post: operation(tour, "Preview or commit CSV import", admin, upload, {
        fileName: "pilot.csv",
        preview: true,
        csv: "Timestamp,Full Name,Email,Games\n2026-12-01T10:00:00Z,Player One,one@example.com,TT singles\n2026-12-01T10:00:00Z,Player Two,two@example.com,TT singles",
      }),
    },
    "/games/{id}": { get: operation(game, "Read game, entries and matches", view) },
    "/games/{id}/standings": { get: operation(game, "Read standings", view) },
    "/games/{id}/entries": {
      put: operation(
        game,
        "Set singles entries or pairs, or cricket teams",
        admin,
        z.object({
          groups: z.array(z.array(id).min(1).max(2)).max(200).optional(),
          teams: z
            .array(z.object({ name: z.string().max(60), members: z.array(id).max(40) }))
            .max(64)
            .optional(),
        }),
      ),
    },
    "/games/{id}/fixtures": {
      post: operation(game, "Preview or generate fixtures", admin, settings, {
        format: "KNOCKOUT",
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        endsAt: new Date(Date.now() + 90000000).toISOString(),
        venueCount: 1,
        slotMinutes: 30,
        preview: true,
      }),
    },
    "/games/{id}/withdrawals": {
      post: operation(
        game,
        "Preview or apply withdrawal",
        admin,
        z.object({ entryId: id, preview: z.boolean().default(true) }),
      ),
    },
    "/matches/{matchId}": {
      get: operation(match, "Read match", view),
      patch: operation(
        match,
        "Assign or clear scorer",
        admin,
        z.object({ scorerId: id.nullable() }),
      ),
    },
    "/matches/{matchId}/events": {
      get: operation(match, "Read score and current sequence", view),
      post: operation(
        match,
        "Append scoring event",
        "Any scorer or admin. Match participants cannot score. START makes you the match's scorer; while it is live, other scorers get 409 until they take it over.",
        command,
        { requestId: "start-1", expectedSeq: 0, event: { type: "START", mode: "SIMPLE" } },
      ),
    },
    "/matches/{matchId}/take-over": {
      post: operation(
        match,
        "Take over a live match from its scorer",
        "Any scorer or admin. Match participants cannot score.",
      ),
    },
    "/matches/{matchId}/decisions": {
      post: operation(match, "Preview or apply organiser decision", admin, decision, {
        expectedSeq: 0,
        preview: true,
        decision: { type: "WALKOVER", missing: "A" },
      }),
    },
  };
  return Response.json({
    openapi: "3.1.0",
    info: {
      title: "Tournament endpoints",
      version: "1.0.0",
      description:
        "Use the sign-in form above, then Try it out. Writes affect this pilot database.",
    },
    servers: [{ url: "/api" }],
    components: {
      securitySchemes: {
        session: {
          type: "apiKey",
          in: "cookie",
          name:
            process.env.NODE_ENV === "production"
              ? "__Secure-better-auth.session_token"
              : "better-auth.session_token",
          description: "Set automatically when you sign in above.",
        },
      },
    },
    paths: Object.fromEntries(
      Object.entries(paths).map(([path, ops]) => [
        path,
        {
          ...ops,
          parameters: [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
            name: m[1],
            in: "path",
            required: true,
            schema: { type: "string" },
          })),
        },
      ]),
    ),
  });
}
