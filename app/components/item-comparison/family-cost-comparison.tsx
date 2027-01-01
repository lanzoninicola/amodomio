import { Link } from "@remix-run/react";

export function FamilyCostComparison({ items, familyId }: { items: any[]; familyId?: string }) {
  if (!familyId || familyId === "all" || familyId === "none") return null;
  const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return <section className="space-y-2">
    <h2 className="font-semibold">Comparação por família: {items[0]?.familyName || "nenhum item encontrado"}</h2>
    <p className="text-xs text-slate-500">Últimos custos registrados por item. Consulte a data da compra; os produtos não são substituídos automaticamente nas receitas.</p>
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead><tr className="border-b bg-slate-50">{["Item", "Marca", "Fornecedor", "Custo comparável", "Data do custo"].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
        <tbody>{items.map(item => <tr key={item.id} className="border-b last:border-0">
          <td className="p-3"><Link className="underline" to={`/admin/items/${item.id}/costs`}>{item.name}</Link></td>
          <td className="p-3">{item.brandName || "Não informada"}</td>
          <td className="p-3">{item.latestCost?.supplierName || "Não informado"}</td>
          <td className="p-3">{item.comparisonCost == null ? "Sem conversão/custo compatível" : `${money(item.comparisonCost)}/${item.comparisonUnit}`}</td>
          <td className="p-3">{item.latestCost?.validFrom ? new Date(item.latestCost.validFrom).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
