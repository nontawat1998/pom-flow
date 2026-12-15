import type { Locale } from "@pom/shared";
export const uxMessages: Record<
  Locale,
  {
    workspaceHint: string;
    platform: string;
    platformOnly: string;
    ownerEmail: string;
    createOwner: string;
    initialPassword: string;
    ownerExists: string;
    ownerRequired: string;
    preview: string;
    edit: string;
    remove: string;
    submit: string;
    actions: string;
    approvalHelp: string;
    chooseApprover: string;
    noApprover: string;
    chooseOrganization: string;
    continue: string;
  }
> = {
  th: {
    workspaceHint:
      "เลือกองค์กรที่ต้องการทำงาน แล้วกดเข้าใช้งาน ข้อมูลและสิทธิ์จะแยกตามองค์กร",
    platform: "จัดการองค์กร · ผู้ดูแลแพลตฟอร์ม",
    platformOnly:
      "บัญชีนี้ยังไม่มีองค์กร กรุณาติดต่อผู้ดูแลซอฟต์แวร์เพื่อเพิ่มสิทธิ์เข้าองค์กร",
    ownerEmail: "อีเมล Owner ขององค์กร",
    createOwner: "สร้างบัญชี Owner ใหม่",
    initialPassword: "รหัสผ่านเริ่มต้น (ต้องเปลี่ยนเมื่อเข้าสู่ระบบ)",
    ownerExists: "มีบัญชีนี้แล้ว กรุณาปิดตัวเลือกสร้างบัญชีใหม่",
    ownerRequired: "ไม่พบบัญชี กรุณาเลือกสร้างบัญชี Owner ใหม่",
    preview: "ดูตัวอย่าง",
    edit: "แก้ไขฉบับร่าง",
    remove: "ลบเอกสาร",
    submit: "ส่งอนุมัติ",
    actions: "จัดการเอกสาร",
    approvalHelp:
      "เลือกผู้อนุมัติในแต่ละขั้นตอน ระบบจะส่งงานให้ตามลำดับ ผู้อนุมัติต้องเป็นคนอื่นที่ไม่ใช่ผู้สร้างเอกสาร",
    chooseApprover: "ผู้อนุมัติ",
    noApprover:
      "ยังไม่มีผู้อนุมัติที่ใช้งานได้ เพิ่มสมาชิกบทบาทผู้อนุมัติก่อน แล้วกลับมาเลือกที่นี่",
    chooseOrganization: "เลือกองค์กรที่ต้องการใช้งาน",
    continue: "เข้าใช้งาน",
  },
  en: {
    workspaceHint:
      "Choose a workspace to continue. Each organization has its own data and access permissions.",
    platform: "Organizations · Platform administration",
    platformOnly:
      "You have no organization yet. Contact the software administrator for access.",
    ownerEmail: "Organization owner's email",
    createOwner: "Create a new owner account",
    initialPassword: "Initial password (change required at sign-in)",
    ownerExists: "This account exists. Turn off new account creation.",
    ownerRequired: "Account not found. Choose to create a new owner account.",
    preview: "Preview",
    edit: "Edit draft",
    remove: "Delete document",
    submit: "Send for approval",
    actions: "Document actions",
    approvalHelp:
      "Choose an approver for each step. Requests follow this order. The document creator cannot approve their own document.",
    chooseApprover: "Approver",
    noApprover:
      "No eligible approver is available. Add an active approver member first, then select them here.",
    chooseOrganization: "Choose an organization",
    continue: "Open workspace",
  },
  "zh-CN": {
    workspaceHint: "选择要进入的组织。每个组织的数据和访问权限相互独立。",
    platform: "组织 · 平台管理",
    platformOnly: "您尚未加入组织，请联系软件管理员授权。",
    ownerEmail: "组织所有者邮箱",
    createOwner: "创建新的所有者账户",
    initialPassword: "初始密码（登录后必须修改）",
    ownerExists: "账户已存在，请关闭创建新账户选项。",
    ownerRequired: "账户不存在，请选择创建新的所有者账户。",
    preview: "预览",
    edit: "编辑草稿",
    remove: "删除文件",
    submit: "提交审批",
    actions: "文件操作",
    approvalHelp:
      "选择各步骤的审批人，系统按顺序发送审批。创建者不能审批自己的文件。",
    chooseApprover: "审批人",
    noApprover: "没有可用审批人，请先添加启用的审批成员。",
    chooseOrganization: "选择组织",
    continue: "进入工作区",
  },
};
