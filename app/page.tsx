import Dashboard from "@/app/dashboard";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { stableUserId } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function Home() {
  const authenticated = await getChatGPTUser();
  const user = authenticated
    ? { id: stableUserId(authenticated.email), email: authenticated.email, displayName: authenticated.displayName }
    : { id: "guest", email: "guest@quantflow.demo", displayName: "Ananya Rao" };
  return <Dashboard user={user} />;
}
