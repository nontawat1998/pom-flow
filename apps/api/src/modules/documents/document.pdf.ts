import PDFDocument from "pdfkit";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { documentLabels, type Locale, type DocumentCode } from "@pom/shared";
import { groupDecimal } from "@pom/document-core";
import type { DocumentRepository } from "./document.repository.js";
type PdfSource = NonNullable<Awaited<ReturnType<DocumentRepository["get"]>>>;
const labels = {
  th: {
    issuer: "ผู้ออกเอกสาร",
    unit: "หน่วย",
    ordinal: "ลำดับ",
    creator: "ผู้จัดทำ",
    approver: "ผู้อนุมัติ",
    recipient: "ผู้รับเอกสาร",
    taxId: "เลขประจำตัวผู้เสียภาษี",
    dueDate: "ครบกำหนดชำระ",
    validUntil: "มีผลถึง",
    deliveryDate: "วันที่ส่งมอบ",
    paymentTerms: "เงื่อนไขชำระเงิน",
    deliveryTerms: "เงื่อนไขส่งมอบ",
    withholding: "หัก ณ ที่จ่าย",
    netPayable: "ยอดชำระสุทธิ",
    incomeType: "ประเภทเงินได้",
    contractStart: "เริ่มสัญญา",
    contractEnd: "สิ้นสุดสัญญา",
    bankAccounts: "บัญชีธนาคาร",

    date: "วันที่",
    number: "เลขที่เอกสาร",
    party: "ลูกค้า / ผู้ขาย",
    reference: "อ้างอิง",
    description: "รายละเอียด",
    quantity: "จำนวน",
    price: "ราคาต่อหน่วย",
    discount: "ส่วนลด",
    total: "จำนวนเงิน",
    subtotal: "ยอดก่อนภาษี",
    tax: "ภาษี",
    grandTotal: "ยอดรวม",
    remarks: "หมายเหตุ",
    page: "หน้า",
    draft: "ฉบับร่าง",
    pending: "รออนุมัติ",
    approved: "อนุมัติแล้ว",
    rejected: "ไม่อนุมัติ",
    cancelled: "ยกเลิกแล้ว",
    completed: "เสร็จสิ้น",
    history: "ประวัติอนุมัติ",
    approve: "อนุมัติ",
    reject: "ไม่อนุมัติ",
    return: "ส่งคืนแก้ไข",
  },
  en: {
    issuer: "Issuer",
    unit: "Unit",
    ordinal: "No.",
    creator: "Prepared by",
    approver: "Approved by",
    recipient: "Received by",
    taxId: "Tax ID",
    dueDate: "Payment due",
    validUntil: "Valid until",
    deliveryDate: "Delivery date",
    paymentTerms: "Payment terms",
    deliveryTerms: "Delivery terms",
    withholding: "Withholding",
    netPayable: "Net payable",
    incomeType: "Income type",
    contractStart: "Contract start",
    contractEnd: "Contract end",
    bankAccounts: "Bank accounts",

    date: "Date",
    number: "Document no.",
    party: "Customer / supplier",
    reference: "Reference",
    description: "Description",
    quantity: "Qty",
    price: "Unit price",
    discount: "Discount",
    total: "Amount",
    subtotal: "Subtotal",
    tax: "Tax",
    grandTotal: "Total",
    remarks: "Remarks",
    page: "Page",
    draft: "DRAFT",
    pending: "Pending approval",
    approved: "Approved",
    rejected: "Rejected",
    cancelled: "Cancelled",
    completed: "Completed",
    history: "Approval history",
    approve: "Approved",
    reject: "Rejected",
    return: "Returned",
  },
  "zh-CN": {
    issuer: "开具方",
    unit: "单位",
    ordinal: "序号",
    creator: "制单人",
    approver: "审批人",
    recipient: "接收人",
    taxId: "税号",
    dueDate: "付款到期日",
    validUntil: "有效期至",
    deliveryDate: "交付日期",
    paymentTerms: "付款条款",
    deliveryTerms: "交付条款",
    withholding: "预扣税",
    netPayable: "应付净额",
    incomeType: "收入类型",
    contractStart: "合同开始",
    contractEnd: "合同结束",
    bankAccounts: "银行账户",

    date: "日期",
    number: "文档编号",
    party: "客户 / 供应商",
    reference: "参考编号",
    description: "描述",
    quantity: "数量",
    price: "单价",
    discount: "折扣",
    total: "金额",
    subtotal: "小计",
    tax: "税额",
    grandTotal: "总计",
    remarks: "备注",
    page: "页",
    draft: "草稿",
    pending: "待审批",
    approved: "已批准",
    rejected: "已拒绝",
    cancelled: "已取消",
    completed: "已完成",
    history: "审批记录",
    approve: "批准",
    reject: "拒绝",
    return: "退回修改",
  },
};
export function assetRoot() {
  let current = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 9; i++) {
    const assets = join(current, "assets");
    if (existsSync(join(assets, "fonts", "NotoSansThai.ttf"))) return assets;
    current = dirname(current);
  }
  throw new Error("PDF_ASSETS_NOT_FOUND");
}
export async function createDocumentPdf(
  source: PdfSource,
  organizationName: string,
  locale: Locale,
  organizationLogo?: Buffer,
  signatureImages: Record<string, Buffer> = {},
): Promise<Buffer> {
  const template = source.settingsSnapshot?.templates?.find(
    (row) => row.type === source.type,
  );
  const tableFont = template?.layout === "compact" ? 9 : 10;
  const rowGap = template?.layout === "compact" ? 13 : 15;
  const root = assetRoot(),
    t = labels[locale];
  const doc = new PDFDocument({
    size: "A4",
    margin: 40,
    bufferPages: true,
    info: {
      Title: source.number,
      Author: organizationName,
      Subject: documentLabels[locale][source.type as DocumentCode],
    },
  });
  doc.registerFont("latin", join(root, "fonts", "NotoSansLatin.ttf"));
  doc.registerFont("thai", join(root, "fonts", "NotoSansThai.ttf"));
  doc.registerFont("cjk", join(root, "fonts", "NotoSansSC.ttf"));
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const font = (text: string) =>
    /[\u0e00-\u0e7f]/u.test(text)
      ? "thai"
      : /[\u2e80-\u9fff\uf900-\uffff]/u.test(text)
        ? "cjk"
        : "latin";
  const runs = (text: string) => {
    const list: { text: string; font: string }[] = [];
    for (const character of text) {
      const name = font(character);
      const previous = list.at(-1);
      if (previous?.font === name) previous.text += character;
      else list.push({ text: character, font: name });
    }
    return list;
  };
  const measure = (text: string, size: number) =>
    runs(text).reduce(
      (width, run) =>
        width + doc.font(run.font).fontSize(size).widthOfString(run.text),
      0,
    );
  const lines = (text: string, width: number, size: number) => {
    const output: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = "";
      for (const token of new Intl.Segmenter(locale, {
        granularity: "word",
      }).segment(paragraph)) {
        if (measure(line + token.segment, size) <= width) {
          line += token.segment;
          continue;
        }
        if (line.trim()) output.push(line.trimEnd());
        line = "";
        for (const cluster of new Intl.Segmenter(locale, {
          granularity: "grapheme",
        }).segment(token.segment)) {
          if (measure(line + cluster.segment, size) > width && line) {
            output.push(line);
            line = "";
          }
          line += cluster.segment;
        }
      }
      output.push(line.trimEnd());
    }
    return output;
  };
  const line = (
    text: string,
    x: number,
    y: number,
    size = 10,
    color = "#202139",
    align: "left" | "right" | "center" = "left",
    width = 515,
  ) => {
    if (align === "right") {
      const measured = measure(text, size);
      if (measured > width) size = Math.max(6, (size * width) / measured);
    }
    let current =
      x +
      (align === "right"
        ? Math.max(0, width - measure(text, size))
        : align === "center"
          ? Math.max(0, (width - measure(text, size)) / 2)
          : 0);
    for (const run of runs(text)) {
      doc
        .font(run.font)
        .fontSize(size)
        .fillColor(color)
        .text(run.text, current, y + size, {
          lineBreak: false,
          baseline: "alphabetic",
        });
      current += measure(run.text, size);
    }
  };
  let y = 40;
  const muted = "#6b7280",
    ink = "#1f2937",
    border = "#dfe3e8",
    paper = "#f0ecfc";
  const rule = (x: number, top: number, width: number) =>
    doc
      .save()
      .strokeColor(border)
      .lineWidth(0.5)
      .moveTo(x, top)
      .lineTo(x + width, top)
      .stroke()
      .restore();
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "long",
      timeZone: "Asia/Bangkok",
    }).format(new Date(value + "T00:00:00Z"));
  const brand = (continued = false) => {
    if (continued) {
      line(documentLabels[locale][source.type as DocumentCode], 40, 32, 15);
      line(source.number, 350, 36, 9, muted, "right", 205);
      rule(40, 62, 515);
      y = 78;
      return;
    }
    doc.save().rect(40, 26, 515, 3).fill("#7554e8").restore();
    doc.image(organizationLogo ?? join(root, "brand", "pom-flow.png"), 40, 36, {
      fit: [66, 36],
    });
    const organizationLines = lines(
      source.issuer?.legalName || organizationName,
      425,
      12,
    );
    organizationLines.forEach((value, index) =>
      line(value, 120, 37 + index * 17, 12),
    );
    const titleY = Math.max(82, 42 + organizationLines.length * 15 + 14);
    line(
      documentLabels[locale][source.type as DocumentCode],
      40,
      titleY,
      21,
      "#5941ad",
    );
    line(t.number + ": " + source.number, 320, titleY, 9, ink, "right", 235);
    line(
      t.date + ": " + date(source.date),
      320,
      titleY + 17,
      9,
      muted,
      "right",
      235,
    );
    if (source.details.validUntil)
      line(
        t.validUntil + ": " + date(source.details.validUntil),
        320,
        titleY + 34,
        9,
        ink,
        "right",
        235,
      );
    y = titleY + (source.details.validUntil ? 60 : 46);
    rule(40, y, 515);
    y += 16;
    const column = (heading: string, values: string[], x: number) => {
      let top = y;
      line(heading, x, top, 9, muted);
      top += 17;
      values.filter(Boolean).forEach((value) => {
        for (const text of lines(value, 242, 9.5)) {
          line(text, x, top, 9.5, ink);
          top += 13.5;
        }
      });
      return top;
    };
    const issuer = source.issuer;
    const left = column(
      t.issuer,
      [
        issuer?.legalName || organizationName,
        issuer?.address || "",
        issuer?.taxId ? t.taxId + ": " + issuer.taxId : "",
        issuer?.branch || "",
        [issuer?.phone, issuer?.email].filter(Boolean).join(" · "),
      ],
      40,
    );
    const party = source.partySnapshot;
    const right = column(
      t.party,
      [
        source.party,
        party?.address || "",
        party?.taxId ? t.taxId + ": " + party.taxId : "",
        party?.branch || "",
        [party?.phone, party?.email].filter(Boolean).join(" · "),
      ],
      313,
    );
    y = Math.max(left, right) + 14;
    const status = t[source.status as keyof typeof t] ?? source.status;
    if (source.status !== "approved" && source.status !== "completed") {
      line(status, 40, y, 9, source.status === "cancelled" ? "#991b1b" : muted);
      y += 20;
    }
  };
  const columns = [40, 68, 245, 288, 325, 397, 465, 555];
  const grid = (top: number, height: number) => {
    doc.save().strokeColor(border).lineWidth(0.5);
    rule(40, top + height, 515);
    doc.restore();
  };
  const headers = () => {
    doc.save().rect(40, y, 515, 28).fill(paper).restore();
    const labels = [
      t.ordinal,
      t.description,
      t.quantity,
      t.unit,
      t.price,
      t.discount,
      t.total,
    ];
    labels.forEach((value, index) =>
      line(
        value,
        columns[index] + 4,
        y + 8,
        8,
        muted,
        index >= 4 ? "right" : "left",
        columns[index + 1] - columns[index] - 8,
      ),
    );
    grid(y, 28);
    y += 28;
  };
  const next = (table = false) => {
    doc.addPage();
    brand(true);
    if (table) headers();
  };
  const paragraph = (text: string, size = 9.5, color = ink) => {
    for (const value of lines(text, 270, size)) {
      if (y + 18 > 752) next();
      line(value, 40, y, size, color);
      y += 14.5;
    }
  };
  try {
    brand();
    headers();
    for (const [index, item] of source.items.entries()) {
      const description = lines(item.description, 169, tableFont),
        units = lines(item.unit || "", 29, 8);
      let offset = 0;
      const length = Math.max(description.length, units.length);
      while (offset < length) {
        if (y + 32 > 752) next(true);
        const count = Math.max(
          1,
          Math.min(length - offset, Math.floor((752 - y - 12) / rowGap)),
        );
        const height = Math.max(32, count * rowGap + 12);
        for (let i = 0; i < count; i++) {
          if (description[offset + i])
            line(description[offset + i], 72, y + 6 + i * rowGap, tableFont);
          if (units[offset + i])
            line(units[offset + i], 292, y + 6 + i * rowGap, 8);
        }
        if (offset === 0) {
          line(String(index + 1), 44, y + 6, 9);
          line(groupDecimal(item.quantity), 249, y + 6, 8, ink, "right", 35);
          line(
            groupDecimal(item.unitPrice, true),
            329,
            y + 6,
            9,
            ink,
            "right",
            64,
          );
          line(
            groupDecimal(item.discount, true),
            401,
            y + 6,
            9,
            ink,
            "right",
            60,
          );
          line(groupDecimal(item.total, true), 469, y + 6, 9, ink, "right", 82);
        }
        grid(y, height);
        y += height;
        offset += count;
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    const totals = [
      [t.subtotal, source.subtotal],
      [`${t.tax} (${source.taxRate}%)`, source.tax],
      [t.grandTotal, source.total],
      ...(Number(source.withholding) > 0
        ? [
            [t.withholding, source.withholding],
            [t.netPayable, source.netPayable],
          ]
        : []),
    ];
    if (y + totals.length * 30 + 16 > 752) next();
    y += 16;
    const notesTop = y;
    const summaryPage = doc.bufferedPageRange().count;
    totals.forEach(([name, value], index) => {
      const final = index === totals.length - 1;
      if (final)
        doc.save().roundedRect(330, y, 225, 30, 4).fill(paper).restore();
      line(
        name,
        340,
        y + 9,
        final ? 10 : 9,
        final ? "#5941ad" : muted,
        "left",
        95,
      );
      line(
        groupDecimal(value, true) + " THB",
        435,
        y + 9,
        final ? 10 : 9,
        ink,
        "right",
        110,
      );
      if (!final) rule(330, y + 30, 225);
      y += 30;
    });
    const summaryBottom = y;
    y = notesTop;
    for (const key of [
      "dueDate",
      "deliveryDate",
      "contractStart",
      "contractEnd",
      "incomeType",
    ] as const) {
      const value = source.details[key];
      if (value)
        paragraph(t[key] + ": " + (key === "incomeType" ? value : date(value)));
    }
    if (source.reference) paragraph(t.reference + ": " + source.reference);
    for (const key of ["paymentTerms", "deliveryTerms"] as const) {
      if (source.details[key]) {
        y += 6;
        paragraph(t[key], 9, muted);
        paragraph(source.details[key]);
      }
    }
    if (
      template?.showBanks !== false &&
      source.settingsSnapshot?.bankAccounts.length
    ) {
      y += 8;
      paragraph(t.bankAccounts, 9, muted);
      for (const bank of source.settingsSnapshot.bankAccounts)
        paragraph(`${bank.bank} · ${bank.accountName} · ${bank.accountNumber}`);
    }
    if (source.remarks) {
      y += 8;
      paragraph(t.remarks, 9, muted);
      paragraph(source.remarks);
    }
    const footer = template?.footer || source.settingsSnapshot?.footer;
    if (footer) {
      y += 8;
      paragraph(footer, 9, muted);
    }
    if (doc.bufferedPageRange().count === summaryPage)
      y = Math.max(y, summaryBottom);
    // Approval history belongs in the application. Only captured signature images print here.
    const approved =
      ["approved", "completed"].includes(source.status) || !!source.voidReason;
    const instance = approved
      ? source.history.find((row) => row.status === "approved")
      : source.status === "pending"
        ? source.history.find((row) => row.status === "pending")
        : undefined;
    const captured = instance
      ? (source.signatures ?? []).filter(
          (row) =>
            row.instanceId === instance.id &&
            (approved || row.kind === "creator"),
        )
      : [];
    const creator = captured.find((row) => row.kind === "creator");
    const signers = [
      { label: t.creator, signature: creator },
      ...captured
        .filter((row) => row.kind === "approver")
        .sort((a, b) => a.step - b.step)
        .map((signature) => ({
          label: t.approver,
          signature,
        })),
      { label: t.recipient, signature: undefined },
    ];
    if (!captured.some((row) => row.kind === "approver"))
      signers.splice(1, 0, { label: t.approver, signature: undefined });
    const signatureHeight = Math.ceil(signers.length / 3) * 98;
    if (y + signatureHeight + 24 > 766) next();
    y += 24;
    for (const [index, signer] of signers.entries()) {
      const x = 40 + (index % 3) * 177,
        top = y + Math.floor(index / 3) * 98;
      const image =
        signer.signature && signatureImages[signer.signature.fileId];
      if (image)
        doc.image(image, x + 17.5, top, {
          fit: [125, 40],
          align: "center",
          valign: "center",
        });
      rule(x, top + 46, 160);
      const signerName =
        signer.signature?.name ??
        (signer.label === t.recipient ? source.details.recipientName : "");
      if (signerName && !signerName.includes("@")) {
        const name = lines(signerName, 160, 9);
        name
          .slice(0, 2)
          .forEach((text, i) =>
            line(text, x, top + 52 + i * 12, 9, ink, "center", 160),
          );
      }
      line(signer.label, x, top + 79, 9, muted, "center", 160);
    }
    const range = doc.bufferedPageRange();
    for (let page = range.start; page < range.start + range.count; page++) {
      doc.switchToPage(page);
      line(source.number, 40, 793, 8, muted);
      line(
        `${t.page} ${page + 1} / ${range.count}`,
        435,
        793,
        8,
        muted,
        "right",
        120,
      );
    }
    doc.end();
    return await result;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
