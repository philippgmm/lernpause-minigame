import { renderWidget, usePlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { useEffect, useRef, useState } from 'react';
import { GAME_HEIGHT, GAME_WIDTH, Runner, type RunnerResult } from '../game/runner';
import { HIGHSCORE_KEY, S_SECONDS } from '../shared';

const PRAISE = [
  'Stark gelernt!',
  'Dein Gedächtnis läuft heiß!',
  'Zehn Treffer – Zeit zum Durchatmen.',
  'Pause verdient!',
  'Dein Hirn hat sich ein Spiel verdient.',
];

function MinigamePopup() {
  const plugin = usePlugin();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runnerRef = useRef<Runner | null>(null);
  const [cards, setCards] = useState<number | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [result, setResult] = useState<RunnerResult | null>(null);
  const [highscore, setHighscore] = useState<number>(0);
  const [newRecord, setNewRecord] = useState(false);
  const [praise] = useState(() => PRAISE[Math.floor(Math.random() * PRAISE.length)]);

  // Kontext + Einstellungen laden
  useEffect(() => {
    (async () => {
      const ctx = await plugin.widget.getWidgetContext<WidgetLocation.Popup>();
      setCards((ctx as any)?.contextData?.cards ?? 10);
      const s = Number(await plugin.settings.getSetting<number>(S_SECONDS));
      setSeconds(Number.isFinite(s) && s >= 10 ? Math.min(s, 600) : 60);
      setHighscore((await plugin.storage.getSynced<number>(HIGHSCORE_KEY)) ?? 0);
    })();
  }, []);

  // Spiel starten
  useEffect(() => {
    if (!canvasRef.current || seconds == null) return;
    const runner = new Runner(canvasRef.current, {
      seconds,
      onEnd: async (r) => {
        setResult(r);
        const old = (await plugin.storage.getSynced<number>(HIGHSCORE_KEY)) ?? 0;
        if (r.score > old) {
          await plugin.storage.setSynced(HIGHSCORE_KEY, r.score);
          setHighscore(r.score);
          setNewRecord(true);
        }
      },
    });
    runnerRef.current = runner;
    runner.start();
    canvasRef.current.focus();

    const isJumpKey = (e: KeyboardEvent) => [' ', 'ArrowUp', 'w', 'W'].includes(e.key);
    const down = (e: KeyboardEvent) => {
      if (isJumpKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) runner.press();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (isJumpKey(e)) {
        e.preventDefault();
        runner.release();
      }
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      runner.stop();
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [seconds]);

  // Nach dem Spiel: Enter = zurück zu den Karten
  useEffect(() => {
    if (!result) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [result]);

  const close = () => {
    runnerRef.current?.stop();
    plugin.widget.closePopup(true);
  };

  return (
    <div style={styles.wrap}>
      <div style={styles.header}>
        <div>
          <div style={styles.title}>🎮 {praise}</div>
          <div style={styles.sub}>
            {cards ?? 10} Karten richtig gewusst – jetzt {seconds ?? 60} Sekunden Pause.
          </div>
        </div>
        <button style={styles.skip} onClick={close} title="Spiel überspringen">
          Überspringen
        </button>
      </div>

      <div style={styles.stage}>
        <canvas
          ref={canvasRef}
          tabIndex={0}
          style={styles.canvas}
          onPointerDown={(e) => {
            e.preventDefault();
            canvasRef.current?.focus();
            runnerRef.current?.press();
          }}
          onPointerUp={() => runnerRef.current?.release()}
          onPointerLeave={() => runnerRef.current?.release()}
        />
        {result && (
          <div style={styles.overlay}>
            <div style={styles.card}>
              <div style={{ fontSize: 15, opacity: 0.7 }}>Zeit um!</div>
              <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.1 }}>{result.score}</div>
              <div style={{ fontSize: 14, margin: '4px 0 10px' }}>
                ⭐ {result.stars} Sterne · {result.distance} m · beste Combo ×{result.bestCombo}
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, color: newRecord ? '#06a77d' : '#555' }}>
                {newRecord ? '🏆 Neuer Highscore!' : `Highscore: ${highscore}`}
              </div>
              <button style={styles.back} onClick={close} autoFocus>
                Zurück zu den Karten ↵
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    padding: 16,
    fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
    color: '#073b4c',
    background: '#fff',
    borderRadius: 12,
  },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 20, fontWeight: 700 },
  sub: { fontSize: 13, opacity: 0.75 },
  skip: {
    fontSize: 12,
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    background: '#f8fafc',
    cursor: 'pointer',
    color: '#334155',
  },
  stage: { position: 'relative', width: '100%', aspectRatio: `${GAME_WIDTH} / ${GAME_HEIGHT}` },
  canvas: {
    width: '100%',
    height: '100%',
    display: 'block',
    borderRadius: 10,
    outline: 'none',
    cursor: 'pointer',
    touchAction: 'none',
    userSelect: 'none',
  },
  overlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(7,59,76,0.45)',
    borderRadius: 10,
  },
  card: {
    background: '#fff',
    borderRadius: 14,
    padding: '18px 28px',
    textAlign: 'center',
    boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
    minWidth: 260,
  },
  back: {
    marginTop: 14,
    fontSize: 15,
    fontWeight: 700,
    padding: '10px 18px',
    borderRadius: 10,
    border: 'none',
    background: '#118ab2',
    color: '#fff',
    cursor: 'pointer',
  },
};

renderWidget(MinigamePopup);
