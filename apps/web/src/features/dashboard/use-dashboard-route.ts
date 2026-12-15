import { useSyncExternalStore } from "react";
import { documentTypes } from "@pom/shared";
import { z } from "zod";

const sections = new Set<string>([
  "dashboard",
  "documents",
  "approvals",
  "master",
  "payments",
  "settings",
  "workforce",
  ...documentTypes.map((type) => type.code),
]);
const change = "pom-route";
function subscribe(update: () => void) {
  window.addEventListener(change, update);
  window.addEventListener("popstate", update);
  window.addEventListener("hashchange", update);
  return () => {
    window.removeEventListener(change, update);
    window.removeEventListener("popstate", update);
    window.removeEventListener("hashchange", update);
  };
}
const snapshot = () => window.location.hash;
const serverSnapshot = () => "";
export function useDashboardRoute(initialPage: string) {
  const hash = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [section, id, ...extra] = hash.slice(1).split("/");
  const valid = sections.has(section) && !extra.length;
  const page = valid ? section : initialPage;
  const selectedId = valid ? (z.uuid().safeParse(id).data ?? null) : null;
  function update(next: string, doc: string | null, replace = false) {
    if (!sections.has(next) || (doc && !z.uuid().safeParse(doc).success))
      return;
    const target = "#" + next + (doc ? "/" + doc : "");
    if (window.location.hash === target) return;
    if (replace) window.history.replaceState(null, "", target);
    else window.history.pushState(null, "", target);
    window.dispatchEvent(new Event(change));
  }
  return {
    page,
    selectedId,
    setPage: (next: string) => update(next, null),
    setSelectedId: (id: string | null) => {
      if (id !== selectedId) update(page, id, selectedId !== null);
    },
  };
}
