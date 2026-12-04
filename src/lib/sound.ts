// lib/sound.ts
import type { SafetyLevel } from "./aviationConfig";

const ALERT_SOUND_PATH = "/sounds/awas.mp3";
let alertAudio: HTMLAudioElement | null = null;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!alertAudio) {
    alertAudio = new Audio(ALERT_SOUND_PATH);
    alertAudio.preload = "auto";
  }
  return alertAudio;
}

export function unlockAudio(): void {
  const audio = getAudio();
  if (!audio) return;
  audio.muted = true;
  audio
    .play()
    .then(() => {
      audio.pause();
      audio.currentTime = 0;
      audio.muted = false;
    })
    .catch(() => {
      audio.muted = false;
    });
}

export function playStatusAlert(level: SafetyLevel): void {
  const audio = getAudio();
  if (!audio) return;

  const volumeByLevel: Record<SafetyLevel, number> = {
    AMAN: 0.45,
    WASPADA: 0.7,
    SIAGA: 0.85,
    AWAS: 1.0,
  };

  audio.muted = false;
  audio.volume = volumeByLevel[level] ?? 0.8;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

export function playTestBeep(): void {
  const audio = getAudio();
  if (!audio) return;
  audio.muted = false;
  audio.volume = 0.5;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}
