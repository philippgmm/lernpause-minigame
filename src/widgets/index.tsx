import {
  AppEvents,
  declareIndexPlugin,
  QueueInteractionScore,
  type ReactRNPlugin,
  WidgetLocation,
} from '@remnote/plugin-sdk';
import '../style.css';
import '../index.css';

import {
  COUNTER_KEY,
  POPUP_WIDGET,
  S_CARDS,
  S_COUNT_HARD,
  S_ENABLED,
  S_SECONDS,
} from '../shared';

let counter = 0;
let popupOpen = false;

async function getNumber(plugin: ReactRNPlugin, id: string, fallback: number) {
  const v = Number(await plugin.settings.getSetting<number>(id));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

/** Bewertung der gerade beantworteten Karte ermitteln. */
async function resolveScore(plugin: ReactRNPlugin, data: any): Promise<QueueInteractionScore | undefined> {
  if (typeof data?.score === 'number') return data.score;
  // data.score ist laut SDK optional -> Fallback: letzter Eintrag der Wiederholungs-Historie
  const card = await plugin.card.findOne(data.cardId);
  const history = card?.repetitionHistory ?? [];
  const last = history[history.length - 1];
  return last?.score;
}

async function isRemembered(plugin: ReactRNPlugin, score: QueueInteractionScore | undefined) {
  if (score === QueueInteractionScore.GOOD || score === QueueInteractionScore.EASY) return true;
  if (score === QueueInteractionScore.HARD) return !!(await plugin.settings.getSetting<boolean>(S_COUNT_HARD));
  return false; // Vergessen, zu früh, Reset usw. zählen nicht
}

async function openGame(plugin: ReactRNPlugin, cards: number) {
  if (popupOpen) return;
  popupOpen = true;
  try {
    await plugin.widget.openPopup(POPUP_WIDGET, { cards }, false);
  } finally {
    // Popup schließt sich selbst; kurze Sperre verhindert Doppel-Öffnen
    setTimeout(() => (popupOpen = false), 1500);
  }
}

async function onActivate(plugin: ReactRNPlugin) {
  await plugin.settings.registerBooleanSetting({
    id: S_ENABLED,
    title: 'Minigame-Pausen aktiv',
    defaultValue: true,
  });
  await plugin.settings.registerNumberSetting({
    id: S_CARDS,
    title: 'Gewusste Karten bis zur Spielpause',
    defaultValue: 10,
  });
  await plugin.settings.registerBooleanSetting({
    id: S_COUNT_HARD,
    title: '„Schwer“ zählt auch als gewusst (sonst nur „Gut“ und „Leicht“)',
    defaultValue: false,
  });
  await plugin.settings.registerNumberSetting({
    id: S_SECONDS,
    title: 'Spieldauer in Sekunden',
    defaultValue: 60,
  });

  counter = (await plugin.storage.getLocal<number>(COUNTER_KEY)) ?? 0;

  await plugin.app.registerWidget(POPUP_WIDGET, WidgetLocation.Popup, {
    dimensions: { width: 760, height: 'auto' },
  });
  await plugin.app.registerWidget('queue_progress', WidgetLocation.QueueToolbar, {
    dimensions: { width: 'auto', height: 'auto' },
  });

  plugin.event.addListener(AppEvents.QueueCompleteCard, undefined, async (data: any) => {
    try {
      if (!data?.cardId) return;
      if (!(await plugin.settings.getSetting<boolean>(S_ENABLED))) return;
      const score = await resolveScore(plugin, data);
      if (!(await isRemembered(plugin, score))) return;

      const needed = await getNumber(plugin, S_CARDS, 10);
      counter += 1;
      if (counter >= needed) {
        counter = 0;
        await plugin.storage.setLocal(COUNTER_KEY, counter);
        await openGame(plugin, needed);
      } else {
        await plugin.storage.setLocal(COUNTER_KEY, counter);
      }
    } catch (e) {
      console.warn('[Minigame] Fehler beim Zählen:', e);
    }
  });

  await plugin.app.registerCommand({
    id: 'minigame-play-now',
    name: 'Minigame: Jetzt spielen',
    action: async () => openGame(plugin, await getNumber(plugin, S_CARDS, 10)),
  });
  await plugin.app.registerCommand({
    id: 'minigame-reset-counter',
    name: 'Minigame: Zähler zurücksetzen',
    action: async () => {
      counter = 0;
      await plugin.storage.setLocal(COUNTER_KEY, 0);
      await plugin.app.toast('Minigame-Zähler auf 0 gesetzt.');
    },
  });
}

async function onDeactivate(_: ReactRNPlugin) {}

declareIndexPlugin(onActivate, onDeactivate);
