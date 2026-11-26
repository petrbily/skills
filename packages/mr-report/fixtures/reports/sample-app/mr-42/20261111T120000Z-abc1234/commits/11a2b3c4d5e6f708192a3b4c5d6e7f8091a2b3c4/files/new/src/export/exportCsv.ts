import { applyFilters, type Expense, type Filters } from "../expenses/filters";
import { HEADER, toCsvLine } from "./csvLine";

export function exportCsv(rows: Expense[], filters: Filters): string {
  return [HEADER, ...applyFilters(rows, filters).map(toCsvLine)].join("\n");
}
