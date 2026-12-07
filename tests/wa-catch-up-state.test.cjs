const assert = require("node:assert/strict");
const { test } = require("node:test");

const helperPath = require.resolve("../src/lib/wa-catch-up-state.cjs");

test("catch-up mutex and retry map are shared across module copies", () => {
  delete require.cache[helperPath];
  const first = require(helperPath);
  const firstState = first.getWaCatchUpState();
  firstState.attempts.set("test-message", { n: 1, at: 123 });

  delete require.cache[helperPath];
  const second = require(helperPath);
  assert.strictEqual(second.getWaCatchUpState(), firstState);
  assert.deepEqual(second.getWaCatchUpState().attempts.get("test-message"), {
    n: 1,
    at: 123,
  });

  assert.equal(first.tryBeginWaCatchUp(), true);
  assert.equal(second.tryBeginWaCatchUp(), false);
  second.endWaCatchUp();
  assert.equal(first.tryBeginWaCatchUp(), true);
  first.endWaCatchUp();
  firstState.attempts.delete("test-message");
});

test("WhatsApp text messages can explicitly skip URL preview fetching", async () => {
  const { generateWAMessageContent } = await import(
    "../node_modules/@whiskeysockets/baileys/lib/Utils/messages.js"
  );
  let resolvedUrl = false;
  const result = await generateWAMessageContent(
    { text: "https://example.invalid", linkPreview: null },
    { getUrlInfo: async () => { resolvedUrl = true; return undefined; } }
  );
  assert.equal(resolvedUrl, false);
  assert.equal(result.extendedTextMessage.text, "https://example.invalid");
});
