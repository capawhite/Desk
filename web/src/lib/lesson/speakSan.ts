/** Expand Spanish SAN and lesson text so speech synthesis does not spell moves as English letters. */

const PIECES: Record<string, string> = {
  C: "caballo",
  A: "alfil",
  D: "dama",
  T: "torre",
  R: "rey",
};

const FILES: Record<string, string> = {
  a: "a",
  b: "be",
  c: "ce",
  d: "de",
  e: "e",
  f: "efe",
  g: "ge",
  h: "hache",
};

const UNITS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
const TEENS = [
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
];
const VEINTI = [
  "veinte",
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
];
const TENS = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];

export function speakNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const v = Math.floor(n);
  if (v < 0) return String(v);
  if (v < 10) return UNITS[v] ?? String(v);
  if (v < 20) return TEENS[v - 10] ?? String(v);
  if (v < 30) return VEINTI[v - 20] ?? String(v);
  if (v < 100) {
    const ten = Math.floor(v / 10);
    const unit = v % 10;
    const head = TENS[ten] ?? String(v);
    if (unit === 0) return head;
    return `${head} y ${UNITS[unit]}`;
  }
  if (v === 100) return "cien";
  if (v < 200) {
    const rest = v - 100;
    return rest === 0 ? "cien" : `ciento ${speakNumber(rest)}`;
  }
  return String(v);
}

function speakFile(file: string): string {
  return FILES[file.toLowerCase()] ?? file.toLowerCase();
}

function speakRank(rank: string): string {
  return speakNumber(Number(rank));
}

function withCheck(spoken: string, raw: string): string {
  if (raw.includes("#")) return `${spoken} mate`;
  if (raw.includes("+")) return `${spoken} jaque`;
  return spoken;
}

export function speakSan(san: string): string {
  const raw = san.trim().replace(/[!?]+/g, "");
  const castle = raw.replace(/0/g, "O");
  if (/^O-O-O[+#]?$/.test(castle)) return withCheck("enroque largo", castle);
  if (/^O-O[+#]?$/.test(castle)) return withCheck("enroque corto", castle);

  const piece = raw.match(/^([CADTR])([a-h1-8])?(x)?([a-h])([1-8])(?:=([CADTR]))?([+#])?$/i);
  if (piece) {
    const name = PIECES[piece[1].toUpperCase()] ?? piece[1];
    const parts = [name];
    if (piece[2]) {
      parts.push(/[a-h]/i.test(piece[2]) ? speakFile(piece[2]) : speakRank(piece[2]));
    }
    if (piece[3]) parts.push("por");
    parts.push(speakFile(piece[4]), speakRank(piece[5]));
    if (piece[6]) parts.push("corona", PIECES[piece[6].toUpperCase()] ?? piece[6]);
    if (piece[7] === "#") parts.push("mate");
    else if (piece[7] === "+") parts.push("jaque");
    return parts.join(" ");
  }

  const pawnCapture = raw.match(/^([a-h])x([a-h])([1-8])(?:=([CADTR]))?([+#])?$/i);
  if (pawnCapture) {
    const parts = [speakFile(pawnCapture[1]), "por", speakFile(pawnCapture[2]), speakRank(pawnCapture[3])];
    if (pawnCapture[4]) parts.push("corona", PIECES[pawnCapture[4].toUpperCase()] ?? pawnCapture[4]);
    if (pawnCapture[5] === "#") parts.push("mate");
    else if (pawnCapture[5] === "+") parts.push("jaque");
    return parts.join(" ");
  }

  const pawn = raw.match(/^([a-h])([1-8])(?:=([CADTR]))?([+#])?$/i);
  if (pawn) {
    const parts = [speakFile(pawn[1]), speakRank(pawn[2])];
    if (pawn[3]) parts.push("corona", PIECES[pawn[3].toUpperCase()] ?? pawn[3]);
    if (pawn[4] === "#") parts.push("mate");
    else if (pawn[4] === "+") parts.push("jaque");
    return parts.join(" ");
  }

  return raw;
}

export function speakResult(text: string): string {
  const t = text.replace(/–/g, "-").replace(/\s/g, "");
  if (t === "1-0") return "ganan las blancas";
  if (t === "0-1") return "ganan las negras";
  if (t === "1/2-1/2") return "tablas";
  return text.trim();
}

/** Spoken form of lesson prose, including "4." / "4..." move numbers. */
export function speakText(text: string): string {
  return text
    .replace(/(\d+)(\.{1,3})/g, (_m, n: string, dots: string) => {
      const said = speakNumber(Number(n));
      return dots.length >= 3 ? `${said} ` : `${said}. `;
    })
    .replace(/\s+/g, " ")
    .trim();
}
