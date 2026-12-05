import { useState } from "react";
import { taskStatusLabel, useTaskboardI18n } from "../i18n";
import { descendantProgress } from "../issueHierarchy";
import type { Task, TaskRelationSummary } from "../types";
import { StatusIcon } from "./SemanticIcons";
import { IssueCheckbox } from "./IssueSelection";

export function IssueTree({ task, tasks, onOpenTask, open = false, onRemove }: {
  task: Task;
  tasks: Task[];
  onOpenTask: (task: TaskRelationSummary) => void;
  open?: boolean;
  onRemove?: (child: Task, parentId: string) => void;
}) {
  const { language, text } = useTaskboardI18n();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const byId = new Map(tasks.map((candidate) => [candidate.id, candidate]));
  const progress = descendantProgress(task, byId);
  if (!task.relations.subIssues.length) return null;
  function branch(issue: TaskRelationSummary, parentId: string, ancestors: Set<string>) {
    if (ancestors.has(issue.id)) return null;
    const child = byId.get(issue.id);
    const current = child ?? issue;
    const children = child?.relations.subIssues ?? [];
    const progress = descendantProgress(current, byId);
    const next = new Set(ancestors).add(issue.id);
    const row = <div className={`issue-tree-row${onRemove ? " issue-relation-row" : ""}`}>
      {children.length > 0 ? <button type="button" className="issue-tree-toggle"
        aria-label={text(`${expanded.has(issue.id) ? "收起" : "展开"} ${current.identifier} 的子议题`, `${expanded.has(issue.id) ? "Collapse" : "Expand"} ${current.identifier} sub-issues`)}
        aria-expanded={expanded.has(issue.id)} onClick={() => setExpanded((previous) => {
          const next = new Set(previous); if (next.has(issue.id)) next.delete(issue.id); else next.add(issue.id); return next;
        })}>{expanded.has(issue.id) ? "▾" : "▸"}</button> : <span className="issue-tree-toggle-spacer" /> }
      {child && <IssueCheckbox task={child} />}
      <StatusIcon status={current.status} size={13} />
      <button type="button" className="issue-tree-open" onClick={() => onOpenTask(current)}>
        <small>{current.externalKey ?? current.identifier}</small><span>{current.title}</span>
      </button>
      <span className="issue-tree-status">{taskStatusLabel(language, current.status)}</span>
      {progress.total > 0 && <span className="issue-tree-progress" title={text("所有层级子议题完成进度", "Completion across all descendant issues")}>{progress.done}/{progress.total}</span>}
      {child && onRemove && <button type="button" className="issue-tree-remove" aria-label={text(`移除 ${current.externalKey ?? current.identifier}`, `Remove ${current.externalKey ?? current.identifier}`)} onClick={() => onRemove(child, parentId)}>×</button>}
    </div>;
    return <div className="issue-tree-node" key={issue.id}>
      {row}
      {expanded.has(issue.id) && <div className="issue-tree-children">{children.map((item) => branch(item, issue.id, next))}</div>}
    </div>;
  }
  return <details className="issue-tree" open={open || undefined} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <summary><span>{text("子议题", "Sub-issues")}</span><progress value={progress.done} max={progress.total || 1} /><span>{progress.done}/{progress.total}</span></summary>
    <div className="issue-tree-children">{task.relations.subIssues.map((child) => branch(child, task.id, new Set([task.id])))}</div>
  </details>;
}
