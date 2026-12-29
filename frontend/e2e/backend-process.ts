import { type ChildProcess, spawn } from "node:child_process";
import { backendCommand, backendEnv, origin, repoRoot } from "./servers";

export class BackendProcess {
  private child: ChildProcess | undefined;
  private exited: Promise<void> | undefined;
  private exitedEarly: string | undefined;

  constructor(
    private readonly command: "sim" | "supervisor",
    private readonly port: number,
  ) {}

  async start(): Promise<void> {
    const child = spawn(backendCommand(this.command, this.port), {
      cwd: repoRoot,
      env: { ...process.env, ...backendEnv() },
      shell: true,
      detached: true,
      stdio: "ignore",
    });
    this.child = child;
    this.exitedEarly = undefined;
    this.exited = new Promise((resolve) => {
      child.once("exit", (code, signal) => {
        this.exitedEarly = `exited with code ${code} and signal ${signal}`;
        resolve();
      });
    });
    try {
      await this.untilHealthy();
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  pause(): void {
    this.signal("SIGSTOP");
  }

  async stop(): Promise<void> {
    if (!this.child) return;
    this.signal("SIGCONT");
    this.signal("SIGKILL");
    await this.exited;
    this.child = undefined;
  }

  private signal(signal: NodeJS.Signals): void {
    if (this.child?.pid === undefined) return;
    try {
      process.kill(-this.child.pid, signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }

  private async untilHealthy(): Promise<void> {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      if (this.exitedEarly) {
        throw new Error(`backend ${this.command} on port ${this.port} ${this.exitedEarly}`);
      }
      try {
        const response = await fetch(`${origin(this.port)}/healthz`);
        if (response.ok) return;
      } catch {
        // not listening yet
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`backend ${this.command} did not become healthy on port ${this.port}`);
  }
}
