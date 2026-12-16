import {
  makeBackup,
  restoreBackup,
} from "../../../../../packages/db/src/backup";
import { databaseReady } from "@pom/db";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { sessionHash } from "../auth/auth.service";
import { vi, beforeAll, afterAll, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import request from "supertest";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { createApp } from "../../app";
import { createAuthRepository } from "../auth/auth.repository";
import { createDocumentRepository } from "../documents/document.repository";
import { createWorkflowRepository } from "../workflows/workflow.repository";
import { createMemberRepository } from "../members/member.repository";
import { createBusinessRepository } from "./business.repository";
import {
  documentInputSchema,
  conversionTargets,
  supportedDocumentCodes,
  scaled,
  decimal,
} from "@pom/document-core";
import type { Database } from "../../infrastructure/database";
import type { Express } from "express";
const origin = "http://127.0.0.1:4300",
  password = "Local integration password 2026!";
type User = { cookie: string; csrf: string; id: string };
let business: ReturnType<typeof createBusinessRepository>;
let docRepo: ReturnType<typeof createDocumentRepository>;
let pg: PGlite,
  app: Express,
  owner: User,
  approver: User,
  other: User,
  root: string,
  otherRoot: string,
  roleId: string,
  partyId: string,
  productId: string;
const post = (u: User, path: string, body: unknown, key?: string) => {
  let r = request(app)
    .post("/api/v1" + path)
    .set("Origin", origin)
    .set("Cookie", u.cookie)
    .set("x-csrf-token", u.csrf);
  if (key) r = r.set("idempotency-key", key);
  return r.send(body);
};
const patch = (u: User, path: string, body: unknown) =>
  request(app)
    .patch("/api/v1" + path)
    .set("Origin", origin)
    .set("Cookie", u.cookie)
    .set("x-csrf-token", u.csrf)
    .send(body);
const get = (u: User, path: string) =>
  request(app)
    .get("/api/v1" + path)
    .set("Cookie", u.cookie);
const remove = (u: User, path: string, body: unknown = {}) =>
  request(app)
    .delete("/api/v1" + path)
    .set("Origin", origin)
    .set("Cookie", u.cookie)
    .set("x-csrf-token", u.csrf)
    .send(body);
function data(r: request.Response, status = 200) {
  expect(r.status, JSON.stringify(r.body)).toBe(status);
  return r.body.data;
}
const fixturePlatformOwners = new Set<string>();
async function signup(label: string) {
  const r = await request(app)
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({ email: `${label}@local.example`, password });
  data(r);
  const cookie = String(r.headers["set-cookie"][0]).split(";")[0];
  const s = data(
    await request(app).get("/api/v1/auth/session").set("Cookie", cookie),
  );
  if (["owner", "other"].includes(label)) fixturePlatformOwners.add(s.user.id);
  return { cookie, csrf: s.csrfToken, id: s.user.id } as User;
}
async function authStoreUser(email: string) {
  const result = await pg.query(
    "select password_hash,must_change_password from users where email=$1",
    [email],
  );
  return result.rows[0] as {
    password_hash: string;
    must_change_password: boolean;
  };
}
const base = (type: string) => ({
  type,
  date: "2026-11-10",
  party: "Local customer",
  partyId,
  details:
    type === "CON"
      ? { contractStart: "2026-11-10", contractEnd: "2027-11-10" }
      : type === "WHT"
        ? { taxMode: "none", withholdingRate: "3", incomeType: "Service" }
        : {},
  remarks: "Local test document",
  taxRate: type === "WHT" ? "0" : "7",
  items: [
    {
      productId,
      description: "Local service",
      quantity: "10",
      unitPrice: "100",
      discount: "0",
    },
  ],
});
async function create(type: string, extra: Record<string, unknown> = {}) {
  return data(
    await post(
      owner,
      root + "/documents",
      { ...base(type), ...extra },
      randomUUID(),
    ),
    201,
  );
}
async function approve(doc: { id: string; type: string; revision: number }) {
  data(
    await post(owner, root + "/workflows", {
      documentType: doc.type,
      name: "Local review " + doc.type,
      enabled: true,
      steps: [{ name: "Review", roleId }],
    }),
    201,
  );
  const submitted = data(
    await post(owner, root + "/documents/" + doc.id + "/submit", {
      revision: doc.revision,
    }),
  );
  data(
    await post(approver, root + "/documents/" + doc.id + "/decision", {
      revision: submitted.revision,
      action: "approve",
      comment: "Verified locally",
    }),
  );
  return data(await get(owner, root + "/documents/" + doc.id));
}
async function conversionInput(
  parent: { id: string; revision: number; items: { id: string }[] },
  target: string,
) {
  const source = {
    documentId: parent.id,
    revision: parent.revision,
    selection: [{ itemId: parent.items[0].id, quantity: "1" }],
  };
  const details: { paymentId?: string } & Record<string, unknown> = {
    ...base(target).details,
  };
  if (target === "REC" || target === "PV") {
    const payment = data(
      await post(
        owner,
        root + "/payments",
        {
          direction: target === "REC" ? "in" : "out",
          date: "2026-11-10",
          amount: "100",
          method: "transfer",
          allocations: [{ documentId: parent.id, amount: "100" }],
        },
        randomUUID(),
      ),
      201,
    );
    details.paymentId = payment.id;
  }
  return { source, details };
}
const legacy = {
  org: randomUUID(),
  user: randomUUID(),
  ownerRole: randomUUID(),
  customRole: randomUUID(),
  document: randomUUID(),
};
async function seedLegacy() {
  await pg.query("insert into users(id,email,password_hash) values($1,$2,$3)", [
    legacy.user,
    "legacy@local.example",
    "legacy-hash-preserved",
  ]);
  await pg.query("insert into organizations(id,name) values($1,$2)", [
    legacy.org,
    "Legacy organization",
  ]);
  await pg.query(
    "insert into roles(id,organization_id,name,system_key) values($1,$2,'Owner','owner'),($3,$2,'Legacy custom',null)",
    [legacy.ownerRole, legacy.org, legacy.customRole],
  );
  await pg.query(
    "insert into organization_members(organization_id,user_id,role_id) values($1,$2,$3)",
    [legacy.org, legacy.user, legacy.ownerRole],
  );
  await pg.query(
    "insert into organization_features(organization_id,resource,enabled) values($1,'QTN',false)",
    [legacy.org],
  );
  await pg.query(
    "insert into role_permissions(role_id,resource,action) values($1,'QTN','view'),($2,'QTN','view')",
    [legacy.ownerRole, legacy.customRole],
  );
  await pg.query(
    "insert into documents(id,organization_id,type,number,date,party,status,tax_rate,subtotal,tax,total,created_by,idempotency_key,request_hash) values($1,$2,'INV','LEGACY-2026-000001','2026-11-01','Legacy customer','approved',7,100,7,107,$3,$4,'legacy')",
    [legacy.document, legacy.org, legacy.user, randomUUID()],
  );
}
beforeAll(async () => {
  pg = new PGlite();
  for (const file of (await readdir("packages/db/migrations"))
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    if (file.startsWith("0005_")) await seedLegacy();
    for (const statement of (
      await readFile("packages/db/migrations/" + file, "utf8")
    ).split("--> statement-breakpoint"))
      if (statement.trim()) await pg.exec(statement);
  }
  const db = drizzle(pg) as unknown as Database,
    auth = createAuthRepository("", { db, close: () => pg.close() });
  docRepo = createDocumentRepository(db);
  business = createBusinessRepository(db, ".qa/business-test-files");
  app = createApp(
    { WEB_ORIGIN: origin },
    {
      store: auth.store,
      platformOwnerIds: fixturePlatformOwners,
      documents: docRepo,
      workflows: createWorkflowRepository(db),
      members: createMemberRepository(db),
      business,
    },
  );
  owner = await signup("owner");
  approver = await signup("approver");
  other = await signup("other");
  const org = data(
      await post(owner, "/organizations", { name: "Local business A" }),
      201,
    ),
    otherOrg = data(
      await post(other, "/organizations", { name: "Local business B" }),
      201,
    );
  root = "/organizations/" + org.organizationId;
  otherRoot = "/organizations/" + otherOrg.organizationId;
  const roles = data(await get(owner, root + "/members")).roles;
  roleId = roles.find((r: { key: string }) => r.key === "approver").id;
  data(
    await post(owner, root + "/members", {
      email: "approver@local.example",
      roleKey: "approver",
      existing: true,
    }),
    201,
  );
  expect((await post(approver, root + "/switch", {})).status).toBe(200);
  data(
    await patch(owner, root + "/profile", {
      legalName: "Local issuer",
      address: "99 Local Road",
      taxId: "0000000000000",
      branch: "HQ",
      phone: "020000000",
      email: "issuer@local.example",
    }),
  );
  partyId = data(
    await post(owner, root + "/parties", {
      kind: "both",
      name: "Local customer",
      profile: {
        legalName: "Local customer",
        address: "1 Customer Road",
        taxId: "1111111111111",
        branch: "HQ",
        phone: "020000001",
        email: "customer@local.example",
      },
      creditDays: 30,
      active: true,
    }),
    201,
  ).id;
  productId = data(
    await post(owner, root + "/catalog", {
      sku: "LOCAL-001",
      name: "Local service",
      kind: "service",
      description: "Service",
      unit: "job",
      unitPrice: "100",
      active: true,
    }),
    201,
  ).id;
}, 120000);
afterAll(async () => {
  await pg?.close();
});
describe("business APIs with local PostgreSQL only", () => {
  it("checks migration timestamps, hashes and application tables locally", async () => {
    const db = drizzle(pg) as unknown as Database;
    await pg.exec(
      "create schema drizzle; create table drizzle.__drizzle_migrations (hash text, created_at bigint)",
    );
    expect(await databaseReady(db)).toBe(false);
    for (const migration of readMigrationFiles({
      migrationsFolder: "packages/db/migrations",
    }))
      await pg.query(
        "insert into drizzle.__drizzle_migrations values ($1,$2)",
        [migration.hash, migration.folderMillis],
      );
    expect(await databaseReady(db)).toBe(true);
    await pg.exec("update drizzle.__drizzle_migrations set hash='mismatch'");
    expect(await databaseReady(db)).toBe(false);
  });
  it("rejects stale authority inside the document write transaction", async () => {
    const db = drizzle(pg) as unknown as Database;
    const org = root.split("/")[2];
    const tenant = await createAuthRepository("", {
      db,
      close: async () => {},
    }).store.getTenant(owner.id, org);
    const attempt = (token: string) =>
      docRepo.create(
        tenant!,
        owner.id,
        sessionHash(token),
        documentInputSchema.parse(base("INV")),
        randomUUID(),
      );
    await expect(attempt("invalid")).rejects.toMatchObject({ status: 401 });
    const toggle = (enabled: boolean) =>
      pg.query(
        "update organization_features set enabled=$1 where organization_id=$2 and resource='INV'",
        [enabled, org],
      );
    await toggle(false);
    try {
      await expect(attempt(owner.cookie.split("=")[1])).rejects.toMatchObject({
        status: 403,
      });
    } finally {
      await toggle(true);
    }
  });
  it("records personal shifts, scopes pay by member and locks confirmed monthly statements", async () => {
    const api = root + "/workforce",
      month = "2024-02",
      query = api + "/month?month=" + month + "&userId=" + approver.id;
    const rules = {
      basis: "hourly",
      rate: 12000,
      monthlyDivisor: 1,
      minutesPerDay: 480,
      overtimePercent: 150,
      offDayPercent: 200,
      scheduledDays: [5],
      additions: 0,
      deductions: 0,
    };
    const body = {
      userId: approver.id,
      month,
      rules,
      revision: 0,
      close: false,
    };
    expect((await get(approver, api + "/people")).status).toBe(403);
    expect(
      (
        await get(
          approver,
          api + "/month?month=" + month + "&userId=" + owner.id,
        )
      ).status,
    ).toBe(403);
    expect((await get(other, query)).status).toBe(403);
    expect((await post(approver, api + "/payroll", body)).status).toBe(403);
    expect(
      data(await get(owner, api + "/people")).some(
        (r: { id: string }) => r.id === approver.id,
      ),
    ).toBe(true);
    const clock = data(await post(approver, api + "/clock-in", {}));
    expect((await post(approver, api + "/clock-in", {})).status).toBe(409);
    expect(
      (await post(owner, api + "/clock-out", { shiftId: clock.id })).status,
    ).toBe(409);
    data(await post(approver, api + "/clock-out", { shiftId: clock.id }));
    expect(
      (await post(approver, api + "/clock-out", { shiftId: clock.id })).status,
    ).toBe(409);
    const org = root.split("/").pop();
    await pg.query(
      "insert into attendance_shifts(organization_id,user_id,started_at) values($1,$2,'2024-02-05T08:00:00+07:00')",
      [org, approver.id],
    );
    expect(
      (await post(owner, api + "/payroll", { ...body, close: true })).body.error
        .code,
    ).toBe("PAYROLL_NOT_CLOSABLE");
    await pg.query(
      "update attendance_shifts set ended_at='2024-02-05T18:00:00+07:00' where organization_id=$1 and user_id=$2 and ended_at is null",
      [org, approver.id],
    );
    expect(data(await post(owner, api + "/payroll", body)).statement.net).toBe(
      132000,
    );
    expect((await post(owner, api + "/payroll", body)).status).toBe(409);
    expect(
      data(
        await post(owner, api + "/payroll", {
          ...body,
          revision: 1,
          close: true,
        }),
      ).closed,
    ).toBe(true);
    expect(data(await get(approver, query)).statement.net).toBe(132000);
    expect(
      (await post(owner, api + "/payroll", { ...body, revision: 2 })).status,
    ).toBe(409);
  });
  it("P5 controls work requests, locks closed months and protects multilingual payslips", async () => {
    const api = root + "/workforce",
      events = api + "/events";
    const leave = {
      kind: "leave",
      note: "family",
      minutes: 0,
      day: "2024-04-01",
    };
    const ot = { ...leave, kind: "ot", minutes: 45 };
    const pending = data(await post(owner, events, ot), 201);
    const review = events + "/" + pending.id;
    expect((await post(owner, review, { status: "approved" })).status).toBe(
      403,
    );
    expect((await post(approver, review, { status: "withdrawn" })).status).toBe(
      403,
    );
    expect(
      data(await post(owner, review, { status: "withdrawn" })).status,
    ).toBe("withdrawn");
    const holiday = { ...leave, kind: "holiday", day: "2024-04-02" };
    expect((await post(approver, events, holiday)).status).toBe(403);
    data(await post(owner, events, holiday), 201);
    const request = data(await post(approver, events, leave), 201);
    expect((await post(approver, events, leave)).status).toBe(409);
    const body = {
      userId: approver.id,
      month: "2024-04",
      rules: {
        basis: "monthly",
        rate: 3000000,
        minutesPerDay: 480,
        monthlyDivisor: 30,
        overtimePercent: 150,
        offDayPercent: 200,
        scheduledDays: [1, 2, 3],
        additions: 0,
        deductions: 0,
      },
      revision: 0,
      close: true,
    };
    expect((await post(owner, api + "/payroll", body)).status).toBe(409);
    const path = events + "/" + request.id;
    expect((await post(approver, path, { status: "approved" })).status).toBe(
      403,
    );
    expect((await post(other, path, { status: "approved" })).status).toBe(403);
    data(await post(owner, path, { status: "approved" }));
    expect((await post(owner, path, { status: "rejected" })).status).toBe(404);
    const st = data(await post(owner, api + "/payroll", body)).statement;
    expect(st.net).toBe(2900000);
    expect(
      (await post(approver, events, { ...leave, day: "2024-04-03" })).status,
    ).toBe(409);
    const history = api + "/history?userId=" + approver.id;
    expect(data(await get(approver, history))).toContainEqual({
      month: "2024-04",
      net: 2900000,
    });
    expect(
      (await get(approver, api + "/history?userId=" + owner.id)).status,
    ).toBe(403);
    for (const locale of ["th", "en", "zh-CN"]) {
      const url = history + "&pdf=2024-04&locale=" + locale;
      expect((await get(other, url)).status).toBe(403);
      const file = await get(approver, url);
      expect(file.status).toBe(200);
      expect(file.body.subarray(0, 5).toString()).toBe("%PDF-");
      expect(file.headers["cache-control"]).toBe("no-store");
    }
  }, 30000);
  it("P5 imports validated batches atomically and scopes warehouses and movements", async () => {
    const path = root + "/catalog/import",
      item = {
        kind: "product",
        unit: "ea",
        unitPrice: "100",
        name: "P5 unique",
        sku: "P5-1",
      };
    expect((await post(approver, path, [item])).status).toBe(403);
    expect((await post(owner, path, [item, item])).status).toBe(409);
    expect(data(await post(owner, path, [item]), 201)).toBe(1);
    const product = data(await get(owner, root + "/catalog?q=P5")).rows[0];
    const warehouse = "North";
    data(
      await post(owner, root + "/warehouses", {
        name: warehouse,
        minimum: "2",
      }),
    );
    expect(data(await get(other, otherRoot + "/warehouses"))).toEqual([]);
    const items = [
      {
        ...base("GRN").items[0],
        productId: product.id,
        quantity: "1",
        unit: "ea",
      },
    ];
    expect(
      (
        await post(
          owner,
          root + "/documents",
          { ...base("GRN"), details: { warehouse: "missing" }, items },
          randomUUID(),
        )
      ).status,
    ).toBe(400);
    const grn = await approve(
      await create("GRN", { details: { warehouse }, items }),
    );
    const report = root + "/reports/inventory?date=2026-11-10";
    expect(data(await get(owner, report))).toContainEqual(
      expect.objectContaining({ warehouse, balance: "1.000", low: "true" }),
    );
    data(
      await post(owner, root + "/documents/" + grn.id + "/void", {
        reason: "wrong delivery",
        replace: false,
        revision: grn.revision,
      }),
    );
    expect(data(await get(owner, report))).toContainEqual(
      expect.objectContaining({ warehouse, balance: "0.000" }),
    );
  });
  it("P5 separates billed revenue from cash collected", async () => {
    const report = (kind: string) =>
      root + "/reports/" + kind + "?date=2025-06-30";
    const invoice = await approve(await create("INV", { date: "2025-06-12" }));
    data(
      await post(
        owner,
        root + "/payments",
        {
          direction: "in",
          date: "2025-06-13",
          amount: "120",
          method: "cash",
          allocations: [{ documentId: invoice.id, amount: "120" }],
        },
        randomUUID(),
      ),
      201,
    );
    expect(data(await get(owner, report("profit")))).toContainEqual(
      expect.objectContaining({ month: "2025-06", net: "1000.00" }),
    );
    expect(data(await get(owner, report("cashflow")))).toContainEqual(
      expect.objectContaining({ month: "2025-06", net: "120.00" }),
    );
    expect((await get(approver, report("profit"))).status).toBe(403);
  });
  it("upgrades legacy data without changing passwords, custom grants or disabled menus", async () => {
    const row = (
      await pg.query(
        "select net_payable::text,issuer,details from documents where id=$1",
        [legacy.document],
      )
    ).rows[0];
    expect(row.net_payable).toBe("107.00");
    expect(row.issuer).toBeNull();
    expect(row.details).toEqual({});
    expect(
      (
        await pg.query("select password_hash from users where id=$1", [
          legacy.user,
        ])
      ).rows[0].password_hash,
    ).toBe("legacy-hash-preserved");
    expect(
      (
        await pg.query(
          "select active from organization_members where organization_id=$1",
          [legacy.org],
        )
      ).rows[0].active,
    ).toBe(true);
    expect(
      (
        await pg.query(
          "select enabled from organization_features where organization_id=$1 and resource='QTN'",
          [legacy.org],
        )
      ).rows[0].enabled,
    ).toBe(false);
    expect(
      (
        await pg.query(
          "select count(*)::int n from role_permissions where role_id=$1",
          [legacy.customRole],
        )
      ).rows[0].n,
    ).toBe(1);
    expect(
      (
        await pg.query(
          "select count(*)::int n from role_permissions where role_id=$1 and resource='payments' and action='create'",
          [legacy.ownerRole],
        )
      ).rows[0].n,
    ).toBe(1);
  });

  it("supports the 18 non-eTax types, source notes, settings and snapshots", async () => {
    const settings = {
      bankAccounts: [
        {
          id: "main",
          bank: "Local Bank",
          accountName: "Local issuer",
          accountNumber: "000-000",
        },
      ],
      logoFileId: null,
      footer: "Local PDF footer",
      accent: "#5639ce",
      numbering: [
        { type: "QTN", prefix: "QUOTE", padding: 4, includeYear: true },
      ],
    };
    data(
      await patch(owner, root + "/document-settings", {
        settings,
        revision: 0,
      }),
    );
    const source = await approve(await create("INV")),
      bill = await approve(await create("BILL"));
    const payIn = data(
      await post(
        owner,
        root + "/payments",
        {
          direction: "in",
          date: "2026-11-10",
          amount: "1070",
          method: "cash",
          reference: "Types receipt",
          allocations: [{ documentId: source.id, amount: "1070" }],
        },
        randomUUID(),
      ),
      201,
    );
    const payOut = data(
      await post(
        owner,
        root + "/payments",
        {
          direction: "out",
          date: "2026-11-10",
          amount: "1070",
          method: "transfer",
          reference: "Types voucher",
          allocations: [{ documentId: bill.id, amount: "1070" }],
        },
        randomUUID(),
      ),
      201,
    );
    for (const type of supportedDocumentCodes) {
      let extra = {};
      if (["CN", "DBN"].includes(type))
        extra = {
          source: {
            documentId: source.id,
            revision: source.revision,
            selection: [{ itemId: source.items[0].id, quantity: "1" }],
          },
        };
      if (["REC", "PV"].includes(type)) {
        const parent = type === "REC" ? source : bill;
        extra = {
          details: { paymentId: type === "REC" ? payIn.id : payOut.id },
          source: {
            documentId: parent.id,
            revision: parent.revision,
            selection: [{ itemId: parent.items[0].id, quantity: "1" }],
          },
        };
      }
      const doc = await create(type, extra);
      expect(doc.type).toBe(type);
      expect(doc.netPayable).toBeDefined();
      if (type === "QTN") {
        expect(doc.number).toMatch(/^QUOTE-2026-\d{4}$/);
        const detail = data(await get(owner, root + "/documents/" + doc.id));
        expect(detail.partySnapshot.address).toBe("1 Customer Road");
        expect(detail.items[0].unit).toBe("job");
        expect(detail.settingsSnapshot.footer).toBe("Local PDF footer");
      }
    }
    expect(documentInputSchema.safeParse({ ...base("e-Tax") }).success).toBe(
      false,
    );
    expect(
      (
        await patch(owner, root + "/document-settings", {
          settings,
          revision: 0,
        })
      ).status,
    ).toBe(409);
  }, 120000);
  it("keeps a no-year numbering series continuous across calendar years", async () => {
    const current = data(await get(owner, root + "/document-settings"));
    const changed = {
      ...current.settings,
      numbering: [
        { type: "QTN", prefix: "GLOBALQ", padding: 4, includeYear: false },
      ],
    };
    data(
      await patch(owner, root + "/document-settings", {
        settings: changed,
        revision: current.revision,
      }),
    );
    const first = await create("QTN", { date: "2026-11-10" }),
      next = await create("QTN", { date: "2027-01-01" });
    expect(first.number).toBe("GLOBALQ-0001");
    expect(next.number).toBe("GLOBALQ-0002");
    const latest = data(await get(owner, root + "/document-settings"));
    data(
      await patch(owner, root + "/document-settings", {
        settings: current.settings,
        revision: latest.revision,
      }),
    );
  }, 120000);
  it("reserves partial conversion quantities and releases cancelled drafts", async () => {
    const source = await approve(await create("QTN"));
    const sourceBody = {
      documentId: source.id,
      revision: source.revision,
      selection: [{ itemId: source.items[0].id, quantity: "4" }],
    };
    const key = randomUUID(),
      created = data(
        await post(
          owner,
          root + "/documents",
          { ...base("SO"), source: sourceBody },
          key,
        ),
        201,
      );
    expect(
      data(
        await post(
          owner,
          root + "/documents",
          { ...base("SO"), source: sourceBody },
          key,
        ),
      ).id,
    ).toBe(created.id);
    const options = data(
      await get(
        owner,
        root + "/documents/" + source.id + "/conversion-options?target=SO",
      ),
    );
    expect(options[0].available).toBe("6.000");
    const excess = await post(
      owner,
      root + "/documents",
      {
        ...base("SO"),
        source: {
          ...sourceBody,
          selection: [{ itemId: source.items[0].id, quantity: "7" }],
        },
      },
      randomUUID(),
    );
    expect(excess.status).toBe(409);
    expect(excess.body.error.code).toBe("CONVERSION_EXCEEDS_QUANTITY");
    data(
      await post(owner, root + "/documents/" + created.id + "/cancel", {
        revision: created.revision,
      }),
    );
    expect(
      data(
        await get(
          owner,
          root + "/documents/" + source.id + "/conversion-options?target=SO",
        ),
      )[0].available,
    ).toBe("10.000");
    expect(
      (
        await post(
          owner,
          root + "/documents",
          {
            ...base("SO"),
            source: {
              ...sourceBody,
              selection: [{ itemId: randomUUID(), quantity: "1" }],
            },
          },
          randomUUID(),
        )
      ).status,
    ).toBe(400);
  }, 120000);
  it("records partial receipts, rejects overpayment, reverses once, and enforces credit-note balances", async () => {
    const invoice = await approve(await create("INV"));
    const body = {
        direction: "in",
        date: "2026-11-10",
        amount: "400",
        method: "transfer",
        reference: "LOCAL PAYMENT",
        remarks: "Local only",
        allocations: [{ documentId: invoice.id, amount: "400" }],
      },
      key = randomUUID();
    const payment = data(await post(owner, root + "/payments", body, key), 201);
    const filteredPayments = data(
      await get(owner, root + "/payments?documentId=" + invoice.id),
    );
    expect(
      filteredPayments.some((row: { id: string }) => row.id === payment.id),
    ).toBe(true);
    expect(
      filteredPayments.every((row: { allocations: { documentId: string }[] }) =>
        row.allocations.some(
          (allocation) => allocation.documentId === invoice.id,
        ),
      ),
    ).toBe(true);
    expect(
      data(await get(owner, root + "/payments?documentId=" + randomUUID())),
    ).toEqual([]);

    const receiptInput = {
      details: { paymentId: payment.id },
      source: {
        documentId: invoice.id,
        revision: invoice.revision,
        selection: [{ itemId: invoice.items[0].id, quantity: "1" }],
      },
    };
    const receipt = await approve(await create("REC", receiptInput));
    expect(receipt.total).toBe("400.00");
    expect(
      (
        await post(
          owner,
          root + "/documents",
          { ...base("REC"), ...receiptInput },
          randomUUID(),
        )
      ).status,
    ).toBe(409);
    expect(data(await post(owner, root + "/payments", body, key), 201).id).toBe(
      payment.id,
    );
    expect(
      data(await get(owner, root + "/documents/" + invoice.id + "/balance"))
        .remaining,
    ).toBe("670.00");
    const over = await post(
      owner,
      root + "/payments",
      {
        ...body,
        amount: "671",
        allocations: [{ documentId: invoice.id, amount: "671" }],
      },
      randomUUID(),
    );
    expect(over.status).toBe(409);
    expect(
      (
        await post(
          owner,
          root + "/payments",
          { ...body, amount: "401" },
          randomUUID(),
        )
      ).status,
    ).toBe(400);
    const cn = await create("CN", {
      source: {
        documentId: invoice.id,
        revision: invoice.revision,
        selection: [{ itemId: invoice.items[0].id, quantity: "8" }],
      },
    });
    data(
      await post(owner, root + "/workflows", {
        documentType: "CN",
        name: "Credit review",
        enabled: true,
        steps: [{ name: "Review", roleId }],
      }),
      201,
    );
    const submitted = data(
      await post(owner, root + "/documents/" + cn.id + "/submit", {
        revision: cn.revision,
      }),
    );
    const rejected = await post(
      approver,
      root + "/documents/" + cn.id + "/decision",
      { revision: submitted.revision, action: "approve", comment: "Too much" },
    );
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe("CREDIT_EXCEEDS_BALANCE");
    expect(
      (
        await post(owner, root + "/payments/" + payment.id + "/reverse", {
          reason: "Correcting payment",
        })
      ).status,
    ).toBe(204);
    expect(
      (
        await post(owner, root + "/payments/" + payment.id + "/reverse", {
          reason: "Again",
        })
      ).status,
    ).toBe(409);
    expect(
      data(await get(owner, root + "/documents/" + receipt.id)).status,
    ).toBe("cancelled");
    data(
      await post(approver, root + "/documents/" + cn.id + "/decision", {
        revision: submitted.revision,
        action: "approve",
        comment: "Verified",
      }),
    );
    expect(
      data(await get(owner, root + "/documents/" + invoice.id + "/balance"))
        .remaining,
    ).toBe("214.00");
    const multi = await approve(
      await create("INV", {
        items: [
          {
            description: "First",
            quantity: "1",
            unitPrice: "100",
            discount: "0",
          },
          {
            description: "Second",
            quantity: "1",
            unitPrice: "200",
            discount: "0",
          },
        ],
      }),
    );
    await approve(
      await create("CN", {
        items: multi.items.map(
          (item: { description: string; unitPrice: string }) => ({
            description: item.description,
            quantity: "1",
            unitPrice: item.unitPrice,
            discount: "0",
          }),
        ),
        source: {
          documentId: multi.id,
          revision: multi.revision,
          selection: multi.items.map((item: { id: string }) => ({
            itemId: item.id,
            quantity: "1",
          })),
        },
      }),
    );
    expect(
      data(await get(owner, root + "/documents/" + multi.id + "/balance"))
        .remaining,
    ).toBe("0.00");
    await docRepo.summary(root.split("/")[2], ["INV"], {
      from: "2026-01-01",
      to: "2026-12-31",
      q: "",
      page: 1,
    });
    const report = data(
      await get(owner, root + "/dashboard?from=2026-01-01&to=2026-12-31"),
    );
    const invoices = data(
      await get(
        owner,
        root +
          "/documents?type=INV&status=approved&from=2026-01-01&to=2026-12-31",
      ),
    ).rows;
    let expected = 0n;
    for (const invoice of invoices) {
      const balance = data(
        await get(owner, root + "/documents/" + invoice.id + "/balance"),
      );
      expected += scaled(balance.remaining, 2);
    }
    expect(report.outstanding).toBe(decimal(expected));
  }, 120000);
  it("records stock at approval, reverses on void, and preserves a replacement draft and audit trail", async () => {
    const product = data(
      await post(owner, root + "/catalog", {
        sku: "STOCK-01",
        name: "Warehouse item",
        kind: "product",
        unit: "ea",
        unitPrice: "5",
        active: true,
      }),
      201,
    );
    const grn = await approve(
      await create("GRN", {
        items: [
          {
            productId: product.id,
            description: "Stock",
            unit: "ea",
            unitPrice: "5",
            quantity: "2",
            discount: "0",
          },
        ],
      }),
    );
    const report = "/reports/stock?date=2026-11-10";
    expect(data(await get(owner, root + report))[0].balance).toBe("2.000");
    const path = root + "/documents/" + grn.id + "/void",
      input = {
        revision: grn.revision,
        replace: true,
        reason: "Supplier correction",
      };
    expect((await post(approver, path, input)).status).toBe(403);
    const replacement = data(await post(owner, path, input));
    expect(
      data(await get(owner, root + "/documents/" + replacement.replacementId)),
    ).toMatchObject({ status: "draft", replacesId: grn.id });
    expect(data(await get(owner, root + report))[0].balance).toBe("0.000");
    expect((await post(owner, path, input)).status).toBe(409);
    expect(
      data(await get(owner, root + "/audit?q=document.void"))[0].action,
    ).toContain(grn.id);
    expect((await get(approver, root + "/audit")).status).toBe(403);
  });
  it("separates parallel decisions, skips thresholds and persists personal notices", async () => {
    const second = await signup("secondapprover");
    data(
      await post(owner, root + "/members", {
        email: "secondapprover@local.example",
        existing: true,
        roleKey: "approver",
      }),
      201,
    );
    data(
      await post(owner, root + "/workflows", {
        documentType: "SO",
        name: "Parallel review",
        steps: [
          { name: "Finance", userId: approver.id },
          { name: "Operations", userId: second.id, parallel: true },
          { name: "Extra", roleId, minimum: "100000" },
        ],
      }),
      201,
    );
    const doc = await create("SO"),
      path = root + "/documents/" + doc.id;
    const pending = data(
      await post(owner, path + "/submit", { revision: doc.revision }),
    );
    expect(
      data(await get(second, root + "/approvals")).rows.some(
        (r: { id: string }) => r.id === doc.id,
      ),
    ).toBe(true);
    const notice = data(await get(second, root + "/notifications"))[0];
    expect(notice.documentId).toBe(doc.id);
    expect(
      (await post(second, root + "/notifications/" + notice.id + "/read", {}))
        .status,
    ).toBe(204);
    expect(
      data(await get(second, root + "/notifications"))[0].readAt,
    ).toBeTruthy();
    const first = data(
      await post(second, path + "/decision", {
        revision: pending.revision,
        action: "approve",
        comment: "",
      }),
    );
    expect(first.status).toBe("pending");
    expect(
      data(await get(second, root + "/approvals")).rows.some(
        (r: { id: string }) => r.id === doc.id,
      ),
    ).toBe(false);
    expect(
      data(
        await post(approver, path + "/decision", {
          revision: first.revision,
          action: "approve",
          comment: "",
        }),
      ).status,
    ).toBe("approved");
  });
  it("recovers only a requested account and revokes its sessions", async () => {
    const person = await signup("recoverme");
    for (const email of ["recoverme@local.example", "unknown@local.example"])
      expect(
        (
          await request(app)
            .post("/api/v1/auth/recovery")
            .set("Origin", origin)
            .send({ email })
        ).status,
      ).toBe(202);
    const path = "/platform/recoveries/" + person.id + "/reset",
      initialPassword = "Temporary test credential!",
      body = { currentPassword: password, initialPassword };
    expect((await post(approver, path, body)).status).toBe(403);
    expect((await post(owner, path, body)).status).toBe(204);
    expect((await get(person, "/auth/session")).status).toBe(401);
    expect(
      (await authStoreUser("recoverme@local.example")).must_change_password,
    ).toBe(true);
    expect((await post(owner, path, body)).status).toBe(409);
  });
  it("reports open invoices and daily active payments", async () => {
    const invoice = await approve(
      await create("INV", { details: { dueDate: "2026-11-30" } }),
    );
    data(
      await post(
        owner,
        root + "/payments",
        {
          direction: "in",
          date: "2026-12-01",
          amount: "25",
          method: "cash",
          reference: "Daily",
          remarks: "",
          allocations: [{ documentId: invoice.id, amount: "25" }],
        },
        randomUUID(),
      ),
      201,
    );
    expect(
      data(await get(owner, root + "/reports/aging?date=2026-12-01")).find(
        (r: { number: string }) => r.number === invoice.number,
      ).remaining,
    ).toBe("1045.00");
    expect(
      data(await get(owner, root + "/reports/daily?date=2026-12-01")),
    ).toContainEqual(
      expect.objectContaining({ direction: "in", amount: "25.00" }),
    );
    expect(
      (
        await post(owner, root + "/documents/" + invoice.id + "/void", {
          revision: invoice.revision,
          reason: "test",
          replace: false,
        })
      ).status,
    ).toBe(409);
  });
  it("enforces tenant/master boundaries, archives instead of losing snapshots, and deletes drafts safely", async () => {
    const foreign = data(
      await post(other, otherRoot + "/parties", {
        kind: "both",
        name: "Other tenant",
        profile: {},
        active: true,
      }),
      201,
    );
    expect(
      (
        await post(
          owner,
          root + "/documents",
          { ...base("QTN"), partyId: foreign.id },
          randomUUID(),
        )
      ).status,
    ).toBe(400);
    expect((await get(other, root + "/catalog")).status).toBe(403);
    const draft = await create("AR");
    expect(
      (await remove(owner, root + "/documents/" + draft.id, { revision: 999 }))
        .status,
    ).toBe(409);
    expect(
      (
        await remove(owner, root + "/documents/" + draft.id, {
          revision: draft.revision,
        })
      ).status,
    ).toBe(204);
    expect((await get(owner, root + "/documents/" + draft.id)).status).toBe(
      404,
    );
    const party = data(await get(owner, root + "/parties")).rows.find(
      (r: { id: string }) => r.id === partyId,
    );
    const doc = await create("QTN");
    expect(
      (
        await remove(owner, root + "/parties/" + partyId, {
          revision: party.revision,
        })
      ).status,
    ).toBe(204);
    expect(
      data(await get(owner, root + "/documents/" + doc.id)).partySnapshot
        .address,
    ).toBe("1 Customer Road");
    data(
      await patch(owner, root + "/parties/" + partyId, {
        kind: party.kind,
        name: party.name,
        profile: party.profile,
        creditDays: party.creditDays,
        active: true,
        revision: party.revision + 1,
      }),
    );
  }, 120000);
  it("checks custom roles, feature gates, and immediately revokes a suspended membership without changing other organizations", async () => {
    const custom = data(
      await post(owner, root + "/roles", {
        name: "Local quotation reader",
        grants: [{ resource: "QTN", action: "view" }],
      }),
      201,
    );
    expect(
      (
        await post(owner, root + "/roles", {
          name: "Forged administrator",
          grants: [{ resource: "settings", action: "configure" }],
        })
      ).status,
    ).toBe(403);
    data(
      await post(owner, root + "/members", {
        email: "other@local.example",
        roleId: custom.id,
        existing: true,
      }),
      201,
    );
    expect(
      (await post(other, root + "/documents", base("QTN"), randomUUID()))
        .status,
    ).toBe(403);
    expect((await get(other, root + "/documents?type=QTN")).status).toBe(200);
    expect((await remove(owner, root + "/roles/" + custom.id)).status).toBe(
      409,
    );
    expect(
      (await patch(owner, root + "/members/" + owner.id, { active: false }))
        .status,
    ).toBe(403);
    expect(
      (await patch(owner, root + "/members/" + other.id, { active: false }))
        .status,
    ).toBe(204);
    expect((await get(other, root + "/documents")).status).toBe(403);
    expect((await get(other, otherRoot + "/documents")).status).toBe(200);
    expect(
      (await patch(owner, root + "/members/" + other.id, { active: true }))
        .status,
    ).toBe(204);
    data(
      await patch(owner, root + "/features", {
        features: [{ resource: "QTN", enabled: false }],
      }),
    );
    expect(
      (await post(owner, root + "/documents", base("QTN"), randomUUID()))
        .status,
    ).toBe(403);
    data(
      await patch(owner, root + "/features", {
        features: [{ resource: "QTN", enabled: true }],
      }),
    );
  }, 120000);
  it("rolls back both private file records when the final audit write fails", async () => {
    const doc = await create("QTN");
    const inventory = async () =>
      (
        await pg.query(
          "select (select count(*) from private_files) as files,(select count(*) from private_file_contents) as contents",
        )
      ).rows;
    const before = await inventory();
    await pg.exec(
      "alter table audit_logs add constraint qa_upload_failure check (action not like 'file.upload:%') not valid",
    );
    try {
      const result = await post(owner, root + "/files", {
        name: "rollback.txt",
        mime: "text/plain",
        kind: "attachment",
        documentId: doc.id,
        data: Buffer.from("rollback").toString("base64"),
      });
      expect(result.status).toBe(500);
      expect(await inventory()).toEqual(before);
    } finally {
      await pg.exec("alter table audit_logs drop constraint qa_upload_failure");
    }
  });
  it("stores private attachments, checks content and access, and embeds a validated organization logo", async () => {
    const doc = await create("QTN"),
      file = data(
        await post(owner, root + "/files", {
          name: "local.txt",
          mime: "text/plain",
          kind: "attachment",
          documentId: doc.id,
          data: Buffer.from("Local private attachment").toString("base64"),
        }),
        201,
      );
    expect(
      data(await get(owner, root + "/documents/" + doc.id + "/files"))[0].id,
    ).toBe(file.id);
    expect(
      (await get(owner, root + "/files/" + file.id)).headers[
        "content-disposition"
      ],
    ).toContain("attachment;");
    expect((await get(other, root + "/files/" + file.id)).status).toBe(403);
    expect((await get(other, otherRoot + "/files/" + file.id)).status).toBe(
      404,
    );
    expect(
      (
        await post(owner, root + "/files", {
          name: "bad.png",
          mime: "image/png",
          kind: "logo",
          data: Buffer.from("not an image").toString("base64"),
        })
      ).status,
    ).toBe(400);
    const logo = data(
      await post(owner, root + "/files", {
        name: "logo.png",
        mime: "image/png",
        kind: "logo",
        data: (
          await readFile("apps/web/public/brand/pom-flow-transparent.png")
        ).toString("base64"),
      }),
      201,
    );
    const settings = data(await get(owner, root + "/document-settings"));
    data(
      await patch(owner, root + "/document-settings", {
        settings: { ...settings.settings, logoFileId: logo.id },
        revision: settings.revision,
      }),
    );
    const withLogo = await create("QTN"),
      pdf = await get(
        owner,
        root + "/documents/" + withLogo.id + "/pdf?locale=th",
      );
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect((await remove(owner, root + "/files/" + file.id)).status).toBe(204);
    expect((await get(owner, root + "/files/" + file.id)).status).toBe(404);
  }, 120000);
  it("isolates member signature assets and captures immutable submission and approval snapshots", async () => {
    const image = (
      await readFile("apps/web/public/brand/pom-flow-transparent.png")
    ).toString("base64");
    const asset = data(
      await post(owner, root + "/files", {
        kind: "signature",
        name: "qa-signature.png",
        mime: "image/png",
        data: image,
      }),
      201,
    );
    expect(
      (
        await patch(owner, root + "/members/" + owner.id + "/signature", {
          fileId: asset.id,
          name: "QA Owner A",
        })
      ).status,
    ).toBe(204);
    expect(
      (
        await patch(owner, root + "/members/" + approver.id + "/signature", {
          fileId: asset.id,
          name: "QA Approver A",
        })
      ).status,
    ).toBe(204);
    expect(
      data(await get(owner, root + "/members/" + owner.id + "/signature")).name,
    ).toBe("QA Owner A");
    expect(
      (
        await patch(approver, root + "/members/" + approver.id + "/signature", {
          fileId: asset.id,
          name: "Unauthorized",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await patch(other, otherRoot + "/members/" + other.id + "/signature", {
          fileId: asset.id,
          name: "Wrong tenant",
        })
      ).status,
    ).toBe(400);
    expect((await get(other, root + "/files/" + asset.id)).status).toBe(403);
    expect((await remove(owner, root + "/files/" + asset.id)).status).toBe(409);
    const doc = await create("QTN");
    await approve(doc);
    const original = data(await get(owner, root + "/documents/" + doc.id));
    expect(
      original.signatures.map((row: { name: string }) => row.name).sort(),
    ).toEqual(["QA Approver A", "QA Owner A"]);
    expect(
      (
        await patch(owner, root + "/members/" + owner.id + "/signature", {
          fileId: asset.id,
          name: "QA Owner B",
        })
      ).status,
    ).toBe(204);
    const unchanged = data(await get(owner, root + "/documents/" + doc.id));
    expect(
      unchanged.signatures.find(
        (row: { kind: string }) => row.kind === "creator",
      ).name,
    ).toBe("QA Owner A");
    const pdf = await get(
      owner,
      root + "/documents/" + doc.id + "/pdf?locale=th",
    );
    expect(pdf.status).toBe(200);
    expect(pdf.body.subarray(0, 4).toString()).toBe("%PDF");
    // Exercise the HTTP export path, including private signature image loading.
    expect(
      (pdf.body.toString("latin1").match(/\/Subtype \/Image/g) ?? []).length,
    ).toBeGreaterThanOrEqual(3);
  }, 120000);
  it("filters document party choices before pagination and accepts supplier bills", async () => {
    const customer = data(
      await post(owner, root + "/parties", {
        name: "Filter customer",
        kind: "customer",
        profile: {},
        creditDays: 0,
        active: true,
      }),
      201,
    );
    const supplier = data(
      await post(owner, root + "/parties", {
        name: "Filter supplier",
        kind: "supplier",
        profile: {},
        creditDays: 0,
        active: true,
      }),
      201,
    );
    const list = data(await get(owner, root + "/parties?partyKind=supplier"));
    expect(
      list.rows.some((row: { id: string }) => row.id === customer.id),
    ).toBe(false);
    expect(
      list.rows.some((row: { id: string }) => row.id === supplier.id),
    ).toBe(true);
    expect(list.rows.some((row: { id: string }) => row.id === partyId)).toBe(
      true,
    );
    const invalid = await post(
      owner,
      root + "/documents",
      { ...base("BILL"), partyId: customer.id },
      randomUUID(),
    );
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("PARTY_KIND_MISMATCH");
    const valid = data(
      await post(
        owner,
        root + "/documents",
        {
          ...base("BILL"),
          partyId: supplier.id,
          details: { recipientName: "QA Recipient Person" },
        },
        randomUUID(),
      ),
      201,
    );
    expect(valid.partyId).toBe(supplier.id);
    expect(valid.details.recipientName).toBe("QA Recipient Person");
  });
  it("stores organization-scoped member names and prevents cross-tenant name edits", async () => {
    const member = data(
      await post(owner, root + "/members", {
        email: "named-member@local.example",
        password,
        roleKey: "sales",
        existing: false,
        firstName: "สมชาย",
        lastName: "ทดสอบ",
      }),
      201,
    );
    let list = data(await get(owner, root + "/members"));
    expect(
      list.members.find(
        (row: { userId: string }) => row.userId === member.userId,
      ),
    ).toMatchObject({ firstName: "สมชาย", lastName: "ทดสอบ" });
    expect(
      (
        await patch(other, root + "/members/" + member.userId + "/profile", {
          firstName: "Wrong",
          lastName: "Tenant",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await patch(owner, root + "/members/" + member.userId + "/profile", {
          firstName: "สมชาย",
          lastName: "แก้ไข",
        })
      ).status,
    ).toBe(204);
    list = data(await get(owner, root + "/members"));
    expect(
      list.members.find(
        (row: { userId: string }) => row.userId === member.userId,
      ).lastName,
    ).toBe("แก้ไข");
  });
  it("restores a private encrypted snapshot to a second empty database, including the exact file bytes", async () => {
    const restored = new PGlite(),
      db = drizzle(pg) as unknown as Database,
      target = drizzle(restored) as unknown as Database,
      secret = "integration backup passphrase";
    try {
      for (const file of (await readdir("packages/db/migrations"))
        .filter((f) => /^\d.*\.sql$/.test(f))
        .sort())
        await restored.exec(
          await readFile("packages/db/migrations/" + file, "utf8"),
        );
      await expect(
        makeBackup(db, ".qa/business-test-files", secret, 1024),
      ).rejects.toThrow("size limit");
      const archive = await makeBackup(db, ".qa/business-test-files", secret);
      await expect(
        restoreBackup(target, archive, secret + "wrong"),
      ).rejects.toThrow();
      await expect(
        restoreBackup(target, archive, secret, archive.length),
      ).rejects.toMatchObject({ code: "ERR_BUFFER_TOO_LARGE" });
      const damaged = Buffer.from(archive);
      damaged[damaged.length - 1] ^= 1;
      await expect(restoreBackup(target, damaged, secret)).rejects.toThrow();
      await restoreBackup(target, archive, secret);
      const { rows } = await pg.query<{ table_name: string }>(
        "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name <> 'sessions'",
      );
      expect(rows).toHaveLength(33);
      for (const { table_name: table } of rows) {
        const query =
          "select count(*)::int as count,md5(string_agg(to_jsonb(t)::text,'' order by to_jsonb(t)::text)) as checksum from " +
          table +
          " t";
        expect((await restored.query(query)).rows).toEqual(
          (await pg.query(query)).rows,
        );
      }
      expect(
        (await restored.query("select count(*)::int as n from sessions")).rows,
      ).toEqual([{ n: 0 }]);
      await expect(restoreBackup(target, archive, secret)).rejects.toThrow(
        "empty",
      );
    } finally {
      await restored.close();
    }
  }, 60000);
  it("limits file uploads per process", async () => {
    const isolated = createApp({ WEB_ORIGIN: origin }, { business });
    const upload = () =>
      request(isolated)
        .post("/api/v1" + root + "/files")
        .set("Origin", origin)
        .send({});
    for (let i = 0; i < 60; i++) await upload().expect(400);
    await upload().expect("Retry-After", /^\d+$/).expect(429);
  });
  it("refuses the third concurrent PDF and releases both slots", async () => {
    const doc = await create("QTN");
    const pdf = () =>
      get(owner, root + "/documents/" + doc.id + "/pdf?locale=en").then(
        (r) => r.status,
      );
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = vi
      .spyOn(business, "signerNames")
      .mockImplementation(async () => {
        await gate;
        return {};
      });
    const pair = Promise.all([pdf(), pdf()]);
    try {
      await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(2), {
        timeout: 5000,
      });
      await get(owner, root + "/documents/" + doc.id + "/pdf")
        .expect("Retry-After", "1")
        .expect(429);
    } finally {
      release();
      spy.mockRestore();
    }
    expect(await pair).toEqual([200, 200]);
    expect(await pdf()).toBe(200);
  }, 20000);
  it("provisions organizations for a separate owner without granting platform-wide tenant access or changing existing passwords", async () => {
    const ordinary = await signup("tenant-owner");
    const account = await authStoreUser("tenant-owner@local.example");
    const created = data(
      await post(owner, "/organizations", {
        name: "Provisioned customer",
        ownerEmail: "tenant-owner@local.example",
        firstName: "Customer",
        lastName: "Owner",
      }),
      201,
    );
    const customerRoot = "/organizations/" + created.organizationId;
    expect((await post(ordinary, customerRoot + "/switch", {})).status).toBe(
      200,
    );
    expect(
      (
        await post(ordinary, "/organizations", {
          name: "Owner must not self-provision",
        })
      ).status,
    ).toBe(403);
    const namedOwner = data(
      await get(ordinary, customerRoot + "/members"),
    ).members.find((row: { userId: string }) => row.userId === ordinary.id);
    expect(namedOwner).toMatchObject({
      firstName: "Customer",
      lastName: "Owner",
    });
    const profile = data(await get(ordinary, customerRoot + "/profile"));
    expect(profile).toBeTruthy();
    expect((await get(owner, customerRoot + "/members")).status).toBe(403);
    expect(
      (
        await post(owner, "/organizations", {
          name: "Do not reset account",
          ownerEmail: "tenant-owner@local.example",
          initialPassword: password,
        })
      ).status,
    ).toBe(409);
    expect(
      (await authStoreUser("tenant-owner@local.example")).password_hash,
    ).toBe(account.password_hash);
    const fresh = data(
      await post(owner, "/organizations", {
        name: "New customer owner",
        ownerEmail: "new-owner@local.example",
        initialPassword: password,
      }),
      201,
    );
    expect(fresh.organizationId).toBeTruthy();
    expect(
      (await authStoreUser("new-owner@local.example")).must_change_password,
    ).toBe(true);
    const list = data(await get(owner, "/platform/organizations"));
    expect(
      list.some(
        (row: { organizationId: string }) =>
          row.organizationId === created.organizationId,
      ),
    ).toBe(true);
    expect((await get(ordinary, "/platform/organizations")).status).toBe(403);
  });
  it("approves every document type and exports three localized A4 PDFs", async () => {
    const output = ".qa/p3-pdf";
    const capture = process.env.POM_QA_PDF === "1";
    if (capture) await mkdir(output, { recursive: true });
    expect(supportedDocumentCodes).toHaveLength(18);
    for (const type of supportedDocumentCodes) {
      let extra = {};
      if (["CN", "DBN", "REC", "PV"].includes(type)) {
        const parent = await approve(
          await create(type === "PV" ? "BILL" : "INV"),
        );
        extra = await conversionInput(parent, type);
      }
      const doc = await approve(await create(type, extra));
      expect(doc.status, type).toBe("approved");
      const path = root + "/documents/" + doc.id + "/pdf";
      const variants = new Set<string>();
      for (const locale of ["th", "en", "zh-CN"]) {
        const result = await get(
          owner,
          path + "?locale=" + locale + "&download=1",
        );
        expect(result.status, type + locale).toBe(200);
        expect(result.headers["content-disposition"]).toContain("attachment");
        expect(result.headers["cache-control"]).toBe("no-store");
        const bytes: Buffer = result.body;
        const pdf = bytes.toString("latin1");
        expect(pdf.startsWith("%PDF-")).toBe(true);
        expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
        expect(pdf).toMatch(/\/MediaBox\s*\[0 0 595\.\d+ 841\.\d+\]/);
        variants.add(createHash("sha256").update(bytes).digest("hex"));
        if (capture)
          await writeFile(output + "/" + type + "-" + locale + ".pdf", bytes);
      }
      expect(variants.size).toBe(3);
      expect(
        (await get(owner, root + "/documents/" + doc.id)).body.data
          .outputLocale,
      ).toBe(doc.outputLocale);
      expect(
        (await get(other, otherRoot + "/documents/" + doc.id + "/pdf")).status,
      ).toBe(404);
    }
  }, 180000);
  it("checks all configured conversion edges, reservations and settlement amounts", async () => {
    let edges = 0;
    for (const [from, targets] of Object.entries(conversionTargets)) {
      for (const target of targets) {
        const parent = await approve(await create(from));
        const input = await conversionInput(parent, target);
        const linked = await approve(await create(target, input));
        expect(linked.status, from + " -> " + target).toBe("approved");
        expect(linked.sourceDocumentId).toBe(parent.id);
        const path = root + "/documents/" + parent.id;
        if (target === "REC" || target === "PV") {
          expect(linked.total).toBe("100.00");
          expect(data(await get(owner, path + "/balance")).remaining).toBe(
            "970.00",
          );
          await post(
            owner,
            root + "/payments/" + input.details.paymentId + "/reverse",
            { reason: "QA reversal" },
          ).expect(204);
          expect(data(await get(owner, path + "/balance")).remaining).toBe(
            "1070.00",
          );
          expect(
            data(await get(owner, root + "/documents/" + linked.id)).status,
          ).toBe("cancelled");
        } else {
          const note = target === "CN" || target === "DBN";
          const choices = data(
            await get(owner, path + "/conversion-options?target=" + target),
          );
          expect(choices[0].available).toBe(note ? "10.000" : "9.000");
          if (note)
            expect(data(await get(owner, path + "/balance")).remaining).toBe(
              target === "CN" ? "963.00" : "1177.00",
            );
        }
        edges++;
      }
    }
    expect(edges).toBe(21);
  }, 120000);
  it("checks built-in roles against sales, purchasing, payroll and foreign data", async () => {
    const sale = await create("QTN"),
      purchase = await create("PO");
    const member = await signup("role-check");
    data(
      await post(owner, root + "/members", {
        existing: true,
        email: "role-check@local.example",
        roleKey: "admin",
      }),
      201,
    );
    for (const roleKey of [
      "owner",
      "admin",
      "sales",
      "purchasing",
      "approver",
      "viewer",
    ]) {
      const user = roleKey === "owner" ? owner : member;
      if (user === member && roleKey !== "admin")
        await patch(owner, root + "/members/" + member.id + "/role", {
          roleKey,
        }).expect(200);
      const manager = ["owner", "admin"].includes(roleKey);
      for (const doc of [sale, purchase]) {
        const path = root + "/documents/" + doc.id;
        const allowed =
          doc === sale ? roleKey !== "purchasing" : roleKey !== "sales";
        expect((await get(user, path)).status, roleKey + doc.type).toBe(
          allowed ? 200 : 403,
        );
        if (!allowed || roleKey === "viewer")
          expect((await get(user, path + "/pdf")).status).toBe(403);
        const canCreate =
          manager ||
          (doc === sale ? roleKey === "sales" : roleKey === "purchasing");
        expect(
          (await post(user, root + "/documents", base(doc.type), randomUUID()))
            .status,
          roleKey + doc.type,
        ).toBe(canCreate ? 201 : 403);
      }
      for (const path of ["/members", "/workforce/people"]) {
        expect((await get(user, root + path)).status, roleKey + path).toBe(
          manager ? 200 : 403,
        );
        expect((await get(user, otherRoot + path)).status).toBe(403);
      }
      expect(
        (await get(user, otherRoot + "/documents/" + sale.id)).status,
      ).toBe(403);
    }
  }, 60000);
  it("serializes concurrent duplicate creates, revision edits and competing settlements", async () => {
    const admin = await signup("competing");
    data(
      await post(owner, root + "/members", {
        existing: true,
        email: "competing@local.example",
        roleKey: "admin",
      }),
      201,
    );
    const key = randomUUID();
    const replies = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(owner, root + "/documents", base("INV"), key),
      ),
    );
    expect(replies.map((r) => r.status).sort()).toEqual([
      200, 200, 200, 200, 201,
    ]);
    expect(new Set(replies.map((r) => r.body.data.id)).size).toBe(1);
    const draft = replies[0].body.data,
      path = root + "/documents/" + draft.id;
    const edits = await Promise.all(
      ["First", "Second"].map((remarks, index) =>
        patch(index ? admin : owner, path, {
          ...base("INV"),
          revision: draft.revision,
          remarks,
        }),
      ),
    );
    expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
    const invoice = await approve(data(await get(owner, path)));
    const requests = await Promise.all(
      [owner, admin].map((user) =>
        post(
          user,
          root + "/payments",
          {
            direction: "in",
            date: "2026-11-10",
            method: "cash",
            amount: "700",
            allocations: [{ documentId: invoice.id, amount: "700" }],
          },
          randomUUID(),
        ),
      ),
    );
    expect(requests.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(requests.find((r) => r.status === 409)?.body.error.code).toBe(
      "PAYMENT_EXCEEDS_BALANCE",
    );
    expect(data(await get(owner, path + "/balance"))).toMatchObject({
      paid: "700.00",
      remaining: "370.00",
    });
  }, 30000);
  it("P4 document load checks pagination and tenant isolation under concurrent reads", async () => {
    // Use the same search prefix in both tenants so a missing organization
    // predicate breaks both the count and the page checks.
    const prefix = "P4LOAD-";
    const seed = (path: string, user: User, count: number) =>
      pg.query(
        `insert into documents
         (organization_id,type,number,date,party,tax_rate,subtotal,tax,total,
          net_payable,created_by,idempotency_key,request_hash)
         select $1::uuid,'INV',$2::text || lpad(i::text,5,'0'),
                '2026-11-10','P4 performance fixture',0,i,0,i,i,
                $3::uuid,gen_random_uuid(),'p4-load'
         from generate_series(1,$4::int) as i`,
        [path.split("/").pop(), prefix, user.id, count],
      );
    await seed(root, owner, 10000);
    await seed(otherRoot, other, 10);
    const list =
      "/documents?type=INV&from=2026-11-01&to=2026-11-30&sort=number&q=" +
      prefix;
    const sample = async (index: number) => {
      const foreign = index % 4 === 3;
      const path = foreign ? otherRoot : root;
      const user = foreign ? other : index % 4 === 1 ? approver : owner;
      const page = [1, 200, 400, 1][index % 4];
      const total = foreign ? 10 : 10000;
      const start = performance.now();
      const response = await get(user, path + list + "&page=" + page);
      const latency = performance.now() - start;
      expect(response.status).toBe(200);
      const result = response.body.data;
      expect(result.total).toBe(total);
      expect(result.rows).toHaveLength(Math.min(25, total));
      const first = total - (page - 1) * 25;
      for (const [offset, row] of result.rows.entries()) {
        expect(row.organizationId).toBe(path.split("/").pop());
        expect(row.number).toBe(
          prefix + String(first - offset).padStart(5, "0"),
        );
      }
      return latency;
    };
    for (let i = 0; i < 4; i++) await sample(i);
    for (const concurrency of [1, 4, 8]) {
      const times: number[] = [];
      const start = performance.now();
      for (let i = 0; i < 40; i += concurrency) {
        times.push(
          ...(await Promise.all(
            Array.from({ length: concurrency }, (_, j) => sample(i + j)),
          )),
        );
      }
      const elapsed = performance.now() - start;
      times.sort((a, b) => a - b);
      const percentile = (p: number) =>
        Math.round(times[Math.ceil(times.length * p) - 1]);
      console.log("P4 PGlite", {
        concurrency,
        requests: times.length,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: percentile(1),
        requestsPerSecond: Math.round((times.length * 1000) / elapsed),
      });
    }
  }, 120000);
});
