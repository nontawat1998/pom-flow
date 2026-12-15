import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ChartContainer } from "@/components/ui/chart";
import { messages, documentLabels, type MessageKey } from "@/i18n/messages";
import { documentMessages } from "@/i18n/document-messages";
import type { Locale, DocumentCode } from "@pom/shared";
import type { summarySchema } from "@/features/documents/contracts";
const compactTick = (value: number) =>
  new Intl.NumberFormat("en", {
    notation: Math.abs(value) >= 1000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) >= 1000 ? 1 : 2,
  }).format(value);
export function DashboardCharts({
  summary,
  locale,
  from,
  money,
}: {
  summary: ReturnType<typeof summarySchema.parse> | undefined;
  locale: Locale;
  from: string;
  money: (value: string, locale: Locale) => string;
}) {
  const [chartMode, setChartMode] = useState("volume");
  const t = (key: MessageKey) => messages[locale][key];
  const d = documentMessages[locale];
  const chartData = Array.from({ length: 12 }, (_, index) => {
    const month = from.slice(0, 4) + "-" + String(index + 1).padStart(2, "0");
    const record = summary?.months.find((row) => row.month === month);
    return {
      label: new Intl.DateTimeFormat(locale, {
        month: "short",
        timeZone: "Asia/Bangkok",
      }).format(new Date(`${month}-01T00:00:00Z`)),
      count: record?.count ?? 0,
      amount: Number(record?.amount ?? 0),
    };
  });
  const distributions =
    summary?.distribution.map((row) => ({
      label: documentLabels[locale][row.type as DocumentCode],
      count: row.count,
    })) ?? [];
  const distributionColors = [
    "var(--primary)",
    "var(--info)",
    "#60a5fa",
    "#f59e0b",
    "#22c55e",
    "#ec4899",
  ];
  const gradient = distributions
    .map((row, index) => {
      const start =
        (distributions
          .slice(0, index)
          .reduce((sum, item) => sum + item.count, 0) /
          (summary?.total || 1)) *
        100;
      const stop = start + (row.count / (summary?.total || 1)) * 100;
      return `${distributionColors[index % distributionColors.length]} ${start}% ${stop}%`;
    })
    .join(",");
  return (
    <div className="analytics-grid">
      <Card className="card monthly-card">
        <div className="section-heading">
          <h2>{t("monthly")}</h2>
          <ToggleGroup
            type="single"
            value={chartMode}
            onValueChange={(value) => {
              if (value) setChartMode(value);
            }}
            variant="outline"
            aria-label={t("monthly")}
            className="chart-mode"
          >
            {(["volume", "value"] as const).map((mode) => (
              <ToggleGroupItem
                key={mode}
                value={mode}
                className="min-h-11 px-4"
              >
                {t(mode)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {summary?.total ? (
          <div className="chart-container">
            <ChartContainer
              config={{
                count: {
                  label: t("volume"),
                  color: "var(--chart-purple)",
                },
                amount: {
                  label: t("value"),
                  color: "var(--chart-purple)",
                },
              }}
              className="h-full w-full aspect-auto"
            >
              <ComposedChart
                data={chartData}
                margin={{ top: 15, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12 }}
                />
                <YAxis
                  width={56}
                  tickFormatter={compactTick}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  formatter={(value) =>
                    chartMode === "value"
                      ? money(String(value), locale)
                      : new Intl.NumberFormat(locale).format(Number(value))
                  }
                />
                <Bar
                  dataKey={chartMode === "value" ? "amount" : "count"}
                  fill="var(--lavender)"
                  radius={[5, 5, 0, 0]}
                  isAnimationActive={false}
                />
                <Line
                  dataKey={chartMode === "value" ? "amount" : "count"}
                  stroke="var(--primary)"
                  type="monotone"
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ChartContainer>
          </div>
        ) : (
          <div className="empty chart-empty">{d.noData}</div>
        )}
      </Card>
      <Card className="card distribution-card">
        <div className="section-heading">
          <h2>
            {t("distribution")} <small>({t("byCount")})</small>
          </h2>
        </div>
        {distributions.length ? (
          <div className="distribution-body">
            <div
              className="donut"
              style={{ background: `conic-gradient(${gradient})` }}
              role="img"
              aria-label={distributions
                .map((row) => `${row.label}: ${row.count}`)
                .join(", ")}
            >
              <div className="donut-hole">
                <span>{t("total")}</span>
                <strong>{summary?.total}</strong>
                <span>{t("items")}</span>
              </div>
            </div>
            <ul className="legend">
              {distributions.map((row, index) => (
                <li key={row.label}>
                  <span
                    className="legend-dot"
                    style={{
                      background:
                        distributionColors[index % distributionColors.length],
                    }}
                  />
                  <span>{row.label}</span>
                  <strong>
                    {new Intl.NumberFormat(locale, {
                      style: "percent",
                      maximumFractionDigits: 1,
                    }).format(row.count / (summary?.total || 1))}
                  </strong>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="empty chart-empty">{d.noData}</div>
        )}
      </Card>
    </div>
  );
}
