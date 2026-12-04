import { expect, test } from "bun:test";
import { safeAuthRedirect } from "./auth-redirect";

test("post-login redirects allow app paths only", () => {
  expect(safeAuthRedirect("/favorites")).toBe("/favorites");
  expect(safeAuthRedirect("https://example.com", "/favorites")).toBe("/favorites");
  expect(safeAuthRedirect("//example.com", "/favorites")).toBe("/favorites");
  expect(safeAuthRedirect("/\\example.com", "/favorites")).toBe("/favorites");
});
