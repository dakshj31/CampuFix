function getAiServiceUrl() {
  const raw = (process.env.AI_SERVICE_URL || 'http://localhost:5001').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.endsWith(':443')) return `https://${raw.slice(0, -4)}`;
  return `http://${raw}`;
}

module.exports = { getAiServiceUrl };
