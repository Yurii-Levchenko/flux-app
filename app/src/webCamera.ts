// Камера у вебі (мобільний Chrome/Safari): expo-camera відкриває потік без вимог до роздільності — браузер дає
// 640×480 і дрібний текст картки розмитий. Тут — прямий доступ до MediaStreamTrack: більша роздільність,
// безперервний автофокус і фокус у точку дотику (де браузер це підтримує; інакше тихо нічого не робимо).
import { Platform } from "react-native";

type Caps = { focusMode?: string[]; width?: { max?: number }; height?: { max?: number } };

function track(): MediaStreamTrack | null {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  const stream = document.querySelector("video")?.srcObject;
  return typeof MediaStream !== "undefined" && stream instanceof MediaStream ? stream.getVideoTracks()[0] ?? null : null;
}

function caps(t: MediaStreamTrack): Caps {
  return (t.getCapabilities?.() ?? {}) as Caps;
}

async function apply(t: MediaStreamTrack, constraints: Record<string, unknown>): Promise<void> {
  await t.applyConstraints(constraints as MediaTrackConstraints).catch(() => undefined);
}

/** Після старту камери: до 1920×1080 і безперервний автофокус. */
export async function tuneWebCamera(): Promise<void> {
  const t = track();
  if (!t) return;
  const c = caps(t);
  if (c.width?.max && c.height?.max) {
    // Камера телефона в портреті все одно віддає альбомний кадр — просимо альбомну роздільність.
    await apply(t, { width: { ideal: Math.min(1920, c.width.max) }, height: { ideal: Math.min(1080, c.height.max) } });
  }
  if (c.focusMode?.includes("continuous")) await apply(t, { advanced: [{ focusMode: "continuous" }] });
}

/** Фокус у точку (x, y — частки ширини й висоти кадру, 0…1). */
export async function focusWebCameraAt(x: number, y: number): Promise<void> {
  const t = track();
  const modes = t ? caps(t).focusMode : undefined;
  if (!t || !modes?.length) return;
  const point = navigator.mediaDevices?.getSupportedConstraints?.() as Record<string, boolean> | undefined;
  const pointsOfInterest = point?.pointsOfInterest ? [{ x, y }] : undefined;
  if (modes.includes("single-shot")) {
    await apply(t, { advanced: [{ focusMode: "single-shot", ...(pointsOfInterest && { pointsOfInterest }) }] });
    // Після наведення повертаємо безперервний фокус, щоб не «застрягти», коли рука зрушить.
    if (modes.includes("continuous")) setTimeout(() => apply(t, { advanced: [{ focusMode: "continuous" }] }), 2000);
  } else if (modes.includes("continuous")) {
    // Перемикання режиму змушує камеру перефокусуватись.
    await apply(t, { advanced: [{ focusMode: modes.includes("manual") ? "manual" : "continuous" }] });
    await apply(t, { advanced: [{ focusMode: "continuous", ...(pointsOfInterest && { pointsOfInterest }) }] });
  }
}
