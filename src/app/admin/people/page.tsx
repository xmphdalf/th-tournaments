import { AppHeader } from "@/components/shell/app-header";
import { ScreenPlaceholder } from "@/components/screen-placeholder";

// Mock: design/mock/Admin-People.dc.html. Full list in docs/design.md §4.
export default async function AdminPeoplePage() {
  return (
    <>
      <AppHeader mode="admin" active="people" />
      <ScreenPlaceholder title="People" mocks="Admin-People · M-Admin-People" />
    </>
  );
}
