import { describe, expect, it } from "vitest";
import { STICKERS } from "../../domain/stickers";
import { finishRevealCopy, finishScratchCopy, isRepeatVriendje } from "./finishCopy";

const ALL = STICKERS.map((sticker) => sticker.id);

describe("finish vriendje copy", () => {
  it("announces a newly earned vriendje and the new total", () => {
    expect(finishScratchCopy(["pinguin"], 1)).toEqual({
      title: "Gelukt!",
      subtitle: "Je hebt een nieuw vriendje verdiend!",
      pill: "Vriendje 1 van 24",
      hint: "Kras om je nieuwe vriendje te zien",
    });
    expect(finishRevealCopy(["pinguin"], 1)).toEqual({
      title: "Hoera!",
      subtitle: "Nieuw vriendje erbij!",
      pill: "1 van 24 verzameld",
      added: "Toegevoegd aan je vriendjes! 🎉",
    });
  });

  it("uses collected copy once all 24 vriendjes are in the book", () => {
    expect(isRepeatVriendje(ALL, 24)).toBe(false);
    expect(finishScratchCopy(ALL, 24).pill).toBe("24 van 24 verzameld");
    expect(finishRevealCopy(ALL, 24)).toMatchObject({
      subtitle: "Alle vriendjes compleet!",
      added: "Toegevoegd aan je vriendjes! 🎉",
    });
  });

  it("uses a warm repeat message after the collection is already complete", () => {
    expect(isRepeatVriendje(ALL, 25)).toBe(true);
    expect(finishScratchCopy(ALL, 25)).toMatchObject({
      subtitle: "Je vriendje staat klaar!",
      pill: "24 van 24 verzameld",
      hint: "Kras om je vriendje te zien",
    });
    expect(finishRevealCopy(ALL, 25)).toMatchObject({
      subtitle: "Alle vriendjes compleet!",
      added: "Je vriendje is er weer!",
    });
  });
});
