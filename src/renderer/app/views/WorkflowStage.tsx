import { IdeaBoard } from '../../features/board';
import { ScriptView } from '../../features/script';
import { StoryboardView } from '../../features/storyboard';
import { PreviewView } from '../../features/preview';
import { AIDrawer } from '../../features/ai';
import type { AppModel } from '../useAppController';
import { BlueprintArt } from '../../ui/BlueprintArt';

export function WorkflowStage({ model }: { model: AppModel }) {
  const {
    busy,
    changeView,
    dropExternalFiles,
    dropResource,
    duration,
    moveIdeaOnBoard,
    patchBlock,
    patchMeta,
    patchShot,
    prepareOrder,
    project,
    run,
    runQuiet,
    select,
    selectedIdeas,
    selection,
    setEditor,
    setMessage,
    setResourceScope,
    setSelectedIdeas,
    setShotListFilter,
    shotListFilter,
    view,
  } = model;
  if (!project) return null;
  return (
    <main className="workspace-main" data-stage={view}>
      {view === 'script' && <BlueprintArt className="workflow-orbit" />}
      {view === 'board' && (
        <section className="board-view">
          <div className="section-heading">
            <div>
              <p className="eyebrow">
                IDEA BOARD <span>// 01_CANVAS</span>
              </p>
              <h1>先让想法连起来</h1>
            </div>
            <div className="toolbar">
              <button
                className="secondary"
                disabled={busy || !selectedIdeas.length}
                onClick={prepareOrder}
              >
                所选 {selectedIdeas.length} 张 → 分镜
              </button>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => void changeView('script')}
              >
                下一步：写脚本 →
              </button>
            </div>
          </div>
          <p className="muted">
            框选或 Ctrl
            多选；支持从资源栏或电脑文件夹直接拖入图频卡片，拉线写衔接想法。
          </p>
          {!project.ideas.length && (
            <div className="onboarding-banner">
              <strong>第一步：先把零散想法放到白板上</strong>
              <span>
                可以从左侧新建一张项目灵感，从全局总库挑选，或直接把电脑里的图片/视频拖进来。
              </span>
              <div className="toolbar">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditor('project')}
                >
                  + 新建第一张灵感
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setResourceScope('library')}
                >
                  从全局总库挑选
                </button>
                <button
                  type="button"
                  className="quiet"
                  disabled={busy}
                  onClick={() => void changeView('script')}
                >
                  跳过白板，直接写脚本 →
                </button>
              </div>
            </div>
          )}
          <IdeaBoard
            project={project}
            busy={busy}
            selectedIds={selectedIdeas}
            onSelection={(ids) =>
              setSelectedIdeas((old) =>
                old.length === ids.length && old.every((id) => ids.includes(id))
                  ? old
                  : ids,
              )
            }
            onPick={(id) => select('project', 'idea', id)}
            onMove={(id, x, y) => moveIdeaOnBoard(id, x, y)}
            onConnect={(source, target, sourceHandle, targetHandle) =>
              void runQuiet(() =>
                window.watercut.connectIdeas(
                  project.directory,
                  source,
                  target,
                  sourceHandle,
                  targetHandle,
                ),
              )
            }
            onDisconnect={(id) =>
              void runQuiet(() =>
                window.watercut.disconnectIdeas(project.directory, id),
              )
            }
            onLabel={(id, label) =>
              void runQuiet(() =>
                window.watercut.updateEdgeLabel(project.directory, id, label),
              )
            }
            onDropResource={(resource, x, y) =>
              void dropResource(resource, undefined, {
                x,
                y,
              })
            }
            onDropFiles={(files, x, y) =>
              void dropExternalFiles(files, {
                scope: 'project',
                boardPoint: { x, y },
              })
            }
          />
        </section>
      )}
      {view === 'script' && (
        <ScriptView
          project={project}
          busy={busy}
          onSection={(beforeId) =>
            void runQuiet(() =>
              window.watercut.createScriptSection(project.directory, {
                title: '新标题',
                beforeId,
              }),
            )
          }
          onParagraph={(id) =>
            void runQuiet(() =>
              window.watercut.addScriptParagraph(project.directory, id),
            )
          }
          onInsertAfter={(afterBlockId, sectionHeadingId) =>
            void runQuiet(async () => {
              const beforeIds = new Set(project.scriptBlocks.map((b) => b.id));
              let next = await window.watercut.addScriptParagraph(
                project.directory,
                sectionHeadingId,
              );
              const created = next.scriptBlocks.find(
                (b) => !beforeIds.has(b.id),
              );
              if (created) {
                const ordered = next.scriptBlocks
                  .map((b) => b.id)
                  .filter((id) => id !== created.id);
                const idx = ordered.indexOf(afterBlockId);
                if (idx >= 0 && idx < ordered.length - 1) {
                  ordered.splice(idx + 1, 0, created.id);
                  next = await window.watercut.reorderScriptBlocks(
                    project.directory,
                    ordered,
                  );
                }
              }
              return next;
            })
          }
          onReorder={(ids) =>
            void runQuiet(() =>
              window.watercut.reorderScriptBlocks(project.directory, ids),
            )
          }
          onAdd={(kind) =>
            void runQuiet(() =>
              window.watercut.saveScriptBlock(project.directory, {
                kind,
                text: '',
              }),
            )
          }
          onPatchBlock={patchBlock}
          onPatchShot={patchShot}
          onConvert={(ids) =>
            void runQuiet(() =>
              window.watercut.convertScriptBlocks(
                project.directory,
                ids,
                crypto.randomUUID(),
              ),
            )
          }
          onAutoVisual={(blockId, getLatestText) =>
            void runQuiet(async () => {
              let next = await window.watercut.convertScriptBlocks(
                project.directory,
                [blockId],
                crypto.randomUUID(),
              );
              const block = next.scriptBlocks.find((b) => b.id === blockId);
              const shot = block?.shotId
                ? next.shots.find((s) => s.id === block.shotId)
                : undefined;
              if (shot) {
                next = await window.watercut.updateShot(
                  project.directory,
                  shot.id,
                  {
                    description: getLatestText(),
                    actionDialogue: shot.actionDialogue,
                    durationMs: shot.durationMs,
                  },
                );
              }
              return next;
            })
          }
          onSplit={(id, offset) => {
            if (!offset) {
              setMessage('请先把光标放在正文中间，再点拆分');
              return;
            }
            void runQuiet(() =>
              window.watercut.splitScriptBlock(project.directory, id, offset),
            ).then((ok) => {
              if (ok) setMessage('已在光标处拆分（可按 Ctrl+Z 撤回）');
            });
          }}
          onMerge={(first, second) => {
            void runQuiet(() =>
              window.watercut.mergeScriptBlocks(
                project.directory,
                first,
                second,
              ),
            ).then((ok) => {
              if (ok) setMessage('已合并相邻段落（可按 Ctrl+Z 撤回）');
            });
          }}
          onDelete={(id) =>
            void runQuiet(() =>
              window.watercut.deleteScriptBlock(project.directory, id),
            )
          }
          onNextStage={() => void changeView('storyboard')}
        />
      )}
      {(view === 'storyboard' || view === 'checklist') && (
        <StoryboardView
          key={view}
          checklist={view === 'checklist'}
          project={project}
          busy={busy}
          selected={selection?.kind === 'shot' ? selection.id : undefined}
          onSelect={(id) => select('project', 'shot', id)}
          onNextStage={() => void changeView('preview')}
          onGoScript={() => void changeView('script')}
          onAdd={() =>
            void runQuiet(() =>
              window.watercut.addShot(project.directory, {
                description: '新镜头',
                durationMs: 3000,
              }),
            )
          }
          onInsertAfter={(afterShotId) =>
            void runQuiet(async () => {
              const beforeIds = new Set(project.shots.map((s) => s.id));
              let next = await window.watercut.addShot(project.directory, {
                description: '新镜头',
                durationMs: 3000,
              });
              const created = next.shots.find((s) => !beforeIds.has(s.id));
              if (created) {
                const ordered = next.shots
                  .map((s) => s.id)
                  .filter((id) => id !== created.id);
                const idx = ordered.indexOf(afterShotId);
                if (idx >= 0 && idx < ordered.length - 1) {
                  ordered.splice(idx + 1, 0, created.id);
                  next = await window.watercut.reorderShots(
                    project.directory,
                    ordered,
                  );
                }
                select('project', 'shot', created.id);
              }
              return next;
            })
          }
          onDuplicate={(sourceShotId) =>
            void runQuiet(async () => {
              const src = project.shots.find((s) => s.id === sourceShotId);
              if (!src) return null;
              const beforeIds = new Set(project.shots.map((s) => s.id));
              let next = await window.watercut.addShot(project.directory, {
                description: src.description
                  ? `${src.description}（副本）`
                  : '新镜头（副本）',
                durationMs: src.durationMs,
              });
              const created = next.shots.find((s) => !beforeIds.has(s.id));
              if (created) {
                next = await window.watercut.updateShot(
                  project.directory,
                  created.id,
                  {
                    description: src.description
                      ? `${src.description}（副本）`
                      : '新镜头（副本）',
                    actionDialogue: src.actionDialogue,
                    durationMs: src.durationMs,
                  },
                );
                next = await window.watercut.updateShotMetadata(
                  project.directory,
                  created.id,
                  {
                    ...created,
                    status: src.status,
                    scene: src.scene,
                    timeOfDay: src.timeOfDay,
                    shotSize: src.shotSize,
                    movement: src.movement,
                    props: src.props,
                    productionState: src.productionState,
                  },
                );
                const binding = project.shotAssets.find(
                  (b) => b.shotId === src.id,
                );
                if (binding) {
                  next = await window.watercut.linkAsset(
                    project.directory,
                    created.id,
                    binding.assetId,
                  );
                  if (binding.inMs > 0 || binding.outMs !== null) {
                    next = await window.watercut.updateTrim(
                      project.directory,
                      created.id,
                      binding.inMs,
                      binding.outMs,
                    );
                  }
                }
                const ordered = next.shots
                  .map((s) => s.id)
                  .filter((id) => id !== created.id);
                const idx = ordered.indexOf(sourceShotId);
                if (idx >= 0 && idx < ordered.length - 1) {
                  ordered.splice(idx + 1, 0, created.id);
                  next = await window.watercut.reorderShots(
                    project.directory,
                    ordered,
                  );
                }
                select('project', 'shot', created.id);
              }
              return next;
            })
          }
          onPatch={patchShot}
          onDrop={(id, resource) => void dropResource(resource, id)}
          onDropFiles={(id, files) =>
            void dropExternalFiles(files, { scope: 'project', shotId: id })
          }
          onMove={(id, offset) =>
            void runQuiet(() =>
              window.watercut.moveShot(project.directory, id, offset),
            )
          }
          onReorder={(ids) =>
            void runQuiet(() =>
              window.watercut.reorderShots(project.directory, ids),
            )
          }
          onDelete={(id) =>
            void runQuiet(() =>
              window.watercut.deleteShot(project.directory, id),
            )
          }
          filter={shotListFilter}
          onFilter={setShotListFilter}
          onPDF={() =>
            void run(() =>
              window.watercut.exportStoryboardPDF(project.directory, {
                landscape: true,
                checklist: true,
                filter: shotListFilter,
              }),
            )
          }
          onExport={() =>
            void run(() =>
              window.watercut.exportShotList(project.directory, shotListFilter),
            )
          }
        />
      )}
      {view === 'preview' && (
        <PreviewView
          project={project}
          busy={busy}
          onRun={runQuiet}
          onSelect={(id) => select('project', 'shot', id)}
          onReorder={(ids) =>
            void runQuiet(() =>
              window.watercut.reorderShots(project.directory, ids),
            )
          }
          onTrim={(id, inMs, outMs) =>
            void runQuiet(() =>
              window.watercut.updateTrim(project.directory, id, inMs, outMs),
            )
          }
          onPatch={(shot, patch) =>
            'needsReview' in patch
              ? patchMeta(shot, patch)
              : patchShot(shot, patch)
          }
          onDuration={(id, d) => duration('project', id, d)}
        />
      )}
      <AIDrawer
        key={project.id}
        project={project}
        selected={selectedIdeas}
        busy={busy}
        onNotice={setMessage}
        selectedShot={selection?.kind === 'shot' ? selection.id : undefined}
        onRun={run}
      />
    </main>
  );
}
