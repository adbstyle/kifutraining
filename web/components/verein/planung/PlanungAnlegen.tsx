"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { legePlanungAnAktion } from "@/lib/actions/planung";
import { PLANUNG_NAME_MAX } from "@/lib/planung";
import { NameDialog } from "./Dialoge";

/** Die Planung des Vereins beginnen, mit ihrer ersten Option (#733 AK 2). */
export function PlanungAnlegen({ vereinId }: { vereinId: string }) {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOffen(true)}>
        Planung beginnen
      </Button>
      {offen && (
        <NameDialog
          titel="Planung beginnen"
          knopf="Beginnen"
          label="Name der ersten Option"
          anfang="Option A"
          max={PLANUNG_NAME_MAX}
          aktion={(name) => legePlanungAnAktion(vereinId, name)}
          onClose={() => setOffen(false)}
          onFertig={() => setOffen(false)}
        />
      )}
    </>
  );
}
