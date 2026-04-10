/**
 * Reliable multipart POST using Node's native http module.
 * Node's built-in fetch (undici) has issues with form-data streams and
 * Content-Length mismatches. This bypasses that entirely.
 */
import http from "http";
import FormData from "form-data";
import { URL } from "url";

export function httpPost(url: string, formData: FormData, timeoutMs = 300_000): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const headers = formData.getHeaders();

    const req = http.request({
      hostname: parsed.hostname,
      port: parseInt(parsed.port || "80"),
      path: parsed.pathname,
      method: "POST",
      headers,
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        // Use latin1 so binary responses (audio) survive round-trip
        resolve({ status: res.statusCode || 0, body: buf.toString('latin1') });
      });
    });

    req.on("error", reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });

    formData.pipe(req);
  });
}
