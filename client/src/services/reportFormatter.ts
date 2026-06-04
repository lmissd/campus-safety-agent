import { AnalyzeResponse } from "./api";

type PlainObject = Record<string, unknown>;

function isObject(value: unknown): value is PlainObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asText(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return "";
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(asText).filter(Boolean);
  }

  const text = asText(value);
  return text ? [text] : [];
}

function getFirstText(data: PlainObject, keys: string[]): string {
  for (const key of keys) {
    const text = asText(data[key]);
    if (text) {
      return text;
    }
  }

  return "";
}

function getFirstList(data: PlainObject, keys: string[]): string[] {
  for (const key of keys) {
    const list = asList(data[key]);
    if (list.length > 0) {
      return list;
    }
  }

  return [];
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

function parseMaybeJson(value: unknown): PlainObject | null {
  if (isObject(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const jsonText = extractJsonText(value);
  if (!jsonText.startsWith("{")) {
    return null;
  }

  try {
    const parsed = JSON.parse(jsonText);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function formatRisks(risks: unknown): string[] {
  if (!Array.isArray(risks)) {
    return [];
  }

  return risks
    .map((risk, index) => {
      if (!isObject(risk)) {
        return asText(risk);
      }

      const name = getFirstText(risk, ["risk_name", "name", "风险名称"]) || `小危险 ${index + 1}`;
      const level = getFirstText(risk, ["risk_level", "level", "风险等级"]);
      const evidence = getFirstText(risk, ["evidence", "reason", "原因", "证据"]);
      const suggestion = getFirstText(risk, ["suggestion", "advice", "安全建议", "建议"]);
      const needAdultHelp = Boolean(risk.need_adult_help ?? risk.needAdultHelp ?? risk["需要大人帮助"]);

      const parts = [`${index + 1}. ${name}`];
      if (level) {
        parts.push(`等级：${level}`);
      }
      if (evidence) {
        parts.push(`我发现：${evidence}`);
      }
      if (suggestion) {
        parts.push(`可以这样做：${suggestion}`);
      }
      if (needAdultHelp) {
        parts.push("要告诉老师或家长，让大人帮忙。");
      }

      return parts.join("\n");
    })
    .filter(Boolean);
}

function formatFromStructuredData(data: PlainObject): string {
  const lines: string[] = ["小小安全侦探报告"];

  const directReport = getFirstText(data, [
    "answer",
    "report",
    "safety_report",
    "final_report",
    "message",
    "summary",
    "安全报告",
    "报告",
  ]);
  const sceneType = getFirstText(data, ["scene_type", "scene", "场景类型"]);
  const overallLevel = getFirstText(data, ["overall_risk_level", "overall_level", "risk_level", "总体风险等级"]);
  const childMessage = getFirstText(data, [
    "child_message",
    "child_friendly_message",
    "child_friendly_report",
    "children_message",
    "儿童提示",
    "儿童版提示",
    "安全提醒",
  ]);
  const slogan = getFirstText(data, ["safety_slogan", "slogan", "安全口诀"]);
  const uncertainty = getFirstText(data, ["uncertainty", "不确定说明"]);
  const childObservation = getFirstText(data, ["child_observation", "孩子观察", "小朋友观察"]);
  const afterSummary = getFirstText(data, [
    "after_summary",
    "after_image_summary",
    "rectification_summary",
    "fix_result",
    "整改结果",
    "整改后说明",
  ]);
  const beforeSummary = getFirstText(data, [
    "before_summary",
    "before_image_summary",
    "scene_observation",
    "observation",
    "画面观察",
    "整改前说明",
  ]);
  const observedObjects = getFirstList(data, ["observed_objects", "objects", "看到的物品", "画面内容"]);
  const suggestions = getFirstList(data, ["suggestions", "safety_suggestions", "advice", "安全建议", "建议"]);
  const risks = formatRisks(data.risks ?? data.risk_items ?? data.risk_cards ?? data["风险列表"]);

  if (directReport && !directReport.trim().startsWith("{")) {
    lines.push(`\n${directReport}`);
  }

  if (sceneType) {
    lines.push(`\n场景：${sceneType}`);
  }

  if (beforeSummary) {
    lines.push(`\n我看到了：${beforeSummary}`);
  }

  if (observedObjects.length > 0) {
    lines.push(`\n我看到了：${observedObjects.slice(0, 8).join("、")}`);
  }

  if (childObservation) {
    lines.push(`\n小朋友说：${childObservation}`);
  }

  if (risks.length > 0) {
    lines.push(`\n发现的小危险：\n${risks.join("\n\n")}`);
  }

  if (overallLevel) {
    lines.push(`\n总体提醒：${overallLevel}风险`);
  }

  if (afterSummary) {
    lines.push(`\n整改后：${afterSummary}`);
  }

  if (suggestions.length > 0) {
    lines.push(`\n可以这样做：\n${suggestions.map((item, index) => `${index + 1}. ${item}`).join("\n")}`);
  }

  if (childMessage) {
    lines.push(`\n给小朋友的话：${childMessage}`);
  }

  if (slogan) {
    lines.push(`\n安全口诀：${slogan}`);
  }

  if (uncertainty) {
    lines.push(`\n我不确定的地方：${uncertainty}`);
  }

  if (lines.length === 1) {
    const readableItems = Object.entries(data)
      .map(([key, value]) => {
        const text = Array.isArray(value) ? value.map(asText).filter(Boolean).join("、") : asText(value);
        return text ? `${key}：${text}` : "";
      })
      .filter(Boolean);

    if (readableItems.length > 0) {
      return ["小小安全侦探报告", ...readableItems.map((item) => `\n${item}`)].join("");
    }

    return "小小安全侦探报告\n\nAI 已完成检查，请老师或家长一起查看调试信息里的原始结果。";
  }

  return lines.join("\n");
}

export function formatChildFriendlyReport(data: AnalyzeResponse): string {
  const structuredFromAnswer = parseMaybeJson(data.answer);
  if (structuredFromAnswer) {
    return formatFromStructuredData(structuredFromAnswer);
  }

  const structuredFromAnalysis = parseMaybeJson(data.analysis_json);
  if (structuredFromAnalysis) {
    return formatFromStructuredData(structuredFromAnalysis);
  }

  const answerText = asText(data.answer);
  if (answerText) {
    return answerText;
  }

  return "AI 已完成检查，但没有返回安全报告内容。";
}
