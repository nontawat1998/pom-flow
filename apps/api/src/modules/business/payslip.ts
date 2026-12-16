import PDFDocument from "pdfkit";
import { join } from "node:path";
import { assetRoot } from "../documents/document.pdf.js";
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
  for (const name of ["Latin", "Thai", "SC"])
    doc.registerFont(name, join(fonts, "NotoSans" + name + ".ttf"));
  function text(value: string, y: number, size: number) {
    const font = /[\u0e00-\u0e7f]/.test(value)
      ? "Thai"
      : /[\u3400-\u9fff]/.test(value)
        ? "SC"
        : "Latin";
    doc
      .font(font)
      .fontSize(size)
      .text(value, 48, y, { width: 495, height: 43, ellipsis: true });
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
      .font("Latin")
      .fontSize(13)
      .text((amounts[i] / 100).toFixed(2) + " THB", 250, y, {
        width: 290,
        align: "right",
      });
  });
  doc.end();
  return result;
}
