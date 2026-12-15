import { z } from "zod";
export const memberDataSchema = z.object({
  namesEnabled: z.boolean().default(false),
  members: z.array(
    z.object({
      active: z.boolean().default(true),
      userId: z.uuid(),
      email: z.string(),
      firstName: z.string().default(""),
      lastName: z.string().default(""),
      roleId: z.uuid(),
      roleName: z.string(),
      roleKey: z.string().nullable(),
      mustChangePassword: z.boolean().default(false),
    }),
  ),
  roles: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      key: z.string().nullable(),
      approveTypes: z.array(z.string()).default([]),
    }),
  ),
});
export type MemberData = z.infer<typeof memberDataSchema>;
export const workflowDataSchema = z.array(
  z.object({
    id: z.uuid(),
    documentType: z.string(),
    name: z.string(),
    enabled: z.boolean(),
    version: z.number(),
    steps: z.array(
      z.object({
        name: z.string(),
        minimum: z.string().optional(),
        parallel: z.boolean().optional(),
        roleId: z.uuid().optional(),
        userId: z.uuid().optional(),
      }),
    ),
  }),
);
export type WorkflowData = z.infer<typeof workflowDataSchema>;
