import type { Response } from "express";
import { ApiError } from "../auth/auth.service.js";
let active = 0;
export function acquirePdf(res: Response) {
  if (active >= 2) {
    res.set("Retry-After", "1");
    throw new ApiError(429, "PDF_BUSY");
  }
  active++;
  return () => {
    active--;
  };
}
