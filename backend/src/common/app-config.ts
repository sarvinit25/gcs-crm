import { ValidationPipe, type INestApplication } from "@nestjs/common";
import { json, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { InputCeilingPipe } from "./input-ceiling.pipe";

/** Everything main.ts and the end-to-end tests share, so tests exercise the real settings. */
export function configureApp(app: INestApplication, prefix: string) {
  app.setGlobalPrefix(prefix);
  // This is a JSON API: it never serves pages, so the strictest content policy is safe here.
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
      referrerPolicy: { policy: "no-referrer" },
    }),
  );
  // A whole payout sheet is saved in one go and is bigger than the usual request.
  // The wrapper matters: Nest skips its own JSON reader for every route if it finds one named "jsonParser" already added.
  const sheetJson = json({ limit: "3mb" });
  app.use(`${prefix}/dsa-partners/sheets`, function sheetBody(req: Request, res: Response, next: NextFunction) {
    sheetJson(req, res, next);
  });
  app.useGlobalPipes(
    new InputCeilingPipe(),
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
}
