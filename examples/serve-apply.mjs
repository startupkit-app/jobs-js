// Local demo for one test job. Use the Next.js example for a production site.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createClient, KitApiError } from "../dist/index.js";

const { KIT_SECRET_KEY, KIT_PUBLISHABLE_KEY } = process.env;
const job = process.argv[2];
if (!KIT_SECRET_KEY?.startsWith("sk_") || !/^pk_[\w-]+$/.test(KIT_PUBLISHABLE_KEY) || !job) {
  throw new Error("Set KIT_SECRET_KEY and KIT_PUBLISHABLE_KEY, then run node examples/serve-apply.mjs JOB_TOKEN");
}

const kit = createClient({ secretKey: KIT_SECRET_KEY });
const origin = "http://127.0.0.1:4173";
const read = file => readFile(new URL(file, import.meta.url), "utf8");
const page = (await read("browser-apply.html")).replace("pk_live_REPLACE_ME", KIT_PUBLISHABLE_KEY);
const scripts = new Map([
  ["/video-answers.js", await read("video-answers.js")],
  ["/dist/index.js", await read("../dist/index.js")],
]);

createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const { pathname } = new URL(req.url, origin);
  if (req.method === "GET" && scripts.has(pathname)) {
    return res.writeHead(200, { "Content-Type": "text/javascript" }).end(scripts.get(pathname));
  }
  if (req.method === "GET" && pathname === "/apply") {
    return res.writeHead(200, { "Content-Type": "text/html" }).end(page);
  }
  if (req.method !== "POST" || pathname !== "/apply" || req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json") return res.writeHead(404).end();

  res.setHeader("Content-Type", "application/json");
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 128_000) return res.writeHead(413).end();
    }
    const { job: submittedJob, input, turnstileToken } = JSON.parse(body);
    if (submittedJob !== job) return res.writeHead(400).end();
    const { email, first_name, last_name, responses, resume_signed_id, schema_token, response_format } = input;
    const result = await kit.apply(job, {
      email, first_name, last_name, responses, resume_signed_id, schema_token, response_format,
    }, { turnstileToken });
    // This demo keeps the answer token in browser memory, never in the URL.
    res.writeHead(201).end(JSON.stringify(result));
  } catch (error) {
    if (error instanceof KitApiError) {
      const { status, code, message, fields } = error;
      return res.writeHead(status).end(JSON.stringify({ error: { code, message, fields } }));
    }
    res.writeHead(400).end(JSON.stringify({ error: { code: "invalid", message: "Could not submit the form." } }));
  }
}).listen(4173, "127.0.0.1", () => console.log(`${origin}/apply?job=${encodeURIComponent(job)}`));
