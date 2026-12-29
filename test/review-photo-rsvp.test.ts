import { expect, it } from "vitest";
import { calendarEntryToAction, mergePhotoEventAndRsvp } from "../src/index.ts";

it("leaves an incompatible photo reply deadline as a separate task", () => {
  const event = {
    ...calendarEntryToAction({
      date: "2026-12-03",
      rawDate: "3/12",
      text: "Fødselsdag",
      child: "Emil",
    }),
    source: "photo" as const,
    type: "foedselsdag" as const,
  };
  const reply = {
    ...event,
    id: "reply",
    type: "svarfrist" as const,
    title: "Svar",
    quote: "Svar senest 1/12",
    date: null,
    deadline: "2026-12-01",
  };
  expect(
    mergePhotoEventAndRsvp([event, { ...reply, child: "Maja" }]),
  ).toHaveLength(2);
  expect(
    mergePhotoEventAndRsvp([event, { ...reply, deadline: "2026-12-11" }]),
  ).toHaveLength(2);
  expect(mergePhotoEventAndRsvp([event, reply])).toHaveLength(1);
});
