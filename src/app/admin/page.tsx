import { AppHeader } from "@/components/shell/app-header";
import { ScreenPlaceholder } from "@/components/screen-placeholder";

// Mock: design/mock/Admin-Games.dc.html. Full list in docs/design.md §4.
export default async function AdminPage() {
  return (
    <>
      <AppHeader mode="admin" active="tournament" />
      <ScreenPlaceholder title="Tournament (admin)" mocks="Admin-Games · M-Admin-Games" />
    </>
  );
}
