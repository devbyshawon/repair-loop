const { coordinates, fail } = require("./transportRules");

function createReverseGeocoder({ fetchImpl = global.fetch, apiKey = () => process.env.GEOAPIFY_API_KEY } = {}) {
  const cache = new Map();
  return async input => {
    const point = coordinates(input);
    const key = apiKey();
    if (!key || typeof key !== "string" || !key.trim()) fail("Address suggestions are not configured. You can still confirm a manually entered address and pin.", 503);
    const cacheKey = `${key}:${point.latitude.toFixed(6)}:${point.longitude.toFixed(6)}`;
    const saved = cache.get(cacheKey);
    if (saved && saved.until > Date.now()) return { ...point, address: saved.address };
    const url = new URL("https://api.geoapify.com/v1/geocode/reverse");
    url.search = new URLSearchParams({ lat: String(point.latitude), lon: String(point.longitude), format: "json", lang: "en", apiKey: key });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    let body;
    try {
      const response = await fetchImpl(url, { signal: controller.signal, headers: { Accept: "application/json" } });
      if (!response.ok) fail("Geoapify could not return an address. Retry or confirm the address manually.", 502);
      body = await response.json();
    } catch (error) {
      if (error.statusCode) throw error;
      fail("Address lookup could not reach Geoapify. Retry or confirm the address manually.", 502);
    } finally { clearTimeout(timer); }
    const address = body.results?.[0]?.formatted;
    if (typeof address !== "string" || !address.trim() || address.length > 1000) fail("No address suggestion was found at this pin. Confirm the address manually.", 404);
    if (cache.size >= 200) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { address: address.trim(), until: Date.now() + 300000 });
    return { ...point, address: address.trim() };
  };
}
module.exports = { createReverseGeocoder };
