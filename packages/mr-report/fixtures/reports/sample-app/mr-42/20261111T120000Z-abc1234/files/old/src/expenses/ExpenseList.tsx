import { Header } from "../layout/Header";
import { ExpenseRow } from "./ExpenseRow";

export function ExpenseList({ rows, filters, t }) {
  return (
    <section>
      <Header title={t("expenses")} />
      {rows.map((r) => (
        <ExpenseRow key={r.id} row={r} />
      ))}
    </section>
  );
}
