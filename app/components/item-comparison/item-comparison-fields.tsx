import { useId, useState } from "react";
import { Link } from "@remix-run/react";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { COMPARISON_UNITS, type ComparisonOptions } from "~/domain/item/item-comparison";

export function ItemComparisonFields({ options, brandId, familyId, disabled }: {
  options: ComparisonOptions; brandId?: string | null; familyId?: string | null; disabled?: boolean;
}) {
  const prefix = useId();
  const [brand, setBrand] = useState(brandId || "__EMPTY__");
  const [family, setFamily] = useState(familyId || "__EMPTY__");
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">
      {([
        { name: "brandId", label: "Marca", value: brand, change: setBrand, options: options.brands, newName: "newBrandName" },
        { name: "comparisonFamilyId", label: "Família de comparação", value: family, change: setFamily, options: options.families, newName: "newFamilyName" },
      ]).map(field => <div key={field.name} className="space-y-1">
        <Label htmlFor={`${prefix}-${field.name}`}>{field.label}</Label>
        <Select name={field.name} value={field.value} onValueChange={field.change} disabled={disabled}>
          <SelectTrigger id={`${prefix}-${field.name}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__EMPTY__">Não informada</SelectItem>
            {field.options.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
            <SelectItem value="__NEW__">Cadastrar nova...</SelectItem>
          </SelectContent>
        </Select>
        {field.value === "__NEW__" && <>
          <Label htmlFor={`${prefix}-${field.newName}`}>Nome da nova {field.label.toLowerCase()}</Label>
          <Input id={`${prefix}-${field.newName}`} name={field.newName} required maxLength={120} disabled={disabled} />
        </>}
      </div>)}
    </div>
    {family === "__NEW__" && <div className="space-y-1">
      <Label htmlFor={`${prefix}-unit`}>Unidade de comparação da família</Label>
      <Select name="newFamilyUnit" defaultValue="KG" disabled={disabled}>
        <SelectTrigger id={`${prefix}-unit`}><SelectValue /></SelectTrigger>
        <SelectContent>{COMPARISON_UNITS.map(unit => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}</SelectContent>
      </Select>
    </div>}
    <Link to="/admin/item-comparison-families" target="_blank" rel="noreferrer" className="text-xs underline">Gerenciar famílias e marcas</Link>
  </div>;
}
