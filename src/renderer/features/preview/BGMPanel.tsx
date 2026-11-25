import { useEffect, useState } from 'react';
import type { AudioClip, Project } from '../../../shared/models';
import { knownDuration } from '../../../shared/creative';
import { buildPreviewSequence } from '../../../shared/duration';
type ClipInput = Omit<AudioClip, 'id'> & { id?: string };
export function BGMPanel({
  project,
  busy,
  zoom = 38,
  onRun,
}: {
  project: Project;
  busy: boolean;
  zoom?: number;
  onRun: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<ClipInput | null>(null),
    [videoGain, setVideoGain] = useState(project.timelineSettings.videoGain),
    [bgmGain, setBgmGain] = useState(project.timelineSettings.bgmGain),
    [dragState, setDragState] = useState<{
      clip: AudioClip;
      mode: 'move' | 'right';
      startX: number;
      deltaMs: number;
      maxOutMs: number;
    } | null>(null);
  useEffect(() => {
    setVideoGain(project.timelineSettings.videoGain);
    setBgmGain(project.timelineSettings.bgmGain);
  }, [project.timelineSettings.videoGain, project.timelineSettings.bgmGain]);
  const assets = project.assets.filter((a) => a.kind === 'audio'),
    total = buildPreviewSequence(project).reduce((n, c) => n + c.durationMs, 0);
  function newClip() {
    const asset = assets.find((a) => knownDuration(a));
    if (!asset) return;
    setEditing({
      assetId: asset.id,
      timelineStartMs: 0,
      inMs: 0,
      outMs: Math.min(knownDuration(asset)!, total || knownDuration(asset)!),
      gain: 1,
      fadeInMs: 0,
      fadeOutMs: 0,
    });
  }
  return (
    <details className="bgm-panel">
      <summary>BGM 与原声 · {project.audioClips.length} 段音乐</summary>
      <form
        className="mix-controls"
        onSubmit={async (e) => {
          e.preventDefault();
          await onRun(() =>
            window.watercut.saveTimelineSettings(project.directory, {
              ...project.timelineSettings,
              videoGain,
              bgmGain,
            }),
          );
        }}
      >
        <label>
          视频原声
          <input
            aria-label="视频原声音量"
            type="range"
            min="0"
            max="2"
            step=".05"
            disabled={busy}
            value={videoGain}
            onChange={(e) => setVideoGain(Number(e.target.value))}
          />
          <small>{Math.round(videoGain * 100)}%</small>
        </label>
        <label>
          BGM 总音量
          <input
            aria-label="BGM总音量"
            type="range"
            min="0"
            max="2"
            step=".05"
            disabled={busy}
            value={bgmGain}
            onChange={(e) => setBgmGain(Number(e.target.value))}
          />
          <small>{Math.round(bgmGain * 100)}%</small>
        </label>
        <button type="submit" className="secondary" disabled={busy}>
          应用音量
        </button>
      </form>
      <p className="muted">
        音乐随粗剪一起播放、暂停和定位。先从素材栏导入音频；参考音频仍可独立试听。
      </p>
      <button
        className="secondary"
        disabled={busy || !assets.some((a) => knownDuration(a))}
        onClick={newClip}
      >
        + BGM 片段
      </button>
      {!assets.length && <p className="muted">项目还没有音频素材。</p>}
      <div className="bgm-list">
        {project.audioClips.length > 0 && (
          <div className="timeline-scroll" style={{ marginBottom: 8 }}>
            <div
              className="timeline-track bgm-visual-track"
              style={{
                position: 'relative',
                height: 36,
                width: Math.max(600, (Math.max(total, 5000) / 1000) * zoom),
              }}
            >
              {project.audioClips.map((c) => {
                const asset = project.assets.find((a) => a.id === c.assetId);
                const activeDrag =
                  dragState?.clip.id === c.id ? dragState : null;
                const startMs = Math.max(
                  0,
                  c.timelineStartMs +
                    (activeDrag?.mode === 'move' ? activeDrag.deltaMs : 0),
                );
                const outMs = Math.max(
                  c.inMs + 100,
                  Math.min(
                    activeDrag?.maxOutMs ?? c.outMs,
                    c.outMs +
                      (activeDrag?.mode === 'right' ? activeDrag.deltaMs : 0),
                  ),
                );
                const durMs = outMs - c.inMs;
                return (
                  <div
                    key={c.id}
                    className="timeline-clip"
                    title="拖动调整时间线起点，拖右侧边缘调整长度，双击编辑详情"
                    style={{
                      position: 'absolute',
                      left: (startMs / 1000) * zoom,
                      width: Math.max(16, (durMs / 1000) * zoom),
                      height: 30,
                      top: 3,
                      cursor: busy ? 'default' : 'grab',
                    }}
                    onDoubleClick={() => setEditing({ ...c })}
                    onPointerDown={(e) => {
                      if (busy) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragState({
                        clip: c,
                        mode: 'move',
                        startX: e.clientX,
                        deltaMs: 0,
                        maxOutMs: knownDuration(asset!) ?? c.outMs,
                      });
                    }}
                    onPointerMove={(e) => {
                      if (!dragState || dragState.clip.id !== c.id) return;
                      const raw =
                        Math.round(
                          (((e.clientX - dragState.startX) / zoom) * 1000) /
                            100,
                        ) * 100;
                      setDragState({
                        ...dragState,
                        deltaMs: raw,
                      });
                    }}
                    onPointerUp={() => {
                      if (!dragState || dragState.clip.id !== c.id) return;
                      const current = dragState;
                      setDragState(null);
                      if (!current.deltaMs) return;
                      const nextClip: AudioClip =
                        current.mode === 'move'
                          ? {
                              ...c,
                              timelineStartMs: Math.max(
                                0,
                                c.timelineStartMs + current.deltaMs,
                              ),
                            }
                          : {
                              ...c,
                              outMs: Math.max(
                                c.inMs + 100,
                                Math.min(
                                  current.maxOutMs,
                                  c.outMs + current.deltaMs,
                                ),
                              ),
                            };
                      void onRun(() =>
                        window.watercut.saveAudioClip(
                          project.directory,
                          nextClip,
                        ),
                      );
                    }}
                    onPointerCancel={() => setDragState(null)}
                  >
                    <span className="clip-label">
                      ♫ {asset?.name ?? '音频'} ({(startMs / 1000).toFixed(1)}s)
                    </span>
                    <span
                      className="resize-handle right"
                      onPointerDown={(e) => {
                        if (busy) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragState({
                          clip: c,
                          mode: 'right',
                          startX: e.clientX,
                          deltaMs: 0,
                          maxOutMs: knownDuration(asset!) ?? c.outMs,
                        });
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {project.audioClips.map((c) => (
          <div className="bgm-row" key={c.id}>
            <div>
              <strong>
                {project.assets.find((a) => a.id === c.assetId)?.name ??
                  '音频离线'}
              </strong>
              <small>
                时间线 {(c.timelineStartMs / 1000).toFixed(2)}s · 原片{' '}
                {(c.inMs / 1000).toFixed(2)}–{(c.outMs / 1000).toFixed(2)}s ·{' '}
                {Math.round(c.gain * 100)}%
              </small>
            </div>
            <button
              className="quiet"
              disabled={busy}
              onClick={() => setEditing({ ...c })}
            >
              编辑
            </button>
            <button
              className="quiet danger-text"
              disabled={busy}
              onClick={() =>
                void onRun(() =>
                  window.watercut.deleteAudioClip(project.directory, c.id),
                )
              }
            >
              移除音乐
            </button>
          </div>
        ))}
      </div>
      {editing && (
        <form
          className="bgm-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await onRun(() =>
                window.watercut.saveAudioClip(project.directory, editing),
              )
            )
              setEditing(null);
          }}
        >
          <h3>{editing.id ? '编辑 BGM' : '添加 BGM'}</h3>
          <label>
            音频
            <select
              aria-label="BGM素材"
              disabled={busy}
              value={editing.assetId}
              onChange={(e) => {
                const asset = assets.find((a) => a.id === e.target.value);
                if (asset)
                  setEditing({
                    ...editing,
                    assetId: asset.id,
                    inMs: 0,
                    outMs: Math.min(
                      knownDuration(asset) ?? 0,
                      total || Infinity,
                    ),
                    fadeInMs: 0,
                    fadeOutMs: 0,
                  });
              }}
            >
              {assets.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name}
                  {!knownDuration(a) ? ' · 需先探测时长' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid">
            {(
              [
                ['timelineStartMs', '时间线起点（秒）'],
                ['inMs', '原片入点（秒）'],
                ['outMs', '原片出点（秒）'],
                ['fadeInMs', '淡入（秒）'],
                ['fadeOutMs', '淡出（秒）'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={label}
                  disabled={busy}
                  type="number"
                  min="0"
                  step=".01"
                  value={editing[key] / 1000}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      [key]: Math.round(Number(e.target.value) * 1000),
                    })
                  }
                />
              </label>
            ))}
            <label>
              片段音量（%）
              <input
                aria-label="BGM片段音量"
                type="number"
                min="0"
                max="200"
                step="5"
                disabled={busy}
                value={Math.round(editing.gain * 100)}
                onChange={(e) =>
                  setEditing({ ...editing, gain: Number(e.target.value) / 100 })
                }
              />
            </label>
          </div>
          <div className="toolbar">
            <button type="submit" disabled={busy}>
              保存 BGM
            </button>
            <button
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              取消编辑
            </button>
          </div>
        </form>
      )}
    </details>
  );
}
