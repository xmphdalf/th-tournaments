import { requireScorerSession } from "@/lib/guards";

export default async function ScorerLayout({ children }: { children: React.ReactNode }) {
  await requireScorerSession();
  return children;
}
