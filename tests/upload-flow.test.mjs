import test from "node:test";
import assert from "node:assert/strict";
import { uploadScannedImage } from "../haramblur/upload-flow.js";
import { selectAdultFemaleFaces } from "../haramblur/processor.js";

test("only detected adult women are selected for face blur", () => {
  const male = { age: 30, gender: "male", genderScore: 0.9 };
  const adultWoman = { age: 25, gender: "female", genderScore: 0.8 };
  const child = { age: 16, gender: "female", genderScore: 0.9 };
  const uncertain = { age: 30, gender: "unknown", genderScore: 0.5 };

  assert.deepEqual(selectAdultFemaleFaces([male, adultWoman, child, uncertain]), [adultWoman]);
});

test("scan completes before storage receives a new processed JPEG Blob", async () => {
  const original = new Blob(["original image bytes"], { type: "image/png" });
  const processed = new Blob(["blurred and re-encoded"], { type: "image/jpeg" });
  const events = [];
  let uploaded;

  const result = await uploadScannedImage(original, {
    scan: async (file) => {
      events.push("scan-started");
      assert.equal(file, original);
      events.push("scan-finished");
      return { blob: processed, blurred: true, reason: "female-face" };
    },
    upload: async (blob) => {
      events.push("upload-started");
      uploaded = blob;
    },
  });

  assert.deepEqual(events, ["scan-started", "scan-finished", "upload-started"]);
  assert.equal(uploaded, processed);
  assert.notEqual(uploaded, original);
  assert.equal(uploaded.type, "image/jpeg");
  assert.equal(result.reason, "female-face");
});

test("a scan failure prevents storage upload", async () => {
  const original = new Blob(["original image bytes"], { type: "image/png" });
  let uploadCalled = false;

  await assert.rejects(
    uploadScannedImage(original, {
      scan: async () => { throw new Error("detector unavailable"); },
      upload: async () => { uploadCalled = true; },
    }),
    /detector unavailable/,
  );
  assert.equal(uploadCalled, false);
});

test("the original Blob cannot be returned as the processed result", async () => {
  const original = new Blob(["original image bytes"], { type: "image/png" });
  let uploadCalled = false;

  await assert.rejects(
    uploadScannedImage(original, {
      scan: async () => ({ blob: original }),
      upload: async () => { uploadCalled = true; },
    }),
    /did not produce a safe processed file/,
  );
  assert.equal(uploadCalled, false);
});
