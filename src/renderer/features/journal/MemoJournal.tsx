import { useEffect, useMemo, useState } from 'react';
import type {
  LibraryAsset,
  LibraryIdea,
  LibraryPage,
} from '../../../shared/models';
import { mediaUrl } from '../../platform/media-url';
import { startResourceDrag } from '../../platform/resource-drag';
import { kindLabel } from '../resources';
import { ActivityCalendar } from './ActivityCalendar';
import { MemoComposer } from './MemoComposer';
import {
  allIdeaTags,
  buildTagTree,
  extractInlineTags,
  formatDayHeading,
  formatTimeClock,
  localDateKey,
  matchesTagPrefix,
  mergeMemoTags,
  parseMemoLines,
  todayDateKey,
  toggleMemoTaskLine,
  type TagTreeNode,
} from './memo-tags';

type QuickFilter = 'all' | 'diary' | 'visual' | 'random' | null;

function TagTreeBranch({
  node,
  activeTag,
  onSelectTag,
}: {
  node: TagTreeNode;
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const isSelected = activeTag === node.fullTag;
  const hasChildren = node.children.length > 0;

  return (
    <div className="tag-tree-item">
      <div className={`tag-tree-row ${isSelected ? 'active' : ''}`}>
        {hasChildren ? (
          <button
            type="button"
            className="tag-expand"
            aria-label={expanded ? '折叠子标签' : '展开子标签'}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? '▾' : '▸'}
          </button>
        ) : (
          <span className="tag-expand-spacer" />
        )}
        <button
          type="button"
          className="tag-tree-btn"
          onClick={() => onSelectTag(isSelected ? null : node.fullTag)}
        >
          <span className="tag-hash">#</span>
          <span className="tag-name">{node.name}</span>
          <small>{node.count}</small>
        </button>
      </div>
      {hasChildren && expanded && (
        <div className="tag-tree-children">
          {node.children.map((child) => (
            <TagTreeBranch
              key={child.fullTag}
              node={child}
              activeTag={activeTag}
              onSelectTag={onSelectTag}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function MemoJournal({
  refresh,
  busy,
  hasActiveProject,
  selected,
  projectName,
  onProjectNameChange,
  onToggleSelect,
  onClearSelect,
  onIncubate,
  onPick,
  onAddToProject,
  onOpenLibrary,
  onSaved,
  onRun,
  onNotice,
}: {
  refresh: number;
  busy: boolean;
  hasActiveProject: boolean;
  selected: string[];
  projectName: string;
  onProjectNameChange: (value: string) => void;
  onToggleSelect: (id: string) => void;
  onClearSelect: () => void;
  onIncubate: () => void;
  onPick: (kind: 'idea' | 'asset', id: string) => void;
  onAddToProject?: (id: string) => void;
  onOpenLibrary?: () => void;
  onSaved: () => void;
  onRun: (action: () => Promise<unknown>) => Promise<boolean>;
  onNotice: (message: string) => void;
}) {
  const [pages, setPages] = useState<LibraryPage[]>([]);
  const [searchPage, setSearchPage] = useState<LibraryPage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [search, setSearch] = useState('');
  const [randomSeed, setRandomSeed] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editDate, setEditDate] = useState('');

  useEffect(() => {
    let active = true;
    window.watercut
      .readLibrary({ limit: 100, offset: 0 })
      .then((firstPage) => {
        if (active) setPages([firstPage]);
      })
      .catch((error) => {
        if (active) {
          onNotice(
            `读取随心记失败：${error instanceof Error ? error.message : String(error)}`,
          );
        }
      });
    return () => {
      active = false;
    };
  }, [refresh]);

  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setSearchPage(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      window.watercut
        .readLibrary({ search: q, limit: 100, offset: 0 })
        .then((res) => {
          if (active) setSearchPage(res);
        })
        .catch(() => undefined);
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, refresh]);

  const headPage = pages[0] ?? null;
  const libraryId = headPage?.id ?? '';
  const totalIdeas = headPage?.totalIdeas ?? 0;

  const allIdeas = useMemo(() => {
    const map = new Map<string, LibraryIdea>();
    for (const page of pages) {
      for (const idea of page.ideas) {
        if (!idea.hidden && !map.has(idea.id)) map.set(idea.id, idea);
      }
    }
    if (searchPage) {
      for (const idea of searchPage.ideas) {
        if (!idea.hidden && !map.has(idea.id)) map.set(idea.id, idea);
      }
    }
    return [...map.values()].sort((a, b) =>
      (b.occurredAt ?? b.recordedAt).localeCompare(
        a.occurredAt ?? a.recordedAt,
      ),
    );
  }, [pages, searchPage]);

  const assetLookup = useMemo(() => {
    const map = new Map<string, LibraryAsset>();
    const sources = searchPage ? [...pages, searchPage] : pages;
    for (const page of sources) {
      for (const asset of page.assets) map.set(asset.id, asset);
      for (const asset of page.referenceAssets) map.set(asset.id, asset);
    }
    return map;
  }, [pages, searchPage]);

  const dailyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const idea of allIdeas) {
      const key = localDateKey(idea.occurredAt ?? idea.recordedAt);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [allIdeas]);

  const tagTree = useMemo(() => buildTagTree(allIdeas), [allIdeas]);

  const recentTags = useMemo(
    () => tagTree.slice(0, 6).map((node) => node.fullTag),
    [tagTree],
  );

  const filteredIdeas = useMemo(() => {
    const normalizedSearch = search.normalize('NFKC').trim().toLowerCase();
    const list = allIdeas.filter((idea) => {
      if (selectedDate) {
        const key = localDateKey(idea.occurredAt ?? idea.recordedAt);
        if (key !== selectedDate) return false;
      }
      if (activeTag && !matchesTagPrefix(idea, activeTag)) return false;
      if (quickFilter === 'diary') {
        const isDiary =
          matchesTagPrefix(idea, '日记') ||
          matchesTagPrefix(idea, '随笔') ||
          matchesTagPrefix(idea, 'diary');
        if (!isDiary) return false;
      } else if (quickFilter === 'visual') {
        if (idea.media.length === 0 && idea.kind === 'note') return false;
      }
      if (normalizedSearch) {
        const haystack =
          `${idea.text} ${idea.tags} ${idea.notes} ${idea.payload.location} ${idea.payload.weather}`
            .normalize('NFKC')
            .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });

    if (quickFilter === 'random' && list.length > 0) {
      const index =
        Math.abs((randomSeed * 2654435761 + list.length) | 0) % list.length;
      return [list[index]!];
    }
    return list;
  }, [activeTag, allIdeas, quickFilter, randomSeed, search, selectedDate]);

  const groupedDays = useMemo(() => {
    const todayKey = todayDateKey();
    const groups = new Map<string, LibraryIdea[]>();
    for (const idea of filteredIdeas) {
      const key = localDateKey(idea.occurredAt ?? idea.recordedAt);
      const bucket = groups.get(key);
      if (bucket) bucket.push(idea);
      else groups.set(key, [idea]);
    }
    return [...groups.entries()].map(([dateKey, items]) => ({
      dateKey,
      heading: formatDayHeading(dateKey, todayKey),
      items,
    }));
  }, [filteredIdeas]);

  async function handleLoadMore() {
    if (loadingMore || allIdeas.length >= totalIdeas) return;
    setLoadingMore(true);
    try {
      const nextPage = await window.watercut.readLibrary({
        limit: 100,
        offset: allIdeas.length,
      });
      setPages((prev) => [...prev, nextPage]);
    } catch (error) {
      onNotice(
        `加载更多失败：${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleToggleTask(idea: LibraryIdea, lineIndex: number) {
    const nextText = toggleMemoTaskLine(idea.text, lineIndex);
    if (nextText === idea.text) return;
    try {
      await window.watercut.saveLibraryIdea({
        id: idea.id,
        expectedVersion: idea.version,
        kind: idea.kind,
        text: nextText,
        tags: mergeMemoTags(nextText, idea.tags),
        notes: idea.notes,
        payload: idea.payload,
        occurredAt: idea.occurredAt,
        media: idea.media,
      });
      onSaved();
    } catch (error) {
      onNotice(
        `更新待办失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  function startInlineEdit(idea: LibraryIdea) {
    setEditingId(idea.id);
    setEditDraft(idea.text);
    setEditTags(idea.tags);
    setEditDate(localDateKey(idea.occurredAt ?? idea.recordedAt));
  }

  async function saveInlineEdit(idea: LibraryIdea) {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    const oldDateKey = localDateKey(idea.occurredAt ?? idea.recordedAt);
    let nextOccurred = idea.occurredAt;
    if (editDate && editDate !== oldDateKey) {
      const baseClock = new Date(idea.occurredAt ?? idea.recordedAt);
      const [y, m, d] = editDate.split('-').map(Number);
      const updated = new Date(
        y,
        (m || 1) - 1,
        d || 1,
        Number.isNaN(baseClock.getTime()) ? 12 : baseClock.getHours(),
        Number.isNaN(baseClock.getTime()) ? 0 : baseClock.getMinutes(),
      );
      nextOccurred = updated.toISOString();
    }
    try {
      await window.watercut.saveLibraryIdea({
        id: idea.id,
        expectedVersion: idea.version,
        kind: idea.kind,
        text: trimmed,
        tags: mergeMemoTags(trimmed, editTags),
        notes: idea.notes,
        payload: idea.payload,
        occurredAt: nextOccurred,
        media: idea.media,
      });
      setEditingId(null);
      onNotice('随心记已更新');
      onSaved();
    } catch (error) {
      onNotice(
        `保存修改失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const streamVisible =
    quickFilter !== null ||
    selectedDate !== null ||
    activeTag !== null ||
    search.trim().length > 0;

  const hasFilters =
    !!selectedDate ||
    !!activeTag ||
    (quickFilter !== null && quickFilter !== 'all') ||
    search.trim().length > 0;

  return (
    <div className="memo-journal">
      <aside className="journal-sidebar" aria-label="日历与标签筛选">
        <div className="journal-stats">
          <div>
            <strong>{totalIdeas}</strong>
            <span>记录</span>
          </div>
          <div>
            <strong>{dailyCounts.size}</strong>
            <span>活跃日</span>
          </div>
          <div>
            <strong>{tagTree.length}</strong>
            <span>标签</span>
          </div>
        </div>

        <ActivityCalendar
          dailyCounts={dailyCounts}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
        />

        <nav className="journal-views" aria-label="时间流视图">
          <button
            type="button"
            className={
              quickFilter === 'all' && !activeTag && !selectedDate
                ? 'active'
                : ''
            }
            onClick={() => {
              if (quickFilter === 'all' && !activeTag && !selectedDate) {
                setQuickFilter(null);
              } else {
                setQuickFilter('all');
                setActiveTag(null);
                setSelectedDate(null);
              }
            }}
          >
            <span>全部时间流</span>
            <small>{allIdeas.length}</small>
          </button>
          <button
            type="button"
            className={quickFilter === 'diary' ? 'active' : ''}
            onClick={() =>
              setQuickFilter((prev) => (prev === 'diary' ? null : 'diary'))
            }
          >
            <span>日记与随笔</span>
          </button>
          <button
            type="button"
            className={quickFilter === 'visual' ? 'active' : ''}
            onClick={() =>
              setQuickFilter((prev) => (prev === 'visual' ? null : 'visual'))
            }
          >
            <span>画面与情绪</span>
          </button>
          <button
            type="button"
            className={quickFilter === 'random' ? 'active' : ''}
            onClick={() => {
              setQuickFilter('random');
              setRandomSeed((s) => s + 1);
            }}
          >
            <span>随机漫步回顾</span>
          </button>
        </nav>

        <section className="journal-tags-panel" aria-label="标签树">
          <div className="journal-tags-header">
            <span>标签分类</span>
            {activeTag && (
              <button
                type="button"
                className="quiet"
                onClick={() => setActiveTag(null)}
              >
                清除
              </button>
            )}
          </div>
          {tagTree.length === 0 ? (
            <p className="muted journal-tags-empty">
              正文中输入 #日记 或 #灵感/空镜 会自动生成层级目录
            </p>
          ) : (
            <div className="tag-tree-list">
              {tagTree.map((node) => (
                <TagTreeBranch
                  key={node.fullTag}
                  node={node}
                  activeTag={activeTag}
                  onSelectTag={setActiveTag}
                />
              ))}
            </div>
          )}
        </section>
        {onOpenLibrary && (
          <button
            type="button"
            className="secondary full-width compact-btn"
            onClick={onOpenLibrary}
          >
            去总库管理素材与收纳盒 →
          </button>
        )}
      </aside>

      <div className="journal-stream-col">
        <MemoComposer
          libraryId={libraryId}
          busy={busy}
          activeDate={selectedDate}
          recentTags={recentTags}
          onSaved={() => {
            if (
              quickFilter === null &&
              !selectedDate &&
              !activeTag &&
              !search.trim()
            ) {
              setQuickFilter('all');
            }
            onSaved();
          }}
          onNotice={onNotice}
        />

        <div className="journal-toolbar">
          <input
            className="search"
            aria-label="搜索日记与灵感"
            placeholder="搜索全库日记、灵感、标签或地点…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              if (event.target.value.trim() && quickFilter === null) {
                setQuickFilter('all');
              }
            }}
          />
          {quickFilter === 'random' && (
            <button
              type="button"
              className="secondary compact-btn"
              onClick={() => setRandomSeed((s) => s + 1)}
            >
              换一条回顾
            </button>
          )}
          {hasFilters && (
            <div className="journal-active-filters">
              {selectedDate && (
                <button
                  type="button"
                  className="filter-pill"
                  onClick={() => setSelectedDate(null)}
                >
                  日期：{selectedDate} ×
                </button>
              )}
              {activeTag && (
                <button
                  type="button"
                  className="filter-pill"
                  onClick={() => setActiveTag(null)}
                >
                  #{activeTag} ×
                </button>
              )}
              {quickFilter !== null && quickFilter !== 'all' && (
                <button
                  type="button"
                  className="filter-pill"
                  onClick={() => setQuickFilter('all')}
                >
                  {quickFilter === 'diary'
                    ? '仅看日记'
                    : quickFilter === 'visual'
                      ? '画面与情绪'
                      : '随机漫步'}{' '}
                  ×
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            className="quiet"
            onClick={() => {
              if (streamVisible) {
                setSelectedDate(null);
                setActiveTag(null);
                setQuickFilter(null);
                setSearch('');
              } else {
                setQuickFilter('all');
              }
            }}
          >
            {streamVisible ? '专注输入' : `展开记录 (${totalIdeas})`}
          </button>
        </div>

        {streamVisible && (
          <>
            {selected.length > 0 && (
              <div className="journal-incubate-bar">
                <span>已选 {selected.length} 条记录</span>
                <input
                  aria-label="新视频项目名称"
                  placeholder="输入新视频项目名称…"
                  value={projectName}
                  onChange={(event) => onProjectNameChange(event.target.value)}
                />
                <button
                  type="button"
                  className="primary-cta compact-btn"
                  disabled={busy}
                  onClick={onIncubate}
                >
                  孵化为视频项目
                </button>
                <button type="button" className="quiet" onClick={onClearSelect}>
                  取消勾选
                </button>
              </div>
            )}

            {groupedDays.length === 0 ? (
              <div className="empty-state journal-empty">
                {hasFilters ? (
                  <>
                    <p>没有找到符合当前日期或标签筛选的记录。</p>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setSelectedDate(null);
                        setActiveTag(null);
                        setQuickFilter('all');
                        setSearch('');
                      }}
                    >
                      查看全部时间流
                    </button>
                  </>
                ) : (
                  <p>
                    在上方输入框写下今天的第一条日记或画面闪念吧。平时随手记，创作时直接勾选孵化为分镜项目。
                  </p>
                )}
              </div>
            ) : (
              <div className="journal-timeline">
                {groupedDays.map((group) => (
                  <section key={group.dateKey} className="journal-day-group">
                    <header className="journal-day-header">
                      <h2>{group.heading.title}</h2>
                      <span className="muted">{group.heading.subtitle}</span>
                      <small>{group.items.length} 条</small>
                    </header>
                    <div className="journal-day-cards">
                      {group.items.map((idea) => {
                        const isChecked = selected.includes(idea.id);
                        const isEditing = editingId === idea.id;
                        const inlineTags = new Set(
                          extractInlineTags(idea.text),
                        );
                        const extraTags = allIdeaTags(idea).filter(
                          (t) => !inlineTags.has(t),
                        );
                        const parsedLines = parseMemoLines(idea.text);

                        return (
                          <article
                            key={idea.id}
                            className={`memo-card ${isChecked ? 'selected' : ''}`}
                            draggable={!isEditing}
                            onDragStart={(event) =>
                              startResourceDrag(event, {
                                scope: 'library',
                                scopeId: libraryId,
                                kind: 'idea',
                                id: idea.id,
                              })
                            }
                          >
                            <div className="memo-card-top">
                              <label className="memo-select-box">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  aria-label="勾选此记录用于孵化项目"
                                  onChange={() => onToggleSelect(idea.id)}
                                />
                                <time>
                                  {formatTimeClock(
                                    idea.occurredAt ?? idea.recordedAt,
                                  )}
                                </time>
                              </label>
                              {idea.kind !== 'note' && (
                                <span className="kind-label">
                                  {kindLabel[idea.kind]}
                                </span>
                              )}
                              {(idea.payload.location ||
                                idea.payload.timeOfDay ||
                                idea.payload.weather) && (
                                <span className="memo-scene-meta">
                                  {[
                                    idea.payload.location,
                                    idea.payload.timeOfDay,
                                    idea.payload.weather,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              )}
                              <div className="memo-card-actions">
                                <button
                                  type="button"
                                  className="quiet"
                                  onClick={() => startInlineEdit(idea)}
                                >
                                  编辑
                                </button>
                                <button
                                  type="button"
                                  className="quiet"
                                  onClick={() => onPick('idea', idea.id)}
                                >
                                  详情与回响
                                </button>
                                {hasActiveProject && onAddToProject && (
                                  <button
                                    type="button"
                                    className="quiet"
                                    onClick={() => onAddToProject(idea.id)}
                                  >
                                    送入项目
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="quiet"
                                  onClick={() =>
                                    void onRun(async () => {
                                      await window.watercut.hideLibraryItem(
                                        'idea',
                                        idea.id,
                                        true,
                                      );
                                      return true;
                                    })
                                  }
                                >
                                  归档
                                </button>
                              </div>
                            </div>

                            {idea.payload.colors.length > 0 && (
                              <div className="memo-palette">
                                {idea.payload.colors.map((hex) => (
                                  <i
                                    key={hex}
                                    style={{ background: hex }}
                                    title={hex}
                                  />
                                ))}
                              </div>
                            )}

                            {isEditing ? (
                              <div className="memo-inline-editor">
                                <textarea
                                  ref={(el) => {
                                    if (!el) return;
                                    el.style.height = 'auto';
                                    el.style.height = `${Math.max(96, el.scrollHeight)}px`;
                                  }}
                                  rows={4}
                                  aria-label="编辑记录正文"
                                  value={editDraft}
                                  onChange={(event) =>
                                    setEditDraft(event.target.value)
                                  }
                                  onKeyDown={(event) => {
                                    if (
                                      (event.ctrlKey || event.metaKey) &&
                                      event.key === 'Enter'
                                    ) {
                                      event.preventDefault();
                                      void saveInlineEdit(idea);
                                    } else if (event.key === 'Escape') {
                                      setEditingId(null);
                                    }
                                  }}
                                />
                                <div className="memo-inline-editor-bar">
                                  <input
                                    aria-label="补充标签"
                                    placeholder="补充标签（逗号分隔）"
                                    value={editTags}
                                    onChange={(event) =>
                                      setEditTags(event.target.value)
                                    }
                                  />
                                  <input
                                    type="date"
                                    aria-label="修改记录日期"
                                    value={editDate}
                                    onChange={(event) =>
                                      setEditDate(event.target.value)
                                    }
                                  />
                                  <button
                                    type="button"
                                    className="quiet"
                                    onClick={() => setEditingId(null)}
                                  >
                                    取消
                                  </button>
                                  <button
                                    type="button"
                                    className="primary-cta compact-btn"
                                    onClick={() => void saveInlineEdit(idea)}
                                  >
                                    保存
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div
                                className="memo-card-content"
                                onDoubleClick={() => startInlineEdit(idea)}
                              >
                                {parsedLines.map((line) => (
                                  <p
                                    key={line.lineIndex}
                                    className={
                                      line.task
                                        ? `memo-task-line ${line.task.checked ? 'done' : ''}`
                                        : 'memo-line'
                                    }
                                  >
                                    {line.task && (
                                      <input
                                        type="checkbox"
                                        checked={line.task.checked}
                                        aria-label="切换待办状态"
                                        onChange={() =>
                                          void handleToggleTask(
                                            idea,
                                            line.lineIndex,
                                          )
                                        }
                                      />
                                    )}
                                    <span>
                                      {line.segments.map((seg, idx) =>
                                        seg.kind === 'tag' ? (
                                          <button
                                            key={idx}
                                            type="button"
                                            className="inline-tag"
                                            onClick={() =>
                                              setActiveTag(
                                                activeTag === seg.tag
                                                  ? null
                                                  : seg.tag,
                                              )
                                            }
                                          >
                                            {seg.raw}
                                          </button>
                                        ) : (
                                          <span key={idx}>{seg.value}</span>
                                        ),
                                      )}
                                    </span>
                                  </p>
                                ))}
                                {idea.notes && (
                                  <blockquote className="memo-notes">
                                    {idea.notes}
                                  </blockquote>
                                )}
                              </div>
                            )}

                            {idea.media.length > 0 && libraryId && (
                              <div className="memo-media-grid">
                                {idea.media.map((item) => {
                                  const asset = assetLookup.get(item.assetId);
                                  if (item.role === 'image') {
                                    return (
                                      <img
                                        key={`${item.assetId}-${item.position}`}
                                        loading="lazy"
                                        src={mediaUrl(libraryId, item.assetId)}
                                        alt={asset?.name ?? '灵感配图'}
                                        onClick={() =>
                                          onPick('asset', item.assetId)
                                        }
                                      />
                                    );
                                  }
                                  if (item.role === 'video') {
                                    return (
                                      <video
                                        key={`${item.assetId}-${item.position}`}
                                        controls
                                        preload="metadata"
                                        poster={
                                          asset?.thumbnail
                                            ? mediaUrl(
                                                libraryId,
                                                item.assetId,
                                                true,
                                              )
                                            : undefined
                                        }
                                        src={mediaUrl(libraryId, item.assetId)}
                                      />
                                    );
                                  }
                                  return (
                                    <div
                                      key={`${item.assetId}-${item.position}`}
                                      className="memo-audio-box"
                                    >
                                      <span>
                                        {asset?.name ?? '语音/音效记录'}
                                      </span>
                                      <audio
                                        controls
                                        preload="metadata"
                                        src={mediaUrl(libraryId, item.assetId)}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {extraTags.length > 0 && (
                              <div className="memo-extra-tags">
                                {extraTags.map((tag) => (
                                  <button
                                    key={tag}
                                    type="button"
                                    className="tag-pill"
                                    onClick={() =>
                                      setActiveTag(
                                        activeTag === tag ? null : tag,
                                      )
                                    }
                                  >
                                    #{tag}
                                  </button>
                                ))}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {allIdeas.length < totalIdeas && (
              <div className="journal-load-more">
                <button
                  type="button"
                  className="secondary"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore
                    ? '正在加载…'
                    : `加载更早的记录（已显示 ${allIdeas.length} / ${totalIdeas}）`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
