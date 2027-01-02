# Verein

Stand 2026-12-30 (Release 1.59.0). Wie ein Verein in der Anwendung entsteht, wer ihn führt und was er mit seinen
Teams, Trainer:innen und Spieler:innen tun kann. Was ein Team im Alltag plant, steht im
[Team-Bereich](team-bereich.md).

## Verein, Teams und Spieler:innen

Jedes Team gehört zu genau einem Verein und bleibt in ihm; ein Team ohne Verein gibt es nicht.
Der Verein ist das Dach über seinen Teams und zugleich der Ort, an dem seine Spieler:innen
geführt werden: Eine Spieler:in gehört dem Verein und ist einem, mehreren oder keinem seiner
Teams zugeordnet. Sie hat im ganzen Verein einen einzigen privaten Link, gleich in wie vielen
Teams sie steht. Für die Daten seiner Spieler:innen ist der Verein verantwortlich, und so nennt
ihn auch die Seite „Infos" hinter dem privaten Link (siehe
[Team-Bereich](team-bereich.md#privater-link)).

Ein Verein trägt nur einen Namen von 1 bis 60 Zeichen. Der Name muss nicht eindeutig sein: Zwei
Vereine dürfen gleich heissen. Ein Verein besteht auch ohne Teams und ohne Spieler:innen.

Eine Person gehört höchstens einem Verein an — als Trainer:in in einem seiner Teams, in seiner
Verwaltung oder beides. Wer schon einem Verein angehört, lässt sich in keinen anderen aufnehmen
und kann keinen gründen. Teams, Trainer:innen und Spieler:innen eines Vereins sieht niemand
ausserhalb davon, und keine Meldung nennt den Verein einer anderen Person: Wer eine Person
aufnehmen will, die schon anderswo dabei ist, erfährt nur „Diese Person gehört schon einem
Verein an. Aufnehmen lässt sie sich erst, wenn sie ihn verlassen hat."

## Rollen nach Ort

Was eine Person darf, folgt aus dem Ort, an dem sie handelt, nicht aus der Summe ihrer Rollen.

Im **Team** handelt jede Person als Trainer:in. Alle Mitglieder eines Teams sind dort
gleichberechtigt; sie planen Termine und Trainings, führen die Spielerliste und nehmen
Trainer:innen auf. Das gilt auch für eine Person, die zugleich der Vereinsverwaltung angehört:
Im Team hat sie keine weiteren Rechte, sieht keine Verwaltungsfunktionen und löscht dort zum
Beispiel keine Spieler:in.

Im **Bereich „Verein"** handelt die **Vereinsverwaltung**. Sie führt die Teams, ihre
Trainer:innen und den Spielerbestand des ganzen Vereins, ändert den Vereinsnamen und kann den
Verein löschen. Die Personen der Verwaltung sind gleichberechtigt; eine Obergrenze gibt es
nicht, aber mindestens eine Person gehört immer dazu. Die Inhalte eines Teams — Termine,
Trainings, Spiele, Kader, Abmeldungen — sieht auch die Verwaltung nur, wenn sie selbst
Trainer:in in diesem Team ist. Trainer:innen ohne Verwaltung sehen im Bereich „Verein" den
Vereinsnamen, die Verwaltung, alle Teams und die Vereinsliste der Spieler:innen, ändern dort
aber nichts.

Ein **Konto ohne Verein** gehört weder einem Team noch einer Vereinsverwaltung an. Es arbeitet
mit eigenen Übungen und Trainings, der Bibliothek und einem KI-Assistenten, besitzt dabei
höchstens 50 eigene Übungen und 30 eigene Trainings (siehe [Übungen](uebungen.md#konten-ohne-verein)
und [Trainings](trainings.md#konten-ohne-verein)) und kann einen Verein gründen. Teams,
Spielerlisten und Kalender gibt es nur in einem Verein. Wer das letzte Team verlässt und nicht
der Verwaltung angehört, ist wieder ein Konto ohne Verein.

Ein verbundener KI-Assistent darf im Verein, was die Person selbst gerade darf: Mitglieder lesen
Teams und Vereinsliste, die Verwaltung führt darüber auch Teams, Spieler:innen und Personen.
Gründen und löschen lässt sich ein Verein nur in der Anwendung (siehe
[Konto und Zugang](konto-und-zugang.md#ki-assistent-verbinden)).

## Einstieg für Konten ohne Verein

Ein Konto ohne Verein findet unter „Teams" den Einstieg „Willkommen bei KiFu": „Übungen und
Trainings bereitest du schon jetzt vor. Teams, Spielerlisten und Kalender gibt es in einem
Verein." Darunter stehen zwei Wege. „Verein gründen" macht die Person zur ersten Person der
Vereinsverwaltung (siehe unten). „In einen Verein aufgenommen werden" sagt, dass Trainer:innen
eines Teams oder die Vereinsverwaltung sie mit ihrer E-Mail-Adresse in ein Team oder in die
Verwaltung aufnehmen, und zeigt diese Adresse zum Kopieren, damit sie sie weitergeben kann. Eine
Anfrage an einen Verein oder eine Einladung per Mail gibt es nicht; die Adresse tauschen die
Beteiligten ausserhalb der Anwendung aus. Nach der Aufnahme arbeitet die Person sofort im Verein
mit, und die Grenzen für eigene Übungen und Trainings fallen weg.

## Verein gründen

Gründen kann nur ein Konto ohne Verein. Der Dialog „Verein gründen" verlangt den „Name des
Vereins" — höchstens 60 Zeichen, später änderbar — und zwei Häkchen: „Ich bin berechtigt,
für diesen Verein zu handeln." und „Ich stimme für den Verein den Nutzungsbedingungen und der
Vereinbarung zur Auftragsbearbeitung zu." Unter dem zweiten öffnen „Nutzungsbedingungen lesen" und
„Vereinbarung lesen" die beiden Texte in einem neuen Tab; festgehalten wird für den Verein die Fassung der Vereinbarung. Der Dialog bleibt dabei offen. Erst mit beiden Häkchen ist
der Knopf frei. Darunter steht, dass man die erste Person der Vereinsverwaltung wird und solange
keinem anderen Verein angehören kann. Ein leerer Name oder einer über 60 Zeichen wird am Feld
abgewiesen.

Die Zustimmung hält KiFu mit dem Verein fest: welche Fassung der Vereinbarung, wann und durch wen.
Das Häkchen „berechtigt" wird nicht gespeichert. Gilt seit dem Öffnen des Dialogs eine neue
Fassung, entsteht kein Verein, und die Anwendung sagt: „Inzwischen gilt eine neue Fassung der
Vereinbarung zur Auftragsbearbeitung. Lade die Seite neu, lies sie und stimme ihr zu." Die
festgehaltene Zustimmung verschwindet mit dem Verein; löscht die Person, die zugestimmt hat, ihr
Konto, bleiben Fassung und Zeitpunkt beim Verein, ohne die Person.

Die Vereinbarung ist wie Impressum und Datenschutzerklärung ein Entwurf: Ihre Seite trägt oben
„Entwurf – rechtlich noch nicht geprüft.", nennt Stand und Fassung, und Angaben in eckigen
Klammern sind Platzhalter, etwa für die Schutzmassnahmen; farbig hinterlegt sind sie alle, auch
die Trägerschaft von KiFu, die noch gegründet wird. Die Seite ist ohne Anmeldung
erreichbar; Suchmaschinen nehmen sie nicht auf.

Nach dem Gründen steht man im Bereich „Verein" eines Vereins ohne Teams und ohne Spieler:innen.
Die gründende Person ist Verwaltung, aber in keinem Team; Trainer:in wird sie erst, wenn sie sich
in ein Team aufnimmt. Gehört sie inzwischen einem Verein an — etwa weil sie während des Gründens
aufgenommen wurde —, entsteht nichts, und die Anwendung sagt: „Du gehörst schon einem Verein
an. Einen Verein gründen kann nur, wer keinem angehört."

## Der Bereich „Verein"

Den Bereich wählt man oben in der Seitenleiste (siehe [Navigation](navigation.md#die-seitenleiste)).
Er hat die Einträge „Teams" und „Spieler:innen", die [Kaderplanung](kaderplanung.md) für die
Verwaltung und alle, die davon etwas sehen dürfen, und, nur für die Verwaltung, „Verwaltung". Die
erste Brotkrume jeder Seite eines Teams nennt den Verein und führt hierher. Wie die Seiten eines
Teams tragen „Teams" und „Spieler:innen" seit Release 1.56.0 keine sichtbare Überschrift mehr — die
Brotkrumen lauten etwa „FC Beispiel › Teams" —, ihre Aktionen stehen rechts in der Kopfzeile, und
die Zahlen stehen in einer Zeile direkt über der Liste. Der frühere Titel „Teams im Verein «…»" ist
weg.

**Teams.** Die Übersicht zeigt allen Vereinsmitgliedern über der Liste die Personen der
Verwaltung mit ihrem Anzeigenamen, etwa „Vereinsverwaltung: Anna Keller (du)" — die eigene Person
mit „(du)", wer keinen Anzeigenamen gewählt hat, nur als „Vereinsverwaltung", nie mit Adresse —,
darunter klein die Zahl der Teams mit der Grenze, etwa „3 Teams · höchstens 30 Teams", und alle
Teams alphabetisch. Die eigenen Teams tragen die Plakette „Mein Team" und führen in den
Team-Bereich, die übrigen stehen nur mit Namen da. Die Verwaltung sieht zusätzlich in dieser Zeile
die Zahl der Spieler:innen des Vereins, etwa „10 Teams · 144 Spieler:innen · höchstens 30 Teams",
rechts in der Kopfzeile „Team anlegen" (siehe unten), je Team die
Trainer:innen mit E-Mail-Adresse, ein Team ohne Mitglied mit der Plakette „ohne Trainer:in", die
Zahl seiner Spieler:innen, und jedes Team öffnet für sie eine eigene Seite, auf der sie es führt
(siehe unten). Ein Hinweis erinnert sie, dass sie die Inhalte eines Teams nur als Trainer:in im
Team sieht und sich dort mit „Mich aufnehmen" selbst aufnimmt. Hat der Verein noch kein Team,
steht „Noch keine Teams", für die Verwaltung mit der Aufforderung, das erste anzulegen. Hat der
Verein nicht der geltenden Fassung der Vereinbarung zur Auftragsbearbeitung zugestimmt, sondern
einer älteren oder, vor Release 1.53.0 gegründet, gar keiner,
sieht die Verwaltung auch hier den Hinweis „Es gilt eine neue Fassung der Vereinbarung zur
Auftragsbearbeitung. Lies die geltende Fassung." mit dem Link „Zur Verwaltung".

**Spieler:innen** führt zur Vereinsliste bzw. zum Spielerbestand (siehe unten).

**Verwaltung** zeigt der Verwaltung den Verein mit Name, „Teams 3 von 30" und
„Spieler:innen 144 von 1000", darunter die Vereinsverwaltung mit Anzeigename und E-Mail-Adresse —
ohne Anzeigenamen mit „Vereinsverwaltung" und „ohne Anzeigenamen" —, bei jeder Person, in welchen
Teams sie auch Trainer:in ist, die Karte „Vereinbarung zur Auftragsbearbeitung" und eine
Gefahrenzone mit „Aus der Verwaltung austreten" und „Verein löschen". Wer nicht zur Verwaltung
gehört und die Adresse aufruft, landet auf der Übersicht.

Die Karte „Vereinbarung zur Auftragsbearbeitung" sagt, dass sie regelt, wie KiFu die Daten der
Spieler:innen und der Kaderplanung im Auftrag des Vereins bearbeitet, führt mit „Geltende Fassung lesen" zur Seite der
Vereinbarung und nennt, wann der Verein zugestimmt hat, etwa „Der Verein hat ihr am 23.11.26
zugestimmt." Gilt inzwischen eine neue Fassung, steht darunter „Es gilt eine neue Fassung der
Vereinbarung zur Auftragsbearbeitung. Lies die geltende Fassung." Bei einem Verein, der vor
Release 1.53.0 gegründet wurde, ist keine Zustimmung festgehalten; dort steht derselbe Hinweis und dazu „Für den Verein
ist in KiFu keine Zustimmung zur Vereinbarung festgehalten." Beide Hinweise informieren nur: Eine
erneute Zustimmung verlangt die Anwendung nicht und bietet sie auch nicht an.

## Verwaltung aufnehmen, entfernen, austreten

Über „Person aufnehmen" nimmt die Verwaltung eine weitere Person in die Verwaltung auf. Die Person
braucht ein bestätigtes Konto und ist sofort dabei, ohne Annahme und ohne Mail. Der Dialog geht
in zwei Schritten: erst die E-Mail-Adresse eingeben und „Suchen", dann den gefundenen
Anzeigenamen samt Adresse prüfen und „Aufnehmen". Vor dem Suchen sagt er, was die Aufnahme
bedeutet: Die Person gehört damit zum Verein und verwaltet Teams, Spieler:innen und den Verein
mit, kann solange keinem anderen Verein beitreten und keinen eigenen gründen, und die Verwaltung
und die Trainer:innen ihrer Teams sehen ihre E-Mail-Adresse. Gibt es zur Adresse kein bestätigtes
Konto, heisst es „Zu dieser Adresse gibt es kein bestätigtes Konto. Die Person registriert sich
zuerst selbst bei KiFu." Gehört die Person schon der Verwaltung an, sagt der Dialog das; gehört
sie einem anderen Verein an, kommt der Satz von oben. Erfolglose Suchen sind auf zehn je Stunde
gebremst, gemeinsam mit den Suchen beim Aufnehmen in ein Team.

Das Kreuz bei einer anderen Person entfernt sie nach Rückfrage aus der Verwaltung; in ihren Teams
bleibt sie Trainer:in. Sich selbst nimmt man über „Aus der Verwaltung austreten" heraus, ebenfalls
nach Rückfrage und ebenfalls ohne die eigenen Teams zu verlassen; danach geht es zur
Teamübersicht. Die letzte Person der Verwaltung kann nicht austreten: Der Knopf ist gesperrt, und
darunter steht „Du bist das letzte Mitglied der Vereinsverwaltung. Nimm zuerst eine weitere Person
in die Verwaltung auf. Du kannst den Verein auch im Bereich «Verein» löschen."

Den Vereinsnamen ändert die Verwaltung über „Umbenennen" in der Karte „Verein", mit denselben
Regeln wie beim Gründen.

## Teams und Trainer:innen führen

Teams legt nur die Verwaltung an, mit „Team anlegen" rechts in der Kopfzeile der Übersicht, auf
dem Telefon „Anlegen". Der Dialog verlangt einen
Namen — im Verein eindeutig, höchstens 60 Zeichen — und sagt, dass man dabei nicht Trainer:in wird
und Trainer:innen, auch sich selbst, danach im Team aufnimmt, und wie viele Teams noch möglich
sind. Eindeutig heisst: Gross- und Kleinschreibung, überzählige Leerzeichen, Bindestrich gegen
Leerzeichen und verschiedene Apostrophe unterscheiden nicht. Trägt schon ein Team den Namen,
nennt das Feld es: „Im Verein trägt schon das Team «…» diesen Namen." Ein Verein führt höchstens
30 Teams; dann bleibt der Knopf sichtbar, aber gesperrt, und unter der Kopfzeile steht „Der
Verein hat schon 30 Teams. Ein weiteres kommt erst dazu, wenn es weniger sind."

Die Seite eines Teams im Bereich „Verein" zeigt der Verwaltung, ob sie selbst Trainer:in ist.
Ist sie es nicht, sagt ein Hinweis „Du verwaltest dieses Team, ohne selbst Trainer:in zu sein.
Termine, Trainings, Spiele und Kader siehst du nur als Trainer:in im Team." und bietet „Mich
aufnehmen" an; ist sie es, führt „Zum Team" in den Team-Bereich. Darunter stehen:

- **Teamangaben** mit Name und Spieler:innen, etwa „18 von 100", und „Umbenennen". Der neue Name
  folgt derselben Eindeutigkeit wie beim Anlegen; bestehende gleichnamige Teams aus der Zeit vor
  dieser Regel behalten ihren Namen.
- **Trainerteam** mit Anzeigename, E-Mail-Adresse und der Plakette „Vereinsverwaltung" bei
  Personen, die ihr angehören. „Trainer:in aufnehmen" geht wie das Aufnehmen in die Verwaltung,
  in zwei Schritten; die Person ist sofort im Team. Das Kreuz entfernt jede Person nach Rückfrage,
  auch die eigene. Bleibt niemand übrig, besteht das Team ohne Trainer:in weiter; dann sagt die
  Karte „Das Team hat noch keine Trainer:in" und dass ohne Trainer:in niemand Termine und
  Trainings plant.
- **Spieler:innen** des Teams mit Vorname, Nachname, Jahrgang und allen ihren Teams, Schnuppernde
  mit der Plakette „Schnuppern 1/4". Das Kreuz nimmt eine Spieler:in nach Rückfrage aus dem Team
  (siehe „Aus einem Team nehmen"); zugeordnet wird nicht hier, sondern unter
  Verein › Spieler:innen, wohin ein Verweis führt.
- Die Gefahrenzone **Team auflösen**.

Weitere Inhalte des Teams zeigt die Seite nicht. Wer nicht zur Verwaltung gehört, kommt nicht
auf diese Seite, sondern auf die Übersicht; ebenso, wenn das Team inzwischen aufgelöst ist.

Trainer:innen eines Teams nehmen auch selbst weitere auf und entfernen Mitglieder, auch solche
der Verwaltung, in der Mitgliederliste ihres Teams (siehe
[Team-Bereich](team-bereich.md#teams)). Umbenennen und Auflösen dagegen macht nur die
Verwaltung, hier.

**Team auflösen** verlangt die Eingabe des Teamnamens, genau mit Gross- und Kleinschreibung;
Leerzeichen am Rand zählen nicht. Die Bestätigung zählt auf, was unwiderruflich verschwindet:
die Team-Trainings, die Trainingstermine samt Abmeldungen und Anwesenheiten, die Spiele samt
Meldungen und Aufgeboten, die Zuordnung der Spieler:innen zu diesem Team und die Kader, je mit
Anzahl. Persönliche Trainings der Trainer:innen bleiben, auch Kopien aus dem Team. Die
Spieler:innen bleiben samt privatem Link im Verein; wer keinem anderen Team angehört, ist danach
ohne Team, und dann ändert, ordnet zu oder löscht sie nur noch die Verwaltung. Danach steht man
auf der Übersicht mit der Meldung, dass das Team aufgelöst ist. Trainer:innen, die das Team
gerade offen haben, sehen das erst bei ihrer nächsten Aktion, und die Folge hängt von der
Aktion ab: Verlässt die Person im offenen Tab das Team oder entfernt sie ein Mitglied, landet sie
in der Teamübersicht mit „Dieses Team besteht nicht mehr - die Vereinsverwaltung hat es aufgelöst."
Die übrigen Aktionen bleiben auf der Seite und melden einen Fehler – je nach Aktion „Team nicht
gefunden. Du kannst nur in Teams arbeiten, in denen du Mitglied bist." (zum Beispiel beim
Hinzufügen einer Spieler:in), „Termin nicht gefunden.", „Kader nicht gefunden." oder beim
Aufnehmen einer Trainer:in „Du bist nicht mehr Mitglied dieses Teams." Ein Neuladen oder der
Wechsel in eine andere Ansicht des Teams führt ohne Hinweis in die Teamübersicht. Die
Kalender-Abos der Trainer:innen für dieses Team erlöschen.

## Spielerbestand und Vereinsliste

Unter Verein › Spieler:innen stehen alle Spieler:innen des Vereins, mit und ohne Team, auch die
Schnuppernden, geordnet nach Vorname und Nachname. Die Zeile direkt über der Liste nennt die Zahlen
des ganzen Vereins, etwa „144 Spieler:innen · 2 ohne Team · höchstens 1000 je Verein", bei gesetzter
Suche oder Eingrenzung die Treffer davon, etwa „12 von 144 Spieler:innen · 2 ohne Team · höchstens
1000 je Verein"; ohne Spieler:innen ohne Team fällt der mittlere Teil weg. Angezeigt wird in
Schritten von 50 mit „Weitere anzeigen"; solange mehr als 50 getroffen sind, steht unter der Liste,
wie viele davon zu sehen sind, etwa „50 von 144 angezeigt".

**Was alle Vereinsmitglieder sehen.** Trainer:innen ohne Verwaltung sehen je Spieler:in nur
Vorname, Nachname, Jahrgang und ihre Teams als Plaketten, ohne Team die Plakette „ohne Team".
J+S-Nummer, privater Link und Schnupper-Stand bleiben ihnen hier verborgen, auch bei
Spieler:innen der eigenen Teams — die stehen in der Spielerliste des Teams —, und Aktionen gibt
es keine; ein Hinweis sagt
„Spieler:innen ordnet die Vereinsverwaltung einem Team zu." Führt der Verein noch niemanden,
steht „Noch keine Spieler:innen".

**Suchen und eingrenzen.** Über der Liste stehen für alle dieselbe Suche „Spieler:innen
durchsuchen", die Auswahl „Team" mit „Ohne Team" und den Teams des Vereins, die Auswahl „Jahrgang"
und „Zurücksetzen". In Team und Jahrgang lässt sich je mehreres wählen; innerhalb einer Auswahl
genügt eines davon, Suche und beide Auswahlen gelten zusammen. Gesucht wird immer im ganzen
Verein, und jede Zeile nennt weiterhin alle Teams der Spieler:in. Die Suche findet einen Teil des
Vor- oder Nachnamens. Sie ignoriert Gross- und Kleinschreibung und Akzente und behandelt dabei
„ß" wie „ss", „æ" wie „ae" und „œ" wie „oe" — „Strasse" findet „Straße" und umgekehrt —, kennt
aber keine Umschreibung „ue" für „ü": „Mueller" findet „Müller" nicht. Suche und Eingrenzung
stehen in der Adresse und lassen sich so teilen; ist danach niemand übrig, steht „Keine
Spieler:in gefunden" mit „Ändere die Suche oder die Eingrenzung." und „Zurücksetzen". Wie viele es
getroffen hat, nennt die Zeile über der Liste.

**Was die Verwaltung dazu sieht und tut.** Die Verwaltung sieht zusätzlich die J+S-Nummer („–"
ohne), den Stand des privaten Links als Plakette „abgeholt", „zugestellt" oder „offen" — derselbe
Stand wie in allen Teams der Spieler:in (siehe [Team-Bereich](team-bereich.md#privater-link)) —
und bei Schnuppernden die Plakette „Schnuppern
1/4". Jede Zeile hat ein Menü mit „Ändern", „Privater Link", „Einem Team zuordnen" und „Löschen".
Rechts in der Kopfzeile stehen „Spieler:in hinzufügen" und links davon, in Kontur, „Spieler:innen
importieren", auf dem Telefon „Hinzufügen" und „Importieren"; bis Release 1.55.0 hiess das Erste
„Spieler:in erfassen" und stand mit dem Zeichen für den Import über der Liste. Führt der Verein noch
niemanden, steht „Noch keine Spieler:innen" mit „Der Verein führt noch keine Spieler:innen. Füge die
erste hinzu oder nimm sie in der Spielerliste eines Teams auf."; einen weiteren Knopf gibt es dort
nicht. Führt der Verein schon 1000 Spieler:innen, sind beide Knöpfe gesperrt, und unter der
Kopfzeile steht „Der Verein hat schon 1000 Spieler:innen. Weitere kommen erst dazu, wenn es weniger
sind."

- **Hinzufügen** öffnet den Dialog „Spieler:in hinzufügen" — derselbe Begriff wie in der
  Spielerliste eines Teams — und nimmt mit „Hinzufügen" eine Spieler:in mit Vorname, Nachname,
  Jahrgang und auf Wunsch J+S-Nummer auf, nach denselben Regeln wie die Spielerliste eines Teams.
  Der Dialog sagt dazu: „Die Spieler:in kommt ohne Team in den Verein «FC Beispiel». Einem Team
  ordnest du sie danach zu." Danach schliesst er, und die Anwendung meldet etwa „Mia Keller ist
  hinzugefügt." **Ändern** gilt für jede Spieler:in des Vereins, auch ohne Team, und wirkt sofort
  in allen ihren Teams.
- **Privater Link** zeigt den Link wie im Team, mit dem Stand als Plakette. Ist er nicht
  abgeholt, steht daneben „Als zugestellt markieren" bzw. bei einem zugestellten „Zustellung
  zurücknehmen", mit der Erklärung hinter ⓘ: „Du hast den Link der Spieler:in oder den Eltern
  gegeben. Ob sie ihn geöffnet haben, weiss KiFu nicht. Abholen oder Erneuern ändert den Stand."
  Das geht für jede Spieler:in des Vereins, auch ohne Team, und gilt sofort in allen ihren Teams;
  danach steht „Als zugestellt markiert." bzw. „Zustellung zurückgenommen." im Dialog. Ist der
  Link inzwischen abgeholt, ändert sich nichts, und der Dialog sagt „Der Link wurde inzwischen
  abgeholt. Eine Zustellung braucht es nicht mehr." Der Link nennt die Teams, deren Termine er zeigt; bei
  einer Spieler:in ohne Team sagt er, dass die Spielervertretung erst Termine sieht, wenn sie einem
  Team zugeordnet ist, und der Link danach derselbe bleibt. Erneuern fragt vorher nach und nennt
  die Teams, für die der bisherige Link endet, dass mit ihm Kalender-Abo und Benachrichtigungen
  enden, dass auch die Mitteilungen aufs Mobile enden und die Spielervertretung sie mit dem neuen
  Link neu einschaltet und die App neu ablegt, und ob die Spieler:in oder ihre Eltern den neuen
  über eine Abholadresse abholen können; ohne Team gibt man ihn selbst weiter. Ein erneuerter
  Link ist wieder „offen".
- **Einem Team zuordnen** öffnet die Wahl der Teams, je mit „18 von 100"; volle Teams stehen
  gedämpft. Die Spieler:in kommt ins gewählte Team, bisherige Teams bleiben. Für mehrere auf einmal
  hat jede Zeile ein Kästchen; sobald jemand gewählt ist, schwebt unten eine Leiste mit der Zahl
  der Gewählten und „Einem Team zuordnen". Gesammelt wird ganz oder gar nicht zugeordnet: Steht
  eine der Gewählten schon im Team, führt es eine Spieler:in mit gleichen Angaben, schnuppert eine
  in einem Team oder würde die Grenze von 100 überschritten, ordnet die Anwendung niemanden zu und
  nennt unter „Keine Spieler:in zugeordnet", wer betroffen ist und um wie viele es zu viele wären,
  etwa „Mit allen gewählten wären es 103 von 100, 3 zu viel." Danach sagt die Meldung, wer jetzt
  dem Team zugeordnet ist; hatte das Team vorher keine Spieler:innen, auch, an wie vielen
  anstehenden Terminen die erwartete Spielerzahl weggefallen ist.
- **Zum Schnuppern zuordnen** ist ein Kästchen im selben Dialog und erscheint nur, wenn genau eine
  Spieler:in ohne Team gewählt ist. Darunter steht, dass sie sich danach keinem weiteren Team
  zuordnen lässt. Das Team muss eine Anzahl Schnuppertrainings festgelegt haben; sonst sagt die
  Anwendung, dass ein Mitglied des Teams sie zuerst festlegt (siehe
  [Team-Bereich](team-bereich.md#schnuppertraining)).
- **Löschen** nimmt die Spieler:in aus dem Verein. Die Rückfrage „… aus dem Verein löschen" nennt
  die Teams, aus denen sie verschwindet, oder dass sie keinem zugeordnet ist, dass ihr privater
  Link und alle ihre Meldungen endgültig entfallen und dass sie an vergangenen Terminen ohne Namen
  erscheint. Mit ihr verschwinden auch die Benachrichtigungen an ihrem Link und die Mitteilungen aufs Mobile
  aller Geräte; die Rückfrage nennt beides nicht. Löschen kann nur die Verwaltung, nur hier und nur einzeln.

Ist eine Spieler:in inzwischen gelöscht, sagt jeder Dialog „Spieler:in nicht gefunden." und die
Liste lädt neu.

## Aus einem Team nehmen

Herausnehmen beendet nur die Zuordnung: Die Spieler:in wird nicht gelöscht und bleibt samt
privatem Link im Verein und in ihren weiteren Teams. Im Team verfallen ihre künftigen
Abmeldungen, Meldungen zu Spielen und Kader; schnuppert sie dort, endet das Schnuppern samt
Zählung. An Terminen, die schon begonnen haben, bleibt sie mit Namen und dem Kennzeichen „nicht
mehr im Team" stehen, und ihre Anwesenheit lässt sich dort weiter nachtragen. War es ihr letztes
Team, ist sie danach ohne Team; ändern, zuordnen oder löschen kann sie dann nur noch die
Verwaltung. Herausnehmen können die Trainer:innen in der Spielerliste ihres Teams (siehe
[Team-Bereich](team-bereich.md#spielerliste)) und die Verwaltung auf der Seite des Teams im
Bereich „Verein"; die Rückfrage sagt jeweils, was bleibt und was verfällt.

## Doppelerfassung

Dieselbe Spieler:in steht im Verein nur einmal. Vorname, Nachname und Jahrgang zusammen sind im
Verein eindeutig; Gross- und Kleinschreibung, überzählige Leerzeichen, Bindestrich gegen
Leerzeichen und verschiedene Apostrophe unterscheiden nicht — „Anna-Lena" und „anna lena" gelten
als dieselbe —, Umlaute und Akzente schon: „Müller" und „Mueller" sind zwei. Die J+S-Nummer
gehört nicht dazu. Zwei verschiedene Spieler:innen mit gleichen Angaben unterscheidet man mit
einem Zusatz im Vornamen.

Wer eine Spieler:in hinzufügt, die es im Verein schon gibt, wird abgewiesen, und die Meldung nennt,
wo sie steht. In der Spielerliste eines Teams heisst das: steht sie schon in diesem Team, „Diese
Spieler:in steht schon auf der Liste. Unterscheide zwei Gleichnamige mit einem Zusatz im
Vornamen."; steht sie in anderen Teams, nennt die Meldung deren Namen, etwa „Noah Keller (2015)
wird im Verein schon im Team «Da» geführt. Kläre die Zuordnung zu deinem Team mit der
Vereinsverwaltung."; steht sie in keinem Team, sagt sie, dass die Spieler:in im Verein geführt
wird, aber keinem Team zugeordnet ist. Trainer:innen können eine bestehende Spieler:in nicht
selbst in ihr Team holen; das tut die Verwaltung. Fügt die Verwaltung im Spielerbestand hinzu, nennt
die Meldung ebenso die Teams oder „keinem Team zugeordnet" und dass sie die bestehende selbst
zuordnet. Dieselbe Regel gilt beim Ändern. J+S-Nummer und Link nennt keine dieser Meldungen.

Aus der Zeit vor dem Verein können Spieler:innen mit gleichen Angaben doppelt im Verein stehen,
etwa weil zwei Teams dieselbe Spieler:in je für sich führten. Sie erscheinen in der Vereinsliste als
getrennte Zeilen ohne Kennzeichnung und lassen sich weiter ändern; zusammenführen lassen sie sich
nicht.

## Import aus einer Datei

Eine ganze Mannschaft übernimmt nur die Verwaltung, im Spielerbestand über „Spieler:innen
importieren" in der Kopfzeile; in der Spielerliste eines Teams gibt es keinen Import mehr.
Der Dialog „Spieler:innen importieren" sagt vorab, dass neue Spieler:innen ohne Team in den
Verein kommen und KiFu Bestehende im ganzen Verein erkennt und nicht neu anlegt.

Gelesen wird die Datei im Browser; an KiFu gehen nur Vorname, Nachname, Jahrgang und
J+S-Nummer, Elternkontakte, Geburtsdatum und alle übrigen Spalten nicht. Angenommen werden
CSV-Dateien mit Semikolon oder Komma in UTF-8 oder im Windows-Zeichensatz, wie Excel und der
Kader-Export von ClubCorner sie speichern, mit Spaltenköpfen in der ersten Zeile, höchstens 1000
Zeilen und 1 MB; eine leere, eine fremde oder eine Datei mit unsicherem Zeichensatz weist der
Dialog mit dem Grund ab. Die Spalten erkennt KiFu an ihren Köpfen, unabhängig von Reihenfolge und
weiteren Spalten — „Name" gilt als Nachname, „Jahrgang" geht „Geburtsdatum" vor —, und lässt eine
Angabe offen, wenn mehrere Spalten gleich gut passen. Jede Zuordnung lässt sich ändern; Vorname,
Nachname und Geburtsdatum brauchen je eine Spalte, die J+S-Nummer nicht. Aus dem Geburtsdatum
übernimmt KiFu nur den Jahrgang, und nur mit vierstelliger Jahreszahl. Eine J+S-Nummer muss aus
Ziffern bestehen; „k.A." oder Ähnliches gilt wie eine leere Zelle.

Bestehende erkennt der Import nach der Regel der Doppelerfassung im ganzen Verein, auch ohne Team
und schnuppernd. Die Vorschau gliedert in „Neu im Verein", „Neue J+S-Nummer" (mit der bisherigen
und den Teams), „Mehrfach im Verein geführt", „Ausgelassen oder ohne J+S-Nummer" mit dem Grund je
Zeile und, aufklappbar, „Unverändert". Stehen dieselben Angaben mehrmals in der Datei, gilt die
letzte Zeile. Eine J+S-Nummer aus der Datei ersetzt eine abweichende, eine leere Zelle löscht
nichts, und wer in der Datei fehlt, bleibt im Verein. Trifft eine Zeile mehrere Einträge des
Vereins mit gleichen Angaben, ändert KiFu bei keinem davon die J+S-Nummer; eine solche Zeile allein
gibt nichts zu übernehmen. Vor der Übernahme sagt die Vorschau, wie viele neu kommen, dass sie
ohne Team bleiben, dass alle Trainer:innen des Vereins sie mit Name und Jahrgang sehen und dass
sie sich nur einzeln löschen lassen, und wie viele der Verein danach führt.

Übernommen wird erst nach „Übernehmen", ganz oder gar nicht. Brächten die Neuen den Verein über
1000 Spieler:innen, übernimmt der Import nichts und nennt, um wie viele es zu viele wären; ohne
Neue, also nur mit geänderten J+S-Nummern, geht er auch über der Grenze. Eine Grenze je Team prüft
er nicht, denn er ordnet niemanden zu, schaltet kein Schnuppern ein und berührt keinen Termin. Hat
sich der Bestand seit der Vorschau geändert oder ist die Grenze inzwischen erreicht, übernimmt er
nichts, sagt „Seit der Vorschau hat sich der Spielerbestand geändert. Nichts übernommen. Prüfe
die neue Vorschau." und zeigt die neue Vorschau. Danach meldet die Anwendung etwa „12
Spieler:innen aufgenommen, bei 2 die J+S-Nummer geändert. Die Neuen sind keinem Team zugeordnet;
einem Team ordnest du sie im Spielerbestand zu." mit der Aktion „Zuordnen", die die Liste auf
„Ohne Team" eingrenzt.

## Grenzen

Ein Verein führt höchstens 30 Teams und 1000 Spieler:innen — mitgezählt werden die ohne Team, die
Schnuppernden und doppelte Einträge —, ein Team höchstens 100 Spieler:innen, die Schnuppernden
mitgezählt. Die Grenzen wirken nur auf Neues: auf das Anlegen eines Teams, das Hinzufügen einer
Spieler:in, einen Import mit Neuen und das Zuordnen. Ist eine Grenze erreicht, bleiben „Team
anlegen", „Spieler:in hinzufügen" und „Spieler:innen importieren" sichtbar, aber gesperrt, und der
Grund steht unter der Kopfzeile; ist der Verein voll, sagt die Spielerliste eines Teams nur „Im
Verein ist kein Platz für weitere Spieler:innen. Zuerst muss die Vereinsverwaltung Platz
schaffen.", ohne den Bestand zu nennen. Ändern, Herausnehmen, Löschen, Schnuppern,
Links, Abholung und Auflösen bleiben auch an oder über einer Grenze möglich, und ein Bestand über
einer Grenze bleibt bestehen; die Anzeigen nennen dann nur die Zahl, etwa „1012 (höchstens 1000
Spieler:innen)". Wer an eine Grenze stösst, erfährt, welche: „Das Team hat schon 100
Spieler:innen. Weitere kommen erst dazu, wenn es weniger sind." bzw. „Der Verein hat schon 1000
Spieler:innen. Weitere kommen erst dazu, wenn es weniger sind." Für Vereine selbst und für die
Verwaltung gibt es keine Obergrenze.

## Verein löschen

Löschen kann jede Person der Verwaltung, in der Gefahrenzone unter Verein › Verwaltung. Die
Gefahrenzone sagt vorab, dass Austreten nur die eigene Person betrifft, Löschen aber alle Teams und
alle Spieler:innen samt Links und Abos und die Kaderplanung entfernt und alle Personen zu Konten ohne Verein werden, die
ihre eigenen Übungen und Trainings behalten.

Die Bestätigung zählt auf, was unwiderruflich verschwindet — die Teams mit Terminen und
Team-Trainings und die Spieler:innen samt Links, Abos und Abholadressen, je mit Anzahl, bei den
Spieler:innen auch, wie viele davon ohne Team sind, und immer die Kaderplanung, falls es eine gibt —, nennt, wie viele
Personen zu Konten ohne Verein werden, und dass sich das nicht rückgängig machen lässt. Freigegeben
wird der Knopf erst, wenn der Vereinsname genau eingegeben ist, mit Gross- und Kleinschreibung;
Leerzeichen am Rand zählen nicht. Hat jemand den Verein inzwischen umbenannt, löscht die Anwendung
nichts, nennt den neuen Namen und verlangt ihn.

Mit dem Verein verschwinden seine Teams samt Terminen, Terminserien, Spielen, Kadern,
Team-Trainings und deren Bildern, alle Spieler:innen samt Meldungen, die Kaderplanung und die
Verwaltung. Die
privaten Links, die Kalender-Abos am Link und die Abholadressen gelten danach nicht mehr; wer sie
öffnet, sieht dieselbe Seite wie bei jedem ungültigen Link. Die Kalender-Abos der Trainer:innen
erlöschen mit den Teams. Bestehen bleiben die Konten aller Personen mit ihren eigenen Übungen und
persönlichen Trainings, auch Kopien aus den Teams; für sie gelten danach die Grenzen eines Kontos
ohne Verein. Abgegebenes Feedback bleibt, verliert aber den Bezug zum Team. Wer gelöscht hat,
landet auf dem Einstieg für Konten ohne Verein mit der Meldung, dass der Verein gelöscht ist und
die eigenen Übungen und Trainings bleiben; die übrigen Personen landen bei ihrem nächsten Schritt
im Verein auf demselben Einstieg, ohne Meldung.

Ist man die einzige Person im Verein, geht der Verein auch mit dem eigenen Konto; ist man die
letzte Person der Verwaltung, während andere dem Verein angehören, lässt sich das Konto erst nach
einer weiteren Aufnahme in die Verwaltung oder dem Löschen des Vereins löschen (siehe
[Konto und Zugang](konto-und-zugang.md#konto-löschen)).

## Bekannte Grenzen

Vereinsnamen sind nicht eindeutig; zwei gleichnamige Vereine unterscheidet die Anwendung nicht,
und wer aufgenommen wird, erkennt den Verein nur an seinem Namen. Ein Verein trägt nur seinen
Namen — keine Adresse, kein Logo, keine Kontaktperson —, und ein Team wechselt nie den Verein. Eine Übersicht aller Vereine gibt es nicht. Ist die einzige Person der Vereinsverwaltung nicht
mehr erreichbar, gibt es keinen Weg zu einer neuen Verwaltung; eine übergeordnete Rolle für KiFu
selbst gibt es nicht. Zwei
Vereine lassen sich nicht zusammenführen, ein Team nicht in einen anderen Verein verschieben, und
eine Person kann nicht in zwei Vereinen zugleich mitarbeiten, auch nicht als Aushilfe.

Aufgenommen wird nur, wer schon ein bestätigtes Konto hat; eine Einladung an jemanden ohne Konto,
eine Anfrage an einen Verein oder eine Annahme durch die aufgenommene Person gibt es nicht. Die
Verwaltung kennt keine Abstufung, etwa eine nur lesende Rolle, und eine Rolle als Vorstand oder
nach den Statuten bildet sie nicht ab. Die Trainer:innen eines Teams ohne Verwaltung sehen
die Vereinsliste mit Namen, Jahrgang und Teams aller Spieler:innen des Vereins; einschränken lässt
sich das nicht. Ob die gründende Person für den Verein handeln darf, prüft niemand, und gespeichert
wird diese Bestätigung nicht.

Die Vereinbarung zur Auftragsbearbeitung ist ein Entwurf, den die Rechtsberatung noch nicht geprüft
hat, mit Platzhaltern für Trägerschaft und Schutzmassnahmen. Zugestimmt wird nur beim
Gründen: Vereine von vor Release 1.53.0 haben keine festgehaltene Zustimmung, und weder sie noch
ein Verein nach einer neuen Fassung können über die Anwendung (erneut) zustimmen. Welche Person
zugestimmt hat, zeigt die Anwendung nicht an, und frühere Fassungen der Vereinbarung lassen sich
nicht nachlesen.

Niemand wird benachrichtigt: weder bei einer Aufnahme oder Entfernung, noch wenn die Verwaltung ein
Team auflöst, eine Spieler:in zuordnet, herausnimmt oder löscht, noch wenn der Verein gelöscht
wird — auch die Spielervertretungen nicht: Die Termine eines aufgelösten Teams verschwinden vom
privaten Link ohne Benachrichtigung und ohne Mitteilung aufs Mobile. Wer eine Seite des Vereins offen hat, landet nach einem Löschen ohne Erklärung auf dem
Einstieg. Ein gelöschter Verein, ein aufgelöstes Team und eine gelöschte Spieler:in lassen sich
nicht wiederherstellen, und vorher lässt sich nichts exportieren — weder der Spielerbestand noch
Termine oder Trainings. Feedback zu einem gelöschten Team oder Verein bleibt ohne Bezug zum Team.

Als zugestellt markiert die Verwaltung nur einzeln im Dialog „Privater Link", nicht mehrere auf
einmal, und die Vereinsliste lässt sich nicht nach dem Stand des Links eingrenzen. Ob ein
zugestellter Link angekommen ist, weiss KiFu nicht.

Löschen kann die Verwaltung nur eine Spieler:in nach der anderen; einen Import rückgängig machen
oder mehrere auf einmal löschen geht nicht. Gesammelt zugeordnet wird nur ohne Schnuppern, ein
Verschieben von einem Team ins andere gibt es nicht — man ordnet zu und nimmt heraus. Spieler:innen
ohne Team erfahren davon nichts; die Seite hinter ihrem Link sagt nur, dass Termine erst nach einer
Zuordnung erscheinen. Doppelte Einträge aus der Zeit vor dem Verein bleiben bestehen, je mit eigenem privatem Link, bis die
Verwaltung einen davon löscht.

Der Import liest nur CSV, keine Excel-Dateien, und nur mit Kopfzeile. Er ändert Vor- und
Nachnamen und Jahrgänge bestehender Spieler:innen nicht: Wer nach einem Import auf den Rufnamen
gekürzt wurde, kommt beim nächsten Import mit dem vollen Vornamen ein zweites Mal in den Verein.
Umschriebene Umlaute und Tippfehler erkennt er nicht. Einzelne Zeilen lassen sich in der Vorschau
weder bearbeiten noch abwählen, ein zweistelliges Geburtsjahr lässt die Zeile aus, und zwei
Spieler:innen mit gleichen Angaben in einer Datei werden zu einer. Die Spaltenzuordnung nennt das
Feld „Geburtsdatum", auch wenn die Datei den Jahrgang liefert. Bricht die Verbindung während der
Übernahme ab und kam der Import trotzdem an, meldet ein zweiter Versuch, dass sich der Bestand
geändert hat und nichts übernommen ist, und die neue Vorschau zeigt alle als unverändert; doppelt
entsteht dabei niemand. Ein verbundener KI-Assistent nimmt keine Datei entgegen, sondern übernimmt
eine Liste, die er selbst aus einer Unterlage gelesen hat, und weist dabei auch auf ähnlich
geschriebene Namen mit gleichem Jahrgang hin.

Laufen zwei Vorgänge gleichzeitig — etwa das Löschen des Vereins oder das Auflösen eines Teams,
während jemand im selben Team einen Termin ändert, ausfallen lässt oder ein Training löscht —, kann
einer davon abbrechen; die Anwendung sagt dann, man solle es noch einmal versuchen, und es geht
nichts verloren. Ein Team, dessen Name nur aus unsichtbarem Leerraum besteht, lässt sich über die
Namensbestätigung nicht auflösen; über die Oberfläche lässt sich ein solcher Name nicht anlegen.

Die Grenzen von 30 Teams, 1000 Spieler:innen je Verein und 100 je Team gelten ohne Ausnahme; eine
Erweiterung für grosse Vereine gibt es nicht.
