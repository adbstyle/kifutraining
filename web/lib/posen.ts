// Die Haltungen der Spieler-Figur (Epic #47, #722): welche es gibt, wie sie
// heissen, was sie zeigen und in welchen Ansichten es sie gibt. Editor,
// Styleguide und KI-Katalog lesen dieselbe Liste.
//
// Gespeichert wird am Element ein einziger Wert, die Pose: Haltung plus
// Ansicht. Ohne Zusatz gilt die Grundansicht der Haltung, «-vorne» und
// «-hinten» zeigen dieselbe Haltung von dort. Gespeicherte Werte bleiben —
// eine Pose umzubenennen, liesse bestehende Figuren verschwinden.
//
// REIN: keine Importe, auch Skripte laden die Datei.

/** Haltungen im Stütz und am Boden (#723). */
const BODEN = [
  "liegestuetz",
  "unterarmstuetz",
  "seitstuetz",
  "schulterbruecke",
  "vierfuesslerstand",
  "hund",
  "krebsgang",
  "kriechen",
  "bauchlage",
  "rueckenlage",
  "sitzen",
] as const;
type BodenHaltung = (typeof BODEN)[number];

/** Haltungen für Balance und Beinkraft (#725). */
const BALANCE = ["einbeinstand", "standwaage", "kniebeuge", "ausfallschritt", "knien"] as const;
type BalanceHaltung = (typeof BALANCE)[number];

/** Hüpfen und Springen (#726). */
const SPRUNG = ["huepfen", "springen", "froschsprung"] as const;
type SprungHaltung = (typeof SPRUNG)[number];

/** Haltungen, die aus einem Skelett gerechnet werden (`figur-skelette.ts`). */
export type SkelettHaltung = BodenHaltung | BalanceHaltung | SprungHaltung;

type SpielPose =
  | "stehen"
  | "stehen-hinten"
  | "laufen"
  | "laufen-hinten"
  | "dribbeln"
  | "passen"
  | "schiessen"
  | "graetschen";
export type SkelettPose = SkelettHaltung | `${SkelettHaltung}-${"vorne" | "hinten"}`;
export type SpielerPose = SpielPose | SkelettPose;

export const ANSICHTEN = ["seitlich", "vorne", "hinten"] as const;
export type Ansicht = (typeof ANSICHTEN)[number];
export const ANSICHT_LABEL: Record<Ansicht, string> = {
  seitlich: "Seitlich",
  vorne: "Von vorne",
  hinten: "Von hinten",
};

export type Haltung = {
  label: string;
  /** Was die Haltung ausmacht — für den KI-Assistenten. */
  beschreibung: string;
  /** Geläufige Zweitnamen, mit denen eine Übung die Haltung nennt. */
  auch: readonly string[];
  /** Die Pose je Ansicht; was fehlt, gibt es nicht. */
  posen: Readonly<Partial<Record<Ansicht, SpielerPose>>>;
};

const BODEN_TEXT: Record<BodenHaltung, Omit<Haltung, "posen">> = {
  liegestuetz: {
    label: "Liegestütz",
    beschreibung: "Arme gestreckt, Körper in einer Linie",
    auch: ["Push-up", "hoher Stütz"],
  },
  unterarmstuetz: {
    label: "Unterarmstütz",
    beschreibung: "auf den Unterarmen, Körper in einer Linie",
    auch: ["Plank", "Brett"],
  },
  seitstuetz: {
    label: "Seitstütz",
    beschreibung: "seitlich auf einem Arm, Hüfte oben",
    auch: ["Side Plank", "seitlicher Stütz"],
  },
  schulterbruecke: {
    label: "Schulterbrücke",
    beschreibung: "Rückenlage, Füsse aufgestellt, Hüfte hoch",
    auch: ["Brücke", "Beckenheben"],
  },
  vierfuesslerstand: {
    label: "Vierfüsslerstand",
    beschreibung: "auf Händen und Knien, Rücken flach",
    auch: ["Katzengang"],
  },
  hund: {
    label: "Hund",
    beschreibung: "Hände und Füsse am Boden, Beine gestreckt, Gesäss hoch",
    auch: ["herabschauender Hund", "Bärengang"],
  },
  krebsgang: {
    label: "Krebsgang",
    beschreibung: "auf Händen und Füssen, Bauch nach oben",
    auch: ["Krabbe", "Crab Walk"],
  },
  kriechen: {
    label: "Kriechen",
    beschreibung: "flach und tief am Boden vorwärts",
    auch: ["Robben"],
  },
  bauchlage: { label: "Bauchlage", beschreibung: "flach auf dem Bauch", auch: [] },
  rueckenlage: { label: "Rückenlage", beschreibung: "flach auf dem Rücken", auch: [] },
  sitzen: { label: "Sitzen", beschreibung: "am Boden, Beine nach vorne gestreckt", auch: ["Langsitz"] },
};

const BALANCE_TEXT: Record<BalanceHaltung, Omit<Haltung, "posen">> = {
  einbeinstand: {
    label: "Einbeinstand",
    beschreibung: "ein Bein angehoben",
    auch: ["auf einem Bein stehen", "Storchenstand"],
  },
  standwaage: {
    label: "Standwaage",
    beschreibung: "auf einem Bein, Oberkörper und anderes Bein waagrecht",
    auch: ["Waage"],
  },
  kniebeuge: { label: "Kniebeuge", beschreibung: "tief, Gesäss nach hinten", auch: ["tiefe Hocke", "Squat"] },
  ausfallschritt: {
    label: "Ausfallschritt",
    beschreibung: "grosser Schritt, vorderes Knie gebeugt",
    auch: ["Lunge"],
  },
  knien: { label: "Knien", beschreibung: "auf beiden Knien, Oberkörper aufrecht", auch: ["Kniestand"] },
};

const SPRUNG_TEXT: Record<SprungHaltung, Omit<Haltung, "posen">> = {
  huepfen: { label: "Einbeinig hüpfen", beschreibung: "in der Luft, ein Bein angezogen", auch: ["Hüpfen", "Hopserlauf"] },
  springen: { label: "Beidbeinig springen", beschreibung: "in der Luft, beide Beine", auch: ["Springen", "Strecksprung"] },
  froschsprung: { label: "Froschsprung", beschreibung: "aus der tiefen Hocke nach vorne", auch: ["Froschhüpfen"] },
};

const spiel = (
  label: string,
  beschreibung: string,
  posen: Haltung["posen"],
): Haltung => ({ label, beschreibung, auch: [], posen });

/** Aus einem Skelett gibt es jede Ansicht. */
const ausSkelett = (h: SkelettHaltung): Haltung["posen"] => ({ seitlich: h, vorne: `${h}-vorne`, hinten: `${h}-hinten` });

/** Alle Haltungen in Gruppen, in der Reihenfolge der Auswahl. */
export const HALTUNGS_GRUPPEN: readonly { label: string; haltungen: readonly Haltung[] }[] = [
  {
    label: "Spiel",
    haltungen: [
      spiel("Stehen", "aufrecht, Arme hängen", { vorne: "stehen", hinten: "stehen-hinten" }),
      spiel("Laufen", "im Laufschritt", { vorne: "laufen", hinten: "laufen-hinten" }),
      spiel("Dribbeln", "Lauf mit Ball am Fuss, ohne Ball gezeichnet", { seitlich: "dribbeln" }),
      spiel("Passen", "flacher Pass mit der Innenseite", { seitlich: "passen" }),
      spiel("Schiessen", "Schussbein hoch gestreckt", { seitlich: "schiessen" }),
      spiel("Grätschen", "Tackling am Boden", { seitlich: "graetschen" }),
    ],
  },
  {
    label: "Stütz und Boden",
    haltungen: BODEN.map((h) => ({ ...BODEN_TEXT[h], posen: ausSkelett(h) })),
  },
  {
    label: "Balance und Beinkraft",
    haltungen: BALANCE.map((h) => ({ ...BALANCE_TEXT[h], posen: ausSkelett(h) })),
  },
  {
    label: "Hüpfen und Springen",
    haltungen: SPRUNG.map((h) => ({ ...SPRUNG_TEXT[h], posen: ausSkelett(h) })),
  },
];

const HALTUNGEN = HALTUNGS_GRUPPEN.flatMap((g) => g.haltungen);

/** Alle speicherbaren Posen, in der Reihenfolge der Auswahl. */
export const SPIELER_POSEN: readonly SpielerPose[] = HALTUNGEN.flatMap((h) =>
  ANSICHTEN.flatMap((a) => h.posen[a] ?? []),
);

/** Ohne Angabe steht die Figur. */
export const STANDARD_POSE: SpielerPose = "stehen";

const JE_POSE = new Map(
  HALTUNGEN.flatMap((haltung) =>
    ANSICHTEN.flatMap((ansicht) => {
      const pose = haltung.posen[ansicht];
      return pose ? [[pose, { haltung, ansicht }] as const] : [];
    }),
  ),
);

/** Haltung und Ansicht einer Pose. */
export function poseTeile(pose: SpielerPose = STANDARD_POSE): { haltung: Haltung; ansicht: Ansicht } {
  return JE_POSE.get(pose)!;
}

/** Die Pose einer Haltung in der gewünschten Ansicht, sonst in ihrer ersten:
 *  Wer die Haltung wechselt, behält die Ansicht, wo es sie gibt. */
export function poseIn(haltung: Haltung, ansicht: Ansicht): SpielerPose {
  return haltung.posen[ansicht] ?? ANSICHTEN.flatMap((a) => haltung.posen[a] ?? [])[0];
}

/** Voller Name einer Pose, z. B. «Stehen, von hinten». */
export function poseName(pose?: SpielerPose): string {
  const { haltung, ansicht } = poseTeile(pose);
  return `${haltung.label}, ${ANSICHT_LABEL[ansicht].toLowerCase()}`;
}
