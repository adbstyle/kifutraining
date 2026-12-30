import Link from "next/link";
import { cn } from "@/lib/cn";

export interface TabNavItem {
  label: string;
  href: string;
  current?: boolean;
}

/* Ansichts-Umschalter innerhalb eines Gegenstands — dieselbe Sache, mehrere
   Sichten darauf (etwa ein Team mit Plan, Trainings und Verwaltung).

   Bewusst Links und keine Schaltflächen: jede Ansicht hat ihre eigene Adresse,
   ist damit weitergebbar und der Zurück-Schritt des Browsers funktioniert.
   Deshalb auch kein Auswahl-Baustein (`ChoiceChipGroup`, `Select`) — die sind
   Eingabefelder für eine Auswahl, kein Navigationsmittel, und ihr Wert lebt im
   Formularzustand.

   Die offene Ansicht trägt einen Strich in Primary, die Reiter stehen in
   `type-title-small` und normal gesetzt. `aria-current` macht die offene
   Ansicht auch ohne die Farbe erkennbar.

   Reicht die Breite nicht, brechen die Reiter in eine zweite Zeile um, statt
   seitlich zu rollen: Mobile Browser zeigen keine Scrollleiste, ein Reiter
   ausserhalb des Bilds wäre weder als offen noch als vorhanden zu erkennen
   (gemessen #656: vier Reiter brauchen 505 px, bei 375 px Fensterbreite
   bleiben 343 px). Unter «Spieler:innen» eines Teams stehen bis zu fünf
   Reiter (#704); der Telefon-Entwurf bricht sie ebenso um (`flex-wrap`). */
export function TabNav({
  items,
  ariaLabel,
  className,
  scroll,
}: {
  items: TabNavItem[];
  /** Benennt, wozwischen gewechselt wird — z. B. „Ansichten des Teams". */
  ariaLabel: string;
  className?: string;
  /** `false`: Der Wechsel bleibt an der Stelle, statt nach oben zu springen —
   *  für Reiter in einer Spalte neben einer langen Liste (Termin, #435). */
  scroll?: boolean;
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className={cn("border-b border-linie", className)}
    >
      <ul className="-mb-px flex flex-wrap gap-x-1">
        {items.map((item) => (
          // Der Name und nicht das Ziel: Zwei Reiter dürfen auf dieselbe
          // Adresse zeigen (im Styleguide tun es drei), gleich heissen dürfen
          // sie in einer Leiste nie.
          <li key={item.label} className="max-w-full">
            <Link
              href={item.href}
              scroll={scroll}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                "state focus-ring type-title-small relative flex h-9 items-center gap-2 whitespace-nowrap px-3 transition-colors",
                item.current ? "text-on-surface" : "text-on-surface-mittel",
              )}
            >
              {/* Freie Namen (Optionen der Kaderplanung) können breiter als ein Handy sein. */}
              <span className="truncate">{item.label}</span>
              {item.current && (
                <span
                  aria-hidden
                  className="absolute inset-x-3 bottom-0 h-[2px] bg-primary"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
