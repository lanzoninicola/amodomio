import { useId } from "react";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import type { ComparisonOptions } from "~/domain/item/item-comparison";

export function ComparisonFilters({ options, familyId = "all", brandId = "all", onFamilyChange, onBrandChange, brands = true }: {
  options: ComparisonOptions; familyId?: string; brandId?: string; brands?: boolean;
  onFamilyChange?: (value: string) => void; onBrandChange?: (value: string) => void;
}) {
  const prefix = useId();
  return <div className="flex flex-wrap gap-3">
    {[
      { name: "familyId", label: "Família", value: familyId || "all", change: onFamilyChange, options: options.families, all: "Todas as famílias", none: "Sem família" },
      ...(brands ? [{ name: "brandId", label: "Marca", value: brandId || "all", change: onBrandChange, options: options.brands, all: "Todas as marcas", none: "Sem marca" }] : []),
    ].map(field => <div key={field.name} className="min-w-[12rem] flex-1 space-y-1">
      <Label htmlFor={`${prefix}-${field.name}`}>{field.label}</Label>
      <Select name={field.name} key={field.change ? undefined : field.value} {...(field.change ? { value: field.value, onValueChange: field.change } : { defaultValue: field.value })}>
        <SelectTrigger id={`${prefix}-${field.name}`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{field.all}</SelectItem>
          <SelectItem value="none">{field.none}</SelectItem>
          {field.options.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>)}
  </div>;
}
