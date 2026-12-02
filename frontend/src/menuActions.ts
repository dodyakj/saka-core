/* ir.ui.menu client — menus come from /api/menus (MenuCatalog + addon manifests + user edits). */

export interface UiMenu {
  id: string;
  xmlId: string;
  name: string;
  parentId?: string | null;
  sequence: number;
  action?: string | null;
  module: string;
  edition: 'CORE' | 'PRIME';
  debugOnly: boolean;
  icon?: string | null;
}

export interface MenuNode extends UiMenu {
  children: MenuNode[];
}

/** Build the visible tree (debug-only menus hidden unless ?debug). */
export function buildMenuTree(menus: UiMenu[], debug: boolean): MenuNode[] {
  const nodes = new Map<string, MenuNode>();
  menus.filter((m) => debug || !m.debugOnly).forEach((m) => nodes.set(m.id, { ...m, children: [] }));
  const roots: MenuNode[] = [];
  nodes.forEach((n) => {
    if (n.parentId && nodes.has(n.parentId)) nodes.get(n.parentId)!.children.push(n);
    else if (!n.parentId) roots.push(n);
  });
  const sort = (xs: MenuNode[]) => {
    xs.sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name));
    xs.forEach((x) => sort(x.children));
  };
  sort(roots);
  // drop empty folders (no action, no visible children)
  const prune = (xs: MenuNode[]): MenuNode[] =>
    xs
      .map((x) => ({ ...x, children: prune(x.children) }))
      .filter((x) => x.action || x.children.length > 0);
  return prune(roots);
}

/** Root menu for a web-client app id (action "app:<id>"). */
export const rootForApp = (tree: MenuNode[], app: string) => tree.find((r) => r.action === `app:${app}`);

export type MenuAction =
  | { kind: 'app'; app: string }
  | { kind: 'sales' | 'purchase' | 'invoicing' | 'accounting' | 'inventory' | 'mrp'; tab: string }
  | { kind: 'settings'; tab: string }
  | { kind: 'technical'; target: 'models' | 'model' | 'page'; value?: string }
  | { kind: 'dbmanager' }
  | { kind: 'none' };

export function parseAction(action?: string | null): MenuAction {
  if (!action) return { kind: 'none' };
  if (action === 'dbmanager') return { kind: 'dbmanager' };
  if (action === 'technical:models') return { kind: 'technical', target: 'models' };
  const [prefix, ...rest] = action.split(':');
  const value = rest.join(':');
  switch (prefix) {
    case 'app':
      return { kind: 'app', app: value };
    case 'sales':
    case 'purchase':
    case 'invoicing':
    case 'accounting':
    case 'inventory':
    case 'mrp':
      return { kind: prefix, tab: value };
    case 'settings':
      return { kind: 'settings', tab: value };
    case 'technical':
      if (value.startsWith('model:')) return { kind: 'technical', target: 'model', value: value.slice(6) };
      if (value.startsWith('page:')) return { kind: 'technical', target: 'page', value: value.slice(5) };
      return { kind: 'technical', target: 'models' };
    default:
      return { kind: 'none' };
  }
}
