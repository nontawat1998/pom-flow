import PDFDocument from "pdfkit";
import { join } from "node:path";
import { assetRoot, pdfTextRuns } from "../documents/document.pdf.js";
import type { Locale, PayrollStatement, PayrollRules } from "@pom/shared";

const labels = {
  th: [
    "สลิปเงินเดือน",
    "ค่าจ้าง",
    "ค่าล่วงเวลา",
    "เงินเพิ่ม",
    "หักขาดงาน",
    "รายการหัก",
    "ยอดสุทธิ",
  ],
  en: [
    "Payslip",
    "Base pay",
    "Overtime",
    "Additions",
    "Absence",
    "Deductions",
    "Net pay",
  ],
  "zh-CN": [
    "工资单",
    "基本工资",
    "加班费",
    "补贴",
    "缺勤扣款",
    "其他扣款",
    "实发工资",
  ],
};
export function payslip(
  locale: Locale,
  month: string,
  person: string,
  company: string,
  statement: PayrollStatement,
  rules: PayrollRules,
) {
  const doc = new PDFDocument({ size: "A4", margin: 45 });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (b) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const fonts = join(assetRoot(), "fonts");
  doc.registerFont("latin", join(fonts, "NotoSansLatin.ttf"));
  doc.registerFont("thai", join(fonts, "NotoSansThai.ttf"));
  doc.registerFont("cjk", join(fonts, "NotoSansSC.ttf"));
  function text(value: string, y: number, size: number) {
    const runs = pdfTextRuns(value);
    doc.x = 48;
    doc.y = y;
    runs.forEach((run, i) => {
      doc.font(run.font).fontSize(size).text(run.text, {
        width: 495,
        height: 43,
        ellipsis: true,
        continued: i < runs.length - 1,
      });
    });
  }
  const [title, ...fields] = labels[locale];
  doc.fillColor("#5643bc");
  text(title + "   " + month, 50, 22);
  doc.fillColor("#1f2444");
  text(company, 106, 13);
  text(person, 154, 12);
  const amounts = [
    statement.base,
    statement.otPay,
    rules.additions,
    -statement.absence,
    -rules.deductions,
    statement.net,
  ];
  fields.forEach((field, i) => {
    const y = 220 + i * 51;
    if (i === 5)
      doc
        .rect(40, y - 9, 515, 46)
        .fill("#eeebff")
        .fillColor("#44329c");
    text(field, y, 13);
    doc
      .font("latin")
      .fontSize(13)
      .text((amounts[i] / 100).toFixed(2) + " THB", 250, y, {
        width: 290,
        align: "right",
      });
  });
  doc.end();
  return result;
}
