"use client";
import { useRouter } from "next/navigation";
import { LoadingState } from "@/components/ui/loading-state";
import { Pagination } from "@/components/ui/pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@/components/ui/empty";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { uxMessages } from "@/i18n/ux-messages";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ChartContainer } from "@/components/ui/chart";
import { AppSidebar } from "@/components/ui/app-sidebar";
import { MasterDataPanel } from "@/features/business/master-data-panel";
import { WorkforcePanel } from "@/features/business/workforce-panel";
import { workforceMessages } from "@/i18n/workforce-messages";
import { PaymentsPanel } from "@/features/business/payments-panel";
import {
  DocumentExtras,
  SourceDocumentPicker,
} from "@/features/business/document-extras";
import { businessError } from "@/features/business/helpers";
import { businessMessages } from "@/i18n/business-messages";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  LogOut,
  Home,
  Folder,
  Search,
  FileText,
  ShoppingBasket,
  Coins,
  Layers,
  Users,
  Settings,
  ChevronDown,
  ChevronRight,
  Globe,
  Plus,
  CalendarDays,
  ArrowRight,
  Clock,
  CreditCard,
  Check,
  Building2,
  Menu,
  X,
} from "@/components/ui/material-icons";
import {
  can,
  canManageMembers,
  visibleTypes,
  documentTypes,
  categories,
  type Locale,
  type DocumentCode,
  type DashboardDocument,
} from "@pom/shared";
import { supportedDocumentCodes, type DocumentInput } from "@pom/document-core";
import { messages, documentLabels, type MessageKey } from "@/i18n/messages";
import { documentMessages } from "@/i18n/document-messages";
import { authMessages } from "@/i18n/auth-messages";
import { Button } from "@/components/ui/button";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { Brand } from "@/components/brand";
import { usePreference } from "@/hooks/use-preference";
import { apiRequest, getSession } from "@/lib/api";
import { NoticeInbox } from "@/features/documents/notice-inbox";
import { SettingsPanel } from "@/features/settings/settings-panel";
import { DocumentActions } from "@/features/documents/document-actions";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import type { DocumentDetail } from "@/features/documents/contracts";
import { DocumentForm } from "@/features/documents/document-form";
import { RecentDocumentsTable } from "@/features/documents/document-table";
import {
  dateRange,
  summarySchema,
  documentListSchema,
  detailSchema,
} from "@/features/documents/contracts";
const supported = (type: string): type is DocumentInput["type"] =>
  supportedDocumentCodes.some((code) => code === type);
const money = (value: string, locale: Locale) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "THB",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
  }).format(Number(value));
const compactTick = (value: number) =>
  new Intl.NumberFormat("en", {
    notation: Math.abs(value) >= 1000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) >= 1000 ? 1 : 2,
  }).format(value);
export function DashboardApp({
  initialPage = "dashboard",
}: { initialPage?: "dashboard" | "settings" } = {}) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <AppShell initialPage={initialPage} />
    </QueryClientProvider>
  );
}
function AppShell({ initialPage }: { initialPage: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const [storedLocale, saveLocale] = usePreference("pom.locale", "th");
  const locale: Locale =
    storedLocale === "en" || storedLocale === "zh-CN" ? storedLocale : "th";
  const t = (key: MessageKey) => messages[locale][key];
  const d = documentMessages[locale];
  const b = businessMessages[locale];
  const ux = uxMessages[locale];
  const [switchingOrganization, setSwitchingOrganization] = useState(false);
  const [organizationError, setOrganizationError] = useState("");
  const [page, setPage] = useState<string>(initialPage);
  const [drawer, setDrawer] = useState(false);
  const [groups, setGroups] = useState<string[]>([]);
  const [period, setPeriod] = useState("thisMonth");
  const [search, setSearch] = useState("");
  const [pageIndex, setPageIndex] = useState(1);
  const [create, setCreate] = useState(false);
  const [seed, setSeed] = useState<DocumentInput | undefined>();
  const [editing, setEditing] = useState<DocumentDetail | undefined>();
  const [formType, setFormType] = useState<DocumentInput["type"] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [typeSearch, setTypeSearch] = useState("");
  const [chartMode, setChartMode] = useState("volume");
  const session = useQuery({
    queryKey: ["session"],
    queryFn: getSession,
    retry: false,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (
      !session.isPending &&
      !session.error &&
      (!session.data ||
        session.data.user.mustChangePassword ||
        !session.data.activeOrganization)
    )
      router.replace("/account/");
  }, [router, session.isPending, session.error, session.data]);
  const organization = session.data?.user.mustChangePassword
    ? null
    : session.data?.activeOrganization;
  const organizationId = organization?.organizationId;
  const access = organization ?? { enabled: [], grants: [] };
  const permitted = visibleTypes(access);
  const creatable = visibleTypes(access, "create").filter((type) =>
    supported(type.code),
  );
  const range = dateRange(period);
  const filter = new URLSearchParams({
    ...range,
    q: search,
    page: String(pageIndex),
    ...(supported(page) ? { type: page } : {}),
  }).toString();
  const list = useQuery({
    queryKey: ["documents", organizationId, filter],
    queryFn: async () =>
      documentListSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents?${filter}`,
        ),
      ),
    enabled:
      !!organizationId &&
      !["settings", "approvals", "master", "payments", "workforce"].includes(
        page,
      ),
    retry: false,
  });
  const summary = useQuery({
    queryKey: ["dashboard", organizationId, range.from, range.to],
    queryFn: async () =>
      summarySchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/dashboard?${new URLSearchParams(range)}`,
        ),
      ),
    enabled:
      !!organizationId && page === "dashboard" && can(access, "dashboard"),
    retry: false,
  });
  const inbox = useQuery({
    queryKey: ["approvals", organizationId, pageIndex],
    queryFn: async () =>
      documentListSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/approvals?page=${pageIndex}`,
        ),
      ),
    enabled: !!organizationId && can(access, "approvals"),
    retry: false,
    refetchInterval: 30000,
  });
  const detail = useQuery({
    queryKey: ["document", organizationId, selectedId],
    queryFn: async () =>
      detailSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents/${selectedId}`,
        ),
      ),
    enabled: !!organizationId && !!selectedId,
    retry: false,
  });
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>(
            ".global-search input,.document-center .search-input input",
          )
          ?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  const navigate = (next: string) => {
    setPage(next);
    setPageIndex(1);
    setSearch("");
    setDrawer(false);
  };
  const updateSearch = (value: string) => {
    setSearch(value);
    setPageIndex(1);
    if (page === "dashboard") setPage("documents");
  };
  const title =
    page === "dashboard"
      ? t("title")
      : page === "workforce"
        ? workforceMessages[locale].title
        : documentTypes.some((type) => type.code === page)
          ? documentLabels[locale][page as DocumentCode]
          : t(page as MessageKey);
  const source = page === "approvals" ? inbox : list;
  const docs: DashboardDocument[] = (source.data?.rows ?? []).map((doc) => ({
    number: doc.number,
    type: doc.type as DocumentCode,
    party: doc.party,
    amount: doc.total,
    status: doc.status,
    updatedAt: doc.updatedAt,
  }));
  const view = (doc: DashboardDocument) => {
    const saved = source.data?.rows.find((row) => row.number === doc.number);
    if (saved) setSelectedId(saved.id);
  };
  async function switchOrganization(id: string) {
    if (!session.data || id === organizationId || switchingOrganization) return;
    setSwitchingOrganization(true);
    setOrganizationError("");
    try {
      await apiRequest(`/organizations/${id}/switch`, {
        body: {},
        csrf: session.data.csrfToken,
      });
      setSelectedId(null);
      setCreate(false);
      setEditing(undefined);
      setSeed(undefined);
      await client.invalidateQueries({ queryKey: ["session"] });
      navigate("dashboard");
    } catch (error) {
      setOrganizationError(businessError(error, locale));
    } finally {
      setSwitchingOrganization(false);
    }
  }
  const rowMenuContext =
    organizationId && session.data
      ? {
          organizationId,
          csrf: session.data.csrfToken,
          ids: Object.fromEntries(
            (source.data?.rows ?? []).map((row) => [row.number, row.id]),
          ),
          onEdit: (doc: DocumentDetail) => {
            setEditing(doc);
            setFormType(doc.type as DocumentInput["type"]);
            setCreate(true);
            setSelectedId(doc.id);
          },
          onChanged: saved,
        }
      : undefined;
  const modalTitle = formType
    ? documentLabels[locale][formType]
    : create
      ? t("selectType")
      : d.view;
  async function saved() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["documents", organizationId] }),
      client.invalidateQueries({ queryKey: ["dashboard", organizationId] }),
      client.invalidateQueries({ queryKey: ["document", organizationId] }),
      client.invalidateQueries({ queryKey: ["approvals", organizationId] }),
    ]);
  }
  const chartData = Array.from({ length: 12 }, (_, index) => {
    const month =
      range.from.slice(0, 4) + "-" + String(index + 1).padStart(2, "0");
    const record = summary.data?.months.find((row) => row.month === month);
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
    summary.data?.distribution.map((row) => ({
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
          (summary.data?.total || 1)) *
        100;
      const stop = start + (row.count / (summary.data?.total || 1)) * 100;
      return `${distributionColors[index % distributionColors.length]} ${start}% ${stop}%`;
    })
    .join(",");
  async function logout() {
    try {
      await apiRequest("/auth/logout", {
        body: {},
        csrf: session.data?.csrfToken,
      });
      client.clear();
      router.replace("/account/");
    } catch (error) {
      setOrganizationError(businessError(error, locale));
    }
  }
  const nav = (id: string, label: string, Icon: typeof Home) => (
    <Button
      variant="ghost"
      key={id}
      className={`nav-item justify-start text-left ${page === id ? "is-active" : ""}`}
      aria-current={page === id ? "page" : undefined}
      onClick={() => navigate(id)}
    >
      <Icon size={21} />
      <span>{label}</span>
      {id === "approvals" && inbox.data && (
        <span
          className="nav-badge"
          aria-label={`${t("approvals")}: ${inbox.data.total}`}
        >
          {inbox.data.total}
        </span>
      )}
    </Button>
  );
  return (
    <>
      <a className="skip-link" href="#main-content">
        {t("skip")}
      </a>
      <div className="app-shell" data-ready={!session.isPending}>
        <AppSidebar
          open={drawer}
          onOpenChange={setDrawer}
          title={t("navigation")}
        >
          <div className="brand">
            <Brand />
            <Button
              className="drawer-close hidden max-[900px]:inline-flex"
              variant="ghost"
              size="icon"
              aria-label={t("close")}
              onClick={() => setDrawer(false)}
            >
              <X size={19} />
            </Button>
          </div>
          <nav>
            {can(access, "dashboard") && nav("dashboard", t("dashboard"), Home)}
            {can(access, "documents") &&
              nav("documents", t("documents"), Folder)}
            {can(access, "approvals") &&
              nav("approvals", t("approvals"), Check)}
            <div className="nav-divider" />
            {(["sales", "purchasing", "finance", "general"] as const).map(
              (category, index) => {
                const types = permitted.filter(
                  (type) => type.category === category,
                );
                const Icon = [FileText, ShoppingBasket, Coins, Layers][index];
                return (
                  types.length > 0 && (
                    <div className="nav-group" key={category}>
                      <Button
                        variant="ghost"
                        className="nav-item justify-start text-left"
                        aria-expanded={groups.includes(category)}
                        onClick={() =>
                          setGroups((old) =>
                            old.includes(category)
                              ? old.filter((g) => g !== category)
                              : [...old, category],
                          )
                        }
                      >
                        <Icon size={21} />
                        <span>{t(category)}</span>
                        <ChevronDown size={16} />
                      </Button>
                      {groups.includes(category) && (
                        <div className="submenu">
                          {types.map((type) =>
                            nav(
                              type.code,
                              documentLabels[locale][type.code],
                              FileText,
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  )
                );
              },
            )}
            {organization &&
              nav("workforce", workforceMessages[locale].title, Clock)}
            {can(access, "payments") && nav("payments", b.payments, CreditCard)}
            {can(access, "master") && nav("master", b.master, Users)}
            {can(access, "settings") &&
              nav("settings", t("settings"), Settings)}
          </nav>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="organization-switcher w-full justify-start"
                disabled={switchingOrganization}
                aria-label={
                  ux.chooseOrganization +
                  ": " +
                  (organization?.name ?? d.account)
                }
              >
                <Building2 size={20} />
                <span className="min-w-0 flex-1 truncate">
                  {organization?.name ?? d.account}
                </span>
                <ChevronDown size={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end" className="w-64">
              <DropdownMenuLabel>{ux.chooseOrganization}</DropdownMenuLabel>
              {session.data?.organizations.map((org) => (
                <DropdownMenuItem
                  key={org.organizationId}
                  disabled={
                    switchingOrganization ||
                    org.organizationId === organizationId
                  }
                  onSelect={() => void switchOrganization(org.organizationId)}
                >
                  <span className="min-w-0 flex-1 truncate">{org.name}</span>
                  {org.organizationId === organizationId && <Check size={16} />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/account/">{d.account}</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </AppSidebar>
        <main className="main-content" id="main-content">
          <header
            className={`app-header ${["settings", "master", "payments"].includes(page) ? "management-header" : ""}`}
          >
            <Button
              className="mobile-menu hidden max-[900px]:inline-flex"
              variant="ghost"
              size="icon"
              aria-label={t("menu")}
              onClick={() => setDrawer(true)}
            >
              <Menu size={22} />
            </Button>
            <span className="mobile-brand">
              <Brand markOnly />
            </span>
            <div className="page-heading">
              <h1>{title}</h1>
              <p>
                {page === "workforce"
                  ? workforceMessages[locale].desc
                  : page === "master"
                    ? b.masterDescription
                    : page === "settings"
                      ? b.settingsDescription
                      : page === "payments"
                        ? b.paymentsDescription
                        : page === "dashboard"
                          ? t("subtitle")
                          : b.documentsDescription}
              </p>
            </div>
            {page === "dashboard" && (
              <InputGroup className="global-search">
                <InputGroupAddon>
                  <Search size={18} />
                </InputGroupAddon>
                <span className="sr-only">{d.search}</span>
                <InputGroupInput
                  aria-label={d.search}
                  value={search}
                  maxLength={200}
                  placeholder={d.search}
                  onChange={(e) => updateSearch(e.target.value)}
                />
              </InputGroup>
            )}
            <div className="header-tools">
              {organizationId && session.data && (
                <NoticeInbox
                  key={organizationId}
                  org={organizationId}
                  locale={locale}
                  csrf={session.data.csrfToken}
                  onSelect={setSelectedId}
                />
              )}
              <Label className="language-switcher">
                <Globe size={21} />
                <span className="sr-only">{t("language")}</span>
                <NativeSelect
                  aria-label={t("language")}
                  value={locale}
                  onChange={(e) => saveLocale(e.target.value)}
                >
                  <option value="th">TH</option>
                  <option value="en">EN</option>
                  <option value="zh-CN">中文</option>
                </NativeSelect>
              </Label>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="user-menu h-auto px-2 py-1"
                  >
                    <Avatar className="avatar">
                      <AvatarFallback>
                        {session.data?.user.email.slice(0, 2).toUpperCase() ??
                          "—"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="user-caption">
                      <strong>
                        {session.data?.user.email ?? authMessages[locale].login}
                      </strong>
                      <small>{organization?.name ?? d.account}</small>
                    </span>
                    <ChevronDown size={16} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel className="break-all">
                    {session.data?.user.email}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/account/">{d.account}</Link>
                  </DropdownMenuItem>
                  {can(access, "settings") && (
                    <DropdownMenuItem onSelect={() => navigate("settings")}>
                      {t("settings")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void logout()}>
                    <LogOut />
                    {authMessages[locale].logout}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          {organizationError && (
            <Alert variant="destructive">
              <AlertDescription>{organizationError}</AlertDescription>
            </Alert>
          )}
          {organization &&
            page === "dashboard" &&
            canManageMembers(organization.roleKey) && (
              <section className="workspace-guide">
                <div>
                  <strong>{b.setup}</strong>
                  <p>{b.setupHint}</p>
                </div>
                <div className="business-inline-actions">
                  <Button variant="outline" onClick={() => setPage("settings")}>
                    {b.setupOrganization}
                  </Button>
                  {can(access, "master") && (
                    <Button variant="outline" onClick={() => setPage("master")}>
                      {b.setupMaster}
                    </Button>
                  )}
                  {can(access, "QTN", "create") && (
                    <Button
                      onClick={() => {
                        setSeed(undefined);
                        setEditing(undefined);
                        setFormType("QTN");
                        setCreate(true);
                      }}
                    >
                      {b.setupDocument}
                    </Button>
                  )}
                </div>
              </section>
            )}
          <div className="dashboard-toolbar">
            <span className="preview-label">
              <span className="status-dot" />
              {organization?.name ?? t("live")}
            </span>
            <div className="toolbar-actions">
              {(page === "dashboard" ||
                page === "documents" ||
                supported(page)) && (
                <Label className="date-selector">
                  <CalendarDays size={17} />
                  <NativeSelect
                    aria-label={t("date")}
                    value={period}
                    onChange={(e) => {
                      setPeriod(e.target.value);
                      setPageIndex(1);
                    }}
                  >
                    {(["thisMonth", "lastPeriod", "year"] as const).map(
                      (key) => (
                        <option key={key} value={key}>
                          {t(key)}
                        </option>
                      ),
                    )}
                  </NativeSelect>
                </Label>
              )}
              {organization &&
                (page === "dashboard"
                  ? creatable.length > 0
                  : supported(page) && can(access, page, "create")) && (
                  <Button
                    onClick={() => {
                      setSeed(undefined);
                      setEditing(undefined);
                      setCreate(true);
                      setFormType(supported(page) ? page : null);
                      setTypeSearch("");
                    }}
                  >
                    <Plus size={20} />
                    {supported(page)
                      ? `${d.createType} ${documentLabels[locale][page]}`
                      : t("create")}
                  </Button>
                )}
            </div>
          </div>
          {session.isPending ? (
            <Card className="card empty" role="status">
              {d.load}
            </Card>
          ) : session.error ? (
            <Card className="card">
              <ErrorState
                locale={locale}
                retry={() => void session.refetch()}
              />
              <Link className="button button-outline" href="/account/">
                {d.account}
              </Link>
            </Card>
          ) : !organization ? (
            <Card className="card live-empty">
              <Building2 size={36} />
              <h2>
                {session.data?.user.mustChangePassword
                  ? collaborationMessages[locale].passwordRequired
                  : d.failedSession}
              </h2>
              <Link className="button button-primary" href="/account/">
                {d.account}
              </Link>
            </Card>
          ) : page === "dashboard" && !can(access, "dashboard") ? (
            <Card className="card empty">{d.noPermission}</Card>
          ) : page === "dashboard" ? (
            summary.isPending ? (
              <Card className="card empty" role="status">
                {d.load}
              </Card>
            ) : summary.error ? (
              <Card className="card">
                <ErrorState
                  locale={locale}
                  retry={() => void summary.refetch()}
                />
              </Card>
            ) : (
              <>
                <section className="metrics">
                  {[
                    {
                      title: t("totalDocs"),
                      value: String(summary.data?.total ?? 0),
                      Icon: FileText,
                      tone: "purple",
                    },
                    {
                      title: t("pending"),
                      value: String(summary.data?.pending ?? 0),
                      Icon: Clock,
                      tone: "pink",
                    },
                    {
                      title: t("outstanding"),
                      value: money(summary.data?.outstanding ?? "0.00", locale),
                      Icon: CreditCard,
                      tone: "blue",
                    },
                    {
                      title: t("completed"),
                      value: String(summary.data?.completed ?? 0),
                      Icon: Check,
                      tone: "green",
                    },
                  ].map((metric) => (
                    <article
                      className={`metric-card metric-${metric.tone}`}
                      key={metric.tone}
                    >
                      <span className="metric-icon">
                        <metric.Icon size={28} />
                      </span>
                      <div className="metric-copy">
                        <h2>{metric.title}</h2>
                        <div className="metric-value">
                          <strong>{metric.value}</strong>
                        </div>
                        <p>{t("items")}</p>
                      </div>
                    </article>
                  ))}
                </section>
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
                    {summary.data?.total ? (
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
                            <CartesianGrid
                              stroke="var(--border)"
                              vertical={false}
                            />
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
                                  : new Intl.NumberFormat(locale).format(
                                      Number(value),
                                    )
                              }
                            />
                            <Bar
                              dataKey={
                                chartMode === "value" ? "amount" : "count"
                              }
                              fill="var(--lavender)"
                              radius={[5, 5, 0, 0]}
                              isAnimationActive={false}
                            />
                            <Line
                              dataKey={
                                chartMode === "value" ? "amount" : "count"
                              }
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
                            <strong>{summary.data?.total}</strong>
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
                                    distributionColors[
                                      index % distributionColors.length
                                    ],
                                }}
                              />
                              <span>{row.label}</span>
                              <strong>
                                {new Intl.NumberFormat(locale, {
                                  style: "percent",
                                  maximumFractionDigits: 1,
                                }).format(
                                  row.count / (summary.data?.total || 1),
                                )}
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
                <div className="records-grid">
                  <Card className="card recent-card">
                    <div className="section-heading">
                      <h2>{t("recent")}</h2>
                      <Button
                        variant="ghost"
                        className="text-link"
                        onClick={() => navigate("documents")}
                      >
                        {t("viewAll")}
                        <ArrowRight size={17} />
                      </Button>
                    </div>
                    {list.isPending ? (
                      <LoadingState>{d.load}</LoadingState>
                    ) : list.error ? (
                      <ErrorState
                        locale={locale}
                        retry={() => void list.refetch()}
                      />
                    ) : docs.length ? (
                      <RecentDocumentsTable
                        documents={docs.slice(0, 5)}
                        locale={locale}
                        onView={view}
                        menuContext={rowMenuContext}
                      />
                    ) : (
                      <EmptyState locale={locale} />
                    )}
                  </Card>
                  <Card className="card approvals-card">
                    <div className="section-heading">
                      <h2>
                        {t("approvals")} ({inbox.data?.total ?? 0})
                      </h2>
                      {can(access, "approvals") && (
                        <Button
                          variant="ghost"
                          className="text-link"
                          onClick={() => navigate("approvals")}
                        >
                          {t("viewAll")}
                          <ArrowRight size={17} />
                        </Button>
                      )}
                    </div>
                    {inbox.error ? (
                      <ErrorState
                        locale={locale}
                        retry={() => void inbox.refetch()}
                      />
                    ) : inbox.data?.rows.length ? (
                      <div className="approval-list">
                        {inbox.data.rows.slice(0, 3).map((doc) => (
                          <Button
                            variant="ghost"
                            className="approval-item"
                            key={doc.id}
                            onClick={() => setSelectedId(doc.id)}
                          >
                            <span className="document-icon">
                              <FileText size={22} />
                            </span>
                            <span className="approval-copy">
                              <strong>{doc.number}</strong>
                              <small>{doc.party}</small>
                            </span>
                            <span>{money(doc.total, locale)}</span>
                            <ChevronRight size={16} />
                          </Button>
                        ))}
                      </div>
                    ) : (
                      <p className="empty">{d.noApproval}</p>
                    )}
                  </Card>
                </div>
              </>
            )
          ) : page === "settings" ? (
            canManageMembers(organization.roleKey) &&
            can(access, "settings", "configure") ? (
              <SettingsPanel
                organizationId={organization.organizationId}
                csrf={session.data!.csrfToken}
                userId={session.data!.user.id}
                roleKey={organization.roleKey!}
                locale={locale}
              />
            ) : (
              <Card className="card empty">{d.noPermission}</Card>
            )
          ) : page === "master" &&
            can(access, "master") &&
            organizationId &&
            session.data ? (
            <MasterDataPanel
              organizationId={organizationId}
              csrf={session.data.csrfToken}
              locale={locale}
              access={access}
            />
          ) : page === "workforce" && session.data && organizationId ? (
            <WorkforcePanel
              key={organizationId + session.data.user.id}
              organizationId={organizationId}
              self={session.data.user.id}
              csrf={session.data.csrfToken}
              manager={
                canManageMembers(organization.roleKey) &&
                can(access, "settings", "configure")
              }
              locale={locale}
            />
          ) : page === "payments" &&
            can(access, "payments") &&
            organizationId &&
            session.data ? (
            <PaymentsPanel
              organizationId={organizationId}
              csrf={session.data.csrfToken}
              locale={locale}
              access={access}
            />
          ) : page === "approvals" ||
            page === "documents" ||
            supported(page) ? (
            <Card className="card document-center">
              <div className="section-heading">
                <h2>{title}</h2>
                <InputGroup className="search-input">
                  <InputGroupAddon>
                    <Search size={17} />
                  </InputGroupAddon>
                  <InputGroupInput
                    aria-label={d.search}
                    value={search}
                    maxLength={200}
                    placeholder={d.search}
                    onChange={(e) => updateSearch(e.target.value)}
                  />
                </InputGroup>
              </div>
              {source.isPending ? (
                <LoadingState>{d.load}</LoadingState>
              ) : source.error ? (
                <ErrorState
                  locale={locale}
                  retry={() => void source.refetch()}
                />
              ) : docs.length ? (
                <>
                  <RecentDocumentsTable
                    documents={docs}
                    locale={locale}
                    onView={view}
                    menuContext={rowMenuContext}
                  />
                  <Pagination className="pagination">
                    <Button
                      variant="outline"
                      disabled={pageIndex <= 1}
                      onClick={() => setPageIndex((old) => old - 1)}
                    >
                      {d.previous}
                    </Button>
                    <span>
                      {d.page} {pageIndex} · {source.data?.total} {t("items")}
                    </span>
                    <Button
                      variant="outline"
                      disabled={pageIndex * 25 >= (source.data?.total ?? 0)}
                      onClick={() => setPageIndex((old) => old + 1)}
                    >
                      {d.next}
                    </Button>
                  </Pagination>
                </>
              ) : (
                <EmptyState locale={locale} />
              )}
            </Card>
          ) : (
            <Card className="card empty">
              <h2>{title}</h2>
              <p>{t("notImplemented")}</p>
            </Card>
          )}
          <footer className="app-footer">
            <span>POM Flow · Pomeranian Labs</span>
            <Link href="/account/">{d.account}</Link>
          </footer>
        </main>
      </div>
      <Dialog
        open={create || selectedId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSeed(undefined);
            setCreate(false);
            setSelectedId(null);
            setFormType(null);
          }
        }}
        title={modalTitle}
        close={t("close")}
      >
        {create && !formType && (
          <>
            <InputGroup className="search-input dialog-search">
              <InputGroupAddon>
                <Search size={18} />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={t("searchTypes")}
                placeholder={t("searchTypes")}
                value={typeSearch}
                onChange={(e) => setTypeSearch(e.target.value)}
              />
            </InputGroup>
            <div className="document-type-picker">
              {categories.map((category) => {
                const types = creatable.filter(
                  (type) =>
                    type.category === category &&
                    documentLabels[locale][type.code]
                      .toLocaleLowerCase()
                      .includes(typeSearch.trim().toLocaleLowerCase()),
                );
                if (!types.length) return null;
                return (
                  <section
                    className="document-type-group"
                    key={category}
                    aria-labelledby={`type-group-${category}`}
                  >
                    <h3 id={`type-group-${category}`}>
                      {t(category)}
                      <span>{types.length}</span>
                    </h3>
                    <div className="type-list">
                      {types.map((type) => (
                        <Button
                          variant="outline"
                          key={type.code}
                          onClick={() => setFormType(type.code)}
                        >
                          <span className="document-choice-icon">
                            <FileText size={18} />
                          </span>
                          <span className="document-choice-label">
                            {documentLabels[locale][type.code]}
                          </span>
                          <ChevronRight size={16} />
                        </Button>
                      ))}
                    </div>
                  </section>
                );
              })}
              {!creatable.some((type) =>
                documentLabels[locale][type.code]
                  .toLocaleLowerCase()
                  .includes(typeSearch.trim().toLocaleLowerCase()),
              ) && (
                <p className="muted" role="status">
                  {t("noResults")}
                </p>
              )}
            </div>
          </>
        )}
        {create &&
          formType &&
          organizationId &&
          session.data &&
          (["CN", "DBN", "REC", "PV"].includes(formType) &&
          !seed &&
          !editing ? (
            <SourceDocumentPicker
              organizationId={organizationId}
              locale={locale}
              csrf={session.data.csrfToken}
              target={formType}
              onSeed={setSeed}
            />
          ) : (
            <DocumentForm
              key={
                organizationId +
                formType +
                (editing?.id ?? "new") +
                (editing?.revision ?? 0)
              }
              type={formType}
              initial={editing}
              seed={seed}
              access={access}
              organizationId={organizationId}
              csrf={session.data.csrfToken}
              locale={locale}
              onCancel={() => {
                setSeed(undefined);
                setCreate(false);
                setFormType(null);
              }}
              onSaved={async (doc) => {
                await saved();
                setSeed(undefined);
                setCreate(false);
                setFormType(null);
                setSelectedId(doc.id);
              }}
            />
          ))}
        {selectedId &&
          !create &&
          (detail.isPending ? (
            <LoadingState>{d.load}</LoadingState>
          ) : detail.error ? (
            <ErrorState locale={locale} retry={() => void detail.refetch()} />
          ) : (
            detail.data && (
              <div className="document-review">
                <div className="document-body">
                  <dl className="document-details">
                    <dt>{d.number}</dt>
                    <dd>{detail.data.number}</dd>
                    <dt>{d.party}</dt>
                    <dd>{detail.data.party}</dd>
                    <dt>{d.date}</dt>
                    <dd>{detail.data.date}</dd>
                    <dt>{d.status}</dt>
                    <dd>{t(detail.data.status)}</dd>
                  </dl>
                  {detail.data.issuer && (
                    <section className="issuer-summary">
                      <strong>{detail.data.issuer.legalName}</strong>
                      <p>{detail.data.issuer.address}</p>
                      <p>
                        {[
                          detail.data.issuer.taxId,
                          detail.data.issuer.branch,
                          detail.data.issuer.phone,
                          detail.data.issuer.email,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </section>
                  )}
                  <div className="detail-lines">
                    {detail.data.items.map((item, index) => (
                      <div key={index}>
                        <strong>{item.description}</strong>
                        <span>
                          {item.quantity} × {money(item.unitPrice, locale)}
                        </span>
                        <span>
                          {d.discount}: {money(item.discount, locale)}
                        </span>
                        <strong>{money(item.total, locale)}</strong>
                      </div>
                    ))}
                  </div>
                  <dl className="form-totals">
                    {(["subtotal", "tax", "total"] as const).map((key) => (
                      <div key={key}>
                        <dt>{d[key]}</dt>
                        <dd>{money(detail.data![key], locale)}</dd>
                      </div>
                    ))}
                    {Number(detail.data.withholding) > 0 && (
                      <>
                        <div>
                          <dt>{b.withholding}</dt>
                          <dd>{money(detail.data.withholding, locale)}</dd>
                        </div>
                        <div>
                          <dt>{b.netPayable}</dt>
                          <dd>
                            {money(
                              detail.data.netPayable ?? detail.data.total,
                              locale,
                            )}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {detail.data.reference && (
                    <p>
                      {d.reference}: {detail.data.reference}
                    </p>
                  )}
                  <dl className="document-terms">
                    {(
                      [
                        "dueDate",
                        "validUntil",
                        "deliveryDate",
                        "paymentTerms",
                        "deliveryTerms",
                        "contractStart",
                        "contractEnd",
                        "incomeType",
                      ] as const
                    )
                      .filter((key) => detail.data?.details[key])
                      .map((key) => (
                        <div key={key}>
                          <dt>{b[key]}</dt>
                          <dd>{detail.data!.details[key]}</dd>
                        </div>
                      ))}
                  </dl>
                  {detail.data.remarks && (
                    <p className="document-remarks">{detail.data.remarks}</p>
                  )}
                </div>
                <div className="review-actions">
                  <DocumentActions
                    key={detail.data.id}
                    document={detail.data}
                    csrf={session.data!.csrfToken}
                    locale={locale}
                    onChanged={saved}
                    onReplaced={setSelectedId}
                    onRemoved={async () => {
                      setSelectedId(null);
                      await saved();
                    }}
                    onEdit={() => {
                      setSeed(undefined);
                      setEditing(detail.data);
                      setFormType(detail.data!.type as DocumentInput["type"]);
                      setCreate(true);
                    }}
                  />
                  <DocumentExtras
                    document={detail.data}
                    organizationId={organizationId!}
                    csrf={session.data!.csrfToken}
                    locale={locale}
                    access={access}
                    onChanged={saved}
                    onSeed={(value) => {
                      setSeed(value);
                      setFormType(value.type);
                      setEditing(undefined);
                      setCreate(true);
                    }}
                  />
                </div>
              </div>
            )
          ))}
      </Dialog>
    </>
  );
}

function EmptyState({ locale }: { locale: Locale }) {
  const t = documentMessages[locale];
  return (
    <Empty className="empty">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileText />
        </EmptyMedia>
        <EmptyTitle>{t.empty}</EmptyTitle>
        <EmptyDescription>{t.emptyText}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
function ErrorState({ locale, retry }: { locale: Locale; retry: () => void }) {
  const t = documentMessages[locale];
  return (
    <div className="empty">
      <Alert variant="destructive">
        <AlertDescription>{t.error}</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={retry}>
        {t.retry}
      </Button>
    </div>
  );
}
