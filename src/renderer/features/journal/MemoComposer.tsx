import { useLayoutEffect, useRef, useState } from 'react';
import {
  emptyPayload,
  type IdeaInput,
  type IdeaKind,
  type LibraryAsset,
} from '../../../shared/models';
import { mediaUrl } from '../../platform/media-url';
import { mergeMemoTags, todayDateKey } from './memo-tags';

const PRESET_TAGS = ['日记', '随笔', '画面灵感', '台词旁白'];
const DEFAULT_MOOD_COLORS = ['#1d3557', '#457b9d', '#e9c46a', '#df705d'];

function buildOccurredIso(dateKey: string): string {
  const today = todayDateKey();
  if (!dateKey || dateKey === today) return new Date().toISOString();
  const now = new Date();
  const [y, m, d] = dateKey.split('-').map(Number);
  const custom = new Date(
    y,
    (m || 1) - 1,
    d || 1,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  );
  return Number.isNaN(custom.getTime())
    ? new Date().toISOString()
    : custom.toISOString();
}

export function MemoComposer({
  libraryId,
  busy,
  activeDate,
  recentTags,
  onSaved,
  onNotice,
}: {
  libraryId: string;
  busy: boolean;
  activeDate: string | null;
  recentTags: string[];
  onSaved: () => void;
  onNotice: (message: string) => void;
}) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<IdeaKind>('note');
  const [customDate, setCustomDate] = useState('');
  const [colors, setColors] = useState<string[]>(
    DEFAULT_MOOD_COLORS.slice(0, 3),
  );
  const [location, setLocation] = useState('');
  const [timeOfDay, setTimeOfDay] = useState('');
  const [weather, setWeather] = useState('');
  const [attachments, setAttachments] = useState<LibraryAsset[]>([]);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.max(128, Math.min(560, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 560 ? 'auto' : 'hidden';
  }, [text]);

  const effectiveDate = customDate || activeDate || todayDateKey();
  const isBackdated = effectiveDate !== todayDateKey();

  const quickTags = [
    ...PRESET_TAGS,
    ...recentTags.filter((t) => !PRESET_TAGS.includes(t)).slice(0, 4),
  ];

  function insertSnippet(snippet: string) {
    const el = textareaRef.current;
    if (!el) {
      setText((old) => (old ? `${old} ${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const prefix =
      start > 0 && !/[\s\n]$/.test(text.slice(0, start)) ? ' ' : '';
    const next = `${text.slice(0, start)}${prefix}${snippet}${text.slice(end)}`;
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + prefix.length + snippet.length;
      el.setSelectionRange(caret, caret);
    });
  }

  function appendAssets(incoming: LibraryAsset[]) {
    if (!incoming.length) return;
    setAttachments((prev) => {
      const seen = new Set(prev.map((a) => a.id));
      const merged = [...prev];
      for (const item of incoming) {
        if (!seen.has(item.id) && merged.length < 20) {
          seen.add(item.id);
          merged.push(item);
        }
      }
      return merged;
    });
    const withPalette = incoming.find((a) => a.palette.length > 0);
    if (withPalette) {
      setColors(withPalette.palette.slice(0, 6));
    }
  }

  async function handlePickFiles() {
    if (submitting || busy) return;
    try {
      const imported = await window.watercut.pickLibraryFiles();
      if (imported.length) {
        appendAssets(imported);
        onNotice(`已添加 ${imported.length} 个附件`);
      }
    } catch (error) {
      onNotice(
        `添加附件失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async function ingestFileList(files: File[]) {
    if (!files.length || submitting || busy) return;
    setSubmitting(true);
    try {
      const localPaths: string[] = [];
      const memoryFiles: File[] = [];
      for (const file of files) {
        const filePath = window.watercut.getFilePath(file);
        if (filePath) localPaths.push(filePath);
        else memoryFiles.push(file);
      }
      const collected: LibraryAsset[] = [];
      if (localPaths.length) {
        const fromDisk = await window.watercut.importLibraryFiles(localPaths);
        collected.push(...fromDisk);
      }
      for (const file of memoryFiles) {
        const buffer = await file.arrayBuffer();
        const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        const name =
          file.name && file.name !== 'image.png'
            ? file.name
            : `剪贴板_${Date.now()}.${ext}`;
        const asset = await window.watercut.importLibraryPaste({
          name,
          bytes: new Uint8Array(buffer),
        });
        collected.push(asset);
      }
      appendAssets(collected);
      if (collected.length) {
        onNotice(`已导入 ${collected.length} 个媒体附件`);
      }
    } catch (error) {
      onNotice(
        `导入媒体失败：${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit() {
    const trimmed = text.trim();
    const fallbackText =
      trimmed ||
      (attachments.length
        ? `记录了 ${attachments.map((a) => a.name).join('、')}`
        : '');
    if (!fallbackText || submitting || busy) return;

    const mediaList =
      kind === 'mood'
        ? attachments.reduce<NonNullable<IdeaInput['media']>>((acc, asset) => {
            const imageCount = acc.filter((m) => m.role === 'image').length;
            if (asset.kind === 'image' && imageCount >= 3) return acc;
            acc.push({
              assetId: asset.id,
              role: asset.kind,
              position: acc.length,
              inMs: 0,
              outMs: null,
            });
            return acc;
          }, [])
        : attachments.map((asset, index) => ({
            assetId: asset.id,
            role: asset.kind,
            position: index,
            inMs: 0,
            outMs: null,
          }));

    const payload =
      kind === 'mood'
        ? { ...emptyPayload, colors: colors.slice(0, 6) }
        : kind === 'scene'
          ? {
              ...emptyPayload,
              location: location.trim(),
              timeOfDay: timeOfDay.trim(),
              weather: weather.trim(),
            }
          : {
              ...emptyPayload,
              colors:
                attachments
                  .find((a) => a.palette.length)
                  ?.palette.slice(0, 5) ?? [],
            };

    setSubmitting(true);
    try {
      await window.watercut.saveLibraryIdea({
        kind,
        text: fallbackText,
        tags: mergeMemoTags(fallbackText),
        notes: '',
        payload,
        occurredAt: buildOccurredIso(effectiveDate),
        media: mediaList,
      });
      setText('');
      setAttachments([]);
      setLocation('');
      setTimeOfDay('');
      setWeather('');
      onNotice('已记录到随心记');
      onSaved();
    } catch (error) {
      onNotice(
        `保存失败：${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit =
    !busy && !submitting && (text.trim().length > 0 || attachments.length > 0);

  return (
    <section
      className={`memo-composer ${dragging ? 'dragging' : ''}`}
      aria-label="随心记输入框"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        void ingestFileList(Array.from(event.dataTransfer.files));
      }}
    >
      <textarea
        ref={textareaRef}
        rows={4}
        aria-label="随心记内容"
        placeholder="随手写下此刻的想法、日常随笔或分镜灵感… 输入 #日记 或 #灵感/空镜 自动归类，可直接粘贴截图或拖入音视频"
        value={text}
        disabled={submitting}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            void handleSubmit();
          }
        }}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData.files);
          if (files.length > 0) {
            event.preventDefault();
            void ingestFileList(files);
          }
        }}
      />

      {attachments.length > 0 && (
        <div className="memo-composer-attachments">
          {attachments.map((asset) => (
            <div key={asset.id} className="memo-attachment-chip">
              {asset.kind === 'image' && libraryId ? (
                <img
                  src={mediaUrl(libraryId, asset.id, true)}
                  alt={asset.name}
                />
              ) : (
                <span className="attachment-kind">
                  {asset.kind === 'video' ? '视频' : '音频'}
                </span>
              )}
              <span className="attachment-name" title={asset.name}>
                {asset.name}
              </span>
              <button
                type="button"
                className="quiet"
                aria-label={`移除附件 ${asset.name}`}
                onClick={() =>
                  setAttachments((prev) =>
                    prev.filter((a) => a.id !== asset.id),
                  )
                }
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {kind === 'mood' && (
        <div className="memo-composer-extra">
          <span className="muted">情绪色板：</span>
          {colors.map((hex, index) => (
            <input
              key={`${index}-${hex}`}
              type="color"
              aria-label={`色卡 ${index + 1}`}
              value={hex}
              onChange={(event) =>
                setColors((prev) =>
                  prev.map((c, idx) =>
                    idx === index ? event.target.value : c,
                  ),
                )
              }
            />
          ))}
          {colors.length < 6 && (
            <button
              type="button"
              className="quiet"
              onClick={() => setColors((prev) => [...prev, '#66809f'])}
            >
              + 颜色
            </button>
          )}
        </div>
      )}

      {kind === 'scene' && (
        <div className="memo-composer-extra scene-fields">
          <input
            aria-label="场景地点"
            placeholder="地点（如：天台 / 江边步道）"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
          />
          <input
            aria-label="场景时段"
            placeholder="时段（如：蓝调时刻 / 深夜）"
            value={timeOfDay}
            onChange={(event) => setTimeOfDay(event.target.value)}
          />
          <input
            aria-label="天气与氛围"
            placeholder="天气氛围（如：阵雨初歇）"
            value={weather}
            onChange={(event) => setWeather(event.target.value)}
          />
        </div>
      )}

      <div className="memo-composer-quicktags">
        {quickTags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="tag-pill"
            onClick={() => insertSnippet(`#${tag} `)}
          >
            #{tag}
          </button>
        ))}
        <button
          type="button"
          className="tag-pill"
          onClick={() =>
            insertSnippet(text.endsWith('\n') || !text ? '- [ ] ' : '\n- [ ] ')
          }
        >
          + 待办清单
        </button>
      </div>

      <div className="memo-composer-footer">
        <div className="memo-composer-tools">
          <button
            type="button"
            className="secondary compact-btn"
            disabled={submitting || busy}
            onClick={() => void handlePickFiles()}
          >
            添加图频
          </button>
          <div className="memo-kind-pills" role="group" aria-label="记录类型">
            {(
              [
                ['note', '随笔/日记'],
                ['mood', '情绪色卡'],
                ['scene', '场景勘景'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={kind === value ? 'active' : ''}
                onClick={() => setKind(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <label
            className={`memo-date-picker ${isBackdated ? 'backdated' : ''}`}
            title="选择发生日期（可补记往日内容）"
            onClick={() => {
              try {
                dateInputRef.current?.showPicker();
              } catch {
                dateInputRef.current?.focus();
              }
            }}
          >
            <span>{isBackdated ? `补记 ${effectiveDate}` : '今天'}</span>
            <span className="memo-date-icon" aria-hidden="true">
              📅
            </span>
            <input
              ref={dateInputRef}
              className="memo-date-input-hidden"
              type="date"
              aria-label="记录日期"
              value={effectiveDate}
              onChange={(event) => setCustomDate(event.target.value)}
            />
          </label>
          {customDate && (
            <button
              type="button"
              className="quiet"
              onClick={() => setCustomDate('')}
            >
              重置今天
            </button>
          )}
        </div>
        <div className="memo-composer-submit">
          <small className="muted">Ctrl + Enter</small>
          <button
            type="button"
            className="primary-cta"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
          >
            {submitting ? '保存中…' : '记录'}
          </button>
        </div>
      </div>
    </section>
  );
}
