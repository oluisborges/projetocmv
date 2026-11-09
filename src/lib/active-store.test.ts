import { describe, expect, it } from "vitest";
import { MAX_STORES_PER_USER, pickMembership } from "./active-store";

const m = (id: string, role = "owner") => ({ role, org: { id, name: `Loja ${id}` } });

describe("loja em uso quando a pessoa tem várias", () => {
  const stores = [m("a"), m("b", "manager"), m("c", "viewer")];

  it("sem escolha, vale a mais antiga (a primeira)", () => {
    expect(pickMembership(stores, undefined)?.org.id).toBe("a");
    expect(pickMembership(stores, null)?.org.id).toBe("a");
  });

  it("a loja do cookie vale, com o papel dela", () => {
    const picked = pickMembership(stores, "b");
    expect(picked?.org.id).toBe("b");
    expect(picked?.role).toBe("manager");
  });

  it("cookie com loja que a pessoa não tem (ou forjado) é ignorado", () => {
    expect(pickMembership(stores, "zzz")?.org.id).toBe("a");
    expect(pickMembership(stores, "")?.org.id).toBe("a");
  });

  it("sem nenhuma loja, não há loja em uso", () => {
    expect(pickMembership([], "a")).toBeNull();
  });

  it("uma loja só continua funcionando como antes", () => {
    expect(pickMembership([m("x")], "outra")?.org.id).toBe("x");
    expect(MAX_STORES_PER_USER).toBeGreaterThan(1);
  });
});
