import { useT } from "../i18n";

function formatAmount(value, currency) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value);
}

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
