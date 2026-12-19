import type { HotkeyActionId, ImagePresetId } from '../../types/studio';
import type { IMAGE_PRESET_OPTIONS } from '../../utils/defaultState';
import type {
  classifyPerformanceLoad,
  evaluateAudioCapturePlan,
  evaluateFrameGenPlan,
} from '../../utils/studioLogic';
import type { StudioInspectorSidebarProps } from '../StudioInspectorSidebar';

/** Tudo que os painéis do inspetor precisam: props do sidebar + valores derivados dele. */
export type InspectorPanelContext = StudioInspectorSidebarProps & {
  newProfileName: string;
  setNewProfileName: (v: string) => void;
  recordingHotkeyAction: HotkeyActionId | null;
  setRecordingHotkeyAction: (v: HotkeyActionId | null) => void;
  hotkeyNotice: string | null;
  setHotkeyNotice: (v: string | null) => void;
  frameGenPlan: ReturnType<typeof evaluateFrameGenPlan>;
  audioPlan: ReturnType<typeof evaluateAudioCapturePlan>;
  isCaptureActive: boolean;
  effectivePreviewTargetFps: number;
  load: ReturnType<typeof classifyPerformanceLoad>;
  hostMetrics: boolean;
  cpuLabel: string;
  memLabel: string;
  badgeTone: string;
  cpuBarTone: string;
  memBarTone: string;
  sparklinePoints: string;
  applyPreset: (presetId: Exclude<ImagePresetId, 'custom'>) => void;
  activePresetMeta: (typeof IMAGE_PRESET_OPTIONS)[number] | null;
};
