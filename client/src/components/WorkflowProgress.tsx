import {
  BadgeCheck,
  Brain,
  CheckCircle2,
  GitBranch,
  ClipboardList,
  Eye,
  ImagePlus,
  Lightbulb,
  MessageSquareText,
  ShieldAlert,
} from "lucide-react";

const steps = [
  { label: "图片上传", icon: ImagePlus },
  { label: "孩子观察", icon: MessageSquareText },
  { label: "图片清晰度检查", icon: BadgeCheck },
  { label: "场景观察", icon: Eye },
  { label: "风险识别", icon: ShieldAlert },
  { label: "风险等级判断", icon: ClipboardList },
  { label: "整改对比", icon: GitBranch },
  { label: "安全建议生成", icon: Lightbulb },
  { label: "儿童化表达", icon: Brain },
  { label: "完成", icon: CheckCircle2 },
];

type WorkflowProgressProps = {
  activeStep: number;
  done: boolean;
};

export function WorkflowProgress({ activeStep, done }: WorkflowProgressProps) {
  return (
    <section className="panel workflow-panel" aria-label="工作流进度">
      <div className="section-title">
        <span>AI 工作流进度</span>
        <strong>{done ? "已完成" : "准备检查"}</strong>
      </div>

      <div className="workflow-grid">
        {steps.map((step, index) => {
          const Icon = step.icon;
          const state = done || index < activeStep ? "done" : index === activeStep ? "active" : "idle";

          return (
            <div className={`workflow-step ${state}`} key={step.label}>
              <div className="workflow-icon">
                <Icon size={20} />
              </div>
              <span>{step.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
