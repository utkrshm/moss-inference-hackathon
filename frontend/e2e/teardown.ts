import { rmSync } from "node:fs";
import { databaseDir } from "./servers";

export default function teardown() {
  rmSync(databaseDir, { recursive: true, force: true });
}
