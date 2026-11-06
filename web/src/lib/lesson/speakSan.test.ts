import { describe, expect, it } from "vitest";
import { speakNumber, speakResult, speakSan, speakText } from "./speakSan";

describe("speakSan", () => {
  it("names Spanish pieces and files", () => {
    expect(speakSan("Cf3")).toBe("caballo efe tres");
    expect(speakSan("Ab5")).toBe("alfil be cinco");
    expect(speakSan("Dxd4")).toBe("dama por de cuatro");
    expect(speakSan("Ta4")).toBe("torre a cuatro");
    expect(speakSan("Re2")).toBe("rey e dos");
  });

  it("speaks pawn moves and captures", () => {
    expect(speakSan("e4")).toBe("e cuatro");
    expect(speakSan("c6")).toBe("ce seis");
    expect(speakSan("exd5")).toBe("e por de cinco");
  });

  it("speaks castling, checks, and promotion", () => {
    expect(speakSan("O-O")).toBe("enroque corto");
    expect(speakSan("0-0-0")).toBe("enroque largo");
    expect(speakSan("O-O+")).toBe("enroque corto jaque");
    expect(speakSan("Dh7#")).toBe("dama hache siete mate");
    expect(speakSan("e8=D")).toBe("e ocho corona dama");
  });

  it("ignores annotation glyphs", () => {
    expect(speakSan("Cf3!")).toBe("caballo efe tres");
    expect(speakSan("c5?!")).toBe("ce cinco");
  });

  it("keeps disambiguation", () => {
    expect(speakSan("Cbd2")).toBe("caballo be de dos");
    expect(speakSan("C3e4")).toBe("caballo tres e cuatro");
  });
});

describe("speakResult", () => {
  it("names the game result", () => {
    expect(speakResult("1-0")).toBe("ganan las blancas");
    expect(speakResult("0-1")).toBe("ganan las negras");
    expect(speakResult("1/2-1/2")).toBe("tablas");
    expect(speakResult("1–0")).toBe("ganan las blancas");
  });
});

describe("speakText", () => {
  it("speaks move-number prefixes in prose", () => {
    expect(speakText("4.")).toBe("cuatro.");
    expect(speakText("4...")).toMatch(/^cuatro/);
    expect(speakText("Después de 1.e4")).toContain("uno.");
  });
});

describe("speakNumber", () => {
  it("covers opening move numbers", () => {
    expect(speakNumber(1)).toBe("uno");
    expect(speakNumber(16)).toBe("dieciséis");
    expect(speakNumber(21)).toBe("veintiuno");
    expect(speakNumber(32)).toBe("treinta y dos");
  });
});
