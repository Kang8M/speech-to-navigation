// Chọn nhà cung cấp theo biến LLM_PROVIDER; kiểm tra schema và thử lại 1 lần khi sai.
import "server-only";
import { callAnthropic } from "./anthropic";
import { callGemini } from "./gemini";
import { mockExtract, type MockContext } from "./mock";
import { callOpenAI } from "./openai";
import type { LlmCall } from "./types";
import { buildSystemPrompt, buildUserPrompt } from "../prompt";
import { buildDraftZod, buildJsonSchema, chuanNguonAi, tachNguonAi, type NguonAi } from "../schema";
import type { GoTat } from "@/shared/eform/go-tat";
import { dienChoTrongNhap } from "@/shared/eform/phieu-mau";
import type { Draft } from "@/shared/types";

const MAX_ATTEMPTS = 2;

const PROVIDERS: Record<string, LlmCall> = {
  anthropic: callAnthropic,
  openai: callOpenAI,
  gemini: callGemini,
};

export interface ExtractOptions {
  provider: string;
  /** Bỏ qua kết quả soạn sẵn của mock, chỉ chạy bộ tách bằng quy tắc */
  ruleOnly?: boolean;
  /** Phiếu mẫu bác sĩ gọi (data/eform/phieu-mau.json › nhap): text là phần chi tiết nói thêm sau tên mẫu */
  mau?: Draft;
  /** Câu gõ tắt của bác sĩ (theo ô) làm văn mẫu để AI viết theo. Mock bỏ qua. Chỉ truyền khi đã được phép gửi cho nhà cung cấp AI */
  vanMau?: GoTat[];
  /** Hỏi thêm cờ `nguon_ai` mỗi ô ("nghe" | "doan"); chỉ có tác dụng với `extractDraftNguon` */
  nguonAi?: boolean;
}

export interface KetQuaTach {
  draft: Partial<Draft>;
  /** Có khi `options.nguonAi`: cờ mỗi ô có chữ của phiếu một dòng. Mock luôn "nghe" (chỉ tách điều có trong câu nói) */
  nguon_ai?: NguonAi;
}

function parseDraft(json: string, ctx: MockContext, nguonAi = false): { draft: Draft; nguon_ai?: NguonAi } | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { error: "không phải JSON hợp lệ" };
  }
  const result = buildDraftZod(ctx.forms, nguonAi).safeParse(value);
  if (result.success) {
    if (!nguonAi) return { draft: result.data as Draft };
    const tach = tachNguonAi(result.data as Record<string, unknown>, ctx.forms);
    return { draft: tach.draft as Draft, nguon_ai: tach.nguon_ai };
  }
  return { error: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}

export async function extractDraft(text: string, ctx: MockContext, options: ExtractOptions): Promise<Partial<Draft>> {
  return (await extractDraftNguon(text, ctx, options)).draft;
}

export async function extractDraftNguon(text: string, ctx: MockContext, options: ExtractOptions): Promise<KetQuaTach> {
  if (options.provider === "mock") {
    const draft = options.mau ? dienChoTrongNhap(options.mau, text, ctx.vietTat) : mockExtract(text, ctx, options.ruleOnly);
    return { draft, ...(options.nguonAi ? { nguon_ai: chuanNguonAi(draft, ctx.forms, undefined, "nghe") } : {}) };
  }

  const call = PROVIDERS[options.provider];
  if (!call) throw new Error(`LLM_PROVIDER không hợp lệ: ${options.provider}`);

  const system = buildSystemPrompt(ctx.forms, ctx.vietTat, { vanMau: options.vanMau, nguonAi: options.nguonAi });
  const schema = buildJsonSchema(ctx.forms, options.nguonAi);
  let previousError: string | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const parsed = parseDraft(await call({ system, user: buildUserPrompt(text, previousError, options.mau), schema }), ctx, options.nguonAi);
    // Có mẫu: chỗ trống LLM còn để nguyên ngoặc (model nhẹ hay bỏ sót "tai T") thì điền tiếp bằng quy tắc
    if ("draft" in parsed) {
      const draft = options.mau ? dienChoTrongNhap(parsed.draft, text, ctx.vietTat) : parsed.draft;
      // Điền tiếp bằng quy tắc có thể thêm ô mới: ô có chữ mà chưa có cờ thì chuanNguonAi gắn "doan"
      return { draft, ...(options.nguonAi ? { nguon_ai: chuanNguonAi(draft, ctx.forms, parsed.nguon_ai) } : {}) };
    }
    previousError = parsed.error;
  }
  throw new Error(`Kết quả không đúng schema sau ${MAX_ATTEMPTS} lần thử: ${previousError}`);
}
