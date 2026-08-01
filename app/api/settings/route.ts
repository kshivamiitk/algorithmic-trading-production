import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { userSettings } from "@/db/schema";
import { apiError, ensureUser, requireAppUser } from "@/lib/auth";
import type { ThemeId } from "@/lib/domain";

const themes = new Set<ThemeId>(["terminal", "wealth", "midnight"]);

export async function GET() {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const db = getDb();
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1);
    if (!settings) {
      await db.insert(userSettings).values({ userId: user.id });
      return Response.json({ settings: { theme: "terminal", orderNotifications: true, riskNotifications: true, weeklyDigest: true, paperModeDefault: true } });
    }
    return Response.json({ settings });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireAppUser();
    await ensureUser(user);
    const payload = await request.json() as Record<string, unknown>;
    if (payload.theme !== undefined && !themes.has(payload.theme as ThemeId)) {
      return Response.json({ error: "Invalid theme" }, { status: 400 });
    }
    const values = {
      userId: user.id,
      theme: (payload.theme as ThemeId | undefined) ?? "terminal",
      orderNotifications: payload.orderNotifications === undefined ? true : Boolean(payload.orderNotifications),
      riskNotifications: payload.riskNotifications === undefined ? true : Boolean(payload.riskNotifications),
      weeklyDigest: payload.weeklyDigest === undefined ? true : Boolean(payload.weeklyDigest),
      paperModeDefault: payload.paperModeDefault === undefined ? true : Boolean(payload.paperModeDefault),
      updatedAt: new Date(),
    };
    await getDb().insert(userSettings).values(values).onConflictDoUpdate({ target: userSettings.userId, set: values });
    return Response.json({ settings: values });
  } catch (error) {
    return apiError(error);
  }
}
