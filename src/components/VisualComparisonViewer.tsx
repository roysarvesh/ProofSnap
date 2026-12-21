import React, { useState } from 'react';
import { Columns2, Flame, SlidersHorizontal, Eye } from 'lucide-react';
import type { DiffRegion } from '../types/domain';

interface VisualComparisonViewerProps {
  baselineUrl?: string;
  baselineLabel?: string;
  currentUrl: string;
  currentLabel?: string;
  heatmapUrl?: string;
  regions?: DiffRegion[];
  ssimScore?: number;
  alignmentStatus?: string;
}

export const VisualComparisonViewer: React.FC<VisualComparisonViewerProps> = ({
  baselineUrl,
  baselineLabel = 'Move-In / Baseline',
  currentUrl,
  currentLabel = 'Current Inspection',
  heatmapUrl,
  regions = [],
  ssimScore,
  alignmentStatus,
}) => {
  const [mode, setMode] = useState<'slider' | 'side_by_side' | 'heatmap'>(
    baselineUrl ? 'slider' : 'side_by_side',
  );
  const [sliderPos, setSliderPos] = useState(50);
  const [showRegions, setShowRegions] = useState(true);

  const renderRegionOverlays = () => {
    if (!showRegions || !regions || regions.length === 0) return null;
    return (
      <div className="pointer-events-none absolute inset-0">
        {regions.map((r, i) => (
          <div
            key={i}
            style={{
              left: `${r.x * 100}%`,
              top: `${r.y * 100}%`,
              width: `${r.w * 100}%`,
              height: `${r.h * 100}%`,
            }}
            className="absolute border-2 border-[#DC2626] bg-[#DC2626]/10 rounded-xs"
          >
            <span className="absolute -top-5 left-0 bg-[#0F1E36]/90 text-white text-[10px] font-mono px-1.5 py-0.5 rounded-xs whitespace-nowrap">
              R{i + 1} · {Math.round(r.intensity * 100)}%
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Mode Switcher Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg">
          {baselineUrl && (
            <button
              type="button"
              onClick={() => setMode('slider')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'slider' ? 'bg-white text-[#0F1E36] shadow-xs' : 'text-[#526071] hover:text-[#0F1E36]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Before / After Slider</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode('side_by_side')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'side_by_side' ? 'bg-white text-[#0F1E36] shadow-xs' : 'text-[#526071] hover:text-[#0F1E36]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Side by Side</span>
          </button>
          {heatmapUrl && (
            <button
              type="button"
              onClick={() => setMode('heatmap')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'heatmap' ? 'bg-white text-[#0F1E36] shadow-xs' : 'text-[#526071] hover:text-[#0F1E36]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Difference Heatmap</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-[#526071] font-mono tabular-nums">
          {typeof ssimScore === 'number' && <span>SSIM {ssimScore.toFixed(3)}</span>}
          {alignmentStatus && (
            <>
              <span aria-hidden="true">·</span>
              <span>Alignment: {alignmentStatus}</span>
            </>
          )}
          {regions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRegions((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-sans font-medium text-[#0F1E36] hover:text-[#157F56] cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showRegions ? 'Hide Regions' : 'Show Regions'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Viewport */}
      {mode === 'slider' && baselineUrl ? (
        <div className="relative w-full aspect-[4/3] max-h-[460px] rounded-xl overflow-hidden border border-[#E6E3DC] bg-[#141E30] select-none">
          {/* Current (After) Base Layer */}
          <img
            src={currentUrl}
            alt={currentLabel}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          {renderRegionOverlays()}

          {/* Baseline (Before) Clipped Layer */}
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
          >
            <img
              src={baselineUrl}
              alt={baselineLabel}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          </div>

          {/* Divider Line & Handle */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-sm"
            style={{ left: `${sliderPos}%` }}
          >
            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-[#0F1E36] border-2 border-white text-white flex items-center justify-center text-[10px] font-mono shadow-md">
              ↔
            </div>
          </div>

          {/* Accessible Range Input Overlay */}
          <input
            type="range"
            min={0}
            max={100}
            value={sliderPos}
            aria-label="Slide to compare baseline and current inspection images"
            onChange={(e) => setSliderPos(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
          />

          {/* Measured Scrim Labels */}
          <div className="pointer-events-none absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-4 py-3 flex items-center justify-between text-xs text-white">
            <span>{baselineLabel}</span>
            <span>{currentLabel}</span>
          </div>
        </div>
      ) : mode === 'heatmap' && heatmapUrl ? (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-[#E6E3DC] bg-[#141E30]">
            <img
              src={currentUrl}
              alt={currentLabel}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            {renderRegionOverlays()}
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 text-xs text-white">
              {currentLabel} with Highlighted Regions
            </div>
          </div>
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-[#E6E3DC] bg-[#141E30]">
            <img
              src={heatmapUrl}
              alt="Structural difference heatmap visualization"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 text-xs text-white">
              Luminance-Normalized SSIM Difference Heatmap
            </div>
          </div>
        </div>
      ) : (
        <div className={`grid gap-4 ${baselineUrl ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
          {baselineUrl && (
            <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-[#E6E3DC] bg-[#141E30]">
              <img
                src={baselineUrl}
                alt={baselineLabel}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 text-xs text-white">
                {baselineLabel}
              </div>
            </div>
          )}
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden border border-[#E6E3DC] bg-[#141E30]">
            <img
              src={currentUrl}
              alt={currentLabel}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            {renderRegionOverlays()}
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 text-xs text-white">
              {currentLabel}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
