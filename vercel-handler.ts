import type { Request, Response } from 'express';
import { createServer } from './server.ts';

let appPromise: ReturnType<typeof createServer> | undefined;

export function createVercelHandler(route: string) {
  return async (req: Request, res: Response): Promise<void> => {
    const queryIndex = req.url.indexOf('?');
    const query = queryIndex === -1 ? '' : req.url.slice(queryIndex);
    req.url = `${route}${query}`;

    appPromise ??= createServer({ serveFrontend: false });
    const app = await appPromise;
    app(req, res);
  };
}
