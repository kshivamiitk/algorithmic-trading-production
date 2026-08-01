import { eq } from "drizzle-orm";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { stableUserId } from "@/lib/domain";
import { isDemoMode, runtimeEnv } from "@/lib/runtime";

export type AppUser = { id: string; email: string; displayName: string };

export class AuthenticationError extends Error {
  status = 401;
}

export async function getAppUser(): Promise<AppUser | null> {
  const authenticated = await getChatGPTUser();
  if (authenticated) {
    return {
      id: stableUserId(authenticated.email),
      email: authenticated.email,
      displayName: authenticated.displayName,
    };
  }

  if (isDemoMode()) {
    const email = runtimeEnv().DEMO_USER_EMAIL ?? "ananya@quantflow.demo";
    return { id: stableUserId(email), email, displayName: "Ananya Rao" };
  }
  return null;
}

export async function requireAppUser(): Promise<AppUser> {
  const user = await getAppUser();
  if (!user) throw new AuthenticationError("Sign in is required");
  return user;
}

export async function ensureUser(user: AppUser) {
  const db = getDb();
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.id, user.id)).limit(1);
  if (existing.length === 0) {
    await db.insert(users).values(user);
  } else {
    await db.update(users).set({ displayName: user.displayName, updatedAt: new Date() }).where(eq(users.id, user.id));
  }
}

export function apiError(error: unknown) {
  if (error instanceof AuthenticationError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : "Unexpected error";
  console.error("api_error", { message });
  return Response.json({ error: "The request could not be completed" }, { status: 500 });
}
