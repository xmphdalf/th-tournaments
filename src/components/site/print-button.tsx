"use client";

import { Button } from "@/components/ui/button";

/** "Print or save as PDF": the browser's print sheet, where Save as PDF is one of the printers. */
export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      Print or save as PDF
    </Button>
  );
}
