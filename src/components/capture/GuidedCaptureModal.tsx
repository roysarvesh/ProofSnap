import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Upload,
  X,
} from 'lucide-react';
import type { CaptureMethod, InspectionImage, Room } from '../../types/domain';

interface GuidedCaptureModalProps {
  open: boolean;
  onClose: () => void;
  propertyName: string;
  inspectionTitle: string;
  rooms: Room[];
  initialRoomId?: string;
  baselineImages: InspectionImage[];
  existingImages: InspectionImage[];
  onCaptureFile: (params: {
    file: File;
    roomId: string;
    surfaceTag: string;
    viewpointLabel: string;
    captureMethod: CaptureMethod;
  }) => Promise<void>;
}

export const GuidedCaptureModal: React.FC<GuidedCaptureModalProps> = ({
  open,
  onClose,
  propertyName,
  inspectionTitle,
  rooms,
  initialRoomId,
  baselineImages,
  existingImages,
  onCaptureFile,
}) => {
  const [roomIndex, setRoomIndex] = useState(0);
  const [surfaceTag, setSurfaceTag] = useState('Walls');
  const [ghostEnabled, setGhostEnabled] = useState(true);
  const [ghostOpacity, setGhostOpacity] = useState(30); // Default 30% ghost-alignment overlay
  const [showGrid, setShowGrid] = useState(true);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [flashOk, setFlashOk] = useState<string | null>(null);
  const [capturedCountThisSession, setCapturedCountThisSession] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Sync starting room whenever modal opens
  useEffect(() => {
    if (!open) return;
    const idx = initialRoomId ? rooms.findIndex((r) => r.id === initialRoomId) : 0;
    const safeIdx = idx >= 0 ? idx : 0;
    setRoomIndex(safeIdx);
    const firstSurface = rooms[safeIdx]?.checklistItems[0] || 'Walls';
    setSurfaceTag(firstSurface);
    setFlashOk(null);
    setCapturedCountThisSession(0);
  }, [open, initialRoomId, rooms]);

  const activeRoom = rooms[roomIndex] || rooms[0] || null;

  // Update default surface when stepping between rooms
  useEffect(() => {
    if (activeRoom && activeRoom.checklistItems.length > 0) {
      setSurfaceTag(activeRoom.checklistItems[0]);
    }
  }, [activeRoom?.id]);

  // Match the closest Move-In baseline photo for the current room & surface
  const matchedBaseline = useMemo(() => {
    if (!activeRoom) return null;
    const roomBaselines = baselineImages.filter((im) => im.roomId === activeRoom.id);
    if (roomBaselines.length === 0) return null;
    const surfaceMatch = roomBaselines.find(
      (im) =>
        im.surfaceTag.toLowerCase().includes(surfaceTag.toLowerCase()) ||
        surfaceTag.toLowerCase().includes(im.surfaceTag.toLowerCase()),
    );
    return surfaceMatch || roomBaselines[0];
  }, [activeRoom, baselineImages, surfaceTag]);

  // Start rear camera automatically when modal opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const startStream = async () => {
      setCameraError(null);
      setCameraReady(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live rear camera is unavailable in this browser. Use the button below to upload a photo directly into this guided step.',
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera access was declined or no camera hardware is connected. You can still complete every room step with the device file picker below.',
          );
        }
      }
    };

    void startStream();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraReady(false);
    };
  }, [open]);

  if (!open || !activeRoom) return null;

  const roomPhotoCount = existingImages.filter((im) => im.roomId === activeRoom.id).length;
  const totalRoomsCovered = rooms.filter((r) =>
    existingImages.some((im) => im.roomId === r.id),
  ).length;
  const progressPct = rooms.length > 0 ? Math.round((totalRoomsCovered / rooms.length) * 100) : 0;

  const handleCaptureShutter = async () => {
    if (!videoRef.current || !cameraReady || capturing) return;
    setCapturing(true);
    setFlashOk(null);
    try {
      const video = videoRef.current;
      const w = video.videoWidth || 1280;
      const h = video.videoHeight || 960;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to initialize camera canvas.');
      ctx.drawImage(video, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
      );
      if (!blob) throw new Error('Unable to encode camera snapshot.');
      const file = new File(
        [blob],
        `guided_${activeRoom.name.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}.jpg`,
        { type: 'image/jpeg' },
      );
      await onCaptureFile({
        file,
        roomId: activeRoom.id,
        surfaceTag,
        viewpointLabel: matchedBaseline
          ? `Ghost-Aligned (${ghostOpacity}%) — ${matchedBaseline.viewpointLabel}`
          : `Guided Capture — ${surfaceTag}`,
        captureMethod: 'in_app_camera',
      });
      setCapturedCountThisSession((c) => c + 1);
      setFlashOk(`Captured ${activeRoom.name} · ${surfaceTag} (SHA-256 sealed)`);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Unable to capture frame.');
    } finally {
      setCapturing(false);
    }
  };

  const handleFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || capturing) return;
    setCapturing(true);
    setFlashOk(null);
    setCameraError(null);
    try {
      await onCaptureFile({
        file,
        roomId: activeRoom.id,
        surfaceTag,
        viewpointLabel: matchedBaseline
          ? `Guided Match — ${matchedBaseline.viewpointLabel}`
          : `Guided Capture — ${surfaceTag}`,
        captureMethod: 'in_app_camera',
      });
      setCapturedCountThisSession((c) => c + 1);
      setFlashOk(`Saved ${activeRoom.name} · ${surfaceTag} (SHA-256 sealed)`);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setCapturing(false);
      if (fallbackInputRef.current) fallbackInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050507] text-[#F5F3EE] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="60-Second Guided Camera Capture Mode"
    >
      {/* Top Studio Bar */}
      <header className="px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#0A0A0E] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#D6B26E] shrink-0" />
            <h2 className="text-sm font-semibold text-[#F5F3EE] truncate">
              Guided Capture · {activeRoom.name}
            </h2>
            <span className="text-[11px] font-mono text-[#D6B26E] tabular-nums shrink-0">
              Room {roomIndex + 1}/{rooms.length}
            </span>
          </div>
          <p className="text-[11px] text-[#9C9992] truncate mt-0.5">
            {propertyName} · {inspectionTitle} · {totalRoomsCovered}/{rooms.length} rooms covered (
            {progressPct}%)
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E5E2DA] bg-[#16161D] border border-white/15 hover:bg-[#22222C] rounded-lg cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Done ({capturedCountThisSession})</span>
        </button>
      </header>

      {/* Guided Room Stepper + Surface Selector */}
      <div className="px-4 sm:px-6 py-2.5 bg-[#0D0D12] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={roomIndex === 0}
            onClick={() => setRoomIndex((i) => Math.max(0, i - 1))}
            className="p-1.5 rounded-lg bg-[#181821] border border-white/10 disabled:opacity-35 hover:bg-[#22222E] cursor-pointer"
            aria-label="Previous room"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[60vw]">
            {rooms.map((room, idx) => {
              const count = existingImages.filter((im) => im.roomId === room.id).length;
              const active = idx === roomIndex;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setRoomIndex(idx)}
                  className={`px-2.5 py-1 text-xs rounded-md border whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#D6B26E] text-[#070709] border-[#D6B26E] font-semibold'
                      : 'bg-[#15151C] text-[#B8B5AD] border-white/10 hover:text-white'
                  }`}
                >
                  {room.name} ({count})
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={roomIndex >= rooms.length - 1}
            onClick={() => setRoomIndex((i) => Math.min(rooms.length - 1, i + 1))}
            className="p-1.5 rounded-lg bg-[#181821] border border-white/10 disabled:opacity-35 hover:bg-[#22222E] cursor-pointer"
            aria-label="Next room"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="guided-surface" className="text-[11px] text-[#9C9992]">
            Surface:
          </label>
          <select
            id="guided-surface"
            value={surfaceTag}
            onChange={(e) => setSurfaceTag(e.target.value)}
            className="px-2.5 py-1 text-xs bg-[#171720] border border-white/15 text-[#F5F3EE] rounded-lg"
          >
            {activeRoom.checklistItems.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
            <option value="Full Room Overview">Full Room Overview</option>
            <option value="Close-up Detail">Close-up Detail</option>
          </select>
        </div>
      </div>

      {/* Main Viewfinder Stage with 30% Ghost-Alignment Overlay */}
      <div className="flex-1 relative overflow-hidden bg-black flex items-center justify-center">
        {/* Live Camera Video */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-contain ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* 30% Ghost-Alignment Overlay of Move-In Baseline */}
        {matchedBaseline && ghostEnabled && (
          <img
            src={matchedBaseline.fileUrl}
            alt="Move-in baseline ghost alignment overlay"
            referrerPolicy="no-referrer"
            style={{ opacity: ghostOpacity / 100 }}
            className="pointer-events-none absolute inset-0 w-full h-full object-contain select-none transition-opacity duration-150"
          />
        )}

        {/* Rule-of-Thirds & Center Alignment Crosshair */}
        {showGrid && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 border border-[#D6B26E]/60 rounded-full" />
          </div>
        )}

        {/* Fallback Card when camera is unavailable on desktop/sandbox */}
        {!cameraReady && (
          <div className="relative z-10 max-w-md mx-4 p-5 rounded-xl bg-[#0D0D12]/92 border border-white/15 text-center space-y-3 backdrop-blur-md">
            <p className="text-sm font-semibold text-[#F5F3EE]">
              {cameraError ? 'Camera Not Active — Device Upload Ready' : 'Starting Rear Camera…'}
            </p>
            <p className="text-xs text-[#A3A09A] leading-relaxed">
              {cameraError ||
                'Align your frame with the 30% move-in baseline ghost overlay to guarantee accurate before-and-after SSIM matching.'}
            </p>
            {matchedBaseline && (
              <div className="rounded-lg overflow-hidden border border-[#D6B26E]/35 bg-black">
                <img
                  src={matchedBaseline.fileUrl}
                  alt="Baseline angle reference"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-44 object-cover opacity-85"
                />
                <p className="px-3 py-1.5 text-[11px] font-mono text-[#D6B26E] bg-[#121218]">
                  Match this angle: {matchedBaseline.surfaceTag} · {matchedBaseline.viewpointLabel}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Top-Left Baseline Match Status Strip */}
        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="px-3 py-1.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-mono text-[#E5E2DA] backdrop-blur-sm">
            {matchedBaseline ? (
              <span>
                GHOST OVERLAY: <strong className="text-[#D6B26E]">{ghostEnabled ? `${ghostOpacity}%` : 'OFF'}</strong> · Matching Move-In ({matchedBaseline.surfaceTag})
              </span>
            ) : (
              <span>BASELINE CAPTURE · No prior move-in photo for {activeRoom.name} yet</span>
            )}
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-black/75 border border-white/15 text-[11px] font-mono text-[#A3A09A] tabular-nums backdrop-blur-sm">
            {roomPhotoCount} saved in {activeRoom.name}
          </div>
        </div>

        {/* Capture Confirmation Toast */}
        {flashOk && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg bg-[#064E3B] border border-[#34D399]/50 text-xs text-white font-medium inline-flex items-center gap-2 shadow-lg">
            <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
            <span>{flashOk}</span>
          </div>
        )}
      </div>

      {/* Bottom Controls: Ghost Opacity Slider + Shutter + Device Fallback */}
      <footer className="px-4 sm:px-6 py-4 bg-[#0A0A0E] border-t border-white/10 space-y-3">
        {/* Ghost Overlay & Crosshair Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            {matchedBaseline && (
              <>
                <button
                  type="button"
                  onClick={() => setGhostEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                    ghostEnabled
                      ? 'bg-[#201C12] border-[#D6B26E]/50 text-[#D6B26E]'
                      : 'bg-[#15151C] border-white/15 text-[#A3A09A]'
                  }`}
                >
                  {ghostEnabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>Ghost Overlay</span>
                </button>
                <div className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[#9C9992]" />
                  <input
                    type="range"
                    min={0}
                    max={70}
                    step={5}
                    value={ghostOpacity}
                    onChange={(e) => {
                      setGhostOpacity(Number(e.target.value));
                      if (!ghostEnabled) setGhostEnabled(true);
                    }}
                    aria-label="Ghost overlay opacity"
                    className="w-24 sm:w-32 accent-[#D6B26E]"
                  />
                  <span className="text-xs font-mono tabular-nums text-[#D6B26E] w-9">
                    {ghostOpacity}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGhostEnabled(true);
                    setGhostOpacity(30);
                  }}
                  className="px-2 py-1 text-[11px] font-mono rounded bg-[#16161E] border border-white/10 text-[#C8C5BD] hover:text-white cursor-pointer"
                >
                  30%
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                showGrid
                  ? 'bg-[#1A1A24] border-white/25 text-white'
                  : 'bg-[#14141A] border-white/10 text-[#8E8B84]'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>
          </div>

          {/* Shutter & Fallback Upload Actions */}
          <div className="flex items-center gap-2.5">
            <input
              ref={fallbackInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handleFallbackFile}
              className="hidden"
              id="guided-capture-fallback-file"
            />
            <label
              htmlFor="guided-capture-fallback-file"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#E5E2DA] bg-[#181821] border border-white/15 hover:bg-[#232330] rounded-lg cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{capturing ? 'Saving…' : 'Upload Photo'}</span>
            </label>

            {cameraReady && (
              <button
                type="button"
                disabled={capturing}
                onClick={handleCaptureShutter}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#070709] bg-[#D6B26E] hover:bg-[#E5C585] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{capturing ? 'Sealing…' : 'Snap & Seal Frame'}</span>
              </button>
            )}

            {roomIndex < rooms.length - 1 && (
              <button
                type="button"
                onClick={() => setRoomIndex((i) => Math.min(rooms.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-medium text-[#D6B26E] border border-[#D6B26E]/40 hover:bg-[#D6B26E]/10 rounded-lg cursor-pointer"
              >
                <span>Next Room</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
