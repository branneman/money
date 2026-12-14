// A client for the Chrome DevTools Protocol over the WebSocket Node ships: commands with their
// replies, and waiting for an event. Just enough for the demo's recorder, so it needs no
// browser-automation library (docs/demo.md).

export type Cdp = {
  send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  // Resolves with the next event of that name. Ask before doing what causes it.
  next: (method: string, timeoutMs: number) => Promise<Record<string, unknown>>;
  close: () => void;
};

type Pending = {
  readonly method: string;
  readonly resolve: (result: Record<string, unknown>) => void;
  readonly reject: (error: Error) => void;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const connectCdp = async (url: string): Promise<Cdp> => {
  const socket = new WebSocket(url);
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve(), { once: true });
    socket.addEventListener("error", () => reject(new Error(`could not connect to ${url}`)), {
      once: true,
    });
  });

  let nextId = 1;
  const pending = new Map<number, Pending>();
  const waiting = new Map<string, ((params: Record<string, unknown>) => void)[]>();

  socket.addEventListener("message", (event) => {
    const message: unknown = JSON.parse(String(event.data));
    if (!isRecord(message)) throw new Error("the browser sent a message that is not an object");
    if (typeof message.id === "number") {
      const call = pending.get(message.id);
      if (call === undefined) throw new Error(`a reply to no command: ${message.id}`);
      pending.delete(message.id);
      if (isRecord(message.error)) {
        call.reject(new Error(`${call.method}: ${String(message.error.message)}`));
      } else {
        call.resolve(isRecord(message.result) ? message.result : {});
      }
      return;
    }
    if (typeof message.method !== "string") return;
    const waiters = waiting.get(message.method);
    if (waiters === undefined) return;
    waiting.delete(message.method);
    const params = isRecord(message.params) ? message.params : {};
    for (const waiter of waiters) waiter(params);
  });

  socket.addEventListener("close", () => {
    for (const call of pending.values()) {
      call.reject(new Error(`the browser closed the connection during ${call.method}`));
    }
    pending.clear();
  });

  const send: Cdp["send"] = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { method, resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  const next: Cdp["next"] = (method, timeoutMs) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`no ${method} within ${timeoutMs} ms`)),
        timeoutMs,
      );
      const waiters = waiting.get(method) ?? [];
      waiters.push((params) => {
        clearTimeout(timer);
        resolve(params);
      });
      waiting.set(method, waiters);
    });

  return { send, next, close: () => socket.close() };
};
