import { describe, expect, it } from "vitest";
import { dedupeActions } from "../src/dedupe.ts";
import type { ExtractedAction } from "../src/types.ts";

function makeCalBday(params: {
  id: string;
  child: string;
  classmateName: string;
  date: string;
  age?: number;
  daycare?: boolean;
}): ExtractedAction {
  const first = params.classmateName.split(/\s+/)[0] ?? params.classmateName;
  const ageTag = params.age ? ` (${params.age} år)` : "";
  const dm = `${Number(params.date.slice(8, 10))}/${Number(params.date.slice(5, 7))}`;
  return {
    id: params.id,
    child: params.child,
    source: "calendar",
    date: params.date,
    deadline: null,
    type: "foedselsdag",
    title: `${params.daycare ? "Kammerat" : "Klassekammerat"} ${first}${ageTag} har fødselsdag`,
    timePlace: null,
    rsvpPhone: null,
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: `${params.classmateName} fra ${params.child}s ${params.daycare ? "stue" : "klasse"} har fødselsdag d. ${dm}.`,
    prepLeadDays: 1,
    smsRsvpHref: null,
  };
}

function makePhotoBday(
  overrides: Partial<ExtractedAction> & { id: string; date: string },
): ExtractedAction {
  return {
    source: "photo",
    deadline: "2026-12-10",
    type: "foedselsdag",
    title: "Frejas 8-års fødselsdag",
    timePlace: "kl. 10:00–13:00, Skovvej 4",
    rsvpPhone: "22334455",
    mobilePayBox: null,
    amountDkk: null,
    url: null,
    quote: "Kære piger, Freja fylder 8 år lørdag d. 19/12. S.U. 10/12.",
    prepLeadDays: 1,
    smsRsvpHref: "sms:22334455?body=Hej",
    ...overrides,
  };
}

describe("Classmate birthday deduplication in dedupeActions", () => {
  it("merges unattributed manual photo birthday invite with Aula calendar birthday and inherits child", () => {
    const cal = makeCalBday({
      id: "cal-freja",
      child: "Clara",
      classmateName: "Freja Holm",
      date: "2026-12-19",
      age: 8,
    });
    const photo = makePhotoBday({
      id: "manual-freja",
      date: "2026-12-19",
    });

    for (const pair of [
      [cal, photo],
      [photo, cal],
    ]) {
      const merged = dedupeActions(pair);
      expect(merged).toHaveLength(1);
      expect(merged[0]).toMatchObject({
        id: "manual-freja",
        child: "Clara",
        source: "photo",
        date: "2026-12-19",
        deadline: "2026-12-10",
        timePlace: "kl. 10:00–13:00, Skovvej 4",
        rsvpPhone: "22334455",
      });
    }
  });

  it("matches classmate first name in quote even with generic photo title", () => {
    const cal = makeCalBday({
      id: "cal-aase",
      child: "Emil",
      classmateName: "Åse Lindholm",
      date: "2026-12-19",
      age: 7,
    });
    const photo = makePhotoBday({
      id: "manual-aase",
      date: "2026-12-19",
      title: "Børnefødselsdag",
      quote: "Kom til fest hos Åse lørdag d. 19/12 kl. 11-14.",
    });

    const merged = dedupeActions([cal, photo]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe("manual-aase");
    expect(merged[0]?.child).toBe("Emil");
  });

  it("keeps two different classmates sharing the same birthday date", () => {
    const ella = makeCalBday({
      id: "cal-ella",
      child: "Emil",
      classmateName: "Ella Hansen",
      date: "2026-12-19",
      age: 7,
    });
    const noah = makeCalBday({
      id: "cal-noah",
      child: "Emil",
      classmateName: "Noah Holm",
      date: "2026-12-19",
      age: 7,
    });
    const sofieH = makeCalBday({
      id: "cal-sofie-h",
      child: "Emil",
      classmateName: "Sofie Hansen",
      date: "2026-12-20",
      age: 7,
    });
    const sofieM = makeCalBday({
      id: "cal-sofie-m",
      child: "Emil",
      classmateName: "Sofie Madsen",
      date: "2026-12-20",
      age: 7,
    });

    const out = dedupeActions([ella, noah, sofieH, sofieM]);
    expect(out.map((a) => a.id)).toEqual([
      "cal-ella",
      "cal-noah",
      "cal-sofie-h",
      "cal-sofie-m",
    ]);
  });

  it("refuses false merges across conflicting surnames, different classmates, different children, or Bo vs Bodil", () => {
    const calSofie = makeCalBday({
      id: "cal-sofie",
      child: "Clara",
      classmateName: "Sofie Holm",
      date: "2026-12-19",
    });
    const photoOtherSurname = makePhotoBday({
      id: "photo-sofie-hansen",
      date: "2026-12-19",
      title: "Fødselsdag hos Sofie Hansen",
      quote: "Sofie Hansen holder fødselsdag d. 19/12.",
    });
    expect(dedupeActions([calSofie, photoOtherSurname])).toHaveLength(2);

    const photoOtherChild = makePhotoBday({
      id: "photo-other-child",
      child: "Emil",
      date: "2026-12-19",
      title: "Sofies fødselsdag",
      quote: "Sofie fylder 8 år d. 19/12.",
    });
    expect(dedupeActions([calSofie, photoOtherChild])).toHaveLength(2);

    const calBo = makeCalBday({
      id: "cal-bo",
      child: "Clara",
      classmateName: "Bo Lind",
      date: "2026-12-19",
    });
    const photoBodil = makePhotoBday({
      id: "photo-bodil",
      date: "2026-12-19",
      title: "Bodils fødselsdag",
      quote: "Bodil Madsen inviterer til fødselsdag d. 19/12.",
    });
    expect(dedupeActions([calBo, photoBodil])).toHaveLength(2);
  });
});
