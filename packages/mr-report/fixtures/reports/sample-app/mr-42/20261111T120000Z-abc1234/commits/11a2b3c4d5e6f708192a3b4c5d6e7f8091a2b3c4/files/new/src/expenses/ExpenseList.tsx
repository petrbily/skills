import { Header } from "../layout/Header";
import { ExportButton } from "../export/ExportButton";
import { ExpenseRow } from "./ExpenseRow";

export function ExpenseList({ rows, filters, t }) {
  return (
    <section>
      <Header
        title={t("expenses")}
        actions={<ExportButton rows={rows} filters={filters} />}
      />
      {rows.map((r) => (
        <ExpenseRow key={r.id} row={r} />
      ))}
      {rows.length === 0 && <p>{t("empty")}</p>}
    </section>
  );
}
