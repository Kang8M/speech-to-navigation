import assert from "node:assert/strict";
import { test } from "node:test";
import { dongBoChanDoanRaVien } from "./chan-doan-ra-vien";
import type { Truong } from "./types";

const t = (value: string, nguon: Truong["nguon"] = "bs"): Truong => ({ value, nguon });
const phieu = (banDau: [string, string], raVien: [string, string]): Record<string, Truong> => ({
  icd_ban_dau: t(banDau[0]), mo_ta_ban_dau: t(banDau[1]), icd_ra_vien: t(raVien[0]), mo_ta_ra_vien: t(raVien[1]),
});

test("chọn ban đầu khi ra viện trống thì chép xuống, nguồn bác sĩ nhập", () => {
  const sau = dongBoChanDoanRaVien(phieu(["", ""], ["", ""]), phieu(["J03.9", ""], ["", ""]));
  assert.equal(sau.icd_ra_vien.value, "J03.9");
  assert.equal(sau.icd_ra_vien.nguon, "bs");
});

test("ra viện đang là bản chép thì đổi theo, xoá ban đầu thì xoá theo", () => {
  const doi = dongBoChanDoanRaVien(phieu(["J03.9", ""], ["J03.9", ""]), phieu(["J01.9", ""], ["J03.9", ""]));
  assert.equal(doi.icd_ra_vien.value, "J01.9");
  const xoa = dongBoChanDoanRaVien(phieu(["J01.9", ""], ["J01.9", ""]), phieu(["", ""], ["J01.9", ""]));
  assert.equal(xoa.icd_ra_vien.value, "");
  assert.equal(xoa.icd_ra_vien.nguon, null);
});

test("bác sĩ đã sửa ra viện thì không bị đè", () => {
  const sau = phieu(["J01.9", ""], ["J32.9", ""]);
  assert.equal(dongBoChanDoanRaVien(phieu(["J03.9", ""], ["J32.9", ""]), sau), sau);
});

test("mô tả chữ cũng chép theo, và không đổi ban đầu thì không đụng ra viện", () => {
  const sau = dongBoChanDoanRaVien(phieu(["", ""], ["", ""]), phieu(["", "Viêm họng"], ["", ""]));
  assert.equal(sau.mo_ta_ra_vien.value, "Viêm họng");
  const yen = phieu(["", ""], ["J03.9", ""]);
  assert.equal(dongBoChanDoanRaVien(yen, yen), yen);
});
