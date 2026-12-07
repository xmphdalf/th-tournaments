import { ScreenPlaceholder } from "@/components/screen-placeholder";

// Mock: design/mock/Main.dc.html. Full list in docs/design.md §4.
export default function SitePage() {
  return (
    <ScreenPlaceholder
      title="Home"
      mocks="Main, Home-Viewer · M-Home, M-Home-Viewer, M-Home-Scorer"
    />
  );
}
