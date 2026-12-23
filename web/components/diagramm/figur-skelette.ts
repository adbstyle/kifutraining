/**
 * Körperhaltungen der Spieler-Figur als Skelette im Raum (Epic #722).
 *
 * Eine Haltung braucht bis zu drei Ansichten. Statt jede von Hand zu zeichnen,
 * steht hier einmal, wo die Gelenke liegen; `figur-projektion.ts` zeichnet
 * daraus jede Ansicht im Stil der übrigen Figuren.
 *
 * Achsen: x zeigt dorthin, wo der Kopf liegt bzw. hinschaut, y nach oben
 * (Boden = 0), z zur linken Körperseite. Eine stehende Figur ist rund 200
 * hoch, wie im Zeichen-Raum von `figur.tsx`.
 */
import type { Ansicht, SkelettHaltung } from "@/lib/posen";

export type Raumpunkt = readonly [x: number, y: number, z: number];
/** Arm: Ellbogen und Hand. Bein: Knie und Knöchel. */
type Glied = readonly [Raumpunkt, Raumpunkt];
export type Paar<T> = { l: T; r: T };

/** Wie der Kopf in einer Ansicht liegt: welche Zeichnung, wie weit gedreht
 *  (Grad im Uhrzeigersinn) und ob er nach links statt rechts blickt. */
export type Kopflage = { ansicht: "vorne" | "hinten" | "profil"; drehung?: number; spiegeln?: boolean };

/** Was eine Ansicht anders braucht als das Grundskelett: Von vorne und hinten
 *  verdeckte Glieder rücken etwas nach aussen, damit man sie sieht. */
type Gelenke = {
  schulter: Raumpunkt;
  huefte: Raumpunkt;
  kopf: Raumpunkt;
  arme: Paar<Glied>;
  beine: Paar<Glied>;
};

export type Skelett = Gelenke & {
  /** `boden`: liegt mit der Mitte auf dem Anker; `stand`: steht auf derselben
   *  Linie wie die stehende Figur; `sprung`: schwebt darüber. */
  lage: "boden" | "stand" | "sprung";
  /** Richtung der Zehen, für beide Füsse oder je Seite. */
  zehen: Raumpunkt | Paar<Raumpunkt>;
  /** Schulter- und Hüftachse stehen übereinander (Seitstütz). */
  hochkant?: boolean;
  /** Blickwinkel von oben in Grad, je Ansicht. */
  neigung?: Partial<Record<Ansicht, number>>;
  /** Wie weit sich der Körper von vorne und hinten zur Seite dreht, in Grad:
   *  Was sich nur nach vorne und hinten bewegt, sähe man sonst nicht. */
  wendung?: Partial<Record<Ansicht, number>>;
  /** Wie stark Nahes grösser wird (nur vorne und hinten). */
  tiefenwirkung?: number;
  /** Rückt den Kopf in der Zeichenreihenfolge nach hinten (+) oder vorne (−). */
  kopfEbene?: Partial<Record<Ansicht, number>>;
  kopflage: Record<Ansicht, Kopflage>;
  /** Abweichende Gelenke von vorne und hinten. */
  frontal?: Partial<Gelenke>;
  nurVorne?: Partial<Gelenke>;
  nurHinten?: Partial<Gelenke>;
};

const p = (x: number, y: number, z = 0): Raumpunkt => [x, y, z];
/** Beide Seiten gleich, `z` nach aussen gespiegelt. */
const beide = (
  gelenk: readonly [number, number],
  ende: readonly [number, number],
  z: number,
  zEnde = z,
): Paar<Glied> => ({
  l: [p(...gelenk, z), p(...ende, zEnde)],
  r: [p(...gelenk, -z), p(...ende, -zEnde)],
});

const AUFRECHT: Record<Ansicht, Kopflage> = {
  seitlich: { ansicht: "profil" },
  vorne: { ansicht: "vorne" },
  hinten: { ansicht: "hinten" },
};
const kopf = (seitlich: Kopflage, frontal: Partial<Record<Ansicht, Kopflage>> = {}) => ({
  ...AUFRECHT,
  ...frontal,
  seitlich,
});

export const SKELETTE: Record<SkelettHaltung, Skelett> = {
  liegestuetz: {
    lage: "boden",
    schulter: p(0, 56), huefte: p(-38, 45), kopf: p(42, 74),
    arme: beide([1, 31], [2, 7], 24),
    beine: beide([-74, 31], [-108, 18], 10),
    zehen: p(0.35, -1),
    neigung: { vorne: 30, hinten: 24 },
    frontal: { arme: beide([2, 32], [6, 7], 40, 46), beine: beide([-74, 31], [-108, 18], 12, 16) },
    kopflage: kopf({ ansicht: "profil", drehung: 30 }),
  },
  unterarmstuetz: {
    lage: "boden",
    schulter: p(0, 46), huefte: p(-38, 40), kopf: p(42, 64),
    arme: beide([0, 8], [30, 7], 22),
    beine: beide([-74, 29], [-108, 18], 10),
    zehen: p(0.35, -1),
    neigung: { vorne: 32, hinten: 26 },
    frontal: { arme: beide([0, 8], [32, 7], 42, 24), beine: beide([-74, 25], [-108, 17], 12, 16) },
    kopflage: kopf({ ansicht: "profil", drehung: 30 }),
  },
  seitstuetz: {
    lage: "boden",
    hochkant: true,
    schulter: p(0, 54), huefte: p(-37, 38), kopf: p(43, 76),
    arme: { l: [p(2, 96), p(4, 136)], r: [p(2, 10, -2), p(10, 7, -22)] },
    beine: { l: [p(-74, 26), p(-108, 18)], r: [p(-74, 18), p(-106, 9)] },
    zehen: p(-0.2, 0.1, -1),
    neigung: { vorne: 34, hinten: 26 },
    frontal: {
      schulter: p(0, 56, 8), huefte: p(-37, 40), kopf: p(40, 78, 14),
      arme: { l: [p(2, 96, 30), p(4, 132, 44)], r: [p(2, 30, -22), p(6, 7, -34)] },
      beine: { l: [p(-74, 28, -4), p(-108, 20, -8)], r: [p(-74, 16, -6), p(-106, 9, -12)] },
    },
    kopflage: kopf(
      { ansicht: "vorne", drehung: 62 },
      { vorne: { ansicht: "profil", drehung: -14, spiegeln: true }, hinten: { ansicht: "hinten", drehung: -22 } },
    ),
  },
  schulterbruecke: {
    lage: "boden",
    // Seitlich fällt der Rumpf flach ab und die Knie liegen klar vor der Hüfte,
    // sonst sieht es nach Rückenlage mit angezogenen Knien aus.
    schulter: p(34, 17), huefte: p(-10, 48), kopf: p(77, 25),
    arme: beide([4, 8], [-22, 7], 26),
    beine: beide([-54, 66], [-62, 14], 11),
    zehen: p(-1, -0.3),
    neigung: { vorne: 32, hinten: 38 },
    kopfEbene: { hinten: 6 },
    frontal: {
      schulter: p(18, 20), huefte: p(-20, 58), kopf: p(62, 28),
      arme: beide([-2, 8], [-20, 7], 44, 50), beine: beide([-54, 64], [-58, 14], 16, 20),
    },
    kopflage: kopf(
      { ansicht: "profil", drehung: 92, spiegeln: true },
      { vorne: { ansicht: "vorne", drehung: 180 }, hinten: { ansicht: "vorne" } },
    ),
  },
  vierfuesslerstand: {
    lage: "boden",
    schulter: p(0, 56), huefte: p(-42, 52), kopf: p(40, 76),
    arme: beide([0, 31], [2, 7], 22),
    beine: beide([-44, 10], [-82, 9], 12),
    zehen: p(-1, -0.1),
    neigung: { vorne: 30, hinten: 22 },
    frontal: { arme: beide([2, 32], [6, 7], 38, 40), beine: beide([-44, 10], [-86, 9], 16, 20) },
    kopflage: kopf({ ansicht: "profil", drehung: 20 }),
  },
  hund: {
    lage: "boden",
    schulter: p(-12, 62), huefte: p(-44, 98), kopf: p(8, 34),
    arme: beide([18, 36], [50, 7], 24),
    beine: beide([-64, 56], [-86, 14], 12),
    zehen: p(1, -0.25),
    neigung: { vorne: 20, hinten: 22 },
    kopfEbene: { vorne: -4 },
    frontal: { arme: beide([18, 36], [50, 7], 34, 42), beine: beide([-64, 56], [-86, 14], 26, 34) },
    // Von hinten zeigt der Kopf nur Haar: Ein Gesicht zwischen den Beinen liest
    // man als Ansicht von vorne.
    nurHinten: { kopf: p(14, 30), beine: beide([-64, 56], [-86, 14], 20, 26) },
    kopflage: kopf(
      { ansicht: "profil", drehung: 130 },
      { vorne: { ansicht: "hinten", drehung: 180 }, hinten: { ansicht: "hinten", drehung: 180 } },
    ),
  },
  krebsgang: {
    lage: "boden",
    schulter: p(18, 54), huefte: p(-24, 48), kopf: p(56, 80),
    arme: beide([30, 32], [30, 7], 24),
    beine: beide([-60, 60], [-66, 14], 13),
    zehen: p(-1, -0.3),
    neigung: { vorne: 30, hinten: 18 },
    kopfEbene: { hinten: 6 },
    frontal: { arme: beide([26, 30], [28, 7], 42, 50), beine: beide([-60, 60], [-66, 14], 20, 26) },
    kopflage: kopf(
      { ansicht: "profil", drehung: 48, spiegeln: true },
      { vorne: { ansicht: "hinten" }, hinten: { ansicht: "vorne" } },
    ),
  },
  kriechen: {
    lage: "boden",
    schulter: p(0, 22), huefte: p(-40, 20), kopf: p(34, 42),
    arme: { l: [p(18, 8, 32), p(40, 7, 30)], r: [p(38, 10, -34), p(80, 7, -36)] },
    beine: { l: [p(-76, 12, 12), p(-114, 9, 14)], r: [p(4, 12, -46), p(-34, 8, -52)] },
    zehen: p(-1, -0.1),
    neigung: { seitlich: 26, vorne: 50, hinten: 40 },
    tiefenwirkung: 0.003,
    frontal: {
      arme: { l: [p(4, 8, 44), p(26, 7, 34)], r: [p(24, 8, -40), p(58, 7, -38)] },
      beine: { l: [p(-76, 12, 16), p(-112, 9, 20)], r: [p(-26, 9, -46), p(-60, 8, -42)] },
    },
    kopflage: kopf({ ansicht: "profil", drehung: 10 }),
  },
  bauchlage: {
    lage: "boden",
    schulter: p(0, 18), huefte: p(-38, 17), kopf: p(42, 28),
    arme: beide([-16, 9], [-42, 7], 30),
    beine: beide([-76, 11], [-112, 9], 11),
    zehen: p(-1, -0.1),
    neigung: { vorne: 42, hinten: 42 },
    frontal: { arme: beide([-4, 9], [-10, 7], 42, 62), beine: beide([-76, 11], [-112, 10], 14, 18) },
    kopflage: kopf({ ansicht: "profil", drehung: 75 }, { vorne: { ansicht: "hinten", drehung: 180 } }),
  },
  rueckenlage: {
    lage: "boden",
    schulter: p(0, 18), huefte: p(-38, 17), kopf: p(42, 28),
    // Seitlich liegt eine Hand auf dem Bauch: So ist die Rückenlage auch ohne
    // Blick aufs Gesicht von der Bauchlage zu unterscheiden.
    arme: { l: [p(-20, 14, 26), p(-24, 38, 4)], r: [p(-20, 14, -28), p(-26, 40, -8)] },
    beine: beide([-76, 12], [-110, 11], 11),
    zehen: p(-0.1, 1),
    // Von hinten flach gesehen: Die Sohlen stehen vorne, das Gesicht liegt
    // dahinter. Von weiter oben sähe es aus, als sässe die Figur.
    neigung: { vorne: 42, hinten: 24 },
    kopfEbene: { hinten: 6 },
    frontal: { arme: beide([-4, 9], [-10, 7], 42, 62), beine: beide([-76, 11], [-112, 10], 14, 18) },
    kopflage: kopf(
      { ansicht: "profil", drehung: 90, spiegeln: true },
      { vorne: { ansicht: "vorne", drehung: 180 }, hinten: { ansicht: "vorne" } },
    ),
  },
  sitzen: {
    lage: "boden",
    schulter: p(-6, 58), huefte: p(0, 20), kopf: p(0, 106),
    arme: beide([14, 42], [34, 32], 22),
    beine: beide([38, 26], [76, 11], 11),
    zehen: p(0.15, 1),
    neigung: { vorne: 26, hinten: 30 },
    frontal: { arme: beide([-10, 34], [-12, 7], 38, 42), beine: beide([38, 24], [74, 11], 20, 32) },
    kopflage: AUFRECHT,
  },
  einbeinstand: {
    lage: "stand",
    schulter: p(0, 120), huefte: p(0, 84), kopf: p(2, 170),
    // Hände in den Hüften: Mit ausgebreiteten Armen sah es nach Hüpfen aus.
    arme: beide([-22, 100], [4, 88], 38, 22),
    beine: { l: [p(0, 46, 8), p(0, 12, 6)], r: [p(36, 78, -10), p(30, 42, -10)] },
    zehen: p(1, -0.1),
    // Von vorne und hinten steht das Knie zur Seite, der Fuss am Standbein:
    // Ein nach vorne gehobenes Knie verdeckte sich selbst.
    frontal: {
      arme: beide([0, 116], [0, 122], 48, 72),
      beine: { l: [p(0, 46, 6), p(0, 12, 6)], r: [p(12, 66, -48), p(6, 50, -8)] },
    },
    kopflage: AUFRECHT,
  },
  standwaage: {
    lage: "stand",
    schulter: p(36, 90), huefte: p(0, 84), kopf: p(78, 108),
    arme: { l: [p(42, 92, 46), p(44, 96, 68)], r: [p(42, 84, -46), p(44, 78, -68)] },
    beine: { l: [p(0, 46, 4), p(0, 12, 3)], r: [p(-38, 94, -8), p(-76, 106, -8)] },
    zehen: { l: p(1, -0.1), r: p(-1, 0.1) },
    wendung: { vorne: 58, hinten: 58 },
    kopflage: kopf({ ansicht: "profil", drehung: 10 }),
  },
  kniebeuge: {
    lage: "stand",
    schulter: p(4, 78), huefte: p(-16, 44), kopf: p(14, 126),
    arme: beide([32, 78], [60, 80], 20),
    beine: beide([26, 46], [2, 12], 30, 26),
    zehen: p(1, -0.1),
    wendung: { vorne: 45, hinten: 45 },
    kopflage: AUFRECHT,
  },
  ausfallschritt: {
    lage: "stand",
    schulter: p(2, 92), huefte: p(0, 56), kopf: p(4, 142),
    arme: beide([-16, 78], [4, 60], 40),
    beine: { l: [p(-26, 18, 10), p(-62, 18, 10)], r: [p(42, 52, -12), p(44, 12, -12)] },
    zehen: { l: p(0.3, -1), r: p(1, -0.1) },
    wendung: { vorne: 50, hinten: 50 },
    kopflage: AUFRECHT,
  },
  knien: {
    lage: "stand",
    schulter: p(0, 86), huefte: p(0, 50), kopf: p(2, 136),
    arme: beide([2, 64], [8, 44], 28),
    beine: beide([4, 11], [-36, 10], 12),
    zehen: p(-1, -0.1),
    // Beide Unterschenkel müssen zu sehen sein, sonst wirkt es wie ein
    // Ausfallschritt: darum stark gedreht, von weiter oben und mit Abstand
    // zwischen den Knien. Die Hände bleiben oben, damit sie nichts verdecken.
    neigung: { vorne: 34, hinten: 28 },
    wendung: { vorne: 75, hinten: 65 },
    frontal: { arme: beide([-6, 70], [6, 56], 32, 26), beine: beide([4, 11], [-38, 10], 22, 26) },
    kopflage: AUFRECHT,
  },
  huepfen: {
    lage: "sprung",
    schulter: p(4, 136), huefte: p(0, 100), kopf: p(8, 186),
    arme: { l: [p(24, 122, 24), p(44, 136, 20)], r: [p(-24, 122, -24), p(-42, 134, -24)] },
    beine: { l: [p(0, 66, 8), p(-6, 32, 6)], r: [p(34, 94, -10), p(24, 60, -12)] },
    zehen: { l: p(0.4, -1), r: p(0.8, -0.5) },
    wendung: { vorne: -35, hinten: 40 },
    frontal: { arme: { l: [p(16, 122, 42), p(26, 138, 58)], r: [p(-10, 118, -42), p(-18, 104, -58)] } },
    kopflage: AUFRECHT,
  },
  springen: {
    lage: "sprung",
    schulter: p(4, 136), huefte: p(-6, 100), kopf: p(8, 186),
    arme: { l: [p(26, 152, 22), p(50, 174, 22)], r: [p(24, 152, -22), p(46, 172, -22)] },
    beine: beide([20, 78], [-4, 50], 11),
    zehen: p(0.8, -0.6),
    wendung: { vorne: 15, hinten: 15 },
    frontal: { arme: beide([20, 158], [30, 182], 42, 58) },
    kopflage: AUFRECHT,
  },
  froschsprung: {
    lage: "sprung",
    schulter: p(10, 106), huefte: p(-22, 80), kopf: p(38, 144),
    arme: beide([34, 84], [54, 64], 14, 10),
    beine: beide([8, 68], [-34, 44], 36, 28),
    zehen: p(-0.3, -1),
    wendung: { vorne: 25, hinten: 25 },
    frontal: { beine: beide([6, 72], [-20, 42], 48, 38) },
    kopflage: AUFRECHT,
  },
};
