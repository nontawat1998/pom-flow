import {describe,it,expect} from "vitest";
import {approvalReadiness,issuerProfileSchema} from "./index";
describe("approval readiness",()=>{
 const candidates=[{userId:"creator",roleId:"r1",email:"creator@example.test"},{userId:"other",roleId:"r2",email:"other@example.test"}];
 it("does not count the creator or a member in a different assigned role",()=>{expect(approvalReadiness([{name:"Review",roleId:"r1"}],candidates,"creator")[0].approvers).toEqual([])});
 it("checks specific assignees and each sequential role separately",()=>{expect(approvalReadiness([{name:"First",userId:"other"},{name:"Second",roleId:"r1"}],candidates,"creator")).toEqual([{name:"First",approvers:["other@example.test"]},{name:"Second",approvers:[]}])});
 it("accepts a noncreator in the exact role",()=>{expect(approvalReadiness([{name:"Review",roleId:"r2"}],candidates,"creator")[0].approvers).toEqual(["other@example.test"])});
 it("bounds issuer fields and rejects invalid contact emails",()=>{expect(issuerProfileSchema.safeParse({email:"invalid"}).success).toBe(false);expect(issuerProfileSchema.safeParse({address:"x".repeat(1001)}).success).toBe(false);expect(issuerProfileSchema.parse({}).address).toBe("")});
});
