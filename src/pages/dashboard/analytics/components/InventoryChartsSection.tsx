import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { WorkshopAnalyticsResult } from "@/lib/analytics";

const PARTS_CATEGORY_CONFIG = {
  normal: {
    label: "Stock normal",
    color: "var(--chart-2)",
  },
  lowStock: {
    label: "Stock bajo",
    color: "var(--status-warning)",
  },
} satisfies ChartConfig;

const MOVEMENTS_CONFIG = {
  entries: {
    label: "Operaciones",
    color: "var(--chart-3)",
  },
  units: {
    label: "Unidades",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

export function EmptyChartMessage({ message }: { message: string }) {
  return (
    <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
      {message}
    </div>
  );
}

export function PartsByCategoryChart({
  data,
  onSelectPartCategory,
}: {
  data: WorkshopAnalyticsResult["partsByCategory"];
  onSelectPartCategory?: (category: string) => void;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Repuestos por categoría</CardTitle>
        <CardDescription>
          Comparativa de stock normal vs. stock bajo por familia
          {onSelectPartCategory ? " · haz clic para ver esa categoría" : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <EmptyChartMessage message="Sin inventario visible o sin repuestos." />
        ) : (
          <ChartContainer config={PARTS_CATEGORY_CONFIG} className="h-[240px] w-full">
            <BarChart
              data={data}
              margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="category"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                dataKey="normal"
                stackId="stock"
                fill="var(--color-normal)"
                radius={[0, 0, 0, 0]}
                className={onSelectPartCategory ? "cursor-pointer" : undefined}
                onClick={(entry) => {
                  if (!onSelectPartCategory) return;
                  const row = (
                    entry && "payload" in entry && entry.payload
                      ? entry.payload
                      : entry
                  ) as WorkshopAnalyticsResult["partsByCategory"][number] | undefined;
                  if (row?.category) onSelectPartCategory(row.category);
                }}
              />
              <Bar
                dataKey="lowStock"
                stackId="stock"
                fill="var(--color-lowStock)"
                radius={[6, 6, 0, 0]}
                className={onSelectPartCategory ? "cursor-pointer" : undefined}
                onClick={(entry) => {
                  if (!onSelectPartCategory) return;
                  const row = (
                    entry && "payload" in entry && entry.payload
                      ? entry.payload
                      : entry
                  ) as WorkshopAnalyticsResult["partsByCategory"][number] | undefined;
                  if (row?.category) onSelectPartCategory(row.category);
                }}
              />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}

export function StockMovementsChart({
  data,
  periodLabel,
}: {
  data: WorkshopAnalyticsResult["stockMovementsSummary"];
  periodLabel: string;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          Movimientos de stock ({periodLabel})
        </CardTitle>
        <CardDescription>
          Operaciones y unidades movidas en catálogo durante el periodo
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <EmptyChartMessage message="Sin movimientos de stock en el periodo." />
        ) : (
          <ChartContainer config={MOVEMENTS_CONFIG} className="h-[280px] w-full">
            <BarChart
              layout="vertical"
              data={data}
              margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
            >
              <CartesianGrid horizontal={false} />
              <XAxis
                type="number"
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={136}
                tickLine={false}
                axisLine={false}
                tickMargin={4}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                dataKey="entries"
                fill="var(--color-entries)"
                radius={[0, 6, 6, 0]}
              />
              <Bar
                dataKey="units"
                fill="var(--color-units)"
                radius={[0, 6, 6, 0]}
              />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
