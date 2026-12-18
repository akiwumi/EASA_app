import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const upload = fs.readFileSync("src/components/flightbooks/FlightbookUpload.tsx", "utf8");

test("manual upload has an accessible multi-file drag-and-drop zone", () => {
  assert.match(upload, /const SUPPORTED_FILE_EXTENSIONS = \["\.pdf", "\.doc", "\.docx", "\.txt", "\.md", "\.json"\]/);
  assert.match(upload, /function isSupportedFile\(file: File\)/);
  assert.match(upload, /const \[dragActive, setDragActive\] = useState\(false\)/);
  assert.match(upload, /function onDrop\(e: React\.DragEvent\)/);
  assert.match(upload, /We cannot read \$\{bad\.join\(", "\)\}\. Use PDF, Word, text, Markdown or JSON\./);
  // The drop zone is a real keyboard target that opens the hidden file input.
  assert.match(upload, /role="button"/);
  assert.match(upload, /tabIndex=\{0\}/);
  assert.match(upload, /aria-label="Choose or drop manual files"/);
  assert.match(upload, /onKeyDown=\{\(e\) => \{ if \(e\.key === "Enter" \|\| e\.key === " "\)/);
  assert.match(upload, /className="sr-only"/);
  assert.match(upload, /\bmultiple\b/);
  assert.match(upload, /Drag and drop manuals here/);
  assert.match(upload, /dragActive\s*\?\s*"border-\[var\(--easa-color-accent\)\]/);
});
