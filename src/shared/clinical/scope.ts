import type { PipelineResult } from "../api";

/** Apply at the UI boundary too: templates and mock fallbacks can bypass the API.
 *  Giữ phiếu khám, chỉ định và phần thuốc (quy tắc 8 mới: AI được soạn nháp đơn, bác sĩ quyết định); bỏ mọi khóa khác. */
const GIU_DRAFT = new Set(["phieu_kham", "chi_dinh", "don_thuoc", "ke_don"]);
const GIU_MATCHES = new Set(["chi_dinh", "don_thuoc", "ke_don"]);
export function clinicalOnlyResult(result: PipelineResult): PipelineResult {
  return {
    ...result,
    draft: Object.fromEntries(Object.entries(result.draft).filter(([key]) => GIU_DRAFT.has(key))),
    matches: Object.fromEntries(Object.entries(result.matches).filter(([key]) => GIU_MATCHES.has(key))),
  };
}
