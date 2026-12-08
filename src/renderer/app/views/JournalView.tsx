import { MemoJournal } from '../../features/journal';
import { Inspector } from '../Inspector';
import { UIErrorBoundary } from '../../ui/UIErrorBoundary';
import type { AppModel } from '../useAppController';

export function JournalView({ model }: { model: AppModel }) {
  const {
    applyProject,
    attach,
    busy,
    duration,
    globalSelection,
    library,
    mode,
    name,
    patchIdea,
    patchMeta,
    patchShot,
    patchTrim,
    project,
    refresh,
    refreshed,
    run,
    select,
    selection,
    setGlobalSelection,
    setMessage,
    setMode,
    setName,
    setSelection,
    setView,
    toggleGlobal,
  } = model;

  if (mode !== 'journal') return null;

  return (
    <div className="journal-layout" data-has-selection={!!selection}>
      <main className="journal-main">
        <MemoJournal
          refresh={refresh}
          busy={busy}
          hasActiveProject={!!project}
          selected={globalSelection}
          projectName={name}
          onProjectNameChange={setName}
          onToggleSelect={toggleGlobal}
          onClearSelect={() => setGlobalSelection([])}
          onIncubate={() =>
            void run(async () => {
              if (!globalSelection.length) return null;
              const created = await window.watercut.createProject(
                name.trim() || '灵感孵化项目',
              );
              const result = await window.watercut.attachLibraryIdeas(
                created.directory,
                globalSelection,
              );
              setMode('project');
              setView('board');
              setGlobalSelection([]);
              return result;
            })
          }
          onPick={(kind, id) => select('library', kind, id)}
          onAddToProject={project ? (id) => void attach('idea', id) : undefined}
          onOpenLibrary={() => setMode('library')}
          onSaved={refreshed}
          onRun={run}
          onNotice={setMessage}
        />
      </main>
      <UIErrorBoundary
        scope="inspector"
        resetKey={`${selection?.scope}:${selection?.kind}:${selection?.id}`}
        onReset={() => setSelection(null)}
      >
        <Inspector
          selection={selection}
          project={project}
          library={library}
          busy={busy}
          onClose={() => setSelection(null)}
          onNotice={setMessage}
          onRun={(action) => run(action, applyProject)}
          onPatchShot={patchShot}
          onPatchMeta={patchMeta}
          onPatchTrim={patchTrim}
          onPatchIdea={patchIdea}
          onRefresh={refreshed}
          onDuration={duration}
          autoSaveIdeas
          onNavigateIdea={(id) => select('library', 'idea', id)}
        />
      </UIErrorBoundary>
    </div>
  );
}
