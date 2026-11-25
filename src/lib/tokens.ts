import { createHash, randomBytes } from "node:crypto";

export function generarToken() {
  return "er_" + randomBytes(24).toString("base64url");
}
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
