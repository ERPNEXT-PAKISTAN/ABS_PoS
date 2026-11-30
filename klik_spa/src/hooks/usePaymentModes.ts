import { useEffect, useState } from "react";

interface PaymentMode {
  mode_of_payment: string;
  default: number;
  amount?: number;
  type?: string;
  account?: string;
  custom_currency?: string;
  name?: string;
  openingAmount?: number;
}

const EMPTY_PAYMENT_MODES: PaymentMode[] = [];

export function usePaymentModes(posProfile: string) {
  const [result, setResult] = useState<{ profile: string; modes: PaymentMode[]; error: string | null }>();

  useEffect(() => {
    if (!posProfile) return;
    const controller = new AbortController();
    setResult(undefined);

    async function fetchPaymentModes() {
      try {
        const res = await fetch(
          `/api/method/klik_pos.api.payment.get_payment_modes?pos_profile=${encodeURIComponent(posProfile)}`,
          { signal: controller.signal },
        );
        const { message } = await res.json();
        if (!res.ok || !message?.success) {
          throw new Error(message?.error || "Failed to fetch payment modes");
        }
        if (!controller.signal.aborted) setResult({ profile: posProfile, modes: message.data || [], error: null });
      } catch (err) {
        if (!controller.signal.aborted) {
          setResult({
            profile: posProfile,
            modes: [],
            error: err instanceof Error ? err.message : "Failed to fetch payment modes",
          });
        }
      }
    }

    fetchPaymentModes();
    return () => controller.abort();
  }, [posProfile]);

  const current = result?.profile === posProfile ? result : undefined;
  return { modes: current?.modes ?? EMPTY_PAYMENT_MODES, isLoading: !!posProfile && !current, error: current?.error ?? null };
}

export function useAllPaymentModes() {
  const [modes, setModes] = useState<PaymentMode[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {

    const fetchPaymentModes = async () => {
      setIsLoading(true);


      try {
        const res = await fetch(`/api/method/klik_pos.api.payment.get_opening_entry_payment_summary`);

        const data = await res.json();

        if (!data.message.data) {
          throw new Error(data.message.error || "Failed to fetch payment modes");
        }

        setModes(data.message.data || []);
        setError(null);

        // const totalFrontendTime = performance.now() - frontendStartTime;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } catch (err: any) {
        setError(err.message);
        setModes([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPaymentModes();
  }, []);

  return { modes, isLoading, error };
}
