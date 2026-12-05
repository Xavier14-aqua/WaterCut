import { describe, expect, it } from 'vitest';
import {
  buildTagTree,
  extractInlineTags,
  matchesTagPrefix,
  mergeMemoTags,
  parseMemoLines,
  toggleMemoTaskLine,
} from './memo-tags';

describe('memo-tags utilities', () => {
  it('extracts inline Chinese and hierarchical tags while ignoring hex colors', () => {
    const text =
      '今天傍晚去江边散步 #日记/随笔 拍到了蓝调时刻 #灵感/空镜 配色 #073bdf 很美';
    expect(extractInlineTags(text)).toEqual(['日记/随笔', '灵感/空镜']);
  });

  it('merges explicit tags and inline tags without duplicates', () => {
    const merged = mergeMemoTags('写一段 #日记/旅行 与 #雨夜', '雨夜, 街拍');
    expect(merged).toBe('雨夜, 街拍, 日记/旅行');
  });

  it('builds hierarchical tag trees and matches tag prefixes', () => {
    const ideas = [
      { text: '第一篇 #日记/随笔', tags: '日记/随笔' },
      { text: '第二篇 #日记/旅行', tags: '日记/旅行' },
      { text: '纯随笔 #日记', tags: '日记' },
      { text: '镜头 #空镜', tags: '空镜' },
    ];
    const tree = buildTagTree(ideas);
    expect(tree[0]?.fullTag).toBe('日记');
    expect(tree[0]?.count).toBe(3);
    expect(tree[0]?.children.map((c) => c.fullTag).sort()).toEqual([
      '日记/旅行',
      '日记/随笔',
    ]);
    expect(matchesTagPrefix(ideas[1]!, '日记')).toBe(true);
    expect(matchesTagPrefix(ideas[1]!, '日记/随笔')).toBe(false);
  });

  it('parses markdown task list lines and toggles checkbox state', () => {
    const raw = '今日计划 #日记\n- [ ] 整理空镜素材\n- [x] 写旁白初稿';
    const parsed = parseMemoLines(raw);
    expect(parsed[0]?.task).toBeNull();
    expect(parsed[1]?.task).toEqual({ checked: false });
    expect(parsed[2]?.task).toEqual({ checked: true });

    const toggled = toggleMemoTaskLine(raw, 1);
    expect(toggled).toContain('- [x] 整理空镜素材');
    const toggledBack = toggleMemoTaskLine(toggled, 1);
    expect(toggledBack).toContain('- [ ] 整理空镜素材');
  });
});
