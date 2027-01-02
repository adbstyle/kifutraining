"use client";

import { useActionState } from "react";
import { Button, SectionMessage } from "@/components/ui";
import { NutzungHaken } from "@/components/konto/NutzungHaken";
import { nutzungZustimmen, type AuthState } from "@/lib/actions/auth";

const initial: AuthState = { status: "idle" };

export function ZustimmenForm({ ziel }: { ziel: string }) {
  const [state, formAction, pending] = useActionState(nutzungZustimmen, initial);
  return (
    <form noValidate action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="redirect" value={ziel} />
      {state.status === "error" && !state.feld && (
        <SectionMessage appearance="error">{state.message}</SectionMessage>
      )}
      <NutzungHaken fehler={state.feld === "nutzung" ? state.message : undefined} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Wird gespeichert …" : "Zustimmen und weiter"}
      </Button>
    </form>
  );
}
