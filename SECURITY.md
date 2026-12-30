# Sicherheit

Nuvora verwaltet Namen, Noten, Förderschwerpunkte und Notizen von Kindern. Eine
Lücke hier trifft Menschen, die sich nicht wehren können — deshalb ist mir eine
Meldung willkommen, auch eine unsichere.

## Lücke melden

**Bitte nicht als öffentliches Issue.** Zwei Wege:

- [Private Meldung über GitHub](https://github.com/norbert-me/Nuvora/security/advisories/new) — bevorzugt
- Über das Kontaktformular der Instanz, auf der du die Lücke gefunden hast

Hilfreich: was passiert ist, wie du es ausgelöst hast, die Version (steht im
Profil unter „Über Nuvora"), und ob echte Daten betroffen waren.

## Was du erwarten kannst

| | |
| --- | --- |
| Eingangsbestätigung | innerhalb von 72 Stunden |
| Erste Einschätzung | innerhalb von 7 Tagen |
| Behebung | je nach Schwere; kritische Lücken vorrangig, sonst mit dem nächsten Release |
| Nennung | auf Wunsch in den Release-Notes |

Bezahlung gibt es keine — das ist ein Ein-Personen-Projekt ohne Einnahmen.

## Welche Versionen gepflegt werden

Nur die **jeweils neueste Version**. Nuvora hat keine Wartungszweige: Fixes
gehen in den nächsten Release, und wer eine ältere Fassung betreibt, aktualisiert
mit `./deploy.sh`. Der Update-Kanal steht im Profil (Stable oder Beta).

## Was in den Rahmen fällt

Alles im Code dieses Repositorys: API, Shell, die eingebettete Lernpfad-App,
Proxy-Konfiguration, Deploy-Skripte.

**Nicht** im Rahmen, weil es Sache der Betreiberin oder des Betreibers ist:

- **die TLS-Konfiguration selbst** — Nuvora lauscht auf Port 80, die
  Verschlüsselung terminiert ein vorgelagerter Proxy. Protokollversionen,
  Cipher-Suiten und Zertifikate gehören dorthin. Meldet ein Scanner CBC-Suiten
  (`TLS_ECDHE_*_CBC_*`) oder TLS 1.0/1.1, ist das dort abzustellen: nur
  TLS 1.2+ anbieten und die Cipher-Liste auf AEAD beschränken (TLS 1.3 plus
  `ECDHE-…-GCM`/`CHACHA20-POLY1305`). Den HSTS-Header setzt Nuvora selbst,
  aber nur auf https-Antworten (`X-Forwarded-Proto`)
- Konfigurationsfehler einer einzelnen Instanz (offene Datenbank, schwache
  Passwörter, fehlende Backups)
- Angriffe, die einen bereits übernommenen Server oder Zugang voraussetzen

## Anmeldung und Passwörter

Passwörter werden mit **Argon2id** gehasht (19 MiB, 2 Durchgänge, Parallelität 1).
Ältere PBKDF2-Hashes bleiben prüfbar und werden beim nächsten Login angehoben.
Anmeldeversuche sind je Adresse und je Konto gebremst.

Hinter einem Cloudflare-Tunnel gehört die Adresse, unter der `cloudflared`
ankommt, in `NUVORA_REAL_IP_FROM` — sonst teilen sich alle Besucher ein Limit.

## Bekannte Grenzen

Das ist kein Geständnis, sondern der ehrliche Stand — damit niemand Zeit mit
Bekanntem verliert:

- **Der Anmelde-Token liegt im `localStorage`**, nicht in einem `HttpOnly`-Cookie.
  Bewusst, weil die eingebettete Lernpfad-App denselben Token braucht. Folge: ein
  XSS wäre gleichbedeutend mit Kontoübernahme. Gegenmaßnahmen: strenge CSP am
  Proxy, konsequentes Escaping, 30-Tage-Ablauf, Widerruf über `token_version`.
- **`style-src 'unsafe-inline'` in der CSP.** Die Oberfläche setzt ihre Maße als
  React-`style`-Attribute (`Icons.jsx` ist die Design-Quelle, kein
  CSS-Framework), die eingebettete Lernpfad-App ebenso. Ohne die Erlaubnis
  stünde Nuvora ohne Layout da. `script-src` kommt seit 4.1.7 ohne
  `unsafe-inline` aus, und ein Test hält das fest.
- **Rate-Limits leben im Prozessspeicher.** Bei mehreren Arbeitsprozessen oder
  Repliken vervielfachen sie sich entsprechend. Für eine Ein-Container-Installation
  — der vorgesehene Betrieb — ist das dicht genug.
- **Schüler-Zugänge tragen ihren Token in der Adresse** (`/lernen/<token>`,
  `/cd/<code>`). Wer den Link weitergibt, gibt den Zugang weiter; die Lehrkraft
  kann ihn unter Karten → QR-Codes neu vergeben.
- **Nur zwei Rollen.** Weitere Konten lassen sich zur Administration ernennen; Sicherungen
  (Daten aller Konten) bleiben dem ersten Konto vorbehalten.

## Releases prüfen

Tags sind mit einem SSH-Schlüssel signiert. Wer Nuvora selbst betreibt, kann
vor dem Deploy nachsehen, dass der Stand wirklich von hier stammt:

```bash
git config gpg.ssh.allowedSignersFile .github/allowed_signers
git verify-tag v4.0.0
```

Erwartet: `Good "git" signature for norbert@varney.de`. Die zugelassenen
Schlüssel stehen in [`.github/allowed_signers`](.github/allowed_signers).

Jedes Release trägt außerdem eine Stückliste (CycloneDX) als Anhang — damit
lässt sich bei einer gemeldeten Lücke prüfen, ob die eigene Installation
betroffen ist.

## Was Nuvora bewusst nicht tut

Lernende bekommen keine Konten. Es gibt keine Telemetrie, keine externen
Skripte, keine CDN-Aufrufe: Schriften und Formelsatz sind mitgeliefert. Was
Nuvora nach außen spricht, ist der Update-Check gegen die GitHub-API, der
E-Mail-Versand über den eingetragenen SMTP-Server und — falls eingerichtet — ein
abonnierter externer Kalender.
