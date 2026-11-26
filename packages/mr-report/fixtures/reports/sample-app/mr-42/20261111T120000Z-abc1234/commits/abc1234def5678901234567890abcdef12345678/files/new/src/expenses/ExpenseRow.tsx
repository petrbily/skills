import { useT } from "../i18n";
import { formatAmount } from "../utils/format";

export function ExpenseRow({ row }) {
  const t = useT();
  return (
    <tr>
      <td>{row.date}</td>
      <td>{t(row.category)}</td>
      <td>{formatAmount(row.amount, row.currency)}</td>
    </tr>
  );
}
