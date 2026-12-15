import next from "eslint-config-next/core-web-vitals";
import ts from "typescript-eslint";
const config = [
  ...next,
  ...ts.configs.recommended,
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              message:
                "Use the shared Material Symbols adapter in @/components/ui/material-icons.",
            },
          ],
        },
      ],
    },
  },
  {
    settings: { next: { rootDir: "apps/web" }, react: { version: "19.2" } },
    ignores: [],
  },
  {
    ignores: [
      "**/.next/**",
      "**/out/**",
      "**/.next-old*/**",
      "**/out-old*/**",
      "**/.next-preverify-*/**",
      "**/out-preverify-*/**",
      "**/dist/**",
      "**/next-env.d.ts",
      ".qa/**",
      ".tools/**",
    ],
  },
];
export default config;
