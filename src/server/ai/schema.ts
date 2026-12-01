// Sinh schema từ config/forms/*.json. Chỉ các trường ai_fill: true mới có mặt,
// nên LLM không có chỗ để trả về mã dịch vụ/thuốc.
import { z } from "zod";
import type { Draft, FieldDef, FormConfig, Values } from "@/shared/types";

function aiFields(form: FormConfig): FieldDef[] {
  return form.fields.filter((field) => field.ai_fill);
}

function fieldZod(field: FieldDef): z.ZodType {
  if (field.type === "number") return z.number().nullable();
  if (field.type === "select" && field.options?.length) {
    return z.enum(field.options as [string, ...string[]]).nullable();
  }
  return z.string().nullable();
}

function formZod(form: FormConfig): z.ZodType {
  const shape: Record<string, z.ZodType> = {};
  for (const field of aiFields(form)) shape[field.id] = fieldZod(field);
  const object = z.object(shape);
  return form.mode === "rows" ? z.array(object) : object;
}

/** Cờ mỗi ô: AI nghe bác sĩ nói ("nghe") hay tự đoán ("doan"). Chỉ có cho phiếu một dòng, theo id ô */
export type NguonAiO = "nghe" | "doan";
export type NguonAi = Record<string, Record<string, NguonAiO>>;

const NGUON_AI_ENUM = ["nghe", "doan"] as const;

function nguonAiForms(forms: FormConfig[]): FormConfig[] {
  return forms.filter((form) => form.mode !== "rows");
}

export function buildDraftZod(forms: FormConfig[], nguonAi = false) {
  const shape: Record<string, z.ZodType> = {};
  for (const form of forms) shape[form.id] = formZod(form);
  if (nguonAi) {
    shape.nguon_ai = z.object(
      Object.fromEntries(
        nguonAiForms(forms).map((form) => [
          form.id,
          z.object(Object.fromEntries(aiFields(form).map((f) => [f.id, z.enum(NGUON_AI_ENUM).nullable()]))),
        ]),
      ),
    );
  }
  return z.object(shape);
}

/** Tách `nguon_ai` khỏi kết quả LLM. Ô có chữ mà thiếu cờ thì coi là "doan" (thận trọng); ô trống thì bỏ cờ */
export function tachNguonAi(raw: Record<string, unknown>, forms: FormConfig[]): { draft: Partial<Draft>; nguon_ai: NguonAi } {
  const { nguon_ai: co, ...draft } = raw as { nguon_ai?: Record<string, Record<string, string | null>> };
  return { draft: draft as Partial<Draft>, nguon_ai: chuanNguonAi(draft as Partial<Draft>, forms, co) };
}

/** Dựng cờ cho mọi ô có chữ; `co` là cờ model trả về (nếu có), thiếu thì dùng `macDinh` */
export function chuanNguonAi(
  draft: Partial<Draft>,
  forms: FormConfig[],
  co?: Record<string, Record<string, string | null>>,
  macDinh: NguonAiO = "doan",
): NguonAi {
  const ket: NguonAi = {};
  for (const form of nguonAiForms(forms)) {
    const values = (draft[form.id] ?? {}) as Values;
    const o: Record<string, NguonAiO> = {};
    for (const field of aiFields(form)) {
      const v = values[field.id];
      if (v === null || v === undefined || v === "") continue;
      o[field.id] = co?.[form.id]?.[field.id] === "nghe" ? "nghe" : co?.[form.id]?.[field.id] === "doan" ? "doan" : macDinh;
    }
    ket[form.id] = o;
  }
  return ket;
}

function fieldJsonSchema(field: FieldDef): Record<string, unknown> {
  const description = [field.label, field.hint].filter(Boolean).join(". ");
  const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }], description });
  if (field.type === "number") return nullable({ type: "number" });
  if (field.type === "select" && field.options?.length) {
    return nullable({ type: "string", enum: field.options });
  }
  return nullable({ type: "string" });
}

function objectJsonSchema(form: FormConfig): Record<string, unknown> {
  const fields = aiFields(form);
  return {
    type: "object",
    additionalProperties: false,
    required: fields.map((field) => field.id),
    properties: Object.fromEntries(fields.map((field) => [field.id, fieldJsonSchema(field)])),
  };
}

/** JSON schema cho structured output, dùng chung cho Anthropic, OpenAI và Gemini */
export function buildJsonSchema(forms: FormConfig[], nguonAi = false): Record<string, unknown> {
  const properties: Record<string, unknown> = Object.fromEntries(
    forms.map((form) => [
      form.id,
      form.mode === "rows"
        ? { type: "array", items: objectJsonSchema(form) }
        : objectJsonSchema(form),
    ]),
  );
  const required = forms.map((form) => form.id);
  if (nguonAi) {
    const theoForm = nguonAiForms(forms);
    properties.nguon_ai = {
      type: "object",
      additionalProperties: false,
      required: theoForm.map((form) => form.id),
      description: "Mỗi ô: nghe = bác sĩ đã nói, doan = AI tự viết. Ô trống thì null",
      properties: Object.fromEntries(
        theoForm.map((form) => [
          form.id,
          {
            type: "object",
            additionalProperties: false,
            required: aiFields(form).map((f) => f.id),
            properties: Object.fromEntries(
              aiFields(form).map((f) => [f.id, { anyOf: [{ type: "string", enum: [...NGUON_AI_ENUM] }, { type: "null" }] }]),
            ),
          },
        ]),
      ),
    };
    required.push("nguon_ai");
  }
  return { type: "object", additionalProperties: false, required, properties };
}

function fillRow(row: Values | undefined, form: FormConfig): Values {
  const filled: Values = {};
  for (const field of form.fields) filled[field.id] = row?.[field.id] ?? null;
  return filled;
}

/** Bổ sung đủ khóa cho mọi trường, giá trị thiếu là null */
export function fillDraft(draft: Partial<Draft>, forms: FormConfig[]): Draft {
  const filled: Draft = {};
  for (const form of forms) {
    const value = draft[form.id];
    filled[form.id] =
      form.mode === "rows"
        ? ((value as Values[] | undefined) ?? []).map((row) => fillRow(row, form))
        : fillRow(value as Values | undefined, form);
  }
  return filled;
}

/** Xóa các trường AI không được phép điền (mã, tổng số lượng) */
export function keepAiFieldsOnly(draft: Partial<Draft>, forms: FormConfig[]): Draft {
  const pickRow = (row: Values, form: FormConfig): Values =>
    Object.fromEntries(aiFields(form).map((field) => [field.id, row?.[field.id] ?? null]));
  const result: Draft = {};
  for (const form of forms) {
    const value = draft[form.id];
    result[form.id] =
      form.mode === "rows"
        ? ((value as Values[] | undefined) ?? []).map((row) => pickRow(row, form))
        : pickRow((value as Values | undefined) ?? {}, form);
  }
  return result;
}
