import type { Task, TaskRelationSummary } from "./types";

export function hierarchyTasks(matches: Task[], tasks: Task[]): Task[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visible = new Set(matches.map((task) => task.id));
  for (const task of matches) {
    let parent = task.relations.parent;
    while (parent && !visible.has(parent.id)) {
      const ancestor = byId.get(parent.id);
      if (!ancestor) break;
      visible.add(ancestor.id);
      parent = ancestor.relations.parent;
    }
  }
  return tasks.filter((task) => visible.has(task.id));
}

export function rootIssues(tasks: Task[]): Task[] {
  const ids = new Set(tasks.map((task) => task.id));
  return tasks.filter((task) => !task.relations.parent || !ids.has(task.relations.parent.id));
}

export function descendantProgress(issue: TaskRelationSummary | Task, byId: Map<string, Task>) {
  let done = 0, total = 0;
  const queue = [...(byId.get(issue.id)?.relations.subIssues ?? [])];
  const seen = new Set([issue.id]);
  for (const child of queue) {
    if (seen.has(child.id)) continue;
    seen.add(child.id);
    const current = byId.get(child.id) ?? child;
    total += 1;
    if (current.status === "done") done += 1;
    queue.push(...(byId.get(child.id)?.relations.subIssues ?? []));
  }
  return { done, total };
}
