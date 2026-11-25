import { useEffect, useState } from 'react';
import type { Project } from '../../../shared/models';
import { AISuggestions } from './AISuggestions';
export function AIDrawer({
  project,
  selected,
  selectedShot,
  busy,
  onNotice,
  onRun,
}: {
  project: Project;
  selected: string[];
  selectedShot?: string;
  busy: boolean;
  onNotice: (text: string) => void;
  onRun: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false),
    [model, setModel] = useState(''),
    [baseUrl, setBaseUrl] = useState(''),
    [key, setKey] = useState(''),
    [hasKey, setHasKey] = useState(false),
    [saving, setSaving] = useState(false),
    [count, setCount] = useState(0);
  useEffect(() => {
    let live = true;
    void window.watercut
      .getAISettings()
      .then((s) => {
        if (live) {
          setModel(s.model);
          setBaseUrl(s.baseUrl ?? '');
          setHasKey(s.hasKey);
        }
      })
      .catch((e) => onNotice(String(e)));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className={`ai-drawer ${open ? 'open' : ''}`}>
      <button
        className="ai-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M5.6 18.4L18.4 5.6" />
        </svg>
        AI 副导演
        <small>
          {selected.length} 张已选灵感{count ? ` · ${count} 条本地回声` : ''}
        </small>
        <span>{open ? '收起' : '展开'}</span>
      </button>
      <div className="ai-body" hidden={!open}>
        <details className="ai-configuration">
          <summary>
            AI 连接设置 · {hasKey ? '已保存密钥' : '可选，尚未配置'}
          </summary>
          <div className="ai-settings">
            <label>
              模型 ID
              <input
                aria-label="AI 模型 ID"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="填写模型 ID"
              />
            </label>
            <label>
              接口地址（可选 Base URL）
              <input
                aria-label="AI 接口地址"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="留空默认 OpenAI；可填兼容接口地址"
              />
            </label>
            <label>
              API Key
              <input
                aria-label="AI API Key"
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoComplete="off"
                placeholder={hasKey ? '已保存，留空保留' : '输入自己的 Key'}
              />
            </label>
            <button
              disabled={saving || busy || !model.trim()}
              onClick={async () => {
                setSaving(true);
                try {
                  const s = await window.watercut.saveAISettings(
                    model,
                    key,
                    baseUrl,
                  );
                  setHasKey(s.hasKey);
                  setBaseUrl(s.baseUrl ?? '');
                  setKey('');
                  onNotice('AI 设置已安全保存在本机');
                } catch (e) {
                  onNotice(String(e));
                } finally {
                  setSaving(false);
                }
              }}
            >
              保存设置
            </button>
            <button
              className="secondary"
              disabled={saving || busy || !hasKey}
              onClick={async () => {
                try {
                  await window.watercut.clearAIKey();
                  setHasKey(false);
                  onNotice('密钥已清除');
                } catch (e) {
                  onNotice(String(e));
                }
              }}
            >
              清除密钥
            </button>
          </div>
        </details>
        <AISuggestions
          project={project}
          selected={selected}
          selectedShot={selectedShot}
          busy={busy}
          enabled={hasKey}
          onRun={onRun}
          onNotice={onNotice}
          onCount={setCount}
        />
      </div>
    </div>
  );
}
