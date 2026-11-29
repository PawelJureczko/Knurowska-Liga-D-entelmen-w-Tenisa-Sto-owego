import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
const encoder = new TextEncoder();
const ITERATIONS = 600_000;
export function secretEqual(a: string, b: string): boolean {
  const aa = encoder.encode(a),
    bb = encoder.encode(b);
  let diff = aa.length ^ bb.length;
  for (let i = 0; i < Math.max(aa.length, bb.length); i++)
    diff |= (aa[i] || 0) ^ (bb[i] || 0);
  return diff === 0;
}
export function validatePassword(
  password: unknown,
): asserts password is string {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Error(
      "Hasło musi mieć od 12 do 128 znaków. Może być długą frazą.",
    );
}
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await pbkdf2Async(sha256, password, salt, {
    c: ITERATIONS,
    dkLen: 32,
    asyncTick: 10,
  });
  return `pbkdf2-sha256$${ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(key)}`;
}
export async function verifyPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  const [algorithm, count, salt, hash] = encoded.split("$");
  if (
    algorithm !== "pbkdf2-sha256" ||
    Number(count) !== ITERATIONS ||
    !salt ||
    !hash
  )
    return false;
  const key = await pbkdf2Async(sha256, password, hexToBytes(salt), {
    c: ITERATIONS,
    dkLen: 32,
    asyncTick: 10,
  });
  return secretEqual(bytesToHex(key), hash);
}
export async function digest(value: string): Promise<string> {
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  );
}
export function randomToken(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}
