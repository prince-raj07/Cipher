"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CameraOff,
  Eye,
  EyeOff,
  Loader2,
  RotateCw,
  Settings as SettingsIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useSettings } from "@/hooks/use-settings";
import { captureWithFailover } from "@/lib/balance";
import { loadSettings, saveCameras, type Quality, type Settings } from "@/lib/settings";
import { cn } from "@/lib/utils";

type CameraStatus = "idle" | "ready" | "denied" | "insecure" | "unavailable";

const qualityOptions: Record<Quality, { maxSide: number; jpeg: number }> = {
  low: { maxSide: 960, jpeg: 0.72 },
  medium: { maxSide: 1600, jpeg: 0.85 },
  high: { maxSide: 2400, jpeg: 0.94 },
};

const textSizes: Record<Settings["display"]["textSize"], string> = {
  sm: "clamp(1rem, min(3.5vw, 5.5vh), 1.25rem)",
  md: "clamp(1.25rem, min(4.5vw, 7vh), 1.75rem)",
  lg: "clamp(1.5rem, min(5.5vw, 8.5vh), 2.25rem)",
  xl: "clamp(1.875rem, min(7vw, 10vh), 3rem)",
};

function primaryConstraints(facing: Settings["camera"]["facing"], deviceId: string): MediaTrackConstraints {
  if (facing === "device" && deviceId) return { deviceId: { exact: deviceId } };
  if (facing === "front") return { facingMode: { ideal: "user" } };
  return { facingMode: { ideal: "environment" } };
}

async function openCameraStream(
  facing: Settings["camera"]["facing"],
  deviceId: string
): Promise<MediaStream> {
  const candidates: (MediaTrackConstraints | boolean)[] = [primaryConstraints(facing, deviceId)];
  if (facing === "device" && deviceId) {
    candidates.push({ facingMode: { ideal: "environment" } });
  }
  candidates.push(true);

  let lastError: unknown;
  for (const video of candidates) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (err) {
      lastError = err;
      if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
        throw err;
      }
      if (err instanceof DOMException && (err.name === "NotReadableError" || err.name === "TrackStartError")) {
        throw err;
      }
    }
  }
  throw lastError;
}

function classifyCameraError(err: unknown): { status: CameraStatus; message: string } {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      return { status: "denied", message: "Camera permission is required." };
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return { status: "unavailable", message: "No camera found on this device." };
    }
    if (err.name === "NotReadableError" || err.name === "TrackStartError") {
      return { status: "unavailable", message: "Camera is in use by another app." };
    }
  }
  return { status: "unavailable", message: "Camera unavailable." };
}

function captureFrame(video: HTMLVideoElement, quality: Quality): string {
  const { maxSide, jpeg } = qualityOptions[quality];
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const image = canvas.toDataURL("image/jpeg", jpeg);
  canvas.width = 0;
  canvas.height = 0;
  return image;
}

export default function Home() {
  const { settings, ready } = useSettings();
  const [preview, setPreview] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("idle");
  const [cameraError, setCameraError] = useState("");
  const [answer, setAnswer] = useState("");
  const [captureError, setCaptureError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const cameraFacing = settings.camera.facing;
  const cameraDeviceId = settings.camera.deviceId;

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const startCamera = useCallback(async (): Promise<boolean> => {
    if (typeof window !== "undefined" && (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)) {
      await Promise.resolve();
      if (mountedRef.current) {
        setCameraStatus("insecure");
        setCameraError("Camera requires an HTTPS connection.");
      }
      return false;
    }

    stopStream();

    try {
      const stream = await openCameraStream(cameraFacing, cameraDeviceId);
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }
      setCameraStatus("ready");
      setCameraError("");
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const videoInputs = devices
        .filter((device) => device.kind === "videoinput" && device.deviceId)
        .map((device, index) => ({ id: device.deviceId, label: device.label || `Camera ${index + 1}` }));
      if (videoInputs.length > 0) saveCameras(videoInputs);
      return true;
    } catch (err) {
      if (mountedRef.current) {
        const next = classifyCameraError(err);
        setCameraStatus(next.status);
        setCameraError(next.message);
      }
      return false;
    }
  }, [cameraFacing, cameraDeviceId, stopStream]);

  const requestCamera = useCallback(async () => {
    setRequestingCamera(true);
    try {
      await startCamera();
    } finally {
      if (mountedRef.current) setRequestingCamera(false);
    }
  }, [startCamera]);

  useEffect(() => {
    mountedRef.current = true;
    if (!ready) return;
    const frame = requestAnimationFrame(() => {
      if (mountedRef.current) void startCamera();
    });
    return () => {
      cancelAnimationFrame(frame);
      mountedRef.current = false;
      stopStream();
    };
  }, [ready, startCamera, stopStream]);

  useEffect(() => {
    if (!ready) return;
    let permissionStatus: PermissionStatus | null = null;
    let cancelled = false;

    const handleChange = () => {
      if (!cancelled && permissionStatus?.state === "granted") {
        void startCamera();
      }
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((status) => {
          if (cancelled) return;
          permissionStatus = status;
          status.addEventListener("change", handleChange);
        })
        .catch(() => {});
    }

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !streamRef.current) {
        void startCamera();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      permissionStatus?.removeEventListener("change", handleChange);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [ready, startCamera]);

  const shownCapture = captureError || answer;

  useEffect(() => {
    if (!shownCapture || settings.display.autoClearSec <= 0) return;
    const timer = setTimeout(() => {
      setAnswer("");
      setCaptureError("");
    }, settings.display.autoClearSec * 1000);
    return () => clearTimeout(timer);
  }, [shownCapture, settings.display.autoClearSec]);

  const capture = useCallback(async () => {
    if (busyRef.current) return;
    if (cameraStatus !== "ready") {
      const ok = await startCamera();
      if (!ok) return;
    }
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setCaptureError("Camera is still starting. Try again.");
      return;
    }
    busyRef.current = true;
    setCapturing(true);
    setAnswer("");
    setCaptureError("");
    try {
      const current = loadSettings();
      const image = captureFrame(video, current.camera.quality);
      if (!image) {
        setCaptureError("Unable to read camera frame.");
        return;
      }
      const preset =
        current.instructions.presets.find((item) => item.id === current.instructions.activeId) ??
        current.instructions.presets[0];
      const result = await captureWithFailover(current, {
        image,
        instruction: preset?.text ?? "",
        multiQuestion: current.multiQuestion,
        answerFormat: current.answerFormat,
      });
      if ("answer" in result) setAnswer(result.answer);
      else setCaptureError(result.error);
    } catch {
      setCaptureError("Capture failed.");
    } finally {
      busyRef.current = false;
      setCapturing(false);
    }
  }, [cameraStatus, startCamera]);

  const showCameraIssue = cameraStatus === "denied" || cameraStatus === "insecure" || cameraStatus === "unavailable";

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-background text-foreground">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-hidden={!preview}
        className={cn(
          "absolute inset-0 size-full object-cover transition-opacity duration-200 ease-out motion-reduce:transition-none",
          preview && cameraStatus === "ready" ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      />
      <header className="pointer-events-none relative z-20 flex items-center justify-between pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] sm:pt-[max(1.25rem,env(safe-area-inset-top))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))]">
        <Link
          href="/settings"
          aria-label="Settings"
          className={cn(
            buttonVariants({ variant: "outline", size: "icon" }),
            "pointer-events-auto size-11 rounded-none border-border bg-background/90 backdrop-blur-md hover:bg-muted"
          )}
        >
          <SettingsIcon className="size-5" aria-hidden="true" />
        </Link>
      </header>
      <main className="relative z-10 flex min-h-0 flex-1 overflow-y-auto px-5 pt-8 pb-40 [@media(max-height:560px)]:pt-4 [@media(max-height:560px)]:pb-28 sm:px-8 sm:pb-36">
        <div aria-live="polite" aria-atomic="true" className="m-auto w-full min-w-0 max-w-[46rem]">
          {shownCapture ? (
            captureError ? (
              <div
                className={cn(
                  "mx-auto flex w-fit max-w-full items-center gap-2.5 border border-border bg-card/95 px-4 py-3 text-sm font-medium text-foreground shadow-sm",
                  preview && "backdrop-blur-xl shadow-2xl"
                )}
              >
                <AlertCircle aria-hidden="true" className="size-4 shrink-0 text-destructive" />
                <span className="break-words">{captureError}</span>
              </div>
            ) : (
              <p
                className={cn(
                  "mx-auto w-fit max-w-full text-center leading-[1.35] font-medium tracking-[-0.015em] break-words whitespace-pre-wrap text-balance",
                  preview &&
                    "border border-border bg-background/92 px-6 py-5 shadow-2xl backdrop-blur-xl sm:px-8 sm:py-6"
                )}
                style={{ fontSize: textSizes[settings.display.textSize] }}
              >
                {answer}
              </p>
            )
          ) : (
            showCameraIssue && (
              <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-3 border border-border bg-card p-5 text-center">
                <CameraOff aria-hidden="true" className="size-5 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">{cameraError}</p>
                {cameraStatus === "denied" && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Grant camera access in your browser prompt or site settings to capture questions.
                  </p>
                )}
                {cameraStatus !== "insecure" && (
                  <Button
                    variant="outline"
                    onClick={() => void requestCamera()}
                    disabled={requestingCamera}
                    className="mt-1 h-11 w-full rounded-none px-4 text-sm font-medium"
                  >
                    {requestingCamera ? (
                      <>
                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                        Requesting
                      </>
                    ) : (
                      <>
                        <RotateCw aria-hidden="true" className="size-4" />
                        {cameraStatus === "denied" ? "Allow camera" : "Retry camera"}
                      </>
                    )}
                  </Button>
                )}
              </div>
            )
          )}
        </div>
      </main>
      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-background via-background/85 to-transparent pt-16 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] [@media(max-height:560px)]:pt-10 sm:pt-20 sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))]">
        <div className="pointer-events-auto mx-auto grid w-full max-w-md grid-cols-2 gap-3 sm:flex sm:w-auto sm:max-w-none sm:justify-center sm:gap-3">
          <Button
            variant="outline"
            aria-pressed={preview}
            onClick={() => setPreview((value) => !value)}
            className={cn(
              "h-14 w-full touch-manipulation rounded-none px-5 text-base font-medium backdrop-blur-md select-none [@media(max-height:560px)]:h-12 sm:w-auto sm:min-w-44",
              preview
                ? "border-foreground bg-foreground/10 text-foreground hover:bg-foreground/15 dark:bg-foreground/15 dark:hover:bg-foreground/20"
                : "border-border bg-background/90 hover:bg-muted"
            )}
          >
            {preview ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
            Preview
          </Button>
          <Button
            onClick={capture}
            disabled={capturing}
            aria-busy={capturing}
            className="h-14 w-full touch-manipulation rounded-none px-5 text-base font-semibold shadow-lg select-none [@media(max-height:560px)]:h-12 sm:w-auto sm:min-w-44"
          >
            {capturing ? (
              <>
                <Loader2 aria-hidden="true" className="size-5 animate-spin" />
                Reading
              </>
            ) : (
              <>
                <Camera aria-hidden="true" className="size-5" />
                Capture
              </>
            )}
          </Button>
        </div>
      </footer>
    </div>
  );
}
