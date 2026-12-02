import { AppEvents, renderWidget, useAPIEventListener, usePlugin, useTrackerPlugin } from '@remnote/plugin-sdk';
import { useEffect, useState } from 'react';
import { COUNTER_KEY, S_CARDS, S_ENABLED } from '../shared';

/** Kleine Anzeige in der Lern-Queue: "🎮 7/10" bis zur nächsten Spielpause. */
function QueueProgress() {
  const plugin = usePlugin();
  const enabled = useTrackerPlugin((p) => p.settings.getSetting<boolean>(S_ENABLED), []);
  const needed = useTrackerPlugin((p) => p.settings.getSetting<number>(S_CARDS), []) || 10;
  const [count, setCount] = useState(0);

  const refresh = async () => setCount((await plugin.storage.getLocal<number>(COUNTER_KEY)) ?? 0);
  useEffect(() => {
    refresh();
  }, []);
  useAPIEventListener(AppEvents.StorageLocalChange, COUNTER_KEY, refresh);
  useAPIEventListener(AppEvents.QueueCompleteCard, undefined, () => setTimeout(refresh, 400));

  if (enabled === false) return null;
  return (
    <div
      title="Richtig gewusste Karten bis zur nächsten Minigame-Pause"
      style={{
        fontSize: 12,
        fontWeight: 600,
        padding: '2px 8px',
        borderRadius: 999,
        background: 'rgba(17,138,178,0.12)',
        color: '#118ab2',
        whiteSpace: 'nowrap',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      🎮 {Math.min(count, needed)}/{needed}
    </div>
  );
}

renderWidget(QueueProgress);
