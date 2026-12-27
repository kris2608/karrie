import { AnimatePresence } from "motion/react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { PressButton } from "../../components/ui/PressButton";
import { Sheet } from "../../components/ui/Sheet";
import { challengeFor } from "../../domain/challenges";
import { createScanGate, discoveredCount } from "../../domain/homeAdventure";
import { mergeDraft, type ProductDraft } from "../../domain/productDraft";
import type { AdventureItem } from "../../domain/types";
import { buzz } from "../../feedback/haptics";
import { playBeep, playPop } from "../../feedback/sound";
import { latencyBucket, trackEvent } from "../../services/analytics";
import { lookupBarcode, type BarcodeOutcome } from "../../services/barcode/lookup";
import { vision, type VisionResult } from "../../services/vision/client";
import { useAdventure } from "../../state/AdventureContext";
import { barcodeLookupAnalytics, barcodeSource } from "../../state/analyticsEvents";
import type { BarcodeLookupSource } from "../../services/analytics";
import { savePhoto } from "../../storage/photos";
import { decodeStill } from "./barcodeReader";
import { blobToDataUrl, decodePhoto, fullRect, processPhoto, releasePhoto, type ProcessedPhoto } from "./imageProcessing";
import { DiscoveryResult } from "./DiscoveryResult";
import { PhotoCamera, type BarcodeStatus } from "./PhotoCamera";
import { PhotoResultSheet } from "./PhotoResultSheet";

/** open: the parent's camera, or a photo for one item; discover: the child collects products at home. */
export type PhotoFlowHandle = { open: (target?: AdventureItem) => void; discover: () => void };

type PhotoFlowProps = {
  ref?: Ref<PhotoFlowHandle>;
  items: AdventureItem[];
  onDone: (message: string) => void;
};

type Problem = { title: string; text: string; retry: boolean; manual: boolean };

type Step =
  | { kind: "idle" }
  | { kind: "camera" }
  | { kind: "recognizing"; slow: boolean }
  | { kind: "problem"; problem: Problem }
  | { kind: "result"; draft: ProductDraft | null };

/** The last barcode the phone read in this camera session, and its lookup. */
type Scan = { ean: string; outcome: Promise<BarcodeOutcome> };

/** How long "Pindakaas staat op je lijst" stays over the camera after "Toevoegen en verder scannen". */
const ADDED_MS = 1800;

const UNREADABLE: Problem = { title: "Deze foto lukt niet", text: "Karrie kan deze foto niet openen. Maak een nieuwe foto.", retry: false, manual: false };
const PEOPLE: Problem = { title: "Alleen het product graag", text: "Er staat iemand op de foto. Maak een nieuwe foto met alleen het product.", retry: false, manual: false };

function problemFor(result: Exclude<VisionResult, { status: "ok" } | { status: "aborted" }>): Problem {
  if (result.status === "offline") {
    return { title: "Geen internet", text: "Foto herkennen lukt nu niet. Je kunt de foto wel gebruiken en zelf een naam typen.", retry: true, manual: true };
  }
  if (result.status === "limit") {
    return result.code === "device-limit"
      ? { title: "Genoeg voor vandaag", text: "Je hebt vandaag al veel foto's laten herkennen. Morgen kan het weer. Zelf invullen kan altijd.", retry: false, manual: true }
      : { title: "Even te druk", text: "Karrie herkent nu even te veel foto's. Probeer het straks nog eens, of vul het zelf in.", retry: true, manual: true };
  }
  if (result.code === "refused" || result.code === "rejected") {
    return { title: "Niet herkend", text: "Karrie kan deze foto niet herkennen. Maak een nieuwe foto, of vul het zelf in.", retry: false, manual: true };
  }
  return { title: "Herkennen lukt nu niet", text: "Karrie kan de foto nu niet herkennen. Probeer het nog eens, of vul het zelf in.", retry: true, manual: true };
}

/** What a barcode lookup adds to a draft: a parent's earlier product, or a record that names the product. */
function known(ean: string, outcome: BarcodeOutcome | undefined) {
  if (outcome?.status === "mine") return { ean, mine: outcome.item };
  if (outcome?.status === "found") return { ean, barcode: outcome.answer };
  return { ean };
}

const identified = (outcome: BarcodeOutcome) => outcome.status === "mine" || outcome.status === "found";

/**
 * One camera: barcodes are read on the device while the preview runs. A shutter tap still sends the
 * framed photo to OpenAI when no known barcode is found. From the product sheet the shutter only
 * stores the photo and no barcodes are read.
 */
export function PhotoFlow({ ref, items, onDone }: PhotoFlowProps) {
  const { adventure, dispatch, mine } = useAdventure();
  const galleryRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<AdventureItem | undefined>();
  const [discovering, setDiscovering] = useState(false);
  /** In discover mode a parent took over this result, so the detailed sheet shows. */
  const [parentView, setParentView] = useState(false);
  const gate = useRef(createScanGate());
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [barcodeStatus, setBarcodeStatus] = useState<BarcodeStatus>(null);
  const [added, setAdded] = useState<{ text: string; token: number } | null>(null);
  const scan = useRef<Scan | null>(null);
  const request = useRef<AbortController | null>(null);
  /** Counts camera openings, so one code read again and again in the same session is counted once. */
  const session = useRef(0);
  const stepKind = useRef<Step["kind"]>("idle");
  const liveTarget = target && items.find((item) => item.id === target.id);

  useEffect(() => {
    stepKind.current = step.kind;
  }, [step.kind]);

  useEffect(() => {
    vision.warmUp();
  }, []);

  const challenge = discovering ? challengeFor(discoveredCount(adventure && adventure.phase !== "done" ? adventure : null)) : undefined;

  function start(next: AdventureItem | undefined, discover: boolean) {
    session.current += 1;
    setTarget(next);
    setDiscovering(discover);
    setParentView(false);
    setPhoto(null);
    scan.current = null;
    gate.current.reset();
    setBarcodeStatus(null);
    vision.warmUp();
    stepKind.current = "camera";
    setStep({ kind: "camera" });
    // Count every camera open (discover and item scan); previously item opens skipped this.
    trackEvent({ name: "scanner_opened" }, `scanner-open:${session.current}`);
  }

  useImperativeHandle(ref, () => ({
    open: (next) => start(next, false),
    discover: () => start(undefined, true),
  }));

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo.saved);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => setAdded(null), ADDED_MS);
    return () => window.clearTimeout(timer);
  }, [added]);

  function close() {
    request.current?.abort();
    request.current = null;
    scan.current = null;
    gate.current.reset();
    setBarcodeStatus(null);
    setAdded(null);
    setPhoto(null);
    setParentView(false);
    stepKind.current = "idle";
    setStep({ kind: "idle" });
  }

  function startLookup(ean: string): Scan {
    if (scan.current?.ean === ean) return scan.current;
    const next = { ean, outcome: lookupBarcode(ean, mine) };
    scan.current = next;
    return next;
  }

  /** Kick off the API call as soon as the live reader first sees a code. */
  function prefetchBarcode(ean: string) {
    if (stepKind.current !== "camera") return;
    startLookup(ean);
  }

  /** Anonymous count of a successful identification; the code itself only keys the once-per-session check. */
  function countBarcode(ean: string, outcome: BarcodeOutcome) {
    const source = barcodeSource(outcome);
    if (source) trackEvent({ name: "product_recognized", data: { method: "barcode", source } }, `${session.current}:${ean}`);
  }

  function countBarcodeResult(ean: string, outcome: BarcodeOutcome, started: number) {
    const outcomeName =
      outcome.status === "found" || outcome.status === "mine"
        ? "success"
        : outcome.status === "none"
          ? "not_found"
          : outcome.status === "offline"
            ? "offline"
            : "error";
    trackEvent({ name: "scanner_result", data: { method: "barcode", outcome: outcomeName } }, `scanner-result:barcode:${session.current}:${ean}`);
    const lookup = barcodeLookupAnalytics(outcome);
    if (lookup) {
      trackEvent(
        {
          name: "barcode_lookup_result",
          data: {
            source: lookup.source as BarcodeLookupSource,
            outcome: lookup.outcome,
            latency_bucket: latencyBucket(Date.now() - started),
          },
        },
        `barcode-lookup:${session.current}:${ean}`,
      );
    }
  }

  /** A confirmed code from the live preview: show the product straight away when it is known, else keep the camera open. */
  function barcode(ean: string) {
    const read = gate.current.read(ean, Date.now());
    if (read === "held") return;
    if (read === "new") playBeep();
    const current = startLookup(ean);
    const started = Date.now();
    setBarcodeStatus("looking");
    void current.outcome.then((outcome) => {
      if (scan.current !== current) return;
      if (stepKind.current === "camera") countBarcodeResult(ean, outcome, started);
      if (identified(outcome)) {
        if (stepKind.current === "camera") countBarcode(ean, outcome);
        setStep((now) => (now.kind === "camera" ? { kind: "result", draft: mergeDraft(known(ean, outcome)) } : now));
        return;
      }
      setBarcodeStatus(outcome.status === "none" ? "unknown" : "failed");
    });
  }

  /** A known barcode result: skip OpenAI and prefer a catalog front photo over the capture. */
  function openBarcodeDraft(ean: string, outcome: BarcodeOutcome) {
    countBarcode(ean, outcome);
    playBeep();
    const draft = mergeDraft(known(ean, outcome));
    // A barcode picture is often the back of the pack; a known front photo looks better.
    if (draft.imageUrl || draft.photoId) setPhoto(null);
    setStep({ kind: "result", draft });
  }

  async function lookupCapturedBarcode(ean: string): Promise<boolean> {
    const started = Date.now();
    const outcome = await startLookup(ean).outcome;
    countBarcodeResult(ean, outcome, started);
    if (!identified(outcome)) return false;
    openBarcodeDraft(ean, outcome);
    return true;
  }

  /** Read a barcode from the shutter still, which never went through the live scanner. */
  async function decodeCapturedStill(next: ProcessedPhoto): Promise<string | null> {
    try {
      const image = await decodePhoto(next.saved);
      try {
        return await decodeStill(image);
      } finally {
        releasePhoto(image);
      }
    } catch {
      return null;
    }
  }

  async function captured(next: ProcessedPhoto, fromGallery?: HTMLImageElement) {
    setPhoto(next);
    if (liveTarget) {
      const photoId = await savePhoto(next.saved);
      dispatch({ type: "set-photo", itemId: liveTarget.id, photoId });
      close();
      onDone(`Jouw foto staat bij ${liveTarget.name}`);
      return;
    }
    if (fromGallery) {
      // A barcode in the picture can identify the product without asking OpenAI.
      const ean = await decodeStill(fromGallery).catch(() => null);
      if (ean && (await lookupCapturedBarcode(ean))) return;
    } else {
      // Shutter tap just before the live scanner locks on: finish any lookup, then read the still.
      const pending = scan.current;
      if (pending) {
        const started = Date.now();
        const outcome = await pending.outcome;
        countBarcodeResult(pending.ean, outcome, started);
        if (identified(outcome)) {
          openBarcodeDraft(pending.ean, outcome);
          return;
        }
      }
      const ean = await decodeCapturedStill(next);
      if (ean && (await lookupCapturedBarcode(ean))) return;
    }
    await recognize(next);
  }

  async function fromGallery(file: File | undefined) {
    if (!file) return;
    try {
      const image = await decodePhoto(file);
      try {
        await captured(await processPhoto(image, fullRect({ width: image.naturalWidth, height: image.naturalHeight })), image);
      } finally {
        releasePhoto(image);
      }
    } catch {
      setStep({ kind: "problem", problem: UNREADABLE });
    }
  }

  async function recognize(next: ProcessedPhoto) {
    if (vision.busy()) return;
    setStep({ kind: "recognizing", slow: false });
    const controller = new AbortController();
    request.current = controller;
    const scanned = scan.current;
    const started = Date.now();
    const result = await vision.recognize(await blobToDataUrl(next.upload), {
      signal: controller.signal,
      scannedEan: scanned?.ean,
      onSlow: () => setStep((current) => (current.kind === "recognizing" ? { kind: "recognizing", slow: true } : current)),
    });
    if (request.current !== controller) return;
    request.current = null;
    if (result.status === "aborted") return;
    if (result.status === "ok") {
      if (result.product.containsPeople) return setStep({ kind: "problem", problem: PEOPLE });
      const elapsed = Date.now() - started;
      trackEvent({
        name: "photo_recognition_outcome",
        data: {
          outcome: result.recognitionOutcome,
          candidate_count: Math.min(result.candidates.length, 5),
          latency_bucket: latencyBucket(elapsed),
        },
      });
      if (result.product.recognized) {
        trackEvent({ name: "product_recognized", data: { method: "photo", source: "openai" } });
        trackEvent({ name: "scanner_result", data: { method: "photo", outcome: "success" } }, `scanner-result:photo:${session.current}`);
        playBeep();
      } else {
        trackEvent({ name: "scanner_result", data: { method: "photo", outcome: "not_found" } }, `scanner-result:photo:${session.current}`);
      }
      // Multiple visible products: do not let a neighbouring pack's barcode silently own the result.
      const multi = result.needsSelection || result.candidates.length > 1;
      const lookup = scanned && !multi ? known(scanned.ean, await scanned.outcome) : {};
      if (multi) {
        trackEvent({
          name: "recognition_chooser",
          data: { action: "shown", candidate_count: Math.min(result.candidates.length, 5) },
        });
      }
      setStep({
        kind: "result",
        draft: mergeDraft({
          ...lookup,
          photo: result.product,
          identityCandidates: result.candidates,
          recognitionOutcome: result.recognitionOutcome,
          needsSelection: result.needsSelection,
        }),
      });
      return;
    }
    trackEvent({
      name: "photo_recognition_outcome",
      data: { outcome: "error", candidate_count: 0, latency_bucket: latencyBucket(Date.now() - started) },
    });
    trackEvent({ name: "scanner_result", data: { method: "photo", outcome: "error" } }, `scanner-result:photo:${session.current}`);
    setStep({ kind: "problem", problem: problemFor(result) });
  }

  /** Zelf invullen keeps a scanned code, so the product is found by it next time. */
  function manual() {
    setParentView(true);
    setStep({ kind: "result", draft: scan.current ? mergeDraft({ ean: scan.current.ean }) : null });
  }

  function retake() {
    request.current?.abort();
    request.current = null;
    setPhoto(null);
    setBarcodeStatus(null);
    setParentView(false);
    stepKind.current = "camera";
    setStep({ kind: "camera" });
  }

  /** "Zoek de volgende!": a fresh search, without the code of the product just handled popping up again. */
  function next(ean?: string) {
    if (ean) gate.current.hold(ean, Date.now());
    scan.current = null;
    retake();
  }

  /** "Toevoegen en verder scannen": the product is saved, so back to the camera with a short confirmation. */
  function scanMore(message: string, ean?: string) {
    playPop();
    buzz(8);
    setAdded((current) => ({ text: message, token: (current?.token ?? 0) + 1 }));
    next(ean);
  }

  const cameraOpen = step.kind === "camera" || step.kind === "recognizing";
  const sheetOpen = step.kind === "problem" || step.kind === "result";

  return (
    <>
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="photo-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void fromGallery(file);
        }}
      />
      <AnimatePresence>
        {cameraOpen && (
          <PhotoCamera
            key="camera"
            title={liveTarget ? `Foto voor ${liveTarget.name}` : discovering ? "Ga op ontdekking!" : "Maak een foto"}
            hint={challenge?.text}
            localOnly={Boolean(liveTarget)}
            busy={step.kind === "recognizing"}
            slow={step.kind === "recognizing" && step.slow}
            preview={previewUrl}
            scanBarcodes={!liveTarget}
            barcodeStatus={barcodeStatus}
            added={added}
            onBarcode={barcode} onBarcodePrefetch={prefetchBarcode}
            onManual={manual}
            onCapture={(next) => void captured(next)}
            onGallery={() => galleryRef.current?.click()}
            onClose={close}
          />
        )}
      </AnimatePresence>
      <Sheet open={sheetOpen} onClose={close} label="Product herkennen">
        {step.kind === "problem" && (
          <>
            <h2>{step.problem.title}</h2>
            {previewUrl && (
              <span className="product-art item-photo photo-problem-art">
                <img src={previewUrl} alt="" />
              </span>
            )}
            <p className="sheet-note" data-testid="photo-problem">
              {step.problem.text}
            </p>
            {step.problem.retry && photo && (
              <PressButton variant="primary" wide data-testid="photo-retry" onClick={() => void recognize(photo)}>
                Probeer opnieuw
              </PressButton>
            )}
            {step.problem.manual && photo && (
              <PressButton variant="secondary" wide data-testid="photo-manual" onClick={manual}>
                {discovering ? "Vraag een ouder" : "Zelf invullen"}
              </PressButton>
            )}
            <div className="sheet-actions scan-actions">
              <PressButton variant="quiet" onClick={close}>
                {discovering ? "Klaar" : "Annuleren"}
              </PressButton>
              <PressButton variant="secondary" data-testid="photo-retake" onClick={retake}>
                {discovering ? "Nog een foto" : "Opnieuw fotograferen"}
              </PressButton>
            </div>
          </>
        )}

        {step.kind === "result" && discovering && !parentView && step.draft && !(step.draft.needsSelection && (step.draft.identityCandidates?.length ?? 0) > 1) && (
          <DiscoveryResult
            key={`${step.draft.ean ?? ""}|${step.draft.name}`}
            draft={step.draft}
            photoUrl={photo && previewUrl ? previewUrl : undefined}
            photo={photo?.saved}
            items={items}
            challenge={challenge}
            onNext={next}
            onRetake={retake}
            onParent={() => setParentView(true)}
            onClose={close}
          />
        )}

        {step.kind === "result" && (!discovering || parentView || !step.draft || (step.draft.needsSelection && (step.draft.identityCandidates?.length ?? 0) > 1)) && (
          <PhotoResultSheet
            key={step.draft ? `${step.draft.ean ?? ""}|${step.draft.name}` : "manual"}
            draft={step.draft}
            photoUrl={photo && previewUrl ? previewUrl : undefined}
            photo={photo?.saved}
            items={items}
            onRetake={retake}
            onCancel={close}
            onDone={(message, after) => {
              if (after === "scan") return scanMore(message, step.draft?.ean);
              close();
              onDone(message);
            }}
          />
        )}
      </Sheet>
    </>
  );
}
