import type { NextFunction, Request, Response } from "express";
import { httpLogger } from "./logger.js";

export function errorHandler(
  err: Error & { status?: number; statusCode?: number },
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    httpLogger.error({ status, stack: err.stack }, "Request failed");
  } else {
    // Name only: a body-parsing error quotes the request, passwords included.
    httpLogger.warn({ status, name: err.name }, "Request refused");
  }

  // Part of the reply is already out: only Express can end it, by cutting the connection.
  if (res.headersSent) return next(err);

  // Don't pass the error on after replying: Express would cut the connection,
  // sometimes before the reply arrives.
  const message = status < 500 && err.message ? err.message : "Internal Server Error";
  res.status(status).json({ message });
}
