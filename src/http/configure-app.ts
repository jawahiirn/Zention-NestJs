import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";
import { ErrorFilter } from "./error.filter.js";

/**
 * What holds for every request. Used by the server and by the tests.
 * `proxies` is how many servers of ours a request passes first. Each adds the address it saw, so
 * this decides whose address is limited. Too high, and people can make one up.
 */
export function configureApp(app: NestExpressApplication, proxies = 0) {
  app.set("trust proxy", proxies);
  app.disable("x-powered-by");
  app.disable("etag");
  app.useGlobalFilters(new ErrorFilter());
  // Runs before the body is read, so that errors about the body get these headers too.
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Server-Time", Date.now());
    next();
  });
  // Nest would stop at 100 KB. The contract allows a request of 1 MB.
  app.useBodyParser("json", { limit: "1mb" });
}
