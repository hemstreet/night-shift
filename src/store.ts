// Keeps one save. It is written in this browser at once. If the page runs inside a Claude artifact, a copy also goes to
// the player's own storage there, so progress can follow them to another device. It works with either, and with neither.
//
//   const store = openStore('my-game');
//   store.get()              the newest save known right now, or null
//   store.set(data)          plain JSON, as often as you like. False if nothing can be stored right now
//   store.clear()            forget everything
//   store.flush()            send it to the player's storage now: when pausing, and when the page is hidden
//   store.onNewer = (data) => {}   a newer save has arrived from another device
//   store.where()            'account', 'browser' or 'nowhere', to tell the player

export type Where = 'account' | 'browser' | 'nowhere';

export interface Store<T> {
  get(): T | null;
  set(data: T): boolean;
  clear(): void;
  flush(): void;
  where(): Where;
  onNewer: ((data: T | null) => void) | null;
}

/** What is written in the browser. Existing players have saves like this, so its shape must stay the same. */
interface Box {
  /** When it was saved, in milliseconds. The newer of two saves wins. */
  at: number;
  data: unknown;
}

/** The player's own storage inside an artifact: one document, with the save in it as text. */
interface RemoteDocument {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(value: Record<string, unknown>): Promise<unknown>;
}

interface Database {
  doc(path: string): RemoteDocument;
}

interface User {
  id(): Promise<string | null>;
}

interface ArtifactHost {
  use(name: string): Promise<unknown>;
}

/** Characters. A longer save stays in the browser only. */
const LONGEST_SAVE = 200_000;
/** Milliseconds between a change and sending it, so many small changes go together. */
const SEND_DELAY = 6000;

const isBox = (value: unknown): value is Box =>
  !!value &&
  typeof value === 'object' &&
  Number.isFinite((value as Box).at) &&
  'data' in (value as Box);

export function openStore<T = unknown>(name: string): Store<T> {
  const key = `${name}.save`;
  let box: Box | null = null;
  let canUseBrowser = false;

  let remote: RemoteDocument | null = null;
  /** The copy in the player's storage has been read. Before that nothing may be written over it. */
  let isRemoteRead = false;
  let isSending = false;
  let lastSentAt = 0;
  let sendTimer = 0;

  try {
    localStorage.setItem(`${key}.test`, '1');
    localStorage.removeItem(`${key}.test`);
    canUseBrowser = true;
  } catch {
    // Storage is blocked. The game works without.
  }

  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (isBox(saved)) box = saved;
  } catch {
    // Damaged or blocked: the same as no save.
  }

  function writeToBrowser(): void {
    if (!canUseBrowser) return;
    try {
      localStorage.setItem(key, JSON.stringify(box));
    } catch {
      canUseBrowser = false;
    }
  }

  function sendLater(): void {
    if (!sendTimer) sendTimer = setTimeout(send, SEND_DELAY) as unknown as number;
  }

  async function send(): Promise<void> {
    clearTimeout(sendTimer);
    sendTimer = 0;
    if (!remote || !isRemoteRead || isSending) return;
    if (!box || box.at <= lastSentAt) return;
    const sending = box;
    const text = JSON.stringify(sending.data ?? null);
    if (text.length > LONGEST_SAVE) return;
    isSending = true;
    try {
      await remote.set({ at: sending.at, json: text });
      lastSentAt = sending.at;
    } catch {
      // Tried again below.
    }
    isSending = false;
    // It failed, or there was another change meanwhile.
    if (box.at > lastSentAt) sendLater();
  }

  function replace(data: unknown): void {
    // Always later than the save before, also if the clock of this device was put back.
    const at = Math.max(Date.now(), (box?.at ?? 0) + 1);
    box = { at, data };
    writeToBrowser();
    sendLater();
  }

  const store: Store<T> = {
    onNewer: null,
    get: () => (box ? (box.data as T | null) : null),
    set(data) {
      // A copy, because the game goes on changing its own.
      replace(JSON.parse(JSON.stringify(data)));
      return canUseBrowser || !!remote;
    },
    clear: () => replace(null),
    flush: () => void send(),
    where() {
      if (remote && isRemoteRead) return 'account';
      return canUseBrowser ? 'browser' : 'nowhere';
    },
  };

  /** Finds the player's own storage, if there is any, and takes over the save there if it is newer. */
  async function connect(): Promise<void> {
    const host = (globalThis as unknown as { claude?: ArtifactHost }).claude;
    if (!host?.use) return;
    const [database, user] = (await Promise.all([host.use('db'), host.use('user')])) as [
      Database | null,
      User | null,
    ];
    const id = database && user ? await user.id() : null;
    if (!database || !id) return;
    remote = database.doc(`data/users/${id}/${name.replace(/\W/g, '-')}`);
    const answer = await remote.get();
    const stored = answer.exists ? answer.data() : undefined;
    isRemoteRead = true;
    if (stored && typeof stored.json === 'string' && Number.isFinite(stored.at)) {
      lastSentAt = stored.at as number;
      if (!box || lastSentAt > box.at) {
        box = { at: lastSentAt, data: JSON.parse(stored.json) };
        writeToBrowser();
        store.onNewer?.(box.data as T | null);
      }
    }
    if (box && box.at > lastSentAt) sendLater();
  }

  connect().catch(() => {
    // The save in the browser is still there.
  });

  return store;
}
