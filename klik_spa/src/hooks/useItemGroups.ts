import { useEffect, useState } from "react";

interface Groups {
  groups: { id: string; name: string; count: number }[];
  total_items: number;
}

export function useItemGroups() {
  const [type, setType] = useState(() => sessionStorage.getItem("abs-pos-custom-type") || "");
  const [result, setResult] = useState<{ type: string; data?: Groups; error?: string }>();

  useEffect(() => {
    const update = (event: Event) => setType((event as CustomEvent<{ custom_type: string }>).detail.custom_type);
    window.addEventListener("abs-custom-type-filter", update);
    return () => window.removeEventListener("abs-custom-type-filter", update);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ custom_type: type });
    fetch(`/api/method/klik_pos.api.item.get_item_groups_for_pos?${params}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Unable to load item groups.");
        const { message } = await response.json();
        if (!Array.isArray(message?.groups) || typeof message.total_items !== "number") {
          throw new Error("Unable to load item groups.");
        }
        if (!controller.signal.aborted) setResult({ type, data: message });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ type, error: "Unable to load item groups." });
      });
    return () => controller.abort();
  }, [type]);

  const current = result?.type === type ? result : undefined;
  return { data: current?.data, error: current?.error };
}
