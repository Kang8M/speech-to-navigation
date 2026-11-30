/* eslint-disable no-restricted-imports -- file test chỉ chạy bằng node:test, không vào bundle trình duyệt */
import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardHref, eformHref, patientHref, safeReturnTo, visitHref } from "./links";

test("safe_return_to_accepts_only_internal_paths", () => {
  assert.equal(safeReturnTo("/?date=2026-11-14&view=list"), "/?date=2026-11-14&view=list");
  assert.equal(safeReturnTo("/"), "/");
  assert.equal(safeReturnTo("/luot-kham/LK-GL-01"), "/luot-kham/LK-GL-01");
  assert.equal(safeReturnTo("/dashboard"), "/dashboard"); // link cũ vẫn là đường nội bộ hợp lệ (trang tự chuyển về /)
  for (const bad of [
    "//evil.example/x",
    "https://evil.example",
    "http://localhost:3000/dashboard",
    "javascript:alert(1)",
    "/" + String.fromCharCode(92) + "evil.example",
    String.fromCharCode(92, 92) + "evil.example",
    "dashboard",
    "",
    " /dashboard",
    "/dash\nboard",
    "/a\tb",
    "/%2F%2Fevil",
  ]) {
    assert.equal(safeReturnTo(bad), "/", `phải từ chối: ${JSON.stringify(bad)}`);
  }
  assert.equal(safeReturnTo(null), "/");
  assert.equal(safeReturnTo(undefined, "/x"), "/x");
});

test("hrefs_encode_ids_and_keep_leading_zero", () => {
  assert.equal(dashboardHref("2026-11-14", "calendar"), "/?date=2026-11-14&view=calendar");
  const href = patientHref("000123", "LK 000001", "/?date=2026-11-14&view=list");
  assert.equal(
    href,
    "/benh-nhan/000123?appointment_id=LK%20000001&return_to=%2F%3Fdate%3D2026-11-14%26view%3Dlist",
  );
  const u = new URL(href, "http://x.test");
  assert.equal(u.searchParams.get("return_to"), "/?date=2026-11-14&view=list");
  assert.equal(patientHref("a/b", "X", "//evil"), "/benh-nhan/a%2Fb?appointment_id=X&return_to=%2F");
});

test("visit_and_eform_hrefs", () => {
  assert.equal(visitHref("LK-GL-01"), "/luot-kham/LK-GL-01");
  assert.equal(visitHref("LK 1", "/?date=2026-11-30&view=list"), "/luot-kham/LK%201?return_to=%2F%3Fdate%3D2026-11-30%26view%3Dlist");
  assert.equal(visitHref("X", "//evil"), "/luot-kham/X?return_to=%2F");
  assert.equal(eformHref("a b"), "/phieu-kham?ho_so=a%20b");
});
