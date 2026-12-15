import {describe,it,expect,vi} from "vitest";
import {createDocumentRepository} from "./document.repository";
import type {createDatabase} from "@pom/db";
const authority=vi.hoisted(()=>({roleKey:"sales" as string}));
vi.mock("../auth/auth.guards.js",()=>({authorizeTx:vi.fn(async()=>authority)}));
const actor={organizationId:"org",userId:"creator",sessionHash:"session"};
function fixture(overrides:Record<string,unknown>={}) {
 const doc={id:"doc",type:"QTN",createdBy:"creator",status:"draft",revision:2,deletedAt:null,...overrides};
 const writes:Record<string,unknown>[]=[],audits:Record<string,unknown>[]=[];
 const query={where:()=>query,for:async()=>[doc],then:(resolve:(x:unknown)=>unknown)=>Promise.resolve([doc]).then(resolve)};
 const tx={select:()=>({from:()=>query}),update:()=>({set:(value:Record<string,unknown>)=>{writes.push(value);return{where:async()=>{}}}}),insert:()=>({values:async(value:Record<string,unknown>)=>{audits.push(value)}})};
 const db={transaction:async(fn:(x:unknown)=>unknown)=>fn(tx)} as unknown as ReturnType<typeof createDatabase>["db"];
 return {repo:createDocumentRepository(db),writes,audits};
}
describe("document soft deletion",()=>{
 it("retains the number/items/history while marking a creator's draft deleted and auditing",async()=>{authority.roleKey="sales";const f=fixture();await f.repo.remove(actor,"doc",2);expect(f.writes).toEqual([{deletedAt:expect.any(Date),updatedAt:expect.any(Date),revision:3}]);expect(f.audits[0].action).toBe("document.delete:doc")});
 it.each(["pending","approved","completed","rejected"])("rejects deletion of %s documents",async status=>{const f=fixture({status});await expect(f.repo.remove(actor,"doc",2)).rejects.toMatchObject({code:"INVALID_TRANSITION"});expect(f.writes).toHaveLength(0)});
 it("rejects stale revisions and edits by unrelated staff",async()=>{authority.roleKey="sales";await expect(fixture().repo.remove(actor,"doc",1)).rejects.toMatchObject({code:"REVISION_CONFLICT"});await expect(fixture({createdBy:"someone"}).repo.remove(actor,"doc",2)).rejects.toMatchObject({code:"PERMISSION_DENIED"})});
 it("allows an owner to remove a cancelled document",async()=>{authority.roleKey="owner";const f=fixture({status:"cancelled",createdBy:"someone"});await f.repo.remove(actor,"doc",2);expect(f.writes).toHaveLength(1);authority.roleKey="sales"});
});
