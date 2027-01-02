const honorifics: ReadonlySet<string> = new Set([
  "anh",
  "chị",
  "em",
  "bạn",
  "cô",
  "chú",
  "bác",
  "thím",
  "dì",
  "dượng",
  "cậu",
  "mợ",
  "má",
  "ông",
  "bà",
  "cháu",
  "thầy",
  "các",
  "gia",
  "đình",
  "vợ",
  "chồng",
]);
const grandparentSides: ReadonlySet<string> = new Set(["nội", "ngoại"]);

// Card names start with a capital ("Anh Chị Hà"); inside a sentence the form of address does not.
// The last word stays as written because it can be the guest's own name, as in "Em Anh".
export function lowercaseHonorifics(fullName: string): string {
  const words: string[] = fullName.normalize("NFC").trim().split(/\s+/);
  const lowercaseWords: string[] = words.map((word: string): string =>
    word.toLocaleLowerCase("vi"),
  );
  const lastIndex: number = words.length - 1;

  function isHonorific(word: string, index: number): boolean {
    if (grandparentSides.has(word)) return true;
    const countsPeople: boolean =
      index === 0 && word === "hai" && honorifics.has(lowercaseWords[1] ?? "");
    return index < lastIndex && (honorifics.has(word) || countsPeople);
  }

  const nameStart: number = lowercaseWords.findIndex(
    (word: string, index: number): boolean => !isHonorific(word, index),
  );
  const honorificCount: number = nameStart === -1 ? words.length : nameStart;
  const honorificWords: string[] = lowercaseWords.slice(0, honorificCount);
  const nameWords: string[] = words.slice(honorificCount);
  return [...honorificWords, ...nameWords].join(" ");
}
