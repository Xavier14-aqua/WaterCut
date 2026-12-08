import { useMemo, useState } from 'react';
import type {
  Project,
  ResourceDrag,
  Shot,
  ShotListFilter,
} from '../../../shared/models';
import { filterShotList } from '../../../shared/creative';
import { mediaUrl } from '../../platform/media-url';
import { readResourceDrag } from '../../platform/resource-drag';
import { effectiveDurationMs } from '../../../shared/duration';
import { FrameGuide } from '../../ui/BlueprintArt';
export const statusLabel = {
  idea: '想法',
  written: '文案已定',
  to_shoot: '待拍',
  ready: '可用',
  locked: '定稿',
};
export function StoryboardView({
  project,
  busy,
  selected,
  onSelect,
  onAdd,
  onInsertAfter,
  onDuplicate,
  onPatch,
  onDrop,
  onDropFiles,
  onMove,
  onReorder,
  onDelete,
  checklist = false,
  onExport,
  filter = { onlyGaps: true },
  onFilter,
  onPDF,
  onNextStage,
  onGoScript,
}: {
  project: Project;
  busy: boolean;
  selected?: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onInsertAfter?: (shotId: string) => void;
  onDuplicate?: (shotId: string) => void;
  onPatch: (shot: Shot, patch: Partial<Shot>) => void;
  onDrop: (shotId: string, resource: ResourceDrag) => void;
  onDropFiles?: (shotId: string, files: File[]) => void;
  onMove: (id: string, offset: -1 | 1) => void;
  onReorder?: (ids: string[]) => void;
  onDelete: (id: string) => void;
  checklist?: boolean;
  onExport?: () => void;
  filter?: ShotListFilter;
  onFilter?: (filter: ShotListFilter) => void;
  onPDF?: () => void;
  onNextStage?: () => void;
  onGoScript?: () => void;
}) {
  const [mode, setMode] = useState('board');
  const [fileDropShotId, setFileDropShotId] = useState<string | null>(null);
  const bindingsByShot = useMemo(
      () => new Map(project.shotAssets.map((b) => [b.shotId, b])),
      [project.shotAssets],
    ),
    assetsById = useMemo(
      () => new Map(project.assets.map((a) => [a.id, a])),
      [project.assets],
    ),
    sourcesByShot = useMemo(() => {
      const map = new Map<string, typeof project.shotSources>();
      for (const s of project.shotSources) {
        let list = map.get(s.shotId);
        if (!list) map.set(s.shotId, (list = []));
        list.push(s);
      }
      return map;
    }, [project.shotSources]);
  const rows = checklist ? filterShotList(project, filter) : project.shots;
  const groups = checklist
    ? [
        ...new Set(
          rows.map(
            (s) => `${s.scene || '未分场景'} · ${s.timeOfDay || '昼夜待定'}`,
          ),
        ),
      ]
    : ['全部'];
  return (
    <section className="storyboard-view">
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            {checklist ? 'SHOT LIST' : 'STORYBOARD'}{' '}
            <span>{checklist ? '// 05_PRODUCTION' : '// 03_FRAMES'}</span>
          </p>
          <h1>{checklist ? '下一次拍摄，从这里开始' : '把画面排成故事'}</h1>
        </div>
        {checklist ? (
          <button disabled={busy} onClick={onExport}>
            导出 CSV
          </button>
        ) : (
          <div className="segmented">
            <button
              className={mode === 'board' ? 'active' : ''}
              onClick={() => setMode('board')}
            >
              故事板
            </button>
            <button
              className={mode === 'list' ? 'active' : ''}
              onClick={() => setMode('list')}
            >
              清单
            </button>
          </div>
        )}
      </div>
      {checklist && (
        <div className="shot-list-filters">
          <label>
            场景
            <select
              aria-label="清单场景"
              value={filter.scene ?? ''}
              onChange={(e) => onFilter?.({ ...filter, scene: e.target.value })}
            >
              <option value="">全部场景</option>
              {[
                ...new Set(project.shots.map((s) => s.scene).filter(Boolean)),
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            昼夜
            <select
              aria-label="清单昼夜"
              value={filter.timeOfDay ?? ''}
              onChange={(e) =>
                onFilter?.({ ...filter, timeOfDay: e.target.value })
              }
            >
              <option value="">全部昼夜</option>
              {[
                ...new Set(
                  project.shots.map((s) => s.timeOfDay).filter(Boolean),
                ),
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            道具
            <input
              aria-label="清单道具"
              placeholder="搜索道具"
              value={filter.props ?? ''}
              onChange={(e) => onFilter?.({ ...filter, props: e.target.value })}
            />
          </label>
          <label>
            拍摄准备
            <select
              aria-label="清单拍摄准备"
              value={filter.productionState ?? ''}
              onChange={(e) =>
                onFilter?.({
                  ...filter,
                  productionState: (e.target.value ||
                    undefined) as ShotListFilter['productionState'],
                })
              }
            >
              <option value="">全部状态</option>
              <option value="planned">计划中</option>
              <option value="filmed">已拍 / 已备齐</option>
              <option value="pickup">需要补拍</option>
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={filter.onlyGaps !== false}
              onChange={(e) =>
                onFilter?.({ ...filter, onlyGaps: e.target.checked })
              }
            />
            仅待拍 / 缺口
          </label>
          <button className="secondary" disabled={busy} onClick={onPDF}>
            导出当前筛选 PDF
          </button>
          <small className="muted">
            {rows.length} / {project.shots.length} 个镜头。CSV 和 PDF
            使用当前筛选。
          </small>
        </div>
      )}
      {!checklist && (
        <div className="toolbar">
          <button disabled={busy} onClick={onAdd}>
            + 镜头
          </button>
          <small className="muted">
            可从左侧资源栏或电脑文件夹直接拖入图片/视频设为画面，或拖动镜头卡换序。
          </small>
          {project.shots.length > 0 && onNextStage && (
            <button
              type="button"
              className="quiet next-stage-link"
              disabled={busy}
              onClick={onNextStage}
            >
              下一步：去粗剪看全片 →
            </button>
          )}
        </div>
      )}
      {!rows.length && (
        <div className="empty-state">
          <p>
            {checklist
              ? '当前没有待拍或缺少主画面的镜头。'
              : '从白板或脚本转入镜头，或手工添加第一个镜头。'}
          </p>
          {!checklist && (
            <div
              className="toolbar"
              style={{ justifyContent: 'center', marginTop: 10 }}
            >
              <button type="button" disabled={busy} onClick={onAdd}>
                + 添加第一个镜头
              </button>
              {onGoScript && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={onGoScript}
                >
                  ← 去脚本写正文转镜头
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {groups.map((group) => (
        <div key={group}>
          {checklist && <h3>{group}</h3>}
          <div
            className={
              mode === 'list' || checklist ? 'shots-table' : 'shots-grid'
            }
          >
            {rows
              .filter(
                (s) =>
                  !checklist ||
                  `${s.scene || '未分场景'} · ${s.timeOfDay || '昼夜待定'}` ===
                    group,
              )
              .map((shot) => {
                const binding = bindingsByShot.get(shot.id),
                  asset = binding ? assetsById.get(binding.assetId) : undefined,
                  sources = sourcesByShot.get(shot.id) ?? [],
                  duration = effectiveDurationMs(shot, asset, binding);
                return (
                  <article
                    className={`shot-tile ${selected === shot.id ? 'selected' : ''} ${shot.needsReview ? 'needs-review' : ''} ${fileDropShotId === shot.id ? 'file-drop-active' : ''}`}
                    key={shot.id}
                    draggable={!checklist && !busy && !!onReorder}
                    onDragStart={(e) => {
                      if (checklist || busy) return;
                      e.dataTransfer.setData(
                        'application/x-watercut-shot-card',
                        shot.id,
                      );
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={() => onSelect(shot.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (
                        e.dataTransfer.types.includes('Files') &&
                        fileDropShotId !== shot.id
                      ) {
                        setFileDropShotId(shot.id);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (
                        fileDropShotId === shot.id &&
                        !e.currentTarget.contains(
                          e.relatedTarget as Node | null,
                        )
                      ) {
                        setFileDropShotId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setFileDropShotId(null);
                      if (busy) return;
                      if (e.dataTransfer.files.length && onDropFiles) {
                        e.stopPropagation();
                        onDropFiles(shot.id, Array.from(e.dataTransfer.files));
                        return;
                      }
                      const draggedShotId = e.dataTransfer.getData(
                        'application/x-watercut-shot-card',
                      );
                      if (draggedShotId && !checklist && onReorder) {
                        if (draggedShotId === shot.id) return;
                        const ids = project.shots.map((s) => s.id),
                          from = ids.indexOf(draggedShotId),
                          to = ids.indexOf(shot.id);
                        if (from >= 0 && to >= 0) {
                          ids.splice(from, 1);
                          ids.splice(to, 0, draggedShotId);
                          onReorder(ids);
                        }
                        return;
                      }
                      const resource = readResourceDrag(e);
                      if (resource) onDrop(shot.id, resource);
                    }}
                  >
                    <div className="shot-tile-header">
                      <button
                        className="quiet shot-select"
                        aria-label={`查看镜头${shot.position + 1}详情`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onSelect(shot.id);
                        }}
                      >
                        <strong>
                          {String(shot.position + 1).padStart(2, '0')}
                        </strong>
                      </button>
                      <span>{statusLabel[shot.status]}</span>
                      <small>{(duration / 1000).toFixed(1)}s</small>
                    </div>
                    <div className="shot-picture">
                      {asset && !asset.missing && asset.kind === 'image' ? (
                        <img
                          loading="lazy"
                          src={mediaUrl(project.id, asset.id)}
                          alt={asset.name}
                        />
                      ) : asset?.thumbnail && !asset.missing ? (
                        <img
                          src={mediaUrl(project.id, asset.id, true)}
                          alt={asset.name}
                        />
                      ) : (
                        <span>
                          <FrameGuide cross />
                          {asset?.missing
                            ? '素材缺失'
                            : asset?.kind === 'video'
                              ? '视频主画面'
                              : '拖入图片或视频'}
                          <small>{shot.description || '画面待填写'}</small>
                        </span>
                      )}
                    </div>
                    <div className="shot-tile-body">
                      <textarea
                        aria-label={`镜头${shot.position + 1}画面`}
                        disabled={busy}
                        placeholder="画面描述"
                        value={shot.description}
                        onChange={(e) =>
                          onPatch(shot, {
                            description: e.target.value,
                          })
                        }
                      />
                      <textarea
                        aria-label={`镜头${shot.position + 1}动作对白`}
                        disabled={busy}
                        placeholder="动作 / 对白"
                        value={shot.actionDialogue}
                        onChange={(e) =>
                          onPatch(shot, {
                            actionDialogue: e.target.value,
                          })
                        }
                      />
                      <small
                        className="source-badge"
                        title={sources.map((s) => s.excerpt).join('\n')}
                      >
                        {sources.length
                          ? `↗ ${sources.length} 条来源`
                          : '手工镜头'}
                        {shot.needsReview ? ' · ⚑ 待优化' : ''}
                      </small>
                      {checklist && (
                        <small className="warning">
                          {shot.status === 'to_shoot' ? '标记待拍 · ' : ''}
                          {!asset
                            ? '缺少主画面'
                            : asset.missing
                              ? '素材离线'
                              : '请核对拍摄计划'}
                        </small>
                      )}
                    </div>
                    <div className="shot-tile-footer">
                      <button
                        className="quiet"
                        title="前移镜头"
                        disabled={busy || shot.position === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(shot.id, -1);
                        }}
                      >
                        ←
                      </button>
                      <button
                        className="quiet"
                        title="后移镜头"
                        disabled={
                          busy || shot.position === project.shots.length - 1
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onMove(shot.id, 1);
                        }}
                      >
                        →
                      </button>
                      {!checklist && onInsertAfter && (
                        <button
                          type="button"
                          className="quiet"
                          title="在此镜头后插入新镜头"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInsertAfter(shot.id);
                          }}
                        >
                          + 插入
                        </button>
                      )}
                      {!checklist && onDuplicate && (
                        <button
                          type="button"
                          className="quiet"
                          title="复制此镜头"
                          disabled={busy}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicate(shot.id);
                          }}
                        >
                          复制
                        </button>
                      )}
                      <button
                        className="quiet danger-text"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (
                            window.confirm(
                              '删除此镜头和关联脚本段落？原素材保留。',
                            )
                          )
                            onDelete(shot.id);
                        }}
                      >
                        删除
                      </button>
                    </div>
                  </article>
                );
              })}
          </div>
        </div>
      ))}
    </section>
  );
}
