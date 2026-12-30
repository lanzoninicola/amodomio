import { useFetcher } from "@remix-run/react";
import { ArrowRightLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";

export function ChangeMovementItemDialog({
  movementId,
  deleted,
  items,
}: {
  movementId: string;
  deleted: boolean;
  items: Array<{ id: string; name: string }>;
}) {
  const fetcher = useFetcher<any>();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(
    null
  );
  const busy = fetcher.state !== "idle";
  const error =
    fetcher.data && fetcher.data.status >= 400 ? fetcher.data.message : null;

  useEffect(() => {
    if (fetcher.state !== "idle" || fetcher.data?.status !== 200) return;
    if (!fetcher.data?.payload?.warning) setOpen(false);
  }, [fetcher.state, fetcher.data]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSelected(null);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <ArrowRightLeft size={14} className="mr-2" />
          Trocar item
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trocar item do movimento</DialogTitle>
          <DialogDescription>
            {deleted ? "O movimento será reativado no novo item. " : ""}
            Os custos dos dois itens são atualizados. A importação não muda.
          </DialogDescription>
        </DialogHeader>
        <Command className="rounded-md border">
          <CommandInput placeholder="Buscar item..." />
          <CommandList className="max-h-64">
            <CommandEmpty>Nenhum item encontrado.</CommandEmpty>
            {items.map((item) => (
              <CommandItem
                key={item.id}
                value={`${item.name} ${item.id}`}
                onSelect={() => setSelected(item)}
              >
                {item.name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        {fetcher.data?.payload?.warning ? (
          <p className="text-sm text-amber-700">
            {fetcher.data.payload.warning}
          </p>
        ) : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <fetcher.Form method="post">
          <input type="hidden" name="movementId" value={movementId} />
          <input type="hidden" name="itemId" value={selected?.id || ""} />
          <label className="mb-3 flex items-center gap-2 text-sm">
            <Checkbox name="rememberItem" defaultChecked />
            Lembrar este item nas próximas importações
          </label>
          <Button type="submit" className="w-full" disabled={!selected || busy}>
            {busy
              ? "Trocando..."
              : selected
              ? `Mover para ${selected.name}`
              : "Selecione o item"}
          </Button>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
