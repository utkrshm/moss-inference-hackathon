export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  static reset() {
    FakeWebSocket.instances = [];
  }

  static liveSockets(): FakeWebSocket[] {
    return FakeWebSocket.instances.filter((socket) => socket.readyState < 2);
  }

  static live(path: string): FakeWebSocket {
    const matches = FakeWebSocket.liveSockets().filter(
      (socket) => new URL(socket.url).pathname === path,
    );
    const latest = matches.at(-1);
    if (!latest) throw new Error(`no live socket for ${path}`);
    return latest;
  }

  readonly url: string;
  readyState = 0;
  closeCalls = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string | URL) {
    this.url = String(url);
    FakeWebSocket.instances.push(this);
  }

  close() {
    this.closeCalls += 1;
    this.readyState = 3;
  }

  open() {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }

  receive(data: unknown) {
    const text = typeof data === "string" ? data : JSON.stringify(data);
    this.onmessage?.(new MessageEvent("message", { data: text }));
  }

  receiveBinary() {
    this.onmessage?.(new MessageEvent("message", { data: new ArrayBuffer(4) }));
  }

  fail() {
    this.onerror?.(new Event("error"));
  }

  serverClose(code = 1006) {
    this.readyState = 3;
    this.onclose?.(new CloseEvent("close", { code }));
  }
}
