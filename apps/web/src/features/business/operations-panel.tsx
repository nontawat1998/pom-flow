"use client";
import { p5Messages } from "@/i18n/p5-messages";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Locale } from "@pom/shared";
import { operationsMessages } from "@/i18n/operations-messages";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api";
import { today } from "@/features/documents/contracts";

const columns = {
  audit: ["time", "actor", "action"],
  aging: ["number", "type", "party", "date", "due", "bucket", "remaining"],
  daily: ["date", "direction", "method", "count", "amount"],
  inventory: ["warehouse", "sku", "name", "unit", "balance", "minimum", "low"],
  profit: ["month", "income", "expense", "net"],
  cashflow: ["month", "income", "expense", "net"],
  stock: [
    "warehouse",
    "time",
    "number",
    "sku",
    "name",
    "unit",
    "quantity",
    "balance",
  ],
} as const;
type Row = Record<string, string | null>;
const xml = (value: string) =>
  value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function download(
  rows: string[][],
  format: "csv" | "xml",
  name: string,
) {
  const excel = format === "xml";
  const csv = (v: string) =>
    '"' +
    (/^[\s]*[=+@\-\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? "'" : "") +
    v.replaceAll('"', '""') +
    '"';
  const content = excel
    ? '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>' +
      rows
        .map(
          (row) =>
            "<Row>" +
            row
              .map(
                (cell) =>
                  '<Cell><Data ss:Type="String">' +
                  xml(cell) +
                  "</Data></Cell>",
              )
              .join("") +
            "</Row>",
        )
        .join("") +
      "</Table></Worksheet></Workbook>"
    : "\uFEFF" + rows.map((row) => row.map(csv).join(",")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob([content], {
      type: excel ? "application/xml;charset=utf-8" : "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name + "." + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function OperationsPanel({
  organizationId,
  locale,
  mode,
  financials,
  profitability,
}: {
  financials?: boolean;
  profitability?: boolean;
  organizationId: string;
  locale: Locale;
  mode: "audit" | "stock" | "finance";
}) {
  const t = { ...p5Messages[locale], ...operationsMessages[locale] },
    b = businessMessages[locale];
  const [report, setReport] = useState<
      "aging" | "daily" | "cashflow" | "profit" | "stock" | "inventory"
    >(mode === "stock" ? "inventory" : "aging"),
    [side, setSide] = useState(""),
    [date, setDate] = useState(today),
    [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [exportError, setExportError] = useState(false),
    [exporting, setExporting] = useState(false);
  const kind = mode === "audit" ? mode : report,
    fields = columns[kind],
    base = "/organizations/" + organizationId;
  const path =
    kind === "audit"
      ? base + "/audit?" + new URLSearchParams({ q, page: String(page) })
      : base + "/reports/" + kind + "?date=" + date;
  const query = useQuery({
    queryKey: ["operations", organizationId, path],
    queryFn: async () => (await apiRequest(path)) as Row[],
  });
  function rowValues(row: Row) {
    return fields.map((field) => {
      const value = row[field] ?? "";
      if (field === "warehouse") return value || t.main;
      if (field === "low") return value === "true" ? t.alert : t.normal;
      if (field === "type") return value === "INV" ? t.receivable : t.payable;
      if (field === "time")
        return new Date(value).toLocaleString(locale, {
          timeZone: "Asia/Bangkok",
        });
      if (field === "direction")
        return value === "in" ? b.incoming : b.outgoing;
      if (
        field === "bucket" &&
        (value === "current" || value === "unspecified")
      )
        return t[value];
      if (field === "method" && value in b) return b[value as keyof typeof b];
      return value;
    });
  }
  const filterSide = (rows: Row[]) =>
    kind === "aging" && side ? rows.filter((row) => row.type === side) : rows;
  async function exportRows(format: "xml" | "csv") {
    setExporting(true);
    setExportError(false);
    try {
      const rows = (await apiRequest(path + "&export=1")) as Row[];
      download(
        [fields.map((f) => t[f]), ...filterSide(rows).map(rowValues)],
        format,
        kind + "-" + date,
      );
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }
  const rows = filterSide(query.data ?? []),
    shown = kind === "audit" ? rows : rows.slice((page - 1) * 50, page * 50);
  return (
    <section className="card business-card">
      <div className="section-heading">
        <h2>{t[kind]}</h2>
        {mode !== "audit" && (
          <Label>
            {t.selection}
            <NativeSelect
              value={report}
              onChange={(e) => {
                setReport(e.target.value as typeof report);
                setPage(1);
              }}
            >
              {(mode === "stock"
                ? (["inventory", "stock"] as const)
                : (["aging", "daily", "cashflow", "profit"] as const)
              )
                .filter((code) =>
                  code === "profit"
                    ? profitability
                    : code === "cashflow"
                      ? financials
                      : true,
                )
                .map((code) => (
                  <option key={code} value={code}>
                    {t[code]}
                  </option>
                ))}
            </NativeSelect>
          </Label>
        )}
      </div>
      {kind === "profit" && <p className="muted">{t.profitHint}</p>}
      {kind === "aging" && (
        <Label>
          {t.type}
          <NativeSelect
            value={side}
            onChange={(e) => {
              setSide(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t.all}</option>
            <option value="INV">{t.receivable}</option>
            <option value="BILL">{t.payable}</option>
          </NativeSelect>
        </Label>
      )}
      {kind === "inventory" && rows.some((r) => r.low === "true") && (
        <p className="notice" role="status">
          {t.alert} · {rows.filter((r) => r.low === "true").length}
        </p>
      )}
      {["daily", "profit", "cashflow"].includes(kind) && (
        <Label>
          {t.date}
          <Input
            type="date"
            required
            value={date}
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                setPage(1);
              }
            }}
          />
        </Label>
      )}
      {kind === "audit" && (
        <Label>
          {t.searchAudit}
          <Input
            value={q}
            maxLength={200}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </Label>
      )}
      {query.isPending ? (
        <p>{b.loading}</p>
      ) : query.isError ? (
        <p role="alert">{b.error}</p>
      ) : !rows.length ? (
        <p>{b.empty}</p>
      ) : (
        <>
          <div
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring"
            role="region"
            aria-label={t[kind]}
            tabIndex={0}
          >
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {fields.map((f) => (
                    <th className="p-2 text-start" key={f}>
                      {t[f]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, i) => (
                  <tr key={row.id ?? i}>
                    {rowValues(row).map((v, i) => (
                      <td key={fields[i]} className="border-b p-2">
                        {fields[i] === "low" && row.low === "true" ? (
                          <strong className="text-destructive">{v}</strong>
                        ) : (
                          v || "—"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="settings-actions">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          {b.previous}
        </Button>
        <span>{page}</span>
        <Button
          variant="outline"
          disabled={
            kind === "audit" ? rows.length < 50 : page * 50 >= rows.length
          }
          onClick={() => setPage(page + 1)}
        >
          {b.next}
        </Button>
        {kind !== "audit" &&
          (["csv", "xml"] as const).map((f) => (
            <Button
              key={f}
              variant="outline"
              disabled={!rows.length || exporting}
              onClick={() => void exportRows(f)}
            >
              {f === "csv" ? "CSV" : "Excel (XML)"}
            </Button>
          ))}
      </div>
      {exportError && <p role="alert">{b.error}</p>}
    </section>
  );
}
