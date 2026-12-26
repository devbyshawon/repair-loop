const https = require('node:https');

// Keep IPv4 selection local to Google; do not alter MongoDB or global fetch.
function geminiRequest(url, options, { request = https.request } = {}) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.hostname !== 'generativelanguage.googleapis.com' || target.port || target.username || target.password) {
    return Promise.reject(new Error('Invalid Gemini endpoint'));
  }
  return new Promise((resolve, reject) => {
    const signal = options.signal;
    if (signal?.aborted) return reject(signal.reason);
    let settled = false;
    let req;
    const cleanup = () => signal?.removeEventListener('abort', abort);
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error); else resolve(result);
    };
    const abort = () => req.destroy(signal.reason || new Error('Gemini request aborted'));
    try {
      const body = options.body || '';
      req = request(target, {
        method: options.method,
        family: 4,
        autoSelectFamily: false,
        headers: { ...options.headers, 'Content-Length': Buffer.byteLength(body) },
      }, response => {
        const status = response.statusCode;
        response.on('error', finish);
        // Error payloads may contain private provider details. Discard them.
        if (status < 200 || status >= 300) {
          response.resume();
          finish(null, { status, ok: false });
          return;
        }
        const chunks = [];
        let size = 0;
        response.on('data', chunk => {
          size += chunk.length;
          if (size > 1024 * 1024) {
            const error = new Error('Gemini response too large');
            finish(error);
            response.destroy();
            req.destroy();
          } else chunks.push(chunk);
        });
        response.on('end', () => finish(null, {
          status, ok: true,
          json: async () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
        }));
        response.on('aborted', () => finish(new Error('Gemini response interrupted')));
      });
      req.on('error', finish);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort(); else req.end(body);
    } catch (error) { finish(error); }
  });
}

module.exports = { geminiRequest };
