export function tableCells(...values: string[]) {
  return values.map((content) => ({ content, type: "tableCell" as const }));
}
