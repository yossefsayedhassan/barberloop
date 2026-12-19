'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

export type CameraState = 'idle' | 'starting' | 'live' | 'denied' | 'unsupported';

/**
 * Rear-camera QR reader that works in iPhone Safari (no BarcodeDetector there):
 * getUserMedia → <video playsInline> → canvas → jsQR, ~8 frames/sec to save battery.
 */
export function useQrCamera(onCode: (text: string) => void, active: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const cb = useRef(onCode);
  cb.current = onCode;
  const [state, setState] = useState<CameraState>('idle');
  const [torch, setTorch] = useState<boolean | null>(null);

  const stop = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return setState('unsupported');
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      v.setAttribute('playsinline', 'true');
      await v.play();
      const caps = (stream.getVideoTracks()[0].getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorch(caps.torch ? false : null);
      setState('live');
      canvasRef.current ??= document.createElement('canvas');
      timer.current = window.setInterval(() => {
        if (!v.videoWidth) return;
        const c = canvasRef.current!;
        const scale = Math.min(1, 640 / v.videoWidth);
        c.width = v.videoWidth * scale;
        c.height = v.videoHeight * scale;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (hit?.data) cb.current(hit.data);
      }, 125);
    } catch {
      setState('denied');
    }
  }, []);

  useEffect(() => {
    if (active) start();
    else stop();
    return stop;
  }, [active, start, stop]);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).catch(() => {});
    setTorch(!torch);
  }, [torch]);

  return { videoRef, state, torch, toggleTorch, retry: start };
}
