import { tagsOf } from '../../../shared/schemas';

export type TagTreeNode = {
  name: string;
  fullTag: string;
  count: number;
  children: TagTreeNode[];
};

export type MemoTextSegment =
  | { kind: 'text'; value: string }
  | { kind: 'tag'; raw: string; tag: string };

export type ParsedMemoLine = {
  lineIndex: number;
  task: null | { checked: boolean };
  segments: MemoTextSegment[];
};

const INLINE_TAG_RE =
  /(^|[\s,，;；(（[【])#([\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/gu;

function isHexColorToken(token: string): boolean {
  return /^[0-9a-f]{6}$/i.test(token) || /^[0-9a-f]{3}$/i.test(token);
}

export function normalizeTag(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .replace(/^#+/, '')
    .replace(/\/+/g, '/')
    .replace(/^\/|\/$/g, '')
    .toLocaleLowerCase();
}

export function extractInlineTags(text: string): string[] {
  const found: string[] = [];
  const normalizedText = text.normalize('NFKC');
  for (const match of normalizedText.matchAll(INLINE_TAG_RE)) {
    const rawTag = match[2] ?? '';
    if (!rawTag || isHexColorToken(rawTag)) continue;
    const clean = normalizeTag(rawTag);
    if (clean && !found.includes(clean)) found.push(clean);
  }
  return found;
}

export function allIdeaTags(idea: { tags: string; text: string }): string[] {
  const explicit = tagsOf(idea.tags).map(normalizeTag).filter(Boolean);
  const inline = extractInlineTags(idea.text);
  return [...new Set([...explicit, ...inline])];
}

export function mergeMemoTags(text: string, existingTags = ''): string {
  const combined = [
    ...new Set([
      ...tagsOf(existingTags).map(normalizeTag).filter(Boolean),
      ...extractInlineTags(text),
    ]),
  ];
  let result = '';
  for (const tag of combined) {
    const next = result ? `${result}, ${tag}` : tag;
    if (next.length > 500) break;
    result = next;
  }
  return result;
}

export function matchesTagPrefix(
  idea: { tags: string; text: string },
  filterTag: string,
): boolean {
  const target = normalizeTag(filterTag);
  if (!target) return true;
  return allIdeaTags(idea).some(
    (tag) => tag === target || tag.startsWith(`${target}/`),
  );
}

export function buildTagTree(
  ideas: ReadonlyArray<{ tags: string; text: string }>,
): TagTreeNode[] {
  const counts = new Map<string, number>();
  for (const idea of ideas) {
    const seenPrefixes = new Set<string>();
    for (const tag of allIdeaTags(idea)) {
      const parts = tag.split('/').filter(Boolean);
      let prefix = '';
      for (const part of parts) {
        prefix = prefix ? `${prefix}/${part}` : part;
        seenPrefixes.add(prefix);
      }
    }
    for (const prefix of seenPrefixes) {
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
    }
  }

  const nodeMap = new Map<string, TagTreeNode>();
  const roots: TagTreeNode[] = [];

  const sortedKeys = [...counts.keys()].sort(
    (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b),
  );

  for (const fullTag of sortedKeys) {
    const parts = fullTag.split('/');
    const name = parts[parts.length - 1] ?? fullTag;
    const node: TagTreeNode = {
      name,
      fullTag,
      count: counts.get(fullTag) ?? 0,
      children: [],
    };
    nodeMap.set(fullTag, node);
    if (parts.length > 1) {
      const parentKey = parts.slice(0, -1).join('/');
      const parent = nodeMap.get(parentKey);
      if (parent) {
        parent.children.push(node);
        continue;
      }
    }
    roots.push(node);
  }

  const sortNodes = (nodes: TagTreeNode[]) => {
    nodes.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    for (const node of nodes) sortNodes(node.children);
  };
  sortNodes(roots);
  return roots;
}

function splitLineSegments(content: string): MemoTextSegment[] {
  const segments: MemoTextSegment[] = [];
  let cursor = 0;
  for (const match of content.matchAll(INLINE_TAG_RE)) {
    const fullMatch = match[0] ?? '';
    const leading = match[1] ?? '';
    const rawTag = match[2] ?? '';
    const matchStart = match.index ?? 0;
    if (!rawTag || isHexColorToken(rawTag)) continue;
    const hashStart = matchStart + leading.length;
    if (hashStart > cursor) {
      segments.push({
        kind: 'text',
        value: content.slice(cursor, hashStart),
      });
    }
    segments.push({
      kind: 'tag',
      raw: `#${rawTag}`,
      tag: normalizeTag(rawTag),
    });
    cursor = matchStart + fullMatch.length;
  }
  if (cursor < content.length) {
    segments.push({ kind: 'text', value: content.slice(cursor) });
  }
  return segments.length ? segments : [{ kind: 'text', value: content }];
}

const TASK_LINE_RE = /^(\s*[-*]\s+\[([ xX])\]\s+)(.*)$/;

export function parseMemoLines(text: string): ParsedMemoLine[] {
  return text.split('\n').map((line, lineIndex) => {
    const taskMatch = line.match(TASK_LINE_RE);
    if (taskMatch) {
      const checked = (taskMatch[2] ?? '').toLowerCase() === 'x';
      const body = taskMatch[3] ?? '';
      return {
        lineIndex,
        task: { checked },
        segments: splitLineSegments(body),
      };
    }
    return {
      lineIndex,
      task: null,
      segments: splitLineSegments(line),
    };
  });
}

export function toggleMemoTaskLine(text: string, lineIndex: number): string {
  const lines = text.split('\n');
  const target = lines[lineIndex];
  if (target === undefined) return text;
  lines[lineIndex] = target.replace(
    /^(\s*[-*]\s+\[)([ xX])(\]\s+)/,
    (_all, prefix: string, state: string, suffix: string) =>
      `${prefix}${state.toLowerCase() === 'x' ? ' ' : 'x'}${suffix}`,
  );
  return lines.join('\n');
}

export function localDateKey(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return todayDateKey();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function formatDayHeading(
  dateKey: string,
  todayKey = todayDateKey(),
): { title: string; subtitle: string } {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const date = new Date(year, month - 1, day);
  const weekday = WEEKDAYS[date.getDay()] ?? '';
  const [todayYear] = todayKey.split('-').map(Number);

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayKey = localDateKey(yesterdayDate.toISOString());

  const dateLabel =
    year === todayYear ? `${month}月${day}日` : `${year}年${month}月${day}日`;

  if (dateKey === todayKey) {
    return { title: '今天', subtitle: `${dateLabel} · ${weekday}` };
  }
  if (dateKey === yesterdayKey) {
    return { title: '昨天', subtitle: `${dateLabel} · ${weekday}` };
  }
  return { title: dateLabel, subtitle: weekday };
}

export function formatTimeClock(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
