"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { MailCheck, UserPlus } from "lucide-react";
import { TextField, PasswordField, Button } from "@/components/ui";
import { NutzungHaken } from "@/components/konto/NutzungHaken";
import { register, type AuthState } from "@/lib/actions/auth";
import { NUTZUNG_TEXT } from "@/lib/rechtliches";

const initial: AuthState = { status: "idle" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className="w-full">
      <UserPlus size={18} strokeWidth={2} aria-hidden />
      {pending ? "Konto wird erstellt …" : "Konto erstellen"}
    </Button>
  );
}

export function RegisterForm() {
  const [state, formAction] = useActionState(register, initial);
  // React leert das Formular nach jeder Aktion, auch die Passwörter. Der Haken
  // bleibt darum im Zustand, und fehlt er, wird gar nicht erst abgeschickt.
  const [haken, setHaken] = useState(false);
  const [hakenFehlt, setHakenFehlt] = useState(false);

  if (state.status === "confirm") {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <MailCheck size={40} strokeWidth={1.5} className="text-primary" aria-hidden />
        <h2 className="type-title-large text-on-surface">Fast geschafft</h2>
        <p className="type-body-medium text-on-surface-mittel">
          Wir haben einen Bestätigungslink an{" "}
          <strong className="text-on-surface">{state.email}</strong> geschickt.
          Öffne ihn, um deine Registrierung abzuschliessen.
        </p>
      </div>
    );
  }

  const isError = state.status === "error" && state.feld !== "nutzung";
  return (
    <form
      noValidate
      action={formAction}
      onSubmit={(e) => {
        // Das Feld selbst, nicht der Zustand: Der Haken kann gesetzt sein,
        // bevor das JavaScript geladen ist.
        const gesetzt = new FormData(e.currentTarget).has("nutzung");
        setHaken(gesetzt);
        setHakenFehlt(!gesetzt);
        if (!gesetzt) e.preventDefault();
      }}
      className="flex flex-col gap-5"
    >
      <TextField
        label="E-Mail-Adresse"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
        error={isError}
      />
      <PasswordField
        label="Passwort"
        name="password"
        autoComplete="new-password"
        required
        minLength={8}
        error={isError}
        supportingText={isError ? state.message : "Mindestens 8 Zeichen."}
      />
      <PasswordField
        label="Passwort wiederholen"
        name="confirm"
        autoComplete="new-password"
        required
        minLength={8}
        error={isError}
      />
      <NutzungHaken
        gesetzt={haken}
        onGesetzt={(v) => {
          setHaken(v);
          if (v) setHakenFehlt(false);
        }}
        fehler={hakenFehlt ? NUTZUNG_TEXT.fehlt : state.feld === "nutzung" ? state.message : undefined}
      />
      <SubmitButton />
    </form>
  );
}
