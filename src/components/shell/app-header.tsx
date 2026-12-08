import { requireSession } from "@/lib/guards";
import { initials } from "@/lib/format";
import { Header, type AdminTab, type HeaderMode } from "./header";

/**
 * The header for a page. Reads the signed-in viewer (redirects to /signin if there is none)
 * and fills in the initials and the role-based links. Put it at the top of each page:
 *
 *   <AppHeader />                                        // site screens
 *   <AppHeader back={{ label: "Dec 2026", href: "/" }} /> // phone back link
 *   <AppHeader mode="admin" active="people" />
 *   <AppHeader mode="scorer" />
 */
export async function AppHeader({
  mode = "site",
  active,
  back,
}: {
  mode?: HeaderMode;
  active?: AdminTab;
  back?: { label: string; href: string };
}) {
  const viewer = await requireSession();
  return (
    <Header
      mode={mode}
      active={active}
      initials={initials(viewer.name)}
      name={viewer.name}
      email={viewer.email}
      manage={viewer.isAdmin}
      score={viewer.isScorer}
      back={back}
    />
  );
}
