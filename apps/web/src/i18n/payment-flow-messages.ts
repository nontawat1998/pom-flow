export const paymentFlowMessages = {
  th: {
    incoming: "รับเงิน · ใบแจ้งหนี้ (INV)",
    outgoing: "จ่ายเงิน · บิลผู้ขาย (BILL)",
    inSources: "เลือกใบแจ้งหนี้ที่อนุมัติแล้ว (INV)",
    outSources: "เลือกบิลผู้ขายที่อนุมัติแล้ว (BILL)",
    inEmpty:
      "ยังไม่มีใบแจ้งหนี้ที่อนุมัติแล้วในรายการนี้ ตรวจสิทธิ์การดูเอกสารหรือค้นหาด้วยเลขเอกสาร",
    outEmpty:
      "ยังไม่มีบิลผู้ขายที่อนุมัติแล้วในรายการนี้ ใบแจ้งหนี้ขาย (INV) ใช้รับเงิน หากต้องการจ่ายเงินต้องมีบิลผู้ขาย (BILL) ที่อนุมัติแล้ว",
    total: "ยอดรวมตามเอกสารที่เลือก",
    hint: "เลือกเอกสาร ระบบเติมยอดค้างให้โดยอัตโนมัติ แก้ยอดแต่ละรายการได้หากชำระบางส่วน ยอดรวมคำนวณให้อัตโนมัติ",
    receiptHint:
      "เลือกเอกสารต้นทาง แล้วเลือกรายการรับ–จ่ายเงินจริงเพื่อออกหลักฐาน หากยังไม่ได้บันทึกเงิน สามารถบันทึกจากหน้านี้ได้",
  },
  en: {
    incoming: "Receive · Invoice (INV)",
    outgoing: "Pay · Supplier bill (BILL)",
    inSources: "Choose an approved invoice (INV)",
    outSources: "Choose an approved supplier bill (BILL)",
    inEmpty:
      "No approved invoices on this page. Check document permissions or search by number.",
    outEmpty:
      "No approved supplier bills on this page. Sales invoices (INV) are receivables; outgoing payments require an approved supplier bill (BILL).",
    total: "Total from selected documents",
    hint: "Choose documents to fill outstanding balances automatically. Adjust each allocation for partial payment; the total is calculated automatically.",
    receiptHint:
      "Select a source document and its recorded payment to issue proof. If payment is not recorded yet, record it here.",
  },
  "zh-CN": {
    incoming: "收款 · 发票 (INV)",
    outgoing: "付款 · 供应商账单 (BILL)",
    inSources: "选择已批准的发票 (INV)",
    outSources: "选择已批准的供应商账单 (BILL)",
    inEmpty: "此页没有已批准的发票。请检查文档权限或按编号搜索。",
    outEmpty:
      "此页没有已批准的供应商账单。销售发票 (INV) 用于收款，付款需要已批准的供应商账单 (BILL)。",
    total: "所选单据合计",
    hint: "选择单据后自动填入未付余额。可调整每笔分配进行部分付款，总额自动计算。",
    receiptHint:
      "选择来源单据及已登记的收付款以生成凭证。尚未登记时可在此登记。",
  },
};
