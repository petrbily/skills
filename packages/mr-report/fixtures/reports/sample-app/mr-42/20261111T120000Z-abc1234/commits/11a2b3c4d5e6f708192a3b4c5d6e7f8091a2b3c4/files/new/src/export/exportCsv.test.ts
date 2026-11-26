import { exportCsv } from "./exportCsv";

test("exports only rows matching the active filters", () => {
  const rows = [
    { id: 1, date: "2026-01-02", category: "food", amount: 12.5, currency: "EUR" },
    { id: 2, date: "2026-01-03", category: "travel", amount: 80, currency: "EUR" },
  ];
  const csv = exportCsv(rows, { category: "food" });
  expect(csv.split("\n")).toHaveLength(2);
});
