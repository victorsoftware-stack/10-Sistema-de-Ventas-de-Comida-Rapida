import type { IncomingMessage, ServerResponse } from 'node:http';

let cachedApp: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!cachedApp) {
    const { createApp } = await import('../server/dist/app.js');
    const { app } = createApp();
    cachedApp = app as unknown as (req: IncomingMessage, res: ServerResponse) => void;
  }
  cachedApp(req, res);
}
