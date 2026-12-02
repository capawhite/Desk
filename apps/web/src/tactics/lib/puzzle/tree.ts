import type { MoveNode } from "./types";

export function findChild(nodes: MoveNode[], uci: string): MoveNode | undefined {
  return nodes.find((node) => node.uci === uci);
}

/** Walk the first child at every ply (the stored main line). */
export function mainLine(nodes: MoveNode[]): MoveNode[] {
  const line: MoveNode[] = [];
  let current = nodes[0];
  while (current) {
    line.push(current);
    current = current.children[0];
  }
  return line;
}

export function mainLineUcis(nodes: MoveNode[]): string[] {
  return mainLine(nodes).map((node) => node.uci);
}

/** Remaining user-move choices after a sequence of UCI plies from the root. */
export function nodesAfterUcis(root: MoveNode[], ucis: string[]): MoveNode[] | null {
  let nodes = root;
  for (const uci of ucis) {
    const next = findChild(nodes, uci);
    if (!next) return null;
    nodes = next.children;
  }
  return nodes;
}

export function collectSolutionLeaves(nodes: MoveNode[]): MoveNode[] {
  const leaves: MoveNode[] = [];
  const visit = (list: MoveNode[]) => {
    for (const node of list) {
      if (node.children.length === 0) {
        if (node.is_solution) leaves.push(node);
      } else {
        visit(node.children);
      }
    }
  };
  visit(nodes);
  return leaves;
}

/** Deepest ply count in the authored tree (user + opponent moves). */
export function maxTreePlies(nodes: MoveNode[]): number {
  let best = 0;
  const visit = (list: MoveNode[], depth: number) => {
    if (list.length === 0) {
      best = Math.max(best, depth);
      return;
    }
    for (const node of list) {
      visit(node.children, depth + 1);
    }
  };
  visit(nodes, 0);
  return best;
}
