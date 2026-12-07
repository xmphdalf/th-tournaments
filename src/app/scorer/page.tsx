import { AppHeader } from "@/components/shell/app-header";
import { ScreenPlaceholder } from "@/components/screen-placeholder";

// Mock: design/mock/Scorer-Home.dc.html. Full list in docs/design.md §4.
export default async function ScorerPage() {
  return (
    <>
      <AppHeader mode="scorer" />
      <ScreenPlaceholder title="Score matches" mocks="Scorer-Home · W-Scorer-Home" />
    </>
  );
}
