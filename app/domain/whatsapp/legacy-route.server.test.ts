import { expect, it } from "vitest";
import { redirectLegacyWhatsapp } from "./legacy-route.server";
it.each([
 ["", ""], ["/envios", "/envios"], ["/contacts", "/contatos"], ["/playground", "/testes"], ["/logs", "/logs"], ["/import-logs", "/importacoes"],
])("redirects legacy %s with filters preserved", (oldPath, next) => {
 const response = redirectLegacyWhatsapp(new Request(`https://app.test/admin/zapi${oldPath}?page=2`));
 expect(response.status).toBe(302); expect(response.headers.get("Location")).toBe(`/admin/whatsapp${next}?page=2`);
});
it("preserves POST bodies through the legacy redirect", () => {
 const response = redirectLegacyWhatsapp(new Request("https://app.test/admin/zapi/envios", { method: "POST", body: "_intent=connection" }));
 expect(response.status).toBe(307); expect(response.headers.get("Location")).toBe("/admin/whatsapp/envios");
});
