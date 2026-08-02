import Dashboard from "@/app/dashboard";
import { requireChatGPTUser } from "@/app/chatgpt-auth";
import { getAppUser } from "@/lib/auth";
import { stableUserId } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function Home() {
  const current = await getAppUser();
  const authenticated = current ? null : await requireChatGPTUser("/");
  const user = current ?? { id: stableUserId(authenticated.email), email: authenticated.email, displayName: authenticated.displayName };
  return <Dashboard user={user} />;
}
