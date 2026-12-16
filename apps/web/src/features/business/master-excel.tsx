"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { businessPartySchema, catalogItemSchema } from "@pom/document-core";
import type { Locale } from "@pom/shared";
import { p5Messages } from "@/i18n/p5-messages";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { download } from "./operations-panel";
import { partyListSchema, productListSchema } from "./contracts";
const ns = "urn:schemas-microsoft-com:office:spreadsheet";
const fields = {
  parties: [
    "kind",
    "name",
    "legalName",
    "address",
    "taxId",
    "branch",
    "phone",
    "email",
    "creditDays",
    "active",
  ],
  catalog: [
    "sku",
    "name",
    "kind",
    "description",
    "unit",
    "unitPrice",
    "active",
  ],
};
type Kind = keyof typeof fields;
function readSheet(xml: string, kind: Kind) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const tables = doc.getElementsByTagNameNS(ns, "Table");
  if (
    doc.documentElement.namespaceURI !== ns ||
    tables.length !== 1 ||
    doc.querySelector("parsererror")
  )
    throw Error();
  const records = Array.from(
    tables[0].getElementsByTagNameNS(ns, "Row"),
    (row) => {
      const cells = fields[kind].map(() => "");
      let col = 0;
      for (const cell of row.getElementsByTagNameNS(ns, "Cell")) {
        if (cell.hasAttributeNS(ns, "Formula")) throw Error();
        const index = Number(cell.getAttributeNS(ns, "Index") ?? col + 1) - 1;
        if (!Number.isInteger(index) || index < col || index >= cells.length)
          throw Error();
        cells[index] =
          cell.getElementsByTagNameNS(ns, "Data")[0]?.textContent?.trim() ?? "";
        col = index + 1;
      }
      return cells;
    },
  ).filter((row) => row.some(Boolean));
  if (
    records.length < 2 ||
    records.length > 501 ||
    JSON.stringify(records.shift()) !== JSON.stringify(fields[kind])
  )
    throw Error();
  return records.map((values) => {
    const row = Object.fromEntries(fields[kind].map((k, i) => [k, values[i]]));
    if (!["true", "false", ""].includes(row.active)) throw Error();
    const active = row.active !== "false";
    if (kind === "catalog") return catalogItemSchema.parse({ ...row, active });
    const { kind: partyKind, name, creditDays, active: flag, ...profile } = row;
    return businessPartySchema.parse({
      kind: partyKind,
      name,
      creditDays: Number(creditDays),
      active: flag !== "false",
      profile,
    });
  });
}
export function MasterExcel({
  organizationId,
  csrf,
  kind,
  locale,
  create,
}: {
  organizationId: string;
  csrf: string;
  kind: Kind;
  locale: Locale;
  create: boolean;
}) {
  const p = p5Messages[locale],
    b = businessMessages[locale],
    client = useQueryClient();
  const [batch, setBatch] = useState<ReturnType<typeof readSheet>>([]),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const path = "/organizations/" + organizationId + "/" + kind;
  async function run(task: () => Promise<void>) {
    setStatus("");
    setBusy(true);
    try {
      await task();
    } catch {
      setStatus(p.invalid);
    } finally {
      setBusy(false);
    }
  }
  async function exportAll() {
    const rows = [fields[kind]];
    for (let page = 1; ; page++) {
      const result = await apiRequest(path + "?inactive=1&page=" + page);
      const data =
        kind === "parties"
          ? partyListSchema.parse(result)
          : productListSchema.parse(result);
      for (const item of data.rows) {
        const record: Record<string, unknown> =
          "profile" in item ? { ...item, ...item.profile } : item;
        rows.push(fields[kind].map((k) => String(record[k] ?? "")));
      }
      if (rows.length - 1 >= data.total || !data.rows.length) break;
    }
    download(rows, "xml", kind);
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={busy} onClick={() => run(exportAll)}>
        {p.export} (.xml)
      </Button>
      {create && (
        <>
          <Button
            variant="outline"
            onClick={() => download([fields[kind]], "xml", kind + "-template")}
          >
            {p.template}
          </Button>
          <label className="grid gap-1 text-sm">
            {p.import} (.xml) ·{" "}
            {kind === "catalog"
              ? "product / service"
              : "customer / supplier / both"}
            <input
              type="file"
              accept=".xml"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                setBatch([]);
                if (file)
                  void run(async () => {
                    if (file.size > 5 * 1024 * 1024) throw Error();
                    setBatch(readSheet(await file.text(), kind));
                  });
              }}
            />
          </label>
          {!!batch.length && (
            <>
              <span>
                {p.rows} {batch.length} · {batch[0].name}
              </span>
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await apiRequest(path + "/import", { csrf, body: batch });
                    setBatch([]);
                    setStatus(p.saved);
                    await client.invalidateQueries({
                      queryKey: ["master", organizationId],
                    });
                  })
                }
              >
                {p.import}
              </Button>
            </>
          )}
        </>
      )}
      <span role="status">{busy ? b.loading : status}</span>
    </div>
  );
}
