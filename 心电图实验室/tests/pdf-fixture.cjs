"use strict";

// Text-only pages keep the PDF browser test independent of an extra package.
module.exports = function pdfFixture(lines) {
  const objects = ["", "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count " + lines.length + " /Kids [" +
      lines.map((_, index) => (4 + 2 * index) + " 0 R").join(" ") + "] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (const [index, text] of lines.entries()) {
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents " +
      (5 + 2 * index) + " 0 R >>");
    const stream = "BT /F1 14 Tf 30 550 Td (" + text + ") Tj ET";
    objects.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
  }
  let body = "%PDF-1.4\n";
  const offsets = ["0000000000 65535 f "];
  objects.slice(1).forEach((object, index) => {
    offsets.push(String(body.length).padStart(10, "0") + " 00000 n ");
    body += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
  });
  const xref = body.length;
  return Buffer.from(body + "xref\n0 " + objects.length + "\n" + offsets.join("\n") +
    "\ntrailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
};
