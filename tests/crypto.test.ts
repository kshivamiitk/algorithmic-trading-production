import assert from "node:assert/strict";
import test from "node:test";
import { decryptSecret, encryptSecret, hmacSha256Hex, timingSafeEqualHex } from "../lib/crypto.ts";
import { verifyRazorpaySubscriptionPayment } from "../lib/razorpay.ts";

test("encrypts and decrypts broker secrets", async () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const encrypted = await encryptSecret("sensitive-token", key);
  assert.notEqual(encrypted.ciphertext, "sensitive-token");
  assert.equal(await decryptSecret(encrypted.ciphertext, encrypted.iv, key), "sensitive-token");
});

test("validates webhook signatures without direct equality", async () => {
  const signature = await hmacSha256Hex("payload", "secret");
  assert.equal(timingSafeEqualHex(signature, signature), true);
  assert.equal(timingSafeEqualHex(signature, "0".repeat(signature.length)), false);
});

test("verifies Razorpay subscription checkout payloads", async () => {
  const signature = await hmacSha256Hex("pay_123|sub_123", "key-secret");
  assert.equal(await verifyRazorpaySubscriptionPayment({ paymentId: "pay_123", subscriptionId: "sub_123", signature, keySecret: "key-secret" }), true);
});
