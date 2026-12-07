import { requireSession } from "@/lib/guards";

// Everything on the site needs a signed-in work account. Pages render <AppHeader /> themselves
// because the phone back link differs per page.
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return children;
}
