import { AppHeader } from "@/components/shell/app-header";
import { ScreenPlaceholder } from "@/components/screen-placeholder";

// Mock: design/mock/Main.dc.html. Full list in docs/design.md §4.
export default async function SitePage() {
  return (
    <>
      <AppHeader />
      (
      <ScreenPlaceholder
        title="Home"
        mocks="Main, Home-Viewer · M-Home, M-Home-Viewer, M-Home-Scorer"
      />
      )
    </>
  );
}
