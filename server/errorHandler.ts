import type { NextFunction, Request, Response } from "express";
import { httpLogger } from "./logger.js";

export function errorHandler(
  err: Error & { status?: number; statusCode?: number },
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  const status = err.status || err.statusCode || 500;
  // Only the stack: a body-parsing error also carries the raw request body, passwords included.
  httpLogger[status >= 500 ? "error" : "warn"]({ status, stack: err.stack }, "Request failed");

  // Part of the reply is already out: only Express can end it, by cutting the connection.
  if (res.headersSent) return next(err);

  // Don't pass the error on after replying: Express would cut the connection,
  // sometimes before the reply arrives.
  res.status(status).json({ message: err.message || "Internal Server Error" });
}
