import {
  redirect,
  defer,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "@remix-run/node";
import {
  Form,
  Await,
  Link,
  useFetcher,
  useLoaderData,
  useNavigate,
  useSearchParams,
} from "@remix-run/react";
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CheckCircle2,
  CircleHelp,
  Download,
  ListFilter,
  ListOrdered,
  PencilLine,
  Pizza,
  RefreshCw,
  Search,
  LayoutGrid,
  List,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import { Fragment, Suspense, useEffect, useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
} from "~/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { menuItemSellingPriceUtilityEntity } from "~/domain/cardapio/menu-item-selling-price-utility.entity";
import { computeNativeItemSellingPriceBreakdown, listSizeMapByKey, pickLatestActiveSheet, resolveVariationSizeKey } from "~/domain/item/item-selling-price-calculation.server";
import { calculateSellingPriceProfit, getSellingPriceMarginBand, type SellingPriceMarginBand } from "~/domain/item/item-selling-price-review";
import {
  MENU_ENGINEERING_TAG_NAMES,
  type MenuEngineeringTagDisplay,
  resolveMenuEngineeringTag,
} from "~/domain/menu-engineering/menu-engineering-tags";
import { toast } from "~/components/ui/use-toast";
import prismaClient from "~/lib/prisma/client.server";
import { badRequest, ok, serverError } from "~/utils/http-response.server";

import { MenuProfitabilityView, type ProfitabilitySummary } from "~/components/admin/menu-profitability";
import { compareProfitabilitySizes, profitabilityStatus, recommendedMenuPrice, type ProfitabilityVariation, type MenuCostRadar } from "~/domain/item/menu-profitability";
import { loadMenuProfitabilityRadar } from "~/domain/costs/menu-profitability-radar.server";

const PAGE_SIZE = 24;
const ITEM_VISIBILITY_FILTERS = ["visible", "hidden", "all"] as const;
const EXPORT_VISIBILITY_FILTERS = ["all", "visible", "hidden"] as const;
const EXPORT_FORMATS = ["all", "commercial"] as const;
const LIST_SORT_OPTIONS = [
  "channelOrder",
  "cardapio",
  "costPercentage",
  "updatedAt",
  "name",
] as const;
const BRL_FORMATTER = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export const meta: MetaFunction = () => [{ title: "Vendas | Itens vendidos" }];

type SellingChannelTab = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  count: number;
};

type TagFilterOption = {
  id: string;
  name: string;
};

type ExportVisibilityFilter = (typeof EXPORT_VISIBILITY_FILTERS)[number];
type ExportFormat = (typeof EXPORT_FORMATS)[number];
type ListSortOption = (typeof LIST_SORT_OPTIONS)[number];

type SellingRow = {
  id: string;
  name: string;
  classification: string;
  active: boolean;
  canSell: boolean;
  updatedAt: string | null;
  categoryName: string | null;
  sellingCategoryName: string | null;
  groupName: string | null;
  slug: string | null;
  upcoming: boolean;
  channelVisible: boolean;
  cardapioVisible: boolean;
  totalVariations: number;
  totalPriceEntries: number;
  channelPriceEntries: number;
  activeCostSheetCount: number;
  hasActiveCostSheet: boolean;
  activeCostSheetId: string | null;
  variationCosts: Array<{
    variationId: string;
    variationName: string;
    isReference: boolean;
    costSheetId: string | null;
    costSheetName: string | null;
    costAmount: number | null;
    updatedAt: string | null;
  }>;
  profits: Array<ProfitabilityVariation & { band: SellingPriceMarginBand }>;
  referenceVariationName: string | null;
  referencePriceAmount: number | null;
  referenceBaseDnaCostAmount: number | null;
  referenceBaseCostAmount: number | null;
  referenceCostPercentage: number | null;
  referenceDnaAmount: number | null;
  referenceDnaPercentage: number;
  updatedBy: string | null;
  commerciallyReady: boolean;
  sortOrderIndex: number;
  menuEngineeringTag: MenuEngineeringTagDisplay | null;
  menuEngineeringLinkedElapsedLabel: string | null;
};

type FlavorLookupMatch = {
  id: string;
  name: string;
  href: string;
  meta: string;
  status?: string | null;
};

type FlavorLookupPayload = {
  query: string;
  items: FlavorLookupMatch[];
  recipes: FlavorLookupMatch[];
  costSheets: FlavorLookupMatch[];
};

type FlavorLookupActionResponse = {
  status: number;
  message?: string;
  payload?: FlavorLookupPayload;
};

function parseExportVisibilityFilter(
  raw: string | null
): ExportVisibilityFilter {
  const normalized = String(raw || "")
    .trim()
    .toLowerCase();
  return EXPORT_VISIBILITY_FILTERS.includes(
    normalized as ExportVisibilityFilter
  )
    ? (normalized as ExportVisibilityFilter)
    : "all";
}

function parsePage(raw: string | null) {
  const parsed = Number(raw || "1");
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.floor(parsed));
}

function parseListSort(raw: string | null): ListSortOption {
  const normalized = String(raw || "")
    .trim()
    .toLowerCase();
  return (
    LIST_SORT_OPTIONS.find((option) => option.toLowerCase() === normalized) ||
    "channelOrder"
  );
}

function formatMoney(value: number | null) {
  if (value == null) return "-";
  return BRL_FORMATTER.format(value);
}

function formatPercent(value: number | null) {
  if (value == null) return "-";
  return `${value.toFixed(1)}%`;
}

function formatClassificationLabel(value?: string | null) {
  if (!value) return "-";
  return value.replaceAll("_", " ");
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("pt-BR");
}

const menuEngineeringLinkedDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
});

function formatElapsedSince(date: Date | string | null | undefined) {
  if (!date) return null;

  const linkedAt = new Date(date);
  const elapsedMs = Date.now() - linkedAt.getTime();
  if (!Number.isFinite(elapsedMs)) return null;

  const elapsedMinutes = Math.max(0, Math.floor(elapsedMs / 60000));
  if (elapsedMinutes < 60) {
    return elapsedMinutes <= 1 ? "há 1 min" : `há ${elapsedMinutes} min`;
  }

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 48) {
    return elapsedHours === 1 ? "há 1 hora" : `há ${elapsedHours} horas`;
  }

  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays < 60) {
    return elapsedDays === 1 ? "há 1 dia" : `há ${elapsedDays} dias`;
  }

  const elapsedMonths = Math.floor(elapsedDays / 30);
  if (elapsedMonths < 24) {
    return elapsedMonths === 1 ? "há 1 mês" : `há ${elapsedMonths} meses`;
  }

  const elapsedYears = Math.floor(elapsedDays / 365);
  return elapsedYears <= 1 ? "há 1 ano" : `há ${elapsedYears} anos`;
}

function formatMenuEngineeringLinkedLabel(
  date: Date | string | null | undefined
) {
  const elapsed = formatElapsedSince(date);
  if (!date || !elapsed) return null;
  return `Vínculo da análise ${elapsed} (${menuEngineeringLinkedDateFormatter.format(
    new Date(date)
  )})`;
}

function getClassificationBadgeClass(value?: string | null) {
  switch (value) {
    case "insumo":
      return "border-sky-200 bg-sky-50 text-sky-700";
    case "semi_acabado":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "produto_final":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "embalagem":
      return "border-violet-200 bg-violet-50 text-violet-700";
    case "servico":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-slate-200 bg-slate-50 text-slate-700";
  }
}

function getChannelTabColor(index: number) {
  const palette = [
    {
      dot: "bg-sky-400",
      activeBorder: "border-sky-600",
      activeText: "text-sky-900",
    },
    {
      dot: "bg-emerald-500",
      activeBorder: "border-emerald-600",
      activeText: "text-emerald-900",
    },
    {
      dot: "bg-amber-400",
      activeBorder: "border-amber-500",
      activeText: "text-amber-900",
    },
    {
      dot: "bg-violet-400",
      activeBorder: "border-violet-500",
      activeText: "text-violet-900",
    },
    {
      dot: "bg-rose-400",
      activeBorder: "border-rose-500",
      activeText: "text-rose-900",
    },
  ];

  return palette[index % palette.length];
}

function getCostPercentageClass(value: number | null) {
  if (value == null) return "text-slate-400";
  if (value >= 35) return "text-red-600";
  if (value >= 30) return "text-amber-600";
  return "text-emerald-700";
}

function buildBaseItemWhere(params: {
  q: string;
  tagId: string;
  menuEngineeringTag: string;
}) {
  const where: any = { AND: [] as any[] };

  if (params.q) {
    where.AND.push({
      OR: [
        { name: { contains: params.q, mode: "insensitive" } },
        { description: { contains: params.q, mode: "insensitive" } },
        {
          ItemSellingInfo: {
            is: { slug: { contains: params.q, mode: "insensitive" } },
          },
        },
        {
          ItemVariation: {
            some: {
              deletedAt: null,
              Recipe: {
                is: {
                  RecipeIngredient: {
                    some: {
                      IngredientItem: {
                        name: { contains: params.q, mode: "insensitive" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        {
          Recipe: {
            some: {
              RecipeIngredient: {
                some: {
                  IngredientItem: {
                    name: { contains: params.q, mode: "insensitive" },
                  },
                },
              },
            },
          },
        },
      ],
    });
  }

  if (params.tagId) {
    where.AND.push({
      ItemTag: {
        some: {
          tagId: params.tagId,
        },
      },
    });
  }

  if (params.menuEngineeringTag === "__none__") {
    where.AND.push({
      ItemTag: {
        none: {
          deletedAt: null,
          Tag: {
            name: { in: MENU_ENGINEERING_TAG_NAMES },
            deletedAt: null,
          },
        },
      },
    });
  } else if (MENU_ENGINEERING_TAG_NAMES.includes(params.menuEngineeringTag)) {
    where.AND.push({
      ItemTag: {
        some: {
          deletedAt: null,
          Tag: {
            name: params.menuEngineeringTag,
            deletedAt: null,
          },
        },
      },
    });
  }

  if (where.AND.length === 0) delete where.AND;

  return where;
}

function buildPageHref(params: {
  q: string;
  status: string;
  channel: string;
  tagId: string;
  menuEngineeringTag?: string;
  sort: ListSortOption;
  page?: number;
  view?: string;
}) {
  const searchParams = new URLSearchParams();
  if (params.view === "table" || params.view === "catalog") searchParams.set("view", params.view);
  if (params.q) searchParams.set("q", params.q);
  if (params.status) searchParams.set("status", params.status);
  if (params.tagId) searchParams.set("tagId", params.tagId);
  if (params.menuEngineeringTag)
    searchParams.set("menuEngineeringTag", params.menuEngineeringTag);
  if (params.sort && params.sort !== "channelOrder")
    searchParams.set("sort", params.sort);
  if (params.page && params.page > 1)
    searchParams.set("page", String(params.page));
  const queryString = searchParams.toString();
  const channel = params.channel || "cardapio";
  return `/admin/vendas/itens-vendidos/${channel}${
    queryString ? `?${queryString}` : ""
  }`;
}

function buildExportHref(params: {
  q: string;
  status: string;
  channel: string;
  tagId: string;
  sort: ListSortOption;
  exportVisibility?: ExportVisibilityFilter;
  exportFormat?: ExportFormat;
}) {
  const searchParams = new URLSearchParams();
  if (params.q) searchParams.set("q", params.q);
  if (params.status) searchParams.set("status", params.status);
  if (params.channel) searchParams.set("channel", params.channel);
  if (params.tagId) searchParams.set("tagId", params.tagId);
  if (params.sort && params.sort !== "channelOrder")
    searchParams.set("sort", params.sort);
  if (params.exportVisibility && params.exportVisibility !== "all") {
    searchParams.set("exportVisibility", params.exportVisibility);
  }
  if (params.exportFormat && params.exportFormat !== "all") {
    searchParams.set("exportFormat", params.exportFormat);
  }
  return `/admin/vendas/itens-vendidos/export?${searchParams.toString()}`;
}

function mapSellingRow(
  item: any,
  selectedChannelId: string,
  cardapioChannelId: string | null,
  dnaPercentage: number
): SellingRow {
  const channelLinks = item.ItemSellingChannelItem || [];
  const channelLink =
    channelLinks.find(
      (row: any) => String(row.itemSellingChannelId) === selectedChannelId
    ) || null;
  const cardapioChannelLink = cardapioChannelId
    ? channelLinks.find(
        (row: any) => String(row.itemSellingChannelId) === cardapioChannelId
      ) || null
    : null;
  const prices = item.ItemSellingPriceVariation || [];
  const referencePrice =
    prices.find((row: any) => row.ItemVariation?.isReference) ||
    prices[0] ||
    null;
  const referenceVariationId = String(
    referencePrice?.itemVariationId || referencePrice?.ItemVariation?.id || ""
  );
  const activeReferenceSheet = referenceVariationId
    ? pickLatestActiveSheet(
        (item.ItemCostSheet || []).filter(
          (sheet: any) =>
            String(sheet.itemVariationId || "") === referenceVariationId
        )
      )
    : null;
  const fallbackActiveSheet = item.ItemCostSheet?.[0] || null;
  const displayActiveSheet = activeReferenceSheet || fallbackActiveSheet;
  const referencePriceAmount = referencePrice
    ? Number(referencePrice.priceAmount || 0)
    : null;
  const referenceBaseCostAmount = displayActiveSheet
    ? Number(displayActiveSheet.costAmount || 0)
    : null;
  const referenceCostPercentage =
    referenceBaseCostAmount != null &&
    referencePriceAmount != null &&
    referencePriceAmount > 0
      ? Number(
          ((referenceBaseCostAmount / referencePriceAmount) * 100).toFixed(1)
        )
      : null;
  const referenceDnaAmount =
    referencePriceAmount != null
      ? Number(((referencePriceAmount * dnaPercentage) / 100).toFixed(2))
      : null;
  const referenceBaseDnaCostAmount =
    referenceBaseCostAmount != null && referenceDnaAmount != null
      ? Number((referenceBaseCostAmount + referenceDnaAmount).toFixed(2))
      : null;
  const activeCostSheetId = displayActiveSheet?.id || null;
  const variationCosts = (item.ItemVariation || []).map((variation: any) => {
    const activeSheet = pickLatestActiveSheet(
      (item.ItemCostSheet || []).filter(
        (sheet: any) =>
          String(sheet.itemVariationId || "") === String(variation.id)
      )
    );

    return {
      variationId: String(variation.id),
      variationName: variation.Variation?.name || "Variação sem nome",
      isReference: Boolean(variation.isReference),
      costSheetId: activeSheet?.id ? String(activeSheet.id) : null,
      costSheetName: activeSheet?.name || null,
      costAmount:
        activeSheet?.costAmount == null ? null : Number(activeSheet.costAmount),
      updatedAt: activeSheet?.updatedAt
        ? new Date(activeSheet.updatedAt).toISOString()
        : null,
    };
  });
  variationCosts.sort(
    (a: any, b: any) =>
      Number(b.isReference) - Number(a.isReference) ||
      a.variationName.localeCompare(b.variationName, "pt-BR")
  );
  const upcoming = Boolean(item.ItemSellingInfo?.upcoming);
  const channelVisible = channelLink?.visible === true;
  const sortOrderIndex = Number(channelLink?.sortOrderIndex || 0);
  const cardapioVisible = cardapioChannelLink?.visible === true;
  const commerciallyReady =
    Boolean(item.canSell) &&
    Boolean(item.active) &&
    channelVisible &&
    !upcoming &&
    prices.length > 0;
  const menuEngineeringTag =
    (item.ItemTag || [])
      .map((row: any) => ({
        tag: resolveMenuEngineeringTag(row.Tag?.name, row.Tag?.colorHEX),
        linkedAt: row.menuEngineeringLinkedAt,
      }))
      .find((row: any) => row.tag) || null;

  return {
    id: String(item.id),
    name: item.name || "Item sem nome",
    classification: item.classification || "",
    active: Boolean(item.active),
    canSell: Boolean(item.canSell),
    updatedAt: item.updatedAt ? new Date(item.updatedAt).toISOString() : null,
    categoryName: item.Category?.name || null,
    sellingCategoryName: item.ItemSellingInfo?.Category?.name || null,
    groupName: item.ItemSellingInfo?.ItemGroup?.name || null,
    slug: item.ItemSellingInfo?.slug || null,
    upcoming,
    channelVisible,
    cardapioVisible,
    totalVariations: (item.ItemVariation || []).length,
    totalPriceEntries: prices.length,
    channelPriceEntries: prices.length,
    activeCostSheetCount: (item.ItemCostSheet || []).length,
    hasActiveCostSheet: (item.ItemCostSheet || []).length > 0,
    activeCostSheetId: activeCostSheetId ? String(activeCostSheetId) : null,
    variationCosts,
    profits: [],
    referenceVariationName:
      referencePrice?.ItemVariation?.Variation?.name || null,
    referencePriceAmount,
    referenceBaseDnaCostAmount,
    referenceBaseCostAmount,
    referenceCostPercentage,
    referenceDnaAmount,
    referenceDnaPercentage: dnaPercentage,
    updatedBy: referencePrice?.updatedBy || null,
    commerciallyReady,
    sortOrderIndex,
    menuEngineeringTag: menuEngineeringTag?.tag ?? null,
    menuEngineeringLinkedElapsedLabel: formatMenuEngineeringLinkedLabel(
      menuEngineeringTag?.linkedAt
    ),
  };
}

function compareByChannelOrder(a: SellingRow, b: SellingRow) {
  return (
    Number(a.sortOrderIndex || 0) - Number(b.sortOrderIndex || 0) ||
    compareByName(a, b)
  );
}

function compareByCardapioVisibility(a: SellingRow, b: SellingRow) {
  return (
    Number(b.cardapioVisible) - Number(a.cardapioVisible) || compareByName(a, b)
  );
}

function compareByCostPercentage(a: SellingRow, b: SellingRow) {
  if (a.referenceCostPercentage == null) {
    return b.referenceCostPercentage == null ? compareByName(a, b) : 1;
  }
  if (b.referenceCostPercentage == null) return -1;

  return (
    b.referenceCostPercentage - a.referenceCostPercentage || compareByName(a, b)
  );
}

function compareByName(
  a: Pick<SellingRow, "name">,
  b: Pick<SellingRow, "name">
) {
  return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
}

function resolveDownloadFilename(
  contentDisposition: string | null,
  fallback: string
) {
  if (!contentDisposition) return fallback;
  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1])
    return decodeURIComponent(utf8Match[1].replaceAll('"', ""));
  const asciiMatch = contentDisposition.match(/filename="?([^"]+)"?/i);
  return asciiMatch?.[1] || fallback;
}

async function downloadJsonFromHref(href: string) {
  const response = await fetch(href, {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    let message = "Nao foi possivel gerar o JSON.";
    try {
      const body = await response.json();
      message = body?.message || message;
    } catch {
      // Keep fallback message when the server did not return JSON.
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const filename = resolveDownloadFilename(
    response.headers.get("Content-Disposition"),
    `itens-vendidos-${new Date().toISOString().slice(0, 10)}.json`
  );
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

type RecalculateActionResponse = {
  status: number;
  message?: string;
};

function RecalculateCostSheetButton({
  itemCostSheetId,
  itemName,
}: {
  itemCostSheetId: string | null;
  itemName: string;
}) {
  const fetcher = useFetcher<RecalculateActionResponse>();
  const submitting = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;

    if (fetcher.data.status >= 400) {
      toast({
        title: "Erro",
        description:
          fetcher.data.message || "Nao foi possivel recalcular a ficha.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Ficha recalculada",
      description: itemName,
    });
  }, [fetcher.data, fetcher.state, itemName]);

  if (!itemCostSheetId) return null;

  return (
    <fetcher.Form method="post" action="/api/item-cost-sheets/recalculate">
      <input type="hidden" name="itemCostSheetId" value={itemCostSheetId} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={submitting}
        className="h-7 gap-1.5 border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50"
        title="Recalcular ficha técnica deste item"
      >
        <RefreshCw
          className={`h-3.5 w-3.5 ${submitting ? "animate-spin" : ""}`}
        />
        {submitting ? "Recalculando" : "Recalcular"}
      </Button>
    </fetcher.Form>
  );
}

function FlavorLookupDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const fetcher = useFetcher<FlavorLookupActionResponse>();
  const [flavorName, setFlavorName] = useState("");
  const submitting = fetcher.state !== "idle";
  const result = fetcher.data?.payload;
  const hasResult = Boolean(
    fetcher.data?.status === 200 &&
      result &&
      result.query.toLowerCase() === flavorName.trim().toLowerCase()
  );
  const totalMatches = result
    ? result.items.length + result.recipes.length + result.costSheets.length
    : 0;

  useEffect(() => {
    if (!open) setFlavorName("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Verificar sabor de pizza</DialogTitle>
          <DialogDescription>
            Digite o nome do sabor para procurar registros de item, receita e
            ficha técnica.
          </DialogDescription>
        </DialogHeader>

        <fetcher.Form method="post" className="space-y-4">
          <input type="hidden" name="_action" value="pizza-flavor-lookup" />
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                name="flavorName"
                type="search"
                value={flavorName}
                onChange={(event) => setFlavorName(event.currentTarget.value)}
                placeholder="Ex.: Margherita, Calabresa, Quatro queijos"
                className="h-10 w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-slate-400 focus:outline-none"
                autoFocus
              />
            </div>
            <Button
              type="submit"
              className="h-10 gap-2"
              disabled={submitting || flavorName.trim().length < 2}
            >
              <Search className="h-4 w-4" />
              {submitting ? "Verificando..." : "Verificar"}
            </Button>
          </div>
        </fetcher.Form>

        <div className="min-h-0 flex-1 overflow-y-auto space-y-4 pr-1">
          {fetcher.data?.status && fetcher.data.status >= 400 ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {fetcher.data.message || "Nao foi possivel verificar o sabor."}
            </div>
          ) : null}

          {hasResult ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {totalMatches > 0
                  ? `${totalMatches} registro(s) encontrado(s) para "${result?.query}".`
                  : `Nenhum registro encontrado para "${result?.query}".`}
              </div>

              <FlavorLookupSection
                title="Itens"
                emptyText="Nenhum item encontrado."
                matches={result?.items || []}
              />
              <FlavorLookupSection
                title="Receitas"
                emptyText="Nenhuma receita encontrada."
                matches={result?.recipes || []}
              />
              <FlavorLookupSection
                title="Fichas técnicas"
                emptyText="Nenhuma ficha técnica encontrada."
                matches={result?.costSheets || []}
              />
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FlavorLookupSection({
  title,
  emptyText,
  matches,
}: {
  title: string;
  emptyText: string;
  matches: FlavorLookupMatch[];
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <Badge variant="outline" className="border-slate-200 text-slate-600">
          {matches.length}
        </Badge>
      </div>
      {matches.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-200 px-3 py-2 text-sm text-slate-500">
          {emptyText}
        </p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {matches.map((match) => (
            <Link
              key={`${title}-${match.id}`}
              to={match.href}
              className="block px-3 py-2 transition hover:bg-slate-50"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {match.name}
                </span>
                {match.status ? (
                  <Badge
                    variant="outline"
                    className="border-slate-200 bg-slate-50 text-slate-600"
                  >
                    {match.status}
                  </Badge>
                ) : null}
              </div>
              <div className="mt-1 text-xs text-slate-500">{match.meta}</div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    const formData = await request.formData();
    const actionName = String(formData.get("_action") || "").trim();

    if (actionName !== "pizza-flavor-lookup")
      return badRequest("Ação inválida");

    const flavorName = String(formData.get("flavorName") || "").trim();
    if (flavorName.length < 2) {
      return badRequest("Digite pelo menos 2 caracteres do sabor.");
    }

    const db = prismaClient as any;
    const whereName = { contains: flavorName, mode: "insensitive" };
    const [items, recipes, costSheets] = await Promise.all([
      db.item.findMany({
        where: {
          OR: [
            { name: whereName },
            { ItemSellingInfo: { is: { slug: whereName } } },
          ],
        },
        select: {
          id: true,
          name: true,
          active: true,
          canSell: true,
          classification: true,
          Category: { select: { name: true } },
          ItemSellingInfo: {
            select: {
              slug: true,
              Category: { select: { name: true } },
              ItemGroup: { select: { name: true } },
            },
          },
        },
        orderBy: [{ active: "desc" }, { name: "asc" }],
        take: 12,
      }),
      db.recipe.findMany({
        where: {
          OR: [
            { name: whereName },
            { Item: { is: { name: whereName } } },
            {
              ItemVariations: {
                some: {
                  deletedAt: null,
                  Item: { is: { name: whereName } },
                },
              },
            },
          ],
        },
        select: {
          id: true,
          name: true,
          type: true,
          itemId: true,
          Item: { select: { id: true, name: true } },
          ItemVariations: {
            where: { deletedAt: null },
            select: {
              id: true,
              Item: { select: { id: true, name: true } },
              Variation: { select: { name: true } },
            },
            take: 3,
          },
        },
        orderBy: [{ name: "asc" }],
        take: 12,
      }),
      db.itemCostSheet.findMany({
        where: {
          OR: [
            { name: whereName },
            { Item: { is: { name: whereName } } },
            { ItemVariation: { is: { Item: { is: { name: whereName } } } } },
          ],
        },
        select: {
          id: true,
          name: true,
          version: true,
          status: true,
          isActive: true,
          costAmount: true,
          itemId: true,
          Item: { select: { id: true, name: true } },
          ItemVariation: {
            select: {
              Variation: { select: { name: true } },
            },
          },
        },
        orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
        take: 12,
      }),
    ]);

    return ok({
      query: flavorName,
      items: items.map((item: any) => ({
        id: String(item.id),
        name: item.name || "Item sem nome",
        href: `/admin/items/${item.id}/venda`,
        meta:
          [
            formatClassificationLabel(item.classification),
            item.ItemSellingInfo?.ItemGroup?.name ||
              item.ItemSellingInfo?.Category?.name ||
              item.Category?.name,
            item.ItemSellingInfo?.slug ? `/${item.ItemSellingInfo.slug}` : null,
          ]
            .filter(Boolean)
            .join(" · ") || "Sem metadados comerciais",
        status: item.active
          ? item.canSell
            ? "ativo para venda"
            : "ativo sem venda"
          : "inativo",
      })),
      recipes: recipes.map((recipe: any) => ({
        id: String(recipe.id),
        name: recipe.name || "Receita sem nome",
        href: `/admin/recipes/${recipe.id}`,
        meta:
          recipe.Item?.name ||
          recipe.ItemVariations?.map((itemVariation: any) =>
            [
              itemVariation.Item?.name,
              itemVariation.Variation?.name
                ? `variação ${itemVariation.Variation.name}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")
          )
            .filter(Boolean)
            .join(", ") ||
          "Receita sem item vinculado",
        status:
          recipe.type === "pizzaTopping" ? "sabor de pizza" : "semi-acabado",
      })),
      costSheets: costSheets.map((sheet: any) => ({
        id: String(sheet.id),
        name: sheet.name || "Ficha sem nome",
        href: `/admin/item-cost-sheets/${sheet.id}`,
        meta:
          [
            sheet.Item?.name,
            sheet.ItemVariation?.Variation?.name
              ? `variação ${sheet.ItemVariation.Variation.name}`
              : null,
            `v${sheet.version}`,
            formatMoney(Number(sheet.costAmount || 0)),
          ]
            .filter(Boolean)
            .join(" · ") || "Sem metadados de ficha",
        status: sheet.isActive ? "ativa" : String(sheet.status || "rascunho"),
      })),
    });
  } catch (error) {
    return serverError(error);
  }
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  try {
    const db = prismaClient as any;
    const url = new URL(request.url);
    const q = String(url.searchParams.get("q") || "").trim();
    const tagId = String(url.searchParams.get("tagId") || "").trim();
    const menuEngineeringTagParam = String(
      url.searchParams.get("menuEngineeringTag") || ""
    ).trim();
    const menuEngineeringTag =
      menuEngineeringTagParam === "__none__" ||
      MENU_ENGINEERING_TAG_NAMES.includes(menuEngineeringTagParam)
        ? menuEngineeringTagParam
        : "";
    const exportFormat = String(url.searchParams.get("export") || "")
      .trim()
      .toLowerCase();
    const exportVisibility = parseExportVisibilityFilter(
      url.searchParams.get("exportVisibility")
    );
    const statusParam = String(url.searchParams.get("status") || "")
      .trim()
      .toLowerCase();
    const status = ITEM_VISIBILITY_FILTERS.includes(
      statusParam as (typeof ITEM_VISIBILITY_FILTERS)[number]
    )
      ? statusParam
      : "visible";
    const sort = parseListSort(url.searchParams.get("sort"));
    const requestedPage = parsePage(url.searchParams.get("page"));

    const [channels, tags, sellingPriceConfig, sizeMap] = await Promise.all([
      db.itemSellingChannel.findMany({
        where: { isActive: true },
        select: {
          id: true,
          key: true,
          name: true,
          description: true,
          targetMarginPerc: true,
          taxPerc: true,
          feeAmount: true,
          isMarketplace: true,
          onlinePaymentTaxPerc: true,
          sortOrderIndex: true,
        },
        orderBy: [{ sortOrderIndex: "asc" }, { name: "asc" }],
      }),
      db.tag.findMany({
        where: {
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
        },
        orderBy: [{ sortOrderIndex: "asc" }, { name: "asc" }],
      }),
      menuItemSellingPriceUtilityEntity.getSellingPriceConfig(),
      listSizeMapByKey(),
    ]);
    const dnaPercentage = Number(sellingPriceConfig.dnaPercentage || 0);
    const selectedTag =
      tags.find((tag: any) => String(tag.id) === tagId) || null;

    const selectedChannelKeyParam = String(params.channel || "")
      .trim()
      .toLowerCase();
    const selectedChannel =
      channels.find(
        (channel: any) =>
          String(channel.key || "").toLowerCase() === selectedChannelKeyParam
      ) || null;
    const cardapioChannel =
      channels.find(
        (channel: any) => String(channel.key || "").toLowerCase() === "cardapio"
      ) || null;

    const baseWhere = buildBaseItemWhere({
      q,
      tagId: selectedTag ? String(selectedTag.id) : "",
      menuEngineeringTag,
    });

    const channelTabs: SellingChannelTab[] = await Promise.all(
      (channels || []).map(async (channel: any) => ({
        id: String(channel.id),
        key: String(channel.key || "").toLowerCase(),
        name: channel.name || String(channel.key || "").toUpperCase(),
        description: channel.description || null,
        count: await db.item.count({
          where: {
            ...baseWhere,
            ItemSellingChannelItem: {
              some: {
                itemSellingChannelId: channel.id,
                ...(status === "visible" ? { visible: true } : {}),
                ...(status === "hidden" ? { visible: false } : {}),
              },
            },
          },
        }),
      }))
    );

    if (!selectedChannel && channels.length === 0) {
      return ok({
        filters: {
          q,
          tagId: selectedTag ? String(selectedTag.id) : "",
          tagName: selectedTag?.name || null,
          menuEngineeringTag,
          status,
          sort,
          channel: null,
          page: 1,
          totalPages: 1,
        },
        tabs: [],
        tags: tags.map((tag: any) => ({
          id: String(tag.id),
          name: tag.name || "Tag sem nome",
        })),
        rows: [],
        summary: {
          totalItems: 0,
          activeForSales: 0,
          visibleInChannel: 0,
          publishedInChannel: 0,
          upcomingItems: 0,
        },
      });
    }

    if (!selectedChannel) {
      const fallbackChannel = channels[0]?.key
        ? String(channels[0].key).toLowerCase()
        : "cardapio";
      const queryString = url.searchParams.toString();
      return redirect(
        `/admin/vendas/itens-vendidos/${fallbackChannel}${
          queryString ? `?${queryString}` : ""
        }`
      );
    }

    const where = {
      ...baseWhere,
      ItemSellingChannelItem: {
        some: {
          itemSellingChannelId: selectedChannel.id,
          ...(status === "visible" ? { visible: true } : {}),
          ...(status === "hidden" ? { visible: false } : {}),
        },
      },
    };

    if (exportFormat === "json") {
      return redirect(
        buildExportHref({
          q,
          status: "all",
          channel: String(selectedChannel.key || "").toLowerCase(),
          tagId: selectedTag ? String(selectedTag.id) : "",
          sort,
          exportVisibility,
        })
      );
    }

    const [
      totalItems,
      activeForSales,
      visibleInChannel,
      pricedInChannel,
      upcomingItems,
    ] = await Promise.all([
      db.item.count({ where }),
      db.item.count({ where: { ...where, active: true } }),
      db.item.count({
        where: {
          ...where,
          ItemSellingChannelItem: {
            some: {
              itemSellingChannelId: selectedChannel.id,
              visible: true,
            },
          },
        },
      }),
      db.item.count({
        where: {
          ...where,
          ItemSellingPriceVariation: {
            some: {
              itemSellingChannelId: selectedChannel.id,
            },
          },
        },
      }),
      db.item.count({
        where: {
          ...where,
          ItemSellingInfo: {
            is: {
              upcoming: true,
            },
          },
        },
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    const page = Math.min(requestedPage, totalPages);

    const items = await db.item.findMany({
      where,
      select: {
        id: true,
        name: true,
        classification: true,
        active: true,
        canSell: true,
        updatedAt: true,
        Category: {
          select: {
            name: true,
          },
        },
        ItemSellingInfo: {
          select: {
            slug: true,
            upcoming: true,
            Category: {
              select: {
                name: true,
              },
            },
            ItemGroup: {
              select: {
                name: true,
              },
            },
          },
        },
        ItemVariation: {
          where: { deletedAt: null },
          select: {
            id: true,
            isReference: true,
            Variation: {
              select: {
                name: true,
              },
            },
          },
        },
        ItemTag: {
          where: {
            deletedAt: null,
            Tag: {
              name: { in: MENU_ENGINEERING_TAG_NAMES },
              deletedAt: null,
            },
          },
          select: {
            menuEngineeringLinkedAt: true,
            Tag: {
              select: {
                name: true,
                colorHEX: true,
              },
            },
          },
        },
        ItemCostSheet: {
          where: {
            isActive: true,
          },
          select: {
            id: true,
            name: true,
            itemId: true,
            itemVariationId: true,
            costAmount: true,
            updatedAt: true,
            activatedAt: true,
          },
          orderBy: [{ activatedAt: "desc" }, { updatedAt: "desc" }],
        },
        ItemSellingChannelItem: {
          where: {
            itemSellingChannelId: {
              in: [
                selectedChannel.id,
                ...(cardapioChannel?.id ? [cardapioChannel.id] : []),
              ],
            },
          },
          select: {
            itemSellingChannelId: true,
            visible: true,
            sortOrderIndex: true,
          },
        },
        ItemSellingPriceVariation: {
          where: {
            itemSellingChannelId: selectedChannel.id,
          },
          select: {
            id: true,
            itemVariationId: true,
            priceAmount: true,
            updatedAt: true,
            updatedBy: true,
            ItemVariation: {
              select: {
                isReference: true,
                id: true,
                Variation: {
                  select: {
                    name: true,
                    code: true,
                  },
                },
              },
            },
          },
          orderBy: [{ updatedAt: "desc" }],
        },
      },
      orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
    });

    const sortedRows: SellingRow[] = (items || [])
      .map((item: any) => {
        const row = mapSellingRow(
          item,
          String(selectedChannel.id),
          cardapioChannel?.id ? String(cardapioChannel.id) : null,
          dnaPercentage
        );
        row.profits = (item.ItemSellingPriceVariation || []).map((price: any) => {
          const variation = price.ItemVariation?.Variation;
          const sheet = pickLatestActiveSheet((item.ItemCostSheet || []).filter(
            (sheet: any) => sheet.itemVariationId === price.itemVariationId
          ));
          const sizeKey = resolveVariationSizeKey({ variationCode: variation?.code, variationName: variation?.name });
          const breakdown = sheet ? computeNativeItemSellingPriceBreakdown({
            channel: selectedChannel,
            itemCostAmount: Number(sheet.costAmount || 0),
            sellingPriceConfig,
            size: sizeKey ? sizeMap.get(sizeKey) || null : null,
          }) : null;
          const profit = breakdown ? calculateSellingPriceProfit({ priceAmount: Number(price.priceAmount || 0), breakdown }) : null;
          const variableRate = profit ? profit.dnaPerc + (selectedChannel.isMarketplace ? profit.channelTaxPerc : 0) : null;
          return {
            variationId: String(price.itemVariationId),
            name: variation?.name || "Variação",
            sizeKey,
            targetMargin: Number(selectedChannel.targetMarginPerc || 0),
            baseCostAmount: profit?.baseCostAmount ?? null,
            variableRate,
            recommendedPrice: profit && variableRate != null ? recommendedMenuPrice(profit.baseCostAmount, variableRate, Number(selectedChannel.targetMarginPerc || 0)) : null,
            price: Number(price.priceAmount || 0),
            profitAmount: profit?.profitAmount ?? null,
            profitPerc: profit?.profitPerc ?? null,
            band: getSellingPriceMarginBand(profit?.profitPerc ?? null),
          };
        }).sort(compareProfitabilitySizes);
        return row;
      })
      .sort((a, b) => {
        if (sort === "updatedAt") return 0;
        if (sort === "name") return compareByName(a, b);
        if (sort === "channelOrder") return compareByChannelOrder(a, b);
        if (sort === "costPercentage") return compareByCostPercentage(a, b);
        return compareByCardapioVisibility(a, b);
      });
    const rows = sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const profitabilitySummary: ProfitabilitySummary = { raise: 0, healthy: 0, missing: 0 };
    for (const row of sortedRows) {
      const health = profitabilityStatus(row.profits);
      profitabilitySummary[!row.commerciallyReady || row.channelPriceEntries < row.totalVariations ? "missing" : health]++;
    }
    // The saved Radar is independent of the existing catalog queries and does not block the cards.
    const radar = loadMenuProfitabilityRadar(String(selectedChannel.key || ""), sortedRows.map((row) => row.id));
    return defer({ status: 200, message: "Ok", radar, payload: {
      profitabilitySummary,
      filters: {
        q,
        tagId: selectedTag ? String(selectedTag.id) : "",
        tagName: selectedTag?.name || null,
        menuEngineeringTag,
        status,
        sort,
        channel: String(selectedChannel.key || "").toLowerCase(),
        channelName:
          selectedChannel.name ||
          String(selectedChannel.key || "").toUpperCase(),
        page,
        totalPages,
      },
      tabs: channelTabs,
      tags: tags.map((tag: any) => ({
        id: String(tag.id),
        name: tag.name || "Tag sem nome",
      })),
      rows,
      summary: {
        totalItems,
        activeForSales,
        visibleInChannel,
        publishedInChannel: pricedInChannel,
        upcomingItems,
      },
    } });
  } catch (error) {
    return serverError(error);
  }
}

const PROFIT_BANDS: Record<SellingPriceMarginBand, { label: string; className: string }> = {
  negative: { label: "Crítico · < 0%", className: "bg-red-100 text-red-800" },
  "0-5": { label: "Baixo · 0–5%", className: "bg-orange-100 text-orange-800" },
  "5-10": { label: "Médio · 5–10%", className: "bg-yellow-100 text-yellow-900" },
  "10-15": { label: "Bom · 10–15%", className: "bg-lime-100 text-emerald-950" },
  "above-15": { label: "Excelente · ≥ 15%", className: "bg-emerald-900 text-white" },
  "no-data": { label: "Sem dados", className: "bg-slate-100 text-slate-500" },
};

function SellingItemCard({ row }: { row: SellingRow }) {
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-1 flex-col gap-3 p-3">
        <div>
          <Link to={`/admin/items/${row.id}`} className="break-words font-semibold text-slate-950 hover:underline">{row.name}</Link>
          <p className="mt-1 text-xs text-slate-500">{row.groupName || row.sellingCategoryName || row.categoryName || "Sem grupo comercial"}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Badge variant="outline">{row.channelVisible ? "Visível" : "Oculto"}</Badge>
          {!row.active ? <Badge variant="destructive">Inativo</Badge> : null}
          {row.upcoming ? <Badge variant="outline">Lançamento</Badge> : null}
          {!row.commerciallyReady ? <Badge variant="outline" className="border-amber-200 text-amber-700">Pendência comercial</Badge> : null}
          {row.menuEngineeringTag ? <Badge variant="outline" style={{ color: row.menuEngineeringTag.colorHEX }}>{row.menuEngineeringTag.title}</Badge> : null}
        </div>
        <div>
          <p className="text-xs text-slate-500">Preço de referência · {row.referenceVariationName || "Sem variação"}</p>
          <p className="text-xl font-semibold tracking-tight">{formatMoney(row.referencePriceAmount)}</p>
        </div>
        <dl className="space-y-1 text-xs">
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Ficha técnica</dt><dd>{formatMoney(row.referenceBaseCostAmount)}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Ficha / venda</dt><dd className={getCostPercentageClass(row.referenceCostPercentage)}>{formatPercent(row.referenceCostPercentage)}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">DNA ({formatPercent(row.referenceDnaPercentage)})</dt><dd>{formatMoney(row.referenceDnaAmount)}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Variações / preços</dt><dd>{row.totalVariations} / {row.channelPriceEntries}</dd></div>
        </dl>
        <details className="text-xs">
          <summary className="cursor-pointer font-medium text-slate-600">Custos por variação</summary>
          <ul className="mt-2 space-y-2">
            {row.variationCosts.map((variation) => <li key={variation.variationId} className="flex justify-between gap-2">
              <span>{variation.variationName}{variation.isReference ? " (ref.)" : ""}</span>
              {variation.costSheetId ? <Link className="shrink-0 hover:underline" to={`/admin/item-cost-sheets/${variation.costSheetId}/custos`}>{formatMoney(variation.costAmount)}</Link> : <span className="text-amber-700">Sem ficha</span>}
            </li>)}
          </ul>
        </details>
        <div className="mt-auto space-y-2 border-t border-slate-100 pt-2">
          <div className="grid grid-cols-2 items-center gap-2">
            <Link to={`/admin/items/${row.id}/item-cost-sheets`} className={`text-xs hover:underline ${row.hasActiveCostSheet ? "text-emerald-700" : "text-amber-700"}`}>
              {row.hasActiveCostSheet ? `${row.activeCostSheetCount} ficha(s) ativa(s)` : "Sem ficha técnica ativa"}
            </Link>
            <div className="flex justify-end">
              <RecalculateCostSheetButton itemCostSheetId={row.activeCostSheetId} itemName={row.name} />
            </div>
          </div>
          <p className="text-[10px] text-slate-400">Atualizado: {formatDate(row.updatedAt)}</p>
        </div>
      </div>
      <div className="space-y-2 border-t border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center gap-1">
          <Link to="/admin/vendas/sell-price-management/faixas-lucro" className="text-xs font-semibold text-slate-700 hover:underline">Faixas de lucro</Link>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Sobre as faixas de lucro" className="rounded p-1 text-slate-500 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500">
                <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="text-xs">
              Por variação, neste canal. Inclui DNA e taxas aplicáveis.
            </PopoverContent>
          </Popover>
        </div>
        {row.profits.length === 0 ? <p className="text-xs text-slate-500">Sem preços neste canal</p> : (
          <div className="grid grid-cols-4 gap-1">
            {row.profits.map((profit) => {
              const sizeName = profit.name.replace(/^tamanho\s+/i, "").trim();
              const abbreviation = sizeName.charAt(0).toLocaleUpperCase("pt-BR");
              return (
                <Popover key={profit.variationId}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label={`${profit.name}: ${formatPercent(profit.profitPerc)}. Ver detalhes do lucro`}
                      className={`flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 ${PROFIT_BANDS[profit.band].className}`}
                    >
                      <span>{abbreviation}</span>
                      <span className="whitespace-nowrap">{formatPercent(profit.profitPerc)}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className={`space-y-2 text-xs ${PROFIT_BANDS[profit.band].className}`}>
                    <div className="flex justify-between gap-2 font-medium">
                      <span>{profit.name}</span>
                      <span>{formatPercent(profit.profitPerc)}</span>
                    </div>
                    <p>{PROFIT_BANDS[profit.band].label}</p>
                    <p>Venda {formatMoney(profit.price)} · Lucro {formatMoney(profit.profitAmount)}</p>
                  </PopoverContent>
                </Popover>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}

export default function AdminVendasItensVendidosPage() {
  const loaderData = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get("view") === "table" ? "table" : searchParams.get("view") === "catalog" ? "catalog" : "strategic";
  const hasLoaderError = Boolean(
    loaderData?.status && loaderData.status >= 400
  );
  type LoaderPayload = {
    radar?: Promise<MenuCostRadar>;
    profitabilitySummary?: ProfitabilitySummary;
    filters: {
      q: string;
      tagId: string;
      tagName?: string | null;
      menuEngineeringTag: string;
      status: string;
      sort: ListSortOption;
      channel: string | null;
      channelName?: string;
      page: number;
      totalPages: number;
    };
    tabs: SellingChannelTab[];
    tags: TagFilterOption[];
    rows: SellingRow[];
    summary: {
      totalItems: number;
      activeForSales: number;
      visibleInChannel: number;
      publishedInChannel: number;
      upcomingItems: number;
    };
  };
  const rawPayload = (loaderData?.payload || {}) as Partial<LoaderPayload>;
  const payload: LoaderPayload = {
    radar: (loaderData as unknown as { radar?: Promise<MenuCostRadar> }).radar,
    profitabilitySummary: rawPayload.profitabilitySummary,
    filters: {
      q: "",
      tagId: "",
      tagName: null,
      menuEngineeringTag: "",
      status: "visible",
      sort: "channelOrder",
      channel: null,
      channelName: "",
      page: 1,
      totalPages: 1,
      ...(rawPayload.filters || {}),
    },
    tabs: Array.isArray(rawPayload.tabs) ? rawPayload.tabs : [],
    tags: Array.isArray(rawPayload.tags) ? rawPayload.tags : [],
    rows: Array.isArray(rawPayload.rows) ? rawPayload.rows : [],
    summary: {
      totalItems: 0,
      activeForSales: 0,
      visibleInChannel: 0,
      publishedInChannel: 0,
      upcomingItems: 0,
      ...(rawPayload.summary || {}),
    },
  };

  const filters = payload.filters;
  const summary = payload.summary;
  const [search, setSearch] = useState(filters.q || "");
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [flavorLookupOpen, setFlavorLookupOpen] = useState(false);
  const [expandedCostItemIds, setExpandedCostItemIds] = useState<Set<string>>(
    () => new Set()
  );

  const currentChannel = filters.channel || "";
  const currentStatus = filters.status || "visible";
  const currentTagId = filters.tagId || "";
  const currentMenuEngineeringTag = filters.menuEngineeringTag || "";
  const currentSort = parseListSort(filters.sort || "channelOrder");
  const rows = payload.rows || [];
  const tabs = payload.tabs || [];
  const tags = payload.tags || [];
  const navigateWithFilters = (next: {
    sort?: ListSortOption;
    status?: string;
    tagId?: string;
    menuEngineeringTag?: string;
  }) =>
    navigate(
      buildPageHref({
        q: filters.q || "",
        status: next.status ?? currentStatus,
        channel: currentChannel,
        tagId: next.tagId ?? currentTagId,
        menuEngineeringTag:
          next.menuEngineeringTag ?? currentMenuEngineeringTag,
        sort: next.sort ?? currentSort,
        view,
        page: 1,
      })
    );
  const [exportChannel, setExportChannel] = useState(
    currentChannel || tabs[0]?.key || ""
  );
  const [exportVisibility, setExportVisibility] =
    useState<ExportVisibilityFilter>("all");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("all");
  const [isExporting, setIsExporting] = useState(false);
  const selectedExportTab =
    tabs.find((tab) => tab.key === exportChannel) || tabs[0] || null;
  const exportHref = selectedExportTab
    ? buildExportHref({
        q: filters.q || "",
        status: "all",
        channel: selectedExportTab.key,
        tagId: currentTagId,
        sort: currentSort,
        exportVisibility,
        exportFormat,
      })
    : "";
  const handleExportJson = async () => {
    if (!exportHref || isExporting) return;
    setIsExporting(true);
    try {
      await downloadJsonFromHref(exportHref);
      setExportDialogOpen(false);
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error?.message || "Nao foi possivel baixar o JSON.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  if (hasLoaderError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {loaderData?.message || "Não foi possível carregar a visão de venda."}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="space-y-5 border-b border-slate-200/80 pb-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 font-semibold text-slate-700 transition hover:text-slate-950"
              >
                <span className="flex size-5 items-center justify-center rounded-full border border-slate-200 text-slate-500">
                  <ChevronLeft size={12} />
                </span>
                voltar
              </Link>
              <span className="text-slate-300">/</span>
              <span className="font-medium text-slate-900">vendas</span>
            </div>

            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-slate-950">
                {view === "strategic" ? "Rentabilidade do cardápio" : "Itens vendidos"}
              </h1>
              <p className="text-sm text-slate-500">
                {view === "strategic" ? "Lucro por tamanho e oportunidades de reajuste por canal." : "Visão comercial dos itens por canal."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin/gerenciamento/cardapio/dashboard/menu-engineering">
              <Button
                type="button"
                variant="outline"
                className="h-9 w-fit gap-2 border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <BarChart3 className="h-4 w-4" />
                Menu Engineering
              </Button>
            </Link>
            <Button
              type="button"
              variant="outline"
              className="h-9 w-fit gap-2 border-slate-200 text-slate-700 hover:bg-slate-50"
              onClick={() => setFlavorLookupOpen(true)}
            >
              <Pizza className="h-4 w-4" />
              Procurar sabor
            </Button>
            <Link
              to={`/admin/vendas/itens-vendidos/${
                currentChannel || tabs[0]?.key || "cardapio"
              }/textos`}
            >
              <Button
                type="button"
                variant="outline"
                className="h-9 w-fit gap-2 border-slate-200 text-slate-700 hover:bg-slate-50"
                disabled={tabs.length === 0}
              >
                <PencilLine className="h-4 w-4" />
                Editar informações comerciais
              </Button>
            </Link>
            <Link
              to={`/admin/vendas/itens-vendidos/${
                currentChannel || tabs[0]?.key || "cardapio"
              }/ordenar`}
            >
              <Button
                type="button"
                variant="outline"
                className="h-9 w-fit gap-2 border-slate-200 text-slate-700 hover:bg-slate-50"
                disabled={tabs.length === 0}
              >
                <ListOrdered className="h-4 w-4" />
                Ordenar itens
              </Button>
            </Link>
            <Button
              type="button"
              variant="outline"
              className="h-9 w-fit gap-2 border-slate-200 text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setExportChannel(currentChannel || tabs[0]?.key || "");
                setExportVisibility("all");
                setExportFormat("all");
                setExportDialogOpen(true);
              }}
              disabled={tabs.length === 0}
            >
              <Download className="h-4 w-4" />
              Exportar JSON
            </Button>
          </div>
        </div>
      </section>

      <FlavorLookupDialog
        open={flavorLookupOpen}
        onOpenChange={setFlavorLookupOpen}
      />

      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Exportar itens vendidos</DialogTitle>
            <DialogDescription>
              Selecione o canal e o tipo de dados para gerar um JSON com os
              filtros atuais.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <label
              className="text-sm font-medium text-slate-700"
              htmlFor="export-channel"
            >
              Canal de venda
            </label>
            <Select value={exportChannel} onValueChange={setExportChannel}>
              <SelectTrigger id="export-channel" className="h-10 w-full">
                <SelectValue placeholder="Selecione um canal" />
              </SelectTrigger>
              <SelectContent>
                {tabs.map((tab) => (
                  <SelectItem key={tab.key} value={tab.key}>
                    {tab.name} ({tab.count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3">
            <div className="text-sm font-medium text-slate-700">
              Conteúdo do JSON
            </div>
            <RadioGroup
              value={exportFormat}
              onValueChange={(value) => setExportFormat(value as ExportFormat)}
              className="grid gap-2"
            >
              <label
                htmlFor="export-format-all"
                className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 p-3 text-sm hover:bg-slate-50"
              >
                <RadioGroupItem
                  id="export-format-all"
                  value="all"
                  className="mt-0.5"
                />
                <span className="space-y-1">
                  <span className="block font-medium text-slate-900">
                    Todas as informações
                  </span>
                  <span className="block text-xs text-slate-500">
                    Mantém o JSON completo com preços, variações, receitas e
                    ingredientes técnicos.
                  </span>
                </span>
              </label>
              <label
                htmlFor="export-format-commercial"
                className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 p-3 text-sm hover:bg-slate-50"
              >
                <RadioGroupItem
                  id="export-format-commercial"
                  value="commercial"
                  className="mt-0.5"
                />
                <span className="space-y-1">
                  <span className="block font-medium text-slate-900">
                    Somente informações comerciais
                  </span>
                  <span className="block text-xs text-slate-500">
                    Exporta dados publicáveis e de venda: descrição,
                    ingredientes comerciais, categoria, grupo, slug,
                    visibilidade e preços.
                  </span>
                </span>
              </label>
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <label
              className="text-sm font-medium text-slate-700"
              htmlFor="export-visibility"
            >
              Visibilidade no canal
            </label>
            <Select
              value={exportVisibility}
              onValueChange={(value) =>
                setExportVisibility(value as ExportVisibilityFilter)
              }
            >
              <SelectTrigger id="export-visibility" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">todos os sabores</SelectItem>
                <SelectItem value="visible">somente visíveis</SelectItem>
                <SelectItem value="hidden">somente ocultos</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-slate-500">
              O arquivo respeita a seleção de conteúdo acima e os filtros ativos
              da tela.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setExportDialogOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleExportJson}
              disabled={!exportHref || isExporting}
            >
              <Download className="mr-2 h-4 w-4" />
              {isExporting ? "Gerando..." : "Baixar JSON"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
        <span>{summary?.totalItems || 0} item(ns)</span>
        <span>·</span>
        <span>{summary?.visibleInChannel || 0} visíveis no canal</span>
        <span>·</span>
        <span>{summary?.publishedInChannel || 0} com preço no canal</span>
        <span>·</span>
        <span>
          Pág. {filters.page}/{filters.totalPages}
        </span>
      </div>

      <section className="space-y-4">
        <Form method="get" className="flex flex-wrap items-center gap-6">
          <input type="hidden" name="view" value={view} />
          <div className="relative flex min-w-[260px] flex-1 items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            <input
              id="q"
              name="q"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              placeholder="Pesquise por nome, ingrediente da receita, descrição ou slug"
              className="h-9 w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-10 text-sm focus:border-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              className="absolute right-2 rounded p-0.5 text-slate-400 hover:text-slate-600"
              title="Filtrar"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>

          <div className="inline-flex items-center gap-1 text-sm text-slate-600">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
            <Select
              name="sort"
              value={currentSort}
              onValueChange={(value) =>
                navigateWithFilters({ sort: parseListSort(value) })
              }
            >
              <SelectTrigger className="h-auto w-auto gap-1 border-0 p-0 text-sm font-medium text-slate-600 shadow-none focus:ring-0 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-slate-400">
                <SelectValue>
                  {currentSort === "updatedAt"
                    ? "última atualização"
                    : currentSort === "name"
                    ? "nome"
                    : currentSort === "channelOrder"
                    ? "ordem do canal"
                    : currentSort === "costPercentage"
                    ? "% ficha / venda"
                    : "visibilidade no cardápio"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="channelOrder">ordem do canal</SelectItem>
                <SelectItem value="cardapio">
                  visibilidade no cardápio
                </SelectItem>
                <SelectItem value="costPercentage">% ficha / venda</SelectItem>
                <SelectItem value="updatedAt">última atualização</SelectItem>
                <SelectItem value="name">nome</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Select
            name="status"
            value={currentStatus}
            onValueChange={(value) => navigateWithFilters({ status: value })}
          >
            <SelectTrigger className="h-auto w-auto gap-1 border-0 p-0 text-sm font-medium text-blue-600 shadow-none focus:ring-0 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-blue-400">
              <SelectValue>
                {currentStatus === "visible"
                  ? "produtos visíveis"
                  : currentStatus === "hidden"
                  ? "produtos ocultos"
                  : "todos os produtos"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="visible">produtos visíveis</SelectItem>
              <SelectItem value="hidden">produtos ocultos</SelectItem>
              <SelectItem value="all">todos os produtos</SelectItem>
            </SelectContent>
          </Select>

          <Select
            name="menuEngineeringTag"
            value={currentMenuEngineeringTag || "__all__"}
            onValueChange={(value) =>
              navigateWithFilters({
                menuEngineeringTag: value === "__all__" ? "" : value,
              })
            }
          >
            <SelectTrigger className="h-auto w-auto gap-1 border-0 p-0 text-sm font-medium text-slate-600 shadow-none focus:ring-0 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-slate-400">
              <SelectValue>
                {currentMenuEngineeringTag === "__none__"
                  ? "sem Menu Engineering"
                  : resolveMenuEngineeringTag(currentMenuEngineeringTag)
                      ?.title || "Menu Engineering"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Menu Engineering</SelectItem>
              {MENU_ENGINEERING_TAG_NAMES.map((tagName) => (
                <SelectItem key={tagName} value={tagName}>
                  {resolveMenuEngineeringTag(tagName)?.title || tagName}
                </SelectItem>
              ))}
              <SelectItem value="__none__">sem Menu Engineering</SelectItem>
            </SelectContent>
          </Select>

          <Select
            name="tagId"
            value={currentTagId || "__all__"}
            onValueChange={(value) =>
              navigateWithFilters({ tagId: value === "__all__" ? "" : value })
            }
          >
            <SelectTrigger className="h-auto w-auto gap-1 border-0 p-0 text-sm font-medium text-slate-600 shadow-none focus:ring-0 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-slate-400">
              <SelectValue>{filters?.tagName || "todas as tags"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">todas as tags</SelectItem>
              {tags.map((tag) => (
                <SelectItem key={tag.id} value={tag.id}>
                  {tag.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <button
            type="submit"
            className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
          >
            <ListFilter className="h-3.5 w-3.5" />
            <span>filtros</span>
          </button>

          <Link
            to={`/admin/vendas/itens-vendidos/${currentChannel || "cardapio"}`}
            className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-slate-600"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>limpar filtros</span>
          </Link>
        </Form>

        <div className="flex items-end justify-between border-b border-slate-200 px-1">
          <div className="flex">
            {tabs.map((tab, index) => {
              const isActive = tab.key === currentChannel;
              const color = getChannelTabColor(index);
              return (
                <Link
                  key={tab.key}
                  to={buildPageHref({
                    q: filters?.q || "",
                    status: currentStatus,
                    channel: tab.key,
                    tagId: currentTagId,
                    menuEngineeringTag: currentMenuEngineeringTag,
                    sort: currentSort,
                      view,
                  })}
                  className={`relative flex flex-col items-start px-4 py-3 text-sm transition-colors ${
                    isActive
                      ? `border-b-2 ${color.activeBorder} ${color.activeText}`
                      : "text-slate-400 hover:text-slate-600"
                  }`}
                >
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      isActive ? "font-semibold" : "font-medium"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${color.dot} ${
                        isActive ? "" : "opacity-50"
                      }`}
                    />
                    {tab.name} ({tab.count})
                  </span>
                </Link>
              );
            })}
          </div>
          <div className="mb-2 flex shrink-0 gap-1" role="group" aria-label="Visualização dos itens">
            {(["strategic", "catalog", "table"] as const).map((mode) => (
              <Button key={mode} type="button" size="sm" variant={view === mode ? "default" : "outline"}
                aria-pressed={view === mode}
                onClick={() => setSearchParams((current) => {
                  const next = new URLSearchParams(current);
                  if (mode !== "strategic") next.set("view", mode);
                  else next.delete("view");
                  return next;
                })}>
                {mode === "strategic" ? <BarChart3 className="mr-1 h-4 w-4" /> : mode === "catalog" ? <LayoutGrid className="mr-1 h-4 w-4" /> : <List className="mr-1 h-4 w-4" />}
                {mode === "strategic" ? "Estratégica" : mode === "catalog" ? "Cadastro" : "Tabela"}
              </Button>
            ))}
          </div>
        </div>

        {view === "strategic" ? (
          <Suspense fallback={<MenuProfitabilityView rows={rows} summary={payload.profitabilitySummary || { raise: 0, healthy: 0, missing: 0 }} loading />}>
            <Await resolve={payload.radar} errorElement={<MenuProfitabilityView rows={rows} summary={payload.profitabilitySummary || { raise: 0, healthy: 0, missing: 0 }} radar={{ state: "error", reportId: null, savedAt: null, current: false, partial: false, byItem: {} }} />}>
              {(radar: MenuCostRadar | undefined) => <MenuProfitabilityView rows={rows} summary={payload.profitabilitySummary || { raise: 0, healthy: 0, missing: 0 }} radar={radar} />}
            </Await>
          </Suspense>
        ) : view === "catalog" ? (
          <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {rows.length === 0 ? <p className="col-span-full py-10 text-center text-sm text-slate-500">Nenhum item encontrado para este canal com os filtros atuais.</p> : null}
            {rows.map((row) => <SellingItemCard key={row.id} row={row} />)}
          </div>
        ) : (
        <div className="overflow-hidden bg-white">
          <Table className="min-w-[1380px]">
            <TableHeader className="bg-slate-50/90">
              <TableRow className="hover:bg-slate-50/90">
                <TableHead>Item</TableHead>
                <TableHead>Menu Engineering</TableHead>
                <TableHead>Canal</TableHead>
                <TableHead>Preço referência</TableHead>
                <TableHead>Ficha técnica</TableHead>
                <TableHead>Custos por variação</TableHead>
                <TableHead>% ficha / venda</TableHead>
                <TableHead>Publicação</TableHead>
                <TableHead>Estrutura comercial</TableHead>
                <TableHead>Atualização</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={10}
                    className="h-28 text-center text-sm text-slate-500"
                  >
                    Nenhum item encontrado para este canal com os filtros
                    atuais.
                  </TableCell>
                </TableRow>
              ) : null}

              {rows.map((row) => {
                const costsExpanded = expandedCostItemIds.has(row.id);
                const costSheetVariationCount = row.variationCosts.filter(
                  (variation) => variation.costAmount != null
                ).length;

                return (
                  <Fragment key={row.id}>
                    <TableRow className="border-slate-100 align-top hover:bg-slate-50/50">
                      <TableCell className="min-w-[18rem]">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/admin/items/${row.id}/venda`}
                              className="font-semibold text-slate-900 hover:underline"
                            >
                              {row.name}
                            </Link>
                            {!row.active ? (
                              <Badge
                                variant="outline"
                                className="border-slate-200 bg-slate-100 text-slate-600"
                              >
                                inativo
                              </Badge>
                            ) : null}
                            {!row.canSell ? (
                              <Badge
                                variant="outline"
                                className="border-amber-200 bg-amber-50 text-amber-700"
                              >
                                venda off
                              </Badge>
                            ) : null}
                          </div>

                          <div className="text-xs text-slate-500">
                            {row.groupName ||
                              row.sellingCategoryName ||
                              row.categoryName ||
                              "Sem grupo comercial"}
                            {row.slug ? ` · /${row.slug}` : ""}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        {row.menuEngineeringTag ? (
                          <>
                            <Badge
                              variant="outline"
                              className="border-transparent bg-slate-50"
                              style={{
                                color: row.menuEngineeringTag.colorHEX,
                              }}
                            >
                              {row.menuEngineeringTag.title}
                            </Badge>
                            {row.menuEngineeringLinkedElapsedLabel ? (
                              <div className="mt-1 text-[11px] text-slate-500">
                                {row.menuEngineeringLinkedElapsedLabel}
                              </div>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-sm text-slate-400">-</span>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="space-y-2 text-sm">
                          <div className="font-medium text-slate-900">
                            {filters.channelName}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Badge
                              variant="outline"
                              className={
                                row.channelVisible
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-slate-200 bg-slate-50 text-slate-600"
                              }
                            >
                              {row.channelVisible ? "visível" : "oculto"}
                            </Badge>
                            {row.upcoming ? (
                              <Badge
                                variant="outline"
                                className="border-amber-200 bg-amber-50 text-amber-700"
                              >
                                lançamento
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1">
                          <div className="flex items-end gap-x-1">
                            <div className="font-semibold text-slate-900">
                              {formatMoney(row.referencePriceAmount)}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.referenceBaseDnaCostAmount != null
                                ? `(${formatMoney(
                                    row.referenceBaseDnaCostAmount
                                  )})`
                                : "(0)"}
                            </div>
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.referenceVariationName
                              ? `Base: ${row.referenceVariationName}`
                              : "Sem variação precificada"}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-2">
                          <Link
                            to={`/admin/items/${row.id}/item-cost-sheets`}
                            className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-sm font-medium transition hover:bg-slate-50 ${
                              row.hasActiveCostSheet
                                ? "border-emerald-200 text-emerald-700"
                                : "border-amber-200  text-red-500"
                            }`}
                            title={
                              row.hasActiveCostSheet
                                ? "Ficha técnica ativa encontrada"
                                : "Sem ficha técnica ativa"
                            }
                          >
                            {row.hasActiveCostSheet ? (
                              <CheckCircle2
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertTriangle
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            )}

                            <span className="text-xs font-normal opacity-75">
                              {row.activeCostSheetCount} ativa(s)
                            </span>
                          </Link>
                          <RecalculateCostSheetButton
                            itemCostSheetId={row.activeCostSheetId}
                            itemName={row.name}
                          />
                        </div>
                      </TableCell>

                      <TableCell>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCostItemIds((current) => {
                              const next = new Set(current);
                              if (next.has(row.id)) next.delete(row.id);
                              else next.add(row.id);
                              return next;
                            })
                          }
                          className="inline-flex min-h-8 items-center gap-2 rounded-md px-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
                          aria-expanded={costsExpanded}
                          aria-controls={`variation-costs-${row.id}`}
                          title={
                            costsExpanded
                              ? "Ocultar custos das variações"
                              : "Ver custos das variações"
                          }
                        >
                          {costsExpanded ? (
                            <ChevronDown
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronRight
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {costSheetVariationCount}/
                            {row.variationCosts.length}
                          </span>
                        </button>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1">
                          <div
                            className={`text-sm font-semibold ${getCostPercentageClass(
                              row.referenceCostPercentage
                            )}`}
                          >
                            {formatPercent(row.referenceCostPercentage)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.referenceBaseCostAmount != null &&
                            row.referencePriceAmount != null
                              ? `${formatMoney(
                                  row.referenceBaseCostAmount
                                )} / ${formatMoney(row.referencePriceAmount)}`
                              : "Sem custo/preço"}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-2">
                          <div className="text-sm font-medium text-slate-900">
                            {row.channelPriceEntries}/{row.totalPriceEntries}{" "}
                            preço(s) no canal
                          </div>
                          <Badge
                            variant="outline"
                            className={
                              row.commerciallyReady
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 bg-slate-50 text-slate-700"
                            }
                          >
                            {row.commerciallyReady
                              ? "item vendido"
                              : "pendência comercial"}
                          </Badge>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1 text-sm text-slate-600">
                          <div>{row.totalVariations} variação(ões)</div>
                          <div>{row.totalPriceEntries} entrada(s) de preço</div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1 text-sm text-slate-600">
                          <div>{formatDate(row.updatedAt)}</div>
                          <div className="text-xs text-slate-500">
                            {row.updatedBy || "Sem usuário registrado"}
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                    {costsExpanded ? (
                      <TableRow
                        id={`variation-costs-${row.id}`}
                        className="border-slate-200 bg-slate-50/70 hover:bg-slate-50/70"
                      >
                        <TableCell colSpan={10} className="px-6 py-4">
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <div className="text-sm font-semibold text-slate-900">
                              Custos da ficha técnica por variação
                            </div>
                            <Link
                              to={`/admin/items/${row.id}/item-cost-sheets`}
                              className="text-xs font-medium text-slate-600 hover:text-slate-950 hover:underline"
                            >
                              Abrir fichas técnicas
                            </Link>
                          </div>
                          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
                            <table className="w-full text-sm">
                              <thead className="bg-slate-50 text-xs text-slate-500">
                                <tr>
                                  <th className="px-3 py-2 text-left font-medium">
                                    Variação
                                  </th>
                                  <th className="px-3 py-2 text-left font-medium">
                                    Ficha ativa
                                  </th>
                                  <th className="px-3 py-2 text-right font-medium">
                                    Custo total
                                  </th>
                                  <th className="px-3 py-2 text-right font-medium">
                                    Atualização
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {row.variationCosts.map((variation) => (
                                  <tr
                                    key={variation.variationId}
                                    className="border-t border-slate-100"
                                  >
                                    <td className="px-3 py-2.5 font-medium text-slate-900">
                                      {variation.variationName}
                                      {variation.isReference ? (
                                        <Badge
                                          variant="outline"
                                          className="ml-2 border-slate-200 bg-slate-50 text-[10px] text-slate-600"
                                        >
                                          referência
                                        </Badge>
                                      ) : null}
                                    </td>
                                    <td className="px-3 py-2.5 text-slate-600">
                                      {variation.costSheetId ? (
                                        <Link
                                          to={`/admin/item-cost-sheets/${variation.costSheetId}/custos`}
                                          className="hover:text-slate-950 hover:underline"
                                        >
                                          {variation.costSheetName ||
                                            "Ficha técnica"}
                                        </Link>
                                      ) : (
                                        <span className="text-amber-700">
                                          Sem ficha ativa
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                                      {formatMoney(variation.costAmount)}
                                    </td>
                                    <td className="px-3 py-2.5 text-right text-xs text-slate-500">
                                      {formatDate(variation.updatedAt)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
        )}

        {filters.totalPages > 1 ? (
          <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600 lg:flex-row lg:items-center lg:justify-between">
            <div className="text-sm text-slate-500">
              {summary.totalItems} item(ns) encontrados.
            </div>

            <Pagination className="mx-0 w-auto justify-start">
              <PaginationContent className="gap-1.5">
                <PaginationItem>
                  <PaginationLink
                    href={buildPageHref({
                      q: filters.q,
                      status: currentStatus,
                      channel: currentChannel,
                      tagId: currentTagId,
                      menuEngineeringTag: currentMenuEngineeringTag,
                      sort: currentSort,
                      view,
                      page: 1,
                    })}
                    className={`h-8 w-8 rounded-md border border-slate-200 bg-white p-0 text-slate-600 hover:bg-slate-50 ${
                      filters.page <= 1 ? "pointer-events-none opacity-40" : ""
                    }`}
                    aria-label="Primeira página"
                  >
                    <ChevronsLeft size={16} />
                  </PaginationLink>
                </PaginationItem>

                <PaginationItem>
                  <PaginationLink
                    href={buildPageHref({
                      q: filters.q,
                      status: currentStatus,
                      channel: currentChannel,
                      tagId: currentTagId,
                      menuEngineeringTag: currentMenuEngineeringTag,
                      sort: currentSort,
                      view,
                      page: Math.max(1, filters.page - 1),
                    })}
                    className={`h-8 w-8 rounded-md border border-slate-200 bg-white p-0 text-slate-600 hover:bg-slate-50 ${
                      filters.page <= 1 ? "pointer-events-none opacity-40" : ""
                    }`}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft size={16} />
                  </PaginationLink>
                </PaginationItem>

                {Array.from(
                  { length: filters.totalPages },
                  (_, index) => index + 1
                )
                  .filter((page) => Math.abs(page - filters.page) <= 2)
                  .map((page) => (
                    <PaginationItem key={page}>
                      <PaginationLink
                        href={buildPageHref({
                          q: filters.q,
                          status: currentStatus,
                          channel: currentChannel,
                          tagId: currentTagId,
                          menuEngineeringTag: currentMenuEngineeringTag,
                          sort: currentSort,
                      view,
                          page,
                        })}
                        className="h-8 min-w-8 rounded-md border border-slate-200 bg-white px-2 text-slate-600 hover:bg-slate-50"
                        isActive={page === filters.page}
                      >
                        {page}
                      </PaginationLink>
                    </PaginationItem>
                  ))}

                <PaginationItem>
                  <PaginationLink
                    href={buildPageHref({
                      q: filters.q,
                      status: currentStatus,
                      channel: currentChannel,
                      tagId: currentTagId,
                      menuEngineeringTag: currentMenuEngineeringTag,
                      sort: currentSort,
                      view,
                      page: Math.min(filters.totalPages, filters.page + 1),
                    })}
                    className={`h-8 w-8 rounded-md border border-slate-200 bg-white p-0 text-slate-600 hover:bg-slate-50 ${
                      filters.page >= filters.totalPages
                        ? "pointer-events-none opacity-40"
                        : ""
                    }`}
                    aria-label="Próxima página"
                  >
                    <ChevronsRight size={16} />
                  </PaginationLink>
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        ) : null}
      </section>
    </div>
  );
}
