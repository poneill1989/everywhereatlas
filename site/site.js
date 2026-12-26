// What the owner can change without a new version of the site. The server fills it in from the admin's settings.
export const site = { url: (process.env.SITE_URL || 'https://atlas.patrickery.com').replace(/\/$/, ''), gaId: '', gaAsk: 'eu', verify: '' };
