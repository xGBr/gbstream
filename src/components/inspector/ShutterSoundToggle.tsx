import React, { useState } from 'react';
import { Camera } from 'lucide-react';
import {
  isShutterSoundEnabled,
  playShutterSound,
  setShutterSoundEnabled,
} from '../../utils/shutter';
import { SwitchControl } from './controls';

/** Liga e desliga o som de câmera ao tirar um print (o efeito visual sempre aparece). */
export const ShutterSoundToggle: React.FC = () => {
  const [enabled, setEnabled] = useState(isShutterSoundEnabled);

  const toggle = () => {
    const next = !enabled;
    setShutterSoundEnabled(next);
    setEnabled(next);
    if (next) playShutterSound(); // deixa a pessoa ouvir como é
  };

  return (
    <div
      data-testid="shutter-sound-section"
      className="rounded-xl bg-[#0B1018] border border-white/[0.08] p-3 space-y-1.5"
    >
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
        <Camera className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
        Aviso de print
      </span>
      <SwitchControl
        checked={enabled}
        onChange={toggle}
        label="Som de câmera ao tirar um print"
        testId="shutter-sound-toggle"
      />
      <p className="text-[10px] text-zinc-400 leading-relaxed">
        Ao tirar um print a imagem pisca com uma borda iluminada. O som é opcional.
      </p>
    </div>
  );
};
