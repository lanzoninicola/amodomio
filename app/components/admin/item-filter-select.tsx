import { Check, ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "~/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { cn } from "~/lib/utils";

export type ItemFilterOption = {
  id: string;
  name: string;
  classification?: string | null;
  purchaseUm?: string | null;
  consumptionUm?: string | null;
};

const GROUPS = [
  { value: "insumo", label: "insumo", className: "bg-blue-100 text-blue-700" },
  {
    value: "semi_acabado",
    label: "semi-acab.",
    className: "bg-violet-100 text-violet-700",
  },
  {
    value: "produto_final",
    label: "prod. final",
    className: "bg-emerald-100 text-emerald-700",
  },
  {
    value: "embalagem",
    label: "embalagem",
    className: "bg-amber-100 text-amber-700",
  },
  {
    value: "servico",
    label: "serviço",
    className: "bg-cyan-100 text-cyan-700",
  },
  { value: "outro", label: "outro", className: "bg-slate-100 text-slate-600" },
];

export function ItemFilterSelect({
  items,
  name,
  defaultValue = "",
}: {
  items: ItemFilterOption[];
  name: string;
  defaultValue?: string;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(defaultValue);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = items.find((item) => item.id === value);
  const label = selected?.name ?? "Todos os itens";

  function select(nextValue: string) {
    setValue(nextValue);
    setOpen(false);
  }

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-full justify-between gap-2 px-3 font-normal"
            aria-expanded={open}
            title={label}
          >
            <span className="truncate">{label}</span>
            <ChevronDown size={14} className="shrink-0 text-slate-500" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[420px] max-w-[calc(100vw-2rem)] p-0"
          align="start"
        >
          <Command>
            <CommandInput
              placeholder="Buscar item do sistema..."
              onValueChange={() => {
                if (listRef.current) listRef.current.scrollTop = 0;
              }}
            />
            <CommandList ref={listRef} className="max-h-[45vh]">
              <CommandEmpty>Nenhum item encontrado.</CommandEmpty>
              <CommandItem value="Todos os itens" onSelect={() => select("")}>
                <Check className={cn("mr-2 h-4 w-4", value && "opacity-0")} />
                Todos os itens
              </CommandItem>
              {GROUPS.map((group) => {
                const groupItems = items.filter(
                  (item) => (item.classification || "outro") === group.value
                );
                if (groupItems.length === 0) return null;
                return (
                  <div key={group.value}>
                    <CommandSeparator />
                    <CommandGroup heading={group.label}>
                      {groupItems.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={`${item.name} ${item.classification || ""} ${
                            item.purchaseUm || ""
                          } ${item.consumptionUm || ""} ${item.id}`}
                          onSelect={() => select(item.id)}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              value === item.id ? "opacity-100" : "opacity-0"
                            )}
                          />
                          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                            <span className="truncate">
                              {item.name} (
                              {item.consumptionUm || item.purchaseUm || "-"})
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                group.className
                              )}
                            >
                              {group.label}
                            </span>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </div>
                );
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}
