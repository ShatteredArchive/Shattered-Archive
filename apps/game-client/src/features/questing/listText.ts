// apps/game-client/src/features/questing/listText.ts
//
// A setting that holds a list as one text: the entries are separated by commas, semicolons or lines, and blanks are dropped. The area
// checklist and the travel spell list write it with ", " between entries; the engine and the lists read it with this one function.

export function splitList(text: unknown): string[] {
  return String(text ?? '')
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}
