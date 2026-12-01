
import { useState, useEffect } from "react";
import { getPrintFormatHTML } from "./getPrintHTML.js";
import { usePOSDetails } from "../hooks/usePOSProfile.js";

type PrintPreviewProps = {
  onReady?: (ready: boolean) => void;
  invoice: {
    pos_profile: string;
    name: string;
    [key: string]: unknown;
  };
};

export default function PrintPreview({ invoice, onReady }: PrintPreviewProps) {
  const [html, setHtml] = useState("");
  const [style, setStyle] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const { posDetails, loading: posLoading } = usePOSDetails();

  const invoiceName = invoice.name;
  const invoiceFormat = typeof invoice.print_format === "string" ? invoice.print_format : "";
  const printFormat = invoiceFormat || (posDetails?.print_format as string | undefined) || "Thermal Printer PF";

  useEffect(() => {
    onReady?.(false);
    if (!invoiceName || (!invoiceFormat && posLoading)) return;

    let active = true;
    setLoading(true);
    setError("");
    getPrintFormatHTML({ doctype: "Sales Invoice", name: invoiceName }, printFormat)
      .then(({ html, style }) => {
        if (!active) return;
        setHtml(html);
        setStyle(style);
        setLoading(false);
        onReady?.(true);
      })
      .catch(() => {
        if (!active) return;
        setError(`Unable to load print format ${printFormat}. Check the POS Profile and invoice print permission.`);
        setLoading(false);
      });
    return () => { active = false; };
  }, [invoiceName, invoiceFormat, posLoading, printFormat, onReady]);

  if (loading) return <p>Loading Print Preview...</p>;
  if (error) return <p role="alert">{error}</p>;

  return (
    <div data-invoice={invoiceName} className="print-preview-container p-4 bg-white shadow overflow-auto max-h-[90vh]">
      <style dangerouslySetInnerHTML={{ __html: style }} />
      <div
        className="print-preview-content"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
