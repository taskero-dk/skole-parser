# Sikkerhedspolitik (`skole-parser`)

## Arkitektur og nul-netværk garanti

`skole-parser` er et rent, deterministisk TypeScript-bibliotek uden runtime-afhængigheder og uden netværkskald.

- **Ingen I/O eller telemetri:** Biblioteket foretager ingen HTTP-forespørgsler, skriver ikke til disk og kontakter aldrig eksterne API'er eller sky-AI.
- **Lokale input:** Al tekstbehandling sker udelukkende i hukommelsen på den tekst, som værtsapplikationen sender ind.
- **Ingen håndtering af legitimationsoplysninger:** `skole-parser` modtager, lagrer eller kender aldrig MitID-oplysninger eller Aula-tokens.

---

## Rapportering af sårbarheder

Finder du en sikkerhedssårbarhed (fx ReDoS i regulære udtryk eller uventet parser-opførsel ved ondsindet input), bedes du undlade at oprette et offentligt issue med exploit-detaljer.

Rapportér i stedet privat via:
- **GitHub Security Advisory:** https://github.com/taskero-dk/skole-parser/security
- **E-mail:** [hej@taskero.dk](mailto:hej@taskero.dk)

Vedlæg gerne et minimalt, 100 % anonymiseret reproduktionseksempel.
