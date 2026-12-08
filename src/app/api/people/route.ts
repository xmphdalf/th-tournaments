import { z } from "zod";
import { db } from "@/lib/db";
import { api, body, ApiError } from "@/lib/backend/http";
const select = { id: true, name: true, isScorer: true };
export const GET = (request: Request) =>
  api(request, "admin", async () =>
    Response.json(await db.person.findMany({ select, orderBy: { name: "asc" } })),
  );
export const POST = (req: Request) =>
  api(req, "admin", async () => {
    const { email, name } = z
      .object({
        email: z.email().transform((e) => e.toLowerCase()),
        name: z.string().trim().min(1).max(200),
      })
      .parse(await body(req));
    if (!email.endsWith("@" + (process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co").toLowerCase()))
      throw new ApiError(400, "Use a work email.");
    return Response.json(
      await db.person.upsert({
        where: { email },
        create: { email, name, isScorer: true },
        update: { isScorer: true },
        select,
      }),
    );
  });
