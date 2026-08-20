export type PrinterPaperSize = "58mm" | "80mm";

export type PrinterSettings = {
  paperSize: PrinterPaperSize;
  autoPrint: boolean;
  printDelayMs: number;
};

export const PRINTER_SETTINGS_KEY = "joy-phone-printer-settings";

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  paperSize: "80mm",
  autoPrint: true,
  printDelayMs: 120
};

const PAPER_LAYOUT: Record<PrinterPaperSize, { pageWidth: string; ticketWidth: string; margin: string }> = {
  "58mm": { pageWidth: "58mm", ticketWidth: "50mm", margin: "3mm" },
  "80mm": { pageWidth: "80mm", ticketWidth: "72mm", margin: "4mm" }
};

export function normalizePrinterSettings(value: unknown): PrinterSettings {
  if (!value || typeof value !== "object") return DEFAULT_PRINTER_SETTINGS;

  const settings = value as Partial<PrinterSettings>;
  const paperSize = settings.paperSize === "58mm" || settings.paperSize === "80mm"
    ? settings.paperSize
    : DEFAULT_PRINTER_SETTINGS.paperSize;
  const printDelayMs = typeof settings.printDelayMs === "number" && Number.isFinite(settings.printDelayMs)
    ? Math.min(Math.max(Math.round(settings.printDelayMs), 0), 3000)
    : DEFAULT_PRINTER_SETTINGS.printDelayMs;

  return {
    paperSize,
    autoPrint: typeof settings.autoPrint === "boolean" ? settings.autoPrint : DEFAULT_PRINTER_SETTINGS.autoPrint,
    printDelayMs
  };
}

export function loadPrinterSettings() {
  if (typeof window === "undefined") return DEFAULT_PRINTER_SETTINGS;

  try {
    return normalizePrinterSettings(JSON.parse(window.localStorage.getItem(PRINTER_SETTINGS_KEY) || "null"));
  } catch {
    return DEFAULT_PRINTER_SETTINGS;
  }
}

export function savePrinterSettings(settings: PrinterSettings) {
  if (typeof window === "undefined") return;

  const normalized = normalizePrinterSettings(settings);
  window.localStorage.setItem(PRINTER_SETTINGS_KEY, JSON.stringify(normalized));
  applyPrinterSettings(normalized);
}

export function applyPrinterSettings(settings: PrinterSettings) {
  if (typeof document === "undefined") return;

  const layout = PAPER_LAYOUT[settings.paperSize];
  document.documentElement.style.setProperty("--print-ticket-width", layout.ticketWidth);

  let style = document.getElementById("printer-page-settings");
  if (!style) {
    style = document.createElement("style");
    style.id = "printer-page-settings";
    document.head.appendChild(style);
  }

  style.textContent = `@media print { @page { size: ${layout.pageWidth} auto; margin: ${layout.margin}; } }`;
}
