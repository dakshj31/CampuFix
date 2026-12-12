function getAiServiceUrl() {
  const raw = (process.env.AI_SERVICE_URL || 'http://localhost:5001').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.endsWith(':443')) return `https://${raw.slice(0, -4)}`;
  if (
    raw.includes('.onrender.com') ||
    (!raw.includes(':') && !raw.startsWith('localhost') && !raw.startsWith('127.'))
  ) {
    return `https://${raw}`;
  }
  return `http://${raw}`;
}

module.exports = { getAiServiceUrl };
