"use client";
import { DocumentRowMenu, type RowMenuContext } from "./document-row-menu";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";

import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { FileText, Ellipsis } from "@/components/ui/material-icons";
import type { Locale, DashboardDocument } from "@pom/shared";
import { messages, documentLabels, type MessageKey } from "@/i18n/messages";
import { Button } from "@/components/ui/button";
const currency = (amount: string, locale: Locale) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "THB",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
  }).format(Number(amount));
export function RecentDocumentsTable({
  documents,
  locale,
  onView,
  menuContext,
}: {
  documents: DashboardDocument[];
  locale: Locale;
  onView: (doc: DashboardDocument) => void;
  menuContext?: RowMenuContext;
}) {
  const t = (key: MessageKey) => messages[locale][key];
  const columns: ColumnDef<DashboardDocument>[] = [
    {
      accessorKey: "number",
      header: t("number"),
      cell: (info) => (
        <Button
          variant="ghost"
          className="document-number"
          onClick={() => onView(info.row.original)}
        >
          <span className="tiny-document">
            <FileText size={15} />
          </span>
          {String(info.getValue())}
        </Button>
      ),
    },
    {
      accessorKey: "type",
      header: t("type"),
      cell: (info) => (
        <span className={`badge type-${info.row.original.type}`}>
          {documentLabels[locale][info.row.original.type]}
        </span>
      ),
    },
    { accessorKey: "party", header: t("party") },
    {
      accessorKey: "amount",
      header: t("amount"),
      cell: (info) => (
        <span className="amount">
          {currency(String(info.getValue()), locale)}
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: t("status"),
      cell: (info) => (
        <span className={`badge status-${info.row.original.status}`}>
          {t(info.row.original.status)}
        </span>
      ),
    },
    {
      accessorKey: "updatedAt",
      header: t("updated"),
      cell: (info) =>
        new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Bangkok",
        }).format(new Date(String(info.getValue()))),
    },
    {
      id: "actions",
      header: "",
      cell: (info) =>
        menuContext?.ids[info.row.original.number] ? (
          <DocumentRowMenu
            id={menuContext.ids[info.row.original.number]}
            number={info.row.original.number}
            locale={locale}
            context={menuContext}
            onPreview={() => onView(info.row.original)}
          />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="row-actions"
            onClick={() => onView(info.row.original)}
            aria-label={`${t("detail")} ${info.row.original.number}`}
          >
            <Ellipsis size={17} />
          </Button>
        ),
    },
  ];
  // React Compiler is not enabled; TanStack Table is intentionally used without compiler memoization.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: documents,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="document-records">
      <div className="table-scroll">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id} scope="col">
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!documents.length && <p className="empty">{t("noResults")}</p>}
      </div>
      <div className="mobile-documents">
        {documents.map((doc) => (
          <div key={doc.number} className="mobile-document-wrapper">
            <Button
              variant="ghost"
              className="mobile-document grid h-auto w-full whitespace-normal text-left"
              onClick={() => onView(doc)}
            >
              <span className="mobile-doc-top">
                <strong>{doc.number}</strong>
                <span className={`badge status-${doc.status}`}>
                  {t(doc.status)}
                </span>
              </span>
              <span>{doc.party}</span>
              <span className="mobile-doc-bottom">
                <span>{documentLabels[locale][doc.type]}</span>
                <strong>{currency(doc.amount, locale)}</strong>
              </span>
            </Button>
            {menuContext?.ids[doc.number] && (
              <div className="mobile-document-menu">
                <DocumentRowMenu
                  id={menuContext.ids[doc.number]}
                  number={doc.number}
                  locale={locale}
                  context={menuContext}
                  onPreview={() => onView(doc)}
                />
              </div>
            )}
          </div>
        ))}
        {!documents.length && <p className="empty">{t("noResults")}</p>}
      </div>
    </div>
  );
}
