/**
 * Zeichnet ein Skelett (`figur-skelette.ts`) in einer Ansicht: Gelenke auf die
 * Ebene werfen, Nahes grösser und zuletzt zeichnen, Glieder als runde Striche.
 * Ergebnis ist Markup im Zeichen-Raum von `figur.tsx` — dazu, was die übrige
 * App von der Haltung wissen muss: Rahmen, Hände, Lage des Kopfs.
 */
import { dv } from "@/lib/diagramm-farben";
import type { Ansicht } from "@/lib/posen";
import type { Punkt } from "@/lib/diagramm";
import type { Kopflage, Paar, Raumpunkt, Skelett } from "./figur-skelette";

export type Projektion = {
  /** Körper hinter und vor dem Kopf. */
  vor: string;
  nach: string;
  kopf: { ansicht: Kopflage["ansicht"]; transform: string };
  haende: readonly [Punkt, Punkt];
  /** Halbe Breite und Höhe des Rahmens, vom Anker aus. */
  halb: { breite: number; hoehe: number };
};

const HOSE = dv("figur-hose");
const STUTZEN = dv("figur-stutzen");
const SCHUH = dv("figur-schuh");
const SCHATTEN = dv("schatten");

/** Standlinie der stehenden Figur im Zeichen-Raum. */
const STANDLINIE = 226;
/** Radius um die Kopfmitte, den auch Haar und Ohren ausfüllen. */
const KOPF_RADIUS = 40;
/** Weiter wächst ein naher Kopf nicht mit, sonst verdeckt er den Körper. */
const KOPF_MAX = 1.14;
/** Die Gruppe trägt, was alle Striche teilen — das hält das Sprite klein. */
const GRUPPE = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`;

const NEIGUNG: Record<Skelett["lage"], Record<Ansicht, number>> = {
  boden: { seitlich: 14, vorne: 28, hinten: 28 },
  stand: { seitlich: 10, vorne: 14, hinten: 14 },
  sprung: { seitlich: 10, vorne: 14, hinten: 14 },
};

const plus = (a: Raumpunkt, b: Raumpunkt, k = 1): Raumpunkt => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const zwischen = (a: Raumpunkt, b: Raumpunkt, t: number): Raumpunkt => plus(a, plus(b, a, -1), t);
const klemme = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const rund = Math.round;

export function projiziere(
  skelett: Skelett,
  ansicht: Ansicht,
  farben: { trikot: string; haut: string },
  mitte: { x: number; y: number },
): Projektion {
  const seitlich = ansicht === "seitlich";
  const s: Skelett = seitlich
    ? skelett
    : { ...skelett, ...skelett.frontal, ...(ansicht === "vorne" ? skelett.nurVorne : skelett.nurHinten) };
  const { schulter, huefte, lage } = s;
  const amBoden = lage === "boden";
  const winkel = ((s.neigung?.[ansicht] ?? NEIGUNG[lage][ansicht]) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(winkel), Math.sin(winkel)];

  /** Abstand vom Betrachter weg; quer zu ihm. */
  const wendung = ((s.wendung?.[ansicht] ?? 0) * Math.PI) / 180;
  const [vor, seit] = [Math.cos(wendung), Math.sin(wendung)];
  const blick = ansicht === "vorne" ? 1 : -1;
  const tiefe = ([x, , z]: Raumpunkt) => (seitlich ? z : z * seit - blick * x * vor);
  const quer = ([x, , z]: Raumpunkt) => (seitlich ? x : x * seit + blick * z * vor);
  const rumpf = zwischen(huefte, schulter, 0.5);
  const wirkung = seitlich ? 0 : (s.tiefenwirkung ?? (amBoden ? 0.0042 : 0.002));
  const mass = (q: Raumpunkt) => klemme(1 - wirkung * (tiefe(q) - tiefe(rumpf)), 0.62, 1.45);
  const wirf = (q: Raumpunkt): Punkt => ({
    x: rund(quer(q) * mass(q)),
    y: rund(-(q[1] * mass(q) * cos + tiefe(q) * sin)),
  });

  // Hülle über alles Gezeichnete, Strichdicke eingerechnet.
  const huelle = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const belegt = ({ x, y }: Punkt, rx: number, ry = rx) => {
    huelle.minX = Math.min(huelle.minX, x - rx);
    huelle.maxX = Math.max(huelle.maxX, x + rx);
    huelle.minY = Math.min(huelle.minY, y - ry);
    huelle.maxY = Math.max(huelle.maxY, y + ry);
  };
  const linie = (punkte: Punkt[]) => `M${punkte.map((q) => `${q.x} ${q.y}`).join("L")}`;
  const strich = (gelenke: Raumpunkt[], farbe: string, dicke: number) => {
    const w = rund(dicke * mass(gelenke[gelenke.length - 1]));
    const punkte = gelenke.map(wirf);
    punkte.forEach((q) => belegt(q, w / 2));
    return `<path d="${linie(punkte)}" stroke="${farbe}" stroke-width="${w}"/>`;
  };

  const teile: { z: number; markup: string }[] = [];
  const teil = (z: number, markup: string) => teile.push({ z, markup });
  /** Versatz zur Körperseite, z. B. vom Hals zur Schulter. */
  const zurSeite = (weite: number): Raumpunkt =>
    s.hochkant ? (seitlich ? [0, weite, 0] : [0, weite * 0.85, weite * 0.5]) : [0, 0, weite];

  for (const seite of ["l", "r"] as const) {
    const richtung = seite === "l" ? 1 : -1;
    // Seitlich liegt die linke Seite hinten und steht im Schatten.
    const fern = seitlich && !s.hochkant && seite === "l";

    const [knie, knoechel] = s.beine[seite];
    const gelenk = plus(huefte, zurSeite(richtung * 9));
    const zehen = "l" in s.zehen ? (s.zehen as Paar<Raumpunkt>)[seite] : (s.zehen as Raumpunkt);
    const laenge = Math.hypot(...zehen);
    const spitze = plus(knoechel, zehen, 11 / laenge);
    const oben = strich([gelenk, knie], farben.haut, 16) + strich([gelenk, zwischen(gelenk, knie, 0.55)], HOSE, 23);
    const unten =
      strich([knie, knoechel], farben.haut, 16) +
      strich([zwischen(knie, knoechel, 0.3), knoechel], STUTZEN, 17) +
      strich([plus(knoechel, zehen, -2 / laenge), spitze], SCHUH, !seitlich && amBoden ? 16 : 14);
    const zOben = tiefe(zwischen(gelenk, knie, 0.6));
    if (seitlich) {
      const schatten = fern ? strich([gelenk, knie, knoechel, spitze], SCHATTEN, 17) : "";
      teil(zOben + (fern ? 20 : 0), oben + unten + schatten);
    } else {
      const hintenweg = tiefe(knoechel) > tiefe(knie) + 4;
      teil(zOben, oben);
      teil(tiefe(zwischen(knie, knoechel, 0.5)) + (hintenweg ? 3 : -3), unten);
    }

    const [ellbogen, hand] = s.arme[seite];
    const achsel = plus(schulter, zurSeite(richtung * 22));
    const aermel = [achsel, zwischen(achsel, ellbogen, 0.6)];
    const h = wirf(hand);
    const rHand = rund(8.5 * mass(hand));
    belegt(h, rHand);
    const arm =
      strich([achsel, ellbogen, hand], farben.haut, 14) +
      `<circle cx="${h.x}" cy="${h.y}" r="${rHand}" fill="${farben.haut}"/>` +
      strich(aermel, farben.trikot, 21);
    // Der nahe Ärmel hebt sich mit einem Schattenrand vom Rumpf ab.
    teil(
      tiefe(zwischen(achsel, ellbogen, 0.7)) + (fern ? 20 : -8),
      fern ? arm + strich([achsel, ellbogen, hand], SCHATTEN, 17) : strich(aermel, SCHATTEN, 24) + arm,
    );
  }

  const flaeche = (von: Raumpunkt, bis: Raumpunkt, farbe: string, dicke: number) => {
    const w = rund(dicke * mass(von));
    const ecken = [plus(von, zurSeite(13)), plus(von, zurSeite(-13)), plus(bis, zurSeite(-13)), plus(bis, zurSeite(13))].map(wirf);
    ecken.forEach((q) => belegt(q, w / 2));
    return `<path d="${linie(ecken)}Z" fill="${farbe}" stroke="${farbe}" stroke-width="${w}"/>`;
  };
  const hose = flaeche(huefte, zwischen(huefte, schulter, 0.15), HOSE, 31);
  const trikot = flaeche(zwischen(huefte, schulter, 0.32), schulter, farben.trikot, 32);
  const schulterFern = !seitlich && tiefe(schulter) > tiefe(huefte) + 10;
  teil(tiefe(rumpf), schulterFern ? trikot + hose : hose + trikot);

  const kopfZ = tiefe(s.kopf) - 6 + (s.kopfEbene?.[ansicht] ?? 0);
  teil(Math.max(kopfZ, tiefe(rumpf)) + 1, strich([schulter, zwischen(schulter, s.kopf, 0.6)], farben.haut, 14));
  const k = wirf(s.kopf);
  const kopfMass = Math.min(KOPF_MAX, mass(s.kopf));
  belegt(k, KOPF_RADIUS * kopfMass);

  // Bodenschatten unter allem, was den Boden berührt.
  const auflage = [
    schulter,
    huefte,
    ...(amBoden ? [s.kopf] : []),
    ...(["l", "r"] as const).flatMap((seite) => [
      ...(s.arme[seite][1][1] < 16 ? [s.arme[seite][1]] : []),
      ...s.beine[seite].filter((q) => q[1] < 24),
    ]),
  ].map((q) => wirf([q[0], 0, q[2]]));
  const xs = auflage.map((q) => q.x);
  const ys = auflage.map((q) => q.y);
  const spanne = (werte: number[]) => ({
    mitte: rund((Math.min(...werte) + Math.max(...werte)) / 2),
    halb: (Math.max(...werte) - Math.min(...werte)) / 2,
  });
  const [bx, by] = [spanne(xs), spanne(ys)];
  const enger = seitlich ? 1 : 0.82;
  const rx = rund(bx.halb * enger + 14);
  const ry = rund(amBoden ? by.halb * enger + (seitlich ? 5 : 8) : Math.min(11, by.halb + 5));
  // Im Sprung zeigt ein schmaler, kräftiger Schatten unter der Figur, wie
  // hoch sie schwebt.
  const oval =
    lage === "sprung"
      ? { x: rund(quer(huefte)), y: 4, rx: 34, ry: 7, farbe: dv("symbol-kontur") }
      : { x: bx.mitte, y: by.mitte - (amBoden ? 0 : 6), rx: Math.max(rx, 26), ry, farbe: SCHATTEN };
  belegt(oval, oval.rx, oval.ry);
  const schatten = `<ellipse cx="${oval.x}" cy="${oval.y}" rx="${oval.rx}" ry="${oval.ry}" fill="${oval.farbe}"/>`;

  // Waagrecht sitzt die Figur mittig auf dem Anker, senkrecht nur am Boden:
  // Wer steht, steht auf derselben Linie wie die stehende Figur.
  const dx = rund(mitte.x - (huelle.minX + huelle.maxX) / 2);
  const dy = amBoden ? rund(mitte.y - (huelle.minY + huelle.maxY) / 2) : STANDLINIE;
  const gruppe = (inhalt: string) => `<g transform="translate(${dx} ${dy})">${GRUPPE}${inhalt}</g></g>`;

  teile.sort((a, b) => b.z - a.z);
  const markup = (auswahl: typeof teile) => auswahl.map((t) => t.markup).join("");
  const lageKopf = s.kopflage[ansicht];
  const m = Math.round(kopfMass * 100) / 100;
  return {
    vor: gruppe(schatten + markup(teile.filter((t) => t.z >= kopfZ))),
    nach: gruppe(markup(teile.filter((t) => t.z < kopfZ))),
    kopf: {
      ansicht: lageKopf.ansicht,
      transform:
        `translate(${k.x + dx} ${k.y + dy}) rotate(${lageKopf.drehung ?? 0}) scale(${lageKopf.spiegeln ? -m : m} ${m})` +
        // Vorder- und Rückansicht sind um (100, 54) gezeichnet, das Profil um 0.
        (lageKopf.ansicht === "profil" ? "" : " translate(-100 -54)"),
    },
    haende: [wirf(s.arme.r[1]), wirf(s.arme.l[1])].map((q) => ({ x: q.x + dx, y: q.y + dy })) as [Punkt, Punkt],
    halb: {
      breite: Math.max(mitte.x - huelle.minX - dx, huelle.maxX + dx - mitte.x),
      hoehe: Math.max(mitte.y - huelle.minY - dy, huelle.maxY + dy - mitte.y),
    },
  };
}
