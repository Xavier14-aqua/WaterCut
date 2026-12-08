import { useMemo, useRef } from 'react';
import type { Project, Shot } from '../../../shared/models';
import { statusLabel } from './StoryboardView';
import { kindLabel } from '../resources';
import { mediaUrl } from '../../platform/media-url';

const SHOT_SIZE_PRESETS = ['特写', '近景', '中景', '全景', '远景'];
const MOVEMENT_PRESETS = ['固定', '推', '拉', '摇', '移', '跟', '手持'];
const TIME_OF_DAY_PRESETS = ['日', '夜', '清晨', '黄昏', '室内'];

export function ShotInspector({
  shot,
  project,
  busy,
  onRun,
  onPatchShot,
  onPatchMeta,
  onPatchTrim,
  onSelectShot,
}: {
  shot: Shot;
  project: Project;
  busy: boolean;
  onRun: (action: () => Promise<unknown>) => Promise<boolean>;
  onPatchShot: (shot: Shot, patch: Partial<Shot>) => void;
  onPatchMeta: (shot: Shot, patch: Partial<Shot>) => void;
  onPatchTrim: (
    id: string,
    patch: { inMs?: number; outMs?: number | null },
  ) => void;
  onSelectShot?: (id: string) => void;
}) {
  const binding = project.shotAssets.find((b) => b.shotId === shot.id);
  const primary = project.assets.find((a) => a.id === binding?.assetId);
  const previewVideo = useRef<HTMLVideoElement | null>(null);
  const prevShot =
    shot.position > 0
      ? project.shots.find((s) => s.position === shot.position - 1)
      : undefined;
  const nextShot =
    shot.position < project.shots.length - 1
      ? project.shots.find((s) => s.position === shot.position + 1)
      : undefined;
  const knownScenes = useMemo(() => {
    const scenes = new Set<string>();
    for (const s of project.shots) {
      if (s.scene.trim()) scenes.add(s.scene.trim());
    }
    for (const idea of project.ideas) {
      if (idea.payload.location.trim())
        scenes.add(idea.payload.location.trim());
    }
    return [...scenes].slice(0, 12);
  }, [project.shots, project.ideas]);
  return (
    <>
      <div className="shot-inspector-header">
        <h2>镜头 {shot.position + 1}</h2>
        {onSelectShot && project.shots.length > 1 && (
          <div className="shot-nav-pills">
            <button
              type="button"
              className="quiet"
              disabled={!prevShot}
              title="切换上一镜头"
              onClick={() => prevShot && onSelectShot(prevShot.id)}
            >
              ← 上一镜
            </button>
            <button
              type="button"
              className="quiet"
              disabled={!nextShot}
              title="切换下一镜头"
              onClick={() => nextShot && onSelectShot(nextShot.id)}
            >
              下一镜 →
            </button>
          </div>
        )}
      </div>
      <label>
        画面
        <textarea
          disabled={busy}
          value={shot.description}
          onChange={(e) =>
            onPatchShot(shot, {
              description: e.target.value,
            })
          }
        />
      </label>
      <label>
        动作 / 对白
        <textarea
          disabled={busy}
          value={shot.actionDialogue}
          onChange={(e) =>
            onPatchShot(shot, {
              actionDialogue: e.target.value,
            })
          }
        />
      </label>
      <label>
        预计时长（秒）
        <input
          type="number"
          min=".1"
          max="600"
          step=".1"
          value={shot.durationMs / 1000}
          onChange={(e) =>
            onPatchShot(shot, {
              durationMs: Math.round(Number(e.target.value) * 1000),
            })
          }
        />
      </label>
      <label>
        创作 / 拍摄状态
        <select
          disabled={busy}
          value={shot.status}
          onChange={(e) =>
            onPatchMeta(shot, {
              status: e.target.value as Shot['status'],
            })
          }
        >
          {Object.entries(statusLabel).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <details
        className="inspector-drawer"
        open={
          !!(
            shot.scene ||
            shot.timeOfDay ||
            shot.shotSize ||
            shot.movement ||
            shot.props ||
            shot.productionState !== 'planned'
          )
        }
      >
        <summary>
          场记与拍摄参数
          <small>
            {[shot.scene, shot.shotSize, shot.movement, shot.props]
              .filter(Boolean)
              .join(' · ') || '可选'}
          </small>
        </summary>
        <div className="form-grid">
          <label>
            场景
            <input
              list="shot-scene-options"
              placeholder="输入或选择场景"
              disabled={busy}
              value={shot.scene}
              onChange={(e) => onPatchMeta(shot, { scene: e.target.value })}
            />
          </label>
          <label>
            昼夜
            <input
              list="shot-time-options"
              placeholder="如：日 / 夜 / 黄昏"
              disabled={busy}
              value={shot.timeOfDay}
              onChange={(e) => onPatchMeta(shot, { timeOfDay: e.target.value })}
            />
          </label>
          <label>
            景别
            <input
              list="shot-size-options"
              placeholder="如：特写 / 中景"
              disabled={busy}
              value={shot.shotSize}
              onChange={(e) => onPatchMeta(shot, { shotSize: e.target.value })}
            />
          </label>
          <label>
            运镜
            <input
              list="shot-move-options"
              placeholder="如：固定 / 推进"
              disabled={busy}
              value={shot.movement}
              onChange={(e) => onPatchMeta(shot, { movement: e.target.value })}
            />
          </label>
        </div>
        <datalist id="shot-scene-options">
          {knownScenes.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="shot-time-options">
          {TIME_OF_DAY_PRESETS.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="shot-size-options">
          {SHOT_SIZE_PRESETS.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <datalist id="shot-move-options">
          {MOVEMENT_PRESETS.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        {knownScenes.length > 0 && (
          <div className="preset-chip-row" aria-label="复用已有场景">
            <small>复用场景：</small>
            {knownScenes.slice(0, 5).map((v) => (
              <button
                key={v}
                type="button"
                className={`preset-chip ${shot.scene === v ? 'active' : ''}`}
                disabled={busy}
                onClick={() =>
                  onPatchMeta(shot, { scene: shot.scene === v ? '' : v })
                }
              >
                {v}
              </button>
            ))}
          </div>
        )}
        <div className="preset-chip-row" aria-label="快捷景别">
          <small>快捷景别：</small>
          {SHOT_SIZE_PRESETS.map((v) => (
            <button
              key={v}
              type="button"
              className={`preset-chip ${shot.shotSize === v ? 'active' : ''}`}
              disabled={busy}
              onClick={() =>
                onPatchMeta(shot, { shotSize: shot.shotSize === v ? '' : v })
              }
            >
              {v}
            </button>
          ))}
        </div>
        <div className="preset-chip-row" aria-label="快捷运镜">
          <small>快捷运镜：</small>
          {MOVEMENT_PRESETS.map((v) => (
            <button
              key={v}
              type="button"
              className={`preset-chip ${shot.movement === v ? 'active' : ''}`}
              disabled={busy}
              onClick={() =>
                onPatchMeta(shot, { movement: shot.movement === v ? '' : v })
              }
            >
              {v}
            </button>
          ))}
        </div>
        <label>
          关键道具
          <input
            aria-label="镜头道具"
            value={shot.props}
            maxLength={500}
            disabled={busy}
            onChange={(e) => onPatchMeta(shot, { props: e.target.value })}
          />
        </label>
        <label>
          拍摄准备
          <select
            aria-label="拍摄准备状态"
            disabled={busy}
            value={shot.productionState}
            onChange={(e) =>
              onPatchMeta(shot, {
                productionState: e.target.value as Shot['productionState'],
              })
            }
          >
            <option value="planned">计划中</option>
            <option value="filmed">已拍 / 已备齐</option>
            <option value="pickup">需要补拍</option>
          </select>
        </label>
      </details>
      <label>
        添加候选画面
        <select
          disabled={busy}
          value=""
          onChange={(e) => {
            const id = e.target.value;
            if (id)
              void onRun(() =>
                window.watercut.addCandidate(project.directory, shot.id, id),
              );
          }}
        >
          <option value="">选择项目素材</option>
          {project.assets
            .filter(
              (a) =>
                a.kind !== 'audio' &&
                !project.shotCandidates.some(
                  (c) => c.shotId === shot.id && c.assetId === a.id,
                ),
            )
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        主画面
        <select
          aria-label="主画面"
          disabled={busy}
          value={binding?.assetId ?? ''}
          onChange={(e) => {
            const assetId = e.currentTarget.value;
            void onRun(() =>
              assetId
                ? window.watercut.linkAsset(project.directory, shot.id, assetId)
                : window.watercut.clearShotPrimary(project.directory, shot.id),
            );
          }}
        >
          <option value="">尚未选择</option>
          <optgroup label="候选画面">
            {project.shotCandidates
              .filter((c) => c.shotId === shot.id)
              .map((c) => (
                <option key={c.assetId} value={c.assetId}>
                  {project.assets.find((a) => a.id === c.assetId)?.name}
                </option>
              ))}
          </optgroup>
          <optgroup label="其他项目素材">
            {project.assets
              .filter(
                (a) =>
                  a.kind !== 'audio' &&
                  !project.shotCandidates.some(
                    (c) => c.shotId === shot.id && c.assetId === a.id,
                  ),
              )
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </optgroup>
        </select>
      </label>
      <div className="candidate-chips">
        {project.shotCandidates
          .filter((c) => c.shotId === shot.id)
          .map((c) => (
            <span key={c.assetId}>
              {project.assets.find((a) => a.id === c.assetId)?.name}
              <button
                disabled={busy || c.assetId === binding?.assetId}
                className="quiet"
                onClick={() =>
                  void onRun(() =>
                    window.watercut.removeCandidate(
                      project.directory,
                      shot.id,
                      c.assetId,
                    ),
                  )
                }
              >
                ×
              </button>
            </span>
          ))}
      </div>
      {binding?.sourceSelectName && (
        <div className="source-panel">
          <strong>精华来源：{binding.sourceSelectName}</strong>
          <small>
            引用版本 v{binding.sourceSelectVersion ?? '历史'} ·
            本项目裁剪独立保存
          </small>
          {project.availableSelects?.find(
            (s) =>
              s.id === binding.sourceSelectId &&
              s.version !== binding.sourceSelectVersion,
          ) && <small>总库片段已更新；拖入新版后才会替换本项目区间。</small>}
        </div>
      )}
      {primary?.kind === 'video' && binding && (
        <>
          {!primary.missing && (
            <div className="shot-trim-preview">
              <video
                ref={previewVideo}
                src={mediaUrl(project.id, primary.id)}
                controls
                preload="metadata"
                style={{ width: '100%', maxHeight: 160, borderRadius: 4 }}
              />
              <div className="toolbar">
                <button
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() => {
                    const ms = Math.round(
                      (previewVideo.current?.currentTime ?? 0) * 1000,
                    );
                    onPatchTrim(shot.id, {
                      inMs: ms,
                      ...(binding.outMs !== null && binding.outMs <= ms
                        ? { outMs: null }
                        : {}),
                    });
                  }}
                >
                  [ 设当前为入点
                </button>
                <button
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() => {
                    const ms = Math.max(
                      binding.inMs + 100,
                      Math.round(
                        (previewVideo.current?.currentTime ?? 0) * 1000,
                      ),
                    );
                    onPatchTrim(shot.id, { outMs: ms });
                  }}
                >
                  ] 设当前为出点
                </button>
              </div>
            </div>
          )}
          <div className="form-grid">
            <label>
              入点（秒）
              <input
                type="number"
                min="0"
                step=".1"
                value={binding.inMs / 1000}
                onChange={(e) =>
                  onPatchTrim(shot.id, {
                    inMs: Math.round(Number(e.target.value) * 1000),
                  })
                }
              />
            </label>
            <label>
              出点（空为片尾）
              <input
                type="number"
                min=".1"
                step=".1"
                value={binding.outMs === null ? '' : binding.outMs / 1000}
                onChange={(e) =>
                  onPatchTrim(shot.id, {
                    outMs: e.target.value
                      ? Math.round(Number(e.target.value) * 1000)
                      : null,
                  })
                }
              />
            </label>
          </div>
        </>
      )}
      <label>
        参考音频
        <select
          disabled={busy}
          value={
            project.shotAudio.find((a) => a.shotId === shot.id)?.assetId ?? ''
          }
          onChange={(e) => {
            const assetId = e.currentTarget.value;
            void onRun(() =>
              window.watercut.linkAudio(
                project.directory,
                shot.id,
                assetId || null,
              ),
            );
          }}
        >
          <option value="">尚未关联</option>
          {project.assets
            .filter((a) => a.kind === 'audio')
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
      </label>
      <small className="muted">参考音频可单独听，不参与连续粗剪混音。</small>
      <details
        className="inspector-drawer"
        open={
          shot.needsReview ||
          !!shot.reviewNote ||
          project.shotSources.some((s) => s.shotId === shot.id)
        }
      >
        <summary>
          优化标注与灵感来源
          <small>
            {project.shotSources.filter((s) => s.shotId === shot.id).length}{' '}
            条来源{shot.needsReview ? ' · ⚑ 待优化' : ''}
          </small>
        </summary>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={shot.needsReview}
            onChange={(e) =>
              onPatchMeta(shot, {
                needsReview: e.target.checked,
              })
            }
          />
          待优化标记
        </label>
        <label>
          优化备注
          <textarea
            value={shot.reviewNote}
            onChange={(e) =>
              onPatchMeta(shot, {
                reviewNote: e.target.value,
              })
            }
          />
        </label>
        <h3>灵感来源</h3>
        <label>
          添加项目灵感
          <select
            aria-label="添加灵感来源"
            value=""
            disabled={busy}
            onChange={(e) => {
              const ideaId = e.currentTarget.value;
              if (ideaId)
                void onRun(() =>
                  window.watercut.addShotSource(
                    project.directory,
                    shot.id,
                    ideaId,
                  ),
                );
            }}
          >
            <option value="">选择灵感卡片…</option>
            {project.ideas
              .filter(
                (i) =>
                  !project.shotSources.some(
                    (s) => s.shotId === shot.id && s.ideaId === i.id,
                  ),
              )
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {kindLabel[i.kind]} · {i.text.slice(0, 80)}
                </option>
              ))}
          </select>
        </label>
        <small className="muted">
          从项目灵感中选择；需要时可先从总库引用卡片。
        </small>
        {project.shotSources
          .filter((s) => s.shotId === shot.id)
          .map((s, i) => (
            <div className="source-panel" key={s.id ?? i}>
              <p>{s.excerpt}</p>
              {!s.ideaId && <small>原项目卡片已移除，保留来源摘录</small>}
              {s.id && (
                <button
                  className="quiet"
                  disabled={busy}
                  onClick={() =>
                    void onRun(() =>
                      window.watercut.removeShotSource(
                        project.directory,
                        shot.id,
                        s.id!,
                      ),
                    )
                  }
                >
                  移除来源
                </button>
              )}
            </div>
          ))}
      </details>
    </>
  );
}
