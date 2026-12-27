import { useState } from "react";
import type { Adventure } from "../../domain/types";
import {
  describePrinterError,
  hasConnectedMiniPrinter,
  isMiniPrinterSupported,
  printShoppingList,
  type PrintJobProgress,
} from "../../services/miniPrinter";

type PrintUiState = "idle" | "busy" | "success" | "error";

export function PrinterIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 8V4.8A1.8 1.8 0 0 1 8.8 3h6.4A1.8 1.8 0 0 1 17 4.8V8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="4" y="8" width="16" height="8.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7 14.5h10V20H7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="16.4" cy="11.2" r="0.9" fill="currentColor" />
    </svg>
  );
}

function progressLabel(progress: PrintJobProgress | null): string {
  if (!progress || progress.stage === "connecting") return "Verbinden…";
  if (progress.stage === "printing") return `Printen… ${progress.percent}%`;
  return "Lijstje geprint!";
}

function isChooserCancel(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotFoundError";
}

/** Header print is offered only after a parent has already paired a mini printer. */
export function canShowShoppingListPrint(itemCount: number): boolean {
  return isMiniPrinterSupported() && hasConnectedMiniPrinter() && itemCount > 0;
}

export type PrintListJob = {
  visible: boolean;
  busy: boolean;
  status: string | null;
  error: boolean;
  runPrint: () => Promise<void>;
};

export function usePrintListJob(adventure: Adventure, offers?: ReadonlyMap<string, boolean>): PrintListJob {
  const [state, setState] = useState<PrintUiState>("idle");
  const [progress, setProgress] = useState<PrintJobProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const visible = canShowShoppingListPrint(adventure.items.length);
  const busy = state === "busy";

  async function runPrint(): Promise<void> {
    if (!visible || busy) return;
    setState("busy");
    setError(null);
    setProgress({ stage: "connecting", percent: 0 });
    try {
      await printShoppingList(adventure, {
        offers,
        onProgress: (next) => setProgress(next),
      });
      setState("success");
      setProgress({ stage: "done", percent: 100 });
    } catch (caught) {
      if (isChooserCancel(caught)) {
        setState("idle");
        setProgress(null);
        setError(null);
        return;
      }
      setState("error");
      setProgress(null);
      setError(describePrinterError(caught));
    }
  }

  const status =
    state === "busy" ? progressLabel(progress) : state === "success" ? "Lijstje geprint!" : state === "error" ? error : null;

  return { visible, busy, status, error: state === "error", runPrint };
}

export function PrintListButton({ job }: { job: PrintListJob }) {
  if (!job.visible) return null;
  return (
    <button
      type="button"
      className="round-button review-header-icon"
      data-testid="print-list-button"
      aria-label="Print lijstje"
      disabled={job.busy}
      onClick={() => void job.runPrint()}
    >
      <PrinterIcon />
    </button>
  );
}

export function PrintListStatus({ job }: { job: PrintListJob }) {
  if (!job.status) return null;
  return (
    <p
      className={job.error ? "print-list-status is-error" : "print-list-status"}
      data-testid="print-list-status"
      role="status"
    >
      {job.status}
    </p>
  );
}
