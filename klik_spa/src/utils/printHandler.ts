import { toast } from "react-toastify";

interface Invoice {
  name?: string;
  id?: string;
  pos_profile: string;
  [key: string]: unknown;
}

export function handlePrintInvoice(invoiceData: Invoice | null) {
  if (!invoiceData) {
    toast.error("No invoice data available for printing");
    return;
  }

  if (document.querySelector(".print-overlay")) return;

  const invoiceName = invoiceData.name || invoiceData.id || "Invoice";
  const printElement = document.querySelector(`.print-preview-container[data-invoice="${CSS.escape(invoiceName)}"]`);
  if (!printElement) {
    toast.error("Print preview not found");
    return;
  }


  // Set custom filename for PDF
  const originalTitle = document.title;
  document.title = `${invoiceName}`;


  // Store original styles
  const originalBodyStyle = document.body.style.cssText;

  // Create a temporary print overlay
  const printOverlay = document.createElement('div');
  printOverlay.innerHTML = printElement.innerHTML;
  printOverlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: white;
    z-index: 9999;
    padding: 20px;
    overflow: auto;
  `;

  // Hide the original page content
  document.body.style.cssText = `
    overflow: hidden;
  `;

  // Hide all direct children of body except our overlay
  const bodyChildren = Array.from(document.body.children, child => {
    const element = child as HTMLElement;
    const display = element.style.display;
    element.style.display = "none";
    return { element, display };
  });

  // Add the print overlay
  document.body.appendChild(printOverlay);

  // Add print-specific styles
  const printStyles = document.createElement('style');
  printStyles.textContent = `
    @media print {
      body * {
        visibility: hidden;
      }
      .print-overlay, .print-overlay * {
        visibility: visible;
      }
      .print-overlay {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        width: 100% !important;
        height: 100% !important;
      }
    }
  `;
  printOverlay.className = 'print-overlay';
  document.head.appendChild(printStyles);


  const restorePage = () => {
    window.removeEventListener("afterprint", restorePage);
    window.clearTimeout(restoreTimeout);
    printOverlay.remove();
    printStyles.remove();
    document.body.style.cssText = originalBodyStyle;
    bodyChildren.forEach(({ element, display }) => { element.style.display = display; });
    document.title = originalTitle;
  };

  const restoreTimeout = window.setTimeout(restorePage, 2000);
  window.addEventListener("afterprint", restorePage);
  try {
    window.print();
  } catch {
    restorePage();
    toast.error("Could not open the print dialog");
  }
}
