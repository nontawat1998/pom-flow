import { z } from "zod";
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().default("127.0.0.1"),
    WEB_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .refine((value) => {
        const url = URL.parse(value);
        return url && (url.origin === value || url.origin + "/" === value);
      }, "Expected a single HTTP(S) origin")
      .transform((value) => new URL(value).origin)
      .default("http://127.0.0.1:3000"),
    DATABASE_URL: z.string().url().optional(),
    MEMBER_NAMES_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    MEMBER_SIGNATURES_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    PLATFORM_OWNER_USER_IDS: z
      .string()
      .default("")
      .transform((value) =>
        value
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.uuid())),
    SESSION_COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  })
  .superRefine((value, ctx) => {
    if (
      value.SESSION_COOKIE_SAMESITE === "none" &&
      value.NODE_ENV !== "production"
    )
      ctx.addIssue({
        code: "custom",
        message: "SameSite=None requires production Secure cookies",
      });
    if (
      value.NODE_ENV === "production" &&
      !value.WEB_ORIGIN.startsWith("https://")
    )
      ctx.addIssue({
        code: "custom",
        message: "Production WEB_ORIGIN must use HTTPS",
      });
  });
export type Env = z.infer<typeof envSchema>;
