import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import { ErrorFilter } from "./error.filter.js";

/** What holds for every request. Used by the server and by the tests. */
export function configureApp(app: NestExpressApplication) {
  app.disable("x-powered-by");
  app.disable("etag");
  app.useGlobalFilters(new ErrorFilter());
  // Runs before the body is read, so that errors about the body get these headers too.
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Server-Time", Date.now());
    next();
  });
}
