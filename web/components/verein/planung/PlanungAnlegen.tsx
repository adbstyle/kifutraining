"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { BeginnenDialog } from "./Dialoge";

/** Die Planung des Vereins beginnen, mit ihrer ersten Option (#733 AK 2). */
export function PlanungAnlegen({ vereinId, saisons }: { vereinId: string; saisons: number[] }) {
  const [offen, setOffen] = useState(false);
  return (
    // Der Leerzustand darum zentriert; der Dialog erbte das sonst.
    <div className="text-left">
      <Button aria-haspopup="dialog" onClick={() => setOffen(true)}>
        Planung beginnen
      </Button>
      {offen && <BeginnenDialog vereinId={vereinId} saisons={saisons} onClose={() => setOffen(false)} />}
    </div>
  );
}
